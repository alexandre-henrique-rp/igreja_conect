/**
 * Formulários de evento e célula não entregam o cadastro a quem não pode usá-los
 * (Fase 19 — achado #1 da auditoria de patrimônio, eventos e células).
 *
 * Os loaders de `/app/eventos/novo`, `/app/celulas/novo` e
 * `/app/celulas/:id/editar` não checavam cargo e listavam os membros da igreja
 * (nome e id) para preencher "Responsável" e "Líder". Qualquer sessão — até de
 * membro sem cargo — lia o cadastro abrindo a página ou o `.data` dela. Só o
 * salvar era barrado, no service.
 *
 * Agora o loader aplica a mesma regra de escrita do service antes de consultar
 * o banco.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../../tests/helpers/db";
import type { SessionUser } from "~/lib/session.types";

type Loader = (args: never) => Promise<unknown>;
let loaders: Record<string, Loader>;

let cleanup: () => Promise<void>;
let celulaId = "";

beforeAll(async () => {
  cleanup = await setupTestDb("formularios_rbac");
  vi.resetModules();
  loaders = {
    "eventos.novo": (await import("./eventos.novo")).loader as Loader,
    "celulas.novo": (await import("./celulas.novo")).loader as Loader,
    "celulas.$id.editar": (await import("./celulas.$id.editar")).loader as Loader,
  };
});

afterAll(async () => {
  await cleanup();
});

beforeEach(async () => {
  await prismaTest.membroCelula.deleteMany();
  await prismaTest.celula.deleteMany();
  await prismaTest.membro.updateMany({ data: { discipuladorId: null } });
  await prismaTest.membro.deleteMany();
  await prismaTest.membro.create({ data: { nome: "Nome Do Cadastro", tipo: "MEMBRO_ATIVO" } });
  celulaId = (await prismaTest.celula.create({ data: { nome: "Célula Centro" } })).id;
});

async function sessao(cargo: string | null): Promise<SessionUser> {
  const m = await prismaTest.membro.create({
    data: { nome: `Sessão ${cargo}`, tipo: "MEMBRO_ATIVO", cargo: cargo as never },
  });
  return { id: m.id, nome: m.nome, cargo, isDiscipulador: false, ministeriosLiderados: [] };
}

function args(user: SessionUser) {
  return {
    request: new Request("http://localhost/app/x"),
    params: { id: celulaId },
    context: { get: () => user },
  } as never;
}

async function resultado(rota: string, user: SessionUser) {
  try {
    return { status: 200, corpo: JSON.stringify(await loaders[rota]!(args(user))) };
  } catch (e) {
    if (e instanceof Response) return { status: e.status, corpo: "" };
    throw e;
  }
}

const ROTAS = ["eventos.novo", "celulas.novo", "celulas.$id.editar"];

describe.each(ROTAS)("%s — loader", (rota) => {
  // Fase 24 (decisão 2): LIDER_MINISTERIO cria eventos. Em células segue só
  // leitura.
  const barrados = rota === "eventos.novo" ? [null, "FINANCEIRO"] : [null, "FINANCEIRO", "LIDER_MINISTERIO"];
  it.each(barrados)(
    "cargo %s: 403 e nenhum nome do cadastro",
    async (cargo) => {
      const r = await resultado(rota, await sessao(cargo));
      expect(r.status).toBe(403);
      expect(r.corpo).not.toContain("Nome Do Cadastro");
    },
  );

  if (rota === "eventos.novo") {
    it("LIDER_MINISTERIO abre o formulário, mas só com os membros do seu escopo", async () => {
      const r = await resultado(rota, await sessao("LIDER_MINISTERIO"));
      expect(r.status).toBe(200);
      expect(r.corpo).not.toContain("Nome Do Cadastro");
    });
  }

  it.each(["ADMIN", "PASTOR", "SECRETARIO"])("%s abre o formulário", async (cargo) => {
    const r = await resultado(rota, await sessao(cargo));
    expect(r.status).toBe(200);
    expect(r.corpo).toContain("Nome Do Cadastro");
  });
});
