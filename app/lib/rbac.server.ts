/**
 * RBAC — Matriz canônica Igreja Conect (S00-T05).
 *
 * Helpers `assertCan*` lançam `Response(403)` (NÃO retornam boolean) para
 * que o ErrorBoundary do React Router 7 capture e renderize 403 sem
 * precisar de try/catch no loader.
 *
 * Fonte da verdade: `.harness/RAG/security-rbac-matrix.md` §2.
 *
 * @see docs/REGRAS_DE_NEGOCIO.md (RN-MEM-01, RN-MEM-03)
 * @see docs/DESCRIÇÃO_DOS_MODULOS.md (matriz)
 */
import type { SessionUser } from "./session.server";

/** Cargos que podem ler dados financeiros (RN-MEM-03) — 3 perfis (dízimos vinculados a membro). */
export const DIZIMO_CARGOS = ["ADMIN", "PASTOR", "FINANCEIRO"] as const;

/** Cargos que podem ver o módulo financeiro completo — 4 perfis (inclui SECRETARIO). */
export const FINANCIAL_MODULE_CARGOS = ["ADMIN", "PASTOR", "FINANCEIRO", "SECRETARIO"] as const;

/** Cargos que podem criar lançamentos financeiros — 4 perfis. */
export const WRITE_LANCAMENTO_CARGOS = ["ADMIN", "PASTOR", "FINANCEIRO", "SECRETARIO"] as const;

/** Cargos administrativos (qualquer um com `cargo` não-null). */
export const ALL_ADMIN_CARGOS = [
  "ADMIN",
  "PASTOR",
  "SECRETARIO",
  "FINANCEIRO",
  "LIDER_MINISTERIO",
] as const;

/** Tipo discriminado do enum Cargo (subset usado por RBAC). */
export type AdminCargo = (typeof ALL_ADMIN_CARGOS)[number];

/**
 * Lança Response(403) se o usuário não pode ver dados financeiros
 * (dízimos, lançamentos, saldos de caixa).
 *
 * @param {SessionUser} user - Usuário autenticado com `cargo`.
 * @throws {Response} 403 se cargo não está em DIZIMO_CARGOS.
 * @deprecated Use assertCanSeeFinancialModule ou assertCanSeeDizimos conforme escopo.
 */
export function assertCanSeeFinancials(user: SessionUser): void {
  if (!user.cargo || !(DIZIMO_CARGOS as readonly string[]).includes(user.cargo)) {
    throw new Response("Acesso restrito a perfis financeiros.", { status: 403 });
  }
}

/**
 * Lança Response(403) se o usuário não pode ver o módulo financeiro completo
 * (Dashboard, Caixas, Lançamentos, Transferências, Extrato).
 *
 * @description 4 perfis: ADMIN, PASTOR, FINANCEIRO, SECRETARIO (SEC-001/002).
 * @param {SessionUser} user - Usuário autenticado com `cargo`.
 * @throws {Response} 403 se cargo não está em FINANCIAL_MODULE_CARGOS.
 * @example
 *   assertCanSeeFinancialModule(user); // SECRETARIO OK
 */
export function assertCanSeeFinancialModule(user: SessionUser): void {
  if (!user.cargo || !(FINANCIAL_MODULE_CARGOS as readonly string[]).includes(user.cargo)) {
    throw new Response("Acesso restrito ao módulo financeiro.", { status: 403 });
  }
}

/**
 * Lança Response(403) se o usuário não pode ver dízimos vinculados a membro.
 * RN-MEM-03: SECRETARIO filtra DIZIMO na service layer (não vê nome do membro).
 *
 * @description 3 perfis: ADMIN, PASTOR, FINANCEIRO (RN-MEM-03).
 * @param {SessionUser} user - Usuário autenticado com `cargo`.
 * @throws {Response} 403 se cargo não está em DIZIMO_CARGOS.
 */
export function assertCanSeeDizimos(user: SessionUser): void {
  if (!user.cargo || !(DIZIMO_CARGOS as readonly string[]).includes(user.cargo)) {
    throw new Response("Acesso restrito a perfis financeiros para dízimos.", { status: 403 });
  }
}

