# Server feature preflight

2026-11-23: `class-history.js` stores one row per gym and provider booking and `GET /api/history` resolves only the active gym. A local in-memory module check exited 1 with `FAIL: account-wide cursor history API absent`. The existing normalized store does not retain attendee identity, so multi-seat status must remain conservative.

Team insights: `teams.js` exposes the existing Team projection but no member-insights API; an in-memory module check exited 1 with `FAIL: team member insights API absent`. `team-projection.js` applies per-member recent sharing, pause, enabled-link and viewer-linked-gym checks; mutual comparison must enforce these for both members and their shared gym intersection.

Team pokes: `teams.js` has no poke API or persisted recipient/one-per-day ledger; an in-memory module check exited 1 with `FAIL: team poke API absent`. The account has no stored timezone; the owner-approved first cut uses a server-owned London calendar day with DST and returns the next boundary.

Workout logging: no `server/workout-log.js` exists; an in-memory require check exited 1 with `FAIL: private workout log API absent`. Class history owns provider data and stores no user-entered exercise data. Logs need their own account-owned tables so gym unlink does not erase them.

### Native Home and Teams follow-up

- Home stickers were static; the poke projection lacked the roster's last initial and the sticker CSS restyled the avatar. Chrome showed `D` on the sticker versus `DF` in the Team.
- Choose a class rendered a separate history card and pill action. Chrome confirmed the bespoke row and successful attended-history request before the change.
- Workout landing began with a pill above its content. The old picker had no combobox or facets and no gaps between exercise rows. In a 390 × 844 Chrome viewport, the editor Save button occupied y414–458 inside the scroll area. The standard Teams footer began at y777.
