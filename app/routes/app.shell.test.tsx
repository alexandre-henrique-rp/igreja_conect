// @vitest-environment jsdom
/**
 * Recolher a barra lateral recolhe também a margem do conteúdo (Fase 15).
 *
 * `Sidebar.tsx` e `app.tsx` tinham cada um o seu estado de "recolhido". O botão
 * da barra lateral só mexia no dela, e o `setSidebarCollapsed` do shell nunca
 * era chamado. Resultado: a barra encolhia de 240px para 64px e o conteúdo
 * continuava com 240px de margem, deixando uma faixa vazia de 176px.
 *
 * Roda em jsdom porque o defeito só aparece depois do clique.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createRoutesStub } from "react-router";
import AppShell from "./app";
import type { SessionUser } from "~/lib/session.types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const USER: SessionUser = {
  id: "u-1",
  nome: "Maria Admin",
  cargo: "ADMIN",
  isDiscipulador: false,
  ministeriosLiderados: [],
};

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  // `app.tsx` escuta `matchMedia` para fechar o menu mobile; jsdom não tem.
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function montar() {
  const Stub = createRoutesStub([
    {
      path: "/app",
      Component: AppShell,
      loader: () => ({ user: USER, alertasNaoLidos: 0 }),
      children: [{ index: true, Component: () => <p id="conteudo">ok</p> }],
    },
  ]);
  await act(async () => {
    root.render(<Stub initialEntries={["/app"]} />);
  });
  for (let i = 0; i < 20 && !document.getElementById("conteudo"); i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
  }
  expect(document.getElementById("conteudo")).not.toBeNull();
}

const sidebar = () =>
  document.querySelector('aside[aria-label="Menu principal"]') as HTMLElement;
const conteudo = () => document.querySelector(".main-area") as HTMLElement;
const botaoRecolher = () =>
  sidebar().querySelector("button[aria-expanded]") as HTMLButtonElement;

describe("shell autenticado — recolher a barra lateral", () => {
  it("expandida: barra com 240px e conteúdo com a mesma margem", async () => {
    await montar();
    expect(sidebar().className).toContain("w-60");
    expect(conteudo().className).toContain("min-[781px]:ml-60");
  });

  it("recolhida: barra e margem do conteúdo encolhem juntas", async () => {
    await montar();

    await act(async () => botaoRecolher().click());

    expect(sidebar().className).toContain("w-16");
    expect(conteudo().className).toContain("min-[781px]:ml-16");
    expect(conteudo().className).not.toContain("min-[781px]:ml-60");
  });

  it("o botão informa o estado para leitor de tela", async () => {
    await montar();
    expect(botaoRecolher().getAttribute("aria-expanded")).toBe("true");
    await act(async () => botaoRecolher().click());
    expect(botaoRecolher().getAttribute("aria-expanded")).toBe("false");
  });
});
