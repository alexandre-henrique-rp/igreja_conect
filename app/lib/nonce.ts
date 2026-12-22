/**
 * Nonce da CSP para os `<script>` inline (Fase 23 — X1).
 *
 * `app/entry.server.tsx` gera um nonce por requisição, manda na CSP e o põe
 * neste contexto; `root.tsx` lê com `useNonce()` e repassa ao script do tema,
 * a `<ScrollRestoration>` e a `<Scripts>`. No navegador o valor é
 * `undefined`: o nonce só importa no HTML que o servidor envia, e o navegador
 * esconde o atributo depois de carregar.
 */
import { createContext, useContext } from "react";

export const NonceContext = createContext<string | undefined>(undefined);

export function useNonce(): string | undefined {
  return useContext(NonceContext);
}