/**
 * Retorna true se o usuário pode ver dados financeiros detalhados por membro.
 * Versão boolean de `assertCanSeeDizimos` — não lança, retorna false.
 *
 * @description 3 perfis: ADMIN, PASTOR, FINANCEIRO (RN-MEM-03).
 * @param {SessionUser} user - Usuário autenticado com `cargo`.
 * @returns {boolean} true se pode ver, false caso contrário.
 * @example
 *   if (!canSeeFinancials(user)) return null; // UI trata como sem acesso
 */
export function canSeeFinancials(user: SessionUser): boolean {
  return !!(user.cargo && (DIZIMO_CARGOS as readonly string[]).includes(user.cargo));
}

/**
 * Lança Response(403) se o usuário não pode criar lançamentos financeiros.
 *
 * @description 4 perfis: ADMIN, PASTOR, FINANCEIRO, SECRETARIO (SEC-005).
 * @param {SessionUser} user - Usuário autenticado com `cargo`.
 * @throws {Response} 403 se cargo não está em WRITE_LANCAMENTO_CARGOS.
 */
export function assertCanWriteLancamento(user: SessionUser): void {
  if (!user.cargo || !(WRITE_LANCAMENTO_CARGOS as readonly string[]).includes(user.cargo)) {
    throw new Response("Acesso restrito a perfis financeiros para lançamentos.", { status: 403 });
  }
}

/**
 * Lança Response(403) se o usuário não tem cargo administrativo
 * (RN-MEM-01: qualquer perfil autenticado pode escrever membros).
 *
 * @param {SessionUser} user
 * @throws {Response} 403 se `cargo` é null.
 */
export function assertCanWriteMembers(user: SessionUser): void {
  if (!user.cargo) {
    throw new Response("Usuário sem permissão administrativa.", { status: 403 });
  }
}

/** Cargos que só um ADMIN pode conceder ou revogar. */
export const CARGOS_PRIVILEGIADOS = ["ADMIN", "PASTOR"] as const;

/**
 * Lança `Response(403)` se o usuário não pode atribuir o cargo pretendido.
 *
 * **Por que existe (Fase 6):** `assertCanWriteMembers` só verifica se o autor
 * tem *algum* cargo, e `createMembro`/`updateMembro` gravavam `cargo` sem
 * checar quem estava atribuindo. Qualquer SECRETARIO, FINANCEIRO ou
 * LIDER_MINISTERIO podia criar um ADMIN — ou editar o **próprio** cadastro e
 * virar ADMIN, já que `getMembroById` aceita o próprio id e
 * `getUserFromRequest` relê o cargo do banco na requisição seguinte.
 *
 * **Regras:**
 * 1. Sem cargo, não atribui nada.
 * 2. `ADMIN` e `PASTOR` só podem ser concedidos ou revogados por um `ADMIN`.
 * 3. Ninguém altera o próprio cargo, **nem o ADMIN**. Isso fecha o caminho de
 *    escalonamento mais direto e evita rebaixamento acidental que deixe a
 *    instalação sem nenhum administrador. Promover alguém exige outra pessoa.
 *
 * @param {SessionUser} autor - Quem está fazendo a alteração.
 * @param {string | null} cargoPretendido - Cargo que será gravado (`null` remove).
 * @param {string | null} membroAlvoId - Id do membro que receberá o cargo, ou
 *   `null` na **criação**, quando ainda não existe id e o alvo nunca é o autor.
 * @param {string | null} [cargoAtual] - Cargo que o alvo tem hoje. Necessário
 *   para impedir que um não-ADMIN **revogue** o cargo de um ADMIN ou PASTOR.
 * @throws {Response} 403 quando a atribuição não é permitida.
 * @example
 *   assertCanAssignCargo(user, "ADMIN", null);          // criação: 403 se não é ADMIN
 *   assertCanAssignCargo(user, "SECRETARIO", user.id);  // 403: autoatribuição
 */
