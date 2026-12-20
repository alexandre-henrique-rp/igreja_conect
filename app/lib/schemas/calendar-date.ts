/**
 * Schema Zod para **datas de calendário** (Fase 3).
 *
 * Campos como `dataCompetencia`, `dataConversao`, `dataBatismo` e
 * `dataAquisicao` representam um dia, não um instante. A convenção do projeto
 * (`app/lib/date.ts`) é armazená-los como meia-noite UTC.
 *
 * Um `z.coerce.date()` cru não garante isso: ele aceita um instante completo e
 * grava a hora junto. Quando a hora sobrevive, o dia exibido desloca conforme o
 * fuso de leitura e os filtros de período passam a incluir ou excluir registros
 * de borda. Este schema normaliza na fronteira de validação, antes de qualquer
 * coisa chegar ao Prisma.
 *
 * @see app/lib/date.ts para a convenção completa e os formatadores.
 */
import { z } from "zod";
import { todayInSaoPaulo, toUtcDayStart } from "~/lib/date";

/** Formato que `<input type="date">` envia. */
const ISO_DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Converte um instante para a data de calendário correspondente **no fuso de
 * São Paulo**, em meia-noite UTC.
 *
 * Um lançamento criado às 23:00 de São Paulo pertence àquele dia, não ao dia
 * seguinte do calendário UTC. Horário de culto cai justamente nessa janela.
 *
 * **Exceção deliberada:** um `Date` em `00:00:00.000Z` exato é considerado data
 * de calendário já normalizada e passa intacto. Sem essa regra o schema não
 * seria idempotente: revalidar um valor lido do banco o empurraria um dia para
 * trás a cada passagem. O custo é uma ambiguidade de 1 milissegundo — um
 * instante exatamente em meia-noite UTC (21:00 de São Paulo) é lido como o dia
 * UTC. Revalidar dado gravado é operação frequente; uma transação no
 * milissegundo exato da virada não é.
 */
function instantToCalendarDate(instant: Date): Date {
  if (instant.getTime() % 86_400_000 === 0) {
    return instant;
  }
  return toUtcDayStart(todayInSaoPaulo(instant));
}

/**
 * Schema de data de calendário: aceita `YYYY-MM-DD`, string ISO completa ou
 * `Date`, e devolve sempre meia-noite UTC.
 *
 * @param message - Mensagem de erro para entrada inválida.
 * @returns Schema Zod que resolve para `Date` em `00:00:00.000Z`.
 * @example
 *   calendarDate().parse("2025-03-01");            // 2025-03-01T00:00:00.000Z
 *   calendarDate().parse("2025-03-01T02:00:00Z");  // 2025-02-28T00:00:00.000Z
 */
export function calendarDate(message = "Data inválida.") {
  return z
    .union([z.string(), z.date()])
    .transform((valor, ctx) => {
      // Caminho comum: o valor de `<input type="date">`, já sem hora.
      if (typeof valor === "string" && ISO_DATE_ONLY.test(valor)) {
        try {
          return toUtcDayStart(valor);
        } catch {
          ctx.addIssue({ code: "custom", message });
          return z.NEVER;
        }
      }

      const instante = valor instanceof Date ? valor : new Date(valor);
      if (Number.isNaN(instante.getTime())) {
        ctx.addIssue({ code: "custom", message });
        return z.NEVER;
      }

      return instantToCalendarDate(instante);
    });
}

/**
 * Data de calendário do dia corrente em São Paulo, em meia-noite UTC.
 *
 * Use como default de campo de data, no lugar de `new Date()`, que grava o
 * instante e erra o dia entre 21:00 e 23:59 de São Paulo.
 *
 * @param now - Referência do "agora". Opcional, para testes determinísticos.
 * @returns `Date` em `00:00:00.000Z` do dia corrente em São Paulo.
 * @example
 *   todayAsCalendarDate(new Date("2025-03-01T02:00:00Z")); // 2025-02-28T00:00:00.000Z
 */
export function todayAsCalendarDate(now?: Date): Date {
  return toUtcDayStart(todayInSaoPaulo(now));
}
