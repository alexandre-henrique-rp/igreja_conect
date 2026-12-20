-- Remove o `DEFAULT CURRENT_TIMESTAMP` de `lancamentos.dataCompetencia`.
--
-- O default gravava o **instante** da criação num campo que representa um dia,
-- então um lançamento feito entre 21:00 e 23:59 de São Paulo nascia com o dia
-- UTC seguinte. O `@default(now())` já saiu de `prisma/schema.prisma`; esta
-- migration alinha o banco.
--
-- No SQLite remover um default exige reconstruir a tabela. O `INSERT ... SELECT`
-- preserva todas as linhas e o índice é recriado ao final.
--
-- A normalização dos valores já gravados está em
-- `20261220220000_normalize_data_competencia_utc_midnight`.

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_lancamentos" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tipo" TEXT NOT NULL,
    "categoria" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDENTE',
    "valorCentavos" INTEGER NOT NULL,
    "descricao" TEXT,
    "beneficiario" TEXT,
    "dataCompetencia" DATETIME NOT NULL,
    "caixaId" TEXT NOT NULL,
    "membroId" TEXT,
    "transferenciaGrupoId" TEXT,
    "attachmentUploadId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "lancamentos_caixaId_fkey" FOREIGN KEY ("caixaId") REFERENCES "caixas" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "lancamentos_membroId_fkey" FOREIGN KEY ("membroId") REFERENCES "membros" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "lancamentos_attachmentUploadId_fkey" FOREIGN KEY ("attachmentUploadId") REFERENCES "uploads" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_lancamentos" ("attachmentUploadId", "beneficiario", "caixaId", "categoria", "createdAt", "dataCompetencia", "descricao", "id", "membroId", "status", "tipo", "transferenciaGrupoId", "updatedAt", "valorCentavos") SELECT "attachmentUploadId", "beneficiario", "caixaId", "categoria", "createdAt", "dataCompetencia", "descricao", "id", "membroId", "status", "tipo", "transferenciaGrupoId", "updatedAt", "valorCentavos" FROM "lancamentos";
DROP TABLE "lancamentos";
ALTER TABLE "new_lancamentos" RENAME TO "lancamentos";
CREATE INDEX "lancamentos_transferenciaGrupoId_idx" ON "lancamentos"("transferenciaGrupoId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
