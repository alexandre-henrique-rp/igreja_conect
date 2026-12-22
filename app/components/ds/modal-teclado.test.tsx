// @vitest-environment jsdom
/**
 * Comportamento de teclado do `<Modal>` do DS (Fase 15).
 *
 * Os testes de `modal-datetile.test.tsx` usam `renderToString`, onde
 * `useEffect` não roda: provam a marcação (`role="dialog"`, `aria-modal`), mas
 * não que Escape fecha nem que o foco fica preso. Este arquivo monta o modal num
 * DOM de verdade (jsdom) e exercita o teclado.
 *
 * O motivo de importar: oito telas abriam diálogos feitos à mão, sem
 * `role="dialog"`, sem Escape e sem trava de foco. Quem navega por teclado
 * apertava Tab e o foco escapava para a página por baixo do overlay; leitor de
 * tela não anunciava que um diálogo tinha aberto. A correção é migrar essas
 * telas para o `<Modal>`, então o `<Modal>` precisa de fato fazer o que promete.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Modal, ModalBody, ModalFooter } from "./Modal";

// Avisa o React que estamos num ambiente de teste com `act`.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.style.overflow = "";
});

function tecla(key: string, opts: { shiftKey?: boolean } = {}) {
  const ev = new KeyboardEvent("keydown", {
    key,
    shiftKey: opts.shiftKey ?? false,
    bubbles: true,
    cancelable: true,
  });
  act(() => {
    (document.activeElement ?? document.body).dispatchEvent(ev);
  });
  return ev;
}

/** Monta um gatilho + modal controlado, como as telas fazem. */
function Cenario({ onClose }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" id="gatilho" onClick={() => setOpen(true)}>
        Abrir
      </button>
      <Modal
        open={open}
        onClose={() => {
          onClose?.();
          setOpen(false);
        }}
        title="Nova atividade"
      >
        <ModalBody>
          <input id="campo-a" />
          <input id="campo-b" />
        </ModalBody>
        <ModalFooter>
          <button type="button" id="cancelar">
            Cancelar
          </button>
          <button type="submit" id="salvar">
            Salvar
          </button>
        </ModalFooter>
      </Modal>
    </>
  );
}

function abrir() {
  const gatilho = document.getElementById("gatilho") as HTMLButtonElement;
  act(() => gatilho.focus());
  act(() => gatilho.click());
}

describe("<Modal> — teclado", () => {
  it("Escape fecha o modal", () => {
    const onClose = vi.fn();
    act(() => root.render(<Cenario onClose={onClose} />));
    abrir();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();

    tecla("Escape");

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("ao abrir, o foco entra no diálogo", () => {
    act(() => root.render(<Cenario />));
    abrir();
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("Tab no último focável volta ao primeiro (o foco não escapa)", () => {
    act(() => root.render(<Cenario />));
    abrir();
    const dialog = document.querySelector('[role="dialog"]')!;
    const focaveis = Array.from(
      dialog.querySelectorAll<HTMLElement>("button, input"),
    );
    const ultimo = focaveis[focaveis.length - 1]!;
    act(() => ultimo.focus());

    const ev = tecla("Tab");

    expect(ev.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(focaveis[0]);
  });

  it("Shift+Tab no primeiro focável vai ao último", () => {
    act(() => root.render(<Cenario />));
    abrir();
    const dialog = document.querySelector('[role="dialog"]')!;
    const focaveis = Array.from(
      dialog.querySelectorAll<HTMLElement>("button, input"),
    );
    act(() => focaveis[0]!.focus());

    const ev = tecla("Tab", { shiftKey: true });

    expect(ev.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(focaveis[focaveis.length - 1]);
  });

  it("Tab no meio do diálogo segue o fluxo normal", () => {
    act(() => root.render(<Cenario />));
    abrir();
    const campoA = document.getElementById("campo-a")!;
    act(() => campoA.focus());

    const ev = tecla("Tab");

    // Só os extremos são interceptados; no meio, o navegador cuida.
    expect(ev.defaultPrevented).toBe(false);
  });

  it("ao fechar, o foco volta para quem abriu", () => {
    act(() => root.render(<Cenario />));
    abrir();
    tecla("Escape");
    expect(document.activeElement?.id).toBe("gatilho");
  });

  it("trava o scroll da página enquanto aberto e restaura ao fechar", () => {
    act(() => root.render(<Cenario />));
    abrir();
    expect(document.body.style.overflow).toBe("hidden");
    tecla("Escape");
    expect(document.body.style.overflow).toBe("");
  });

  /**
   * Em `ministerios.$id.tsx` os formulários de atividade e de indisponibilidade
   * abrem **por cima** do `ModalDisponibilidade`, que usa o `<Dialog>` legado.
   * Os dois escutam `keydown` no `document`; o de baixo foi registrado primeiro
   * e por isso rodava primeiro, então um Escape fechava as duas camadas e o
   * usuário perdia o calendário que estava consultando.
   */
  it("empilhado sobre um <Dialog>, Escape fecha só a camada de cima", async () => {
    const { Dialog } = await import("../Dialog");
    const fecharBaixo = vi.fn();
    const fecharCima = vi.fn();

    function Empilhado() {
      const [cima, setCima] = useState(true);
      return (
        <>
          <Dialog open onClose={fecharBaixo} title="Disponibilidade">
            <button type="button">Dia 12</button>
          </Dialog>
          <Modal
            open={cima}
            onClose={() => {
              fecharCima();
              setCima(false);
            }}
            title="Nova atividade"
          >
            <ModalBody>
              <input id="horario" />
            </ModalBody>
          </Modal>
        </>
      );
    }

    act(() => root.render(<Empilhado />));
    act(() => document.getElementById("horario")!.focus());

    tecla("Escape");

    expect(fecharCima).toHaveBeenCalledTimes(1);
    expect(fecharBaixo).not.toHaveBeenCalled();
  });
});
