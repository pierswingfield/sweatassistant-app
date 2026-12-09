# Design refresh, Phase 1: documentation audit

Read-only audit, 2026-12-07. Scope: DESIGN.md (579 lines), Architecture/client.md, the Workstreams briefs (H-home, PLAN-app-restyling, TEAMS-ONBOARDING-DESIGN, TEAMS-UX-REVISION, PLAN-teams UI sections, HOME-PERSONAL-STATS-ONBOARDING, C9 UI sections), teams-mockups/tokens.css, and the two CSS audits. Code claims come from grep spot-checks of `client/src/styles.css` (14,182 lines now) and `client/index.html`; nothing was run in a browser, so anything about rendered appearance is marked "verify".

Verdicts: KEEP (still right), UPDATE (right idea, wrong or stale detail), REMOVE (delete from DESIGN.md), CONFLICT (contradicts another rule in the docs or the code; needs an owner decision, then one side is deleted).

## (a) DESIGN.md rule table

| Section | Rule (short) | Verdict | Reason | Conflicting source |
|---|---|---|---|---|
| Title | "Psycle App - Design System" | UPDATE | Product is Dibs; retired names used (memory: product name). | AGENTS.md, invariant 11 |
| Intro | Single source of truth; no new colours/components without extending the system | KEEP | Good. But it is not the only truth today (7 briefs hold live rules). | Workstreams briefs |
| 1 | Philosophy: "borrows from Anthropic's product language", warm off-white plus clay | UPDATE | Borrowed-identity framing and the cream + serif + terracotta combination is the "tasteful AI" trap; reword as Dibs's own direction with a stated reason per choice. | Smell checklist |
| 1 | Tokens, not raw values; `color-mix` the only tint idiom | KEEP | Right rule, poorly followed: styles.css has 215 six-digit hex and 85 `rgba(` outside the token blocks. | Code |
| 1 | "Pastel, not saturated": filled buttons = token 65-70% mixed with `#fff`, text mixed with `#000` | CONFLICT | Contradicts 3.6 (solid `--accent-fill` primary) and the code (`.app-btn-primary` is solid accent-fill with `--shadow-card`). Also writes `#fff`/`#000` literals in a "no hex" doc. | 3.6, 6.5, code |
| 1 | Light/dark parity; test light first | KEEP | Right. Add 200% text zoom and reduced-transparency to the same checklist (from the briefs). | |
| 2 | Three-layer theme (`:root` dark, media light, `data-theme` override) | KEEP | Matches code and tokens.css. Note tokens are now declared in 5+ places, which this section does not say. | css-debt-audit s5 |
| 3 | "All tokens live in one block at the top of styles.css" | UPDATE | False now: `:root` blocks at lines 44, 129, 673, 8821, 8842, 10026, 11218; `--orb-*` declared on `#app-helper-container` at 12459. | Code |
| 3 | Contrast numbers come from `scripts/contrast.mjs` | KEEP | Script exists. | |
| 3.1 | Clay is the one brand accent; gym colour only on gym-identifying elements; blue only as `--info` | KEEP | Core of the identity. | |
| 3.2 | Colour table with measured contrast | KEEP | Matches tokens.css values. Trim to name, light, dark, use. | |
| 3.2 | Changelog prose inside the table ("warmed 2026-10-25 (was ...)") | REMOVE | History, not a rule. | |
| 3.2 | Feature identity colours unchanged: plum `--auto*`, violet `--feat-autoupgrade` (`#7c5cdb` / `#b9a2f5`) | CONFLICT | A default-purple feature colour (smell) used 39 times; the onboarding brief says "no violet/blue feature colours". 6.7 also colours Auto Book violet while tokens `--cta-auto` are clay-family. | 6.17, 6.7, tokens `--cta-auto` |
| 3.3 | Level 0 bg, 1 surface + `--shadow-card`, 2 raised, sheet shadow | UPDATE | Home sections now sit on a tonal well (`surface 90% / tone-ink 10%`, 16px radius) with flat tiles; Teams uses tinted translucent cards. Elevation model must name these. | H-home 2026-10-23, Teams brief |
| 3.3 | Dark mode elevation from lighter surface, not shadow | KEEP | | |
| 3.4 | Radii 20/12/8/24/pill | UPDATE | Code and doc carry many off-scale radii (16, 18, 6, 4 in 6.8-6.10). Add the 16px well/orb radii or delete them. | 6.8, 6.9, 6.10 |
| 3.4 | Spacing scale `--space-1..10`; legacy `--gap-*`, `--pad-card`, `--space-panel/filter` "stay until Phase 4" | REMOVE | Legacy tokens have 0 uses (grep); css-debt-audit lists them unreferenced. Adoption of the scale is weak (58 uses vs 470 literal `font-size: Npx`). | Code, css-debt-audit |
| 3.5 | Glass allowed ONLY on bottom nav, sticky top bars, modal headers; cards never glass | CONFLICT | Onboarding, login, Teams hero cards, Home inner cards and About all use glass material by owner approval (6.17, 6.18, "Approved refinement"). 27 `backdrop-filter` declarations in code; Teams cards use `blur(10px)` at lines 12476-12825. | 6.17, 6.18, Teams briefs |
| 3.5 | Status line: "other ~25 `backdrop-filter` declarations are Phase 3-4 work" | REMOVE | Stale status; cssv2-baseline s6 says 44 to 2 at Phase 3, code shows 27 now. Status belongs in CURRENT.md. | cssv2-baseline, code |
| 3.5 | Every glass rule has an `@supports not` opaque fallback; reduced transparency swaps to `--glass-solid` | KEEP | Verified pattern in code (lines 8545, 9195, 11368, 11569). | |
| 3.5 | "Approved setup/Home material refinement" as an owner-approved exception | UPDATE | An exception that now covers half the app is the rule. Rewrite 3.5 as a material system: tinted fill + hairline rim + top highlight, one backdrop plane per widget. | TEAMS-ONBOARDING brief |
| 3.5 | Contrast measurements for glass text (long numeric prose) | UPDATE | Move numbers to an appendix or the contrast script output. | |
| 3.5.1 | Bottom nav: Liquid Glass pill when installed, docked fallback, lens capsule, `--nav-clear` | KEEP | Component spec, accurate. Trim contrast prose. | |
| 3.5.1 | Inactive ink written as literal `#5c4333` | UPDATE | Should name `--nav-ink`. Teams icon is a trophy in code; the Teams UX brief asks for a two-person glyph. Doc must state the trophy. | TEAMS-UX-REVISION |
| 3.6 | Button variants: primary solid accent-fill, secondary surface-2 + border, ghost, destructive | KEEP | The right model; make it the only model. | 6.5, 6.7 |
| 3.6 | 44px minimum hit area; smaller visuals extend with padding | KEEP | | 6.5 mini buttons |
| 3.6 | Label Inter 600 14px | UPDATE | Code primary is weight 700. | Code |
| 3.7 | One focus ring: 2px accent, 2px offset | KEEP | | |
| 4.1 | Inter UI face; Fraunces 500/600 for three roles; no blanket heading rule | KEEP | Matches code comment at line 779. | 10 (anti-pattern row), 6.13 |
| 4.1 | Type-role table (page title 22/26, section 18, hero 26/30, card title 15, body 14, label 12) | UPDATE | Code and briefs use more: Teams page title 28px, onboarding title 26-30 (22-26 short), Teams ready name 36px. Reconcile into one scale with a "display" step. | TEAMS-ONBOARDING brief, code |
| 4.1 | Nothing below 12px | CONFLICT | 6.5 mini 11px, 6.6 debug 10px, 6.9 badge 10px, 6.10 11px, 6.12 th 11px; code has 49 `font-size` of 9-11px. | 6.5-6.12, code |
| 4.1 | Data (times, credits) tabular sans, never decorative serif | KEEP | Good, matches H-home tile work. | |
| 4.1 | Scale tokens `--text-2xl..xs` | UPDATE | `--fs-stat` has 0 uses; 470 literal px sizes remain. | Code |
| 4.2 | 44px tap target; known sub-44 list tracked in baseline | UPDATE | Baseline is a 2026-10-24 snapshot; recompute or drop the pointer. | cssv2-baseline s5 |
| 5.1 | `color-mix` tint idiom with 10/15/20% steps | KEEP | | |
| 5.2 | Pastel button pattern (65% mix with `#fff`, text 100% with `#000`) | CONFLICT | Same conflict as s1; if solid accent-fill is the answer, delete this and keep 5.3. | 3.6 |
| 5.3 | Muted outline for secondary/destructive-secondary | KEEP | | |
| 5.4 | Table row tint 2% / hover 6% | UPDATE | Tables are desktop-only in a mobile-first app; scope it as such. | |
| 6.1 | Card: surface, border, radius-card, shadow-card; hover = border-strong + surface-2 | UPDATE | Hover is meaningless on touch; add "never a card in a card" here (currently only in 6.20) and the well pattern. | 6.20 |
| 6.2 | Modal: `backdrop-filter: blur(30px) saturate(200%)`, overlay blur 10px | CONFLICT | Violates 3.5; mobile modals are full-screen pages anyway. Pick one. | 3.5 |
| 6.2.1 | Mobile: every modal is a full-screen page via `modal-nav.js` | KEEP | Invariant 7. Duplicated verbatim in client.md and AGENTS.md; keep one copy (DESIGN.md) and link. | client.md |
| 6.2.2 | Back navigation: stack, sync/flat modes, edge swipe, one `nav.back()` | UPDATE | Behaviour/architecture, not visual design; it is also numbered after 6.18. Move to Architecture/client.md. | |
| 6.3 | Inputs: height 40px, padding 0 16px | CONFLICT | 44px tap target (3.6) and 16px text to stop iOS zoom (6.18). 40px is the desktop-era value. | 3.6, 6.18 |
| 6.3 | Focus border `--feat-autoupgrade` "for settings" | REMOVE | A violet focus colour contradicts 3.7 (one ring). | 3.7 |
| 6.4 | Tooltips: surface, 16px radius, `blur(20px)`, text `--text` | UPDATE | Hover tooltips on a touch-first app; blur breaks 3.5; 16px is off-scale. Keep the "text is `--text`" rule. | 3.5 |
| 6.5 | `.app-btn-primary` = `--success` (green) "or `--accent`" | CONFLICT | 3.6 says primary is `--accent-fill`; code uses accent-fill. Delete the green option. | 3.6, code |
| 6.5.1 | Tactile buttons, press feedback, `asyncHandler`/`runButton`, explicit outcome results | KEEP | Best-written section: rule, reason, API, reduced-motion. Template for the rewrite. | |
| 6.5 | `.app-btn-mini`: 11px, 4px 10px padding, radius 8 | CONFLICT | Under the 12px floor and the 44px hit rule. | 3.6, 4.1 |
| 6.5 | `.app-action-btn-mini` 36px min height | CONFLICT | Under 44px unless hit area is extended; say so. | 3.6 |
| 6.6 | Semantic variant classes (danger, warning, success, autoupgrade, neutral, debug) | UPDATE | Keep the semantics, drop `variant-debug` (10px) and the violet `variant-autoupgrade`; css-debt-audit flags several as dynamic/uncertain. | 3.2 |
| 6.7 | Timetable buttons: Book/Quick Book `--success`, Auto Book `--feat-autoupgrade`, Waitlist `--orange` | CONFLICT | 3.6 and tokens say Book = `--cta-book` (= accent-fill), Wait = `--cta-wait`, Auto = `--cta-auto` (clay family). Three colour systems for one button row; verify what renders. | 3.6, tokens.css |
| 6.7 | No box-shadow or glow on timetable buttons | KEEP | | |
| 6.8 | Split buttons: 4px container radius, 70%/80% pastel mixes | CONFLICT | 4px is off the radius scale; pastel mix as above. | 3.4, 3.6 |
| 6.9 | `.badge-pill`: 10px, uppercase, 0.4px tracking, radius 4 | CONFLICT | Code is 12px, uppercase, radius 6 (line 1240). Doc is stale and below the floor. Uppercase is a smell. | Code, 4.1 |
| 6.9 | Badge modifiers (yes/no/valid/invalid/available/restricted/not-live/fully-booked) | UPDATE | Many modifiers look like per-screen leftovers; reduce to success/warning/danger/neutral. | |
| 6.10 | `.status-cell`: 11px, radius 6, 1px border | CONFLICT | Under the floor; a second pill style beside 6.9. Merge. | 6.9 |
| 6.11 | Filter bars: `padding: 12px 36px` | UPDATE | Desktop-era gutter. Mobile uses the filter rail and sheet (`fr-*`), which the doc does not describe. | Code |
| 6.12 | Table `th`: 11px, uppercase, 0.5px tracking | CONFLICT | Under the floor; uppercase label smell. | 4.1 |
| 6.13 | Section sub-header: Fraunces 16px 600 | CONFLICT | A fourth serif role; 4.1 allows exactly three. | 4.1 |
| 6.14 | Auto-Book countdown badge states (pending violet, firing warning, success, failed) | UPDATE | Pending uses violet (3.2 conflict); copy for these states leaks internals (see e). | copy.js |
| 6.15 | Heart/bookmark: danger when saved, no glow, 50% when loading | KEEP | | |
| 6.16 | Occupancy minimap dots success/danger; spinner colours | UPDATE | Spinner uses violet; trivial component, fold into spot-map docs. | 3.2 |
| 6.17 | Onboarding: 84px glass hero medallion, Fraunces headline, glass tray, "static warm aurora (clay + ochre radial washes)" | CONFLICT | Superseded by the 7 Nov brief (96/80px Team-orb guide, centred title, short bubble, no hero well). Radial-wash background is the blob/gradient smell. | TEAMS-ONBOARDING brief |
| 6.17 | Onboarding motion: 28px slide, 50ms stagger, spring hero 560ms | CONFLICT | Brief says 12px travel, 25-35ms stagger, total under 450ms, no repeated bounce. | TEAMS-ONBOARDING brief |
| 6.17 | Progress phases and `appOnboardingStep` contract | KEEP | Behaviour; move to architecture. | |
| 6.18 | Login/signup reuse onboarding recipe; keyboard-safe in-flow form; 16px/44px fields | KEEP | Right, and the 44px/16px values are the ones 6.3 should adopt. Aurora wording follows 6.17. | |
| 6.19 | Status-bar band, `--sa-edge`, `--hdr-hide-d`, header collapse (one dense ~600-word paragraph) | UPDATE | Platform behaviour with a decision log inside; move to client.md as a short rule plus a table of tokens; delete the trade-off narrative. `--sa-edge` is real (line 13461). | client.md |
| 6.20 | Feature pages recipe: `featurePage`, bare Home widget sections, one level-1 surface, never card in card, no glass | KEEP | Strong; promote as the general page recipe. | |
| 6.20 | States: `loadingState`, `emptyState`, `statusMessage`; never a "Loading..." line | KEEP | Reaffirmed by the Teams skeleton brief. | |
| 7 | Scrollbars: token-derived thin scrollbars | KEEP | Low value; desktop only. | |
| 8 | Spacing table: panel `24px 36px`, filter bars `12px 36px`, card 14-16 | UPDATE | Mobile Home uses an 8px gutter with rails bleeding to the edge; `--space-panel` has 0 uses. Rewrite mobile-first. | H-home |
| 9 | Motion tokens: 100/180/240/300ms; two easings; transform and opacity only | KEEP | Used (`--dur-page` 15 uses). Add `--ease-spring`, `--dur-slow-header` (520ms) which exist but are undocumented. | Code |
| 9 | "Phase 5 adopts them; existing 23 durations migrate" | REMOVE | Status text; migration is done per the same section. | |
| 9 | "Implemented (Phase 5)" patterns paragraph | UPDATE | Mixes rules and changelog; keep the rules (skeleton not spinner, stagger first 8 rows once, reduced-motion block). | |
| 9 | Skeletons for content, spinners only for in-flight actions | KEEP | | |
| 9.1 | Collapsible gym header (2.4s fade, 5+ gyms ring, 5s return) | UPDATE | Component behaviour with exact timings; belongs beside the header component, not in global design rules. | |
| 10 | Anti-pattern: raw hex/rgba, raw violet/green, inline colour styles | KEEP | | |
| 10 | Anti-pattern: "h3 without serif -> serif on all headings" | CONFLICT | Directly reverses 4.1 and the code comment at line 779. | 4.1 |
| 10 | "Use `--orange` for waitlist"; "violet reserved for Auto-Upgrade" | CONFLICT | Tokens define `--cta-wait` and onboarding forbids violet. | 3.2, tokens |
| 10 | Only `--shadow-card` / `--shadow-sheet` | UPDATE | `--lg-shadow` and orb inset shadows exist by design; list them. | Code |
| 10 | Tooltip body text must be `--text` | KEEP | Duplicate of 6.4. | |
| 11 | File reference table (14 files) | UPDATE | Missing `home.js`, `home-card.js`, `teams-*.js`, `member-features.js`, `async-button.js`, `modal-nav.js`, `nav-controller.js`. Replace with a pointer to Architecture/README. | Code |
| 11 | Note: `panel-layout.css` exists but is not loaded | REMOVE | css-debt-audit says the file is not in the tree; the note invites someone to wire it in. | css-debt-audit s0 |

