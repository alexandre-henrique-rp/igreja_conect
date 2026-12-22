/**
 * Teste de app/routes/public/login.tsx (S01-T03).
 *
 * Cobre o action de login integrado: validação Zod, verifyCredentials,
 * createSession, set-cookie, redirect.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../../tests/helpers/db";
import { hashPassword } from "~/lib/auth.server";
import type { UNSAFE_DataWithResponseInit } from "react-router";

let cleanup: () => Promise<void>;
let action: typeof import("./login").action;
let loader: typeof import("./login").loader;
let resetRateLimit: () => void;

beforeAll(async () => {
  cleanup = await setupTestDb("login");
  await prismaTest.membro.create({
    data: {
      nome: "Admin Test",
      email: "admin-test@igreja.local",
      tipo: "MEMBRO_ATIVO",
      cargo: "ADMIN",
      senhaHash: await hashPassword("senha-correta-123"),
    },
  });
  vi.resetModules();
  const rlMod = await import("~/lib/rate-limit.server");
  resetRateLimit = rlMod.resetRateLimit;
  const mod = await import("./login");
  action = mod.action;
  loader = mod.loader;
});

afterAll(async () => { await cleanup(); });
beforeEach(async () => { await prismaTest.session.deleteMany(); });
afterEach(() => { resetRateLimit(); });

function makeFormRequest(formData: Record<string, string>, url = "http://localhost/login"): Request {
  const body = new URLSearchParams(formData);
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
}

/**
 * Extrai status e data de um retorno de action. Pode ser:
 * - `DataWithResponseInit` (de `data(...)`)
 * - `Response` (de `redirect(...)` ou `throw redirect(...)`)
 */
function unwrap(res: unknown): { status: number; data: unknown; headers: Headers } {
  // Resposta de redirect do RR7
  if (res instanceof Response) {
    return { status: res.status, data: undefined, headers: res.headers };
  }
  // DataWithResponseInit (de `data(...)`)
  const d = res as UNSAFE_DataWithResponseInit<unknown>;
  return { status: d.init?.status ?? 200, data: d.data, headers: new Headers(d.init?.headers) };
}

describe("login — loader", () => {
  it("GET sem cookie: retorna null (não autenticado)", async () => {
    const res = await loader({
      request: new Request("http://localhost/login"),
    } as Parameters<typeof loader>[0]);
    expect(res).toBeNull();
  });
});

describe("login — action", () => {
  it("senha errada → retorna 401 com formError unificado", async () => {
    const res = await action({
      request: makeFormRequest({
        email: "admin-test@igreja.local",
        senha: "senha-errada-999",
      }),
    } as Parameters<typeof action>[0]);
    const { status, data } = unwrap(res);
    expect(status).toBe(401);
    expect((data as { formError?: string }).formError).toBe("E-mail ou senha incorretos.");
  });

  it("email inexistente → 401 com mesma mensagem (anti-enumeração)", async () => {
    const res = await action({
      request: makeFormRequest({
        email: "nao-existe@igreja.local",
        senha: "qualquer-senha",
      }),
    } as Parameters<typeof action>[0]);
    const { status, data } = unwrap(res);
    expect(status).toBe(401);
    expect((data as { formError?: string }).formError).toBe("E-mail ou senha incorretos.");
  });

  it("email malformado → 422 com fieldErrors no campo email", async () => {
    const res = await action({
      request: makeFormRequest({
        email: "nao-eh-email",
        senha: "qualquer",
      }),
    } as Parameters<typeof action>[0]);
    const { status, data } = unwrap(res);
    expect(status).toBe(422);
    expect((data as { fieldErrors?: Record<string, string> }).fieldErrors?.email).toBeDefined();
  });

  it("senha vazia → 422 com fieldErrors no campo senha", async () => {
    const res = await action({
      request: makeFormRequest({
        email: "admin-test@igreja.local",
        senha: "",
      }),
    } as Parameters<typeof action>[0]);
    const { status, data } = unwrap(res);
    expect(status).toBe(422);
    expect((data as { fieldErrors?: Record<string, string> }).fieldErrors?.senha).toBeDefined();
  });

  it("credenciais válidas → 302 redirect para /app + Set-Cookie", async () => {
    const res = await action({
      request: makeFormRequest({
        email: "admin-test@igreja.local",
        senha: "senha-correta-123",
      }),
    } as Parameters<typeof action>[0]);
    // redirect() retorna Response 302
    const { status, headers } = unwrap(res);
    expect(status).toBe(302);
    expect(headers.get("Location")).toBe("/app");
    const setCookie = headers.get("Set-Cookie");
    expect(setCookie).toContain("__session=");
    expect(setCookie).toContain("HttpOnly");
  });

  it("?next=/app/membros redireciona para lá após login", async () => {
    const res = await action({
      request: makeFormRequest(
        {
          email: "admin-test@igreja.local",
          senha: "senha-correta-123",
        },
        "http://localhost/login?next=%2Fapp%2Fmembros"
      ),
    } as Parameters<typeof action>[0]);
    const { status, headers } = unwrap(res);
    expect(status).toBe(302);
    expect(headers.get("Location")).toBe("/app/membros");
  });

  it("?next=//evil.com é bloqueado (open-redirect), redireciona para /app", async () => {
    const res = await action({
      request: makeFormRequest(
        {
          email: "admin-test@igreja.local",
          senha: "senha-correta-123",
        },
        "http://localhost/login?next=%2F%2Fevil.com"
      ),
    } as Parameters<typeof action>[0]);
    const { status, headers } = unwrap(res);
    expect(status).toBe(302);
    expect(headers.get("Location")).toBe("/app");
  });

});

