import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Configuração do Vitest para Igreja Conect.
 *
 * Alias `~/*` → `./app/*` espelha o tsconfig.json.
 * Setup global carrega dotenv + helpers de DB in-memory.
 * Ambiente Node (não jsdom) — testes de lib/services são server-only.
 *
 * @see tests/setup.ts
 */
export default defineConfig({
  resolve: {
    alias: {
      "~": resolve(__dirname, "./app"),
    },
  },
  test: {
    globals: false,
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    fileParallelism: false,
    // `setupTestDb` aplica as migrações num banco novo dentro do `beforeAll`.
    // Na primeira execução de um nome novo isso passou de 10 s (o padrão) mais
    // de uma vez, e o arquivo inteiro era pulado com "Hook timed out" — o que
    // parece falha de teste sem ser. 30 s cobre a migração sem esconder um
    // `beforeAll` realmente travado.
    hookTimeout: 30_000,
    include: [
      "app/**/*.test.ts",
      "app/**/*.test.tsx",
      "tests/**/*.test.ts",
      "prisma/**/*.test.ts",
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json-summary"],
      include: [
        "app/lib/**/*.ts",
        "app/db/**/*.ts",
        "app/api/**/*.ts",
        "prisma/seed.ts",
      ],
      exclude: [
        "**/*.test.ts",
        "**/*.config.ts",
        "**/types/**",
      ],
    },
  },
});
