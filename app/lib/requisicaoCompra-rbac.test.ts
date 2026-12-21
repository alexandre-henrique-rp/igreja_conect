/**
 * Testes de autorização das requisições de compra (Fase 8 / A3).
 *
 * `aprovarRequisicao`, `rejeitarRequisicao` e `comprarRequisicao` usavam
 * `assertCanManageEstoque`, que aceita ADMIN, PASTOR e SECRETARIO — o perfil de
 * *almoxarifado*, não o de aprovação. Duas consequências:
 *
 * - o SECRETARIO, que pela matriz apenas **solicita**, aprovava e executava a
 *   própria compra;
 * - o FINANCEIRO, que a matriz habilita a aprovar, recebia 403.
 *
 * E não havia nenhuma checagem de autoaprovação: a mesma pessoa solicitava,
 * aprovava e registrava o pagamento saindo do caixa, sem segunda pessoa no
 * caminho.
 *
 * Decisão registrada: aprovam ADMIN, PASTOR e FINANCEIRO; o único bloqueio de
 * segregação é não aprovar a própria solicitação (RN-EST-06).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../tests/helpers/db";
import type { SessionUser } from "./session.types";

let cleanup: () => Promise<void>;
let aprovarRequisicao: typeof import("./requisicaoCompra.server").aprovarRequisicao;
let rejeitarRequisicao: typeof import("./requisicaoCompra.server").rejeitarRequisicao;
let comprarRequisicao: typeof import("./requisicaoCompra.server").comprarRequisicao;

beforeAll(async () => {
  cleanup = await setupTestDb();
  vi.resetModules();
  const mod = await import("./requisicaoCompra.server");
  aprovarRequisicao = mod.aprovarRequisicao;
  rejeitarRequisicao = mod.rejeitarRequisicao;
  comprarRequisicao = mod.comprarRequisicao;
});

afterAll(async () => {
  await cleanup();
});

beforeEach(async () => {
  await prismaTest.requisicaoCompra.deleteMany();
  await prismaTest.lancamento.deleteMany();
  await prismaTest.caixa.deleteMany();
  await prismaTest.itemEstoque.deleteMany();
  await prismaTest.membro.updateMany({ data: { discipuladorId: null } });
  await prismaTest.membro.deleteMany();
});

function como(cargo: SessionUser["cargo"], id: string): SessionUser {
  return { id, nome: "Autor", cargo, isDiscipulador: false, ministeriosLiderados: [] };
}

async function makeMembro(nome: string) {
  return prismaTest.membro.create({
    data: { nome, tipo: "MEMBRO_ATIVO" },
  });
}

/** Cria uma requisição SOLICITADA pelo membro informado. */
async function makeRequisicao(solicitadoPorId: string) {
  return prismaTest.requisicaoCompra.create({
    data: {
      nomeItem: "Cadeiras",
      quantidade: 10,
      status: "SOLICITADA",
      solicitadoPorId,
    },
  });
}

/** Lê o status da Response lançada pelo RBAC. */
async function statusDe(fn: () => Promise<unknown>): Promise<number> {
  try {
    await fn();
    throw new Error("deveria ter lançado");
  } catch (e) {
    if (e instanceof Response) return e.status;
    throw e;
  }
}

