# Multi-gym expansion plan

**Started:** 17 November 2026. **State:** active; 1Rebel UK, KARVE London, and SoulCycle London are implemented and live in production (`d39e5fc` on `app.dibs.fit`). Heartcore UK and Nobu Pilates (Mindbody feasibility), 1Rebel standby support, and Phase 3/6 scale readiness and closeout remain open. Earlier dated receipts below describe their status at the time.

## Outcome and scope

Research the supplied candidate gyms, assemble their integration and presentation evidence, review them in the actual Dibs UI, then implement and release only the five high-priority brands: **1Rebel, KARVE, Heartcore, SoulCycle and Nobu Pilates**. Medium/low-priority brands enter the discovery inventory and local scale mock, with no production integration in this scope. Boom Cycle and Barrecore need separate brand records even though supplied as one row.

Use the [gym onboarding playbook](C9-gym-onboarding.md) as the recurring procedure and acceptance matrix, [agent protocol](AGENT_PROTOCOL.md) for evidence before code changes, [live verification playbook](../LIVE_VERIFICATION_PLAYBOOK.md) for third-party checks, and [current operations](../Operations/CURRENT.md) for deployment state. This plan coordinates the campaign; tenant evidence and reusable lessons feed the playbook rather than creating a competing onboarding process.

## Verified starting point and evidence boundaries

Repository inspection on 17 November found:

- `server/providers/index.js` registers **CodexFit and MarianaTek only**. The premise that every proposed gym already has a connector does not hold: neither Mindbody nor SoulCycle has a registered adapter.
- `server/gyms.config.js` already has Psycle, JAB, Homerun, Barry’s UK and Aarmy configurations with different enable gates. Reuse tenant configuration and adapter seams rather than creating gym-specific branches in core code. Configuration presence does not establish deployed activation or acceptance.
- The playbook already covers tenant scoping, regional isolation, pagination, capability evidence, assets, FCFS versus assigned spots, default-off activation and per-surface checks. Extend it with campaign findings rather than repeating these rules.
- [SoulCycle research](../Services/soulcycle.md) describes a proprietary cookie/CSRF/nonce and HTML-based integration, and proposes a new provider. Those historical feasibility assessments require fresh confirmation; they do not demonstrate a working connector.
- The latest operations entry records a 14 November production/dev release; the roadmap’s older repository-context paragraph still references an unmerged Teams checkout. Resolve deployment facts from current operations and the live target when releasing, rather than that stale paragraph.

This planning turn fetched `origin/master` and branched from `766f00394ba56d6c20f657e6b27431147771cfd7`. The supplied provider identities, URLs and tenant names below are **research leads**, not freshly verified facts. At plan creation, no new live gym/API research, real-browser check or performance measurement had been performed. The first execution receipt below supersedes that research status; it does not claim browser or authenticated acceptance.

## Candidate register

