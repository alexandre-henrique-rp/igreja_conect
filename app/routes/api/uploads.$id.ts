/**
 * GET /api/uploads/:id — status + signed URLs (apenas quando READY).
 *
 * **Padrão (training/object-storage-standard.md §7.2):**
 * - PROCESSING → 202 com `{ status: "PROCESSING" }`
 * - REJECTED → 410 com `{ status, reason, details }`
 * - READY → 200 com URLs assinadas (preview lg/md/sm + download)
 * - FAILED → 500 com `{ status, reason }` — sem detalhe (A10)
 */
import type { Route } from "./+types/uploads.$id";
import { data } from "react-router";
import { getUserFromRequest } from "~/lib/session.server";
import { prisma } from "~/db/prisma.server";
import { getSignedDownloadUrl, getSignedPreviewUrl } from "~/lib/storage/signed-url.server";
import { podeVerUpload } from "~/lib/storage/acesso.server";

/**
 * Campos de `rejectionDetails` que podem ir ao navegador numa recusa: explicam
 * ao usuário por que o arquivo foi recusado (worker: `mime_mismatch` e
 * `virus_detected`). O resto fica só no banco e no log (A10).
 */
const DETALHES_PUBLICOS = ["declared", "detected", "scanner", "threat"] as const;

function detalhesPublicos(bruto: string | null): Record<string, unknown> | null {
  if (!bruto) return null;
  let obj: unknown;
  try {
    obj = JSON.parse(bruto);
  } catch {
    return null;
  }
  if (typeof obj !== "object" || obj === null) return null;
  const saida: Record<string, unknown> = {};
  for (const k of DETALHES_PUBLICOS) {
    if (k in obj) saida[k] = (obj as Record<string, unknown>)[k];
  }
  return Object.keys(saida).length > 0 ? saida : null;
}

export async function loader({ params, request }: Route.LoaderArgs) {
  const user = await getUserFromRequest(request);
  if (!user) {
    return data({ error: "unauthorized" }, { status: 401 });
  }

  const upload = await prisma.upload.findUnique({
    where: { id: params.id },
  });

  // Autorização pelo contexto do arquivo (A4), e 404 — não 403 — fora dele,
  // **antes** de olhar `deletedAt`: responder 410 a quem não pode ver
  // confirmaria que o id existe.
  if (!upload || !(await podeVerUpload(upload, user))) {
    return data({ error: "not_found" }, { status: 404 });
  }

  // Soft-delete (LGPD): retorna 410 se foi deletado
  if (upload.deletedAt) {
    return data({ error: "deleted", deletedAt: upload.deletedAt }, { status: 410 });
  }

  // === Status não-terminal: retorna status sem URLs ===
  if (upload.status === "PROCESSING" || upload.status === "SCANNING" || upload.status === "TRANSCODING") {
    return data(
      {
        uploadId: upload.id,
        status: upload.status,
        statusUrl: `/api/uploads/${upload.id}`,
      },
      { status: 202 },
    );
  }

  // === Rejeitado: motivo + detalhes ===
  if (upload.status === "REJECTED") {
    return data(
      {
        uploadId: upload.id,
        status: "REJECTED",
        reason: upload.rejectionReason,
        details: detalhesPublicos(upload.rejectionDetails),
      },
      { status: 410 },
    );
  }

  // === Falhou ===
  if (upload.status === "FAILED") {
    return data(
      {
        uploadId: upload.id,
        status: "FAILED",
        // Falha é do servidor (rede, storage, processamento): o detalhe tem
        // stack, endpoint e chave internos e fica só no banco e no log.
        reason: upload.rejectionReason,
      },
      { status: 500 },
    );
  }

  // === READY: retorna URLs assinadas ===
  if (upload.status === "READY") {
    const ext = upload.ext ?? "";
    const baseKey = `${upload.storageKeyPrefix}${ext}`;

    // Sempre gerar signed URL — com storage local não existe "URL pública"
    // (todos os arquivos passam por /api/files/:bucket/* com token HMAC).
    const preview = await getSignedPreviewUrl({ bucket: upload.bucket, key: baseKey });

    const download = await getSignedDownloadUrl({
      bucket: upload.bucket,
      key: baseKey,
      filename: upload.originalFilename,
    });

    // Variants (lg/md/sm para imagens/vídeos/áudios; null para documentos)
    const variantList = upload.variants ? JSON.parse(upload.variants) as string[] : [];
    const variantUrls: Record<string, string> = {};
    // Extensão do variant: vídeo sempre .mp4, áudio sempre .m4a, imagem = ext original
    const variantExt = upload.kind === "video" ? ".mp4" : upload.kind === "audio" ? ".m4a" : ext;
    for (const v of variantList) {
      const vKey = `${v}/${upload.storageKeyPrefix}${variantExt}`;
      variantUrls[v] = await getSignedPreviewUrl({ bucket: upload.bucket, key: vKey });
    }

    return data({
      uploadId: upload.id,
      status: "READY",
      kind: upload.kind,
      isPublic: upload.isPublic,
      metadata: {
        originalFilename: upload.originalFilename,
        sizeBytes: upload.sizeBytes,
        declaredMime: upload.declaredMime,
        detectedMime: upload.detectedMime,
        sha256: upload.sha256,
        createdAt: upload.createdAt,
        processedAt: upload.processedAt,
      },
      urls: {
        preview,
        download,
        variants: Object.keys(variantUrls).length > 0 ? variantUrls : undefined,
      },
      storageKey: baseKey,
      bucket: upload.bucket,
    });
  }

  // Status desconhecido — fallback seguro
  return data(
    {
      uploadId: upload.id,
      status: upload.status,
    },
    { status: 200 },
  );
}