Counts: KEEP 30, UPDATE 27, REMOVE 6, CONFLICT 20 (83 rows).

## (b) Rules that live only in briefs and belong in DESIGN.md

Onboarding and guide (TEAMS-ONBOARDING-DESIGN):
- Screen order: Back/progress, centred page title, guide, task cards, floating action. Title is a real heading, separate from the bubble.
- Guide orb 96px (80px on short screens); bubble Inter 14/1.4 weight 500, 16-18px corners, max 28-30ch, one short sentence, 6px integrated tail or none.
- Welcome rows: 32-36px tinted icon tile, 14px title, 12-13px description, 10px gap, 12px padding. Never shrink below 12px to fit above the fold; scroll instead.
- Setup widgets: 28px right status column; incomplete = outlined circle with accessible "Not set up"; complete collapses to icon + title + tick; 44px actions; 12px gap, 14px padding; no frosted slab behind nested children.
- A tick appears only after the save succeeds (also in async-button 6.5.1; state it globally).
- Glass switch 44x26 with real checkbox/switch semantics.
- Motion limits: 180/240/300ms tokens, 12px travel, 25-35ms stagger, under 450ms total; no entrance replay on in-step state changes; focus moves to the new heading.
- Keyboard rule: hide suggestions while a text field is focused, tray follows visualViewport, apply safe-area once; physical iOS keyboard needed to accept.
- Placeholder token at 4.5:1 minimum; never reduce whole-input opacity.
- One glass plane per widget; inner tiles use tint + rim + top highlight, not nested blur.

