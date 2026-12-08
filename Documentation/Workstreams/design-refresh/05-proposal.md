# Design refresh, Phase 5: proposal for owner review

Synthesis of [01-doc-audit](01-doc-audit.md), [02-design-language](02-design-language.md), [03-mobile-walkthrough](03-mobile-walkthrough.md) and [04-copy-audit](04-copy-audit.md). The proposed replacement for `Documentation/DESIGN.md` is [DESIGN.proposed.md](DESIGN.proposed.md) (under 320 lines, down from 579). All thirteen owner decisions below are DECIDED (08-owner-feedback.md closes D1 to D13), and the proposed doc states only the final answer, marked there as "(owner decision D#)". The base was rebased on master 7c51bed after PR #33 ("What's New, mobile polish, nav account menu, install gate"), which merged after the audit.

**Out of scope for this refresh:** the UI that PR #33 added (the What's New Home card, the nav account menu, the install gate, and the My Bookings swipe cards and action rail) has no mockups and no R-area entry; it was not audited in a browser and is not redesigned here. **Deferred:** a landing page (dibs.fit) copy sweep, after this refresh.

## 1. What changes and why

- **One doc, mobile-first.** DESIGN.md is rewritten around the 390px viewport and the language Home, Teams, Workout log and Class history already use (02 §a). The seven briefs that hold live rules are folded in and deleted, and behaviour sections (back navigation, status-bar band, header collapse, nav mode) move to `Architecture/client.md`. All 6 REMOVE rows from 01 are gone, and each of the 20 CONFLICT rows has one answer.
- **One of each component.** One button family (`.app-btn` with the `.tm-btn` values, six variants, radius 12, 44px) replaces 11 families (02 §a3, 03 cross-screen 1). There is also one sheet chrome in place of three (`.app-modal*`, `.tm-ovl`, `.fr-sheet`), one input and one switch in place of three of each, one pill, and one set of empty, loading and error states in place of three treatments.
- **The LLM-UI smells are banned by name.** These are violet, uppercase eyebrows, sub-12px text, gradients and aurora washes, nested cards and uniform bordered grids, status pills on static states, emoji, hints that restate their button, and disabled buttons labelled with instructions (01 §e, 03 smell hits, 04 §2-5).
- **Calmer identity.** Clay is the only accent, Fraunces stays as used today (titles, section headers, figures), glass is limited to floating chrome, and Home tiles keep today's tonal gradient while class cards stay distinct widgets.
- **Fewer banners.** Owner direction: show information through UX wherever possible, often without text. [07-banners](07-banners.md) classifies 31 banner surfaces after PR #33 deleted three (REMOVE 7, REPLACE 15, DEMOTE 8, KEEP 1); the proposed doc gains §3.15 Status and feedback (element state, then inline status, then toast, then banner) with the single `.app-banner` spec, and "State on the element, not a banner" in the Don't list.
- **Copy gets rules.** A Voice & copy section adds sentence case, British spelling, a glossary that settles 13 competing term sets, no persona, no marketing and no leaked internals (04).

## 2. Owner decisions

**D1. Auto-Book and Auto-Upgrade colour. DECIDED: drop violet; clay family, told apart by icon and label.**
- Recommended: drop violet. Use the clay family and tell the two features apart by icon and label. Home already renders this way because `--feature-violet` is undefined.
- Alternative: keep violet, but only on Auto-Upgrade surfaces, and take it off debug, refresh and spot-map chrome.
- Evidence: 02 §d1 (89 references, zero in modern areas), 03 Auto-Book (solid purple banner `rgb(90,62,99)`) and booking modal (violet helper).

**D2. Glass scope. DECIDED: Option A, glass only on floating chrome:** the bottom nav, sticky top bars, the onboarding action tray, and the header and footer of pages and sheets (the body scrolls under them). Cards, rows, tiles, sheet bodies, popovers, the login form and Teams orbs are solid. R4 compared glass and solid sheet headers and footers; its note leaned toward solid headers and footers (B), and the owner chose A. The footer's 12px helper text must stay at 4.5:1 over coloured spots, so the footer fill is tuned for that worst case.
- Chosen: glass on floating chrome (the bottom nav, sticky top bars, the onboarding action tray, page and sheet headers and footers). Onboarding body cards, the login form, sheet bodies, overlays and Teams orbs become solid. Glass over a flat page refracts nothing, and the aurora wash that gave it something to show is banned.
- Alternative: keep the owner-approved glass on onboarding, login and Teams hero objects, together with a warm background wash.
- Evidence: 02 §d2 (about 12 distinct selectors, none on cards), 01 rows 3.5 and 6.2, 03 onboarding.

