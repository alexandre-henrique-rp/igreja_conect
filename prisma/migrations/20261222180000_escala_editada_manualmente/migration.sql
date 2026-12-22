-- Marca escalas que alguém editou, para que a regeração do mês as preserve.
-- Escalas existentes começam como não editadas (default false): não há como
-- saber o histórico, e o dev DB não tem nenhuma escala.
ALTER TABLE "escalas" ADD COLUMN "editadaManualmente" BOOLEAN NOT NULL DEFAULT false;
