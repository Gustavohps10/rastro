---
"@rastrokit/domain": minor
"@rastrokit/application": minor
"@rastrokit/sdk": minor
"@rastrokit/ui": minor
---

Replace the long `[mc:<UUID>]` comment correlation marker with an 8-character Crockford Base32 short correlation code (`Comment - R7K2M9W4` or standalone `R7K2M9W4`), persist it stably on `LocalTimeEntrySnapshot` / RxDB v2 while keeping the internal UUID as `originalId`, and display it visibly alongside comments in the Rastro UI without incorporating it into editable text.