**D3. The 12px floor and uppercase. DECIDED: hard 12px floor, no uppercase.**
- Recommended: 12px is a hard floor with no exceptions, covering bottom-nav labels, chart axes, avatar initials and spot numbers. Uppercase is banned outright, including the single kicker recipe.
- Alternative: allow an exception list for chart axes and initials (10-11px), and keep one uppercase kicker (12px, 700, 0.08em).
- Evidence: 02 §d3 (50 declarations under 12px, 46 uppercase rules), 03 Home, Timetable, My Bookings and Auto-Book.

**D4. Fraunces. DECIDED: Option B, keep Fraunces as used today** (titles, section headers, figures). The recommendation and alternatives below are the record of what was weighed; the owner's choice was the first alternative, (a).
- Recommended: keep Fraunces for two roles only, the page title (one per screen) and display (28px: onboarding titles, Team ready, Teams pitch). Section headers, card titles and hero figures move to Inter.
- Reasoning:
  - Cream paper, a serif on every heading and a terracotta accent together read as the generic "tasteful AI" template (01 §e2).
  - Section headers are the most frequent heading, so a serif there does the most to create that impression.
  - Home is the screen 03 rates closest to the target, and it already uses Inter 18px section headers (`.home-widget-title`).
  - Figures are data, and the current DESIGN.md says data is never set in a decorative serif.
  - One serif moment per screen keeps a recognisable Dibs voice at almost no cost, and the font still loads for the logo-adjacent titles.
- Alternatives: (a) keep the three current roles (page, section, hero figure); (b) drop Fraunces entirely and save a font request, which gives a plainer, more generic look.
- Evidence: 01 rows 4.1, 6.13 and 10, 02 "Other findings" (Teams serif 19px vs Home sans 18px vs My Bookings 22px).

**D5. Onboarding logo marquee. DECIDED: keep the continuous loop.**
- Recommended: keep the continuous loop as built. It runs only in onboarding, can be paused by tap, hover, focus or reduced motion, and so does not break the "no ambient animation in the daily-use app" rule. Delete the "one 4.5s pass" text from the brief.
- Alternative: one pass, then static (`iterations: 1`), with the pause control removed.
- Evidence: 02 §d4 (`gym-logo-strip.js`).

**D6. The canonical term for the place you take in a class. DECIDED (owner ruling).**
- Ruling: "spot" is the generic term. A studio that uses bikes says "bike" ("Bike 53", "Book selected bikes"). The noun comes from gym or studio data or `gyms.config.js`, never a hardcoded gym name in core (AGENTS.md invariant 1), with "spot" as the fallback when the data has no noun.
- Effect: the glossary in DESIGN.proposed.md §4 is updated; R1 and R13 copy follow it. Implementation needs a per-studio noun field, which is a server and config change, so it is tracked in R1, not in this doc pass.
- Evidence: 04 glossary (spot 187, slot 38, seat 13, bike 3), 03 booking modal.

**D7. Timetable row action weight. DECIDED: tinted per-row actions; solid primary only for the booking sheet's main action.**
- Recommended: per-row actions (Book, Quick-Book, Auto-Book, Join waitlist) use the tinted button (accent at 10%, accent text). The solid primary is kept for the one main action in the booking sheet.
- Alternative: keep a solid clay primary on every row.
- Evidence: 03 Timetable ("a wall of identical primaries").

**D8. Button shape. DECIDED: Option A, radius 12 for every button;** pills only for chips and switches. R3 built both; the `--pill` modifier does not exist.
- Recommended: radius 12 for every button. The pill shape belongs to chips, pills and switches only.
- Alternative: allow a pill modifier for standalone CTAs (login, Home "See full timetable", Teams).
- Evidence: 03 Login (pill 16px/700 vs signup 12px/600), Home (two CTA treatments), cross-screen 1.

