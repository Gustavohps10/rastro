# @rastrokit/ui

## 1.27.0

### Minor Changes

- f39aaf8: Add per-addon auto-update preferences (enabled by default with explicit opt-out), a non-blocking parallel install/update queue with live progress and expandable logs (up to 2 concurrent jobs), inline VS Code-style auto-update checkboxes, cleaner error cards, AppRail Home/Discover/Puzzle UX polish, and remove the obsolete sidebar account footer.
- 933b5ee: Redesign the left AppRail to host installed addons and quick navigation controls, remove the right addons dock, add a breadcrumb WorkspaceSwitcher combobox with switch confirmation, refresh the Home workspace entry layout, and decouple Addons management into a dedicated modal with inline load-failure diagnostics.

### Patch Changes

- Updated dependencies [f39aaf8]
  - @rastrokit/application@2.16.0
  - @rastrokit/sdk@0.24.0

## 1.26.0

### Minor Changes

- 3c174fb: Keep the saved Rastro Plus key when the period has ended or the server is unreachable, and remove it only when the license is revoked, the key is no longer recognized or the device was disconnected. Renew the license in the background while the app is open, retry when the network comes back, renew within a minute after the paid period turns over, keep loaded addons running while the server processes the renewal, reload the Plus addons blocked in between, and show a notice when a renewal removes the key. End Plus access when the server confirms that the period is over, even if the computer clock is behind, and keep that result after a restart. Measure the license period from the moment the server answered, so a computer clock that is behind or ahead no longer interrupts a paid license or extends an ended one. Keep addons running during a manual Sync right after the period ends, and do not let an unstable connection shorten that wait. Unload Plus addons that were loaded between two renewals when the server refuses the license, and end access even if the computer fails to erase a refused key. Reload the Plus addons once a license that could not be read at startup becomes readable. Bring the window forward when an activation link opens the app. Ask for confirmation before an external link activates or replaces a license. Show the saved key, Sync and subscription management for expired licenses, explain why a license is blocked, including a computer date changed after the last renewal, and stop reporting an offline sync as successful. Stop sending the computer name on activation and remove the generic vault channel from the renderer.

### Patch Changes

- Updated dependencies [3c174fb]
  - @rastrokit/shared@1.10.0
  - @rastrokit/application@2.15.0
  - @rastrokit/sdk@0.24.0

## 1.25.0

### Minor Changes

- 6f6b74b: Move the quality rules from the workspace settings to their own page in the sidebar, below Analytics, and use plain wording for them.
- 6f6b74b: Evaluate time entries with the workspace and connection quality rules when an addon asks for it.

### Patch Changes

- 6f6b74b: Show addon views only once they are themed and rendered, report load failures with a retry, give them the full page area with their own title and icon, and remove the template footer from workspace pages.
- f3ca138: Update desktop settings license links to point directly to dedicated `/license/subscribe`, `/license/recover`, and `/license/rotate` routes.
- f665a45: Fix `@rastrokit/ui/local-runtime` TypeScript types export path to point to compiled declarations in `dist/local-runtime/index.d.ts`.
- 6f6b74b: Bring back a time entry whose deletion the provider refused, and keep sending changes made while a refused request was in flight.
- 6f6b74b: Send held time entries again when an addon changes another entry of the same day, and wait for the workspace rules before showing the quality form.
- 6f6b74b: Use the shared select, checkbox and collapsible components instead of browser-native controls in connection settings, code review and analytics.
- Updated dependencies [6f6b74b]
- Updated dependencies [6f6b74b]
- Updated dependencies [6f6b74b]
- Updated dependencies [6f6b74b]
- Updated dependencies [6f6b74b]
- Updated dependencies [032d3df]
- Updated dependencies [6f6b74b]
  - @rastrokit/application@2.14.0
  - @rastrokit/sdk@0.24.0

## 1.24.0

### Minor Changes

- 6852409: Improve AI Day-Close deterministic preprocessing, clarification question parsing, and taskless pending suggestions:
  - Remove arbitrary Zod character/array `.max(...)` limits in `day-close-command.ts` so valid structured CLI clarification questions and long reasoning never fall back to plain markdown.
  - Promote duration-measured addon calls (such as Discord voice calls) to `blocks` with actual timestamps instead of zero-duration point `events`, while keeping point events (`GitLab`, `Redmine`, `Antigravity` transcripts) intact.
  - Enrich AI Day-Close context with deterministic punch-window flags (`withinPunchWindow`, `outsidePunchBlocksCount`, `outsidePunchMinutes`), task evidence summaries (`hasExplicitEventToday`, `observedMinutesInBlocks`), and recurring closed-task metadata (`isRecurringInHistory`, `blockedByQualityGate`, `possibleSuccessorRefs`).
  - Support `taskKey: null` proposals end-to-end across `day-close-command`, `day-close`, `DayRebuildEditableTable`, and `saveDraftSuggestions` so users can preserve support/ritual entries as pending taskless suggestions (`Selecione uma tarefa (pendente)`) when no replacement issue exists yet.
  - Add deterministic post-validation summary (`evaluateDayClosePostValidation`) surfacing punch goal balance divergence (> 5 min) and blocking direct push confirmation while selected rows lack a task.
- b5019a7: Add local-first Quality Gate pre-push linter, dynamic metadata selectors, and agnostic regex rule support:
  - Pure deterministic domain engine (`@rastrokit/domain/src/quality-gate`) with 15 configurable compliance/hygiene rules, wildcard & metadata exemptions, `/regex/flags` + `custom_regex` patterns guarded by static anti-ReDoS validation (`isSafeUserRegexPattern`), 1-click Quick-Fixes (rounding, sanitization, block splitting, task reference prefixing), content-fingerprinted override receipts, and built-in rule templates.
  - Local RxDB persistence (`qualityGatePolicies`, `qualityGateOverrides`) with workspace and per-DataSource inheritance resolution, automatic peer re-queueing, and non-destructive Push Gate integration in `TimeEntriesReplication` retaining blocked entries locally without network retries or data loss.
  - Redesigned 2-column Workspace Settings `Quality Gate` tab with built-in and user custom templates, draft-guard dialogs, dynamic `MetadataMultiSelect` / `MetadataSingleSelect` / `TagListInput` controls, JSON editor & `.json` import/export, and an interactive real-time rule simulator with `Retestar` & date selection.
  - Dedicated Time Entries `QG` column separated from `Sync`, inline compliance popovers with 1-click Quick-Fixes and justified overrides, day header summary with batch auto-fix, and shift-left rule injection + validation in the AI Day-Close modal.
- a7102bb: Replace the long `[mc:<UUID>]` comment correlation marker with an 8-character Crockford Base32 short correlation code (`Comment - R7K2M9W4` or standalone `R7K2M9W4`), persist it stably on `LocalTimeEntrySnapshot` / RxDB v2 while keeping the internal UUID as `originalId`, and display it visibly alongside comments in the Rastro UI without incorporating it into editable text.

### Patch Changes

