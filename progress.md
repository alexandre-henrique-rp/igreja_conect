# Progress Log

## Session: 2026-12-20

### Current Status
- **Phase:** 1 - Requirements & Discovery
- **Started:** 2026-12-20

### Actions Taken
-

### Test Results
| Test | Expected | Actual | Status |
|------|----------|--------|--------|

### Errors
| Error | Resolution |
|-------|------------|

---

## Sessão 2026-12-20 — Fase 1 (Módulo de data e semântica de fuso)

**Status:** complete

### Arquivos criados
- `app/lib/date.test.ts` — 17 testes, escritos antes da implementação
- `app/lib/date.ts` — módulo isomórfico de data e fuso
- `scripts/check-date-storage.ts` — inspeção read-only (abandonado em favor do CLI `sqlite3`, ver abaixo)

### Arquivos modificados
- `task_plan.md` — renumeração (12 → 15 fases; relatórios viraram 1–3, bugs 4–14, segurança 15) e Fase 1 marcada completa
- `findings.md` — seção da Fase 1 com a tabela de inspeção e três achados novos

### Verificação executada
| Checagem | Resultado |
|---|---|
| `npx vitest run app/lib/date.test.ts` com `TZ=UTC` | 17 passed |
| idem com `TZ=America/Sao_Paulo` | 17 passed |
| idem com `TZ=Asia/Tokyo` (controle) | 17 passed |
| `npx tsc --noEmit` em `app/lib/date*` | sem erros |
| Teste falhando antes da implementação | confirmado (`Cannot find module './date'`) |

### Erros encontrados
| Erro | Resolução |
|---|---|
| `P2021 no such table: main.jobs` ao rodar o script com `tsx` | Importar `prisma.server` dispara o worker de storage (`startup.server.ts:28`). Troquei a inspeção para o CLI `sqlite3 -readonly`, sem efeito colateral. |
| `Cannot find module 'better-sqlite3'` em `node -e` | pnpm não faz hoisting; o pacote é dependência transitiva do adapter. Usei o CLI `sqlite3` em vez do módulo. |

### Decisões tomadas
- Inspeção feita com `sqlite3 -readonly` em vez do Prisma Client, para não iniciar o worker.
- `toIsoCalendarDate` incluído no módulo porque a Task 3 precisa dele para alimentar `defaultValue` de `<input type="date">`.
- `formatInstantBR` devolve data e hora; se a Task 9 precisar de só-data em São Paulo, acrescenta-se lá, não antes (YAGNI).

### Bloqueio para o usuário
546 de 547 `dataCompetencia` estão em `03:00:00.000Z`. A correção não exige
migração, mas `prisma/schema.prisma:311` tem `@default(now())` num campo de data
de calendário, o que produz data errada para lançamentos criados entre 21:00 e
23:59 de São Paulo. Decisão pendente antes da Fase 2.

---

## Sessão 2026-12-20 — Fase 2 (Reparar a linha de base da suíte)

### Ponto de partida
`npm test` no HEAD `e92d6e49`: 22 arquivos e 74 testes falhando de 1193.
`git status` provou que nenhum arquivo rastreado tinha sido modificado nesta
sessão, então as falhas eram pré-existentes.

### Decisões do usuário aplicadas
| Pergunta | Resposta |
|---|---|
| Regra `isDiscipulador` | Fica, fixtures corrigidas e regra documentada em RN-MEM-04 |
| Guard do `Pagination` | Restaurar `total <= 1` no código |
| Pasta `_old/` | Apagar inteira |
| `tests/debug_ministerio.test.ts` | Apagar |
| `ADMIN_EMAIL` no seed | Fixar em `tests/setup.ts` |

### Código de produção corrigido
- `app/lib/movimentacao.server.ts` — `.parse()` recebia `itemId` contra schema `.strict()`; toda movimentação dava 422
- `app/routes/app/estoque._index.tsx` — erro de regra virava ErrorBoundary em vez de erro no formulário
- `app/components/UltimasMovimentacoes.tsx` — getters locais de data deslocavam um dia
- `app/components/fidelidade/CardFidelidade.tsx` — `data === null` não pegava `undefined`
- `app/components/FormLogin.tsx` — `id="main-content"` restaurado
- `app/components/Pagination.tsx` — guard de página única restaurado
- `tests/helpers/db.ts` — `resetTestDb` reescrito para ler de `sqlite_master`
- `tests/setup.ts` — `ADMIN_EMAIL` e `ADMIN_PASSWORD` fixados
- `docs/REGRAS_DE_NEGOCIO.md` — flag `isDiscipulador` documentada em RN-MEM-04

