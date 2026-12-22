/**
 * Testes de `app/lib/date.ts` — semântica de data do projeto (Fase 1 / Task 1).
 *
 * Duas semânticas distintas, e o bug histórico vem de misturá-las:
 *
 * 1. **Data de calendário** (`dataCompetencia`, `dataConversao`, `dataBatismo`,
 *    `dataAquisicao`): não tem hora. Armazenada como meia-noite UTC, que é o
 *    que `<input type="date">` já produz. Formatada com `timeZone: "UTC"`,
 *    para não deslocar um dia.
 * 2. **Instante** (`createdAt`, `updatedAt`, `consentimentoEm`): momento real.
 *    Exibido em `America/Sao_Paulo`.
 *
 * Nenhuma função pode ler o fuso do processo, então a suíte precisa dar o
 * mesmo resultado com `TZ=UTC` e com `TZ=America/Sao_Paulo`.
 */
import { describe, expect, it } from "vitest";
import {
  formatCalendarDateBR,
  formatInstantBR,
  toIsoCalendarDate,
  todayInSaoPaulo,
  toUtcDayEnd,
  toUtcDayStart,
} from "./date";

describe("todayInSaoPaulo", () => {
  it("devolve o dia de São Paulo, não o dia UTC, na virada", () => {
    // 02:00Z = 23:00 do dia anterior em São Paulo (UTC-3).
    expect(todayInSaoPaulo(new Date("2025-03-01T02:00:00Z"))).toBe("2025-02-28");
  });

  it("vira o dia exatamente às 03:00Z (00:00 em São Paulo)", () => {
    expect(todayInSaoPaulo(new Date("2025-03-01T02:59:59Z"))).toBe("2025-02-28");
    expect(todayInSaoPaulo(new Date("2025-03-01T03:00:00Z"))).toBe("2025-03-01");
  });

  it("atravessa a virada de ano", () => {
    expect(todayInSaoPaulo(new Date("2026-01-01T01:00:00Z"))).toBe("2025-12-31");
  });

  it("devolve sempre o formato YYYY-MM-DD com zero à esquerda", () => {
    expect(todayInSaoPaulo(new Date("2025-07-05T12:00:00Z"))).toBe("2025-07-05");
  });
});

describe("toUtcDayStart", () => {
  it("devolve meia-noite UTC do dia informado", () => {
    expect(toUtcDayStart("2025-03-01").toISOString()).toBe(
      "2025-03-01T00:00:00.000Z",
    );
  });

  it("não desloca o dia, qualquer que seja o fuso do processo", () => {
    // Era aqui que `new Date(ano, mes, 1)` quebrava: criava meia-noite local.
    expect(toUtcDayStart("2025-01-01").toISOString()).toBe(
      "2025-01-01T00:00:00.000Z",
    );
  });

  it("rejeita entrada que não seja YYYY-MM-DD", () => {
    expect(() => toUtcDayStart("01/03/2025")).toThrow();
    expect(() => toUtcDayStart("2025-13-01")).toThrow();
    expect(() => toUtcDayStart("2025-02-30")).toThrow();
    expect(() => toUtcDayStart("")).toThrow();
  });
});

describe("toUtcDayEnd", () => {
  it("inclui o último milissegundo do dia", () => {
    // O bug do `lte: dataFim`: com meia-noite, o último dia inteiro sumia.
    expect(toUtcDayEnd("2025-03-01").toISOString()).toBe(
      "2025-03-01T23:59:59.999Z",
    );
  });

  it("cobre um lançamento gravado no fim do dia", () => {
    const fim = toUtcDayEnd("2025-03-31");
    const lancamento = new Date("2025-03-31T23:30:00.000Z");
    expect(lancamento.getTime()).toBeLessThanOrEqual(fim.getTime());
  });

  it("não vaza para o dia seguinte", () => {
    const fim = toUtcDayEnd("2025-03-31");
    const proximoDia = new Date("2025-04-01T00:00:00.000Z");
    expect(proximoDia.getTime()).toBeGreaterThan(fim.getTime());
  });
});

describe("toIsoCalendarDate", () => {
  it("faz round-trip com toUtcDayStart sem deslocamento", () => {
    expect(toIsoCalendarDate(toUtcDayStart("2025-03-01"))).toBe("2025-03-01");
  });

  it("faz round-trip com toUtcDayEnd no mesmo dia", () => {
    expect(toIsoCalendarDate(toUtcDayEnd("2025-03-01"))).toBe("2025-03-01");
  });
});

describe("formatCalendarDateBR", () => {
  it("formata data de calendário sem deslocar o dia", () => {
    expect(formatCalendarDateBR(new Date("2025-03-01T00:00:00Z"))).toBe(
      "01/03/2025",
    );
  });

  it("faz round-trip a partir do valor do input type=date", () => {
    expect(formatCalendarDateBR(toUtcDayStart("2025-01-01"))).toBe(
      "01/01/2025",
    );
  });
});

