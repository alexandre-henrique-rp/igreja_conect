# Task Plan: Corrigir bugs verificados do Igreja Conect por severidade

## Goal
Corrigir os bugs da auditoria do Igreja Conect (RR7 + Prisma + SQLite), em ordem de severidade e depois os itens de frontend/CSS, com cada fase entregando um incremento funcional e testável, escrevendo o teste que falha antes da correção (TDD).

## Next Step
Todas as fases concluídas. Pendente com o usuário: segredos em produção, rotação do `SESSION_SECRET` vazado, push só depois de revisar `findings.md` (repositório público).

## Current Phase
Phase 24

## Phases

### Phase 1: Módulo de data e semântica de fuso (America/Sao_Paulo)
- [x] Criar `app/lib/date.ts` isomórfico (sem sufixo: services e componentes consomem)
- [x] `todayInSaoPaulo()` devolve `YYYY-MM-DD` via `Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" })`
- [x] `toUtcDayStart(iso)` e `toUtcDayEnd(iso)` com `Date.UTC`, 00:00:00.000 e 23:59:59.999
- [x] `formatCalendarDateBR(date)` com `timeZone: "UTC"`; `formatInstantBR(date)` com `timeZone: "America/Sao_Paulo"`
- [x] Nenhuma função lê o fuso do processo
- [x] Testes (falham antes): 17 testes verdes com `TZ=UTC`, `TZ=America/Sao_Paulo` e `TZ=Asia/Tokyo`
- [x] Extra: `toIsoCalendarDate` e `parseIso` (rejeita dia inexistente, que `Date.UTC` normalizaria em silêncio)
- [x] Task 2: inspeção read-only via `sqlite3 -readonly` (o singleton Prisma dispara o worker de storage)
- [x] Resultado: 546 de 547 `dataCompetencia` em `03:00:00.000Z` (meia-noite de São Paulo); campos de `membros` já conformes
- [x] PARADO e reportado: migração não é necessária para correção, mas há decisão pendente de normalização
- [x] Demo: suíte roda em três fusos e passa igual; contagem por campo em findings.md
- **Status:** complete


### Phase 2: Reparar a linha de base da suíte de testes
- [x] Rodar `npm test` e registrar a linha de base: 22 arquivos e 74 testes falhando de 1193 (HEAD `e92d6e49`)
- [x] Confirmar por `git status` que as falhas são pré-existentes, não introduzidas nesta sessão
- [x] Diagnosticar os 3 services: os três falham por teste defasado, não por bug de código
- [x] DECISÃO: regra `isDiscipulador` mantida e documentada em RN-MEM-04
- [x] Corrigidas as fixtures de `discipleship.server.test.ts` (opção `isDiscipulador` no helper)
- [x] Corrigida a consulta de `members.server.test.ts` (procurava o visitante entre os próprios destinatários)
- [x] Refeito o mock de rollback de `transferencias.server.test.ts` (proxy no client da transação; antes nunca injetava falha)
- [x] Diagnosticados e corrigidos os 16 arquivos de componente e rota, mais 4 que não constavam na contagem inicial
- [x] DECISÃO: `app/components/_old/` removida inteira (20 arquivos) e `tests/debug_ministerio.test.ts` removido
- [x] DECISÃO: guard do `Pagination` restaurado; navegação some com 1 página, contagem permanece
- [x] DECISÃO: `ADMIN_EMAIL` e `ADMIN_PASSWORD` fixados em `tests/setup.ts`
- [x] Corrigidos 8 defeitos reais de código (ver findings.md), incluindo movimentação de estoque 100% quebrada
- [x] Demo: `npm test` verde — 108 arquivos, 1154 testes, 0 falhas, 144s
- **Status:** complete


### Phase 3: Normalizar `dataCompetencia` e remover o `@default(now())`
- [x] `@default(now())` removido do schema Prisma e do banco (migration `20261220215211_remove_default_data_competencia`)
- [x] `calendarDate()` e `todayAsCalendarDate()` criados em `app/lib/schemas/calendar-date.ts`, com 9 testes em 3 fusos
- [x] Três pontos que gravavam instante corrigidos: schema de lançamentos, schema de transferências e `requisicaoCompra.server.ts`
- [x] Migração `20261220220000_normalize_data_competencia_utc_midnight` aplicada: 546 → 0 registros fora do padrão
- [x] Banco do `npm run dev` confirmado: `dev.db` (733 KB). O `prisma/dev.db` era resíduo de `tsx` sem `.env`, arquivado e removido
- [x] 4 backups feitos antes das escritas; migração validada em cópia com 2 execuções (idempotente)
- [x] Dia de São Paulo preservado: distribuição por dia idêntica ao backup convertido
- [x] Corrigido `scripts/backup-db.ts`, que fazia backup do banco errado e saía com código 0 sem backup
- [x] Drift de `cultos` resolvido (migration `20261220230000_add_executado_to_culto` + `migrate resolve`); `migrate dev` voltou a funcionar
- [x] Desempate por `createdAt` em 5 consultas: data de calendário não distingue lançamentos do mesmo dia
- [x] Demo: `npm test` verde — 109 arquivos, 1163 testes; 547 lançamentos em `00:00:00.000`
- **Status:** complete