- 29461bf: Attach deterministic factual evidence proof (observed intervals, associated events, and punch windows) to Day Close suggestions and render an inline inspection popover in the review table.
- 97f9c96: Isolate Playwright E2E credentials storage, stabilize widget click-through pointerleave transitions, and avoid redundant dynamic select fetches when open.
- 7aeb085: Add native batch command support (`action: 'batch'`) to LocalRuntime and LocalPersistence with single-transaction IndexedDB receipts and RxDB `bulkUpsert`/`bulkRemove`, eliminate 1-by-1 write loops across UI and stores, and add per-day Quality Gate memoization to prevent cross-day re-renders during row edits.
- 42247d0: Add native "Reconstruir dia" (`day-rebuild`) AI command with dedicated zero-based reconstruction context/prompting and improve command config saving UX:
  - Restore `day-rebuild` as a builtin command alongside `day-close` and `daily-summary` (including `Restaurar padrão` support), bypassing prior confirmed entry exclusions and `alreadyMeetsPunchGoal` short-circuits while preventing double-counting in the review table and allowing overlap-safe `@ia` suggestion saves.
  - Require real unsaved changes to enable `Salvar alterações` in `AgentActionsConfigDialog`, displaying a loading spinner and disabling modal save controls while persisting.
- 29461bf: Overhaul Quality Gate evaluation, AI policy summary, multi-view integration (list, calendar, timesheet), and settings simulator; fix Day Close overlapping container carving, cross-break clamping, and mid-batch overlap race on save.
- afad7aa: Sync valid time-entry start, end, and duration values live while editing and flush active inputs synchronously on `Ctrl/Cmd+S` so saving immediately after editing from `00:00:00` no longer fails with a zero-duration error.
- Updated dependencies [d0ede4c]
- Updated dependencies [7aeb085]
- Updated dependencies [b5019a7]
- Updated dependencies [29461bf]
- Updated dependencies [a7102bb]
  - @rastrokit/application@2.13.0
  - @rastrokit/sdk@0.23.0

## 1.23.0

### Minor Changes

- 335c160: Add silent background CLI log streaming, dynamic fast-model catalog via models.dev, day Split Button (`Fechar dia` + `Resumo da Daily`), two-stage AI execution modal with task reference chips, editable day review table, and day-balance guards against duplicate hours on already-closed days.

### Patch Changes

- Updated dependencies [335c160]
  - @rastrokit/application@2.12.0
  - @rastrokit/sdk@0.22.0

## 1.22.2

### Patch Changes

- 54fde8f: Optimize app startup, phased addon loading, route code-splitting, RxDB warm-cache subscriptions, and page/layout render performance across TimeEntries, Metrics, Analytics, and WorkspaceLayout.

## 1.22.1

### Patch Changes

- 1c67c10: Harden sync diagnostics, workspace eviction guards, observer snapshots, multi-instance connection UI, and list/analytics UI performance.
- Updated dependencies [1c67c10]
  - @rastrokit/application@2.11.1
  - @rastrokit/sdk@0.22.0

## 1.22.0

### Minor Changes

- 5bf1974: Add `readOnly` support to `text`, `textarea`, and `json` addon settings fields so display-only fields always render the latest schema `defaultValue` without being persisted or shadowed by saved settings.

### Patch Changes

- d488c2b: Reload sidebar addon menus and active addon view iframe when installed addons change, add `MonitorCog` icon mapping, and allow `clipboard-write` in addon iframes.
- 442887c: Reduce remote polling frequency across RxDB sync collections and timeline observer queries while preserving real-time local event tracking, add exponential backoff with coalesced manual force-sync, add a 10-minute observer timeline TTL bypassable via explicit refresh, and abort remaining push batch items on HTTP 429 rate-limit responses.
- 24c45ec: Reorder workspace sidebar navigation items to display Entrada de Tempo first, followed by Linha do Tempo and Tarefas.
- Updated dependencies [5bf1974]
- Updated dependencies [442887c]
  - @rastrokit/application@2.11.0
  - @rastrokit/sdk@0.22.0

## 1.21.0

### Minor Changes

- 641668e: Add a configurable personal Analytics dashboard backed by local RxDB time entries, with a default template, heatmaps, and editable widget sections.

### Patch Changes

- a1abaee: Open Analytics with viewport-prioritized widgets and on-demand workflow previews. Share identical widget queries and use structured loading placeholders for charts, indicators, and inspection tables.
- 66f55ab: Support the Lucide Link2 icon in the workspace extension sidebar.
- c3d9c42: Release the floating timer widget's mouse capture when its view unloads, reloads, or its renderer exits.
- Updated dependencies [641668e]
- Updated dependencies [66f55ab]
  - @rastrokit/application@2.10.0
  - @rastrokit/sdk@0.21.0

## 1.20.0

### Minor Changes

- cada705: Adiciona dropdown expansível de contexto no modal de detalhes do Observar e atualiza itens ao vivo em tempo real.

## 1.19.2

### Patch Changes

- a054627: Abre a linha do tempo do Observar com os dados locais e atualiza as fontes em segundo plano. Permite que addons de observação gravem eventos concluídos quando são capturados.
- Updated dependencies [a054627]
  - @rastrokit/application@2.9.0
  - @rastrokit/sdk@0.20.0

## 1.19.1

### Patch Changes

- 6943656: Remove legacy activation key prefix placeholder from the license settings input.

## 1.19.0

### Minor Changes

- b2560fd: Add a Code Review workspace view that groups merge and pull requests across connected repositories, links them to related tasks, and shows changes and pipeline status. Expose a code review capability for addons to supply repository and review data.
- c5dc2bd: Add a universal AI & CLI command launcher to the UltimateTimeTracker bar (shared between the main window and floating widget with bidirectional IPC sync). Includes built-in Close Day and Daily Summary actions, presets for Codex, Claude Code, Antigravity, OpenCode, and custom shell commands, automatic response routing (time-entry suggestion cards with activity prefill and total suggested time, or Markdown viewer), token/model metadata display, and context variable highlighting.
- a9a661c: Open new workspaces directly in time entries from a single creation form. Restore the last selected workspace when launching the desktop app and offer an optional walkthrough to the addon catalog.

### Patch Changes

- 3fb1dce: Let Observer addons supply event groups and show captured subtitles in the existing timeline modal. Pass captured event types, notes flags, new statuses, and summaries to agent actions.
- 3628051: Make agent rows open their latest attempt, show progress and the CLI's own diagnostic in the result dialog, explain which data the day close could use, and expose the prepared command in settings and execution details.
- 0c0b74c: Simplify the horizontal and vertical TimerBar around AI actions and the focus timer. Keep the editable starting time and countdown settings, save the time entry directly on stop, and remove today's total, the extra logging button, addon shortcuts, and obsolete automation settings from the bar.

  Show a flickering focus flame when the stopwatch reaches 30 minutes, including time entered before starting. In Pomodoro mode, the flame follows elapsed time. The flame speeds up every additional half hour, stays still while paused, and respects reduced motion.

  Add direct widget shortcuts to Time Entries and Punch, and expose Timeline in both bars. Use the timeline icon for the Observar section in addon settings. Keep shortcut spacing consistent, enlarge mini-mode icons, and let users hide Settings and restore it with the expander.

  Use Lucide's GraphPath export for Timeline and React Icons for GitHub links.

  Make the widget's workspace avatar informational and add a visibility setting for it.

  Show the expander only when a configurable item is hidden, and increase the vertical padding of the horizontal mini widget.

