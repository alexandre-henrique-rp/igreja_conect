/**
 * Utilitários de borda HTTP.
 */

/** Corpo da requisição maior que o permitido. */
export class CorpoGrandeError extends Error {
  constructor(readonly limite: number) {
    super(`Corpo da requisição excede ${limite} bytes.`);
    this.name = "CorpoGrandeError";
  }
}

/**
 * Lê o formulário da requisição sem passar de `limite` bytes.
 *
 * `request.formData()` lê o corpo inteiro para a memória antes de qualquer
 * checagem. Numa rota pública como `/login` (X2), poucas requisições com corpo
 * grande esgotam a memória do único processo Node. Aqui:
 *
 * 1. `Content-Length` declarado acima do limite é recusado sem ler nada;
 * 2. sem `Content-Length` (envio em pedaços), a leitura conta os bytes e para
 *    assim que passa do limite;
 * 3. só então o corpo — já limitado — é interpretado como formulário.
 *
 * @throws {CorpoGrandeError} se o corpo passar do limite.
 */
export async function lerFormularioLimitado(
  request: Request,
  limite: number,
): Promise<FormData> {
  const declarado = request.headers.get("content-length");
  if (declarado !== null && Number(declarado) > limite) {
    throw new CorpoGrandeError(limite);
  }

  const partes: Uint8Array[] = [];
  let total = 0;
  if (request.body) {
    const leitor = request.body.getReader();
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.byteLength;
      if (total > limite) {
        await leitor.cancel().catch(() => {});
        throw new CorpoGrandeError(limite);
      }
      partes.push(value);
    }
  }

  const corpo = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) {
    corpo.set(p, pos);
    pos += p.byteLength;
  }

  // Reinterpreta com os headers originais, para respeitar urlencoded e
  // multipart (o `boundary` vem no Content-Type).
  return new Request(request.url, {
    method: "POST",
    headers: request.headers,
    body: corpo,
  }).formData();
}

/**
 * `true` se uma requisição que altera dados vem da própria aplicação.
 *
 * O React Router checa a origem das actions de página (`allowedActionOrigins`),
 * mas **não** das resource routes: `/api/uploads`, `/api/uploads/:id/delete`,
 * `/api/membros/:id/avatar` e `/api/lancamentos/:id/anexo` aceitavam POST de
 * qualquer origem (X3). O cookie `SameSite=Lax` barra outro site, mas não um
 * subdomínio irmão (mesmo "site"), que recebe o cookie.
 *
 * Regra, igual à do React Router:
 * - sem `Origin`: aceita. Navegadores mandam `Origin` em todo POST; sem ele
 *   não há CSRF (é cliente não-navegador, que não carrega o cookie da vítima);
 * - com `Origin`: o host tem de ser o da própria requisição ou o de `BASE_URL`;
 * - em desenvolvimento aceita qualquer origem (proxies de preview mudam a porta).
 */
export function origemPermitida(request: Request): boolean {
  const origem = request.headers.get("origin");
  if (!origem) return true;
  if (process.env.NODE_ENV === "development") return true;

  let hostOrigem: string;
  try {
    hostOrigem = new URL(origem).host;
  } catch {
    return false;
  }

  const permitidos = new Set<string>();
  const hostDaRequisicao =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;
  if (hostDaRequisicao) permitidos.add(hostDaRequisicao);
  if (process.env.BASE_URL) {
    try {
      permitidos.add(new URL(process.env.BASE_URL).host);
    } catch {
      // BASE_URL inválido não amplia nada.
    }
  }
  return permitidos.has(hostOrigem);
}

