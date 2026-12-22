/**
 * Rota /login (S01-T03).
 *
 * Server-side:
 * - `loader` redireciona para `/app` se já autenticado.
 * - `action` aplica rate limit → valida (Zod) → verifyCredentials (bcrypt +
 *   mensagem unificada anti-enumeração) → createSession + set-cookie httpOnly
 *   + redirect (para `?next` ou `/app`).
 * - "Lembrar de mim" (`manterConectado`): marcado = cookie persistente de
 *   30 dias; desmarcado = cookie de sessão do navegador + sessão curta (24h).
 *
 * **Rate limit (3 falhas / 1h, `rate-limit.server.ts`):** a chave é o IP dos
 * headers de proxy; sem proxy, o e-mail. Toda falha conta, inclusive payload
 * inválido, e o sucesso zera o contador. Enquanto bloqueado devolve 429 com
 * `Retry-After`, antes de verificar a senha.
 *
 * **LGPD:** loga apenas `userId`/`action`/`result` via `safeLog` —
 * email e senha nunca tocam o logger.
 *
 * **Mensagem unificada:** 401 com `formError: "E-mail ou senha incorretos."`
 * tanto para email inexistente quanto senha errada (SPEC §5.1,
 * RN-MEM-auth-01).
 */
import type { Route } from "./+types/login";
import { data, redirect } from "react-router";
import { verifyCredentials } from "~/lib/auth.server";
import { LoginSchema } from "~/lib/schemas/auth";
import { safeLog, logAction } from "~/lib/audit.server";
import { createSession, getUserFromRequest, serializeSessionCookie } from "~/lib/session.server";
import { chaveDeEmail, chaveDeIp, checkRateLimit } from "~/lib/rate-limit.server";
import { CorpoGrandeError, lerFormularioLimitado } from "~/lib/http.server";

/**
 * Loader: redireciona para `/app` (ou `?next`) se o visitante já tem
 * cookie válido. Caso contrário, retorna `null` para a página renderizar.
 */
export async function loader({ request }: Route.LoaderArgs) {
  const user = await getUserFromRequest(request);
  if (user) {
    const url = new URL(request.url);
    const next = url.searchParams.get("next");
    throw redirect(safeNext(next));
  }
  return null;
}

/**
 * Action: processa POST do `<FormLogin>`.
 *
 * Fluxo (em ordem):
 * 1. `checkRateLimit`. Se bloqueado → 429 com `Retry-After`, **antes** de
 *    tocar no banco ou no bcrypt.
 * 2. Zod `LoginSchema.safeParse(formData)`. Se falhar → 422 com
 *    `fieldErrors` (PT-BR) por campo.
 * 3. `verifyCredentials(email, senha)`. Se null → 401 com
 *    `formError: "E-mail ou senha incorretos."` (unificado).
 * 4. Sucesso: zera o contador, `createSession(user.id, { remember })` e
 *    `Set-Cookie __session` com flags estritas (httpOnly, sameSite=lax,
 *    secure em prod, path=/): "lembrar de mim" marcado → persistente por
 *    30 dias; desmarcado → cookie de sessão do navegador. Redireciona para
 *    `?next` (validado) ou `/app`.
 *
 * Toda falha é registrada na auditoria (`login.invalid_*`) com o IP em hash.
 * Tentativas já bloqueadas vão só para o console, para não encher o banco.
 * O corpo é limitado a 8 KB antes de ser lido (rota pública).
 */
/**
 * Teto do corpo do login. E-mail (≤ 120), senha (≤ 200) e o checkbox cabem
 * folgados em 8 KB; o limite existe porque a rota é pública (X2).
 */
const LIMITE_CORPO_LOGIN = 8 * 1024;

