# What's New widget and mobile polish (WN)

Owner request of 2026-12-06: a manually published "What's New" card on Home, plus a batch of mobile
fixes across Home, Timetable, Teams, My Bookings, the booking modal, install, JAB gym config and the
account nav item. Branch `feat/whats-new-mobile-polish`. This file is the scope; nothing here is
implemented yet.

Every package follows [AGENT_PROTOCOL.md](AGENT_PROTOCOL.md): confirm the symptom in the code and in
the user's Chrome at **390 x 844** (iPhone 14/15 viewport; also spot-check 375 and 430) before
changing anything, record the evidence, then change, then repeat the same check with all three
client caches cleared. `npm test` must be green. Line numbers below are hints from 2026-12-06; search
by symbol.

## Design standards to reuse

These come from the Home widgets, Teams and workout-log work (commits `8ed2b4e`..`538af22`) and
[DESIGN.md](../DESIGN.md). New work reuses them rather than adding parallel styles.

| Need | Reuse | Where |
|---|---|---|
| Home section with title and right-aligned text link | `homeCardMarkup(title)` + `homeViewLink(label, action)` in the `[data-widget-action]` slot; class `.home-view-all` | `client/src/ui/home-card.js`; examples `home.js` ~259 (Workout log), ~272 (View all), ~419 (bookings) |
| Widget placement and loading | `registerWidget({ id, order, orderFor, load, render, isEmpty, renderEmpty })` | `ui/widget-registry.js`, `ui/home-order.js` |
| Section heading size | 18px Home heading (rule 4a.8), widget gap `.home-widget + .home-widget` | `styles.css` ~10670 and ~1827 (both set 48px on mobile) |
| One level-1 surface per section | `.tm-list` / `.tm-li` / `.tm-li-link`, `chartCard`; never a card in a card | DESIGN.md 6.20 |
| Full-screen page with Back and pinned footer | `featurePage(title)` (`ui/member-features.js`), which wraps `openTeamsPage` and `openPage` | DESIGN.md 6.2.1, 6.20 |
| Loading, empty, error | `loadingState()` skeletons, `emptyState()` (Teams mascot + one line + optional action), `statusMessage(host, msg, retry)` | `ui/member-features.js`, `ui/loading-skeleton.js` |
| Chips and segmented controls | `.tm-chip`, `.tm-seg`, `.tm-sw-row` + `switchHtml`, `.app-share-btn` (36px icon+label toolbar button) | `styles.css` ~12197, ~13828 |
| Expand/collapse | `grid-template-rows: 0fr -> 1fr` + opacity, 180ms (sticker picker); clip-path reveal (`bookings-view-open`) | `styles.css` ~13866, ~13838 |
| Motion | `--dur-fast/base/slow/page`, `--ease-out`, `--ease-in-out`; transform and opacity only; every animation neutralised under `prefers-reduced-motion` | DESIGN.md 9 |
| Surfaces | `--surface`, `--surface-raised`, `--shadow-card`; no glass on cards (DESIGN.md 3.5) | token layer at top of `styles.css` |
| Toasts | `showToast(text, 'info'/'success'/'warning'/'error')` | `ui/toast-stack.js` |
| Mascot art | `/characters/*.png|webp`, `mascotHtml` | `client/public/characters/` |

## Items

IDs are stable; in chat and reports add a few words of gloss.

### What's New

