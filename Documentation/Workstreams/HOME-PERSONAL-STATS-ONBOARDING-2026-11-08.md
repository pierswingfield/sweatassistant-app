# Personal statistics and final onboarding refinements

Data brief, 2026-11-08, trimmed in the design refresh (S28): the visual and copy brief was deleted (the rules live in [DESIGN.md](../DESIGN.md)); the data semantics, history procedure and aggregate contract remain. This pass changes documentation only: no app implementation, commit, push, deployment, host access or infrastructure change is authorized. Preserve all existing untracked character art and QA images. Do not merge into master. Deployment needs a new, explicit instruction for the chosen environment.

Evidence: [baseline receipt](../QA/browser-runs/personal-stats-design-2026-11-08/README.md). Source HEAD was `58c9872`; current operations identifies production app release `4e92430`, which was not reverified on a host in this pass. Local browser observations are not production-health evidence.

## Personal activity widget

Upgrade the existing `Your activity` widget rather than adding a duplicate. Current `home.js:121–271` renders official provider attendance totals; those provider APIs/data remain available for gym settings. The new habit charts use private normalized booking history and must not be labeled official attendance. Do not change or delete stored history, provider totals or settings.

Reuse the Team stats card surface, spacing, horizontal scroll behavior and accessibility patterns, but not Team goal logic, daily streak logic, member projections or sharing-limited data. Personal activity answers “what does my training habit look like?” It has no goal setting, no `classes this week` counter, no week-over-week comparison and no duplicate trending-instructors panel.

Data semantics:

- One class is a distinct `(gymId, eventId)`; fall back to `(gymId, bookingId)` for missing/empty event IDs. Guest/multi-seat booking rows do not multiply a class. IDs from different gyms never collide. Accept only `attended` and `unconfirmed`; exclude cancelled, late-cancelled, no-show, class-cancelled, waitlist and future classes. Where duration is known, exclude a class whose end is still in the future. An unknown duration must not be invented or described as proof of completion; the record remains a past booking according to the provider history contract.
- Labels say **past classes/bookings**, not verified attendance or calories. CodexFit past bookings lack individual attendance signals; official milestone totals differ. The status note must remain understandable without exposing raw provider diagnostics.
- Calendar weeks run Monday–Sunday. A week counts when it contains at least one eligible past class. If the current week is still empty, count the consecutive run ending last week; the unfinished current week does not break a streak. Once a full week has been missed, the current streak is zero. A class in the current week extends the previous consecutive run. No daily streak and no arbitrary 30-day streak cap.
- Fix the account/viewer's valid IANA zone for week boundaries and the 30-day line (today plus the preceding 29 calendar days), using existing zone helpers and calendar arithmetic across DST. Bucket each event instant into that analysis zone for those longitudinal measures. Day/hour habit charts use each class's own normalized gym zone and say `Class-local times`. This deliberate distinction keeps a cross-gym weekly timeline coherent while comparing morning/evening habits as experienced at each studio. Do not hardcode London; validate a zone input and use a documented UTC fallback if none is available.
- The line has exactly 30 zero-filled daily buckets, a zero-baseline integer axis, straight segments and restrained area fill. No spline smoothing that invents peaks; no cumulative total masquerading as daily volume. Pointer/focus can reveal date and count; supply a text summary/table alternative. Bars include labels/counts, gym mix adds percent, and color is never the only key.
- No data is a friendly real empty state after successful completed imports. Initial importing, failed gym fetch, partial successful coverage, disabled stored-only gym and stale cached data are distinct. Preserve successful gyms on failure and provide retry without clearing the widget. Do not present missing histories as zero classes or a definitive zero streak. For partial coverage, describe streak as `at least N weeks from available history` where useful, and make incompleteness clear. Successful zero history has a true zero state.

## Verified history procedure and implementation seam

The owning source is `server/class-history.js`:

