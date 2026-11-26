# Server feature preflight

2026-11-23: `class-history.js` stores one row per gym and provider booking and `GET /api/history` resolves only the active gym. A local in-memory module check exited 1 with `FAIL: account-wide cursor history API absent`. The existing normalized store does not retain attendee identity, so multi-seat status must remain conservative.

Team insights: `teams.js` exposes the existing Team projection but no member-insights API; an in-memory module check exited 1 with `FAIL: team member insights API absent`. `team-projection.js` applies per-member recent sharing, pause, enabled-link and viewer-linked-gym checks; mutual comparison must enforce these for both members and their shared gym intersection.

Team pokes: `teams.js` has no poke API or persisted recipient/one-per-day ledger; an in-memory module check exited 1 with `FAIL: team poke API absent`. The account has no stored timezone; the owner-approved first cut uses a server-owned London calendar day with DST and returns the next boundary.

Workout logging: no `server/workout-log.js` exists; an in-memory require check exited 1 with `FAIL: private workout log API absent`. Class history owns provider data and stores no user-entered exercise data. Logs need their own account-owned tables so gym unlink does not erase them.

### Native Home and Teams follow-up

- Home stickers were static; the poke projection lacked the roster's last initial and the sticker CSS restyled the avatar. Chrome showed `D` on the sticker versus `DF` in the Team.
- Choose a class rendered a separate history card and pill action. Chrome confirmed the bespoke row and successful attended-history request before the change.
- Workout landing began with a pill above its content. The old picker had no combobox or facets and no gaps between exercise rows. In a 390 × 844 Chrome viewport, the editor Save button occupied y414–458 inside the scroll area. The standard Teams footer began at y777.

2026-11-24 follow-up server preflight: isolated in-memory checks exited 1 for each unmet contract: `NO_POKE_RECIPIENTS` for a solo Team; suggestion source metadata absent; private exercise stats API absent. The existing workout suggestion returns only exercise hints, and the normalized history store has no exercise statistics endpoint. Provider focus classification must be explicit and confirmed-attendance-only.

Known guest preflight: an isolated `attendeeKind: 'guest'` attended reservation was incorrectly included in the core/glutes count (expected 2, got 3; exit 1), because existing history drops attendee identity. MarianaTek already uses `is_booked_for_me`/`guest_email` for upcoming bookings; the history path did not retain those indicators. Legacy unknown singleton check-ins remain provider-confirmed but have an attribution limitation until resync.

2026-11-26 Home and workout stats polish: actual Chrome on the synthetic Barry’s and JAB fixture reproduced the Home Class history pill (1 px border versus 0 px for Your stats), text-only gym headings, provider prefixes in focus titles, and no tap chevron. The same browser verified matching Home text links, full-width native wordmark plates, trimmed accessible focus titles, visible chevrons, and the Class history and focus destinations. At 320, 390, and 1280 px the scroll width matched the viewport content width. Local evidence: `/tmp/dibs-polish-before.jsonl` and `/tmp/dibs-polish-after.jsonl`.
