/**
 * Limpeza de retenção dos uploads excluídos (Fase 24 — A6).
 *
 * Excluir um arquivo é soft-delete: `deletedAt` agora e `retentionUntil` 30
 * dias depois (janela de arrependimento, ver `api/uploads.$id.delete.ts`).
 * Faltava a segunda metade: ninguém apagava os arquivos quando a janela
 * fechava. A fila `media.cleanup` existia, mas sem consumidor.
 *
 * Aqui, ao fim da retenção: apaga do storage original, variants e staging,
 * marca `purgedAt` e troca o nome original do arquivo, que costuma ter nome de
 * pessoa (LGPD). A linha do `Upload` fica para a auditoria.
 *
 * Roda pelo worker (`worker.server.ts`), uma vez por hora.
 */
import { prisma } from "~/db/prisma.server";
import { apagarArquivosDoUpload } from "./vinculo.server";

const LOTE = 100;

/**
 * Apaga os arquivos dos uploads com retenção vencida.
 *
 * @param agora Instante de referência (testes).
 * @returns Quantos uploads foram apagados.
 */
export async function limparUploadsVencidos(agora: Date = new Date()): Promise<number> {
  let total = 0;
  for (;;) {
    const vencidos = await prisma.upload.findMany({
      where: {
        deletedAt: { not: null },
        retentionUntil: { lte: agora },
        purgedAt: null,
      },
      select: { id: true, bucket: true, storageKeyPrefix: true, ext: true, kind: true },
      take: LOTE,
    });
    for (const u of vencidos) {
      // Upload anterior à Fase 19 usa o sha256 como prefixo e pode dividir o
      // objeto com outro upload ainda em uso: aí só marca, sem apagar.
      const compartilhado = await prisma.upload.count({
        where: { storageKeyPrefix: u.storageKeyPrefix, id: { not: u.id }, purgedAt: null },
      });
      if (compartilhado === 0) await apagarArquivosDoUpload(u);
      await prisma.upload.update({
        where: { id: u.id },
        data: { purgedAt: agora, originalFilename: "(apagado)" },
      });
    }
    total += vencidos.length;
    if (vencidos.length < LOTE) return total;
  }
}
