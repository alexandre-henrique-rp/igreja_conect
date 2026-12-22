/**
 * Service de Células — Igreja Conect (S04-T03).
 *
 * **Operações de domínio (server-only):**
 *  - `listarCelulas` — listagem com líder e total de membros
 *  - `buscarCelula` — leitura individual
 *  - `criarCelula` — criação de nova célula
 *  - `editarCelula` — atualização parcial
 *  - `excluirCelula` — exclusão com validação de membros
 *  - `vincularMembro` — vincula membro à célula
 *  - `desvincularMembro` — desvincula membro da célula
 *
 * **RBAC:**
 *  - ADMIN/PASTOR: CRUD completo
 *  - SECRETARIO: CRUD de célula + gerenciar membros
 *  - DISCIPULADOR: apenas vincular/desvincular membros
 *  - Demais cargos: leitura apenas
 */
import { prisma } from "~/db/prisma.server";
import { NotFoundError, BusinessRuleError } from "./errors";
import type { SessionUser } from "./session.types";

/** Célula com líder e total de membros. */
export type CelulaComLider = {
  id: string;
  nome: string;
  descricao: string | null;
  lider: { id: string; nome: string } | null;
  endereco: string | null;
  diaSemana: string | null;
  horario: string | null;
  regiao: string | null;
  status: string;
  capacidade: number | null;
  totalMembros: number;
};

/** Input para criar célula. */
export type CriarCelulaInput = {
  nome: string;
  descricao?: string;
  liderId?: string;
  endereco?: string;
  diaSemana?: string;
  horario?: string;
  regiao?: string;
  /** ATIVA | EM_FORMACAO | INATIVA (padrão: ATIVA). */
  status?: string;
  capacidade?: number;
};

/** Input para editar célula (parcial). `""` limpa campos de texto; `0`/`null` limpa a capacidade. */
export type EditarCelulaInput = Partial<CriarCelulaInput>;

const CARGO_LEITURA = ["ADMIN", "PASTOR", "SECRETARIO", "FINANCEIRO", "LIDER_MINISTERIO"] as const;
const CARGO_ESCRITA = ["ADMIN", "PASTOR", "SECRETARIO"] as const;
const CARGO_VINCULAR = ["ADMIN", "PASTOR", "SECRETARIO"] as const;

function assertPodeLer(user: SessionUser): void {
  if (!user.cargo || !(CARGO_LEITURA as readonly string[]).includes(user.cargo)) {
    throw new Response("Acesso restrito a usuários com cargo administrativo.", { status: 403 });
  }
}

/** Mesma regra de `assertPodeEscrever`, para a UI decidir se mostra o botão. */
export function podeEscreverCelulas(user: SessionUser): boolean {
  return !!user.cargo && (CARGO_ESCRITA as readonly string[]).includes(user.cargo);
}

function assertPodeEscrever(user: SessionUser): void {
  if (!podeEscreverCelulas(user)) {
    throw new Response("Apenas ADMIN, PASTOR ou SECRETARIO podem gerenciar células.", { status: 403 });
  }
}

function assertPodeVincular(user: SessionUser): void {
  if (!user.cargo || !(CARGO_VINCULAR as readonly string[]).includes(user.cargo)) {
    throw new Response("Você não tem permissão para gerenciar membros de células.", { status: 403 });
  }
}

const celulaComLiderSelect = {
  id: true,
  nome: true,
  descricao: true,
  endereco: true,
  diaSemana: true,
  horario: true,
  regiao: true,
  status: true,
  capacidade: true,
  lider: { select: { id: true, nome: true } },
  _count: { select: { membros: true } },
} as const;

