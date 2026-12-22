/**
 * Segredos da aplicação (Fase 18 — F-09 e F-13 do relatório de segurança).
 *
 * Um único `SESSION_SECRET` assinava o cookie de sessão, as URLs do storage
 * local e o HMAC dos IPs da auditoria. Esse valor está publicado no GitHub em
 * `.env.development`. O cookie não é forjável só com ele (a sessão é um UUID no
 * banco), mas as outras duas proteções caíam: qualquer pessoa assinava URL de
 * arquivo com validade arbitrária e revertia o hash dos IPs.
 *
 * Agora cada uso tem a própria chave, e nenhuma tem valor padrão no código:
 * ausente ou curta, a aplicação recusa subir em vez de assinar com um texto
 * que está no repositório.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const NOMES = ["SESSION_SECRET", "STORAGE_SIGNING_SECRET", "IP_HASH_SECRET"] as const;
let original: Record<string, string | undefined>;

beforeEach(() => {
  original = Object.fromEntries(NOMES.map((n) => [n, process.env[n]]));
  vi.resetModules();
});

afterEach(() => {
  for (const n of NOMES) {
    if (original[n] === undefined) delete process.env[n];
    else process.env[n] = original[n];
  }
  vi.resetModules();
});

const FORTE_A = "a".repeat(40);
const FORTE_B = "b".repeat(40);

describe("obterSegredo", () => {
  it.each(NOMES)("%s ausente: lança, sem valor padrão", async (nome) => {
    delete process.env[nome];
    const { obterSegredo } = await import("./secrets.server");
    expect(() => obterSegredo(nome)).toThrow(nome);
  });

  it.each(NOMES)("%s com menos de 32 caracteres: lança", async (nome) => {
    process.env[nome] = "curto";
    const { obterSegredo } = await import("./secrets.server");
    expect(() => obterSegredo(nome)).toThrow(/32/);
  });

  it("devolve o valor configurado", async () => {
    process.env.IP_HASH_SECRET = FORTE_A;
    const { obterSegredo } = await import("./secrets.server");
    expect(obterSegredo("IP_HASH_SECRET")).toBe(FORTE_A);
  });

  it("recusa duas funções com o mesmo valor", async () => {
    // Separar as chaves só protege se elas forem de fato diferentes.
    process.env.SESSION_SECRET = FORTE_A;
    process.env.STORAGE_SIGNING_SECRET = FORTE_A;
    process.env.IP_HASH_SECRET = FORTE_B;
    const { validarSegredos } = await import("./secrets.server");
    expect(() => validarSegredos()).toThrow(/diferentes/);
  });
});

describe("cada uso tem a própria chave", () => {
  it("URL assinada do storage depende de STORAGE_SIGNING_SECRET, não de SESSION_SECRET", async () => {
    process.env.STORAGE_SIGNING_SECRET = FORTE_A;
    process.env.SESSION_SECRET = FORTE_B;
    const mod1 = await import("./storage/local-signed-url.server");
    const url = mod1.getLocalSignedPreviewUrl({ bucket: "b", key: "k", expiresIn: 60 });
    const params = new URL(url, "http://x").searchParams;

    // Trocar o SESSION_SECRET não invalida a URL...
    process.env.SESSION_SECRET = "c".repeat(40);
    vi.resetModules();
    const mod2 = await import("./storage/local-signed-url.server");
    expect(mod2.verifyLocalSignedUrl("b", "k", params)).toBe(true);

    // ...trocar a chave do storage, sim.
    process.env.STORAGE_SIGNING_SECRET = "d".repeat(40);
    vi.resetModules();
    const mod3 = await import("./storage/local-signed-url.server");
    expect(mod3.verifyLocalSignedUrl("b", "k", params)).toBe(false);
  });

  it("HMAC do IP depende de IP_HASH_SECRET, não de SESSION_SECRET", async () => {
    process.env.IP_HASH_SECRET = FORTE_A;
    process.env.SESSION_SECRET = FORTE_B;
    const a = (await import("./audit.server")).hashIP("203.0.113.5");

    process.env.SESSION_SECRET = "c".repeat(40);
    vi.resetModules();
    const b = (await import("./audit.server")).hashIP("203.0.113.5");
    expect(b).toBe(a);

    process.env.IP_HASH_SECRET = "d".repeat(40);
    vi.resetModules();
    const c = (await import("./audit.server")).hashIP("203.0.113.5");
    expect(c).not.toBe(a);
  });
});

describe("nenhum segredo literal no código", () => {
  function arquivos(dir: string): string[] {
    return readdirSync(dir).flatMap((n) => {
      const c = join(dir, n);
      if (statSync(c).isDirectory()) return arquivos(c);
      return /\.(ts|tsx)$/.test(n) && !n.includes(".test.") ? [c] : [];
    });
  }

  it("os fallbacks antigos não voltam", () => {
    const proibidos = [
      "dev-only-not-secret",
      "dev-insecure-secret-change-me",
      "ip-hash-sem-segredo-apenas-testes",
    ];
    const achados: string[] = [];
    for (const f of arquivos(join(__dirname, ".."))) {
      const texto = readFileSync(f, "utf8");
      for (const p of proibidos) if (texto.includes(p)) achados.push(`${f}: ${p}`);
    }
    expect(achados).toEqual([]);
  });
});
