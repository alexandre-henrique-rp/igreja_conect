/**
 * Pilha de diálogos abertos, compartilhada por `<Modal>` (DS) e `<Dialog>`.
 *
 * Os dois escutam `keydown` no `document`. Quando um abre por cima do outro —
 * caso real em `ministerios.$id.tsx`, onde o formulário de atividade abre sobre
 * o `ModalDisponibilidade` — os dois handlers rodam para a mesma tecla, e o de
 * baixo foi registrado primeiro. Um Escape fechava as duas camadas, e com a
 * trava de foco a camada de baixo podia puxar o foco de volta para si.
 *
 * Cada diálogo entra na pilha ao abrir e sai ao fechar; só o topo reage ao
 * teclado.
 *
 * Estado de módulo é seguro aqui: só é tocado dentro de `useEffect`, que não
 * roda no servidor, então requisições SSR concorrentes não compartilham nada.
 */
const pilha: symbol[] = [];

/** Registra um diálogo aberto e devolve a função que o remove. */
export function empilharDialogo(id: symbol): () => void {
  pilha.push(id);
  return () => {
    const i = pilha.lastIndexOf(id);
    if (i !== -1) pilha.splice(i, 1);
  };
}

/** `true` se o diálogo é a camada de cima. */
export function estaNoTopo(id: symbol): boolean {
  return pilha[pilha.length - 1] === id;
}
