/**
 * Cabeçalhos de segurança HTTP (Fase 23 — X1 da auditoria).
 *
 * Antes não havia nenhum: sem CSP, sem `frame-ancestors`/X-Frame-Options,
 * sem HSTS, Referrer-Policy nem Permissions-Policy. `/login` podia ser
 * emoldurado para phishing e ações autenticadas sofriam clickjacking.
 */
import { describe, expect, it } from "vitest";
import {
  cabecalhosFixos,
  cabecalhoCsp,
  gerarNonce,
  montarCsp,
  origensDoStorage,
} from "../../seguranca-http.ts";

function diretivas(csp: string): Map<string, string[]> {
  return new Map(
    csp
      .split(";")
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => {
        const [nome, ...valores] = d.split(/\s+/);
        return [nome!, valores];
      }),
  );
}

describe("gerarNonce", () => {
  it("é aleatório, base64 e com pelo menos 128 bits", () => {
    const a = gerarNonce();
    const b = gerarNonce();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(Buffer.from(a, "base64").length).toBeGreaterThanOrEqual(16);
  });
});

describe("montarCsp", () => {
  const csp = diretivas(montarCsp({ nonce: "abc123", storage: [] }));

  it("script só do próprio site e com o nonce da requisição; nada de unsafe-inline/eval", () => {
    const script = csp.get("script-src")!;
    expect(script).toContain("'self'");
    expect(script).toContain("'nonce-abc123'");
    expect(script.join(" ")).not.toMatch(/unsafe-inline|unsafe-eval|\*/);
  });

  it("não pode ser emoldurado, nem ter base ou plugin trocados", () => {
    expect(csp.get("frame-ancestors")).toEqual(["'none'"]);
    expect(csp.get("object-src")).toEqual(["'none'"]);
    expect(csp.get("base-uri")).toEqual(["'self'"]);
    expect(csp.get("form-action")).toEqual(["'self'"]);
  });

  it("libera as fontes do Google usadas em root.tsx e a consulta de CEP", () => {
    expect(csp.get("style-src")).toContain("https://fonts.googleapis.com");
    expect(csp.get("font-src")).toContain("https://fonts.gstatic.com");
    expect(csp.get("connect-src")).toContain("https://brasilapi.com.br");
  });

  it("imagens aceitam data:, blob: (pré-visualização do upload) e o storage", () => {
    const c = diretivas(montarCsp({ nonce: "n", storage: ["https://s3.igreja.org"] }));
    expect(c.get("img-src")).toEqual(expect.arrayContaining(["'self'", "data:", "blob:", "https://s3.igreja.org"]));
    expect(c.get("media-src")).toContain("https://s3.igreja.org");
  });

  it("não usa upgrade-insecure-requests (quebraria o build de produção em http local)", () => {
    expect(csp.has("upgrade-insecure-requests")).toBe(false);
  });
});

describe("cabecalhoCsp", () => {
  it("aplica em produção e só reporta em desenvolvimento (o HMR do Vite usa script inline)", () => {
    expect(cabecalhoCsp(true)).toBe("Content-Security-Policy");
    expect(cabecalhoCsp(false)).toBe("Content-Security-Policy-Report-Only");
  });
});

describe("origensDoStorage", () => {
  it("storage local não acrescenta origem", () => {
    expect(origensDoStorage({ provider: "local", endpoint: "http://localhost:3900" })).toEqual([]);
  });

  it("Garage/MinIO (path-style) usa a origem do endpoint, sem caminho", () => {
    expect(origensDoStorage({ provider: "garage", endpoint: "https://s3.igreja.org:3900/x" })).toEqual([
      "https://s3.igreja.org:3900",
    ]);
  });

  it("AWS/R2 (virtual-host) inclui os subdomínios de bucket", () => {
    expect(origensDoStorage({ provider: "aws", endpoint: "https://s3.sa-east-1.amazonaws.com" })).toEqual([
      "https://s3.sa-east-1.amazonaws.com",
      "https://*.s3.sa-east-1.amazonaws.com",
    ]);
  });

  it("endpoint inválido ou com caractere de diretiva não entra na política", () => {
    expect(origensDoStorage({ provider: "garage", endpoint: "não é url" })).toEqual([]);
    expect(origensDoStorage({ provider: "garage", endpoint: "javascript:alert(1)" })).toEqual([]);
  });
});

describe("cabecalhosFixos", () => {
  it("vale para toda resposta: nosniff, sem moldura, referrer e permissões mínimos", () => {
    const h = cabecalhosFixos({ producao: false });
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["Permissions-Policy"]).toMatch(/camera=\(\)/);
    expect(h["Permissions-Policy"]).toMatch(/geolocation=\(\)/);
    expect(h["Strict-Transport-Security"]).toBeUndefined();
  });

  it("HSTS só em produção", () => {
    expect(cabecalhosFixos({ producao: true })["Strict-Transport-Security"]).toMatch(/^max-age=\d{7,}/);
  });
});
