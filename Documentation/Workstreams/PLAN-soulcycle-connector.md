# SoulCycle connector — plan

**Started:** 20 December 2026. **Campaign:** [gym expansion](PLAN-gym-expansion.md), row C (SoulCycle feasibility and dedicated provider). **Playbook:** [C9 gym onboarding](C9-gym-onboarding.md). **Evidence:** [SoulCycle platform reference](../Services/soulcycle.md), fixtures in `server/fixtures/soulcycle/`.

## Scope

SoulCycle London (studio 1103 "Soho London", region 26) as gym `soulcycle-london`, behind a new platform adapter `server/providers/soulcycle.js` (`provider: 'soulcycle'`). SoulCycle runs a proprietary PHP site with no JSON class API, so the adapter speaks HTML + form posts. Nothing above `providers/` learns that SoulCycle exists (invariant 1).

Off by default everywhere: `SOULCYCLE_ENABLED=true` turns it on. First target: experiment only.

## Design

| Concern | Decision | Source |
|---|---|---|
| Transport | Node `fetch`, manual cookie jar, desktop Chrome UA, `Origin`/`Referer` from tenant config `headers`. HTML parsed with `cheerio`. Sequential, no retries inside the adapter. | soulcycle.md §1 |
| Session | `login`: `GET /signin/` for the single-use CSRF, then `POST /login/` (200 JSON success, 401 JSON failure). Persist cookies `sid` (30 d), `SOULSESSION`, `user` in `session.meta`; `accessToken` = `sid`. `refreshSession` replays `sid` alone; if that redirects to `/signin/`, re-login with stored credentials. Never call `/logout/`. | §2 |
| Region guard | All configured reads use `allowedStudioIds: ['1103']`. A logged-in GET for another region's studio silently changes the member's account region, so the adapter never requests a studio id outside config, and timetable pages are fetched **without** cookies (they are public). If `rider.region` is not the tenant's `regionId` (26), login succeeds but the profile carries a clear warning and writes fail closed with a readable error. | §3 |
| Timetable | Week pages `/find-a-class/studio/1103/<monday>/`, one page per Monday-based week in the requested range. `div.session` → `NormalizedEvent`: id `data-class-id`, start from naive `data-class-time` in `Europe/London` (Luxon), name `data-class-type`, discipline `Ride`, instructor id/name, `durationMin` = tenant `defaultClassMinutes` (45), states `open` / `full` / `expired` / `supersoul`. `layoutFormat: 'pick-a-spot'`. | §4 |
| Release | Rule: 12:00 local on the Monday on or before the class date, minus 7 days when the class is itself on a Monday. Express it as gym policy in `gyms.config.js` (`bookingWindow`), computed server-side into `releaseAt` (invariant 4). Reuse `providers/booking-window.js` `rolling-weekly` if its semantics fit (test both a Tuesday and a Monday class); otherwise implement `releaseAtFor` in the adapter. Test against the 20 Dec 2026 observation: classes through Mon 21 Dec open, Tue 22 Dec onward not. | §5 |
| Seat map | `select-bike/<id>/?new=1` (login) → slots from `div.seat` (`data-id`, `data-value`, `data-x`, `data-y`); instructor cell → layout object. Status from public `poll-availability`. 302 to the studio page = not open yet (slots still from a cached room layout, all unavailable). | §6 |
| Writes | Nonces from `window.soulcycle.noncePool` on a fresh logged-in page GET, one per write. `bookSlot` → `reserve-bike`; map codes (`taken`, `insufficientseries*`, `emergencycontactrequired`, `noseat`, `insertfailure`) to readable errors. `cancelBooking` → `unreserve-class`. `missed-class` (penalty cancel) is never called. `getCancelPenalty` → `none` before 17:00 local the day before, otherwise `credit` with the deadline text. No atomic swap. | §7, §9 |
| Account reads | Profile, credits (`rider_series`, unknown → `null`), reserved classes, waitlists, history from `/profile/…` pages; attended total from the profile header. Populated row DOM is unseen: parse defensively, per the JS-derived attributes, and surface a parse failure as an error, not an empty list. | §8 |
| Mock | `devMock: { email: 'dev@soulcycle.mock' }`; mock serves the sanitised fixtures (mirror live envelopes, invariant 5) with a stateful book/cancel/waitlist. | AGENTS.md |
| Presentation | Yellow `#FEE000` on near-black; wordmark from the vector header SVG, square mark from the vector footer wheel in `Documentation/Services/gym-expansion-assets-2026-11-17/`. Labels `{ class: 'ride', spot: 'bike' }` like Psycle's ride rooms. `calendarScopedUids: true`. | §10 |

## Capabilities at launch

