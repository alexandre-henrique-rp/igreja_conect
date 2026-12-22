/**
 * Service de Membros — Igreja Conect (S02-T02, estendido S03-T02).
 *
 * **Operações de domínio (server-only):**
 *  - `listMembros` — listagem paginada com filtros e RBAC fina
 *  - `getMembroById` — leitura com escopo
 *  - `createMembro` — criação + captura P2002 → `EmailDuplicadoError`
 *  - `updateMembro` — atualização parcial com escopo
 *  - `deleteMembro` — exclusão com validação de vínculos
 *  - `promoverTipo` — S03-T02: endpoint dedicado para mudar tipo
 *
 * **LGPD (AC-16):** `MEMBRO_SAFE_SELECT` é o único select usado em
 * todas as funções deste módulo — NUNCA inclui `senhaHash` (gate do
 * lgpd-officer).
 *
 * **RBAC fina (RAG `security-rbac-matrix` §3):**
 *  - DISCIPULADOR: força `discipuladorId = user.id` em `listMembros`;
 *    lança **404** (não 403) em `getMembroById`/`updateMembro` para
 *    não vazar existência do recurso.
 *  - `deleteMembro`: apenas ADMIN/PASTOR.
 *  - `promoverTipo`: qualquer autenticado com cargo (RN-MEM-01).
 *  - `assertCanWriteMembers` (camada 3) — qualquer autenticado escreve
 *    (RN-MEM-01).
 *
 * **S04 (cross-module):** `createMembro` será estendido com transação
 * atômica para gerar alerta quando tipo=VISITANTE. Esta sprint S02
 * entrega só o caso base.
 *
 * @see docs/REGRAS_DE_NEGOCIO.md (RN-MEM-01, RN-MEM-04, RN-MEM-06)
 */
import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import { z } from "zod";
import { prisma } from "~/db/prisma.server";
import { assertCanAssignCargo, assertCanWriteMembers } from "./rbac.server";
import { EmailDuplicadoError, NotFoundError, BusinessRuleError } from "./errors";
import { safeLog, logAction } from "./audit.server";
import { criarAlertaVisitante } from "./alerts.server";
import type { SessionUser } from "./session.types";
import { apagarArquivosDoUpload, buscarUploadVinculavel } from "./storage/vinculo.server";
import type { MembroCreateInput, MembroUpdateInput } from "./schemas/membros";

/** Schema Zod para validação de `tipo` em `promoverTipo` (S03-T02). */
const TipoMembroSchema = z.enum(["VISITANTE", "CONGREGADO", "MEMBRO_ATIVO"]);

/**
 * `Prisma.select` canônico para Membro (LGPD AC-16).
 *
 * **REGRA:** toda função deste módulo DEVE usar este select. Nunca
 * retornar `senhaHash` em payload de API. Verificável via `grep
 * "senhaHash" app/lib/members.server.ts` — só pode aparecer em comentário.
 */
