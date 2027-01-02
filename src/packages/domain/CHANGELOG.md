# @rastrokit/domain

## 2.3.0

### Minor Changes

- 3c174fb: Keep the saved Rastro Plus key when the period has ended or the server is unreachable, and remove it only when the license is revoked, the key is no longer recognized or the device was disconnected. Renew the license in the background while the app is open, retry when the network comes back, renew within a minute after the paid period turns over, keep loaded addons running while the server processes the renewal, reload the Plus addons blocked in between, and show a notice when a renewal removes the key. End Plus access when the server confirms that the period is over, even if the computer clock is behind, and keep that result after a restart. Measure the license period from the moment the server answered, so a computer clock that is behind or ahead no longer interrupts a paid license or extends an ended one. Keep addons running during a manual Sync right after the period ends, and do not let an unstable connection shorten that wait. Unload Plus addons that were loaded between two renewals when the server refuses the license, and end access even if the computer fails to erase a refused key. Reload the Plus addons once a license that could not be read at startup becomes readable. Bring the window forward when an activation link opens the app. Ask for confirmation before an external link activates or replaces a license. Show the saved key, Sync and subscription management for expired licenses, explain why a license is blocked, including a computer date changed after the last renewal, and stop reporting an offline sync as successful. Stop sending the computer name on activation and remove the generic vault channel from the renderer.

### Patch Changes

- Updated dependencies [3c174fb]
  - @rastrokit/shared@1.10.0

## 2.2.1

### Patch Changes

- 6f6b74b: Use plain wording in the quality rule presets.

## 2.2.0

### Minor Changes

- d0ede4c: Raise the provider-agnostic `TimeEntry` comment ceiling to 4096 characters, centralize `TimeEntry` DTO/entity translation in `TimeEntryMapper` (`toEntity`/`toDto`), remove unused empty `ITimeEntryRepository`/`ITaskRepository` interfaces, and enforce via ESLint that `Entity.hydrate()` is restricted strictly to mappers and repositories.
- b5019a7: Add local-first Quality Gate pre-push linter, dynamic metadata selectors, and agnostic regex rule support:
  - Pure deterministic domain engine (`@rastrokit/domain/src/quality-gate`) with 15 configurable compliance/hygiene rules, wildcard & metadata exemptions, `/regex/flags` + `custom_regex` patterns guarded by static anti-ReDoS validation (`isSafeUserRegexPattern`), 1-click Quick-Fixes (rounding, sanitization, block splitting, task reference prefixing), content-fingerprinted override receipts, and built-in rule templates.
  - Local RxDB persistence (`qualityGatePolicies`, `qualityGateOverrides`) with workspace and per-DataSource inheritance resolution, automatic peer re-queueing, and non-destructive Push Gate integration in `TimeEntriesReplication` retaining blocked entries locally without network retries or data loss.
  - Redesigned 2-column Workspace Settings `Quality Gate` tab with built-in and user custom templates, draft-guard dialogs, dynamic `MetadataMultiSelect` / `MetadataSingleSelect` / `TagListInput` controls, JSON editor & `.json` import/export, and an interactive real-time rule simulator with `Retestar` & date selection.
  - Dedicated Time Entries `QG` column separated from `Sync`, inline compliance popovers with 1-click Quick-Fixes and justified overrides, day header summary with batch auto-fix, and shift-left rule injection + validation in the AI Day-Close modal.
- a7102bb: Replace the long `[mc:<UUID>]` comment correlation marker with an 8-character Crockford Base32 short correlation code (`Comment - R7K2M9W4` or standalone `R7K2M9W4`), persist it stably on `LocalTimeEntrySnapshot` / RxDB v2 while keeping the internal UUID as `originalId`, and display it visibly alongside comments in the Rastro UI without incorporating it into editable text.

### Patch Changes

- 29461bf: Overhaul Quality Gate evaluation, AI policy summary, multi-view integration (list, calendar, timesheet), and settings simulator; fix Day Close overlapping container carving, cross-break clamping, and mid-batch overlap race on save.

## 2.1.2

### Patch Changes

- 1c67c10: Harden sync diagnostics, workspace eviction guards, observer snapshots, multi-instance connection UI, and list/analytics UI performance.

## 2.1.1

### Patch Changes

- a9a661c: Open new workspaces directly in time entries from a single creation form. Restore the last selected workspace when launching the desktop app and offer an optional walkthrough to the addon catalog.
- Updated dependencies [b2560fd]
  - @rastrokit/shared@1.9.0

## 2.1.0

### Minor Changes

- e8450fb: Standardize addon capabilities and Core connection listing across all layers:

  - Rename the `watcher` capability to `observer` (`AddonCapability`, `VALID_ADDON_CAPABILITIES`, `isObserver`) and keep `@rastrokit/shared/helpers/addonCapabilities.ts` as the single source of truth.
  - Replace singular untyped `capability?: string` with plural `capabilities: readonly AddonCapability[]` on `ConnectionProfileDescriptor` (required and validated against manifest capabilities in `AddonLoader`) and `CoreConnection`, while typing query filters as singular `capability?: AddonCapability`.
  - Consolidate connection projection and filtering into `ListCoreConnectionsService`, removing duplicated resolution/fallback logic from `CoreHandler`, `AddonCoreCapabilities`, and UI controls.
  - Remove dead `addon-generic-capability-panel.tsx` and duplicate `AddonTier` declarations.

