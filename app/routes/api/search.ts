/**
 * `GET /api/search` — autocomplete de membros e células.
 *
 * **RBAC:** além de sessão válida, exige **cargo administrativo**. Antes a rota
 * consultava o Prisma direto, sem escopo e sem exigir cargo, então qualquer
 * sessão — inclusive a de um membro sem cargo nenhum — recebia nome e tipo de
 * 10 membros por consulta e, variando o termo, enumerava o cadastro inteiro.
 *
 * O escopo por discipulador vem de `buscarMembrosParaAutocomplete`, que
 * compartilha `escopoDeMembros` com `listMembros` para as duas regras não
 * divergirem de novo.
 */
import type { Route } from "./+types/search";
import { data } from "react-router";
import { getUserFromRequest } from "~/lib/session.server";
import { prisma } from "~/db/prisma.server";
import { buscarMembrosParaAutocomplete } from "~/lib/members.server";
import { assertCanWriteMembers } from "~/lib/rbac.server";

/** Teto de resultados por consulta, para não virar ferramenta de extração. */
const LIMITE = 10;

export async function loader({ request }: Route.LoaderArgs) {
  const user = await getUserFromRequest(request);
  if (!user) {
    return data({ error: "unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const type = url.searchParams.get("type") ?? "";
  // Sem `toLowerCase()`: no SQLite o `LIKE` já é insensível a maiúsculas para
  // ASCII, e rebaixar o termo quebrava a comparação com o nome gravado.
  const q = (url.searchParams.get("q") ?? "").trim();

  if (type === "celulas") {
    // Célula não é PII de terceiro, mas listar a estrutura da igreja também é
    // informação interna: exige cargo, como o restante do autocomplete.
    assertCanWriteMembers(user);

    const celulas = await prisma.celula.findMany({
      where: q ? { nome: { contains: q } } : undefined,
      select: { id: true, nome: true, diaSemana: true, horario: true },
      take: LIMITE,
      orderBy: { nome: "asc" },
    });
    return data({
      results: celulas.map((c) => ({
        id: c.id,
        label: c.nome,
        sublabel: [c.diaSemana, c.horario].filter(Boolean).join(" · ") || undefined,
      })),
    });
  }

  if (type === "members") {
    // Exige cargo e aplica escopo por discipulador.
    const members = await buscarMembrosParaAutocomplete(q, user, LIMITE);
    return data({
      results: members.map((m) => ({
        id: m.id,
        label: m.nome,
        sublabel:
          m.tipo === "MEMBRO_ATIVO"
            ? "Membro"
            : m.tipo === "VISITANTE"
              ? "Visitante"
              : "Congregado",
      })),
    });
  }

  return data({ error: "invalid_type" }, { status: 400 });
}
