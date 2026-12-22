# Findings & Decisions

## Requirements
- Corrigir os bugs da auditoria por severidade (C, A, M, B), depois frontend/CSS. Cada fase é um incremento testável com TDD.
- Nenhum código-fonte é alterado nesta etapa. Só `task_plan.md` e `findings.md` são escritos.

## Fontes
| Fonte | Conteúdo | Status |
|-------|----------|--------|
| Brief do usuário | IDs C1, A1–A10, M1–M14, B1–B3, itens de frontend e de rotas | Não reverificado no código nesta sessão |
| `docs/security-audit/relatorio-auditoria-seguranca.pdf` (texto em /tmp/auditoria.txt) | 18 achados F-01 a F-18, 5 categorias (C1–C5 são categorias, não severidades). Totais: 3 críticos, 3 altos, 2 médios, 10 baixos | Lido nesta sessão, não reverificado no código |

## Achados do brief (severidade inferida pela letra: C=crítica, A=alta, M=média, B=baixa; confirmar)
| ID | Sev. | Arquivo:linha | Descrição | Status |
|----|------|---------------|-----------|--------|
| C1 | Crítica | app/lib/members.server.ts ~282, ~389 | SECRETARIO (e outros) define cargo ADMIN/PASTOR no create/edit; sem checagem de autoedição | Reportado, não reverificado |
| A1 | Alta | app/lib/discipleship.server.ts ~120, ~199 | assignDisciple/unassignDisciple sem checagem de escopo (IDOR) | Reportado, não reverificado |
| A2 | Alta | app/routes/api/search.ts ~33 | Busca de membros sem escopo de listMembros e sem exigir cargo | Reportado, não reverificado |
| A3 | Alta | app/routes/app/estoque.requisicoes.$id.tsx | Aprovar/rejeitar/comprar sem restrição por cargo; autoaprovação possível | Reportado, não reverificado |
| A4 | Alta | app/lib/lancamentos.server.ts ~91-97 | permitirSaldoNegativo em SAIDA; saldo não revalidado na transação | Reportado, não reverificado |
| A5 | Alta | app/lib/schemas/lancamentos.ts ~74-93 | DIZIMO aceito em SAIDA | Reportado, não reverificado |
| A6 | Alta | módulo de estoque (baixaPorPerda) | Baixa por perda sem laudo (RN-EST-05) | Reportado, não reverificado |
| A8 | Alta | app/lib/audit.server.ts ~20, ~80 | IP puro na allowlist de auditoria (LGPD) | Reportado, não reverificado |
| A9 | Alta | módulo de patrimônio/estoque | Hard-delete de item com movimentações | Reportado, não reverificado |
| A10 | Alta | discipulado (count + update) | Condição de corrida sem transação | Reportado, não reverificado |
| M1 | Média | regras de LIDER | Escopo de LIDER diverge da matriz (exige ministerioLideranca na sessão) | Decisão pendente (Fase 9) |
| M2 | Média | app/routes.ts; regras de DISCIPULADOR | Ambíguo: aparece como rota ausente (Fase 7) e como decisão de Cargo (Fase 9) | Confirmar |
| M3 | Média | membros.novo.tsx ~67-70, ~115-118; usarConvite | Ambíguo: throw Response (Fase 7) e updateMany de convite (Fase 6) | Confirmar |
| M4 | Média | transferências (idempotência); login/audit | Aparece em Fase 6 (hash de payload) e Fase 8 (rate limit, HMAC) | Confirmar |
| M5 | Média | transferencias.server.ts ~93 | Aparece em Fase 6 (tx) e Fase 9 (SECRETARIO escalas/dashboard) | Confirmar |
| M6 | Média | regra de SECRETARIO (escalas/dashboard) | Divergência matriz x código | Decisão pendente (Fase 9) |
| M11 | Média | usarConvite | Uso de convite sem atomicidade | Reportado, não reverificado |
| M13 | Média | regra de PASTOR (consumo) | Divergência matriz x código | Decisão pendente (Fase 9) |
| M14 | Média | regra a confirmar | Sem detalhe no brief | Decisão pendente (Fase 9) |
| B1 | Baixa | membros.$id.tsx ~229 e membros.* | Erros de validação com status incorreto; Prisma code exposto | Reportado, não reverificado |
| B2 | Baixa | regra a confirmar | Sem detalhe no brief | Decisão pendente (Fase 9) |
| B3 | Baixa | somas de dízimo | Soma inclui tipo SAIDA | Reportado, não reverificado |

## Achados do relatório PDF (F-01 a F-18)
Severidades do PDF: F-01, F-04, F-05, F-11 em prioridade P1/P2 com severidade Alta, F-13 Média, F-02 e F-14 a F-18 Baixa. F-10, F-12 e F-03 não tiveram severidade confirmada na leitura.

| ID | Arquivo:linha (PDF) | Descrição | Status |
|----|---------------------|-----------|--------|
| F-01 | app/routes/app/membros._index.tsx:84-91 | KPIs globais para DISCIPULADOR/LIDER_MINISTERIO (count sem where) | Reportado no PDF |
| F-02 | app/routes/api/search.ts:16-46 | /api/search sem escopo por cargo | Reportado no PDF |
| F-03 | app/routes/public/recuperar-senha.tsx:24-62 | Reset de senha com verificação por `includes(nome)` e sem token | Reportado no PDF |
| F-04 | app/routes/public/login.tsx:56-61 | clientIP vindo do body permite bypass do rate limit | Reportado no PDF |
| F-05 | app/routes/app/ministerios.$id.tsx:65-91 | Loader sem RBAC | Reportado no PDF |
| F-06 | app/routes/app/financeiro.transferencias.$id.tsx:40-58 | Achado de RBAC/escopo (detalhe no PDF) | Reportado no PDF |
| F-07 | app/routes/app/financeiro.lancamentos.$id.tsx:60-93 | Achado de RBAC/escopo (detalhe no PDF) | Reportado no PDF |
| F-08 | app/routes/app/financeiro.caixas.$id.tsx:57-129 | Achado de RBAC/escopo (detalhe no PDF) | Reportado no PDF |
| F-09 | .env.development:1-5 | Segredo versionado no git | Reportado no PDF |
| F-10 | .env:1-10 | Senha e chaves S3 reais no filesystem | Reportado no PDF |
| F-11 | prisma/seed.ts:25, 79, 103, 127, 150, 228 | Fallback `admin123` e senhas de demo | Reportado no PDF |
| F-12 | .env:14-22 | TLS com rejectUnauthorized=false | Reportado no PDF |
| F-13 | app/lib/session.server.ts; local-signed-url.server.ts | Fallbacks hardcoded para SESSION_SECRET e HMAC | Reportado no PDF |
| F-14 | .env.example:15-16 | Placeholders com prefixo real | Reportado no PDF |
| F-15 | app/routes/api/uploads.ts:165-194 | errorDetails completo em log (S3 bucket, endpoint, key) | Reportado no PDF |
| F-16 | renderConvitePreview | Falta de testes com payloads XSS | Reportado no PDF |
| F-17 | (global) | Sem lib de sanitização HTML | Reportado no PDF |
| F-18 | app/lib/storage/worker.server.ts:55, 287, 335 | Strings não sanitizadas antes de log (CRLF, ANSI) | Reportado no PDF |

Nota: a linha do PDF para F-06, F-07, F-08 e F-09 usa o arquivo como título. Os trechos de descrição não foram lidos em detalhe.

## Ambiguidades a confirmar antes de codificar
- M2, M3, M4 e M5 aparecem em mais de uma fase com descrições diferentes.
- M14 e B2 não têm descrição no brief.
- Severidade do brief para B-items e M-items foi inferida pela letra.
- IDs do brief e IDs F-xx do PDF são sistemas separados. Não foram mesclados.

## Technical Decisions
| Decision | Rationale |
|----------|-----------|
| Achados do brief e do PDF ficam em tabelas separadas | Numerações diferentes; mesclar geraria erro de rastreio |
| Status "não reverificado" para todos os achados | Nenhum achado foi confirmado no código nesta sessão |
| Fase 9 bloqueada por decisão do usuário | Matriz x código é decisão de produto |

## Issues Encountered
| Issue | Resolution |
|-------|------------|
| IDs do brief não existem no workspace | Registrados do brief e marcados como não reverificados |
| PDF usa outra numeração (F-01 a F-18) | Registrado como fonte separada |
| Fase 6 e Fase 8 usam M4 | Marcado para confirmação |

## Resources
- docs/security-audit/relatorio-auditoria-seguranca.pdf
- /tmp/auditoria.txt (texto extraído com pdftotext -layout)
- task_plan.md

---

# Fase 1 — Módulo de data e semântica de fuso (executada)

## Task 1 — `app/lib/date.ts` criado

Módulo isomórfico, sem sufixo, porque services e componentes consomem as mesmas
funções. Nenhuma função lê o fuso do processo.

| Função | Semântica |
|---|---|
| `todayInSaoPaulo(now?)` | Dia corrente em `America/Sao_Paulo`, `YYYY-MM-DD` |
| `toUtcDayStart(iso)` | `00:00:00.000Z` do dia |
| `toUtcDayEnd(iso)` | `23:59:59.999Z` do dia |
| `toIsoCalendarDate(date)` | `YYYY-MM-DD` lido em UTC |
| `formatCalendarDateBR(date)` | `DD/MM/AAAA` com `timeZone: "UTC"` |
| `formatInstantBR(date)` | `DD/MM/AAAA HH:mm` em `America/Sao_Paulo` |

`parseIso` rejeita dia inexistente (`2025-02-30`) comparando as partes de volta,
porque `Date.UTC` normaliza em silêncio.

**Verificação:** 17 testes em `app/lib/date.test.ts`, verdes com `TZ=UTC`,
`TZ=America/Sao_Paulo` e `TZ=Asia/Tokyo` (controle de sinal oposto). Falhavam
antes da implementação (módulo inexistente), conforme TDD.

## Task 2 — Inspeção read-only do que está gravado

Feita com o CLI `sqlite3` em modo `-readonly` contra `dev.db`. Não usei o
singleton `prisma.server`, porque importá-lo dispara o worker de storage
(`app/lib/storage/startup.server.ts:28`), que é efeito colateral indesejado numa
inspeção.

**Armazenamento:** Prisma grava `DateTime` como TEXT ISO, exemplo
`2024-05-10T03:00:00.000+00:00`.

| Campo | Total | Preenchidos | Fora de meia-noite UTC |
|---|---:|---:|---:|
| `lancamentos.dataCompetencia` | 547 | 547 | **546** |
| `membros.dataConversao` | 9 | 7 | 0 |
| `membros.dataBatismo` | 9 | 6 | 0 |
| `membros.dataNascimento` | 9 | 8 | 0 |
| `itens_estoque.dataAquisicao` | 8 | 0 | 0 |
| `itens_estoque.fimGarantia` | 8 | 0 | 0 |

Distribuição das horas em `dataCompetencia`: 546 registros em `03:00:00.000` e
1 em `00:00:00.000`.

**Interpretação.** `03:00:00.000Z` é exatamente meia-noite em São Paulo (UTC-3).
O seed gravou meia-noite local convertida para UTC. Os campos de `membros` já
estão em meia-noite UTC, e os de `itens_estoque` estão vazios.

**Migração é necessária para correção? Não.** Lido com `timeZone: "UTC"`,
`2024-05-10T03:00:00.000Z` formata como 10/05/2024, que é o dia correto. E o
filtro novo cobre o valor: `toUtcDayStart` dá `00:00:00.000Z` (≤ 03:00) e
`toUtcDayEnd` dá `23:59:59.999Z` (≥ 03:00). Os 546 registros entram no período
certo e exibem o dia certo sem nenhuma alteração de dado.

## Achado novo (alto) — `dataCompetencia` tem `@default(now())`

`prisma/schema.prisma:311` declara `dataCompetencia DateTime @default(now())`.
Isso grava o **instante** da criação num campo que a convenção trata como data
de calendário. Um lançamento criado entre `00:00Z` e `03:00Z` recebe um
`dataCompetencia` cujo dia UTC está **um dia à frente** do dia em São Paulo.
Em São Paulo isso corresponde à janela das 21:00 às 23:59, que é horário de
culto, então o caso não é hipotético.

Corrigir trocando o default por atribuição explícita de
`toUtcDayStart(todayInSaoPaulo())` na criação do lançamento. Enquanto o
`@default(now())` existir, qualquer lançamento criado nessa janela nasce com a
data errada, e migrar os 546 registros antigos não impede novos casos.

## Achado novo (médio) — dois bancos SQLite divergentes

