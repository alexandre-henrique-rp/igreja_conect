import { intervaloDoMes, toUtcDayEnd, toUtcDayStart } from "./date";
import { prisma } from "~/db/prisma.server";
import { assertCanOperarMinisterio } from "./rbac.server";
import { BusinessRuleError, NotFoundError } from "./errors";
import { logAction } from "./audit.server";
import type { SessionUser } from "./session.types";
import {
  CriarAtividadeSchema,
  CriarIndisponibilidadeSchema,
} from "./schemas/disponibilidades";

const DIAS_MAP: Record<string, number> = {
  DOM: 0,
  SEG: 1,
  TER: 2,
  QUA: 3,
  QUI: 4,
  SEX: 5,
  SAB: 6,
};

export async function listarAtividades(
  ministerioId: string,
  membroId: string | undefined,
  mes: number,
  ano: number,
) {
  // Faixa em UTC: as datas são de calendário (meia-noite UTC).
  const { inicio, fim } = intervaloDoMes(ano, mes);

  const where: Record<string, unknown> = {
    ministerioId,
    data: { gte: inicio, lte: fim },
  };
  if (membroId) {
    where.OR = [
      { membroId },
      { membroId: null },
    ];
  }

  return prisma.atividadeMinisterio.findMany({
    where,
    orderBy: { data: "asc" },
  });
}

export async function criarAtividade(
  input: unknown,
  user: SessionUser,
) {
  const parsed = CriarAtividadeSchema.parse(input);
  assertCanOperarMinisterio(user, parsed.ministerioId);

  const atividade = await prisma.atividadeMinisterio.create({
    data: {
      ministerioId: parsed.ministerioId,
      membroId: parsed.membroId ?? null,
      tipo: parsed.tipo,
      data: toUtcDayStart(parsed.data),
      horario: parsed.horario,
      descricao: parsed.descricao ?? null,
      criadoPorId: user.id,
    },
  });

  await logAction({
    membroId: user.id,
    event: "atividade_ministerio.create",
    actorId: user.id,
    actorRole: user.cargo,
    details: JSON.stringify({
      atividadeId: atividade.id,
      ministerioId: parsed.ministerioId,
      tipo: parsed.tipo,
    }),
  });

  return atividade;
}

export async function removerAtividade(id: string, user: SessionUser) {
  const atividade = await prisma.atividadeMinisterio.findUnique({
    where: { id },
    select: { id: true, ministerioId: true },
  });
  if (!atividade) {
    throw new NotFoundError("Atividade não encontrada.");
  }
  // Checa o ministério do próprio registro: o id vem do formulário.
  assertCanOperarMinisterio(user, atividade.ministerioId);

  await prisma.atividadeMinisterio.delete({ where: { id } });
  await logAction({
    membroId: user.id,
    event: "atividade_ministerio.delete",
    actorId: user.id,
    actorRole: user.cargo,
    details: JSON.stringify({ atividadeId: id, ministerioId: atividade.ministerioId }),
  });
}

export async function listarIndisponibilidades(
  ministerioId: string,
  membroId: string,
  mes: number,
  ano: number,
) {
  // Faixa em UTC: as datas são de calendário (meia-noite UTC).
  const { inicio, fim } = intervaloDoMes(ano, mes);

  return prisma.indisponibilidadeMembro.findMany({
    where: {
      ministerioId,
      membroId,
      OR: [
        { dataInicio: { gte: inicio, lte: fim } },
        { dataFim: { gte: inicio, lte: fim } },
        { AND: [{ dataInicio: { lte: inicio } }, { dataFim: { gte: fim } }] },
      ],
    },
    orderBy: { dataInicio: "asc" },
  });
}

export async function criarIndisponibilidade(
  input: unknown,
  user: SessionUser,
) {
  const parsed = CriarIndisponibilidadeSchema.parse(input);
  assertCanOperarMinisterio(user, parsed.ministerioId);

  // Só de quem é do ministério (#13): o `membroId` vem do formulário.
  const vinculo = await prisma.ministerioMembro.findUnique({
    where: { membroId_ministerioId: { membroId: parsed.membroId, ministerioId: parsed.ministerioId } },
    select: { id: true },
  });
  if (!vinculo) {
    throw new BusinessRuleError("Este membro não faz parte do ministério.");
  }

  const indisp = await prisma.indisponibilidadeMembro.create({
    data: {
      ministerioId: parsed.ministerioId,
      membroId: parsed.membroId,
      dataInicio: toUtcDayStart(parsed.dataInicio),
      dataFim: toUtcDayEnd(parsed.dataFim),
      motivo: parsed.motivo ?? null,
    },
  });

  await logAction({
    membroId: user.id,
    event: "indisponibilidade.create",
    actorId: user.id,
    actorRole: user.cargo,
    details: JSON.stringify({
      indisponibilidadeId: indisp.id,
      ministerioId: parsed.ministerioId,
      membroId: parsed.membroId,
    }),
  });

  return indisp;
}

export async function removerIndisponibilidade(id: string, user: SessionUser) {
  const indisp = await prisma.indisponibilidadeMembro.findUnique({
    where: { id },
    select: { id: true, ministerioId: true, membroId: true },
  });
  if (!indisp) {
    throw new NotFoundError("Indisponibilidade não encontrada.");
  }
  assertCanOperarMinisterio(user, indisp.ministerioId);

  await prisma.indisponibilidadeMembro.delete({ where: { id } });
  await logAction({
    membroId: user.id,
    event: "indisponibilidade.delete",
    actorId: user.id,
    actorRole: user.cargo,
    details: JSON.stringify({ indisponibilidadeId: id }),
  });
}

export async function gerarCultosRecorrentes(
  ministerioId: string,
  mes: number,
  ano: number,
  user: SessionUser,
) {
  assertCanOperarMinisterio(user, ministerioId);

  const ministerio = await prisma.ministerio.findUnique({
    where: { id: ministerioId },
    select: { diasEncontro: true, horarioPadrao: true },
  });
  if (!ministerio) {
    throw new NotFoundError("Ministério não encontrado.");
  }

  const dias = ministerio.diasEncontro?.split(",").filter(Boolean) ?? [];
  const horario = ministerio.horarioPadrao ?? "19:30";

  // Percorre os dias do mês em UTC. Com `new Date(ano, mes - 1, 1)` e
  // `getDay()`/`setDate()` locais, cada culto era gravado na meia-noite do
  // fuso do processo (03:00Z em −03, 00:00Z em UTC).
  const { inicio, fim } = intervaloDoMes(ano, mes);
  const atividadesCriadas: string[] = [];

  for (let t = inicio.getTime(); t <= fim.getTime(); t += 24 * 60 * 60 * 1000) {
    const dia = new Date(t);
    const diaSemana = dia.getUTCDay();
    const diaKey = Object.entries(DIAS_MAP).find(([, v]) => v === diaSemana)?.[0];
    if (diaKey && dias.includes(diaKey)) {
      const existe = await prisma.atividadeMinisterio.findFirst({
        where: {
          ministerioId,
          tipo: "CULTO",
          data: dia,
        },
        select: { id: true },
      });

      if (!existe) {
        const atividade = await prisma.atividadeMinisterio.create({
          data: {
            ministerioId,
            tipo: "CULTO",
            data: dia,
            horario,
            criadoPorId: user.id,
          },
        });
        atividadesCriadas.push(atividade.id);
      }
    }
  }

  return atividadesCriadas;
}
