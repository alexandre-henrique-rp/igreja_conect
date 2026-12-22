/**
 * Service de Convites — criação de senha via token temporário.
 *
 * Fluxo:
 * 1. Admin cadastra membro com cargo + email → `criarConvite`
 * 2. Retorna URL + texto formatado para WhatsApp/Telegram
 * 3. Membro acessa URL → `validarConvite` → cria senha → `usarConvite`
 *
 * Token: UUID v4, expira em 2 horas, uso único.
 */
// Garante que `process.env.BASE_URL` esteja populado a partir de `.env`
// antes da constante de módulo ser avaliada. Vite/RR7 não injetam
// vars sem prefixo `VITE_` em `process.env` por padrão — só em
// `import.meta.env` — então sem este import o fallback
// `http://localhost:5173` vence em qualquer ambiente.
import "dotenv/config";
import { prisma } from "~/db/prisma.server";
import { hashPassword } from "./auth.server";

const CONVITE_EXPIRY_MS = 2 * 60 * 60 * 1000; // 2 horas

/**
 * Resolve a URL base do convite em tempo de chamada.
 *
 * Lê `process.env.BASE_URL` dinamicamente (em vez de cachear em
 * constante de módulo) para garantir que o valor de `.env` esteja
 * disponível mesmo em cenários onde o módulo é importado antes do
 * carregamento do dotenv por outro entrypoint.
 *
 * @returns URL base sem barra final (ex: `https://app.example.com`).
 */
function getBaseUrl(): string {
  return process.env.BASE_URL ?? "http://localhost:5173";
}

const CARGO_LABELS: Record<string, string> = {
  ADMIN: "Administrador",
  PASTOR: "Pastor(a)",
  SECRETARIO: "Secretário(a)",
  DISCIPULADOR: "Discipulador(a)",
  FINANCEIRO: "Financeiro",
  LIDER_MINISTERIO: "Líder de Ministério",
};

/**
 * Gera um token de convite para o membro criar sua senha.
 *
 * @param membroId - UUID do membro.
 * @param membroNome - Nome do membro (para o texto do convite).
 * @param cargo - Cargo do membro (para o texto do convite).
 * @returns Token, URL completa e texto formatado para cópia.
 */
export async function criarConvite(
  membroId: string,
  membroNome: string,
  cargo: string
): Promise<{ token: string; url: string; textoConvite: string }> {
  const token = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + CONVITE_EXPIRY_MS);

  // Um convite válido por membro (S11): o novo revoga os pendentes. Antes, um
  // link enviado à pessoa errada continuava valendo mesmo depois de o admin
  // gerar outro.
  await prisma.$transaction([
    prisma.conviteToken.updateMany({
      where: { membroId, usedAt: null },
      data: { usedAt: new Date() },
    }),
    prisma.conviteToken.create({
      data: {
        membroId,
        token,
        expiresAt,
      },
    }),
  ]);

  const url = `${getBaseUrl()}/convite/${token}`;
  const cargoFormatado = CARGO_LABELS[cargo] ?? cargo;

  const textoConvite = [
    `Olá ${membroNome}!`,
    ``,
    `Você foi convidado(a) para fazer parte do sistema *Igreja Connect* como *${cargoFormatado}*.`,
    ``,
    `Para criar sua senha e acessar o sistema, clique no link abaixo (válido por 2 horas):`,
    ``,
    url,
    ``,
    `Se tiver dúvidas, entre em contato com a administração da igreja.`,
  ].join("\n");

  return { token, url, textoConvite };
}

/**
 * Valida um token de convite.
 *
 * @param token - Token UUID da URL.
 * @returns Dados do membro se válido, null se inválido/expirado/já usado.
 */
export async function validarConvite(
  token: string
): Promise<{ membroId: string; membroNome: string } | null> {
  const convite = await prisma.conviteToken.findUnique({
    where: { token },
    include: { membro: { select: { id: true, nome: true, cargo: true } } },
  });

  if (!convite) return null;
  if (convite.usedAt) return null;
  if (convite.expiresAt.getTime() < Date.now()) return null;
  // Convite emitido antes de o cargo ser retirado não define mais senha (S11).
  if (!convite.membro.cargo) return null;

  return { membroId: convite.membro.id, membroNome: convite.membro.nome };
}

/**
 * Marca um token como usado e define a senha do membro.
 *
 * **Uso único é garantido aqui, não no chamador.** A versão anterior buscava o
 * token selecionando só `id` e `membroId`, sem olhar `usedAt` nem `expiresAt`, e
 * gravava incondicionalmente. A checagem vivia apenas em `validarConvite`,
 * chamado antes pela action, então a janela entre validar e usar permitia que
 * duas submissões simultâneas definissem a senha — e um token já consumido
 * voltava a funcionar se `usarConvite` fosse chamado direto.
 *
 * Agora o consumo é um `updateMany` condicional: só vence quem encontrar
 * `usedAt: null` e prazo válido. A ordem importa — o token é consumido primeiro
 * e a senha é gravada depois, tudo na mesma transação, então uma falha ao
 * gravar a senha desfaz também o consumo.
 *
 * @param token - Token UUID.
 * @param senha - Senha em texto puro (será hasheada).
 * @throws {Error} Se o convite não existe, expirou ou já foi usado.
 */
export async function usarConvite(token: string, senha: string): Promise<void> {
  // Hash fora da transação: bcrypt é deliberadamente lento e não deve manter a
  // transação aberta.
  const senhaHash = await hashPassword(senha);

  await prisma.$transaction(async (tx) => {
    const { count } = await tx.conviteToken.updateMany({
      where: {
        token,
        usedAt: null,
        expiresAt: { gt: new Date() },
        membro: { cargo: { not: null } },
      },
      data: { usedAt: new Date() },
    });

    if (count === 0) {
      throw new Error("Convite inválido, expirado ou já utilizado.");
    }

    const convite = await tx.conviteToken.findFirst({
      where: { token },
      select: { membroId: true },
    });

    if (!convite) {
      // Inalcançável: o updateMany acima já encontrou a linha. Checado para não
      // depender de non-null assertion.
      throw new Error("Convite não encontrado.");
    }

    await tx.membro.update({
      where: { id: convite.membroId },
      data: { senhaHash },
    });

    // Senha nova derruba toda sessão existente (S4). O convite é o fluxo de
    // recuperação desde a Fase 13; sem isto, a sessão de quem comprometeu a
    // conta seguia válida até o teto absoluto de 30 dias.
    await tx.session.deleteMany({ where: { membroId: convite.membroId } });

    await tx.auditLog.create({
      data: {
        membroId: convite.membroId,
        event: "senha.definida_via_convite",
        actorId: convite.membroId,
      },
    });
  });
}