Home (H-home-design-spec, the only absorbed values are below; the file is otherwise a changelog):
- Mobile gutter 8px; horizontal rails bleed to the screen edge while the first card aligns to the gutter.
- Home section = tonal well (`surface 90% / tone-ink 10%`, 16px radius, 8px inline padding) with flat, transparent, square tiles; credit and activity tiles share one centred stack and a 132px minimum.
- Gym identity pair: 24px mark grouped with a 36px portrait; instructor photo sits in a fixed 52px column.
- Section headings are `h3` with page-title typography; 16px between booked cards and the queue row.
- Unknown values show "Unavailable", never 0; confirmed zero shows 0 (invariant 6, but state it as a visual rule).
- Widgets keep their DOM and stale content during refresh; no skeleton flash once data has been shown.
- Today cue is a 1px accent border on a reserved transparent border so geometry never shifts.
- Hide a whole widget (heading and space) when it has nothing to show, but keep an empty state when a user-chosen thing is missing.

Teams and Personal stats (TEAMS-UX-REVISION, HOME-PERSONAL-STATS, PLAN-teams s5):
- Finished rows collapse to roughly half height with a tick; whole row is the tap target with no nested buttons; swipe inside never opens it.
- Edge fades are derived from each scrollport's real overflow state, never unconditional.
- Section gap 20-24px; status labels are Booked / Waitlist / Auto-Book (no "trying for it").
- Member lists switch to a dedicated page above five items.
- Charts: zero-baseline integer axis, straight segments (no spline), each card states its own period, count/percent labels, colour never the only key, text alternative; card 285-310px wide with the next card peeking.
- Copy: wording lives in `copy.js`; labels say "past bookings", not "verified attendance"; exact-copy strings listed in the brief are binding.
- Logo plates: canonical wordmarks, 140x52 plates, 120px settings plate, `gymSquareChip` and the 30px compact selector plate as the only helpers (C9, TEAMS-UX).
- Teams nav icon is a trophy (code and the later brief) and supersedes the earlier two-person request.

