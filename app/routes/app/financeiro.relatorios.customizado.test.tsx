/**
 * Testes do relatório customizado (Fase 4).
 *
 * A rota não tinha teste nenhum, e tinha quatro defeitos de filtro:
 *
 * 1. Nenhum botão de submit no `<Form method="get">`: só dava para filtrar
 *    apertando Enter dentro de um input de texto.
 * 2. Os selects enviavam `value="all"` para "Todos", o service montava
 *    `where.caixaId = "all"` e o resultado vinha vazio — o inverso do esperado.
 * 3. O select de Status tinha `name` mas ninguém lia o parâmetro.
 * 4. O input de Membro/Fornecedor não tinha `name`, então nunca era enviado.
 *
 * Além disso, `lte: dataFim` com meia-noite descartava o último dia inteiro do
 * período, sumindo com registros.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { toUtcDayStart } from "~/lib/date";
import { prismaTest, setupTestDb } from "../../../tests/helpers/db";

let cleanup: () => Promise<void>;
let loader: typeof import("./financeiro.relatorios.customizado").loader;
let action: typeof import("./financeiro.relatorios.customizado").action;

beforeAll(async () => {
  cleanup = await setupTestDb();
  vi.resetModules();
  const mod = await import("./financeiro.relatorios.customizado");
  loader = mod.loader;
  action = mod.action;
});

afterAll(async () => {
  await cleanup();
});

beforeEach(async () => {
  await prismaTest.lancamento.deleteMany();
  await prismaTest.transferenciaCaixa.deleteMany();
  await prismaTest.caixa.deleteMany();
  await prismaTest.membro.updateMany({ data: { discipuladorId: null } });
  await prismaTest.membro.deleteMany();
});

function routeArgs(request: Request, user: unknown) {
  return {
    request,
    params: {},
    context: { get: () => user },
  } as never;
}

const admin = { id: "u-admin", nome: "Admin", cargo: "ADMIN" as const, isDiscipulador: false, ministeriosLiderados: [] };

/** Loader com a query informada. */
function carregar(query = "") {
  return loader(
    routeArgs(
      new Request(
        `http://localhost/app/financeiro/relatorios/customizado${query}`,
      ),
      admin,
    ),
  );
}

/** Action de exportação com os mesmos filtros, como os campos ocultos enviam. */
async function exportar(campos: Record<string, string>) {
  const formData = new FormData();
  for (const [k, v] of Object.entries(campos)) formData.append(k, v);
  const res = await action(
    routeArgs(
      new Request("http://localhost/app/financeiro/relatorios/customizado", {
        method: "POST",
        body: formData,
      }),
      admin,
    ),
  );
  return (res as Response).text();
}

async function makeCaixa(nome: string) {
  return prismaTest.caixa.create({ data: { nome, saldoCentavos: 0 } });
}

async function makeLancamento(opts: {
  caixaId: string;
  tipo: "ENTRADA" | "SAIDA";
  categoria?: string;
  status?: "PAGO" | "PENDENTE" | "AGENDADO";
  dia: string;
  valorCentavos?: number;
  descricao?: string;
  membroId?: string;
  beneficiario?: string;
}) {
  return prismaTest.lancamento.create({
    data: {
      tipo: opts.tipo,
      categoria: (opts.categoria ?? "OFERTA") as never,
      status: (opts.status ?? "PAGO") as never,
      valorCentavos: opts.valorCentavos ?? 1000,
      caixaId: opts.caixaId,
      dataCompetencia: toUtcDayStart(opts.dia),
      descricao: opts.descricao ?? "Teste",
      membroId: opts.membroId ?? null,
      beneficiario: opts.beneficiario ?? null,
    },
  });
}