- Updated dependencies [b2560fd]
- Updated dependencies [3fb1dce]
- Updated dependencies [c5dc2bd]
- Updated dependencies [3fb1dce]
  - @rastrokit/sdk@0.19.0
  - @rastrokit/application@2.8.0
  - @rastrokit/shared@1.9.0

## 1.18.1

### Patch Changes

- Updated dependencies [71992dd]
  - @rastrokit/sdk@0.18.1

## 1.18.0

### Minor Changes

- aa45d39: Introduce locked automatic Kanban columns powered by per-connection multi-select filters with live match-count preview and RxDB schema v1 migration (removing legacy automation modal and hook), align Backlog filters with the same docked right-side per-connection filter sidebar and shared multi-connection query builder (removing single-connection toolbar filters and redundant full-table scans), and tuck the `TaskLookup` right-edge filter tab behind the modal border.
- 719540f: Add provider-agnostic Punch API (`ICorePunchAPI`, `IPunchProvider`, `IAddonPunchAPI`) with time bank balances, optional OS geolocation, and offline-first remote punch queueing; add isolated Electron Web Session host authentication (`IAddonWebSessionAPI`); add RxDB `punchDays` and `punchBalances` collections, the Core Punch & Shift Reconciliation UI with Time Entries coverage overlay, masked Vault credential fields in addon settings, and preserve canonical workspace `href` in `AppRail`.

### Patch Changes

- 5cefb29: Remove PRO items from the workspace sidebar, fix collapsed/expanded icon alignment with a compact 44px collapsed width, persist sidebar open/collapsed state in `localStorage`, and preserve the active sub-route when switching workspaces in the app rail.
- e217ad5: Unify global page spacing and sidebar navigation order, redesign the Kanban board (dotted canvas, contained horizontal scroll, provider-agnostic cards with provider logo, and N+1 query removal), refactor the Backlog table (`#sourceId` with provider logo, neutral badges, fluid layout on sidebar collapse, and fixed initial sort), add a single Portal `TaskDetailDialog` with journals, and rewrite `TaskLookup` with dynamic-height virtual scrolling and a docked right-side multi-select filter sidebar isolated per connection.
- Updated dependencies [719540f]
  - @rastrokit/application@2.7.0
  - @rastrokit/sdk@0.18.0

## 1.17.0

### Minor Changes

- e8450fb: Standardize addon capabilities and Core connection listing across all layers:

  - Rename the `watcher` capability to `observer` (`AddonCapability`, `VALID_ADDON_CAPABILITIES`, `isObserver`) and keep `@rastrokit/shared/helpers/addonCapabilities.ts` as the single source of truth.
  - Replace singular untyped `capability?: string` with plural `capabilities: readonly AddonCapability[]` on `ConnectionProfileDescriptor` (required and validated against manifest capabilities in `AddonLoader`) and `CoreConnection`, while typing query filters as singular `capability?: AddonCapability`.
  - Consolidate connection projection and filtering into `ListCoreConnectionsService`, removing duplicated resolution/fallback logic from `CoreHandler`, `AddonCoreCapabilities`, and UI controls.
  - Remove dead `addon-generic-capability-panel.tsx` and duplicate `AddonTier` declarations.

### Patch Changes

- Updated dependencies [e8450fb]
- Updated dependencies [e8450fb]
  - @rastrokit/application@2.6.0
  - @rastrokit/sdk@0.17.0
  - @rastrokit/shared@1.8.0

## 1.16.0

### Minor Changes

- 2f88ded: Adiciona a aba e página de Monitoramento de Atividades (`monitoring`) com trilhas paralelas agnósticas por observador, histórico de ociosidade e contrato `observerTimelineProvider`.
- 2f88ded: Adiciona suporte opcional a `iconUrl` em `AddonOperationalItem` e renderização agnóstica no card de registros operacionais.
- 2f88ded: Adiciona o Popover Unificado de Observadores (ícone de olho) na Timerbar e o contrato agnóstico `observerSnapshotProvider` / `getObserverSnapshots`.

### Patch Changes

- Updated dependencies [2f88ded]
- Updated dependencies [2f88ded]
- Updated dependencies [2f88ded]
- Updated dependencies [2f88ded]
  - @rastrokit/application@2.5.0
  - @rastrokit/sdk@0.16.0

## 1.15.2

### Patch Changes

- 971a663: Atualiza URLs públicas, endpoints da sidebar/licenciamento e callbacks OAuth de `mistertick.com` para o domínio canônico `https://www.rastrokit.dev`.
- Updated dependencies [971a663]
  - @rastrokit/sdk@0.15.2

## 1.15.1

### Patch Changes

- 81e59c5: Unifica o protocolo do desktop empacotado em `rastro:` para OAuth, ativação e avatares. O retorno de OAuth em desenvolvimento usa `electron:`. Os endereços HTTPS cadastrados nos provedores continuam iguais.

  Restaura a entrega do retorno OAuth à instância do desktop em desenvolvimento no Windows. Usa um UUID como `state` padrão e remove referências a integrações específicas das configurações do core.

- 6daa2e5: Adota a marca Rastro no aplicativo, no instalador e no atualizador. Atualiza as imagens, os ícones e os textos do produto. Preserva os nomes dos pacotes, os domínios e os identificadores usados por integrações existentes.
- Updated dependencies [81e59c5]
- Updated dependencies [6daa2e5]
- Updated dependencies [56dc873]
  - @rastrokit/application@2.4.1
  - @rastrokit/sdk@0.15.1

## 1.15.0

### Minor Changes

