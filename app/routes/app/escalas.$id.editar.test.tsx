/**
 * Loader de `/app/escalas/:id/editar` segue a regra de escrita do service.
 *
 * Regressão da Fase 14: o SECRETARIO passou a escrever escalas no service e na
 * listagem, mas esta rota tinha a própria lista de cargos (`CARGOS_EDITAR`,
 * sem SECRETARIO) e devolvia 403 antes de chegar ao service. Sétimo caso de
 * regra duplicada no projeto; desta vez a correção anterior é que deixou a
 * cópia para trás.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../../tests/helpers/db";
import type { SessionUser } from "~/lib/session.types";

let cleanup: () => Promise<void>;
let loader: typeof import("./escalas.$id.editar").loader;

beforeAll(async () => {
  cleanup = await setupTestDb("escalas_editar");
  vi.resetModules();
  loader = (await import("./escalas.$id.editar")).loader;
});

afterAll(async () => {
  await cleanup();
});

let escalaId = "";

beforeEach(async () => {
  await prismaTest.escalaVoluntario.deleteMany();
  await prismaTest.escala.deleteMany();
  await prismaTest.ministerioMembro.deleteMany();
  await prismaTest.membro.deleteMany();
  await prismaTest.ministerio.deleteMany();
  const ministerio = await prismaTest.ministerio.create({ data: { nome: "Louvor" } });
  const escala = await prismaTest.escala.create({
    data: {
      ministerioId: ministerio.id,
      titulo: "Culto de domingo",
      data: new Date("2026-03-01T00:00:00.000Z"),
    },
  });
  escalaId = escala.id;
});

async function sessao(cargo: string | null): Promise<SessionUser> {
  const m = await prismaTest.membro.create({
    data: { nome: `Usuário ${cargo}`, tipo: "MEMBRO_ATIVO", cargo: cargo as never },
  });
  return { id: m.id, nome: m.nome, cargo, isDiscipulador: false, ministeriosLiderados: [] };
}

function args(user: SessionUser) {
  return {
    request: new Request(`http://localhost/app/escalas/${escalaId}/editar`),
    params: { id: escalaId },
    context: { get: () => user },
  } as unknown as Parameters<typeof loader>[0];
}

async function status(p: Promise<unknown>): Promise<number> {
  try {
    await p;
    return 200;
  } catch (e) {
    if (e instanceof Response) return e.status;
    throw e;
  }
}

describe("escalas.$id.editar — loader", () => {
  it.each(["ADMIN", "PASTOR", "SECRETARIO"])("%s abre a edição", async (cargo) => {
    const result = await loader(args(await sessao(cargo)));
    expect(result.escala.id).toBe(escalaId);
  });

  it("FINANCEIRO não edita (matriz: só leitura)", async () => {
    expect(await status(loader(args(await sessao("FINANCEIRO"))))).toBe(403);
  });

  it("sem cargo não edita", async () => {
    expect(await status(loader(args(await sessao(null))))).toBe(403);
  });
});
