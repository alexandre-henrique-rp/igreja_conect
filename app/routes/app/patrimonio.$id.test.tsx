/**
 * Ficha do patrimônio mostra datas de calendário no dia certo (Fase 21, #3).
 *
 * `dataAquisicao` e `fimGarantia` são gravadas em meia-noite UTC. A ficha usava
 * `toLocaleDateString` sem `timeZone`, então um navegador em −03 mostrava o dia
 * anterior: aquisição em 01/03/2024 aparecia como "29 de fevereiro de 2024".
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRoutesStub } from "react-router";
import { renderToString } from "react-dom/server";
import type { ComponentType } from "react";
import PatrimonioDetalhe from "./patrimonio.$id";

const Detalhe = PatrimonioDetalhe as unknown as ComponentType<{ loaderData: unknown }>;

let tzOriginal: string | undefined;
beforeAll(() => {
  tzOriginal = process.env.TZ;
  // O Node relê o fuso quando TZ muda: reproduz o navegador em Brasília.
  process.env.TZ = "America/Sao_Paulo";
});
afterAll(() => {
  if (tzOriginal === undefined) delete process.env.TZ;
  else process.env.TZ = tzOriginal;
});

function render(permissoes: { podeGerenciar?: boolean; podeDarBaixa?: boolean } = {}) {
  const loaderData = {
    podeGerenciar: false,
    podeDarBaixa: false,
    ...permissoes,
    item: {
      id: "p1",
      nome: "Mesa de som",
      descricao: null,
      numeroSerie: "SN-1",
      statusPatrimonio: "DISPONIVEL",
      localizacaoFisica: "Templo",
      categoria: "Som",
      valorAquisicaoCentavos: 100_000,
      dataAquisicao: "2024-03-01T00:00:00.000Z",
      notaFiscal: null,
      fimGarantia: "2026-01-01T00:00:00.000Z",
      vidaUtilAnos: 5,
      responsavelPatrimonio: null,
      ativo: true,
      createdAt: "2024-03-01T02:00:00.000Z",
      updatedAt: "2024-03-01T02:00:00.000Z",
      manutencoes: [],
    },
  };
  const Stub = createRoutesStub([
    {
      path: "/",
      Component: () => <Detalhe loaderData={loaderData} />,
    },
  ]);
  return renderToString(<Stub initialEntries={["/"]} />);
}

describe("patrimonio.$id — datas", () => {
  it("aquisição em 01/03/2024 aparece como 01 de março, não 29 de fevereiro", () => {
    const html = render();
    expect(html).toContain("01 de março de 2024");
    expect(html).not.toContain("29 de fevereiro");
  });

  it("garantia até 01/01/2026 não aparece como 31 de dezembro de 2025", () => {
    const html = render();
    expect(html).toContain("01 de janeiro de 2026");
    expect(html).not.toContain("31 de dezembro de 2025");
  });

  it("createdAt é instante: 02:00Z é 29/02 23:00 em São Paulo", () => {
    // Instantes continuam no fuso de São Paulo, de propósito.
    expect(render()).toContain("29/02/2024");
  });
});

// Fase 24 (#9 da Fase 16): "Dar baixa" aparecia para PASTOR e SECRETARIO, que
// levavam 403 ao clicar. A baixa por perda é só do ADMIN (RN-EST-05).
describe("patrimonio.$id — botão de baixa", () => {
  it("quem gerencia mas não dá baixa (PASTOR/SECRETARIO) não vê o botão", () => {
    const html = render({ podeGerenciar: true, podeDarBaixa: false });
    expect(html).toContain("Enviar para manutenção");
    expect(html).not.toContain("Dar baixa");
  });

  it("ADMIN vê o botão", () => {
    expect(render({ podeGerenciar: true, podeDarBaixa: true })).toContain("Dar baixa");
  });
});