- `syncUserGym` pulls normalized rows with the **row's gym session**, then transactionally upserts SQLite `class_history`, unique by user/gym/provider booking ID. Only normalized fields persist, not `.raw`; per-gym sync metadata records success time, attempt, error and row count. Concurrent calls for the same user/gym share one in-flight operation. A 401 attempts the existing gym-specific auto-relogin. Failure preserves stored rows and the last successful sync time.
- `POST /api/my-gyms/link` starts history sync after linking or reauthenticating (`routes-normalized.js:326`). The first `/api/history` access awaits a full backfill when there is no successful sync. A later stale access serves stored history and refreshes in the background. Login by itself does not force a fresh full backfill.
- The poller scans missing or stale enabled links at `25 */6 * * *` (`poller.js:1375`); the stale threshold is six hours. Incremental refresh rereads from last successful sync minus **14 days**, allowing recent outcomes to settle. This is distinct from the upcoming booking-cache sync, which ticks every 15 minutes. Suspended links, disabled gyms and provider backoff constrain background fetches.
- Psycle uses CodexFit v2 `/bookings?filter[type]=past&page[size]=100&page[number]=P`, following `meta.last_page`. Existing captured evidence in code shows history predating Dibs, but the adapter has a 60-page guard. It filters incremental dates locally; it still walks provider pages. Rows are `unconfirmed` unless cancelled. No provider-verified attendance can be inferred from an individual uncancelled CodexFit past booking.
- JAB, Homerun, Barry's and Aarmy share MarianaTek's implementation: `/me/reservations?is_upcoming=false&page_size=100`, following `links.next`, with `min_start_date` on incremental pulls and the same 60-page guard. It applies the configured class scope, excludes waitlist/nonbooking rows, and normalizes check-in, pending, cancellation and no-show outcomes. This verifies code coverage, **not live account history completeness for all four gyms**.
- There is no periodic age-based history purge in this module. Normal unlink deletes that user's rows and sync metadata for that gym (`db.js:2550`); account deletion removes its live data. Disabled links retain stored history without outbound fetches. A lapsed session or failed refresh does not erase history. Backups are a separate concern. Provider limits, omitted rows, missing normalized dates/statuses and the 60-page guards mean “everything the provider returned within our safety limit,” not a guaranteed complete lifetime attendance record.
- `/api/history` currently defaults to 365 days, clamps to 3,650 days and at most **1,000 returned rows**, while its `summary` counts stored rows over all time. Team recent history is additionally sharing-limited and 30 days. Neither endpoint/list is a sound source for a complete personal weekly streak.

Small implementation seam:

- Add a private authenticated account-level aggregate endpoint, e.g. `GET /api/personal-stats?zone=<validated IANA zone>`, using existing read limiting. It resolves linked gyms from the authenticated user, never from a caller-supplied user ID or arbitrary gym IDs. Add the DB read/aggregation entry point in **class-history.js**, which remains the only reader/writer of its tables; a pure aggregation helper can accept normalized rows if useful. Do not put raw class_history SQL in a new stats module or a client-facing route.
- Aggregate all stored eligible history for the weekly streak, then bounded chart windows; return only a small summary/bucket payload plus per-gym import/sync coverage, earliest stored date and aggregate `partial`/`pending` flags. Do not download thousands of raw rows to the browser or remove the safety caps. Include disabled linked gyms' stored history without contacting them; after unlink those rows disappear by current policy.
- Reuse existing sync/ensure and in-flight dedupe; do not create a second provider-fetch pipeline, new cron, new ledger or cache that owns a competing history. The endpoint may serve aggregates immediately and start established missing/stale imports in the background, exposing pending status. During a first backfill the client may boundedly refresh the aggregate using the same account-scoped cache until completion; cancel polling on leave/logout and back off on failures. Keep provider pacing, outbound blocking and gym enablement intact. Do not synchronously burst full-history calls for every linked gym on every Home render.
- Home uses one account-scoped aggregate cache entry keyed by analysis zone and invalidated on gym link/unlink, logout/account change and history refresh. Existing favourites, bookings and Team projections retain their owners. Personal stats never change Team consent or publish private historical details to teammates.
- Existing adapters do not flag safety-cap truncation explicitly. Do not claim complete lifetime import. If an import reaches its guard, expose partial coverage rather than silently asserting completeness; any minimal completion metadata extension must preserve existing normalized adapter contracts and be tested. Do not infer completeness solely from a small response's row count.


Concrete aggregate response contract (illustrative field names for the implementation):

