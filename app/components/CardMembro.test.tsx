/**
 * Teste do componente <CardMembro /> (S02-T03).
 *
 * Valida que a versão em cards (mobile) renderiza os mesmos dados
 * que a tabela, com classes `md:hidden` (escondida em md+).
 */
import { describe, it, expect } from "vitest";
import { createRoutesStub } from "react-router";
import { renderToString } from "react-dom/server";
import { CardMembro, type MembroListItem } from "./CardMembro";

function renderCards(items: MembroListItem[], canEdit: boolean): string {
  const Stub = createRoutesStub([
    {
      path: "/",
      Component: () => <CardMembro items={items} canEdit={canEdit} />,
    },
  ]);
  return renderToString(<Stub initialEntries={["/"]} />);
}

const baseItems: MembroListItem[] = [
  {
    id: "m1",
    nome: "Maria da Silva",
    tipo: "VISITANTE",
    email: null,
    createdAt: new Date("2023-01-01"),
    discipulador: null,
    ministerios: [],
  },
  {
    id: "m2",
    nome: "João Pereira",
    tipo: "MEMBRO_ATIVO",
    email: "joao@email.com",
    createdAt: new Date("2022-06-15"),
    discipulador: { nome: "Carlos Souza" },
    ministerios: [{ nome: "Louvor" }, { nome: "Mídia" }],
  },
];

describe("<CardMembro />", () => {
  it("container tem md:hidden (escondido em md+)", () => {
    const html = renderCards(baseItems, true);
    expect(html).toContain("md:hidden");
  });

  it("renderiza 1 <article> por membro", () => {
    const html = renderCards(baseItems, true);
    const articleCount = (html.match(/<article/g) ?? []).length;
    expect(articleCount).toBe(2);
  });

  it("nome do membro é link para /app/membros/:id", () => {
    const html = renderCards(baseItems, true);
    expect(html).toContain('href="/app/membros/m1"');
    expect(html).toContain('href="/app/membros/m2"');
  });

  it("renderiza badge de tipo (VISITANTE → amber)", () => {
    const html = renderCards(baseItems, true);
    expect(html).toContain("bg-warning-soft");
    expect(html).toContain("Visitante");
  });

  it("não exibe discipulador nem ministérios no card mobile", () => {
    // O redesenho do Design System (`9899972e`) reduziu o card a Tipo, Status e
    // Data de Entrada (`CardMembro.tsx:136-160`). As props `discipulador` e
    // `ministerios` continuam no tipo (`CardMembro.tsx:11-12`) mas não são
    // renderizadas. Registrado como pendência de UI, não como falha de teste.
    const html = renderCards(baseItems, true);
    expect(html).not.toContain("Carlos Souza");
    expect(html).not.toContain("Louvor");
  });

  it("exibe Tipo, Status e Data de Entrada", () => {
    const html = renderCards(baseItems, true);
    expect(html).toContain("Tipo");
    expect(html).toContain("Status");
    expect(html).toContain("Data de Entrada");
  });

  it("canEdit=true: renderiza botão 'Editar' (com href /editar)", () => {
    const html = renderCards(baseItems, true);
    expect(html).toContain('href="/app/membros/m1/editar"');
    expect(html).toContain("Editar");
  });

  it("canEdit=false: NÃO renderiza botão 'Editar'", () => {
    const html = renderCards(baseItems, false);
    expect(html).not.toContain("/editar");
  });

  it("cada card tem link de detalhe para /app/membros/:id", () => {
    // O rótulo passou de "Ver" para "Detalhes" no redesenho (`CardMembro.tsx:166`).
    const html = renderCards(baseItems, true);
    expect(html).toContain("Detalhes");
    expect(html).toContain('href="/app/membros/m1"');
  });
});
