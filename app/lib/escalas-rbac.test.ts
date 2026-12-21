/**
 * RBAC de escrita em escalas (Fase 14 — decisão 3a).
 *
 * A matriz de RBAC dá ✅ (escrita) ao SECRETÁRIO em Cultos/Escalas, mas
 * `assertPodeEscrever` só aceitava ADMIN, PASTOR e LIDER_MINISTERIO —
 * o SECRETARIO ficava apenas em `CARGO_LEITURA`. O comentário no topo do
 * arquivo repetia a mesma restrição, então código e comentário concordavam
 * entre si e discordavam do documento que a igreja aprovou.
 *
 * Decisão: montar escala é trabalho de secretaria. O SECRETARIO escreve, e como
 * é um perfil da igreja inteira (não de um ministério específico), passa em
 * `assertPodeGerenciarMinisterio` como ADMIN e PASTOR — sem exigir vínculo.
 */
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { prismaTest, setupTestDb } from "../../tests/helpers/db";
import type { SessionUser } from "./session.types";
import type { CriarEscalaInput } from "./escalas.server";

let cleanup: () => Promise<void>;
let criarEscala: typeof import("./escalas.server").criarEscala;

beforeAll(async () => {
  cleanup = await setupTestDb("escalas_rbac");
  vi.resetModules();
  const mod = await import("./escalas.server");
  criarEscala = mod.criarEscala;
});

afterAll(async () => {
  await cleanup();
});

let ministerioId = "";

beforeEach(async () => {
  await prismaTest.escalaVoluntario.deleteMany();
  await prismaTest.escala.deleteMany();
  await prismaTest.ministerioMembro.deleteMany();
  await prismaTest.membro.deleteMany();
  await prismaTest.ministerio.deleteMany();
  const m = await prismaTest.ministerio.create({ data: { nome: "Louvor" } });
  ministerioId = m.id;
});

/** Cria o membro de verdade: `Escala.createdById` é FK para `membros`. */
async function sessao(cargo: string | null): Promise<SessionUser> {
  const membro = await prismaTest.membro.create({
    data: {
      nome: `Usuário ${cargo ?? "sem cargo"}`,
      tipo: "MEMBRO_ATIVO",
      cargo: cargo as never,
    },
  });
  return {
    id: membro.id,
    nome: membro.nome,
    cargo,
    isDiscipulador: false,
    ministeriosLiderados: [],
  };
}

function entrada(): CriarEscalaInput {
  return {
    ministerioId,
    titulo: "Louvor — domingo",
    // `data` é string no input e vira `Date` dentro do service.
    data: "2026-03-01T00:00:00.000Z",
    local: "Templo",
    horaInicio: "19:00",
    horaFim: "21:00",
  };
}

describe("escalas — SECRETARIO escreve", () => {
  it("SECRETARIO cria escala sem precisar de vínculo com o ministério", async () => {
    const escala = await criarEscala(
      entrada(),
      await sessao("SECRETARIO"),
    );
    expect(escala.ministerioId).toBe(ministerioId);
  });

  it.each(["ADMIN", "PASTOR"])("%s continua criando escala", async (cargo) => {
    const escala = await criarEscala(
      entrada(),
      await sessao(cargo),
    );
    expect(escala.ministerioId).toBe(ministerioId);
  });

  it("FINANCEIRO segue sem escrever (a matriz lhe dá 👁)", async () => {
    await expect(
      criarEscala(
        entrada(),
        await sessao("FINANCEIRO"),
      ),
    ).rejects.toBeInstanceOf(Response);
  });

  it("sem cargo nenhum, 403", async () => {
    await expect(
      criarEscala(entrada(), await sessao(null)),
    ).rejects.toBeInstanceOf(Response);
  });

  it("LIDER_MINISTERIO sem vínculo continua barrado", async () => {
    // O líder escreve, mas só no próprio ministério — essa parte não muda.
    await expect(
      criarEscala(
        entrada(),
        await sessao("LIDER_MINISTERIO"),
      ),
    ).rejects.toBeInstanceOf(Response);
  });
});