### Phase 4: Filtro do relatório customizado
- [x] Task 3: helpers de data aplicados na rota e em `getRelatorioCustomizado`; mês corrente de `todayInSaoPaulo()`
- [x] Task 3: `dataCompetencia` formatada com `formatCalendarDateBR`; fim de período em `23:59:59.999`
- [x] Task 4: `parseFiltrosCustomizado` criado em `app/lib/schemas/relatorios.ts`, nunca lança, 12 testes em 3 fusos
- [x] Task 4: `value="all"` → `value=""` nos 4 selects; cast `as "ENTRADA" | "SAIDA"` removido; `"all"` legado tratado como ausente
- [x] Task 4: parser único compartilhado entre loader e action de CSV
- [x] Task 5: botão "Aplicar filtros" e link "Limpar" adicionados
- [x] Task 5: grid de KPIs movido para fora do `<Form method="get">`
- [x] Task 5: campos confirmados no schema — busca cobre `membro.nome` e `beneficiario`
- [x] Task 5: `name="membro"` adicionado; `membro` e `status` propagados até o `where`
- [x] Task 6: CSV usa o mesmo parser; nome do arquivo com `todayInSaoPaulo()`; coluna `beneficiario` adicionada; ordenação alinhada com a tela
- [x] Task 6: injeção de fórmula fechada em `csvEscape` (`=`, `+`, `-`, `@`)
- [x] Extra: removido ramo `SECRETARIO` do CSV, que era código morto e sobrescrevia a categoria escolhida (item B1)
- [x] Testes: 14 na rota (antes zero) + 12 no parser; correção do `lte` provada revertendo o helper
- [x] Demo: `npm test` verde — 111 arquivos, 1189 testes
- **Status:** complete


### Phase 5: Movimentação completa e propagação da data
- [x] Task 7: confirmado que nenhuma categoria é excluída; `CATEGORIAS_LANCAMENTO` cobre os 7 valores do enum
- [x] Task 7: testes travam a ausência de filtro implícito de status e de `take`
- [x] Task 7: medido — 546 linhas no período completo em menos de 1 ms; sem problema de performance no volume atual
- [x] Task 7: achado novo — falta índice em `dataCompetencia`, a coluna que os 4 relatórios filtram (decisão pendente)
- [x] Task 8: `parsePeriodo` e `parsePeriodoMensal` extraídos e aplicados em DRE, Balancete e Fluxo (loaders e actions)
- [x] Task 8: todos os `toISOString` de `relatorios.server.ts` removidos
- [x] Task 8: BUG NOVO corrigido — `getBalanceteMensal` perdia o dia 1º do mês e vazava o 1º do mês seguinte
- [x] Task 9: corrigidos `TabelaDizimos`, `CardLancamento`, `ExtratoCaixa`, `CaixaHeader`, `membros.$id.editar`, `FormRetorno`, `financeiro.lancamentos.novo`
- [x] Task 9: convenção documentada em `docs/GUIDELINES.md` seção 5a
- [x] Task 9: guarda em `app/lib/date-convention.test.ts`, com 19 arquivos de dívida registrados por módulo
- [x] Testes: 10 de borda nos relatórios, verdes em 3 fusos; guarda provado contra falso positivo
- [x] Demo: `npm test` verde — 113 arquivos, 1214 testes
- **Status:** complete