PLAN-app-restyling contributes no unabsorbed rules; every Phase 2 type/glass decision is already in DESIGN.md 3-4. Its one durable idea ("no continuous ambient animation in the daily-use app") is not in DESIGN.md and should be.

## (c) Docs or sections to archive or delete once absorbed

AGENTS.md says archived docs stay archived and commit 969a560 removed `Documentation/Archive`, so "archive" means delete and rely on git history.

- `Documentation/Workstreams/PLAN-app-restyling.md`: Phases 1-5 are done in DESIGN.md; "Proposed" status and the BLOCKED line are stale.
- `Documentation/Workstreams/H-home-design-spec.md`: 496 lines of dated progress logs; absorb the Home rules above, then delete.
- `Documentation/Workstreams/TEAMS-ONBOARDING-DESIGN-2026-11-07.md` and `TEAMS-UX-REVISION-2026-11-07.md`: absorb the rules above; the acceptance tables are one-off.
- `Documentation/Workstreams/HOME-PERSONAL-STATS-ONBOARDING-2026-11-08.md`: keep the data-semantics sections only if the feature is still maintained; delete the visual brief part.
- `Documentation/Workstreams/teams-mockups/tokens.css`: a frozen copy of tokens ("verbatim copy of styles.css lines 11167-11215") that will drift; regenerate from code or delete.
- `Documentation/Audits/css-debt-audit.md` and `cssv2-baseline.md`: historical metrics with the old `psycle-` prefix. Move "facts later phases must not regress" (baseline s5) into Architecture/client.md first.
- `PLAN-teams.md`: keep as product spec; strip s5.3-5.4 pixel/behaviour detail once Teams rules are in DESIGN.md. `C9-gym-onboarding.md`: operations playbook, no design rules to absorb beyond logo-plate sizes.
- DESIGN.md sections to relocate rather than delete: 6.2.2 back navigation, 6.19 status-bar band, 9.1 gym header, 6.17 progress contract.
- `client.md` overlaps: modal-nav paragraph duplicates DESIGN.md 6.2.1; "Mobile/iOS layout uses fixed dimension layout" (1080px root panel, 28px radius) and "Inline styles everywhere" are stale debt notes (CSS audit shows the root is `app-` and inline styles are partly migrated).

