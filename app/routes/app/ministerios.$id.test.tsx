/**
 * Loader de `/app/ministerios/:id` (Fase 19 — F-05 do relatório de segurança).
 *
 * O loader não checava permissão nenhuma. Qualquer sessão, inclusive de membro
 * sem cargo, recebia os integrantes do ministério com o cargo de cada um, as
 * funções, as atividades e até 100 nomes de membros da igreja inteira (a lista
 * "disponíveis para adicionar"). Reabria, por outra porta, o vazamento fechado
 * em `/api/search` na Fase 7.
 *
 * Regra aplicada:
 * - sem cargo → 403;
 * - ADMIN, PASTOR, SECRETARIO, FINANCEIRO → leem qualquer ministério;
 * - LIDER_MINISTERIO → só os que lidera; nos outros, 404 (não confirma que existe);
 * - a lista de membros para adicionar só vai a quem pode adicionar.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../../tests/helpers/db";
import type { SessionUser } from "~/lib/session.types";

let cleanup: () => Promise<void>;
let loader: typeof import("./ministerios.$id").loader;

beforeAll(async () => {
  cleanup = await setupTestDb("ministerios_id");
  vi.resetModules();
  loader = (await import("./ministerios.$id")).loader;
});

afterAll(async () => {
  await cleanup();
});

let louvorId = "";
let kidsId = "";

beforeEach(async () => {
  await prismaTest.ministerioMembro.deleteMany();
  await prismaTest.membro.updateMany({ data: { discipuladorId: null } });
  await prismaTest.membro.deleteMany();
  await prismaTest.ministerio.deleteMany();
  louvorId = (await prismaTest.ministerio.create({ data: { nome: "Louvor" } })).id;
  kidsId = (await prismaTest.ministerio.create({ data: { nome: "Kids" } })).id;
  const integrante = await prismaTest.membro.create({
    data: { nome: "Integrante Louvor", tipo: "MEMBRO_ATIVO" },
  });
  await prismaTest.ministerioMembro.create({
    data: { membroId: integrante.id, ministerioId: louvorId },
  });
  await prismaTest.membro.create({ data: { nome: "Avulso Da Igreja", tipo: "MEMBRO_ATIVO" } });
});

async function sessao(
  cargo: string | null,
  ministeriosLiderados: string[] = [],
): Promise<SessionUser> {
  const m = await prismaTest.membro.create({
    data: { nome: `Sessão ${cargo}`, tipo: "MEMBRO_ATIVO", cargo: cargo as never },
  });
  for (const ministerioId of ministeriosLiderados) {
    await prismaTest.ministerioMembro.create({
      data: { membroId: m.id, ministerioId, lider: true },
    });
  }
  return { id: m.id, nome: m.nome, cargo, isDiscipulador: false, ministeriosLiderados };
}

function args(user: SessionUser, id: string) {
  return {
    request: new Request(`http://localhost/app/ministerios/${id}`),
    params: { id },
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

describe("ministerios.$id — loader", () => {
  it("membro sem cargo: 403", async () => {
    expect(await status(loader(args(await sessao(null), louvorId)))).toBe(403);
  });

  it.each(["ADMIN", "PASTOR", "SECRETARIO", "FINANCEIRO"])("%s lê o ministério", async (cargo) => {
    const r = await loader(args(await sessao(cargo), louvorId));
    expect(r.membros.map((m) => m.nome)).toContain("Integrante Louvor");
  });

  it("LIDER_MINISTERIO lê o ministério que lidera", async () => {
    const r = await loader(args(await sessao("LIDER_MINISTERIO", [louvorId]), louvorId));
    expect(r.membros.map((m) => m.nome)).toContain("Integrante Louvor");
  });

  it("LIDER_MINISTERIO de outro ministério: 404", async () => {
    const lider = await sessao("LIDER_MINISTERIO", [kidsId]);
    expect(await status(loader(args(lider, louvorId)))).toBe(404);
  });

  it("quem pode adicionar recebe a lista de disponíveis", async () => {
    const r = await loader(args(await sessao("SECRETARIO"), louvorId));
    expect(r.membrosDisponiveis.map((m) => m.nome)).toContain("Avulso Da Igreja");
  });

  it.each([
    ["FINANCEIRO", [] as string[]],
    ["LIDER_MINISTERIO", ["LOUVOR"]],
  ])("%s não recebe a lista de membros da igreja", async (cargo, liderados) => {
    const ids = liderados.map(() => louvorId);
    const r = await loader(args(await sessao(cargo, ids), louvorId));
    expect(r.membrosDisponiveis).toEqual([]);
    expect(JSON.stringify(r)).not.toContain("Avulso Da Igreja");
  });

  it("canEdit acompanha o que o service aceita", async () => {
    // O service (`assertCanManageMinisterios`) recusa LIDER_MINISTERIO; a tela
    // mostrava os botões de edição para ele mesmo assim, e cada clique dava 403.
    const lider = await loader(args(await sessao("LIDER_MINISTERIO", [louvorId]), louvorId));
    expect(lider.canEdit).toBe(false);
    const secretario = await loader(args(await sessao("SECRETARIO"), louvorId));
    expect(secretario.canEdit).toBe(true);
  });
});