export function assertCanAssignCargo(
  autor: SessionUser,
  cargoPretendido: string | null,
  membroAlvoId: string | null,
  cargoAtual?: string | null,
): void {
  if (!autor.cargo) {
    throw new Response("Usuário sem permissão administrativa.", { status: 403 });
  }

  if (membroAlvoId !== null && autor.id === membroAlvoId) {
    throw new Response(
      "Não é possível alterar o próprio cargo. Peça a outro administrador.",
      { status: 403 },
    );
  }

  const privilegiados = CARGOS_PRIVILEGIADOS as readonly string[];
  const mexeEmPrivilegiado =
    (cargoPretendido !== null && privilegiados.includes(cargoPretendido)) ||
    (cargoAtual != null && privilegiados.includes(cargoAtual));

  if (mexeEmPrivilegiado && autor.cargo !== "ADMIN") {
    throw new Response(
      "Apenas um administrador pode conceder ou revogar os cargos de Admin e Pastor.",
      { status: 403 },
    );
  }
}

/**
 * Lança Response(403) se o usuário não é ADMIN.
 *
 * @param {SessionUser} user
 * @throws {Response} 403 se cargo !== "ADMIN".
 */
export function assertIsAdmin(user: SessionUser): void {
  if (user.cargo !== "ADMIN") {
    throw new Response("Acesso restrito a ADMIN.", { status: 403 });
  }
}

/**
 * Lança Response(403) se o usuário não pode editar ConfiguracaoGeral
 * (RN-MEM-05: acolhimento de visitantes é responsabilidade do ADMIN).
 *
 * @param {SessionUser} user
 * @throws {Response} 403 se cargo !== "ADMIN".
 */
export function assertCanManageConfiguracaoGeral(user: SessionUser): void {
  if (user.cargo !== "ADMIN") {
    throw new Response("Apenas ADMIN gerencia configurações gerais.", { status: 403 });
  }
}

/** Cargos que podem gerenciar caixas (criar, arquivar, reabrir). */
export const MANAGE_CAIXA_CARGOS = ["ADMIN", "PASTOR", "FINANCEIRO"] as const;

/**
 * Lança Response(403) se o usuário não pode criar, arquivar ou reabrir caixas.
 *
 * @description Permissão para gerenciar caixas (S06-T03).
 * @param {SessionUser} user - Usuário autenticado.
 * @throws {Response} 403 se cargo não está em MANAGE_CAIXA_CARGOS.
 * @example
 *   assertCanManageCaixa(user);
 *   await criarCaixa(input); // só chega aqui se passou
 */
export function assertCanManageCaixa(user: SessionUser): void {
  if (!user.cargo || !(MANAGE_CAIXA_CARGOS as readonly string[]).includes(user.cargo)) {
    throw new Response("Você não tem permissão para criar ou arquivar caixas.", { status: 403 });
  }
}

/** Cargos que podem realizar transferências entre caixas (RN-FIN-02). */
export const TRANSFERENCIA_CARGOS = ["ADMIN", "PASTOR", "FINANCEIRO"] as const;

/**
 * Lança Response(403) se o usuário não pode realizar transferências entre caixas.
 *
 * @description 3 perfis: ADMIN, PASTOR, FINANCEIRO (RN-FIN-02). SECRETARIO é
 *   bloqueado mesmo podendo fazer lançamentos — é regra de produto.
 * @param {SessionUser} user - Usuário autenticado.
 * @throws {Response} 403 se cargo não está em TRANSFERENCIA_CARGOS.
 * @example
 *   assertCanTransferir(user);
 *   await transferirEntreCaixas(input, user); // só chega aqui se passou
 */
/**
 * Helper boolean — pode gerenciar ministérios? (3 perfis: ADMIN/PASTOR/SECRETARIO).
 * @description RBAC fina para ministries CRUD.
 * @param {SessionUser} user
 * @returns {boolean}
 */
export function canManageMinisterios(user: SessionUser): boolean {
  const cargo = user.cargo;
  if (!cargo) return false;
  return (["ADMIN", "PASTOR", "SECRETARIO"] as readonly string[]).includes(cargo);
}

/**
 * Helper que lança 403 se user não pode gerenciar ministérios.
 * @param {SessionUser} user
 * @throws {Response} 403 se sem permissão.
 */
