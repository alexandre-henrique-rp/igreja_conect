/**
 * Tradução de erros para mensagem de usuário (Fase 12).
 *
 * Os `ErrorBoundary` de rota faziam `message = error.message` sem condição, então
 * um erro cru do Prisma chegava à tela em produção:
 *
 * ```
 * Invalid `prisma.membro.delete()` invocation:
 * Foreign key constraint violated on the foreign key
 * ```
 *
 * Isso é ruim por dois motivos. O usuário não entende nem pode agir, e a
 * mensagem revela nome de tabela, de constraint e a forma da consulta — detalhe
 * de implementação que não deve sair para o cliente.
 *
 * `app/root.tsx` já fazia certo, exibindo `error.message` apenas em
 * `import.meta.env.DEV`. Este módulo leva a mesma disciplina para as rotas e
 * ainda traduz os códigos do Prisma que têm significado de domínio.
 *
 * @example
 *   } else {
 *     message = mensagemDeErro(error);
 *   }
 */
import { BusinessRuleError, NotFoundError } from "./errors";

/** Mensagem usada quando não há nada específico e seguro a dizer. */
const GENERICA =
  "Não foi possível concluir a operação. Tente de novo; se persistir, procure um administrador.";

/**
 * Códigos do Prisma com significado de domínio.
 *
 * Só entram aqui os que o usuário pode entender e, em geral, resolver. Os demais
 * caem na mensagem genérica.
 *
 * @see https://www.prisma.io/docs/reference/api-reference/error-reference
 */
const MENSAGEM_POR_CODIGO: Record<string, string> = {
  // Unique constraint
  P2002: "Já existe um registro com esses dados.",
  // Foreign key constraint — o caso típico é `onDelete: Restrict` protegendo
  // histórico, como excluir membro que está em escala ou movimentação.
  P2003:
    "Este registro está vinculado a outros e por isso não pode ser excluído. " +
    "Arquive-o em vez de excluir, ou remova antes os vínculos.",
  // Registro esperado não encontrado
  P2025: "O registro não foi encontrado. Ele pode ter sido removido por outra pessoa.",
  // Valor acima do que a coluna comporta
  P2000: "Um dos valores informados é longo demais para o campo.",
  // Tabela ausente: erro de migração, não do usuário
  P2021: GENERICA,
};

/** Identifica um erro conhecido do Prisma sem depender do import do client. */
function codigoPrisma(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && /^P\d{4}$/.test(code) ? code : null;
}

/**
 * Converte um erro em mensagem exibível.
 *
 * Erros de domínio (`NotFoundError`, `BusinessRuleError`) têm mensagem escrita
 * para o usuário e passam direto. Códigos conhecidos do Prisma viram texto de
 * domínio. Qualquer outra coisa vira mensagem genérica — exceto em
 * desenvolvimento, onde o original aparece para facilitar o diagnóstico.
 *
 * @param {unknown} error - Erro capturado no `ErrorBoundary`.
 * @returns {string} Mensagem segura para exibição.
 * @example
 *   mensagemDeErro(new NotFoundError("Membro não encontrado.")); // a própria
 *   mensagemDeErro({ code: "P2003" }); // explica o vínculo
 */
export function mensagemDeErro(error: unknown): string {
  if (error instanceof NotFoundError || error instanceof BusinessRuleError) {
    return error.message;
  }

  const codigo = codigoPrisma(error);
  if (codigo) {
    return MENSAGEM_POR_CODIGO[codigo] ?? GENERICA;
  }

  // Em desenvolvimento, mostrar o original acelera o diagnóstico. Em produção,
  // detalhe de implementação não sai para o cliente.
  if (import.meta.env?.DEV && error instanceof Error) {
    return error.message;
  }

  return GENERICA;
}

/** Exportada para os testes e para quem precise comparar com a genérica. */
export const MENSAGEM_GENERICA = GENERICA;
