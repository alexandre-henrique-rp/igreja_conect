/**
 * Rota /logout (S01-T04).
 *
 * Server-side: invalida a sessão (deleta da tabela `sessions`) e
 * limpa o cookie `__session` (Set-Cookie Max-Age=0). Idempotente —
 * funciona sem cookie (sem sessão) também. **Só o POST encerra a sessão**;
 * o GET apenas redireciona para `/login` (ver `loader`).
 *
 * **Por que rota em vez de action em /app**: o logout deve estar
 * acessível de qualquer ponto do app autenticado (topbar) e mesmo
 * do `/login` (caso o usuário queira garantir limpeza). Colocá-lo
 * como rota top-level em `/logout` é a convenção REST mais clara.
 *
 * **LGPD:** loga `{userId, action: "logout", result: "ok"}` apenas
 * quando havia cookie válido (não loga o sid puro — `safeLog` filtra
 * de qualquer forma, mas mantemos a forma consistente).
 */
import type { Route } from "./+types/logout";
import { redirect } from "react-router";
import { deleteSession, sessionCookie } from "~/lib/session.server";
import { safeLog, logAction } from "~/lib/audit.server";
import { getUserFromRequest } from "~/lib/session.server";
import { obterIpCliente } from "~/lib/client-ip.server";

/**
 * Action: deleta a sessão do DB (se houver) e redireciona para /login
 * com `Set-Cookie: __session=; Max-Age=0` para limpar o cookie no browser.
 *
 * **Idempotente:** se não há cookie, ainda retorna 302 + Set-Cookie
 * expirando (não dá erro). O usuário sempre sai, mesmo se a sessão
 * já estava morta no servidor.
 */
export async function action({ request }: Route.ActionArgs): Promise<Response> {
  const sid = await sessionCookie.parse(request.headers.get("Cookie"));
  const user = await getUserFromRequest(request);
  // Mesma fonte de IP do login (ver `client-ip.server.ts`).
  const ip = obterIpCliente(request) ?? "unknown";

  if (typeof sid === "string" && sid) {
    await deleteSession(sid);
    safeLog({
      action: "logout",
      result: "ok",
      resource: "session",
      timestamp: Date.now(),
    });
    await logAction({
      membroId: user?.id,
      event: "logout",
      actorId: user?.id,
      actorRole: user?.cargo,
      ip,
    });
  }

  return redirect("/login", {
    headers: {
      "Set-Cookie": await sessionCookie.serialize("", { maxAge: 0 }),
    },
  });
}

/**
 * Loader: GET não encerra sessão. Apenas redireciona para `/login`.
 *
 * Antes este loader chamava o `action`, então qualquer GET derrubava a sessão.
 * Isso é CSRF de logout: bastava um site de terceiros embutir
 * `<img src="https://.../logout">` para deslogar quem estivesse autenticado, e
 * um prefetch de link ou um crawler produzia o mesmo efeito sem intenção. Logout
 * muda estado no servidor, então só POST (`<Form method="post">` na Sidebar).
 */
export async function loader(): Promise<Response> {
  return redirect("/login");
}
