-- Marca o upload cujos arquivos a limpeza já apagou do storage ao fim da
-- retenção (A6). Sem ela, a limpeza reprocessaria o mesmo upload sempre.
ALTER TABLE "uploads" ADD COLUMN "purgedAt" DATETIME;
