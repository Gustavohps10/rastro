---
"@rastrokit/ui": patch
---

Replace hardcoded Tailwind `rounded` and `rounded-full` badge classes with theme-token border radius utilities so sharp themes like Redmine Classic Red render crisp corners without touching theme CSS files, and widen the time-entries actions column to prevent the Accept button from touching the time range input.