- **WN-1 (What's New card).** Top of Home, published by hand (not one per deploy), dismissable per
  update (a dismissed update never shows again; a newer one does). Collapsed: a title and one short
  line with a clear expand affordance (chevron, `aria-expanded`); tap expands in place to the full
  notes. No such feature exists today. Needs a store for updates, a way to publish, a read API, a
  dismiss record, and a Home widget at `order` below 20 (Upcoming is 20). Admin already has an
  authenticated router (`server/admin.js`, `server/admin.html`) that can host a small publish form.

### Mobile timetable

- **WN-2 (occupancy modal not full width).** `openOccupancyModal` (`ui/timetable.js` ~3583) sets inline
  `card.style.width = '420px'` and `maxWidth = '95vw'` on `.app-modal-card`; inline styles beat the
  `.app-page` full-screen CSS, which leaves the right-hand margin. Move the width to a class with a
  `.app-modal.app-page` override, as `.app-purchase-card` does (`styles.css` ~11147). S.
- **WN-3 (filter bar to current standards).** `renderFilterRail` (`ui/filter-rail.js` ~143): gym
  quick-select logos, a bare round search icon (`.fr-search-btn`), the Filters trigger and
  `.fr-chip` chips. These predate the `.tm-chip` and `.app-share-btn` language. Needs design: see D7.
  M.
- **WN-4 (search bar on the results page).** Mobile search opens `.app-search.open`
  (`ui/timetable-search-ui.js`, `ui/search-combobox.js`; CSS `styles.css` ~9615-9650) and hides the
  rail (`.app-searching .fr-rail`). Once committed, the field reads as plain text plus an x. Make it
  an obvious field: filled `--surface-raised` pill, leading glass icon, 44px, a visible focus ring,
  the clear button as a circular icon, Cancel as a text button, and a result count under it. M.
- **WN-5 (gym logos ticked when search excludes them).** In search scope the filters are emptied
  (`enterSearchScope`, `ui/timetable-search-state.js`), so `quickSelectItems(state.gyms, ...)`
  (`ui/gym-quick-select.js`) marks every gym `shown`. While `ctx.searchActive`, pass the set of gym ids
  present in the search results and render gyms without results as `is-off` (no tick). Keep the
  selection logic pure and unit-tested. S.
- **WN-6 (team chip expands in place).** `teamChipHtml` / `wireTeamChip` (`ui/team-chips.js` ~87) render
  a button (avatar stack + team name) and a separate `.tt-team-detail` block that repeats the team
  name in bold. Change: one chip that grows; the first line keeps the team name; on expand the
  avatar circles move down into the expanded area, each next to its member name (and spot), with
  a FLIP transform animation (`--dur-slow`, `--ease-out`); no second team-name label for the first
  team. More than one team: later teams appear as sub-rows inside the same chip. Expansion state
  stays keyed by `expansionKey`. M.

### Home

- **WN-7 (stickers smaller; hide mascot when stickers).** Received stickers are 76px wide
  (`.dibs-sticker-tray > .dibs-sticker`, `styles.css` ~13907). Reduce (D15). When
  `[data-home-pokes]` is shown, hide `.home-greeting-avatar` (`paintHomeGreeting`, `ui/home.js` ~508);
  CSS `:has()` on `.home-page-header` is enough. S.
- **WN-8 (smaller widget gap).** Mobile gap is 48px, set twice (`styles.css` ~1827 and ~10677). Make it
  one rule on `--space-*` (D16). S.
- **WN-9 ("Booked classes").** `COPY.home.upcoming` (`client/src/copy.js` ~1171). Check other
  Title Case widget titles while there. S.
- **WN-10 ("All teams" link).** Teams widget (`ui/home.js` ~651, `renderHomeTeams` in
  `ui/home-teams.js`): add `homeViewLink('All teams', () => goTo('teams'))` to `[data-widget-action]`
  only when the member belongs to more than one Team. S.
- **WN-11 (favourites above trending).** Code already orders them: favourites `order: 50`,
  top-instructors `order: 80`; the desktop right column also lists favourites first. Confirm in the
  browser. If the order is wrong, the likely cause is the favourites widget mounting late or
  `orderFor`; if it is right, close as already done with evidence. S.

### Teams

- **WN-12 (poke tick).** After sending, the poke button shows `sentIcon` (`ui/team-pokes.js` ~14), a
  28px tick whose path `m5 12 4 4L19 6` spans y 6-16, so it sits 1 unit high in its 24-unit box.
  Make it smaller (about 20px) and centre it by geometry. "Shouldn't appear on reload": the
  `is-sent` state comes from `data.used` on every load, so a reload still shows the tick. Show the
  tick only as the confirmation right after a send; on later loads show the used state differently
  (D3). S.
  **Revised 2026-12-07:** after a send the 20px green tick shows for 2s (`POKE_CONFIRM_MS`), then
  the button hides until the next day; a reload never shows the tick (`team-pokes.test.js`).
- **WN-13 (Teams load failure and caching).** `renderList` and `renderTeamPage` (`ui/teams.js` ~92,
  ~187) call `errorState()`, a `.tm-card.tm-error` with the raw message. On iOS a network failure's
  message is Safari's "Load failed", which is the banner the owner sees. `teams-api.js` is
  deliberately uncached ("privacy projection"). Change: stale-while-revalidate for `list()` and
  `today(teamId)` through `cache.js` (per-user key prefix; purge on logout and after any Teams
  write), render cached data at once, and on failure keep what is on screen plus a quiet
  "Couldn't refresh" line. With no cache, show the `emptyState` mascot pattern with Retry. Never
  show a raw provider or browser error. M. See D4.
- **WN-14 (no rubber-banding on Teams).** Confirm in the browser which element scrolls on the Teams
  tab and why iOS overscroll does not bounce. Candidates: a `min-height`/`overflow` difference from
  Home, or `pulltorefresh.js` calling `preventDefault` on `touchmove` (~242, ~274) for a tab with no
  refresh handler. Match Home. S-M.

### My Bookings

- **WN-15 (toolbar buttons always right).** `.bk-view-toolbar`: History and Share should sit right
  whether or not the Combined/Separate control (`.bk-view-switch`) is shown. Today `margin-left: 0`
  on History (`styles.css` ~13830) and `margin-right: auto` that exists only on the switch leave them
  left-aligned when the switch is hidden. Put `margin-inline-start: auto` on the first right-hand
  button. S.
- **WN-16 (class names truncate early; marquee).** Card markup in `ui/bookings.js` ~620
  (`.ab-card-titlegroup` / `.ab-card-class`, CSS ~6455). Give the title the full width up to the
  instructor figure. A name that still overflows scrolls once, slowly, starting a few seconds after
  load (D9); the class `is-marquee` is set only when `scrollWidth > clientWidth`. No motion under
  reduced motion. M.
  **Done 2026-12-07 (WP8).** Root cause: on mobile the title shared line 2 with the discipline tag and
  stopped at an 84px figure column (photo 52px), leaving ~131px. Now the tag sits beside the time on
  mobile (icon only when its label does not fit), the figure is 52px, and the name gets 222px at 390px
  (a 28-character name, 219px, fits). Marquee: `ui/card-marquee.js` (WAAPI transform, paused
  off-screen or hidden; verified 0 layout shift in Chrome).
  **Revised 2026-12-07 (owner, iPhone).** Beside the time the chip collapsed to its icon for long
  labels ("Movement & wellness"), time zones or an open rail, with the icon off-centre. Now the chip
  sits before the class name on line 2 (`.has-title-chip`, My Bookings, Waitlist and the Home "Booked
  classes" cards); the title group wraps, so a name that does not fit beside the chip drops to its
  own line, the chip label is never clipped (on a line narrower than the chip, the label wraps inside
  it), and only a name longer than a whole line ellipsises and marquees. The time row is date + time.
- **WN-17 (card and edit control redesign).** The action rail (`.ab-card-rail`: Edit spots, Guest,
  Cancel) is collapsed behind `.ab-rail-toggle` (`styles.css` ~6624). Owner idea: show a short peek
  of the rail at the card's right edge and make Edit less prominent. Needs a design pass and a
  prototype (D8). M-L.
  **Done 2026-12-07 (WP8).** The toggle is the timetable card's 20px `menu` glyph in
  `--text-tertiary`, 44px box, `aria-label` unchanged.
  **Revised 2026-12-07 (owner: "no peek on page load").** The WP8 peek was a 12px strip of the
  rail's own 5.5%-alpha button tint laid over the card body, so it was near-invisible, and its
  once-per-install flag (`appCardRailPeekSeen`, now unused) was spent on the first run. Now
  `ui/card-swipe.js`: My Bookings cards swipe left to reveal the rail (the card's content
  translates over an opaque, absolutely placed rail; no reflow), axis lock after 8px, touches
  within 24px of the left edge left to back-swipe, rubber-band past either end, flick-then-position
  snap, swipe right / tap on the card / tap elsewhere closes, one open card at a time through
  `wireRailToggle` (`_openRailSwiped`, `is-rail-swiped`). The more glyph stays the keyboard path.
  Peek: 600ms after the first card is fully on screen, its content slides 24px left and springs
  back (700ms), once per session (`appCardSwipePeeked`, sessionStorage), never again after the
  member swipes (`appCardSwipeUsed`), never under reduced motion. Pinned by `card-swipe.test.js`.
  **Revised again 2026-12-07 (owner, iPhone).** The whole card now slides as one unit (one
  transform on `.ab-card`), partly off-screen, with the rail beside its right edge. Root cause of the
  gym logo drifting and overshooting on a close: the gym rail and the main column were two siblings,
  each with its own transform and transition, and a pointerdown on the open card closed it (starting
  a settle) before the drag, which then restarted from 0 and rubber-banded past closed. Rules now:
  opening needs 60% of the travel (or a flick after 20px); an open card stays open through a tap on
  it and through scrolling, and closes on a tap outside, a swipe on another card, a swipe right
  (dragged with the finger from where it is) or leaving the page (`switchTab` calls
  `closeAllRails`). The more glyph opens the same reveal on phones (`ab-swipe-list`); desktop keeps
  the narrowing rail. The peek moves the whole card.
- **WN-18 (free-cancellation message). OWNER-RESOLVED: say nothing when free.** When a cancel is
  free, show NO notification or line about it being free (no toast, no modal line, no "No charge").
  Warnings stay for a penalty and for unknown (`loadCancelInfo` in `ui/bookings.js`, the grouped
  chooser and the cancel modal). Unknown never reads as free (invariant 6). Implemented in 7e15b6c.

### Booking modal

- **WN-19 (footer locked to bottom).** `#app-modal-controls-container` is `position: sticky` inside
  the scrolling body (`styles.css` ~9580), patched with `bottom: calc(-1 * var(--space-4))` (~11140).
  This leaves a gap or extra padding below the controls depending on content height. DESIGN.md
  6.2.1 says the footer goes inside the card, outside the scrolling body. Move the controls out of
  `#app-booking-modal-body` into a card-level footer on mobile, drop the extra bottom padding, keep
  the safe-area inset. M-L (the modal is in the 5.9k-line `timetable.js`, used by Book, Quick-Book,
  Auto-Book, edit spots and Auto-Upgrade).
- **WN-20 (spot-setup content shown twice).** In Simple Book with a spot map but no saved preferred
  spots, mobile shows: (a) the purple `bannerEl('spotmap-simple-setup', simpleSetupBanner, 'Set up
  spots')` (`ui/timetable.js` ~4926; purple from `--feat-autoupgrade`, `styles.css` ~9702), and (b)
  `upgradeNeedsRowHtml()` in the footer ("Auto-Upgrade needs your preferred spots" + "Set up spots",
  ~4512). Both open the same editor. This state is only reachable after the member chose "for now" in
  `openSpotSetup` (`setupDeferred`, ~4038), so (a) repeats a choice they just made. Audit every
  booking-modal scenario (table under WP6) and keep one call to action per state. M.

### General

- **WN-21 (Home nav icon headband).** The bottom-nav Home glyph (`client/index.html` ~889) is a droplet
  face; the path `M-7.6 0Q0 2.6 7.6 0` is the headband. Delete it and check the face still reads at
  24px in both themes. S.
- **WN-22 (install required on mobile).** The install step exists (`ui/onboarding.js` ~426,
  `detectInstallContext` / `shouldOfferInstall` in `ui/onboarding-routing.js`), skippable once per
  session (`INSTALL_DISMISSED_KEY`). Change: in a mobile browser tab, new users cannot continue past
  install; existing signed-in users get a dismissable install page (reusing the same step markup in
  an `openPage`) once per day (D11). Desktop is unaffected. Edge cases: in-app browsers (Instagram,
  Gmail) that cannot install show "Open in Safari/Chrome" steps; iOS installs start with empty
  storage, so the installed app must recover the login (the existing cold-launch handoff in
  onboarding) and team invite intent (`team-invite-intent.js`); `?nav=` overrides and local dev
  need a bypass flag. L.

### Gym data (JAB)

- **WN-23 (JAB EC1 TRAIN rotation; boxing studio padding).** JAB's `spotMap`
  (`server/gyms.config.js` ~246) has no `mobileRotationStudios`; add the EC1 TRAIN classroom id (read
  it read-only from live `/api/metadata`, LIVE_VERIFICATION_PLAYBOOK) with the right `degrees` and
  `frontStudios`, as Aarmy does (~428). Then remove the extra scrollable space below the rotated map
  (`chooseMapScale` / fit in `ui/spot-rotation.js` ~96-126 and the floor-plan container
  `min-height: min(52vh, 420px)`, `styles.css` ~11141). For the new boxing studio, remove the padding
  above and below the spots (find its id the same way; probably the map bounds or the stage band).
  M.
- **WN-24 (JAB class-type grouping and icons).** Unify "Advanced Fundamentals" and "Beginners
  Fundamentals" under one filter label with a `classNameRules` discipline rewrite
  (`server/providers/display-rules.js` already supports `discipline`; Homerun uses it at
  `gyms.config.js` ~306), so no gym literal enters core code. The TRAIN glyph is
  `getDiscipline` -> `icon: 'conditioning'` (pulse line, `ui/cards.js` ~111); switch it to the existing
  dumbbell `strength` path, keeping the TRAIN label and colour token. The filter chip uses
  `getDiscipline('train').icon`, so it follows. Audit the live JAB class-type list for other
  near-duplicates and missing icons and list them in the PR. S-M.

### Account nav

- **WN-25 (account menu from the nav; Workout log and Favourites as pages).** The Settings bottom-nav
  item shows the member's initials and first name (`updateAccountNav`, `client/src/main.js` ~446).
  Tapping it opens a small anchored menu (scale+fade from the nav item, `--dur-base`): Workout log,
  Favourites, Settings. Remove those two from the Settings list (`ui/settings.js` ~1174 and the
  `favourites` section ~1111/1141). Workout log (`ui/workout-log-page.js`, now a `featurePage`
  overlay) and Favourites (`ui/favourites-pane.js`, now a Settings section) become top-level routes
  with the bottom nav visible and the account item highlighted, with no Back-to-Settings header.
  Needs `router.js` / `url-state.js` paths, `main.js` `TAB_ORDER` and `switchTab`, panels in
  `index.html`, and `nav-controller.js` (the only history writer, invariant 7). The menu needs focus
  trap, Escape and outside-tap close. Home's "Workout log" link (`home.js` ~259) points at the new
  route. L.

## Work packages

Each package is sized for one Sonnet dev-subagent session unless noted. Acceptance is checked in the
user's Chrome at 390 x 844 (plus 375 and 430 where layout is involved), light and dark, with
reduced motion on for anything animated. Measure the element the user looks at.

### WP1 - Quick polish: Home, nav icon, occupancy modal (S)
Items WN-2, WN-7, WN-8, WN-9, WN-10, WN-11, WN-21. Files: `ui/home.js`, `ui/home-teams.js`,
`copy.js`, `styles.css`, `client/index.html`, `ui/timetable.js` (occupancy only).
Acceptance:
- Occupancy page: card `getBoundingClientRect()` left 0 and right = `innerWidth`, no horizontal gap.
- Home: the gap between consecutive `.home-widget` boxes equals the D16 value; title reads "Booked
  classes".
- With active stickers, the mascot `<img>` is not rendered (`display: none`) and the sticker width
  matches D15; with none, the mascot shows.
- "All teams" shows in the Teams widget header for a member of 2+ Teams and not for 1; tapping it
  opens the Teams list.
- Favourites renders before "Your trending instructors" in DOM order on mobile (or the item closes
  with evidence that it already did).
- Home nav icon has no band across the droplet, in both themes.
Depends on: D15, D16. Model: **haiku** (all mechanical) or sonnet if the favourites order is wrong.
Status 2026-12-06: done on the branch, with browser evidence at 390 (baseline and after, caches cleared). WN-2 occupancy card: 19px right gap before, card 0-388 of 388 after. WN-7 sticker 60px tile and 50px image, mascot hidden while a visible sticker shows (sticker injected in the DOM; no real sticker in the dev mock). WN-8 gap 48 -> 36px on all six gaps. WN-9 "Booked classes" (unit test updated; no upcoming bookings in the dev mock, so not seen on screen). WN-10 "All teams" absent for one Team (verified); the 2+ case is not browser-verified (the dev member could not be given a second Team in the browser). WN-11 closed as already correct: favourites (order 50) above trending instructors (order 80), at 665px vs 1607px. WN-21 headband removed; droplet checked in light and dark.

### WP2 - Teams: cached data, calm failure, sticker tick, overscroll (M)
Items WN-12, WN-13, WN-14. Files: `teams-api.js`, `cache.js` (only through its exports),
`ui/teams.js`, `ui/team-pokes.js`, `styles.css`, possibly `ui/pulltorefresh.js`.
Acceptance:
- Second visit to Teams with the network offline (DevTools) paints the cached list and Team page
  in under 300ms, with a quiet "Couldn't refresh" line and no `.tm-error` card.
- First visit offline with no cache: mascot empty state, one line, Retry; never the text "Load
  failed".
- Logout, then log in as another user: no previous user's Team data paints (cache key prefix test).
- After a Teams write (leave, rename, privacy change) the cache is refreshed, not served stale.
- Tick about 20px, its vertical centre within 0.5px of the disc's centre (measure both rects); on
  reload the D3 state shows, not the tick.
- iOS Simulator or device: the Teams tab rubber-bands like Home (record a short clip or two
  screenshots mid-overscroll).
Depends on: D3, D4, D5. Model: **sonnet**.

### WP3 - My Bookings: toolbar alignment, free-cancel message (S-M)
Items WN-15, WN-18. Files: `styles.css`, `ui/bookings.js`, `ui/grouped-cancellation.js`,
`ui/cancel-penalty-info.js`, `copy.js`.
Acceptance:
- History and Share right edges are flush with the list's right edge (within 1px) with the switch
  shown, hidden, and mid-animation.
- Cancelling a free-to-cancel booking (dev mock; live only per the playbook) shows no free/no-charge
  message anywhere; penalty and `unknown` answers still warn and never read as free (unit test for
  each path).
Depends on: none. Model: **sonnet**.

### WP4 - Team attendance chip expands in place (M)
Item WN-6. Files: `ui/team-chips.js`, `ui/team-chips.test.js`, `styles.css`, callers in
`ui/timetable.js` that call `teamChipHtml` / `wireTeamChip`.
Acceptance:
- Expanded, the row contains exactly one element with the first team's name (DOM count).
- The avatar circles are the same nodes before and after (no duplicate stack) and animate from the
  collapsed stack into the member rows with transform only; with reduced motion they jump.
- Two teams: one chip, the second team as a sub-row; expansion survives a timetable re-render.
- `aria-expanded` toggles; VoiceOver reads names once.
Depends on: none. Model: **sonnet**.

### WP5 - JAB gym data: rotation, studio padding, class-type grouping, TRAIN icon (M)
Items WN-23, WN-24. Files: `server/gyms.config.js`, `client/src/ui/cards.js`,
`server/mock-marianatek.js` (add the fundamentals types and the TRAIN/new boxing rooms so the dev
mock shows them), `ui/spot-rotation.js` / `styles.css` only if config alone does not remove the
whitespace.
Acceptance:
- EC1 TRAIN spot map at 390px is rotated like Aarmy Bootcamp, front on the agreed side, and the
  page has no scrollable blank area below the map (`scrollHeight - clientHeight` of the floor
  scroller is 0 when the map fits).
- New boxing studio: first spot row starts within 8px of the map's top edge, likewise at the
  bottom.
- Class-type filter shows one "Fundamentals" option that matches both class types; the class names
  on cards are unchanged.
- TRAIN chips and the workout filter chip show the dumbbell glyph.
- `test-no-gym-privilege.js` and `test-gym-isolation.js` pass (no gym literal in core).
- PR lists any other JAB types found that need grouping or an icon.
Depends on: D13, D14; read-only live metadata for room ids. Model: **sonnet**.

### WP6 - Booking modal: locked footer, one set-up prompt (M-L)
Items WN-19, WN-20. Files: `ui/timetable.js` (`openBookingModal`), `ui/booking-chrome.js`,
`ui/spot-setup.js`, `styles.css`.
Scenarios to walk before and after (screenshot each):

| # | Mode | Studio state | Expected single prompt |
|---|---|---|---|
| 1 | Book (choose a spot) | map, saved preferred spots | none |
| 2 | Book | map, no saved spots, setup deferred | one compact footer row "Set up spots" (only if Auto-Upgrade is supported) |
| 3 | Book | no map (first come, first served) | none |
| 4 | Quick-Book finish | map, no saved spots | `openSpotSetup` intro (already a step) |
| 5 | Auto-Book | map, no saved spots | setup intro; no banner |
| 6 | Edit spots / Auto-Upgrade | either | the existing needs-spots row only |
| 7 | Book, credits short | any | credit warning in the footer |

Acceptance:
- In every scenario the footer's bottom edge equals the card's bottom edge minus the safe-area
  inset (0px gap), with the list scrolled to the top and to the end.
- No content scrolls visibly beneath the footer.
- No scenario shows two "Set up spots" controls (DOM count of `[data-au-setup], .app-bk-banner-action`
  is at most 1).
- Desktop booking modal unchanged (screenshot diff at 1280px).
Depends on: D10. Model: **opus** (large shared modal, many states).

Status 2026-12-07: done on the branch, browser-verified at 390x844 (dev mock, no bookings submitted). Before: the sticky footer sat 16px above the card bottom at the top of the list and 16px with content showing beneath it at the end. After: 0px gap at top and end in Book, Quick-Book, Auto-Book, FCFS, edit spots and Auto-Upgrade configure; at most one Set up spots control. Also removed the false "Your preferred spots are numbered" helper (Book, Quick-Book, edit spots), the repeated setup helper on the Auto-Upgrade map, the second "Booking is open" line, "Infinity credits" for membership gyms and "0 spots left" on FCFS classes. Left: the spotmap.js editor's own actions bar (re-rendered on every tap) and the guest-booking page are not pinned.

### WP7 - Timetable filter bar and search, to current standards (M-L)
Items WN-3, WN-4, WN-5. Files: `ui/filter-rail.js`, `ui/gym-quick-select.js` (+ tests),
`ui/timetable-search-ui.js`, `ui/search-combobox.js`, `ui/timetable.js` (passing result gym ids),
`styles.css`.
Step 1 is a design proposal: two static variants of the rail and the search bar (open/typing and
results states) at 390px, in [prototypes/timetable-search.html](prototypes/timetable-search.html),
for the owner to pick from (D7). Implement only after the pick. The search icon stays the entry
point (no Search pill).
Acceptance:
- Search results page: the field has a visible filled surface and border distinct from the page
  (contrast of field fill vs `--bg` at least 1.1:1, border at least 3:1 per WCAG 1.4.11), a leading
  icon, a 44px tap height, and a circular clear control.
- Searching for an instructor who teaches at one gym: other gyms' logos show no tick
  (`aria-pressed="false"`) and stay tappable.
- Rail chips use the agreed tokens; the rail height stays 40px; the scroll-collapse behaviour
  (`app-tt-compact`) still works.
Depends on: D6, D7. Model: **opus** for the design step; sonnet can implement after the pick.

Status 2026-12-07: design step done, **Owner chose Option A**. Implemented on the branch.

### WP8 - My Bookings card: title width, marquee, quieter edit (M-L)
Items WN-16, WN-17. Files: `ui/bookings.js`, `ui/cards.js` (rail toggle), `styles.css`.
Acceptance:
- At 390px a 28-character class name fits without ellipsis next to the instructor photo; longer
  names get `is-marquee` and start moving 3s (D9) after first paint, transform only, none under
  reduced motion.
- The edit control matches D8 (peek or quiet icon); the rail still opens and every action works;
  tap targets at least 44px.
- Before and after screenshots of booked, waitlisted, studio-cancelled and guest cards.
Depends on: D8, D9. Model: **opus** (design judgment), or sonnet with an approved mock.

### WP9 - Account menu, Workout log and Favourites as app pages (L)
Item WN-25. Files: `client/index.html`, `main.js`, `router.js`, `url-state.js`, `nav-controller.js`,
`ui/settings.js`, `ui/workout-log-page.js`, `ui/favourites-pane.js`, `ui/home.js`, `styles.css`.
Acceptance:
- Tapping the account nav item opens a 3-item menu anchored above it with the D12 animation; Escape,
  outside tap and Back close it; focus returns to the item.
- Workout log and Favourites open as full pages with the bottom nav visible, the account item
  active, and URLs that survive reload and deep links; browser Back returns to the previous tab.
- Settings no longer lists Workout log or Favourites; old `?section=favourites` links redirect.
- `nav-controller.test.js` and `router.test.js` extended; no direct `history.*` calls added.
Depends on: D12. Model: **opus** (routing and history).

Status 2026-12-07: done on the branch. Root cause confirmed first at 500px (Chrome's minimum window width; still the mobile layout): the account item went straight to Settings, Workout log was a `featurePage` overlay with no URL and the bottom nav hidden, Favourites was `/settings/favourites`. Now `ui/account-menu.js` opens from the account item in both navs (a modal-nav layer on mobile, so Back closes it). `/workout-log` and `/favourites` are app routes; chosen from the menu they stack one level on the current screen (`nav.pushRoute` with `swap`, so switching between the two never stacks), so Back returns there; a deep link or reload is Home > page. `/settings/favourites` and `#favourites` redirect to `/favourites`; the server SPA allowlist has both paths. Desktop: the top-nav item shows initials and first name and drops the same menu down. Browser-verified at 500 and 1280: open, Escape, outside tap and Back close; each destination; Back from each; reload; old link. Reduced motion is CSS only and not browser-verified.

Follow-up 2026-12-07 (owner iPhone test): (1) Back from Workout log or Favourites landed on Settings: `openAccountTab` stacked the page on the screen the menu was opened from (`nav.pushRoute` + `swap`), and the menu is usually opened from Settings since it is the same nav item. They are now root pages like the other tabs (`switchTab` re-bases to Home > page; flat mode: the page alone), and `swap` is gone. A boot-time URL rewrite (`/settings/favourites`, legacy `#hash`, returnTo) no longer stamps a depth before `nav.boot()`, so boot writes the Home entry below. (2) The menu grows up out of the nav icon: icon column first (icons rise from the nav icon, nearest first), then it widens left as the labels slide out; icon centres equal the nav icon's centre x; reduced motion is a fade. (3) Nav-style glyphs, gear for Settings. (4) The glass lens moves to the account item while the menu is open (`aria-expanded`), stays on a choice, slides back on a plain close. (5) Home drip face raised 2px. Browser-verified at 500px in sync and flat mode; reduced motion not browser-verified.

### WP10 - What's New: store, publish, API (M)
Item WN-1 (server half). Files: new owner module `server/announcements.js` (only reader/writer of
its tables), `server/db.js` migration, `server/admin.js` + `server/admin.html` (publish form),
member route (`GET /api/whats-new`, `POST /api/whats-new/:id/dismiss`), `server/run-tests.js` suite.
Acceptance:
- Admin can create, edit, publish and unpublish an entry (title, short summary, body as limited
  markdown or plain paragraphs, published_at). Nothing shows until published.
- `GET` returns at most the newest published entry the user has not dismissed; `POST dismiss` is
  idempotent; per-user isolation test.
- Body text is escaped on output (invariant 8); no HTML from the admin is trusted.
- Agent path per D1: the admin JSON endpoints and `scripts/whats-new.js` CLI work end to end against
  dev (create, publish, unpublish), and their usage is documented in the Architecture topic file.
Depends on: D1, D2. Model: **sonnet**.
**Done (WP10).** Tables `announcements` and `announcement_dismissals`; owner module `server/announcements.js`; member `GET /api/whats-new` and `POST /api/whats-new/:id/dismiss`; admin JSON under `/api/admin/whats-new` (the admin router is mounted at `/api/admin`, so D1's `/admin/api/...` paths are `/api/admin/...`); form on `/admin`; CLI `scripts/whats-new.js` (`DIBS_URL` and `ADMIN_PASSWORD` from the environment). Usage and the worked example: [accounts-security.md](../Architecture/accounts-security.md) "What's New". Pinned by `server/test-announcements.js`. WP11 reads `{ announcement }` (`id`, `title`, `summary`, `body`, `publishedAt`) and renders plain text.

### WP11 - What's New: Home card (M)
Item WN-1 (client half). Files: `ui/home.js` (or a new `ui/home-whats-new.js` lazy widget),
`api.js`, `copy.js`, `styles.css`, tests.
Acceptance:
- With a published, undismissed entry the card is the first `.home-widget` on mobile and desktop.
- Collapsed height is at most 2 lines plus the header; a chevron and "Read more" make it look
  expandable; tap expands with the `0fr -> 1fr` pattern; `aria-expanded` toggles.
- Dismiss (x, 44px) hides it immediately and it stays gone after reload and on another device
  (if D2 is per-account); publishing a newer entry shows the card again.
- No layout jump: the card renders from cache on repeat visits.
Depends on: WP10, D1, D2. Model: **sonnet**.

### WP12 - Install required on mobile browsers (L)
Item WN-22. Files: `ui/onboarding.js`, `ui/onboarding-routing.js` (+ tests), `main.js` (session
gate for existing users), `copy.js`, `styles.css`.
Acceptance:
- Mobile Safari tab, signed out: onboarding cannot advance past install (no Skip), and the steps
  match the platform (iOS Safari, iOS other browser, Android Chrome, Samsung, in-app browser).
- Mobile Safari tab, signed in: the install page appears on first open, is dismissable, and does
  not reappear until the D11 interval; it never appears in standalone mode or on desktop.
- After installing on iOS (Simulator), the installed app restores sign-in and a pending team
  invite.
- A dev/QA bypass (`?install=skip` or similar) exists and is documented in
  `Documentation/Architecture/client.md`.
- Unit tests cover every `detectInstallContext` branch.
Depends on: D11. Model: **opus** (conversion-critical flow, iOS storage edge cases).

Status 2026-12-07: done on the branch. Pure decisions in `ui/install-gate.js` (detection, exempt paths, QA override, once a day; `install-gate.test.js`); flow tests in `onboarding-team-install.test.js` and `onboarding-install-prompt.test.js`; rules and override in [client.md](../Architecture/client.md). Install now follows the account step: Create account (intro or the login card's link) meets the required install with only Back; logging in to an existing account is allowed and is followed by the dismissable daily page. The old "Continue in browser" skip, its session/persistent flags and the authchoice step are gone. Browser-verified at 500px (Chrome's minimum; UA emulation not available, so platform and standalone were simulated with the override): required gate on Create account (both entry points), daily page after login with no app behind it, Not now, not again on reload, back on a later day, standalone and desktop ungated, `/reset-password` ungated even with force. Not browser-verified: the logged-in new-account gate before gyms (unit-tested), a real phone, Android's native prompt accept path, and the iOS Simulator acceptance (installed app restoring sign-in and a pending invite: sign-in is not restored, the member logs in again; the invite uses the existing Team install manifest).

### Order and dependencies

```
WP1 -> WP2 -> WP3 -> WP4 -> WP5           (no owner input beyond D3-D5, D13-D16)
WP6 (after D10) ; WP7 (after D6, D7) ; WP8 (after D8, D9)
WP9 (after D12)
WP10 -> WP11 (after D1, D2)
WP12 last (after D11), so the release that makes install required also carries the What's New card
```

Packages touching `ui/timetable.js` (WP1 occupancy, WP4, WP6, WP7) run one at a time to avoid
conflicts. Every package needs a browser smoke test before deploy (AGENTS.md).

## Decisions needed

All resolved by the owner on 2026-12-06. Where an answer differs from the original recommended
default, the original default is struck and the owner's answer follows it. Every other decision
accepts the recommended default as written.

- **D1 How What's New is published. RESOLVED: admin form plus an agent-usable API.** An admin page
  form backed by a DB table (no deploy to publish), **and** the same operations exposed so an agent
  can publish without a browser:
  - Authenticated admin JSON endpoints on the existing admin router (`server/admin.js`, same auth as
    the admin page): `GET /admin/api/whats-new` (list, drafts included), `POST /admin/api/whats-new`
    (create draft: `title`, `summary`, `body`), `PATCH /admin/api/whats-new/:id` (edit),
    `POST /admin/api/whats-new/:id/publish`, `POST /admin/api/whats-new/:id/unpublish`. JSON in and
    out; the admin form calls these same endpoints, so there is one code path.
  - A thin CLI wrapper, `scripts/whats-new.js` (`list`, `create --title --summary --body-file`,
    `publish <id>`, `unpublish <id>`), reading the base URL and admin credential from the
    environment (never from argv, never committed), so an agent can run
    `node scripts/whats-new.js create ... && node scripts/whats-new.js publish <id>` against dev or
    prod.
  - WP10 documents the endpoints, auth and CLI usage here and, on landing, in the matching
    Architecture topic file (the admin/operations doc listed in `Architecture/README.md`), with one
    worked example. A `run-tests.js` suite covers auth rejection, create, publish, unpublish.
  Rejected alternative: a JSON file in the repo shipped with a deploy.
- **D2 Dismissal scope. RESOLVED: default accepted.** Per account, stored on the server, so
  dismissing on the phone also hides it on desktop.
- **D3 Poke button after a reload, when today's poke is used. RESOLVED: default accepted.** The
  droplet in a muted, disabled state with the title "Poke sent today"; the green tick appears only as
  the confirmation straight after sending (fades to the muted state after about 2s).
- **D4 Caching Teams data on the device. RESOLVED: accepted.** Cache on the device
  (stale-while-revalidate in the existing per-user IndexedDB cache), refresh on every visit and after
  every Teams write, clear on logout. The owner accepts the privacy trade-off; this reverses the
  "no caching" note in `teams-api.js`.
- **D5 Teams failure with nothing cached. RESOLVED: default accepted.** The mascot empty state with
  one plain line ("Teams can't load right now") and Retry. No card, no banner, no raw error text.
- **D6 Gym logos during a search. RESOLVED: default accepted.** Gyms with no results show unticked
  but stay tappable (tapping narrows the results to that gym, which will be empty).
- **D7 Filter bar and search direction. RESOLVED: no search pill; redesign the search bar; two
  prototypes first.** ~~Search becomes a labelled pill.~~ The existing round search icon stays as the
  entry point. The work is the search **bar** that appears when search opens: it must look like a
  real, polished field and be visually identical in its open/typing state and on the committed
  results page (today the results page reads as plain text plus a clear button). Filter chips are
  brought into line with current design standards (`.tm-chip` language: surface-raised fill, 1px
  border, 999 radius, 13px/600). Gym logos unchanged apart from WN-5 (logos ticked when search
  excludes them). The owner picks between two prototypes before any build:
  [prototypes/timetable-search.html](prototypes/timetable-search.html) (Option A: filled field with
  Cancel; Option B: bar that morphs from the icon and replaces the rail, with result context).
  **Owner chose Option A** (2026-12-07): filled 44px field with leading icon, round clear and Cancel, under the date strip; one-line result count on the results page.
- **D8 Booking card actions. RESOLVED: default accepted.** Replace the visible edit button with a
  quiet 20px "more" glyph in `--text-tertiary` (as on the mobile timetable card, DESIGN.md 9). Show a
  12px peek of the rail on the first card only, once per install, as a hint that it slides.
- **D9 Marquee behaviour. RESOLVED: default accepted.** Starts 3s after the list paints, 30px/s,
  pauses 2s at the end, returns, runs twice, then rests truncated; restarts on the next visit; off
  under reduced motion.
- **D10 Purple spot-setup content in the booking modal. RESOLVED: default accepted.** Remove the
  purple banner; keep a single compact "Set up spots" row in the footer (scenario 2 only). See the
  opinion below.
- **D11 Required install. RESOLVED: accepted.** New sign-ups in mobile browsers cannot skip (hard
  gate). Existing users see a dismissable full-page install screen at most once a day. In-app
  browsers get "Open in Safari/Chrome" steps instead of a dead end. Desktop is never gated.
- **D12 Account menu. RESOLVED: default accepted.** Tap opens the menu every time (Settings is one of
  its three items); the menu scales and fades up from the nav item (`--dur-base`, `--ease-out`);
  Workout log and Favourites highlight the account nav item.
- **D13 TRAIN icon. RESOLVED: default accepted.** Dumbbell glyph, keep the TRAIN label and its
  current colour token.
- **D14 Fundamentals label. RESOLVED: default accepted.** One filter and chip label "Fundamentals";
  class names on cards keep "Beginners"/"Advanced".
- **D15 Sticker size on Home. RESOLVED: default accepted.** Received stickers 76px -> 60px wide
  (image 64 -> 50px).
- **D16 Home widget gap on mobile. RESOLVED: default accepted.** 48px -> 36px (`--space-7` is 32,
  so use 36 explicitly or `--space-7` if 32 reads fine).

### Opinion on the purple spot-setup content (D10)

Remove it. It repeats the footer's "Set up spots" in a second colour (Auto-Upgrade violet, which
DESIGN.md 10 reserves for Auto-Upgrade), it appears right after the member chose "for now", and it
pushes the map down. One footer row, tied to the Auto-Upgrade benefit it unlocks, is enough. The
Quick-Book and Auto-Book flows already ask through the `openSpotSetup` intro step.
