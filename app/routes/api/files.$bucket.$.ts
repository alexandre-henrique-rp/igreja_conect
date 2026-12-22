/**
 * GET /api/files/:bucket/*key — serve arquivos do driver local (fallback
 * sem object storage externo).
 *
 * Só é usado quando `STORAGE_PROVIDER=local`. A URL precisa vir assinada
 * (query params `exp` + `sig`) gerada por `getSignedPreviewUrl` /
 * `getSignedDownloadUrl` — sem isso, retorna 403.
 *
 * A URL vale 15 minutos. Sem checar o banco, ela seguia servindo o arquivo
 * depois da exclusão (A12): agora o upload dono da chave precisa existir e não
 * estar excluído. As respostas levam `nosniff` e CSP `sandbox`: um arquivo
 * servido inline não roda script nem como página do próprio site.
 */
import type { Route } from "./+types/files.$bucket.$";
import { data } from "react-router";
import { localGetObject } from "~/lib/storage/local.server";
import { verifyLocalSignedUrl } from "~/lib/storage/local-signed-url.server";
import { prisma } from "~/db/prisma.server";

/**
 * As chaves são `<prefixo>.<ext>`, `<variant>/<prefixo>.<ext>` ou
 * `<prefixo>/original`. Desde a Fase 19 o prefixo é o id do upload; antes era
 * o sha256 do conteúdo, que vários uploads podiam dividir.
 */
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const SHA256 = /[0-9a-f]{64}/i;

/** O arquivo ainda pertence a algum upload não excluído? */
async function uploadAtivo(key: string): Promise<boolean> {
  const id = key.match(UUID)?.[0];
  if (id) {
    const u = await prisma.upload.findUnique({ where: { id }, select: { deletedAt: true } });
    return !!u && !u.deletedAt;
  }
  const sha = key.match(SHA256)?.[0];
  if (sha) {
    return (await prisma.upload.count({ where: { storageKeyPrefix: sha, deletedAt: null } })) > 0;
  }
  return false;
}

export async function loader({ params, request }: Route.LoaderArgs) {
  const bucket = params.bucket;
  const key = params["*"];

  if (!bucket || !key) {
    return data({ error: "invalid_path" }, { status: 400 });
  }

  const url = new URL(request.url);
  if (!verifyLocalSignedUrl(bucket, key, url.searchParams)) {
    return data({ error: "invalid_or_expired_url" }, { status: 403 });
  }

  if (!(await uploadAtivo(key))) {
    return data({ error: "not_found" }, { status: 404 });
  }

  const obj = await localGetObject(bucket, key);
  if (!obj) {
    return data({ error: "not_found" }, { status: 404 });
  }

  const disposition = url.searchParams.get("disposition") ?? "inline";
  const filename = url.searchParams.get("filename");

  const headers = new Headers();
  headers.set("Content-Type", obj.contentType);
  headers.set("Content-Length", String(obj.body.length));
  headers.set(
    "Content-Disposition",
    disposition === "attachment"
      ? `attachment; filename="${encodeURIComponent(filename ?? key.split("/").pop() ?? "download")}"`
      : "inline",
  );
  headers.set("Cache-Control", "private, max-age=0, must-revalidate");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Content-Security-Policy", "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox");

  return new Response(new Uint8Array(obj.body), { headers });
}