describe("aprovarRequisicao — quem pode aprovar", () => {
  it("SECRETARIO não aprova: pela matriz ele apenas solicita", async () => {
    const solicitante = await makeMembro("Solicitante");
    const req = await makeRequisicao(solicitante.id);
    const secretario = await makeMembro("Secretário");

    expect(
      await statusDe(() =>
        aprovarRequisicao({ id: req.id }, como("SECRETARIO", secretario.id)),
      ),
    ).toBe(403);

    const depois = await prismaTest.requisicaoCompra.findUnique({ where: { id: req.id } });
    expect(depois?.status).toBe("SOLICITADA");
  });

  it("FINANCEIRO aprova: antes recebia 403 indevidamente", async () => {
    const solicitante = await makeMembro("Solicitante");
    const req = await makeRequisicao(solicitante.id);
    const financeiro = await makeMembro("Financeiro");

    await aprovarRequisicao({ id: req.id }, como("FINANCEIRO", financeiro.id));

    const depois = await prismaTest.requisicaoCompra.findUnique({ where: { id: req.id } });
    expect(depois?.status).toBe("APROVADA");
    expect(depois?.aprovadoPorId).toBe(financeiro.id);
  });

  it("ADMIN aprova", async () => {
    const solicitante = await makeMembro("Solicitante");
    const req = await makeRequisicao(solicitante.id);
    const admin = await makeMembro("Admin");

    await aprovarRequisicao({ id: req.id }, como("ADMIN", admin.id));
    const depois = await prismaTest.requisicaoCompra.findUnique({ where: { id: req.id } });
    expect(depois?.status).toBe("APROVADA");
  });

  it("PASTOR aprova", async () => {
    const solicitante = await makeMembro("Solicitante");
    const req = await makeRequisicao(solicitante.id);
    const pastor = await makeMembro("Pastor");

    await aprovarRequisicao({ id: req.id }, como("PASTOR", pastor.id));
    const depois = await prismaTest.requisicaoCompra.findUnique({ where: { id: req.id } });
    expect(depois?.status).toBe("APROVADA");
  });

  it("usuário sem cargo não aprova", async () => {
    const solicitante = await makeMembro("Solicitante");
    const req = await makeRequisicao(solicitante.id);

    expect(
      await statusDe(() => aprovarRequisicao({ id: req.id }, como(null, "qualquer"))),
    ).toBe(403);
  });
});

describe("aprovarRequisicao — autoaprovação", () => {
  it("ADMIN não aprova a própria solicitação", async () => {
    // Quem pede não autoriza: sem isto, a mesma pessoa solicitava, aprovava e
    // registrava o pagamento saindo do caixa.
    const admin = await makeMembro("Admin");
    const req = await makeRequisicao(admin.id);

    expect(
      await statusDe(() => aprovarRequisicao({ id: req.id }, como("ADMIN", admin.id))),
    ).toBe(403);

    const depois = await prismaTest.requisicaoCompra.findUnique({ where: { id: req.id } });
    expect(depois?.status).toBe("SOLICITADA");
  });

  it("FINANCEIRO não aprova a própria solicitação", async () => {
    const financeiro = await makeMembro("Financeiro");
    const req = await makeRequisicao(financeiro.id);

    expect(
      await statusDe(() => aprovarRequisicao({ id: req.id }, como("FINANCEIRO", financeiro.id))),
    ).toBe(403);
  });

  it("outro aprovador aprova a mesma requisição normalmente", async () => {
    const financeiro = await makeMembro("Financeiro");
    const req = await makeRequisicao(financeiro.id);
    const admin = await makeMembro("Admin");

    await aprovarRequisicao({ id: req.id }, como("ADMIN", admin.id));
    const depois = await prismaTest.requisicaoCompra.findUnique({ where: { id: req.id } });
    expect(depois?.status).toBe("APROVADA");
  });
});

describe("rejeitarRequisicao — mesmo conjunto de cargos", () => {
  it("SECRETARIO não rejeita", async () => {
    const solicitante = await makeMembro("Solicitante");
    const req = await makeRequisicao(solicitante.id);
    const secretario = await makeMembro("Secretário");

    expect(
      await statusDe(() =>
        rejeitarRequisicao(
          { id: req.id, observacao: "Fora do orçamento" },
          como("SECRETARIO", secretario.id),
        ),
      ),
    ).toBe(403);
  });

  it("FINANCEIRO rejeita", async () => {
    const solicitante = await makeMembro("Solicitante");
    const req = await makeRequisicao(solicitante.id);
    const financeiro = await makeMembro("Financeiro");

    await rejeitarRequisicao(
      { id: req.id, observacao: "Fora do orçamento" },
      como("FINANCEIRO", financeiro.id),
    );
    const depois = await prismaTest.requisicaoCompra.findUnique({ where: { id: req.id } });
    expect(depois?.status).toBe("REJEITADA");
  });
});

