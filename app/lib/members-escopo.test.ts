/**
 * Escopo de membros por cargo (Fase 14 — decisões 1 e 2).
 *
 * **Decisão 1 (c): LIDER_MINISTERIO vê a união.** A matriz de RBAC diz que ele
 * vê os membros do ministério que lidera; o código filtrava por
 * `discipuladorId === user.id`, e `SessionUser` nem carregava a liderança. Um
 * líder que não discipulasse ninguém abria a lista de membros vazia, sem a tela
 * explicar por quê. Agora vê a si mesmo, seus discípulos e os membros dos
 * ministérios que lidera.
 *
 * **Decisão 2 (b): a restrição de discipulador vem da flag, não do cargo.**
 * `user.cargo === "DISCIPULADOR"` era sempre falso — `DISCIPULADOR` nunca
 * existiu no enum `Cargo`, o mecanismo real é `Membro.isDiscipulador`. Os ramos
 * estavam mortos e o escopo restrito de discipulador não existia na prática,
 * apesar de o projeto inteiro afirmar que existia.
 *
 * A flag é uma **capacidade, não um papel**: um ADMIN pode discipular pessoas e
 * nem por isso deve ter a lista restringida. Por isso o gate é "não tem cargo
 * amplo", e não "tem a flag".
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

let cleanup: () => Promise<void>;
let listMembros: typeof import("./members.server").listMembros;
let getMembroById: typeof import("./members.server").getMembroById;
let NotFoundError: typeof import("./errors").NotFoundError;

beforeAll(async () => {
  cleanup = await setupTestDb("members_escopo");
  vi.resetModules();
  const mod = await import("./members.server");
  listMembros = mod.listMembros;
  getMembroById = mod.getMembroById;
  NotFoundError = (await import("./errors")).NotFoundError;
});

afterAll(async () => {
  await cleanup();
});

beforeEach(async () => {
  await prismaTest.ministerioMembro.deleteMany();
  await prismaTest.membro.updateMany({ data: { discipuladorId: null } });
  await prismaTest.membro.deleteMany();
  await prismaTest.ministerio.deleteMany();
});

async function makeMembro(opts: {
  nome: string;
  cargo?: string | null;
  discipuladorId?: string | null;
  isDiscipulador?: boolean;
}) {
  return prismaTest.membro.create({
    data: {
      nome: opts.nome,
      tipo: "MEMBRO_ATIVO",
      cargo: (opts.cargo ?? null) as never,
      discipuladorId: opts.discipuladorId ?? null,
      isDiscipulador: opts.isDiscipulador ?? false,
    },
  });
}

async function makeMinisterio(nome: string) {
  return prismaTest.ministerio.create({ data: { nome } });
}

async function vincular(
  membroId: string,
  ministerioId: string,
  lider = false,
) {
  return prismaTest.ministerioMembro.create({
    data: { membroId, ministerioId, lider },
  });
}

function sessao(partial: Partial<SessionUser> & { id: string }): SessionUser {
  return {
    nome: "Usuário",
    cargo: null,
    isDiscipulador: false,
    ministeriosLiderados: [],
    ...partial,
  };
}

async function nomesVisiveis(user: SessionUser): Promise<string[]> {
  const res = await listMembros({}, user);
  return res.items.map((m) => m.nome).sort();
}

describe("escopo de LIDER_MINISTERIO — união de discipulado e ministério", () => {
  it("vê os membros do ministério que lidera, mesmo sem serem seus discípulos", async () => {
    const lider = await makeMembro({
      nome: "Lider Louvor",
      cargo: "LIDER_MINISTERIO",
    });
    const louvor = await makeMinisterio("Louvor");
    const doMinisterio = await makeMembro({ nome: "Integrante Louvor" });
    await vincular(lider.id, louvor.id, true);
    await vincular(doMinisterio.id, louvor.id);

    const user = sessao({
      id: lider.id,
      cargo: "LIDER_MINISTERIO",
      ministeriosLiderados: [louvor.id],
    });

    expect(await nomesVisiveis(user)).toEqual([
      "Integrante Louvor",
      "Lider Louvor",
    ]);
  });

  it("vê seus discípulos mesmo que estejam fora do ministério", async () => {
    const lider = await makeMembro({
      nome: "Lider Louvor",
      cargo: "LIDER_MINISTERIO",
      isDiscipulador: true,
    });
    const louvor = await makeMinisterio("Louvor");
    await vincular(lider.id, louvor.id, true);
    await makeMembro({ nome: "Discipulo Avulso", discipuladorId: lider.id });

    const user = sessao({
      id: lider.id,
      cargo: "LIDER_MINISTERIO",
      isDiscipulador: true,
      ministeriosLiderados: [louvor.id],
    });

    expect(await nomesVisiveis(user)).toEqual([
      "Discipulo Avulso",
      "Lider Louvor",
    ]);
  });

  it("não vê membro de outro ministério nem discípulo de outro líder", async () => {
    const lider = await makeMembro({
      nome: "Lider Louvor",
      cargo: "LIDER_MINISTERIO",
    });
    const outroLider = await makeMembro({
      nome: "Lider Infantil",
      cargo: "LIDER_MINISTERIO",
      isDiscipulador: true,
    });
    const louvor = await makeMinisterio("Louvor");
    const infantil = await makeMinisterio("Infantil");
    await vincular(lider.id, louvor.id, true);
    await vincular(outroLider.id, infantil.id, true);

    const deOutroMinisterio = await makeMembro({ nome: "Integrante Infantil" });
    await vincular(deOutroMinisterio.id, infantil.id);
    await makeMembro({
      nome: "Discipulo Alheio",
      discipuladorId: outroLider.id,
    });

    const user = sessao({
      id: lider.id,
      cargo: "LIDER_MINISTERIO",
      ministeriosLiderados: [louvor.id],
    });

    expect(await nomesVisiveis(user)).toEqual(["Lider Louvor"]);
  });

  it("líder sem discípulos e sem ministério ainda enxerga a si mesmo", async () => {
    // O ponto da decisão (c): antes a lista voltava vazia e a tela não dizia
    // por quê. No mínimo o próprio usuário aparece.
    const lider = await makeMembro({
      nome: "Lider Novo",
      cargo: "LIDER_MINISTERIO",
    });

    const user = sessao({ id: lider.id, cargo: "LIDER_MINISTERIO" });

    expect(await nomesVisiveis(user)).toEqual(["Lider Novo"]);
  });

  it("lidera mais de um ministério e vê os dois", async () => {
    // A matriz falava em `ministerioLideranca` no singular, mas
    // `MinisterioMembro.lider` é por vínculo: a mesma pessoa lidera N
    // ministérios.
    const lider = await makeMembro({
      nome: "Lider Duplo",
      cargo: "LIDER_MINISTERIO",
    });
    const louvor = await makeMinisterio("Louvor");
    const diaconia = await makeMinisterio("Diaconia");
    await vincular(lider.id, louvor.id, true);
    await vincular(lider.id, diaconia.id, true);

    const a = await makeMembro({ nome: "Integrante A" });
    const b = await makeMembro({ nome: "Integrante B" });
    await vincular(a.id, louvor.id);
    await vincular(b.id, diaconia.id);

    const user = sessao({
      id: lider.id,
      cargo: "LIDER_MINISTERIO",
      ministeriosLiderados: [louvor.id, diaconia.id],
    });

    expect(await nomesVisiveis(user)).toEqual([
      "Integrante A",
      "Integrante B",
      "Lider Duplo",
    ]);
  });

  it("getMembroById concorda com a lista: integrante do ministério é acessível", async () => {
    const lider = await makeMembro({
      nome: "Lider Louvor",
      cargo: "LIDER_MINISTERIO",
    });
    const louvor = await makeMinisterio("Louvor");
    const integrante = await makeMembro({ nome: "Integrante Louvor" });
    await vincular(lider.id, louvor.id, true);
    await vincular(integrante.id, louvor.id);

    const user = sessao({
      id: lider.id,
      cargo: "LIDER_MINISTERIO",
      ministeriosLiderados: [louvor.id],
    });

    const achado = await getMembroById(integrante.id, user);
    expect(achado.nome).toBe("Integrante Louvor");
  });

  it("getMembroById nega membro fora da união, com 404 e não 403", async () => {
    const lider = await makeMembro({
      nome: "Lider Louvor",
      cargo: "LIDER_MINISTERIO",
    });
    const louvor = await makeMinisterio("Louvor");
    await vincular(lider.id, louvor.id, true);
    const estranho = await makeMembro({ nome: "Fora de Escopo" });

    const user = sessao({
      id: lider.id,
      cargo: "LIDER_MINISTERIO",
      ministeriosLiderados: [louvor.id],
    });

    // 404 em vez de 403 para não confirmar que o id existe.
    await expect(getMembroById(estranho.id, user)).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});

describe("escopo de discipulador — vem da flag, não do cargo", () => {
  it("discipulador sem cargo amplo vê a si mesmo e seus discípulos", async () => {
    const disc = await makeMembro({
      nome: "Discipulador Sem Cargo",
      isDiscipulador: true,
    });
    await makeMembro({ nome: "Discipulo Um", discipuladorId: disc.id });
    await makeMembro({ nome: "Alheio" });

    const user = sessao({ id: disc.id, isDiscipulador: true });

    expect(await nomesVisiveis(user)).toEqual([
      "Discipulador Sem Cargo",
      "Discipulo Um",
    ]);
  });

  it("ADMIN que também discipula NÃO é restringido pela flag", async () => {
    // A flag é capacidade, não papel. Restringir o ADMIN porque ele acompanha
    // pessoas seria regressão.
    const admin = await makeMembro({
      nome: "Admin Discipulador",
      cargo: "ADMIN",
      isDiscipulador: true,
    });
    await makeMembro({ nome: "Discipulo Do Admin", discipuladorId: admin.id });
    await makeMembro({ nome: "Membro Qualquer" });

    const user = sessao({
      id: admin.id,
      cargo: "ADMIN",
      isDiscipulador: true,
    });

    expect(await nomesVisiveis(user)).toEqual([
      "Admin Discipulador",
      "Discipulo Do Admin",
      "Membro Qualquer",
    ]);
  });

  it.each(["ADMIN", "PASTOR", "SECRETARIO", "FINANCEIRO"])(
    "%s vê a igreja inteira",
    async (cargo) => {
      const u = await makeMembro({ nome: `Usuario ${cargo}`, cargo });
      await makeMembro({ nome: "Outro Membro" });

      const user = sessao({ id: u.id, cargo });

      expect(await nomesVisiveis(user)).toEqual([
        "Outro Membro",
        `Usuario ${cargo}`,
      ]);
    },
  );

  it("usuário sem cargo e sem a flag não enxerga a igreja (falha fechada)", async () => {
    // Os chamadores já devolvem 403 para quem não tem cargo, mas o escopo não
    // pode depender disso: se um chamador esquecer o gate, o filtro ainda
    // restringe em vez de liberar tudo.
    const u = await makeMembro({ nome: "Sem Cargo" });
    await makeMembro({ nome: "Membro Qualquer" });

    const user = sessao({ id: u.id });

    expect(await nomesVisiveis(user)).toEqual(["Sem Cargo"]);
  });
});
