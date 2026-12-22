/**
 * Detalhe interno de falha de upload não sai pela API (Fase 23 — A10/F-15).
 *
 * Antes, `POST /api/uploads` gravava em `rejectionDetails` a `stack`, o
 * endpoint do S3, o bucket e a chave quando o envio ao staging falhava, e
 * `GET /api/uploads/:id` devolvia esse JSON inteiro para o navegador, também
 * em produção.
 *
 * Agora: FAILED responde só o motivo; REJECTED continua com os detalhes que o
 * usuário entende (MIME declarado e detectado, ameaça encontrada).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const upload = vi.hoisted(() => ({ atual: null as Record<string, unknown> | null }));

vi.mock("~/lib/session.server", () => ({
  getUserFromRequest: async () => ({ id: "u1", nome: "A", cargo: "ADMIN", isDiscipulador: false, ministeriosLiderados: [] }),
}));
vi.mock("~/db/prisma.server", () => ({
  prisma: { upload: { findUnique: async () => upload.atual } },
}));
vi.mock("~/lib/storage/acesso.server", () => ({ podeVerUpload: async () => true }));

const { loader } = await import("./uploads.$id");

function req() {
  return new Request("http://localhost/api/uploads/up-1");
}

async function corpo(): Promise<{ status: number; json: Record<string, unknown> }> {
  const r = (await loader({ request: req(), params: { id: "up-1" } } as never)) as {
    data: Record<string, unknown>;
    init: { status: number };
  };
  return { status: r.init.status, json: r.data };
}

const base = { id: "up-1", deletedAt: null, storageKeyPrefix: "x", bucket: "b" };

beforeEach(() => {
  upload.atual = null;
});

describe("GET /api/uploads/:id não expõe detalhe interno (A10)", () => {
  it("FAILED: responde o motivo, sem stack, endpoint, bucket nem chave", async () => {
    upload.atual = {
      ...base,
      status: "FAILED",
      rejectionReason: "staging_upload_failed",
      rejectionDetails: JSON.stringify({
        message: "connect ECONNREFUSED 10.0.0.5:3900",
        stack: "Error: connect ECONNREFUSED\n    at TCPConnectWrap.afterConnect",
        endpoint: "http://10.0.0.5:3900",
        bucket: "igreja-conect-staging",
        key: "u1/up-1/original",
      }),
    };
    const { status, json } = await corpo();
    expect(status).toBe(500);
    expect(json.reason).toBe("staging_upload_failed");
    const texto = JSON.stringify(json);
    for (const vazamento of ["stack", "10.0.0.5", "igreja-conect-staging", "ECONNREFUSED", "u1/up-1"]) {
      expect(texto).not.toContain(vazamento);
    }
  });

  it("REJECTED: mantém o MIME e a ameaça, que explicam a recusa", async () => {
    upload.atual = {
      ...base,
      status: "REJECTED",
      rejectionReason: "mime_mismatch",
      rejectionDetails: JSON.stringify({ declared: "image/png", detected: "application/x-msdownload" }),
    };
    const { status, json } = await corpo();
    expect(status).toBe(410);
    expect(json.details).toEqual({ declared: "image/png", detected: "application/x-msdownload" });
  });

  it("REJECTED: campo fora da lista não passa", async () => {
    upload.atual = {
      ...base,
      status: "REJECTED",
      rejectionReason: "virus_detected",
      rejectionDetails: JSON.stringify({ scanner: "clamav", threat: "Eicar-Test", stack: "x", endpoint: "y" }),
    };
    const { json } = await corpo();
    expect(json.details).toEqual({ scanner: "clamav", threat: "Eicar-Test" });
  });
});