### Testes corrigidos
`discipleship.server`, `members.server`, `transferencias.server`, `estoque`,
`FormMembro`, `UltimasMovimentacoes`, `financeiro.transferencia`, `KpiSaldoTotal`,
`TabFidelidadeFinanceira`, `TabsMembro`, `CardMembro`, `ConfigAcolhimentoCard`,
`TopbarAutenticada`, `Pagination`, `FormLogin`, `FormConfigAcolhimento`,
`prisma/seed`.

### Arquivos removidos
`app/components/_old/` (20 arquivos) e `tests/debug_ministerio.test.ts`.
Removidos com `git rm`, reversível. Verifiquei antes que nenhum arquivo em
`app/**` importava a pasta e que todo nome reutilizado tem cópia própria fora
dela.

### Erros encontrados
| Erro | Resolução |
|---|---|
| `createRoutesStub` com `loader` renderiza vazio sob `renderToString` | O render síncrono precede a promessa do loader. Troquei por mock de `useLoaderData`. |
| `resetTestDb` falhou com `no such table: config_acolhimento` | Lista fixa fora de sincronia com o schema. Reescrito para ler de `sqlite_master`. |
| Teste do seed esperava log "ADMIN já existe" | O seed passou a usar `upsert` e não loga mais isso. Troquei por comparação de id, que é verificação mais forte. |

### Resultado final da Fase 2
`npm test`: **108 arquivos, 1154 testes, 0 falhas**, 144s. Partiu de 22 arquivos
e 74 testes falhando.

`npx tsc --noEmit`: 6 erros remanescentes em 3 arquivos que não toquei
(`escalas._index.tsx`, `escalas.novo.test.tsx`,
`financeiro.lancamentos.novo.test.tsx`), confirmados pré-existentes por
`git diff --quiet HEAD`. Entram na Fase 16.

### Segunda rodada: 4 arquivos que não estavam na contagem inicial
A contagem inicial identificou 19 dos 22 arquivos. Os 3 restantes apareceram no
fim, mais 1 regressão minha.

| Arquivo | Causa | Correção |
|---|---|---|
| `membros._index.test.tsx` | **Regressão minha**: esconder o paginador de página única removeu junto o texto "Exibindo X a Y de N" | Navegação some, contagem permanece |
| `money-format.test.ts` | NBSP do `Intl` comparado com espaço ASCII | teste |
| `membros.$id.discipulado.test.tsx` | flag `isDiscipulador`; nenhum caso do arquivo testa a flag | default local `true`, com justificativa |
| `membros.$id.editar.test.tsx` | 4 testes escritos para `throw Response`; a action usa `return data(..., {status})`, que é o padrão correto | teste |

### Erro meu, corrigido
Um `replace_all` de `cargo: "LIDER_MINISTERIO"` atingiu também um literal de
`SessionUser` em `discipleship.server.test.ts:59`, adicionando `isDiscipulador`
a um tipo que não tem esse campo. Os testes passavam mesmo assim (Vitest não
falha por erro de tipo); quem pegou foi o `tsc`. Reforça rodar typecheck junto
com a suíte.

---

## Sessão 2026-12-20 — Fase 3 (Normalizar `dataCompetencia`)

### Arquivos criados
- `app/lib/schemas/calendar-date.ts` — `calendarDate()` e `todayAsCalendarDate()`
- `app/lib/schemas/calendar-date.test.ts` — 9 testes, verdes em `TZ=UTC`, `America/Sao_Paulo` e `Asia/Tokyo`
- `prisma/migrations/20261220220000_normalize_data_competencia_utc_midnight/migration.sql`

