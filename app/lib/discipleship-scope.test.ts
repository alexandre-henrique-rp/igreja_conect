/**
 * Testes de escopo de `assignDisciple` e `unassignDisciple` (Fase 7 / A1).
 *
 * As duas funções chamavam apenas `assertCanWriteMembers`, que só verifica se o
 * autor tem *algum* cargo. Nenhuma passava por `getMembroById`, que é onde o
 * escopo por discipulador é aplicado.
 *
 * Resultado: um `LIDER_MINISTERIO` podia trocar o discipulador de **qualquer**
 * membro da igreja, não só dos seus, bastando mudar o `:id` na URL. É IDOR
 * clássico: `updateMembro` era restrito, mas o vínculo de discipulado não.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../tests/helpers/db";
import type { SessionUser } from "./session.types";

let cleanup: () => Promise<void>;
let assignDisciple: typeof import("./discipleship.server").assignDisciple;
let unassignDisciple: typeof import("./discipleship.server").unassignDisciple;
let NotFoundError: typeof import("./errors").NotFoundError;

beforeAll(async () => {
  cleanup = await setupTestDb();
  vi.resetModules();
  const mod = await import("./discipleship.server");
  assignDisciple = mod.assignDisciple;
  unassignDisciple = mod.unassignDisciple;
  NotFoundError = (await import("./errors")).NotFoundError;
});

afterAll(async () => {
  await cleanup();
});

beforeEach(async () => {
  await prismaTest.membro.updateMany({ data: { discipuladorId: null } });
  await prismaTest.membro.deleteMany();
});

async function makeMembro(opts: {
  nome: string;
  cargo?: "ADMIN" | "LIDER_MINISTERIO" | null;
  discipuladorId?: string | null;
  isDiscipulador?: boolean;
}) {
  return prismaTest.membro.create({
    data: {
      nome: opts.nome,
      tipo: "MEMBRO_ATIVO",
      cargo: opts.cargo ?? null,
      discipuladorId: opts.discipuladorId ?? null,
      isDiscipulador: opts.isDiscipulador ?? false,
    },
  });
}

function comoUsuario(id: string, cargo: SessionUser["cargo"]): SessionUser {
  return { id, nome: "Autor", cargo };
}

describe("assignDisciple — escopo por discipulador", () => {
  it("LIDER não reatribui membro que não é discípulo seu", async () => {
    const lider = await makeMembro({ nome: "Líder", cargo: "LIDER_MINISTERIO", isDiscipulador: true });
    const outroLider = await makeMembro({ nome: "Outro Líder", isDiscipulador: true });
    // Membro de outra árvore: não tem o líder como discipulador.
    const alheio = await makeMembro({ nome: "Alheio", discipuladorId: outroLider.id });

    await expect(
      assignDisciple(lider.id, alheio.id, comoUsuario(lider.id, "LIDER_MINISTERIO")),
    ).rejects.toThrow(NotFoundError);

    const depois = await prismaTest.membro.findUnique({ where: { id: alheio.id } });
    expect(depois?.discipuladorId).toBe(outroLider.id);
  });

  it("LIDER reatribui o próprio discípulo", async () => {
    const lider = await makeMembro({ nome: "Líder", cargo: "LIDER_MINISTERIO", isDiscipulador: true });
    const destino = await makeMembro({ nome: "Destino", isDiscipulador: true });
    const meu = await makeMembro({ nome: "Meu Discípulo", discipuladorId: lider.id });

    const r = await assignDisciple(
      destino.id,
      meu.id,
      comoUsuario(lider.id, "LIDER_MINISTERIO"),
    );
    expect(r.discipuladorId).toBe(destino.id);
  });

  it("ADMIN reatribui qualquer membro", async () => {
    const admin = await makeMembro({ nome: "Admin", cargo: "ADMIN" });
    const destino = await makeMembro({ nome: "Destino", isDiscipulador: true });
    const alheio = await makeMembro({ nome: "Alheio" });

    const r = await assignDisciple(destino.id, alheio.id, comoUsuario(admin.id, "ADMIN"));
    expect(r.discipuladorId).toBe(destino.id);
  });
});

describe("unassignDisciple — escopo por discipulador", () => {
  it("LIDER não desvincula membro que não é discípulo seu", async () => {
    const lider = await makeMembro({ nome: "Líder", cargo: "LIDER_MINISTERIO", isDiscipulador: true });
    const outroLider = await makeMembro({ nome: "Outro Líder", isDiscipulador: true });
    const alheio = await makeMembro({ nome: "Alheio", discipuladorId: outroLider.id });

    await expect(
      unassignDisciple(alheio.id, comoUsuario(lider.id, "LIDER_MINISTERIO")),
    ).rejects.toThrow(NotFoundError);

    const depois = await prismaTest.membro.findUnique({ where: { id: alheio.id } });
    expect(depois?.discipuladorId).toBe(outroLider.id);
  });

  it("LIDER desvincula o próprio discípulo", async () => {
    const lider = await makeMembro({ nome: "Líder", cargo: "LIDER_MINISTERIO", isDiscipulador: true });
    const meu = await makeMembro({ nome: "Meu Discípulo", discipuladorId: lider.id });

    const r = await unassignDisciple(meu.id, comoUsuario(lider.id, "LIDER_MINISTERIO"));
    expect(r.discipuladorId).toBeNull();
  });

  it("ADMIN desvincula qualquer membro", async () => {
    const admin = await makeMembro({ nome: "Admin", cargo: "ADMIN" });
    const outroLider = await makeMembro({ nome: "Outro Líder", isDiscipulador: true });
    const alheio = await makeMembro({ nome: "Alheio", discipuladorId: outroLider.id });

    const r = await unassignDisciple(alheio.id, comoUsuario(admin.id, "ADMIN"));
    expect(r.discipuladorId).toBeNull();
  });
});
