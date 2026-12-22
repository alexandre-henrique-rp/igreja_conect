/**
 * Data de escala na tela: agrupamento por dia e rótulos.
 *
 * `Escala.data` é data de calendário (meia-noite UTC). A listagem agrupava com
 * `getFullYear()/getMonth()/getDate()` e rotulava com `getDay()`, que leem o
 * fuso de quem executa: no navegador em −03, a escala de domingo 01/03 aparecia
 * como "Sáb, 28/02" — e o SSR (servidor em UTC) mostrava outra coisa.
 *
 * Isomórfico: roda no loader e no componente com o mesmo resultado.
 */
import { toIsoCalendarDate, toUtcDayStart } from "./date";

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;

/** `DD/MM` de uma data de calendário. */
export function diaMesBR(data: Date): string {
  const dia = String(data.getUTCDate()).padStart(2, "0");
  const mes = String(data.getUTCMonth() + 1).padStart(2, "0");
  return `${dia}/${mes}`;
}

/** Dia da semana abreviado de uma data de calendário. */
export function diaDaSemanaBR(data: Date): string {
  return DIAS[data.getUTCDay()]!;
}

/** Agrupa itens por dia de calendário, em ordem cronológica. */
export function agruparPorDia<T extends { data: Date | string }>(
  itens: readonly T[],
): Array<{ key: string; data: Date; items: T[] }> {
  const mapa = new Map<string, T[]>();
  for (const item of itens) {
    const key = toIsoCalendarDate(new Date(item.data));
    const grupo = mapa.get(key) ?? [];
    grupo.push(item);
    mapa.set(key, grupo);
  }
  return [...mapa.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, items]) => ({ key, data: toUtcDayStart(key), items }));
}
