/**
 * Filtros do relatório customizado (Fase 4).
 *
 * Fonte única de verdade dos filtros, consumida pelo loader da rota e pela
 * action de exportação em CSV. Antes cada um lia os search params por conta
 * própria, então tela e arquivo podiam divergir.
 *
 * ## O que este módulo corrige
 *
 * - **Sentinel `"all"`:** os selects enviavam `value="all"` para "Todos". O
 *   loader repassava cru e o service montava `where.caixaId = "all"`, que não
 *   casa com nada. Escolher "Todos" devolvia zero resultados. Aqui `"all"` e
 *   string vazia viram `undefined`, que é o que significa "sem filtro".
 * - **Cast mentiroso:** a rota fazia `as "ENTRADA" | "SAIDA"` num valor que
 *   podia ser `"all"`, deixando um enum inválido chegar ao Prisma. Agora o
 *   valor é validado contra o enum.
 * - **URL manipulada:** valor fora do enum é descartado em vez de lançar, para
 *   que um link adulterado não derrube a página.
 * - **Período:** o fim vira o último instante do dia. Com meia-noite, o `lte`
 *   descartava o último dia inteiro do período.
 *
 * @see app/lib/date.ts para a convenção de data de calendário.
 */
import { todayInSaoPaulo, toIsoCalendarDate, toUtcDayEnd, toUtcDayStart } from "~/lib/date";
import {
  CATEGORIAS_LANCAMENTO,
  STATUS_LANCAMENTO,
  TIPOS_LANCAMENTO,
} from "./lancamentos";

/** Valor que a UI enviava para "Todos". Mantido só para não quebrar links antigos. */
const SENTINEL_LEGADO = "all";

export type Periodo = {
  /** Início do período, meia-noite UTC. */
  dataInicio: Date;
  /** Fim do período, `23:59:59.999` UTC — inclui o último dia inteiro. */
  dataFim: Date;
  /** `YYYY-MM-DD` para preencher `<input type="date">`. */
  dataInicioISO: string;
  /** `YYYY-MM-DD` para preencher `<input type="date">`. */
  dataFimISO: string;
};

export type FiltrosCustomizado = Periodo & {
  caixaId?: string;
  categoria?: (typeof CATEGORIAS_LANCAMENTO)[number];
  tipo?: (typeof TIPOS_LANCAMENTO)[number];
  status?: (typeof STATUS_LANCAMENTO)[number];
  /** Termo de busca por nome de membro ou beneficiário. */
  membro?: string;
};

/** Normaliza um parâmetro de texto: vazio, só espaços ou `"all"` viram `undefined`. */
function texto(valor: string | null): string | undefined {
  if (valor === null) return undefined;
  const limpo = valor.trim();
  if (limpo === "" || limpo === SENTINEL_LEGADO) return undefined;
  return limpo;
}

/** Valida contra uma lista de valores aceitos; qualquer outra coisa vira `undefined`. */
function doEnum<T extends readonly string[]>(
  valor: string | null,
  aceitos: T,
): T[number] | undefined {
  const limpo = texto(valor);
  if (limpo === undefined) return undefined;
  return (aceitos as readonly string[]).includes(limpo)
    ? (limpo as T[number])
    : undefined;
}

/** `YYYY-MM-DD` válido, ou `undefined`. */
function dataIso(valor: string | null): string | undefined {
  const limpo = texto(valor);
  if (limpo === undefined) return undefined;
  try {
    // `toUtcDayStart` rejeita formato errado e dia inexistente (ex.: 30/02).
    toUtcDayStart(limpo);
    return limpo;
  } catch {
    return undefined;
  }
}

/**
 * Primeiro e último dia do mês de uma data de calendário, em `YYYY-MM-DD`.
 *
 * O dia 0 do mês seguinte é o último dia do mês atual, o que evita tabela de
 * dias por mês e trata ano bissexto sozinho.
 */
function mesDe(iso: string): { inicio: string; fim: string } {
  const [ano, mes] = iso.split("-").map(Number);
  const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const mm = String(mes).padStart(2, "0");
  return {
    inicio: `${ano}-${mm}-01`,
    fim: `${ano}-${mm}-${String(ultimoDia).padStart(2, "0")}`,
  };
}