### Phase 6: Escalonamento de privilégio crítico (C1)
- [x] `assertCanAssignCargo` criada em `app/lib/rbac.server.ts`: só ADMIN concede ou revoga ADMIN e PASTOR
- [x] Alteração do próprio cargo bloqueada para todos, inclusive ADMIN (evita ficar sem administrador)
- [x] Parâmetro `cargoAtual` impede que perfil operacional **rebaixe** um ADMIN
- [x] Chamada em `createMembro` e `updateMembro`; só dispara quando o cargo muda de fato
- [x] Camada 1: `FormMembro` filtra Administrador e Pastor pelo cargo do autor, via loader das 2 rotas
- [x] Extra: default do state era `"ADMIN"` fixo, pré-marcando todo membro novo como Administrador
- [x] Testes: 18 unitários do helper + 9 de integração + 3 de UI
- [x] Verificado removendo a checagem: 5 testes falham e voltam a passar
- [x] Regra documentada em RN-MEM-01
- [x] Demo: `npm test` verde — 114 arquivos, 1244 testes
- **Status:** complete

### Phase 7: IDOR e escopo de alta severidade (A1, A2)
- [x] A1: `assignDisciple` e `unassignDisciple` chamam `getMembroById(discipuloId, user)` antes de gravar
- [x] A1: busca manual de existência removida do `unassignDisciple`, coberta por `getMembroById`
- [x] A2: `escopoDeMembros` extraído como fonte única, consumido por `listMembros` e pela busca
- [x] A2: `buscarMembrosParaAutocomplete` criada; a rota chama o service em vez do Prisma
- [x] A2: tipo `celulas` também passou a exigir cargo
- [x] Extra: removido `q.toLowerCase()` de `listMembros`, que sumia com nome acentuado em maiúsculas
- [x] Testes: 6 de escopo no discipulado + 10 na busca; IDOR provado em vermelho antes
- [x] Demo: `npm test` verde — 116 arquivos, 1260 testes
- **Status:** complete


### Phase 8: Aprovação de requisições por cargo (A3)
- [x] DECISÃO do usuário: aprovam ADMIN, PASTOR e FINANCEIRO; bloqueio só na autoaprovação
- [x] `assertCanAprovarRequisicao` criada; `assertCanManageEstoque` é almoxarifado, não aprovação
- [x] `assertNaoAutoaprovacao` impede aprovar a própria solicitação, inclusive para ADMIN
- [x] Aplicado nas 3 decisões do service (camada 3) e nas 3 da rota (camada 2)
- [x] Camada 1: `podeGerenciar` deriva de `APROVAR_REQUISICAO_CARGOS` em vez de lista hardcoded
- [x] Camada 1: bloco de aprovação some para o próprio solicitante
- [x] Testes: 13, com os dois lados do bug provados em vermelho e o bloqueio provado por reversão
- [x] RN-EST-06 reescrita: "três Membro distintos" travaria igreja pequena
- [x] Demo: `npm test` verde — 117 arquivos, 1273 testes
- **Status:** complete


### Phase 9: Integridade financeira (A4, A5, B3)
- [x] DECISÃO do usuário: saldo negativo em SAÍDA é intencional (commit `e92d6e49`) e foi MANTIDO
- [x] RN-FIN-04 reescrita para descrever a trava real, que varia por operação, com o histórico registrado
- [x] Removida de 2 documentos a referência a `travarSaida()`, citado como "Motor de Validação de Saldo" e inexistente no código
- [x] `TIPOS_POR_CATEGORIA` valida categoria contra tipo; DIZIMO só em ENTRADA, TRANSFERENCIA nos dois
- [x] `getDizimosByMembro` filtra `tipo: ENTRADA`, para não depender só da trava nova
- [x] Verificado: 228 lançamentos DIZIMO no banco, todos ENTRADA — nenhuma migração de dados necessária
- [x] `VALOR_CENTAVOS_MAX` aplicado em lancamentos, transferencias e requisicaoCompra (`Int` de 32 bits)
- [x] Testes: 8 de categoria/tipo + 4 de teto; os 4 bugs provados em vermelho antes
- [x] Demo: `npm test` verde — 117 arquivos, 1283 testes
- **Status:** complete


### Phase 10: Estoque e LGPD (A6, A8, A9)
- [x] A8: `ip` removido da allowlist do `safeLog`; `logAction` envia `ipHash`
- [x] A8: SHA-256 puro trocado por HMAC-SHA256 com segredo (IPv4 tem só 2³² valores)
- [x] A8: corrigido teste pré-existente que exigia `has("ip") === true` e travava o vazamento
- [x] A8: comentário falso de `rate-limit.server.ts` e GUIDELINES §7 atualizados
- [x] A9: hard-delete bloqueado para item com movimentação ou manutenção; só arquivar
- [x] A9: item nunca usado segue excluível, para desfazer cadastro errado
- [x] A6: `DocumentoUpload` criado (fluxo pré-registro, diferente do `ComprovanteUpload`)
- [x] A6: `laudoUploadId` obrigatório no schema; service valida existência, READY, dono e kind
- [x] A6: validação antes da transação, com teste provando que o item não muda de status se recusado
- [x] Testes: 3 de IP + 5 de histórico + 8 de laudo; os três bugs provados por reversão
- [x] Demo: `npm test` verde — 119 arquivos, 1299 testes
- **Status:** complete


