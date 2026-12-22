/**
 * Service de Escalas — Igreja Conect (S04-T03).
 *
 * **Operações de domínio (server-only):**
 *  - `listarEscalas` — listagem por ministério
 *  - `buscarEscala` — leitura com voluntários
 *  - `criarEscala` — criação de nova escala
 *  - `adicionarVoluntario` — vincula membro à escala
 *  - `removerVoluntario` — desvincula voluntário
 *  - `atualizarStatus` — altera status da escala
 *
 * **RBAC:**
 *  - ADMIN/PASTOR/SECRETARIO: CRUD completo em qualquer escala
 *  - LIDER_MINISTERIO: CRUD apenas em escalas do seu ministério
 *  - FINANCEIRO: leitura apenas
 *
 * `DISCIPULADOR` não aparece porque não existe no enum `Cargo`; a flag
 * `Membro.isDiscipulador` não concede acesso a escalas.
 */
import { prisma } from "~/db/prisma.server";
import { NotFoundError, BusinessRuleError } from "./errors";
import type { SessionUser } from "./session.types";
import { assertCanOperarMinisterio } from "./rbac.server";

export type { StatusEscala } from "../../generated/prisma/client";

/** Escala com voluntários e nome do ministério. */
export type EscalaComVoluntarios = {
  id: string;
  ministerioId: string;
  ministerioNome: string;
  titulo: string;
  data: Date;
  observacao: string | null;
  local: string | null;
  /** HH:MM */
  horaInicio: string | null;
  /** HH:MM */
  horaFim: string | null;
  status: string;
  geradaAutomaticamente: boolean;
  voluntarios: Array<{
    id: string;
    membroId: string;
    membroNome: string;
    funcao: string;
    status: string;
  }>;
  cultoId: string | null;
  eventoId: string | null;
};

/** Input para criar escala. */
export type CriarEscalaInput = {
  ministerioId: string;
  titulo: string;
  data: string;
  observacao?: string;
  local?: string;
  horaInicio?: string;
  horaFim?: string;
  status?: string;
  cultoId?: string;
  eventoId?: string;
  /** Gravados junto com a escala, na mesma operação (#9). */
  voluntarios?: AdicionarVoluntarioInput[];
};

/** Input para editar escala (parcial). `null` limpa o campo opcional. */
export type EditarEscalaInput = {
  titulo?: string;
  data?: string;
  observacao?: string | null;
  local?: string | null;
  horaInicio?: string | null;
  horaFim?: string | null;
  status?: "PENDENTE" | "CONFIRMADA" | "REALIZADA" | "CANCELADA";
  cultoId?: string | null;
};

/** Input para adicionar voluntário. */
export type AdicionarVoluntarioInput = {
  membroId: string;
  funcao: string;
  observacao?: string;
};

const CARGO_LEITURA = ["ADMIN", "PASTOR", "SECRETARIO", "FINANCEIRO", "LIDER_MINISTERIO"] as const;

function assertPodeLer(user: SessionUser): void {
  if (!user.cargo || !(CARGO_LEITURA as readonly string[]).includes(user.cargo)) {
    throw new Response("Acesso restrito a usuários com cargo administrativo.", { status: 403 });
  }
}

/**
 * Cargos que escrevem escalas.
 *
 * SECRETARIO entrou na Fase 14: a matriz de RBAC sempre lhe deu ✅ em
 * Cultos/Escalas, mas o gate só aceitava ADMIN, PASTOR e LIDER_MINISTERIO.
 * Montar escala é trabalho de secretaria.
 */
/**
 * Status sem volta: escala realizada ou cancelada não muda de status nem de
 * equipe (#10). Antes só REALIZADA era protegida e uma CANCELADA voltava a
 * PENDENTE.
 */
export const STATUS_TERMINAIS = ["REALIZADA", "CANCELADA"] as const;

function ehTerminal(status: string): boolean {
  return (STATUS_TERMINAIS as readonly string[]).includes(status);
}

function assertNaoTerminal(status: string): void {
  if (ehTerminal(status)) {
    throw new BusinessRuleError("Escala realizada ou cancelada não pode ser alterada.");
  }
}

export const CARGO_ESCRITA = ["ADMIN", "PASTOR", "SECRETARIO", "LIDER_MINISTERIO"] as const;