export async function action({ request }: Route.ActionArgs) {
  let formData: FormData;
  try {
    formData = await lerFormularioLimitado(request, LIMITE_CORPO_LOGIN);
  } catch (e) {
    if (e instanceof CorpoGrandeError) {
      return data({ formError: "Requisição inválida." }, { status: 413 });
    }
    throw e;
  }

  // IP só a partir de headers de proxy. O campo `clientIP` do formulário foi
  // removido: vinha do navegador, logo era escolhido por quem enviava — servia
  // tanto para forjar o endereço na auditoria quanto para trocar de balde de
  // rate limit a cada tentativa.
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";

  const emailBruto = String(formData.get("email") ?? "").trim().toLowerCase();

  // Chave do rate limit. Com IP conhecido, conta por IP. Sem IP (sem proxy na
  // frente, caso típico de desenvolvimento), conta por e-mail: usar um balde
  // único "unknown" trancaria a aplicação inteira por uma hora depois de três
  // senhas erradas de qualquer pessoa.
  const rateLimitKey =
    ip !== "unknown" ? chaveDeIp(ip) : chaveDeEmail(emailBruto || "desconhecido");

  const rl = checkRateLimit(rateLimitKey);
  if (!rl.allowed) {
    // Só console. Gravar uma linha em `AuditLog` a cada POST bloqueado deixava
    // um anônimo encher o banco sem limite (X2); as falhas que levaram ao
    // bloqueio já estão registradas.
    safeLog({
      action: "login",
      result: "rate_limited",
      ip,
      timestamp: Date.now(),
    });
    return data(
      {
        formError:
          "Muitas tentativas de acesso. Tente novamente em alguns minutos.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(rl.retryAfter ?? 60) },
      },
    );
  }

  // 1. Parse + Zod
  const parsed = LoginSchema.safeParse({
    email: formData.get("email"),
    senha: formData.get("senha"),
    manterConectado: formData.get("manterConectado") ?? undefined,
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "");
      if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    // Payload inválido também é tentativa: um atacante que não quisesse ser
    // contado bastava mandar o campo fora do formato.
    checkRateLimit(rateLimitKey, "fail");
    safeLog({
      action: "login",
      result: "invalid_payload",
      ip,
      timestamp: Date.now(),
    });
    await logAction({
      event: "login.invalid_payload",
      ip,
      details: JSON.stringify({ errors: parsed.error.issues.map((i) => i.message) }),
    });
    return data({ fieldErrors }, { status: 422 });
  }

  // 2. verifyCredentials (mensagem unificada)
  const user = await verifyCredentials(parsed.data.email, parsed.data.senha);
  if (!user) {
    checkRateLimit(rateLimitKey, "fail");
    safeLog({
      action: "login",
      result: "invalid_credentials",
      ip,
      timestamp: Date.now(),
    });
    await logAction({
      event: "login.invalid_credentials",
      ip,
    });
    return data(
      { formError: "E-mail ou senha incorretos." },
      { status: 401 }
    );
  }

  // 3. Sucesso: zera o contador, cria sessão, seta cookie, redireciona
  checkRateLimit(rateLimitKey, "success");
  const remember = parsed.data.manterConectado === true;
  const sid = await createSession(user.id, undefined, { remember });
  safeLog({
    userId: user.id,
    action: "login",
    result: "ok",
    ip,
    timestamp: Date.now(),
  });
  await logAction({
    membroId: user.id,
    event: "login.success",
    actorId: user.id,
    actorRole: user.cargo,
    ip,
    details: JSON.stringify({ remember }),
  });

  const next = new URL(request.url).searchParams.get("next");
  const target = safeNext(next);

  return redirect(target, {
    headers: { "Set-Cookie": await serializeSessionCookie(sid, remember) },
  });
}

/**
 * Garante que `next` é um caminho interno (anti-open-redirect).
 *
 * Checar só o texto não basta. O parser de URL do navegador (WHATWG) trata `\`
 * como `/` em http(s) e descarta tab e quebra de linha, então `/\evil.com` e
 * `/\t/evil.com` passavam por "começa com `/` e não com `//`" e viravam
 * `//evil.com` no `Location`. A regra agora é:
 *
 * 1. Recusar `\`, espaço e caracteres de controle: nenhum caminho legítimo do
 *    app os contém sem estar codificado.
 * 2. Resolver com o mesmo parser do navegador contra uma origem fictícia e
 *    exigir que a origem não mude.
 * 3. Devolver o caminho já normalizado pelo parser, não o texto original.
 *
 * Qualquer falha devolve `/app`.
 */
function safeNext(next: string | null): string {
  const PADRAO = "/app";
  if (!next) return PADRAO;
  if (!next.startsWith("/") || next.startsWith("//")) return PADRAO;
  // eslint-disable-next-line no-control-regex
  if (/[\\\s\u0000-\u001f\u007f]/.test(next)) return PADRAO;

  const ORIGEM = "http://origem-interna.invalid";
  let url: URL;
  try {
    url = new URL(next, ORIGEM);
  } catch {
    return PADRAO;
  }
  if (url.origin !== ORIGEM) return PADRAO;
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Página de login — consome o `<FormLogin />` (componente cliente).
 *
 * **O que este componente faz:**
 * 1. Lê `actionData` (resposta do action: `formError` ou `fieldErrors`).
 * 2. Lê `searchParams` para `?motivo=expirado` e `?email=...`.
 * 3. Lê `navigation` para o loading state do botão.
 * 4. Passa tudo para o `<FormLogin />` (UI pura em `app/components/`).
 *
 * **Loader e action:** continuam acima e **NÃO foram tocados** —
 * foram entregues pelo backend agent na S01-T03.
 */
import { useActionData, useNavigation, useSearchParams } from "react-router";
import { FormLogin } from "~/components/FormLogin";

/**
 * Tipo do retorno do `action`. União de erros (credenciais, rate limit,
 * validação). Usado para tipar `useActionData` e o cast abaixo.
 */
type ActionResponse =
  | { formError: string }
  | { fieldErrors: Record<string, string> }
  | undefined;

export default function LoginPage() {
  const actionData = useActionData() as ActionResponse;
  const [searchParams] = useSearchParams();
  const navigation = useNavigation();

  // `motivo=expirado` na URL → mostra mensagem informativa.
  const motivo =
    searchParams.get("motivo") === "expirado" ? "expirado" : undefined;

  // `?email=...` → pré-preenche o campo (UX: usuário recarregou a página).
  const defaultEmail = searchParams.get("email") ?? undefined;

  // Cast seguro: actionData é união, mas como é read-only e cada chave
  // é independente, lemos `formError` e `fieldErrors` opcionais.
  const data = actionData as
    | { formError?: string; fieldErrors?: Record<string, string> }
    | undefined;

  return (
    <FormLogin
      formError={data?.formError}
      fieldErrors={data?.fieldErrors}
      motivo={motivo}
      defaultEmail={defaultEmail}
    />
  );
}
