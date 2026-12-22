/**
 * Servidor de produção do Igreja Conect.
 *
 * Substitui `react-router-serve`, que faz o mesmo (Express + compressão +
 * estáticos + log) mas não repassa o endereço da conexão para as rotas. Sem
 * esse endereço, o IP do cliente só podia vir do `X-Forwarded-For`, que o
 * cliente escreve quando não há proxy na frente (S5).
 *
 * O que muda em relação ao `react-router-serve`:
 * - grava `socket.remoteAddress` no cabeçalho interno `x-conexao-ip`, sempre
 *   **sobrescrevendo** o que o cliente tenha mandado;
 * - define `IGREJA_CONEXAO_CONFIAVEL=1`, que diz ao app que esse cabeçalho foi
 *   escrito aqui (`app/lib/client-ip.server.ts`);
 * - aplica os cabeçalhos de segurança fixos a toda resposta
 *   (`seguranca-http.ts`).
 *
 * Variáveis: `PORT` (padrão 3000), `HOST` (padrão 0.0.0.0),
 * `TRUST_PROXY_HOPS` (lida pelo app; padrão 1).
 *
 * **Atrás de proxy, publique o Node só na rede interna** (`HOST=127.0.0.1` ou a
 * rede do Docker). Se a porta do Node ficar exposta, alguém pode falar com ele
 * sem passar pelo proxy; o app trata isso usando o endereço da conexão, mas o
 * proxy deixa de ser a única porta de entrada.
 */
import path from "node:path";
import { pathToFileURL } from "node:url";

// Antes de carregar qualquer dependência: em ESM os `import` estáticos rodam
// antes do corpo do arquivo, e o React escolhe o build (desenvolvimento ou
// produção) ao ser carregado. Com import estático, o React subia em modo
// desenvolvimento e o React DOM em produção, e toda página dava 500.
process.env.NODE_ENV = process.env.NODE_ENV ?? "production";
process.env.IGREJA_CONEXAO_CONFIAVEL = "1";

const { default: compression } = await import("compression");
const { default: express } = await import("express");
const { default: morgan } = await import("morgan");
const { createRequestHandler } = await import("@react-router/express");
// O Node 24 executa TypeScript só com tipos, sem build (ver o arquivo).
const { cabecalhosFixos } = await import("./seguranca-http.ts");

const CABECALHO_IP_CONEXAO = "x-conexao-ip";
const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "0.0.0.0";
const BUILD = path.resolve("build/server/index.js");
const CLIENTE = path.resolve("build/client");

const build = await import(pathToFileURL(BUILD).href);

const app = express();
app.disable("x-powered-by");

// Cabeçalhos de segurança em toda resposta, inclusive /api e estáticos (X1).
// A CSP, que depende do nonce da página, sai de app/entry.server.tsx.
const CABECALHOS_FIXOS = cabecalhosFixos({ producao: process.env.NODE_ENV === "production" });
app.use((_req, res, next) => {
  res.set(CABECALHOS_FIXOS);
  next();
});

app.use(compression());

// Estáticos, com a mesma política de cache do `react-router-serve`.
app.use("/assets", express.static(path.join(CLIENTE, "assets"), { immutable: true, maxAge: "1y" }));
app.use(express.static(CLIENTE));
app.use(express.static("public", { maxAge: "1h" }));
app.use(morgan("tiny"));

app.use((req, _res, next) => {
  // Sobrescreve sempre: o valor que o cliente mandar neste cabeçalho é descartado.
  req.headers[CABECALHO_IP_CONEXAO] = req.socket.remoteAddress ?? "";
  next();
});

app.all("*", createRequestHandler({ build, mode: process.env.NODE_ENV }));

app.listen(PORT, HOST, () => {
  console.log(`[igreja-conect] http://${HOST}:${PORT}`);
});
