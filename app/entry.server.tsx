/**
 * Renderização no servidor (Fase 23 — X1).
 *
 * É o `entry.server` padrão do React Router 7, mais a CSP das páginas: um
 * nonce novo por requisição vai no cabeçalho, no contexto `NonceContext` (lido
 * por `root.tsx`) e nas opções do React, que o usa nos scripts que injeta
 * durante o streaming.
 *
 * Os demais cabeçalhos de segurança (nosniff, X-Frame-Options, HSTS...) saem
 * em `server.mjs`, para valer também em `/api` e nos estáticos. Ver
 * `seguranca-http.ts`.
 */
import { PassThrough } from "node:stream";

import type { EntryContext, RouterContextProvider } from "react-router";
import { createReadableStreamFromReadable } from "@react-router/node";
import { ServerRouter } from "react-router";
import { isbot } from "isbot";
import type { RenderToPipeableStreamOptions } from "react-dom/server";
import { renderToPipeableStream } from "react-dom/server";

import { cabecalhoCsp, gerarNonce, montarCsp, origensDoStorage } from "../seguranca-http.ts";
import { NonceContext } from "~/lib/nonce";
import { STORAGE_CONFIG } from "~/lib/storage/config.server";

export const streamTimeout = 5_000;

const PRODUCAO = process.env.NODE_ENV === "production";
const ORIGENS_STORAGE = origensDoStorage(STORAGE_CONFIG);

export default function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  routerContext: EntryContext,
  _loadContext: RouterContextProvider,
) {
  // https://httpwg.org/specs/rfc9110.html#HEAD
  if (request.method.toUpperCase() === "HEAD") {
    return new Response(null, {
      status: responseStatusCode,
      headers: responseHeaders,
    });
  }

  const nonce = gerarNonce();
  responseHeaders.set(
    cabecalhoCsp(PRODUCAO),
    montarCsp({ nonce, storage: ORIGENS_STORAGE }),
  );

  return new Promise((resolve, reject) => {
    let shellRendered = false;
    const userAgent = request.headers.get("user-agent");

    // Bots e SPA esperam todo o conteúdo antes de responder.
    const readyOption: keyof RenderToPipeableStreamOptions =
      (userAgent && isbot(userAgent)) || routerContext.isSpaMode
        ? "onAllReady"
        : "onShellReady";

    let timeoutId: ReturnType<typeof setTimeout> | undefined = setTimeout(
      () => abort(),
      streamTimeout + 1000,
    );

    const { pipe, abort } = renderToPipeableStream(
      <NonceContext.Provider value={nonce}>
        <ServerRouter context={routerContext} url={request.url} nonce={nonce} />
      </NonceContext.Provider>,
      {
        nonce,
        [readyOption]() {
          shellRendered = true;
          const body = new PassThrough({
            final(callback) {
              clearTimeout(timeoutId);
              timeoutId = undefined;
              callback();
            },
          });
          const stream = createReadableStreamFromReadable(body);

          responseHeaders.set("Content-Type", "text/html");

          pipe(body);

          resolve(
            new Response(stream, {
              headers: responseHeaders,
              status: responseStatusCode,
            }),
          );
        },
        onShellError(error: unknown) {
          reject(error);
        },
        onError(error: unknown) {
          responseStatusCode = 500;
          if (shellRendered) {
            console.error(error);
          }
        },
      },
    );
  });
}
