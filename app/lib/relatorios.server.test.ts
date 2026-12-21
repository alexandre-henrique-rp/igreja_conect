/**
 * Testes de borda de período dos relatórios financeiros (Fase 5 / Task 8).
 *
 * Os quatro relatórios montavam o período com `new Date(ano, mes, 1)`, que cria
 * **meia-noite local**. Num servidor em São Paulo (UTC-3) isso vira `03:00Z`,
 * então um lançamento gravado no dia 1º em meia-noite UTC ficava **fora** do
 * intervalo. Em fuso positivo acontece o inverso: entra um dia do mês anterior.
 *
 * A suíte roda com `TZ` variável de propósito. Se algum cálculo voltar a ler o
 * fuso do processo, estes testes acusam.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { toUtcDayEnd, toUtcDayStart } from "./date";
import { prismaTest, setupTestDb } from "../../tests/helpers/db";

// Import **dinâmico** depois de `setupTestDb()`: `prisma.server` resolve a URL
// do banco na primeira importação, então um import estático aqui prenderia o
// service ao banco de desenvolvimento e o teste leria dados reais.
let getDRE: typeof import("./relatorios.server").getDRE;
let getBalanceteMensal: typeof import("./relatorios.server").getBalanceteMensal;
let getFluxoCaixa: typeof import("./relatorios.server").getFluxoCaixa;

let cleanup: () => Promise<void>;

beforeAll(async () => {
  cleanup = await setupTestDb();
  vi.resetModules();
  const mod = await import("./relatorios.server");
  getDRE = mod.getDRE;
  getBalanceteMensal = mod.getBalanceteMensal;
  getFluxoCaixa = mod.getFluxoCaixa;
});

afterAll(async () => {
  await cleanup();
});

beforeEach(async () => {
  await prismaTest.lancamento.deleteMany();
  await prismaTest.caixa.deleteMany();
});

const admin = { id: "u-admin", nome: "Admin", cargo: "ADMIN" as const, isDiscipulador: false, ministeriosLiderados: [] };

async function caixaComLancamento(dia: string, valorCentavos = 10_000) {
  const caixa = await prismaTest.caixa.create({
    data: { nome: `Caixa ${dia}`, saldoCentavos: 0 },
  });
  await prismaTest.lancamento.create({
    data: {
      tipo: "ENTRADA",
      categoria: "OFERTA" as never,
      status: "PAGO" as never,
      valorCentavos,
      caixaId: caixa.id,
      dataCompetencia: toUtcDayStart(dia),
      descricao: `Lançamento de ${dia}`,
    },
  });
  return caixa;
}

describe("getDRE — bordas do período", () => {
  it("inclui lançamento do primeiro dia", async () => {
    await caixaComLancamento("2025-03-01");
    const dre = await getDRE(admin, toUtcDayStart("2025-03-01"), toUtcDayEnd("2025-03-31"));
    expect(dre.kpis.totalEntradasCentavos).toBe(10_000);
  });

  it("inclui lançamento do último dia", async () => {
    await caixaComLancamento("2025-03-31");
    const dre = await getDRE(admin, toUtcDayStart("2025-03-01"), toUtcDayEnd("2025-03-31"));
    expect(dre.kpis.totalEntradasCentavos).toBe(10_000);
  });

  it("exclui o dia seguinte ao fim do período", async () => {
    await caixaComLancamento("2025-04-01");
    const dre = await getDRE(admin, toUtcDayStart("2025-03-01"), toUtcDayEnd("2025-03-31"));
    expect(dre.kpis.totalEntradasCentavos).toBe(0);
  });
});

describe("getFluxoCaixa — bordas do período", () => {
  it("inclui primeiro e último dia", async () => {
    await caixaComLancamento("2025-03-01", 1_000);
    await caixaComLancamento("2025-03-31", 2_000);
    const fluxo = await getFluxoCaixa(
      admin,
      toUtcDayStart("2025-03-01"),
      toUtcDayEnd("2025-03-31"),
    );
    expect(fluxo.entradas.length + fluxo.saidas.length).toBe(2);
  });
});

describe("getBalanceteMensal — bordas do mês", () => {
  it("inclui lançamento do primeiro dia do mês", async () => {
    // Com `new Date(ano, mes - 1, 1)` em São Paulo, o intervalo começava às
    // 03:00Z e este lançamento, gravado em 00:00Z, ficava de fora.
    await caixaComLancamento("2025-03-01");
    const b = await getBalanceteMensal(admin, 2025, 3);
    expect(b.kpis.entradasCentavos).toBe(10_000);
  });

  it("inclui lançamento do último dia do mês", async () => {
    await caixaComLancamento("2025-03-31");
    const b = await getBalanceteMensal(admin, 2025, 3);
    expect(b.kpis.entradasCentavos).toBe(10_000);
  });

  it("não vaza lançamento do mês seguinte", async () => {
    await caixaComLancamento("2025-04-01");
    const b = await getBalanceteMensal(admin, 2025, 3);
    expect(b.kpis.entradasCentavos).toBe(0);
  });

  it("não vaza lançamento do mês anterior", async () => {
    await caixaComLancamento("2025-02-28");
    const b = await getBalanceteMensal(admin, 2025, 3);
    expect(b.kpis.entradasCentavos).toBe(0);
  });

  it("trata fevereiro de ano bissexto", async () => {
    await caixaComLancamento("2024-02-29");
    const b = await getBalanceteMensal(admin, 2024, 2);
    expect(b.kpis.entradasCentavos).toBe(10_000);
  });

  it("trata a virada de ano em janeiro", async () => {
    await caixaComLancamento("2025-01-01");
    const b = await getBalanceteMensal(admin, 2025, 1);
    expect(b.kpis.entradasCentavos).toBe(10_000);
  });
});
