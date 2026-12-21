/**
 * Retenção da trilha de auditoria (Fase 13).
 *
 * `AuditLog.membro` estava com `onDelete: Cascade`: apagar um membro apagava
 * junto todo o histórico de ações sobre ele. É exatamente o contrário do que
 * uma trilha de auditoria serve — a evidência de que o registro existiu e foi
 * manipulado precisa sobreviver à exclusão, inclusive para provar o
 * atendimento de um pedido de eliminação (LGPD art. 18, VI).
 *
 * Com `SetNull`, o vínculo com o titular é cortado (o log deixa de apontar
 * para um dado pessoal) e o evento permanece.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../tests/helpers/db";

let cleanup: () => Promise<void>;
let logAction: typeof import("./audit.server").logAction;

beforeAll(async () => {
  cleanup = await setupTestDb("audit_retencao");
  vi.resetModules();
  const mod = await import("./audit.server");
  logAction = mod.logAction;
});

afterAll(async () => {
  await cleanup();
});

describe("AuditLog — retenção após exclusão do membro", () => {
  it("apagar o membro preserva o log e zera apenas o vínculo", async () => {
    const membro = await prismaTest.membro.create({
      data: {
        nome: "Alvo Auditoria",
        email: "alvo-auditoria@igreja.local",
        tipo: "MEMBRO_ATIVO",
      },
    });

    await logAction({
      membroId: membro.id,
      event: "membro.update",
      actorId: membro.id,
      actorRole: "ADMIN",
      details: JSON.stringify({ campo: "nome" }),
      ip: "203.0.113.7",
    });

    const antes = await prismaTest.auditLog.findMany({
      where: { membroId: membro.id },
    });
    expect(antes).toHaveLength(1);
    const logId = antes[0]!.id;

    await prismaTest.membro.delete({ where: { id: membro.id } });

    const depois = await prismaTest.auditLog.findUnique({
      where: { id: logId },
    });
    expect(depois).not.toBeNull();
    expect(depois!.event).toBe("membro.update");
    expect(depois!.membroId).toBeNull();
    // O que identificava o titular some; o resto da evidência fica.
    expect(depois!.actorRole).toBe("ADMIN");
    expect(depois!.details).toBe(JSON.stringify({ campo: "nome" }));
  });
});