/**
 * `true` se o cargo pode escrever escalas (em algum ministério).
 *
 * **Fonte única** para as rotas. A tela de edição tinha uma lista própria sem
 * SECRETARIO e devolvia 403 depois que o service passou a aceitá-lo (Fase 14);
 * a listagem e a criação tinham outras duas cópias. Use isto para decidir o
 * que mostrar e o que barrar no loader; o service continua checando o
 * ministério de cada operação.
 */
export function podeEscreverEscalas(user: SessionUser): boolean {
  return Boolean(user.cargo && (CARGO_ESCRITA as readonly string[]).includes(user.cargo));
}

/** Cargos que escrevem em qualquer ministério, sem precisar de vínculo. */
const CARGO_ESCRITA_GLOBAL = ["ADMIN", "PASTOR", "SECRETARIO"] as const;

function assertPodeEscrever(user: SessionUser): void {
  if (!podeEscreverEscalas(user)) {
    throw new Response(
      "Apenas ADMIN, PASTOR, SECRETARIO ou LIDER_MINISTERIO podem gerenciar escalas.",
      { status: 403 },
    );
  }
}

/**
 * Verifica se o usuário pode gerenciar escalas do ministério informado.
 *
 * Regra única em `podeOperarMinisterio`: o LIDER_MINISTERIO escreve só onde é
 * líder. Antes bastava qualquer vínculo com o ministério (#4).
 */
async function assertPodeGerenciarMinisterio(ministerioId: string, user: SessionUser): Promise<void> {
  assertCanOperarMinisterio(user, ministerioId);
}

const escalaComVoluntariosSelect = {
  id: true,
  ministerioId: true,
  titulo: true,
  data: true,
  observacao: true,
  local: true,
  horaInicio: true,
  horaFim: true,
  status: true,
  geradaAutomaticamente: true,
  cultoId: true,
  eventoId: true,
  ministerio: { select: { nome: true } },
  voluntarios: {
    select: {
      id: true,
      membroId: true,
      funcao: true,
      status: true,
      observacao: true,
      membro: { select: { nome: true } },
    },
  },
} as const;

function formatEscala(raw: {
  id: string;
  ministerioId: string;
  titulo: string;
  data: Date;
  observacao: string | null;
  local: string | null;
  horaInicio: string | null;
  horaFim: string | null;
  status: string;
  geradaAutomaticamente: boolean;
  cultoId: string | null;
  eventoId: string | null;
  ministerio: { nome: string };
  voluntarios: Array<{
    id: string;
    membroId: string;
    funcao: string;
    status: string;
    observacao: string | null;
    membro: { nome: string };
  }>;
}): EscalaComVoluntarios {
  return {
    id: raw.id,
    ministerioId: raw.ministerioId,
    ministerioNome: raw.ministerio.nome,
    titulo: raw.titulo,
    data: raw.data,
    observacao: raw.observacao,
    local: raw.local,
    horaInicio: raw.horaInicio,
    horaFim: raw.horaFim,
    status: raw.status,
    geradaAutomaticamente: raw.geradaAutomaticamente,
    voluntarios: raw.voluntarios.map((v) => ({
      id: v.id,
      membroId: v.membroId,
      membroNome: v.membro.nome,
      funcao: v.funcao,
      status: v.status,
    })),
    cultoId: raw.cultoId,
    eventoId: raw.eventoId,
  };
}

/**
 * Lista escalas com voluntários. LIDER_MINISTERIO vê apenas
 * escalas do seu ministério.
 *
 * @description SELECT em `escalas` com include de ministerio e voluntarios.
 * @param {SessionUser} user - Usuário autenticado.
 * @param {string} [ministerioId] - Filtrar por ministério.
 * @returns {Promise<EscalaComVoluntarios[]>} Lista de escalas.
 * @throws {Response} 403 se usuário sem cargo administrativo.
 * @example
 *   const escalas = await listarEscalas(user);
 *   const escalasDoMinisterio = await listarEscalas(user, ministerioId);
 */
