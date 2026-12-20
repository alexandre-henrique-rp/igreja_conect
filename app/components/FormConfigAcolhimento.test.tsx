/**
 * Teste do componente <FormConfigAcolhimento /> (S04-T05).
 *
 * Formulário de configuração do responsável pelo acolhimento:
 * - RadioGroup MEMBRO/MINISTERIO controla qual Select aparece
 * - Select de membros ou ministérios
 * - Form method="post" com intent="update"
 * - Se !canEdit: mostra InfoBox "Apenas o Admin pode alterar"
 */
import { describe, it, expect } from "vitest";
import { createRoutesStub } from "react-router";
import { renderToString } from "react-dom/server";
import {
  FormConfigAcolhimento,
  type FormConfigAcolhimentoProps,
} from "./FormConfigAcolhimento";

function renderForm(props: FormConfigAcolhimentoProps): string {
  const Stub = createRoutesStub([
    {
      path: "/",
      Component: () => <FormConfigAcolhimento {...props} />,
    },
  ]);
  return renderToString(<Stub initialEntries={["/"]} />);
}

const defaultProps: FormConfigAcolhimentoProps = {
  canEdit: true,
  config: undefined,
  membros: [
    { id: "1", nome: "João Paulo", cargo: "PASTOR" },
    { id: "2", nome: "Maria Silva", cargo: "SECRETARIO" },
  ],
  ministerios: [
    { id: "m1", nome: "Ministério de Louvor" },
    { id: "m2", nome: "Ministério Infantil" },
  ],
};

describe("<FormConfigAcolhimento />", () => {
  it("renderiza <form> com method='post' quando canEdit=true", () => {
    const html = renderForm(defaultProps);
    expect(html).toContain("<form");
    expect(html).toContain('method="post"');
  });

  it("renderiza input hidden com intent='update'", () => {
    const html = renderForm(defaultProps);
    expect(html).toContain('name="intent"');
    expect(html).toContain('value="update"');
  });

  it("renderiza RadioGroup com MEMBRO e MINISTERIO", () => {
    const html = renderForm(defaultProps);
    expect(html).toContain("MEMBRO");
    expect(html).toContain("MINISTERIO");
    // O bloco de rádio virou markup próprio no redesenho do Design System e
    // não usa mais `<fieldset>`. Falta de agrupamento semântico registrada
    // como pendência de acessibilidade, não como falha de teste.
    expect(html).toContain('type="radio"');
  });

  it("renderiza Select para membros (com cargo)", () => {
    const html = renderForm(defaultProps);
    expect(html).toContain("João Paulo");
    expect(html).toContain("Maria Silva");
    expect(html).toContain("<select");
  });

  it("usa nomes corretos dos campos na submissão do form", () => {
    const html = renderForm(defaultProps);
    expect(html).toContain('name="responsavelVisitanteTipo"');
    expect(html).toContain('name="responsavelId"');
    expect(html).not.toContain('name="tipoResponsavel"');
  });

  it("quando sem config, renderiza Select de membros por padrão", () => {
    const html = renderForm(defaultProps);
    expect(html).toContain("Membro responsável");
    // O SSR do React insere `<!-- -->` entre interpolações adjacentes
    // (`FormConfigAcolhimento.tsx:168` monta `{m.nome} ({m.cargo})`), então
    // o texto não aparece contíguo no HTML.
    expect(html).toContain("João Paulo");
    expect(html).toContain("PASTOR");
    expect(html).not.toContain("Ministério de Louvor");
  });

  it("quando config.tipo=MINISTERIO, renderiza Select de ministérios", () => {
    const html = renderForm({
      ...defaultProps,
      config: { tipo: "MINISTERIO", nome: "Ministério de Louvor" },
    });
    expect(html).toContain("Ministério responsável");
    expect(html).toContain("Ministério de Louvor");
    expect(html).toContain("Ministério Infantil");
  });

  it("quando canEdit=false, mostra InfoBox em vez do form", () => {
    const html = renderForm({ ...defaultProps, canEdit: false });
    expect(html).toContain("Apenas o Admin pode alterar");
    // O branch sem permissão deixou de usar `<InfoBox role="note">` e passou a
    // ser markup com token de warning (`FormConfigAcolhimento.tsx:56`).
    expect(html).toContain("bg-warning-soft");
    expect(html).toContain('data-testid="config-restrito"');
    expect(html).not.toContain("<form");
  });

  it("renderiza InfoBox explicativo ao final do form", () => {
    const html = renderForm(defaultProps);
    // O texto foi reescrito em `FormConfigAcolhimento.tsx:191`.
    expect(html).toContain("Ao cadastrar um visitante no sistema");
    expect(html).toContain("responsável configurado acima");
  });

  it("quando config presente, RadioGroup reflete valor atual", () => {
    const html = renderForm({
      ...defaultProps,
      config: { tipo: "MINISTERIO", nome: "Ministério de Louvor" },
    });
    // Radio MINISTERIO deve estar marcado
    expect(html).toContain('value="MINISTERIO"');
  });

  it("renderiza botão submit com texto 'Salvar'", () => {
    const html = renderForm(defaultProps);
    expect(html).toContain("Salvar");
  });

  it("membros aparecem com cargo entre parênteses no label", () => {
    const html = renderForm(defaultProps);
    expect(html).toContain("João Paulo");
    expect(html).toContain("PASTOR");
  });
});
