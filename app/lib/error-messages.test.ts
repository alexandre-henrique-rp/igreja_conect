/**
 * Testes de `mensagemDeErro` (Fase 12).
 *
 * Cinco `ErrorBoundary` de rota faziam `message = error.message` sem condição,
 * então um erro cru do Prisma chegava à tela em produção, revelando nome de
 * tabela, de constraint e a forma da consulta.
 */
import { describe, expect, it, vi } from "vitest";
import { MENSAGEM_GENERICA, mensagemDeErro } from "./error-messages";
import { BusinessRuleError, ForbiddenError, NotFoundError } from "./errors";

describe("mensagemDeErro — erros de domínio passam direto", () => {
  it("NotFoundError mantém a própria mensagem", () => {
    expect(mensagemDeErro(new NotFoundError("Membro não encontrado."))).toBe(
      "Membro não encontrado.",
    );
  });

  it("BusinessRuleError mantém a própria mensagem", () => {
    // São escritas para o usuário, em PT-BR, e explicam o que fazer.
    const msg = "Discipulador já possui 12 discípulos. Limite atingido.";
    expect(mensagemDeErro(new BusinessRuleError(msg))).toBe(msg);
  });
});

describe("mensagemDeErro — códigos do Prisma viram texto de domínio", () => {
  it("P2003 (foreign key) explica o vínculo em vez de citar a constraint", () => {
    // Caso típico: `onDelete: Restrict` protegendo histórico ao excluir membro
    // que está em escala ou movimentação.
    const msg = mensagemDeErro({ code: "P2003", message: "Foreign key constraint violated" });
    expect(msg).toContain("vinculado");
    expect(msg).not.toContain("Foreign key");
    expect(msg).not.toContain("constraint");
  });

  it("P2002 (unique) fala em registro duplicado", () => {
    const msg = mensagemDeErro({ code: "P2002" });
    expect(msg).toContain("Já existe");
  });

  it("P2025 fala em registro não encontrado", () => {
    expect(mensagemDeErro({ code: "P2025" })).toContain("não foi encontrado");
  });

  it("código desconhecido cai na mensagem genérica", () => {
    expect(mensagemDeErro({ code: "P9999" })).toBe(MENSAGEM_GENERICA);
  });

  it("não confunde um campo `code` qualquer com código do Prisma", () => {
    // Só `P` seguido de 4 dígitos conta; senão um erro de rede com
    // `code: "ECONNREFUSED"` seria lido como código do Prisma.
    expect(mensagemDeErro({ code: "ECONNREFUSED" })).toBe(MENSAGEM_GENERICA);
  });
});

describe("mensagemDeErro — erro genérico não vaza detalhe", () => {
  it("em produção devolve a mensagem genérica", () => {
    vi.stubEnv("DEV", false);
    const vazamento = "Invalid `prisma.membro.delete()` invocation: ...";
    expect(mensagemDeErro(new Error(vazamento))).toBe(MENSAGEM_GENERICA);
    vi.unstubAllEnvs();
  });

  it("valores não-Error também caem na genérica", () => {
    expect(mensagemDeErro("string solta")).toBe(MENSAGEM_GENERICA);
    expect(mensagemDeErro(null)).toBe(MENSAGEM_GENERICA);
    expect(mensagemDeErro(undefined)).toBe(MENSAGEM_GENERICA);
  });

  it("ForbiddenError não é tratado como domínio exibível", () => {
    // Autorização vira Response(403) nos asserts de RBAC; se chegar aqui como
    // Error, não há motivo para detalhar ao usuário.
    vi.stubEnv("DEV", false);
    expect(mensagemDeErro(new ForbiddenError("cargo X não pode Y"))).toBe(
      MENSAGEM_GENERICA,
    );
    vi.unstubAllEnvs();
  });
});
