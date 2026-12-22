/**
 * POST /api/lancamentos/:id/anexo — vincula um Upload a um lançamento como
 * comprovante (NF, recibo, cupom). **1:1** — vincular novo apaga o antigo.
 *
 * A regra mora em `vincularComprovante` (`lancamentos.server.ts`). A rota
 * gravava direto no banco: sem filtro de dízimo, o SECRETARIO trocava e apagava
 * o comprovante de um DÍZIMO (A1); sem validar o upload, aceitava arquivo de
 * outra pessoa ou de outro contexto e apagava o anterior do storage (A2).
 */
import type { Route } from "./+types/lancamentos.$id.anexo";
import { data } from "react-router";
import { origemPermitida } from "~/lib/http.server";
import { BusinessRuleError, NotFoundError } from "~/lib/errors";
import { getUserFromRequest } from "~/lib/session.server";
import { vincularComprovante as VINCULAR } from "~/lib/lancamentos.server";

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

  return data({ ok: true, lancamentoId: params.id, uploadId });
}

export async function loader() {
  return data({ error: "method_not_allowed" }, { status: 405 });
}
