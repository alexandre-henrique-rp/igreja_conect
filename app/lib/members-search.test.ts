/**
 * Testes de `buscarMembrosParaAutocomplete` (Fase 7 / A2).
 *
 * `GET /api/search?type=members` consultava `prisma.membro.findMany` direto, sem
 * escopo e sem exigir cargo:
 *
 * - qualquer sessão válida, inclusive de um membro **sem cargo nenhum**, recebia
 *   nome e tipo de 10 membros por consulta;
 * - um `LIDER_MINISTERIO`, que na matriz enxerga só o próprio escopo, via a
 *   igreja inteira;
 * - variando o `q`, dava para enumerar o cadastro completo.
 *
 * É vazamento de PII de terceiros. O escopo agora é o mesmo de `listMembros`,
 * compartilhado por `escopoDeMembros` para não divergir de novo.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../tests/helpers/db";
import type { SessionUser } from "./session.types";

let cleanup: () => Promise<void>;
let buscarMembrosParaAutocomplete: typeof import("./members.server").buscarMembrosParaAutocomplete;

beforeAll(async () => {
  cleanup = await setupTestDb();
  vi.resetModules();
  const mod = await import("./members.server");
  buscarMembrosParaAutocomplete = mod.buscarMembrosParaAutocomplete;
});

afterAll(async () => {
  await cleanup();
});

beforeEach(async () => {
  await prismaTest.membro.updateMany({ data: { discipuladorId: null } });
  await prismaTest.membro.deleteMany();
});

async function makeMembro(nome: string, discipuladorId?: string | null) {
  return prismaTest.membro.create({
    data: { nome, tipo: "MEMBRO_ATIVO", discipuladorId: discipuladorId ?? null },
  });
}

function comoUsuario(cargo: SessionUser["cargo"], id = "u-1"): SessionUser {
  return { id, nome: "Autor", cargo, isDiscipulador: false, ministeriosLiderados: [] };
}

/** Lê o status da Response lançada pelo RBAC. */
async function statusDe(fn: () => Promise<unknown>): Promise<number> {
  try {
    await fn();
    throw new Error("deveria ter lançado 403");
  } catch (e) {
    if (e instanceof Response) return e.status;
    throw e;
  }
}

describe("buscarMembrosParaAutocomplete — exige cargo", () => {
  it("membro sem cargo não busca ninguém", async () => {
    await makeMembro("Maria Aparecida");
    expect(await statusDe(() => buscarMembrosParaAutocomplete("Maria", comoUsuario(null)))).toBe(403);
  });

  it("cargo administrativo busca normalmente", async () => {
    await makeMembro("Maria Aparecida");
    const r = await buscarMembrosParaAutocomplete("Maria", comoUsuario("SECRETARIO"));
    expect(r).toHaveLength(1);
    expect(r[0].nome).toBe("Maria Aparecida");
  });
});

describe("buscarMembrosParaAutocomplete — escopo", () => {
  it("LIDER_MINISTERIO vê os próprios discípulos e a si mesmo", async () => {
    const lider = await makeMembro("Líder");
    await makeMembro("Discípulo Meu", lider.id);
    await makeMembro("Alheio Dele");

    const r = await buscarMembrosParaAutocomplete(
      "",
      comoUsuario("LIDER_MINISTERIO", lider.id),
    );
    // O próprio usuário entra no escopo desde a Fase 14 (decisão 1c).
    expect(r.map((m) => m.nome).sort()).toEqual(["Discípulo Meu", "Líder"]);
  });

  it("LIDER_MINISTERIO não alcança membro fora do escopo nem buscando pelo nome", async () => {
    const lider = await makeMembro("Líder");
    await makeMembro("Alheio Dele");

    const r = await buscarMembrosParaAutocomplete(
      "Alheio",
      comoUsuario("LIDER_MINISTERIO", lider.id),
    );
    expect(r).toHaveLength(0);
  });

  it("ADMIN vê todos", async () => {
    await makeMembro("Primeiro");
    await makeMembro("Segundo");
    const r = await buscarMembrosParaAutocomplete("", comoUsuario("ADMIN"));
    expect(r).toHaveLength(2);
  });
});

describe("buscarMembrosParaAutocomplete — contrato", () => {
  it("limita o número de resultados", async () => {
    for (let i = 0; i < 15; i++) await makeMembro(`Membro ${String(i).padStart(2, "0")}`);
    const r = await buscarMembrosParaAutocomplete("Membro", comoUsuario("ADMIN"));
    expect(r.length).toBeLessThanOrEqual(10);
  });

  it("ordena por nome", async () => {
    await makeMembro("Zacarias");
    await makeMembro("Ana");
    const r = await buscarMembrosParaAutocomplete("", comoUsuario("ADMIN"));
    expect(r.map((m) => m.nome)).toEqual(["Ana", "Zacarias"]);
  });

  it("devolve só id, nome e tipo — nunca email ou telefone", async () => {
    await prismaTest.membro.create({
      data: {
        nome: "Com Contato",
        tipo: "MEMBRO_ATIVO",
        email: "contato@igreja.local",
        telefone: "(11) 90000-0000",
      },
    });
    const r = await buscarMembrosParaAutocomplete("Com", comoUsuario("ADMIN"));
    expect(Object.keys(r[0]).sort()).toEqual(["id", "nome", "tipo"]);
  });
});

describe("busca por nome acentuado", () => {
  it("encontra nome acentuado gravado em maiúsculas", async () => {
    // `q.toLowerCase()` transformava "Érica" em "érica", que não casa com
    // "ÉRICA" no `LIKE` do better-sqlite3: ele dobra o caso só para ASCII.
    // Verificado contra o runtime real, não contra o CLI do sqlite3, cuja build
    // dobra acentuados e mascarava o problema.
    await prismaTest.membro.create({
      data: { nome: "ÉRICA SOUZA", tipo: "MEMBRO_ATIVO" },
    });
    const r = await buscarMembrosParaAutocomplete("Érica", comoUsuario("ADMIN"));
    expect(r).toHaveLength(1);
  });

  it("continua insensível a maiúsculas em nome sem acento", async () => {
    await makeMembro("Maria Aparecida");
    const r = await buscarMembrosParaAutocomplete("maria", comoUsuario("ADMIN"));
    expect(r).toHaveLength(1);
  });
});
