---
"@rastrokit/ui": patch
"@rastrokit/desktop": patch
---

Unify global page spacing and sidebar navigation order, redesign the Kanban board (dotted canvas, contained horizontal scroll, provider-agnostic cards with provider logo, and N+1 query removal), refactor the Backlog table (`#sourceId` with provider logo, neutral badges, fluid layout on sidebar collapse, and fixed initial sort), add a single Portal `TaskDetailDialog` with journals, and rewrite `TaskLookup` with dynamic-height virtual scrolling and a docked right-side multi-select filter sidebar isolated per connection.
