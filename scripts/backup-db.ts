/**
 * Backup do banco SQLite.
 *
 * `import "dotenv/config"` é obrigatório: `tsx` não carrega `.env` sozinho, ao
 * contrário do Vite usado por `npm run dev`. Sem isso o script caía no fallback
 * `./prisma/dev.db` e fazia backup de um banco diferente do que a aplicação usa,
 * o que dá a falsa impressão de ter backup.
 */
import "dotenv/config";
import { existsSync, mkdirSync, copyFileSync, statSync } from "node:fs";
import { dirname } from "node:path";

const databaseUrl = process.env.DATABASE_URL ?? "file:./prisma/dev.db";

// file:./path → path absoluto/relativo
// file:/app/data/prod.db → /app/data/prod.db
const dbPath = databaseUrl.replace(/^file:\/\//, "").replace(/^file:/, "");

if (!process.env.DATABASE_URL) {
  console.warn(
    `[backup] DATABASE_URL não definida; usando fallback ${dbPath}. ` +
      `Confirme que é o banco certo antes de confiar neste backup.`,
  );
}

if (!existsSync(dbPath)) {
  // Mantém exit 0 porque o primeiro deploy roda sem banco ainda, mas diz qual
  // caminho foi tentado para não esconder um DATABASE_URL errado.
  console.log(`Banco não encontrado em ${dbPath}, nada para fazer backup.`);
  process.exit(0);
}

const now = new Date();
const timestamp = now.toISOString().replace(/[:.]/g, "-");
const backupDir = databaseUrl.startsWith("file:/app/data")
  ? "/app/data/backups"
  : `${dirname(dbPath)}/backups`;

if (!existsSync(backupDir)) {
  mkdirSync(backupDir, { recursive: true });
}

const backupPath = `${backupDir}/prod-${timestamp}.db`;
copyFileSync(dbPath, backupPath);
const bytes = statSync(backupPath).size;
console.log(`Backup criado: ${backupPath} (origem ${dbPath}, ${bytes} bytes)`);
