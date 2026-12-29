---
"@rastrokit/ui": patch
---

Add native "Reconstruir dia" (`day-rebuild`) AI command with dedicated zero-based reconstruction context/prompting and improve command config saving UX:
- Restore `day-rebuild` as a builtin command alongside `day-close` and `daily-summary` (including `Restaurar padrão` support), bypassing prior confirmed entry exclusions and `alreadyMeetsPunchGoal` short-circuits while preventing double-counting in the review table and allowing overlap-safe `@ia` suggestion saves.
- Require real unsaved changes to enable `Salvar alterações` in `AgentActionsConfigDialog`, displaying a loading spinner and disabling modal save controls while persisting.
