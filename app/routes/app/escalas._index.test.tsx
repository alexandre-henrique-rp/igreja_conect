/**
 * Action de /app/escalas (Fase 22 — #14 da auditoria de escalas).
 *
 * Antes, o status vinha do formulário sem validação (`as "PENDENTE" | ...`) e
 * nenhum erro de regra era tratado: status inválido, escala cancelada,
 * voluntário repetido ou escala inexistente viravam página 500.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../../tests/helpers/db";

let cleanup: () => Promise<void>;
let action: typeof import("./escalas._index").action;

beforeAll(async () => {
  cleanup = await setupTestDb("escalas_index");
  vi.resetModules();
  ({ action } = await import("./escalas._index"));
});
afterAll(async () => {
  await cleanup();
});

let admin: { id: string; nome: string; cargo: "ADMIN"; isDiscipulador: boolean; ministeriosLiderados: string[] };
let ministerioId = "";
let membroId = "";

beforeEach(async () => {
  await prismaTest.escalaVoluntario.deleteMany();
  await prismaTest.escala.deleteMany();
  await prismaTest.ministerioMembro.deleteMany();
  await prismaTest.ministerio.deleteMany();
  await prismaTest.membro.updateMany({ data: { discipuladorId: null } });
  await prismaTest.membro.deleteMany();

  const a = await prismaTest.membro.create({ data: { nome: "Admin", tipo: "MEMBRO_ATIVO", cargo: "ADMIN" } });
  admin = { id: a.id, nome: a.nome, cargo: "ADMIN", isDiscipulador: false, ministeriosLiderados: [] };
  ministerioId = (await prismaTest.ministerio.create({ data: { nome: "Louvor", diasEncontro: "DOM" } })).id;
  membroId = (await prismaTest.membro.create({ data: { nome: "Vocal", tipo: "MEMBRO_ATIVO" } })).id;
});

function post(campos: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  const request = new Request("http://localhost/app/escalas", { method: "POST", body: fd });
  return action({ request, params: {}, context: { get: () => admin } } as never);
}

async function escala(status: "PENDENTE" | "CANCELADA" = "PENDENTE") {
  return prismaTest.escala.create({
    data: { ministerioId, titulo: "Domingo", data: new Date("2030-03-03T00:00:00.000Z"), status },
  });
}

/** Status HTTP de uma resposta, de um `data(..., { status })` ou de um throw. */
async function codigo(p: Promise<unknown>): Promise<{ status: number; erro?: string }> {
  try {
    const r: any = await p;
    if (r instanceof Response) return { status: r.status };
    return { status: r?.init?.status ?? 200, erro: r?.data?.erro };
  } catch (e) {
    if (e instanceof Response) return { status: e.status };
    throw e;
  }
}

describe("action de /app/escalas trata erros (#14)", () => {
  it("status fora da lista: 400, e a escala não muda", async () => {
    const e = await escala();
    const r = await codigo(post({ intent: "atualizar-status", escalaId: e.id, status: "QUALQUER" }));
    expect(r.status).toBe(400);
    expect((await prismaTest.escala.findUnique({ where: { id: e.id } }))!.status).toBe("PENDENTE");
  });

  it("escala cancelada não reabre: 422 com mensagem", async () => {
    const e = await escala("CANCELADA");
    const r = await codigo(post({ intent: "atualizar-status", escalaId: e.id, status: "PENDENTE" }));
    expect(r.status).toBe(422);
    expect(r.erro).toMatch(/cancelada/i);
  });

  it("escala inexistente: 404", async () => {
    const r = await codigo(
      post({ intent: "atualizar-status", escalaId: "00000000-0000-4000-8000-000000000000", status: "CONFIRMADA" }),
    );
    expect(r.status).toBe(404);
  });

  it("voluntário repetido na mesma função: 422 com mensagem", async () => {
    const e = await escala();
    const campos = { intent: "add-voluntario", escalaId: e.id, membroId, funcao: "Vocal" };
    expect((await codigo(post(campos))).status).toBe(302);
    const r = await codigo(post(campos));
    expect(r.status).toBe(422);
    expect(r.erro).toBeTruthy();
  });

  it("remover voluntário de escala cancelada: 422", async () => {
    const e = await escala("CANCELADA");
    const v = await prismaTest.escalaVoluntario.create({ data: { escalaId: e.id, membroId, funcao: "Vocal" } });
    const r = await codigo(post({ intent: "remove-voluntario", voluntarioId: v.id }));
    expect(r.status).toBe(422);
  });
});