describe("relatório customizado — período", () => {
  it("inclui lançamento no último dia do período", async () => {
    // O `lte: dataFim` em meia-noite descartava o dia inteiro.
    const caixa = await makeCaixa("Principal");
    await makeLancamento({ caixaId: caixa.id, tipo: "ENTRADA", dia: "2025-03-31" });

    const r = await carregar("?dataInicio=2025-03-01&dataFim=2025-03-31");
    expect(r.lancamentos).toHaveLength(1);
    expect(r.kpis.totalEntradasCentavos).toBe(1000);
  });

  it("exibe a data igual à que foi gravada, sem deslocar o dia", async () => {
    const caixa = await makeCaixa("Principal");
    await makeLancamento({ caixaId: caixa.id, tipo: "ENTRADA", dia: "2025-03-01" });

    const r = await carregar("?dataInicio=2025-03-01&dataFim=2025-03-31");
    expect(r.lancamentos[0].data).toBe("01/03/2025");
  });

  it("exclui lançamento fora do período", async () => {
    const caixa = await makeCaixa("Principal");
    await makeLancamento({ caixaId: caixa.id, tipo: "ENTRADA", dia: "2025-04-01" });

    const r = await carregar("?dataInicio=2025-03-01&dataFim=2025-03-31");
    expect(r.lancamentos).toHaveLength(0);
  });

  it("alcança registro com hora gravada no último dia (legado)", async () => {
    // A Fase 3 normalizou tudo para meia-noite UTC, o que mascara o bug do
    // `lte`. Este caso grava hora direto no banco, contornando o schema, para
    // provar que `toUtcDayEnd` é o que sustenta a correção: com `dataFim` em
    // meia-noite, um registro às 15:30 do último dia ficaria de fora.
    const caixa = await makeCaixa("Principal");
    await prismaTest.lancamento.create({
      data: {
        tipo: "ENTRADA",
        categoria: "OFERTA" as never,
        status: "PAGO" as never,
        valorCentavos: 1000,
        caixaId: caixa.id,
        dataCompetencia: new Date("2025-03-31T15:30:00.000Z"),
        descricao: "Registro legado com hora",
      },
    });

    const r = await carregar("?dataInicio=2025-03-01&dataFim=2025-03-31");
    expect(r.lancamentos).toHaveLength(1);
  });
});

describe("relatório customizado — sentinel 'all'", () => {
  it('tipo vazio traz entradas e saídas', async () => {
    const caixa = await makeCaixa("Principal");
    await makeLancamento({ caixaId: caixa.id, tipo: "ENTRADA", dia: "2025-03-10" });
    await makeLancamento({ caixaId: caixa.id, tipo: "SAIDA", dia: "2025-03-11" });

    const r = await carregar("?dataInicio=2025-03-01&dataFim=2025-03-31&tipo=");
    expect(r.lancamentos).toHaveLength(2);
  });

  it('tipo=all legado é tratado como ausente, não zera o resultado', async () => {
    const caixa = await makeCaixa("Principal");
    await makeLancamento({ caixaId: caixa.id, tipo: "ENTRADA", dia: "2025-03-10" });
    await makeLancamento({ caixaId: caixa.id, tipo: "SAIDA", dia: "2025-03-11" });

    const r = await carregar(
      "?dataInicio=2025-03-01&dataFim=2025-03-31&tipo=all&categoria=all&caixaId=all&status=all",
    );
    expect(r.lancamentos).toHaveLength(2);
  });

  it("caixaId inexistente devolve lista vazia em vez de erro de enum", async () => {
    const caixa = await makeCaixa("Principal");
    await makeLancamento({ caixaId: caixa.id, tipo: "ENTRADA", dia: "2025-03-10" });

    const r = await carregar(
      "?dataInicio=2025-03-01&dataFim=2025-03-31&caixaId=nao-existe",
    );
    expect(r.lancamentos).toHaveLength(0);
  });
});