function formatCelula(raw: {
  id: string;
  nome: string;
  descricao: string | null;
  endereco: string | null;
  diaSemana: string | null;
  horario: string | null;
  regiao: string | null;
  status: string;
  capacidade: number | null;
  lider: { id: string; nome: string } | null;
  _count: { membros: number };
}): CelulaComLider {
  return {
    id: raw.id,
    nome: raw.nome,
    descricao: raw.descricao,
    lider: raw.lider,
    endereco: raw.endereco,
    diaSemana: raw.diaSemana,
    horario: raw.horario,
    regiao: raw.regiao,
    status: raw.status,
    capacidade: raw.capacidade,
    totalMembros: raw._count.membros,
  };
}

/**
 * Lista todas as células com líder e total de membros.
 *
 * @description SELECT em `celulas` com include de líder e count de membros.
 * @param {SessionUser} user - Usuário autenticado.
 * @returns {Promise<CelulaComLider[]>} Lista de células.
 * @throws {Response} 403 se usuário sem cargo administrativo.
 * @example
 *   const celulas = await listarCelulas(user);
 */
export async function listarCelulas(user: SessionUser): Promise<CelulaComLider[]> {
  assertPodeLer(user);

  const raw = await prisma.celula.findMany({
    select: celulaComLiderSelect,
    orderBy: { nome: "asc" },
  });

  return raw.map(formatCelula);
}

/**
 * Busca uma célula pelo ID.
 *
 * @description SELECT único em `celulas` com líder e count.
 * @param {string} id - UUID da célula.
 * @param {SessionUser} user - Usuário autenticado.
 * @returns {Promise<CelulaComLider>} Célula encontrada.
 * @throws {Response} 403 se usuário sem cargo administrativo.
 * @throws {NotFoundError} 404 se célula não existe.
 * @example
 *   const celula = await buscarCelula(id, user);
 */
export async function buscarCelula(id: string, user: SessionUser): Promise<CelulaComLider> {
  assertPodeLer(user);

  const raw = await prisma.celula.findUnique({
    where: { id },
    select: celulaComLiderSelect,
  });

  if (!raw) {
    throw new NotFoundError("Célula não encontrada.");
  }

  return formatCelula(raw);
}

/**
 * Cria uma nova célula.
 *
 * @description INSERT em `celulas` com validação de nome único.
 * @param {CriarCelulaInput} input - Dados da célula.
 * @param {SessionUser} user - Usuário autenticado (ADMIN/PASTOR/SECRETARIO).
 * @returns {Promise<CelulaComLider>} Célula criada.
 * @throws {Response} 403 se não tem permissão de escrita.
 * @throws {BusinessRuleError} 409 se nome já existe.
 * @throws {NotFoundError} 404 se líder informado não existe.
 * @example
 *   const celula = await criarCelula({ nome: "Célula Esperança" }, user);
 */
/**
 * Confere o líder antes de gravar (RN-CEL-01, Fase 24): existe, está em pelo
 * menos um ministério e não lidera outra célula. Antes só a existência era
 * conferida; "já lidera" saía do P2002 do banco, e as rotas davam essa mesma
 * mensagem para qualquer P2002, inclusive o de nome repetido.
 *
 * @throws {NotFoundError} líder inexistente.
 * @throws {BusinessRuleError} fora de ministério ou já líder de outra célula.
 */
async function validarLider(liderId: string, celulaId?: string): Promise<void> {
  const lider = await prisma.membro.findUnique({
    where: { id: liderId },
    select: { id: true, _count: { select: { ministerios: true } } },
  });
  if (!lider) {
    throw new NotFoundError("Líder não encontrado.");
  }
  if (lider._count.ministerios === 0) {
    throw new BusinessRuleError("O líder da célula precisa fazer parte de pelo menos um ministério (RN-CEL-01).");
  }
  const outra = await prisma.celula.findFirst({
    where: { liderId, id: celulaId ? { not: celulaId } : undefined },
    select: { id: true },
  });
  if (outra) {
    throw new BusinessRuleError("Este membro já lidera outra célula.");
  }
}

