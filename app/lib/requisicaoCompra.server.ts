import { prisma } from "~/db/prisma.server";
import { todayAsCalendarDate } from "./schemas/calendar-date";
import {
  assertCanSeeEstoque,
  assertCanManageEstoque,
  assertCanAprovarRequisicao,
  assertNaoAutoaprovacao,
} from "./rbac.server";
import { assertSaldoSuficiente } from "./finance.server";
import { logAction } from "./audit.server";
import {
  RequisicaoCompraCreateSchema,
  AprovarRequisicaoSchema,
  RejeitarRequisicaoSchema,
  ComprarRequisicaoSchema,
} from "./schemas/requisicaoCompra";
import type { SessionUser } from "./session.server";

export type RequisicaoCompraResumo = {
  id: string;
  nomeItem: string;
  quantidade: number;
  status: string;
  justificativa: string | null;
  valorCentavos: number | null;
  observacao: string | null;
  createdAt: Date;
  updatedAt: Date;
  itemEstoque: { id: string; nome: string } | null;
  solicitadoPor: { id: string; nome: string };
  aprovadoPor: { id: string; nome: string } | null;
  compradoPor: { id: string; nome: string } | null;
};

export type RequisicaoCompraDetalhe = RequisicaoCompraResumo & {
  lancamentoId: string | null;
};

function toResumo(raw: {
  id: string;
  nomeItem: string;
  quantidade: number;
  status: string;
  justificativa: string | null;
  valorCentavos: number | null;
  observacao: string | null;
  createdAt: Date;
  updatedAt: Date;
  itemEstoque: { id: string; nome: string } | null;
  solicitadoPor: { id: string; nome: string };
  aprovadoPor: { id: string; nome: string } | null;
  compradoPor: { id: string; nome: string } | null;
  lancamentoId: string | null;
}): RequisicaoCompraDetalhe {
  return {
    id: raw.id,
    nomeItem: raw.nomeItem,
    quantidade: raw.quantidade,
    status: raw.status,
    justificativa: raw.justificativa,
    valorCentavos: raw.valorCentavos,
    observacao: raw.observacao,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
    itemEstoque: raw.itemEstoque,
    solicitadoPor: raw.solicitadoPor,
    aprovadoPor: raw.aprovadoPor,
    compradoPor: raw.compradoPor,
    lancamentoId: raw.lancamentoId,
  };
}

const INCLUDE = {
  itemEstoque: { select: { id: true, nome: true } },
  solicitadoPor: { select: { id: true, nome: true } },
  aprovadoPor: { select: { id: true, nome: true } },
  compradoPor: { select: { id: true, nome: true } },
};

export async function criarRequisicao(
  input: unknown,
  user: SessionUser,
): Promise<{ id: string }> {
  assertCanSeeEstoque(user);

  const parsed = RequisicaoCompraCreateSchema.parse(input);

  const req = await prisma.requisicaoCompra.create({
    data: {
      itemEstoqueId: parsed.itemEstoqueId ?? null,
      nomeItem: parsed.nomeItem,
      quantidade: parsed.quantidade,
      justificativa: parsed.justificativa,
      solicitadoPorId: user.id,
    },
  });

  logAction({
    actorId: user.id,
    actorRole: user.cargo ?? null,
    event: "requisicao_criada",
    details: JSON.stringify({ requisicaoId: req.id }),
  });

  return { id: req.id };
}

