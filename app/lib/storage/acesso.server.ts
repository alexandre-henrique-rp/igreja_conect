/**
 * Quem pode enviar e quem pode ver um `Upload` — decidido pelo **contexto** do
 * arquivo, não só pelo cargo de quem pede.
 *
 * **Por que (Fase 19, achados A4 e A5).**
 * - `GET /api/uploads/:id` entregava URL assinada de qualquer upload a ADMIN,
 *   PASTOR e SECRETARIO: o SECRETARIO baixava o comprovante de um DÍZIMO, que
 *   a RN-MEM-03 esconde dele; o FINANCEIRO, que trabalha com comprovantes, só
 *   via os que ele mesmo enviou. Fora do escopo dava 403, confirmando o id.
 * - `POST /api/uploads` recusava o FINANCEIRO, embora o formulário de
 *   comprovante apareça na tela dele.
 *
 * Fica separado de `vinculo.server.ts` porque precisa do escopo de membros e
 * de lançamentos, e esses módulos importam o de vínculo.
 */
import { prisma } from "~/db/prisma.server";
import { escopoDeLancamentos } from "~/lib/lancamentos.server";
import { escopoDeMembros } from "~/lib/members.server";
import { FINANCIAL_MODULE_CARGOS, WRITE_LANCAMENTO_CARGOS } from "~/lib/rbac.server";
import type { SessionUser } from "~/lib/session.types";

/** Cargos que enviam arquivo fora do contexto financeiro (avatar, laudo, etc.). */
const CARGOS_UPLOAD_GERAL = ["ADMIN", "PASTOR", "SECRETARIO"] as const;

/** `true` se o usuário pode enviar um arquivo para o `contextType` informado. */
export function podeEnviarUpload(user: SessionUser, contextType: unknown): boolean {
  if (!user.cargo) return false;
  const cargos: readonly string[] =
    contextType === "lancamento.comprovante" ? WRITE_LANCAMENTO_CARGOS : CARGOS_UPLOAD_GERAL;
  return cargos.includes(user.cargo);
}

/**
 * `true` se o usuário pode ver o upload.
 *
 * - Quem enviou sempre vê (o componente de upload consulta o status do próprio
 *   arquivo antes de vinculá-lo).
 * - Comprovante vinculado a lançamento: precisa do módulo financeiro e de
 *   alcançar aquele lançamento (`escopoDeLancamentos`, que esconde DÍZIMO).
 * - Avatar vinculado a membro: precisa enxergar aquele membro
 *   (`escopoDeMembros`).
 * - Qualquer outro caso: não vê.
 *
 * O chamador deve responder 404 quando `false`, para não confirmar o id.
 */
export async function podeVerUpload(
  upload: { id: string; userId: string | null },
  user: SessionUser,
): Promise<boolean> {
  if (upload.userId && upload.userId === user.id) return true;
  if (!user.cargo) return false;

  if ((FINANCIAL_MODULE_CARGOS as readonly string[]).includes(user.cargo)) {
    const lancamento = await prisma.lancamento.findFirst({
      where: { AND: [{ attachmentUploadId: upload.id }, escopoDeLancamentos(user)] },
      select: { id: true },
    });
    if (lancamento) return true;
  }

  const membro = await prisma.membro.findFirst({
    where: { AND: [{ avatarUploadId: upload.id }, escopoDeMembros(user)] },
    select: { id: true },
  });
  return Boolean(membro);
}