/**
 * Rate limit do /login (Fase 13).
 *
 * Até aqui a rota real não tinha nenhum: o único `checkRateLimit` do projeto
 * estava em `app/api/auth/login.ts`, que nunca foi registrado em `app/routes.ts`
 * e portanto nunca executou. A tela de admin que lista IPs bloqueados
 * (`membros.$id.tsx`) lia buckets que ninguém preenchia. Aquele endpoint foi
 * removido; este teste é o que guarda o limite agora.
 */
function makeLoginRequest(
  fields: Record<string, string>,
  headers: Record<string, string> = {},
): Request {
  return new Request("http://localhost/login", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      ...headers,
    },
    body: new URLSearchParams(fields).toString(),
  });
}

async function tentar(
  fields: Record<string, string>,
  headers: Record<string, string> = {},
) {
  const res = await action({
    request: makeLoginRequest(fields, headers),
  } as Parameters<typeof action>[0]);
  return unwrap(res);
}

/**
 * Open redirect pós-login (Fase 18).
 *
 * `safeNext` recusava `//evil.com`, mas o parser de URL do navegador (WHATWG)
 * trata `\` como `/` em http(s) e descarta tab e quebra de linha. Por isso
 * `/\evil.com` e `/\t/evil.com` passavam pela checagem de texto e viravam
 * `//evil.com` no navegador: depois do login, a vítima ia parar no site do
 * atacante. Serve para phishing do tipo "sua sessão expirou, entre de novo".
 */
describe("login — next só aceita caminho interno", () => {
  async function destinoDepoisDoLogin(next: string): Promise<string | null> {
    const res = await action({
      request: makeFormRequest(
        { email: "admin-test@igreja.local", senha: "senha-correta-123" },
        `http://localhost/login?next=${encodeURIComponent(next)}`,
      ),
    } as Parameters<typeof action>[0]);
    return unwrap(res).headers.get("Location");
  }

  it.each([
    ["/\\evil.com"],
    ["/\\/evil.com"],
    ["\\\\evil.com"],
    ["/\t/evil.com"],
    ["/ /evil.com"],
    ["https://evil.com/app"],
    ["javascript:alert(1)"],
    ["//evil.com"],
  ])("recusa %j e manda para /app", async (next) => {
    const location = await destinoDepoisDoLogin(next);
    expect(location).toBe("/app");
    // O que importa é onde o navegador vai parar, não o texto do header.
    expect(new URL(location!, "https://igreja.app").origin).toBe(
      "https://igreja.app",
    );
  });

  it.each([
    ["/app/membros", "/app/membros"],
    ["/app/membros?page=2&tipo=VISITANTE", "/app/membros?page=2&tipo=VISITANTE"],
    ["/app/financeiro#extrato", "/app/financeiro#extrato"],
  ])("preserva caminho interno %j", async (next, esperado) => {
    expect(await destinoDepoisDoLogin(next)).toBe(esperado);
  });
});

