/**
 * Regras para vincular um `Upload` a uma entidade (avatar de membro, comprovante
 * de lançamento) e para descartar o arquivo que ele substitui.
 *
 * **Por que existe (Fase 19, achado A2).** As rotas `/api/membros/:id/avatar` e
 * `/api/lancamentos/:id/anexo` aceitavam qualquer `uploadId` existente e
 * `READY`: de outro usuário, de outro contexto, de outro tipo e até já excluído.
 * Ao vincular, apagavam do storage o arquivo anterior. Com o id do comprovante
 * de um lançamento (visível no extrato), dava para transformá-lo no "avatar" de
 * alguém e, na troca seguinte, apagar o comprovante de vez.
 *
 * Um upload só pode ser vinculado se:
 * - não foi excluído;
 * - foi enviado **pelo próprio usuário** que está vinculando;
 * - está `READY`;
 * - é do `kind` e do `contextType` esperados, e, se tiver `contextId`, ele é a
 *   entidade de destino;
 * - não está vinculado a outra entidade.
 *
 * Upload inexistente, excluído ou de outra pessoa dá o mesmo `NotFoundError`,
 * para não confirmar que o id existe.
 */
import { prisma } from "~/db/prisma.server";
import { BusinessRuleError, NotFoundError } from "~/lib/errors";
import type { SessionUser } from "~/lib/session.types";
import { IMAGE_VARIANTS } from "./image-variants.server";
import { deleteObject } from "./upload.server";
import { STORAGE_CONFIG } from "./config.server";

export type ContextoVinculo = "membro.avatar" | "lancamento.comprovante";

const KINDS_POR_CONTEXTO: Record<ContextoVinculo, readonly string[]> = {
  "membro.avatar": ["image"],
  "lancamento.comprovante": ["document", "image"],
};

type Client = Pick<typeof prisma, "upload" | "membro" | "lancamento">;

/**
 * Busca e valida um upload para ser vinculado a `alvoId` no `contexto`.
 *
 * @throws {NotFoundError} inexistente, excluído ou enviado por outra pessoa.
 * @throws {BusinessRuleError} ainda processando, tipo ou contexto errado, ou
 *   já vinculado a outra entidade.
 */
export async function buscarUploadVinculavel(
  uploadId: string,
  contexto: ContextoVinculo,
  alvoId: string,
  user: SessionUser,
  client: Client = prisma,
) {
  const upload = await client.upload.findUnique({ where: { id: uploadId } });
  if (!upload || upload.deletedAt || upload.userId !== user.id) {
    throw new NotFoundError("Arquivo não encontrado.");
  }
  if (upload.status !== "READY") {
    throw new BusinessRuleError("O arquivo ainda está sendo processado.");
  }
  if (!KINDS_POR_CONTEXTO[contexto].includes(upload.kind)) {
    throw new BusinessRuleError("Tipo de arquivo não aceito aqui.");
  }
  if (upload.contextType !== contexto) {
    throw new BusinessRuleError("Este arquivo foi enviado para outro uso.");
  }
  if (upload.contextId && upload.contextId !== alvoId) {
    throw new BusinessRuleError("Este arquivo foi enviado para outro registro.");
  }

  const [comoAvatar, comoAnexo] = await Promise.all([
    client.membro.findFirst({
      where: { avatarUploadId: upload.id, id: { not: contexto === "membro.avatar" ? alvoId : undefined } },
      select: { id: true },
    }),
    client.lancamento.findFirst({
      where: {
        attachmentUploadId: upload.id,
        id: { not: contexto === "lancamento.comprovante" ? alvoId : undefined },
      },
      select: { id: true },
    }),
  ]);
  if (comoAvatar || comoAnexo) {
    throw new BusinessRuleError("Este arquivo já está vinculado a outro registro.");
  }
  return upload;
}

/** Extensão das variants por tipo: vídeo e áudio são recodificados. */
const EXT_DAS_VARIANTS: Record<string, string | null> = {
  image: null, // mesma extensão do original
  video: ".mp4",
  audio: ".m4a",
};

/**
 * Apaga do storage tudo o que um upload gerou: original, variants (`lg`, `md`,
 * `sm`) e a cópia no staging.
 *
 * Best-effort: o soft-delete no banco já tira o arquivo de circulação. Antes só
 * o original era removido, e as variants (cópias da foto, que é dado pessoal)
 * ficavam no storage para sempre. Vídeo e áudio também têm variants, com
 * extensão própria (A6).
 */
export async function apagarArquivosDoUpload(upload: {
  bucket: string;
  storageKeyPrefix: string;
  ext: string | null;
  kind: string;
}): Promise<void> {
  const tarefas: Array<Promise<void>> = [
    deleteObject(STORAGE_CONFIG.buckets.staging, `${upload.storageKeyPrefix}/original`),
  ];
  if (upload.bucket && upload.ext) {
    tarefas.push(deleteObject(upload.bucket, `${upload.storageKeyPrefix}${upload.ext}`));
    if (upload.kind in EXT_DAS_VARIANTS) {
      const ext = EXT_DAS_VARIANTS[upload.kind] ?? upload.ext;
      for (const v of IMAGE_VARIANTS) tarefas.push(deleteObject(upload.bucket, `${v}/${upload.storageKeyPrefix}${ext}`));
    }
  }
  await Promise.all(tarefas.map((t) => t.catch(() => {})));
}
