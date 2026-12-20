/**
 * Setup global do Vitest.
 *
 * - Carrega .env.
 * - Define NODE_ENV=test (singleton do Prisma usa test.db em vez de dev.db).
 * - Cada arquivo de teste que tocar DB deve chamar setupTestDb() em
 *   beforeAll (ver tests/helpers/db.ts) para aplicar migrations.
 */
import "dotenv/config";

process.env.NODE_ENV = "test";

// O `.env` do desenvolvedor define ADMIN_EMAIL e ADMIN_PASSWORD, e o seed
// (`prisma/seed.ts:18-21`) prefere essas variáveis ao fallback. Sem fixar aqui,
// `prisma/seed.test.ts` só passa em máquina que não tenha as variáveis. Fixar
// torna a suíte independente do ambiente.
process.env.ADMIN_EMAIL = "admin@igreja.local";
process.env.ADMIN_PASSWORD = "admin123456";
