/**
 * Guarda da convenção de data (Fase 5 / Task 9).
 *
 * O projeto tem uma fonte única para data e fuso em `app/lib/date.ts`. Dois
 * padrões a contornam e produzem dia errado:
 *
 * 1. `toISOString().split("T")[0]` e `.slice(0, 10)` — dependem de como a
 *    `Date` foi construída. Se veio de componentes locais, o dia desloca.
 * 2. `getDate()`, `getMonth()` e `getFullYear()` — leem o fuso do processo.
 *    Num servidor em UTC, entre 00:00 e 03:00 o dia de São Paulo ainda é o
 *    anterior.
 *
 * Este teste **não** exige que o código esteja todo limpo: a dívida existente
 * está listada nas listas de dívida, por padrão. O que ele
 * impede é a dívida **crescer**: qualquer arquivo novo com esses padrões, ou
 * qualquer reintrodução num arquivo já corrigido, falha aqui.
 *
 * Ao corrigir um arquivo, remova-o da lista. A lista encolhendo é o sinal de
 * progresso; se ela parar de encolher, o débito está sendo tolerado.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = join(import.meta.dirname, "..");

/**
 * Dívida conhecida, por padrão. Cada lista é o retrato do código quando o
 * padrão passou a ser vigiado; ela só pode encolher.
 *
 * Fase 24 tirou `visitantes._index.tsx` (começo do mês no fuso do processo).
 *
 * Fase 22 tirou `ministerios.$id.tsx` (mês corrente do relógio do servidor).
 *
 * Fase 21 tirou daqui `disponibilidades.server.ts`, `escalas._index.tsx` e
 * `eventos._index.tsx`, e acrescentou três padrões que a guarda não via e que
 * deixaram passar erros reais: o evento gravado 3 h adiantado (ISO local), a
 * ficha de patrimônio um dia atrás (`toLocaleDateString` sem fuso) e a escala
 * do dia 1 duplicada ao regerar (`new Date(ano, mes, dia)`).
 */
const DEBITO_ANTIGO = new Set([
  "components/CalendarioDisponibilidade.tsx",
  "routes/app/escalas.novo.tsx",
  "routes/app/escalas.$id.editar.tsx",
  "routes/app/estoque._index.tsx",
  "routes/app/estoque.movimentacoes.tsx",
  "routes/app/visitantes.novo.tsx",
  "lib/caixas.server.ts",
  "lib/dashboard.server.ts",
  "lib/finance.server.ts",
  "lib/lancamentos.server.ts",
  "lib/relatorios.server.ts",
  "routes/app/financeiro._index.tsx",
  "routes/app/financeiro.relatorios._index.tsx",
  "lib/format-date.ts",
]);

const DEBITO_CONSTRUTOR_LOCAL = new Set([
  "components/CalendarioDisponibilidade.tsx",
  "lib/dashboard.server.ts",
  "lib/relatorios.server.ts",
]);

const DEBITO_LOCALE_SEM_FUSO = new Set([
  "components/CalendarioDisponibilidade.tsx",
  "components/CardManutencao.tsx",
  "components/CardMovimentacao.tsx",
  "components/TabelaManutencoes.tsx",
  "components/TabelaMovimentacoes.tsx",
  "lib/dashboard.server.ts",
  "lib/relatorios.server.ts",
  "routes/app/_index.tsx",
  "routes/app/escalas.novo.tsx",
  "routes/app/estoque.$id.retorno.tsx",
  "routes/app/estoque.movimentacoes.tsx",
  "routes/app/estoque.requisicoes.$id.tsx",
  "routes/app/estoque.requisicoes._index.tsx",
  "routes/app/financeiro._index.tsx",
  "routes/app/financeiro.transferencias.$id.tsx",
  "routes/app/visitantes.$id.tsx",
  "routes/app/visitantes._index.tsx",
]);

const DEBITO_ISO_LOCAL = new Set(["components/CalendarioDisponibilidade.tsx"]);

/** Varre `app/` por arquivos de código, ignorando testes e tipos gerados. */
function arquivosDeCodigo(dir: string, saida: string[] = []): string[] {
  for (const entrada of readdirSync(dir)) {
    const caminho = join(dir, entrada);
    if (statSync(caminho).isDirectory()) {
      if (entrada === "node_modules" || entrada === "+types") continue;
      arquivosDeCodigo(caminho, saida);
      continue;
    }
    if (!/\.tsx?$/.test(entrada)) continue;
    if (/\.test\.tsx?$/.test(entrada)) continue;
    saida.push(caminho);
  }
  return saida;
}

