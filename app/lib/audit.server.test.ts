/**
 * Teste de app/lib/audit.server.ts (S00-T06).
 *
 * Verifica que safeLog filtra campos sensíveis (email, senhaHash, etc.)
 * e mantém apenas os da allowlist (RAG `lgpd-igreja-conect` §2.5).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { safeLog, ALLOWED_FIELDS } from "./audit.server";

describe("audit.server — safeLog", () => {
  let logSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => { logSpy = vi.spyOn(console, "log").mockImplementation(() => {}); });
  afterEach(() => { logSpy.mockRestore(); });

  it("ALLOWED_FIELDS contém os campos seguros esperados", () => {
    expect(ALLOWED_FIELDS.has("userId")).toBe(true);
    expect(ALLOWED_FIELDS.has("action")).toBe(true);
    expect(ALLOWED_FIELDS.has("resource")).toBe(true);
    expect(ALLOWED_FIELDS.has("result")).toBe(true);
    expect(ALLOWED_FIELDS.has("timestamp")).toBe(true);
    // "ip" saiu da allowlist de propósito: o IP bruto é dado pessoal e a
    // GUIDELINES §7 exige que só o hash seja gravado. A asserção anterior
    // exigia `has("ip") === true` e sustentava o vazamento.
    expect(ALLOWED_FIELDS.has("ipHash")).toBe(true);
  });

  it("ALLOWED_FIELDS NÃO contém campos sensíveis", () => {
    expect(ALLOWED_FIELDS.has("email")).toBe(false);
    expect(ALLOWED_FIELDS.has("senhaHash")).toBe(false);
    expect(ALLOWED_FIELDS.has("password")).toBe(false);
    expect(ALLOWED_FIELDS.has("telefone")).toBe(false);
    expect(ALLOWED_FIELDS.has("valorCentavos")).toBe(false);
  });

  it("imprime apenas os campos permitidos via console.log", () => {
    safeLog({ userId: "u1", action: "login", email: "x@x.com", senhaHash: "hash" });
    expect(logSpy).toHaveBeenCalledTimes(1);
    const arg = logSpy.mock.calls[0][0] as string;
    const parsed = JSON.parse(arg);
    expect(parsed.audit.userId).toBe("u1");
    expect(parsed.audit.action).toBe("login");
    expect(parsed.audit.email).toBeUndefined();
    expect(parsed.audit.senhaHash).toBeUndefined();
  });

  it("não imprime nada se o evento é vazio", () => {
    safeLog({});
    expect(logSpy).toHaveBeenCalledTimes(1);
    const arg = logSpy.mock.calls[0][0] as string;
    const parsed = JSON.parse(arg);
    expect(parsed.audit).toEqual({});
  });
});

describe("audit.server — IP nunca em claro (LGPD)", () => {
  it("safeLog não imprime o campo ip", () => {
    // `ALLOWED_FIELDS` continha "ip", então o IP bruto ia para o console em
    // texto puro, contra a GUIDELINES §7. O comentário de
    // `rate-limit.server.ts:43` afirmava que "raw IP nunca toca o log", o que
    // era falso justamente por causa dessa allowlist.
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    safeLog({
      userId: "u1",
      action: "login",
      result: "ok",
      timestamp: 1,
      ip: "203.0.113.7",
    });
    const saida = spy.mock.calls.map((c) => String(c[0])).join("\n");
    spy.mockRestore();

    expect(saida).not.toContain("203.0.113.7");
    expect(saida).toContain("login");
  });

  it("safeLog permite ipHash, que é o substituto correlacionável", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    safeLog({ action: "login", ipHash: "abc123" });
    const saida = spy.mock.calls.map((c) => String(c[0])).join("\n");
    spy.mockRestore();

    expect(saida).toContain("abc123");
  });

  it("ip não está na allowlist e ipHash está", () => {
    expect(ALLOWED_FIELDS.has("ip")).toBe(false);
    expect(ALLOWED_FIELDS.has("ipHash")).toBe(true);
  });
});
