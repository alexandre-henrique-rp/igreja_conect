/**
 * Teste de integração de app/routes/app/eventos.novo.tsx.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { prismaTest, setupTestDb } from "../../../tests/helpers/db";
import { hashPassword } from "~/lib/auth.server";

let cleanup: () => Promise<void>;
let loader: typeof import("./eventos.novo").loader;
let action: typeof import("./eventos.novo").action;

beforeAll(async () => {
  cleanup = await setupTestDb("eventos_novo");
  vi.resetModules();
  const mod = await import("./eventos.novo");
  loader = mod.loader;
  action = mod.action;
});

afterAll(async () => {
  await cleanup();
});

beforeEach(async () => {
  await prismaTest.escalaVoluntario.deleteMany();
  await prismaTest.escala.deleteMany();
  await prismaTest.evento.deleteMany();
  await prismaTest.membro.deleteMany();
});

function makePostRequest(data: Record<string, string>): Request {
  const formData = new FormData();
  for (const [k, v] of Object.entries(data)) {
    formData.append(k, v);
  }
  return new Request("http://localhost/app/eventos/novo", {
    method: "POST",
    body: formData,
  });
}

function getMockContext(user: any) {
  return {
    get: (key: any) => {
      return user;
    },
  };
}

async function makeAuthUser(cargo: "ADMIN" | "PASTOR" | "SECRETARIO" | null = "ADMIN"): Promise<{
  id: string;
  nome: string;
  cargo: typeof cargo;
}> {
  const m = await prismaTest.membro.create({
    data: {
      nome: "Test User Evento",
      email: `auth-${Date.now()}-${Math.random()}@igreja.local`,
      tipo: "MEMBRO_ATIVO",
      cargo,
      senhaHash: await hashPassword("senha-123"),
    },
  });
  return { id: m.id, nome: m.nome, cargo };
}


/**
 * Lê corpo e status de `data(valor, init)`, que devolve `DataWithResponseInit`
 * e não `Response`. A action usa `return data(...)` para que o componente leia
 * `actionData.errors` direto, sem precisar de `.json()`.
 */
function resultData(res: unknown): any {
  return (res as { data?: unknown }).data ?? res;
}

function resultStatus(res: unknown): number | undefined {
  return (res as { init?: { status?: number } }).init?.status;
}

/** Estreita para `Response` no caminho de redirect. */
function comoResponse(res: unknown): Response {
  if (!(res instanceof Response)) throw new Error("esperava Response (redirect)");
  return res;
}

describe("eventos.novo — loader", () => {
  it("carrega a lista de membros com sucesso", async () => {
    const user = await makeAuthUser("ADMIN");
    const context = getMockContext(user);

    const m1 = await prismaTest.membro.create({
      data: { nome: "Líder de Eventos", cargo: "SECRETARIO", tipo: "MEMBRO_ATIVO" },
    });

    const res = await loader({
      request: new Request("http://localhost/app/eventos/novo"),
      params: {},
      context,
    } as any);

    expect(res.membros.length).toBeGreaterThanOrEqual(2); // O auth user e o m1
    expect(res.membros.some((m) => m.id === m1.id)).toBe(true);
  });
});

describe("eventos.novo — action", () => {
  it("sucesso: cria um novo evento", async () => {
    const user = await makeAuthUser("ADMIN");
    const context = getMockContext(user);

    const responsavel = await prismaTest.membro.create({
      data: { nome: "Responsável Técnico", cargo: "SECRETARIO", tipo: "MEMBRO_ATIVO" },
    });

    const payload = {
      titulo: "Retiro de Jovens",
      descricao: "Um retiro espetacular no final de semana",
      tipo: "RETIRO",
      status: "PUBLICADO",
      dataInicio: "2026-08-15",
      horaInicio: "08:00",
      dataFim: "2026-08-17",
      horaFim: "18:00",
      local: "Recanto das Palmeiras",
      responsavelId: responsavel.id,
    };

    const request = makePostRequest(payload);
    const response = comoResponse(await action({ request, params: {}, context } as any));

    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/app/eventos");

    const eventos = await prismaTest.evento.findMany({
      where: { titulo: "Retiro de Jovens" },
    });

    expect(eventos.length).toBe(1);
    expect(eventos[0].tipo).toBe("RETIRO");
    expect(eventos[0].status).toBe("PUBLICADO");
    expect(eventos[0].local).toBe("Recanto das Palmeiras");
    expect(eventos[0].responsavelId).toBe(responsavel.id);
  });

  /**
   * #2 da auditoria. A data e a hora eram concatenadas em
   * `"YYYY-MM-DDTHH:MM:00"` e passadas a `new Date`, que interpreta no fuso do
   * processo. Em produção (Docker em UTC) a vigília à 01:30 de 01/06 virava
   * 22:30 de 31/05 em Brasília.
   */
  it("grava o horário como hora de São Paulo, qualquer que seja o fuso do servidor", async () => {
    const user = await makeAuthUser("ADMIN");
    const response = comoResponse(
      await action({
        request: makePostRequest({
          titulo: "Vigília",
          tipo: "ESPECIAL",
          status: "PUBLICADO",
          dataInicio: "2025-06-01",
          horaInicio: "01:30",
        }),
        params: {},
        context: getMockContext(user),
      } as any),
    );
    expect(response.status).toBe(302);
    const [ev] = await prismaTest.evento.findMany({ where: { titulo: "Vigília" } });
    expect(ev!.dataInicio.toISOString()).toBe("2025-06-01T04:30:00.000Z");
  });

  it.each([
    [{ dataFim: "2026-08-17" }, "dataFim sem horaFim"],
    [{ horaFim: "18:00" }, "horaFim sem dataFim"],
    [{ dataFim: "2026-08-14", horaFim: "18:00" }, "fim antes do início"],
  ])("recusa %j (%s) com erro no campo, em vez de descartar", async (extra, _caso) => {
    // Antes `dataFim` era descartada sem aviso quando `horaFim` faltava, e um
    // fim anterior ao início era aceito.
    const user = await makeAuthUser("ADMIN");
    const res = await action({
      request: makePostRequest({
        titulo: "Retiro",
        tipo: "RETIRO",
        status: "PUBLICADO",
        dataInicio: "2026-08-15",
        horaInicio: "08:00",
        ...extra,
      }),
      params: {},
      context: getMockContext(user),
    } as any);
    expect(resultData(res).errors).toBeTruthy();
    expect(await prismaTest.evento.count({ where: { titulo: "Retiro" } })).toBe(0);
  });

  it("erro: impede criação se faltar título ou data de início (validação Zod)", async () => {
    const user = await makeAuthUser("ADMIN");
    const context = getMockContext(user);

    const payload = {
      titulo: "",
      tipo: "ESPECIAL",
      status: "RASCUNHO",
      dataInicio: "",
      horaInicio: "09:00",
    };

    const request = makePostRequest(payload);
    const response = await action({ request, params: {}, context } as any);

    expect(resultStatus(response)).toBe(422);
    expect(resultData(response).errors.titulo).toBeTruthy();
    expect(resultData(response).errors.dataInicio).toBeTruthy();
  });
});