- 6c421d1: Centraliza a escolha do gráfico no Background de Analytics, com prévia, requisitos de entrada e validação dos campos do pipeline. Sinaliza saídas incompatíveis e mantém os controles de posicionamento na View Final.
- 9463fa9: Implementa pushdown de filtros agnósticos (`supportedFilters`) em datasets de Analytics, permitindo filtragem server-side direta no provedor para múltiplos usuários, projetos, períodos e atividades, eliminando download massivo de dados in-memory, além de simplificar radicalmente a seleção de datasets na interface para exibir apenas nome canônico em negrito e rota direta (`/rota.json`), expurgando qualquer acoplamento de regra de negócio das labels.
- 6c421d1: Abre a inspeção de Analytics na aba adequada para cada tipo de nó, integra a edição no mesmo modal e mantém a linhagem conectada acessível durante a navegação.
- 6c421d1: Reconcilia a faixa recente de fontes que permitem releitura por data, preserva o histórico fora dela e mostra o período reconciliado no painel de status.
- 6485090: Implement Phase 3 analytical synchronization, durable sync state, offline DuckDB hydration, selection coalescing, and batch progress UX while keeping core and UI strictly provider-agnostic.

  - Extend `AnalyticsExtractionDescriptor` and execution contracts (`changes` with explicit `deletions: 'none' | 'explicit'`, `windowRescan: { dateColumn }`, server checkpoints on completed snapshots, and `AnalyticsRefreshPolicy`) and remove legacy `filters.date_range` in favor of explicit `selection: { dateRange, project }` and node `customDateRange`.
  - Bump canonical DuckDB analytics format to v2 with atomic `analytics_sync_states` and `analytics_workspace_settings`, transactionally promoting `publishWindowMerge` and `publishChangesMerge`, queuing manual `full` reconciliations cleanly behind in-flight fast refreshes, revoking only affected `401`/`403` connections, and preserving remote `aggregate` schemas cleanly without retaining incompatible row descriptors.
  - Hydrate offline analytics spaces, settings, and publications directly from DuckDB without automatic HTTP calls when manual polling is active, configure polling cadence directly in `AnalyticsTopBar`, deduplicate identical `(connectionId, selectionKey)` loads across workflow nodes/charts, emit throttled `analytics:load-progress` events, and prove `changes` upserts/deletes plus non-blocking personal runtime behavior in unit and Electron E2E tests.
  - Recheck authorization after offline hydration reads, scope multi-source authorization errors to the rejected connections, and acknowledge serialized settings writes only after success with visible errors and explicit retry.

- 9463fa9: Add analytics batch metadata separating traversal completion from remote snapshot coverage. Validate untrusted analytical queries at IPC and expose explicit next-batch previews, loading state and provider errors. A failed continuation preserves the previous preview for retry; successful navigation replaces the preview rather than accumulating the dataset in the renderer.

  Dataset selection metadata explicitly declares built-in date/project support. The renderer applies only declared selections and keeps catalog/cache ownership scoped to workspace and connection.

  Exercise continuation and scope isolation with the development fixture. Global analytical storage, complete snapshot publication and reconciliation remain subsequent phases.

- 9463fa9: Promote analytics to an independent addon capability with its own contribution, provider, connection resolver and application service. Move analytical methods and types out of personal metadata contracts, require explicit extraction/coverage semantics, and migrate bridge, IPC, UI and the development addon.

  Breaking SDK contract: addons must declare analytics and register IAnalyticsSource through contributions.analytics; IMetadataProvider no longer contains analytical methods. Dataset manifests require extraction descriptors and results require execution metadata. Hosts implement mandatory analytical bridge methods, including filter option discovery. Update addons and hosts together; no legacy adapter is retained.

  Isolate analytical results by source node, workspace, connection and selection, reject superseded asynchronous results, and show unverified coverage explicitly. This phase does not implement analytical storage, background synchronization or reconciliation.

- 9463fa9: Add the desktop analytical warehouse backed by DuckDB, with bounded batch ingestion, atomic publication, authorization and workspace isolation, explicit schema evolution and versioned local queries.

  Run analytical operators and real SQL against complete published generations. Deliver bounded pages to inspection, previews and charts, preserve previous publications after failed refreshes, and validate declared remote aggregation without regrouping arbitrary totals. Remove the renderer's simulated analytical executor and add a remote aggregation development fixture.

  Package the native binding outside ASAR where required and update electron-builder within major 26 to handle platform-specific optional dependencies. Add native runtime regression checks and document representative Redmine extraction, ingestion, query and memory measurements.

### Patch Changes

- 6c421d1: Exibe o carregamento na própria visualização de Analytics e reúne avisos e ações de recuperação em painéis flutuantes para evitar deslocamentos na grade.
- b744b04: Surface Analytics DuckDB storage errors in Diagnostics and allow explicit destructive reset with confirmation AlertDialog on both Analytics and Diagnostics screens.

  - Add passive `AnalyticsDiagnosticAdapter` and read-only DuckDB storage inspection (`inspectWorkspaceStorage`) reporting unsupported format versions, corrupt/unreadable files, WAL orphans, invalid persisted spaces, and orphan storage files in `DiagnosticsService` and `RuntimeStatusIndicator`.
  - Emit `analytics:storage-error` and `analytics:storage-reset` system events from `AnalyticsWarehouseService`, guarding `resetStorage` against active loads (409 `ANALYTICS_RESET_ACTIVE_LOAD`).
  - Expose `resetAnalyticsStorage` across IPC (`analytics:reset-storage`) and `IHostBridge`, adding explicit destructive reset actions gated by Shadcn `AlertDialog` confirmation in both `Analytics` (`analytics-page.tsx`) and Settings `Dados e Diagnóstico` (`SystemStorageCard`).

- b744b04: Block analytical editing until workspace storage and saved spaces load successfully, expose original hydration error details with explicit retry, and preserve invalid saved state instead of replacing it with a blank canvas. Report incompatible storage file/version details without migrating or deleting databases, and register the missing root desktop debug task.
- 6c421d1: Restringe a paginação de Analytics às tabelas, mantém o gráfico estável ao navegar na tabela lateral e informa quantos grupos o gráfico exibe quando há um recorte.
- Updated dependencies [9463fa9]
- Updated dependencies [6c421d1]
- Updated dependencies [b744b04]
- Updated dependencies [6485090]
- Updated dependencies [9463fa9]
- Updated dependencies [9463fa9]
- Updated dependencies [9463fa9]
  - @rastrokit/application@2.4.0
  - @rastrokit/sdk@0.15.0
  - @rastrokit/shared@1.7.0

## 1.14.0

### Minor Changes

- 2561ab1: Implementa a dock lateral direita de addons (Addons Trail Dock) com barra de ícones compacta e elegante, migra o indicador e ações de sincronização do header para o botão e gaveta do Local Database, adiciona filtro e escopo universal de conexões ativas por workspace, gaveta de diagnósticos de falhas de carregamento e atalho unificado para configurações de addons.
- db0d670: Adiciona contratos agnósticos do SDK para observadores configuráveis, formulários dinâmicos, seleção de tarefas, consulta do membro atual e armazenamento isolado de addons.

  Permite revisar sugestões de apontamento com identificação da origem e confirmação de sobreposição de horários. Inclui documentação e fixtures neutras de integração.

  Registra falhas de abertura dos bancos de workspace no diagnóstico e reutiliza o alerta da barra superior, preservando o canvas transparente dos widgets e os dados locais existentes.

