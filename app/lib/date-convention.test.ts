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
 * está listada em `DEBITO_CONHECIDO`, com o módulo responsável. O que ele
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
 * Arquivos que ainda usam data em fuso local, por módulo.
 *
 * Nenhum destes foi auditado ainda: escalas, eventos, ministérios, células e
 * dashboard entram na fase de cobertura restante. Corrigir agora, sem entender
 * as regras desses módulos, arriscaria trocar um bug por outro.
 */
const DEBITO_CONHECIDO = new Set([
  // Escalas e disponibilidade
  "lib/disponibilidades.server.ts",
  "routes/app/escalas._index.tsx",
  "routes/app/escalas.novo.tsx",
  "routes/app/escalas.$id.editar.tsx",
  "components/CalendarioDisponibilidade.tsx",
  // Eventos e ministérios
  "routes/app/eventos._index.tsx",
  "routes/app/ministerios.$id.tsx",
  // Estoque
  "routes/app/estoque._index.tsx",
  "routes/app/estoque.movimentacoes.tsx",
  // Visitantes
  "routes/app/visitantes._index.tsx",
  "routes/app/visitantes.novo.tsx",
  // Financeiro: agregações por mês
  "lib/caixas.server.ts",
  "lib/dashboard.server.ts",
  "lib/finance.server.ts",
  "lib/lancamentos.server.ts",
  "lib/relatorios.server.ts",
  "routes/app/financeiro._index.tsx",
  "routes/app/financeiro.relatorios._index.tsx",
  // Formatação relativa
  "lib/format-date.ts",
]);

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
  },
  {
    nome: "getDate() / getMonth() / getFullYear() locais",
    regex: /\.get(Date|Month|FullYear)\(\)/,
    alternativa:
      "os getters UTC para data de calendário, ou formatInstantBR() para instante",
  },
];

/** O módulo da convenção pode citar os padrões na documentação. */
const ISENTOS = new Set(["lib/date.ts", "lib/date-convention.test.ts"]);

describe("convenção de data", () => {
  const arquivos = arquivosDeCodigo(RAIZ);

  it("encontra arquivos para analisar", () => {
    expect(arquivos.length).toBeGreaterThan(50);
  });

  for (const { nome, regex, alternativa } of PADROES) {
    it(`nenhum arquivo novo usa ${nome}`, () => {
      const infratores: string[] = [];

      for (const caminho of arquivos) {
        const rel = relative(RAIZ, caminho).replace(/\\/g, "/");
        if (ISENTOS.has(rel) || DEBITO_CONHECIDO.has(rel)) continue;

        // Ignora o padrão quando aparece só em comentário.
        const codigo = readFileSync(caminho, "utf-8")
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/^\s*\/\/.*$/gm, "");

        if (regex.test(codigo)) infratores.push(rel);
      }

      expect(
        infratores,
        `Use ${alternativa} de app/lib/date.ts. ` +
          `Se o arquivo for dívida antiga, inclua-o em DEBITO_CONHECIDO com o motivo.`,
      ).toEqual([]);
    });
  }

  it("o débito conhecido não cresce sem registro", () => {
    // Trava o tamanho da dívida. Ao corrigir um arquivo, remova-o da lista e
    // baixe este número; ele nunca deve subir.
    expect(DEBITO_CONHECIDO.size).toBeLessThanOrEqual(20);
  });

  it("todo arquivo listado como débito ainda existe", () => {
    // Evita que a lista acumule caminhos mortos depois de renomear ou apagar.
    const inexistentes = [...DEBITO_CONHECIDO].filter((rel) => {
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
