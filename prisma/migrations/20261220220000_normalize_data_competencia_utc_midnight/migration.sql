-- Normaliza `lancamentos.dataCompetencia` para meia-noite UTC.
--
-- CONTEXTO
-- `dataCompetencia` é uma data de calendário (um dia, sem hora). A convenção do
-- projeto, definida em `app/lib/date.ts`, é armazená-la como meia-noite UTC.
--
-- O campo tinha `@default(now())` no schema Prisma, que gravava o **instante**
-- da criação. O seed gravava meia-noite local de São Paulo convertida para UTC,
-- ou seja, `03:00:00.000Z`. Resultado medido antes desta migração:
--   546 de 547 registros em `03:00:00.000`, 1 em `00:00:00.000`.
--
-- Com hora gravada, o dia exibido desloca conforme o fuso de leitura e os
-- filtros de período incluem ou excluem registros de borda.
--
-- CONVERSÃO
-- `-3 hours` converte de UTC para o horário de São Paulo e, daí, extrai o dia.
-- `03:00:00.000Z` menos 3 horas é `00:00` de São Paulo, logo o dia é preservado.
-- UTC-3 é constante no intervalo dos dados (2024-05-05 a 2026-07-25): o Brasil
-- extinguiu o horário de verão em 2019.
--
-- IDEMPOTÊNCIA
-- O `WHERE` só alcança linhas que ainda têm componente de hora. Sem esse filtro,
-- rodar de novo empurraria cada linha um dia para trás, porque
-- `00:00:00.000Z - 3h` cai no dia anterior. Verificado executando duas vezes
-- numa cópia do banco: a segunda execução não altera nenhuma linha.
UPDATE "lancamentos"
SET "dataCompetencia" = strftime(
  '%Y-%m-%dT00:00:00.000+00:00',
  datetime("dataCompetencia", '-3 hours')
)
WHERE strftime('%H:%M:%f', "dataCompetencia") <> '00:00:00.000';

-- NOTA SOBRE O DEFAULT DA COLUNA
-- O `@default(now())` foi removido de `prisma/schema.prisma`, então o Prisma
-- Client passa a exigir valor explícito em todo insert, e todos os pontos de
-- criação já passam uma data de calendário normalizada.
--
-- O `DEFAULT CURRENT_TIMESTAMP` continua presente no banco. Removê-lo no SQLite
-- exige reconstruir a tabela (criar, copiar, dropar, renomear), operação que
-- não se justifica aqui: como todo insert informa a coluna, o default nunca
-- dispara. A remoção fica para quando o drift de `cultos` for resolvido e
-- `prisma migrate dev` voltar a funcionar.
