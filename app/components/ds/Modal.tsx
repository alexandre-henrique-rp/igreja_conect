/**
 * <Modal /> — diálogo modal do Design System (baseado em `.movement-modal`
 * do `assets/tokens.css`).
 *
 * **Comportamento preservado do DS/app.js:**
 * - overlay com blur + fade-in;
 * - fecha com `Esc` e clique no backdrop;
 * - `role="dialog"` + `aria-modal` + `aria-labelledby`;
 * - foco inicial no diálogo; restaura foco ao fechar;
 * - **foco preso**: Tab e Shift+Tab ciclam entre os focáveis do diálogo
 *   (adicionado na Fase 15 — antes o foco escapava para a página por baixo);
 * - respeita `prefers-reduced-motion` (via CSS global).
 *
 * Comportamento de teclado coberto em `modal-teclado.test.tsx`, que monta o
 * modal em jsdom — `renderToString` não executa `useEffect`.
 *
 * **Composição:** `<Modal>` (overlay) → head (title/description + close) →
 * `<ModalBody>` → `<ModalFooter>`.
 *
 * @example
 *   <Modal open={open} onClose={close} title="Registrar entrada"
 *          description="Informe a quantidade recebida.">
 *     <ModalBody>...campos...</ModalBody>
 *     <ModalFooter>
 *       <Button variant="secondary" onClick={close}>Cancelar</Button>
 *       <Button type="submit">Confirmar</Button>
 *     </ModalFooter>
 *   </Modal>
 */
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  type ReactNode,
} from "react";
import { cn } from "~/lib/cn";
import { empilharDialogo, estaNoTopo } from "~/lib/modal-stack";
import { Icon } from "./Icon";

export type ModalProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Oculta o botão X do cabeçalho (ex.: fluxos obrigatórios). */
  hideClose?: boolean;
  className?: string;
};

/** Seletor dos elementos que recebem foco por Tab. */
const FOCAVEIS = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  hideClose = false,
  className,
}: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const labelId = useId();
  const descId = useId();
  // Identidade na pilha de diálogos: só o de cima reage ao teclado.
  const pilhaId = useRef(Symbol("modal")).current;

  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (!estaNoTopo(pilhaId)) return;
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
        return;
      }

      // Trava de foco. Sem ela, Tab no último botão levava o foco para a
      // página por baixo do overlay: quem navega por teclado continuava
      // operando a tela "atrás" do diálogo sem enxergá-la. Só os extremos são
      // interceptados; no meio, o navegador segue a ordem normal.
      if (event.key !== "Tab") return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focaveis = Array.from(
        dialog.querySelectorAll<HTMLElement>(FOCAVEIS),
      );
      if (focaveis.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const primeiro = focaveis[0]!;
      const ultimo = focaveis[focaveis.length - 1]!;
      const ativo = document.activeElement;
      const foraDoDialogo = !dialog.contains(ativo);

      if (event.shiftKey && (ativo === primeiro || ativo === dialog || foraDoDialogo)) {
        event.preventDefault();
        ultimo.focus();
      } else if (!event.shiftKey && (ativo === ultimo || foraDoDialogo)) {
        event.preventDefault();
        primeiro.focus();
      }
    },
    [onClose, pilhaId],
  );

  useEffect(() => {
    if (!open) return;
    const desempilhar = empilharDialogo(pilhaId);
    previouslyFocused.current = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    document.addEventListener("keydown", handleKeyDown);
    const { body } = document;
    const prevOverflow = body.style.overflow;
    body.style.overflow = "hidden";
    return () => {
      desempilhar();
      document.removeEventListener("keydown", handleKeyDown);
      body.style.overflow = prevOverflow;
      previouslyFocused.current?.focus?.();
    };
  }, [open, handleKeyDown, pilhaId]);

  if (!open) return null;

  return (
    <div
      className="movement-modal"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className={cn("movement-dialog", className)}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
      >
        <div className="movement-modal-head">
          <div className="min-w-0">
            <h2 id={labelId}>{title}</h2>
            {description && <p id={descId}>{description}</p>}
          </div>
          {!hideClose && (
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={onClose}
              aria-label="Fechar"
            >
              <Icon name="x" />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

export function ModalBody({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn("movement-modal-body", className)}>{children}</div>;
}

export function ModalFooter({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn("movement-modal-foot", className)}>{children}</div>;
}