### Phase 11: Concorrência e transações (A10, M3, M4, M5, M11)
- [x] Contagem do limite de 12 movida para dentro da `$transaction` que grava
- [x] `assertSaldoSuficiente` aceita `client` opcional; transferência passa o `tx`
- [x] `requisicaoCompra` usa `decrement` e reusa o helper em vez de reimplementar a regra
- [x] Idempotência compara origem, destino e valor; payload diferente dá 409
- [x] `usarConvite` usa `updateMany` com `usedAt: null` e prazo válido, checando o `count`
- [x] ACHADO GRAVE: compra de item novo (`itemEstoqueId` nulo) não gerava lançamento nem debitava caixa
- [x] ACHADO: transição de status rodava fora da transação dos efeitos, deixando COMPRADA sem efeito
- [x] Ganho colateral: validação de caixa arquivado passou a valer na compra de requisição
- [x] Testes: 6 de convite + 1 de limite + 3 de idempotência + 6 de compra
- [x] RESSALVA: SQLite serializa escritas, então os testes verificam a condição no `WHERE` e o efeito único, não paralelismo real. O `P2002` não se manifesta por isso.
- [x] Demo: `npm test` verde — 120 arquivos, 1315 testes
- **Status:** complete


### Phase 12: Roteamento e tratamento de erro (M2, M3, B1)
- [x] Registrar `/financeiro/transferencias` em `app/routes.ts`
- [x] Trocar `throw Response` por `data(..., {status: 422})` em `membros.novo.tsx` e em `membros.$id.tipo.tsx`
- [x] Status 422 em `membros.$id.tsx`
- [x] Mapear códigos Prisma para mensagens de domínio em `app/lib/error-messages.ts`; nunca exibir `error.message` bruto
- [x] `ErrorBoundary` em `membros.novo`, `membros.$id.tipo`, `eventos.novo` e nas rotas de financeiro tocadas
- [x] Testes: `app/routes.test.ts` (5) garante que todo link da Sidebar tem rota registrada; `error-messages.test.ts` (10)
- [x] Prova por reversão: ao desregistrar a rota de transferências o teste novo falha
- [x] Demo: `npm test` verde — 122 arquivos, 1330 testes
- **Status:** complete


### Phase 13: Endurecimento de autenticação (M4 e itens LGPD)
- [x] Rate limit e checagem de bloqueio por IP em `app/routes/public/login.tsx` antes da verificação de senha
- [x] ACHADO: o único `checkRateLimit` vivia em `app/api/auth/login.ts`, rota **não registrada** — nunca executava, e a tela de admin de IPs bloqueados ficava vazia
- [x] Chave do limite é o IP de headers de proxy; sem header, o e-mail (balde único `unknown` trancaria todo o login)
- [x] Removido o campo `clientIP` e o hook `useClientIP`: era chave de rate limit escolhida pelo cliente e mandava o IP de todo visitante para `api.ipify.org`
- [x] HMAC para o hash de IP em `audit.server.ts` — já resolvido na Fase 10
- [x] `AuditLog` com `onDelete: SetNull` em vez de `Cascade` + migração `20261220234500`
- [x] Loader de `logout.tsx` chamava o `action`: GET encerrava sessão (CSRF por `<img src>`, prefetch, crawler). Agora só redireciona
- [x] ACHADO CRÍTICO: `/recuperar-senha` permitia takeover de conta com um POST — o passo 2 gravava a senha sem verificar o passo 1
- [x] Decisão do usuário (opção a): autosserviço removido; redefinição pelo fluxo de convite, que é autenticado e tokenizado
- [x] Testes: 8 de rate limit, 2 de logout por GET, 1 de retenção de auditoria, 1 de ausência de `clientIP`, 3 da rota de recuperação
- [x] Provas por reversão: RED de 10 testes antes da correção; `action` reintroduzido na rota pública derruba a guarda
- [x] Demo: 4ª tentativa do mesmo IP devolve 429 com `Retry-After`
- **Status:** complete


