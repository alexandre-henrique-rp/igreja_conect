/**
 * Teste do componente <Pagination /> (S02-T03).
 *
 * Valida semântica (`<nav aria-label>`, `<ol>`), preservação de searchParams
 * (exceto `page`) e render dos links Anterior/Próximo e números.
 */
import { describe, it, expect } from "vitest";
import { createRoutesStub } from "react-router";
import { renderToString } from "react-dom/server";
import { Pagination } from "./Pagination";

function renderPagination(
  props: Omit<Parameters<typeof Pagination>[0], "searchParams"> & {
    searchParams?: URLSearchParams;
  }
): string {
  const { searchParams, ...rest } = props;
  const Stub = createRoutesStub([
    {
      path: "/app/membros",
      Component: () => (
        <Pagination
          current={rest.current}
          total={rest.total}
          basePath={rest.basePath}
          totalItems={rest.totalItems}
          pageSize={rest.pageSize}
          searchParams={searchParams}
        />
      ),
    },
  ]);
  return renderToString(<Stub initialEntries={["/app/membros"]} />);
}

describe("<Pagination />", () => {
  it("renderiza <nav> com aria-label 'Paginação'", () => {
    const html = renderPagination({ current: 1, total: 5, basePath: "/app/membros" });
    expect(html).toContain("<nav");
    expect(html).toContain('aria-label="Paginação"');
  });

  it("renderiza <ol> semântico", () => {
    const html = renderPagination({ current: 1, total: 5, basePath: "/app/membros" });
    expect(html).toContain("<ol");
  });

  it("mostra texto 'Página N de M'", () => {
    const html = renderPagination({ current: 2, total: 5, basePath: "/app/membros" });
    // React 19 SSR insere comentários <!-- --> entre texto e número para evitar
    // warning de hydration. Validamos as partes separadas.
    expect(html).toContain("Página");
    expect(html).toContain(" de ");
    expect(html).toContain("2");
    expect(html).toContain("5");
  });

  it("renderiza links para todas as páginas (current/total)", () => {
    const html = renderPagination({ current: 1, total: 3, basePath: "/app/membros" });
    // 3 links de página + Anterior/Próximo (em página 1, não tem Anterior)
    expect(html).toContain("?page=1");
    expect(html).toContain("?page=2");
    expect(html).toContain("?page=3");
  });

  it("preserva searchParams existentes (exceto 'page')", () => {
    const params = new URLSearchParams("tipo=VISITANTE&q=maria");
    const html = renderPagination({
      current: 1,
      total: 3,
      basePath: "/app/membros",
      searchParams: params,
    });
    expect(html).toContain("tipo=VISITANTE");
    expect(html).toContain("q=maria");
    expect(html).toContain("page=2");
  });

  it("current = 1, total > 1: 'Anterior' fica desabilitado", () => {
    const html = renderPagination({ current: 1, total: 3, basePath: "/app/membros" });
    // "Anterior" e "Próximo" continuam no DOM com `aria-disabled`
    // (`Pagination.tsx:59,93`) em vez de serem omitidos. Manter o elemento
    // evita o layout pular entre páginas e preserva o alvo de toque.
    expect(html).toContain("Anterior");
    expect(html).toContain('aria-disabled="true"');
  });

  it("current < total: renderiza link 'Próximo'", () => {
    const html = renderPagination({ current: 2, total: 3, basePath: "/app/membros" });
    expect(html).toContain("Próximo");
    expect(html).toContain("page=3");
  });

  it("current = total, total > 1: 'Próximo' fica desabilitado", () => {
    const html = renderPagination({ current: 3, total: 3, basePath: "/app/membros" });
    expect(html).toContain("Próximo");
    expect(html).toContain("Anterior");
    expect(html).toContain('aria-disabled="true"');
  });

  it("total = 1: esconde a navegação mas mantém a contagem", () => {
    const html = renderPagination({
      current: 1,
      total: 1,
      basePath: "/app/membros",
      totalItems: 1,
    });
    // Navegar entre páginas não faz sentido com uma página só, mas saber
    // quantos registros existem faz. Esconder o bloco inteiro removia o
    // "Exibindo X a Y de N", do qual `membros._index` depende.
    expect(html).not.toContain("Anterior");
    expect(html).not.toContain("Próximo");
    expect(html).toContain("Exibindo 1 a 1 de 1 membros");
  });

  it("total = 0: não renderiza nada", () => {
    const html = renderPagination({ current: 1, total: 0, basePath: "/app/membros" });
    expect(html).toBe("");
  });

  it("total = 0: renderiza null", () => {
    const html = renderPagination({ current: 1, total: 0, basePath: "/app/membros" });
    expect(html).toBe("");
  });

  it("página atual tem destaque visual e aria-current", () => {
    const html = renderPagination({ current: 2, total: 3, basePath: "/app/membros" });
    // O destaque passou a ser fundo sólido (`Pagination.tsx:81`), não texto
    // colorido. `aria-current="page"` é o sinal que importa para leitor de tela.
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("bg-accent");
  });
});