const PADROES = [
  {
    nome: 'toISOString().split("T")[0] ou .slice(0, 10)',
    regex: /toISOString\(\)\s*\.\s*(split\(|slice\()/,
    alternativa: "toIsoCalendarDate() ou todayInSaoPaulo()",
    debito: DEBITO_ANTIGO,
    teto: 14,
  },
  {
    nome: "getDate() / getMonth() / getFullYear() locais",
    regex: /\.get(Date|Month|FullYear)\(\)/,
    alternativa:
      "os getters UTC para data de calendário, ou formatInstantBR() para instante",
    debito: DEBITO_ANTIGO,
    teto: 14,
  },
  {
    nome: "new Date(ano, mes, dia) no fuso do processo",
    regex: /new Date\(\s*[A-Za-z_][\w.]*\s*,/,
    alternativa: "intervaloDoMes(), toUtcDayStart() ou Date.UTC()",
    debito: DEBITO_CONSTRUTOR_LOCAL,
    teto: 3,
  },
  {
    nome: "toLocaleDateString/toLocaleString sem timeZone",
    regex:
      /toLocale(?:Date|Time)?String\(\s*(?:"pt-BR"|'pt-BR'|undefined)?\s*(?:,\s*\{(?:(?!timeZone)[^{}])*\})?\s*\)/,
    alternativa:
      "formatCalendarDateBR()/formatCalendarDateLongBR() para data de calendário, formatInstantBR()/formatInstantDateBR() para instante",
    debito: DEBITO_LOCALE_SEM_FUSO,
    teto: 17,
  },
  {
    nome: 'data e hora montadas como "YYYY-MM-DDTHH:MM" sem fuso',
    regex: /(?:T\$\{|["'`]T\d{2}:\d{2}(?::\d{2})?["'`])/,
    alternativa: "instanteEmSaoPaulo() para hora digitada, toUtcDayStart()/toUtcDayEnd() para dia",
    debito: DEBITO_ISO_LOCAL,
    teto: 1,
  },
];

/** O módulo da convenção pode citar os padrões na documentação. */
const ISENTOS = new Set(["lib/date.ts", "lib/date-convention.test.ts"]);

describe("convenção de data", () => {
  const arquivos = arquivosDeCodigo(RAIZ);

  it("encontra arquivos para analisar", () => {
    expect(arquivos.length).toBeGreaterThan(50);
  });

  for (const { nome, regex, alternativa, debito } of PADROES) {
    it(`nenhum arquivo novo usa ${nome}`, () => {
      const infratores: string[] = [];

      for (const caminho of arquivos) {
        const rel = relative(RAIZ, caminho).replace(/\\/g, "/");
        if (ISENTOS.has(rel) || debito.has(rel)) continue;

        // Ignora o padrão quando aparece só em comentário.
        const codigo = readFileSync(caminho, "utf-8")
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/^\s*\/\/.*$/gm, "");

        if (regex.test(codigo)) infratores.push(rel);
      }

      expect(
        infratores,
        `Use ${alternativa} de app/lib/date.ts. ` +
          `A dívida deste padrão só encolhe; não inclua arquivo novo na lista.`,
      ).toEqual([]);
    });
  }

  it.each(PADROES.map((p) => [p.nome, p.debito, p.teto] as const))(
    "a dívida de %s não cresce",
    (_nome, debito, teto) => {
      // Ao corrigir um arquivo, tire-o da lista e baixe o teto. Nunca suba.
      expect(debito.size).toBeLessThanOrEqual(teto);
    },
  );

  it("cada arquivo em dívida ainda tem o padrão (lista não acumula corrigidos)", () => {
    const corrigidos: string[] = [];
    for (const { nome, regex, debito } of PADROES) {
      for (const rel of debito) {
        let codigo = "";
        try {
          codigo = readFileSync(join(RAIZ, rel), "utf-8")
            .replace(/\/\*[\s\S]*?\*\//g, "")
            .replace(/^\s*\/\/.*$/gm, "");
        } catch {
          continue;
        }
        // Padrões que dividem a mesma lista: basta um deles casar.
        const irmaos = PADROES.filter((p) => p.debito === debito);
        if (!irmaos.some((p) => p.regex.test(codigo))) corrigidos.push(`${nome}: ${rel}`);
      }
    }
    expect(corrigidos, "Tire da lista de dívida o que já foi corrigido.").toEqual([]);
  });

  it("todo arquivo listado como débito ainda existe", () => {
    // Evita que a lista acumule caminhos mortos depois de renomear ou apagar.
    const todos = new Set(PADROES.flatMap((p) => [...p.debito]));
    const inexistentes = [...todos].filter((rel) => {
      try {
        statSync(join(RAIZ, rel));
        return false;
      } catch {
        return true;
      }
    });
    expect(inexistentes).toEqual([]);
  });
});