## (d) Documentation versus code (grep spot-checks)

Documented but not followed:
- Raw values: 215 six-digit hex and 85 `rgba(` in styles.css despite "never write hex"; 470 literal `font-size: Npx` against 58 uses of `--space-*`.
- 881 `!important` (DESIGN says nothing; client.md accepts it). 744 selectors still anchored on `#app-helper-container` (css-debt-audit).
- 12px floor: 49 declarations at 9-11px (e.g. `.fr-initials` 10px, `.tm-wday-name` 10px, `.app-about-eyebrow` 10px).
- Glass-only-on-nav: 27 `backdrop-filter` declarations, including Teams cards at `blur(10px)` and `blur(14px)`.
- Undefined tokens still referenced: `--surface-hover`, `--surface-3`, `--brand`, `--surface-1` (3 uses); flagged in css-debt-audit and not fixed.
- Unused tokens: `--font-mono`, `--fs-stat`, `--space-panel`, `--gap-section`, `--pad-card` have no `var()` uses.
- Heading serif: DESIGN s10 says serif on all headings; code has no blanket rule, so s10 is simply wrong.
- Serif count: DESIGN allows three roles; code declares `font-family: var(--font-serif)` 23 times (onboarding ready-name 36px, Teams titles).

In code but not documented:
- `--lg-*`, `--orb-hi/lo`, `--tone-ink`, `--ease-spring`, `--dur-slow-header`, `--sa-edge`, `--effort-1..5`, `--home-rail-bleed` are real tokens with no table row (some appear in prose only).
- The `tm-*` Teams component family (744 uses) and `home-widget` wells have no component entries; 6.20 covers only a part.
- Filter rail and sheet (`fr-*`), mobile segmented CTAs (`app-mobile-seg`), swipe-reveal rails (`ab-rail-*`) are the real mobile patterns and have no DESIGN section.
- Gradients on cards: `.app-about-tour` and `.app-about-feature` use `linear-gradient`; line 12682 uses a 135deg accent gradient.
- Home widgets are `padding:0; background:transparent` at lines 2274 and 2361, then re-skinned as wells at 10406; the earlier blocks are dead weight that confuse a reader.
- Doc says Teams nav is a two-person glyph; `index.html:909` draws a trophy.

