/**
 * Regras de célula (Fase 24 — #4 e #8 da Fase 16, parte 1).
 *
 * Antes:
 * - #4: RN-CEL-01 diz que o líder precisa pertencer a pelo menos um
 *   ministério, e nada conferia;
 * - #8: vincular o mesmo membro duas vezes ao mesmo tempo (duplo clique)
 *   passava pela checagem e estourava P2002 → página 500; e o P2002 do nome
 *   da célula aparecia como "já lidera outra célula" nas rotas.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../tests/helpers/db";
import type { SessionUser } from "./session.types";

let cleanup: () => Promise<void>;
let cel: typeof import("./celulas.server");
let BusinessRuleError: typeof import("./errors").BusinessRuleError;

beforeAll(async () => {
  cleanup = await setupTestDb("celulas_regras");
  vi.resetModules();
  cel = await import("./celulas.server");
  ({ BusinessRuleError } = await import("./errors"));
});
afterAll(async () => {
  await cleanup();
});

let admin: SessionUser;
let semMinisterio = "";
let comMinisterio = "";

beforeEach(async () => {
  await prismaTest.membroCelula.deleteMany();
  await prismaTest.celula.deleteMany();
  await prismaTest.ministerioMembro.deleteMany();
  await prismaTest.ministerio.deleteMany();
  await prismaTest.membro.updateMany({ data: { discipuladorId: null } });
  await prismaTest.membro.deleteMany();
  const a = await prismaTest.membro.create({ data: { nome: "Admin", tipo: "MEMBRO_ATIVO", cargo: "ADMIN" } });
  admin = { id: a.id, nome: a.nome, cargo: "ADMIN", isDiscipulador: false, ministeriosLiderados: [] };
  semMinisterio = (await prismaTest.membro.create({ data: { nome: "Solto", tipo: "MEMBRO_ATIVO" } })).id;
  comMinisterio = (await prismaTest.membro.create({ data: { nome: "Servo", tipo: "MEMBRO_ATIVO" } })).id;
  const min = await prismaTest.ministerio.create({ data: { nome: "Louvor", diasEncontro: "DOM" } });
  await prismaTest.ministerioMembro.create({ data: { membroId: comMinisterio, ministerioId: min.id } });
});

describe("RN-CEL-01: líder precisa estar em algum ministério (#4)", () => {
  it("criar com líder sem ministério: BusinessRuleError", async () => {
    await expect(cel.criarCelula({ nome: "Esperança", liderId: semMinisterio }, admin)).rejects.toBeInstanceOf(
      BusinessRuleError,
    );
  });

  it("editar trocando para líder sem ministério: BusinessRuleError", async () => {
    const c = await cel.criarCelula({ nome: "Fé", liderId: comMinisterio }, admin);
    await expect(cel.editarCelula(c.id, { liderId: semMinisterio }, admin)).rejects.toBeInstanceOf(
      BusinessRuleError,
    );
  });

  it("líder em ministério: aceito", async () => {
    const c = await cel.criarCelula({ nome: "Amor", liderId: comMinisterio }, admin);
    expect(c.lider?.id).toBe(comMinisterio);
  });

  it("líder que já lidera outra célula: mensagem certa, antes de bater no banco", async () => {
    await cel.criarCelula({ nome: "Paz", liderId: comMinisterio }, admin);
    await expect(cel.criarCelula({ nome: "Graça", liderId: comMinisterio }, admin)).rejects.toThrow(
      /já lidera/,
    );
  });
});

describe("vincular duas vezes ao mesmo tempo (#8)", () => {
  it("duplo clique: um vincula, o outro recebe BusinessRuleError (não P2002)", async () => {
    const c = await cel.criarCelula({ nome: "Alegria" }, admin);
    const r = await Promise.allSettled([
      cel.vincularMembro(c.id, comMinisterio, admin),
      cel.vincularMembro(c.id, comMinisterio, admin),
    ]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const falha = r.find((x) => x.status === "rejected") as PromiseRejectedResult;
    expect(falha.reason).toBeInstanceOf(BusinessRuleError);
    expect(await prismaTest.membroCelula.count()).toBe(1);
  });
});