/** P2002 que escapou das checagens (corrida entre dois envios) vira regra. */
function traduzirUnico(e: unknown): never {
  if ((e as { code?: unknown } | null)?.code === "P2002") {
    const alvo = String((e as { meta?: { target?: unknown } }).meta?.target ?? "");
    throw new BusinessRuleError(
      alvo.includes("lider") ? "Este membro já lidera outra célula." : "Já existe uma célula com este nome.",
    );
  }
  throw e;
}

export async function criarCelula(input: CriarCelulaInput, user: SessionUser): Promise<CelulaComLider> {
  assertPodeEscrever(user);

  const existente = await prisma.celula.findUnique({ where: { nome: input.nome } });
  if (existente) {
    throw new BusinessRuleError("Já existe uma célula com este nome.");
  }

  if (input.liderId) {
    await validarLider(input.liderId);
  }

  const raw = await prisma.celula.create({
    data: {
      nome: input.nome,
      descricao: input.descricao ?? null,
      liderId: input.liderId ?? null,
      endereco: input.endereco ?? null,
      diaSemana: input.diaSemana ?? null,
      horario: input.horario ?? null,
      regiao: input.regiao ?? null,
      status: input.status ?? "ATIVA",
      capacidade: input.capacidade ?? null,
    },
    select: celulaComLiderSelect,
  }).catch(traduzirUnico);

  return formatCelula(raw);
}

/**
 * Edita uma célula existente (parcial).
 *
 * @description UPDATE em `celulas` com campos opcionais.
 * @param {string} id - UUID da célula.
 * @param {EditarCelulaInput} input - Campos a atualizar.
 * @param {SessionUser} user - Usuário autenticado (ADMIN/PASTOR/SECRETARIO).
 * @returns {Promise<CelulaComLider>} Célula atualizada.
 * @throws {Response} 403 se não tem permissão de escrita.
 * @throws {NotFoundError} 404 se célula não existe.
 * @throws {BusinessRuleError} 409 se novo nome já existe.
 * @example
 *   const atualizada = await editarCelula(id, { endereco: "Rua Nova" }, user);
 */
export async function editarCelula(id: string, input: EditarCelulaInput, user: SessionUser): Promise<CelulaComLider> {
  assertPodeEscrever(user);
  await buscarCelula(id, user);

  if (input.nome !== undefined) {
    const duplicado = await prisma.celula.findUnique({ where: { nome: input.nome } });
    if (duplicado && duplicado.id !== id) {
      throw new BusinessRuleError("Já existe outra célula com este nome.");
    }
  }

  if (input.liderId) {
    await validarLider(input.liderId, id);
  }

  const data: Record<string, unknown> = {};
  if (input.nome !== undefined) data.nome = input.nome;
  // "" limpa o campo (grava null); undefined mantém o valor atual.
  if (input.descricao !== undefined) data.descricao = input.descricao || null;
  if (input.liderId !== undefined) data.liderId = input.liderId || null;
  if (input.endereco !== undefined) data.endereco = input.endereco || null;
  if (input.diaSemana !== undefined) data.diaSemana = input.diaSemana || null;
  if (input.horario !== undefined) data.horario = input.horario || null;
  if (input.regiao !== undefined) data.regiao = input.regiao || null;
  if (input.status !== undefined && input.status) data.status = input.status;
  if (input.capacidade !== undefined) data.capacidade = input.capacidade || null;

  const raw = await prisma.celula.update({ where: { id }, data, select: celulaComLiderSelect }).catch(traduzirUnico);
  return formatCelula(raw);
}

/**
 * Exclui uma célula (apenas ADMIN/PASTOR).
 *
 * Células com membros vinculados não podem ser excluídas —
 * desvincule todos os membros primeiro.
 *
 * @description DELETE em `celulas` com validação de membros vinculados.
 * @param {string} id - UUID da célula.
 * @param {SessionUser} user - Usuário autenticado (ADMIN/PASTOR).
 * @returns {Promise<void>}
 * @throws {Response} 403 se não tem permissão (apenas ADMIN/PASTOR).
 * @throws {NotFoundError} 404 se célula não existe.
 * @throws {BusinessRuleError} 422 se célula tem membros vinculados.
 * @example
 *   await excluirCelula(id, adminUser);
 */
