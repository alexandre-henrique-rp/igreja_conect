/**
 * Testes de `assertCanAssignCargo` (Fase 6) — escalonamento de privilégio.
 *
 * `createMembro` e `updateMembro` gravavam `cargo` sem checar **quem** está
 * atribuindo. `assertCanWriteMembers` só verifica se o autor tem algum cargo,
 * então qualquer SECRETARIO, FINANCEIRO ou LIDER_MINISTERIO podia:
 *
 * - criar um membro com `cargo: "ADMIN"`;
 * - editar o **próprio** cadastro e virar ADMIN, porque `getMembroById` aceita
 *   o próprio id, e na requisição seguinte `getUserFromRequest` relê o cargo
 *   do banco.
 *
 * O convite de acesso agrava: criar membro com cargo e email gera o link de
 * convite na resposta, e só ADMIN deveria poder gerar convite.
 */
import { describe, expect, it } from "vitest";
import { assertCanAssignCargo } from "./rbac.server";
import type { SessionUser } from "./session.types";

function user(cargo: SessionUser["cargo"], id = "u-1"): SessionUser {
  return { id, nome: "Fulano", cargo, isDiscipulador: false, ministeriosLiderados: [] };
}

/** Extrai o status da `Response` lançada pelos helpers de RBAC. */
async function statusDoErro(fn: () => void): Promise<number> {
  try {
    fn();
    throw new Error("deveria ter lançado");
  } catch (e) {
    if (e instanceof Response) return e.status;
    throw e;
  }
}

describe("assertCanAssignCargo — quem pode promover a ADMIN ou PASTOR", () => {
  it("ADMIN atribui qualquer cargo", () => {
    for (const alvo of ["ADMIN", "PASTOR", "SECRETARIO", "FINANCEIRO", "LIDER_MINISTERIO"] as const) {
      expect(() => assertCanAssignCargo(user("ADMIN"), alvo, "outro")).not.toThrow();
    }
  });

  it("SECRETARIO não cria ADMIN", async () => {
    expect(await statusDoErro(() => assertCanAssignCargo(user("SECRETARIO"), "ADMIN", "outro"))).toBe(403);
  });

  it("SECRETARIO não cria PASTOR", async () => {
    expect(await statusDoErro(() => assertCanAssignCargo(user("SECRETARIO"), "PASTOR", "outro"))).toBe(403);
  });

  it("FINANCEIRO não cria ADMIN", async () => {
    expect(await statusDoErro(() => assertCanAssignCargo(user("FINANCEIRO"), "ADMIN", "outro"))).toBe(403);
  });

  it("LIDER_MINISTERIO não cria ADMIN", async () => {
    expect(await statusDoErro(() => assertCanAssignCargo(user("LIDER_MINISTERIO"), "ADMIN", "outro"))).toBe(403);
  });

  it("PASTOR não cria ADMIN: só ADMIN cria ADMIN", async () => {
    expect(await statusDoErro(() => assertCanAssignCargo(user("PASTOR"), "ADMIN", "outro"))).toBe(403);
  });

  it("SECRETARIO atribui cargos operacionais", () => {
    for (const alvo of ["SECRETARIO", "FINANCEIRO", "LIDER_MINISTERIO"] as const) {
      expect(() => assertCanAssignCargo(user("SECRETARIO"), alvo, "outro")).not.toThrow();
    }
  });
});

describe("assertCanAssignCargo — autoatribuição", () => {
  it("ninguém altera o próprio cargo, nem ADMIN", async () => {
    // Impede o caminho de escalonamento mais direto: editar o próprio cadastro.
    // Vale também para ADMIN, para não existir rebaixamento acidental que
    // deixe a instalação sem nenhum administrador.
    expect(await statusDoErro(() => assertCanAssignCargo(user("ADMIN", "u-1"), "PASTOR", "u-1"))).toBe(403);
    expect(await statusDoErro(() => assertCanAssignCargo(user("SECRETARIO", "u-1"), "ADMIN", "u-1"))).toBe(403);
  });

  it("autoatribuição é bloqueada mesmo mantendo o mesmo cargo", async () => {
    expect(await statusDoErro(() => assertCanAssignCargo(user("SECRETARIO", "u-1"), "SECRETARIO", "u-1"))).toBe(403);
  });

  it("alterar o cargo de outra pessoa continua permitido", () => {
    expect(() => assertCanAssignCargo(user("ADMIN", "u-1"), "PASTOR", "u-2")).not.toThrow();
  });
});

describe("assertCanAssignCargo — ausência de cargo", () => {
  it("usuário sem cargo não atribui nada", async () => {
    expect(await statusDoErro(() => assertCanAssignCargo(user(null), "LIDER_MINISTERIO", "outro"))).toBe(403);
  });

  it("remover cargo (null) segue a mesma regra de quem pode atribuir", () => {
    expect(() => assertCanAssignCargo(user("ADMIN"), null, "outro")).not.toThrow();
  });

  it("não-ADMIN não remove o cargo de um ADMIN existente", async () => {
    expect(
      await statusDoErro(() =>
        assertCanAssignCargo(user("SECRETARIO"), null, "outro", "ADMIN"),
      ),
    ).toBe(403);
  });

  it("ADMIN remove o cargo de outro ADMIN", () => {
    expect(() =>
      assertCanAssignCargo(user("ADMIN"), null, "outro", "ADMIN"),
    ).not.toThrow();
  });
});

describe("assertCanAssignCargo — criação (sem id ainda)", () => {
  it("ADMIN cria membro com cargo ADMIN", () => {
    expect(() => assertCanAssignCargo(user("ADMIN"), "ADMIN", null)).not.toThrow();
  });

  it("SECRETARIO não cria membro com cargo ADMIN", async () => {
    expect(await statusDoErro(() => assertCanAssignCargo(user("SECRETARIO"), "ADMIN", null))).toBe(403);
  });

  it("SECRETARIO cria membro com cargo operacional", () => {
    expect(() => assertCanAssignCargo(user("SECRETARIO"), "FINANCEIRO", null)).not.toThrow();
  });

  it("criar membro sem cargo é livre para quem tem cargo", () => {
    expect(() => assertCanAssignCargo(user("LIDER_MINISTERIO"), null, null)).not.toThrow();
  });
});
