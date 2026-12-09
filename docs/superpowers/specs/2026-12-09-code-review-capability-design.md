# Design: Capability `codeReview`, Coleção RxDB e Rastreamento Passivo de Revisões (GitLab v1)

**Data:** 09 de dezembro de 2026

**Status:** Proposta de Design (aguardando aprovação antes do plano de implementação)

---

## 1. Intenção e Motivação

Desenvolvedores gastam uma parcela relevante do expediente revisando Merge Requests / Pull Requests entre múltiplos repositórios (ex.: `ERPv1`, `atak.backend`, `atak.frontend`), aguardando pipelines ou investigando falhas de CI — um tempo frequentemente "invisível" na hora de fechar o dia e apontar horas.

O objetivo desta entrega é adicionar **`codeReview`** como uma **capability nativa, agnóstica e local-first** no Rastro Core:

1. **Cockpit visual unificado (estilo Codex):** uma aba `Code Review` na sidebar que mostra MRs/PRs de múltiplos repositórios, diffs, pipelines e atividade em uma interface limpa de 3 colunas — sem abrir 10 abas no navegador.
2. **Dado de ouro na timeline do dia (`Observar`):** extrair o máximo de eventos de leitura do usuário logado (abriu MR, comentou, aprovou, pediu alterações/rejeitou, mesclou/fechou, push, pipelines disparados) — incluindo um **scan retroativo** ao instalar/conectar — para ancorar o tempo de revisão e CI na timeline diária sem exigir botões manuais de timer.
3. **Grafo local no RxDB pronto para IA/MCP:** normalizar MRs/PRs e pipelines no RxDB local cruzando automaticamente com `tasks` (Redmine/Jira) via `correlationKey`, permitindo gerar pacotes de **Contexto IA** enxutos (sem lockfiles) em 1 clique e futuras consultas MCP instantâneas.

---

## 2. Objetivos, Não-Objetivos e Anti-Objetivos

### Objetivos (v1)
- Nova capability oficial `'codeReview'` em `VALID_ADDON_CAPABILITIES` (`@rastrokit/shared`), SDK (`@rastrokit/sdk`) e `AddonLoader`.
- Nova coleção local agnóstica `codeReviews` no RxDB do workspace (ao lado de `timeEntries`, `tasks`, `metadata`).
- Aba nativa **`Code Review`** sempre visível na sidebar do workspace:
  - Sem provedor conectado: **empty state limpo** (mesmo padrão da tela inicial de workspaces / Ponto) com atalho direto para abrir o catálogo de addons.
  - Com provedor conectado: layout **Master-Detail em 3 colunas (estilo Codex)** com Inbox à esquerda, `Resumo | Alterações | Pipelines` no centro e Inspetor à direita.
- **Scan retroativo + incremental de atividade do usuário** alimentando **2 trilhas por categoria no `Observar`**:
  1. `Code Review / Atividade` (abriu MR, comentou, aprovou, pediu alterações, mesclou/fechou, push).
  2. `Pipelines (CI)` (pipelines disparados pelo usuário, com duração, fila e status sucesso/falha).
- **Multi-conexões no mesmo workspace (`cardinality: 'multi'`):** aproveitar nativamente o pilar `connections`/`auth` do Rastro para suportar múltiplas contas simultâneas no mesmo workspace (ex.: 3–4 contas/instâncias GitLab + 2 contas GitHub), com credenciais isoladas por `connectionInstanceId` no `vault` e sem colisão de IDs no RxDB (`${connectionInstanceId}::${repoId}::${number}`).
- Novo addon de referência **`gitlab-addon`** (implementado do zero seguindo esta capability, descartando `gitlab-addon-todo` como modelo de UI), registrando um `connectionProfile` com `cardinality: 'multi'`, compatível com **GitLab self-hosted antigo (testado em 14.0.1)** e GitLab.com via REST API v4 + Personal Access Token (`PRIVATE-TOKEN`).

