/**
 * Testes de uso único do convite (Fase 11 / M11).
 *
 * `usarConvite` buscava o token selecionando apenas `id` e `membroId`, **sem
 * olhar `usedAt` nem `expiresAt`**, e em seguida gravava a senha e marcava o
 * uso incondicionalmente.
 *
 * A checagem de "já usado" morava só em `validarConvite`, chamado antes pela
 * action. Entre a validação e o uso não havia atomicidade, então:
 *
 * - duas submissões simultâneas passavam as duas pela validação e **ambas**
 *   definiam a senha;
 * - e o próprio `usarConvite`, chamado de novo com um token já consumido,
 *   redefinia a senha sem reclamar.
 *
 * Num convite de acesso administrativo, isso significa que um link vazado
 * continua funcionando depois de usado.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../tests/helpers/db";

let cleanup: () => Promise<void>;
let criarConvite: typeof import("./convite.server").criarConvite;
let usarConvite: typeof import("./convite.server").usarConvite;
let validarConvite: typeof import("./convite.server").validarConvite;

beforeAll(async () => {
  cleanup = await setupTestDb();
  vi.resetModules();
  const mod = await import("./convite.server");
  criarConvite = mod.criarConvite;
  usarConvite = mod.usarConvite;
  validarConvite = mod.validarConvite;
});

afterAll(async () => {
  await cleanup();
});

beforeEach(async () => {
  await prismaTest.conviteToken.deleteMany();
  await prismaTest.membro.updateMany({ data: { discipuladorId: null } });
  await prismaTest.membro.deleteMany();
});

/** Cria membro com cargo e email, que é o pré-requisito do convite. */
async function makeMembroComConvite() {
  const membro = await prismaTest.membro.create({
    data: {
      nome: "Novo Secretário",
      tipo: "MEMBRO_ATIVO",
      cargo: "SECRETARIO",
      email: `convite-${Date.now()}@igreja.local`,
    },
  });
  const convite = await criarConvite(membro.id, membro.nome, "SECRETARIO");
  const token = new URL(convite.url, "http://localhost").pathname.split("/").pop()!;
  return { membro, token };
}

describe("usarConvite — uso único", () => {
  it("consome o convite e define a senha", async () => {
    const { membro, token } = await makeMembroComConvite();

    await usarConvite(token, "SenhaForte123");

    const depois = await prismaTest.membro.findUnique({ where: { id: membro.id } });
    expect(depois?.senhaHash).toBeTruthy();

    const registro = await prismaTest.conviteToken.findFirst({ where: { token } });
    expect(registro?.usedAt).not.toBeNull();
  });

  it("recusa o mesmo token na segunda vez", async () => {
    // Sem a condição `usedAt: null` no update, a segunda chamada redefinia a
    // senha em silêncio — um link vazado continuava valendo depois de usado.
    const { membro, token } = await makeMembroComConvite();

    await usarConvite(token, "PrimeiraSenha123");
    const hashApos1 = (await prismaTest.membro.findUnique({ where: { id: membro.id } }))
      ?.senhaHash;

    await expect(usarConvite(token, "SegundaSenha456")).rejects.toThrow();

    const hashApos2 = (await prismaTest.membro.findUnique({ where: { id: membro.id } }))
      ?.senhaHash;
    expect(hashApos2).toBe(hashApos1);
  });

  it("recusa token expirado mesmo sem passar por validarConvite", async () => {
    // A trava precisa estar no próprio `usarConvite`: confiar só na validação
    // feita pela action deixa a janela entre checar e usar aberta.
    const { token } = await makeMembroComConvite();
    await prismaTest.conviteToken.updateMany({
      where: { token },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    await expect(usarConvite(token, "SenhaForte123")).rejects.toThrow();
  });

  it("recusa token inexistente", async () => {
    await expect(usarConvite("nao-existe", "SenhaForte123")).rejects.toThrow();
  });

  it("validarConvite para de aceitar o token depois do uso", async () => {
    const { token } = await makeMembroComConvite();
    expect(await validarConvite(token)).not.toBeNull();

    await usarConvite(token, "SenhaForte123");

    expect(await validarConvite(token)).toBeNull();
  });

  it("duas chamadas em paralelo consomem o convite apenas uma vez", async () => {
    // O SQLite serializa escritas, então isto não reproduz corrida real de
    // banco. O que o teste garante é que a **condição** está no update: com
    // `updateMany({ where: { usedAt: null } })`, a segunda tentativa encontra
    // zero linhas, qualquer que seja a ordem de execução.
    const { membro, token } = await makeMembroComConvite();

    const resultados = await Promise.allSettled([
      usarConvite(token, "SenhaA123456"),
      usarConvite(token, "SenhaB123456"),
    ]);

    const sucessos = resultados.filter((r) => r.status === "fulfilled");
    expect(sucessos).toHaveLength(1);

    const registro = await prismaTest.conviteToken.findFirst({ where: { token } });
    expect(registro?.usedAt).not.toBeNull();
    const depois = await prismaTest.membro.findUnique({ where: { id: membro.id } });
    expect(depois?.senhaHash).toBeTruthy();
  });
});

/**
 * S4 e S11. O convite é o único jeito de redefinir senha desde a Fase 13, e o
 * caso típico é "conta comprometida → admin gera convite → membro define senha
 * nova". Três falhas tornavam isso inútil:
 * - a senha nova não derrubava as sessões existentes — a do invasor seguia
 *   válida até o teto de 30 dias;
 * - gerar um convite novo não invalidava o anterior, então um link enviado à
 *   pessoa errada continuava valendo;
 * - um convite emitido antes de o cargo ser retirado ainda definia senha.
 */
describe("usarConvite — efeitos de segurança", () => {
  it("derruba todas as sessões do membro", async () => {
    const { membro, token } = await makeMembroComConvite();
    await prismaTest.session.create({
      data: {
        membroId: membro.id,
        expiresAt: new Date(Date.now() + 86_400_000),
        absoluteExpiresAt: new Date(Date.now() + 86_400_000),
      },
    });

    await usarConvite(token, "SenhaForte123!");

    expect(await prismaTest.session.count({ where: { membroId: membro.id } })).toBe(0);
  });

  it("registra a troca de senha na auditoria", async () => {
    const { membro, token } = await makeMembroComConvite();
    await usarConvite(token, "SenhaForte123!");
    const log = await prismaTest.auditLog.findFirst({
      where: { membroId: membro.id, event: "senha.definida_via_convite" },
    });
    expect(log).not.toBeNull();
  });

  it("gerar um convite novo invalida o anterior", async () => {
    const { membro, token: antigo } = await makeMembroComConvite();
    await criarConvite(membro.id, membro.nome, "SECRETARIO");

    expect(await validarConvite(antigo)).toBeNull();
    await expect(usarConvite(antigo, "SenhaForte123!")).rejects.toThrow();
  });

  it("membro que perdeu o cargo não usa convite antigo", async () => {
    const { membro, token } = await makeMembroComConvite();
    await prismaTest.membro.update({ where: { id: membro.id }, data: { cargo: null } });

    expect(await validarConvite(token)).toBeNull();
    await expect(usarConvite(token, "SenhaForte123!")).rejects.toThrow();
    const depois = await prismaTest.membro.findUnique({ where: { id: membro.id } });
    expect(depois!.senhaHash).toBeNull();
  });
});