export const MEMBRO_SAFE_SELECT = {
  id: true,
  nome: true,
  tipo: true,
  email: true,
  telefone: true,
  profissao: true,
  estadoCivil: true,
  dataConversao: true,
  dataBatismo: true,
  dataNascimento: true,
  sexo: true,
  status: true,
  grupo: true,
  discipuladorNome: true,
  isDiscipulador: true,
  complemento: true,
  logradouro: true,
  numero: true,
  bairro: true,
  cidade: true,
  estado: true,
  cep: true,
  discipuladorId: true,
  cargo: true,
  avatarUploadId: true,
  avatarUpload: {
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
  createdAt: true,
  updatedAt: true,
  // intencionalmente SEM senhaHash, SEM sessions, SEM ministerios
} satisfies Prisma.MembroSelect;

/** Tipo do select seguro (inferred). */
export type MembroSafe = Prisma.MembroGetPayload<{ select: typeof MEMBRO_SAFE_SELECT }>;

/** Filtros de listagem. */
export type ListMembrosFilter = {
  tipo?: "VISITANTE" | "CONGREGADO" | "MEMBRO_ATIVO";
  q?: string;
  page?: number;
  pageSize?: number;
  discipuladorId?: string;
  ministerioId?: string;
  isDiscipulador?: boolean;
};

export type MembroListado = MembroSafe & {
  /** Até 3 vínculos de ministério (apenas nome) para os chips do card. */
  ministerios: { ministerio: { nome: string } }[];
};

/** Resultado paginado. */
export type ListMembrosResult = {
  items: MembroListado[];
  total: number;
  page: number;
  pageSize: number;
};

/**
 * Normaliza string de busca: trim, slice 100 chars (anti-DoS).
 * NÃO remove acentos aqui — query usa `contains` do Prisma (SQLite
 * não tem unaccent nativo, mas `contains` é case-insensitive por
 * default em SQLite para ASCII; acentuados comparam literalmente, por isso o
 * termo NÃO é rebaixado para minúsculas).
 */
function normalizeQ(q: string | undefined): string | undefined {
  if (!q) return undefined;
  return q.trim().slice(0, 100);
}

/**
 * Lista membros com filtros e paginação.
 *
 * @description SELECT via `MEMBRO_SAFE_SELECT` (LGPD AC-16).
 * @param {ListMembrosFilter} filter - Filtros da query string.
 * @param {SessionUser} user - Usuário autenticado (injetado pelo middleware).
 * @returns {Promise<ListMembrosResult>} Items, total, page, pageSize.
 * @example
 *   const { items, total, page, pageSize } = await listMembros(
 *     { tipo: "VISITANTE", q: "maria", page: 1, pageSize: 25 },
 *     user
 *   );
 */
export async function listMembros(
  filter: ListMembrosFilter,
  user: SessionUser
): Promise<ListMembrosResult> {
  const page = Math.max(1, Math.floor(filter.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(filter.pageSize ?? 25)));
  const q = normalizeQ(filter.q);
  const skip = (page - 1) * pageSize;

  // RBAC fina: DISCIPULADOR ou LIDER_MINISTERIO lista apenas seus discípulos, outros cargos podem filtrar
  const where: Prisma.MembroWhereInput = { ...escopoDeMembros(user) };
  if (!where.discipuladorId && filter.discipuladorId) {
    where.discipuladorId = filter.discipuladorId;
  }
  if (filter.tipo) where.tipo = filter.tipo;
  if (filter.isDiscipulador !== undefined) where.isDiscipulador = filter.isDiscipulador;
  if (q) {
    // Sem `toLowerCase()`: o `LIKE` do better-sqlite3 dobra o caso apenas para
    // ASCII. Rebaixar o termo transformava "Érica" em "érica", que não casa com
    // "ÉRICA" gravado — então buscar um nome acentuado em maiúsculas devolvia
    // zero. Mantendo o termo original, as letras ASCII ainda dobram e as
    // acentuadas comparam literalmente.
    where.nome = { contains: q };
  }
  if (filter.ministerioId) {
    where.ministerios = { some: { ministerioId: filter.ministerioId } };
  }

  const [items, total] = await Promise.all([
    prisma.membro.findMany({
      where,
      select: {
        ...MEMBRO_SAFE_SELECT,
        ministerios: {
          select: { ministerio: { select: { nome: true } } },
          orderBy: { ministerio: { nome: "asc" } },
          take: 3,
        },
      },
      orderBy: { nome: "asc" },
      skip,
      take: pageSize,
    }),
    prisma.membro.count({ where }),
  ]);

  return { items, total, page, pageSize };
}

/**
 * Cargos que enxergam a igreja inteira.
 *
 * O escopo **falha fechado**: qualquer outro caso — `LIDER_MINISTERIO`,
 * discipulador sem cargo amplo, ou cargo nulo — é restrito. Os chamadores já
 * devolvem 403 para quem não tem cargo, mas o filtro não pode depender disso:
 * se um chamador esquecer o gate, restringir é errar para o lado seguro.
 *
 * `DISCIPULADOR` **não** aparece aqui nem em lista de restritos porque nunca
 * existiu no enum `Cargo` do schema, embora a matriz de RBAC o liste como um
 * dos perfis. Antes havia três ramos `user.cargo === "DISCIPULADOR"` no
 * projeto, todos mortos — a comparação jamais podia ser verdadeira, e o escopo
 * restrito de discipulador que o código afirmava aplicar não existia. O
 * mecanismo real é a flag `Membro.isDiscipulador`, que é **capacidade e não
 * cargo**: um ADMIN pode discipular pessoas sem ter o acesso restringido.
 */
const CARGOS_SEM_RESTRICAO: readonly string[] = [
  "ADMIN",
  "PASTOR",
  "SECRETARIO",
  "FINANCEIRO",
];

/**
 * Filtro de escopo de membros para o usuário informado.
 *
 * **Fonte única** do escopo, consumida por `listMembros`, `getMembroById` e
 * `buscarMembrosParaAutocomplete`. Antes a regra estava escrita em `listMembros`
 * e `getMembroById`, mas **não** na busca de `/api/search`, que por isso
 * devolvia a igreja inteira a qualquer sessão.
 *
 * Para quem é restrito, o escopo é a **união** de três conjuntos: a si mesmo,
 * seus discípulos e os membros dos ministérios que lidera. A matriz de RBAC
 * previa só o terceiro e o código aplicava só o segundo, então um líder que não
 * discipulasse ninguém abria a lista vazia — e a tela não explicava por quê.
 *
 * @param {SessionUser} user - Usuário autenticado.
 * @returns Filtro Prisma vazio para cargos amplos, ou a união acima.
 * @example
 *   const where = { ...escopoDeMembros(user), tipo: "VISITANTE" };
 */
/** Cargo que vê a igreja inteira (sem `escopoDeMembros`). */
export function temEscopoAmplo(user: SessionUser): boolean {
  return !!user.cargo && CARGOS_SEM_RESTRICAO.includes(user.cargo);
}

export function escopoDeMembros(user: SessionUser): Prisma.MembroWhereInput {
  if (temEscopoAmplo(user)) {
    return {};
  }

  const alternativas: Prisma.MembroWhereInput[] = [
    { id: user.id },
    { discipuladorId: user.id },
    // Visitantes que a pessoa acolhe (Fase 24, S8). Sem isto, o líder que
    // cadastrava um visitante ou era o responsável recebia 404 na ficha.
    { responsavelAcolhimentoId: user.id },
  ];

  if (user.ministeriosLiderados.length > 0) {
    alternativas.push({
      ministerios: {
        some: { ministerioId: { in: user.ministeriosLiderados } },
      },
    });
  }

  return { OR: alternativas };
}

/** Resultado mínimo do autocomplete: nunca inclui contato. */
export type MembroAutocomplete = {
  id: string;
  nome: string;
  tipo: string;
};

/**
 * Busca membros para autocomplete, respeitando cargo e escopo.
 *
 * Usada por `GET /api/search?type=members`, que antes consultava o Prisma
 * direto, sem escopo e sem exigir cargo: qualquer sessão válida, mesmo de um
 * membro sem cargo, enumerava o cadastro variando o termo de busca.
 *
 * @param {string} q - Termo de busca por nome. Vazio devolve os primeiros.
 * @param {SessionUser} user - Usuário autenticado.
 * @param {number} [limite=10] - Teto de resultados.
 * @returns {Promise<MembroAutocomplete[]>} Apenas `id`, `nome` e `tipo`.
 * @throws {Response} 403 se o usuário não tem cargo administrativo.
 * @example
 *   const sugestoes = await buscarMembrosParaAutocomplete("mar", user);
 */
export async function buscarMembrosParaAutocomplete(
  q: string,
  user: SessionUser,
  limite = 10,
): Promise<MembroAutocomplete[]> {
  assertCanWriteMembers(user);

  const termo = q.trim();
  const where: Prisma.MembroWhereInput = {
    ...escopoDeMembros(user),
    ...(termo ? { nome: { contains: termo } } : {}),
  };

  return prisma.membro.findMany({
    where,
    // Seleção mínima: email e telefone não têm uso em autocomplete e são PII.
    select: { id: true, nome: true, tipo: true },
    take: limite,
    orderBy: { nome: "asc" },
  });
}

/**
 * Busca membro por ID.
 *
 * @description SELECT via `MEMBRO_SAFE_SELECT`.
 * @param {string} id - UUID do membro.
 * @param {SessionUser} user - Usuário autenticado.
 * @returns {Promise<MembroSafe>} Membro encontrado.
 * @throws {NotFoundError} Quando não existe.
 * @example
 *   const membro = await getMembroById(params.id, user);
 */
export async function getMembroById(
  id: string,
  user: SessionUser
): Promise<MembroSafe> {
  // RBAC fina: reusa `escopoDeMembros` em vez de reescrever a regra. A versão
  // anterior comparava `discipuladorId` à mão e por isso divergia da lista —
  // um líder via o integrante do seu ministério em `listMembros` mas tomava 404
  // ao abrir a ficha dele.
  const membro = await prisma.membro.findFirst({
    where: { AND: [{ id }, escopoDeMembros(user)] },
    select: MEMBRO_SAFE_SELECT,
  });
  if (!membro) {
    // 404 também para quem existe mas está fora do escopo: um 403 confirmaria
    // que o id é real.
    throw new NotFoundError("Membro não encontrado.");
  }
  return membro;
}

/**
 * Cria um membro.
 *
 * **RBAC:** `assertCanWriteMembers` (camada 3) — qualquer autenticado
 * com cargo pode criar (RN-MEM-01). Lança `Response(403)` se cargo null.
 *
 * **Email duplicado:** captura `P2002` do Prisma (unique constraint em
 * `email`) e relança como `EmailDuplicadoError` semântico.
 *
 * **S04-T04 (alerta atômico):** se `tipo === "VISITANTE"`, busca a
 * config de acolhimento. Se config existe com responsável válido, cria
 * alerta notificando o(s) responsável(is). Tudo dentro de
 * `prisma.$transaction` — falha em qualquer etapa desfaz o INSERT.
 * Se não há config ou responsável, loga warning mas NÃO bloqueia a
 * criação (RN-MEM-05).
 *
 * @description INSERT em `membros` com captura de P2002 + alerta opcional.
 * @param {MembroCreateInput} input - Dados validados por `MembroCreateSchema`.
 * @param {SessionUser} user - Usuário autenticado.
 * @returns {Promise<MembroSafe>} Membro criado (com `id`).
 * @throws {Response} 403 se usuário sem cargo (assertCanWriteMembers).
 * @throws {EmailDuplicadoError} 409 se email já existe.
 * @example
 *   const novo = await createMembro({ nome: "Maria", tipo: "VISITANTE" }, user);
 */
/** Cliente da transação de `createMembro`, para quem completa o cadastro. */
export type TransacaoMembro = Prisma.TransactionClient;

export async function createMembro(
  input: MembroCreateInput,
  user: SessionUser,
  /**
   * Roda dentro da mesma transação, depois de criar o membro. Usado pelo
   * cadastro de visitante (S7): consentimento e primeira visita entram juntos
   * com o membro e o alerta, ou nada entra.
   */
  completar?: (tx: TransacaoMembro, membro: MembroSafe) => Promise<void>,
): Promise<MembroSafe> {
  assertCanWriteMembers(user);
  // Camada 3 do RBAC: sem isto, qualquer cargo criava um ADMIN — e, como criar
  // membro com cargo e email gera convite de acesso na resposta, isso entregava
  // o link de acesso junto.
  assertCanAssignCargo(user, input.cargo ?? null, null);

  try {
    // S04-T04: lê a config dentro da transação para usar um snapshot consistente.
    const created = await prisma.$transaction(async (tx) => {
      const txClient = tx as typeof prisma;
      let config: {
        responsavelVisitanteTipo: string;
        responsavelMembroId?: string | null;
        responsavelMinisterioId?: string | null;
      } | null = null;
      let logConfigWarning = false;

      if (input.tipo === "VISITANTE") {
        const cfg = await txClient.configuracaoGeral.findFirst({
          where: { id: "singleton" },
        });
        if (cfg && cfg.responsavelVisitanteTipo) {
          config = {
            responsavelVisitanteTipo: cfg.responsavelVisitanteTipo,
            responsavelMembroId: cfg.responsavelMembroId,
            responsavelMinisterioId: cfg.responsavelMinisterioId,
          };
        } else {
          logConfigWarning = true;
        }
      }

      const membro = await txClient.membro.create({
        data: {
          nome: input.nome,
          tipo: input.tipo,
          cargo: input.cargo ?? null,
          email: input.email ?? null,
          telefone: input.telefone ?? null,
          profissao: input.profissao ?? null,
          estadoCivil: input.estadoCivil ?? null,
          dataConversao: input.dataConversao ?? null,
          dataBatismo: input.dataBatismo ?? null,
          logradouro: input.logradouro ?? null,
          numero: input.numero ?? null,
          bairro: input.bairro ?? null,
          cidade: input.cidade ?? null,
          estado: input.estado ?? null,
          cep: input.cep ?? null,
        },
        select: MEMBRO_SAFE_SELECT,
      });

      if (logConfigWarning) {
        safeLog({
          userId: user.id,
          action: "create_membro_sem_config",
          resource: "membro",
          result: "warning",
          timestamp: Date.now(),
        });
      }

      // Se é visitante com config válida, cria alerta atômico
      if (config) {
        const temResponsavel =
          (config.responsavelVisitanteTipo === "MEMBRO" && config.responsavelMembroId) ||
          (config.responsavelVisitanteTipo === "MINISTERIO" && config.responsavelMinisterioId);

        if (temResponsavel) {
          const alerta = await criarAlertaVisitante(txClient, membro, config);
          if (!alerta) {
            safeLog({
              userId: user.id,
              action: "create_membro_config_invalida",
              resource: "membro",
              result: "warning",
              timestamp: Date.now(),
            });
          }
        } else {
          safeLog({
            userId: user.id,
            action: "create_membro_sem_responsavel",
            resource: "membro",
            result: "warning",
            timestamp: Date.now(),
          });
        }
      }

      if (completar) await completar(tx, membro);

      return membro;
    });

    await logAction({
      membroId: created.id,
      event: "membro.create",
      actorId: user.id,
      actorRole: user.cargo,
      details: JSON.stringify({ nome: created.nome, tipo: created.tipo }),
    });

    return created;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw new EmailDuplicadoError("Este e-mail já está cadastrado.");
    }
    throw e;
  }
}

