import { prisma } from "~/db/prisma.server";
import { obterSegredo, validarSegredos } from "./secrets.server";
import { createCookie } from "react-router";
import type { PrismaClient } from "../../generated/prisma/client";

/** TTL sliding: 7 dias. Cada request autenticado estende o cookie. */
export const SLIDING_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** TTL absoluto (teto): 30 dias. Após isso a sessão morre definitivamente. */
export const ABSOLUTE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Sessão SEM "lembrar de mim": TTL deslizante de 12h e teto de 24h no
 * servidor. O cookie correspondente é de sessão do navegador (sem
 * `Max-Age`), ou seja, some quando o navegador é fechado.
 */
export const SHORT_SLIDING_TTL_MS = 12 * 60 * 60 * 1000;
export const SHORT_ABSOLUTE_TTL_MS = 24 * 60 * 60 * 1000;

/** Nome do cookie httpOnly que armazena o session id. */
export const SESSION_COOKIE_NAME = "__session";

/**
 * Cookie de sessão com flags estritas (LGPD + RAG `lgpd-igreja-conect` §2.4).
 *
 * - `httpOnly: true` — sem JS, mitiga XSS roubando sessão.
 * - `sameSite: "lax"` — mitiga CSRF em mutações.
 * - `secure: NODE_ENV === "production"` — apenas HTTPS em prod.
 * - `path: "/" — escopo global.
 * - TTL do cookie: 7 dias (sliding; absoluto é controlado server-side).
 */
export const sessionCookie = createCookie(SESSION_COOKIE_NAME, {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SLIDING_TTL_MS / 1000,
  // Sem fallback: ausente ou curto, o módulo não carrega (ver secrets.server.ts).
  secrets: [obterSegredo("SESSION_SECRET")],
});

// Boot: este módulo é importado pelo middleware de toda rota autenticada e pelo
// login, então validar aqui faz a aplicação recusar subir com qualquer um dos
// três segredos ausente, curto ou repetido — em vez de falhar só na primeira
// URL assinada ou no primeiro log de auditoria.
validarSegredos();

/**
 * Subset de Membro que vai para a session — nunca inclui `senhaHash`.
 *
 * Reexportado de `session.types.ts`, que é a definição única. Antes este
 * arquivo declarava o tipo de novo, idêntico: duas definições estruturalmente
 * iguais que o TypeScript aceitava indistintamente, e que divergiriam em
 * silêncio no dia em que uma ganhasse um campo.
 */
import type { SessionUser } from "./session.types";
export type { SessionUser };

/**
 * Cria uma sessão para o membro, persistindo no DB e retornando o `sid`.
 *
 * Para testes, passe `prismaTest` como segundo argumento para usar o DB de teste.
 *
 * @description Persiste registro em `Session`. Com `remember` (padrão):
 *   `expiresAt = now + 7d` e `absoluteExpiresAt = now + 30d`. Sem `remember`
 *   ("lembrar de mim" desmarcado): `now + 12h` e `now + 24h`.
 * @param {string} membroId - UUID do membro que está logando.
 * @param {typeof import("../../generated/prisma/client").PrismaClient} [prismaClient] -
 *   PrismaClient opcional para injeção de dependência (testes).
 * @param {{ remember?: boolean }} [options] - `remember: false` cria sessão curta.
 * @returns {Promise<string>} `sid` (UUID) que vai no cookie.
 * @example
 *   const sid = await createSession(membro.id);
 *   const sidTest = await createSession(membro.id, prismaTest);
 */
export async function createSession(
  membroId: string,
  prismaClient?: PrismaClient,
  options: { remember?: boolean } = {}
): Promise<string> {
  const p = prismaClient ?? prisma;
  const remember = options.remember ?? true;
  const now = Date.now();
  const sess = await p.session.create({
    data: {
      membroId,
      expiresAt: new Date(now + (remember ? SLIDING_TTL_MS : SHORT_SLIDING_TTL_MS)),
      absoluteExpiresAt: new Date(now + (remember ? ABSOLUTE_TTL_MS : SHORT_ABSOLUTE_TTL_MS)),
    },
  });
  return sess.id;
}

/**
 * Gera o header `Set-Cookie` da sessão conforme o "lembrar de mim".
 *
 * - `remember: true` → cookie persistente de 30 dias (igual ao teto absoluto).
 * - `remember: false` → cookie de sessão do navegador (sem `Max-Age`/`Expires`).
 *
 * @param {string} sid - Id da sessão retornado por `createSession`.
 * @param {boolean} remember - Se o usuário marcou "lembrar de mim".
 * @returns {Promise<string>} Valor do header `Set-Cookie`.
 * @example
 *   headers: { "Set-Cookie": await serializeSessionCookie(sid, true) }
 */
