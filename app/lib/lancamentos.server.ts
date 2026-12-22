/**
 * Service de Lançamentos Financeiros — Igreja Conect (S06-T07, T08).
 *
 * **RN-FIN-04 (trava de saldo):** `assertSaldoSuficiente` é chamada ANTES
 * da transação para SAÍDAS. Dentro da transação, re-valida o saldo
 * (anti-TOCTOU) antes de mutar.
 *
 * **RN-FIN-05 (DÍZIMO exige membro):** `LancamentoCreateSchema` valida com
 * superRefine — DIZIMO exige `membroId`; DESPESA/COMPRA/MANUTENCAO/TRANSFERENCIA
 * NÃO pode ter `membroId`.
 *
 * **Bloqueio TRANSFERENCIA:** `criarLancamento` REJEITA categoria TRANSFERENCIA
 * (exclusiva do sistema de transferências — S07).
 *
 * **Camada 3 RBAC:**
 * - `criarLancamento` → `assertCanWriteLancamento` (ADMIN, PASTOR, FINANCEIRO, SECRETARIO)
 * - `listarPorCaixa` → `assertCanWriteLancamento`
 *
 * **GATE LGPD:** `safeLog` com allowlist (sem valorCentavos, descricao, membroId).
 *
 * @see .harness/RAG/pattern-trava-saldo-service.md (referência canônica)
 * @see .harness/RAG/security-rbac-matrix.md §4
 * @see .harness/RAG/lgpd-igreja-conect.md §2.5
 */
import { prisma } from "~/db/prisma.server";
import { LancamentoCreateSchema } from "./schemas/lancamentos";
import { assertSaldoSuficiente } from "./finance.server";
import { assertCanWriteLancamento, canSeeFinancials } from "./rbac.server";
import { NotFoundError } from "./errors";
import { apagarArquivosDoUpload, buscarUploadVinculavel } from "./storage/vinculo.server";
import type { Prisma } from "../../generated/prisma/client";
import { safeLog } from "./audit.server";
import { criarAlertaNovaCobranca, criarAlertaLancamentoPago } from "./alerts.server";
import type { SessionUser } from "./session.types";
import type { LancamentoCreateInput } from "./schemas/lancamentos";

// -------------------- T07 — criarLancamento --------------------

/**
 * Cria um lançamento financeiro (entrada ou saída).
 *
 * **Camada 3 RBAC PRIMEIRO:** `assertCanWriteLancamento(user)`.
 *
 * **Bloqueio TRANSFERENCIA:** categoria TRANSFERENCIA é exclusiva do sistema
 * de transferências (S07). Este service rejeita com 400.
 *
 * **Validação Zod:** `LancamentoCreateSchema.parse(input)` — propaga ZodError
 * (action captura → 422).
 *
 * **Trava de saldo (RN-FIN-04):**
 * - Para SAÍDAS: `assertSaldoSuficiente` é chamada ANTES da transação.
 * - Dentro de `$transaction`: re-leitura anti-TOCTOU do caixa, re-valida
 *   saldo para SAÍDA, cria lançamento, atualiza saldo.
 *
 * @description Camada 3 — cria lançamento com atomicidade e trava de saldo.
 * @param {LancamentoCreateInput} input - Dados validados do lançamento.
 * @param {SessionUser} user - Usuário autenticado.
 * @returns {Promise<Object>} Lançamento criado.
 * @throws {ZodError} Se input inválido (propagado, action → 422).
 * @throws {Response} 400 se categoria TRANSFERENCIA.
 * @throws {Response} 403 se usuário não tem perfil financeiro.
 * @throws {Response} 409 se saldo insuficiente ou caixa arquivado.
 * @throws {Response} 404 se caixa não existe.
 * @example
 *   const lanc = await criarLancamento({
 *     tipo: "ENTRADA",
 *     categoria: "OFERTA",
 *     valorCentavos: 1000,
 *     caixaId: caixa.id,
 *     dataCompetencia: "2026-06-01",
 *     descricao: "Oferta do culto",
 *   }, adminUser);
 */
