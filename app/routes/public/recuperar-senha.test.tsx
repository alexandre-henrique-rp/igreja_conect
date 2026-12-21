/**
 * `/recuperar-senha` não redefine senha (Fase 13).
 *
 * A versão anterior tinha dois passos: `step=verificar` conferia e-mail + nome
 * e `step=redefinir` gravava a senha. O passo 2 **não verificava nada do passo
 * 1** — sem token, sem sessão, sem marca no banco. Um único POST assumia
 * qualquer conta cujo e-mail o atacante conhecesse:
 *
 *     step=redefinir&email=admin@igreja.local&senha=Nova1!xx&confirmarSenha=Nova1!xx
 *
 * A correção removeu o `action` inteiro: a rota virou página informativa e a
 * redefinição passou a ser o fluxo de convite, que é autenticado e tokenizado.
 *
 * O teste é estrutural de propósito. Não dá para "testar que o POST não troca a
 * senha" chamando uma função que não existe mais — o que precisa ficar travado
 * é a **ausência** do caminho de escrita não autenticado. Se alguém reintroduzir
 * um `action` nesta rota pública, o primeiro teste falha e obriga a revisão.
 */
import { describe, it, expect } from "vitest";
import { createRoutesStub } from "react-router";
import { renderToString } from "react-dom/server";
import * as rota from "./recuperar-senha";

describe("recuperar-senha — sem caminho de escrita não autenticado", () => {
  it("a rota pública não exporta action", () => {
    expect(
      (rota as Record<string, unknown>).action,
      "Rota pública de recuperação de senha voltou a aceitar POST. Qualquer " +
        "redefinição precisa de token verificado no servidor, não de um campo " +
        "de formulário.",
    ).toBeUndefined();
  });

  it("a página não tem campo de senha nem formulário", () => {
    const Stub = createRoutesStub([
      { path: "/recuperar-senha", Component: rota.default },
    ]);
    const html = renderToString(<Stub initialEntries={["/recuperar-senha"]} />);

    expect(html).not.toContain('type="password"');
    expect(html).not.toContain('name="senha"');
    expect(html).not.toContain('name="step"');
    expect(html).not.toContain("<form");
  });

  it("a página orienta a pedir o link à administração", () => {
    const Stub = createRoutesStub([
      { path: "/recuperar-senha", Component: rota.default },
    ]);
    const html = renderToString(<Stub initialEntries={["/recuperar-senha"]} />);

    expect(html).toContain("administra");
    expect(html).toContain("Voltar para o login");
  });
});