/**
 * Atualiza um membro (parcial).
 *
 * **RBAC:** `assertCanWriteMembers` + `getMembroById`. Se
 * sem permissão → 404.
 *
 * **Filtra campos undefined:** Prisma ignora `undefined` em `data`,
 * então spread direto funciona — mas explicitamos cada campo para
 * clareza (e para garantir que `null` apaga o campo se vier do update).
 *
 * @description UPDATE parcial com escopo.
 * @param {string} id - UUID do membro.
 * @param {MembroUpdateInput} input - Campos a atualizar.
 * @param {SessionUser} user - Usuário autenticado.
 * @returns {Promise<MembroSafe>} Membro atualizado.
 * @throws {NotFoundError} 404 se não existe ou fora de escopo.
 * @throws {Response} 403 se usuário sem cargo.
 * @example
 *   const updated = await updateMembro(id, { telefone: "11..." }, user);
 */
export async function updateMembro(
  id: string,
  input: MembroUpdateInput,
  user: SessionUser
): Promise<MembroSafe> {
  assertCanWriteMembers(user);
  // getMembroById valida existência
  const atual = await getMembroById(id, user);

  // Camada 3 do RBAC. Só checa quando o cargo está sendo alterado de fato:
  // salvar o formulário sem mexer no cargo não deve exigir ser ADMIN. O
  // `cargoAtual` entra para impedir que um não-ADMIN **revogue** o cargo de um
  // ADMIN ou PASTOR.
  if (input.cargo !== undefined && input.cargo !== atual.cargo) {
    assertCanAssignCargo(user, input.cargo ?? null, id, atual.cargo);
  }

  const data: Prisma.MembroUpdateInput = {};
  if (input.nome !== undefined) data.nome = input.nome;
  if (input.tipo !== undefined) data.tipo = input.tipo;
  if (input.cargo !== undefined) data.cargo = input.cargo;
  if (input.email !== undefined) data.email = input.email;
  if (input.telefone !== undefined) data.telefone = input.telefone;
  if (input.profissao !== undefined) data.profissao = input.profissao;
  if (input.estadoCivil !== undefined) data.estadoCivil = input.estadoCivil;
  if (input.dataConversao !== undefined) data.dataConversao = input.dataConversao;
  if (input.dataBatismo !== undefined) data.dataBatismo = input.dataBatismo;
  if (input.logradouro !== undefined) data.logradouro = input.logradouro;
  if (input.numero !== undefined) data.numero = input.numero;
  if (input.bairro !== undefined) data.bairro = input.bairro;
  if (input.cidade !== undefined) data.cidade = input.cidade;
  if (input.estado !== undefined) data.estado = input.estado;
  if (input.cep !== undefined) data.cep = input.cep;

  const updated = await prisma.membro.update({
    where: { id },
    data,
    select: MEMBRO_SAFE_SELECT,
  });

  await logAction({
    membroId: id,
    event: "membro.update",
    actorId: user.id,
    actorRole: user.cargo,
    details: JSON.stringify({ campos: Object.keys(data) }),
  });

  return updated;
}

