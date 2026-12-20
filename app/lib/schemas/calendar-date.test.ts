/**
 * Testes de `calendarDate()` — schema Zod para datas de calendário (Fase 3).
 *
 * Garante que qualquer entrada que represente um dia vire **meia-noite UTC**,
 * a convenção definida em `app/lib/date.ts`. Sem isso, um `z.coerce.date()`
 * cru aceita um instante completo e grava hora num campo que não deveria ter
 * hora, o que desloca o dia exibido e quebra filtros de período.
 */
import { describe, expect, it } from "vitest";
import { calendarDate, todayAsCalendarDate } from "./calendar-date";

describe("calendarDate", () => {
  it("aceita YYYY-MM-DD e devolve meia-noite UTC", () => {
    const d = calendarDate().parse("2025-03-01");
    expect(d.toISOString()).toBe("2025-03-01T00:00:00.000Z");
  });

  it("trunca a hora de um instante completo", () => {
    // Era aqui que `z.coerce.date()` deixava passar: a hora ficava gravada.
    const d = calendarDate().parse("2025-03-01T18:45:30.123Z");
    expect(d.toISOString()).toBe("2025-03-01T00:00:00.000Z");
  });

  it("normaliza o instante pelo dia de São Paulo, não pelo dia UTC", () => {
    // 02:00Z = 23:00 do dia 28/02 em São Paulo. O lançamento pertence ao dia
    // 28, que é quando o culto aconteceu, não ao dia 01 do calendário UTC.
    const d = calendarDate().parse("2025-03-01T02:00:00.000Z");
    expect(d.toISOString()).toBe("2025-02-28T00:00:00.000Z");
  });

  it("aceita um Date já em meia-noite UTC sem alterar (idempotência)", () => {
    // Revalidar um valor lido do banco não pode deslocar o dia. Sem essa regra,
    // cada passagem pelo schema empurraria a data um dia para trás.
    const entrada = new Date("2025-03-01T00:00:00.000Z");
    expect(calendarDate().parse(entrada).toISOString()).toBe(
      "2025-03-01T00:00:00.000Z",
    );
  });

  it("é idempotente: aplicar duas vezes dá o mesmo resultado", () => {
    const uma = calendarDate().parse("2025-03-01T02:00:00.000Z");
    const duas = calendarDate().parse(uma);
    expect(duas.toISOString()).toBe(uma.toISOString());
  });

  it("rejeita entrada que não é data", () => {
    expect(() => calendarDate().parse("não é data")).toThrow();
    expect(() => calendarDate().parse("")).toThrow();
  });

  it("usa a mensagem customizada quando informada", () => {
    const schema = calendarDate("Data de competência inválida.");
    const r = schema.safeParse("xx");
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0].message).toBe("Data de competência inválida.");
    }
  });
});

describe("todayAsCalendarDate", () => {
  it("devolve meia-noite UTC do dia corrente em São Paulo", () => {
    // 02:00Z de 01/03 ainda é 28/02 em São Paulo.
    expect(
      todayAsCalendarDate(new Date("2025-03-01T02:00:00.000Z")).toISOString(),
    ).toBe("2025-02-28T00:00:00.000Z");
  });

  it("vira o dia às 03:00Z", () => {
    expect(
      todayAsCalendarDate(new Date("2025-03-01T03:00:00.000Z")).toISOString(),
    ).toBe("2025-03-01T00:00:00.000Z");
  });
});
