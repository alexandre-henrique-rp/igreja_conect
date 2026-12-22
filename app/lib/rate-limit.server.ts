/**
 * Rate limit in-memory para o endpoint /login.
 *
 * **Limitação:** estado em memória. Não persiste após restart, não escala
 * para multi-instância. Para MVP (1 processo Node) é suficiente.
 *
 * **Semântica:** 3 falhas em 1h. Cada `result: "fail"` incrementa o
 * contador. Quando o contador atinge 3, a próxima chamada é bloqueada
 * até passar a janela de 1h.
 */
import { logAction } from "./audit.server";
import type { SessionUser } from "./session.types";

const WINDOW_MS = 60 * 60 * 1000; // 1 hora
const MAX_FAILS = 3;

/**
 * Teto por IP no login, maior que o por conta. Muita gente da igreja entra
 * pela mesma rede (mesmo IP público); com 3, três senhas erradas de pessoas
 * diferentes trancariam todo mundo. A proteção de cada conta é o balde por
 * e-mail, com 3; o por IP pega quem testa muitas contas de um mesmo lugar.
 */
export const LIMITE_FALHAS_POR_IP = 20;

// Whitelist conservadora: só caracteres válidos em IPv4 e IPv6 (incluindo
// notação `[::1]`). Tamanho máximo típico de um IP escrito é ≤ 45 chars.
const IP_VALIDATION_REGEX = /^[0-9a-fA-F.:[\]]+$/;
const IP_MAX_LEN = 64;
const EMAIL_MAX_LEN = 254;

/**
 * Formato das chaves de rate limit — **definido só aqui**.
 *
 * Na Fase 13 o login passou a montar `ip:<ip>` e `email:<email>` por conta
 * própria, enquanto `unblockIP` continuou esperando um IP puro. O painel do
 * ADMIN reenviava a chave com prefixo, a validação a recusava em silêncio e
 * ninguém era desbloqueado. Login, painel e desbloqueio agora usam estas
 * funções, e o formato não pode mais divergir.
 */
export function chaveDeIp(ip: string): string {
  return `ip:${ip}`;
}

/** Chave por e-mail, normalizado (sem espaços nas pontas, minúsculas). */
export function chaveDeEmail(email: string): string {
  return `email:${email.trim().toLowerCase()}`;
}

type ChaveDecodificada = { tipo: "ip" | "email"; valor: string };

/** Decodifica e valida uma chave; `null` se não estiver no formato. */
function decodificarChave(chave: unknown): ChaveDecodificada | null {
  if (typeof chave !== "string") return null;
  if (chave.startsWith("ip:")) {
    const valor = chave.slice(3);
    if (!valor || valor.length > IP_MAX_LEN || !IP_VALIDATION_REGEX.test(valor)) {
      return null;
    }
    return { tipo: "ip", valor };
  }
  if (chave.startsWith("email:")) {
    const valor = chave.slice(6);
    // Sem espaço nem controle: a chave vem de um campo de formulário.
    // eslint-disable-next-line no-control-regex
    if (!valor || valor.length > EMAIL_MAX_LEN || /[\s\u0000-\u001f\u007f]/.test(valor)) {
      return null;
    }
    return { tipo: "email", valor };
  }
  return null;
}

type Bucket = { count: number; firstAt: number; limite: number };
const buckets = new Map<string, Bucket>();

/** Limpa todos os buckets (testes). */
export function resetRateLimit(): void {
  buckets.clear();
}