describe("formatInstantBR", () => {
  it("converte o instante para o horário de São Paulo", () => {
    // 02:00Z = 23:00 do dia 28/02 em São Paulo.
    expect(formatInstantBR(new Date("2025-03-01T02:00:00Z"))).toBe(
      "28/02/2025 23:00",
    );
  });

  it("usa relógio de 24 horas", () => {
    expect(formatInstantBR(new Date("2025-03-01T18:00:00Z"))).toBe(
      "01/03/2025 15:00",
    );
  });
});

describe("invariância ao fuso do processo", () => {
  it("não muda de resultado quando process.env.TZ muda", () => {
    // As funções não podem ler o fuso do processo. Este teste documenta a
    // regra; a verificação real roda a suíte com TZ=UTC e TZ=America/Sao_Paulo.
    const antes = {
      hoje: todayInSaoPaulo(new Date("2025-03-01T02:00:00Z")),
      inicio: toUtcDayStart("2025-03-01").toISOString(),
      fim: toUtcDayEnd("2025-03-01").toISOString(),
      calendario: formatCalendarDateBR(toUtcDayStart("2025-03-01")),
      instante: formatInstantBR(new Date("2025-03-01T02:00:00Z")),
    };

    expect(antes).toEqual({
      hoje: "2025-02-28",
      inicio: "2025-03-01T00:00:00.000Z",
      fim: "2025-03-01T23:59:59.999Z",
      calendario: "01/03/2025",
      instante: "28/02/2025 23:00",
    });
  });
});

/**
 * Helpers da Fase 21. Os erros de data das auditorias vinham de três lugares:
 * evento montado como `"YYYY-MM-DDTHH:MM:00"` (interpretado no fuso do
 * processo), mês montado com `new Date(ano, mes, dia)` (fuso local) e data de
 * calendário formatada sem `timeZone`.
 */
describe("instanteEmSaoPaulo", () => {
  it("01:30 de 01/06 em São Paulo é 04:30Z do mesmo dia", async () => {
    const { instanteEmSaoPaulo } = await import("./date");
    expect(instanteEmSaoPaulo("2025-06-01", "01:30").toISOString()).toBe("2025-06-01T04:30:00.000Z");
  });

  it("23:00 em São Paulo atravessa para o dia seguinte em UTC", async () => {
    const { instanteEmSaoPaulo } = await import("./date");
    expect(instanteEmSaoPaulo("2025-12-31", "23:00").toISOString()).toBe("2026-01-01T02:00:00.000Z");
  });

  it("ida e volta: formatado em São Paulo devolve a mesma data e hora", async () => {
    const { instanteEmSaoPaulo, formatInstantBR } = await import("./date");
    expect(formatInstantBR(instanteEmSaoPaulo("2025-03-09", "19:45"))).toBe("09/03/2025 19:45");
  });

  it("recusa hora inválida", async () => {
    const { instanteEmSaoPaulo } = await import("./date");
    expect(() => instanteEmSaoPaulo("2025-03-09", "25:00")).toThrow();
    expect(() => instanteEmSaoPaulo("2025-03-09", "7h")).toThrow();
  });
});

describe("intervaloDoMes", () => {
  it("vai da meia-noite UTC do dia 1 ao fim do último dia", async () => {
    const { intervaloDoMes } = await import("./date");
    const { inicio, fim } = intervaloDoMes(2026, 3);
    expect(inicio.toISOString()).toBe("2026-03-01T00:00:00.000Z");
    expect(fim.toISOString()).toBe("2026-03-31T23:59:59.999Z");
  });

  it("fevereiro bissexto", async () => {
    const { intervaloDoMes } = await import("./date");
    expect(intervaloDoMes(2024, 2).fim.toISOString()).toBe("2024-02-29T23:59:59.999Z");
  });

  it("contém a escala do dia 1 gravada em meia-noite UTC", async () => {
    // Era o bug: a faixa começava às 03:00Z e a escala do dia 1 (00:00Z) caía
    // fora, duplicando ao regerar.
    const { intervaloDoMes, toUtcDayStart } = await import("./date");
    const { inicio, fim } = intervaloDoMes(2026, 3);
    const dia1 = toUtcDayStart("2026-03-01");
    expect(dia1 >= inicio && dia1 <= fim).toBe(true);
    expect(toUtcDayStart("2026-04-01") <= fim).toBe(false);
  });
});

describe("formatCalendarDateLongBR", () => {
  it("data de calendário por extenso, sem voltar um dia", async () => {
    const { formatCalendarDateLongBR, toUtcDayStart } = await import("./date");
    expect(formatCalendarDateLongBR(toUtcDayStart("2024-03-01"))).toBe("01 de março de 2024");
  });
});

describe("formatInstantTimeBR", () => {
  it("hora de um instante em São Paulo", async () => {
    const { formatInstantTimeBR } = await import("./date");
    expect(formatInstantTimeBR(new Date("2025-06-01T04:30:00.000Z"))).toBe("01:30");
  });
});
