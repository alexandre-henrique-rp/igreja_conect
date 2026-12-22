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

  /**
   * O card desenhava um avatar próprio com gradientes de paleta literal
   * (`to-teal-500`, `from-rose-400`, `to-pink-500`, `to-orange-500`), proibidos
   * fora dos primitivos: não acompanham o dark mode nem uma troca de tema.
   * A tabela desktop já usava o `<Avatar>` do DS, então o mesmo membro
   * aparecia com cores diferentes conforme a largura da tela.
   */
  it("não usa cor literal da paleta Tailwind", () => {
    const html = renderCards(baseItems, true);
    expect(html).not.toMatch(
      /\b(?:from|to|via|bg|text|border)-(?:slate|gray|red|orange|amber|yellow|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/,
    );
  });

  it("avatar sem foto usa o primitivo do DS, igual à tabela", () => {
    const html = renderCards(baseItems, false);
    // `bg-accent-soft text-accent-strong` é a assinatura do `<Avatar>` do DS.
    expect(html).toContain("bg-accent-soft");
    expect(html).toContain("text-accent-strong");
    expect(html).toContain(">MS<");
  });

  /**
   * O loader manda `discipulador` e `ministerios` e a tabela desktop mostra os
   * dois, mas o card mobile parou de desenhá-los num redesenho. No celular
   * sumia quem acompanha o membro e de que ministérios ele participa.
   */
  it("mostra o discipulador", () => {
    const html = renderCards(baseItems, false);
    expect(html).toContain("Carlos Souza");
  });

  it("mostra os ministérios", () => {
    const html = renderCards(baseItems, false);
    expect(html).toContain("Louvor");
    expect(html).toContain("Mídia");
  });

  it("membro sem discipulador nem ministério não ganha rótulo vazio", () => {
    const html = renderCards([baseItems[0]!], false);
    expect(html).not.toContain("Discipulador");
    expect(html).not.toContain("Ministérios");
  });
});
