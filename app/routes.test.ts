/**
 * Testes do registro de rotas (Fase 12).
 *
 * `routes/app/financeiro.transferencias._index.tsx` existia completo — `meta`,
 * `loader` e componente — mas **não estava registrado** em `app/routes.ts`. A
 * Sidebar e três links da própria página de detalhe apontavam para
 * `/app/financeiro/transferencias`, então todos davam 404.
 *
 * Nada no projeto impedia isso: arquivo de rota não registrado não quebra build
 * nem teste. Este arquivo cobre o inverso — todo link interno conhecido precisa
 * ter rota correspondente.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import rotas from "./routes";

/** Entrada do `RouteConfig`, achatada para facilitar a busca. */
type Entrada = { path?: string; file?: string; children?: Entrada[] };

/** Achata a árvore de rotas concatenando os `path` dos ancestrais. */
function achatar(entradas: Entrada[], prefixo = ""): string[] {
  const saida: string[] = [];
  for (const e of entradas) {
    const atual = e.path
      ? `${prefixo}/${e.path}`.replace(/\/+/g, "/")
      : prefixo;
    if (e.path !== undefined) saida.push(atual);
    if (e.children) saida.push(...achatar(e.children, atual));
  }
  return saida;
}

const CAMINHOS = achatar(rotas as unknown as Entrada[]);

/**
 * Diz se um caminho concreto casa com alguma rota registrada.
 *
 * Compara segmento a segmento, aceitando `:param` como curinga, que é como o
 * React Router resolve.
 */
function temRota(alvo: string): boolean {
  const partesAlvo = alvo.split("/").filter(Boolean);
  return CAMINHOS.some((rota) => {
    const partesRota = rota.split("/").filter(Boolean);
    if (partesRota.length !== partesAlvo.length) return false;
    return partesRota.every(
      (seg, i) => seg.startsWith(":") || seg === partesAlvo[i],
    );
  });
}

describe("registro de rotas", () => {
  it("achata a configuração e encontra rotas", () => {
    expect(CAMINHOS.length).toBeGreaterThan(20);
  });

  it("registra a listagem de transferências", () => {
    // O caso que motivou este arquivo.
    expect(CAMINHOS).toContain("/app/financeiro/transferencias");
  });

  it("registra a listagem antes da rota com parâmetro", () => {
    // Se `/:id` vier antes, o segmento literal é capturado pelo parâmetro.
    const iLista = CAMINHOS.indexOf("/app/financeiro/transferencias");
    const iParam = CAMINHOS.indexOf("/app/financeiro/transferencias/:id");
    expect(iLista).toBeGreaterThanOrEqual(0);
    expect(iParam).toBeGreaterThanOrEqual(0);
    expect(iLista).toBeLessThan(iParam);
  });

  it("toda rota para a qual a Sidebar aponta está registrada", () => {
    // Este é o invariante que realmente importa, e que teria pego o caso das
    // transferências: arquivo de rota não registrado não quebra build nem
    // teste, mas o link na navegação dá 404.
    //
    // A configuração de navegação é inline no componente, então o teste lê o
    // arquivo. Frágil a refatoração, mas é o que permite derivar a lista em vez
    // de duplicá-la aqui — duplicar seria repetir o erro que esta auditoria
    // encontrou cinco vezes.
    const sidebar = readFileSync(
      join(import.meta.dirname, "components", "Sidebar.tsx"),
      "utf-8",
    );

    const alvos = [...sidebar.matchAll(/to:\s*"(\/app\/[^"]*)"/g)].map((m) => m[1]);
    expect(alvos.length, "nenhum link encontrado na Sidebar").toBeGreaterThan(5);

    const semRota = alvos.filter((alvo) => !temRota(alvo));
    expect(semRota, "links da Sidebar sem rota registrada").toEqual([]);
  });

  it("não registra o mesmo caminho duas vezes", () => {
    const vistos = new Set<string>();
    const duplicados: string[] = [];
    for (const c of CAMINHOS) {
      if (vistos.has(c)) duplicados.push(c);
      vistos.add(c);
    }
    expect(duplicados).toEqual([]);
  });
});