Existem `dev.db` (733 KB, com todas as tabelas, inclusive `jobs`) e
`prisma/dev.db` (20 KB). Ao rodar um script com `tsx`, o worker de storage
falhou com `P2021 no such table: main.jobs`, ou seja, apontou para o banco
pequeno. O `.env` define
`DATABASE_URL="file:/home/kingdev/Documentos/igreja_conect/dev.db"`, então algum
caminho de carregamento de env resolve diferente. Vale confirmar qual banco o
`npm run dev` usa antes de qualquer migração.

## Achado novo (baixo) — `format-date.ts` usa getters locais

`app/lib/format-date.ts`, no ramo de mais de 30 dias, usa `date.getDate()`,
`getMonth()` e `getFullYear()`, que leem o fuso do processo. Entra na varredura
da Task 9.

## Linha de base da suíte (HEAD `e92d6e49`, antes da Fase 2)

`npm test`: **22 arquivos falhando, 74 testes falhando**, 1118 passando, 1 pulado,
de 1193. Duração 112 s.

`git status` mostra que esta sessão só adicionou arquivos novos
(`app/lib/date.ts`, `app/lib/date.test.ts`, `scripts/check-date-storage.ts` e os
três de planejamento) e **não modificou nenhum arquivo rastreado**. Logo, as 74
falhas são pré-existentes no HEAD.

19 arquivos identificados na saída (os outros 3 não imprimiram o cabeçalho):

```
app/components/CardMembro.test.tsx
app/components/ConfigAcolhimentoCard.test.tsx
app/components/financeiro.transferencia.test.tsx
app/components/FormConfigAcolhimento.test.tsx
app/components/FormLogin.test.tsx
app/components/FormMembro.test.tsx
app/components/KpiSaldoTotal.test.tsx
app/components/Pagination.test.tsx
app/components/TabFidelidadeFinanceira.test.tsx
app/components/TabsMembro.test.tsx
app/components/TopbarAutenticada.test.tsx
app/components/UltimasMovimentacoes.test.tsx
app/components/_old/CardSaldoCaixa.test.tsx
app/lib/discipleship.server.test.ts
app/lib/members.server.test.ts
app/lib/transferencias.server.test.ts
app/routes/app/estoque.test.tsx
prisma/seed.test.ts
tests/debug_ministerio.test.ts
```

As causas são variadas, não um único problema de configuração:

| Causa observada | Ocorrências |
|---|---|
| `BusinessRuleError: Este membro não está marcado como discipulador` | 5 |
| `AssertionError: expected [Function] to throw error matching /loop\|circular\|ciclo/i` | 2 |
| `AssertionError: promise resolved "DataWithResponseInit" instead of rejecting` | 2 |
| `PrismaClientKnownRequestError` | 2 |
| `expected '<div class="p-6 bg-warning-soft…' to contain 'role="note"'` | 2 |

Observações que importam para as fases seguintes:

- `app/lib/discipleship.server.test.ts`, `members.server.test.ts` e
  `transferencias.server.test.ts` são exatamente os alvos das Fases 5, 4 e 9.
  Os testes de anti-loop já falham hoje, então o comportamento precisa ser
  confirmado antes de alterar o service.
- `app/components/_old/CardSaldoCaixa.test.tsx` falha numa pasta marcada como
  legada no AGENTS.md. Candidata a remoção na Fase 13.
- O HEAD é `e92d6e49 fix(financeiro): permite saldo negativo no caixa, fallback
  de erro e melhorias de UX/UI`, ou seja, o saldo negativo (item A4, Fase 7) foi
  introduzido deliberadamente como correção. Confirmar a intenção com o usuário
  antes de reverter.

## Fase 2 (investigação) — Causa-raiz das falhas nos 3 services

Os três arquivos de service falham por **teste defasado ou mal construído**, não
por bug no código de produção. Isso muda o risco das Fases 6, 8 e 11, que
dependiam desses testes como rede de segurança.

### Grupo 1 — `discipleship.server.test.ts` (7 testes)

`app/lib/discipleship.server.ts:145` passou a exigir a flag `isDiscipulador` no
alvo:

```
if (!alvo.isDiscipulador) {
  throw new BusinessRuleError("Este membro não está marcado como discipulador...")
}
```

Introduzido em `4faa6db2 update`, que alterou `discipleship.server.ts` (10
linhas) e `discipleship.server.test.ts` (40 linhas), mas **nenhuma fixture do
teste define `isDiscipulador`** (grep por `isDiscipulador` no arquivo de teste:
zero ocorrências). Todos os 7 testes criam o discipulador sem a flag e batem na
exceção antes de chegar na regra que pretendem verificar.

Testes afetados: boundary 12, boundary 13, loop A→B→A, loop profundo
A→B→C→A, happy path, re-atribuição, re-atribuição sem contar no limite,
e a estrutura completa de `getDiscipuladoData`.

**A regra não está documentada.** `grep -rn "isDiscipulador\|flag de discipulador"
docs/` não retorna nada. RN-MEM-04 não menciona a flag. Decisão pendente: a regra
fica (e os testes passam a setar a flag) ou a regra é indevida (e sai do service).

### Grupo 2 — `members.server.test.ts` (1 teste)

"VISITANTE com config MINISTERIO: cria alerta + N destinatários", linha 317:
`expected [] to have a length of 1`.

O teste consulta assim:

```
where: { destinatarios: { some: { membroId: created.id } } }
```

Ou seja, procura alertas cujos **destinatários** incluam o id do visitante. Mas
`criarAlertaVisitante` (`app/lib/alerts.server.ts:258-262`) monta
`destinatarioIds` a partir de `ministerioMembro.findMany`, isto é, os membros do
ministério responsável (m1 e m2). O visitante nunca é destinatário do próprio
alerta de acolhimento, por design.

**O teste está errado, o service está certo.** A consulta deveria filtrar pela
referência do alerta ao visitante, ou simplesmente conferir que há 1 alerta com
2 destinatários. `members.server.test.ts` não foi tocado por `4faa6db2`, que
mudou 183 linhas de `members.server.ts`.

### Grupo 3 — `transferencias.server.test.ts` (1 teste)

"mock falha na 2a mutacao (criacao ENTRADA) → rollback TOTAL", linha 577:
`expected null not to be null`.

O mock incrementa `mutationCount` dentro de `mockImplementation` de
`prisma.$transaction`, então conta **chamadas de `$transaction`**, não mutações
internas. Os comentários do teste afirmam que os contadores 1 a 5 mapeiam para
`TransferenciaCaixa.create`, dois `findUniqueOrThrow` e dois `lancamento.create`,
o que não corresponde ao código. Como `transferirEntreCaixa` chama `$transaction`
uma única vez, `mutationCount` chega a 1 e nunca a 5. A falha injetada jamais
dispara, nenhum erro é lançado e `caught` fica nulo.

**O teste nunca exercitou rollback.** A intenção é válida e importante para a
Fase 11 (concorrência e transações), mas o mecanismo precisa ser refeito: injetar
a falha dentro do callback da transação, não na contagem de chamadas externas.

## Fase 2 — Bugs reais de código descobertos pela reparação da suíte

A investigação dos testes achou **cinco defeitos no código de produção**, não só
testes defasados. Dois são graves.

### CRÍTICO — Nenhuma movimentação de estoque funcionava

`criarMovimentacao` (`app/lib/movimentacao.server.ts:61`) passava o `input`
inteiro para `MovimentacaoCreateSchema.parse()`. O schema é `.strict()` e tem
exatamente três chaves (`quantidade`, `nomeRetirante`, `justificativa`), mas a
própria assinatura da função (`:53-55`) declara `MovimentacaoCreateInput &
{ itemId: string }`. O `itemId` virava `unrecognized_keys`, o Zod lançava, e o
`catch` devolvia `Response(422)`.

Os dois chamadores batiam nisso: `estoque._index.tsx:170` e
`estoque.$id.movimentar.tsx:49`. **Entrada e saída de estoque estavam quebradas
no app inteiro**, não só no teste. Introduzido em `82a130e3`.

Corrigido extraindo só os campos do schema, já que `itemId` é identidade de
rota, não payload.

### ALTO — Erro de regra de negócio virava página de erro

`estoque._index.tsx` fazia `if (err instanceof Response) throw err` no `catch`
da movimentação. Então "Saldo insuficiente. Disponível: N un." (409) e "item é
PATRIMONIO" (400) subiam para o ErrorBoundary em vez de aparecer no formulário.

Corrigido: 401 e 403 continuam subindo (são autorização), e 400/409/422 viram
erro inline. **É o mesmo padrão que a Fase 10 precisa aplicar em
`membros.novo.tsx` e `membros.$id.tipo.tsx`.**

### MÉDIO — Data deslocada um dia em UltimasMovimentacoes

`UltimasMovimentacoes.tsx:65-69` usava `date.getDate()` e `date.getMonth()`,
que leem o fuso do processo, num campo de data de calendário. `2026-06-01`
renderizava `31/05` em qualquer fuso negativo. Corrigido para getters UTC,
conforme a convenção da Fase 1. `CardMembro.tsx:98-103` já fazia certo com
`timeZone: "UTC"`, então o código era inconsistente consigo mesmo.

### MÉDIO — CardFidelidade quebrava com `undefined`

`CardFidelidade.tsx:74` testava `if (data === null)`, então `undefined` passava
pelo guard e `data.totalCentavos` (`:88`) lançava. O router engolia o erro e a
aba renderizava vazia. Corrigido para `if (!data)`.

### MÉDIO — Login sem o alvo do skip link

`FormLogin.tsx:202` perdeu `id="main-content"` no redesenho (`07e19ee6`), apesar
do próprio cabeçalho do arquivo (`:6,16`) documentar o contrato.
`id="main-content"` é convenção do projeto: está em `public/index.tsx:49`,
`convite.$token.tsx:103`, `recuperar-senha.tsx:303`, `config.acolhimento.tsx:130`
e no dashboard. Duas páginas públicas têm "Pular para o conteúdo" apontando para
`#main-content`. Restaurado.

**Pendência relacionada (Fase 15):** a página de login não renderiza skip link,
ao contrário de `convite` e `recuperar-senha`. Falta de consistência de
acessibilidade entre páginas públicas.

### MÉDIO — `resetTestDb` desatualizado

`tests/helpers/db.ts:39` tinha lista fixa de tabelas que saiu de sincronia com o
schema: referenciava `config_acolhimento`, que não existe (o nome real é
`configuracoes_gerais`), e ignorava 16 das 28 tabelas. Qualquer uso do helper
quebrava com `no such table`.

Reescrito para ler de `sqlite_master` com `PRAGMA foreign_keys = OFF`, o que o
torna independente de ordem de dependência e imune a novo drift de schema.

## Fase 2 — Achados que ficaram como pendência, não corrigidos

| Item | Local | Por quê |
|---|---|---|
| Seed duplica lançamentos | `prisma/seed.ts:463,482` | Usa `create`, não `upsert`, então rodar o seed duas vezes duplica lançamentos. O ADMIN é idempotente, os lançamentos não. |
| Card mobile perdeu dados | `CardMembro.tsx:11-12` versus `:136-160` | As props `discipulador` e `ministerios` continuam no tipo mas não são renderizadas desde `9899972e`. Ou a prop sai, ou o dado volta à tela. |
| Agrupamento semântico ausente | `FormConfigAcolhimento.tsx` | O grupo de rádio deixou de usar `<fieldset>`/`<legend>` no redesenho. |
| `role="note"` removido | `ConfigAcolhimentoCard.tsx:37`, `FormConfigAcolhimento.tsx:56` | Os avisos deixaram de ser `<InfoBox role="note">` e viraram `div` com token de warning. Perda de semântica para leitor de tela. |
| `createRoutesStub` + `loader` não funciona em SSR | padrão de teste | O render síncrono de `renderToString` acontece antes da promessa do loader, e o resultado vem vazio. Todos os testes de rota que passam injetam `loaderData` como prop. Vale documentar em GUIDELINES. |

---

# Fase 3 — Normalização de `dataCompetencia`

## Qual banco o `npm run dev` usa (dúvida aberta desde a Fase 1)

`app/db/prisma.server.ts:25` tem `process.env.DATABASE_URL ?? "file:./prisma/dev.db"`.
O `tsx` **não** carrega `.env`, ao contrário do Vite usado por `npm run dev`.
Então:

| Como roda | Banco usado |
|---|---|
| `npm run dev` (Vite carrega `.env`) | `/home/.../dev.db` — 733 KB, o real |
| `tsx scripts/*.ts` sem `dotenv/config` | `./prisma/dev.db` — 20 KB, resíduo |

O `prisma/dev.db` é artefato de execuções sem `.env`. A inspeção da Fase 1 usou
o banco certo.

## ALTO — `npm run db:backup` fazia backup do banco errado

