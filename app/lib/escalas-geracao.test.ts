/**
 * Geração e edição de escalas (Fase 22 — achados #1, #5, #6, #7 e #10 da
 * auditoria de escalas; decisão 4 do usuário).
 *
 * Antes:
 * - regerar o mês apagava toda escala automática do mês, inclusive as já
 *   realizadas, as confirmadas e as que o líder ajustou à mão (#1);
 * - apagar e recriar rodava fora de transação: uma falha no meio deixava o
 *   mês sem escalas (#5);
 * - o sorteio podia pôr a mesma pessoa em duas funções do mesmo culto e
 *   ignorava a função cadastrada do integrante (#6);
 * - `adicionarVoluntario` aceitava quem marcou indisponibilidade e escala já
 *   realizada ou cancelada (#7). Voluntário de fora do ministério continua
 *   aceito: a tela de nova escala oferece essa busca;
 * - escala CANCELADA podia voltar a PENDENTE (#10).
 *
 * Regra da regeração: só substitui escala automática **futura**, PENDENTE e
 * nunca editada. O resto fica, e a atividade que já tem escala não ganha outra.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../tests/helpers/db";
import type { SessionUser } from "./session.types";

let cleanup: () => Promise<void>;
let esc: typeof import("./escalas.server");
let gerar: typeof import("./gerarEscalas.server");
let NotFoundError: typeof import("./errors").NotFoundError;
let BusinessRuleError: typeof import("./errors").BusinessRuleError;

beforeAll(async () => {
  cleanup = await setupTestDb("escalas_geracao");
  vi.resetModules();
  esc = await import("./escalas.server");
  gerar = await import("./gerarEscalas.server");
  ({ NotFoundError, BusinessRuleError } = await import("./errors"));
});
afterAll(async () => {
  await cleanup();
});

// "Hoje" fixo em 15/03/2026, meio-dia em São Paulo. Só o Date é falso; os
// timers reais continuam (o Prisma depende deles).
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-15T15:00:00.000Z") });
});
afterEach(() => {
  vi.useRealTimers();
});

let ministerioId = "";
let admin: SessionUser;
let vocal = "";
let guitarra = "";
let membros: string[] = [];

const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);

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

  ministerioId = (await prismaTest.ministerio.create({ data: { nome: "Louvor", diasEncontro: "DOM" } })).id;
  const a = await prismaTest.membro.create({ data: { nome: "Admin", tipo: "MEMBRO_ATIVO", cargo: "ADMIN" } });
  admin = { id: a.id, nome: a.nome, cargo: "ADMIN", isDiscipulador: false, ministeriosLiderados: [] };
  vocal = (await prismaTest.funcaoMinisterio.create({ data: { ministerioId, nome: "Vocal" } })).id;
  guitarra = (await prismaTest.funcaoMinisterio.create({ data: { ministerioId, nome: "Guitarra" } })).id;
  membros = [];
  for (const nome of ["Ana", "Bia"]) {
    const m = await prismaTest.membro.create({ data: { nome, tipo: "MEMBRO_ATIVO" } });
    await prismaTest.ministerioMembro.create({ data: { membroId: m.id, ministerioId } });
    membros.push(m.id);
  }
});

async function culto(d: string) {
  await prismaTest.atividadeMinisterio.create({
    data: { ministerioId, membroId: admin.id, data: dia(d), tipo: "CULTO", horario: "19:00" },
  });
}

async function escalaAuto(d: string, extra: Record<string, unknown> = {}) {
  return prismaTest.escala.create({
    data: {
      ministerioId,
      titulo: "Culto — Louvor",
      data: dia(d),
      geradaAutomaticamente: true,
      ...extra,
    },
  });
}

describe("regerar substitui só escala futura, PENDENTE e nunca editada (#1)", () => {
  it("mantém a escala de data passada", async () => {
    await culto("2026-03-08");
    const passada = await escalaAuto("2026-03-08");
    const r = await gerar.gerarEscalasMes(ministerioId, 3, 2026, admin);
    expect(r.escalasCriadas).toBe(0);
    const todas = await prismaTest.escala.findMany();
    expect(todas.map((e) => e.id)).toEqual([passada.id]);
  });

  it("mantém a escala futura CONFIRMADA e não cria outra para o mesmo culto", async () => {
    await culto("2026-03-22");
    const confirmada = await escalaAuto("2026-03-22", { status: "CONFIRMADA" });
    await gerar.gerarEscalasMes(ministerioId, 3, 2026, admin);
    const todas = await prismaTest.escala.findMany();
    expect(todas.map((e) => e.id)).toEqual([confirmada.id]);
  });

  it("mantém a escala futura editada à mão", async () => {
    await culto("2026-03-22");
    const e = await escalaAuto("2026-03-22");
    await esc.editarEscala(e.id, { observacao: "Trazer o teclado" }, admin);
    await gerar.gerarEscalasMes(ministerioId, 3, 2026, admin);
    const todas = await prismaTest.escala.findMany();
    expect(todas.map((x) => x.id)).toEqual([e.id]);
  });

  it("adicionar ou remover voluntário também marca a escala como editada", async () => {
    await culto("2026-03-22");
    await culto("2026-03-29");
    const e1 = await escalaAuto("2026-03-22");
    const e2 = await escalaAuto("2026-03-29");
    await esc.adicionarVoluntario(e1.id, { membroId: membros[0]!, funcao: "Vocal" }, admin);
    const v = await prismaTest.escalaVoluntario.create({
      data: { escalaId: e2.id, membroId: membros[1]!, funcao: "Vocal" },
    });
    await esc.removerVoluntario(v.id, admin);
    await gerar.gerarEscalasMes(ministerioId, 3, 2026, admin);
    const ids = (await prismaTest.escala.findMany()).map((x) => x.id).sort();
    expect(ids).toEqual([e1.id, e2.id].sort());
  });

  it("substitui a escala futura PENDENTE nunca editada", async () => {
    await culto("2026-03-22");
    const antiga = await escalaAuto("2026-03-22");
    const r = await gerar.gerarEscalasMes(ministerioId, 3, 2026, admin);
    expect(r.escalasCriadas).toBe(1);
    const todas = await prismaTest.escala.findMany();
    expect(todas).toHaveLength(1);
    expect(todas[0]!.id).not.toBe(antiga.id);
  });

  it("não mexe na escala criada à mão", async () => {
    await culto("2026-03-22");
    const manual = await prismaTest.escala.create({
      data: { ministerioId, titulo: "Especial", data: dia("2026-03-22") },
    });
    await gerar.gerarEscalasMes(ministerioId, 3, 2026, admin);
    expect(await prismaTest.escala.findUnique({ where: { id: manual.id } })).not.toBeNull();
  });
});

describe("geração em transação (#5)", () => {
  it("se a criação falha, as escalas antigas continuam lá", async () => {
    await culto("2026-03-22");
    await culto("2026-03-29");
    const antigas = [await escalaAuto("2026-03-22"), await escalaAuto("2026-03-29")];
    // Dentro da transação, apagar funciona e criar falha: sem transação o mês
    // ficaria vazio.
    const { prisma } = await import("~/db/prisma.server");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- cliente da transação, só no teste
    type Tx = any;
    const original = prisma.$transaction.bind(prisma) as unknown as (fn: (tx: Tx) => Promise<unknown>) => Promise<unknown>;
    const spy = vi.spyOn(prisma, "$transaction").mockImplementation((async (fn: unknown) => {
      return original(async (tx: Tx) => {
        const proxy = new Proxy(tx, {
          get(alvo: Tx, prop) {
            if (prop === "escala") {
              return new Proxy(alvo.escala, {
                get(e: Tx, p) {
                  if (p === "create") return () => Promise.reject(new Error("falha simulada"));
                  return Reflect.get(e, p);
                },
              });
            }
            return Reflect.get(alvo, prop);
          },
        });
        return (fn as (t: Tx) => Promise<unknown>)(proxy);
      });
    }) as never);
    await expect(gerar.gerarEscalasMes(ministerioId, 3, 2026, admin)).rejects.toThrow("falha simulada");
    spy.mockRestore();
    const ids = (await prismaTest.escala.findMany()).map((e) => e.id).sort();
    expect(ids).toEqual(antigas.map((e) => e.id).sort());
  });
});

describe("sorteio (#6)", () => {
  it("não põe a mesma pessoa em duas funções do mesmo culto", async () => {
    await culto("2026-03-22");
    // Repete para não depender da sorte do Math.random.
    for (let i = 0; i < 15; i++) {
      await prismaTest.escalaVoluntario.deleteMany();
      await prismaTest.escala.deleteMany();
      await gerar.gerarEscalasMes(ministerioId, 3, 2026, admin);
      const vs = await prismaTest.escalaVoluntario.findMany();
      expect(vs).toHaveLength(2);
      expect(new Set(vs.map((v) => v.membroId)).size).toBe(2);
    }
  });

  it("deixa a função vaga em vez de repetir pessoa", async () => {
    await culto("2026-03-22");
    await prismaTest.ministerioMembro.deleteMany({ where: { membroId: membros[1]! } });
    await gerar.gerarEscalasMes(ministerioId, 3, 2026, admin);
    expect(await prismaTest.escalaVoluntario.count()).toBe(1);
  });

  it("integrante com função cadastrada só é sorteado para ela", async () => {
    await culto("2026-03-22");
    await prismaTest.ministerioMembro.updateMany({ where: { membroId: membros[0]! }, data: { funcaoId: guitarra } });
    await prismaTest.ministerioMembro.updateMany({ where: { membroId: membros[1]! }, data: { funcaoId: guitarra } });
    for (let i = 0; i < 10; i++) {
      await prismaTest.escalaVoluntario.deleteMany();
      await prismaTest.escala.deleteMany();
      await gerar.gerarEscalasMes(ministerioId, 3, 2026, admin);
      const vs = await prismaTest.escalaVoluntario.findMany();
      expect(vs.map((v) => v.funcaoId)).toEqual([guitarra]);
    }
    expect(vocal).toBeTruthy();
  });
});

async function codigo(p: Promise<unknown>): Promise<number> {
  try {
    await p;
    return 200;
  } catch (e) {
    if (e instanceof Response) return e.status;
    if (e instanceof NotFoundError) return 404;
    if (e instanceof BusinessRuleError) return 422;
    throw e;
  }
}

describe("adicionarVoluntario valida (#7)", () => {
  it("aceita voluntário de fora do ministério (a tela oferece essa busca)", async () => {
    const e = await escalaAuto("2026-03-22");
    const fora = await prismaTest.membro.create({ data: { nome: "Fora", tipo: "MEMBRO_ATIVO" } });
    expect(await codigo(esc.adicionarVoluntario(e.id, { membroId: fora.id, funcao: "Vocal" }, admin))).toBe(200);
  });

  it("recusa quem marcou indisponibilidade no dia", async () => {
    const e = await escalaAuto("2026-03-22");
    await prismaTest.indisponibilidadeMembro.create({
      data: {
        ministerioId,
        membroId: membros[0]!,
        dataInicio: dia("2026-03-22"),
        dataFim: new Date("2026-03-22T23:59:59.999Z"),
      },
    });
    expect(await codigo(esc.adicionarVoluntario(e.id, { membroId: membros[0]!, funcao: "Vocal" }, admin))).toBe(422);
  });

  it("recusa escala realizada ou cancelada, ao adicionar e ao remover", async () => {
    for (const status of ["REALIZADA", "CANCELADA"] as const) {
      const e = await escalaAuto("2026-03-22", { status });
      const v = await prismaTest.escalaVoluntario.create({
        data: { escalaId: e.id, membroId: membros[1]!, funcao: "Vocal" },
      });
      expect(await codigo(esc.adicionarVoluntario(e.id, { membroId: membros[0]!, funcao: "Vocal" }, admin))).toBe(422);
      expect(await codigo(esc.removerVoluntario(v.id, admin))).toBe(422);
    }
  });

  it("aceita integrante disponível em escala aberta", async () => {
    const e = await escalaAuto("2026-03-22");
    expect(await codigo(esc.adicionarVoluntario(e.id, { membroId: membros[0]!, funcao: "Vocal" }, admin))).toBe(200);
  });
});

describe("CANCELADA é terminal (#10)", () => {
  it("não volta a PENDENTE por atualizarStatus nem por editarEscala", async () => {
    const e = await escalaAuto("2026-03-22", { status: "CANCELADA" });
    expect(await codigo(esc.atualizarStatus(e.id, "PENDENTE", admin))).toBe(422);
    expect(await codigo(esc.editarEscala(e.id, { status: "CONFIRMADA" }, admin))).toBe(422);
  });
});