**D9. Tile material on Home and stats. DECIDED: Option B, Home tiles stay as today** (tonal gradient with inset highlight); class cards stay visually distinct widgets. The recommendation below (flat tonal tiles) was not taken.
- Recommended: tiles are flat tonal fills (`--tone-ink` 5% into `--surface`, radius 12), with no gradient highlight, border or shadow.
- Alternative: keep the `--orb-hi` gradient highlight and rim on Home tiles.
- Evidence: 02 §a2 and "Other findings", 03 Home (three levels deep, radius 14).

**D10. Persona and emoji. DECIDED: no persona voice and no emoji in app copy, with one carve-out: onboarding keeps its first-person "I" voice** (owner ruling on 06 rows 2, 3, 4, 6 and 9).
- Recommended: no "I" voice and no emoji in app-authored copy. The mascot stays as an illustration, and a user-chosen Team emoji stays as user content.
- Alternative: keep the concierge guide voice and celebration emoji in success toasts.
- Evidence: 04 §2 and §4 (33 marketing and 25 emoji hits), 01 §e3 and §e8.

**D11. Developer tools in Settings. DECIDED: Developer section behind Debug Mode** (the Debug Mode list in 06 is approved). Profile explorer stays a member feature (not yet working across all gym adapters) and "metafields" stays user-facing.
- Recommended: put Debug Mode, Profile Explorer, raw JSON, config import/export and Test notifications in a Developer section that shows only when Debug Mode is on (or for admins).
- Alternative: leave them visible to all users with friendlier copy.
- Evidence: 03 Settings General, 04 notes for the design pass.

**D12. Floor-plan spot size. DECIDED: at least 32 x 32px, 12px numbers, pan and zoom.**
- Recommended: spots are at least 32 x 32px with 12px numbers. A studio that cannot fit at 390px pans and pinch-zooms instead of shrinking.
- Alternative: fit to width at 28px and rely on zoom.
- Evidence: 03 booking modal (40 spots at 40 x 28, 10px text).

**D13. Bottom sheets and invariant 7. DECIDED: keep the bottom sheet as a documented exception** (`pushLayer`: short choice, no text entry, nothing opened further). AGENTS.md invariant 7 says every modal is a full-screen page on mobile via `modal-nav.js`, but the proposal (§3.7) keeps a bottom-sheet variant.
- Finding: `pushLayer` in `client/src/ui/modal-nav.js` already exists and ships. It pushes a layer entry on the back stack through `nav.push` (so hardware back, the iOS edge swipe and Escape close it via `nav.back()`, and `nav-controller.js` stays the only history writer), with optional scroll lock. Current callers are the filter sheet (`filter-rail.js`), share sheet (`share-sheet.js`), spot setup (`spot-setup.js`) and the booking summary (`timetable.js`). The invariant's text is already looser than the code.
- Chosen (was the recommendation): keep the bottom sheet as a documented exception, limited to a short choice that fits in 86% height, needs no text entry and opens nothing further. It is already shipped, history-correct and matches the platform idiom for pickers; everything else stays a full-screen page via `openPage`.
- Alternative: no exceptions. Convert filter and share to full-screen pages, and retire the sheet variant from §3.7, which loses the quick-dismiss feel for two-tap choices and costs work in R4.
- AGENTS.md wording change (draft; AGENTS.md is not edited in this pass, apply it in the commit that swaps DESIGN.md in): replace "Every modal is a full-screen page on mobile via `client/src/ui/modal-nav.js`" with "Every modal is a full-screen page on mobile via `openPage` in `client/src/ui/modal-nav.js`, except a short-choice bottom sheet (no text entry, nothing opened further) via `pushLayer`; both register on the back stack, and `nav-controller.js` is the only history writer." The DESIGN.md §6.2 pointer and the client.md modal bullet need the same exception.
- Amendment (R2 filter sheet): the filter sheet holds an instructor search field that narrows its own list in place (`filter-rail.js`, `instSearching`) and commits nothing, so the variant rule reads "no text entry except an in-place filter field" (DESIGN.proposed.md §3.7). Draft invariant 7 below needs the same four words if the owner wants AGENTS.md to match.
- **Draft invariant 7, full text for AGENTS.md:** "7. **Every modal is a full-screen page on mobile via `openPage` in `client/src/ui/modal-nav.js`, except a short-choice bottom sheet (no text entry, nothing opened further) via `pushLayer`; both register on the back stack, and `nav-controller.js` is the only history writer.** → [client.md](Documentation/Architecture/client.md), DESIGN.md §3.7." (Keeps the original length: one line.)