`scripts/backup-db.ts:4` repetia o mesmo fallback sem importar dotenv, então
copiava o `prisma/dev.db` de 20 KB em vez do banco real.

Pior: quando o caminho não existe, o script imprime "nada para fazer backup" e
**sai com código 0**. Num pipeline, `db:backup && migrate` seguiria sem backup
nenhum e sem sinal de erro.

Corrigido: `import "dotenv/config"`, aviso explícito quando `DATABASE_URL` não
está definida, e o log agora informa caminho de origem e tamanho em bytes. O
exit 0 na ausência do banco foi mantido de propósito, porque o primeiro deploy
roda sem banco, mas a mensagem passou a dizer qual caminho foi tentado.

## Três pontos gravavam instante em campo de data de calendário

| Local | Antes | Depois |
|---|---|---|
| `prisma/schema.prisma:311` | `@default(now())` | removido; valor explícito obrigatório |
| `app/lib/schemas/transferencias.ts:43` | `z.coerce.date().default(() => new Date())` | `calendarDate().default(todayAsCalendarDate)` |
| `app/lib/requisicaoCompra.server.ts:311` | `dataCompetencia: new Date()` | `todayAsCalendarDate()` |

`app/lib/schemas/lancamentos.ts:59` usava `z.coerce.date()`, que já produzia
meia-noite UTC para `YYYY-MM-DD`, mas aceitaria um instante completo numa
requisição forjada. Passou a usar `calendarDate()` também.

## Decisão de design: idempotência vence a ambiguidade de 1 ms

`calendarDate()` precisa decidir o que é um `Date` em `00:00:00.000Z` exato:
data de calendário já normalizada, ou instante que em São Paulo é o dia anterior
às 21:00? As duas leituras são válidas.

Escolhi tratar como já normalizado. Sem isso o schema não é idempotente, e
revalidar um valor lido do banco empurraria a data um dia para trás a cada
passagem. O custo é uma janela de 1 milissegundo: um instante exatamente na
meia-noite UTC é lido como o dia UTC. Revalidar dado gravado é operação
frequente; uma transação no milissegundo exato da virada não é.

Um teste trava essa decisão (`calendar-date.test.ts`, "é idempotente").

## Migração aplicada

`prisma/migrations/20261220220000_normalize_data_competencia_utc_midnight/`

Validada numa cópia antes de tocar no banco real, inclusive rodando duas vezes
para provar idempotência. Resultado medido:

| | Antes | Depois |
|---|---:|---:|
| `00:00:00.000` | 1 | **547** |
| `03:00:00.000` | 546 | 0 |

Dia de São Paulo preservado: a distribuição de `date(dataCompetencia)` depois da
migração é idêntica à de `date(datetime(dataCompetencia,'-3 hours'))` no backup.
Dois backups feitos antes de aplicar.

## ALTO — Drift de migração bloqueia `prisma migrate dev`

`npx prisma migrate dev` recusa rodar e propõe **resetar o banco**, perdendo
todos os dados. Não executei.

Causa exata: `prisma/migrations/20260725205316_add_ministerio_to_culto/migration.sql`
reconstrói a tabela `cultos` **sem** a coluna `executado`, mas tanto o banco
(`"executado" BOOLEAN NOT NULL DEFAULT false`) quanto `prisma/schema.prisma`
(`executado Boolean @default(false)`) a possuem. Alguém aplicou a mudança com
`prisma db push` sem gerar migration.

Contornei com `prisma migrate deploy`, que aplica migrations pendentes sem
checar drift. **Mas `migrate dev` segue quebrado para qualquer mudança futura
de schema**, o que afeta as Fases 8, 11 e 13.

Correção esperada: gerar uma migration que adiciona `executado` e marcá-la como
já aplicada com `prisma migrate resolve --applied`, já que a coluna existe no
banco. Precisa de decisão, por mexer no histórico de migrations.

## Pendência — `DEFAULT CURRENT_TIMESTAMP` continua no banco

`lancamentos.dataCompetencia` ainda tem `DEFAULT CURRENT_TIMESTAMP` no SQLite.
Removê-lo exige reconstruir a tabela, e não se justifica: como todo insert
informa a coluna, o default nunca dispara. Fica para depois de resolver o drift.

## Fase 3 — Drift de `cultos` resolvido

`20261220230000_add_executado_to_culto` adiciona a coluna e foi marcada como
aplicada com `prisma migrate resolve --applied`, já que o `db push` anterior já
a havia criado no banco. Em banco novo, que replica o histórico, a migration
executa normalmente.

Depois disso, `prisma migrate status` responde "Database schema is up to date!"
e `prisma migrate dev` voltou a funcionar sem exigir reset.

**Efeito colateral útil:** ao verificar se o drift tinha sumido, o
`migrate dev --create-only` gerou exatamente a DDL que eu havia adiado — a
remoção do `DEFAULT CURRENT_TIMESTAMP` via reconstrução da tabela. Com o drift
fora do caminho, apliquei de verdade em vez de deixar o default órfão.
Renomeei de `verificacao_drift` para `remove_default_data_competencia`, porque
o nome gerado era enganoso.

Verificado após a reconstrução: 547 linhas preservadas,
`"dataCompetencia" DATETIME NOT NULL` sem default, todas as horas em
`00:00:00.000`, índice `lancamentos_transferenciaGrupoId_idx` recriado.

## Pendência — causa raiz do banco duplicado continua

`app/db/prisma.server.ts:25` mantém
`process.env.DATABASE_URL ?? "file:./prisma/dev.db"`. Esse fallback silencioso
recria o arquivo sempre que alguém roda um script com `tsx` sem
`dotenv/config`. Apagar o resíduo tratou o sintoma, não a causa.

Não alterei porque a seleção do `test.db` nos testes depende desse caminho.
Avaliar na Fase 15, que é a revisão de configuração.

---

# Fase 4 — Filtro do relatório customizado

## Os quatro defeitos, confirmados e corrigidos

| Defeito | Onde | Correção |
|---|---|---|
| Nenhum botão de submit | `<Form method="get">` abria em ~233 e fechava em ~392 | Botão "Aplicar filtros" + link "Limpar" |
| Sentinel `"all"` zerava o resultado | 4 selects + loader + service | `value=""`; `"all"` legado tratado como ausente |
| Select de Status decorativo | tinha `name`, ninguém lia | Lido ponta a ponta; opções vêm do enum |
| Input de Membro sem `name` | nunca ia na querystring | `name="membro"`, busca em membro **e** beneficiário |

## Decisões de implementação

**Parser único.** `parseFiltrosCustomizado` em `app/lib/schemas/relatorios.ts` é
consumido pelo loader e pela action de CSV. Antes cada lado montava os filtros
por conta própria, então tela e arquivo podiam divergir silenciosamente.

**Nunca lança.** Parâmetro inválido cai no default ou vira `undefined`. Um
relatório é leitura: uma URL adulterada deve devolver dados, não derrubar a
página. Também inverte período digitado ao contrário, em vez de devolver vazio.

**Busca em duas frentes.** Uma saída não tem membro vinculado, tem
`beneficiario`. O campo único da UI ("Membro / Fornecedor") precisa alcançar os
dois, então o `where` usa `OR`.

**KPIs fora do formulário.** São resultado, não entrada. Dentro do `<Form>`,
qualquer botão futuro ali dispararia o filtro.

## MÉDIO — Ramo morto no CSV sobrescrevia filtro do usuário

`exportarLancamentosCSV` tinha:

```
if (user.cargo === "SECRETARIO") { where.categoria = { not: "DIZIMO" }; }
```

Dois problemas. É **código morto**: `RELATORIOS_CARGOS` (`rbac.server.ts:213`)
não inclui SECRETARIO, então ninguém com esse cargo chega à exportação. E
**sobrescreve** a categoria escolhida pelo usuário, mesmo padrão do item B1 da
auditoria (`lancamentos.server.ts:267-272`). Removido, com nota explicando por
que não há filtro de dízimo aqui.

O CSV também ordenava `asc` enquanto a tela ordenava `desc`, e faltava a coluna
`beneficiario`. Ambos alinhados.

## Nota de honestidade sobre o TDD desta fase

O TDD de verdade foi no parser: `relatorios.test.ts` falhou antes do módulo
existir. O teste de rota foi escrito **depois** da correção, então é verificação,
não ciclo vermelho-verde.

Pior: a Fase 3 normalizou todos os registros para meia-noite UTC, o que
**mascara** o bug do `lte: dataFim`. Com todo valor em meia-noite, o `lte` em
meia-noite não exclui ninguém.

Para não ficar no achismo, adicionei um caso que grava hora direto no banco,
contornando o schema, e provei a correção revertendo `toUtcDayEnd` para
`toUtcDayStart`: o teste falha, restaurando passa. `toUtcDayEnd` é defesa para
registro legado e para qualquer valor que escape da normalização.

A rota não tinha nenhum teste antes desta fase. Agora tem 14.

---

# Fase 5 — Propagação da data e movimentação completa

## ALTO (novo) — Balancete perdia o primeiro dia do mês

`getBalanceteMensal` montava o intervalo com:

```
const dataInicio = new Date(ano, mes - 1, 1);
const dataFim = new Date(ano, mes, 0, 23, 59, 59);
```

`new Date(ano, mes - 1, 1)` é **meia-noite local**. Em São Paulo (UTC-3) isso
vira `03:00Z`, então:

- o lançamento do **dia 1º**, gravado em meia-noite UTC, ficava **fora** do mês;
- o fim virava `2025-04-01T02:59:59Z`, então o lançamento do **dia 1º do mês
  seguinte entrava**.

Em fuso positivo o erro se inverte. **Os números do Balancete estavam errados
todo mês**, e o mesmo valia para a comparação com o mês anterior.

Confirmado em vermelho antes de corrigir: `expected +0 to be 10000` no primeiro
dia e `expected 10000 to be +0` no vazamento do mês seguinte. Corrigido com
`toUtcDayStart`/`toUtcDayEnd` sobre helpers `primeiroDiaDoMes`/`ultimoDiaDoMes`.
Os 10 testes passam em `UTC`, `America/Sao_Paulo` e `Asia/Tokyo`.

## Erro meu — import estático lia o banco de desenvolvimento

Na primeira execução os 10 testes falharam com `expected 2160000 to be 10000`.
Não era fuso: era dado real. O import estático de `relatorios.server` no topo do
arquivo de teste prendeu o singleton do Prisma **antes** de `setupTestDb()`
trocá-lo, então o service consultava `dev.db`.

Os demais testes do projeto usam `vi.resetModules()` e import dinâmico dentro do
`beforeAll` exatamente por isso. Documentado no cabeçalho do arquivo.

**Risco geral:** qualquer teste novo que importe um `.server.ts` estaticamente lê
o banco de desenvolvimento em vez do de teste, em silêncio.

## Escopo real da Task 9: 25 arquivos, não 4

O plano listava 4 arquivos. A varredura encontrou cerca de 90 ocorrências de
`toISOString().split/slice` e de getters locais em 25 arquivos, incluindo
escalas, eventos, ministérios, células e dashboard — justamente os módulos que a
Fase 16 ainda vai auditar.

**Corrigido** (impacto direto e verificável):

| Arquivo | Problema | Correção |
|---|---|---|
| `TabelaDizimos`, `CardLancamento`, `ExtratoCaixa` | getters locais em `dataCompetencia` | getters UTC |
| `CaixaHeader` | getters locais em `createdAt` (instante) | `formatInstantDateBR` |
| `membros.$id.editar` | `toISOString().slice(0,10)` em 3 campos | `toIsoCalendarDate` |
| `FormRetorno`, `financeiro.lancamentos.novo` | `new Date().toISOString()` | `todayInSaoPaulo()` |
| `relatorios.server` | 6 `toISOString` | helpers |
| DRE, Balancete, Fluxo | `new Date(ano, mes, 1)` nos loaders e actions | `parsePeriodo` / `parsePeriodoMensal` |

**Não corrigido, registrado:** 19 arquivos em `DEBITO_CONHECIDO`, dentro de
`app/lib/date-convention.test.ts`. Mexer às cegas em módulos cujas regras ainda
não revisei trocaria um bug por outro.

O guarda barra os padrões proibidos em arquivo novo e em arquivo já corrigido.
Verifiquei que não passa por vácuo: ao adicionar `d.getDate()` em `cn.ts`, ele
acusa com a alternativa correta na mensagem.

## Task 7 — Custo de não ter limite de linhas

Medido com `sqlite3 -readonly` sobre o banco real:

| Métrica | Valor |
|---|---:|
| Lançamentos no banco | 547 |
| Linhas no período completo (2024–2026) | 546 |
| Tempo da consulta com join de caixa e ordenação | < 1 ms |

