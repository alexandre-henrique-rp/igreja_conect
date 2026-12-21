/**
 * Tipos compartilhados do domínio de sessão (LGPD §2.4).
 *
 * **Por que este arquivo existe separado de `session.server.ts`:** o tipo
 * `SessionUser` é referenciado em arquivos de rota que exportam `createContext`
 * e outros helpers type-safe (ex.: `app/routes/app/_middleware.tsx`). Esses
 * exports vazam para o client bundle, e o React Router bloqueia a build
 * quando um arquivo `*.server.ts` é importado por código que vai pro cliente.
 *
 * Manter tipos puros (sem implementação, sem imports server-only) em
 * `*.types.ts` garante tree-shaking correto e type-safety compartilhada.
 *
 * @see https://reactrouter.com/explanation/code-splitting#removal-of-server-code
 */

/**
 * Subset de `Membro` que vai para a sessão — nunca inclui `senhaHash`,
 * `email`, `telefone` ou qualquer PII sensível (LGPD art. 6, III — necessidade).
 *
 * **Por que `isDiscipulador` e `ministeriosLiderados` estão aqui.** As duas
 * decisões de escopo de membros dependem deles, e a sessão é o único lugar onde
 * cabem: `escopoDeMembros` é síncrono e é consultado em todo listar/buscar, e
 * ir ao banco a cada chamada só para descobrir o que o usuário lidera sairia
 * caro. Entram como obrigatórios de propósito — se fossem opcionais, esquecer
 * de preenchê-los daria `undefined`, que o filtro leria como "não lidera nada"
 * e devolveria uma lista vazia sem ninguém perceber.
 *
 * `isDiscipulador` é uma **capacidade, não um cargo**: `DISCIPULADOR` nunca
 * existiu no enum `Cargo` do schema, embora a matriz de RBAC o liste. Um ADMIN
 * pode discipular pessoas sem por isso ter o acesso restringido.
 *
 * `ministeriosLiderados` é lista porque `MinisterioMembro.lider` é por vínculo:
 * a mesma pessoa lidera N ministérios. A matriz falava em `ministerioLideranca`
 * no singular, o que não corresponde ao schema.
 */
export type SessionUser = {
  id: string;
  nome: string;
  cargo: string | null;
  isDiscipulador: boolean;
  ministeriosLiderados: string[];
};
