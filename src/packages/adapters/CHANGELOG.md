# @rastrokit/adapters

## 1.7.1

### Patch Changes

- Updated dependencies [f39aaf8]
  - @rastrokit/application@2.16.0
  - @rastrokit/sdk@0.24.0

## 1.7.0

### Minor Changes

- 3c174fb: Keep the saved Rastro Plus key when the period has ended or the server is unreachable, and remove it only when the license is revoked, the key is no longer recognized or the device was disconnected. Renew the license in the background while the app is open, retry when the network comes back, renew within a minute after the paid period turns over, keep loaded addons running while the server processes the renewal, reload the Plus addons blocked in between, and show a notice when a renewal removes the key. End Plus access when the server confirms that the period is over, even if the computer clock is behind, and keep that result after a restart. Measure the license period from the moment the server answered, so a computer clock that is behind or ahead no longer interrupts a paid license or extends an ended one. Keep addons running during a manual Sync right after the period ends, and do not let an unstable connection shorten that wait. Unload Plus addons that were loaded between two renewals when the server refuses the license, and end access even if the computer fails to erase a refused key. Reload the Plus addons once a license that could not be read at startup becomes readable. Bring the window forward when an activation link opens the app. Ask for confirmation before an external link activates or replaces a license. Show the saved key, Sync and subscription management for expired licenses, explain why a license is blocked, including a computer date changed after the last renewal, and stop reporting an offline sync as successful. Stop sending the computer name on activation and remove the generic vault channel from the renderer.

### Patch Changes

- Updated dependencies [3c174fb]
  - @rastrokit/domain@2.3.0
  - @rastrokit/shared@1.10.0
  - @rastrokit/application@2.15.0
  - @rastrokit/sdk@0.24.0

## 1.6.12

### Patch Changes

- Updated dependencies [6f6b74b]
- Updated dependencies [6f6b74b]
- Updated dependencies [6f6b74b]
- Updated dependencies [6f6b74b]
- Updated dependencies [6f6b74b]
- Updated dependencies [6f6b74b]
- Updated dependencies [032d3df]
- Updated dependencies [6f6b74b]
  - @rastrokit/application@2.14.0
  - @rastrokit/domain@2.2.1
  - @rastrokit/sdk@0.24.0

## 1.6.11

### Patch Changes

- Updated dependencies [d0ede4c]
- Updated dependencies [7aeb085]
- Updated dependencies [b5019a7]
- Updated dependencies [29461bf]
- Updated dependencies [a7102bb]
  - @rastrokit/domain@2.2.0
  - @rastrokit/application@2.13.0
  - @rastrokit/sdk@0.23.0

## 1.6.10

### Patch Changes

- Updated dependencies [335c160]
  - @rastrokit/application@2.12.0
  - @rastrokit/sdk@0.22.0

## 1.6.9

### Patch Changes

- 1c67c10: Harden sync diagnostics, workspace eviction guards, observer snapshots, multi-instance connection UI, and list/analytics UI performance.
- Updated dependencies [1c67c10]
  - @rastrokit/application@2.11.1
  - @rastrokit/domain@2.1.2
  - @rastrokit/sdk@0.22.0

## 1.6.8

### Patch Changes

- Updated dependencies [5bf1974]
- Updated dependencies [442887c]
  - @rastrokit/application@2.11.0
  - @rastrokit/sdk@0.22.0

## 1.6.7

### Patch Changes

- Updated dependencies [641668e]
- Updated dependencies [66f55ab]
  - @rastrokit/application@2.10.0
  - @rastrokit/sdk@0.21.0

## 1.6.6

### Patch Changes

- 71b5f64: Apply the catalog receipt requirement to desktop development builds so an unsigned manifest cannot grant free addon access.

## 1.6.5

### Patch Changes

- 8832270: Require a valid catalog receipt to load an addon without a Plus license in distributed desktop builds. Treat unsigned packages as unknown and require Plus access and approval.

## 1.6.4

### Patch Changes

- Updated dependencies [a054627]
  - @rastrokit/application@2.9.0
  - @rastrokit/sdk@0.20.0

## 1.6.3

### Patch Changes

- Updated dependencies [b2560fd]
- Updated dependencies [3fb1dce]
- Updated dependencies [c5dc2bd]
- Updated dependencies [3fb1dce]
- Updated dependencies [a9a661c]
  - @rastrokit/sdk@0.19.0
  - @rastrokit/application@2.8.0
  - @rastrokit/shared@1.9.0
  - @rastrokit/domain@2.1.1