## 3. Docs to delete or archive after the swap

AGENTS.md says "archive" means delete and rely on git history (01 §c).

**Move first** (into `Documentation/Architecture/client.md`, each as a short rule):
1. DESIGN.md 6.2.2 back navigation (stack, sync and flat modes, edge swipe). `client/src/nav-stack.js:1` points at DESIGN.md "Back navigation", so repoint it.
2. DESIGN.md 6.19 status-bar band, `--sa-edge`, `--hdr-hide-d` and short-page header collapse. Keep the rule and drop the trade-off narrative.
3. DESIGN.md 9.1 collapsible gym header timings.
4. DESIGN.md 3.5.1 nav mode detection (`html.nav-glass` / `nav-docked`, `?nav=`, lens publishing).
5. DESIGN.md 6.17 onboarding progress phases and the `appOnboardingStep` contract.
6. `Audits/cssv2-baseline.md` §5, the facts later phases must not regress.

**Also in the same change:**
- Delete the stale client.md bullets "Mobile/iOS layout uses fixed dimension layout" and "Inline styles everywhere".
- Repoint the section references in code comments: 23 in `styles.css` and the comments in `main.js`, `nav-stack.js`, `async-button.js`, `onboarding.js`, `teams-ui.js`, `teams-create.js`, `timetable.js` and `scripts/contrast.mjs`.

**Delete (8):**
1. `Workstreams/PLAN-app-restyling.md`. Its one unabsorbed rule (no ambient animation) is now in §2.8.
2. `Workstreams/H-home-design-spec.md`. The Home rules are in §2.5, §3.6 and §3.9.
3. `Workstreams/TEAMS-ONBOARDING-DESIGN-2026-11-07.md`. The rules are in §2.8 and §3.14, and D5 settles the marquee.
4. `Workstreams/TEAMS-UX-REVISION-2026-11-07.md`. The rules are in §3.5, §3.12 and §3.13.
5. `Audits/css-debt-audit.md`.
6. `Audits/cssv2-baseline.md`, after item 6 of the move list.
7. `Audits/cssv2-spinner-audit.md`. The rule "skeleton, not spinner" is in §3.9.
8. `Documentation/DESIGN.md`, replaced by DESIGN.proposed.md.

**Trim (3):**
- `Workstreams/HOME-PERSONAL-STATS-ONBOARDING-2026-11-08.md`: delete the visual brief and keep the data semantics.
- `Workstreams/PLAN-teams.md`: strip the pixel and behaviour detail from s5.3-5.4.
- `Workstreams/teams-mockups/tokens.css`: regenerate from `styles.css` while the mockups are in use, and delete it with the mockups once the R13 Teams mockups replace them.

## 4. Mockup backlog (ranked)

Ranking is user impact × distance from the modern language at 390px. Cross-cutting items are their own entries. **R0 is a prerequisite** for every row below it: it puts the token layer the proposed doc names in place.

**R0. Token layer (S).**
- Add `--text-display` (28), `--on-danger`, and the row tints `--row-booked` and `--row-waitlist` (DESIGN.proposed.md §2.2).
- Move the stray `:root` blocks and `--orb-*` into the token layer.
- Delete the 19 dead tokens (02 §c1).
- Collapse the aliases `--cta-book`, `--accent-btn-bg`, `--on-accent-button`, `--on-accent`, `--page-title-size` and the four glass families (02 §c2).
- Retire `--feat-autoupgrade` and `--cta-*` after R1-R6.

**R1. Booking sheet and floor plan (L).**
- Screens: class detail / booking modal, spot map, quick-book setup ("Set your preferred spots").
- Problems: legacy `.app-modal*` chrome with three nested bordered boxes; spots 40 x 28 with 10px text; an uppercase "SET UP ONCE PER STUDIO" eyebrow; an Arial secondary button; 11px step labels (03 booking modal, quick book setup); "slot", "seat" and "floor map" copy (04 §6).
- Change: sheet chrome (§3.7), one card with tonal tiles, spots per §3.11 and D12, clay current-spot state, the primary as a `-block` footer button, and "spot" copy.
- Verify during mockup: the quick-book confirm sheet.
- Rebased on PR #33: the purple "Set up spots" banner and the preferred-spots helper are already gone (07 items 4 and 6), controls are pinned to the card's bottom edge with a text Cancel, and the regular flow says "Selected spots". R1 builds on that and does not redo it.
- Banners ([07-banners](07-banners.md)): remove or replace the booking-sheet notices (5, 9, 12, 13, 14, 17); shared-map and Quick-Book banners become a map caption with an info popover (7, 8, 24); the primary button carries offline and credit state (2, 9).