/**
 * Exclui um membro. Apenas ADMIN ou PASTOR (RN-MEM-04).
 *
 * **RN-MEM-04:** se o membro tem discípulos vinculados
 * (`discipulos.length > 0`), lança `BusinessRuleError` (409) com
 * mensagem clara. O schema.prisma tem `onDelete: Restrict` no
 * `discipuladorId`, então o Prisma já bloqueia — capturamos aqui
 * para devolver uma mensagem semântica em PT-BR.
 *
 * @description DELETE com checagem de discípulos.
 * @param {string} id - UUID do membro.
 * @param {SessionUser} user - Apenas ADMIN/PASTOR.
 * @returns {Promise<void>}
 * @throws {Response} 403 se não é ADMIN/PASTOR.
 * @throws {NotFoundError} 404 se não existe.
 * @throws {BusinessRuleError} 409 se tem discípulos vinculados.
 * @example
 *   await deleteMembro(id, adminUser);
 */
export async function deleteMembro(id: string, user: SessionUser): Promise<void> {
  if (user.cargo !== "ADMIN" && user.cargo !== "PASTOR") {
    throw new Response("Apenas ADMIN ou PASTOR podem excluir membros.", { status: 403 });
  }

  // Verifica existência + discípulos em uma query
  const existing = await prisma.membro.findUnique({
    where: { id },
    select: {
      id: true,
      _count: { select: { discipulos: true } },
    },
  });
  if (!existing) {
    throw new NotFoundError("Membro não encontrado.");
  }
  if (existing._count.discipulos > 0) {
    throw new BusinessRuleError(
      "Desvincule os discípulos antes de excluir este membro."
    );
  }

  await prisma.membro.delete({ where: { id } });

  await logAction({
    membroId: null, // Evita violação de chave estrangeira em cascata
    event: "membro.delete",
    actorId: user.id,
    actorRole: user.cargo,
    details: JSON.stringify({ deletedMembroId: id }),
  });
}

