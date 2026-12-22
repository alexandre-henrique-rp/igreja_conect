/**
 * Cabeçalhos de segurança HTTP (Fase 23 — X1 da auditoria).
 *
 * Fica na raiz, fora de `app/`, porque é usado por dois lados:
 * - `server.mjs` aplica os **cabeçalhos fixos** a toda resposta (páginas,
 *   `/api`, estáticos). O Node 24 executa este `.ts` direto, sem build;
 * - `app/entry.server.tsx` aplica a **CSP** só às páginas, porque ela leva o
 *   nonce da requisição.
 *
 * Cada cabeçalho sai de um lado só: o adaptador Express usa `res.append`, e
 * `X-Frame-Options: DENY, DENY` repetido é inválido para o navegador.
 *
 * Só sintaxe TypeScript apagável (tipos), para rodar no Node sem transpilar.
 */
import { randomBytes } from "node:crypto";

/** Nonce de 128 bits em base64, novo a cada requisição de página. */
export function gerarNonce(): string {
  return randomBytes(16).toString("base64");
}

export type OpcoesCsp = {
  nonce: string;
  /** Origens de onde o navegador carrega arquivos do storage (URLs assinadas). */
  storage: string[];
};

/**
 * Política de conteúdo das páginas.
 *
 * - script: só arquivos do próprio site e scripts inline com o nonce (o do
 *   tema em `root.tsx` e os que o React Router injeta para hidratar);
 * - style: `'unsafe-inline'` fica, porque o React grava `style={...}` como
 *   atributo e a CSP não tem nonce para atributo. CSS não executa código;
 * - img/media: `blob:` para a pré-visualização antes do upload, `data:` para
 *   ícones embutidos e o storage para as URLs assinadas;
 * - connect: a consulta de CEP do `FormMembro` vai direto à BrasilAPI.
 *
 * Sem `upgrade-insecure-requests`: os recursos são do próprio site (já em
 * https atrás do proxy, com HSTS), e a diretiva quebraria o build de produção
 * servido em http local.
 */
export function montarCsp({ nonce, storage }: OpcoesCsp): string {
  const diretivas: Array<[string, ...string[]]> = [
    ["default-src", "'self'"],
    ["script-src", "'self'", `'nonce-${nonce}'`],
    ["style-src", "'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
    ["font-src", "'self'", "data:", "https://fonts.gstatic.com"],
    ["img-src", "'self'", "data:", "blob:", ...storage],
    ["media-src", "'self'", "blob:", ...storage],
    ["connect-src", "'self'", "https://brasilapi.com.br"],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
    ["frame-ancestors", "'none'"],
  ];
  return diretivas.map((d) => d.join(" ")).join("; ");
}

/**
 * Em desenvolvimento a CSP só reporta: o Vite injeta scripts inline sem nonce
 * para o HMR. As violações aparecem no console sem quebrar a página.
 */
export function cabecalhoCsp(producao: boolean): string {
  return producao ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only";
}

const PROVEDORES_PATH_STYLE = new Set(["garage", "minio", "rustfs"]);

/**
 * Origens do storage para `img-src`/`media-src`.
 *
 * Garage/MinIO/RustFS usam path-style (`host/bucket/chave`): basta a origem do
 * endpoint. AWS/R2 usam virtual-host (`bucket.host/chave`): entra também
 * `*.host`. O valor vem de variável de ambiente; qualquer coisa que não seja
 * URL http(s) fica de fora para não injetar diretiva na política.
 */
export function origensDoStorage({ provider, endpoint }: { provider: string; endpoint: string }): string[] {
  if (provider === "local") return [];
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return [];
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return [];
  const origem = url.origin;
  if (PROVEDORES_PATH_STYLE.has(provider)) return [origem];
  return [origem, `${url.protocol}//*.${url.host}`];
}

/**
 * Cabeçalhos que valem para qualquer resposta.
 *
 * `X-Frame-Options` repete o `frame-ancestors 'none'` para navegador antigo.
 * HSTS só em produção: em desenvolvimento travaria `localhost` em https.
 */
export function cabecalhosFixos({ producao }: { producao: boolean }): Record<string, string> {
  const h: Record<string, string> = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), clipboard-write=(self)",
    "Cross-Origin-Opener-Policy": "same-origin",
  };
  if (producao) h["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
  return h;
}