### Não-Objetivos (fora da v1)
- Ações de escrita no provedor (aprovar, comentar, pedir alterações, mesclar ou re-executar pipeline direto do Rastro) ficam para a v2.
- OAuth Broker para GitLab.com / GitHub App (a arquitetura de `connectionProfiles` já nasce preparada, mas a v1 foca em PAT para self-hosted e GitLab.com).
- Botões manuais de iniciar timer dentro das linhas de MR.

### Anti-Objetivos (o que seria um fracasso mesmo funcionando tecnicamente)
- Fazer N+1 requisições HTTP por MR para buscar status de pipeline (deve usar chamadas em batch por projeto).
- Reaproveitar o layout de cards soltos ou botões de timer do `gitlab-addon-todo`.
- Acoplar contratos do Core a campos específicos do GitLab (ex.: `iid`, `work_in_progress`, `head_pipeline`). O Core deve falar estritamente em contratos agnósticos (`ReviewItem`, `ReviewPipeline`, `ReviewActivityEvent`).

---

## 3. Restrições Técnicas

- Seguir rigorosamente a Constituição Técnica (`metric/AGENTS.md`): sem `any`, `unknown` ou `as` em produção; sem `else`/`else if`; sem prefixos `_`; tratamento funcional via `Either<AppError, T>`; sem fallbacks cegos.
- Compatibilidade comprovada com **GitLab 14.0.1** (onde `GET /projects/:id/merge_requests` retorna `head_pipeline: null` e `pipeline: null`, exigindo correlação em batch via `GET /projects/:id/pipelines?per_page=100` usando `refs/merge-requests/<iid>/head`, `sha` ou `source_branch`).
- `ElectronHttpClient`: respeitar origem/baseURL quando credenciais/headers sensíveis forem configurados no cliente do provedor (usando `httpClientFactory` ou cliente com `baseURL` da instância configurada).

---

## 4. Arquitetura e Decisões

### 4.1 Contrato de Capability `codeReview` (`@rastrokit/sdk` & `@rastrokit/application`)

Adicionar `'codeReview'` em `VALID_ADDON_CAPABILITIES` e criar `contributions.codeReview: IAddonCodeReviewAPI`:

- **`ICodeReviewProvider`** (implementado por addons como GitLab, GitHub, Bitbucket):
  - `listRepositories(connection, search?)` — lista repositórios acessíveis para o usuário escolher quais monitorar.
  - `listReviewItems(connection, filter)` — retorna MRs/PRs normalizados (`ReviewItemDTO`), já enriquecidos com status/duração do último pipeline em batch.
  - `getReviewItemDetail(connection, repoId, number)` — retorna descrição completa, timeline de atividade (commits, comentários, aprovações, eventos de merge), revisores e lista de diffs (`ReviewFileChangeDTO[]`, filtrando lockfiles quando solicitado para Contexto IA).
  - `listUserActivityEvents(connection, range: { since: Date; until: Date })` — retorna eventos históricos e recentes do usuário autenticado (`opened`, `approved`, `changes_requested`, `commented`, `merged`, `closed`, `pushed`, `pipeline_run`) para popular as 2 trilhas do `Observar`.

### 4.2 Coleção RxDB `codeReviews` (`@rastrokit/ui/stores/sync-store`)

Adicionar 1 nova coleção `codeReviews` ao `db.addCollections` do workspace:

- **Chave primária (`id`):** `${connectionInstanceId}::${repoId}::${number}` (determinística, sem duplicatas mesmo com múltiplas contas GitLab e GitHub no mesmo workspace).
- **Campos canônicos:**
  - Identificação: `id`, `workspaceId`, `connectionInstanceId`, `connectionLabel`, `providerId`, `repoId`, `repoName`, `repoPath`, `number` (ex.: `1457`), `displayNumber` (ex.: `!1457` ou `#74`).
  - Estado: `title`, `description`, `state` (`'open' | 'merged' | 'closed'`), `isDraft`, `hasConflicts`, `sourceBranch`, `targetBranch`, `webUrl`.
  - Pessoas: `authorName`, `authorUsername`, `isAuthoredByMe`, `needsMyReview`, `myReviewDecision` (`'approved' | 'changes_requested' | 'commented' | null`), `myReviewDecidedAt` (ISO timestamp).
  - Pipeline / CI: `pipelineStatus` (`'success' | 'failed' | 'running' | 'pending' | 'canceled' | 'manual' | 'none'`), `pipelineDurationSec`, `pipelineQueuedSec`, `pipelineWebUrl`, `pipelineSummary`.
  - Correlação: `correlationKey` (ex.: `#81129`, `ERP-123` ou `branch:<name>` — cruza com `tasks` e agrupa MRs multi-repo), `additions`, `deletions`, `createdAt`, `updatedAt`, `lastSyncedAt`.

