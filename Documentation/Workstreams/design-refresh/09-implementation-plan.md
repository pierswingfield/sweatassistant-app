# Design refresh — implementation plan

Branch: `design-refresh`. Spec: [DESIGN.proposed.md](DESIGN.proposed.md). Decisions: [08-owner-feedback.md](08-owner-feedback.md). Areas and quick wins: [05-proposal.md](05-proposal.md). Copy: [06-copy-changes.md](06-copy-changes.md). Banners: [07-banners.md](07-banners.md). Mockups: [mockups/](mockups/).

No deploys in this plan; deploying is the owner's call per Operations/CURRENT.md.

## Rules for every slice
- Before: screenshot in the user's real Chrome at 390×844, light + dark, `dev@psycle.com` mock; clear SW, CacheStorage and IndexedDB first.
- Change → `npm test` green → same screenshots after. One commit per slice.
- Migration: add the new class, move call sites, delete legacy rules in the same slice unless stated.
- Source-scan guards live in `client/src/ui/design-guards.test.js`; prove each can fail (add one offender, see red).

## Slices
| ID | Scope | Implements | Guard / tests |
|---|---|---|---|
| S1 | Tokens: add `--text-display`, `--on-danger`, `--row-booked`, `--row-waitlist`, `--info-ink`, `--text-disabled`, `--press-dim`; fold stray `:root` blocks and `--orb-*` into the token layer; delete 19 dead tokens; collapse aliases; fix undefined `.cr-*`, `--surface-3/1`, `--feature-violet` (quick wins 1, 2, 7) | R0 | every fallback-less `var(--x)` is defined |
| S2 | `.app-setup-link` font inherit; base `.app-input`; Favourites empty copy (08 round 3); Auto-Book "Nothing queued" once (quick wins 3–6) | R0 | favourites-pane test; Auto-Book rendered-once |
| S3 | 12px floor + no uppercase in CSS and inline JS styles | D3 | no font-size <12px, no uppercase |
| S4 | New `.app-btn--*` family (primary, secondary, tinted, ghost, destructive, destructive-strong, sm, lg, block, icon) before BUTTON INTERACTION SYSTEM; migrate 43 `tm-btn*` uses | R3 | no `tm-btn` |
| S5 | Migrate `.app-btn-primary/-secondary/-ghost/-destructive`, `.danger`, `.cancel-confirm` | R3 | names gone |
| S6 | Migrate `.app-btn-mini`, `variant-*`, `.home-favourite-cta`, `.app-onb-*`, `.app-setup-primary`; tint-only `.abtn-success/-error` | R3 | no `app-btn-mini`, `variant-` |
| S7 | Sheet chrome on `.app-ovl*` (56px header, glass header/footer, grabber, `--radius-sheet`); move `.fr-sheet`, `.tm-ovl` | R4 | modal-nav + filter-sheet-history green; no `fr-sheet`/`tm-ovl` |
| S8 | Move `.app-modal*` (setup, Add a gym, booking shell) onto `.app-ovl*`; keep `pinBookingFooter` | R4 | no `app-modal` |
| S9 | Inputs: field/label/helper/inline error (`aria-describedby`), one 44×26 switch, checkbox, segmented | R8 | — |
| S10 | `.app-pill` (tones), state helpers everywhere, `.app-banner` | R11, §3.15 | banner escapes gym name, `role="status"`; no `badge-pill` |
| S11 | Client error mapper; Errors/Other + `api.js` copy rows; error-code check at `main.js:1767` | R13 | — |
| S12 | Optional `spotNoun` on the normalized studio shape (gyms.config + adapters); `seatNoun()` fallback unchanged | D6 | test-no-gym-privilege; mock parity |
| S13 | Client copy, one commit per 06 group | R13 | copy-pinning tests updated |
| S14 | Server copy (providers, server.js, scheduler.js, push) | R13 | server suites; no-hardcoded-app-name |
| S15 | Floor plan: 32px spots, pan/zoom, minimap (spotmap.js + timetable.js) | R1, D12 | spot-rotation, spotmap suites |
| S16 | Booking pinned footer (chips, Auto-Upgrade, one primary, PR #33 Cancel) + booking banners from 07 | R1 | — |
| S17 | Timetable: tinted row actions, booked/waitlist tints, date strip, empty state, Filters badge, filter sheet | R2, D7 | — |
| S18 | Auto-Book (violet removed) | R7, D1 | — |
| S19 | Your Gyms: ⋯ menu, "Log in again" | R9 | — |
| S20 | Settings, Developer items behind Debug Mode | R12, D11 | — |
| S21 | Onboarding + login | R10 | — |
| S22 | Home (banner for 07 item 3) | R14 | — |
| S23 | Teams | R15 | — |
| S24 | History, workout log, Credits (Credits checked read-only on dev.dibs.fit) | R16, R17 | — |
| S25 | **Gated on R5/R6 approval.** My Bookings on PR #33 swipe cards | R5 | — |
| S26 | **Gated.** Header + nav, offline pill, tab dot | R6 | — |
| S27 | **Gated.** Retire `--feat-autoupgrade`, `--cta-*` | R0 | neither name appears |
| S28 | Docs: swap DESIGN.md; move "don't regress" list and 05 §3 items into client.md; delete 7 / trim 3 docs; repoint 31 comments; AGENTS.md invariant 7 (D13 + in-place filter field); Workstreams/README entry | — | — |

## Copy rules
- One 06 group per commit. Find each Before string by text, not line number.
- Keep the 8 rows the owner left unchanged. Hold J1–J9 (06 "needs owner judgement") until the owner rules.
- British spelling, sentence case; Auto-Book, Auto-Upgrade, Quick-Book, Team keep capitals.
- Reuse the existing `{noun}` placeholder; never write "bike"/"spot" into core strings.
- Update copy-pinning tests in the same commit: copy, auth-title-copy, api-credits-by-gym, booking-copy. Add a guard: no emoji in `COPY`.

## Risks
- Invariant 7: S7, S8, S16 keep `openPage`/`pushLayer`/`closePage`; `nav-controller.js` stays the only history writer.
- Invariant 8: new markup in S10, S16, S19 goes through `escapeHtml`; no inline handlers.
- Invariant 1: S12, S14 hardcode no gym.
- `styles.css` is 14,476 lines with 890 `!important`; source order decides ties. Hotspots: button block, PAGE-MODALS (~9549), booking-flow batches (~9746–9897), mobile overrides (3861–5045).
- PR #33 modules (card-swipe, account-menu, install-gate, home-whats-new) are out of scope except class renames.
