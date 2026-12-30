---
"@rastrokit/domain": minor
"@rastrokit/application": minor
---

Raise the provider-agnostic `TimeEntry` comment ceiling to 4096 characters, centralize `TimeEntry` DTO/entity translation in `TimeEntryMapper` (`toEntity`/`toDto`), remove unused empty `ITimeEntryRepository`/`ITaskRepository` interfaces, and enforce via ESLint that `Entity.hydrate()` is restricted strictly to mappers and repositories.
