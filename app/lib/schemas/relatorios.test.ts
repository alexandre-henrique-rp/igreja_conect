/**
 * Testes de `parseFiltrosCustomizado` (Fase 4 / Task 4).
 *
 * O relatório customizado tinha três defeitos ligados a filtro:
 *
 * 1. Os selects enviavam `value="all"` para "Todos". O loader repassava cru e o
 *    service montava `where.caixaId = "all"`, que não casa com nada. Escolher
 *    "Todos" devolvia zero resultados, o inverso do esperado.
 * 2. O campo `tipo` era lido com `as "ENTRADA" | "SAIDA"`, um cast que mentia
 *    para o compilador e deixava `"all"` chegar ao Prisma como enum inválido.
 * 3. `status` e `membro` não eram lidos em lugar nenhum.
 *
 * Este módulo é a fonte única de verdade dos filtros, consumida tanto pelo
 * loader quanto pela action de exportação, para que tela e CSV nunca divirjam.
 */
import { describe, expect, it } from "vitest";
import {
  parseFiltrosCustomizado,
  parsePeriodo,
  parsePeriodoMensal,
} from "./relatorios";

/** Atalho: monta os search params a partir de um objeto. */
function params(obj: Record<string, string>): URLSearchParams {
  return new URLSearchParams(obj);
}

/** Referência fixa de "hoje" para os defaults: 15/03/2025 em São Paulo. */
const AGORA = new Date("2025-03-15T12:00:00Z");

describe("parseFiltrosCustomizado — período", () => {
  it("usa o mês corrente de São Paulo quando não há datas", () => {
    const f = parseFiltrosCustomizado(params({}), AGORA);
    expect(f.dataInicioISO).toBe("2025-03-01");
    expect(f.dataFimISO).toBe("2025-03-31");
  });

  it("deriva o mês do dia de São Paulo, não do dia UTC", () => {
    // 01:00Z de 01/04 ainda é 31/03 em São Paulo, logo o mês é março.
    const f = parseFiltrosCustomizado(params({}), new Date("2025-04-01T01:00:00Z"));
    expect(f.dataInicioISO).toBe("2025-03-01");
    expect(f.dataFimISO).toBe("2025-03-31");
  });

  it("converte o fim do período para o último instante do dia", () => {
    // Era aqui que registros do último dia sumiam: com meia-noite, qualquer
    // lançamento depois de 00:00 ficava fora do `lte`.
    const f = parseFiltrosCustomizado(
      params({ dataInicio: "2025-03-01", dataFim: "2025-03-31" }),
      AGORA,
    );
    expect(f.dataInicio.toISOString()).toBe("2025-03-01T00:00:00.000Z");
    expect(f.dataFim.toISOString()).toBe("2025-03-31T23:59:59.999Z");
  });

  it("cai no default quando a data é inválida, em vez de quebrar", () => {
    const f = parseFiltrosCustomizado(
      params({ dataInicio: "31/03/2025", dataFim: "xx" }),
      AGORA,
    );
    expect(f.dataInicioISO).toBe("2025-03-01");
    expect(f.dataFimISO).toBe("2025-03-31");
  });

  it("inverte o período quando o início vem depois do fim", () => {
    const f = parseFiltrosCustomizado(
      params({ dataInicio: "2025-03-31", dataFim: "2025-03-01" }),
      AGORA,
    );
    expect(f.dataInicioISO).toBe("2025-03-01");
    expect(f.dataFimISO).toBe("2025-03-31");
  });
});

describe("parseFiltrosCustomizado — sentinel e valores vazios", () => {
  it('trata "all" legado como ausente em todos os campos', () => {
    const f = parseFiltrosCustomizado(
      params({ tipo: "all", categoria: "all", caixaId: "all", status: "all" }),
      AGORA,
    );
    expect(f.tipo).toBeUndefined();
    expect(f.categoria).toBeUndefined();
    expect(f.caixaId).toBeUndefined();
    expect(f.status).toBeUndefined();
  });

  it("trata string vazia como ausente", () => {
    const f = parseFiltrosCustomizado(
      params({ tipo: "", categoria: "", caixaId: "", status: "", membro: "" }),
      AGORA,
    );
    expect(f.tipo).toBeUndefined();
    expect(f.categoria).toBeUndefined();
    expect(f.caixaId).toBeUndefined();
    expect(f.status).toBeUndefined();
    expect(f.membro).toBeUndefined();
  });

  it("descarta valor fora do enum sem lançar (URL manipulada)", () => {
    const f = parseFiltrosCustomizado(
      params({ tipo: "AMBOS", categoria: "INVENTADA", status: "QUALQUER" }),
      AGORA,
    );
    expect(f.tipo).toBeUndefined();
    expect(f.categoria).toBeUndefined();
    expect(f.status).toBeUndefined();
  });
});

