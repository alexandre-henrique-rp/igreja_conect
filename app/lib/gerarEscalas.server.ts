import { intervaloDoMes, todayInSaoPaulo, toUtcDayStart } from "./date";
import { prisma } from "~/db/prisma.server";
import { assertCanManageMinisterios, assertCanOperarMinisterio } from "./rbac.server";
import { NotFoundError } from "./errors";
import { logAction } from "./audit.server";
import type { SessionUser } from "./session.types";

type ResumoGeracao = {
  ministerioId: string;
  ministerioNome: string;
  escalasCriadas: number;
  erro?: string;
};

function tituloDaAtividade(tipo: string, ministerioNome: string): string {
  return `${tipo === "CULTO" ? "Culto" : "Ensaio"} — ${ministerioNome}`;
}

/**
 * Atividades que ainda não têm escala automática mantida.
 *
 * Cada escala mantida ocupa uma atividade do mesmo dia: primeiro a de mesmo
 * título, depois qualquer outra do dia (o título pode ter sido editado). Assim
 * regerar não cria uma segunda escala para o culto que já tem uma.
 */
function atividadesLivres<A extends { data: Date; tipo: string }>(
  atividades: A[],
  mantidas: Array<{ data: Date; titulo: string }>,
  ministerioNome: string,
): A[] {
  const sobra = new Map<string, string[]>();
  for (const e of mantidas) {
    const k = e.data.toISOString();
    sobra.set(k, [...(sobra.get(k) ?? []), e.titulo]);
  }
  const pendentes: A[] = [];
  for (const a of atividades) {
    const titulos = sobra.get(a.data.toISOString()) ?? [];
    const i = titulos.indexOf(tituloDaAtividade(a.tipo, ministerioNome));
    if (i >= 0) titulos.splice(i, 1);
    else pendentes.push(a);
  }
  return pendentes.filter((a) => {
    const titulos = sobra.get(a.data.toISOString()) ?? [];
    if (titulos.length === 0) return true;
    titulos.pop();
    return false;
  });
}

