/**
 * POST /api/membros/:id/avatar — vincula um Upload ao membro como avatar.
 *
 * **Fluxo:**
 * 1. AvatarUpload faz upload → recebe `uploadId` (status=PROCESSING)
 * 2. Quando o polling retorna READY, chama este endpoint com `{ uploadId }`
 * 3. `vincularAvatar` (`members.server.ts`) valida escopo e upload, faz
 *    soft-delete do avatar antigo (LGPD) e vincula o novo
 *
 * **Por que não no action do form de edição?** O upload acontece ANTES do
 * submit do form. Vincular aqui desacopla a UI (que faz polling) do submit.
 *
 * A rota gravava direto no banco e aceitava qualquer `uploadId` (A2); a regra
 * agora está no service.
 */
import type { Route } from "./+types/membros.$id.avatar";
import { data } from "react-router";
import { origemPermitida } from "~/lib/http.server";
import { BusinessRuleError, NotFoundError } from "~/lib/errors";
import { getUserFromRequest } from "~/lib/session.server";
import { vincularAvatar as VINCULAR } from "~/lib/members.server";

export async function action({ params, request }: Route.ActionArgs) {
  // Resource route: fora da checagem de origem do React Router (X3).
  if (!origemPermitida(request)) {
    return data({ error: "forbidden_origin" }, { status: 403 });
  }

  const user = await getUserFromRequest(request);
  if (!user) {
    return data({ error: "unauthorized" }, { status: 401 });
  }

  const formData = await request.formData();
  const uploadId = formData.get("uploadId");
  if (typeof uploadId !== "string" || !uploadId) {
    return data({ error: "uploadId_required" }, { status: 400 });
  }

  try {
    await VINCULAR(params.id, uploadId, user);
  } catch (e) {
    if (e instanceof Response) {
      return data({ error: "forbidden" }, { status: e.status });
    }
    if (e instanceof NotFoundError) {
      return data({ error: "not_found", message: e.message }, { status: 404 });
    }
    if (e instanceof BusinessRuleError) {
      return data({ error: "invalid_upload", message: e.message }, { status: 409 });
    }
    throw e;
  }

  return data({ ok: true, membroId: params.id, uploadId });
}

export async function loader() {
  return data({ error: "method_not_allowed" }, { status: 405 });
}