## 1.6.2

### Patch Changes

- Updated dependencies [71992dd]
  - @rastrokit/sdk@0.18.1

## 1.6.1

### Patch Changes

- Updated dependencies [719540f]
  - @rastrokit/application@2.7.0
  - @rastrokit/sdk@0.18.0

## 1.6.0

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
  - @rastrokit/domain@2.1.0

## 1.5.4

### Patch Changes

- Updated dependencies [2f88ded]
- Updated dependencies [2f88ded]
- Updated dependencies [2f88ded]
- Updated dependencies [2f88ded]
  - @rastrokit/application@2.5.0
  - @rastrokit/sdk@0.16.0

## 1.5.3

### Patch Changes

- Updated dependencies [971a663]
  - @rastrokit/sdk@0.15.2

## 1.5.2

### Patch Changes

- 81e59c5: Unifica o protocolo do desktop empacotado em `rastro:` para OAuth, ativação e avatares. O retorno de OAuth em desenvolvimento usa `electron:`. Os endereços HTTPS cadastrados nos provedores continuam iguais.

  Restaura a entrega do retorno OAuth à instância do desktop em desenvolvimento no Windows. Usa um UUID como `state` padrão e remove referências a integrações específicas das configurações do core.

- 6daa2e5: Adota a marca Rastro no aplicativo, no instalador e no atualizador. Atualiza as imagens, os ícones e os textos do produto. Preserva os nomes dos pacotes, os domínios e os identificadores usados por integrações existentes.
- 56dc873: Atualiza os endereços de licenciamento e downloads Plus para os Workers em `rastrokit.workers.dev` e lê o catálogo consolidado no repositório `rastrokit/addons-manifest`.
- Updated dependencies [81e59c5]
- Updated dependencies [6daa2e5]
- Updated dependencies [56dc873]
  - @rastrokit/application@2.4.1
  - @rastrokit/domain@2.0.3
  - @rastrokit/sdk@0.15.1

## 1.5.1

### Patch Changes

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
  - @rastrokit/domain@2.0.2

## 1.5.0

### Minor Changes

- db0d670: Adiciona contratos agnósticos do SDK para observadores configuráveis, formulários dinâmicos, seleção de tarefas, consulta do membro atual e armazenamento isolado de addons.

  Permite revisar sugestões de apontamento com identificação da origem e confirmação de sobreposição de horários. Inclui documentação e fixtures neutras de integração.

  Registra falhas de abertura dos bancos de workspace no diagnóstico e reutiliza o alerta da barra superior, preservando o canvas transparente dos widgets e os dados locais existentes.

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

### Patch Changes

- Updated dependencies [2561ab1]
- Updated dependencies [db0d670]
- Updated dependencies [c2606a8]
- Updated dependencies [9746084]
- Updated dependencies [c5a672c]
- Updated dependencies [199e8f9]
- Updated dependencies [85fbcd6]
- Updated dependencies [358dd86]
- Updated dependencies [ef28f1f]
- Updated dependencies [413089d]
  - @rastrokit/shared@1.6.0
  - @rastrokit/application@2.3.0
  - @rastrokit/sdk@0.14.0
  - @rastrokit/domain@2.0.1

## 1.4.3

### Patch Changes

- 790e624: Support native provider member identities, explicit connection configuration committed with OAuth authorization, and bounded change-feed time-entry pages. Allow provider-approved HTTP error messages without exposing arbitrary response bodies; normalize bodyless JSON responses and preserve numeric/boolean query parameters. Make editable custom authentication settings saveable in their workspace scope and honor custom authentication presentations for datasource addons without a parallel credentials form.
- Updated dependencies [790e624]
  - @rastrokit/sdk@0.13.0
  - @rastrokit/application@2.2.0

## 1.4.2

### Patch Changes

- Updated dependencies [4733f0b]
  - @rastrokit/sdk@0.12.0
  - @rastrokit/application@2.1.0

## 1.4.1

### Patch Changes

- Updated dependencies [a0bd5ef]
  - @rastrokit/sdk@0.11.0
  - @rastrokit/shared@1.5.0
  - @rastrokit/domain@2.0.0
  - @rastrokit/application@2.0.0

## 1.4.0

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
  - @rastrokit/domain@1.1.0

## 1.3.2

### Patch Changes

- Updated dependencies [9de4c25]
- Updated dependencies [e4c7f21]
- Updated dependencies [83efe1e]
  - @rastrokit/application@1.7.0
  - @rastrokit/sdk@0.9.0

