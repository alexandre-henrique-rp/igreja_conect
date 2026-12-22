/**
 * Segredos da aplicação — leitura única, sem valor padrão.
 *
 * Cada função criptográfica tem a própria chave:
 *
 * | Variável                 | Protege                                         |
 * |--------------------------|-------------------------------------------------|
 * | `SESSION_SECRET`         | assinatura do cookie `__session`                |
 * | `STORAGE_SIGNING_SECRET` | URLs assinadas do storage local (`/api/files`)  |
 * | `IP_HASH_SECRET`         | HMAC dos IPs gravados na auditoria (LGPD)       |
 *
 * **Por que separadas (F-09).** Antes as três usavam `SESSION_SECRET`, e esse
 * valor está publicado no GitHub em `.env.development`. Vazar uma chave não pode
 * derrubar as outras proteções junto.
 *
 * **Por que sem fallback (F-13).** Havia três textos fixos no código usados
 * quando a variável faltava (fora de produção). Qualquer ambiente sem a
 * variável — homologação com `NODE_ENV` diferente de `production`, por
 * exemplo — assinava com um texto público. `secrets.server.test.ts` garante
 * que eles não voltam.
 * Agora a ausência é erro em todo ambiente; os testes definem valores próprios
 * em `tests/setup.ts`.
 */
export const NOMES_SEGREDOS = [
  "SESSION_SECRET",
  "STORAGE_SIGNING_SECRET",
  "IP_HASH_SECRET",
] as const;

export type NomeSegredo = (typeof NOMES_SEGREDOS)[number];

const TAMANHO_MINIMO = 32;

/**
 * Lê um segredo do ambiente.
 *
 * @throws {Error} se a variável estiver ausente ou tiver menos de 32 caracteres.
 *   A mensagem cita o nome da variável, nunca o valor.
 */
export function obterSegredo(nome: NomeSegredo): string {
  const valor = process.env[nome];
  if (!valor) {
    throw new Error(
      `${nome} não configurado. Gere com: openssl rand -base64 48`,
    );
  }
  if (valor.length < TAMANHO_MINIMO) {
    throw new Error(`${nome} deve ter pelo menos ${TAMANHO_MINIMO} caracteres.`);
  }
  return valor;
}

/**
 * Valida todos os segredos de uma vez (boot).
 *
 * Além de presença e tamanho, exige que sejam **diferentes entre si**: separar
 * as chaves não protege nada se alguém copiar o mesmo valor nas três.
 */
export function validarSegredos(): void {
  const valores = NOMES_SEGREDOS.map((n) => obterSegredo(n));
  if (new Set(valores).size !== valores.length) {
    throw new Error(
      `${NOMES_SEGREDOS.join(", ")} devem ter valores diferentes entre si.`,
    );
  }
}