/**
 * X2. `/login` é público e fazia `request.formData()` sem limite antes de
 * qualquer checagem: o corpo inteiro ia para a memória do único processo Node.
 * Poucas requisições com corpo grande derrubavam o servidor.
 */
describe("login — limite de corpo", () => {
  function corpoEmPedacos(bytes: number): ReadableStream<Uint8Array> {
    // Sem Content-Length, como um envio "chunked": o limite tem de valer na
    // leitura, não só no header.
    let enviados = 0;
    const pedaco = new TextEncoder().encode("a".repeat(1024));
    return new ReadableStream({
      pull(controller) {
        if (enviados >= bytes) return controller.close();
        controller.enqueue(pedaco);
        enviados += pedaco.length;
      },
    });
  }

  it("corpo acima do limite com Content-Length: 413 sem ler", async () => {
    const req = new Request("http://localhost/login", {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        "content-length": String(10 * 1024 * 1024),
      },
      body: "email=a%40b.com&senha=x",
    });
    const { status } = unwrap(await action({ request: req } as Parameters<typeof action>[0]));
    expect(status).toBe(413);
  });

  it("corpo acima do limite sem Content-Length: 413", async () => {
    const req = new Request("http://localhost/login", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: corpoEmPedacos(64 * 1024),
      // @ts-expect-error — `duplex` é exigido pelo undici para corpo em stream.
      duplex: "half",
    });
    const { status } = unwrap(await action({ request: req } as Parameters<typeof action>[0]));
    expect(status).toBe(413);
  });

  it("login normal continua funcionando", async () => {
    const { status } = unwrap(
      await action({
        request: makeFormRequest({ email: "admin-test@igreja.local", senha: "senha-correta-123" }),
      } as Parameters<typeof action>[0]),
    );
    expect(status).toBe(302);
  });
});

/**
 * X2, segunda parte. Cada POST já bloqueado gravava uma linha em `AuditLog`:
 * um anônimo insistindo enchia o banco sem limite. O bloqueio segue no log
 * do console; o banco registra as falhas que levaram ao bloqueio.
 */
describe("login — tentativa bloqueada não grava no banco", () => {
  it("POSTs depois do bloqueio não criam linhas de auditoria", async () => {
    const headers = { "content-type": "application/x-www-form-urlencoded", "x-forwarded-for": "10.9.9.9" };
    const tentar = () =>
      action({
        request: new Request("http://localhost/login", {
          method: "POST",
          headers,
          body: new URLSearchParams({ email: "x@x.com", senha: "errada" }).toString(),
        }),
      } as Parameters<typeof action>[0]);
    for (let i = 0; i < 3; i++) await tentar();
    const antes = await prismaTest.auditLog.count();
    for (let i = 0; i < 10; i++) expect(unwrap(await tentar()).status).toBe(429);
    expect(await prismaTest.auditLog.count()).toBe(antes);
  });
});