/**
 * Remove o bucket de uma chave (desbloqueio manual via admin).
 *
 * Recebe a **chave completa** devolvida por `getBlockedIPs` (`ip:<ip>` ou
 * `email:<email>`). Chave fora do formato é ignorada — `buckets.delete` é
 * idempotente e aceitar lixo só polui o log.
 *
 * **Camada 3 (defense in depth):** se `user` for fornecido, exige ADMIN antes
 * de mutar o estado. A action já checa, mas qualquer chamada futura (teste,
 * CLI, outro service) também fica protegida.
 *
 * **Audit (LGPD art. 46):** com `user`, persiste `ratelimit.unblock`. Para
 * chave de IP, o IP vai para `logAction`, que grava só o HMAC. Para chave de
 * e-mail, o e-mail **não** é gravado: fica só o tipo.
 *
 * @param {string} chave - Chave completa, como em `getBlockedIPs()[n].chave`.
 * @param {SessionUser} [user] - Admin que executou (omitir só em teste).
 */
export function unblockIP(chave: string, user?: SessionUser): void {
  // Gate de role (camada 3)
  if (user && user.cargo !== "ADMIN") {
    throw new Response(
      "Apenas ADMIN pode desbloquear IPs.",
      { status: 403 }
    );
  }

  const decodificada = decodificarChave(chave);
  if (!decodificada) return;

  buckets.delete(chave);

  // Audit log (best-effort — não bloqueia a operação se falhar)
  if (user) {
    logAction({
      event: "ratelimit.unblock",
      actorId: user.id,
      actorRole: user.cargo,
      ip: decodificada.tipo === "ip" ? decodificada.valor : null,
      details: JSON.stringify({
        reason: "admin_manual_override",
        ...(decodificada.tipo === "email" ? { tipo: "email" } : {}),
      }),
    }).catch((err) => {
      console.error("rate-limit.server: falha ao logar unblockIP", err);
    });
  }
}

/**
 * Retorna lista de IPs bloqueados (para UI admin).
 */
export type Bloqueio = {
  /** Chave completa, para devolver a `unblockIP`. */
  chave: string;
  tipo: "ip" | "email";
  /** Valor legível, sem o prefixo interno, para exibir no painel. */
  rotulo: string;
  count: number;
  firstAt: number;
  retryAfter: number;
};

export function getBlockedIPs(): Bloqueio[] {
  const now = Date.now();
  const blocked: Bloqueio[] = [];

  for (const [chave, bucket] of buckets) {
    if (now - bucket.firstAt > WINDOW_MS) {
      buckets.delete(chave);
      continue;
    }
    if (bucket.count < bucket.limite) continue;
    const decodificada = decodificarChave(chave);
    if (!decodificada) continue;
    const retryAfter = Math.ceil((WINDOW_MS - (now - bucket.firstAt)) / 1000);
    blocked.push({
      chave,
      tipo: decodificada.tipo,
      rotulo: decodificada.valor,
      count: bucket.count,
      firstAt: bucket.firstAt,
      retryAfter: Math.max(1, retryAfter),
    });
  }

  return blocked;
}

/**
 * @description Verifica se a chave pode fazer mais uma tentativa.
 * @param {string} key - Identificador (IP).
 * @param {"success" | "fail"} [result] - Resultado da tentativa anterior.
 * @returns {{ allowed: boolean, retryAfter?: number }} `allowed: false`
 *   e `retryAfter` em segundos quando bloqueado.
 */
export function checkRateLimit(
  key: string,
  result?: "success" | "fail",
  limite: number = MAX_FAILS,
): { allowed: boolean; retryAfter?: number } {
  if (result === "success") {
    buckets.delete(key);
    return { allowed: true };
  }

  const now = Date.now();
  const existing = buckets.get(key);
  if (existing && now - existing.firstAt > WINDOW_MS) {
    buckets.delete(key);
  }

  const current = buckets.get(key) ?? { count: 0, firstAt: now, limite };

  if (current.count >= current.limite) {
    const retryAfter = Math.ceil((WINDOW_MS - (now - current.firstAt)) / 1000);
    return { allowed: false, retryAfter: Math.max(1, retryAfter) };
  }

  if (result === "fail") {
    current.count += 1;
    buckets.set(key, current);
  }

  return { allowed: true };
}