- c2606a8: Adiciona suporte canônico a subgrupos (AddonSettingsOptionGroup) e apresentação enriquecida (AddonSettingsOptionPresentation com group e imageUrl) nas opções declarativas do SDK e seletores de configurações.
- 199e8f9: Implement observational runtime diagnostics and settings system section:

  - Added canonical diagnostic application contracts (`IDiagnosticsAPI`, `DiagnosticSnapshot`, `DiagnosticCheckResult`, `DiagnosticStorageItem`, `SanitizedDiagnosticReport`, `DIAGNOSTICS_SNAPSHOT_UPDATED_EVENT`) with open storage technology, typed availability, and discriminated pass operations
  - Added typed startup failure reporting from local runtime renderer (`local-runtime:failed`) before deadline and roundtrip diagnostic probe execution
  - Extended canonical lifecycle of `LocalRuntimeDispatcher` with explicit failure causality, deadline distinction, delayed ready recovery, and diagnostic event notifications
  - Added `SqliteMetadataDiagnosticAdapter` with lightweight O(1) read probe and exact physical size measurement distinguishing ENOENT from I/O errors
  - Added bounded `DiagnosticEventsBuffer` and rotating `BootJournal` with file size caps and credential sanitization
  - Added `DiagnosticsService` with atomic snapshot revisions, real-clock probe durations, event broadcast to main/widget windows, and deep report sanitization
  - Integrated diagnostics into `IHostBridge` across Electron preload, IPC client, and web landing demo with explicit 501 unsupported responses
  - Added "Dados e Diagnóstico" tab under a dedicated "Sistema" group in global settings modal, with real-time lifecycle status, health checks, physical/sandbox storage metrics, workspace isolation status, and searchable events buffer
  - Adjusted test timeout tolerance for disk-loading dynamic ESM imports on Windows in `AddonLoader.VersionLock.spec.ts`

- 413089d: Adiciona busca universal de tarefas com pesquisa local imediata, consulta remota compartilhada e limitada, persistência pelo owner, navegação por teclado e confirmação de IDs ainda sem detalhes no cache. Expõe busca explícita e leitura de metadados locais no SDK, e integra o comportamento às entradas de tempo, timerbar, widget e seletores de addons.

  Adiciona catálogo de metadados locais por workspace, com edição de nomes, ícones e cores, proteção de revisões concorrentes e rejeição de remoção de itens em uso. Amplia o datasource fake e os testes para validar digitação, loading, limites de rede e IDs manuais.

  Mantém o popover compacto: referências de apontamentos sem detalhes não compõem a lista de tarefas. A confirmação do ID digitado aparece como uma única ação com ícone da origem, preservando sua visibilidade durante o loading.

### Patch Changes

- b8e2952: Sincroniza dinamicamente o dock lateral de addons (AddonsTrailBar) e o gerenciador de addons com o cache do React Query e eventos IPC de instalação/desinstalação. Garante o descarregamento completo de módulos (deactivate), descarte de registries e restauração automática do tema nativo ao desativar ou desinstalar um addon de tema.
- 9746084: Exibir metadados agnósticos e última autenticação no ConnectionCard, e pré-preenchimento com banner de identidade vinculada no modal de conexão.
- c5a672c: Implementa verificação de pendências locais e conflitos na remoção de instância de conexão com diálogo de confirmação adaptativo ("Remover e Descartar Dados" vs "Remover Instância") e purga determinística de dados locais (tarefas, apontamentos, metadados e colunas kanban) no RxDB e no runtime local.
- 457360e: Deduplica conexões e reconciliações simultâneas no runtime de sincronização:
  - `DataSourceResolver`: reutiliza instâncias de adaptadores em cache por assinatura de credencial/configuração e deduplica resoluções em voo com single-flight.
  - `createSyncStore`: torna `connectDataSource` idempotente evitando reinicialização destrutiva de módulos de replicação por múltiplas janelas (janela principal e widget) e previne execuções concorrentes de `reconcile`.
- b3ad712: Preserva a mensagem original do provedor nos tooltips de diagnóstico de sincronização.

  Atualiza títulos de tarefas e atividades após a replicação repovoar o cache local, aguardando a conclusão da coleção e isolando as leituras por workspace e conexão.

- 85fbcd6: Elimina GetCurrentUserService e SessionHandler legados; unifica resolução de membros via identidade persistida da conexão e refina apresentação de erros 401 e 403 no header.
- 358dd86: Ajusta tolerância de relógio (clock skew leeway) na validação de tokens offline e sincroniza o cache do React Query em mutações de licença.
- ef28f1f: Oferece um seletor pesquisável para campos de fuso horário de qualquer addon, com filtragem das opções estáticas e contenção da rolagem. Ao salvar configurações, persiste os valores escalares padrão confirmados pelo usuário, preservando escolhas existentes e excluindo credenciais.

  Permite consultar tarefas e metadados da conexão de destino de outro addon no mesmo workspace, mantendo o acesso a credenciais e ao lifecycle restrito ao proprietário da conexão.

- ef28f1f: Improve the existing task selectors with wider responsive popovers, readable task titles and named connections. Reuse task result presentation across the time entry popover, advanced lookup and declarative addon task-reference field without changing provider contracts.
- 60d1ec1: Garante que o TitleBar permaneça em camada prioritária absoluta (z-[100]) e com pointer-events-auto explícito em seus controles para manter estados de hover e cliques ativos mesmo com diálogos e modais abertos, ajusta backdrops/overlays para iniciarem abaixo do topo (top-9), e aplica filtro sutil de luminosidade balanceado por tema (brightness-[0.97] no modo claro e dark:brightness-90 no modo escuro).
- Updated dependencies [2561ab1]
- Updated dependencies [db0d670]
- Updated dependencies [c2606a8]
- Updated dependencies [9746084]
- Updated dependencies [c5a672c]
- Updated dependencies [199e8f9]
- Updated dependencies [85fbcd6]
- Updated dependencies [ef28f1f]
- Updated dependencies [413089d]
  - @rastrokit/shared@1.6.0
  - @rastrokit/application@2.3.0
  - @rastrokit/sdk@0.14.0

## 1.13.0

### Minor Changes

- 790e624: Support native provider member identities, explicit connection configuration committed with OAuth authorization, and bounded change-feed time-entry pages. Allow provider-approved HTTP error messages without exposing arbitrary response bodies; normalize bodyless JSON responses and preserve numeric/boolean query parameters. Make editable custom authentication settings saveable in their workspace scope and honor custom authentication presentations for datasource addons without a parallel credentials form.

### Patch Changes

- 0c86ca4: Isolate activity metadata per datasource connection, enforce task selection prior to activity picking, reset activity when switching tasks or connections, and remove the disruptive layout-shifting sync banner.
- Updated dependencies [790e624]
  - @rastrokit/sdk@0.13.0
  - @rastrokit/application@2.2.0

## 1.12.0

### Minor Changes

- 4733f0b: Move account form schemas from IDataSource.getConnectionSchema to contributions.connections.registerSchema(connectionProfileId, schema). Profiles and their schemas are registered independently of datasource providers and cleaned up with the addon lifetime. Schema lookup requires addon and connection profile IDs and reports missing registrations explicitly.

  Render connection forms for auth-only addons, separate credential/configuration values by field scope, and use the declared default authenticator rather than assuming its ID matches the connection profile. Rename the shared connection form and manager to reflect their independent role. IDataSource.getConnectionSchema and the previous form export are removed; addon sources must migrate with the matching SDK and desktop release.

### Patch Changes

- Updated dependencies [4733f0b]
  - @rastrokit/sdk@0.12.0
  - @rastrokit/application@2.1.0

## 1.11.0

### Minor Changes