**No volume atual não há problema de performance.** O relatório sem limite,
pedido explicitamente, é seguro aqui.

**MÉDIO (novo) — falta índice em `dataCompetencia`.** É a coluna que todos os
quatro relatórios filtram, e os únicos índices de `lancamentos` são a chave
primária e `transferenciaGrupoId`. Com 547 linhas o SQLite varre a tabela em
microssegundos, mas o custo é linear. Uma igreja com anos de histórico, na casa
das dezenas de milhares de lançamentos, faz varredura completa a cada
carregamento de relatório, e ainda renderiza todas as linhas em HTML sem limite.

Recomendação: `@@index([dataCompetencia])` no model `Lancamento`. É mudança de
schema, então precisa de decisão.

---

# Fase 6 — Escalonamento de privilégio (CRÍTICO, corrigido)

## O caminho de ataque, confirmado em código

1. Um SECRETARIO abre `/app/membros/<próprio id>/editar`.
2. Troca o cargo para ADMIN e salva.
3. `assertCanWriteMembers` passa, porque só verifica se existe *algum* cargo.
4. `getMembroById` aceita o próprio id, então o escopo não barra.
5. `updateMembro` grava `cargo: "ADMIN"` sem checar quem está atribuindo.
6. Na requisição seguinte, `getUserFromRequest` relê o cargo do banco: a pessoa
   volta como administrador.

Agrava: criar membro com `cargo` e `email` gera convite de acesso na resposta
(RN-MEM-07), então o caminho de criação entregava o link junto.

## Correção em duas camadas

**Camada 3 — `assertCanAssignCargo`:**

| Regra | Motivo |
|---|---|
| Sem cargo, não atribui nada | Base |
| ADMIN e PASTOR só por ADMIN | Impede promoção lateral |
| Revogar ADMIN/PASTOR também só por ADMIN | Sem o parâmetro `cargoAtual`, um SECRETARIO poderia **rebaixar** um administrador |
| Ninguém altera o próprio cargo, nem ADMIN | Fecha o caminho mais curto e evita rebaixamento acidental que deixe a instalação sem administrador |
| Só dispara quando o cargo muda | Salvar o formulário sem mexer no cargo não exige ser ADMIN |

**Camada 1 — `FormMembro`:** as opções Administrador e Pastor são filtradas pelo
cargo do autor, informado pelos loaders de `membros.novo` e `membros.$id.editar`.
O select é sugestão, não defesa: o POST pode ser forjado.

## Achado extra — default do formulário era ADMIN

`FormMembro` tinha `return "ADMIN"` como valor inicial do state de cargo. Todo
membro novo marcado com "Dar acesso ao sistema" já vinha **pré-selecionado como
Administrador**. Bastava não reparar no campo para criar um administrador.
Agora cai na primeira opção disponível ao autor.

## Verificação

Removi temporariamente a chamada em `updateMembro`: 5 testes falharam, entre eles
"SECRETARIO não consegue se promover a ADMIN editando o próprio cadastro".
Restaurando, voltaram a passar. Os testes não passam por vácuo.

30 testes no total: 18 unitários do helper, 9 de integração nos services e 3 de UI.

---

# Fase 7 — IDOR e vazamento de PII (corrigidos)

## A1 — IDOR no vínculo de discipulado

`assignDisciple` e `unassignDisciple` chamavam só `assertCanWriteMembers`.
Nenhuma passava por `getMembroById`, que é onde o escopo por discipulador vive.
Um `LIDER_MINISTERIO` trocava ou desfazia o vínculo de **qualquer** membro
mudando o `:id` na URL.

Provado em vermelho: `promise resolved instead of rejecting`, com o vínculo
original intacto no banco confirmando que a operação tinha passado.

`getMembroById` lança `NotFoundError` fora do escopo, sem revelar que o membro
existe. Em `unassignDisciple` ele também substituiu a busca manual de
existência, que fazia metade do trabalho.

## A2 — `/api/search` devolvia o cadastro inteiro

A rota consultava `prisma.membro.findMany` direto. Qualquer sessão válida,
**inclusive de um membro sem cargo nenhum**, recebia nome e tipo de 10 membros
por consulta; variando o termo, dava para enumerar o cadastro.

**A causa estrutural é duplicação.** O escopo estava escrito em `listMembros` e
em `getMembroById`, mas não na busca. Extraí `escopoDeMembros` como fonte única,
consumida pelos dois caminhos, e a rota passou a chamar o service em vez do
Prisma.

O tipo `celulas` também não exigia cargo. Listar a estrutura da igreja é
informação interna, então recebeu a mesma checagem.

## Achado extra — busca perdia nome acentuado em maiúsculas

`listMembros` fazia `contains: q.toLowerCase()`. O `LIKE` do better-sqlite3 dobra
o caso **apenas para ASCII**, então "Érica" virava "érica" e não casava com
"ÉRICA" gravado.

| Busca | Nome gravado | Antes |
|---|---|---:|
| `Érica` | `ÉRICA SOUZA` | 0 |
| `José` | `José Carlos` | 1 |

**Lição de método:** primeiro testei no CLI `sqlite3` do Android SDK, que
devolveu `1|1` e sugeria que não havia bug. Essa build dobra acentuados; a usada
pela aplicação não. Para comportamento de comparação de texto, só vale medir
pelo runtime real, via Prisma. As medições anteriores com o CLI foram de
contagem e plano de consulta, que não dependem disso.

O comentário de `normalizeQ` afirmava que "lowercase resolve case" e foi
corrigido junto.

---

# Fase 8 — Aprovação de requisição de compra (A3, corrigido)

## O bug tinha dois lados opostos ao mesmo tempo

`assertCanManageEstoque` aceita ADMIN, PASTOR e SECRETARIO: é o perfil de
**almoxarifado**, não o de aprovação. Usá-lo nas três decisões causava:

| Perfil | Matriz | Comportamento real |
|---|---|---|
| SECRETARIO | "✅ (solicita)" | **aprovava e executava** a própria compra |
| FINANCEIRO | "✅ (aprova)" | recebia **403** |

## Caminho completo sem segunda pessoa

Não havia nenhuma checagem de segregação. Combinado com o bug de cargo, um
SECRETARIO podia: solicitar a compra → aprovar a própria solicitação →
registrar o pagamento saindo do caixa. Nenhum segundo par de olhos em
organização que lida com doação.

Provado por reversão: removendo `assertNaoAutoaprovacao`, os 2 testes de
autoaprovação voltam a falhar.

## Ambiguidade da matriz, resolvida por decisão

A matriz marca ADMIN e FINANCEIRO com "✅ (aprova)" e SECRETÁRIO com
"✅ (solicita)", mas o PASTOR tem apenas "✅", sem anotação. Levei ao usuário em
vez de escolher sozinho: decidido que o "✅" puro significa acesso total,
então o PASTOR aprova.

## RN-EST-06 dizia mais do que era praticável

O texto afirmava que `solicitadoPor`, `aprovadoPor` e `compradoPor` são "`Membro`
**distintos**". Ao pé da letra, isso exige **três pessoas com cargo por compra**,
e numa igreja pequena nenhuma requisição chegaria a COMPRADA — travaria por
falta de gente, não por falta de permissão.

Apresentei a consequência e o usuário optou pelo bloqueio mínimo: quem solicita
não aprova, mas pode executar a compra que outra pessoa aprovou. A regra foi
reescrita para dizer isso, em vez de manter um texto que o código nunca
cumpriria.

## Camada 1 duplicava a regra errada

`estoque.requisicoes.$id.tsx` tinha `["ADMIN", "PASTOR", "SECRETARIO"]`
**hardcoded** no `podeGerenciar`. Mesmo corrigindo o service, a UI continuaria
oferecendo o botão ao SECRETARIO e escondendo do FINANCEIRO. Agora deriva de
`APROVAR_REQUISICAO_CARGOS`.

É o terceiro caso nesta auditoria em que a mesma regra escrita em dois lugares
divergiu — depois do escopo de membros (Fase 7) e dos filtros de relatório
(Fase 4).

---

# Fase 9 — Integridade financeira

## A regra estava errada, não o código

O plano previa remover `permitirSaldoNegativo: true` por causa da RN-FIN-04.
Mas o HEAD de onde partimos é `e92d6e49 fix(financeiro): permite saldo negativo
no caixa`, ou seja, o comportamento foi introduzido **de propósito**.

Levei ao usuário em vez de reverter: decidido que o comportamento atual é o
correto. O trabalho virou documental.

**A trava não é uniforme, e a diferença faz sentido:**

| Operação | Saldo negativo | Por quê |
|---|---|---|
| Lançamento de SAÍDA | permitido | Despesa que já ocorreu precisa ser registrada mesmo sem cobertura. Impedir o registro não impede o gasto, só esconde o rombo. |
| Transferência entre caixas | bloqueado | Decisão tomada agora, com saldo conhecido. Permitir seria fabricar dinheiro. |
| Compra de requisição | bloqueado | Mesma lógica (`requisicaoCompra.server.ts:329`). |

## `travarSaida()` nunca existiu

Citado em `REGRAS_DE_NEGOCIO.md` como implementação da RN-FIN-04 e em
`DESCRIÇÃO_DOS_MODULOS.md` como "Motor de Validação de Saldo". Não há nenhuma
ocorrência no código. Quem faz o trabalho é `assertSaldoSuficiente`. Removido dos
dois documentos.

## A5 — Dízimo em saída contava como contribuição

O schema aceitava qualquer combinação de categoria e tipo, e
`getDizimosByMembro` (`finance.server.ts:80-83`) filtra `categoria: "DIZIMO"`
mas **não** o tipo. Uma saída classificada como dízimo entrava no histórico de
fidelidade do membro como se fosse contribuição dele.

Corrigido em duas camadas: `TIPOS_POR_CATEGORIA` no schema impede criar, e o
filtro `tipo: "ENTRADA"` na consulta protege contra registros gravados antes da
trava.

Verificado no banco: 228 lançamentos DIZIMO, **todos ENTRADA**. Nenhuma
violação existente, nenhuma migração de dados necessária.

## B3 — Teto de valor ausente

`Int` do Prisma é de 32 bits com sinal. Acima de 2.147.483.647 centavos
(R$ 21.474.836,47) o banco estourava com erro não tratado em vez de devolver
mensagem de validação.

`VALOR_CENTAVOS_MAX` aplicado em `lancamentos`, `transferencias` e
`requisicaoCompra`. `estoque.ts:36` já tinha teto próprio de `2_000_000_000`,
abaixo do limite, e foi deixado como está — é inconsistente, mas não é bug.

## Erro meu de processo

Editei `finance.server.ts` enquanto a suíte completa já estava em execução, o
que torna aquele resultado inválido como verificação. Rodei de novo no estado
estável antes de commitar.

---

# Fase 10 — Estoque e LGPD

## A8 — IP em claro, e um teste que sustentava o vazamento

`ALLOWED_FIELDS` do `safeLog` continha `"ip"`, então o endereço ia para o
console em texto puro, contra a GUIDELINES §7. Três agravantes:

1. `rate-limit.server.ts:43` afirmava no comentário que "raw IP nunca toca o
   log" — falso justamente por causa dessa allowlist.
2. Havia um **teste pré-existente** exigindo `ALLOWED_FIELDS.has("ip") === true`.
   Corrigir o vazamento quebrava a suíte e pareceria regressão.
3. O hash era SHA-256 **puro**. IPv4 tem 2³² endereços: o valor é revertido por
   força bruta em minutos, e dado reidentificável continua sendo dado pessoal
   para a LGPD.

Agora é HMAC-SHA256 com segredo derivado de `SESSION_SECRET`, com rótulo de
separação de domínio. `logAction` envia `ipHash` ao `safeLog`: seria filtrado de
qualquer forma, mas bastava alguém reintroduzir `"ip"` na allowlist para o
vazamento voltar.

**Compatibilidade:** os 151 `ipHash` já gravados usam o algoritmo antigo e não
são comparáveis com os novos. Nenhum código compara esses valores entre
registros, então o impacto é só de correlação histórica.

## A9 — Hard-delete contornava a proteção do schema

`excluirItem` apagava `movimentacaoEstoque` e `manutencaoAtivo` antes do item, na
mesma transação, contornando o `onDelete: Restrict` que existe exatamente para
proteger a trilha. Em estoque de igreja a movimentação é a prova de quem retirou
o quê.

Item com histórico agora só pode ser arquivado; item nunca usado segue
excluível. A reversão do guarda revelou um efeito colateral do estado anterior:
sem ele, o `delete` bate no `Restrict` e o usuário recebe erro cru do Prisma em
vez de mensagem clara.