export async function listarEscalas(
  user: SessionUser,
  ministerioId?: string
): Promise<EscalaComVoluntarios[]> {
  assertPodeLer(user);

  const where: Record<string, unknown> = {};

  // LIDER_MINISTERIO vê só os ministérios que lidera — não os que é membro.
  // O filtro opcional se combina com o escopo em vez de substituí-lo.
  const escopo =
    user.cargo === "LIDER_MINISTERIO" ? { ministerioId: { in: user.ministeriosLiderados } } : {};
  where.AND = [escopo, ministerioId ? { ministerioId } : {}];

  const raw = await prisma.escala.findMany({
    where,
    select: escalaComVoluntariosSelect,
    orderBy: { data: "desc" },
  });

  return raw.map(formatEscala);
}

/**
 * Busca uma escala pelo ID com voluntários.
 *
 * @description SELECT único em `escalas` com voluntários.
 * @param {string} id - UUID da escala.
 * @param {SessionUser} user - Usuário autenticado.
 * @returns {Promise<EscalaComVoluntarios>} Escala encontrada.
 * @throws {Response} 403 se usuário sem cargo administrativo.
 * @throws {NotFoundError} 404 se escala não existe.
 * @example
 *   const escala = await buscarEscala(id, user);
 */
export async function buscarEscala(id: string, user: SessionUser): Promise<EscalaComVoluntarios> {
  assertPodeLer(user);

  const raw = await prisma.escala.findUnique({
    where: { id },
    select: escalaComVoluntariosSelect,
  });

  // Fora do escopo do líder é 404, não 403: não confirma que o id existe (#12).
  if (!raw || (user.cargo === "LIDER_MINISTERIO" && !user.ministeriosLiderados.includes(raw.ministerioId))) {
    throw new NotFoundError("Escala não encontrada.");
  }

  return formatEscala(raw);
}

/**
 * Cria uma nova escala.
 *
 * @description INSERT em `escalas` vinculada a um ministério.
 * @param {CriarEscalaInput} input - Dados da escala.
 * @param {SessionUser} user - Usuário autenticado (ADMIN/PASTOR/LIDER_MINISTERIO).
 * @returns {Promise<EscalaComVoluntarios>} Escala criada.
 * @throws {Response} 403 se não tem permissão ou não pertence ao ministério.
 * @throws {NotFoundError} 404 se ministério não existe.
 * @example
 *   const escala = await criarEscala({
 *     ministerioId: mid,
 *     titulo: "Escala de Louvor",
 *     data: "2025-01-10T19:00:00Z",
 *   }, user);
 */
export async function criarEscala(input: CriarEscalaInput, user: SessionUser): Promise<EscalaComVoluntarios> {
  assertPodeEscrever(user);

  const ministerio = await prisma.ministerio.findUnique({ where: { id: input.ministerioId } });
  if (!ministerio) {
    throw new NotFoundError("Ministério não encontrado.");
  }

  await assertPodeGerenciarMinisterio(input.ministerioId, user);

  const dataEscala = new Date(input.data);
  const voluntarios = input.voluntarios ?? [];
  await validarVoluntariosNovos(input.ministerioId, dataEscala, voluntarios);

  // Escala e voluntários num único INSERT aninhado: ou grava tudo, ou nada.
  const raw = await prisma.escala.create({
    data: {
      ministerioId: input.ministerioId,
      titulo: input.titulo,
      data: dataEscala,
      observacao: input.observacao ?? null,
      local: input.local ?? null,
      horaInicio: input.horaInicio ?? null,
      horaFim: input.horaFim ?? null,
      status: (input.status as "PENDENTE" | "CONFIRMADA" | "REALIZADA" | "CANCELADA") ?? "PENDENTE",
      createdById: user.id,
      cultoId: input.cultoId ?? null,
      eventoId: input.eventoId ?? null,
      voluntarios: {
        create: voluntarios.map((v) => ({
          membroId: v.membroId,
          funcao: v.funcao,
          status: "CONFIRMADO",
          observacao: v.observacao ?? null,
        })),
      },
    },
    select: escalaComVoluntariosSelect,
  });

  return formatEscala(raw);
}

/**
 * Valida os voluntários de uma escala nova antes de gravar: sem pessoa
 * repetida, todo membro existe e ninguém marcou indisponibilidade no dia.
 *
 * @throws {BusinessRuleError} 422 na primeira regra violada.
 */
