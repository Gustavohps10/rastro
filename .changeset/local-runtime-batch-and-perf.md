---
"@rastrokit/application": minor
"@rastrokit/ui": patch
---

Add native batch command support (`action: 'batch'`) to LocalRuntime and LocalPersistence with single-transaction IndexedDB receipts and RxDB `bulkUpsert`/`bulkRemove`, eliminate 1-by-1 write loops across UI and stores, and add per-day Quality Gate memoization to prevent cross-day re-renders during row edits.
