-- Troca `ON DELETE CASCADE` por `ON DELETE SET NULL` na FK de `audit_log`.
--
-- Com CASCADE, apagar um membro apagava junto toda a trilha de auditoria sobre
-- ele: some a prova de que o registro existiu, de quem o alterou e, inclusive,
-- a prova de atendimento a um pedido de eliminação (LGPD art. 18, VI).
-- Com SET NULL o vínculo com o titular é cortado (o log deixa de apontar para
-- um dado pessoal) e o evento permanece.
--
-- SQLite não altera FK com ALTER TABLE: é preciso recriar e copiar.
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;

CREATE TABLE "new_audit_log" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "membroId" TEXT,
    "event" TEXT NOT NULL,
    "actorId" TEXT,
    "actorRole" TEXT,
    "details" TEXT,
    "ipHash" TEXT,
    "userAgent" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "audit_log_membroId_fkey" FOREIGN KEY ("membroId") REFERENCES "membros" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

INSERT INTO "new_audit_log" ("id", "membroId", "event", "actorId", "actorRole", "details", "ipHash", "userAgent", "createdAt")
SELECT "id", "membroId", "event", "actorId", "actorRole", "details", "ipHash", "userAgent", "createdAt" FROM "audit_log";

DROP TABLE "audit_log";
ALTER TABLE "new_audit_log" RENAME TO "audit_log";

CREATE INDEX "audit_log_membroId_idx" ON "audit_log"("membroId");
CREATE INDEX "audit_log_event_createdAt_idx" ON "audit_log"("event", "createdAt");

PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
