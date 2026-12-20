/**
 * Fonte única de verdade para data e fuso (Fase 1 / Task 1).
 *
 * Módulo **isomórfico** (sem sufixo `.server`/`.client`): services e
 * componentes consomem as mesmas funções, então tela e banco nunca divergem.
 *
 * ## As duas semânticas
 *
 * O projeto tem dois tipos de campo de data, e misturá-los era a causa da
 * divergência de datas nos relatórios:
 *
 * | Semântica | Campos | Armazenamento | Exibição |
 * |---|---|---|---|
 * | **Data de calendário** (sem hora) | `dataCompetencia`, `dataConversao`, `dataBatismo`, `dataAquisicao` | meia-noite **UTC** | `formatCalendarDateBR` (`timeZone: "UTC"`) |
 * | **Instante** (momento real) | `createdAt`, `updatedAt`, `consentimentoEm` | timestamp real | `formatInstantBR` (`America/Sao_Paulo`) |
 *
 * Meia-noite UTC é exatamente o que `<input type="date">` produz ao enviar
 * `YYYY-MM-DD`, então a convenção não exige conversão na borda do formulário.
 *
 * ## Regras
 *
 * - Nenhuma função lê o fuso do processo (`TZ`). Nada de `getFullYear()`,
 *   `getMonth()`, `getDate()` nem `new Date(ano, mes, dia)`, que são locais.
 * - Filtro de período usa `toUtcDayStart` no início e `toUtcDayEnd` no fim.
 *   Com meia-noite nos dois lados, um `lte: dataFim` descarta o último dia
 *   inteiro do período.
 * - "Hoje" vem de `todayInSaoPaulo()`, nunca do relógio do servidor.
 *
 * @example
 *   const inicio = toUtcDayStart("2025-03-01"); // 2025-03-01T00:00:00.000Z
 *   const fim = toUtcDayEnd("2025-03-31");      // 2025-03-31T23:59:59.999Z
 *   formatCalendarDateBR(inicio);               // "01/03/2025"
 */

/** Fuso oficial da aplicação para instantes. */
export const APP_TIME_ZONE = "America/Sao_Paulo";

/** Formato aceito por `toUtcDayStart` / `toUtcDayEnd`. */
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * `en-CA` formata como `YYYY-MM-DD`, que é o formato de `<input type="date">`.
 * Construído uma vez: `Intl.DateTimeFormat` é caro e isto roda por linha de
 * tabela.
 */
const SAO_PAULO_ISO = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const CALENDAR_BR = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "UTC",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const INSTANT_BR = new Intl.DateTimeFormat("pt-BR", {
  timeZone: APP_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Extrai as partes de um formatter num mapa, evitando depender do separador. */
function parts(
  formatter: Intl.DateTimeFormat,
  date: Date,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== "literal") out[part.type] = part.value;
  }
  return out;
}

