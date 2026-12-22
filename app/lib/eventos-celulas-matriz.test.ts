/**
 * Eventos e células seguem a matriz de RBAC (Fase 24 — achado #6 da Fase 16,
 * decisão 2 do usuário).
 *
 * Antes: a matriz dava ✅ Eventos ao LÍDER MIN., mas o código só deixava ADMIN,
 * PASTOR e SECRETARIO criar; e o botão "Novo Evento"/"Nova Célula" aparecia
 * para todo mundo, inclusive para quem levava 403 ao clicar.
 *
 * Decisão: o LÍDER MIN. cria eventos (a matriz vale). O discipulador sem cargo
 * continua bloqueado, e a matriz foi corrigida para dizer isso.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { setupTestDb } from "../../tests/helpers/db";
import type { SessionUser } from "./session.types";

let cleanup: () => Promise<void>;
let eventos: typeof import("./eventos.server");
let celulas: typeof import("./celulas.server");
let eventosIndex: typeof import("../routes/app/eventos._index");
let celulasIndex: typeof import("../routes/app/celulas._index");

beforeAll(async () => {
  cleanup = await setupTestDb("eventos_celulas_matriz");
  vi.resetModules();
  eventos = await import("./eventos.server");
  celulas = await import("./celulas.server");
  eventosIndex = await import("../routes/app/eventos._index");
  celulasIndex = await import("../routes/app/celulas._index");
});
afterAll(async () => {
  await cleanup();
});

const quem = (cargo: SessionUser["cargo"], extra: Partial<SessionUser> = {}): SessionUser => ({
  id: crypto.randomUUID(),
  nome: "X",
  cargo,
  isDiscipulador: false,
  ministeriosLiderados: [],
  ...extra,
});

describe("eventos: quem escreve", () => {
  it.each([
    ["ADMIN", true],
    ["PASTOR", true],
    ["SECRETARIO", true],
    ["LIDER_MINISTERIO", true],
    ["FINANCEIRO", false],
  ] as const)("%s → %s", (cargo, pode) => {
    expect(eventos.podeEscreverEventos(quem(cargo))).toBe(pode);
  });

  it("discipulador sem cargo não escreve", () => {
    expect(eventos.podeEscreverEventos(quem(null, { isDiscipulador: true }))).toBe(false);
  });

  it("LIDER_MINISTERIO cria evento de fato (antes, 403)", async () => {
    const lider = quem("LIDER_MINISTERIO");
    const { prismaTest } = await import("../../tests/helpers/db");
    await prismaTest.membro.create({ data: { id: lider.id, nome: "Lider", tipo: "MEMBRO_ATIVO", cargo: "LIDER_MINISTERIO" } });
    const ev = await eventos.criarEvento(
      { titulo: "Retiro", dataInicio: "2030-05-01T22:00:00.000Z", tipo: "RETIRO" } as never,
      lider,
    );
    expect(ev.id).toBeTruthy();
  });
});

describe("botão de criar só para quem pode", () => {
  async function loaderEventos(user: SessionUser) {
    return eventosIndex.loader({ context: { get: () => user }, request: new Request("http://x/app/eventos"), params: {} } as never);
  }
  async function loaderCelulas(user: SessionUser) {
    return celulasIndex.loader({ context: { get: () => user }, request: new Request("http://x/app/celulas"), params: {} } as never);
  }

  it("eventos: FINANCEIRO vê a lista sem o botão; LIDER_MINISTERIO vê o botão", async () => {
    expect((await loaderEventos(quem("FINANCEIRO"))).canEdit).toBe(false);
    expect((await loaderEventos(quem("LIDER_MINISTERIO"))).canEdit).toBe(true);
  });

  it("células: LIDER_MINISTERIO e FINANCEIRO só leem; SECRETARIO cria", async () => {
    expect(((await loaderCelulas(quem("LIDER_MINISTERIO"))) as { canEdit: boolean }).canEdit).toBe(false);
    expect(((await loaderCelulas(quem("FINANCEIRO"))) as { canEdit: boolean }).canEdit).toBe(false);
    expect(((await loaderCelulas(quem("SECRETARIO"))) as { canEdit: boolean }).canEdit).toBe(true);
  });
});