describe("comprarRequisicao — mesmo conjunto de cargos", () => {
  /** Aprova com um terceiro para liberar a etapa de compra. */
  async function requisicaoAprovada(solicitadoPorId: string) {
    const req = await makeRequisicao(solicitadoPorId);
    const aprovador = await makeMembro("Aprovador");
    await aprovarRequisicao({ id: req.id }, como("ADMIN", aprovador.id));
    return req;
  }

  it("SECRETARIO não executa a compra", async () => {
    const solicitante = await makeMembro("Solicitante");
    const req = await requisicaoAprovada(solicitante.id);
    const caixa = await prismaTest.caixa.create({
      data: { nome: "Caixa", saldoCentavos: 100_000 },
    });
    const secretario = await makeMembro("Secretário");

    expect(
      await statusDe(() =>
        comprarRequisicao(
          { id: req.id, valorCentavos: 5_000, caixaId: caixa.id },
          como("SECRETARIO", secretario.id),
        ),
      ),
    ).toBe(403);
  });

  it("FINANCEIRO executa a compra", async () => {
    const solicitante = await makeMembro("Solicitante");
    const req = await requisicaoAprovada(solicitante.id);
    const caixa = await prismaTest.caixa.create({
      data: { nome: "Caixa", saldoCentavos: 100_000 },
    });
    const financeiro = await makeMembro("Financeiro");

    await comprarRequisicao(
      { id: req.id, valorCentavos: 5_000, caixaId: caixa.id },
      como("FINANCEIRO", financeiro.id),
    );
    const depois = await prismaTest.requisicaoCompra.findUnique({ where: { id: req.id } });
    expect(depois?.status).toBe("COMPRADA");
  });

  it("o solicitante pode executar a compra que outra pessoa aprovou", async () => {
    // Decisão registrada: o bloqueio de segregação é só na aprovação.
    const solicitante = await makeMembro("Solicitante");
    const req = await requisicaoAprovada(solicitante.id);
    const caixa = await prismaTest.caixa.create({
      data: { nome: "Caixa", saldoCentavos: 100_000 },
    });

    await comprarRequisicao(
      { id: req.id, valorCentavos: 5_000, caixaId: caixa.id },
      como("FINANCEIRO", solicitante.id),
    );
    const depois = await prismaTest.requisicaoCompra.findUnique({ where: { id: req.id } });
    expect(depois?.status).toBe("COMPRADA");
  });
});

describe("comprarRequisicao — saldo e concorrência", () => {
  async function requisicaoAprovadaPara(solicitadoPorId: string) {
    const req = await makeRequisicao(solicitadoPorId);
    const aprovador = await makeMembro("Aprovador");
    await aprovarRequisicao({ id: req.id }, como("ADMIN", aprovador.id));
    return req;
  }

  it("recusa compra acima do saldo do caixa", async () => {
    const solicitante = await makeMembro("Solicitante");
    const req = await requisicaoAprovadaPara(solicitante.id);
    const caixa = await prismaTest.caixa.create({
      data: { nome: "Caixa Pequeno", saldoCentavos: 1_000 },
    });
    const financeiro = await makeMembro("Financeiro");

    await statusDe(() =>
      comprarRequisicao(
        { id: req.id, valorCentavos: 5_000, caixaId: caixa.id },
        como("FINANCEIRO", financeiro.id),
      ),
    );

    // Nada pode ter sido debitado nem a requisição mudado de estado.
    const depois = await prismaTest.caixa.findUnique({ where: { id: caixa.id } });
    expect(depois?.saldoCentavos).toBe(1_000);
    const reqDepois = await prismaTest.requisicaoCompra.findUnique({ where: { id: req.id } });
    expect(reqDepois?.status).toBe("APROVADA");
  });

  it("debita o caixa com decrement, não com valor absoluto", async () => {
    // Gravar `saldoCentavos: novoSaldo` calculado a partir de uma leitura
    // perdia qualquer escrita concorrente. Este teste confere o resultado do
    // débito; a garantia contra perda vem do `decrement`.
    const solicitante = await makeMembro("Solicitante");
    const req = await requisicaoAprovadaPara(solicitante.id);
    const caixa = await prismaTest.caixa.create({
      data: { nome: "Caixa", saldoCentavos: 100_000 },
    });
    const financeiro = await makeMembro("Financeiro");

    await comprarRequisicao(
      { id: req.id, valorCentavos: 30_000, caixaId: caixa.id },
      como("FINANCEIRO", financeiro.id),
    );

    const depois = await prismaTest.caixa.findUnique({ where: { id: caixa.id } });
    expect(depois?.saldoCentavos).toBe(70_000);
  });

  it("recusa caixa arquivado", async () => {
    // Ganho de reusar o helper canônico: a checagem de caixa arquivado passou a
    // valer aqui, e antes não existia nesta função.
    const solicitante = await makeMembro("Solicitante");
    const req = await requisicaoAprovadaPara(solicitante.id);
    const caixa = await prismaTest.caixa.create({
      data: { nome: "Arquivado", saldoCentavos: 100_000, ativo: false },
    });
    const financeiro = await makeMembro("Financeiro");

    expect(
      await statusDe(() =>
        comprarRequisicao(
          { id: req.id, valorCentavos: 5_000, caixaId: caixa.id },
          como("FINANCEIRO", financeiro.id),
        ),
      ),
    ).toBe(409);
  });
});