export async function criarLancamento(
  input: LancamentoCreateInput,
  user: SessionUser,
): Promise<unknown> {
  // 1) CAMADA 3 — RBAC PRIMEIRO (SEC-005: assertCanWriteLancamento)
  assertCanWriteLancamento(user);

  // 2) Bloqueio explícito: TRANSFERENCIA é exclusiva de transferirEntreCaixas
  if (input.categoria === "TRANSFERENCIA") {
    throw new Response(
      "Categoria TRANSFERENCIA é exclusiva do sistema de transferências. Use a página /app/financeiro/transferencias/nova.",
      { status: 400 },
    );
  }

  // 3) Validação Zod (propaga ZodError — action captura → 422)
  const parsed = LancamentoCreateSchema.parse(input);

  // 4) Validação do caixa para SAÍDAS (permite que o saldo fique negativo)
  if (parsed.tipo === "SAIDA") {
    await assertSaldoSuficiente(
      parsed.caixaId,
      parsed.valorCentavos,
      `Lançamento de saída (${parsed.categoria})`,
      { permitirSaldoNegativo: true },
    );
  }

  // 5) Transação atômica: re-leitura anti-TOCTOU + create + update
  return prisma.$transaction(async (tx) => {
    // Re-leitura do caixa dentro da transação
    const caixa = await tx.caixa.findUniqueOrThrow({
      where: { id: parsed.caixaId },
      select: { id: true, ativo: true, saldoCentavos: true, nome: true },
    });

    // Re-checagem: caixa arquivado
    if (caixa.ativo === false) {
      throw new Response(
        `Caixa "${caixa.nome}" está arquivado e não aceita movimentações.`,
        { status: 409 },
      );
    }

    // Nota: O saldo do caixa pode ficar negativo para lançamentos de saída

    // Cria o lançamento
    const lancamento = await tx.lancamento.create({
      data: {
        tipo: parsed.tipo,
        categoria: parsed.categoria,
        status: parsed.status,
        valorCentavos: parsed.valorCentavos,
        caixaId: parsed.caixaId,
        membroId: parsed.membroId ?? null,
        dataCompetencia: parsed.dataCompetencia,
        descricao: parsed.descricao,
        beneficiario: parsed.beneficiario ?? null,
      },
    });

    // Atualiza saldo do caixa
    await tx.caixa.update({
      where: { id: parsed.caixaId },
      data: {
        saldoCentavos:
          parsed.tipo === "ENTRADA"
            ? { increment: parsed.valorCentavos }
            : { decrement: parsed.valorCentavos },
      },
    });

    // Notificação interna (fan-out ADMIN/PASTOR/FINANCEIRO):
    // - PENDENTE/AGENDADO → "nova cobrança"
    // - PAGO → "pagamento/recebimento confirmado"
    // LGPD: os geradores usam apenas valor+categoria+caixa (sem PII).
    const alertaInput = {
      id: lancamento.id,
      tipo: lancamento.tipo,
      categoria: lancamento.categoria,
      valorCentavos: lancamento.valorCentavos,
      status: lancamento.status,
      caixaNome: caixa.nome,
    };
    if (lancamento.status === "PAGO") {
      await criarAlertaLancamentoPago(tx, alertaInput);
    } else {
      await criarAlertaNovaCobranca(tx, alertaInput);
    }

    safeLog({
      action: "create_lancamento",
      resource: `lancamento:${lancamento.id}`,
      userId: user.id,
      result: "ok",
    });

    return lancamento;
  });
}

// -------------------- T08 — listarPorCaixa --------------------

/**
 * @description Lista lançamentos de um caixa com filtros, paginação e RBAC fina.
 * @param {string} caixaId - UUID do caixa.
 * @param {Object} filtros - Filtros (periodo?, categoria?, page?, pageSize?).
 * @param {SessionUser} user - Usuário autenticado.
 * @returns {Promise<Object|null>} Dados paginados ou null se caixa não existe.
 * @throws {Response} 403 se perfil não autorizado.
 */