export function assertCanManageMinisterios(user: SessionUser): void {
  if (!canManageMinisterios(user)) {
    throw new Response("Acesso restrito a ADMIN/PASTOR/SECRETARIO.", { status: 403 });
  }
}

/** Cargos que operam qualquer ministério (escalas, agenda, funções). */
const OPERACAO_GLOBAL_MINISTERIOS = ["ADMIN", "PASTOR", "SECRETARIO"] as const;

/**
 * `true` se o usuário opera o dia a dia do ministério: escalas, geração
 * automática, atividades, indisponibilidades e funções.
 *
 * ADMIN, PASTOR e SECRETARIO operam qualquer um. O LIDER_MINISTERIO opera só
 * os que **lidera** (`MinisterioMembro.lider = true`, em
 * `user.ministeriosLiderados`). Antes, nas escalas, bastava ser membro comum
 * do ministério; nos outros services o líder levava 403 até no próprio.
 *
 * Criar, editar ou excluir o ministério e mudar seus integrantes continuam em
 * `assertCanManageMinisterios`.
 */
export function podeOperarMinisterio(user: SessionUser, ministerioId: string): boolean {
  if (!user.cargo) return false;
  if ((OPERACAO_GLOBAL_MINISTERIOS as readonly string[]).includes(user.cargo)) return true;
  return user.cargo === "LIDER_MINISTERIO" && user.ministeriosLiderados.includes(ministerioId);
}

/** Lança 403 se o usuário não opera o ministério (ver `podeOperarMinisterio`). */
export function assertCanOperarMinisterio(user: SessionUser, ministerioId: string): void {
  if (!podeOperarMinisterio(user, ministerioId)) {
    throw new Response("Você não pode operar este ministério.", { status: 403 });
  }
}

/** Cargos que leem qualquer ministério. */
const LEITURA_GLOBAL_MINISTERIOS = ["ADMIN", "PASTOR", "SECRETARIO", "FINANCEIRO"] as const;

/**
 * Lança se o usuário não pode ler o ministério informado.
 *
 * O loader de `/app/ministerios/:id` não checava nada: qualquer sessão, mesmo
 * sem cargo, lia integrantes com o cargo de cada um, funções, atividades e uma
 * lista de membros da igreja (F-05).
 *
 * - sem cargo → 403;
 * - ADMIN, PASTOR, SECRETARIO, FINANCEIRO → qualquer ministério;
 * - LIDER_MINISTERIO → só os que lidera (`user.ministeriosLiderados`); nos
 *   outros, 404, para não confirmar que o id existe.
 *
 * @throws {Response} 403 sem cargo; 404 fora do escopo.
 */
export function assertCanReadMinisterio(user: SessionUser, ministerioId: string): void {
  if (!user.cargo) {
    throw new Response("Usuário sem permissão administrativa.", { status: 403 });
  }
  if ((LEITURA_GLOBAL_MINISTERIOS as readonly string[]).includes(user.cargo)) return;
  if (user.ministeriosLiderados.includes(ministerioId)) return;
  throw new Response("Ministério não encontrado.", { status: 404 });
}

export function assertCanTransferir(user: SessionUser): void {
  if (!user.cargo || !(TRANSFERENCIA_CARGOS as readonly string[]).includes(user.cargo)) {
    throw new Response("Você não tem permissão para realizar transferências entre caixas.", { status: 403 });
  }
}

/**
 * Cargos com permissão para acessar o módulo de Relatórios Financeiros (S15, cycle 4).
 * Mais restritivo que o módulo financeiro geral (que inclui SECRETARIO) —
 * relatórios contêm dados consolidados e projeções que não fazem sentido
 * para a operação diária do Secretário. Ver brief-relatorios.md §5.3.
 */
export const RELATORIOS_CARGOS = ["ADMIN", "PASTOR", "FINANCEIRO"] as const;

/**
 * Assert que o usuário pode acessar o módulo de Relatórios Financeiros.
 * Lança 403 (Response) se o cargo não está em RELATORIOS_CARGOS.
 *
 * Usado em 5 loaders + 1 action de /app/financeiro/relatorios/**.
 * Camada 2 (RBAC service-side) do defense in depth.
 */