### Phase 14: Alinhamento com regras de negócio (M1, M2, M5, M6, M13, M14, B2)
- [x] Decisões do usuário: 1=c (união), 2=b (flag em vez de cargo), 3=a (SECRETARIO escreve), 4=b (corrigir a matriz)
- [x] `SessionUser` ganhou `isDiscipulador` e `ministeriosLiderados`, obrigatórios; `session.server.ts` passou a reexportar de `session.types.ts` em vez de declarar o tipo de novo
- [x] `escopoDeMembros` virou união de si mesmo + discípulos + membros dos ministérios liderados, e falha fechada para cargo nulo
- [x] ACHADO: `DISCIPULADOR` nunca existiu no enum `Cargo` — 3 ramos mortos, e o escopo restrito de discipulador não existia na prática
- [x] `getMembroById` passou a reusar `escopoDeMembros` (antes divergia da lista)
- [x] `dashboard.server.ts` passou a reusar `escopoDeMembros` (sexto caso de regra duplicada)
- [x] SECRETARIO escreve escalas e passa sem vínculo de ministério, como ADMIN e PASTOR
- [x] Matriz corrigida: 5 perfis (não 6), PASTOR ✅ em estoque, nota de escopo reescrita
- [x] ACHADO: 3 testes declaravam `type SessionUser` local, sombreando o tipo e cegando o compilador — quebraram só em runtime
- [x] Testes: 14 de escopo de membros + 6 de RBAC de escalas; 7 arquivos passaram a importar o tipo real
- [x] Demo: `npm test` verde
- **Status:** complete


### Phase 15: Frontend e CSS (médio e baixo)
- [x] `CardMembro.tsx`: avatar próprio com gradientes literais trocado pelo `<Avatar>` do DS, igual à tabela desktop
- [x] `CardMembro.tsx`: discipulador e ministérios voltaram (o loader mandava, o card não desenhava); removido o teste que travava a ausência
- [x] `<Modal>` do DS ganhou trava de foco (antes só o `Dialog` legado tinha)
- [x] ACHADO: eram 8 overlays à mão, não 3 — migrados em `estoque._index.tsx` (3), `membros.$id.tsx` (2), `membros.novo.tsx` (1), `ministerios.$id.tsx` (2)
- [x] ACHADO: Escape fechava duas camadas de diálogo empilhadas; `app/lib/modal-stack.ts` compartilhado por `<Modal>` e `<Dialog>`
- [x] Guarda estrutural `modal-convention.test.ts` contra overlay novo
- [x] `.empty-illustration` duplicada removida; `.main-area` com `margin-left` removida (vencia a utility por estar fora de `@layer`)
- [x] `.filter-bar` usa `top: var(--topbar-h)`
- [x] `lang`: `root.tsx` já era `pt-BR`; corrigido `app/AGENTS.md`
- [x] ACHADO: `sidebarCollapsed` duplicado — barra recolhia e o conteúdo mantinha 240px de margem; estado subiu para o shell
- [x] `app/components/_old`: já removido na Fase 2
- [x] Testes: 8 de teclado do modal (jsdom), 1 guarda de overlay, 3 do shell (jsdom), 5 do card
- [x] Verificação no CSS gerado pelo build: sem `.main-area` com `margin-left`, `.filter-bar` com `var(--topbar-h)`
- [x] Demo: modal operável por teclado (Escape, Tab/Shift+Tab presos, foco volta a quem abriu)
- **Status:** complete


