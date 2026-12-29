---
"@rastrokit/ui": minor
"@rastrokit/desktop": patch
---

Improve AI Day-Close deterministic preprocessing, clarification question parsing, and taskless pending suggestions:
- Remove arbitrary Zod character/array `.max(...)` limits in `day-close-command.ts` so valid structured CLI clarification questions and long reasoning never fall back to plain markdown.
- Promote duration-measured addon calls (such as Discord voice calls) to `blocks` with actual timestamps instead of zero-duration point `events`, while keeping point events (`GitLab`, `Redmine`, `Antigravity` transcripts) intact.
- Enrich AI Day-Close context with deterministic punch-window flags (`withinPunchWindow`, `outsidePunchBlocksCount`, `outsidePunchMinutes`), task evidence summaries (`hasExplicitEventToday`, `observedMinutesInBlocks`), and recurring closed-task metadata (`isRecurringInHistory`, `blockedByQualityGate`, `possibleSuccessorRefs`).
- Support `taskKey: null` proposals end-to-end across `day-close-command`, `day-close`, `DayRebuildEditableTable`, and `saveDraftSuggestions` so users can preserve support/ritual entries as pending taskless suggestions (`Selecione uma tarefa (pendente)`) when no replacement issue exists yet.
- Add deterministic post-validation summary (`evaluateDayClosePostValidation`) surfacing punch goal balance divergence (> 5 min) and blocking direct push confirmation while selected rows lack a task.