export function assertCanSeeRelatorios(user: SessionUser): void {
  if (!RELATORIOS_CARGOS.includes(user.cargo as (typeof RELATORIOS_CARGOS)[number])) {
    throw new Response(
      "Acesso negado. Apenas ADMIN, PASTOR ou FINANCEIRO podem acessar Relatórios Financeiros.",
      { status: 403 }
    );
  }
}

// ─── Estoque / Patrimônio (S11-T03) ─────────────────────────────────────────

/** Cargos que podem visualizar o módulo de Estoque — todos os 6 perfis administrativos. */
export const ESTOQUE_READ_CARGOS = [
  "ADMIN",
  "PASTOR",
  "SECRETARIO",
  "FINANCEIRO",
  "LIDER_MINISTERIO",
] as const;

/**
 * Lança Response(403) se o usuário não pode ver o módulo de Estoque.
 *
 * @description Todos os 6 perfis administrativos autenticados.
 * @param {SessionUser} user - Usuário autenticado com `cargo`.
 * @throws {Response} 403 se cargo é null ou não está em ESTOQUE_READ_CARGOS.
 */
export function assertCanSeeEstoque(user: SessionUser): void {
  if (!user.cargo || !(ESTOQUE_READ_CARGOS as readonly string[]).includes(user.cargo)) {
    throw new Response("Acesso ao estoque requer cargo administrativo.", { status: 403 });
  }
}

/** Cargos que podem gerenciar Estoque (criar, editar, excluir itens) — 3 perfis. */
export const ESTOQUE_MANAGE_CARGOS = ["ADMIN", "PASTOR", "SECRETARIO"] as const;

/**
 * Lança Response(403) se o usuário não pode gerenciar itens de Estoque.
 *
 * @description 3 perfis: ADMIN, PASTOR, SECRETARIO.
 * @param {SessionUser} user - Usuário autenticado com `cargo`.
 * @throws {Response} 403 se cargo não está em ESTOQUE_MANAGE_CARGOS.
 */
export function assertCanManageEstoque(user: SessionUser): void {
  if (!user.cargo || !(ESTOQUE_MANAGE_CARGOS as readonly string[]).includes(user.cargo)) {
    throw new Response("Acesso restrito a perfis de almoxarifado (ADMIN/PASTOR/SECRETARIO).", { status: 403 });
  }
}

/** Cargos que podem aprovar, rejeitar e executar requisições de compra. */
export const APROVAR_REQUISICAO_CARGOS = ["ADMIN", "PASTOR", "FINANCEIRO"] as const;

/**
 * Lança `Response(403)` se o usuário não pode decidir sobre requisições de compra.
 *
 * **Por que não reutiliza `assertCanManageEstoque` (Fase 8):** aquele helper
 * aceita ADMIN, PASTOR e SECRETARIO, que é o perfil de *almoxarifado*. Usá-lo na
 * aprovação deixava o SECRETARIO — que pela matriz apenas **solicita** —
 * aprovar e executar a própria compra, e ao mesmo tempo barrava o FINANCEIRO,
 * que a matriz habilita a aprovar.
 *
 * @param {SessionUser} user - Usuário autenticado com `cargo`.
 * @throws {Response} 403 se o cargo não está em `APROVAR_REQUISICAO_CARGOS`.
 */
export function assertCanAprovarRequisicao(user: SessionUser): void {
  if (
    !user.cargo ||
    !(APROVAR_REQUISICAO_CARGOS as readonly string[]).includes(user.cargo)
  ) {
    throw new Response(
      "Apenas Admin, Pastor ou Financeiro podem decidir sobre requisições de compra.",
      { status: 403 },
    );
  }
}