/**
 * Promove (ou rebaixa) o `tipo` de um membro (S03-T02, RN-MEM-06).
 *
 * **RN-MEM-06:** promoção é SEMPRE manual via este endpoint dedicado
 * — NUNCA há scanner/cron/auto-promove (verificável por
 * `grep setTimeout|setInterval|node-cron|bull app/`).
 *
 * **RBAC:** `assertCanWriteMembers` cobre qualquer autenticado com
 * cargo (RN-MEM-01). A camada 2 (rota) pode restringir se necessário.
 *
 * **Validação:** `novoTipo` é validado com Zod enum — tipo inválido
 * lança `ZodError` (que a rota converte em 422).
 *
 * **LGPD:** loga `userId, action, membroId, novoTipo, result` via
 * `safeLog` (sem PII).
 *
 * @description UPDATE em `membros.tipo` com validação Zod.
 * @param {string} id - UUID do membro.
 * @param {"VISITANTE" | "CONGREGADO" | "MEMBRO_ATIVO"} novoTipo - Novo tipo.
 * @param {SessionUser} user - Usuário autenticado.
 * @returns {Promise<MembroSafe>} Membro atualizado.
 * @throws {ZodError} Se `novoTipo` é inválido.
 * @throws {NotFoundError} 404 se não existe.
 * @throws {Response} 403 se usuário sem cargo (assertCanWriteMembers).
 * @example
 *   const updated = await promoverTipo(id, "CONGREGADO", adminUser);
 */