- a0bd5ef: Make authentication an explicit `auth` capability, independent of data providers. All addons register connection profiles and authenticators through `contributions.connections`, whose registration methods return `Either` and reject missing capabilities, invalid profiles and unsupported methods.

  Remove connection profiles from `IDataSource` and `IDataSourceResolver`, the datasource fallback and the separately injected OAuth authenticator. OAuth resolves the authenticator declared for the requested connection profile and authorization role instead of choosing another registered authenticator.

  Remove `method: 'none'`, anonymous authentication results and `Workspace.connectNone`. Addons without authentication omit `auth` and use addon or workspace settings. Authenticated connection results always include identity; the core retains credential storage, OAuth attempts, renewal and lifecycle coordination.

  Show authentication settings only for addons declaring `auth`, update the development addon and document the SDK 0.11 contract in English and Portuguese. Distribute updated authenticated addons only after publishing the compatible SDK and desktop; update their npm dependency and lockfile before release.

  Allow unreleased SDK testing in an unpackaged desktop only when the addon and its SDK dependency are development links pointing to the host's local SDK. Preserve production API version checks and surface connection profile loading errors in the settings screen.

### Patch Changes

- Updated dependencies [a0bd5ef]
  - @rastrokit/sdk@0.11.0
  - @rastrokit/shared@1.5.0
  - @rastrokit/application@2.0.0

## 1.10.1

### Patch Changes

- da9d22f: Keep the desktop widget transparent while choosing a workspace, loading, or displaying an error, preventing an opaque fullscreen overlay at startup.

  Keep the widget empty until a workspace is explicitly selected from the main window, instead of rendering a centered workspace catalog on the desktop.

## 1.10.0

### Minor Changes

- 6d14757: Padronização canônica das capacidades de addons em todo o ecossistema Rastro:
  - Substituição integral de categorias (`category`/`categories`) e descritores legados por `capabilities: AddonCapability[]` (`'dataSource' | 'watcher' | 'calendar' | 'punch' | 'theme'`).
  - Remoção definitiva de união de tipos (`AddonCapability | AddonCapabilityDescriptor`) mantendo uma única fonte da verdade estrita.
  - Simplificação do versionamento de contratos centralizado na compatibilidade SemVer do SDK, eliminando micro-versionamento per-capability (`contractVersion`).
  - Helpers canônicos centralizados em `@rastrokit/shared/helpers` e reexportados pelo SDK (`hasCapability`, `isDataSource`, `isWatcher`, `isTheme`).
  - Limpeza de fallbacks cegos PascalCase e categorias legadas nos utilitários da CLI (`manifest`, `sync`, `pkg`, `validate`).
  - Atualização e alinhamento dos serviços de aplicação (`ImportAddonService`, `UpdateAddonService`), adaptadores (`AddonsFacade`), UI (`SyncProvider`, modais e componentes de tarefas) e runtime desktop (`AddonLoader`, ciclo de vida e dispatch de provedores).
- 24d3de8: Arquitetura de conexões e capacidades dos addons: perfis de conexão com cardinalidade (`single`/`multi`) validada no domínio e na persistência, fábrica de HTTP por conexão, ciclo de vida de conexão com credenciais em cofre (distinguindo ausência, indisponibilidade e payload inválido), tentativas OAuth controladas pelo host com refresh compartilhado por autorização, configurações e segredos de addons separados por escopo, persistência de workspaces em SQLite e UI de conexões agrupada por workspace.

  Contratos públicos do SDK foram reorganizados (autenticação promovida a capacidade, `IHttpClientFactory`, perfis de conexão); `IAuthenticationStrategy` e os use cases antigos de conectar/vincular foram removidos sem camada de compatibilidade.

### Patch Changes

- Updated dependencies [6d14757]
- Updated dependencies [24d3de8]
- Updated dependencies [5da988f]
- Updated dependencies [70120fb]
  - @rastrokit/sdk@0.10.0
  - @rastrokit/application@1.8.0
  - @rastrokit/shared@1.4.0

## 1.9.1

### Patch Changes

- 02d6479: Melhorias no ciclo de vida de addons, sugestões de apontamento e suporte a depuração remota:
  - Suporte a depuração remota no Electron via porta 9333 (`dev:debug`) e ferramenta `app:inspect`.
  - Sincronização imediata do workspace ativo ao inicializar addons instalados no `AddonLoader`.
  - Badges dinâmicos com ícones oficiais de addons (Discord e genéricos) na tabela e no banner de sugestões.
  - Ajuste de espaçamentos nas colunas e no popover de seleção de tarefa na tabela de apontamentos.

## 1.9.0

### Minor Changes

- e4c7f21: Modal de configurações renovado no estilo Obsidian, seletor de temas visuais com swatches de cores e unificação de addons por aplicação
- 83efe1e: Add workspace-scoped addon settings context, dynamic schema resolution and workspace-grouped settings UI

### Patch Changes

- 9de4c25: Adiciona aba dedicada de Licença nas Configurações Globais, remove cards redundantes de páginas de addons e preserva o formato exato da chave de ativação para validação criptográfica.
- 0638cbb: Adiciona links explícitos de autoatendimento para recuperação de chave, contratação e rotação de licença comprometida na aba de licenciamento.
- Updated dependencies [9de4c25]
- Updated dependencies [e4c7f21]
- Updated dependencies [83efe1e]
  - @rastrokit/application@1.7.0
  - @rastrokit/sdk@0.9.0

## 1.8.1

### Patch Changes

- 46475ba: Adiciona ecossistema Rastro Plus fim a fim: suporte ao tier `plus`, hash `sha256`, `size` e assinatura Ed25519 de pacotes `.tladdon` no `@rastrokit/sdk`, verificação offline/online de licença (`lic-2026-01`) e pacotes assinados (`cat-2026-01`), download autenticado no Cloudflare R2 com validação SHA-256, deep link `rastro://activate?key=...` no Electron e interface de ativação e badges Plus na loja e página de addons.
- Updated dependencies [46475ba]
  - @rastrokit/sdk@0.8.1
  - @rastrokit/shared@1.3.1
  - @rastrokit/application@1.6.1

## 1.8.0

### Minor Changes

- 0e0d20d: Expose canonical Core read capabilities for workspaces, connections, cached tasks and metadata through the public SDK, together with runtime availability subscriptions. Reads use explicit workspace/connection scope and do not initiate remote synchronization.

  Breaking change: addon vault now requires an explicit addon/workspace scope and returns Either. Settings use the same scope and write queue, preserving existing workspace keychain records. Commands, sidebar entries and themes are owned by the addon; consumers must use qualified command IDs outside the addon. Recompile external addons and validate their SDK compatibility range.

  Clean up host contributions and subscriptions on deactivation and partial activation failure. Keep the native theme command available with owner-scoped theme resolution. Generate addon SDK dependencies and manifest compatibility from the distributed SDK version.

  Document the public contracts and lifecycle, and add typed examples plus real runtime coverage for cached reads and persisted suggestions.

  Prevent older timer reader snapshots and command acknowledgements from replacing a newer observed UI projection, including reader teardown. Keep timer controls unavailable until the reader has hydrated the initial active timer, and cancel a pending restart when that reader is replaced.

  Group AddonContext into core, contributions and host. Move timer/timeEntries under core, registration APIs under contributions, and events/notifications/vault/OAuth under host. Standardize public API interface names and contract folders. Rename credential storage to vault across Application, adapters and host, preserving existing keychain service/account keys. External addons must migrate their context access paths and renamed imports.

  Remove addonId from the public AddonContext. The host keeps ownership, vault scope and attribution internal; addons obtain the datasource identity from the selected Core connection.