### Código modificado
| Arquivo | Mudança |
|---|---|
| `prisma/schema.prisma` | `@default(now())` removido de `dataCompetencia`, com nota explicando o porquê |
| `app/lib/schemas/lancamentos.ts` | `z.coerce.date()` → `calendarDate()` |
| `app/lib/schemas/transferencias.ts` | default `new Date()` → `todayAsCalendarDate()` |
| `app/lib/requisicaoCompra.server.ts` | `new Date()` → `todayAsCalendarDate()` |
| `scripts/backup-db.ts` | `import "dotenv/config"` + aviso de fallback + log de origem e tamanho |
| `app/lib/finance.server.ts` | desempate `createdAt` em 2 consultas |
| `app/lib/dashboard.server.ts`, `app/lib/relatorios.server.ts`, `app/routes/app/financeiro._index.tsx` | desempate `createdAt` |

### Verificação executada
| Checagem | Resultado |
|---|---|
| `calendar-date.test.ts` em 3 fusos | 9 passed cada |
| Migração testada em cópia, 2 execuções | idempotente, 546 → 0 fora do padrão |
| Dia de São Paulo preservado | distribuição por dia idêntica ao backup convertido |
| `tsc --noEmit` | só o erro pré-existente de `financeiro.lancamentos.novo.test.tsx` |
| Backups antes de aplicar | 2, ambos de 733.184 bytes do banco correto |

### Erros encontrados
| Erro | Resolução |
|---|---|
| `prisma migrate dev` propôs **resetar o banco** | Não executei. Drift pré-existente em `cultos`. Contornado com `migrate deploy`. |
| Cast `z.ZodType<Date, z.ZodTypeDef, unknown>` não compila | `ZodTypeDef` não existe em Zod 4. Removi a anotação e deixei a inferência. |
| 4 testes quebraram criando lançamento sem `dataCompetencia` | Fixtures dependiam do `@default(now())` removido. Campo adicionado explicitamente. |
| `expected 'DIZIMO' to be 'OFERTA'` no dashboard financeiro | Consequência real: 7 lançamentos passaram a dividir a mesma data de calendário. Resolvido com desempate por `createdAt`, que é melhoria de produto, não remendo de teste. |

### Decisões do usuário pendentes de aplicação
Respondidas durante a execução da suíte, serão aplicadas em seguida:
1. Corrigir o drift de `cultos` gerando migration de `executado` + `migrate resolve --applied`.
2. Apagar `prisma/dev.db` (resíduo de 20 KB).

## Fase 12 — Roteamento e tratamento de erro (concluída)
- `npm test`: 122 arquivos, 1330 testes, todos verdes (212s).
- Rota `/financeiro/transferencias` registrada; invariante Sidebar↔rotas coberto por `app/routes.test.ts`.
- `throw new Response` → `return data(..., { status: 422 })` em membros.novo e membros.$id.tipo.
- `app/lib/error-messages.ts` com allowlist de códigos Prisma; `ErrorBoundary` nas 4 rotas tocadas.

## Fase 13 — Endurecimento de autenticação (concluída)
- Rate limit ligado na rota real de login; o único `checkRateLimit` do projeto
  vivia em `app/api/auth/login.ts`, que não está registrado em `app/routes.ts`.
- Campo `clientIP` e hook `useClientIP` removidos (chave de limite escolhida
  pelo cliente + IP de todo visitante indo para `api.ipify.org`).
- `logout.tsx`: GET deixou de encerrar sessão.
- `AuditLog` com `onDelete: SetNull` + migração `20261220234500`.
- CRÍTICO: `/recuperar-senha` trocava a senha de qualquer conta com um POST.
  Autosserviço removido (decisão do usuário, opção a); redefinição passou a ser
  o fluxo de convite, já autenticado e tokenizado.

## Fase 14 — Alinhamento com as regras de negócio (concluída)
- Decisões: 1=c (união), 2=b (flag), 3=a (SECRETARIO escreve), 4=b (corrigir matriz).
- `SessionUser` com `isDiscipulador` e `ministeriosLiderados` obrigatórios; tipo
  deixou de ser declarado duas vezes.
- `escopoDeMembros` virou fonte única também de `getMembroById` e do dashboard.
- ACHADO: `DISCIPULADOR` nunca existiu no enum `Cargo` — escopo restrito de
  discipulador não existia na prática apesar dos comentários.
- ACHADO: 3 testes com `type SessionUser` local cegaram o compilador.

## Fase 15 — Frontend e CSS (concluída)
- Barra lateral: estado de recolhido duplicado em `app.tsx` e `Sidebar.tsx`;
  conteúdo mantinha 240px de margem com a barra em 64px.
