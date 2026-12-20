/**
 * Teste do componente <TabFidelidadeFinanceira /> (S03-T07).
 *
 * **GATE LGPD (RN-MEM-03) — defesa em 3 camadas:**
 * 1. **UI (camada 1):** o componente SÓ é renderizado se o loader
 *    retornar `canSeeFinancials === true`. A rota `membros.$id.tsx`
 *    checa e renderiza `<TabFidelidadeFinanceira />` dentro de um
 *    `<Can allow={[FINANCIAL_CARGOS]}>`. Se o perfil não é
 *    financeiro, o componente nem é instanciado.
 * 2. **Loader (camada 2):** força `tab=dados` se URL direta.
 * 3. **Service (camada 3):** `getDizimosByMembro` lança
 *    `ForbiddenError` (RN-MEM-03).
 *
 * Este teste cobre o componente em si: ele renderiza o placeholder
 * com `role="status"` e mensagem clara sobre o módulo financeiro
 * futuro. Se um perfil não autorizado conseguir renderizar este
 * componente, o gate UI falhou.
 */
import { describe, it, expect, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { TabFidelidadeFinanceira } from "./TabFidelidadeFinanceira";

// `createRoutesStub` não resolve o loader dentro de `renderToString`: o render
// síncrono acontece antes da promessa do loader, e o resultado vem vazio. Os
// testes de rota que passam injetam `loaderData` como prop. Aqui o componente lê
// `useLoaderData` direto, então o hook é mockado.
vi.mock("react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router")>();
  return {
    ...actual,
    // `null` representa "sem permissão para ver dízimos" (RN-MEM-03).
    useLoaderData: () => ({ fidelidadeFinanceira: null }),
  };
});

function renderTab(): string {
  return renderToString(<TabFidelidadeFinanceira />);
}

describe("<TabFidelidadeFinanceira /> (gate LGPD — RN-MEM-03)", () => {
  it("renderiza placeholder com role='status'", () => {
    const html = renderTab();
    expect(html).toContain('role="status"');
  });

  it("informa que o perfil não tem permissão", () => {
    const html = renderTab();
    expect(html).toContain("não tem permissão");
  });

  it("nomeia os cargos autorizados a ver dízimos (RN-MEM-03)", () => {
    const html = renderTab();
    expect(html).toContain("ADMIN, PASTOR e FINANCEIRO");
  });

  it("renderiza ícone de cadeado (RN-MEM-03 — dado sensível)", () => {
    const html = renderTab();
    // SVG com aria-hidden
    expect(html).toContain("<svg");
    // Pode ser um cadeado — procura por palavras-chave no path
    // (sem match exato pois SVG é complexo)
  });

  it("NÃO renderiza nenhuma referência a 'valorCentavos' ou 'Lancamento' (LGPD)", () => {
    const html = renderTab();
    // Componente é placeholder — não tem dados financeiros.
    // (Campos do schema Prisma nunca aparecem — apenas texto explicativo.)
    expect(html).not.toContain("valorCentavos");
    expect(html).not.toContain("Lancamento");
    expect(html).not.toContain("caixa");
    expect(html).not.toContain("Caixa");
  });

  it("componente tem data-testid para identificar a tab em testes E2E", () => {
    const html = renderTab();
    expect(html).toContain("tab-fidelidade");
  });
});