export async function promoverTipo(
  id: string,
  novoTipo: "VISITANTE" | "CONGREGADO" | "MEMBRO_ATIVO",
  user: SessionUser
): Promise<MembroSafe> {
  assertCanWriteMembers(user);
  // Zod enum (lança ZodError se inválido)
  const validated = TipoMembroSchema.parse(novoTipo);

  // getMembroById valida existência
  await getMembroById(id, user);

  const updated = await prisma.membro.update({
    where: { id },
    data: { tipo: validated },
    select: MEMBRO_SAFE_SELECT,
  });

  // Auditoria (sem PII)
  safeLog({
    userId: user.id,
    action: "promover_tipo",
    resource: "membro",
    result: "ok",
    timestamp: Date.now(),
  });

  await logAction({
    membroId: id,
    event: "membro.promote_type",
    actorId: user.id,
    actorRole: user.cargo,
    details: JSON.stringify({ novoTipo: validated }),
  });

  return updated;
}

/**
 * Helper type-only exportado para permitir `import { type MembroSafe }`
 * de outros módulos sem precisar importar o `Prisma` namespace.
 * (Re-exporta o tipo do service para a UI.)
 */
export type { PrismaClient };

// -------------------- SEC-004: listarMembrosParaSelect --------------------

/**
 * @description Retorna membros ativos para uso em selects (top 50, apenas id e nome).
 *   Usado em formulários de lançamento financeiro.
 * @param {SessionUser} user - Usuário autenticado (RBAC via assertCanSeeFinancialModule).
 * @returns {Promise<Array<{id: string, nome: string}>>} Lista de membros.
 * @throws {Response} 403 se cargo não está em FINANCIAL_MODULE_CARGOS.
 */