### Patch Changes

- Updated dependencies [0e0d20d]
  - @rastrokit/sdk@0.8.0
  - @rastrokit/application@1.6.0

## 1.7.0

### Minor Changes

- f44420a: Adiciona atualização de addons com validação de versão/API, backup e rollback compensatório quando a ativação falha. Instalação e atualização abrem um console com progresso e logs; o sucesso é confirmado somente após a conclusão do job.

  Corrige a ativação pelo caminho absoluto da versão gravada, prioriza a versão instalada mais recente e exclui backups da descoberta. Preserva backups quando a recuperação falha, protege addons vinculados de desenvolvimento e bloqueia atualização/desinstalação concorrentes. As ações do gerenciador ficam compactas e usam a terminologia Addon.

  A validação inclui regressões unitárias e de UI e três testes E2E no Electron com download, filesystem, ativação e rollback reais, simulando apenas o catálogo remoto.

### Patch Changes

- 8b6f3e4: Resolução determinística de workspace no boot via busca por ID na seleção persistida sem limite de paginação (TB-003), ciclo de prontidão assíncrona nas views semanal e mensal prevenindo falso vazio (TB-004), tratamento de interrupções de arraste por pointercancel, lostpointercapture e blur com retenção do deslocamento (TB-005), overlay nativo Win32 não ativável com pré-build e harness C++/SendInput para auditoria de click-through, foco e hover; e testes E2E de paridade bi-janelar e performance (POP-01, POP-05, POP-06).
- e0bb8ca: Correção de falso estado vazio na inicialização do popover de apontamentos (TB-001), eliminação do skeleton bloqueante em período vazio sob pull em background (TB-002) e saneamento da rota órfã default com ancoragem imediata no workspace selecionado (TB-003).
- Updated dependencies [f44420a]
- Updated dependencies [9f5a4bf]
- Updated dependencies [8b6f3e4]
  - @rastrokit/application@1.5.0
  - @rastrokit/shared@1.3.0
  - @rastrokit/sdk@0.7.0

## 1.6.0

### Minor Changes

- d2f85f1: Adiciona imports tipados por componente na biblioteca de UI, preservando os imports existentes e reduzindo o tempo e o consumo de memória da compilação. Preserva as diretivas de componentes de cliente e alinha o carregamento do plugin de eleição de líder do RxDB.

  Atualiza o desktop para consumir os novos imports de UI e reconhecer os subpaths publicados no Vite.

## 1.5.1

### Patch Changes

- 53c3eb1: Corrige a seleção e compatibilidade de versões de addons na interface.
- df0ddc8: Recover time-entry creation across concurrent windows, restarts and lost responses using a durable original payload and exact correlation. Preserve edits and deletions made while a create is in flight. Use the complete canonical remote state to update the local cache and detect conflicts without comparing client/server clocks. Preserve HTTP status and server errors, expose explicit ambiguous creation recovery, and test normalization with an independent fake remote store. Isolate Electron E2E storage from the installed app profile. Keep the pre-release local database schema at version 0.

  Serialize workspace initialization, connection setup and teardown so cancelled transitions cannot overwrite a newer workspace or close a database still being opened. Release the active store on provider unmount and cover teardown/init races with deterministic regression tests. Update the conflict E2E to follow automatic conflict detection.

  Prevent reconciliation from deleting remote time entries after a failed or incomplete listing. Require a successful complete snapshot, enforce both date-window bounds, preserve concurrent local edits, and persist remote deletion acknowledgements as cache-only tombstones that the push layer never sends as DELETE requests. Retain user-requested deletions. Add an Electron E2E that first reproduced 72 unintended remote deletions after a single HTTP 503, plus regression coverage for partial listings and both deletion origins.

- df0ddc8: Add an optional server-atomic conditional update contract. Preserve pending PUT/DELETE intent and the approved baseline through transient failures; retain terminal tombstone failures and original HTTP status in the global sync indicator. Retry canonical reads of confirmed legacy writes without repeating writes, using a durable submitted snapshot that preserves later edits. Find imported tombstones by exact connection and remote identity, restore complete accepted conflict baselines, and cover concurrent pulls and writes with deterministic Electron regressions. Conditional writes protect only providers that implement the server guarantee; the default Redmine API retains its documented concurrency limit.

  Persist explicit deletion acknowledgements separately from reconciliation tombstones. Apply push responses only to the current connection and remote identity, preserve retry backoff when releasing preflight claims, and reset all remote metadata on explicitly authorized recreation. Block connection changes during canonical confirmation and discard only staged edits on cancellation.

  Use a deterministic local SHA-256 identity for newly imported time entries, scoped to the connection and pure remote ID, so concurrent RxDB downstreams converge without duplicate local hours. Snapshot the local identity and approved business state before pull HTTP and revalidate atomically before applying observations, including equal remote timestamps and explicit correlation ambiguity.

  Retain the pull checkpoint when concurrent local changes leave an incoming canonical version unacknowledged, allowing a later pull to revisit it. Already incorporated or strictly older versions and deliberate local edits continue advancing normally.

- df0ddc8: Replace time-entry pull arrays with a required snapshot page contract carrying a provider-owned cursor, snapshot identity and explicit continuation. Add stateless SDK snapshot pagination so changes to an existing ID at an unchanged timestamp are revisited. Migrate the host bridge, desktop, fake provider and landing mock together; no legacy pull-contract branch remains.

  Revalidate connection ownership inside atomic creation claims. Preserve later confirmations when stale failure or equal-timestamp success responses arrive from another window. Allow edits of imported entries with no task without inventing a task identity, while still requiring a task for new entries. Validate checkpoint progress before local mutations and retain provider cursors through filtered pages and retries.

  Avoid rewriting already acknowledged canonical documents during snapshot rescans. Preserve their RxDB revision and pull metadata while continuing past unchanged pages to changed records, retaining existing atomic guards for uncertain observations and tombstones.

- Updated dependencies [df0ddc8]
- Updated dependencies [df0ddc8]
- Updated dependencies [df0ddc8]
  - @rastrokit/application@1.4.0
  - @rastrokit/sdk@0.6.0
  - @rastrokit/shared@1.2.0

## 1.5.0

### Minor Changes

- 9afb4a1: Implementa busca sob demanda e auto-enriquecimento em segundo plano de tarefas faltantes com persistência no RxDB local, garantindo exibição de títulos e metadados na tabela de apontamentos, popover e lookup.

### Patch Changes

