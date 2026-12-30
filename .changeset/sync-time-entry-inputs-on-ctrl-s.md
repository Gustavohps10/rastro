---
"@rastrokit/ui": patch
---

Sync valid time-entry start, end, and duration values live while editing and flush active inputs synchronously on `Ctrl/Cmd+S` so saving immediately after editing from `00:00:00` no longer fails with a zero-duration error.