/**
 * Lança `Response(403)` se o usuário tenta aprovar a própria solicitação.
 *
 * Segregação mínima de funções: quem pede não autoriza. Sem isso, uma mesma
 * pessoa solicitava a compra, aprovava e registrava o pagamento saindo do caixa,
 * sem nenhuma segunda pessoa no caminho — o cenário clássico de desvio em
 * organização que lida com doação.
 *
 * Aplica-se **apenas à aprovação**. Executar a compra de uma requisição que a
 * própria pessoa pediu continua permitido, desde que outra pessoa tenha
 * aprovado (ver RN-EST-06 e a decisão registrada em `task_plan.md`).
 *
 * @param {SessionUser} user - Quem está aprovando.
 * @param {string} solicitadoPorId - Autor da requisição.
 * @throws {Response} 403 se forem a mesma pessoa.
 */
export function assertNaoAutoaprovacao(
  user: SessionUser,
  solicitadoPorId: string,
): void {
  if (user.id === solicitadoPorId) {
    throw new Response(
      "Você não pode aprovar uma requisição que você mesmo solicitou. Peça a outro aprovador.",
      { status: 403 },
    );
  }
}

/**
 * Lança Response(403) se o usuário não pode registrar movimentações de consumo.
 *
 * @description Mesma lista de manage: ADMIN, PASTOR, SECRETARIO.
 * @param {SessionUser} user - Usuário autenticado com `cargo`.
 * @throws {Response} 403 se cargo não está em ESTOQUE_MANAGE_CARGOS.
 */
export function assertCanMovimentarConsumo(user: SessionUser): void {
  if (!user.cargo || !(ESTOQUE_MANAGE_CARGOS as readonly string[]).includes(user.cargo)) {
    throw new Response("Apenas ADMIN, PASTOR ou SECRETARIO podem registrar movimentações.", { status: 403 });
  }
}

/** Cargos que podem enviar itens para manutenção — 3 perfis. */
export const ESTOQUE_MAINTENANCE_CARGOS = ["ADMIN", "PASTOR", "SECRETARIO"] as const;

/**
 * Lança Response(403) se o usuário não pode enviar itens para manutenção.
 *
 * @description 3 perfis: ADMIN, PASTOR, SECRETARIO.
 * @param {SessionUser} user - Usuário autenticado com `cargo`.
 * @throws {Response} 403 se cargo não está em ESTOQUE_MAINTENANCE_CARGOS.
 */
export function assertCanSendToMaintenance(user: SessionUser): void {
  if (!user.cargo || !(ESTOQUE_MAINTENANCE_CARGOS as readonly string[]).includes(user.cargo)) {
    throw new Response("Apenas ADMIN, PASTOR ou SECRETARIO podem enviar itens para manutenção.", { status: 403 });
  }
}

/** Cargos que podem baixar patrimônio por perda — apenas ADMIN (RN-EST-05). */
export const BAIXA_PERDA_CARGOS = ["ADMIN"] as const;

/**
 * Lança Response(403) se o usuário não pode baixar patrimônio por perda.
 *
 * @description Apenas ADMIN (RN-EST-05).
 * @param {SessionUser} user - Usuário autenticado com `cargo`.
 * @throws {Response} 403 se cargo não é ADMIN.
 */
export function assertCanBaixarPerda(user: SessionUser): void {
  if (!user.cargo || !(BAIXA_PERDA_CARGOS as readonly string[]).includes(user.cargo)) {
    throw new Response("Apenas ADMIN pode baixar patrimônio por perda (RN-EST-05).", { status: 403 });
  }
}

/** Cargos que podem dar saída do estoque — apenas ADMIN e SECRETARIO. */
export const SAIDA_ESTOQUE_CARGOS = ["ADMIN", "SECRETARIO"] as const;

/**
 * Lança Response(403) se o usuário não pode dar saída do estoque.
 *
 * @description 2 perfis: ADMIN, SECRETARIO — restrição para prevenir desvios.
 * @param {SessionUser} user - Usuário autenticado com `cargo`.
 * @throws {Response} 403 se cargo não está em SAIDA_ESTOQUE_CARGOS.
 */
export function assertCanDarSaidaEstoque(user: SessionUser): void {
  if (!user.cargo || !(SAIDA_ESTOQUE_CARGOS as readonly string[]).includes(user.cargo)) {
    throw new Response("Apenas ADMIN e SECRETARIO podem dar saída do estoque.", { status: 403 });
  }
}