/**
 * Lê o período (`dataInicio`/`dataFim`) de uma query string.
 *
 * Compartilhado pelo relatório customizado, pelo DRE e pelo Fluxo de Caixa, que
 * antes repetiam a mesma lógica com `new Date(ano, mes, 1)` — meia-noite local,
 * logo deslocada em qualquer fuso diferente de UTC.
 *
 * Nunca lança: data inválida cai no mês corrente de São Paulo.
 *
 * @param searchParams - Query string da requisição.
 * @param now - Referência de "agora", para testes determinísticos.
 * @returns Período normalizado, com o fim incluindo o último dia inteiro.
 * @example
 *   const { dataInicio, dataFim } = parsePeriodo(url.searchParams);
 */
export function parsePeriodo(
  searchParams: URLSearchParams,
  now?: Date,
): Periodo {
  const padrao = mesDe(todayInSaoPaulo(now));

  let inicioISO = dataIso(searchParams.get("dataInicio")) ?? padrao.inicio;
  let fimISO = dataIso(searchParams.get("dataFim")) ?? padrao.fim;

  // Período invertido é erro de digitação, não motivo para lista vazia.
  if (inicioISO > fimISO) {
    [inicioISO, fimISO] = [fimISO, inicioISO];
  }

  return {
    dataInicio: toUtcDayStart(inicioISO),
    dataFim: toUtcDayEnd(fimISO),
    dataInicioISO: inicioISO,
    dataFimISO: fimISO,
  };
}

/** Ano e mês do Balancete, que trabalha com mês fechado em vez de intervalo. */
export type PeriodoMensal = {
  ano: number;
  /** 1 a 12. */
  mes: number;
  /** `AAAA-MM`, para preencher `<input type="month">`. */
  periodoISO: string;
};

/** Faixa plausível de ano, para descartar `periodo` adulterado. */
const ANO_MIN = 1900;
const ANO_MAX = 2200;

/**
 * Lê o período mensal (`periodo=AAAA-MM`) usado pelo Balancete.
 *
 * O default vem do dia corrente em São Paulo, não de `new Date().getMonth()`,
 * que num servidor em UTC devolve o mês errado na virada.
 *
 * @param searchParams - Query string da requisição.
 * @param now - Referência de "agora", para testes determinísticos.
 * @returns Ano e mês válidos; entrada inválida cai no mês corrente.
 * @example
 *   const { ano, mes } = parsePeriodoMensal(url.searchParams);
 */
export function parsePeriodoMensal(
  searchParams: URLSearchParams,
  now?: Date,
): PeriodoMensal {
  const hoje = todayInSaoPaulo(now);
  const [anoPadrao, mesPadrao] = hoje.split("-").map(Number);

  const bruto = texto(searchParams.get("periodo"));
  const match = bruto ? /^(\d{4})-(\d{2})$/.exec(bruto) : null;

  let ano = anoPadrao;
  let mes = mesPadrao;

  if (match) {
    const a = Number(match[1]);
    const m = Number(match[2]);
    if (a >= ANO_MIN && a <= ANO_MAX && m >= 1 && m <= 12) {
      ano = a;
      mes = m;
    }
  }

  return { ano, mes, periodoISO: `${ano}-${String(mes).padStart(2, "0")}` };
}

/**
 * Lê e normaliza os filtros do relatório customizado.
 *
 * Nunca lança: parâmetro inválido cai no default ou vira `undefined`. Um
 * relatório é leitura, então uma URL adulterada deve devolver dados, não erro.
 *
 * @param searchParams - Query string da requisição.
 * @param now - Referência de "agora", para testes determinísticos. O mês padrão
 *   vem do dia corrente em São Paulo, não do relógio do servidor.
 * @returns Filtros normalizados, prontos para o service e para a UI.
 * @example
 *   const f = parseFiltrosCustomizado(new URL(request.url).searchParams);
 *   // f.dataFim já inclui o último dia inteiro do período
 */
export function parseFiltrosCustomizado(
  searchParams: URLSearchParams,
  now?: Date,
): FiltrosCustomizado {
  return {
    ...parsePeriodo(searchParams, now),
    caixaId: texto(searchParams.get("caixaId")),
    categoria: doEnum(searchParams.get("categoria"), CATEGORIAS_LANCAMENTO),
    tipo: doEnum(searchParams.get("tipo"), TIPOS_LANCAMENTO),
    status: doEnum(searchParams.get("status"), STATUS_LANCAMENTO),
    membro: texto(searchParams.get("membro")),
  };
}

/** Reexporta para quem precisa montar os campos ocultos do formulário de CSV. */
export { toIsoCalendarDate };
