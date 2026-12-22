/**
 * Borda HTTP: origem de mutações em resource routes (X3).
 *
 * O React Router não checa origem em resource routes; as quatro rotas
 * `/api/*` que alteram dados aceitavam POST de qualquer origem, e um
 * subdomínio irmão recebe o cookie `SameSite=Lax` da vítima.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let ambiente: { NODE_ENV?: string; BASE_URL?: string };

beforeEach(() => {
  ambiente = { NODE_ENV: process.env.NODE_ENV, BASE_URL: process.env.BASE_URL };
  process.env.NODE_ENV = "production";
  process.env.BASE_URL = "https://appalianca.esmirna.com.br";
  vi.resetModules();
});

afterEach(() => {
  process.env.NODE_ENV = ambiente.NODE_ENV;
  if (ambiente.BASE_URL === undefined) delete process.env.BASE_URL;
  else process.env.BASE_URL = ambiente.BASE_URL;
});

function post(origem: string | null, host = "appalianca.esmirna.com.br") {
  const headers: Record<string, string> = { host };
  if (origem) headers.origin = origem;
  return new Request(`https://${host}/api/uploads/x/delete`, { method: "POST", headers });
}

describe("origemPermitida", () => {
  it("aceita a própria origem", async () => {
    const { origemPermitida } = await import("./http.server");
    expect(origemPermitida(post("https://appalianca.esmirna.com.br"))).toBe(true);
  });

  it("recusa subdomínio irmão (mesmo site, outra origem)", async () => {
    const { origemPermitida } = await import("./http.server");
    expect(origemPermitida(post("https://blog.esmirna.com.br"))).toBe(false);
  });

  it("recusa outro site", async () => {
    const { origemPermitida } = await import("./http.server");
    expect(origemPermitida(post("https://evil.example"))).toBe(false);
  });

  it("recusa Origin malformado e 'null' (iframe sandbox, data:)", async () => {
    const { origemPermitida } = await import("./http.server");
    expect(origemPermitida(post("null"))).toBe(false);
    expect(origemPermitida(post("não é url"))).toBe(false);
  });

  it("sem Origin aceita (não é navegador, não carrega o cookie da vítima)", async () => {
    const { origemPermitida } = await import("./http.server");
    expect(origemPermitida(post(null))).toBe(true);
  });

  it("aceita o host do BASE_URL atrás de proxy que reescreve o Host", async () => {
    const { origemPermitida } = await import("./http.server");
    expect(origemPermitida(post("https://appalianca.esmirna.com.br", "127.0.0.1:3000"))).toBe(true);
  });
});

describe("rotas /api que alteram dados usam a checagem", () => {
  it.each([
    "./../routes/api/uploads",
    "./../routes/api/uploads.$id.delete",
    "./../routes/api/membros.$id.avatar",
    "./../routes/api/lancamentos.$id.anexo",
  ])("%s responde 403 para outra origem antes de qualquer coisa", async (rota) => {
    const mod = await import(rota);
    const res = await mod.action({
      request: post("https://blog.esmirna.com.br"),
      params: { id: "qualquer" },
      context: {},
    });
    const status = res instanceof Response ? res.status : res.init?.status;
    expect(status).toBe(403);
  });
});

describe("lerFormularioLimitado", () => {
  it("lê formulário dentro do limite", async () => {
    const { lerFormularioLimitado } = await import("./http.server");
    const fd = await lerFormularioLimitado(
      new Request("http://x/", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: "email=a%40b.com&senha=x",
      }),
      1024,
    );
    expect(fd.get("email")).toBe("a@b.com");
  });
});
