---
"@rastrokit/domain": minor
"@rastrokit/application": minor
"@rastrokit/ui": minor
"@rastrokit/desktop": patch
---

Add local-first Quality Gate pre-push linter, dynamic metadata selectors, and agnostic regex rule support:
- Pure deterministic domain engine (`@rastrokit/domain/src/quality-gate`) with 15 configurable compliance/hygiene rules, wildcard & metadata exemptions, `/regex/flags` + `custom_regex` patterns guarded by static anti-ReDoS validation (`isSafeUserRegexPattern`), 1-click Quick-Fixes (rounding, sanitization, block splitting, task reference prefixing), content-fingerprinted override receipts, and built-in rule templates.
- Local RxDB persistence (`qualityGatePolicies`, `qualityGateOverrides`) with workspace and per-DataSource inheritance resolution, automatic peer re-queueing, and non-destructive Push Gate integration in `TimeEntriesReplication` retaining blocked entries locally without network retries or data loss.
- Redesigned 2-column Workspace Settings `Quality Gate` tab with built-in and user custom templates, draft-guard dialogs, dynamic `MetadataMultiSelect` / `MetadataSingleSelect` / `TagListInput` controls, JSON editor & `.json` import/export, and an interactive real-time rule simulator with `Retestar` & date selection.
- Dedicated Time Entries `QG` column separated from `Sync`, inline compliance popovers with 1-click Quick-Fixes and justified overrides, day header summary with batch auto-fix, and shift-left rule injection + validation in the AI Day-Close modal.