```json
{
  "analysisZone": "UTC",
  "generatedAt": "<ISO instant>",
  "basis": "past-bookings",
  "partial": false,
  "pending": false,
  "streak": { "weeks": 6, "atLeast": false },
  "volume": { "days": 30, "points": [{ "date": "<YYYY-MM-DD>", "count": 0 }] },
  "patterns": {
    "days": 90,
    "weekdays": [0, 0, 0, 0, 0, 0, 0],
    "timeBins": [0, 0, 0, 0, 0, 0],
    "gymMix": [{ "gymId": "<linked gym>", "count": 1, "percent": 100 }]
  },
  "coverage": [{
    "gymId": "<linked gym>",
    "state": "ready",
    "lastSyncedAt": "<ISO instant or null>",
    "earliestStoredAt": "<ISO instant or null>",
    "limited": false
  }]
}
```

`volume.points` contains all 30 points, not the single illustrative element above. Coverage states are `pending`, `ready`, `stale`, `failed`, `disabled`; `limited` separately signals known truncation. Do not send provider error strings to the UI. A first import with no successful history sets `pending`; failure or known limitation sets `partial`. Per-gym status and successful aggregates survive a different gym's error. Use 401 for unauthenticated access; a legitimate account with no linked gyms returns an empty successful account-level result. `ready` means the latest bounded sync succeeded, not certified lifetime completeness. The endpoint must never return another account's details or accept arbitrary query gym IDs.


## PWA link behavior: answer and app-specific boundaries

An installed icon does **not** guarantee that an external HTTPS link opens the installed app.

- **iPhone/iPad Home Screen PWA:** an ordinary link from Messages/Mail or the browser should be expected to open the web/browser experience; an installed web app cannot claim incoming HTTPS links the way a native Universal Link app can. Google’s PWA guidance states that URL capture is unavailable for Safari-installed iOS/iPadOS PWAs ([OS integration](https://web.dev/learn/pwa/os-integration)). iOS 26's default `Open as Web App` changes how the Home Screen icon launches, not a documented incoming-link capture guarantee ([WebKit Safari 26](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/)).
- **Android Chrome installation as a WebAPK:** matching in-scope links can open the installed PWA because the WebAPK registers scope URL handlers. This is the documented supported path, not a promise for every Android browser, shortcut-only installation, embedded in-app browser or user default. Android routing can depend on domain approval and the user's default handler ([Google PWA guidance](https://web.dev/learn/pwa/os-integration), [Android routing](https://developer.android.com/training/app-links/create-deeplinks)).
- **Already inside the installed PWA:** ordinary same-context navigation to an in-scope URL stays inside the app. An out-of-scope destination uses browser UI; Apple documents Safari View Controller for iOS Home Screen web apps ([Apple WWDC23 scope discussion](https://developer.apple.com/videos/play/wwdc2023/10120/)). A `target=_blank`, explicit external launch or OS handoff can change the context.
- **Native iOS Universal Links** need a native app with Associated Domains entitlement, corresponding website association and native link handling. Adding an `apple-app-site-association` file to a pure PWA does not create that native app ([Apple Universal Links](https://developer.apple.com/documentation/Xcode/allowing-apps-and-websites-to-link-to-your-content)). Do not implement an ineffective redirect loop or pretend an `Open app` web button can force iOS to launch this PWA.

Current source manifest has `id`, `scope` and `start_url` all `/`, `display=standalone`. For production this includes paths under `https://app.dibs.fit/`, including app share/invite routes. `dibs.fit`, `dev.dibs.fit`, `experiment.dibs.fit` and the retired origin are different origins; the production manifest does not capture them. `id` establishes install identity; `start_url` establishes launch entry; neither forces external handoff. Keep canonical share links on the correct app origin. This is a researched answer, not an instruction to change manifest, association files, deployment or routing. Physical iOS/Android link-launch tests remain outstanding.

## Acceptance

- Add meaningful pure aggregation cases: pre-Dibs history, more than 1,000 records, gym/event ID collisions, guest duplicates, empty event IDs, cancelled/no-show/unconfirmed, in-progress/future classes, zero-filled dates, DST, two gym timezones, consecutive ISO weeks across year change, current-empty-week grace, a missed full week, partial import and unlink. Prove private endpoint authorization and no new Team sharing leakage.