export async function listarRequisicoes(
  filtros: { status?: string; page?: number; pageSize?: number },
  user: SessionUser,
): Promise<{
  requisicoes: RequisicaoCompraResumo[];
  total: number;
  page: number;
  pageSize: number;
}> {
  assertCanSeeEstoque(user);

  const where: Record<string, unknown> = {};
  if (filtros.status && filtros.status !== "todas") {
    where.status = filtros.status;
  }

  const page = Math.max(1, filtros.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filtros.pageSize ?? 25));

  const [total, requisicoesRaw] = await Promise.all([
    prisma.requisicaoCompra.count({ where: where as any }),
    prisma.requisicaoCompra.findMany({
      where: where as any,
      orderBy: [{ createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: INCLUDE,
    }),
  ]);

  return {
    requisicoes: requisicoesRaw.map((r) => toResumo(r)),
    total,
    page,
    pageSize,
  };
}

export async function obterRequisicao(
  id: string,
  user: SessionUser,
): Promise<RequisicaoCompraDetalhe | null> {
  assertCanSeeEstoque(user);

  const req = await prisma.requisicaoCompra.findUnique({
    where: { id },
    include: INCLUDE,
  });

  if (!req) return null;
  return toResumo(req);
}

export async function aprovarRequisicao(
  input: unknown,
  user: SessionUser,
): Promise<{ success: true }> {
  // Aprovação não é almoxarifado: `assertCanManageEstoque` aceita SECRETARIO,
  // que pela matriz apenas solicita, e barra FINANCEIRO, que aprova.
  assertCanAprovarRequisicao(user);

  const parsed = AprovarRequisicaoSchema.parse(input);

  // Segregação mínima: quem pede não autoriza. A checagem precisa do autor da
  // requisição, então acontece antes da transição. Ler e depois gravar é seguro
  // aqui porque a identidade do solicitante não muda; a corrida de status
  // continua protegida pelo `status` no `where` do `updateMany`.
  const alvo = await prisma.requisicaoCompra.findUnique({
    where: { id: parsed.id },
    select: { solicitadoPorId: true },
  });
  if (!alvo) {
    throw new Response("Requisição não encontrada.", { status: 404 });
  }
  assertNaoAutoaprovacao(user, alvo.solicitadoPorId);

  const { count } = await prisma.requisicaoCompra.updateMany({
    where: { id: parsed.id, status: "SOLICITADA" },
    data: {
      status: "APROVADA",
      aprovadoPorId: user.id,
      observacao: parsed.observacao || null,
    },
  });

  if (count === 0) {
    const req = await prisma.requisicaoCompra.findUnique({
      where: { id: parsed.id },
      select: { id: true, status: true },
    });
    if (!req) {
      throw new Response("Requisição não encontrada.", { status: 404 });
    }
    if (req.status === "APROVADA") return { success: true }; // idempotente
    throw new Response(
      `Apenas requisições SOLICITADAS podem ser aprovadas (atual: ${req.status}).`,
      { status: 409 },
    );
  }

  logAction({
    actorId: user.id,
    actorRole: user.cargo ?? null,
    event: "requisicao_aprovada",
    details: JSON.stringify({ requisicaoId: parsed.id }),
  });

  return { success: true };
}

export async function rejeitarRequisicao(
  input: unknown,
  user: SessionUser,
): Promise<{ success: true }> {
  // Aprovação não é almoxarifado: `assertCanManageEstoque` aceita SECRETARIO,
  // que pela matriz apenas solicita, e barra FINANCEIRO, que aprova.
  assertCanAprovarRequisicao(user);

  const parsed = RejeitarRequisicaoSchema.parse(input);

  const { count } = await prisma.requisicaoCompra.updateMany({
    where: { id: parsed.id, status: "SOLICITADA" },
    data: {
      status: "REJEITADA",
      aprovadoPorId: user.id,
      observacao: parsed.observacao,
    },
  });

  if (count === 0) {
    const req = await prisma.requisicaoCompra.findUnique({
      where: { id: parsed.id },
      select: { id: true, status: true },
    });
    if (!req) {
      throw new Response("Requisição não encontrada.", { status: 404 });
    }
    if (req.status === "REJEITADA") return { success: true }; // idempotente
    throw new Response(
      `Apenas requisições SOLICITADAS podem ser rejeitadas (atual: ${req.status}).`,
      { status: 409 },
    );
  }

  logAction({
    actorId: user.id,
    actorRole: user.cargo ?? null,
    event: "requisicao_rejeitada",
    details: JSON.stringify({ requisicaoId: parsed.id }),
  });

  return { success: true };
}
export async function comprarRequisicao(
  input: unknown,
  user: SessionUser,
): Promise<{ success: true }> {
  // Aprovação não é almoxarifado: `assertCanManageEstoque` aceita SECRETARIO,
  // que pela matriz apenas solicita, e barra FINANCEIRO, que aprova.
  assertCanAprovarRequisicao(user);

  const parsed = ComprarRequisicaoSchema.parse(input);

  // A transição de status e os seus efeitos ficam na **mesma** transação.
  //
  // Antes o `updateMany` para COMPRADA rodava sozinho, e só depois abria-se uma
  // transação para estoque e financeiro. Quando o saldo era insuficiente, a
  // requisição já estava marcada como COMPRADA sem que dinheiro tivesse saído
  // nem estoque entrado — estado inconsistente e irreversível pela UI.
  //
  // Dentro da transação, estoque e financeiro têm condições **separadas**. Antes
  // o bloco financeiro estava aninhado em `if (req.itemEstoqueId)`, e como esse
  // campo é nulo justamente quando a requisição é para item ainda não cadastrado
  // — o caso comum de "precisamos comprar algo que não temos" — a compra não
  // gerava lançamento nem debitava o caixa: o dinheiro saía e o sistema não
  // registrava.
  const resultado = await prisma.$transaction(async (tx) => {
    // Transição condicional: o WHERE inclui o status esperado, então duas
    // execuções simultâneas não compram duas vezes.
    const { count } = await tx.requisicaoCompra.updateMany({
      where: { id: parsed.id, status: "APROVADA" },
      data: {
        status: "COMPRADA",
        compradoPorId: user.id,
        valorCentavos: parsed.valorCentavos,
        observacao: parsed.observacao || null,
      },
    });

    if (count === 0) {
      const atual = await tx.requisicaoCompra.findUnique({
        where: { id: parsed.id },
        select: { id: true, status: true },
      });
      if (!atual) {
        throw new Response("Requisição não encontrada.", { status: 404 });
      }
      if (atual.status === "COMPRADA") return { idempotente: true } as const;
      throw new Response(
        `Apenas requisições APROVADAS podem ser compradas (atual: ${atual.status}).`,
        { status: 409 },
      );
    }

    const req = await tx.requisicaoCompra.findUnique({
      where: { id: parsed.id },
      select: { itemEstoqueId: true, quantidade: true, nomeItem: true },
    });

    if (!req) {
      throw new Response("Requisição não encontrada.", { status: 404 });
    }

    if (req.itemEstoqueId) {
      await tx.itemEstoque.update({
        where: { id: req.itemEstoqueId },
        data: { quantidade: { increment: req.quantidade } },
      });

      await tx.movimentacaoEstoque.create({
        data: {
          itemEstoqueId: req.itemEstoqueId,
          quantidade: req.quantidade,
          justificativa: "Reposição via requisição de compra",
          autorizadoPorId: user.id,
          nomeRetirante: user.nome,
        },
      });
    }

    // Lançamento financeiro vinculado ao caixa (se caixaId informado)
    if (parsed.caixaId && parsed.valorCentavos > 0) {
      // Reusa o helper canônico em vez de reimplementar a checagem de saldo,
      // passando `tx` para ler dentro desta transação.
      await assertSaldoSuficiente(
        parsed.caixaId,
        parsed.valorCentavos,
        "Compra de requisição",
        { client: tx },
      );

      await tx.lancamento.create({
        data: {
          tipo: "SAIDA",
          categoria: "COMPRA_ESTOQUE",
          descricao: `Compra de estoque: ${req.nomeItem} (qtd: ${req.quantidade})`,
          valorCentavos: parsed.valorCentavos,
          // Data de calendário do dia em São Paulo, não o instante. Com
          // `new Date()` uma compra feita às 22h recebia a data do dia
          // seguinte no calendário UTC.
          dataCompetencia: todayAsCalendarDate(),
          status: "PAGO",
          caixaId: parsed.caixaId,
        },
      });

      await tx.caixa.update({
        where: { id: parsed.caixaId },
        // `decrement` em vez de gravar o valor absoluto calculado a partir de
        // uma leitura: com `saldoCentavos: novoSaldo`, qualquer escrita que
        // acontecesse entre a leitura e a gravação era perdida (lost update).
        data: { saldoCentavos: { decrement: parsed.valorCentavos } },
      });
    }

    return { idempotente: false } as const;
  });

  // Chamada repetida numa requisição já comprada não gera novo log de auditoria.
  if (resultado.idempotente) return { success: true };

  logAction({
    actorId: user.id,
    actorRole: user.cargo ?? null,
    event: "requisicao_comprada",
    details: JSON.stringify({ requisicaoId: parsed.id }),
  });

  return { success: true };
}
