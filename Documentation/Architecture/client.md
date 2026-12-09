# Client (PWA) rules and gotchas

Read before touching `client/`: markup, CSS, modals, caches, iOS behaviour.

<!-- Moved verbatim from AGENTS.md on 2026-12-06. One fact, one place: edit here, not in AGENTS.md. -->

- **Every modal is a full-screen page on mobile via `openPage` in `client/src/ui/modal-nav.js`, except a short-choice bottom sheet (no text entry except an in-place filter field, nothing opened further) via `pushLayer`.** Register a page with `openPage(overlay, { id, remove: true, onClose })`, give it `.app-ovl` / `.app-ovl-card` / `.app-ovl-header` (`data-nav-title`, `data-nav-close`) / `.app-ovl-body` markup with the Done/primary button in a footer inside the card, and close it with `if (closePage(overlay)) return;` before any manual teardown. A sheet (filter, share, spot setup, booking summary) registers through `pushLayer` and closes through the same back stack. Each open page or layer is a level on the app's back stack: `client/src/nav-controller.js` is the only module that touches history (never call `history.pushState/replaceState/back/go` yourself; header Back buttons call `nav.back()`); see Back navigation below. A plain `position:fixed` card stays a small floating box on a phone. Copy `openManageSpotMapsModal` (`settings.js`) or `openCalendarSettingsModal` (`calendar-section.js`). Look and chrome: [DESIGN.md](../DESIGN.md) §3.7.

- **PWA must work on iOS 16.4+** via "Add to Home Screen". No background sync on iOS — server handles everything. Push notifications require the PWA to be installed to home screen. First-run onboarding guides install + login + notifications + calendar + spot maps.