## 1.3.1

### Patch Changes

- 46475ba: Adiciona ecossistema Rastro Plus fim a fim: suporte ao tier `plus`, hash `sha256`, `size` e assinatura Ed25519 de pacotes `.tladdon` no `@rastrokit/sdk`, verificação offline/online de licença (`lic-2026-01`) e pacotes assinados (`cat-2026-01`), download autenticado no Cloudflare R2 com validação SHA-256, deep link `rastro://activate?key=...` no Electron e interface de ativação e badges Plus na loja e página de addons.
- Updated dependencies [46475ba]
  - @rastrokit/sdk@0.8.1
  - @rastrokit/shared@1.3.1
  - @rastrokit/domain@1.0.6
  - @rastrokit/application@1.6.1

## 1.3.0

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
  - @rastrokit/application@1.6.0

## 1.2.0

### Minor Changes

- f44420a: Adiciona atualização de addons com validação de versão/API, backup e rollback compensatório quando a ativação falha. Instalação e atualização abrem um console com progresso e logs; o sucesso é confirmado somente após a conclusão do job.

  Corrige a ativação pelo caminho absoluto da versão gravada, prioriza a versão instalada mais recente e exclui backups da descoberta. Preserva backups quando a recuperação falha, protege addons vinculados de desenvolvimento e bloqueia atualização/desinstalação concorrentes. As ações do gerenciador ficam compactas e usam a terminologia Addon.

  A validação inclui regressões unitárias e de UI e três testes E2E no Electron com download, filesystem, ativação e rollback reais, simulando apenas o catálogo remoto.

### Patch Changes

- Updated dependencies [f44420a]
- Updated dependencies [8b6f3e4]
  - @rastrokit/application@1.5.0
  - @rastrokit/shared@1.3.0
  - @rastrokit/domain@1.0.5

## 1.1.5

### Patch Changes

- df0ddc8: Recover time-entry creation across concurrent windows, restarts and lost responses using a durable original payload and exact correlation. Preserve edits and deletions made while a create is in flight. Use the complete canonical remote state to update the local cache and detect conflicts without comparing client/server clocks. Preserve HTTP status and server errors, expose explicit ambiguous creation recovery, and test normalization with an independent fake remote store. Isolate Electron E2E storage from the installed app profile. Keep the pre-release local database schema at version 0.

  Serialize workspace initialization, connection setup and teardown so cancelled transitions cannot overwrite a newer workspace or close a database still being opened. Release the active store on provider unmount and cover teardown/init races with deterministic regression tests. Update the conflict E2E to follow automatic conflict detection.

  Prevent reconciliation from deleting remote time entries after a failed or incomplete listing. Require a successful complete snapshot, enforce both date-window bounds, preserve concurrent local edits, and persist remote deletion acknowledgements as cache-only tombstones that the push layer never sends as DELETE requests. Retain user-requested deletions. Add an Electron E2E that first reproduced 72 unintended remote deletions after a single HTTP 503, plus regression coverage for partial listings and both deletion origins.

- Updated dependencies [df0ddc8]
- Updated dependencies [df0ddc8]
- Updated dependencies [df0ddc8]
  - @rastrokit/application@1.4.0
  - @rastrokit/shared@1.2.0
  - @rastrokit/domain@1.0.4

## 1.1.4

### Patch Changes

- Updated dependencies [9afb4a1]
  - @rastrokit/application@1.3.0

## 1.1.3

### Patch Changes

- Updated dependencies [0c03498]
  - @rastrokit/domain@1.0.3
  - @rastrokit/application@1.2.2

## 1.1.2

### Patch Changes

- Updated dependencies [fca1bd6]
  - @rastrokit/application@1.2.1

## 1.1.1

### Patch Changes

- Updated dependencies [82f3d48]
  - @rastrokit/application@1.2.0

## 1.1.0

### Minor Changes

- 00bc018: Standardize DataSource and provider contracts, enforce SemVer minor locking for addons, implement functional HostBridge with Either, and stabilize drafts in UI

### Patch Changes

- Updated dependencies [00bc018]
  - @rastrokit/application@1.1.0
  - @rastrokit/shared@1.1.0
  - @rastrokit/domain@1.0.2

## 1.0.1

### Patch Changes

- @rastrokit/application@1.0.1
- @rastrokit/domain@1.0.1
- @rastrokit/shared@1.0.1