### Phase 16: Cobertura restante da auditoria
- [x] Auditar patrimônio, escalas, eventos, acolhimento, alertas, storage e serviços de sessão/auth ainda não revisados (4 subagentes em paralelo, só leitura)
- [x] Rodar a suíte de testes existente e registrar a linha de base (127 arquivos, 1370 testes em `10816ac1`)
- [x] Verificar pessoalmente os achados de maior risco (A1, A2, S1, S2, S6, escalas #11)
- [x] Demo: relatório consolidado em `findings.md` — 48 achados, 10 altos
- **Status:** complete


### Phase 17: Análise de segurança da aplicação (estática)
- [x] RBAC e IDOR em `app/routes/**` e `app/lib/*.server.ts` (Fases 16 e 17; F-01, F-05, F-07, N-4, N-5 abertos)
- [x] Validação Zod em todas as fronteiras, contra mass-assignment — nenhum caminho de smuggle encontrado
- [x] Upload em `app/lib/storage/` e `app/routes/api/uploads*` — A1–A13 da Fase 16
- [x] Sessão em `app/lib/session.server.ts` — S3/S4 da Fase 16; regeneração no login correta
- [x] Rate limit e força bruta além do login — X2 (`/login` sem limite de corpo); convite e URL assinada inviáveis de adivinhar
- [x] Headers de segurança e CSP — X1: nenhum definido pela app
- [x] Segredos — F-09 confirmado e **público no GitHub**; F-10 local; F-14 não procede
- [x] Exposição de erros — X4 (6 ações com `err.message` cru)
- [x] CSRF — nenhuma escrita em loader; X3 (`/api/*` fora da checagem de Origin do RR)
- [x] Dependências — `pnpm audit --prod` filtrado pelo caminho de produção: `react-router`, `zod`, `sharp`, middleware do express
- [x] Reconciliar F-01..F-18: 2 corrigidos, 4 não procedem, 2 parciais, 10 confirmados
- [x] Demo: relatório consolidado em `findings.md`
- **Status:** complete


## Decisions Made
| Decision | Rationale |
|----------|-----------|
| Ordem de severidade definida pelo usuário (C, depois A, M, B, depois frontend/CSS) | Pedido explícito do usuário |
| Cada fase é um incremento testável com TDD (teste falhando antes da correção) | Pedido explícito do usuário |
| Fase 12 fica bloqueada até decisão do usuário sobre regras de negócio | Matriz x código é decisão de produto, não correção técnica |
| Só os arquivos de planejamento são escritos nesta etapa; nenhum código-fonte é alterado | Pedido explícito do usuário |
| Saldo negativo em lançamento de SAÍDA é mantido | Decisão do usuário; a RN-FIN-04 é que estava desatualizada e foi reescrita |
| Aprovam requisição: ADMIN, PASTOR e FINANCEIRO | Decisão do usuário; o "✅" sem anotação do PASTOR na matriz foi lido como acesso total |
| Segregação só na aprovação, não nas três etapas | Exigir três pessoas distintas, como a RN-EST-06 dizia ao pé da letra, travaria o fluxo em igreja com poucos cargos |
| `calendarDate()` trata meia-noite UTC exata como já normalizada | Sem isso o schema não é idempotente e revalidar dado do banco desloca a data um dia; o custo é uma janela de 1 ms |
| `DEFAULT CURRENT_TIMESTAMP` removido do banco, não só do schema | O drift de `cultos` foi resolvido antes, o que destravou `migrate dev` e permitiu a DDL correta |
| `prisma/dev.db` arquivado antes de remover | Não era rastreado pelo git, então apagar seria irreversível |
| Fallback de `DATABASE_URL` em `prisma.server.ts:25` não alterado | Mexer nele afeta a seleção do `test.db`; fica para a Fase 15 |
| Regra `isDiscipulador` mantida e documentada em RN-MEM-04 | Decisão do usuário; a regra existia no código sem respaldo em doc |
| `app/components/_old/` e `tests/debug_ministerio.test.ts` removidos | Decisão do usuário; código morto sem import e teste que nunca pôde passar |
| `Pagination` esconde a navegação mas mantém a contagem de itens | Esconder tudo removia "Exibindo X a Y de N", do qual `membros._index` depende |
| Lentidão do seed registrada, não corrigida | `prisma/seed.ts` usa `create` individual; mudar isso altera comportamento de produção e precisa de decisão |
| Escopo dos IDs M2, M3, M4, M5 é ambíguo entre fases (ver findings.md, seção de ambiguidades) | Os IDs aparecem em mais de uma fase com descrições diferentes; confirmar antes de codificar |
| Análise de segurança restrita à aplicação, estática, sem testes dinâmicos; servidor e infra protegidos pelo dono | Pedido explícito do usuário |

## Errors Encountered
| Error | Resolution |
|-------|------------|
| Os IDs C1, A1–A10, M1–M14 e B1–B3 não aparecem em nenhum arquivo do workspace | Os itens foram registrados a partir do brief do usuário, marcados como não reverificados em findings.md |
| O relatório em `docs/security-audit/relatorio-auditoria-seguranca.pdf` usa outra numeração (F-01 a F-18, categorias C1–C5) | Registrado em findings.md como fonte separada, sem mesclar IDs |

### Phase 18: Críticos e regressões
- [x] S1: `getConfigAcolhimento` com `select` explícito (só `id`/`nome` do responsável); loader exige cargo — único `include` de `Membro` inteiro no projeto
- [x] S2: `safeNext` recusa `\`, espaço e controle e valida com o parser WHATWG; nenhum outro redirect usa entrada do usuário
- [x] S6: formato da chave de rate limit só em `chaveDeIp`/`chaveDeEmail`; painel envia a chave completa e mostra rótulo; e-mail não vai para a auditoria
- [x] Escalas #11: `podeEscreverEscalas` exportado do service, usado pelas três rotas (eram três listas locais)
- [x] F-09/F-13: `secrets.server.ts` — chaves separadas `SESSION_SECRET`, `STORAGE_SIGNING_SECRET`, `IP_HASH_SECRET`, sem fallback, diferentes entre si, validadas no boot; `.env.development` fora do git e `.env.*` no `.gitignore`; segredos locais regenerados
- [x] Testes: 2 de vazamento, 11 de redirect, 6 de desbloqueio (incluindo o caminho do painel), 5 de edição de escala, 13 de segredos; reversão provada em S1, S6 e #11
- [x] Demo: `npm test` verde — 129 arquivos, 1405 testes
- **Status:** complete

### Phase 19: Controle de acesso e escopo de dados
- [x] F-05: `assertCanReadMinisterio` (403 sem cargo, LIDER só nos que lidera, 404 nos outros); lista de membros para adicionar só a quem adiciona; `canEdit` e action com a regra do service
- [x] F-01: cartões e filtro de discipulador de `/app/membros` com `escopoDeMembros`
- [x] `eventos.novo`, `celulas.novo`, `celulas.$id.editar`: gate de escrita do service no loader; `celulas.$id` e N-5 com escopo
- [x] Dízimo para SECRETARIO: `escopoDeLancamentos` como fonte única; F-07 e A1 movidos para `atualizarStatusLancamento`/`vincularComprovante`; N-4 sem variação de saldo para quem não vê dízimo; A4 via `podeVerUpload`
- [x] A2: `buscarUploadVinculavel` (dono, contexto, kind, `deletedAt`, não vinculado); avatar em `vincularAvatar`; variants apagadas na troca
- [x] A3: sem dedup entre usuários; chave física pelo id do upload. A5: `podeEnviarUpload` por contexto. A6 parcial: exclusão desvincula comprovante; extrato ignora excluído
- [x] Bônus: `listarPorCaixa` não descarta mais a categoria escolhida pelo SECRETARIO
- [x] Testes: 11 de ministério, 2 de KPIs, 18 de formulários, 3 de detalhe, 1 de dashboard, 20 de escritas e acesso; reversão provada em N-4, F-07/A1, A2 e A4
- **Status:** complete

### Phase 20: Sessão, login e endpoints públicos
- [x] S3: sessão vencida por inatividade é recusada e apagada; renovação respeita 12 h vs 7 d e só grava após metade do prazo
- [x] S4/S11: senha via convite derruba todas as sessões e grava `senha.definida_via_convite`; convite novo revoga os pendentes; membro sem cargo não usa convite
- [x] X2: `lerFormularioLimitado` (8 KB no `/login`, vale sem `Content-Length`); tentativa bloqueada não grava `AuditLog`
- [x] X3: `origemPermitida` nas quatro rotas `/api/*` que alteram dados
- [x] S5: `obterIpCliente` com `TRUST_PROXY_HOPS` (padrão 1, lido pela direita do XFF; 0 usa a conexão); `server.mjs` substitui `react-router-serve` e grava o endereço da conexão; dois baldes no login (conta: 3, IP: 20) e sucesso zera só a conta; logout usa a mesma fonte
- **Status:** complete

### Phase 21: Datas
- [x] Helpers novos em `date.ts`: `instanteEmSaoPaulo`, `intervaloDoMes`, `formatCalendarDateLongBR`, `formatInstantTimeBR` (testados em UTC, São Paulo e Tóquio)
- [x] Evento (#2) gravado como hora de São Paulo; listagem com instante em São Paulo; validação de `dataFim`/`horaFim` e fim antes do início (#10)
- [x] Patrimônio (#3) e mais três telas com data de calendário um dia atrás: dados pessoais (conversão/batismo), ficha do membro e detalhe do lançamento
- [x] Escalas (#2, #3): atividades, indisponibilidades, cultos recorrentes e faixa do mês em UTC; listagem por `agruparPorDia`; mês corrente de São Paulo
- [x] Migração `20261222120000` normaliza 03:00Z/02:59:59Z antigos, idempotente (testada duas vezes em banco descartável)
- [x] Guarda reforçada: três padrões novos, cada um com dívida própria que só encolhe; reversão provada
- **Status:** complete

### Phase 22: Regras de escalas
- [x] LIDER escreve só onde lidera (#4, #8, #12, #13) — commit `55850268`
- [x] Regeração substitui só escala futura, PENDENTE e nunca editada (#1): coluna `editadaManualmente` (migração `20261222180000`), marcada por editar, status, adicionar e remover voluntário
- [x] Geração em transação (#5); sorteio sem repetir pessoa no culto e respeitando `MinisterioMembro.funcaoId` (#6)
- [x] `adicionarVoluntario` recusa indisponível e escala terminal; `removerVoluntario` também (#7). Voluntário de fora do ministério continua aceito: a tela de nova escala oferece essa busca
- [x] CANCELADA terminal (#10); seletor de status desabilitado para escala terminal
- [x] Criação atômica com voluntários validados por zod, sem repetição, existentes e disponíveis (#9); a tela passou a mostrar os erros da action
- [x] Action da lista: status por `z.enum`, 404/422 em vez de 500 (#14)
- [x] Extra: mês corrente de `ministerios.$id.tsx` em São Paulo (loader e geração); teto da guarda de datas 16 → 15
- **Status:** complete

### Phase 23: Headers, dependências e erros
- [x] X1: CSP com nonce por requisição (`app/entry.server.tsx`, `app/lib/nonce.ts`, `root.tsx`); `frame-ancestors 'none'`; em dev só reporta (HMR do Vite)
- [x] X1: nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy, COOP e HSTS (só produção) em toda resposta via `server.mjs`; regra única em `seguranca-http.ts` (raiz, copiado no Dockerfile)
- [x] Verificado no navegador (Playwright, build de produção): login, painel e navegação sem violação de CSP nem aviso
- [x] `react-router`/`@react-router/*` 7.16.0 → 7.18.8 (última da linha 7), `zod` 4.6.7, `sharp` 0.35.6; `express` 4.22.3 e transitivos (`proxy-addr`, `body-parser`, `qs`) corrigidos
- [x] X4: `err.message` cru → `mensagemDeErro` nas 6 ações, com o original no log
- [x] A10: `GET /api/uploads/:id` não devolve detalhe de FAILED; REJECTED só com campos permitidos; POST não grava stack/endpoint no banco
- Pendência de fornecedor: os alertas restantes do `pnpm audit --prod` vêm todos da CLI do Prisma (`@prisma/client > prisma`); 7.8.0 é a última estável
- **Status:** complete

### Phase 24: Storage e o restante
- [x] A6: limpeza de retenção (`limpeza.server.ts`, de hora em hora pelo worker): apaga original, variants e staging, marca `purgedAt` (migração `20261222200000`) e tira o nome do arquivo; não apaga objeto que upload antigo (prefixo sha256) ainda divide
- [x] A7: vídeo e áudio com teto de 100 MB (decisão 5), igual ao do worker; `POST /api/uploads` lê o corpo com limite; staging apagado quando o worker desiste
- [x] A8: jobs RUNNING voltam à fila no boot; loop do worker não derruba o Node; upload só vira FAILED na última tentativa
- [x] A9: variants no formato do original, com EXIF de orientação aplicado e limite de 40 MP
- [x] A12: `/api/files` recusa arquivo excluído (id ou sha256 antigo) e manda `nosniff` + CSP `sandbox`
- [x] A13: tipos aceitos = tipos detectáveis; `.mov` reconhecido; comprovante em foto (JPEG/PNG/WebP como documento) deixou de ser recusado
- [x] Q2/#6: LIDER_MINISTERIO cria eventos; discipulador sem cargo segue bloqueado e a matriz foi corrigida; botões de criar só para quem pode
- [x] Q3/S8: escopo inclui visitantes que a pessoa acolhe; cargo restrito sem responsável escolhido vira o responsável; redireciona à lista quando entrega o acolhimento a outro
- [x] S7: visitante, alerta, consentimento e primeira visita numa transação. S9: KPIs no escopo (e mês em São Paulo). S10: destinatário com cargo resolve o próprio alerta
- [x] Baixos: patrimônio "Dar baixa" só para ADMIN (#9); RN-CEL-01 e líder duplicado validados, P2002 traduzido (#4, #8); log sem caracteres de controle (F-18)
- Já resolvidos antes ou sem mudança: B1 (ficha usa `mensagemDeErro`), B3 (dízimo filtra ENTRADA), N-3 (ADMIN precisa ver a conta que desbloqueia), eventos #7 (nenhuma rota muda status de evento; fica para quando houver)
- **Status:** complete