- 8 overlays à mão migrados para `<Modal>`; `<Modal>` ganhou trava de foco.
- Pilha de diálogos compartilhada: Escape fechava duas camadas empilhadas.
- Card mobile de membro: avatar do DS e discipulador/ministérios de volta.

## Fase 16 — Cobertura restante (em andamento)
- Linha de base: `npm test` em `10816ac1` — 127 arquivos, 1370 testes, todos verdes.
- Quatro auditorias só de leitura em paralelo: (1) patrimônio/eventos/células,
  (2) escalas/geração/disponibilidade/funções, (3) storage e rotas `/api/*`,
  (4) acolhimento/alertas/config e sessão/auth.
- Nenhuma correção antes do relatório consolidado e da decisão do usuário.

## Fase 17 — Análise estática de segurança (concluída)
- Segredos verificados sem exibir valores: `.env.development` com `SESSION_SECRET`
  público no GitHub e igual ao do `.env`.
- Reconciliação do PDF: 2 corrigidos, 4 não procedem, 2 parciais, 10 confirmados.
- Novos: sem headers de segurança, `/login` sem limite de corpo, `/api/*` fora da
  checagem de Origin, `err.message` cru em 6 ações, dízimo dedutível no dashboard.
- `pnpm audit --prod`: 65 alertas; no caminho de produção, react-router, zod, sharp.
- Nada corrigido; nada enviado ao remoto (21+ commits locais).

## Fase 22 — Regras de escalas
- `55850268`: líder opera só onde `lider = true`; indisponibilidade e função checam o ministério.
- Regeração preserva escala passada, não PENDENTE ou editada (`editadaManualmente`, migração `20261222180000`, backup do dev.db em `/tmp/dev.db.bak-fase22`); apagar e recriar em `$transaction`; sorteio sem repetir pessoa e respeitando `funcaoId`.
- `adicionarVoluntario`/`removerVoluntario` recusam escala terminal; adicionar recusa indisponível. CANCELADA terminal.
- `escalas.novo`: voluntários por zod, criação aninhada (atômica), erros exibidos com `<InfoBox>`.
- `escalas._index`: status por `z.enum`, 404/422 tratados, banner de erro.
- Testes novos: `escalas-geracao.test.ts` (15), `escalas._index.test.tsx` (5), 4 em `escalas.novo.test.tsx`. Prova de reversão: 12/15, 4/4 e 5/5 falhavam antes.
- `escalas-datas.test.ts`: "hoje" fixado em 15/02/2026 (março de 2026 já é passado).

## Fase 23 — Headers, dependências e erros
- CSP com nonce (entry.server + NonceContext + root) e cabeçalhos fixos em server.mjs, regra em `seguranca-http.ts`. Smoke com `node server.mjs` + curl: 6/6 scripts com o nonce do cabeçalho; Playwright (headless shell 1260): login, /app e navegação para /app/membros sem erro nem aviso. `interest-cohort` removido da Permissions-Policy (o Chromium avisa que não conhece). `upgrade-insecure-requests` fora (quebraria o build servido em http local).
- Dependências: react-router 7.18.8, zod 4.6.7, sharp 0.35.6, express 4.22.3; `pnpm dedupe`. Restam só alertas da CLI do Prisma.
- X4: teste `app/routes/app/erros-crus.test.ts` (6/6 falhavam antes). A10: `app/routes/api/uploads-detalhes.test.ts` (2/3 falhavam antes).

## Fase 24 — Storage e o restante
- Storage: `storage-ciclo.test.ts` (15), `uploads-limite.test.ts` (2, reversão provada). Migração `20261222200000_upload_purged_at`; backup do dev.db em `/tmp/dev.db.bak-fase24`.
- Regras: `eventos-celulas-matriz.test.ts` (9/9 falhavam), `visitante-escopo.test.ts` (4/6 falhavam), 2 testes novos em `alertas._index.test.tsx` (falhavam), `celulas-regras.test.ts` (4/5 falhavam), 2 em `patrimonio.$id.test.tsx` (1 falhava).
- Matriz de RBAC: discipulador sem cargo 🚫 em Células e Eventos (era 👁 só no papel).
- Guarda de datas: `visitantes._index.tsx` saiu de `DEBITO_ANTIGO`; teto 15 → 14.