## (e) Smell flags

1. Uppercase micro labels: 46 `text-transform: uppercase` declarations. DESIGN.md prescribes it in 6.9 (badges) and 6.12 (table headers); code adds eyebrows and kickers (`.app-setup-eyebrow`, `.app-about-eyebrow` 10px, `.tm-kicker`, `.tm-list-section`, `.tm-wday-name`). No mono face is used (the `--font-mono` token is unreferenced), so this is the uppercase half of the "eyebrow" smell only. The onboarding brief also says "Eyebrow is optional and subordinate"; make it "none".
2. "Tasteful AI" trap: DESIGN.md s1 describes the system as borrowed from Anthropic's product language, and the combination is cream paper `#f6f1e8`, Fraunces serif headlines and a terracotta/clay accent. The only counterweights are the dark default theme, Inter UI face and gym brand colours. Treat as a flag to resolve with the owner, not a defect.
3. Emoji decoration in shipped copy: `copy.js` has 27 emoji characters, including toasts ("Push notifications enabled successfully!" bell, "Quick-booked!" party), tips (lightbulb), and status lines (check, target, clipboard). PLAN-teams prescribes "All done for today" with a trophy emoji, an emoji badge on the mascot, and an optional Team emoji. The briefs say "no emoji" for About and onboarding, so docs conflict.
4. Gradients and blobs: DESIGN 6.17 prescribes a "warm aurora (clay + ochre radial washes)"; code has 38 `linear-gradient`, 21 `radial-gradient`, three at 135deg (lines 12682, 13034, 13640). Violet `--feat-autoupgrade` is a default-purple accent used 39 times.
5. Copy that leaks implementation: "Planning: attempting slots [...]", "Attempting slot {slot} ({kind})", "Firing...", "No cached data available/No cached timetable available", "Clear local session tokens" (copy.js lines 321, 417-419, 438, 652, 1325). The H-home spec also shows `Auto-Book queue: 2 Pending`. DESIGN.md has no copy rule at all.
6. Nested cards and uniform bordered grids: 6.20 forbids card-in-card for feature pages only; About uses three identical bordered cards that the briefs themselves call out ("three identical plain cards"); the earlier About had an eight-card feature catalogue. Add the rule to 6.1 and test on About, Settings and Teams manage.
7. Fake status pills: no LIVE/ACTIVE/SYNCED string found; one `membershipActive: 'Active'` is real state. The in-class "now" pill and the Teams "In class now" pill are time-derived, so they pass. No flag, recorded as checked.
8. Performative marketing copy inside the app: PLAN-teams s5.8 landing text ("Bring your workout plans out of the group chat") and the welcome-concierge bubbles ("I'm your boutique fitness concierge!") are marketing voice in product chrome. Landing copy is fine; in-app guide copy should state the task.