**R2. Timetable list and filter rail (L).**
- Screens: timetable, search, filter rail, day strip, row overflow menu.
- Problems: a solid primary on every row; (the Filters 82 x 32, Search 32 x 32 and gym 28 x 28 problems are fixed by PR #33's 44px search field and `.tm-chip` rail chips); 11px day names; uppercase discipline tags; a ≡ icon that the copy calls "⋯" (03 Timetable).
- Change: tinted row actions (D7), 12px sentence-case tags and day names, an SVG overflow icon, and two new row states: a subtle green row background for booked classes and a subtle non-green tint for waitlisted classes (owner round 1; tokens `--row-booked` and `--row-waitlist` in DESIGN.proposed.md §2.2). Rebased on PR #33: rail chips and the search field already follow §3.3; the row is now a three-line card with a floating action rail.
- Verify during mockup: the Auto-Book per-class setup form, and the possible stale list after a day jump.
- Banners ([07-banners](07-banners.md)): the filtered overlay becomes a count badge on the Filters chip plus removable chips (15); the offline strip becomes a header pill (1).

**R3. Button family consolidation (L, cross-cutting).**
- Screens: every screen.
- Problems: 11 families, radii 8/10/12/999, heights 36/40/44/48, weights 600/700, gradient onboarding primaries, washed-out disabled clay on dark (02 §a3, 03 cross-screen 1, workout log).
- Change: `.app-btn` with the §3.1 family (primary, secondary, tinted, ghost, destructive, destructive strong; sizes sm 36 with a 44 hit area, default 44, lg 48; modifiers `--block`, `--icon`; the async layer with tint-only, borderless success and error states) and the per-screen overrides deleted. The mockup also settled the pressed token (`--press-dim: brightness(.92)`) and `--text-disabled`, which lifts dark disabled text from 4.26:1 to 4.61:1 on `--surface`. `.app-btn-mini`, `variant-*`, `.home-favourite-cta`, `.app-onb-*` buttons and `.app-setup-primary` map onto it.

**R4. One sheet and modal chrome (M, cross-cutting).**
- Screens: booking modal, setup page, Add a gym, Teams create, Log workout, filter sheet, share sheet.
- Problems: three chromes and three close controls, a text "✕" at 32 x 32, radius 22 and an `rgba(0,0,0,.55)` overlay on `.fr-sheet` (03 cross-screen 2).
- Change: §3.7. Two variants: Page via `openPage` (titled task, text entry, map, commit action) and Bottom sheet via `pushLayer` (short choice, no text entry, nothing opened further), per D13 (decided). Mobile page title is Fraunces 600 16 after the back chevron (D4: Fraunces as used today); header and footer are glass (D2); grabber 36 x 4; one optional trailing action.
- Banners ([07-banners](07-banners.md)): confirm-sheet first line replaces the remove warning (25); the purchase confirm carries the credits risk text (21); booking errors become danger toasts (19).

**R5. My Bookings (M).**
- Screens: Combined view, booking cards, the Auto-Book queue bar, Share.
- Problems: uppercase dates and spot chips; chips 69 x 23; Edit 57 x 28; History and Share 36px; legacy 12px-radius `.ab-card`; a full-bleed gym slab instead of the gym plate; a header flush at 0px; a "0" badge (03 My Bookings).
- Change: cards per §3.4, gym plate, pills per §3.3, 44px actions, hidden zero counts.
- Verify during mockup: the Separate view and the Combined/Separate control.
- Rebased on PR #33: cards swipe left to reveal an action rail, a 20px more glyph replaces Edit, and the discipline chip sits before the class name. Re-check the problem list below against the new cards before any R5 mockup; none of it was audited in a browser after PR #33.
- Banners ([07-banners](07-banners.md)): remove or replace the upgrade-editor banner (16), group hint (17) and guest warning (18); clash row status (11); error toast (19).

**R6. Header and bottom nav (S).**
- Screens: every screen.
- Problems: 10px nav labels (`!important`); header gym chips 56 x 28 with 11px text; 10px account initials; two gym-chip components; weak chip edges in dark (03 Home, header switcher).
- Change: 12px labels, one gym identity (§3.3), 44px hit areas.
- Banners ([07-banners](07-banners.md)): offline header pill (1) and a tab dot for gym reconnect (3).

**R7. Auto-Book dashboard (M).**
- Screens: queue banner, queue, history, empty state.
- Problems: a solid purple banner; uppercase 12px labels and button text; "Nothing queued" said twice; a bordered empty box with no action; radius 16 vs 20 (03 Auto-Book); engine-narrating copy such as "Firing…" and "Attempting slot" (04 §1, §4).
- Change: a card with an Inter hero figure, clay (D1), an empty state per §3.9, and a copy rewrite.
- Verify during mockup: the per-class setup form.
- Banners ([07-banners](07-banners.md)): the solid purple Auto-Book banner becomes a countdown card (20); credit and clash warnings become element and row state (10, 11).

**R8. Inputs, selects, switches and checkboxes (M, cross-cutting).**
- Screens: Add a gym, login and signup, Settings General, gym settings, share, feedback, guest fields.
- Problems: Add-a-gym inputs at browser defaults; three switch geometries (36 x 20, 44 x 26, 48 x 28 green); uppercase login labels; native 20-22px checkboxes in bordered boxes; 13px `!important` guest fields (02 §b, 03 cross-screen 3).
- Change: §3.8.

**R9. Your Gyms, gym detail and Add a gym (M).**
- Screens: Settings > Your Gyms, the per-gym page, Add a gym.
- Problems: 36px mini buttons; platform ids ("marianatek", "codexfit") as visible text; "Your Gyms" shown three times; a ✓ plus a "Connected" pill on every row; "Auto-Upgrade Engine" and "Polling" copy; a dense "Remember your gym login" panel (03 Your Gyms, gym detail; 04 §1).
- Change: list rows with trailing actions, one title, status only when it needs attention, glossary copy.
- Banners ([07-banners](07-banners.md)): the reconnect state lives on the gym row (3) and a status glyph replaces the history coverage line (30).

**R10. Onboarding, login and signup (M).**
- Screens: intro, gyms, name, features, login, create account, reset.
- Problems: a uniform grid of five bordered perk cards; concierge copy; feature cards whose button restates the title; a disabled button labelled with an instruction; a "Recommended" pill; gradient primaries; an uppercase eyebrow; the footer overlapping the last card at 757px; a repeated encryption paragraph; 17px-tall text links (03 onboarding, login; 04 §2).
- Change: §3.14 with list rows, solid surfaces (D2), flat primary, task copy (D10; onboarding keeps its first-person voice), 44px links. The install step is now the PR #33 install gate (out of scope, see the top of this file).
- Verify during mockup: the login and create-account steps (the auth-choice step was removed by PR #33).
- Banners ([07-banners](07-banners.md)): remove the onboarding success banner (27); the remember notice becomes a helper line (34).

**R11. Pills, tags and empty, loading and error states (M, cross-cutting).**
- Screens: Favourites, Auto-Book, All exercises, Workout log, Share, Settings, Feedback.
- Problems: three empty-state treatments; a bare-text Favourites empty state; uppercase `.badge-pill` with 11+ modifiers; "Beta", "Recommended" and "Unverified" pills; a status pill duplicating the text below it (03 toasts/empty, share; 02 §b).
- Change: §3.3 and §3.9 helpers everywhere.
- Verify during mockup: the error states (failed load, gym problem, offline), which were not reached.
- Banners ([07-banners](07-banners.md)): empty, loading and error states stay as widgets (29); Beta, Edit and Auto pills replace banners (13, 21, 23).

**R12. Settings sub-pages (M).**
- Screens: General, Notifications, Calendar Sync, Account, About, Send Feedback, Privacy.
- Problems: "Timetable Prefetch Range", "raw API diagnostics" and "Push Subscription Status" copy; hints restating buttons (Calendar Sync, Notifications); legacy 10px-radius full-width buttons; Title Case danger actions; a 10px uppercase About eyebrow and marketing hero; nested About cards; a "Beta" badge and four bordered type tiles on Feedback (03 Settings; 04 §1, §3).
- Change: rows with switches, the Developer section (D11), destructive variants (§3.1), copy from 04.
- Banners ([07-banners](07-banners.md)): edit-mode pill (23), spot-map banner removed (24), notification help becomes a settings row (26).

**R13. Copy and error mapping (L, cross-cutting).**
- Screens: all toasts, errors and push notifications.
- Problems: 495 hits, including 183 leaks and 117 unhelpful errors; 123 call sites render `err.message` raw (04).
- Change: a client error mapper, then the `copy.js` rewrite per §4. Fold each area's strings into its R item where one exists.
- Banners ([07-banners](07-banners.md)): toast rules for banner-to-toast cases (1, 19), and the strings behind REMOVE items are deleted.

**R14. Home and personal stats (S).**
- Screens: Home widgets, the stats carousel.
- Problems: tiles three levels deep at radius 14; 7 x 7 pager dots; 11px axis labels; near-uniform "Busiest days" bars; two CTA treatments; the Psycle chip fading into the dark card (03 Home).
- Change: keep today's tile material (D9 B), 12px axes, 44px pager targets, one CTA treatment (radius 12, D8).
- Banners ([07-banners](07-banners.md)): the single `.app-banner` for gym reconnect replaces the connections widget card (3).

**R15. Teams (M).**
- Screens: pitch, create, dashboard, manage, today, join.
- Problems: marketing pitch headline; card-in-card rows; uppercase "STEP 1 OF 3" and "NEED IDEAS?"; 40px suggestion chips; the mascot bubble on every step; the persona voice "It goes on my badge" (03 Teams; 04 §2).
- Change: §3.3 chips, list rows, D10 copy, orbs as solid surfaces (D2 A).
- Verify during mockup: the dashboard, manage, today and join screens.
- Banners ([07-banners](07-banners.md)): hidden-from-team badge (28), poke hint (31) shows nothing after a send (green tick for 2 seconds, then the button hides until the next day); the week hint (32) was already removed by PR #33.

**R16. Class history and workout log (S).**
- Screens: class history, workout log, log editor, class picker.
- Problems: truncated metadata lines; no on-screen title; two identical CTAs on the empty state; a nested "Top lifts" card; low-contrast disabled Save on dark (03 class history and workout log).
- Change: §3.5 truncation rule, §3.6 titles, §3.1 disabled state.

**R17. Credits (S).**
- Screens: buy credits, basket, checkout.
- Problems: undefined tokens (quick win 1); "Cart" and "Insufficient Credits" copy (04 glossary).
- Change: tokens and glossary.
- Verify during mockup: the whole area. It is gated off for both mock gyms.
- Banners ([07-banners](07-banners.md)): experimental alert becomes a Beta pill plus confirm-sheet text (21); secure notice becomes a caption (22).

## 5. Quick-win bugs (no design decision needed)

1. **Undefined tokens in the credits basket.** `.cr-*` rules use `--text-primary` (9) and `--border-subtle` (6), which resolve to nothing: `client/src/styles.css` about L10920-10947. Replace them with `--text` and `--border`.
2. **Other undefined tokens.** `--surface-3` has no fallback (`styles.css:6993`, `.ab-hist-page-btn:hover`). `--surface-hover` (`:4400`), `--surface-1` (`:10025`), `--feature-violet` (`:10358`) and `--on-danger` (`:10362`) are each covered only by a fallback. Point them at real tokens and define `--on-danger`.
3. **Arial secondary button.** `.app-setup-link` (`styles.css:9833`) lacks `font: inherit`, so "Choose a spot for now" and "Edit spots" render in Arial (`ui/spot-setup.js:137`, `:255`).
4. **Unstyled Add-a-gym inputs.** `.app-input` has no base rule, so the Add-a-gym email and password render as browser defaults (radius 0, 2px grey inset): `ui/settings.js:1714`, with only a height override at `styles.css:2197`. Give `.app-input` the existing `.tm-input` values.
5. **Wrong icon name in the Favourites empty copy.** It points at "the ⋯ menu", but the row icon is ≡, and it says "weekly slot" (`client/src/copy.js:785`).
6. **Duplicated empty message.** The Auto-Book banner says "Nothing queued" twice (`copy.js:429` rendered by `ui/autobook.js`).
7. **Stale comment.** The comment on `--glass-blur` (`styles.css` about L100) still says glass is "ONLY bottom nav, sticky top and modal headers", and the token itself is dead.
