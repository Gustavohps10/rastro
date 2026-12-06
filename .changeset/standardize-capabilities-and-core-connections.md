---
"@rastrokit/shared": minor
"@rastrokit/domain": minor
"@rastrokit/application": minor
"@rastrokit/adapters": minor
"@rastrokit/sdk": minor
"@rastrokit/ui": minor
"@rastrokit/desktop": minor
---

Standardize addon capabilities and Core connection listing across all layers:

- Rename the `watcher` capability to `observer` (`AddonCapability`, `VALID_ADDON_CAPABILITIES`, `isObserver`) and keep `@rastrokit/shared/helpers/addonCapabilities.ts` as the single source of truth.
- Replace singular untyped `capability?: string` with plural `capabilities: readonly AddonCapability[]` on `ConnectionProfileDescriptor` (required and validated against manifest capabilities in `AddonLoader`) and `CoreConnection`, while typing query filters as singular `capability?: AddonCapability`.
- Consolidate connection projection and filtering into `ListCoreConnectionsService`, removing duplicated resolution/fallback logic from `CoreHandler`, `AddonCoreCapabilities`, and UI controls.
- Remove dead `addon-generic-capability-panel.tsx` and duplicate `AddonTier` declarations.