export async function gerarEscalasMes(
  ministerioId: string,
  mes: number,
  ano: number,
  user: SessionUser,
): Promise<{ escalasCriadas: number }> {
  assertCanOperarMinisterio(user, ministerioId);

  const ministerio = await prisma.ministerio.findUnique({
    where: { id: ministerioId },
    select: { id: true, nome: true },
  });
  if (!ministerio) {
    throw new NotFoundError("Ministério não encontrado.");
  }

  // Faixa em UTC (datas de calendário). Em −03 a faixa local começava às
  // 03:00Z: a escala do dia 1 salva pelo formulário (00:00Z) ficava de fora e
  // era duplicada ao regerar; a do dia 1 do mês seguinte entrava e era apagada.
  const { inicio, fim } = intervaloDoMes(ano, mes);

  const [atividades, funcoes, membros] = await Promise.all([
    prisma.atividadeMinisterio.findMany({
      where: {
        ministerioId,
        tipo: { in: ["CULTO", "ENSAIO"] },
        data: { gte: inicio, lte: fim },
      },
      orderBy: { data: "asc" },
    }),
    prisma.funcaoMinisterio.findMany({
      where: { ministerioId },
      orderBy: { nome: "asc" },
    }),
    prisma.ministerioMembro.findMany({
      where: { ministerioId },
      include: { membro: { select: { id: true, nome: true } } },
    }),
  ]);

  if (atividades.length === 0) {
    return { escalasCriadas: 0 };
  }

  if (funcoes.length === 0 || membros.length === 0) {
    return { escalasCriadas: 0 };
  }

  // Só data de calendário: hoje em São Paulo, à meia-noite UTC (convenção das
  // colunas de escala). Escala de hoje ou do passado nunca é substituída e
  // atividade passada não ganha escala nova.
  const hoje = toUtcDayStart(todayInSaoPaulo());

  const escalasAutoDoMes = await prisma.escala.findMany({
    where: {
      ministerioId,
      geradaAutomaticamente: true,
      data: { gte: inicio, lte: fim },
    },
    select: { id: true, data: true, titulo: true, status: true, editadaManualmente: true },
  });

  // Regra da decisão 4: só a escala futura, PENDENTE e nunca editada é
  // substituída. As demais ficam e ocupam o lugar da atividade.
  const substituiveis = escalasAutoDoMes.filter(
    (e) => e.data > hoje && e.status === "PENDENTE" && !e.editadaManualmente,
  );
  const mantidas = escalasAutoDoMes.filter((e) => !substituiveis.includes(e));

  const atividadesSemEscala = atividadesLivres(
    atividades.filter((a) => a.data >= hoje),
    mantidas,
    ministerio.nome,
  );

  const indisponibilidades = await prisma.indisponibilidadeMembro.findMany({
    where: {
      ministerioId,
      OR: [
        { dataInicio: { gte: inicio, lte: fim } },
        { dataFim: { gte: inicio, lte: fim } },
        { AND: [{ dataInicio: { lte: inicio } }, { dataFim: { gte: fim } }] },
      ],
    },
  });

  function membroDisponivel(membroId: string, dataAtividade: Date): boolean {
    return !indisponibilidades.some(
      (ind) =>
        ind.membroId === membroId &&
        dataAtividade >= ind.dataInicio &&
        dataAtividade <= ind.dataFim,
    );
  }

  const ultimosSorteados = new Map<string, string>();

  const novas = atividadesSemEscala.map((atividade) => {
    const voluntarios: Array<{ membroId: string; funcao: string; funcaoId: string }> = [];
    const jaEscalados = new Set<string>();

    for (const funcao of funcoes) {
      // Uma pessoa por culto; quem tem função cadastrada só entra nela.
      const aptos = membros.filter(
        (m) =>
          !jaEscalados.has(m.membro.id) &&
          (m.funcaoId === null || m.funcaoId === funcao.id) &&
          membroDisponivel(m.membro.id, atividade.data),
      );
      const semRepetirUltimo = aptos.filter((m) => m.membro.id !== ultimosSorteados.get(funcao.id));
      const pool = semRepetirUltimo.length > 0 ? semRepetirUltimo : aptos;

      // Sem ninguém apto a função fica vaga, para o líder completar à mão.
      if (pool.length === 0) continue;

      const sorteado = pool[Math.floor(Math.random() * pool.length)]!;
      voluntarios.push({ membroId: sorteado.membro.id, funcao: funcao.nome, funcaoId: funcao.id });
      jaEscalados.add(sorteado.membro.id);
      ultimosSorteados.set(funcao.id, sorteado.membro.id);
    }

    return { atividade, voluntarios };
  });

  // Apagar e recriar juntos: uma falha no meio não deixa o mês sem escalas.
  await prisma.$transaction(async (tx) => {
    if (substituiveis.length > 0) {
      const ids = substituiveis.map((e) => e.id);
      await tx.escalaVoluntario.deleteMany({ where: { escalaId: { in: ids } } });
      await tx.escala.deleteMany({ where: { id: { in: ids } } });
    }
    for (const { atividade, voluntarios } of novas) {
      await tx.escala.create({
        data: {
          ministerioId,
          titulo: tituloDaAtividade(atividade.tipo, ministerio.nome),
          data: atividade.data,
          status: "PENDENTE",
          geradaAutomaticamente: true,
          createdById: user.id,
          voluntarios: {
            create: voluntarios.map((v) => ({
              membroId: v.membroId,
              funcao: v.funcao,
              funcaoId: v.funcaoId,
              status: "CONFIRMADO",
            })),
          },
        },
      });
    }
  });

  const escalasCriadas = novas.length;

  await logAction({
    membroId: user.id,
    event: "escalas.gerar_mes",
    actorId: user.id,
    actorRole: user.cargo,
    details: JSON.stringify({ ministerioId, mes, ano, escalasCriadas }),
  });

  return { escalasCriadas };
}

export async function gerarEscalasTodosMinisterios(
  mes: number,
  ano: number,
  user: SessionUser,
): Promise<{ resumo: ResumoGeracao[]; totalEscalas: number }> {
  assertCanManageMinisterios(user);

  const ministerios = await prisma.ministerio.findMany({
    where: { status: "ATIVO" },
    select: { id: true, nome: true },
  });

  const resumo: ResumoGeracao[] = [];
  let totalEscalas = 0;

  for (const min of ministerios) {
    try {
      const result = await gerarEscalasMes(min.id, mes, ano, user);
      resumo.push({
        ministerioId: min.id,
        ministerioNome: min.nome,
        escalasCriadas: result.escalasCriadas,
      });
      totalEscalas += result.escalasCriadas;
    } catch (e) {
      resumo.push({
        ministerioId: min.id,
        ministerioNome: min.nome,
        escalasCriadas: 0,
        erro: e instanceof Error ? e.message : "Erro desconhecido",
      });
    }
  }

  await logAction({
    membroId: user.id,
    event: "escalas.gerar_todos",
    actorId: user.id,
    actorRole: user.cargo,
    details: JSON.stringify({ mes, ano, totalEscalas, ministerios: resumo.length }),
  });

  return { resumo, totalEscalas };
}
