/**
 * IP do cliente para rate limit e auditoria (Fase 20 — S5 / F-04).
 *
 * O login lia o **primeiro** valor do `X-Forwarded-For`. Esse valor é escrito
 * pelo cliente: o proxy acrescenta o IP real no **fim** do cabeçalho. Trocar o
 * primeiro valor a cada tentativa dava um balde de rate limit novo por
 * tentativa. Sem proxy na frente, o cabeçalho inteiro é do cliente.
 *
 * Regra (`TRUST_PROXY_HOPS`, padrão 1):
 * - 0 → sem proxy: só o endereço da conexão; `X-Forwarded-For` é ignorado;
 * - N → o N-ésimo valor contando pela direita, que é o que o proxy escreveu;
 * - cabeçalho ausente ou com menos de N valores → endereço da conexão (alguém
 *   chegou ao Node sem passar pelo proxy).
 *
 * O endereço da conexão chega num cabeçalho interno que só o `server.mjs`
 * escreve, sempre sobrescrevendo. O app só confia nele quando o processo foi
 * iniciado por esse servidor; de outro jeito, o cliente poderia mandá-lo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const VARS = ["TRUST_PROXY_HOPS", "IGREJA_CONEXAO_CONFIAVEL"] as const;
let antes: Record<string, string | undefined>;

beforeEach(() => {
  antes = Object.fromEntries(VARS.map((v) => [v, process.env[v]]));
  vi.resetModules();
});
afterEach(() => {
  for (const v of VARS) {
    if (antes[v] === undefined) delete process.env[v];
    else process.env[v] = antes[v];
  }
});

function req(headers: Record<string, string>) {
  return new Request("http://x/login", { method: "POST", headers });
}

async function ip(headers: Record<string, string>, hops?: string, servidor = true) {
  if (hops === undefined) delete process.env.TRUST_PROXY_HOPS;
  else process.env.TRUST_PROXY_HOPS = hops;
  if (servidor) process.env.IGREJA_CONEXAO_CONFIAVEL = "1";
  else delete process.env.IGREJA_CONEXAO_CONFIAVEL;
  const { obterIpCliente, CABECALHO_IP_CONEXAO } = await import("./client-ip.server");
  return obterIpCliente(req({ ...headers }), CABECALHO_IP_CONEXAO);
}

describe("obterIpCliente", () => {
  it("1 proxy (padrão): usa o último valor, que o proxy escreveu", async () => {
    expect(await ip({ "x-forwarded-for": "6.6.6.6, 203.0.113.5", "x-conexao-ip": "10.0.0.2" })).toBe("203.0.113.5");
  });

  it("1 proxy: rotacionar o primeiro valor não muda o IP", async () => {
    const a = await ip({ "x-forwarded-for": "1.1.1.1, 203.0.113.5" });
    const b = await ip({ "x-forwarded-for": "2.2.2.2, 203.0.113.5" });
    expect(a).toBe(b);
  });

  it("2 proxies: penúltimo valor", async () => {
    expect(await ip({ "x-forwarded-for": "6.6.6.6, 203.0.113.5, 172.16.0.1" }, "2")).toBe("203.0.113.5");
  });

  it("sem proxy (0): ignora X-Forwarded-For e usa a conexão", async () => {
    expect(await ip({ "x-forwarded-for": "6.6.6.6", "x-conexao-ip": "198.51.100.7" }, "0")).toBe("198.51.100.7");
  });

  it("proxy configurado mas cabeçalho ausente: usa a conexão", async () => {
    expect(await ip({ "x-conexao-ip": "198.51.100.7" })).toBe("198.51.100.7");
  });

  it("cabeçalho mais curto que o número de proxies: usa a conexão", async () => {
    expect(await ip({ "x-forwarded-for": "6.6.6.6", "x-conexao-ip": "198.51.100.7" }, "2")).toBe("198.51.100.7");
  });

  it("cabeçalho de conexão vindo de processo que não é o server.mjs: ignorado", async () => {
    expect(await ip({ "x-conexao-ip": "198.51.100.7" }, "0", false)).toBeNull();
  });

  it("valor que não é IP: null", async () => {
    expect(await ip({ "x-forwarded-for": "<script>, nao-e-ip" })).toBeNull();
  });

  it("IPv6 e IPv4 mapeado em IPv6", async () => {
    expect(await ip({ "x-conexao-ip": "2001:db8::1" }, "0")).toBe("2001:db8::1");
    // Node informa conexões IPv4 em socket dual-stack como ::ffff:a.b.c.d.
    expect(await ip({ "x-conexao-ip": "::ffff:203.0.113.5" }, "0")).toBe("203.0.113.5");
  });

  it("nada disponível: null (vale só o limite por e-mail)", async () => {
    expect(await ip({}, "1", false)).toBeNull();
  });
});