describe("login — rate limit por IP", () => {
  const IP = { "x-forwarded-for": "10.0.0.99" };
  const ERRADA = { email: "admin-test@igreja.local", senha: "errada-999" };
  const CERTA = { email: "admin-test@igreja.local", senha: "senha-correta-123" };

  it("bloqueia a 4ª tentativa do mesmo IP com 429 e Retry-After", async () => {
    for (let i = 0; i < 3; i++) {
      expect((await tentar(ERRADA, IP)).status).toBe(401);
    }

    const bloqueado = await tentar(ERRADA, IP);
    expect(bloqueado.status).toBe(429);
    const retryAfter = Number(bloqueado.headers.get("Retry-After"));
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(3600);
  });

  it("o bloqueio vale mesmo com a senha correta (senão não barra nada)", async () => {
    for (let i = 0; i < 3; i++) await tentar(ERRADA, IP);
    expect((await tentar(CERTA, IP)).status).toBe(429);
  });

  it("não devolve 429 antes de estourar o limite", async () => {
    expect((await tentar(ERRADA, IP)).status).toBe(401);
    expect((await tentar(ERRADA, IP)).status).toBe(401);
    expect((await tentar(CERTA, IP)).status).toBe(302);
  });

  it("bloqueio da conta vale de qualquer IP; outra conta segue livre", async () => {
    // Antes o balde era só por IP: trocar de IP destravava a mesma conta.
    for (let i = 0; i < 3; i++) await tentar(ERRADA, IP);
    expect((await tentar(ERRADA, { "x-forwarded-for": "10.0.0.100" })).status).toBe(429);
    expect(
      (await tentar({ email: "outra@igreja.local", senha: "x" }, { "x-forwarded-for": "10.0.0.100" })).status,
    ).toBe(401);
  });

  it("login bem-sucedido zera o contador do IP", async () => {
    await tentar(ERRADA, IP);
    await tentar(ERRADA, IP);
    expect((await tentar(CERTA, IP)).status).toBe(302);
    // Se o sucesso não zerasse, a próxima falha seria a 3ª e a seguinte, 429.
    expect((await tentar(ERRADA, IP)).status).toBe(401);
    expect((await tentar(ERRADA, IP)).status).toBe(401);
  });

  it("payload inválido também conta como tentativa", async () => {
    for (let i = 0; i < 3; i++) {
      expect((await tentar({ email: "nao-eh-email", senha: "x" }, IP)).status).toBe(422);
    }
    expect((await tentar({ email: "nao-eh-email", senha: "x" }, IP)).status).toBe(429);
  });

  /**
   * S5. O sucesso zerava o balde do IP inteiro: alternar duas senhas erradas
   * contra a vítima com um login válido na própria conta testava senhas sem
   * limite. Agora o sucesso zera só a conta que entrou.
   */
  it("login válido em outra conta não destrava a conta atacada", async () => {
    await prismaTest.membro.create({
      data: {
        nome: "Atacante",
        email: "atacante@igreja.local",
        tipo: "MEMBRO_ATIVO",
        cargo: "SECRETARIO",
        senhaHash: await hashPassword("senha-do-atacante-1"),
      },
    });
    const DO_ATACANTE = { email: "atacante@igreja.local", senha: "senha-do-atacante-1" };
    await tentar(ERRADA, IP);
    await tentar(ERRADA, IP);
    expect((await tentar(DO_ATACANTE, IP)).status).toBe(302);
    await tentar(ERRADA, IP);
    expect((await tentar(ERRADA, IP)).status).toBe(429);
  });

  it("rotacionar o primeiro valor do X-Forwarded-For não dá balde novo", async () => {
    // O proxy escreve o IP real no fim; o começo é texto do cliente.
    for (let i = 0; i < 25; i++) {
      await tentar(
        { email: `vitima${i}@igreja.local`, senha: "x" },
        { "x-forwarded-for": `1.2.3.${i}, 203.0.113.50` },
      );
    }
    const r = await tentar(
      { email: "nova-vitima@igreja.local", senha: "x" },
      { "x-forwarded-for": "9.9.9.9, 203.0.113.50" },
    );
    expect(r.status).toBe(429);
  });

  it("rede compartilhada: três pessoas errando uma vez não trancam a quarta", async () => {
    // Na igreja, todo mundo sai pelo mesmo IP público.
    const rede = { "x-forwarded-for": "198.51.100.20" };
    for (const email of ["a@igreja.local", "b@igreja.local", "c@igreja.local"]) {
      expect((await tentar({ email, senha: "x" }, rede)).status).toBe(401);
    }
    expect((await tentar(CERTA, rede)).status).toBe(302);
  });

  it("o campo clientIP do formulário não serve de chave: rotacioná-lo não burla o limite", async () => {
    for (let i = 0; i < 3; i++) {
      await tentar({ ...ERRADA, clientIP: `1.2.3.${i}` }, IP);
    }
    const res = await tentar({ ...ERRADA, clientIP: "9.9.9.9" }, IP);
    expect(res.status).toBe(429);
  });

  it("sem header de IP, a chave é o e-mail (não um balde global que tranca todo mundo)", async () => {
    for (let i = 0; i < 3; i++) {
      expect((await tentar(ERRADA)).status).toBe(401);
    }
    expect((await tentar(ERRADA)).status).toBe(429);

    // Outra conta continua podendo tentar.
    expect(
      (await tentar({ email: "outro@igreja.local", senha: "errada-999" })).status,
    ).toBe(401);
  });
});