describe("relatório customizado — filtros antes mortos", () => {
  it("status filtra de verdade", async () => {
    const caixa = await makeCaixa("Principal");
    await makeLancamento({ caixaId: caixa.id, tipo: "ENTRADA", dia: "2025-03-10", status: "PAGO" });
    await makeLancamento({ caixaId: caixa.id, tipo: "ENTRADA", dia: "2025-03-11", status: "PENDENTE" });

    const r = await carregar(
      "?dataInicio=2025-03-01&dataFim=2025-03-31&status=PENDENTE",
    );
    expect(r.lancamentos).toHaveLength(1);
    expect(r.lancamentos[0].status).toBe("PENDENTE");
  });

  it("busca por nome de membro", async () => {
    const caixa = await makeCaixa("Principal");
    const membro = await prismaTest.membro.create({
      data: { nome: "Maria Aparecida", tipo: "MEMBRO_ATIVO" },
    });
    await makeLancamento({
      caixaId: caixa.id, tipo: "ENTRADA", dia: "2025-03-10",
      categoria: "DIZIMO", membroId: membro.id,
    });
    await makeLancamento({ caixaId: caixa.id, tipo: "ENTRADA", dia: "2025-03-11" });

    const r = await carregar(
      "?dataInicio=2025-03-01&dataFim=2025-03-31&membro=Maria",
    );
    expect(r.lancamentos).toHaveLength(1);
  });

  it("a mesma busca alcança o beneficiário de uma saída", async () => {
    // Saída não tem membro vinculado, tem beneficiário. O campo da UI é um só.
    const caixa = await makeCaixa("Principal");
    await makeLancamento({
      caixaId: caixa.id, tipo: "SAIDA", dia: "2025-03-10",
      beneficiario: "Gráfica Horizonte",
    });
    await makeLancamento({ caixaId: caixa.id, tipo: "SAIDA", dia: "2025-03-11" });

    const r = await carregar(
      "?dataInicio=2025-03-01&dataFim=2025-03-31&membro=Horizonte",
    );
    expect(r.lancamentos).toHaveLength(1);
  });
});

describe("relatório customizado — movimentação completa", () => {
  it("não exclui nenhuma categoria, inclusive TRANSFERENCIA", async () => {
    const caixa = await makeCaixa("Principal");
    const categorias = [
      "DIZIMO", "OFERTA", "CAMPANHA", "DESPESA_OPERACIONAL",
      "COMPRA_ESTOQUE", "MANUTENCAO", "TRANSFERENCIA",
    ];
    for (const categoria of categorias) {
      await makeLancamento({ caixaId: caixa.id, tipo: "ENTRADA", dia: "2025-03-10", categoria });
    }

    const r = await carregar("?dataInicio=2025-03-01&dataFim=2025-03-31");
    expect(r.lancamentos).toHaveLength(categorias.length);
    expect(r.lancamentos.map((l) => l.categoria)).toContain("Transferência");
  });

  it("não aplica filtro implícito de status nem limite de linhas", async () => {
    const caixa = await makeCaixa("Principal");
    for (const status of ["PAGO", "PENDENTE", "AGENDADO"] as const) {
      await makeLancamento({ caixaId: caixa.id, tipo: "ENTRADA", dia: "2025-03-10", status });
    }

    const r = await carregar("?dataInicio=2025-03-01&dataFim=2025-03-31");
    expect(r.lancamentos).toHaveLength(3);
  });
});

describe("relatório customizado — CSV", () => {
  it("devolve a mesma contagem de linhas da tela, com os mesmos filtros", async () => {
    const caixa = await makeCaixa("Principal");
    await makeLancamento({ caixaId: caixa.id, tipo: "ENTRADA", dia: "2025-03-10", status: "PAGO" });
    await makeLancamento({ caixaId: caixa.id, tipo: "ENTRADA", dia: "2025-03-11", status: "PENDENTE" });
    await makeLancamento({ caixaId: caixa.id, tipo: "SAIDA", dia: "2025-03-12", status: "PAGO" });

    const filtros = {
      dataInicio: "2025-03-01", dataFim: "2025-03-31",
      tipo: "ENTRADA", categoria: "", caixaId: "", status: "", membro: "",
    };
    const tela = await carregar(
      `?dataInicio=${filtros.dataInicio}&dataFim=${filtros.dataFim}&tipo=${filtros.tipo}`,
    );
    const csv = await exportar(filtros);

    // -1 do cabeçalho; o arquivo termina com CRLF, então a última linha é vazia.
    const linhasCsv = csv.trim().split("\r\n").length - 1;
    expect(linhasCsv).toBe(tela.lancamentos.length);
    expect(linhasCsv).toBe(2);
  });

  it("escapa valor iniciado por = para não virar fórmula no Excel", async () => {
    const caixa = await makeCaixa("Principal");
    await makeLancamento({
      caixaId: caixa.id, tipo: "SAIDA", dia: "2025-03-10",
      beneficiario: "=1+1",
    });

    const csv = await exportar({ dataInicio: "2025-03-01", dataFim: "2025-03-31" });
    expect(csv).toContain("'=1+1");
  });
});
