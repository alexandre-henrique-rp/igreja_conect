/**
 * Testes de `excluirItem` (Fase 10 / A9) — preservação do histórico.
 *
 * O schema usa `onDelete: Restrict` em `movimentacaoEstoque` e
 * `manutencaoAtivo` **justamente** para impedir que apagar um item destrua a
 * trilha de movimentações e manutenções. A função contornava essa proteção
 * apagando as filhas primeiro, dentro da mesma transação:
 *
 * ```
 * prisma.movimentacaoEstoque.deleteMany({ where: { itemEstoqueId: id } }),
 * prisma.manutencaoAtivo.deleteMany({ where: { itemEstoqueId: id } }),
 * prisma.itemEstoque.delete({ where: { id } }),
 * ```
 *
 * Nenhuma regra de negócio autoriza isso. Em estoque de igreja, a movimentação
 * é a prova de quem retirou o quê — apagá-la remove a própria auditoria.
 *
 * Decisão: item **com histórico** só pode ser arquivado. Item nunca usado ainda
 * pode ser excluído, para permitir desfazer um cadastro errado.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../tests/helpers/db";
import type { SessionUser } from "./session.types";

let cleanup: () => Promise<void>;
let excluirItem: typeof import("./itemEstoque.server").excluirItem;

beforeAll(async () => {
  cleanup = await setupTestDb();
  vi.resetModules();
  excluirItem = (await import("./itemEstoque.server")).excluirItem;
});

afterAll(async () => {
  await cleanup();
});

beforeEach(async () => {
  await prismaTest.movimentacaoEstoque.deleteMany();
  await prismaTest.manutencaoAtivo.deleteMany();
  await prismaTest.itemEstoque.deleteMany();
  await prismaTest.membro.updateMany({ data: { discipuladorId: null } });
  await prismaTest.membro.deleteMany();
});

const admin: SessionUser = { id: "u-admin", nome: "Admin", cargo: "ADMIN", isDiscipulador: false, ministeriosLiderados: [] };

/** Cria item já arquivado, que é o pré-requisito para a exclusão. */
async function makeItemArquivado(nome = "Cadeira") {
  return prismaTest.itemEstoque.create({
    data: { nome, tipo: "CONSUMO", quantidade: 0, ativo: false },
  });
}

/** Lê o status da Response lançada. */
async function statusDe(fn: () => Promise<unknown>): Promise<number> {
  try {
    await fn();
    throw new Error("deveria ter lançado");
  } catch (e) {
    if (e instanceof Response) return e.status;
    throw e;
  }
}

describe("excluirItem — histórico de movimentação", () => {
  it("não exclui item que tem movimentação", async () => {
    const item = await makeItemArquivado();
    const autorizador = await prismaTest.membro.create({
      data: { nome: "Autorizador", tipo: "MEMBRO_ATIVO", cargo: "ADMIN" },
    });
    await prismaTest.movimentacaoEstoque.create({
      data: {
        itemEstoqueId: item.id,
        quantidade: -5,
        nomeRetirante: "Equipe de Limpeza",
        autorizadoPorId: autorizador.id,
      },
    });

    expect(await statusDe(() => excluirItem(item.id, admin))).toBe(409);

    // A prova real: o histórico continua lá.
    expect(await prismaTest.movimentacaoEstoque.count()).toBe(1);
    expect(await prismaTest.itemEstoque.count()).toBe(1);
  });

  it("não exclui item que tem manutenção", async () => {
    const item = await makeItemArquivado("Projetor");
    await prismaTest.manutencaoAtivo.create({
      data: {
        itemEstoqueId: item.id,
        assistenciaTecnica: "TechLuz Assistência",
        enderecoAssistencia: "Rua das Lâmpadas, 10",
      },
    });

    expect(await statusDe(() => excluirItem(item.id, admin))).toBe(409);
    expect(await prismaTest.manutencaoAtivo.count()).toBe(1);
  });

  it("exclui item nunca usado, para desfazer cadastro errado", async () => {
    const item = await makeItemArquivado("Cadastro Errado");
    await excluirItem(item.id, admin);
    expect(await prismaTest.itemEstoque.count()).toBe(0);
  });

  it("continua exigindo que o item esteja arquivado antes", async () => {
    const ativo = await prismaTest.itemEstoque.create({
      data: { nome: "Ainda Ativo", tipo: "CONSUMO", quantidade: 3, ativo: true },
    });
    expect(await statusDe(() => excluirItem(ativo.id, admin))).toBe(409);
  });

  it("item inexistente devolve 404", async () => {
    expect(
      await statusDe(() => excluirItem("00000000-0000-4000-8000-000000000000", admin)),
    ).toBe(404);
  });
});
