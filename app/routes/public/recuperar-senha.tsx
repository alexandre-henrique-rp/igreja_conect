/**
 * Rota pública `/recuperar-senha` — página informativa, sem redefinição.
 *
 * **Por que não há formulário aqui.** A versão anterior redefinia a senha em
 * dois passos: `step=verificar` conferia e-mail + nome, `step=redefinir`
 * gravava a senha nova. O passo 2 não verificava nada do passo 1 — sem token,
 * sem sessão, sem marca no banco. O único elo entre os dois era um campo
 * `email` escondido no formulário, escolhido por quem enviava. Um único POST
 * assumia qualquer conta cujo e-mail o atacante conhecesse:
 *
 *     step=redefinir&email=admin@igreja.local&senha=…&confirmarSenha=…
 *
 * O passo 1 também não verificava identidade: comparava o nome com
 * `includes` nos dois sentidos, então qualquer pedaço do nome passava.
 *
 * **Fluxo atual.** A redefinição acontece pelo lado autenticado: um
 * administrador gera um link de convite em `/app/membros/:id`
 * (`intent=gerar-convite` → `criarConvite`) e o entrega ao membro, que define a
 * própria senha em `/convite/:token` — token UUID v4, uso único, validade de 2
 * horas, consumido em transação. O administrador nunca vê nem escolhe a senha.
 *
 * Autosserviço com token enviado por e-mail depende de infraestrutura de envio,
 * que o projeto ainda não tem.
 */
import { Link } from "react-router";
import { AuthCard, AuthLayout } from "~/components/ds";

export function meta() {
  return [{ title: "Recuperar senha · Igreja Conect" }];
}

/** Página estática: nada a carregar. */
export async function loader() {
  return null;
}

export default function RecuperarSenhaPage() {
  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:rounded-md focus:bg-accent focus:text-white focus:text-sm focus:font-medium focus:shadow-lg focus:outline-none"
      >
        Pular para o conteúdo
      </a>
      <AuthLayout variant="centered" id="main-content">
        <div className="w-full max-w-md">
          <div className="auth-logo-row justify-center">
            <span className="brand-mark" aria-hidden="true" />
            <span className="brand-name">Igreja Conect</span>
          </div>

          <AuthCard
            title="Recuperar senha"
            lead="Peça um link de acesso à administração da igreja."
            footer={
              <Link
                to="/login"
                className="font-semibold text-accent-strong hover:underline focus-visible:outline-none focus-visible:underline"
              >
                Voltar para o login
              </Link>
            }
          >
            <div className="space-y-4 text-sm text-muted">
              <p>
                Fale com a secretaria ou com um administrador e peça um link
                para criar uma nova senha. Ele chega por WhatsApp ou outro canal
                que vocês já usam.
              </p>
              <p>
                O link vale por 2 horas e só funciona uma vez. Quem abrir
                escolhe a própria senha — a administração não tem acesso a ela.
              </p>
            </div>
          </AuthCard>
        </div>
      </AuthLayout>
    </>
  );
}