async function validarVoluntariosNovos(
  ministerioId: string,
  data: Date,
  voluntarios: AdicionarVoluntarioInput[],
): Promise<void> {
  if (voluntarios.length === 0) return;

  const ids = voluntarios.map((v) => v.membroId);
  if (new Set(ids).size !== ids.length) {
    throw new BusinessRuleError("O mesmo voluntário aparece mais de uma vez na escala.");
  }

  const existentes = await prisma.membro.count({ where: { id: { in: ids } } });
  if (existentes !== ids.length) {
    throw new BusinessRuleError("Um dos voluntários não foi encontrado.");
  }

  const indisponivel = await prisma.indisponibilidadeMembro.findFirst({
    where: {
      ministerioId,
      membroId: { in: ids },
      dataInicio: { lte: data },
      dataFim: { gte: data },
    },
    select: { membro: { select: { nome: true } } },
  });
  if (indisponivel) {
    throw new BusinessRuleError(`${indisponivel.membro.nome} marcou indisponibilidade para esta data.`);
  }
}

/**
 * Edita dados básicos de uma escala (parcial).
 *
 * O ministério não é editável (os voluntários pertencem a ele). Escalas
 * `REALIZADA` não podem mudar de status.
 *
 * @description UPDATE em `escalas` com RBAC por ministério.
 * @param {string} id - UUID da escala.
 * @param {EditarEscalaInput} input - Campos a atualizar.
 * @param {SessionUser} user - Usuário autenticado (ADMIN/PASTOR/LIDER_MINISTERIO).
 * @returns {Promise<EscalaComVoluntarios>} Escala atualizada.
 * @throws {Response} 403 sem permissão.
 * @throws {NotFoundError} 404 se escala ou culto não existe.
 * @throws {BusinessRuleError} 422 ao alterar status de escala realizada.
 * @example
 *   await editarEscala(id, { titulo: "Louvor — domingo", status: "CONFIRMADA" }, user);
 */
export async function editarEscala(
  id: string,
  input: EditarEscalaInput,
  user: SessionUser
): Promise<EscalaComVoluntarios> {
  assertPodeEscrever(user);

  const atual = await prisma.escala.findUnique({
    where: { id },
    select: { id: true, ministerioId: true, status: true },
  });
  if (!atual) {
    throw new NotFoundError("Escala não encontrada.");
  }
  await assertPodeGerenciarMinisterio(atual.ministerioId, user);

  if (ehTerminal(atual.status) && input.status !== undefined && input.status !== atual.status) {
    throw new BusinessRuleError("Escalas realizadas ou canceladas não podem ter o status alterado.");
  }
  if (input.cultoId) {
    const culto = await prisma.culto.findUnique({ where: { id: input.cultoId }, select: { id: true } });
    if (!culto) {
      throw new NotFoundError("Culto não encontrado.");
    }
  }

  // Editada à mão: a regeração do mês passa a preservá-la (#1).
  const data: Record<string, unknown> = { editadaManualmente: true };
  if (input.titulo !== undefined) data.titulo = input.titulo;
  if (input.data !== undefined) data.data = new Date(input.data);
  if (input.observacao !== undefined) data.observacao = input.observacao;
  if (input.local !== undefined) data.local = input.local;
  if (input.horaInicio !== undefined) data.horaInicio = input.horaInicio;
  if (input.horaFim !== undefined) data.horaFim = input.horaFim;
  if (input.status !== undefined) data.status = input.status;
  if (input.cultoId !== undefined) data.cultoId = input.cultoId;

  await prisma.escala.update({ where: { id }, data });
  return buscarEscala(id, user);
}

/**
 * Adiciona um voluntário a uma escala.
 *
 * @description INSERT em `escala_voluntarios`.
 * @param {string} escalaId - UUID da escala.
 * @param {AdicionarVoluntarioInput} input - Dados do voluntário.
 * @param {SessionUser} user - Usuário autenticado.
 * @returns {Promise<EscalaComVoluntarios>} Escala atualizada.
 * @throws {Response} 403 se não tem permissão.
 * @throws {NotFoundError} 404 se escala ou membro não existem.
 * @example
 *   await adicionarVoluntario(escalaId, { membroId, funcao: "Vocal" }, user);
 */