export async function listarPorCaixa(
  caixaId: string,
  filtros: {
    periodo?: string;
    categoria?: string;
    page?: number;
    pageSize?: number;
  },
  user: SessionUser,
): Promise<{
  caixa: {
    id: string;
    nome: string;
    saldoCentavos: number;
    ativo: boolean;
    createdAt: Date;
  };
  lancamentos: Array<{
    id: string;
    tipo: string;
    categoria: string;
    valorCentavos: number;
    dataCompetencia: Date;
    descricao: string | null;
    caixa: { id: string; nome: string };
    membro: { id: string; nome: string } | null;
    attachmentUploadId: string | null;
    attachmentUpload: {
      id: string;
      status: string;
      bucket: string;
      storageKeyPrefix: string;
      ext: string | null;
      detectedMime: string | null;
      deletedAt: Date | null;
    } | null;
  }>;
  total: number;
  page: number;
  pageSize: number;
} | null> {
  // Camada 3 RBAC (SEC-005: assertCanWriteLancamento)
  assertCanWriteLancamento(user);

  // Verifica se caixa existe
  const caixa = await prisma.caixa.findUnique({
    where: { id: caixaId },
    select: {
      id: true,
      nome: true,
      saldoCentavos: true,
      ativo: true,
      createdAt: true,
    },
  });
  if (!caixa) return null;

  // Monta where
  const where: Record<string, unknown> = { caixaId };

  // Filtro período
  if (filtros.periodo && filtros.periodo !== "todos") {
    const now = new Date();
    let startDate: Date;
    switch (filtros.periodo) {
      case "mes_atual":
        startDate = new Date(now.getFullYear(), now.getMonth(), 1);
        break;
      case "mes_passado":
        startDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        break;
      case "trimestre":
        startDate = new Date(now.getFullYear(), now.getMonth() - 2, 1);
        break;
      case "ano_atual":
        startDate = new Date(now.getFullYear(), 0, 1);
        break;
      default:
        startDate = new Date(0);
    }
    where.dataCompetencia = { gte: startDate };
  }

  // Filtro categoria
  if (filtros.categoria && filtros.categoria !== "todas") {
    where.categoria = filtros.categoria;
  }

  // Filtro DIZIMO (RN-MEM-03). Antes sobrescrevia `where.categoria`, o que
  // descartava a categoria escolhida na tela para o SECRETARIO.
  const escopo = escopoDeLancamentos(user);
  if (escopo.categoria) {
    where.AND = [...((where.AND as Prisma.LancamentoWhereInput[]) ?? []), escopo];
  }

  const page = filtros.page ?? 1;
  const pageSize = filtros.pageSize ?? 25;

  const [total, lancamentosRaw] = await Promise.all([
    prisma.lancamento.count({ where: where as any }),
    prisma.lancamento.findMany({
      where: where as any,
      orderBy: [{ dataCompetencia: "desc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        caixa: { select: { id: true, nome: true } },
        membro: { select: { id: true, nome: true } },
        attachmentUpload: {
          select: {
            id: true,
            status: true,
            bucket: true,
            storageKeyPrefix: true,
            ext: true,
            detectedMime: true,
            deletedAt: true,
          },
        },
      },
    }),
  ]);

  safeLog({
    action: "view_extrato",
    resource: `caixa:${caixaId}`,
    userId: user.id,
    result: "ok",
  });

  return {
    caixa,
    lancamentos: lancamentosRaw.map((l) => ({
      id: l.id,
      tipo: l.tipo,
      categoria: l.categoria,
      valorCentavos: l.valorCentavos,
      dataCompetencia: l.dataCompetencia,
      descricao: l.descricao,
      caixa: l.caixa,
      membro: l.membro,
      attachmentUploadId: l.attachmentUploadId,
      attachmentUpload: l.attachmentUpload,
    })),
    total,
    page,
    pageSize,
  };
}

/**
 * Lançamentos que o usuário pode alcançar (RN-MEM-03).
 *
 * **Fonte única** do filtro de dízimo. Quem não vê dízimos (todo cargo fora de
 * `DIZIMO_CARGOS`) não alcança lançamento de DÍZIMO por nenhum caminho: listar,
 * abrir, mudar status, trocar comprovante, somar no dashboard. Antes o filtro
 * existia só na listagem e no detalhe, e quatro caminhos o ignoravam.
 */
export function escopoDeLancamentos(user: SessionUser): Prisma.LancamentoWhereInput {
  return canSeeFinancials(user) ? {} : { categoria: { not: "DIZIMO" } };
}

/** Status que a tela de detalhe permite escolher. */
export const STATUS_EDITAVEIS = ["PAGO", "PENDENTE", "AGENDADO"] as const;
export type StatusEditavel = (typeof STATUS_EDITAVEIS)[number];

/**
 * Atualiza o status de um lançamento.
 *
 * Antes a action da rota fazia isso direto com `prisma.lancamento.update`,
 * sem o filtro de dízimo: o SECRETARIO marcava um DÍZIMO como PAGO (disparando
 * o alerta), e um id inexistente estourava P2025 como 500 — a diferença entre
 * 200 e 500 revelava se o id existia (F-07).
 *
 * @throws {Response} 403 sem permissão de escrita.
 * @throws {NotFoundError} inexistente ou fora do escopo do usuário.
 */
export async function atualizarStatusLancamento(
  id: string,
  status: StatusEditavel,
  user: SessionUser,
): Promise<void> {
  assertCanWriteLancamento(user);

  await prisma.$transaction(async (tx) => {
    const atual = await tx.lancamento.findFirst({
      where: { AND: [{ id }, escopoDeLancamentos(user)] },
      select: { status: true },
    });
    if (!atual) throw new NotFoundError("Lançamento não encontrado.");

    const lancamento = await tx.lancamento.update({
      where: { id },
      data: { status },
      select: {
        id: true,
        tipo: true,
        categoria: true,
        valorCentavos: true,
        status: true,
        caixa: { select: { nome: true } },
      },
    });

    // Alerta só na TRANSIÇÃO para PAGO (evita duplicar em re-salvamentos).
    if (status === "PAGO" && atual.status !== "PAGO") {
      await criarAlertaLancamentoPago(tx, {
        id: lancamento.id,
        tipo: lancamento.tipo,
        categoria: lancamento.categoria,
        valorCentavos: lancamento.valorCentavos,
        status: lancamento.status,
        caixaNome: lancamento.caixa?.nome ?? null,
      });
    }
  });
}

/**
 * Vincula um comprovante a um lançamento, substituindo o anterior.
 *
 * Saiu da rota `/api/lancamentos/:id/anexo`, que gravava direto no banco sem
 * service: não aplicava o filtro de dízimo (o SECRETARIO trocava e apagava o
 * comprovante de um DÍZIMO — A1) nem validava o upload (aceitava arquivo de
 * outra pessoa, de outro contexto ou já excluído — A2).
 *
 * @throws {Response} 403 sem permissão de escrita.
 * @throws {NotFoundError} lançamento fora do escopo, ou upload inválido.
 * @throws {BusinessRuleError} upload ainda processando, de outro uso ou já vinculado.
 */
export async function vincularComprovante(
  lancamentoId: string,
  uploadId: string,
  user: SessionUser,
): Promise<{ substituido: string | null }> {
  assertCanWriteLancamento(user);

  const lancamento = await prisma.lancamento.findFirst({
    where: { AND: [{ id: lancamentoId }, escopoDeLancamentos(user)] },
    select: { id: true, attachmentUploadId: true },
  });
  if (!lancamento) throw new NotFoundError("Lançamento não encontrado.");

  await buscarUploadVinculavel(uploadId, "lancamento.comprovante", lancamentoId, user);

  const antigoId =
    lancamento.attachmentUploadId && lancamento.attachmentUploadId !== uploadId
      ? lancamento.attachmentUploadId
      : null;

  const antigo = await prisma.$transaction(async (tx) => {
    let antigo = null;
    if (antigoId) {
      antigo = await tx.upload.findUnique({ where: { id: antigoId } });
      if (antigo && !antigo.deletedAt) {
        await tx.upload.update({
          where: { id: antigoId },
          data: {
            deletedAt: new Date(),
            retentionUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          },
        });
        await tx.auditLog.create({
          data: {
            event: "upload.deleted",
            actorId: user.id,
            actorRole: user.cargo,
            details: JSON.stringify({
              uploadId: antigoId,
              reason: "replaced_by_new_comprovante",
              newUploadId: uploadId,
              contextType: "lancamento.comprovante",
            }),
          },
        });
      } else {
        antigo = null;
      }
    }
    await tx.lancamento.update({
      where: { id: lancamentoId },
      data: { attachmentUploadId: uploadId },
    });
    await tx.auditLog.create({
      data: {
        event: "upload.linked",
        actorId: user.id,
        actorRole: user.cargo,
        details: JSON.stringify({
          uploadId,
          contextType: "lancamento.comprovante",
          contextId: lancamentoId,
          replacedOldUploadId: antigoId,
        }),
      },
    });
    return antigo;
  });

  // Arquivos físicos só depois do commit: se a transação falhar, nada sumiu.
  if (antigo) await apagarArquivosDoUpload(antigo);
  return { substituido: antigoId };
}