export function serializeSessionCookie(sid: string, remember: boolean): Promise<string> {
  return sessionCookie.serialize(
    sid,
    remember
      ? { maxAge: ABSOLUTE_TTL_MS / 1000 }
      : { maxAge: undefined, expires: undefined }
  );
}

/**
 * Lê o cookie de sessão e devolve o usuário (sem senha) ou null.
 *
 * Aplica sliding renewal: se a sessão está válida mas perto de expirar,
 * estende `expiresAt` para `min(now + 7d, absoluteExpiresAt)`. Se passou
 * `absoluteExpiresAt`, deleta o registro e retorna null.
 *
 * @description Lê cookie, busca Session+Membro, faz sliding renewal ou invalida.
 * @param {Request} request - Request do React Router (do loader/action).
 * @returns {Promise<SessionUser | null>} `{id, nome, cargo, isDiscipulador,
 *   ministeriosLiderados}` ou `null`.
 * @example
 *   const user = await getUserFromRequest(request);
 *   if (!user) throw redirect("/login");
 */
export async function getUserFromRequest(
  request: Request,
  prismaClient?: PrismaClient
): Promise<SessionUser | null> {
  const p = prismaClient ?? prisma;
  const sid = await sessionCookie.parse(request.headers.get("Cookie"));
  if (typeof sid !== "string" || !sid) return null;

  const sess = await p.session.findUnique({
    where: { id: sid },
    include: {
      membro: {
        select: {
          id: true,
          nome: true,
          cargo: true,
          isDiscipulador: true,
          // Só os vínculos de liderança: alimenta o escopo de membros do
          // LIDER_MINISTERIO sem trazer a lista inteira de ministérios.
          ministerios: {
            where: { lider: true },
            select: { ministerioId: true },
          },
        },
      },
    },
  });
  if (!sess) return null;

  const now = Date.now();
  // Dois prazos, e os dois encerram a sessão:
  // - `absoluteExpiresAt`: teto fixo desde o login (30 d, ou 24 h);
  // - `expiresAt`: prazo por inatividade (7 d, ou 12 h), estendido pelo uso.
  //
  // Antes, `expiresAt` vencido **renovava** a sessão em vez de encerrá-la (S3):
  // só o teto valia, e um cookie de uma sessão parada voltava à vida no primeiro
  // uso. E enquanto a sessão estava dentro do prazo ela nunca era estendida —
  // a lógica estava invertida.
  if (sess.absoluteExpiresAt.getTime() < now || sess.expiresAt.getTime() < now) {
    await p.session.delete({ where: { id: sid } }).catch(() => {});
    return null;
  }

  // Prazo de inatividade da própria sessão. Não há coluna "lembrar de mim":
  // a distância entre a criação e o teto absoluto diz qual foi escolhido.
  const sessaoLonga =
    sess.absoluteExpiresAt.getTime() - sess.createdAt.getTime() > SHORT_ABSOLUTE_TTL_MS;
  const ttl = sessaoLonga ? SLIDING_TTL_MS : SHORT_SLIDING_TTL_MS;

  // Renova só depois de consumida metade do prazo, para não gravar no banco a
  // cada requisição.
  if (sess.expiresAt.getTime() - now < ttl / 2) {
    const newExpires = Math.min(now + ttl, sess.absoluteExpiresAt.getTime());
    await p.session.update({
      where: { id: sid },
      data: { expiresAt: new Date(newExpires) },
    });
  }

  return {
    id: sess.membro.id,
    nome: sess.membro.nome,
    cargo: sess.membro.cargo,
    isDiscipulador: sess.membro.isDiscipulador,
    ministeriosLiderados: sess.membro.ministerios.map((v) => v.ministerioId),
  };
}

/**
 * Remove o registro da sessão (logout server-side).
 *
 * O cookie no browser é limpo pelo chamador via
 * `Set-Cookie: __session=; Max-Age=0`. Esta função só mexe no DB.
 *
 * @description Invalida sessão no servidor.
 * @param {string} sid - UUID da sessão a deletar.
 * @returns {Promise<void>}
 * @example
 *   await deleteSession(sid);
 *   return redirect("/login", {
 *     headers: { "Set-Cookie": await sessionCookie.serialize("", { maxAge: 0 }) }
 *   });
 */
export async function deleteSession(
  sid: string,
  prismaClient?: PrismaClient
): Promise<void> {
  if (!sid) return;
  const p = prismaClient ?? prisma;
  await p.session.delete({ where: { id: sid } }).catch(() => {});
}
