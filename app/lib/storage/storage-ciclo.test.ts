/**
 * Ciclo de vida dos arquivos (Fase 24 — A6, A7, A8, A9, A12 e A13 da auditoria).
 *
 * Antes:
 * - A6: arquivo excluído ficava no storage para sempre. A exclusão marca
 *   `retentionUntil` (30 dias), mas a fila `media.cleanup` não tinha consumidor;
 * - A7: vídeo até 5 GB e áudio até 200 MB eram aceitos, mas o worker recusa
 *   acima de 100 MB, então esses envios sempre terminavam DEAD; o staging não
 *   era apagado quando o processamento desistia;
 * - A8: job RUNNING durante um restart ficava RUNNING para sempre, e o upload
 *   preso em "processando"; o upload virava FAILED já na primeira tentativa,
 *   e a tela parava de esperar enquanto o worker ainda ia tentar de novo;
 * - A9: as variants saíam sempre em WebP, gravadas como .jpg/.png/.gif;
 * - A12: a URL assinada de arquivo excluído continuava servindo o arquivo;
 * - A13: a lista de tipos aceitos tinha tipos que a detecção nunca reconhece
 *   (doc, xls, txt, csv), e o comprovante fotografado (JPEG enviado como
 *   documento) era sempre recusado.
 *
 * Usa o driver local de storage numa pasta temporária.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../../tests/helpers/db";

let cleanup: () => Promise<void>;
let pasta = "";
let jobs: typeof import("./jobs.server");
let limpeza: typeof import("./limpeza.server");
let local: typeof import("./local.server");
let variants: typeof import("./image-variants.server");
let magic: typeof import("./magic-bytes.server");
let config: typeof import("./config.server");
let worker: typeof import("./worker.server");
let files: typeof import("../../routes/api/files.$bucket.$");
let signed: typeof import("./local-signed-url.server");

beforeAll(async () => {
  pasta = mkdtempSync(path.join(tmpdir(), "ic-storage-"));
  process.env.STORAGE_PROVIDER = "local";
  process.env.STORAGE_LOCAL_DIR = pasta;
  cleanup = await setupTestDb("storage_ciclo");
  vi.resetModules();
  jobs = await import("./jobs.server");
  limpeza = await import("./limpeza.server");
  local = await import("./local.server");
  variants = await import("./image-variants.server");
  magic = await import("./magic-bytes.server");
  config = await import("./config.server");
  worker = await import("./worker.server");
  files = await import("../../routes/api/files.$bucket.$");
  signed = await import("./local-signed-url.server");
});

afterAll(async () => {
  await cleanup();
  rmSync(pasta, { recursive: true, force: true });
});

beforeEach(async () => {
  await prismaTest.job.deleteMany();
  await prismaTest.membro.updateMany({ data: { avatarUploadId: null } });
  await prismaTest.upload.deleteMany();
});

async function existe(bucket: string, key: string): Promise<boolean> {
  return (await local.localGetObject(bucket, key)) !== null;
}

async function gravar(bucket: string, key: string) {
  await local.localPutObject({ bucket, key, body: Buffer.from("x"), contentType: "image/png" });
}

async function png(w = 8, h = 8): Promise<Buffer> {
  return sharp({ create: { width: w, height: h, channels: 3, background: "#369" } }).png().toBuffer();
}

describe("A8: job interrompido por restart volta para a fila", () => {
  it("RUNNING com tentativas sobrando volta a PENDING; sem tentativas vira DEAD", async () => {
    const a = await prismaTest.job.create({
      data: { queue: "media.process", payload: "{}", status: "RUNNING", attempts: 1, maxAttempts: 3 },
    });
    const b = await prismaTest.job.create({
      data: { queue: "media.process", payload: "{}", status: "RUNNING", attempts: 3, maxAttempts: 3 },
    });
    const c = await prismaTest.job.create({
      data: { queue: "media.process", payload: "{}", status: "DONE", attempts: 1 },
    });
    expect(await jobs.recuperarJobsInterrompidos()).toBe(2);
    const por = async (id: string) => (await prismaTest.job.findUnique({ where: { id } }))!.status;
    expect(await por(a.id)).toBe("PENDING");
    expect(await por(b.id)).toBe("DEAD");
    expect(await por(c.id)).toBe("DONE");
  });

  it("markJobFailed diz se ainda vai tentar", async () => {
    const j = await prismaTest.job.create({
      data: { queue: "media.process", payload: "{}", status: "RUNNING", attempts: 1, maxAttempts: 2 },
    });
    expect(await jobs.markJobFailed(j.id, "x")).toBe("PENDING");
    await prismaTest.job.update({ where: { id: j.id }, data: { attempts: 2 } });
    expect(await jobs.markJobFailed(j.id, "x")).toBe("DEAD");
  });
});

describe("A7/A8: falha no processamento", () => {
  async function uploadComJob(attempts: number) {
    const u = await prismaTest.upload.create({
      data: {
        kind: "image",
        originalFilename: "a.png",
        declaredMime: "image/png",
        sizeBytes: 10,
        bucket: config.STORAGE_CONFIG.buckets.staging,
        storageKeyPrefix: crypto.randomUUID(),
      },
    });
    const stagingKey = `${u.storageKeyPrefix}/original`;
    // Sem o arquivo no staging, o download falha: é a falha simulada.
    const j = await prismaTest.job.create({
      data: { queue: "media.process", payload: "{}", status: "RUNNING", attempts, maxAttempts: 3 },
    });
    const payload = {
      uploadId: u.id,
      stagingBucket: config.STORAGE_CONFIG.buckets.staging,
      stagingKey,
      kind: "image" as const,
      declaredMime: "image/png",
      sizeBytes: 10,
    };
    return { u, j, payload, stagingKey };
  }

  it("com tentativa sobrando, o upload segue em processamento (a tela continua esperando)", async () => {
    const { u, j, payload } = await uploadComJob(1);
    await worker.processJob(j.id, payload);
    expect((await prismaTest.upload.findUnique({ where: { id: u.id } }))!.status).not.toBe("FAILED");
  });

  it("na última tentativa, o upload vira FAILED e o staging é apagado", async () => {
    const { u, j, payload, stagingKey } = await uploadComJob(3);
    // Staging existe, mas o tamanho declarado passa do limite: falha certa.
    await gravar(config.STORAGE_CONFIG.buckets.staging, stagingKey);
    await worker.processJob(j.id, { ...payload, sizeBytes: worker.LIMITE_DO_WORKER + 1 });
    expect((await prismaTest.upload.findUnique({ where: { id: u.id } }))!.status).toBe("FAILED");
    expect(await existe(config.STORAGE_CONFIG.buckets.staging, stagingKey)).toBe(false);
  });

  it("nenhum tipo aceita arquivo maior que o worker processa (vídeo 100 MB)", () => {
    for (const [kind, max] of Object.entries(config.STORAGE_CONFIG.maxSize)) {
      expect(max, kind).toBeLessThanOrEqual(worker.LIMITE_DO_WORKER);
    }
    expect(config.STORAGE_CONFIG.maxSize.video).toBe(100 * 1024 * 1024);
  });
});

describe("A6: arquivo excluído é apagado do storage ao fim da retenção", () => {
  async function excluido(retencao: Date | null, kind = "image") {
    const prefix = crypto.randomUUID();
    const bucket = config.STORAGE_CONFIG.buckets.images;
    const u = await prismaTest.upload.create({
      data: {
        kind,
        originalFilename: "Foto de Maria Silva.png",
        declaredMime: "image/png",
        sizeBytes: 10,
        bucket,
        ext: ".png",
        status: "READY",
        storageKeyPrefix: prefix,
        deletedAt: retencao ? new Date("2026-01-01T00:00:00Z") : null,
        retentionUntil: retencao,
      },
    });
    const chaves = [`${prefix}.png`, `lg/${prefix}.png`, `md/${prefix}.png`, `sm/${prefix}.png`];
    for (const k of chaves) await gravar(bucket, k);
    return { u, bucket, chaves };
  }

  const agora = new Date("2026-03-01T00:00:00Z");

  it("retenção vencida: apaga original e variants, marca purgedAt e tira o nome do arquivo", async () => {
    const { u, bucket, chaves } = await excluido(new Date("2026-02-01T00:00:00Z"));
    expect(await limpeza.limparUploadsVencidos(agora)).toBe(1);
    for (const k of chaves) expect(await existe(bucket, k), k).toBe(false);
    const depois = (await prismaTest.upload.findUnique({ where: { id: u.id } }))!;
    expect(depois.purgedAt).not.toBeNull();
    expect(depois.originalFilename).not.toContain("Maria");
  });

  it("retenção ainda correndo ou arquivo não excluído: nada muda", async () => {
    const correndo = await excluido(new Date("2026-04-01T00:00:00Z"));
    const ativo = await excluido(null);
    expect(await limpeza.limparUploadsVencidos(agora)).toBe(0);
    for (const k of correndo.chaves) expect(await existe(correndo.bucket, k)).toBe(true);
    for (const k of ativo.chaves) expect(await existe(ativo.bucket, k)).toBe(true);
  });

  it("rodar de novo não reprocessa o que já foi apagado", async () => {
    await excluido(new Date("2026-02-01T00:00:00Z"));
    await limpeza.limparUploadsVencidos(agora);
    expect(await limpeza.limparUploadsVencidos(agora)).toBe(0);
  });
});

describe("A9: variants no formato do original", () => {
  it("PNG gera PNG e JPEG gera JPEG, com o content-type certo", async () => {
    const fonte = await png(1500, 1000);
    for (const v of await variants.generateImageVariants(fonte, "image/png")) {
      expect(magic.detectMimeFromBuffer(v.buffer).mime).toBe("image/png");
      expect(v.contentType).toBe("image/png");
    }
    const jpeg = await sharp(fonte).jpeg().toBuffer();
    for (const v of await variants.generateImageVariants(jpeg, "image/jpeg")) {
      expect(magic.detectMimeFromBuffer(v.buffer).mime).toBe("image/jpeg");
    }
  });

  it("recusa imagem acima do limite de pixels", async () => {
    const lado = Math.ceil(Math.sqrt(variants.LIMITE_DE_PIXELS)) + 1;
    const grande = await sharp({ create: { width: lado, height: lado, channels: 3, background: "#000" } })
      .png({ compressionLevel: 1 })
      .toBuffer();
    await expect(variants.generateImageVariants(grande, "image/png")).rejects.toThrow();
  });
});

describe("A13: tipos aceitos são os que a detecção reconhece", () => {
  it("todo MIME da lista de aceitos pode ser produzido pela detecção", () => {
    for (const [kind, mimes] of Object.entries(magic.ALLOWED_MIMES)) {
      for (const m of mimes) expect(magic.MIMES_DETECTAVEIS, `${kind}: ${m}`).toContain(m);
    }
  });

  it("comprovante fotografado (JPEG como documento) é aceito", () => {
    expect(magic.isMimeAllowedForKind("document", "image/jpeg")).toBe(true);
    expect(magic.isMimeAllowedForKind("document", "image/png")).toBe(true);
  });

  it("vídeo .mov do celular é reconhecido como QuickTime", () => {
    const mov = Buffer.from([0, 0, 0, 0x14, 0x66, 0x74, 0x79, 0x70, 0x71, 0x74, 0x20, 0x20, 0, 0, 0, 0]);
    expect(magic.detectMimeFromBuffer(mov)).toEqual({ mime: "video/quicktime", ext: ".mov" });
    const mp4 = Buffer.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0]);
    expect(magic.detectMimeFromBuffer(mp4).mime).toBe("video/mp4");
  });
});

describe("A12: /api/files não serve arquivo excluído e não deixa o navegador executar", () => {
  async function servir(upload: { bucket: string; key: string }) {
    const url = new URL(
      await signed.getLocalSignedPreviewUrl({ bucket: upload.bucket, key: upload.key }),
      "http://localhost",
    );
    const request = new Request(url);
    const [, , , bucket, ...resto] = url.pathname.split("/");
    return (await files.loader({ request, params: { bucket, "*": resto.join("/") } } as never)) as Response & {
      init?: { status: number };
    };
  }

  async function arquivo(deletado: boolean) {
    const prefix = crypto.randomUUID();
    const bucket = config.STORAGE_CONFIG.buckets.images;
    await prismaTest.upload.create({
      data: {
        id: prefix,
        kind: "image",
        originalFilename: "a.png",
        declaredMime: "image/png",
        sizeBytes: 1,
        bucket,
        ext: ".png",
        status: "READY",
        storageKeyPrefix: prefix,
        deletedAt: deletado ? new Date() : null,
      },
    });
    await gravar(bucket, `md/${prefix}.png`);
    return { bucket, key: `md/${prefix}.png` };
  }

  it("arquivo ativo: 200 com nosniff e CSP sandbox", async () => {
    const r = await servir(await arquivo(false));
    expect(r.status).toBe(200);
    expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(r.headers.get("Content-Security-Policy")).toMatch(/sandbox/);
  });

  it("arquivo excluído: 404 mesmo com URL assinada válida", async () => {
    const r = await servir(await arquivo(true));
    expect(r.init?.status ?? r.status).toBe(404);
  });
});
