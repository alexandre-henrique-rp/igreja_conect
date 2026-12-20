/**
 * Teste de prisma/seed.ts (S00-T13).
 *
 * Verifica idempotência: rodar 2x não duplica ADMIN.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import { prismaTest, resetTestDb, setupTestDb } from "../tests/helpers/db";
import { runSeed } from "./seed";

let cleanup: () => Promise<void>;
let consoleLogSpy: ReturnType<typeof vi.spyOn>;

beforeAll(async () => {
  cleanup = await setupTestDb();
  consoleLogSpy = vi.spyOn(console, "log").mockImplementation(() => {});
});

afterAll(async () => {
  await prismaTest.$disconnect();
  await cleanup();
  consoleLogSpy.mockRestore();
});

beforeEach(async () => {
  // `runSeed()` passou a criar muito mais que o ADMIN (ministérios, alertas,
  // lançamentos...). Apagar só `membro` viola as foreign keys dessas tabelas,
  // então o reset compartilhado é usado no lugar.
  await resetTestDb();
  consoleLogSpy.mockClear();
});

describe("prisma/seed", () => {
  // `runSeed()` cria ministérios, caixas e centenas de lançamentos com
  // `create` individuais, cada um num commit próprio do SQLite, então passa de
  // 5s. A lentidão do seed está registrada em findings.md; aqui só se concede o
  // tempo necessário.
  it("1ª execução cria ADMIN", { timeout: 30_000 }, async () => {
    await runSeed();
    const admin = await prismaTest.membro.findFirst({ where: { cargo: "ADMIN" } });
    expect(admin).not.toBeNull();
    expect(admin!.email).toBe("admin@igreja.local");
    expect(admin!.senhaHash).toMatch(/^\$2/);
    expect(admin!.tipo).toBe("MEMBRO_ATIVO");
  });

  it("2ª execução NÃO duplica o ADMIN (idempotência via upsert)", { timeout: 60_000 }, async () => {
    await runSeed();
    const first = await prismaTest.membro.findMany({ where: { cargo: "ADMIN" } });
    expect(first).toHaveLength(1);

    await runSeed();
    const second = await prismaTest.membro.findMany({ where: { cargo: "ADMIN" } });
    expect(second).toHaveLength(1);

    // O seed passou a usar `upsert` (`prisma/seed.ts:297`) e não loga mais
    // "ADMIN já existe". Comparar o id é uma verificação mais forte que a
    // mensagem: prova que o registro foi reaproveitado, não recriado.
    expect(second[0].id).toBe(first[0].id);
  });
});