## A6 — Laudo técnico nunca era gravado

`baixaPorPerda` recebia só `{ motivo }`; `urlLaudoTecnico` existia no schema e
ficava sempre nulo.

**Por que não refatorei o `ComprovanteUpload`:** ele anexa a um lançamento já
salvo e chama endpoint de vínculo. O laudo precisa subir **antes** de existir
`ManutencaoAtivo`, então o padrão correto é o do avatar em `membros.novo` —
hidden input com o `uploadId`, vínculo feito pela action. Forçar um componente a
servir aos dois fluxos acoplaria coisas diferentes.

O hidden input só recebe valor quando o arquivo chega a READY, então o schema
barra submit com arquivo em processamento.

**A validação não se contenta com o id:**

| Checagem | O que fecha |
|---|---|
| Existe e não apagado | id inventado |
| Status READY | MIME real ainda desconhecido |
| `userId` é quem dá a baixa | **id de upload alheio** |
| `kind` documento ou imagem | áudio/vídeo como "laudo" |

Roda antes da transação, com teste confirmando que o item permanece
`DISPONIVEL` e ativo quando o laudo é recusado.

## Padrão recorrente: teste que trava o bug

Segundo caso na auditoria. Na Fase 2, o teste de limite de 12 discípulos passava
pelo motivo errado, capturando o erro da flag em vez do limite. Aqui, uma
asserção exigia o campo que vazava.

Suíte verde num comportamento que contraria a documentação é motivo para
desconfiar do teste, não só do código.

## Terceiro comentário que afirmava o oposto do código

Depois de `normalizeQ` ("lowercase resolve case") e de `travarSaida()`
(inexistente), agora `rate-limit.server.ts` ("raw IP nunca toca o log").

---

# Fase 11 — Concorrência e transações

## Convite: não era só corrida, o token era reutilizável

`usarConvite` selecionava apenas `id` e `membroId`, **sem olhar `usedAt` nem
`expiresAt`**, e gravava incondicionalmente. A checagem vivia só em
`validarConvite`, chamado antes pela action.

Consequência maior que a corrida: um token **já consumido voltava a funcionar**
se `usarConvite` fosse chamado direto, e um expirado também. Em convite de acesso
administrativo, um link vazado seguia valendo depois de usado.

Agora o consumo é `updateMany` condicional. A ordem importa: consome o token,
depois grava a senha, na mesma transação — falha ao gravar desfaz o consumo.

## Requisição de compra: o achado mais grave da fase

Todo o bloco financeiro estava aninhado em `if (req?.itemEstoqueId)`.

`itemEstoqueId` é nulo justamente quando a requisição é para **item ainda não
cadastrado** — o caso comum de "precisamos comprar algo que não temos". Nesses
casos a compra **não gerava lançamento e não debitava o caixa**: o dinheiro saía
e o sistema não registrava.

Repor estoque e registrar saída de dinheiro são efeitos independentes; cada um
passou a ter a própria condição dentro da mesma transação.

**Segundo problema na mesma função:** a transição de status rodava fora da
transação dos efeitos. Saldo insuficiente deixava a requisição marcada como
COMPRADA sem dinheiro ter saído nem estoque entrado — estado inconsistente e
irreversível pela UI.

**Terceiro:** o saldo era gravado como valor absoluto calculado a partir de uma
leitura, perdendo qualquer escrita concorrente. Agora é `decrement`.

**Ganho colateral:** reusar `assertSaldoSuficiente` trouxe a validação de caixa
arquivado, que não existia nesta função.

## Idempotência autorizava qualquer conteúdo

O resultado em cache era devolvido sem comparar nada. Reusar a chave com outro
valor, origem ou destino devolvia 200, e quem chamou acreditava que a **nova**
transferência tinha acontecido. A chave identifica uma tentativa, não autoriza
qualquer conteúdo.

## Quinto caso de regra duplicada

`requisicaoCompra` reimplementava a checagem de saldo que `assertSaldoSuficiente`
já fazia — e, como de hábito, a cópia era pior: faltava a validação de caixa
arquivado. Casos anteriores: escopo de membros (Fase 7), filtros de relatório
(Fase 4), cargos de aprovação (Fase 8), lista de cargos na rota de requisição
(Fase 8).

## Ressalva sobre os testes de concorrência

O SQLite serializa escritas, então `Promise.allSettled` **não reproduz corrida
real de banco**. Os testes verificam a garantia observável — a condição está no
`WHERE` do update e o efeito acontece uma vez só — não o paralelismo.

Pelo mesmo motivo o `P2002` não se manifestou. A comparação de payload, que era
a falha real, está coberta. Marcado nos comentários dos testes para não dar falsa
confiança.

---

# Fase 12 — Roteamento e tratamento de erro

## Uma rota existia mas não era alcançável

`app/routes/app/financeiro.transferencias.$id.tsx` tinha loader, action e UI
completos, e a Sidebar linkava para `/app/financeiro/transferencias`. A rota
nunca foi registrada em `app/routes.ts`: qualquer clique caía no 404.

Nenhum teste podia pegar isso, porque todos os testes de rota importam o módulo
diretamente — o registro é exatamente a parte que ninguém exercitava. Por isso
`app/routes.test.ts` passou a testar o **invariante**: todo link da Sidebar tem
rota registrada. Provado por reversão (desregistrar a rota faz o teste falhar).

## `throw new Response` perdia os valores do formulário

Em `membros.novo.tsx` e `membros.$id.tipo.tsx` os erros de validação eram
lançados como `Response`, o que sobe para o `ErrorBoundary` e descarta tudo que
o usuário digitou. Trocado por `return data({ errors }, { status: 422 })`, que
volta para o componente com os campos preenchidos.

## `error.message` cru na tela

Mensagens do Prisma (`Unique constraint failed on the fields: (\`email\`)`)
chegavam ao usuário final. `app/lib/error-messages.ts` mapeia os códigos para
texto de domínio e cai em `MENSAGEM_GENERICA` no que não reconhece — o mapa é
allowlist, não blocklist, para não vazar o próximo erro desconhecido.

---

# Fase 13 — Endurecimento de autenticação

## CRÍTICO: takeover de conta por POST único em `/recuperar-senha`

A rota tem dois passos. O passo 1 (`step=verificar`) confere e-mail + nome. O
passo 2 (`step=redefinir`) grava a senha nova — e **não verifica nada do passo
1**: não há token, não há sessão, não há marca no banco. O único elo entre os
dois passos é um campo `email` escondido no formulário, enviado pelo cliente.

Quem souber o e-mail de alguém assume a conta com uma requisição:

    POST /recuperar-senha
    step=redefinir&email=admin@igreja.local&senha=Nova1!xx&confirmarSenha=Nova1!xx

Provado em `app/routes/public/recuperar-senha.test.tsx`: depois do POST, a senha
original não autentica mais e a do atacante autentica. A rota está registrada em
`app/routes.ts` e é pública. Não havia nenhum teste cobrindo este arquivo.

O passo 1 também não verifica identidade de verdade:

    !nomeNormalizado.includes(inputNormalizado) && !inputNormalizado.includes(nomeNormalizado)

Aceita qualquer pedaço do nome (`"Maria"` passa para "Maria da Silva Pereira") e,
pelo segundo termo do OU, qualquer string que contenha o nome. Mas isso é
secundário: o passo 2 nem consulta o resultado do passo 1.

Não há infraestrutura de e-mail no projeto (sem nodemailer, SMTP, Resend ou
SendGrid).

**Correção (decisão do usuário: opção a).** O autosserviço foi removido: a rota
virou página informativa, sem `action` e sem formulário. A redefinição passou a
ser o fluxo de convite, que já existia e já era seguro — um administrador gera o
link em `/app/membros/:id` (`intent=gerar-convite`, gate de ADMIN) e o membro
define a própria senha em `/convite/:token`, com token UUID v4 de uso único,
validade de 2 horas e consumo transacional. Nenhum código novo de autenticação
foi escrito; só foi apagado o caminho inseguro.

O teste que restou é estrutural: trava a **ausência** de `action` na rota
pública. Não dá para testar que um POST não troca a senha chamando uma função
que não existe mais; o que precisa ficar guardado é que ninguém reintroduza o
caminho de escrita. Provado por reversão (adicionar um `action` vazio faz o
teste falhar).

Os schemas `RecuperarSenhaStep1Schema` e `RecuperarSenhaStep2Schema` foram
removidos de `schemas/auth.ts` junto com o formulário.

## O único rate limit do projeto estava em código morto

`checkRateLimit` existia, estava testado e tinha até tela de admin
(`membros.$id.tsx` lista IPs bloqueados). O único chamador era
`app/api/auth/login.ts` — **não registrado em `app/routes.ts`**, portanto nunca
executado. A tela de admin lia baldes que ninguém preenchia e estava
permanentemente vazia; a rota real de login não tinha limite nenhum.

Segundo caso do mesmo padrão da Fase 12: arquivo completo, testado, inalcançável.
`app/api/auth/logout.ts` está na mesma situação.

## A chave do rate limit não podia ser o `clientIP`

`login.tsx` resolvia o IP como `x-forwarded-for ?? x-real-ip ?? formData("clientIP")`.
O `clientIP` vinha de um `<input type="hidden">` preenchido pelo hook
`useClientIP`, que buscava o endereço em `api.ipify.org`. Dois problemas:

1. **Burla trivial do limite:** o valor é escolhido por quem envia. Trocar o
   campo a cada tentativa daria um balde novo por tentativa.
2. **Vazamento para terceiro:** o IP de todo visitante da tela de login era
   entregue ao ipify sem base legal (LGPD art. 7º), e a auditoria gravava um
   endereço forjável como se fosse evidência.

Campo, hook e leitura server-side removidos. O IP agora sai só de headers de
proxy.

## O balde "unknown" trancaria a aplicação inteira

Sem proxy na frente (desenvolvimento), `ip` é `"unknown"` para todo mundo. Com
chave única, três senhas erradas de qualquer pessoa bloqueariam o login de todos
por uma hora. A chave passou a ser `ip:<ip>` quando há header e
`email:<email>` quando não há.

## `AuditLog` com `Cascade` apagava a própria evidência

`onDelete: Cascade` na FK de `audit_log` significava que apagar um membro apagava
junto todo o histórico de ações sobre ele — inclusive a prova de atendimento a um
pedido de eliminação (LGPD art. 18, VI). Trocado por `SetNull`: o vínculo com o
titular é cortado, o evento permanece.

## GET em `/logout` encerrava a sessão

O loader chamava o action. `<img src="https://.../logout">` em qualquer site
deslogava quem estivesse autenticado, e um prefetch de link ou um crawler fazia
o mesmo sem intenção. O loader agora só redireciona; quem encerra sessão é o POST.

## HMAC do IP já estava feito

Item do plano já resolvido na Fase 10 (`audit.server.ts` usa `createHmac` com
`SESSION_SECRET` e rótulo de separação de domínio). Nada a fazer.

## Os endpoints órfãos foram removidos

`app/api/auth/login.ts` e `app/api/auth/logout.ts` (mais seus testes) saíram do
repositório. Ambos tinham testes passando, o que dava a impressão de que o login
da aplicação tinha rate limit — não tinha.

`docs/architecture/ARCH.md:1652` registra que `index("app/api/auth/login.ts")`
foi removido de `routes.ts` ainda na S01. Ou seja, os arquivos ficaram órfãos de
propósito e nunca foram apagados, e os testes continuaram verdes por mais de uma
dezena de sprints cobrindo código que não rodava. O diretório `app/api/` deixou
de existir; os endpoints vivos estão em `app/routes/api/*`.

### Cadeia de código morto que isso expõe (pendente de decisão)

Com o endpoint fora, ficam sem nenhum consumidor:

- `app/lib/validators/auth.ts` (8 testes) — era importado só por ele.
- `app/lib/validators/common.ts` (17 testes) — nenhum importador nunca.
- `app/lib/schemas/index.ts` — barril que reexporta os dois e que **ninguém
  importa** (nenhum `from "~/lib/schemas"` no projeto).

Não removi: o usuário autorizou retirar os endpoints, não a cadeia inteira. Os 25
testes desses módulos passam e cobrem validadores corretos — o problema é que
nada os usa.

---

# Fase 14 — Alinhamento com as regras de negócio

Decisões do usuário: 1=c (união), 2=b (flag em vez de cargo), 3=a (SECRETARIO
escreve escalas), 4=b (corrigir a matriz para o PASTOR).

## `DISCIPULADOR` nunca existiu como cargo

A matriz de RBAC anunciava "6 perfis administrativos (enum `Cargo`)". O enum tem
5 — `DISCIPULADOR` não está lá, e o mecanismo real é a flag booleana
`Membro.isDiscipulador`.