/** Lança quando a data é inválida, para não propagar `Invalid Date` ao Prisma. */
function assertValid(date: Date, entrada: string): void {
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Data inválida: ${entrada}`);
  }
}

/**
 * Dia corrente no fuso de São Paulo, no formato `YYYY-MM-DD`.
 *
 * Use isto no lugar de `new Date().getFullYear()` para montar períodos padrão.
 * Um servidor em UTC às 01:00 ainda está no dia anterior em São Paulo, e era
 * daí que vinha o mês padrão errado nos relatórios.
 *
 * @param now - Referência do "agora". Opcional, para testes determinísticos
 *   (mesma convenção de `format-date.ts`).
 * @returns Data de calendário no formato `YYYY-MM-DD`.
 * @example
 *   todayInSaoPaulo(new Date("2025-03-01T02:00:00Z")); // "2025-02-28"
 */
export function todayInSaoPaulo(now?: Date): string {
  const referencia = now ?? new Date();
  assertValid(referencia, String(now));
  const p = parts(SAO_PAULO_ISO, referencia);
  return `${p.year}-${p.month}-${p.day}`;
}

/**
 * Primeiro instante de uma data de calendário, em UTC.
 *
 * @param iso - Data no formato `YYYY-MM-DD` (o que `<input type="date">` envia).
 * @returns `Date` em `00:00:00.000Z` do dia informado.
 * @throws {RangeError} Se o formato não for `YYYY-MM-DD` ou o dia não existir.
 * @example
 *   toUtcDayStart("2025-03-01").toISOString(); // "2025-03-01T00:00:00.000Z"
 */
export function toUtcDayStart(iso: string): Date {
  const { ano, mes, dia } = parseIso(iso);
  return new Date(Date.UTC(ano, mes - 1, dia, 0, 0, 0, 0));
}

/**
 * Último instante de uma data de calendário, em UTC (`23:59:59.999`).
 *
 * Necessário para `lte` em filtro de período. Com meia-noite, qualquer
 * registro gravado depois de `00:00` no último dia ficava de fora.
 *
 * @param iso - Data no formato `YYYY-MM-DD`.
 * @returns `Date` em `23:59:59.999Z` do dia informado.
 * @throws {RangeError} Se o formato não for `YYYY-MM-DD` ou o dia não existir.
 * @example
 *   toUtcDayEnd("2025-03-31").toISOString(); // "2025-03-31T23:59:59.999Z"
 */
export function toUtcDayEnd(iso: string): Date {
  const { ano, mes, dia } = parseIso(iso);
  return new Date(Date.UTC(ano, mes - 1, dia, 23, 59, 59, 999));
}

/**
 * Valida e decompõe `YYYY-MM-DD`.
 *
 * `Date.UTC` normaliza silenciosamente (`2025-02-30` vira 02/03), então
 * comparamos as partes de volta para rejeitar dia inexistente.
 */
function parseIso(iso: string): { ano: number; mes: number; dia: number } {
  const match = ISO_DATE.exec(iso);
  if (!match) {
    throw new RangeError(
      `Data de calendário deve estar no formato YYYY-MM-DD, recebido: ${iso}`,
    );
  }
  const ano = Number(match[1]);
  const mes = Number(match[2]);
  const dia = Number(match[3]);

  const candidato = new Date(Date.UTC(ano, mes - 1, dia));
  if (
    candidato.getUTCFullYear() !== ano ||
    candidato.getUTCMonth() !== mes - 1 ||
    candidato.getUTCDate() !== dia
  ) {
    throw new RangeError(`Data de calendário inexistente: ${iso}`);
  }

  return { ano, mes, dia };
}

/**
 * Converte uma data de calendário para `YYYY-MM-DD`, lendo em UTC.
 *
 * Use para preencher `defaultValue` de `<input type="date">`. Substitui
 * `toISOString().split("T")[0]`, que depende do fuso do processo quando a
 * `Date` foi construída com componentes locais.
 *
 * @param date - Data de calendário (meia-noite UTC, por convenção).
 * @returns `YYYY-MM-DD`.
 * @example
 *   toIsoCalendarDate(toUtcDayEnd("2025-03-01")); // "2025-03-01"
 */
export function toIsoCalendarDate(date: Date): string {
  assertValid(date, String(date));
  const ano = String(date.getUTCFullYear()).padStart(4, "0");
  const mes = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dia = String(date.getUTCDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

/**
 * Formata uma **data de calendário** como `DD/MM/AAAA`, sem deslocar o dia.
 *
 * Lê em UTC de propósito: o campo não tem hora, então convertê-lo para
 * São Paulo tiraria um dia.
 *
 * @param date - Data de calendário (meia-noite UTC).
 * @returns `DD/MM/AAAA`.
 * @example
 *   formatCalendarDateBR(new Date("2025-03-01T00:00:00Z")); // "01/03/2025"
 */
export function formatCalendarDateBR(date: Date): string {
  assertValid(date, String(date));
  const p = parts(CALENDAR_BR, date);
  return `${p.day}/${p.month}/${p.year}`;
}

/**
 * Formata um **instante** como `DD/MM/AAAA HH:mm` no fuso de São Paulo.
 *
 * Use para `createdAt`, `updatedAt` e afins, que são momentos reais.
 *
 * @param date - Instante.
 * @returns `DD/MM/AAAA HH:mm` em `America/Sao_Paulo`.
 * @example
 *   formatInstantBR(new Date("2025-03-01T02:00:00Z")); // "28/02/2025 23:00"
 */
export function formatInstantBR(date: Date): string {
  assertValid(date, String(date));
  const p = parts(INSTANT_BR, date);
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/**
 * Formata apenas a data de um **instante**, no fuso de São Paulo.
 *
 * Para campos como `createdAt` em que a hora não interessa à tela, mas o dia
 * precisa ser o de São Paulo, não o de UTC.
 *
 * @param date - Instante.
 * @returns `DD/MM/AAAA` em `America/Sao_Paulo`.
 * @example
 *   formatInstantDateBR(new Date("2025-03-01T02:00:00Z")); // "28/02/2025"
 */
export function formatInstantDateBR(date: Date): string {
  assertValid(date, String(date));
  const p = parts(INSTANT_BR, date);
  return `${p.day}/${p.month}/${p.year}`;
}
