/**
 * Schemas Zod para o domínio de Lançamentos Financeiros (S06-T06).
 *
 * **RN-FIN-05:** DÍZIMO exige membroId; DESPESA/COMPRA/MANUTENCAO/TRANSFERENCIA
 *   não pode ter membroId. OFERTA pode ser anônima.
 *
 * **Money:** valores em centavos (Int), NUNCA Float.
 *
 * @see docs/REGRAS_DE_NEGOCIO.md (RN-FIN-05)
 * @see .harness/RAG/convention-monetary-values.md
 */
import { z } from "zod";
import { calendarDate } from "./calendar-date";

/** Categorias de lançamento financeiro (mesmo enum do schema Prisma). */
export const CATEGORIAS_LANCAMENTO = [
  "DIZIMO",
  "OFERTA",
  "CAMPANHA",
  "DESPESA_OPERACIONAL",
  "COMPRA_ESTOQUE",
  "MANUTENCAO",
  "TRANSFERENCIA",
] as const;

/** Tipos de lançamento financeiro. */
export const TIPOS_LANCAMENTO = ["ENTRADA", "SAIDA"] as const;

/** Status de situação do lançamento financeiro. */
export const STATUS_LANCAMENTO = ["PAGO", "PENDENTE", "AGENDADO"] as const;

/**
 * Tipos de lançamento aceitos por categoria.
 *
 * `TRANSFERENCIA` aparece nos dois porque uma transferência gera um par: SAÍDA
 * na origem e ENTRADA no destino. As demais são unidirecionais — dízimo não sai
 * do caixa, e manutenção não entra.
 */
const TIPOS_POR_CATEGORIA: Record<
  (typeof CATEGORIAS_LANCAMENTO)[number],
  readonly (typeof TIPOS_LANCAMENTO)[number][]
> = {
  DIZIMO: ["ENTRADA"],
  OFERTA: ["ENTRADA"],
  CAMPANHA: ["ENTRADA"],
  DESPESA_OPERACIONAL: ["SAIDA"],
  COMPRA_ESTOQUE: ["SAIDA"],
  MANUTENCAO: ["SAIDA"],
  TRANSFERENCIA: ["ENTRADA", "SAIDA"],
};

/**
 * Teto de valor em centavos.
 *
 * `Int` do Prisma é de 32 bits com sinal. Acima disto o banco estoura com erro
 * não tratado em vez de devolver uma mensagem de validação.
 * 2.147.483.647 centavos são R$ 21.474.836,47.
 */
export const VALOR_CENTAVOS_MAX = 2_147_483_647;

/**
 * Schema de criação de Lançamento Financeiro.
 *
 * **RN-FIN-05:**
 * - `DIZIMO` → `membroId` obrigatório.
 * - `DESPESA_OPERACIONAL`, `COMPRA_ESTOQUE`, `MANUTENCAO`, `TRANSFERENCIA`
 *   → `membroId` NÃO pode ser informado.
 * - `OFERTA` e `CAMPANHA` → `membroId` opcional.
 *
 * `.strict()`: bloqueia campos não documentados (gate LGPD).
 *
 * @description Valida payload de criação de lançamento.
 */
export const LancamentoCreateSchema = z
  .object({
    tipo: z.enum(TIPOS_LANCAMENTO),
    categoria: z.enum(CATEGORIAS_LANCAMENTO),
    status: z.enum(STATUS_LANCAMENTO).optional().default("PENDENTE"),
    valorCentavos: z
      .number()
      .int("Valor deve ser inteiro.")
      .positive("Valor deve ser positivo.")
      .max(
        VALOR_CENTAVOS_MAX,
        "Valor acima do máximo suportado (R$ 21.474.836,47).",
      ),
    caixaId: z.string().uuid("caixaId deve ser um UUID válido."),
    membroId: z
      .string()
      .uuid("membroId deve ser um UUID válido.")
      .optional()
      .nullable(),
    dataCompetencia: calendarDate("Data de competência inválida."),
    descricao: z
      .string()
      .min(1, "Descrição não pode ser vazia.")
      .max(500, "Descrição deve ter no máximo 500 caracteres.")
      .optional(),
    // Para SAÍDAS: beneficiário/destino do valor (ex: "Novo som", "Empresa XYZ"). Opcional.
    beneficiario: z
      .string()
      .max(200, "Beneficiário deve ter no máximo 200 caracteres.")
      .optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    // RN-FIN-05: apenas DIZIMO exige membroId
    if (data.categoria === "DIZIMO" && !data.membroId) {
      ctx.addIssue({
        code: "custom",
        path: ["membroId"],
        message: "Dízimo exige membro.",
      });
    }
    // Apenas DIZIMO pode ter membroId; demais categorias não vinculam membro
    if (data.categoria !== "DIZIMO" && data.membroId) {
      ctx.addIssue({
        code: "custom",
        path: ["membroId"],
        message: "Apenas DÍZIMO pode ter membro vinculado.",
      });
    }
    // Categoria precisa ser coerente com o tipo. Sem isto, uma SAÍDA podia ser
    // classificada como DIZIMO, e `getDizimosByMembro` — que filtra categoria,
    // não tipo — somava essa saída como contribuição no histórico de fidelidade
    // do membro.
    const tiposAceitos = TIPOS_POR_CATEGORIA[data.categoria];
    if (tiposAceitos && !tiposAceitos.includes(data.tipo)) {
      ctx.addIssue({
        code: "custom",
        path: ["categoria"],
        message: `A categoria ${data.categoria} não se aplica a lançamento de ${data.tipo}.`,
      });
    }
  });

/** Tipo inferido do LancamentoCreateSchema (OUTPUT). */
export type LancamentoCreateInput = z.infer<typeof LancamentoCreateSchema>;

/** Períodos pré-definidos para filtro de extrato. */
export const PERIODOS_FILTRO = [
  "",
  "mes_atual",
  "mes_passado",
  "ano_atual",
] as const;

/**
 * Schema de filtros para extrato de caixa.
 *
 * @description Valida query params de listagem de lançamentos.
 */
export const ExtratoFiltrosSchema = z.object({
  periodo: z.enum(PERIODOS_FILTRO).optional(),
  categoria: z.enum(CATEGORIAS_LANCAMENTO).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

/** Tipo inferido do ExtratoFiltrosSchema. */
export type ExtratoFiltros = z.infer<typeof ExtratoFiltrosSchema>;