Consequência: `user.cargo === "DISCIPULADOR"` era sempre falso. Três ramos
mortos (`dashboard.server.ts:97`, `members.server.ts:202` e `:293`). Mais grave
que o código morto: **o escopo restrito de discipulador não existia na prática**,
embora dezenas de comentários pelo projeto afirmassem que existia.

A flag é **capacidade, não papel**. O gate passou a ser "não tem cargo amplo"
(ADMIN, PASTOR, SECRETARIO, FINANCEIRO), não "tem a flag" — senão um ADMIN que
acompanha pessoas teria a lista restringida, o que seria regressão.

## Matriz e código discordavam em direções opostas

- **Escopo do LIDER_MINISTERIO:** a matriz previa filtro por ministério, o código
  aplicava filtro por discipulado. Quem lidera um ministério mas não discipula
  ninguém abria a lista de membros **vazia**, e a tela não dizia por quê. Agora é
  a união de três conjuntos: a si mesmo, seus discípulos e os membros dos
  ministérios que lidera.
- **SECRETARIO em escalas:** a matriz dava ✅, o código dava só leitura — e o
  comentário no topo do arquivo repetia a restrição, então código e comentário
  concordavam entre si e discordavam do documento aprovado.
- **PASTOR em estoque:** a matriz dava 👁, o código sempre teve
  `ESTOQUE_MANAGE_CARGOS = ["ADMIN", "PASTOR", "SECRETARIO"]`. Aqui o código é
  que estava certo: negar a edição de item a quem a matriz já habilita a aprovar
  a requisição de compra era incoerente. Corrigida a matriz.

## `ministerioLideranca` no singular não cabia no schema

A nota da matriz falava em `user.ministerioLideranca`, mas a liderança mora em
`MinisterioMembro.lider`, que é **por vínculo**: a mesma pessoa lidera N
ministérios. `SessionUser` recebeu `ministeriosLiderados: string[]`.

## `SessionUser` estava declarado duas vezes

`session.types.ts` e `session.server.ts:51` declaravam o tipo de forma
independente e idêntica. Estruturalmente iguais, o TypeScript aceitava os dois
indistintamente — e divergiriam em silêncio no dia em que um ganhasse um campo.
Que foi exatamente este dia. `session.server.ts` passou a reexportar.

Os dois campos novos entraram como **obrigatórios** de propósito: se fossem
opcionais, esquecer de preenchê-los daria `undefined`, que o filtro leria como
"não lidera nada" e devolveria lista vazia sem ninguém perceber. O compilador
apontou os ~70 pontos de construção, quase todos fábricas de teste.

## Sexto caso de regra duplicada

`dashboard.server.ts` reimplementava o filtro de escopo, e a cópia já divergia:
não conhecia os ministérios liderados e carregava o mesmo ramo morto de
`DISCIPULADOR`. Agora chama `escopoDeMembros`. Casos anteriores: escopo de
membros (Fase 7), filtros de relatório (Fase 4), cargos de aprovação (Fase 8),
lista de cargos na rota de requisição (Fase 8), saldo em `requisicaoCompra`
(Fase 11).

## `getMembroById` divergia da lista

Comparava `discipuladorId` à mão em vez de reusar o escopo. Resultado depois da
decisão (c): o líder veria o integrante do seu ministério em `listMembros` e
tomaria 404 ao abrir a ficha dele. Passou a usar `findFirst` com
`AND: [{ id }, escopoDeMembros(user)]`, o que mantém o 404 (e não 403) para quem
existe mas está fora do escopo — um 403 confirmaria que o id é real.

## Três testes declaravam o próprio `SessionUser` e cegavam o compilador

`membros.$id.test.tsx`, `ministerios._index.test.tsx` e `membros._index.test.tsx`
tinham `type SessionUser = { id, nome, cargo }` local, **sombreando** o tipo do
projeto. Quando o tipo real ganhou os dois campos, o compilador não apontou nada
nesses arquivos e a quebra só apareceu em runtime, dentro de `escopoDeMembros`.

Outros quatro arquivos usavam shapes estruturais equivalentes (`Promise<{ id:
string; nome: string; cargo: ... }>`) em vez de importar o tipo, com o mesmo
efeito. Todos passaram a importar `SessionUser`.

A lição é sobre o valor do campo obrigatório: ele só protege onde o tipo é de
fato o tipo. Um alias local idêntico é um buraco silencioso no contrato, e não
havia nada que o sinalizasse antes de a divergência existir.

---

# Fase 15 — Frontend e CSS

## A barra lateral recolhia e o conteúdo não acompanhava

`Sidebar.tsx` e `app.tsx` tinham **cada um** o seu `useState` de recolhido. O
botão só mexia no da barra; o `setSidebarCollapsed` do shell nunca era chamado.
A barra encolhia de 240px para 64px e o conteúdo continuava com 240px de margem,
deixando uma faixa vazia de 176px.

Havia uma segunda camada do mesmo defeito em `app.css`: `.main-area {
margin-left: 15rem }` a partir de 1024px, com a variante recolhida presa a
`body.sidebar-collapsed` — classe que nada no projeto define. Como a folha não
usa `@layer` e as utilities do Tailwind v4 vivem em `@layer utilities`, essa
regra **vencia** a utility `ml-16` em qualquer especificidade. Mesmo com o
estado ligado, acima de 1024px a margem ficaria presa em 240px.

Estado subiu para o shell (a `<Sidebar>` virou controlada) e a regra CSS morta
saiu. O botão ganhou `aria-expanded` e rótulo que troca entre "Recolher menu" e
"Expandir menu". Conferido no CSS gerado pelo build: nenhuma `.main-area` com
`margin-left`.

## Oito diálogos sem `role="dialog"`, sem Escape e sem trava de foco

O plano listava três overlays feitos à mão; a busca por `fixed inset-0` achou
oito, em `estoque._index.tsx` (3), `membros.$id.tsx` (2), `membros.novo.tsx`
(1) e `ministerios.$id.tsx` (2). Nenhum anunciava o diálogo ao leitor de tela,
nenhum fechava com Escape, e Tab levava o foco para a página por baixo.

O `<Modal>` do DS também **não prendia o foco**, embora o `Dialog.tsx` legado
prendesse. Os testes dele usavam `renderToString`, onde `useEffect` não roda, e
por isso só provavam a marcação. `modal-teclado.test.tsx` monta o modal em
jsdom e exercita o teclado de verdade.

## Escape fechava duas camadas de uma vez

Em `ministerios.$id.tsx` os formulários de atividade e de indisponibilidade
abrem **por cima** do `ModalDisponibilidade` (que usa o `Dialog` legado). Os
dois escutam `keydown` no `document`, e o de baixo, registrado primeiro, rodava
primeiro: um Escape fechava o formulário e o calendário juntos. Com a trava de
foco nova, a camada de baixo poderia ainda puxar o foco de volta para si.

`app/lib/modal-stack.ts` é uma pilha compartilhada pelos dois componentes; só o
topo reage ao teclado. Estado de módulo é seguro porque só é tocado dentro de
`useEffect`, que não roda no servidor.

## Guarda estrutural contra overlay novo

`modal-convention.test.ts` lê o fonte de `routes/` e `components/` e falha se
aparecer `fixed inset-0` fora do DS, do `Dialog.tsx` e do drawer mobile. O
defeito é "alguém reescreveu o modal em vez de usar o primitivo", e isso só se
pega olhando o fonte.

## Card mobile de membro

- Avatar próprio com gradientes de paleta literal (`to-teal-500`,
  `from-rose-400`, `to-pink-500`, `to-orange-500`), que não acompanham o dark
  mode. A tabela desktop já usava o `<Avatar>` do DS, então o mesmo membro
  mudava de cor conforme a largura da tela. Trocado pelo primitivo.
- Discipulador e ministérios voltaram. O loader manda os dois e a tabela
  mostra, mas um redesenho tirou-os do card. O teste da Fase 2 que **travava a
  ausência** ("não exibe discipulador nem ministérios") foi removido — tinha
  sido escrito para registrar o estado, não para defendê-lo.

## Itens do plano que já estavam resolvidos

- `<html lang>` já era `pt-BR` em `root.tsx`; só `app/AGENTS.md` dizia `"en"`.
- `app/components/_old/` já tinha sido removido na Fase 2.

## Fora de escopo, registrado

`GerenciarFuncoes.tsx` usa `style={{ backgroundColor: f.cor ?? "#3B82F6" }}`.
A cor é escolhida pelo usuário para cada função, então é dado, não estilo. O
fallback em hex não troca com o tema, mas virar `var(--color-accent)` quebraria
a concatenação de opacidade (`+ "15"`) que o componente faz.

---

# Fase 16 — Auditoria da cobertura restante (relatórios brutos, a verificar)

## 1. Patrimônio, eventos e células (subagente, 3m)

| # | Sev. | Local | Resumo | Evidência |
|---|---|---|---|---|
| 1 | alto | `eventos.novo.tsx:36-39`, `celulas.novo.tsx:166-171`, `celulas.$id.editar.tsx:27-35` | loaders sem RBAC nem `escopoDeMembros` listam o cadastro inteiro a qualquer sessão (inclui membro sem cargo) | leitura |
| 2 | alto | `eventos.novo.tsx:58,62` + `eventos.server.ts:228` | `"YYYY-MM-DDTHH:MM:00"` sem offset vira instante no fuso do processo; Docker em UTC grava evento 3h adiantado, pode mudar de dia; mismatch de hidratação na listagem | executado (`TZ=UTC node`) |
| 3 | médio | `patrimonio.$id.tsx:77-79` | `toLocaleDateString` sem `timeZone` em `dataAquisicao`/`fimGarantia`: 01/03 vira 29/02 no navegador; fora do `DEBITO_CONHECIDO` | executado |
| 4 | médio | `celulas.server.ts:188-193,238-245` | RN-CEL-01 (líder precisa pertencer a ministério) não validada | leitura |
| 5 | médio | `celulas.$id.tsx:60,264` | detalhe da célula expõe e-mail dos participantes fora do escopo do LIDER_MINISTERIO | leitura |
| 6 | médio | `eventos.server.ts:126-139`, `celulas.server.ts:55-63` | matriz dá ✅ Eventos ao LÍDER MIN. e 👁 ao discipulador sem cargo; código bloqueia ambos; botão "Novo Evento" para todos | leitura — **decisão** |
| 7 | baixo | `eventos.server.ts:270,301-318` | sem máquina de estados (RN-EVE-02), REALIZADO→CANCELADO→delete físico; hoje sem rota chamando | leitura |
| 8 | baixo | `celulas.server.ts:326-333` e rotas | duplo submit em vincular → P2002 → 500; P2002 de `nome` mostrado como "já lidera outra célula" | leitura |
| 9 | baixo | `patrimonio.$id.tsx:116,127` | botão "Dar baixa" para PASTOR/SECRETARIO, mas baixa é só ADMIN (403 ao clicar) | leitura |
| 10 | baixo | `eventos.novo.tsx:61-63` | `dataFim` descartada sem aviso se `horaFim` vazio; aceita fim antes do início | leitura |

Lacuna da guarda de data: `date-convention.test.ts` não detecta `toLocaleDateString` sem `timeZone` nem ISO local sem offset — #2 e #3 passaram por ela.

## 2. Escalas, geração, disponibilidade e funções (subagente, 4m)

