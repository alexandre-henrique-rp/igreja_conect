import { createHmac } from "node:crypto";
import { prisma } from "~/db/prisma.server";

/**
 * Logger seguro de auditoria (S00-T06).
 *
 * Aplica allowlist antes de imprimir no console (RAG `lgpd-igreja-conect` §2.5).
 * Proibido logar: email, telefone, senhaHash, valorCentavos, endereço.
 *
 * @example
 *   safeLog({ userId: membro.id, action: "login_attempt", result: "ok" });
 *   // console.log: {"audit":{"userId":"abc","action":"login_attempt","result":"ok"}}
 */
export const ALLOWED_FIELDS = new Set([
  "userId",
  "action",
  "resource",
  "result",
  "timestamp",
  // `ip` NÃO entra aqui: o IP bruto é dado pessoal (LGPD) e a GUIDELINES §7
  // exige que só o hash seja gravado. Enquanto "ip" esteve na allowlist, o
  // endereço ia para o console em texto puro, apesar de `rate-limit.server.ts`
  // afirmar no comentário que "raw IP nunca toca o log".
  "ipHash",
]);

/**
 * Filtra evento para apenas campos da allowlist e imprime como JSON.
 *
 * Mantido para compatibilidade — apenas console.log.
 * Para persistir no banco, use `logAction`.
 *
 * @param {Record<string, unknown>} event - Evento bruto de auditoria.
 * @example
 *   safeLog({ userId: "u1", email: "leaked@x.com", action: "view" });
 *   // → console.log: {"audit":{"userId":"u1","action":"view"}}
 */
export function safeLog(event: Record<string, unknown>): void {
  const filtered = Object.fromEntries(
    Object.entries(event).filter(([k]) => ALLOWED_FIELDS.has(k))
  );
  console.log(JSON.stringify({ audit: filtered }));
}

/**
 * Deriva o segredo usado no HMAC do IP.
 *
 * Reaproveita `SESSION_SECRET` com um rótulo de separação de domínio, para que
 * o mesmo segredo em dois usos não produza valores intercambiáveis.
 */
function segredoDoIp(): string {
  const base = process.env.SESSION_SECRET;
  if (!base) {
    // Em produção a ausência é erro de configuração; `session.server.ts` já
    // valida isso no boot. Aqui o fallback evita derrubar o log de auditoria
    // em ambiente de teste.
    return "ip-hash-sem-segredo-apenas-testes";
  }
  return `${base}:ip-hash`;
}

/**
 * Hasheia um IP para conformidade LGPD (art. 46).
 *
 * Usa **HMAC-SHA256 com segredo**, não SHA-256 puro. IPv4 tem apenas 2³²
 * endereços possíveis: um SHA-256 sem chave é revertido por força bruta em
 * minutos, o que torna o "hash" um pseudônimo frágil — e, para a LGPD, dado
 * reidentificável continua sendo dado pessoal. Com HMAC, reverter exige também
 * o segredo.
 *
 * Retorna `null` se o IP for "unknown" ou vazio.
 *
 * **Compatibilidade:** valores gravados antes desta mudança foram produzidos com
 * SHA-256 puro e não são comparáveis com os novos. Nenhum código compara
 * `ipHash` entre registros, então o impacto é só de correlação histórica.
 */
function hashIP(ip: string | undefined | null): string | null {
  if (!ip || ip === "unknown") return null;
  return createHmac("sha256", segredoDoIp()).update(ip).digest("hex");
}

/**
 * Persiste um evento de auditoria no banco (tabela `audit_log`).
 *
 * O IP é hasheado com SHA-256 antes de ser armazenado (LGPD art. 46).
 * Também imprime no console via `safeLog` para compatibilidade.
 *
 * @param event - Dados do evento de auditoria.
 * @param event.membroId - UUID do membro alvo da ação (ex: membro sendo editado).
 * @param event.event - Nome do evento (ex: "login", "membro.create").
 * @param event.actorId - UUID de quem executou a ação.
 * @param event.actorRole - Cargo de quem executou.
 * @param event.details - String JSON com contexto adicional.
 * @param event.ip - IP bruto do request (será hasheado).
 * @param event.userAgent - User-Agent do request.
 */
export async function logAction(event: {
  membroId?: string | null;
  event: string;
  actorId?: string | null;
  actorRole?: string | null;
  details?: string | null;
  ip?: string | null;
  userAgent?: string | null;
}): Promise<void> {
  const ipHash = hashIP(event.ip);

  // Console log para compatibilidade (allowlist filtrada)
  safeLog({
    userId: event.actorId,
    action: event.event,
    // Passa o hash, não o IP bruto. O bruto seria filtrado pela allowlist de
    // qualquer forma, mas enviá-lo mantinha o dado pessoal circulando sem
    // necessidade — e bastava alguém reintroduzir "ip" na allowlist para o
    // vazamento voltar.
    ipHash,
    timestamp: Date.now(),
  });

  // Persiste no banco (best-effort — não bloqueia a request se falhar)
  await prisma.auditLog
    .create({
      data: {
        membroId: event.membroId ?? null,
        event: event.event,
        actorId: event.actorId ?? null,
        actorRole: event.actorRole ?? null,
        details: event.details ?? null,
        ipHash,
        userAgent: event.userAgent ?? null,
      },
    })
    .catch((err) => {
      console.error("audit.server: falha ao persistir log", err);
    });
}

/**
 * Retorna os N logs de auditoria mais recentes de um membro.
 *
 * @param membroId - UUID do membro.
 * @param limit - Quantidade máxima (default 20).
 * @returns Array de logs ordenados do mais recente ao mais antigo.
 */
export async function getAuditLogsByMembro(
  membroId: string,
  limit = 20
): Promise<
  Array<{
    id: string;
    event: string;
    actorId: string | null;
    actorRole: string | null;
    details: string | null;
    ipHash: string | null;
    createdAt: Date;
  }>
> {
  return prisma.auditLog.findMany({
    where: { membroId },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      event: true,
      actorId: true,
      actorRole: true,
      details: true,
      ipHash: true,
      createdAt: true,
    },
  });
}
