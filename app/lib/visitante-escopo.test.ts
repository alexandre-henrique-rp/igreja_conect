/**
 * Visitante: escopo de quem acolhe, cadastro atômico e KPIs no escopo
 * (Fase 24 — S7, S8 e S9 da auditoria; decisão 3 do usuário).
 *
 * Antes:
 * - S8: o líder de ministério que cadastrava um visitante, ou que era o
 *   responsável pelo acolhimento, recebia 404 ao abrir a ficha: o escopo
 *   restrito só cobria a si mesmo, discípulos e ministérios liderados;
 * - S7: o visitante (com o alerta) e o consentimento com a primeira visita
 *   eram gravados em duas transações; uma falha na segunda deixava o visitante
 *   sem consentimento registrado nem linha do tempo;
 * - S9: os KPIs da lista de visitantes contavam a igreja inteira para quem só
 *   vê parte dela.
 *
 * Decisão: o escopo inclui os visitantes de quem a pessoa é responsável pelo
 * acolhimento. Quando um cargo restrito cadastra sem escolher responsável, ele
 * mesmo vira o responsável.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../tests/helpers/db";
import type { SessionUser } from "./session.types";

let cleanup: () => Promise<void>;
let acolh: typeof import("./acolhimento.server");
let membros: typeof import("./members.server");

beforeAll(async () => {
  cleanup = await setupTestDb("visitante_escopo");
  vi.resetModules();
  acolh = await import("./acolhimento.server");
  membros = await import("./members.server");
});
afterAll(async () => {
  await cleanup();
});

let lider: SessionUser;
let admin: SessionUser;

beforeEach(async () => {
  await prismaTest.alertaDestinatario.deleteMany();
  await prismaTest.alerta.deleteMany();
  await prismaTest.registroAcolhimento.deleteMany();
  await prismaTest.ministerioMembro.deleteMany();
  await prismaTest.membro.updateMany({ data: { discipuladorId: null, responsavelAcolhimentoId: null } });
  await prismaTest.membro.deleteMany();
  const l = await prismaTest.membro.create({ data: { nome: "Lider", tipo: "MEMBRO_ATIVO", cargo: "LIDER_MINISTERIO" } });
  lider = { id: l.id, nome: l.nome, cargo: "LIDER_MINISTERIO", isDiscipulador: false, ministeriosLiderados: [] };
  const a = await prismaTest.membro.create({ data: { nome: "Admin", tipo: "MEMBRO_ATIVO", cargo: "ADMIN" } });
  admin = { id: a.id, nome: a.nome, cargo: "ADMIN", isDiscipulador: false, ministeriosLiderados: [] };
});

const visitante = (nome: string, extra: Record<string, unknown> = {}) => ({
  base: { nome, tipo: "VISITANTE" as const },
  consentimentoContato: true,
  ...extra,
});

describe("S8: quem acolhe vê o visitante", () => {
  it("líder cadastra sem escolher responsável: vira o responsável e abre a ficha", async () => {
    const v = await acolh.criarVisitante(visitante("Joana") as never, lider);
    const salvo = await prismaTest.membro.findUnique({ where: { id: v.id } });
    expect(salvo!.responsavelAcolhimentoId).toBe(lider.id);
    await expect(membros.getMembroById(v.id, lider)).resolves.toBeTruthy();
  });

  it("ADMIN cadastra sem responsável: continua sem responsável (escopo amplo)", async () => {
    const v = await acolh.criarVisitante(visitante("Pedro") as never, admin);
    expect((await prismaTest.membro.findUnique({ where: { id: v.id } }))!.responsavelAcolhimentoId).toBeNull();
  });

  it("visitante de quem o líder é responsável aparece na lista e abre", async () => {
    const v = await acolh.criarVisitante(visitante("Ana", { responsavelAcolhimentoId: lider.id }) as never, admin);
    const lista = await membros.listMembros({ tipo: "VISITANTE", page: 1, pageSize: 20 } as never, lider);
    expect(lista.items.map((m) => m.id)).toContain(v.id);
    await expect(membros.getMembroById(v.id, lider)).resolves.toBeTruthy();
  });

  it("visitante de outro responsável continua fora do escopo do líder", async () => {
    const v = await acolh.criarVisitante(visitante("Rui", { responsavelAcolhimentoId: admin.id }) as never, admin);
    await expect(membros.getMembroById(v.id, lider)).rejects.toThrow();
  });
});

describe("S7: cadastro do visitante numa transação só", () => {
  it("se gravar a primeira visita falha, o visitante não fica criado pela metade", async () => {
    await expect(
      acolh.criarVisitante(visitante("Meio Cadastro", { dataPrimeiraVisita: new Date("data inválida") }) as never, admin),
    ).rejects.toThrow();
    expect(await prismaTest.membro.count({ where: { nome: "Meio Cadastro" } })).toBe(0);
  });
});

describe("S9: KPIs de acolhimento no escopo de quem vê", () => {
  it("o líder conta só os visitantes que vê", async () => {
    const meu = await acolh.criarVisitante(visitante("Meu", { responsavelAcolhimentoId: lider.id }) as never, admin);
    const outro = await acolh.criarVisitante(visitante("Outro", { responsavelAcolhimentoId: admin.id }) as never, admin);
    for (const id of [meu.id, outro.id]) {
      await prismaTest.registroAcolhimento.create({
        data: { membroId: id, tipo: "PROXIMA_ACAO", descricao: "Ligar", autorId: admin.id },
      });
      await prismaTest.registroAcolhimento.create({
        data: { membroId: id, tipo: "RETORNO", descricao: "Voltou", autorId: admin.id },
      });
      await prismaTest.registroAcolhimento.create({
        data: { membroId: id, tipo: "CONVERSAO", descricao: "Aceitou", autorId: admin.id },
      });
    }
    const doLider = await acolh.resumoAcolhimento([meu.id], lider);
    expect(doLider.kpis).toEqual({ acompanhando: 1, retornaram: 1, convertidos: 1 });
    const doAdmin = await acolh.resumoAcolhimento([meu.id, outro.id], admin);
    expect(doAdmin.kpis).toEqual({ acompanhando: 2, retornaram: 2, convertidos: 2 });
  });
});
