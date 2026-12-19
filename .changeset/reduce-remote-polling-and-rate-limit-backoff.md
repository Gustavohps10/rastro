---
"@rastrokit/application": minor
"@rastrokit/desktop": patch
"@rastrokit/ui": patch
---

Reduce remote polling frequency across RxDB sync collections and timeline observer queries while preserving real-time local event tracking, add exponential backoff with coalesced manual force-sync, add a 10-minute observer timeline TTL bypassable via explicit refresh, and abort remaining push batch items on HTTP 429 rate-limit responses.
