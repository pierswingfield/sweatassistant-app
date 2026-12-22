# Backlog

This is the single home for deferred, low-priority, research-first, and user-dependent work. Items here are not active commitments. Stable IDs remain unchanged so historical notes and code references stay traceable.

## Product, accounts, and automation

- **C5-2 — Auto-Book Favourites.** Build queue rules from gym-neutral favourites. Low priority (P3); unblocked by F-12. Detail: [archived C5 plan](../Archive/2026-10-08/C5-auto-book.md).
- **C6-1 — Emailed password reset.** Implemented, pending live verification (browser run plus a real Resend send): 30-minute single-use hashed link, uniform `forgot` answer, per-IP and per-account limits, reset signs in, revokes all sessions, wipes stored gym logins (re-link each gym), marks email verified, and a "password changed" notice also goes out on self-service change and admin reset. Spec in AGENTS.md (Account recovery). **C6-2 — Change account email.** Implemented, pending live verification (browser run plus a real Resend send): re-auth with the current Dibs password, 30-minute single-use hashed link to the new address, masked notices to the old one, taken addresses indistinguishable from free ones, confirm revokes other sessions and signs the confirming browser in. Spec in AGENTS.md (Account email, step 3). Detail: [archived C6 plan](../Archive/2026-10-08/C6-accounts-auth.md).
- **F-1 — In-app 3-D Secure checkout.** Confirm payment in app with Stripe.js; depends on the v2 cart and live payment evidence.
- **F-3 — Social class sharing.** Weekly schedule export is done; handles, friend graph, “who's going”, and iCal enrichment remain. The friend-graph and “who's going” parts are now planned as [Teams](PLAN-teams.md).
- **T-6 — Teams later items.** Backlogged by the owner on 2026-11-06; none built. Plan: [Teams](PLAN-teams.md) §8 (T-6 row) and §5.3, §5.5.
  - **T-6a — Team profile photos.** Optional uploaded avatar in place of initials; needs storage and size limits, EXIF/GPS stripping, server-side re-encoding and a report path ([§5.5](PLAN-teams.md#55-identity-and-avatars)).
  - **T-6b — Book next to.** Highlight a teammate's seat in the spot picker for a class you are booking. Settled to follow the same-class rule (D13 (ii)): only for a class you are booked into, waitlisted for or queued for, and only when that teammate shares spots ([§8.1](PLAN-teams.md#81-t-4-proposal-for-the-owner-friendly-competition-and-spot-numbers-not-built)).
  - **T-6c — Moments.** Team-visible milestones such as "Sam's 100th class", a first class together and new members joining ([§5.3](PLAN-teams.md#53-team-dashboard) item 7).
  - **T-6d — Per-Team nicknames.** An optional name a member uses in one Team only, in place of first name plus last initial ([§5.5](PLAN-teams.md#55-identity-and-avatars)).
- **F-4 — MCP server** for timetable queries and booking actions. [Current work plan](PLAN-mcp-server.md): RC3 standing-read staging is implemented and paused on branch `mcp_tooling` (`App-mcp_tooling`, tag `mcp-rc.3`), pending rebase onto `master`, guarded write-activation decision, and production rollout.
- **F-5 — MarianaTek credit-purchase research:** cart authentication and payment-option shapes.
- **F-8 — MarianaTek profile explorer.** Expose useful normalized account details for diagnosis.
- **F-9 — Gemini booking/checking assistant,** with explicit user confirmation and safety gates.
- **F-13 — Weekly bookings calendar** across linked gyms.
- **F-16 — Admin gym onboarding/editor** after auditing which per-gym settings are safe to manage.

## Admin, operations, and tenant expansion

- **C7-5 — Per-user AES keys.** Deprioritized; current design is acceptable unless isolation requirements change.
- **C7-3 optional logging cleanup.** The audit log, JSON logger, and `/metrics` are complete; migrating the remaining free-text `console.*` calls was left as later cleanup (122 remained in the 2026-10-06 snapshot).
- **C7-6 — SQLite to Postgres.** Not needed at current scale.
- **C7-7 — Proactive occupancy-warming poller.** Re-evaluate only if the five-minute occupancy staleness becomes a user problem.
- **C7-9 — Optional legacy Psycle-named infrastructure cleanup.** Access apps were deliberately left unchanged; revisit only if needed.
- **C8-2 — Feature-usage analytics engine.** Privacy-preserving product analytics and admin view.
- **C8-3 — Live cross-gym class/attendance view** with filters and spot-map context.
- **C8-4 — Cross-gym user-usage intelligence** (habits, credits, Auto-Book/Upgrade outcomes, relogin health).
- **C8-5 — Per-gym fleet analytics** (demand, provider latency, rate limits).
- **C8-6 — Operational diagnostics/release view** (release monitor, push tester, guarded actions).
- **C8-7 — Batch operations and pre-flight fleet sweeps.** Details for C8-2..7: [archived C8 design](../Archive/2026-10-08/C8-admin-panel-and-insights.md).
- **F-7 — Gym presentation/onboarding contract follow-ups:** F-7-o1 mock a display alias; F-7-o2 missing-release queue row; F-7-o3 third-gym end-to-end fixture; F-7-o4 wordmark upload; F-7-o5 document that connection test does not verify login. See [archived F feature plan](../Archive/2026-10-08/F-future-features.md).

## UX and design-system maintenance

- **U2-4 — Shared empty-state renderer.** Low-priority maintenance to reduce duplicate markup; not a current UX issue. See [archived U2 plan](../Archive/2026-10-08/U2-components-accessibility.md).
- **U3-1..U3-6 — CSS/design-system cleanup:** re-check neutral naming, reduce `!important`, use type tokens, move inline styles to classes, consolidate card typography, and finish the gym-neutral copy/key audit. The historical dead-rule cleanup is done; old counts and rename assumptions require fresh verification. The proposed app-restyling plan (deleted in the design refresh; see git history) coordinates the current audit, selective serif hierarchy and component migration. See CSS debt audit (deleted in the design refresh; see git history) and [archived U3 plan](../Archive/2026-10-08/U3-css-design-debt.md) for history.
