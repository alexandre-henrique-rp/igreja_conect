/**
 * Mensagem interna de erro não chega ao usuário (Fase 23 — X4 da auditoria).
 *
 * Seis actions devolviam `err.message` cru para erro que não fosse `Response`.
 * Com o Prisma, isso mostrava na tela coisas como
 * "Invalid `prisma.manutencaoAtivo.findUniqueOrThrow()` invocation … Argument
 * id must not be null": nome de tabela, de coluna e de método.
 *
 * Os services e schemas são simulados: o que se testa é só o tratamento do
 * erro na action. `DEV` é desligado para valer o comportamento de produção.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const INTERNO = "Invalid `prisma.manutencaoAtivo.findUniqueOrThrow()` invocation: Argument `id` must not be null.";
function erroDoPrisma() {
  return Object.assign(new Error(INTERNO), { name: "PrismaClientValidationError", clientVersion: "7.8.0" });
}

const falha = () => Promise.reject(erroDoPrisma());
const schemaValido = { safeParse: (v: unknown) => ({ success: true, data: v }) };

vi.mock("~/lib/rbac.server", async (original) => ({
  ...(await original<typeof import("~/lib/rbac.server")>()),
  assertCanSendToMaintenance: () => {},
  assertCanBaixarPerda: () => {},
  assertCanMovimentarConsumo: () => {},
  assertCanManageEstoque: () => {},
  assertCanSeeFinancialModule: () => {},
}));
vi.mock("~/lib/manutencao.server", () => ({
  retornarDeManutencao: falha,
  baixaPorPerda: falha,
  enviarParaManutencao: falha,
}));
vi.mock("~/lib/movimentacao.server", () => ({ criarMovimentacao: falha }));
vi.mock("~/lib/itemEstoque.server", () => ({ criarItem: falha, getItemEstoqueDetalhe: falha }));
vi.mock("~/lib/lancamentos.server", () => ({ criarLancamento: falha }));
vi.mock("~/lib/schemas/estoque", () => ({
  BaixaPerdaSchema: schemaValido,
  ManutencaoCreateSchema: schemaValido,
  MovimentacaoCreateSchema: schemaValido,
  ItemEstoqueCreateSchema: schemaValido,
}));
vi.mock("~/lib/schemas/lancamentos", async (original) => ({
  ...(await original<typeof import("~/lib/schemas/lancamentos")>()),
  LancamentoCreateSchema: schemaValido,
}));

beforeAll(() => {
  vi.stubEnv("DEV", false);
});
afterAll(() => {
  vi.unstubAllEnvs();
});

const usuario = { id: "u1", nome: "Admin", cargo: "ADMIN", isDiscipulador: false, ministeriosLiderados: [] };

async function executar(modulo: string, campos: Record<string, string> = {}) {
  const { action } = (await import(/* @vite-ignore */ modulo)) as {
    action: (args: unknown) => Promise<unknown>;
  };
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  const request = new Request("http://localhost/x", { method: "POST", body: fd });
  return action({ request, params: { id: "item-1" }, context: { get: () => usuario } });
}

function textoDe(resultado: unknown): string {
  return JSON.stringify(resultado);
}

describe("actions não devolvem mensagem interna do Prisma (X4)", () => {
  it.each([
    ["./estoque.$id.retorno", { manutencaoId: "" }],
    ["./estoque.$id.baixa", {}],
    ["./estoque.$id.manutencao", {}],
    ["./estoque.$id.movimentar", {}],
    ["./estoque.novo", {}],
    ["./financeiro.lancamentos.novo", { valorDisplay: "10,00" }],
  ])("%s", async (modulo, campos) => {
    const r = await executar(modulo, campos);
    const texto = textoDe(r);
    expect(texto).not.toContain("prisma");
    expect(texto).not.toContain("findUniqueOrThrow");
    // Algum aviso ao usuário continua saindo.
    expect(texto).toMatch(/"(error|formError)":"[^"]+"/);
  });
});