export async function listarMembrosParaSelect(
  user: SessionUser
): Promise<Array<{ id: string; nome: string }>> {
  const { assertCanSeeFinancialModule } = await import("./rbac.server");
  assertCanSeeFinancialModule(user);

  return prisma.membro.findMany({
    where: { tipo: { in: ["MEMBRO_ATIVO", "CONGREGADO"] } },
    select: { id: true, nome: true },
    orderBy: { nome: "asc" },
    take: 50,
  });
}

/**
 * Helper: retorna URL signed do avatar (preview inline) + status do Upload.
 *
 * Retorna `null` se o membro não tem avatar ou se o Upload foi deletado.
 * Retorna `{ status: "PROCESSING" }` se o avatar existe mas ainda está
 * sendo processado (worker em ação).
 *
 * @description Resolve avatar do membro para exibição (listas, detalhe).
 * @param {Pick<MembroSafe, "avatarUploadId" | "avatarUpload"> | null} membro
 *   Membro retornado por `getMembroById` / `listMembros`. Aceita null.
 * @returns {Promise<{url: string, status: string, uploadId: string} | null>}
 */
export async function getMembroAvatarSignedUrl(
  membro:
    | {
        avatarUploadId: string | null;
        avatarUpload?: {
          id: string;
          status: string;
          bucket: string;
          storageKeyPrefix: string;
          ext: string | null;
          detectedMime: string | null;
          deletedAt: Date | null;
        } | null;
      }
    | null
    | undefined,
): Promise<{ url: string; status: string; uploadId: string } | null> {
  if (!membro?.avatarUploadId || !membro.avatarUpload) return null;
  const upload = membro.avatarUpload;
  if (upload.deletedAt) return null;
  if (upload.status !== "READY") {
    return {
      url: "",
      status: upload.status,
      uploadId: upload.id,
    };
  }

  const { getSignedPreviewUrl } = await import("./storage/signed-url.server");
  const key = `${upload.storageKeyPrefix}${upload.ext ?? ""}`;
  const url = await getSignedPreviewUrl({
    bucket: upload.bucket,
    key,
  });
  return { url, status: upload.status, uploadId: upload.id };
}