export async function adicionarVoluntario(
  escalaId: string,
  input: AdicionarVoluntarioInput,
  user: SessionUser
): Promise<EscalaComVoluntarios> {
  assertPodeEscrever(user);

  const escala = await prisma.escala.findUnique({
    where: { id: escalaId },
    select: { id: true, ministerioId: true, status: true, data: true },
  });
  if (!escala) {
    throw new NotFoundError("Escala não encontrada.");
  }

  await assertPodeGerenciarMinisterio(escala.ministerioId, user);
  assertNaoTerminal(escala.status);

  const membro = await prisma.membro.findUnique({ where: { id: input.membroId }, select: { id: true } });
  if (!membro) {
    throw new NotFoundError("Membro não encontrado.");
  }

  // #7: quem marcou indisponibilidade no dia não entra. Voluntário de fora do
  // ministério é permitido de propósito: a tela de nova escala oferece "buscar
  // voluntários de fora do Ministério".
  const indisponivel = await prisma.indisponibilidadeMembro.findFirst({
    where: {
      membroId: input.membroId,
      ministerioId: escala.ministerioId,
      dataInicio: { lte: escala.data },
      dataFim: { gte: escala.data },
    },
    select: { id: true },
  });
  if (indisponivel) {
    throw new BusinessRuleError("O membro marcou indisponibilidade para esta data.");
  }

  await prisma.$transaction([
    prisma.escalaVoluntario.create({
      data: {
        escalaId,
        membroId: input.membroId,
        funcao: input.funcao,
        status: "CONFIRMADO",
        observacao: input.observacao ?? null,
      },
    }),
    prisma.escala.update({ where: { id: escalaId }, data: { editadaManualmente: true } }),
  ]);

  return buscarEscala(escalaId, user);
}

/**
 * Remove um voluntário de uma escala.
 *
 * @description DELETE em `escala_voluntarios` por ID.
 * @param {string} id - UUID do vínculo (EscalaVoluntario).
 * @param {SessionUser} user - Usuário autenticado.
 * @returns {Promise<void>}
 * @throws {Response} 403 se não tem permissão.
 * @throws {NotFoundError} 404 se vínculo não existe.
 * @example
 *   await removerVoluntario(vinculoId, user);
 */
export async function removerVoluntario(id: string, user: SessionUser): Promise<void> {
  assertPodeEscrever(user);

  const vinculo = await prisma.escalaVoluntario.findUnique({
    where: { id },
    select: {
      id: true,
      escalaId: true,
      escala: { select: { ministerioId: true, status: true } },
    },
  });
  if (!vinculo) {
    throw new NotFoundError("Vínculo não encontrado.");
  }

  await assertPodeGerenciarMinisterio(vinculo.escala.ministerioId, user);
  assertNaoTerminal(vinculo.escala.status);

  await prisma.$transaction([
    prisma.escalaVoluntario.delete({ where: { id } }),
    prisma.escala.update({ where: { id: vinculo.escalaId }, data: { editadaManualmente: true } }),
  ]);
}

/**
 * Atualiza o status de uma escala.
 *
 * @description UPDATE em `escalas` com novo status.
 * @param {string} id - UUID da escala.
 * @param {"PENDENTE" | "CONFIRMADA" | "REALIZADA" | "CANCELADA"} status - Novo status.
 * @param {SessionUser} user - Usuário autenticado.
 * @returns {Promise<EscalaComVoluntarios>} Escala atualizada.
 * @throws {Response} 403 se não tem permissão.
 * @throws {NotFoundError} 404 se escala não existe.
 * @throws {BusinessRuleError} 422 se status inválido para transição.
 * @example
 *   await atualizarStatus(id, "CONFIRMADA", user);
 */
export async function atualizarStatus(
  id: string,
  status: "PENDENTE" | "CONFIRMADA" | "REALIZADA" | "CANCELADA",
  user: SessionUser
): Promise<EscalaComVoluntarios> {
  assertPodeEscrever(user);

  const escala = await prisma.escala.findUnique({
    where: { id },
    select: { id: true, ministerioId: true, status: true },
  });
  if (!escala) {
    throw new NotFoundError("Escala não encontrada.");
  }

  await assertPodeGerenciarMinisterio(escala.ministerioId, user);

  if (ehTerminal(escala.status) && status !== escala.status) {
    throw new BusinessRuleError("Escalas realizadas ou canceladas não podem ter o status alterado.");
  }

  await prisma.escala.update({
    where: { id },
    data: { status, editadaManualmente: true },
  });

  return buscarEscala(id, user);
}
