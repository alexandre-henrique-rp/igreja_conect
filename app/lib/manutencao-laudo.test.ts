/**
 * Testes do laudo técnico obrigatório na baixa por perda (Fase 10 / A6).
 *
 * A RN-EST-05 exige upload do laudo anexado a `ManutencaoAtivo.urlLaudoTecnico`,
 * mas `baixaPorPerda` recebia apenas `{ motivo }` e o campo nunca era
 * preenchido. A baixa é **terminal** e tira um bem do patrimônio: sem laudo, não
 * há comprovação de que o equipamento foi realmente inutilizado.
 *
 * Validar só a presença do id não basta — bastaria informar o id de um upload
 * alheio. O service confere dono, status e tipo.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../tests/helpers/db";
import type { SessionUser } from "./session.types";

let cleanup: () => Promise<void>;
let baixaPorPerda: typeof import("./manutencao.server").baixaPorPerda;

beforeAll(async () => {
  cleanup = await setupTestDb();
  vi.resetModules();
  baixaPorPerda = (await import("./manutencao.server")).baixaPorPerda;
});

afterAll(async () => {
  await cleanup();
});

beforeEach(async () => {
  await prismaTest.manutencaoAtivo.deleteMany();
  await prismaTest.movimentacaoEstoque.deleteMany();
  await prismaTest.itemEstoque.deleteMany();
  await prismaTest.upload.deleteMany();
  await prismaTest.membro.updateMany({ data: { discipuladorId: null } });
  await prismaTest.membro.deleteMany();
});

const MOTIVO = "Queda do equipamento durante o transporte, sem conserto possível.";

/** Admin autenticado; só ADMIN dá baixa por perda. */
async function makeAdmin(): Promise<SessionUser> {
  const m = await prismaTest.membro.create({
    data: { nome: "Admin", tipo: "MEMBRO_ATIVO", cargo: "ADMIN" },
  });
  return { id: m.id, nome: "Admin", cargo: "ADMIN", isDiscipulador: false, ministeriosLiderados: [] };
}

/** Item patrimoniado disponível, que é o estado de partida da baixa. */
async function makePatrimonio() {
  return prismaTest.itemEstoque.create({
    data: {
      nome: "Projetor",
      tipo: "PATRIMONIO",
      quantidade: 1,
      statusPatrimonio: "DISPONIVEL",
      ativo: true,
    },
  });
}

async function makeUpload(opts: {
  userId: string | null;
  status?: string;
  kind?: string;
  deletedAt?: Date | null;
}) {
  return prismaTest.upload.create({
    data: {
      userId: opts.userId,
      kind: opts.kind ?? "document",
      status: (opts.status ?? "READY") as never,
      deletedAt: opts.deletedAt ?? null,
      originalFilename: "laudo.pdf",
      declaredMime: "application/pdf",
      sizeBytes: 1024,
      bucket: "igreja-conect-docs",
      storageKeyPrefix: "manutencao/abc123",
      ext: "pdf",
    },
  });
}

/** Lê o status da Response lançada. */
async function statusDe(fn: () => Promise<unknown>): Promise<number> {
  try {
    await fn();
    throw new Error("deveria ter lançado");
  } catch (e) {
    if (e instanceof Response) return e.status;
    throw e;
  }
}

describe("baixaPorPerda — laudo obrigatório (RN-EST-05)", () => {
  it("grava a URL do laudo na manutenção", async () => {
    const admin = await makeAdmin();
    const item = await makePatrimonio();
    const laudo = await makeUpload({ userId: admin.id });

    await baixaPorPerda(item.id, { motivo: MOTIVO, laudoUploadId: laudo.id }, admin);

    const manutencao = await prismaTest.manutencaoAtivo.findFirst({
      where: { itemEstoqueId: item.id },
    });
    expect(manutencao?.foiPerdaTotal).toBe(true);
    expect(manutencao?.urlLaudoTecnico).toBe("igreja-conect-docs/manutencao/abc123.pdf");
  });

  it("recusa laudo inexistente", async () => {
    const admin = await makeAdmin();
    const item = await makePatrimonio();

    expect(
      await statusDe(() =>
        baixaPorPerda(
          item.id,
          { motivo: MOTIVO, laudoUploadId: "00000000-0000-4000-8000-000000000000" },
          admin,
        ),
      ),
    ).toBe(404);
  });

  it("recusa laudo ainda em processamento", async () => {
    // Enquanto o pipeline não termina, não há garantia de que o arquivo é o que
    // diz ser: o MIME real só é conhecido depois da verificação.
    const admin = await makeAdmin();
    const item = await makePatrimonio();
    const laudo = await makeUpload({ userId: admin.id, status: "PROCESSING" });

    expect(
      await statusDe(() =>
        baixaPorPerda(item.id, { motivo: MOTIVO, laudoUploadId: laudo.id }, admin),
      ),
    ).toBe(409);
  });

  it("recusa laudo de outro usuário", async () => {
    // Sem esta checagem, bastaria informar o id de um upload alheio.
    const admin = await makeAdmin();
    const item = await makePatrimonio();
    const outro = await prismaTest.membro.create({
      data: { nome: "Outro", tipo: "MEMBRO_ATIVO" },
    });
    const laudo = await makeUpload({ userId: outro.id });

    expect(
      await statusDe(() =>
        baixaPorPerda(item.id, { motivo: MOTIVO, laudoUploadId: laudo.id }, admin),
      ),
    ).toBe(403);
  });

  it("recusa laudo apagado", async () => {
    const admin = await makeAdmin();
    const item = await makePatrimonio();
    const laudo = await makeUpload({ userId: admin.id, deletedAt: new Date() });

    expect(
      await statusDe(() =>
        baixaPorPerda(item.id, { motivo: MOTIVO, laudoUploadId: laudo.id }, admin),
      ),
    ).toBe(404);
  });

  it("recusa arquivo que não é documento nem imagem", async () => {
    const admin = await makeAdmin();
    const item = await makePatrimonio();
    const laudo = await makeUpload({ userId: admin.id, kind: "audio" });

    expect(
      await statusDe(() =>
        baixaPorPerda(item.id, { motivo: MOTIVO, laudoUploadId: laudo.id }, admin),
      ),
    ).toBe(400);
  });

  it("aceita imagem como laudo (foto do laudo impresso)", async () => {
    const admin = await makeAdmin();
    const item = await makePatrimonio();
    const laudo = await makeUpload({ userId: admin.id, kind: "image" });

    await baixaPorPerda(item.id, { motivo: MOTIVO, laudoUploadId: laudo.id }, admin);

    const manutencao = await prismaTest.manutencaoAtivo.findFirst({
      where: { itemEstoqueId: item.id },
    });
    expect(manutencao?.urlLaudoTecnico).toBeTruthy();
  });

  it("não baixa o item quando o laudo é recusado", async () => {
    // A validação acontece antes da transação, então o item não pode ter
    // mudado de status.
    const admin = await makeAdmin();
    const item = await makePatrimonio();

    await statusDe(() =>
      baixaPorPerda(
        item.id,
        { motivo: MOTIVO, laudoUploadId: "00000000-0000-4000-8000-000000000000" },
        admin,
      ),
    );

    const depois = await prismaTest.itemEstoque.findUnique({ where: { id: item.id } });
    expect(depois?.statusPatrimonio).toBe("DISPONIVEL");
    expect(depois?.ativo).toBe(true);
  });
});