### 4.3 Tela Nativa `Code Review` (`@rastrokit/ui`)

- **Sidebar:** item `Code Review` sempre visível no workspace.
- **Empty State (sem provedor conectado):** tela limpa centralizada explicando que conectando GitLab/GitHub você acompanha MRs multi-repo, pipelines e atividade de revisão no `Observar`, com 1 CTA primário abrindo o catálogo de addons.
- **Layout Master-Detail em 3 colunas (estilo Codex):**
  - **Coluna esquerda (Inbox ~260px):** busca/colar link + filtro por conexão/conta (quando houver mais de 1 conexão `codeReview` ativa no workspace) + seções:
    1. *Precisa da minha revisão*
    2. *Revisados hoje (âncoras)*
    3. *De minha autoria*
    4. *Mesclados recentemente*
  - **Centro (flex-1):**
    - Top bar com sub-abas segmentadas: **`Resumo`** | **`Alterações +X -Y`** | **`Pipelines (N)`**, e à direita **`Contexto IA`** + **`Abrir no provedor`**.
    - Sem botão manual de timer.
    - `Resumo`: status, `repo !1457`, título, autor, `branch → target`, descrição e timeline unificada de **Atividade & Âncoras do Dia**.
    - `Alterações`: seletor de arquivos + diff unificado com highlight de adições/remoções.
    - `Pipelines`: histórico recente de pipelines do MR com duração, tempo em fila e job que falhou.
  - **Coluna direita (Inspetor ~250px):**
    - **Rastro · Sinal do Dia:** decisão registrada (aprovado/alterações pedidas + horário exato) e tempo passivo observado.
    - **Tarefa vinculada:** resolução automática na coleção `tasks` via `correlationKey`.
    - **MRs da mesma tarefa (Multi-repo):** lista clicável para pular entre `ATAK.Frontend !1457` ↔ `Atak.backend !2215` ↔ `Atak.ERP` em 1 clique.
    - **Revisores** e **Verificações / CI**.
- **Pacote de Contexto IA:** botão `Contexto IA` gera Markdown compacto contendo Tarefa vinculada + MRs relacionados + status de CI + diffs limpos (omitindo `package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, arquivos minificados/gerados).

### 4.4 Integração com o `Observar` (2 Trilhas por Categoria)

O provedor `codeReview` também contribui como `observer` (ou via bridge unificada do Core) com **scan retroativo inicial de 7 dias** (e sync incremental nas próximas rodadas):

1. **Trilha `Code Review / Atividade`:** eventos pontuais/blocos com timestamp exato: abriu MR, comentou, aprovou, pediu alterações, mesclou, fechou, push em branch.
2. **Trilha `Pipelines (CI)`:** execuções de pipeline disparadas pelo usuário, plotadas com `startedAt` → `finishedAt` (`duration`), fila e destaque visual para falhas.

---

## 5. Decisões em Aberto / Delegadas ao Plano de Implementação

- **Chamada padrão assumida neste design:** v1 **100% somente leitura** no provedor e janela inicial de **7 dias** para o scan retroativo de eventos do usuário.
- **Detalhes de implementação** (estrutura exata de pastas, migração do schema RxDB, estratégia de paginação de `/users/:id/events` no GitLab 14.0.1 e testes unitários/E2E) serão detalhados no plano de implementação após aprovação deste design.
