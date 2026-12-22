/**
 * Escritas em lançamento e vínculo de upload respeitam escopo e dono
 * (Fase 19 — F-07, A1 e A2 das auditorias).
 *
 * - F-07: a action de status fazia `update` direto, sem filtro de dízimo.
 * - A1: a rota de anexo trocava e apagava o comprovante de um DÍZIMO para o
 *   SECRETARIO.
 * - A2: as rotas de anexo e avatar aceitavam qualquer `uploadId` — de outra
 *   pessoa, de outro contexto, já excluído — e apagavam o arquivo anterior.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../tests/helpers/db";
import type { SessionUser } from "./session.types";

let cleanup: () => Promise<void>;
let lanc: typeof import("./lancamentos.server");
let membros: typeof import("./members.server");
let acesso: typeof import("./storage/acesso.server");
let NotFoundError: typeof import("./errors").NotFoundError;
let BusinessRuleError: typeof import("./errors").BusinessRuleError;

beforeAll(async () => {
  cleanup = await setupTestDb("vinculo_escopo");
  vi.resetModules();
  lanc = await import("./lancamentos.server");
  membros = await import("./members.server");
  acesso = await import("./storage/acesso.server");
  ({ NotFoundError, BusinessRuleError } = await import("./errors"));
});

afterAll(async () => {
  await cleanup();
});

let caixaId = "";
let dizimoId = "";
let ofertaId = "";
let dizimista = "";

beforeEach(async () => {
  await prismaTest.lancamento.updateMany({ data: { attachmentUploadId: null } });
  await prismaTest.membro.updateMany({ data: { avatarUploadId: null, discipuladorId: null } });
  await prismaTest.alertaDestinatario.deleteMany();
  await prismaTest.alerta.deleteMany();
  await prismaTest.lancamento.deleteMany();
  await prismaTest.upload.deleteMany();
  await prismaTest.caixa.deleteMany();
  await prismaTest.membro.deleteMany();

  caixaId = (await prismaTest.caixa.create({ data: { nome: "Geral", saldoCentavos: 0 } })).id;
  dizimista = (await prismaTest.membro.create({ data: { nome: "Dizimista", tipo: "MEMBRO_ATIVO" } })).id;
  const base = {
    tipo: "ENTRADA" as const,
    valorCentavos: 1000,
    caixaId,
    status: "PENDENTE" as const,
    dataCompetencia: new Date("2026-03-01T00:00:00.000Z"),
  };
  dizimoId = (await prismaTest.lancamento.create({
    data: { ...base, categoria: "DIZIMO", descricao: "Dízimo", membroId: dizimista },
  })).id;
  ofertaId = (await prismaTest.lancamento.create({
    data: { ...base, categoria: "OFERTA", descricao: "Oferta" },
  })).id;
});

async function sessao(cargo: string): Promise<SessionUser> {
  const m = await prismaTest.membro.create({
    data: { nome: `Sessão ${cargo}`, tipo: "MEMBRO_ATIVO", cargo: cargo as never },
  });
  return { id: m.id, nome: m.nome, cargo, isDiscipulador: false, ministeriosLiderados: [] };
}

async function upload(
  dono: SessionUser,
  over: Partial<{ kind: string; contextType: string; contextId: string | null; status: string; deletedAt: Date | null }> = {},
) {
  return prismaTest.upload.create({
    data: {
      userId: dono.id,
      kind: over.kind ?? "document",
      contextType: over.contextType ?? "lancamento.comprovante",
      contextId: over.contextId === undefined ? null : over.contextId,
      status: over.status ?? "READY",
      deletedAt: over.deletedAt ?? null,
      originalFilename: "recibo.pdf",
      declaredMime: "application/pdf",
      sizeBytes: 10,
      bucket: "teste-inexistente",
      storageKeyPrefix: crypto.randomUUID(),
      ext: ".pdf",
    },
  });
}

describe("atualizarStatusLancamento (F-07)", () => {
  it("SECRETARIO não muda status de DÍZIMO: 404", async () => {
    const sec = await sessao("SECRETARIO");
    await expect(lanc.atualizarStatusLancamento(dizimoId, "PAGO", sec)).rejects.toBeInstanceOf(NotFoundError);
    const d = await prismaTest.lancamento.findUnique({ where: { id: dizimoId } });
    expect(d!.status).toBe("PENDENTE");
  });

  it("SECRETARIO muda status de OFERTA", async () => {
    await lanc.atualizarStatusLancamento(ofertaId, "PAGO", await sessao("SECRETARIO"));
    expect((await prismaTest.lancamento.findUnique({ where: { id: ofertaId } }))!.status).toBe("PAGO");
  });

  it("FINANCEIRO muda status de DÍZIMO", async () => {
    await lanc.atualizarStatusLancamento(dizimoId, "PAGO", await sessao("FINANCEIRO"));
    expect((await prismaTest.lancamento.findUnique({ where: { id: dizimoId } }))!.status).toBe("PAGO");
  });

  it("id inexistente: 404, não 500", async () => {
    await expect(
      lanc.atualizarStatusLancamento(crypto.randomUUID(), "PAGO", await sessao("ADMIN")),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("vincularComprovante (A1, A2)", () => {
  it("SECRETARIO não troca o comprovante de um DÍZIMO e o antigo não é apagado", async () => {
    const fin = await sessao("FINANCEIRO");
    const antigo = await upload(fin, { contextId: dizimoId });
    await lanc.vincularComprovante(dizimoId, antigo.id, fin);

    const sec = await sessao("SECRETARIO");
    const novo = await upload(sec, { contextId: dizimoId });
    await expect(lanc.vincularComprovante(dizimoId, novo.id, sec)).rejects.toBeInstanceOf(NotFoundError);

    const d = await prismaTest.lancamento.findUnique({ where: { id: dizimoId } });
    expect(d!.attachmentUploadId).toBe(antigo.id);
    expect((await prismaTest.upload.findUnique({ where: { id: antigo.id } }))!.deletedAt).toBeNull();
  });

  it("upload de outra pessoa: 404", async () => {
    const outro = await upload(await sessao("ADMIN"));
    await expect(lanc.vincularComprovante(ofertaId, outro.id, await sessao("FINANCEIRO"))).rejects.toBeInstanceOf(NotFoundError);
  });

  it("upload já excluído: 404", async () => {
    const fin = await sessao("FINANCEIRO");
    const u = await upload(fin, { deletedAt: new Date() });
    await expect(lanc.vincularComprovante(ofertaId, u.id, fin)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("upload enviado como avatar não vira comprovante", async () => {
    const fin = await sessao("FINANCEIRO");
    const u = await upload(fin, { kind: "image", contextType: "membro.avatar" });
    await expect(lanc.vincularComprovante(ofertaId, u.id, fin)).rejects.toBeInstanceOf(BusinessRuleError);
  });

  it("upload enviado para outro lançamento: recusado", async () => {
    const fin = await sessao("FINANCEIRO");
    const u = await upload(fin, { contextId: dizimoId });
    await expect(lanc.vincularComprovante(ofertaId, u.id, fin)).rejects.toBeInstanceOf(BusinessRuleError);
  });

  it("upload já vinculado a outro lançamento: recusado", async () => {
    const fin = await sessao("FINANCEIRO");
    const u = await upload(fin);
    await lanc.vincularComprovante(dizimoId, u.id, fin);
    await expect(lanc.vincularComprovante(ofertaId, u.id, fin)).rejects.toBeInstanceOf(BusinessRuleError);
  });

  it("caminho feliz: vincula e faz soft-delete do anterior", async () => {
    const fin = await sessao("FINANCEIRO");
    const a = await upload(fin, { contextId: ofertaId });
    const b = await upload(fin, { contextId: ofertaId });
    await lanc.vincularComprovante(ofertaId, a.id, fin);
    const r = await lanc.vincularComprovante(ofertaId, b.id, fin);
    expect(r.substituido).toBe(a.id);
    expect((await prismaTest.lancamento.findUnique({ where: { id: ofertaId } }))!.attachmentUploadId).toBe(b.id);
    expect((await prismaTest.upload.findUnique({ where: { id: a.id } }))!.deletedAt).not.toBeNull();
  });
});

describe("vincularAvatar (A2)", () => {
  it("o comprovante de um lançamento não vira avatar de ninguém", async () => {
    const adm = await sessao("ADMIN");
    const comprovante = await upload(adm);
    await lanc.vincularComprovante(ofertaId, comprovante.id, adm);
    await expect(membros.vincularAvatar(dizimista, comprovante.id, adm)).rejects.toBeInstanceOf(BusinessRuleError);
    expect((await prismaTest.upload.findUnique({ where: { id: comprovante.id } }))!.deletedAt).toBeNull();
  });

  it("avatar enviado pelo próprio usuário é vinculado", async () => {
    const sec = await sessao("SECRETARIO");
    const foto = await upload(sec, { kind: "image", contextType: "membro.avatar", contextId: dizimista });
    await membros.vincularAvatar(dizimista, foto.id, sec);
    expect((await prismaTest.membro.findUnique({ where: { id: dizimista } }))!.avatarUploadId).toBe(foto.id);
  });

  it("FINANCEIRO não troca avatar: 403", async () => {
    const fin = await sessao("FINANCEIRO");
    const foto = await upload(fin, { kind: "image", contextType: "membro.avatar" });
    await expect(membros.vincularAvatar(dizimista, foto.id, fin)).rejects.toBeInstanceOf(Response);
  });
});

describe("acesso a upload por contexto (A4, A5)", () => {
  it("FINANCEIRO pode enviar comprovante; avatar não", async () => {
    const fin = await sessao("FINANCEIRO");
    expect(acesso.podeEnviarUpload(fin, "lancamento.comprovante")).toBe(true);
    expect(acesso.podeEnviarUpload(fin, "membro.avatar")).toBe(false);
  });

  it("sem cargo não envia nada", () => {
    const sem = { id: "x", nome: "x", cargo: null, isDiscipulador: false, ministeriosLiderados: [] };
    expect(acesso.podeEnviarUpload(sem, "lancamento.comprovante")).toBe(false);
  });

  it("SECRETARIO não vê o comprovante de um DÍZIMO; vê o de uma OFERTA", async () => {
    const fin = await sessao("FINANCEIRO");
    const cDizimo = await upload(fin);
    const cOferta = await upload(fin);
    await lanc.vincularComprovante(dizimoId, cDizimo.id, fin);
    await lanc.vincularComprovante(ofertaId, cOferta.id, fin);

    const sec = await sessao("SECRETARIO");
    expect(await acesso.podeVerUpload(cDizimo, sec)).toBe(false);
    expect(await acesso.podeVerUpload(cOferta, sec)).toBe(true);
  });

  it("FINANCEIRO vê comprovante enviado por outra pessoa", async () => {
    const adm = await sessao("ADMIN");
    const c = await upload(adm);
    await lanc.vincularComprovante(dizimoId, c.id, adm);
    expect(await acesso.podeVerUpload(c, await sessao("FINANCEIRO"))).toBe(true);
  });

  it("LIDER_MINISTERIO não vê avatar de membro fora do escopo", async () => {
    const adm = await sessao("ADMIN");
    const foto = await upload(adm, { kind: "image", contextType: "membro.avatar", contextId: dizimista });
    await membros.vincularAvatar(dizimista, foto.id, adm);
    expect(await acesso.podeVerUpload(foto, await sessao("LIDER_MINISTERIO"))).toBe(false);
    expect(await acesso.podeVerUpload(foto, await sessao("SECRETARIO"))).toBe(true);
  });

  it("upload solto (sem vínculo) só o dono vê", async () => {
    const sec = await sessao("SECRETARIO");
    const solto = await upload(sec);
    expect(await acesso.podeVerUpload(solto, sec)).toBe(true);
    expect(await acesso.podeVerUpload(solto, await sessao("ADMIN"))).toBe(false);
  });
});

