/**
 * Operação do ministério pelo líder (Fase 22 — decisão 4 do usuário; achados
 * #4, #8, #12 e #13 da auditoria de escalas).
 *
 * Antes:
 * - em escalas, bastava ser **membro** do ministério para o LIDER_MINISTERIO
 *   escrever; `MinisterioMembro.lider` e `user.ministeriosLiderados` eram
 *   ignorados (#4);
 * - em atividades, indisponibilidades, funções e geração de escalas, o líder
 *   via os botões e levava 403, mesmo no ministério que lidera (#8);
 * - `/app/escalas/:id/editar` mostrava a equipe de qualquer ministério (#12);
 * - dava para marcar indisponibilidade de quem não é do ministério e atribuir
 *   função de outro ministério (#13).
 *
 * Regra: ADMIN, PASTOR e SECRETARIO operam qualquer ministério; o
 * LIDER_MINISTERIO opera só onde `lider = true`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../tests/helpers/db";
import type { SessionUser } from "./session.types";

let cleanup: () => Promise<void>;
let esc: typeof import("./escalas.server");
let disp: typeof import("./disponibilidades.server");
let func: typeof import("./funcoesMinisterio.server");
let gerar: typeof import("./gerarEscalas.server");
let NotFoundError: typeof import("./errors").NotFoundError;

beforeAll(async () => {
  cleanup = await setupTestDb("ministerio_operacao");
  vi.resetModules();
  esc = await import("./escalas.server");
  disp = await import("./disponibilidades.server");
  func = await import("./funcoesMinisterio.server");
  gerar = await import("./gerarEscalas.server");
  ({ NotFoundError } = await import("./errors"));
});
afterAll(async () => {
  await cleanup();
});

let louvor = "";
let kids = "";
let liderLouvor: SessionUser;
let integranteKids = "";
let integranteLouvor = "";

beforeEach(async () => {
  await prismaTest.escalaVoluntario.deleteMany();
  await prismaTest.escala.deleteMany();
  await prismaTest.indisponibilidadeMembro.deleteMany();
  await prismaTest.atividadeMinisterio.deleteMany();
  await prismaTest.ministerioMembro.deleteMany();
  await prismaTest.funcaoMinisterio.deleteMany();
  await prismaTest.membro.updateMany({ data: { discipuladorId: null } });
  await prismaTest.membro.deleteMany();
  await prismaTest.ministerio.deleteMany();

  louvor = (await prismaTest.ministerio.create({ data: { nome: "Louvor", diasEncontro: "DOM" } })).id;
  kids = (await prismaTest.ministerio.create({ data: { nome: "Kids", diasEncontro: "DOM" } })).id;

  // Líder do Louvor que é apenas membro comum do Kids.
  const l = await prismaTest.membro.create({ data: { nome: "Lider", tipo: "MEMBRO_ATIVO", cargo: "LIDER_MINISTERIO" } });
  await prismaTest.ministerioMembro.create({ data: { membroId: l.id, ministerioId: louvor, lider: true } });
  await prismaTest.ministerioMembro.create({ data: { membroId: l.id, ministerioId: kids, lider: false } });
  liderLouvor = { id: l.id, nome: l.nome, cargo: "LIDER_MINISTERIO", isDiscipulador: false, ministeriosLiderados: [louvor] };

  integranteLouvor = (await prismaTest.membro.create({ data: { nome: "Vocal", tipo: "MEMBRO_ATIVO" } })).id;
  await prismaTest.ministerioMembro.create({ data: { membroId: integranteLouvor, ministerioId: louvor } });
  integranteKids = (await prismaTest.membro.create({ data: { nome: "Tia Kids", tipo: "MEMBRO_ATIVO" } })).id;
  await prismaTest.ministerioMembro.create({ data: { membroId: integranteKids, ministerioId: kids } });
});

async function status(p: Promise<unknown>): Promise<number> {
  try {
    await p;
    return 200;
  } catch (e) {
    if (e instanceof Response) return e.status;
    if (e instanceof NotFoundError) return 404;
    throw e;
  }
}

const escala = (ministerioId: string) => ({
  ministerioId,
  titulo: "Domingo",
  data: "2026-03-01T00:00:00.000Z",
});

describe("escalas: líder escreve onde lidera, não onde só é membro (#4)", () => {
  it("cria escala no Louvor", async () => {
    expect(await status(esc.criarEscala(escala(louvor), liderLouvor))).toBe(200);
  });

  it("não cria escala no Kids, onde é membro comum", async () => {
    expect(await status(esc.criarEscala(escala(kids), liderLouvor))).toBe(403);
  });

  it("lista só as escalas dos ministérios que lidera", async () => {
    await prismaTest.escala.create({ data: { ...escala(louvor), data: new Date(escala(louvor).data) } });
    await prismaTest.escala.create({ data: { ...escala(kids), data: new Date(escala(kids).data) } });
    const lista = await esc.listarEscalas(liderLouvor);
    expect(lista.map((e) => e.ministerioId)).toEqual([louvor]);
  });

  it("não abre escala de outro ministério: 404 (#12)", async () => {
    const e = await prismaTest.escala.create({ data: { ...escala(kids), data: new Date(escala(kids).data) } });
    expect(await status(esc.buscarEscala(e.id, liderLouvor))).toBe(404);
  });
});

describe("operação do ministério pelo líder (#8)", () => {
  it("gera escalas, marca indisponibilidade e cria função no Louvor", async () => {
    await prismaTest.funcaoMinisterio.create({ data: { ministerioId: louvor, nome: "Vocal" } });
    await disp.gerarCultosRecorrentes(louvor, 3, 2026, liderLouvor);
    expect(await status(gerar.gerarEscalasMes(louvor, 3, 2026, liderLouvor))).toBe(200);
    expect(
      await status(
        disp.criarIndisponibilidade(
          { ministerioId: louvor, membroId: integranteLouvor, dataInicio: "2026-03-08", dataFim: "2026-03-08" },
          liderLouvor,
        ),
      ),
    ).toBe(200);
    expect(await status(func.criarFuncao(louvor, { nome: "Teclado" }, liderLouvor))).toBe(200);
  });

  it("não opera o Kids", async () => {
    expect(await status(gerar.gerarEscalasMes(kids, 3, 2026, liderLouvor))).toBe(403);
    expect(await status(disp.gerarCultosRecorrentes(kids, 3, 2026, liderLouvor))).toBe(403);
    expect(await status(func.criarFuncao(kids, { nome: "Teclado" }, liderLouvor))).toBe(403);
    expect(
      await status(
        disp.criarIndisponibilidade(
          { ministerioId: kids, membroId: integranteKids, dataInicio: "2026-03-08", dataFim: "2026-03-08" },
          liderLouvor,
        ),
      ),
    ).toBe(403);
  });

  it("não remove função nem atividade do Kids pelo id", async () => {
    const f = await prismaTest.funcaoMinisterio.create({ data: { ministerioId: kids, nome: "Recreação" } });
    expect(await status(func.removerFuncao(f.id, liderLouvor))).toBe(403);
    const a = await prismaTest.atividadeMinisterio.create({
      data: { ministerioId: kids, tipo: "ENSAIO", data: new Date("2026-03-01T00:00:00.000Z"), horario: "10:00" },
    });
    expect(await status(disp.removerAtividade(a.id, liderLouvor))).toBe(403);
  });
});

describe("consistência de ministério (#13)", () => {
  it("indisponibilidade só de quem é do ministério", async () => {
    const adm = await prismaTest.membro.create({ data: { nome: "Adm", tipo: "MEMBRO_ATIVO", cargo: "ADMIN" } });
    const admin: SessionUser = { id: adm.id, nome: "Adm", cargo: "ADMIN", isDiscipulador: false, ministeriosLiderados: [] };
    await expect(
      disp.criarIndisponibilidade(
        { ministerioId: louvor, membroId: integranteKids, dataInicio: "2026-03-08", dataFim: "2026-03-08" },
        admin,
      ),
    ).rejects.toThrow();
  });

  it("função atribuída tem de ser do mesmo ministério do vínculo", async () => {
    const adm = await prismaTest.membro.create({ data: { nome: "Adm", tipo: "MEMBRO_ATIVO", cargo: "ADMIN" } });
    const admin: SessionUser = { id: adm.id, nome: "Adm", cargo: "ADMIN", isDiscipulador: false, ministeriosLiderados: [] };
    const guitarraLouvor = await prismaTest.funcaoMinisterio.create({ data: { ministerioId: louvor, nome: "Guitarra" } });
    const vinculoKids = await prismaTest.ministerioMembro.findFirstOrThrow({ where: { membroId: integranteKids } });
    await expect(
      func.atribuirFuncaoMembro({ vinculoId: vinculoKids.id, funcaoId: guitarraLouvor.id }, admin),
    ).rejects.toThrow();
    const depois = await prismaTest.ministerioMembro.findUniqueOrThrow({ where: { id: vinculoKids.id } });
    expect(depois.funcaoId).toBeNull();
  });
});
