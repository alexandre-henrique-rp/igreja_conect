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

// Segredos próprios da suíte, diferentes entre si e do `.env` do desenvolvedor.
// O código não tem mais valor padrão (`app/lib/secrets.server.ts`), então sem
// isto nenhum módulo que assina ou faz HMAC carrega.
process.env.SESSION_SECRET = "teste-session-secret-0123456789abcdefghij";
process.env.STORAGE_SIGNING_SECRET = "teste-storage-signing-0123456789abcdefgh";
process.env.IP_HASH_SECRET = "teste-ip-hash-secret-0123456789abcdefghij";

// O `.env` do desenvolvedor define ADMIN_EMAIL e ADMIN_PASSWORD, e o seed
// (`prisma/seed.ts:18-21`) prefere essas variáveis ao fallback. Sem fixar aqui,
// `prisma/seed.test.ts` só passa em máquina que não tenha as variáveis. Fixar
// torna a suíte independente do ambiente.
process.env.ADMIN_EMAIL = "admin@igreja.local";
process.env.ADMIN_PASSWORD = "admin123456";