/**
 * Alterna a flag `isDiscipulador` de um membro (true ↔ false).
 *
 * Quando `isDiscipulador = true`, o membro aparece na lista de
 * discipuladores disponíveis para atribuição de discípulos.
 *
 * @description UPDATE em `membros.isDiscipulador` + log de auditoria.
 * @param {string} id - UUID do membro.
 * @param {SessionUser} user - Usuário autenticado.
 * @returns {Promise<MembroSafe>} Membro atualizado.
 * @throws {NotFoundError} 404 se não existe ou fora de escopo.
 * @throws {Response} 403 se usuário sem cargo.
 */
export async function toggleDiscipulador(
  id: string,
  user: SessionUser
): Promise<MembroSafe> {
  if (!user.cargo || !["ADMIN", "PASTOR", "SECRETARIO"].includes(user.cargo)) {
    throw new Response("Apenas ADMIN, PASTOR ou SECRETARIO podem gerenciar discipuladores.", { status: 403 });
  }
  const membro = await getMembroById(id, user);

  const updated = await prisma.membro.update({
    where: { id },
    data: { isDiscipulador: !membro.isDiscipulador },
    select: MEMBRO_SAFE_SELECT,
  });

  await logAction({
    membroId: id,
    event: "membro.toggle_discipulador",
    actorId: user.id,
    actorRole: user.cargo,
    details: JSON.stringify({ novoValor: !membro.isDiscipulador }),
  });

  return updated;
}

/** Cargos que trocam o avatar de um membro. */
const CARGOS_AVATAR = ["ADMIN", "PASTOR", "SECRETARIO"] as const;

/**
 * Vincula um avatar ao membro, substituindo o anterior.
 *
 * Saiu da rota `/api/membros/:id/avatar`, que gravava direto no banco e aceitava
 * qualquer `uploadId` (A2): de outra pessoa, de outro contexto — um comprovante
 * financeiro virava "avatar" — ou já excluído. E apagava do storage o arquivo
 * anterior, que podia ser de outra entidade.
 *
 * @throws {Response} 403 se o cargo não troca avatar.
 * @throws {NotFoundError} membro fora do escopo, ou upload inválido.
 * @throws {BusinessRuleError} upload ainda processando, de outro uso ou já vinculado.
 */
export async function vincularAvatar(
  membroId: string,
  uploadId: string,
  user: SessionUser,
): Promise<{ substituido: string | null }> {
  if (!user.cargo || !(CARGOS_AVATAR as readonly string[]).includes(user.cargo)) {
    throw new Response("Seu perfil não pode trocar o avatar.", { status: 403 });
  }
  // Escopo + 404 fora dele.
  const membro = await getMembroById(membroId, user);
  await buscarUploadVinculavel(uploadId, "membro.avatar", membroId, user);

  const antigoId =
    membro.avatarUploadId && membro.avatarUploadId !== uploadId ? membro.avatarUploadId : null;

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
              reason: "replaced_by_new_avatar",
              newUploadId: uploadId,
            }),
          },
        });
      } else {
        antigo = null;
      }
    }
    await tx.membro.update({ where: { id: membroId }, data: { avatarUploadId: uploadId } });
    await tx.auditLog.create({
      data: {
        event: "upload.linked",
        actorId: user.id,
        actorRole: user.cargo,
        details: JSON.stringify({
          uploadId,
          contextType: "membro.avatar",
          contextId: membroId,
          replacedOldUploadId: antigoId,
        }),
      },
    });
    return antigo;
  });

  if (antigo) await apagarArquivosDoUpload(antigo);
  return { substituido: antigoId };
}