### Patch Changes

- Updated dependencies [e8450fb]
  - @rastrokit/shared@1.8.0

## 2.0.3

### Patch Changes

- 81e59c5: Unifica o protocolo do desktop empacotado em `rastro:` para OAuth, ativação e avatares. O retorno de OAuth em desenvolvimento usa `electron:`. Os endereços HTTPS cadastrados nos provedores continuam iguais.

  Restaura a entrega do retorno OAuth à instância do desktop em desenvolvimento no Windows. Usa um UUID como `state` padrão e remove referências a integrações específicas das configurações do core.

- 6daa2e5: Adota a marca Rastro no aplicativo, no instalador e no atualizador. Atualiza as imagens, os ícones e os textos do produto. Preserva os nomes dos pacotes, os domínios e os identificadores usados por integrações existentes.

## 2.0.2

### Patch Changes

- Updated dependencies [b744b04]
- Updated dependencies [6485090]
- Updated dependencies [9463fa9]
  - @rastrokit/shared@1.7.0

## 2.0.1

### Patch Changes

- db0d670: Adiciona contratos agnósticos do SDK para observadores configuráveis, formulários dinâmicos, seleção de tarefas, consulta do membro atual e armazenamento isolado de addons.

  Permite revisar sugestões de apontamento com identificação da origem e confirmação de sobreposição de horários. Inclui documentação e fixtures neutras de integração.

  Registra falhas de abertura dos bancos de workspace no diagnóstico e reutiliza o alerta da barra superior, preservando o canvas transparente dos widgets e os dados locais existentes.

- 358dd86: Ajusta tolerância de relógio (clock skew leeway) na validação de tokens offline e sincroniza o cache do React Query em mutações de licença.
- Updated dependencies [2561ab1]
- Updated dependencies [9746084]
  - @rastrokit/shared@1.6.0

## 2.0.0

### Major Changes

- a0bd5ef: Make authentication an explicit `auth` capability, independent of data providers. All addons register connection profiles and authenticators through `contributions.connections`, whose registration methods return `Either` and reject missing capabilities, invalid profiles and unsupported methods.

  Remove connection profiles from `IDataSource` and `IDataSourceResolver`, the datasource fallback and the separately injected OAuth authenticator. OAuth resolves the authenticator declared for the requested connection profile and authorization role instead of choosing another registered authenticator.

  Remove `method: 'none'`, anonymous authentication results and `Workspace.connectNone`. Addons without authentication omit `auth` and use addon or workspace settings. Authenticated connection results always include identity; the core retains credential storage, OAuth attempts, renewal and lifecycle coordination.

  Show authentication settings only for addons declaring `auth`, update the development addon and document the SDK 0.11 contract in English and Portuguese. Distribute updated authenticated addons only after publishing the compatible SDK and desktop; update their npm dependency and lockfile before release.

  Allow unreleased SDK testing in an unpackaged desktop only when the addon and its SDK dependency are development links pointing to the host's local SDK. Preserve production API version checks and surface connection profile loading errors in the settings screen.

### Patch Changes

- Updated dependencies [a0bd5ef]
  - @rastrokit/shared@1.5.0

## 1.1.0

### Minor Changes

- 24d3de8: Arquitetura de conexões e capacidades dos addons: perfis de conexão com cardinalidade (`single`/`multi`) validada no domínio e na persistência, fábrica de HTTP por conexão, ciclo de vida de conexão com credenciais em cofre (distinguindo ausência, indisponibilidade e payload inválido), tentativas OAuth controladas pelo host com refresh compartilhado por autorização, configurações e segredos de addons separados por escopo, persistência de workspaces em SQLite e UI de conexões agrupada por workspace.

  Contratos públicos do SDK foram reorganizados (autenticação promovida a capacidade, `IHttpClientFactory`, perfis de conexão); `IAuthenticationStrategy` e os use cases antigos de conectar/vincular foram removidos sem camada de compatibilidade.

### Patch Changes

- Updated dependencies [6d14757]
- Updated dependencies [24d3de8]
  - @rastrokit/shared@1.4.0

## 1.0.6

### Patch Changes

- 46475ba: Adiciona ecossistema Rastro Plus fim a fim: suporte ao tier `plus`, hash `sha256`, `size` e assinatura Ed25519 de pacotes `.tladdon` no `@rastrokit/sdk`, verificação offline/online de licença (`lic-2026-01`) e pacotes assinados (`cat-2026-01`), download autenticado no Cloudflare R2 com validação SHA-256, deep link `rastro://activate?key=...` no Electron e interface de ativação e badges Plus na loja e página de addons.
- Updated dependencies [46475ba]
  - @rastrokit/shared@1.3.1

## 1.0.5

### Patch Changes

- Updated dependencies [f44420a]
  - @rastrokit/shared@1.3.0

## 1.0.4

### Patch Changes

- Updated dependencies [df0ddc8]
- Updated dependencies [df0ddc8]
  - @rastrokit/shared@1.2.0

## 1.0.3

### Patch Changes

- 0c03498: Adicionar suporte a comments nulos e fuso horário noturno na entidade TimeEntry e suíte E2E automatizada de sincronização e cenários caóticos com DataSource Fake

## 1.0.2

### Patch Changes

- Updated dependencies [00bc018]
  - @rastrokit/shared@1.1.0

## 1.0.1

### Patch Changes

- @rastrokit/shared@1.0.1