`metered: true`, `creditPurchase: false`, `atomicSwap: false`, `cancelRebookUpgrade: false`, `autoUpgrade: false`, `bookmarks: false`, `attendanceTotals: true` (profile header), `nativeWaitlist: true` (join; leave is Unproven), `bookingWindow: 'rolling-weekly'`, `maxSpotsPerClass: 1`, `guestBooking: false`, `bookingEntitlement: false`, `spotMaps: true`.

## Open live gaps (owner tests on experiment with a real account)

1. Successful reserve, reservation id and populated reserved/history rows (test account blocked by the emergency-contact gate and has 0 credits).
2. Waitlist join/leave and the live `full` state.
3. The Monday 12:00 release flip and BST.

## Acceptance

Targeted adapter + mock suites, `test-gym-isolation.js`, `test-no-gym-privilege.js`, full `npm test`, `npm run build:client`, mock browser smoke with the SoulCycle mock linked, then deploy to experiment with `SOULCYCLE_ENABLED=true` and a public read check on the deployed instance.

## Implementation — 20 Dec 2026

**Shipped (branch `feat/soulcycle`, nothing deployed, nothing sent to the live site):**

- `server/providers/soulcycle.js` (adapter, `provider: 'soulcycle'`) and `soulcycle-html.js` (cheerio parsers). Every contract method in the design table; `swapSpots` returns a clean "unsupported" result. Tenant facts (base URL, `regionId`, `allowedStudioIds`, zone, class length, headers, cancel policy, booking window) come from the `soulcycle-london` entry in `gyms.config.js`, off unless `SOULCYCLE_ENABLED=true` (set in `docker-compose.experiment.yml` only).
- Region guard as planned: timetable pages fetched without cookies, only configured studio ids, writes preflight the account and fail closed unless `rider.region === regionId` (`REGION_MISMATCH`). Login on a wrong-region account succeeds with `profile.raw.warning`.
- Release: reuses `booking-window.js` `rolling-weekly` with `baseOffsetDays: 7` (Tuesday class → Monday of its week, Monday class → Monday before, flip at 12:00 London incl. BST). `releaseAtFor` ignores any per-member offset the scheduler passes (it is Psycle-tier data) and `releaseAt` is stamped in `fetchTimetable`, so the profile fetch in `stampReleaseAt` is never needed.
- Writes use one nonce read from a fresh full account page per write; a stale-nonce 403 (live-observed) is retried once. Codes mapped: `taken`/`noseat` → `SPOT_UNAVAILABLE`; `insufficientseries*`/`emergencycontactrequired` → `NOT_ELIGIBLE` with a readable message; 429 → `PROVIDER_RATE_LIMITED`. `/logout/` and `/profile/missed-class/` are never called. Cancel is refused locally (`CANCEL_WINDOW_CLOSED`) after 17:00 the day before.
- `server/mock-soulcycle.js`: a stateful site simulator (cookies, single-use login CSRF, nonces, week pages, bike map, availability, reserve/waitlist/unreserve). The adapter's mock mode runs the real code path against it. Assets: `soulcycle-wordmark.svg` (white), `soulcycle-mark.svg` (yellow wheel, zero-origin 174 square viewBox; also used as `compact`).
- Suites: `test-soulcycle-{parse,release,site,mock,registry}.js`.

**Still unverified live** (mock/synthetic only): successful reserve body and reservation id (adapter looks the new row up on the reserved page when the body has no id); populated reserved/waitlist/history row DOM (parsers throw rather than return an empty list on unrecognised markup); `insufficientseries` live shape; waitlist join/leave and the live `full` state (leave assumes `unreserve-class`); `non-empty rider_series.series[]` and `has_unlimited` credit shapes (credits collapse to `usable_credits`); the Monday 12:00 flip and BST; whether `unreserve-class` is accepted after 17:00 (adapter never tries); `/instructors/` region filtering with only a region cookie (photos are best-effort); history status is `unconfirmed` because the "classes taken" rows are unverified.

**Deviations from the plan:** cancellation policy and `discipline` live in gym config (`cancelPolicy`, `discipline`); `compact` logo is the wheel mark, not the SOUL crop (too wide for compact chips); history rows are `unconfirmed`, not `attended`; the adapter exposes `request()` only as a shim for the scheduler's waitlist path.

## Experiment deploy — 20 Dec 2026

Deployed to experiment (`55598cd`); see [CURRENT.md](../Operations/CURRENT.md). The live London week page renders a day with no classes as `div.session.no-sessions` with no id or time; the parser now skips it (fixture `timetable-week-empty-day.live.html.txt`). The test account now has a dummy emergency contact (a US fictional 555-01xx number; the UK Ofcom drama range was rejected as invalid), so the `insufficientseries` rejection can be captured after the Monday 21 Dec 12:00 release. Owner live testing on experiment with a real account covers open gaps 1-3 above.