| # | Sev. | Local | Resumo | Evidência |
|---|---|---|---|---|
| 1 | alto | `gerarEscalas.server.ts:60-76` | regerar apaga TODAS as automáticas do mês, inclusive REALIZADA/CONFIRMADA e editadas; UI promete "editadas são preservadas" | leitura |
| 2 | alto | `gerarEscalas.server.ts:30-31`, `disponibilidades.server.ts:59,211,221`, `escalas.$id.editar.tsx:128` | automáticas em 03:00Z, manuais em 00:00Z na mesma coluna; regerar duplica a do dia 1 e apaga a do dia 1 do mês seguinte | executado |
| 3 | alto | `escalas._index.tsx:19-22,309-311,711-721` | lista mostra escala manual no dia anterior (01/03 → "Sáb, 28/02") | executado |
| 4 | alto | `escalas.server.ts:125-131`, `232-237` | LIDER_MINISTERIO escreve onde é só membro; ignora `lider`/`ministeriosLiderados` | leitura |
| 5 | médio | `gerarEscalas.server.ts:60-150` | delete+recreate sem transação: duplo clique duplica o mês; falha no meio esvazia | leitura |
| 6 | médio | `gerarEscalas.server.ts:109-130` | mesmo membro em várias funções da mesma atividade; ignora `funcaoId` do membro | leitura |
| 7 | médio | `escalas.server.ts:396-428` | `adicionarVoluntario` aceita membro de outro ministério, indisponível e escala terminal | leitura |
| 8 | médio | `disponibilidades.server.ts`, `funcoesMinisterio.server.ts`, `gerarEscalas.server.ts:20` | LIDER_MINISTERIO vê botões mas leva 403 em gerar/indisponibilidade/funções do próprio ministério | leitura |
| 9 | médio | `escalas.novo.tsx:136-153` | escala criada antes dos voluntários sem transação; voluntário repetido → 500 e escala órfã | leitura |
| 10 | médio | `escalas.server.ts:359,493` | CANCELADA não é terminal (RN-ESC-02) | leitura |
| 11 | baixo | `escalas.$id.editar.tsx:48,74` | loader de edição ainda barra SECRETARIO — **correção minha da Fase 14 incompleta**; lista local de cargos, sétimo caso de regra duplicada | **verificado por mim** |
| 12 | baixo | `escalas.server.ts:264-279` | IDOR de leitura em `/escalas/:id/editar` para LIDER de outro ministério | leitura |
| 13 | baixo | `disponibilidades.server.ts:125-140`, `funcoesMinisterio.server.ts:69-87` | indisponibilidade de não-membro; função de outro ministério atribuível | leitura |
| 14 | baixo | `escalas._index.tsx:155-191` | action sem try/catch e `status` sem validação → 500 | leitura |

## 3. Storage e rotas `/api/*` (subagente, 6m)

| # | Sev. | Local | Resumo | Evidência |
|---|---|---|---|---|
| A1 | alto | `api/lancamentos.$id.anexo.ts:24,45-51,55-69` | SECRETARIO troca e apaga do storage o comprovante de um DÍZIMO (rota sem service, sem filtro RN-MEM-03); 404 vs 200 revela existência | **verificado por mim** |
| A2 | alto | `api/membros.$id.avatar.ts:38-50,63-79`, `api/lancamentos.$id.anexo.ts:36-42` | vínculo aceita qualquer `uploadId` (de outro usuário, contexto, kind, até soft-deleted); substituir apaga fisicamente o arquivo antigo, destruindo comprovante alheio | **verificado por mim** |
| A3 | médio | `api/uploads.ts:92-123,127`, `worker.server.ts:157` | chave física = sha256 e dedup ignora o autor; vários Upload/membros dividem um objeto, apagar um apaga todos; dedup vira oráculo | leitura |
| A4 | médio | `api/uploads.$id.ts:30-37` | autoriza por cargo, não contexto: SECRETARIO recebe URL de comprovante de dízimo; FINANCEIRO não vê comprovantes; 403 em vez de 404 | leitura |
| A5 | médio | `api/uploads.ts:37-41` | FINANCEIRO não consegue anexar comprovante (403) | leitura |
| A6 | médio | `uploads.$id.delete.ts:66-71`, `membros.$id.avatar.ts:76-79`, `jobs.server.ts:23`, `financeiro.caixas.$id.tsx:99` | retenção LGPD inexistente (fila `media.cleanup` sem consumidor), variants nunca apagadas, comprovante excluído segue vinculado e servido | leitura |
| A7 | médio | `api/uploads.ts:43,60-65,87`, `worker.server.ts:34,308-312` | corpo inteiro em memória antes do limite; vídeo até 5GB aceito mas worker recusa >100MB → sempre DEAD; staging nunca limpo na falha | leitura |
| A8 | médio | `worker.server.ts:61-80`, `jobs.server.ts:78-101` | job RUNNING nunca recuperado após restart; exceção no loop é unhandled rejection e derruba o Node | leitura |
| A9 | baixo | `image-variants.server.ts:43-51` | variants sempre WebP gravadas como .jpg/.gif; sem limite de pixels próprio | leitura (fonte do sharp) |
| A10 | baixo | `api/uploads.ts:166-183`, `api/uploads.$id.ts:70-78` | `stack` e endpoint S3 devolvidos ao cliente em produção | leitura |
| A11 | baixo | `local-signed-url.server.ts:16-23` | segredo de assinatura hardcoded fora de produção | leitura |
| A12 | baixo | `api/files.$bucket.$.ts:23-46` | sem `nosniff`/`sandbox`; URL vale após soft-delete | leitura |
| A13 | baixo | `magic-bytes.server.ts:111-120` | txt/csv/doc/xls na whitelist mas nunca detectados → sempre rejeitados | leitura |

## 4. Acolhimento, alertas, config, sessão/auth (subagente, 5m)

| # | Sev. | Local | Resumo | Evidência |
|---|---|---|---|---|
| S1 | alto | `config.server.ts:33-38`, `config.acolhimento.tsx:31-66` | `include: { responsavelMembro: true }` serializa `senhaHash`, e-mail, telefone e endereço do responsável para qualquer sessão | **verificado por mim** (loader devolve `config` cru) |
| S2 | alto | `public/login.tsx:189-194` | `safeNext` aceita `/\evil.com` e `/\t/evil.com` → open redirect | **verificado por mim** (`new URL`) |
| S3 | médio | `session.server.ts:164-170` | prazo deslizante nunca expira: sessão vencida é renovada; teste existente trava o comportamento errado | executado |
| S4 | médio | `convite.server.ts:153-156` | definir senha via convite (único fluxo de recuperação) não derruba sessões antigas | leitura |
| S5 | médio | `rate-limit.server.ts:118-121`, `login.tsx:72-84` | sucesso zera o balde do IP (alternar 2 falhas + 1 login próprio = tentativas ilimitadas); 1º valor do XFF é do cliente; Map sem teto | executado |
| S6 | médio | `rate-limit.server.ts:61-70` | "Desbloquear IP" não faz nada: chaves têm prefixo `ip:` desde a Fase 13 — **regressão minha** | **verificado por mim** |
| S7 | médio | `acolhimento.server.ts:71-96` | visitante+alerta e consentimento+primeira visita em duas transações | leitura |
| S8 | médio | `members.server.ts:235-253`, `visitantes.novo.tsx:123` | quem cadastra visitante ou é o responsável pelo acolhimento recebe 404 ao abri-lo | leitura — **decisão** |
| S9 | baixo | `visitantes._index.tsx:59-60`, `acolhimento.server.ts:253-265` | KPIs de visitantes ignoram escopo | leitura |
| S10 | baixo | `alertas._index.tsx:96-97` | só ADMIN resolve alerta; destinatário não-ADMIN nunca resolve | leitura |
| S11 | baixo | `convite.server.ts:58-67,93-106` | convite novo não revoga os anteriores; não confere se o membro ainda tem cargo | leitura |

## Consolidação

48 achados (4 relatórios): 10 altos, 22 médios, 16 baixos. Verifiquei pessoalmente
os 6 de maior risco (A1, A2, S1, S2, S6, escalas #11). Duas regressões são minhas:
S6 (Fase 13 prefixou as chaves e `unblockIP` não acompanhou) e escalas #11 (Fase 14
corrigiu o service e a lista mas não o loader de edição).

Padrão dominante: **regra duplicada** de novo — listas locais de cargos em rotas
(`escalas.$id.editar.tsx`, `api/uploads.ts`, `api/lancamentos.$id.anexo.ts`) e
consultas de membro fora de `escopoDeMembros` (eventos/células/config). As rotas
`/api/*` não passam por service, o que pula a camada 3 do RBAC inteira.

Segundo padrão: a guarda `date-convention.test.ts` não detecta `new Date(y,m,d)`,
`toLocaleDateString` sem `timeZone` nem ISO local sem offset — três achados altos
de data passaram por ela.

---

# Fase 17 — Análise estática de segurança

## Segredos (F-09 a F-15) — verificados por mim, sem exibir valores

| F | Sev. PDF | Status | Evidência |
|---|---|---|---|
| F-09 | crítica | **confirmado, severidade revista** | `.env.development` versionado desde `176f3774` (2026-06-15) e **publicado**: o repositório `github.com/alexandre-henrique-rp/igreja_conect` é público e lista o arquivo na raiz. O `SESSION_SECRET` dele tem o **mesmo hash** do `.env` local. Ver nota abaixo sobre o impacto real. |
| F-10 | crítica | confirmado, **local** | `ADMIN_PASSWORD` do `.env` é literalmente `senha123`. O `.env` está no `.gitignore` e **nunca foi commitado** (`git log --all -- .env` vazio). Risco se o mesmo valor foi usado para semear produção. |
| F-11 | alta | confirmado | `prisma/seed.ts:25` usa `?? "admin123"` fora de produção; em produção (`:283`) exige as variáveis. Fallback só vale fora de prod. |
| F-12 | alta | confirmado no código, **inócuo na config atual** | `client.server.ts:59` honra `STORAGE_TLS_REJECT_UNAUTHORIZED=false` (MITM no S3). O `.env` tem `"false"`, mas `STORAGE_PROVIDER=local`, então o cliente S3 não é usado. |
| F-13 | média | confirmado | `session.server.ts:45` (`"dev-only-not-secret"`) e `local-signed-url.server.ts:22` (`"dev-insecure-secret-change-me"`) — fallback fora de produção. |
| F-14 | baixa | **não procede** | `.env.example` só tem placeholders (`GK` + zeros, secret de 64 zeros); hashes diferem do `.env` real. |
| F-15 | baixa | confirmado | mesmo achado A10 da Fase 16 (`stack` e endpoint S3 em `rejectionDetails`). |

### Impacto real do F-09

O PDF diz "permite forjar sessões". **Não procede assim**: o cookie `__session`
carrega só o `sid` assinado, e o `sid` é um UUID gerado pelo banco
(`session.server.ts:107`). Conhecer o segredo não cria uma sessão válida;
seria preciso também adivinhar um `sid` existente.

O mesmo segredo, porém, protege outras duas coisas, e aí o vazamento importa:

1. **URLs assinadas do storage local** (`local-signed-url.server.ts:17`, e o
   `.env` usa `STORAGE_PROVIDER=local`). Com o segredo, qualquer pessoa assina
   uma URL com validade arbitrária para qualquer `bucket/key`. A chave é o
   sha256 do conteúdo; quem conhece um arquivo (ou recebe o sha256 de
   `/api/uploads/:id`, que o devolve) lê o original e as variants.
2. **HMAC dos IPs da auditoria** (`audit.server.ts:52`, `${SESSION_SECRET}:ip-hash`).
   Com a chave, os 2³² IPv4 voltam a ser revertidos por força bruta — anula a
   correção LGPD da Fase 10.

Se produção usa esse mesmo valor, é preciso **rotacionar** e dar chaves separadas
a sessão, URL assinada e IP. Remover o arquivo do git não basta: o valor já está
no histórico público.

## Dependências (`pnpm audit --prod`, só consulta)

65 alertas (2 críticos, 24 altos). Filtrados pelo que roda em produção
(`react-router-serve` → express):

| Pacote | Instalado | Corrige em | Por que importa aqui |
|---|---|---|---|
| `react-router` / `@react-router/*` | 7.16.0 | ≥ 7.18.5 | DoS não autenticado (2), prototype pollution no deserializador turbo-stream, ReDoS em `matchPath`, **open redirect via tab em `redirect()`** (soma com o S2 do `safeNext`), CSRF por Origin cross-scheme |
| `zod` | 4.4.3 | ≥ 4.6.6 | exaustão de memória validando coleções grandes — toda action valida com zod |
| `sharp` | 0.35.3 | ≥ 0.35.5 | libheif e librsvg — processa imagem enviada por usuário |
| `compression` | 1.8.1 | ≥ 1.8.2 | DoS por vazamento de memória (via `@react-router/serve`) |
| `body-parser` | 1.20.5 | ≥ 1.20.9 | DoS por bytes após corpo comprimido (via express) |
| `morgan` | 1.11.0 | ≥ 1.12.1 | log forging/injection |
| `proxy-addr` | 2.0.7 | ≥ 2.0.8 | crítico, mas só com `trust proxy` por sub-rede; `@react-router/serve` não configura `trust proxy` → **não se aplica** |

Fora do caminho de produção: `hono`, `@hono/node-server`, `mysql2`, `effect`,
`valibot` entram por `prisma`/`@prisma/dev` (CLI e Studio; o app usa SQLite).
`cross-spawn` (crítico) só afeta Windows.

## Observação sobre os arquivos de auditoria

O GitHub já mostra `findings.md`, `progress.md` e `task_plan.md` na raiz, numa
versão antiga. Os 21 commits desta auditoria **não foram enviados**
(`origin/master...HEAD` = `0 21`). O `findings.md` atual descreve como explorar
vulnerabilidades ainda abertas; publicá-lo num repositório público antes das
correções entrega o roteiro.

## Reconciliação F-01..F-08, F-16..F-18 (subagente, 5m)