- adae8ae: Corrige a hidratação e propagação de `taskData` nas replicações de apontamentos de tempo e resolução de títulos e trackers de tarefas no popover e tabelas.
- f91a79c: fix(ui): adiciona subscription reativa no RxDB para o popover de tarefas, preserva tarefas recentes sem truncamento prematuro e expande suite e2e
- 165229a: Corrige isolamento de identificadores (Regra 13) ao selecionar tarefas no widget e popover, otimiza busca de tarefas com ordenação em memória, adiciona indexação por conexão no RxDB para eliminar travamentos e suporta campos nulos (description, dueDate, etc.) no schema de tarefas do RxDB.
- Updated dependencies [9afb4a1]
  - @rastrokit/application@1.3.0
  - @rastrokit/sdk@0.5.0

## 1.4.1

### Patch Changes

- 0c03498: Adicionar suporte a comments nulos e fuso horário noturno na entidade TimeEntry e suíte E2E automatizada de sincronização e cenários caóticos com DataSource Fake
  - @rastrokit/sdk@0.5.0
  - @rastrokit/application@1.2.2

## 1.4.0

### Minor Changes

- 5925d4c: feat: adiciona popover tri-modo compacto (lista, semanal, mensal) na barra de tempo e melhorias visuais

  - **Popover Tri-modo de Apontamentos:** Alternador dinâmico entre visualização em Lista, Semanal e Mensal diretamente na barra de tempo (`Overview`), com suporte a DnD e persistência de ordenação no widget.
  - **Desacoplamento de Range:** Isolamento total dos períodos semanal e mensal em relação aos parâmetros da URL (`ignoreUrlRange: true`), garantindo navegação independente e sem interferência mútua.
  - **Identidade Visual e Anti-fundo:** Botão de adição em grupo mestre atualizado para o componente Link (`variant="link"`) com cor semântica `text-foreground` / `hover:text-foreground/80` adaptável a temas claro e escuro.
  - **Padronização Visual nas 3 Visões:** Substituição de marcadores genéricos por `<DataSourceLogo />` e ícones mapeados de trackers (`TrackerIconComponent`), além da remoção de nomes brutos de datasource e exibição limpa do chip `#ID - Título` com tooltip de hover.
  - **Estabilidade de Layout:** Calibração dos inputs triplos de tempo no modo compacto prevenindo corte de dígitos, preservação da coluna de sincronização e rolagem vertical suave nas tabelas.

## 1.3.2

### Patch Changes

- 2e336c8: Aprimora a Timer Bar em modo widget (janela flutuante transparente):
  - Adiciona seletor de Orientação (Horizontal / Vertical) nas configurações em substituição à bússola de ancoragem (restrita ao modo workspace).
  - Habilita arrasto 2D bidimensional livre sem travas em um único eixo, com clamping responsivo às bordas.
  - Blinda a transparência de cliques contra o bloqueador fantasma via MutationObserver para fechamento de overlays/portais Radix, detecção precisa de eventos globais de ponteiro e garantia de inicialização com repasse de mouse events.
  - Adiciona suíte de testes de componentes cobrindo 100% dos cenários de orientação, arrasto 2D e transparência de cliques.

## 1.3.1

### Patch Changes

- fca1bd6: Desacopla a verificação de compatibilidade de addons da versão do executável Desktop, introduzindo a rota `bridge.system.getSdkVersion()` que resolve dinamicamente a versão da API suportada a partir do `@rastrokit/sdk`.
  - @rastrokit/sdk@0.5.0

## 1.3.0

### Minor Changes

- f124a75: fix(mapping): resolve campo de mapeamento pós-autenticação via instância ativa de datasource

  Corrige falha arquitetural onde `getMappingFields` era chamado antes da autenticação,
  retornando sempre uma lista vazia pois o `IDataSource` estático não possui contexto de
  credenciais ou URL do servidor remoto.

  **Mudanças:**
  - `IAddonsAPI.getMappingFields` agora aceita `workspaceId` e `connectionInstanceId` opcionais
  - `AddonsHandler.getMappingFields` prioriza resolver a instância autenticada via `IDataSourceResolver`
    quando `workspaceId` + `connectionInstanceId` estão presentes; mantém fallback para addons estáticos
  - `MappingConfigModal` propaga `workspaceId` e `connectionInstanceId` para o backend
  - `AddonFieldRenderer` e `MappingFieldItem` propagam os props de contexto de conexão
  - `DataSourceConnectionsContext` expõe `workspaceId` no contrato do contexto
  - `DataSourceInstancesManager` exibe botão "Configurar Mapeamento" por instância **conectada**,
    abrindo o `MappingConfigModal` com o contexto correto de autenticação

### Patch Changes

- 96c4dec: fix(ui): solid styling for activity badges, preset import with empty colors, and mapping reflection

  - Corrige estilização de badges de atividade para utilizar cor de fundo 100% sólida e opaca (`color-mix` sRGB), eliminando vazamento visual/transparência de itens inferiores em agrupamentos sobrepostos.
  - Torna o importador de presets flexível para aceitar definições com campos de cor vazios (`color: ""`).
  - Ajusta botão de exportação no `MappingConfigModal` para iniciar com o rótulo "Copiar JSON" e permitir cópia manual ou sob clique.
  - Atualiza componentes de visualização (`time-entries-table-columns`, `calendar-view`, `timesheet-view`, `task-lookup`) para refletir mapeamentos dinâmicos salvos no `localStorage`.
  - Adiciona testes unitários abrangentes e testes E2E Playwright no Electron validando importação de preset com 20 campos, exportação e persistência.

## 1.2.0

### Minor Changes

- 82f3d48: Adiciona MappingConfigModal com seleção interativa de ícones Lucide, paleta de cores e importação/exportação de presets JSON para equipes, integrando AddonFieldRenderer aos canais IPC do Electron.

### Patch Changes

- 909bcc6: Centraliza a renderização de campos de schema em AddonFieldRenderer reutilizável, elimina duplicidade de código de formulários e adiciona testes E2E com FakeDataSource.
- Updated dependencies [82f3d48]
  - @rastrokit/sdk@0.5.0

## 1.1.3

### Patch Changes

- 9b79109: Corrigir validação Ajv do RxDB permitindo comments e endDate nulos em time entries durante sincronização downstream (RC_PULL).

## 1.1.2

### Patch Changes

- Updated dependencies [b6a306b]
  - @rastrokit/sdk@0.4.1

## 1.1.1

### Patch Changes

- 250dbe7: fix: prevent fatal RxDB DB9 error in production database initialization and stabilize E2E test suites

## 1.1.0

### Minor Changes

- 00bc018: Standardize DataSource and provider contracts, enforce SemVer minor locking for addons, implement functional HostBridge with Either, and stabilize drafts in UI

### Patch Changes

- Updated dependencies [00bc018]
- Updated dependencies [394905d]
  - @rastrokit/sdk@0.4.0

## 1.0.4

## 1.0.3

### Patch Changes

- Updated dependencies
  - @rastrokit/sdk@0.3.0

## 1.0.2

### Patch Changes

- Updated dependencies [82941c8]
- Updated dependencies
  - @rastrokit/sdk@0.1.1

## 1.0.1

### Patch Changes

- Updated dependencies
  - @rastrokit/sdk@0.1.0
