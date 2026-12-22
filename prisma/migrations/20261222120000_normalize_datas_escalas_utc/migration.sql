-- Normaliza datas de calendário de escalas, atividades e indisponibilidades
-- para meia-noite UTC (Fase 21).
--
-- CONTEXTO
-- `atividades_ministerio.data` e `indisponibilidades_membro.dataInicio/dataFim`
-- eram gravadas com `new Date("YYYY-MM-DD" + "T00:00:00")` e `"T23:59:59"`, que
-- usam o fuso do processo. Numa máquina em −03 isso dá `03:00:00.000Z` (início)
-- e `02:59:59.000Z` do dia seguinte (fim). As escalas geradas automaticamente
-- copiavam `atividade.data`, então herdaram o `03:00:00.000Z`. Já as escalas
-- salvas pelo formulário eram gravadas em `00:00:00.000Z`. Duas convenções na
-- mesma coluna: regerar o mês duplicava a escala do dia 1 e apagava a do dia 1
-- do mês seguinte.
--
-- Num servidor em UTC a meia-noite local já é `00:00:00.000Z` e nada muda.
--
-- CONVERSÃO
-- Só os padrões exatos que o código antigo produzia em −03 são tocados:
--   início `03:00:00.000` → mesmo dia `00:00:00.000`
--   fim    `02:59:59.000` → dia anterior `23:59:59.999`
-- UTC−3 é constante desde 2019 (fim do horário de verão no Brasil).
--
-- IDEMPOTÊNCIA
-- O `WHERE` só alcança linhas ainda no padrão antigo; rodar de novo não altera
-- nada, porque depois da conversão a hora já é `00:00:00.000` ou
-- `23:59:59.999`.

UPDATE "atividades_ministerio"
SET "data" = strftime('%Y-%m-%dT00:00:00.000+00:00', "data")
WHERE strftime('%H:%M:%f', "data") = '03:00:00.000';

UPDATE "escalas"
SET "data" = strftime('%Y-%m-%dT00:00:00.000+00:00', "data")
WHERE strftime('%H:%M:%f', "data") = '03:00:00.000';

UPDATE "indisponibilidades_membro"
SET "dataInicio" = strftime('%Y-%m-%dT00:00:00.000+00:00', "dataInicio")
WHERE strftime('%H:%M:%f', "dataInicio") = '03:00:00.000';

UPDATE "indisponibilidades_membro"
SET "dataFim" = strftime('%Y-%m-%dT23:59:59.999+00:00', "dataFim", '-1 day')
WHERE strftime('%H:%M:%f', "dataFim") = '02:59:59.000';