export async function excluirCelula(id: string, user: SessionUser): Promise<void> {
  if (user.cargo !== "ADMIN" && user.cargo !== "PASTOR") {
    throw new Response("Apenas ADMIN ou PASTOR podem excluir células.", { status: 403 });
  }

  const celula = await prisma.celula.findUnique({
    where: { id },
    select: { _count: { select: { membros: true } } },
  });
  if (!celula) {
    throw new NotFoundError("Célula não encontrada.");
  }

  if (celula._count.membros > 0) {
    throw new BusinessRuleError("Desvincule todos os membros antes de excluir esta célula.");
  }

  await prisma.celula.delete({ where: { id } });
}

/**
 * Vincula um membro a uma célula.
 *
 * @description INSERT em `membro_celulas`.
 * @param {string} celulaId - UUID da célula.
 * @param {string} membroId - UUID do membro.
 * @param {SessionUser} user - Usuário autenticado.
 * @returns {Promise<void>}
 * @throws {Response} 403 se não tem permissão.
 * @throws {NotFoundError} 404 se célula ou membro não existem.
 * @throws {BusinessRuleError} 409 se membro já está na célula.
 * @example
 *   await vincularMembro(celulaId, membroId, user);
 */
export async function vincularMembro(celulaId: string, membroId: string, user: SessionUser): Promise<void> {
  assertPodeVincular(user);

  const celula = await prisma.celula.findUnique({ where: { id: celulaId }, select: { id: true } });
  if (!celula) {
    throw new NotFoundError("Célula não encontrada.");
  }

  const membro = await prisma.membro.findUnique({ where: { id: membroId }, select: { id: true } });
  if (!membro) {
    throw new NotFoundError("Membro não encontrado.");
  }

  const existente = await prisma.membroCelula.findUnique({
    where: { membroId_celulaId: { membroId, celulaId } },
  });
  if (existente) {
    throw new BusinessRuleError("Membro já está vinculado a esta célula.");
  }

  // Duplo clique passa pelos dois `findUnique` antes de qualquer `create`.
  await prisma.membroCelula.create({ data: { celulaId, membroId } }).catch((e: unknown) => {
    if ((e as { code?: unknown } | null)?.code === "P2002") {
      throw new BusinessRuleError("Membro já está vinculado a esta célula.");
    }
    throw e;
  });
}

/**
 * Desvincula um membro de uma célula.
 *
 * @description DELETE em `membro_celulas`.
 * @param {string} celulaId - UUID da célula.
 * @param {string} membroId - UUID do membro.
 * @param {SessionUser} user - Usuário autenticado.
 * @returns {Promise<void>}
 * @throws {Response} 403 se não tem permissão.
 * @throws {NotFoundError} 404 se vínculo não existe.
 * @example
 *   await desvincularMembro(celulaId, membroId, user);
 */
export async function desvincularMembro(celulaId: string, membroId: string, user: SessionUser): Promise<void> {
  assertPodeVincular(user);

  const vinculo = await prisma.membroCelula.findUnique({
    where: { membroId_celulaId: { membroId, celulaId } },
  });
  if (!vinculo) {
    throw new NotFoundError("Membro não está vinculado a esta célula.");
  }

  await prisma.membroCelula.delete({ where: { membroId_celulaId: { membroId, celulaId } } });
}

/**
 * Gate de escrita do módulo, exportado para os loaders dos formulários.
 *
 * Os formulários de cadastro listam membros para escolher responsável/líder;
 * sem este gate no loader, qualquer sessão lia o cadastro abrindo a página
 * (o service só barrava o salvar).
 */
export { assertPodeEscrever as assertPodeEscreverCelulas };
