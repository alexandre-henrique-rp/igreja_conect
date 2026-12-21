/**
 * Teste do componente <FormLogin /> (S01-T07).
 *
 * Estratégia: `createRoutesStub` do react-router v7 com a rota
 * `/login` que tem um `loader` retornando dados mockados (`motivo`,
 * `defaultEmail`) e um `action` no-op. O componente consome via
 * `useActionData`/`useNavigation` — exatamente como em produção.
 *
 * Em ambiente Node (sem DOM real), validamos o **HTML SSR** gerado
 * pelo `renderToString`. Isso prova que:
 * 1. As classes Tailwind certas estão sendo aplicadas.
 * 2. Os atributos ARIA (aria-invalid, role=alert, etc.) estão no markup.
 * 3. A estrutura semântica (label/input/button) está correta.
 */
import { describe, it, expect } from "vitest";
import { createRoutesStub } from "react-router";
import { renderToString } from "react-dom/server";
import { FormLogin } from "./FormLogin";

/**
 * Helper: renderiza o FormLogin dentro de um Router simulado, com
 * `loaderData` mockado. Recebe o `searchParams` para simular
 * `?motivo=expirado` e `?email=...`.
 */
function renderForm(
  props: Parameters<typeof FormLogin>[0] = {},
  search = ""
): string {
  // createRoutesStub com loader que devolve `loaderData` no formato
  // que o componente consome (motivo, defaultEmail).
  const Stub = createRoutesStub([
    {
      path: "/login",
      Component: () => <FormLogin {...props} />,
    },
  ]);
  return renderToString(<Stub initialEntries={[`/login${search}`]} />);
}

describe("<FormLogin />", () => {
  it("renderiza <main id='main-content'> para o skip link da TopbarPublica", () => {
    const html = renderForm();
    expect(html).toContain("<main");
    expect(html).toContain('id="main-content"');
  });

  it("renderiza a marca 'Igreja Conect'", () => {
    const html = renderForm();
    expect(html).toContain("<h1");
    // A marca é "Igreja Conect", com espaço, e aparece nos dois lados do
    // layout split (`FormLogin.tsx:207,240`). "IgrejaConnect" nunca existiu.
    expect(html).toContain("Igreja Conect");
  });

  it("renderiza 'Bem-vindo de volta' e o h1 de acesso", () => {
    const html = renderForm();
    // O layout split usa dois `<h1>` (`:217,243`); não há mais `<h2>`.
    expect(html).toContain("Bem-vindo de volta");
    expect(html).toContain("Acessar conta");
  });

  it("renderiza form com method='post' action='/login'", () => {
    const html = renderForm();
    expect(html).toContain("<form");
    expect(html).toContain('action="/login"');
    expect(html).toContain('method="post"');
  });

  it("renderiza input de e-mail com type=email, autocomplete=email, required", () => {
    const html = renderForm();
    expect(html).toContain('type="email"');
    expect(html).toContain('name="email"');
    // React 19 SSR mantém autoComplete/required em camelCase
    expect(html).toContain("autoComplete=\"email\"");
    expect(html).toContain("required");
  });

  it("renderiza input de senha com type=password, autocomplete=current-password, required", () => {
    const html = renderForm();
    expect(html).toContain('type="password"');
    expect(html).toContain('name="senha"');
    expect(html).toContain("autoComplete=\"current-password\"");
  });

  it("renderiza botão 'Entrar' do tipo submit", () => {
    const html = renderForm();
    expect(html).toContain("Entrar");
    // Botão com type=submit
    expect(html).toContain('type="submit"');
  });

  it("renderiza checkbox 'Lembrar de mim'", () => {
    const html = renderForm();
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('name="manterConectado"');
    expect(html).toContain("Lembrar de mim");
  });

  it("renderiza link 'Esqueceu a senha?'", () => {
    const html = renderForm();
    expect(html).toContain("Esqueceu a senha?");
  });

  it("sem formError: NÃO renderiza <ErrorAlert> de erro", () => {
    const html = renderForm({ formError: undefined });
    // Sem role=alert (a versão que teríamos com ErrorAlert)
    // Pode haver aria-label mas não o container com role=alert para erro
    const alertCount = (html.match(/role="alert"/g) ?? []).length;
    expect(alertCount).toBe(0);
  });

  it("com formError='E-mail ou senha incorretos.': renderiza ErrorAlert", () => {
    const html = renderForm({ formError: "E-mail ou senha incorretos." });
    expect(html).toContain("E-mail ou senha incorretos.");
    expect(html).toContain("role=\"alert\"");
  });

  it("com motivo='expirado': mostra mensagem informativa", () => {
    const html = renderForm({ motivo: "expirado" });
    expect(html).toContain("Sua sessão expirou");
    expect(html).toContain("Faça login novamente");
  });

  it("com fieldErrors.email: input email tem aria-invalid", () => {
    const html = renderForm({
      fieldErrors: { email: "E-mail inválido." },
    });
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("E-mail inválido.");
  });

  it("com fieldErrors.senha: input senha tem aria-invalid", () => {
    const html = renderForm({
      fieldErrors: { senha: "Senha obrigatória." },
    });
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("Senha obrigatória.");
  });

  it("com defaultEmail='user@igreja.local': input email tem defaultValue", () => {
    const html = renderForm({ defaultEmail: "user@igreja.local" });
    // React 19 SSR: defaultValue → value no output
    expect(html).toContain('value="user@igreja.local"');
  });

  it("botão submit tem classes blue (bg-accent)", () => {
    const html = renderForm();
    expect(html).toContain("bg-accent");
  });

  /**
   * O formulário enviava um `<input type="hidden" name="clientIP">` preenchido
   * pelo hook `useClientIP`, que buscava o endereço em `api.ipify.org`. Dois
   * problemas: o IP de todo visitante da tela de login era entregue a um
   * terceiro sem base legal nenhuma (LGPD art. 7º), e o valor voltava ao
   * servidor sob controle do cliente — qualquer um podia escolher que IP
   * apareceria na auditoria e, com o rate limit da Fase 13, que balde contar.
   */
  it("não envia o campo clientIP", () => {
    const html = renderForm();
    expect(html).not.toContain('name="clientIP"');
  });
});
