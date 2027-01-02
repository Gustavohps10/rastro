---
'@rastrokit/domain': minor
'@rastrokit/shared': minor
'@rastrokit/application': minor
'@rastrokit/adapters': minor
'@rastrokit/ui': minor
'@rastrokit/desktop': minor
---

Keep the saved Rastro Plus key when the period has ended or the server is unreachable, and remove it only when the license is revoked, the key is no longer recognized or the device was disconnected. Renew the license in the background while the app is open, retry when the network comes back, renew within a minute after the paid period turns over, keep loaded addons running while the server processes the renewal, reload the Plus addons blocked in between, and show a notice when a renewal removes the key. End Plus access when the server confirms that the period is over, even if the computer clock is behind, and keep that result after a restart. Measure the license period from the moment the server answered, so a computer clock that is behind or ahead no longer interrupts a paid license or extends an ended one. Keep addons running during a manual Sync right after the period ends, and do not let an unstable connection shorten that wait. Unload Plus addons that were loaded between two renewals when the server refuses the license, and end access even if the computer fails to erase a refused key. Reload the Plus addons once a license that could not be read at startup becomes readable. Bring the window forward when an activation link opens the app. Ask for confirmation before an external link activates or replaces a license. Show the saved key, Sync and subscription management for expired licenses, explain why a license is blocked, including a computer date changed after the last renewal, and stop reporting an offline sync as successful. Stop sending the computer name on activation and remove the generic vault channel from the renderer.