| F | Sev. PDF | Status | Evidência atual | Commit |
|---|---|---|---|---|
| F-01 | alta | **confirmado** | `membros._index.tsx:88-95` KPIs com `baseWhere = {}`; `:100-104` lista global de discipuladores | — |
| F-02 | baixa | corrigido | `api/search.ts:38,57`, `members.server.ts:278-295` | `606d10c0`, `dee513f4` |
| F-03 | crítica | corrigido (ressalvas = S4/S11 da Fase 16) | `recuperar-senha.tsx` sem action; `convite.server.ts:127-157` | `6b042f0e`, `80697cb2` |
| F-04 | média | parcial | `clientIP` saiu; resta o 1º valor do XFF (= S5) em `login.tsx:72-75` e `logout.tsx:35-38` | `dac2ea0b` |
| F-05 | baixa | **confirmado e pior** | `ministerios.$id.tsx:62-97`: loader sem RBAC devolve vinculados com cargo e 100 membros da igreja a qualquer sessão | — |
| F-06 | baixa | não procede | transferências: gate de módulo e 404 corretos; single-tenant | — |
| F-07 | baixa | parcial | loader certo; **action** `financeiro.lancamentos.$id.tsx:134-186` deixa SECRETARIO mudar status de DÍZIMO; anexo = A1 | — |
| F-08 | baixa | não procede | caixa: gate + filtro de DÍZIMO no service; só a contagem `lancamentosMes` vaza (`caixas.server.ts:286-288`) | — |
| F-16 | baixa | não procede (testado com 10 payloads em jsdom) | `membros.$id.tsx:266-291` escapa antes de formatar; único outro `dangerouslySetInnerHTML` é o script de tema estático em `root.tsx:37` | — |
| F-17 | baixa | confirmado (sem falha explorável hoje) | sem lib de sanitização | — |
| F-18 | baixa | confirmado, sem impacto prático | `worker.server.ts:287,357`; `audit.server.ts:134` loga erro bruto do Prisma | — |

Novos: N-4 **SECRETARIO deduz o total de dízimos do mês** no dashboard
(`dashboard.server.ts:204-209,239-240` — `movimentoMes` sem o filtro que
`fluxoWhere` aplica; diferença entre entradas do mês e o gráfico = dízimos),
N-5 ficha do membro carrega `discipulos`/`ministeriosMembro` sem escopo
(`membros.$id.tsx:94-98,111-118`), N-3 `getBlockedIPs` mostra ao admin os
e-mails de quem tentou entrar. N-1/N-2 coincidem com F-05 e S4.

## Verificações transversais (subagente, 6m)

| # | Check | Sev. | Local | Resumo | Evidência |
|---|---|---|---|---|---|
| X1 | headers | média | `root.tsx:28-48`; sem `entry.server.tsx` | nenhum header de segurança: sem CSP, `frame-ancestors`/X-Frame-Options, HSTS, Referrer-Policy, Permissions-Policy; `/login` pode ser emoldurado para phishing e ações autenticadas sofrem clickjacking a partir de qualquer subdomínio irmão (same-site) | leitura |
| X2 | brute force | média | `public/login.tsx:66,94` | `/login` (anônimo) faz `request.formData()` sem limite de tamanho antes de tudo → OOM do processo único; cada POST bloqueado ainda grava em `AuditLog` → crescimento ilimitado do SQLite | leitura |
| X3 | CSRF | baixa–média | `react-router.config.ts:12-16` + `app/routes/api/*` | checagem de Origin do RR 7.16 (`throwIfPotentialCSRFAttack`) não roda em resource routes; mutações em `/api/*` dependem só de `SameSite=Lax`, que não barra subdomínio irmão | leitura do fonte do RR |
| X4 | erros | baixa | `estoque.$id.{retorno,baixa,manutencao,movimentar}.tsx`, `estoque.novo.tsx:48`, `financeiro.lancamentos.novo.tsx:145-148` | `err.message` cru do Prisma no payload (`Invalid prisma.manutencaoAtivo.findUniqueOrThrow()… Argument id must not be null`) | formato executado |
| X5 | brute force | baixa | `api/uploads.ts:43,61-66,86` | = A7 (upload em memória), só staff | leitura |
| X6 | brute force | baixa | `rate-limit.server.ts:58` | = S6 (desbloquear IP) | leitura |

Verificado e correto: **nenhum mass assignment** (services montam `data` campo a
campo; `.strict()` onde há spread; zod remove chaves extras — executado);
**nenhuma escrita em loader** (CSRF por GET); convite e URL assinada inviáveis de
adivinhar; ErrorBoundary raiz só mostra stack em DEV.

---

# Consolidado das Fases 16 e 17 (ainda sem correção)

Por decisão do usuário, a Fase 17 seguiu sem corrigir a Fase 16. Somando as duas,
**não deduplicado de forma exaustiva**, os itens abertos de maior risco são:

**Críticos / agir antes de publicar qualquer coisa**
1. F-09 — `SESSION_SECRET` em `.env.development` **público no GitHub**, igual ao
   do `.env`; protege URL assinada de arquivo e HMAC de IP. Rotacionar se produção
   usa o mesmo valor; separar as três chaves.
2. S1 — `senhaHash`, e-mail, telefone e endereço do responsável pelo acolhimento
   no loader de `/app/config/acolhimento`, para qualquer sessão.
3. S2 + `react-router` < 7.18.3 — open redirect pós-login (`/\evil.com`, tab).

**Altos**
- Vazamento de cadastro sem RBAC/escopo: F-05 (`ministerios.$id`), eventos/células
  (#1 Fase 16), F-01 (KPIs de `/app/membros`), N-5 (ficha do membro).
- Dízimo exposto ao SECRETARIO: A1 (anexo), F-07 (status), N-4 (total no dashboard), A4.
- A2 — vínculo de upload alheio com exclusão física do arquivo anterior.
- X2 — `/login` anônimo sem limite de corpo (OOM) e gravando no banco.
- Datas: evento no fuso do processo, lista de escalas no dia anterior, regeração
  duplicando escalas.
- Escalas: regeração apaga REALIZADAS e editadas; LIDER escreve onde só é membro.
- Dependências: `react-router` 7.16.0 (DoS não autenticado, prototype pollution),
  `zod` 4.4.3, `sharp` 0.35.3.

**Regressões minhas a corrigir primeiro**: S6/X6 (desbloquear IP, Fase 13) e
escalas #11 (SECRETARIO no loader de edição, Fase 14).

**Decisões pendentes do usuário** (da Fase 16): RBAC de eventos/células vs matriz,
escopo do visitante, política de regerar escalas, número de proxies na frente do
Node, limite de vídeo. **Nova:** produção usa o mesmo `SESSION_SECRET`?

---

# Fase 18 — Críticos e regressões (corrigidos)

- **S1** corrigido: `getConfigAcolhimento` usa `select`. Varri os 26 `include`
  do projeto: era o único que trazia `Membro` inteiro.
- **S2** corrigido: `safeNext` valida pelo parser WHATWG, como o navegador.
- **S6** corrigido: o formato da chave existe só em `rate-limit.server.ts`. A
  regressão escondeu porque os testes usavam chaves que o login não gera mais;
  o teste novo percorre loader → formulário → action.
- **Escalas #11** corrigido: as três rotas usam `podeEscreverEscalas`.
- **F-09/F-13**: o código não lê mais segredo com valor padrão e cada uso tem
  chave própria. **Ação externa pendente**: trocar o `SESSION_SECRET` e criar
  `STORAGE_SIGNING_SECRET` e `IP_HASH_SECRET` em todo ambiente que usava o valor
  publicado. Sem as duas variáveis novas, a aplicação **não sobe** — de
  propósito. O valor antigo continua no histórico público do git; tirar o
  arquivo do índice não o apaga de lá.

Efeito colateral aceito: trocar `IP_HASH_SECRET` muda o HMAC dos IPs gravados
daqui em diante; nenhum código compara `ipHash` entre registros.

---

# Fase 19 — Controle de acesso e escopo (corrigido)

Duas fontes únicas novas, no mesmo espírito de `escopoDeMembros`:

- `escopoDeLancamentos(user)` (`lancamentos.server.ts`) — quem não vê dízimo
  não alcança lançamento de DÍZIMO por nenhum caminho. Quatro caminhos o
  ignoravam: troca de status (F-07), comprovante (A1), dashboard (N-4) e
  `/api/uploads/:id` (A4).
- `podeVerUpload` / `podeEnviarUpload` (`storage/acesso.server.ts`) — acesso a
  arquivo decidido pelo contexto em que ele está vinculado, não só pelo cargo.

As rotas `/api/lancamentos/:id/anexo` e `/api/membros/:id/avatar` deixaram de
gravar direto no banco; a regra está em `vincularComprovante` e `vincularAvatar`,
que validam o upload com `buscarUploadVinculavel`.

Nota sobre N-4: além de filtrar o agregado, a **variação percentual do saldo**
deixou de ser exposta a quem não vê dízimo. O saldo total dos caixas inclui
dízimos por definição (a matriz dá ✅ Financeiro ao SECRETARIO), mas a variação
do mês, combinada com o gráfico sem dízimo, devolvia o total exato.

Achado de passagem: `listarPorCaixa` sobrescrevia `where.categoria` com o
filtro de dízimo e descartava a categoria escolhida na tela pelo SECRETARIO.

**Ressalva de dados legados (A3):** uploads antigos continuam com
`storageKeyPrefix = sha256`. Dois registros antigos do mesmo arquivo ainda
dividem o objeto físico; os novos não.

---

# Fase 20 — Sessão, login e endpoints públicos (corrigido, exceto S5)

- **S3**: o teste antigo afirmava o comportamento errado (sessão com
  `expiresAt` vencido devia ser renovada). Reescrito para exigir recusa.
- **S4/S11**: o convite, único fluxo de recuperação, agora encerra as sessões
  antigas, revoga convites pendentes e não serve a quem perdeu o cargo.
- **X2**: `lerFormularioLimitado` conta os bytes durante a leitura — o limite
  vale mesmo sem `Content-Length`, que um atacante simplesmente omitiria.
- **X3**: o React Router não checa origem em resource routes; a checagem
  própria usa o host da requisição e o de `BASE_URL`, sem repetir o domínio.
- **S5 pendente**: depende de quantos proxies ficam na frente do Node.

## S5 corrigido (decisão do usuário: padrão 1 proxy, configurável)

- `app/lib/client-ip.server.ts`: IP pela **direita** do `X-Forwarded-For`
  (`TRUST_PROXY_HOPS`); com 0, ou com cabeçalho ausente/curto, usa o endereço
  da conexão. O valor vindo do navegador nunca é usado.
- `server.mjs` substitui `react-router-serve`, com o mesmo comportamento
  (compressão, estáticos com cache imutável, morgan, sem `x-powered-by`), e
  grava `socket.remoteAddress` num cabeçalho interno sempre sobrescrito.
- Login com dois baldes: conta (3 falhas/h) e IP (20 falhas/h, para não
  trancar a rede da igreja). Sucesso zera só a conta.
- Verificado ponta a ponta subindo o servidor: 20 tentativas com
  `X-Forwarded-For` e cabeçalho interno forjados, e-mails diferentes → a 21ª
  dá 429. O IP usado foi o da conexão, não os forjados.
- Pego no caminho: com `import` estático, o React carregava em modo
  desenvolvimento e o React DOM em produção (o `NODE_ENV` era definido depois
  dos imports) e toda página dava 500. Também um import de `rbac.server` que
  sobrou sem uso em `financeiro.lancamentos.$id.tsx` quebrava o build.

**Deploy**: a imagem passa a rodar `node server.mjs` e define
`TRUST_PROXY_HOPS=1`. Com proxy, publicar o Node só na rede interna.

---

# Fase 21 — Datas (corrigido)

- Evento, patrimônio, escalas e mais três telas que a auditoria não listou mas
  a guarda nova achou: dados pessoais (conversão e batismo), ficha do membro e
  detalhe do lançamento mostravam data de calendário um dia atrás.
- Migração `20261222120000` converte só os padrões exatos que o código antigo
  gerava em −03 (03:00:00.000Z e 02:59:59.000Z); o banco de dev não tinha
  linhas nessas tabelas.
- **Ressalva de dados:** eventos já gravados em produção ficaram no fuso do
  processo antigo. Se o container rodava em UTC, os horários estão 3 h
  adiantados; não corrigi às cegas porque não sei em que fuso cada registro foi
  criado.
- A guarda de convenção agora vigia cinco padrões. A dívida restante (27
  arquivos, a maioria `toLocaleDateString` sem fuso em instantes) está listada
  por padrão e só pode encolher.
