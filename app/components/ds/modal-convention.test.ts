/**
 * Guarda: diálogos passam pelo `<Modal>` do DS (Fase 15).
 *
 * Oito telas abriam diálogos montados à mão com `fixed inset-0` — sem
 * `role="dialog"`, sem Escape e sem trava de foco. Quem navega por teclado
 * apertava Tab e o foco escapava para a página por baixo do overlay; o leitor de
 * tela não anunciava que um diálogo tinha aberto.
 *
 * O teste lê o código-fonte e falha se surgir um overlay novo fora dos lugares
 * que legitimamente implementam um. É estrutural de propósito: o defeito é
 * "alguém reescreveu o modal em vez de usar o primitivo", e isso só se pega
 * olhando o fonte.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const RAIZ = join(__dirname, "..", "..");

/**
 * Arquivos que implementam overlay de propósito.
 *
 * - `components/ds/`: os primitivos.
 * - `components/Dialog.tsx`: modal legado, já acessível (focus trap, Escape,
 *   `role="dialog"`), usado pelos `Modal*.tsx` de domínio.
 * - `components/MobileNavigation.tsx`: drawer, não diálogo — tem a própria
 *   trava de foco e Escape.
 */
const PERMITIDOS = [
  "components/ds/",
  "components/Dialog.tsx",
  "components/MobileNavigation.tsx",
];

function arquivosTsx(dir: string): string[] {
  const saida: string[] = [];
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) {
      saida.push(...arquivosTsx(caminho));
    } else if (nome.endsWith(".tsx") && !nome.includes(".test.")) {
      saida.push(caminho);
    }
  }
  return saida;
}

describe("convenção de modal", () => {
  it("nenhuma tela monta overlay `fixed inset-0` à mão", () => {
    const violacoes: string[] = [];
    for (const arquivo of [
      ...arquivosTsx(join(RAIZ, "routes")),
      ...arquivosTsx(join(RAIZ, "components")),
    ]) {
      const rel = relative(RAIZ, arquivo).replaceAll("\\", "/");
      if (PERMITIDOS.some((p) => rel.startsWith(p))) continue;
      readFileSync(arquivo, "utf8")
        .split("\n")
        .forEach((linha, i) => {
          if (/\bfixed inset-0\b/.test(linha)) violacoes.push(`${rel}:${i + 1}`);
        });
    }

    expect(
      violacoes,
      "Use `<Modal>` de `~/components/ds` (role=dialog, Escape, trava de foco). " +
        "Overlays encontrados:\n" +
        violacoes.join("\n"),
    ).toEqual([]);
  });
});