## (f) Open design questions for the owner

1. Should Auto-Book and Auto-Upgrade keep a violet identity, move to clay-family tints (`--cta-auto`), or take a non-purple colour? Onboarding already says "no violet".
2. Is the owner-approved glass on onboarding, login, Teams and Home inner cards a permanent material (rewrite 3.5 around it) or a temporary exception to unwind (and delete the Teams blur)?
3. Primary and Book buttons: solid clay fill (3.6, code) or the pastel green/violet/orange family in 6.7? One answer deletes 5.2, 6.7, 6.8 and half of 6.6.
4. Is the 12px type floor hard? If yes, badges and table headers move to 12px sentence case (uppercase dropped); if no, state the exception list.
5. Logo marquee: the 7 Nov brief wants one 4.5s pass then static; the 8 Nov brief wants a continuous linear loop with tap-to-pause. Which is the product, given the restyling plan says "no continuous ambient animation"?
6. Should the cream + Fraunces + clay identity stay as-is, or is the refresh the moment to differentiate it (e.g. sans-only headings in-app, serif reserved for the logo and Home greeting)?
7. Emoji: remove from shipped copy and the Teams mascot badge, or keep as a deliberate brand voice?
8. Which doc is the single source: fold briefs into DESIGN.md and delete them, or keep a thin DESIGN.md that links to component specs (Teams, Home, Onboarding)?

Tally of the rule table (83 rows): KEEP 30, UPDATE 27, REMOVE 6, CONFLICT 20.
