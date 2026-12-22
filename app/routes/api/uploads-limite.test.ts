/**
 * `POST /api/uploads` recusa corpo grande antes de ler (Fase 24 — A7).
 *
 * Antes, `request.formData()` lia o corpo inteiro para a memória e só depois o
 * tamanho do arquivo era comparado com o limite: um envio de 5 GB ocupava a
 * memória do único processo Node.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("~/lib/session.server", () => ({
  getUserFromRequest: async () => ({ id: "u1", nome: "A", cargo: "ADMIN", isDiscipulador: false, ministeriosLiderados: [] }),
}));
vi.mock("~/db/prisma.server", () => ({ prisma: {} }));
vi.mock("~/lib/storage/acesso.server", () => ({ podeEnviarUpload: () => true }));

const { action } = await import("./uploads");

function corpoDe(bytes: number, declarado: boolean) {
  let enviados = 0;
  const pedaco = new Uint8Array(1024 * 1024);
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (enviados >= bytes) return c.close();
      enviados += pedaco.length;
      c.enqueue(pedaco);
    },
  });
  const headers = new Headers({ "content-type": "multipart/form-data; boundary=x" });
  if (declarado) headers.set("content-length", String(bytes));
  return { request: new Request("http://localhost/api/uploads", { method: "POST", body, headers, duplex: "half" } as RequestInit), lidos: () => enviados };
}

async function status(request: Request) {
  const r = (await action({ request, params: {}, context: {} } as never)) as { init?: { status: number } };
  return r.init?.status;
}

describe("POST /api/uploads limita o corpo (A7)", () => {
  it("Content-Length acima do limite: 413 sem ler o corpo", async () => {
    const { request, lidos } = corpoDe(300 * 1024 * 1024, true);
    expect(await status(request)).toBe(413);
    expect(lidos()).toBeLessThan(5 * 1024 * 1024);
  });

  it("sem Content-Length: para de ler ao passar do limite", async () => {
    const { request, lidos } = corpoDe(300 * 1024 * 1024, false);
    expect(await status(request)).toBe(413);
    expect(lidos()).toBeLessThan(110 * 1024 * 1024);
  });
});
