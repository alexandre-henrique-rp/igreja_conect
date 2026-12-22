/**
 * Datas de escalas, atividades e indisponibilidades (Fase 21 — #2 e #3 da
 * auditoria de escalas).
 *
 * Atividades e indisponibilidades eram gravadas em meia-noite **local**
 * (`new Date("YYYY-MM-DD" + "T00:00:00")`) e o mês era montado com
 * `new Date(ano, mes - 1, 1)`. Numa máquina em −03 isso dá 03:00Z; num
 * servidor em UTC, 00:00Z. Já o formulário de escala grava meia-noite UTC.
 * Duas convenções na mesma coluna: regerar o mês duplicava a escala do dia 1
 * e apagava a do dia 1 do mês seguinte.
 *
 * O teste força o processo em −03, onde o erro aparece.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../tests/helpers/db";
import type { SessionUser } from "./session.types";

let cleanup: () => Promise<void>;
let disp: typeof import("./disponibilidades.server");
let gerar: typeof import("./gerarEscalas.server");
let tzOriginal: string | undefined;

beforeAll(async () => {
  tzOriginal = process.env.TZ;
  process.env.TZ = "America/Sao_Paulo";
  cleanup = await setupTestDb("escalas_datas");
  vi.resetModules();
  disp = await import("./disponibilidades.server");
  gerar = await import("./gerarEscalas.server");
});

afterAll(async () => {
  await cleanup();
  if (tzOriginal === undefined) delete process.env.TZ;
  else process.env.TZ = tzOriginal;
});

// A geração só cria escala de hoje em diante (Fase 22). Os meses testados
// (março e abril de 2026) precisam estar no futuro: "hoje" é fixado em
// 15/02/2026. Só o Date é falso; os timers reais continuam (o Prisma usa).
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-02-15T15:00:00.000Z") });
});
afterEach(() => {
  vi.useRealTimers();
});

let ministerioId = "";
let membroId = "";
let admin: SessionUser;

beforeEach(async () => {
  await prismaTest.escalaVoluntario.deleteMany();
  await prismaTest.escala.deleteMany();
  await prismaTest.indisponibilidadeMembro.deleteMany();
  await prismaTest.atividadeMinisterio.deleteMany();
  await prismaTest.funcaoMinisterio.deleteMany();
  await prismaTest.ministerioMembro.deleteMany();
  await prismaTest.membro.updateMany({ data: { discipuladorId: null } });
  await prismaTest.membro.deleteMany();
  await prismaTest.ministerio.deleteMany();

  ministerioId = (
    await prismaTest.ministerio.create({
      data: { nome: "Louvor", diasEncontro: "DOM", horarioPadrao: "19:00" },
    })
  ).id;
  const a = await prismaTest.membro.create({ data: { nome: "Admin", tipo: "MEMBRO_ATIVO", cargo: "ADMIN" } });
  admin = { id: a.id, nome: a.nome, cargo: "ADMIN", isDiscipulador: false, ministeriosLiderados: [] };
  membroId = (await prismaTest.membro.create({ data: { nome: "Vocal", tipo: "MEMBRO_ATIVO" } })).id;
  await prismaTest.ministerioMembro.create({ data: { membroId, ministerioId } });
  await prismaTest.funcaoMinisterio.create({ data: { ministerioId, nome: "Vocal" } });
});

const iso = (d: Date) => d.toISOString();

describe("gravação em meia-noite UTC", () => {
  it("atividade do dia 01/03 é gravada em 00:00Z", async () => {
    await disp.criarAtividade(
      { ministerioId, membroId, data: "2026-03-01", tipo: "ENSAIO", horario: "19:00" } as never,
      admin,
    );
    const [a] = await prismaTest.atividadeMinisterio.findMany();
    expect(iso(a!.data)).toBe("2026-03-01T00:00:00.000Z");
  });

  it("indisponibilidade cobre do começo do primeiro ao fim do último dia, em UTC", async () => {
    await disp.criarIndisponibilidade(
      { ministerioId, membroId, dataInicio: "2026-03-01", dataFim: "2026-03-02" } as never,
      admin,
    );
    const [i] = await prismaTest.indisponibilidadeMembro.findMany();
    expect(iso(i!.dataInicio)).toBe("2026-03-01T00:00:00.000Z");
    expect(iso(i!.dataFim)).toBe("2026-03-02T23:59:59.999Z");
  });

  it("cultos recorrentes caem nos domingos certos e em 00:00Z", async () => {
    await disp.gerarCultosRecorrentes(ministerioId, 3, 2026, admin);
    const datas = (await prismaTest.atividadeMinisterio.findMany({ orderBy: { data: "asc" } })).map((a) => iso(a.data));
    // Março de 2026: domingos 1, 8, 15, 22 e 29.
    expect(datas).toEqual([
      "2026-03-01T00:00:00.000Z",
      "2026-03-08T00:00:00.000Z",
      "2026-03-15T00:00:00.000Z",
      "2026-03-22T00:00:00.000Z",
      "2026-03-29T00:00:00.000Z",
    ]);
  });

  it("gerar cultos recorrentes de novo não duplica", async () => {
    await disp.gerarCultosRecorrentes(ministerioId, 3, 2026, admin);
    await disp.gerarCultosRecorrentes(ministerioId, 3, 2026, admin);
    expect(await prismaTest.atividadeMinisterio.count()).toBe(5);
  });
});

describe("faixa do mês", () => {
  it("listar atividades de março inclui o dia 1 e exclui 01/04", async () => {
    for (const data of ["2026-03-01", "2026-03-31", "2026-04-01"]) {
      await disp.criarAtividade({ ministerioId, membroId, data, tipo: "ENSAIO", horario: "19:00" } as never, admin);
    }
    const lista = await disp.listarAtividades(ministerioId, undefined, 3, 2026);
    expect(lista.map((a) => iso(a.data)).sort()).toEqual([
      "2026-03-01T00:00:00.000Z",
      "2026-03-31T00:00:00.000Z",
    ]);
  });

  it("regerar escalas do mês não duplica a do dia 1 nem apaga a do mês seguinte", async () => {
    await disp.gerarCultosRecorrentes(ministerioId, 3, 2026, admin);
    await disp.gerarCultosRecorrentes(ministerioId, 4, 2026, admin);
    await gerar.gerarEscalasMes(ministerioId, 4, 2026, admin);
    const abrilAntes = await prismaTest.escala.count({
      where: { data: { gte: new Date("2026-04-01T00:00:00.000Z") } },
    });

    await gerar.gerarEscalasMes(ministerioId, 3, 2026, admin);
    await gerar.gerarEscalasMes(ministerioId, 3, 2026, admin);

    const dia1 = await prismaTest.escala.count({ where: { data: new Date("2026-03-01T00:00:00.000Z") } });
    expect(dia1).toBe(1);
    const abrilDepois = await prismaTest.escala.count({
      where: { data: { gte: new Date("2026-04-01T00:00:00.000Z") } },
    });
    expect(abrilDepois).toBe(abrilAntes);
  });

  it("membro indisponível no dia não é sorteado, e só nesse dia", async () => {
    await disp.gerarCultosRecorrentes(ministerioId, 3, 2026, admin);
    await disp.criarIndisponibilidade(
      { ministerioId, membroId, dataInicio: "2026-03-01", dataFim: "2026-03-01" } as never,
      admin,
    );
    await gerar.gerarEscalasMes(ministerioId, 3, 2026, admin);
    const escalas = await prismaTest.escala.findMany({
      orderBy: { data: "asc" },
      include: { voluntarios: true },
    });
    expect(escalas[0]!.data.toISOString()).toBe("2026-03-01T00:00:00.000Z");
    expect(escalas[0]!.voluntarios).toHaveLength(0);
    expect(escalas[1]!.voluntarios).toHaveLength(1);
  });
});