| Gym | Priority | Supplied provider hypothesis | Official / booking leads to verify | Planned route |
|---|---|---|---|---|
| 1Rebel | High | MarianaTek | [1rebel.com](https://1rebel.com), `/en-gb/reserve`; `1rebel.marianatek.com/api/customer/v1/classes`, `/regions` | First existing-adapter candidate; prove tenant and UK region scope. |
| KARVE | High | MarianaTek | [karve.club](https://karve.club), `/schedule`; `karveclub.marianatek.com`; app `com.marianatek.karveclub` | Second existing-adapter candidate; verify custom frontend differences. |
| Heartcore | High | Mindbody | [heartcore.co.uk](https://heartcore.co.uk), [weareheartcore.com/book-a-class](https://weareheartcore.com/book-a-class); `brandedweb.mindbodyonline.com/embed/widget.js` | Confirm canonical brand/site and tenant; new-platform feasibility. |
| SoulCycle | High | Proprietary | [soul-cycle.com/studios/london](https://soul-cycle.com/studios/london) | Refresh existing research; independent new-platform feasibility. |
| Nobu Pilates | High | Mindbody | [nobuhotels.com](https://nobuhotels.com); incomplete `mindbodyonline.com/.../nobu-pilates` lead | Discover exact official studio and booking URL; assess shared Mindbody fit. |
| Frame | Medium | MarianaTek | [moveyourframe.com/timetable](https://moveyourframe.com/timetable); tenant `frame`, `frame.marianaiframes.com` | Discovery and local mock only. |
| BLOK | Medium | MarianaTek, reportedly migrated from Zingfit | [bloklondon.com/schedule](https://bloklondon.com/schedule); `blok.marianaiframes.com` | Confirm current migration/tenant; discovery and local mock only. |
| The Method | Low | MarianaTek | [themethod.com/timetable](https://themethod.com/timetable); `themethod.marianaiframes.com` | Confirm exact business/region; discovery and local mock only. |
| Victus Soul | Low | MarianaTek | [victus-soul.com/timetable](https://victus-soul.com/timetable); `victus-soul.marianaiframes.com` | Discovery and local mock only. |
| ROWBOTS | Low | MarianaTek, reportedly shared Frame tenant | [rowbots.co.uk/book-a-class-2](https://rowbots.co.uk/book-a-class-2); `frame.marianaiframes.com` | Prove brand/location partition within shared tenant before any reuse. |
| KOBOX | Low | Mindbody | [kobox.co.uk](https://kobox.co.uk) | Verify current platform and parent-group/account boundaries; mock only. |
| Boom Cycle / Barrecore | Low | Mindbody with StudioScaler/StudioSuite wrapper | [boomcycle.co.uk/rides-timetable](https://boomcycle.co.uk/rides-timetable), [barrecore.com/timetable](https://barrecore.com/timetable) | Separate brand inventories; wrapper/auth differences remain unknown; mock only. |

## Standing instructions for every agent — learning as work proceeds

Every agent working this campaign must **add or update onboarding learnings before handing off**, after each research pass, mockup review, implementation batch and verification session. Do not defer this until campaign closeout.

1. Maintain the [campaign discovery and learning record](../Services/gym-expansion-discovery-2026-11-17.md). Record new insights, changed assumptions, gaps, failed approaches and useful ideas, including findings that do not require code changes. Update an existing entry when evidence changes rather than creating conflicting duplicates.
2. For each entry include **date, gym/provider/region, observation or idea, source/capture or reproduction, confidence/status, consequence for onboarding, next action and validation needed**. Distinguish public policy, observed API behaviour, authenticated acceptance, mock-only evidence and untested proposals. Mark contradictory evidence explicitly; never promote a model-generated assertion to fact without checking its primary source.
3. Record unresolved questions as actionable gaps with an owner/next role and the precise evidence that would close them. Preserve the provider-versus-tenant distinction and do not infer compatibility, permissions, cancellation fees or entitlement from another gym on the same platform.
4. Add reusable harness/tool ideas as **proposed**, with expected benefit, scope, acceptance criterion and dependencies. Examples include a bounded endpoint/envelope capture manifest, full catalogue coverage report, long-name/tenant-collision fixtures, policy-by-product matrix and logo contact sheet. Do not implement ideas opportunistically outside the agreed phase.
5. When a finding is verified and generalizable, update the [gym onboarding playbook](C9-gym-onboarding.md) in the same batch and link back to the evidence. Keep tenant facts in dossiers and platform protocol evidence in service notes. If it is not yet generalizable, leave it in the learning record with the validation needed for promotion.
6. Handoff reports must name the learning entries added/changed, playbook changes (or why none), outstanding blockers and the next action. Check links and diffs for documentation changes; for implementation follow the existing test/browser gates. Never mark a learning, gap or idea complete merely because it has been documented.

## First execution receipt — 17 November 2026

- **Completed within Phase 1:** initial public-source evidence register for all five high-priority gyms; 1Rebel's first-party reserve JavaScript proves its MarianaTek classes URL and region/location filters; official Heartcore and Nobu sources establish Mindbody usage, without proving connector access. The [discovery record](../Services/gym-expansion-discovery-2026-11-17.md) contains source URLs, provisional mapping proposals, assets leads, uncertainty and next actions.
- **Provider feasibility:** registered adapters remain CodexFit/MarianaTek only. Mindbody's official Public API onboarding requires production approval and business activation; its Consumer API has a separate approval path. Neither route has been established for Dibs. KARVE's claimed tenant remains unverified.
- **BLOCKED: no real-browser access** — CDP `127.0.0.1:9222` refused connection and no connected Chrome extension tool was available. Browser-dependent UI/network acceptance, mockups and implementation remain pending; public-source research can continue independently. A direct Heartcore webpage request returned HTTP 403; direct retrieval stopped without retries or bypass.
- **Next:** restore real Chrome access, then capture the official 1Rebel/KARVE booking traffic and source exact UK region/location/type IDs, auth and release fields. Finish asset-format inventory and per-gym mapping coverage before in-situ design. No live gym API calls, account creation, login, bookings, purchases, implementation, performance claims or deployment occurred in this pass.

## Continued execution receipt — 17 November 2026

- **Completed bounded milestone:** [KARVE design inputs](../Services/gym-expansion-assets-2026-11-17/README.md), unchanged official SVG assets with provenance/geometry, a sanitised 418-session catalogue summary and preliminary class/location/instructor presentation proposals. Full decoding recovered both rare `KARVE Advance` classes that a restrictive extraction omitted. Other brand assets and mappings remain incomplete; no rendered mockup is claimed.
- **New evidence:** KARVE's publisher App Store listing corroborates MarianaTek; the tenant hostname remains unproven. 1Rebel's static frontend exposes explicit standby/null-waitlist branches worth checking against current adapter semantics. Mindbody Consumer Activity OAuth documents delayed read-only visits/purchases, not a demonstrated booking route. Details and evidence limits are in the [continued discovery receipt](../Services/gym-expansion-discovery-2026-11-17.md#continued-discovery-receipt--17-november-2026).
- **Learning updated:** full-array catalogue checks, tenant-identity grading, SVG/raster/geometry checks and API method/scope/latency fit were promoted to the onboarding playbook. Standby semantics remain a hypothesis requiring captures.
- **Still BLOCKED: no real-browser access:** CDP again refused connection; gateway browser discovery found no servers. Browser-dependent implementation and in-situ mockups remain pending. No API auth/booking/write checks, code/config changes, activation or deployment occurred.
- **Next execution gate:** obtain real Chrome runtime evidence for 1Rebel and KARVE, prioritizing UK IDs, auth/session and standby/waitlist semantics; then render the prepared KARVE assets across app surfaces. Continue remaining asset dossiers and method-level Mindbody/SoulCycle feasibility independently where primary public sources permit.

## Phase 1 — discovery and per-gym dossiers

Research all candidates, prioritising the five high-priority dossiers. Capture official sources and browser network evidence under the playbook’s access rules; use Gemini Flash for bulk retrieval/triage and grounded retrieval for current facts, then independently verify relevant source claims. Do not infer authenticated compatibility from a public iframe or common vendor name.

Each dossier must contain:

1. **Identity and protocol:** canonical site, brand ownership, provider and exact tenant, region/location/studio IDs, geography/timezones, booking frontend and mobile app leads, API bases/versions, required headers, login/OAuth/cookie/CSRF flow, renewal and storage constraints. Record endpoint/method/pagination/envelope/error contracts for metadata, classes, details/layout, availability, profile, credits/memberships, reservations, waitlists, history and any supported mutation. Never invent missing endpoints.
2. **Policy and procedures:** booking release per class/membership tier, lead/cutoff rules, early/late cancellation and penalties, refunds, waitlist ordering/auto-enrolment, check-in/no-show, spot selection or FCFS, swaps, guest/multi-seat bookings, entitlement/credit expiry, purchases and region/account restrictions. Distinguish a published policy from an observed API rule; unknown release must remain unknown, never immediately bookable.
3. **Assets and presentation:** official full wordmark, compact/horizontal lockup, square mark, light/dark variants, provenance, SVG viewBox and padding, raster fallbacks, colours and contrast, location/instructor images. Identify missing variants without inventing official branding.
4. **Catalogue and mapping:** complete observed class types, descriptions/duration/intensity/equipment, instructor display names, locations/studios and stable IDs. Record sampling period and coverage gaps, including sparse schedules and specialist classes.
5. **Variance and decision:** compare each tenant against the existing adapter and other tenants on its platform. Document evidence, affected normalized contract/UI, proposed config change versus adapter work, capability status and test limitations. For shared tenants, prove partitions across timetable, details, reservations, history and actions.

Use a uniform evidence ledger: `claim | gym/tenant/region | source URL or sanitised capture | date | public/authenticated/mock | verified/unverified/conflicting | implication`. Keep secrets and personal data out of committed captures. Discovery exits with a reusable compatibility matrix and a justified implementation route per high-priority gym, including explicit blockers.

## Phase 2 — mapping proposals and in-situ design review

Produce one mapping proposal per gym before changing names or icons: `source ID/name | normalized comparable type | proposed icon | display label/alias | full label | rationale | confidence`. Compare against the existing discipline/icon vocabulary first. Preserve distinctions when classes are not equivalent; allow an unmapped/default icon rather than forcing a misleading category. Keep provider IDs and original names available for diagnosis and detail views. Instructor aliases must distinguish people; location abbreviations must remain unambiguous. Prefer responsive wrapping/truncation with accessible full names when transformation would lose meaning.

Build reviewable mock screens using the app’s current components and landing implementation, with candidate data isolated from production activation. Include landing logo band/cards, onboarding/connect picker and login flow, Home/header gym strip, timetable cards/filter chips/class icons, booking details, Your Gyms settings and individual gym settings, favourites and credit representations where supported. Show every logo format at its actual size, light/dark, desktop and 320/390px mobile; inspect clipping, optical alignment, contrast and long names. Show linked/unlinked/disabled/error states and FCFS versus seat maps. Clearly distinguish design previews from supported live gyms.

Deliver a contact sheet plus navigable mock environment and mapping tables. Review with the user, revise aliases/icons/colours/logos, and record accepted decisions before implementing their final form. Future-priority mock records must never appear as working production choices.

## Phase 3 — all-candidate scale harness and UX baseline

Create a reproducible local mock mode containing every candidate brand plus existing gyms, with explicit separation between catalogue size and linked-gym count. Unsupported providers use synthetic normalized fixtures for UX only; do not create fake production adapters. No scale exercise should fan out to live providers.

Cover zero/one/many linked gyms, all disabled, duplicate provider IDs across tenants, shared tenants, multiple locations/timezones, long names, sparse/full schedules, expired sessions, slow/failing gyms and large class/instructor sets. Capture the current experience in real Chrome before implementing improvements. If unavailable, report `BLOCKED: no real-browser access` for UI implementation and continue only independent planning/retrieval.

The minimum proposed UX change is a searchable onboarding/connect gym picker: case-insensitive brand/alias search, clear empty state, keyboard/focus and screen-reader support, retained selection and a useful linked/unavailable state. Verify whether an existing component already satisfies it. Review timetable gym/location/instructor filtering, selection persistence, active-filter discoverability and long-list rendering. Review logo marquees and header strips for unequal marks, clipping, animation duplication, stable sizing, pointer/touch access, reduced motion and a readable static fallback. Measure actual failure points before adding pagination, virtualization or new navigation.

In the local harness establish baseline and expanded-load observations: request fan-out/concurrency, cache hit/single-flight rates, upstream 429/backoff behaviour, event-loop delay, CPU/RSS, SQLite latency/locks, queue depth/wake lateness, booking-sync duration, poller/scheduler health, SSE reconnects and response latency/error rates. Model growth in linked accounts and queued classes as well as gym count. Set numerical acceptance thresholds from the baseline and release SLOs before load runs; report measured results, load shape and unresolved capacity limits. Audit tenant-qualified cache keys, bounded concurrency, fairness and failure isolation. Local tests must not spend provider rate limits.

## Phase 4 — high-priority implementation batches

Order is provisional and follows connector readiness, not a claim that one high-priority brand matters more than another:

| Batch | Work | Exit gate |
|---|---|---|
| A | 1Rebel, then KARVE, one tenant at a time | Authenticated read parity and policy/config evidence; shared MarianaTek adapter changes demonstrated on existing tenants; per-gym acceptance record. |
| B | Mindbody feasibility, then Heartcore and Nobu Pilates individually | A lawful/available integration route, authentication/renewal and required normalized read contract proven. If no reusable connector is viable, document blocker and narrower options for user decision; do not silently drop either gym. |
| C | SoulCycle feasibility and dedicated provider if viable | Fresh auth/session/nonce evidence, safe renewal and normalized read flow, realistic maintenance and rate-limit assessment. Historical endpoint notes alone are insufficient. |

Feasibility research for B and C can occur early; their development follows explicit findings. Default all new production gym gates off. Do not turn on unsupported capabilities because another tenant has them; declare known limits explicitly in configuration and user-facing flows. Protocol stays in adapters; tenant URLs/policies/presentation stay in registry configuration; the client consumes normalized contracts and capability flags. Keep existing accounts and gyms isolated throughout.

Each gym exits through the full playbook coverage matrix: linking/renewal/unlinking, timetable, details, credits, bookings/waitlists, favourites, preferences, automation where supported, history/calendar/notifications, disabled-state behaviour, errors and settings. Record each row as live-read verified, mock verified, live-write verified, waived or blocked. Missing credits may prevent live write acceptance; shared-provider tests increase confidence but cannot prove tenant-specific booking/refund behaviour.

## Phase 5 — verification, staged rollout and landing release

Before code changes reproduce the specific gap in source and real Chrome, or a failing request/test for server-only work. Add meaningful contract, state-transition, cross-gym isolation and failure/backoff tests. Fixtures must match actual captured envelopes and pagination. Exercise mutable mocks serially. Run targeted suites, then `npm test` and `npm run build:client` using the runtime/environment in [testing guidance](../TESTING.md). Repeat real-Chrome scenarios after clearing service worker/CacheStorage, IndexedDB and reloading. Browser smoke is separate from automated suites.

Live checks must be concrete and reviewable before asking for any missing authorization. The live verification playbook requires session/per-item permission, including public gym API reads; use existing session authorization where it clearly covers the proposed actions. Never purchase credits, trigger checkout/payment, cancel the user’s existing bookings or perform penalty-window cancellations. Any separately authorised test write needs the named account/action, confirmed free cancellation, class at least 48h away and before/after booking, waitlist and credit inventory. Run live requests sequentially without bursts; stop on 429, rate-limit signals or a WAF challenge and follow the playbook rather than retrying through it. Keep unavailable live writes explicitly unverified; obtain a release waiver or keep the affected feature/gym gated.

After local acceptance, review the exact working-tree diff, choose experiment/dev/prod deliberately and record enabled flags, backup, rollback source/image and deployment scope. Load the selfhost-deploy skill before anything on `oracle` or `pi`. Do not newly expose a service to the internet without asking. Production typed confirmation and playbook activation decisions remain release gates; prepare the tested release first. The requested landing update/deploy is part of this campaign, not this planning turn.

Prepare landing assets/copy alongside the mocks; publish only accurate supported/available claims, keeping research-only brands out of the supported-gym list. Determine whether landing ships from this checkout or another source and its existing release process before editing. Promote accepted high-priority batches incrementally, update the landing at the matching availability point, and verify both public landing and app links/assets in real Chrome. Show actual health/container/metrics output, asset/release identity, database integrity and preserved counts; monitor baseline-versus-release strain and provider errors through a defined observation window. Roll back or disable a problematic tenant according to its recorded rollback plan, preserving linked data.

## Phase 6 — reusable playbook and closeout

After each batch update the gym onboarding playbook with tenant evidence, provider differences, mapping decisions, asset pitfalls, permission boundaries, limitations and measured scale findings. Extend its scope for new-provider onboarding when supported by evidence. Document commands/fixtures for the all-gym mock harness, contract capture/sanitisation, catalogue completeness, mapping review, logo contact sheets and load reports. Automate repeated checks where they reduce future onboarding risk.

Completion means five high-priority brands have an explicit accepted, waived or blocked outcome; no brand disappears from the report. Enabled gyms meet their recorded acceptance gate, accepted landing changes are deployed and verified, and remaining live-test limits are visible. Medium/low implementation stays deferred. The user authorised starting this plan on 17 November 2026; no implementation acceptance is claimed now.

## Decisions to resolve at the relevant gate

- Confirm the exact Heartcore/Nobu/The Method identity and UK versus wider-region scope; shared Frame/ROWBOTS tenant boundaries need evidence.
- Confirm access/test accounts and any existing session authorization before live discovery; no credit purchases are required or proposed.
- Decide desired launch capabilities and acceptable live-write waivers per high-priority gym; resolve Mindbody/SoulCycle feasibility before promising dates or full parity.
- Review mapping/mockups, then decide picker ordering, search aliases and logo motion behaviour from the expanded mock evidence.
- Set measurable capacity budgets and observation period after baseline; decide release target, landing source and per-batch activation when the concrete release is ready.

## KARVE preview draft — 17 November 2026

An isolated [KARVE contact sheet and surface draft](../QA/gym-preview/index.html) shows the sourced wordmark and favicon in landing, picker, Home, Teams, settings and timetable contexts. Chrome desktop inspection exercised the dark switch and picker search. Times and identities are synthetic; brand mapping and integration remain unapproved. The favicon looks very fine at small size. The shared surface template is driven by a gym record; it is a standalone visual approximation, not actual app components. Chrome checks at 320px and 390px found no page-level horizontal overflow. User review and a second sourced gym to validate broader reuse remain required. See the [learning record](../Services/gym-expansion-discovery-2026-11-17.md#karve-preview-review--17-november-2026). No production activation or deployment.

### Mobile review revision — 17 November 2026

The [standalone preview](../QA/gym-preview/index.html) now follows the mobile timetable's time/avatar, gym and class-type chips, class/location/instructor, favourite indicator and action-rail anatomy, alongside landing, picker, Home, Teams, header and settings examples. The user selected **Reformer** for KARVE's display type and **Advanced** as the class-name qualifier; the observed source label remains `KARVE Advance`. The derived compact K copies the wordmark path. Example dates, actions and people are synthetic; duration, occupancy, taxonomy IDs and integration remain unknown. Chrome checks at 320px and 390px in both themes and a contained 390px desktop mock are recorded in the [learning record](../Services/gym-expansion-discovery-2026-11-17.md#mobile-preview-correction--17-november-2026).

### 1Rebel design pass — 17 November 2026

The user said KARVE looks good, accepting the visual direction in chat; this is not technical integration or release approval. The [mobile preview](../QA/gym-preview/index.html) now switches between KARVE and 1Rebel, using the [officially sourced 1Rebel wordmark and provisional mapping dossier](../Services/gym-expansion-assets-2026-11-17/1rebel-README.md). 1Rebel compact art and mappings need user review; IDs, auth, release and standby/waitlist contracts remain open. The [discovery record](../Services/gym-expansion-discovery-2026-11-17.md#1rebel-mobile-review-preparation--17-november-2026) also records bounded SoulCycle and Nobu public-source leads. No new gym is configured, enabled or deployed.

### SoulCycle design pass — 17 November 2026

The [mobile preview](../QA/gym-preview/index.html) additionally selects SoulCycle using the [officially sourced mobile-header wordmark](../Services/gym-expansion-assets-2026-11-17/soulcycle-README.md) and a proposed Ride mapping. The initial compact wordmark was too small; the preview now proposes the official footer wheel in its place, pending review. Public listings are not evidence of a booking state or working proprietary connector. Nobu's located hotel logo is not confirmed as a Pilates brand asset; its own lockup and tenant evidence remain open. No configuration, activation or deployment occurred.

### Five-brand visual and picker fixture — 17 November 2026

The standalone mobile preview now covers all five high-priority brands. Heartcore and Nobu use explicitly labelled text-only logo placeholders; their proposed category mappings and source limitations are in the [discovery record](../Services/gym-expansion-discovery-2026-11-17.md#heartcore-nobu-and-scale-fixture--17-november-2026). It also contains an 18-brand synthetic search and linked-count picker fixture. This is a narrow design fixture, not Phase 3's full app-scale harness, load measurements or acceptance. Five-brand Chrome viewport checks covered 320/390px in both themes, and the fixture search/count was exercised. Except KARVE's visual direction, all new assets and mappings await user review. All authentication, policy and integration gates remain open.

A [no-network synthetic aggregation experiment](../QA/gym-preview/offline-baseline.cjs) now exercises tenant-qualified fixture IDs and shared fake fetches for 0/1/5/18 linked gyms. It is a scaffolding check, not an app-level performance baseline. Phase 3 remains open: real local app/cache/SQLite/scheduler measurements, defined load shapes and numerical budgets are still needed.

### Local real-module baseline — 17 November 2026

[Cache/SQLite harness](../QA/gym-preview/app-cache-baseline.cjs) exercises real cache and DB code with in-memory synthetic data and blocked network. [Client aggregation test](../../client/src/api-scale-local.test.js) exercises both actual timetable merge paths with fake fetches; at 18 gyms they fanned out 18 concurrently and isolated one 503 in this test. The [learning record](../Services/gym-expansion-discovery-2026-11-17.md#real-module-local-scale-baseline--17-november-2026) captures shape, output and limitations. Phase 3 remains open: agree load shape and budgets, then measure real local route/adapter, disk DB, queue, sync, scheduler and SSE under sustained fakes. No production capacity or live provider acceptance is implied.

### Asset and taxonomy review — 17 November 2026

The [mobile preview](../QA/gym-preview/index.html) now offers branded versus comparable type labels, sourced/derived logo forms, all five mapping proposals and a labelled real KARVE schedule example. Heartcore's official SVG and requested cream plate and Nobu's user-directed hotel-wordmark crops replace prior text placeholders. The [evidence and code trace](../Services/gym-expansion-discovery-2026-11-17.md#brand-assets-and-type-review--17-november-2026) documents source boundaries and current shared filter-label behaviour. User choice of chip labelling and mapping remains open; no runtime taxonomy or filter behaviour was changed.

### Visual feedback — 17 November 2026

The user approved the KARVE and 1Rebel visual direction. Nobu is acceptable apart from its square N including part of O; its source is raster and the user offered to edit it. The preview now uses a derived SOUL half-width mark and enlarged Heartcore wordmark; these refinements await review. See the [review record](../Services/gym-expansion-discovery-2026-11-17.md#visual-review-refinements--17-november-2026). Visual approval does not approve integration or release.

### Nobu vector update — 17 November 2026

The user supplied a vector NOBU wordmark; the preview now uses it and an exact N-only derivative. This supersedes the raster square-crop issue. See the [asset record](../Services/gym-expansion-assets-2026-11-17/README.md#user-supplied-nobu-vector--17-november-2026); the new visual treatment awaits review.

### Proposed bounded local sync workload — 17 November 2026

Before running: use only the two existing adapter tenants, 20 synthetic accounts with two links each, 500 queued future classes, 5ms fake provider reads, a temporary disk SQLite database, and one scripted 429 on one gym. Repeat a 10-second cache workload with no network or credentials. **Provisional investigation thresholds, not release SLOs:** no cross-gym booking leakage; 429 backs off only the affected gym; the other gym completes; cache errors stay isolated; sync cycle under 30s; 500-row next-release scan under 1s; max observed event-loop delay under 250ms. These values are only sanity bounds chosen for this local fake workload, and require realistic workload/budget review before being used as acceptance targets. Measure actual values and retain failures; the earlier fake latency and in-memory run are not a disk/sync baseline.

The [disk-backed local workload](../QA/gym-preview/disk-sync-baseline.cjs) completed the proposed 20-account, 40-link, 500-queue synthetic shape: one real sync cycle isolated a scripted 429; a 10-second real-cache loop and scheduler release scan stayed inside the provisional sanity bounds. The [receipt](../Services/gym-expansion-discovery-2026-11-17.md#disk-sync-and-backoff-local-workload--17-november-2026) records output and limitations. It is not a sustained sync, route/adapter, lock-contention or SSE baseline; those and agreed release budgets remain open. No production capacity claim, gym activation or deployment.

Before the follow-up local run: after the scripted 429, clear only the test backoff, restore fake success, mark synthetic links due and run three more real sync cycles. Provisional checks: each cycle completes within 30s, both test gyms retain 20 separate colliding-ID bookings, and 20 locally registered scheduler SSE listeners receive only their own synthetic event; an unregistered listener receives none. These are bounded correctness probes, not release budgets or a sustained production-equivalent test.

The follow-up [local workload](../QA/gym-preview/disk-sync-baseline.cjs) ran three recovery sync cycles after a scripted 429 and checked 20 users' in-process SSE delivery/unregister behaviour; the [receipt](../Services/gym-expansion-discovery-2026-11-17.md#disk-sync-and-backoff-local-workload--17-november-2026) states timings and boundaries. This does not test HTTP SSE reconnect, true wake lateness or sustained provider-sized load; Phase 3 remains open.

### Loopback SSE and timing probe — 22 November 2026

Before execution, test the actual local HTTP SSE endpoint with a disposable account, loopback-only server, one single-use stream ticket per connection and one deliberate disconnect/reconnect. Provisional correctness bounds: first connection and reconnect return HTTP 200 and a stream confirmation within 5s each, reused ticket returns 403, no external network or real account data. These are harness sanity bounds, not service SLOs. Measure elapsed times and errors; document that this checks ticketed reconnection, not browser EventSource automatic-retry timing or sustained scale.

Before the wake probe: use 500 synthetic queued rows in an ephemeral database and a release approximately 1.5 seconds ahead. Invoke the real scheduler's timer; fence the pending queue read at or after the target to an empty result so no booking dispatch can occur. Proposed local sanity bound: the first at-or-after-target queue read occurs within 500ms, with no external network; this is a fenced single-run timer measurement, not a release SLO or end-to-end booking latency.

Before the sustained local sync probe: reuse the isolated 20-account/two-gym disk fixture with all provider reads faked at 5ms, repeatedly mark links due and run the actual sync cycle on a 500ms start cadence for at least 15 seconds. Provisional sanity bounds: at least 10 completed cycles, no missing or cross-gym booking rows, cycle p95 below 2s, and no outbound network. These bounds are chosen to detect gross regressions in this fixture, not production workload limits or release SLOs.

Before the local route probe: run the real `/api/timetable` HTTP route on loopback with a temporary DB, one synthetic linked account, two existing gym identifiers and overwritten fake timetable methods (30ms delay; one gym throws synthetic 503). Send ten concurrent reads per gym for one date range, then one warm successful read. Provisional contract bounds: all ten successful responses remain gym-qualified, all ten failed-gym responses are 503, one fake fetch per cold gym and no new successful-gym fetch on warm read; deadline 5s. This is a local two-gym contract probe, not a service capacity or upstream behaviour claim.

Before the local SQLite contention probe: use a disposable disk DB and two processes; hold one real app DB `BEGIN IMMEDIATE` writer lock for 250ms while the second performs an app `setKV` write. Provisional sanity: write completes correctly within 5s after the holder signals lock acquisition, and `integrity_check` is `ok`. A single controlled lock interaction is not a production contention or concurrency budget.

### Local Phase 3 probes — 22 November 2026

Real loopback SSE first/reconnect and single-use ticket behaviour, a fenced 500-row scheduler wake, 15 seconds of repeated real disk-backed sync, two-gym route/cache isolation and a controlled two-process SQLite write lock all passed the provisional local sanity bounds recorded above. The [evidence receipt](../Services/gym-expansion-discovery-2026-11-17.md#local-phase-3-route-sync-and-timing-probes--22-november-2026) gives shapes, output and boundaries. Phase 3 remains open for the app-wide normalized all-candidate fixture, representative load/budgets, adapter fakes, fairness, backpressure and longer stressed observations; these checks are not production capacity validation.

### All-candidate route fixture — 22 November 2026

Before execution: in a child-only loopback process inject 18 named synthetic gym records, fake normalized timetable results and disposable zero/one/18-link accounts; one of the 18 links is disabled and a separate gym returns synthetic 503. Every successful gym returns a colliding provider event ID but a distinct gym ID. Provisional correctness bounds: catalogue 18, link counts 0/1/18, 16 successful isolated gym responses, one disabled response and one 503, no external network. Five-second response deadlines are harness safety limits, not release SLOs. This does not assert provider compatibility or create shipped gym configs.

Before the merged-client fixture check: use the same child-only 18-brand synthetic registry over actual loopback routes. Exercise the real client timetable merge with zero, one and eighteen linked gyms; client cache storage is stubbed for test isolation, one link is disabled and one fake provider returns 503. Provisional correctness: zero/one produce zero/one row, eighteen links produce 16 gym-qualified rows despite colliding provider IDs, and no non-loopback requests occur. This is not provider acceptance or a release SLO.

### All-candidate app-path fixture — 22 November 2026

A [child-only 18-brand synthetic registry](../QA/gym-preview/all-candidate-preload.cjs) now drives actual loopback catalogue/link/timetable routes and actual client normal/progressive merges. Zero/one/18 linked, disabled, slow, 503 and colliding-event-ID cases passed; the [receipt](../Services/gym-expansion-discovery-2026-11-17.md#all-candidate-app-path-fixture--22-november-2026) records exact scope and limits. This is not an actual browser mock mode, provider adapter parity, full scenario matrix or production load acceptance. The SQLite contention probe covered only one controlled writer lock; longer contention and representative workload/SLO decisions remain open.


### Phase 1 — discovery refresh, 22 November 2026

The [13-candidate evidence and disposition matrix](../Services/gym-expansion-evidence-2026-11-22/PHASE1-DISPOSITION.md) records public-source coverage, five conditional high-priority implementation routes and precise gaps. Chrome verified 1Rebel's public tenant, 13 location filters, 21 visible class-type filters and a bounded classes response. KARVE's current public policy covers cancellation and waitlist behaviour; at that point its tenant and authenticated contract were unverified. Nobu's official page embeds a Mindbody schedule widget, not evidence of API access. Earlier references to missing Chrome evidence are historical.

**Phase 1 remains incomplete:** the public sample is not a full catalogue; authenticated endpoint/renewal, account-specific policy, shared-tenant partitions and provider access remain unverified. Complete safe public research where possible; an explicitly authorized test account and per-item permission are needed for account-specific reads, and separate provider approval may be necessary. Conditional no-go dispositions are planning evidence, not integration acceptance. See the [learning record](../Services/gym-expansion-discovery-2026-11-17.md#phase-1--public-source-refresh-and-dossier-disposition-22-november-2026). No gym was enabled or deployed.


### Phase 1 — bounded timetable capture, 22 November 2026

The [disposition](../Services/gym-expansion-evidence-2026-11-22/PHASE1-DISPOSITION.md#phase-1--targeted-public-source-continuation-22-november-2026) now links all 20 public 1Rebel pages for one selected date: 384 classes with 7-day or 21-day per-class release leads. The KARVE public page contains 410 matched class records, but no upstream tenant or release field. Heartcore and Nobu public widget IDs and published policies are recorded without claiming API access; SoulCycle's visible website route is documented without claiming a working adapter. This advances Phase 1 but does not complete its authenticated or full-catalogue requirements.


### Phase 1 — provider access, 22 November 2026

The [dated evidence receipt](../Services/gym-expansion-evidence-2026-11-22/PHASE1-DISPOSITION.md#phase-1--official-access-and-additional-catalogue-evidence-22-november-2026) now records official Mindbody partner/business activation guidance, public Heartcore/Nobu examples and further candidate operator evidence. These do not close the Phase 1 access or full-catalogue requirements. Remaining public research and the precise separately authorized account-read scope are listed there.


### Phase 1 — mid/low-priority dossier audit, 22 November 2026

The [candidate audit](../Services/gym-expansion-evidence-2026-11-22/PHASE1-DISPOSITION.md#phase-1--midlow-priority-candidate-verification-22-november-2026) verifies public integration hosts for Frame, The Method and Victus Soul, a BLOK first-party timetable response and an actual cross-gym numeric location ID collision. It dates the Common Bond closure notice and liquidation while distinguishing unresolved current venue status. Phase 1 remains incomplete: public follow-ups, authenticated contracts and provider access remain outstanding.


### Phase 1 — public tenant-filter capture, 22 November 2026

The [filter receipt](../Services/gym-expansion-evidence-2026-11-22/PUBLIC-TENANT-FILTERS.md) verifies public Mariana Tek hosts and scoped region/filter IDs for Frame, Victus Soul and The Method, and records BLOK public class/room examples. Frame's public tenant mixes FRAME, ROWBOTS and FLOW; The Method is multi-region. These facts supersede earlier unknown-public-tenant notes, not the requirements to prove account/action partitions and provider access. Phase 1 remains incomplete.


### Phase 1 — high-priority adapter audit, 22 November 2026

The [1Rebel/KARVE audit](../Services/gym-expansion-evidence-2026-11-22/HIGH-PRIORITY-ADAPTER-AUDIT.md) separates public facts, existing adapter behaviour and each remaining authorized evidence gate. 1Rebel's standby is not supported as a distinct normalized action; its seven/21-day class release leads are not yet reconciled with the published up-to-21-day policy. KARVE's bounded public booking-path inspection did not identify its upstream host. Phase 1 is incomplete; no account, booking or cancellation action was used.


### Phase 1 — approved signed-in reads, 22 November 2026

User approval and signed-in 1Rebel/KARVE UI observations are recorded in the [read-only receipt](../Services/gym-expansion-evidence-2026-11-22/AUTHENTICATED-READS.md). Earlier statements that account authorization had not arrived are historical. 1Rebel UI labels correlate with two public release timestamps but do not establish actual entitlement or action outcomes; KARVE upstream was not exposed by that bounded navigation; the user later supplied its app-observed host. Heartcore/Nobu provider access and site IDs remain unverified. No writes, activation or deployment. Phase 1 remains incomplete.

### Phase 1 — connector capability split, 23 November 2026

The [high-priority audit](../Services/gym-expansion-evidence-2026-11-22/HIGH-PRIORITY-ADAPTER-AUDIT.md#phase-1--connector-capability-split-23-november-2026) separates public timetable, account link, booking/cancellation and optional standby evidence. A network-disabled 1Rebel-derived example passed through the actual Mariana Tek timetable adapter; this does not establish a live integration. The immediate independent technical task is a sanitized representative timetable/pagination/region fixture, followed by gym-specific account and booking evidence where available. No activation or deployment occurred.

### Phase 1 — provider discovery update, 23 November 2026

The user observed `karveclub.marianatek.com` in KARVE’s official app; the public web tool could not independently access its root. The [high-priority audit](../Services/gym-expansion-evidence-2026-11-22/HIGH-PRIORITY-ADAPTER-AUDIT.md#phase-1--mariana-tek-product-and-contract-clarification-23-november-2026) now separates platform standby behavior, 1Rebel’s published rules and the partner API from the existing consumer adapter. The host is no longer merely an unidentified lead; consumer transport and lifecycle remain unverified. No gym was enabled.


### Phase 1 — KARVE tenant and timetable discovery, 5 December 2026

The user-supplied `karveclub.marianatek.com` host now returned public Mariana Tek classes, regions and locations. London region `48541` and the Kensington, Chelsea and Victoria IDs were observed separately from Dubai. The [audit and bounded sample](../Services/gym-expansion-evidence-2026-11-22/HIGH-PRIORITY-ADAPTER-AUDIT.md#phase-1--karve-public-tenant-and-local-adapter-checks-5-december-2026) record 22 London classes across two pages and offline adapter checks; they do not establish full catalogue, account or action compatibility. Phase 1 requires the discovery and documented disposition of standby variance; implementation and acceptance of that optional capability occur later.


### Phase 1 — account read evidence, 5 December 2026

The [account seam receipt](../Services/gym-expansion-evidence-2026-11-22/HIGH-PRIORITY-ADAPTER-AUDIT.md#phase-1--account-read-seams-and-browser-availability-5-december-2026) records populated, empty, ineligible and error cases against actual adapter methods using synthetic local responses. The signed-in browser sessions were unavailable in the current tool inventory; neither new tenant's actual account or session contracts were verified. The receipt also records a Node 26 timing-test failure and a passing rerun on the repository-pinned Node 22. Phase 1 still needs real tenant read evidence and the remaining dossier criteria.


### Phase 1 — London release-policy sampling, 5 December 2026

The [dated release receipt](../Services/gym-expansion-evidence-2026-11-22/HIGH-PRIORITY-ADAPTER-AUDIT.md#phase-1--future-london-release-samples-5-december-2026) records a complete 22-class KARVE London sample, all with 14-day leads, and a partial 100-of-247 1Rebel sample with both seven- and 21-day leads, including within the same class types. These observations do not establish a universal policy or account eligibility. The approved account reads remain unavailable because the browser inventory lists no automation surface and Chrome is not running.


### Phase 1 — complete 1Rebel one-day sample, 5 December 2026

The [discovery audit](../Services/gym-expansion-evidence-2026-11-22/HIGH-PRIORITY-ADAPTER-AUDIT.md#phase-1--complete-1rebel-london-date-sample-5-december-2026) now includes all 247 published 1Rebel London classes for 19 December: 45 seven-day and 202 21-day release leads, including both within six class types. The cause and account eligibility remain unknown. Public class-detail/layout inspection is an independent next discovery task; authenticated account evidence still needs the signed-in browser surface.


### Phase 1 — public layout evidence and timezone discrepancy, 5 December 2026

The [layout and location audit](../Services/gym-expansion-evidence-2026-11-22/HIGH-PRIORITY-ADAPTER-AUDIT.md#phase-1--public-list-layout-and-oxford-circus-evidence-5-december-2026) documents list-level room and layout-format fields for the dated samples. Neither gym's class-list rows expose a detail link or spot map; a previously observed 1Rebel frontend asset now returns 404, so tenant detail responses remain unverified. The Oxford Circus official address is in London; its sampled API metadata says `Europe/Guernsey`, with intent unconfirmed.


### Phase 1 — signed-in session availability, 6 December 2026

Chrome's supported extension is now connected, but the accessible `testing` profile showed KARVE and 1Rebel signed out. The [read-only receipt](../Services/gym-expansion-evidence-2026-11-22/AUTHENTICATED-READS.md#phase-1--current-browser-session-check-6-december-2026) records the user-facing handoff and remaining account evidence. No credentials or provider writes were used.


### Phase 1 — signed-in account UI observations, 6 December 2026

Both user-controlled gym sessions are now signed in. The [read-only receipt](../Services/gym-expansion-evidence-2026-11-22/AUTHENTICATED-READS.md#phase-1--signed-in-account-ui-observations-6-december-2026) records visible account sections and empty versus populated session-history states without account identifiers. Tenant-specific endpoint/envelope, renewal and positive entitlement or reservation evidence remain open; UI observations do not establish a wire contract.


### Phase 4 Batch A — disabled tenant registry baseline, 7 December 2026

Both 1Rebel UK and KARVE London now have hard-disabled Mariana Tek registry entries with their observed public tenant hosts and London region ID, per-class release policy and conservative capabilities. No environment flag activates either entry. The user-approved full and compact vector marks are staged in the client asset directory. OAuth, waitlist and booking action contracts remain unconfigured or unsupported until tenant evidence is established. The [offline candidate test](../../server/test-gym-expansion-candidates.js) checks actual disabled guards and provider normalization with a local synthetic transport, including foreign-region exclusion.

Batch A is **not complete**. Its exit requires authenticated read parity and policy/config evidence for each gym, any shared adapter changes demonstrated on existing tenants, and a per-gym acceptance record. Each gym also needs the playbook's linking/renewal/unlinking, timetable, details, credits, bookings/waitlists, favourites/preferences, supported automation, history/calendar/notifications, disabled state, errors and settings rows recorded as verified, waived or blocked. Prior signed-in UI empty states are not wire parity; real booking/waitlist/standby writes remain unverified and were not attempted. Phase 5 separately covers broader verification and staged release.


**Batch A verification and auth scope:** Node 22.23.4 full `npm test` reported `135/135 server suites passed`, `Test Files 139 passed (139)`, and `Tests 1145 passed (1145)`; `npm run build:client` exited 0, with Vite's large-chunk warning. The two disabled entries and their source-matched marks are not user-visible until activation, so no changed runtime UI was browser-verified. [Mariana Tek's public OAuth guide](https://guides.marianatek.com/auth) describes tenant authorization/token paths, client-specific redirect and public-client PKCE; it does not give either gym's actual client ID or redirect registration. The existing UI captures do not establish authenticated consumer request envelopes or renewal. Existing integrations share a public web-client ID; verify each candidate’s actual public integration and tenant-specific callback before configuring them. Members supply only their gym login, not OAuth configuration.


**Batch A candidate replay and OAuth investigation:** the [source-linked audit](../Services/gym-expansion-evidence-2026-11-22/HIGH-PRIORITY-ADAPTER-AUDIT.md#phase-4-batch-a--public-authentication-metadata-and-actual-candidate-replay-7-december-2026) records the bounded official-HTML search and existing adapter's PKCE/refresh behavior. It identifies no verified gym-specific client or callback. The offline public-catalogue replay now uses each actual disabled config, and the existing gym-isolation test passed 25/25; neither proves authenticated parity.


### Phase 4 Batch A — candidate route and acceptance matrix, 7 December 2026

The [per-gym acceptance matrix](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md) records each required coverage row and its limits. The [loopback route test](../QA/gym-preview/batch-a-route-check.cjs) exercises the real timetable route and actual adapters for both disabled candidates using child-only registry overrides, synthetic accounts, fake class transport and a temporary database. It does not establish tenant login or live action parity. Both production registry entries remain hard-disabled.


### Phase 4 Batch A — synthetic account and reservation routes, 7 December 2026

The [per-gym acceptance matrix](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md#synthetic-account-and-reservation-routes-7-december-2026) now records actual profile, credit, booking, waitlist and history route checks for both candidate configs with isolated fake transport, cross-region exclusion and account isolation. This extends local coverage only; authenticated wire parity and refresh, real action/eligibility contracts and complete acceptance remain open.


### Phase 4 Batch A — isolated booking and waitlist routes, 7 December 2026

The [Batch A acceptance record](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md#synthetic-booking-cancellation-and-waitlist-routes-7-december-2026) includes actual route and adapter checks for both candidates under fake provider transport. It records the corrected meaning of `nativeWaitlist` and the limitations of synthetic actions. Tenant auth, actual write contracts and acceptance remain open; both entries remain disabled.


### Phase 4 Batch A — stored credential playbook and public bootstrap, 7 December 2026

The [acceptance correction](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md#stored-credential-playbook-correction-and-1rebel-public-bootstrap-7-december-2026) follows C9: reuse each gym’s legitimate public web client metadata and existing stored-credential Mariana Tek adapter. A separately registered Dibs app is not an established prerequisite. A local mock test verifies real application link, encrypted remembered credentials and reconnect for both still-disabled candidates. The [signed-out browser check](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md#observed-signed-out-sign-in-flows-7-december-2026) identified 1Rebel’s public website client and callback, distinct from the shared web embed. It confirmed KARVE’s first-party sign-in modal. The supported exchange and authenticated compatibility remain open for both; neither client configuration was changed.


### Phase 4 Batch A — KARVE public sign-in entry, 7 December 2026

The [source-linked auth receipt](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md#official-karve-frontend-sign-in-source-7-december-2026) identifies the KARVE website’s same-origin sign-in entry from its own published JavaScript. Its backend and Mariana Tek client configuration remain unverified; no real credentials or login were submitted. The first-party route is not yet evidence of adapter compatibility.


### Phase 4 Batch A — 1Rebel client rejection and official embed discovery, 7 December 2026

The [isolated diagnostic retry](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md#diagnostic-retry-identified-client-rejection--1rebel) reached the observed callback and returned HTTP 401 `invalid_client` during token exchange. Dibs did not link the account or read the profile. This rules out reuse of the observed first-party registration in the attempted flow. It does not establish whether another supported 1Rebel client exists. Mariana Tek's documented [Mariana Tools account-embed lookup](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md#provider-documented-c9-discovery-path-for-both-tenants) gives a specific C9 next step for both tenants. Those tenant pages have not been opened. Both candidates remain disabled.


### Phase 4 Batch A — verified Web Integrations configuration, 7 December 2026

The [official embed trace](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md#official-web-integrations-login-verified-for-both-candidates) proved separate C9-style login paths for 1Rebel and KARVE with the existing shared public client and tenant-specific iframe callbacks. Those values are configured in the still-disabled registry. Offline replay through actual app linking passed both the synthetic success and redacted failure cases. Next: one private, isolated member-run link and profile read per gym using those observed settings. Renewal, real booking and rollout remain separate checks.


### Phase 4 Batch A — live embed linking results, 7 December 2026

The [member-run link checks](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md#member-run-official-embed-results) confirm 1Rebel's initial live token exchange and profile read through Dibs. KARVE returned HTTP 302 after credential submission and the harness stopped before another request. A private KARVE-only check with the safer redirect diagnostics can resolve that step. No credentials were retained, and no rollout or reservation changes were made.


### Phase 4 Batch A — KARVE redirect and 1Rebel renewal preflight

The [latest linking evidence](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md#karve-redirect-recheck-and-1rebel-renewal-preflight) records that KARVE's credential POST redirects to a same-tenant auth path with `next`. Its function remains unknown; the harness still refuses to follow it. For 1Rebel the opt-in renewal harness is offline-verified and ready for one private run covering initial link, refresh, profile, credits and memberships. Both candidates remain disabled.


### Phase 4 Batch A — KARVE browser confirmation and 1Rebel renewal stop

The [latest handoff and diagnostic evidence](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md#karve-browser-handoff-and-1rebel-credential-response-diagnosis) confirms the official KARVE embed reaches Account after member sign-in. Its intermediate auth route and Dibs parity are still unverified. The 1Rebel renewal check stopped at the preceding login POST with HTTP 200 and therefore did not exercise renewal. The local harness can now classify that response without outputting raw page content. Both candidates remain disabled.


### Phase 4 Batch A — public class details and layout coverage

The [public detail checks](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md#public-class-details-and-layout-verification) verified the provider-documented route against one London class per candidate. 1Rebel returned a 20-entry pick-a-spot layout and KARVE returned `layout: null` for its first-come-first-serve class. Both returned HTTP 200 and the actual adapter replayed both sanitized responses in offline tests, rejecting a foreign-region detail. Authenticated eligibility, linking and booking remain separate acceptance tasks.


### Phase 4 Batch A — customer API and paginated account benefits

The [account pagination evidence](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md#customer-contract-audit-and-account-pagination) records the official schema, two sanitized public config observations, and a first-page-only credit regression reproduced in a synthetic app. The bounded same-resource reader now handles credit and membership pages, rejects unsafe links and fails on a broken subsequent page rather than showing a partial balance. Chrome verified the same synthetic 1Rebel and KARVE Home surfaces from 2 to 5 credits. Real account authentication/renewal and eligibility remain independent gates.

### Phase 4 Batch A — live account linking and renewal

The [member-run account checks](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md#member-run-live-links-and-session-renewal-7-december-2026) confirmed Dibs account linking, profile reads and token renewal for both candidates. Both accepted the refresh-token grant and returned the same profile plus credits and memberships without another sign-in. Continue with class eligibility and reservation history reads, local app preference and unlink acceptance, and evidence for each supported booking and waitlist action. Both candidates remain hard-disabled.

### Phase 4 Batch A — spot-map settings capability

Before editing the registry, isolated Chrome Settings showed Preferred Spot Maps for both gyms. The settings renderer enables omitted capabilities by default. The [captured London timetable](../Services/gym-expansion-evidence-2026-11-22/public-release-sample-2026-12-19.json) contains 22 first-come-first-served KARVE classes across Kensington, Chelsea and Victoria. The sampled KARVE detail returned no layout. The same capture contains 247 pick-a-spot 1Rebel classes, so 1Rebel supports the settings surface.

The disabled KARVE entry now sets `spotMaps: false`. [Chrome verification](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md#chrome-app-settings-and-spot-map-capability-7-december-2026) on a fresh loopback origin confirmed the spot-map Settings entry is absent for connected KARVE and remains visible for connected 1Rebel. The flag covers the Settings entry, and individual timetable and booking layouts continue to use provider class data. The observed settings results used a synthetic account.

### Phase 4 Batch A — timetable favourites and gym unlinking

Before the client edit, isolated Chrome verified gym-specific favourites for matching synthetic studio, class ID and time. After unlinking 1Rebel, KARVE and its favourite survived a reload. Unlinking the last gym revealed a phantom `psycle-london: 0 credits available` header chip. The header used the first catalogue entry as a fallback when no linked gym existed.

The [fresh-origin Chrome recheck](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md#chrome-timetable-favourites-and-gym-unlinking-7-december-2026) verified KARVE remains connected after unlinking 1Rebel, then zero gym chips and a signed-in onboarding state after the final unlink and reload.

### Phase 4 Batch A — class eligibility and reservation reads

Both member-run live checks passed [the eligibility and reservation reads](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md#class-eligibility-and-reservation-read-check). Class payment options, upcoming reservations and 90-day history returned HTTP 200 for each tenant. Neither sampled class produced a usable payment option for the member. Positive booking or waitlist behavior, automation, calendar and notifications remain open. Real booking requires an eligible test member and an approved low-risk action or a documented waiver before rollout.

### Phase 4 Batch A — preferred spots and Auto-Book isolation

Before the client edit, Chrome saved a preferred 1Rebel seat and showed one saved spot in its studio settings. Queuing only that 1Rebel class then marked both its and KARVE's matching-ID timetable rows Scheduled. The timetable display used a set of event IDs alone, while the edit action already looked up the queued row by gym and event.

Chrome also confirmed both per-class gyms have disabled weekly-release notification controls. The notification UI's shared message called every non-weekly release rule rolling, including these provider-published per-class release schedules.

### Phase 4 Batch A — calendar event identity

Before the calendar edit, the actual fixture feed returned three events with two unique iCalendar UIDs. The confirmed 1Rebel and KARVE events shared a provider class ID, and the serializer used only the account and class ID. Both events were present in the server feed, but a subscribed calendar could treat them as the same event.

The [calendar and notification checks](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md#calendar-feed-identity-and-notification-settings-7-december-2026) now verify distinct candidate UIDs through the actual loopback iCalendar endpoint, the preserved legacy format, and the corrected weekly reminder settings copy in Chrome.

The [preferences and queue checks](../Services/gym-expansion-evidence-2026-11-22/BATCH-A-ACCEPTANCE.md#chrome-spot-preferences-and-auto-book-queue-isolation-7-december-2026) verified the saved 1Rebel seat, independent Scheduled UI and queue restoration after re-enabling. A scheduler replay reproduced the release-time bug: the empty seat list skipped the booking loop and sent the legacy waitlist request. The scheduler in the last recorded deployed release has the same path, which also applies to queued JAB Recovery classes. The shared scheduler now sends first-come-first-served bookings through the existing slotless adapter method and checks full classes for an eligible open waitlist.

### Phase 4 Batch A — booking evidence and standby decision, 7 December 2026

Paid booking verification is waived. Do not buy credits. Compare the available free endpoint response shapes with the shared Mariana Tek contract and use that evidence and the local write replays as the basis for assuming paid booking works. Mark real paid writes as unverified. A live free booking still requires an eligible class and separate action authorization. Track 1Rebel standby separately in the backlog. Resume rebase and release work after the other agent’s changes are ready.
