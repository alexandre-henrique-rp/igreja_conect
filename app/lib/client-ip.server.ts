/**
 * IP do cliente, de uma fonte que o cliente não escolhe.
 *
 * Usado pelo rate limit e pela auditoria. Ver o teste para a regra completa.
 *
 * - `TRUST_PROXY_HOPS` (padrão 1): quantos proxies confiáveis ficam na frente
 *   do Node. Com N > 0, o IP é o N-ésimo valor do `X-Forwarded-For` contando
 *   **pela direita** — o proxy acrescenta o IP real no fim; o começo é texto do
 *   cliente. Com 0, o cabeçalho é ignorado.
 * - Endereço da conexão: o `server.mjs` grava `socket.remoteAddress` em
 *   `CABECALHO_IP_CONEXAO`, sempre sobrescrevendo o que o cliente mandou, e
 *   define `IGREJA_CONEXAO_CONFIAVEL=1` no próprio processo. Sem essa variável
 *   (por exemplo, rodando com outro servidor), o cabeçalho é ignorado.
 */

/** Cabeçalho interno escrito pelo `server.mjs`. */
export const CABECALHO_IP_CONEXAO = "x-conexao-ip";

// IPv4 ou IPv6 escrito; o rate limit usa o valor como chave.
const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const IPV6 = /^[0-9a-fA-F:]{2,39}$/;

function normalizar(valor: string | null | undefined): string | null {
  if (!valor) return null;
  let v = valor.trim();
  // Socket dual-stack informa IPv4 como ::ffff:a.b.c.d.
  if (v.toLowerCase().startsWith("::ffff:") && IPV4.test(v.slice(7))) v = v.slice(7);
  if (IPV4.test(v) || (v.includes(":") && IPV6.test(v))) return v;
  return null;
}

function hopsConfiaveis(): number {
  const n = Number(process.env.TRUST_PROXY_HOPS ?? "1");
  return Number.isInteger(n) && n >= 0 ? n : 1;
}

/**
 * IP do cliente, ou `null` se não houver fonte confiável.
 *
 * @param cabecalhoConexao nome do cabeçalho interno (parâmetro só para teste).
 */
export function obterIpCliente(
  request: Request,
  cabecalhoConexao: string = CABECALHO_IP_CONEXAO,
): string | null {
  const conexao =
    process.env.IGREJA_CONEXAO_CONFIAVEL === "1"
      ? normalizar(request.headers.get(cabecalhoConexao))
      : null;

  const hops = hopsConfiaveis();
  if (hops === 0) return conexao;

  const valores = (request.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  if (valores.length >= hops) {
    return normalizar(valores[valores.length - hops]);
  }
  // Sem o cabeçalho que o proxy escreveria: chegou ao Node sem passar por ele.
  return conexao;
}
