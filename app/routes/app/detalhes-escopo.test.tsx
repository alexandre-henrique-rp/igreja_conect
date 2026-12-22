/**
 * Páginas de detalhe não mostram pessoas fora do escopo de quem vê (Fase 19).
 *
 * - `/app/celulas/:id` listava todos os participantes com e-mail. Um
 *   LIDER_MINISTERIO (que lê células, mas tem escopo de membros restrito) via
 *   nome e e-mail de gente que não é do ministério dele nem discípulo seu.
 * - `/app/membros/:id` listava os discípulos do membro aberto sem escopo. O
 *   líder abre a ficha de um integrante do seu ministério (que ele enxerga) e
 *   via os discípulos desse integrante, que ele não enxerga.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../../tests/helpers/db";
import type { SessionUser } from "~/lib/session.types";

let cleanup: () => Promise<void>;
let loaderCelula: typeof import("./celulas.$id").loader;
let loaderMembro: typeof import("./membros.$id").loader;

beforeAll(async () => {
  cleanup = await setupTestDb("detalhes_escopo");
  vi.resetModules();
  loaderCelula = (await import("./celulas.$id")).loader;
  loaderMembro = (await import("./membros.$id")).loader;
});

afterAll(async () => {
  await cleanup();
});

let louvorId = "";
let lider: SessionUser;
let integranteId = "";
let celulaId = "";

beforeEach(async () => {
  await prismaTest.membroCelula.deleteMany();
  await prismaTest.celula.deleteMany();
  await prismaTest.ministerioMembro.deleteMany();
  await prismaTest.membro.updateMany({ data: { discipuladorId: null } });
  await prismaTest.membro.deleteMany();
  await prismaTest.ministerio.deleteMany();

  louvorId = (await prismaTest.ministerio.create({ data: { nome: "Louvor" } })).id;
  const l = await prismaTest.membro.create({
    data: { nome: "Lider Louvor", tipo: "MEMBRO_ATIVO", cargo: "LIDER_MINISTERIO" },
  });
  await prismaTest.ministerioMembro.create({ data: { membroId: l.id, ministerioId: louvorId, lider: true } });
  lider = { id: l.id, nome: l.nome, cargo: "LIDER_MINISTERIO", isDiscipulador: false, ministeriosLiderados: [louvorId] };

  const integrante = await prismaTest.membro.create({
    data: { nome: "Integrante Louvor", tipo: "MEMBRO_ATIVO", email: "integrante@igreja.local" },
  });
  integranteId = integrante.id;
  await prismaTest.ministerioMembro.create({ data: { membroId: integrante.id, ministerioId: louvorId } });

  // Discípulo do integrante, fora do escopo do líder.
  await prismaTest.membro.create({
    data: { nome: "Discipulo Do Integrante", tipo: "MEMBRO_ATIVO", discipuladorId: integrante.id },
  });

  const estranho = await prismaTest.membro.create({
    data: { nome: "Estranho Da Celula", tipo: "MEMBRO_ATIVO", email: "estranho@igreja.local" },
  });
  celulaId = (await prismaTest.celula.create({ data: { nome: "Célula Centro" } })).id;
  await prismaTest.membroCelula.create({ data: { celulaId, membroId: integrante.id } });
  await prismaTest.membroCelula.create({ data: { celulaId, membroId: estranho.id } });
});

function args(user: SessionUser, id: string) {
  return {
    request: new Request(`http://localhost/app/x/${id}`),
    params: { id },
    context: { get: () => user },
  } as never;
}

describe("celulas.$id — participantes no escopo", () => {
  it("LIDER_MINISTERIO não vê nome nem e-mail de participante fora do escopo", async () => {
    const json = JSON.stringify(await loaderCelula(args(lider, celulaId)));
    expect(json).toContain("Integrante Louvor");
    expect(json).not.toContain("Estranho Da Celula");
    expect(json).not.toContain("estranho@igreja.local");
  });

  it("SECRETARIO vê todos os participantes", async () => {
    const s = await prismaTest.membro.create({
      data: { nome: "Sec", tipo: "MEMBRO_ATIVO", cargo: "SECRETARIO" },
    });
    const user: SessionUser = { id: s.id, nome: s.nome, cargo: "SECRETARIO", isDiscipulador: false, ministeriosLiderados: [] };
    const json = JSON.stringify(await loaderCelula(args(user, celulaId)));
    expect(json).toContain("Estranho Da Celula");
  });
});

describe("membros.$id — discípulos no escopo", () => {
  it("LIDER_MINISTERIO abre o integrante mas não vê os discípulos dele", async () => {
    const json = JSON.stringify(await loaderMembro(args(lider, integranteId)));
    expect(json).toContain("Integrante Louvor");
    expect(json).not.toContain("Discipulo Do Integrante");
  });
});