describe("comprarRequisicao — atomicidade do estado", () => {
  async function requisicaoAprovadaPara(solicitadoPorId: string, itemEstoqueId?: string) {
    const req = await prismaTest.requisicaoCompra.create({
      data: {
        nomeItem: "Cadeiras",
        quantidade: 10,
        status: "SOLICITADA",
        solicitadoPorId,
        itemEstoqueId: itemEstoqueId ?? null,
      },
    });
    const aprovador = await makeMembro("Aprovador");
    await aprovarRequisicao({ id: req.id }, como("ADMIN", aprovador.id));
    return req;
  }

  it("requisição de item novo também gera lançamento e debita o caixa", async () => {
    // `itemEstoqueId` é nulo quando o item ainda não existe no cadastro — o caso
    // comum de "precisamos comprar algo que não temos". O bloco financeiro
    // estava aninhado em `if (req.itemEstoqueId)`, então nesses casos o dinheiro
    // saía sem lançamento e sem débito no caixa.
    const solicitante = await makeMembro("Solicitante");
    const req = await requisicaoAprovadaPara(solicitante.id);
    const caixa = await prismaTest.caixa.create({
      data: { nome: "Caixa", saldoCentavos: 100_000 },
    });
    const financeiro = await makeMembro("Financeiro");

    await comprarRequisicao(
      { id: req.id, valorCentavos: 25_000, caixaId: caixa.id },
      como("FINANCEIRO", financeiro.id),
    );

    const lancamentos = await prismaTest.lancamento.findMany({
      where: { categoria: "COMPRA_ESTOQUE" },
    });
    expect(lancamentos).toHaveLength(1);
    expect(lancamentos[0].valorCentavos).toBe(25_000);

    const depois = await prismaTest.caixa.findUnique({ where: { id: caixa.id } });
    expect(depois?.saldoCentavos).toBe(75_000);
  });

  it("saldo insuficiente não deixa a requisição marcada como COMPRADA", async () => {
    // A transição de status rodava fora da transação dos efeitos, então a
    // requisição ficava COMPRADA sem dinheiro ter saído nem estoque entrado.
    const solicitante = await makeMembro("Solicitante");
    const req = await requisicaoAprovadaPara(solicitante.id);
    const caixa = await prismaTest.caixa.create({
      data: { nome: "Caixa Pequeno", saldoCentavos: 1_000 },
    });
    const financeiro = await makeMembro("Financeiro");

    await statusDe(() =>
      comprarRequisicao(
        { id: req.id, valorCentavos: 5_000, caixaId: caixa.id },
        como("FINANCEIRO", financeiro.id),
      ),
    );

    const reqDepois = await prismaTest.requisicaoCompra.findUnique({ where: { id: req.id } });
    expect(reqDepois?.status).toBe("APROVADA");
    expect(reqDepois?.compradoPorId).toBeNull();
    expect(await prismaTest.lancamento.count()).toBe(0);
    const caixaDepois = await prismaTest.caixa.findUnique({ where: { id: caixa.id } });
    expect(caixaDepois?.saldoCentavos).toBe(1_000);
  });

  it("comprar duas vezes em paralelo debita o caixa uma vez só", async () => {
    const solicitante = await makeMembro("Solicitante");
    const req = await requisicaoAprovadaPara(solicitante.id);
    const caixa = await prismaTest.caixa.create({
      data: { nome: "Caixa", saldoCentavos: 100_000 },
    });
    const financeiro = await makeMembro("Financeiro");
    const user = como("FINANCEIRO", financeiro.id);

    await Promise.allSettled([
      comprarRequisicao({ id: req.id, valorCentavos: 10_000, caixaId: caixa.id }, user),
      comprarRequisicao({ id: req.id, valorCentavos: 10_000, caixaId: caixa.id }, user),
    ]);

    // O `status: "APROVADA"` no WHERE da transição garante que só a primeira
    // execução produz efeitos.
    expect(await prismaTest.lancamento.count()).toBe(1);
    const depois = await prismaTest.caixa.findUnique({ where: { id: caixa.id } });
    expect(depois?.saldoCentavos).toBe(90_000);
  });
});