- **Installing is required on mobile (WN-22, D11).** Decisions live in the pure `ui/install-gate.js` (pinned by `install-gate.test.js`); `ui/onboarding.js` reads the browser and renders the one install screen. In a mobile browser tab (not standalone): Create account (on the intro or the login card's link) and any new account heading for gym setup meet the install screen with no way forward; logging in to an existing account is allowed, and an existing account then gets the same screen with "Not now" at most once per local day (`appInstallPromptDay`), awaited at the top of `initApp()` and before the logged-out login screen, so the app never paints behind it. Never gated: standalone (`display-mode: standalone` / `navigator.standalone`), desktop, and `INSTALL_EXEMPT_PATHS` (`/verify-email`, `/confirm-email`, `/not-me`, `/reset-password`, `/policies`, `/privacy`, `/terms`, `/admin`). The Team invite link `/t/` is gated: its install manifest carries the invite into the app. Platforms: iOS Safari (Share, Add to Home Screen), iOS other browsers ("open in Safari" note), in-app browsers ("Open in Safari/Chrome" first), Android Chrome (one-tap `beforeinstallprompt` when captured, menu steps otherwise or if declined), Samsung, generic. A new account made in Safari logs in again inside the installed app (iOS gives it empty storage).
- **Install gate QA override.** On an app route (not an exempt page, which never reads it) add `?install=force` (gate even on desktop), `?install=skip` (no gate), `?install=standalone` (behave as installed) or `?installPlatform=ios-safari|ios-other|ios-inapp|android-chrome|android-samsung|android-inapp|android-other` (that platform's steps; implies mobile). It is remembered in `appInstallGateOverride` until `?install=auto`. To see the daily prompt again today, remove `appInstallPromptDay`. On a phone: open the dev or experiment URL in Safari/Chrome for the real gate, append `?install=skip` to get past it, or add it to the Home Screen to check the ungated app.

- **The shared booking modal (`#app-booking-modal`) pins its actions with `pinBookingFooter(modal, el)` (`ui/booking-chrome.js`).** On a mobile page it moves the flow's controls into a `.app-bk-footer` on the card, outside the scrolling body, so the footer's bottom edge is the card's at any scroll position (WN-19); `applyBookingChrome` clears it, so every flow that reuses the shell starts without one. Query footer content through the element you pinned, never through `#app-booking-modal-body`. Desktop leaves the controls inline.
- **The status-bar style is fixed when the app is ADDED to the Home Screen (2026-11-16).** `apple-mobile-web-app-status-bar-style` is read once at install and never again: changing the meta and relaunching keeps the old style (WebKit 260508, confirmed in the iOS 27 Simulator), so existing installs keep today's look until the user removes and re-adds the app (which also clears that app's storage, login and push subscription). `index.html` serves `black-translucent` only to iOS 26+ (inline script reading Safari's `Version/NN`; iOS < 26 keeps `default` so status icons stay readable) and `safe-area.js` sets `html.sa-cover` only when standalone and the inset reads above 0, so every safe-area rule is scoped to it (see Status-bar band and safe areas below). Never add an unscoped rule that assumes the inset is non-zero, and never put a probe element under `<body>` (modal-nav's applyInert walks body children).

- **One lookup per fact.** Quick-Book and the auto-upgrade registration each had their own preferred-spot-map lookup and they disagreed: a booking would quick-book into a preferred spot and then immediately toast "you don't have a preferred spot map for this studio". There is now one `resolveStudioPrefs(event)` in `timetable.js`. Two lookups for one fact will always drift.

- **Same principle, instructor avatars (2026-09-15).** `instructorAvatar()` used to ALWAYS re-look-up a photo by name against `metadata.instructors`, even when the caller already had the photo sitting on its own data — MarianaTek's event/booking objects carry `instructors[].thumbUrl`/`imageUrl` directly. The name lookup is lossy for a MarianaTek gym specifically, because that gym's `metadata.instructors` is derived from whatever's currently in the public class-list window (`marianatek.js fetchMetadata`) and doesn't reliably include every class a member has already booked — so the same instructor's photo would resolve on one page load and silently miss on the next, independent of image loading. `instructorAvatar(name, gymId, directUrl)` now takes the direct photo when the caller has one; the name lookup is the fallback for CodexFit (whose per-event instructor objects never carry a photo at all) and for Auto-Book/Auto-Upgrade rows (DB rows store only `instructor_name`).

- **Every toast variant needs a CSS rule.** `.app-toast.warning` had none, so a warning rendered as near-white text on no background — it looked like a rendering fault, not a message. There is now a `:not(...)` catch-all giving an unknown variant a readable surface; keep it.

- **Capability-gating markup means gating its event wiring too** — the bookmark heart's HTML was gated on `capabilities.bookmarks` but `row.querySelector('.app-timetable-heart').onclick` was not, so it threw on every row and emptied the **entire** timetable for a gym without bookmarks. Gate both, or neither.
- **Table column widths: four things that do NOT work, and the one that does (2026-09-15).** The occupancy pill overlapping the action buttons took five attempts because every fix *looked* right. In `table-layout: auto`: (1) **`min-width` on a `<td>` is ignored** — columns are sized from content, and three separate floors on `td.col-actions` did nothing (the cell measured 1px while Status took 388px); (2) **`width: 1px` shrink-to-fit lets content OVERFLOW** rather than expanding the cell, which is how a 162px button group ended up spilling left across Status; (3) **`min-width` on the cell's child does not propagate** to the column; (4) **percentage hints are only hints** and the browser resolves an over-constrained table by squeezing whichever column it likes. What works is an **explicit px width** (Status is `112px` for this reason) plus `min-width: max-content` on the *content* of the shrink-to-fit column. And **`.app-table` carries `max-width: 100%`** so the table can never widen past its container — without it the action buttons painted outside the card's rounded edge.
- **Measure the thing the user sees.** That overlap was reported fixed twice while still broken, because the check compared **cell edges** — and the pill overflows its cell. The honest metric is pill-right vs button-left; on it, 19 rows were overlapping.
- **In this stylesheet, `!important` beats specificity and source order beats ties.** Two rules were written correctly and did nothing: a `display: none` without `!important` lost to the generic `.app-table td { display: table-cell !important }`, so the merged instructor+location column rendered at desktop width *alongside* the columns it replaces; and the Settings submenu indent (line ~5222) lost on source order to the base menu-item rule (~8356) at equal specificity. Any new rule targeting a table cell or a settings menu item needs `!important` and needs to sit after the base rule. This is a symptom of the 637-`!important` problem — tracked as Workstreams U3-2.
- **`[hidden]` loses to an inline `display`** — several elements in `index.html` carry one, so gated features stayed fully visible. `styles.css` has `[hidden] { display: none !important; }`; don't remove it.
- **A `border-radius` container needs an explicit `overflow` too.** `.app-table-container` had the radius but no `overflow` set, so a row's hard-cornered background (hover tint, per-gym tint) painted flush past the rounded corner on the first/last row. `overflow: hidden` fixed it — the table doesn't scroll independently (the panel body does), so this never fights a scrollbar.

- **Service-worker cache names are build-stamped (C7-2)**. `client/public/sw.js` uses `app-cache-__BUILD_STAMP__`, which the `stampServiceWorker()` Vite plugin rewrites at build time, so a deploy can no longer ship stale JS behind an unchanged cache name. `activate` purges every cache name that is not the current build's.
- **3-D Secure not handled in-app** — In-app credit checkout charges a saved card off-session. When the charge requires 3-D Secure authentication, the server returns `status: 'requires_action'` and the client falls back to the website checkout with tips. The full Stripe.js `confirmCardPayment` challenge flow is not yet built (tracked as Workstreams F-1; spec: `3d_secure_checkout.md` (archived, in git history)).

## Navigation, chrome and layout behaviour

How the app behaves, as opposed to how it looks ([DESIGN.md](../DESIGN.md)). Moved here from the old DESIGN.md and the CSSv2 baseline audit.

### Back navigation (`nav-stack.js`, `nav-controller.js`, `ui/edge-swipe-back.js`)

One back stack, one history owner: `nav-controller.js` is the only module that calls `pushState`/`replaceState`/`back`/`go` and the only `popstate` consumer; the router, modal-nav, Settings, Teams and Auto-Book go through `nav`. The pure stack model is `nav-stack.js`.

- **Levels.** `route` (tab root, Settings pane, Team page, Auto-Book; rebuildable from the URL) and `page` / `layer` (modal-nav overlays, not rebuildable). `stackFromRoute()` builds the parent chain for a deep link: `/teams/:id` is Home > Teams > Team; `/settings/gym-x` is Home > Settings > Gyms > gym; mobile Auto-Book is Bookings > Auto-Book.
- **Two modes.** `sync` (Safari tab, Android, desktop): one history entry per level, so browser or OS back pops one level; Back at a non-Home tab root goes to Home first, Back from Home leaves. A tab switch re-bases history (`history.go(-n)` to the shared level, then replace or push; queued, 500 ms timeout). `flat` (iOS standalone, or `?navmode=flat`): history never grows (every URL write is `replaceState`) and Back is applied straight to the stack, so the system edge swipe has nothing to go back to. `?navmode=sync|flat` overrides detection for the session.
- **One Back.** Every header Back, modal-nav close and the edge gesture call `nav.back()`, never `history.back()`. A level with an unsaved-changes guard (`canClose`) is asked first.
- **Cross-tab jumps** (Home or Teams to a gym's Settings) push the whole destination chain, so Back stays inside Settings and ends at Home. A tab tap pops or re-bases to that tab's root; any route change closes open pages.
- **Timetable.** Day and filter changes add no back entry on mobile (`replaceState`); desktop adds one level per burst.
- **Edge swipe (iOS standalone only).** Starts within `EDGE_PX` (24px) of the left edge when `nav.canGoBack()`; locks on horizontal dominance (`dx>10 && dx>1.5*|dy|`); drags the current surface; commits past 35% of the width or on a flick, then calls `nav.back({ instant: true })` so the page skips its own slide-out (`.app-page-instant`). A guarded level springs back and then asks. Other horizontal gestures (day swipe, week pager, pull-to-refresh, onboarding carousel) ignore touches that carry `e.__edgeBack`. Mark a widget that needs its own horizontal drag (zoomed spot map, range input) with `data-no-swipe-back`. Do not set `overscroll-behavior-x: none` on the page root outside `html.nav-flat`.

### Status-bar band and safe areas (iOS 26+ installed PWA)

An installed iOS 26+ app uses `black-translucent`, so the page reaches the top edge and `env(safe-area-inset-top)` is above zero. `safe-area.js` sets `html.sa-cover` only when the app is standalone and that inset reads above zero; every rule for it is scoped to `sa-cover`, so Safari tabs, desktop, old installs and builds reporting an inset of 0 (WebKit bug 301994) are unchanged.

- One fixed band (`body::before`, inset height) wears the header colour (`--header-solid-bg`) while the header shows and fades out with the header slide (`html[data-hdr-hidden]`). The header carries the inset as top padding, so `--app-header-h` already includes it.
- iOS also blurs content beneath the status bar past the inset (measured: 10pt bar at 13pt below is blurred, 27pt nearly crisp). It cannot be disabled, so `sa-cover` sets `--sa-edge: 16px` (and `--sa-edge-bar: 32px`) and the header, toasts, onboarding top bar, login card and mobile page headers add it to their top padding. Raise `--sa-edge` if chips still look soft; everything keys off it.
- Sticky bars (timetable date and filter bars, `.app-hbar-sticky`) travel `--hdr-hide-d` = `--app-header-h - --sa-top - --sa-edge-bar` (defined on `#app-container`), parking at inset + 32px and sliding in step with the header. Outside `sa-cover` both terms are 0.
- Short pages hide the header too: `scroll-collapse.js` collapses once scrolled 12pt and reveals after 6pt of upward travel from the lowest point reached.
- **`ui/status-bar.js` is the only writer of `<meta name="theme-color">` (R5m).** It derives the colour from the theme and the surface on top (`--bg` under a full-screen page or onboarding/login, else `--header-solid`), replaces the tags (iOS ignores an edited `content`), keeps one media-scoped tag per scheme in Auto so a system appearance switch applies with no script running, and re-runs on theme change, system appearance change, `visibilitychange`/`pageshow`, modal-nav's `app-pages-change` and a flow showing or hiding. Pinned by `status-bar.test.js`.
- Never use a literal 0 or a 3px strip for the safe area under `sa-cover`. iOS older than 26 keeps `default` (black-translucent forces white status icons, unreadable in light mode).

### Collapsible gym header (`ui/header-gyms.js`)

The mobile header is a 48px bar at rest; while the gym chips slide out it grows by 14px to 62px (`OPEN_EXTRA_PX`). The growth is an overlay: `--hgym-x` is subtracted in `measure()`, so `--app-header-h` and page content never move. Chips fade their own background (never the logo plate, count or loading ring) to 25% over 2.4 s once the first load or a pull-to-refresh settles; the fade lives on the strip container (`.is-muted`), so chip rebuilds keep it. With 5 or more linked, enabled gyms (setting "Show gyms in app header" = Automatic) a 32px progress ring replaces the strip: tapping it slides the chips out (no fetch), horizontally scrollable when they overflow, and they return 5 s after the last gym finishes loading (a new gym load resets the timer). Only transform, opacity and clip-path animate; reduced motion crossfades.

The Offline pill (`.app-offline-pill`) sits in the header; tapping it opens a "Last updated" and Retry popover. A warning dot (`.app-tab-dot`) marks the Settings tab when a gym needs a login. The account menu (`account-menu.js`) is a vertical nav, 84px wide, icon over a 12px caption, 56px items.

### Bottom-nav mode (`index.html`, `nav-lens.js`)

An inline script sets `html.nav-glass` when installed (`display-mode: standalone` or `navigator.standalone`), else `html.nav-docked`. `?nav=glass`, `?nav=docked` override it (persisted in `localStorage.appNavMode`), `?nav=auto` clears it. Glass geometry lives inside `@supports (backdrop-filter)`; without it the docked bar stays. `nav-lens.js` publishes `--lens-x` and `--lens-w` for the `.app-nav-lens` capsule behind the active tab (transform and width only). `--nav-clear` (bar plus gap) feeds every scroll container's bottom padding. `prefers-reduced-transparency` swaps both modes to `--glass-solid`; `prefers-reduced-motion` removes the lens transition. Tabs stay at least 56px tall. Material and sizes: DESIGN.md §2.7, §3.12.

### Onboarding contract (`ui/onboarding.js`)

Step logic, persistence (`appOnboardingStep`), skip and finish are a contract, separate from the look. Progress phases are Welcome, Install (if offered), Account, Gyms, Name, Setup. Entrance animation plays only when a step first renders (`.is-entering`), never on in-step re-renders; reduced motion crossfades. Login and signup (`#app-login-container`) are in-flow with no fixed tray, so the container scrolls and the iOS keyboard never covers a field. Markup contract (ids, `autocomplete` username / current-password / new-password, handlers) stays as is.

### Do not regress

Facts that earlier CSS work paid for. A change that breaks one needs a test or a measurement showing why it is safe.

- `[hidden] { display: none !important }` stays (inline `display` otherwise beats the UA rule).
- Table rules: the timetable Status column keeps its fixed width, `.app-table { max-width: 100% }`, and `.app-table-container` needs `overflow: hidden` with its radius. Table-cell and settings-menu rules need `!important` and source order after the base rule.
- Capability-gated markup gates its event wiring too; an unknown capability defaults ON (invariant 6).
- No horizontal page overflow on Home, Timetable, Bookings, Auto-Book or Settings at 375, 390 and 430px (`documentElement.scrollWidth` equals the viewport). Home's carousels scroll inside themselves; keep them page-overflow-free.
- Viewport meta keeps `viewport-fit=cover, maximum-scale=1, user-scalable=no`; bottom padding uses `env(safe-area-inset-bottom)`.
- Inputs, selects and textareas are 16px so iOS does not zoom on focus.
- Body text is Inter 14px; Fraunces is applied only through the TYPE ROLES block of `styles.css`, never on a component.
- Every control has a 44px hit area (DESIGN.md §2.9).

## Client-Side Storage Schema (PWA)

Storage keys, IndexedDB, custom events, CSS classes/ids and service-worker caches use the neutral `app` prefix (`appTheme`, `app-cache`, `.app-ovl`). There is no legacy-key shim: the old `psycle*`/`sweat*` names are gone. Do not introduce gym- or product-named prefixes.

| Key | Location | Purpose |
|-----|----------|---------|
| `appLocalToken` | `localStorage` | Local JWT (30-day, issued by server BFF) |
| `appUserId` | `localStorage` | Per-user cache key prefix, set after login |
| `appTheme` | `localStorage` | Theme preference: `auto` \| `light` \| `dark` |
| `appDefaultFilters` | `localStorage` | Saved timetable filter selections (locations, instructors, eventTypes, bookmarks) |
| `appCacheEvents` / `appCacheMeta` | IndexedDB | Cached timetable events + metadata |
| `appCacheTime` | `localStorage` | Cache timestamp for TTL check |
| `appActiveStudioIds` / `appActiveStudioIdsTime` | `localStorage` | Active studio IDs for Spot Maps manager (24h TTL) |
| `appOnboardingComplete` | `localStorage` | Onboarding completion flag (value = version string) |
| `appOnboardingStep` | `localStorage` | Current onboarding step (resumable on iOS after install relaunch) |
| `appInstallPromptDay` | `localStorage` | Local day (`YYYY-MM-DD`) the existing-account install page last showed |
| `appInstallGateOverride` | `localStorage` | QA override for the install gate (JSON; see above) |

IndexedDB database `app-cache` (v3) has two stores: `cache` (raw timetable events + metadata) and `api-responses` (all API GET response caching, per-user key prefix isolation).

**Teams data is cached on the device** (WN-13, decision D4, `teams-api.js`). The Team list and Team page reads (`list`, `today`) are written to `api-responses`; `ui/teams.js` paints the cached copy at once, then always fetches fresh and repaints only if it differs. Any Teams write (`call` with a non-GET method) invalidates the `/api/teams` prefix, and logout clears the whole store. A failed refresh over cached data shows a quiet "Couldn't refresh" line; with nothing cached it shows the mascot, "Teams can't load right now" and Retry (never a card or the raw error). This reverses the earlier "uncached privacy projection" rule; the owner accepted the privacy trade-off.

## Timetable filters: stored vs effective picks

- `timetable.js` keeps every pick (stored), including picks a gym toggle hides, so they return when that gym is shown again; they are saved and put in the URL as they are.
- Rows, the Filters badge, rail chips and drawer summaries all read the **effective** picks from `ui/effective-filters.js` (pure, tested): the picks that can still match under the other filters, judged per gym (gyms, then locations, then workouts, then instructors). Unknown ids are kept (unknown means permissive). Never count or filter on the stored arrays directly.