describe("parseFiltrosCustomizado — valores válidos", () => {
  it("preserva os enums reconhecidos", () => {
    const f = parseFiltrosCustomizado(
      params({ tipo: "SAIDA", categoria: "DIZIMO", status: "PAGO" }),
      AGORA,
    );
    expect(f.tipo).toBe("SAIDA");
    expect(f.categoria).toBe("DIZIMO");
    expect(f.status).toBe("PAGO");
  });

  it("aceita TRANSFERENCIA como categoria (movimentação completa)", () => {
    const f = parseFiltrosCustomizado(params({ categoria: "TRANSFERENCIA" }), AGORA);
    expect(f.categoria).toBe("TRANSFERENCIA");
  });

  it("preserva caixaId e apara espaços do termo de membro", () => {
    const f = parseFiltrosCustomizado(
      params({ caixaId: "cx-1", membro: "  Maria  " }),
      AGORA,
    );
    expect(f.caixaId).toBe("cx-1");
    expect(f.membro).toBe("Maria");
  });

  it("trata termo de membro só com espaços como ausente", () => {
    const f = parseFiltrosCustomizado(params({ membro: "   " }), AGORA);
    expect(f.membro).toBeUndefined();
  });
});

describe("parsePeriodo — DRE e Fluxo de Caixa", () => {
  it("usa o mês corrente de São Paulo quando não há datas", () => {
    const p = parsePeriodo(params({}), AGORA);
    expect(p.dataInicioISO).toBe("2025-03-01");
    expect(p.dataFimISO).toBe("2025-03-31");
  });

  it("inclui o último instante do dia final", () => {
    const p = parsePeriodo(
      params({ dataInicio: "2025-03-01", dataFim: "2025-03-31" }),
      AGORA,
    );
    expect(p.dataInicio.toISOString()).toBe("2025-03-01T00:00:00.000Z");
    expect(p.dataFim.toISOString()).toBe("2025-03-31T23:59:59.999Z");
  });

  it("deriva o mês padrão do dia de São Paulo, não do dia UTC", () => {
    const p = parsePeriodo(params({}), new Date("2025-04-01T01:00:00Z"));
    expect(p.dataInicioISO).toBe("2025-03-01");
  });

  it("cai no default quando a data é inválida", () => {
    const p = parsePeriodo(params({ dataInicio: "01/03/2025" }), AGORA);
    expect(p.dataInicioISO).toBe("2025-03-01");
  });

  it("fevereiro de ano bissexto termina em 29", () => {
    const p = parsePeriodo(params({}), new Date("2024-02-10T12:00:00Z"));
    expect(p.dataFimISO).toBe("2024-02-29");
  });
});

describe("parsePeriodoMensal — Balancete", () => {
  it("usa ano e mês correntes de São Paulo quando não há periodo", () => {
    const p = parsePeriodoMensal(params({}), AGORA);
    expect(p.ano).toBe(2025);
    expect(p.mes).toBe(3);
    expect(p.periodoISO).toBe("2025-03");
  });

  it("deriva do dia de São Paulo na virada de mês", () => {
    // 01:00Z de 01/04 ainda é 31/03 em São Paulo.
    const p = parsePeriodoMensal(params({}), new Date("2025-04-01T01:00:00Z"));
    expect(p.ano).toBe(2025);
    expect(p.mes).toBe(3);
  });

  it("lê o parâmetro no formato AAAA-MM", () => {
    const p = parsePeriodoMensal(params({ periodo: "2024-11" }), AGORA);
    expect(p.ano).toBe(2024);
    expect(p.mes).toBe(11);
    expect(p.periodoISO).toBe("2024-11");
  });

  it("cai no default quando o mês é inválido", () => {
    expect(parsePeriodoMensal(params({ periodo: "2025-13" }), AGORA).mes).toBe(3);
    expect(parsePeriodoMensal(params({ periodo: "2025-00" }), AGORA).mes).toBe(3);
    expect(parsePeriodoMensal(params({ periodo: "lixo" }), AGORA).mes).toBe(3);
    expect(parsePeriodoMensal(params({ periodo: "" }), AGORA).mes).toBe(3);
  });

  it("não aceita ano fora de faixa plausível", () => {
    expect(parsePeriodoMensal(params({ periodo: "0000-05" }), AGORA).ano).toBe(2025);
    expect(parsePeriodoMensal(params({ periodo: "9999-05" }), AGORA).ano).toBe(2025);
  });
});
