/**
 * Testes de app/lib/schemas/lancamentos.ts (S06-T06).
 *
 * Cobre LancamentoCreateSchema e ExtratoFiltrosSchema:
 * - RN-FIN-05: DIZIMO exige membroId; DESPESA/COMPRA/MANUTENCAO/TRANSFERENCIA
 *   não pode ter membroId
 * - valorCentavos > 0 (positive Int)
 * - descricao 1-500 chars
 * - strict() bloqueia campos extra (gate LGPD)
 */
import { describe, it, expect } from "vitest";
import { LancamentoCreateSchema, ExtratoFiltrosSchema } from "./lancamentos";

describe("schemas/lancamentos — LancamentoCreateSchema (T06)", () => {
  it("DIZIMO com membroId → OK", () => {
    const r = LancamentoCreateSchema.safeParse({
      tipo: "ENTRADA",
      categoria: "DIZIMO",
      valorCentavos: 5000,
      caixaId: "00000000-0000-0000-0000-000000000000",
      membroId: "00000000-0000-0000-0000-000000000000",
      dataCompetencia: "2026-06-01",
      descricao: "Dízimo mensal",
    });
    expect(r.success).toBe(true);
  });

  it("DIZIMO sem membroId → ZodError (RN-FIN-05)", () => {
    const r = LancamentoCreateSchema.safeParse({
      tipo: "ENTRADA",
      categoria: "DIZIMO",
      valorCentavos: 5000,
      caixaId: "00000000-0000-0000-0000-000000000000",
      dataCompetencia: "2026-06-01",
      descricao: "Dízimo sem membro",
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const err = r.error.issues.find((i) => i.path.includes("membroId"));
      expect(err?.message).toBe("Dízimo exige membro.");
    }
  });

  it("OFERTA sem membroId → OK (pode ser anônimo)", () => {
    const r = LancamentoCreateSchema.safeParse({
      tipo: "ENTRADA",
      categoria: "OFERTA",
      valorCentavos: 1000,
      caixaId: "00000000-0000-0000-0000-000000000000",
      dataCompetencia: "2026-06-01",
      descricao: "Oferta anônima",
    });
    expect(r.success).toBe(true);
  });

  it("DESPESA com membroId → ZodError (RN-FIN-05)", () => {
    const r = LancamentoCreateSchema.safeParse({
      tipo: "SAIDA",
      categoria: "DESPESA_OPERACIONAL",
      valorCentavos: 5000,
      caixaId: "00000000-0000-0000-0000-000000000000",
      membroId: "00000000-0000-0000-0000-000000000000",
      dataCompetencia: "2026-06-01",
      descricao: "Despesa com membro vinculado",
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const err = r.error.issues.find((i) => i.path.includes("membroId"));
      expect(err).toBeTruthy();
    }
  });

  it("valorCentavos=0 → ZodError (positive)", () => {
    const r = LancamentoCreateSchema.safeParse({
      tipo: "ENTRADA",
      categoria: "OFERTA",
      valorCentavos: 0,
      caixaId: "00000000-0000-0000-0000-000000000000",
      dataCompetencia: "2026-06-01",
      descricao: "Valor zero",
    });
    expect(r.success).toBe(false);
  });

  it("valorCentavos=-100 → ZodError (positive)", () => {
    const r = LancamentoCreateSchema.safeParse({
      tipo: "ENTRADA",
      categoria: "OFERTA",
      valorCentavos: -100,
      caixaId: "00000000-0000-0000-0000-000000000000",
      dataCompetencia: "2026-06-01",
      descricao: "Valor negativo",
    });
    expect(r.success).toBe(false);
  });

  it("descricao vazia → ZodError", () => {
    const r = LancamentoCreateSchema.safeParse({
      tipo: "ENTRADA",
      categoria: "OFERTA",
      valorCentavos: 1000,
      caixaId: "00000000-0000-0000-0000-000000000000",
      dataCompetencia: "2026-06-01",
      descricao: "",
    });
    expect(r.success).toBe(false);
  });

  it("descricao 501 chars → ZodError", () => {
    const r = LancamentoCreateSchema.safeParse({
      tipo: "ENTRADA",
      categoria: "OFERTA",
      valorCentavos: 1000,
      caixaId: "00000000-0000-0000-0000-000000000000",
      dataCompetencia: "2026-06-01",
      descricao: "x".repeat(501),
    });
    expect(r.success).toBe(false);
  });
});

describe("schemas/lancamentos — ExtratoFiltrosSchema (T06)", () => {
  it("aceita payload mínimo (apenas campos obrigatórios)", () => {
    const r = ExtratoFiltrosSchema.safeParse({});
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.page).toBe(1);
      expect(r.data.pageSize).toBe(25);
      expect(r.data.periodo).toBeUndefined();
    }
  });

  it("aceita filtro por periodo e categoria", () => {
    const r = ExtratoFiltrosSchema.safeParse({
      periodo: "mes_atual",
      categoria: "DIZIMO",
      page: 2,
      pageSize: 10,
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.periodo).toBe("mes_atual");
      expect(r.data.categoria).toBe("DIZIMO");
      expect(r.data.page).toBe(2);
      expect(r.data.pageSize).toBe(10);
    }
  });

  it("rejeita page < 1", () => {
    const r = ExtratoFiltrosSchema.safeParse({ page: 0 });
    expect(r.success).toBe(false);
  });

  it("rejeita pageSize > 100", () => {
    const r = ExtratoFiltrosSchema.safeParse({ pageSize: 200 });
    expect(r.success).toBe(false);
  });

  it("coerce page string para number", () => {
    const r = ExtratoFiltrosSchema.safeParse({ page: "2" });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.page).toBe(2);
  });
});

describe("LancamentoCreateSchema — categoria coerente com o tipo", () => {
  const base = {
    valorCentavos: 10_000,
    caixaId: "11111111-1111-4111-8111-111111111111",
    dataCompetencia: "2025-03-01",
    status: "PAGO" as const,
    descricao: "Teste",
  };
  const membroId = "22222222-2222-4222-8222-222222222222";

  it("rejeita DIZIMO em lançamento de SAÍDA", () => {
    // Sem esta trava, `getDizimosByMembro` contava a saída como contribuição no
    // histórico de fidelidade do membro: ele filtra categoria, não tipo.
    const r = LancamentoCreateSchema.safeParse({
      ...base,
      tipo: "SAIDA",
      categoria: "DIZIMO",
      membroId,
    });
    expect(r.success).toBe(false);
  });

  it("rejeita OFERTA e CAMPANHA em SAÍDA", () => {
    for (const categoria of ["OFERTA", "CAMPANHA"] as const) {
      const r = LancamentoCreateSchema.safeParse({ ...base, tipo: "SAIDA", categoria });
      expect(r.success, `${categoria} deveria ser rejeitada em SAIDA`).toBe(false);
    }
  });

  it("rejeita categoria de despesa em ENTRADA", () => {
    for (const categoria of ["DESPESA_OPERACIONAL", "COMPRA_ESTOQUE", "MANUTENCAO"] as const) {
      const r = LancamentoCreateSchema.safeParse({ ...base, tipo: "ENTRADA", categoria });
      expect(r.success, `${categoria} deveria ser rejeitada em ENTRADA`).toBe(false);
    }
  });

  it("aceita as categorias de entrada em ENTRADA", () => {
    expect(
      LancamentoCreateSchema.safeParse({ ...base, tipo: "ENTRADA", categoria: "DIZIMO", membroId })
        .success,
    ).toBe(true);
    expect(
      LancamentoCreateSchema.safeParse({ ...base, tipo: "ENTRADA", categoria: "OFERTA" }).success,
    ).toBe(true);
  });

  it("aceita as categorias de despesa em SAÍDA", () => {
    for (const categoria of ["DESPESA_OPERACIONAL", "COMPRA_ESTOQUE", "MANUTENCAO"] as const) {
      expect(
        LancamentoCreateSchema.safeParse({ ...base, tipo: "SAIDA", categoria }).success,
        `${categoria} deveria ser aceita em SAIDA`,
      ).toBe(true);
    }
  });

  it("aceita TRANSFERENCIA nos dois tipos", () => {
    // Uma transferência gera um par: SAIDA na origem e ENTRADA no destino.
    for (const tipo of ["ENTRADA", "SAIDA"] as const) {
      expect(
        LancamentoCreateSchema.safeParse({ ...base, tipo, categoria: "TRANSFERENCIA" }).success,
      ).toBe(true);
    }
  });
});

describe("LancamentoCreateSchema — teto de valor", () => {
  const base = {
    tipo: "ENTRADA" as const,
    categoria: "OFERTA" as const,
    caixaId: "11111111-1111-4111-8111-111111111111",
    dataCompetencia: "2025-03-01",
    status: "PAGO" as const,
  };

  it("rejeita valor acima do limite do Int de 32 bits", () => {
    // `Int` do Prisma é de 32 bits: acima de 2.147.483.647 o banco estoura com
    // erro não tratado em vez de uma mensagem de validação.
    const r = LancamentoCreateSchema.safeParse({ ...base, valorCentavos: 2_147_483_648 });
    expect(r.success).toBe(false);
  });

  it("aceita o valor máximo exato", () => {
    const r = LancamentoCreateSchema.safeParse({ ...base, valorCentavos: 2_147_483_647 });
    expect(r.success).toBe(true);
  });
});
