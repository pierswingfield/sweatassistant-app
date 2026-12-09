# Design refresh, Phase 2: the modern design language as built

Read-only analysis, 2026-12-07. Method: class names extracted from the emitting JS (home.js, home-card.js, home-teams.js, widget-registry.js, personal-stats.js, teams*.js, onboarding.js, setup-guide.js); rules extracted from `client/src/styles.css` (14,182 lines) with a throwaway script and summarised in bulk by Gemini (2 calls, `flash-high`); every number quoted below was re-derived with grep or a Python rule-walker, not taken from Gemini. Nothing was rendered in a browser, so appearance claims are marked "verify". "Modern" = selectors matching `tm-*`, `home-*`, `app-onb-*`, `app-setup-*`, `app-about-*`, `#app-panel-home`; "legacy" = everything else (2,556 rules vs 1,237 modern).

Headline: the modern areas are not a different system, they are the documented system actually followed. The gap is mostly (1) a more disciplined use of the same tokens, (2) a handful of extra recipes (tonal tile, glass hero objects), and (3) the legacy areas' literal px, `!important` and per-screen overrides.

Measured contrast between the two (rule-level, from the walker):

| Metric | Modern (1,237 rules) | Legacy (2,556 rules) |
|---|---|---|
| `font-size` via `--text-*` token vs literal px | 117 vs 82 | 84 vs 390 |
| `border-radius` via `--radius-*` token | 23 | 50 |
| Literal px radii, on scale (8/12/20/24) vs off | 17 vs 76 | 55 vs 108 |
| `!important` | 68 | 935 |
| Raw `#hex` / `rgba(` in rules | 15 / 2 | 78 / 7 |
| `color-mix()` tints | 153 | 449 |
| Rules with font-size below 12px | 19 | 31 |
| `text-transform: uppercase` rules | 12 | 34 |
| Non-`none` `backdrop-filter` rules | 8 | 7 |
| Inline `style="` attributes in JS | home 0, teams 0, onboarding 4 | timetable 99, settings 11, bookings 2 (149 total in all JS) |

## 0. Where the tokens live (the "3 :root blocks" and the rest)

| Block (styles.css line) | Holds |
|---|---|
| `:root` L44 | Safe-area, font families, type scale `--text-2xl..xs`, radii, spacing `--space-*`, motion durations/easings, tap target, focus ring, gym brand defaults |
| `:root` L129 + light `@media` L223 + `[data-theme=light]` L314 | All colour: surfaces, text, borders, accent/clay, CTA, feature identity, discipline, semantic, effort, shadows, old glass |
| `:root` L11218 + light media + `[data-theme=light]` | `--tone-ink`, nav sizing, `--bar-*`, `--lg-*` Liquid Glass material, `--nav-ink` |
| Other `:root`: L673 (`--disc-boxing/strength/conditioning`), L6265 (`--ab-rail-w`), L8821 (`--page-solid`, `--header-solid*`), L8842 (`--ab-card-max-w`, `--page-gutter-desktop`), L10026 (`--gym-tick-*`) | Strays that belong in the three blocks |
| `#app-helper-container` L~12459 | `--orb-hi/--orb-lo` (the tile highlight material), `--onb-*` tokens sit in the onboarding block near L11332 and L11534 |

225 custom properties are declared in styles.css; 19 are never referenced (section c).

## (a) The modern language spec

Every value below was seen in the cited selector. Where the modern areas disagree with each other, the disagreement is listed and a pick is made.

### a1. Proposed token set (name: value)

Colour (dark / light values stay as in the L129 block; only the names to keep are listed):
- `--bg`, `--surface` (card), `--surface-2` (resting control fill, 4.5% tint), `--surface-inset` (input wells, switch tracks), `--surface-raised` (toasts, popovers)
- `--text`, `--text-secondary`, `--text-tertiary`
- `--border` (card/list hairline), `--border-strong` (control outline), `--separator` (row dividers)
- `--accent` (text, ring, link), `--accent-fill` + `--on-accent-fill` (the only filled-control pair), `--accent-fill-hover`
- `--success`, `--warning`, `--danger`, `--info`, plus a defined `--on-danger` (today referenced with a `#fff` fallback at L10363, and `.tm-btn-danger` hard-codes `#fff` / `#1a1a1a` per theme)
- `--tone-ink` (tints a surface warm), `--orb-hi`, `--orb-lo` (tile highlight and inner shade)
- Feature identity: one family, clay-tinted (see section d1): `--cta-book`, `--cta-wait`, `--cta-auto` retained; `--feat-autoupgrade` deprecated
- Tint steps (a rule, not tokens): `color-mix(in srgb, <ink> N%, transparent)` with N in {6, 10, 14, 22, 45}. Modern code uses 15 different percentages for `--text` tints and 24 for accent tints; the steps above cover the clusters (see c4)

Type (modern areas use only these):
- Families: `--font-sans` Inter for everything; `--font-serif` Fraunces 600 for page title, group/section title, card title and hero figures (`.tm-page-title`, `.tm-group-title`, `.tm-card-title`, `.tm-stat-big`, `.app-onb-title`)
- Scale: `--text-xs` 12, `--text-sm` 13, `--text-base` 14, `--text-md` 15, `--text-lg` 16, `--text-xl` 18, `--text-2xl` 22 (26 at 768px+), plus one new step `--text-display` 28 (replaces the 26/27/28/30 cluster: `.tm-page-title` 28, `.app-setup-headline` 27, `.tm-hero-title` 26, `.tm-pitch-headline` 30, `.tm-stat-big` 30)
- Weights: 400, 500, 600, 700 only. Modern buttons are 600 (`.tm-btn`), CTAs 700 (`.home-book-all`, `.home-favourite-cta`)
- Line heights: `--lh-tight` 1.15, `--lh-snug` 1.3, `--lh-body` 1.45 (already defined; modern uses 1.1-1.5)

Radius: `--radius-sm` 8, `--radius-control` 12, `--radius-card` 20, `--radius-sheet` 24, `--radius-pill` 999, and `50%` for circles. The modern areas also use 16 (stat tiles, `.tm-goal` at 20, former Home well) and 18 (`.app-onb-perk`); fold 16/18 into 12 or 20.

Spacing (4px base, as defined): `--space-1..6, 8` = 4, 8, 12, 16, 20, 24, 32. The modern rhythm is 12 (dominant gap, 25+ rules), 8 (20+ rules), 10, 16. Card padding 16 (`.tm-card`) or `16px 12px` (`.home-widget`); row padding `12px 14px`; control padding `0 16px` (`0 12px` small).

Elevation: card = `--shadow-card`; sheet = `--shadow-sheet`; tile = `inset 0 1px 0 var(--orb-hi), 0 3px 10px color-mix(in srgb, var(--tone-ink) 7%, transparent)` (name it `--shadow-tile`); glass = `--lg-shadow`.

Motion: `--dur-fast` 100, `--dur-base` 180, `--dur-slow` 240, `--dur-page` 300; `--ease-out` (168 uses) and `--ease-spring` for release; header-only `--dur-slow-header` 520 / `--ease-header`. Press: `scale: var(--press-scale)` (.96) and `filter: var(--press-dim)` on `:active`.

Hit area: `--tap-min` 44. Inputs 16px text.

### a2. Component specs

Card (`.tm-card`, `#app-panel-home .home-widget`, L10639): `background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-card); box-shadow: var(--shadow-card); padding: 16px` (Home `16px 12px`). No blur. A flat variant drops the shadow (`.tm-card-flat`). Note: L10405 once gave Home widgets a tonal well (`surface 90% / tone-ink 10%`, 16px, no border); L10639 ("4a.5 Shared card recipe (U3-5)") fully overrides it (background, border, radius, shadow, padding), so the well is dead code and the Phase 1 doc claim "Home is a tonal well" is stale.
Tile (inner card inside a card, `.home-credits-tile`, `.home-attendance-tile`, `.home-favourite-card`, `.home-instructor-card`, `.tm-stat-tile`): gradient highlight `linear-gradient(155deg, color-mix(in srgb, var(--orb-hi) 28%, transparent), transparent 65%)` over `surface 91% / tone-ink 9%`, `1px` border at `border-strong 75%`, radius 12-16, the tile shadow above. This is the only "card in card" the modern code allows; stat tiles use the cheaper `color-mix(in srgb, var(--tone-ink) 5%, var(--surface))` with radius 12 (`.app-exercise-tiles .tm-stat-tile`).

Button, one family (from `.tm-btn`): `display: inline-flex; gap: 6px; min-height: var(--tap-min); padding: 0 16px; border-radius: var(--radius-control); font: 600 var(--text-base)/1.1 var(--font-sans); border: 1px solid` and press feedback.
- Primary (`.tm-btn-primary`): `background/border: var(--accent-fill); color: var(--on-accent-fill)`; hover mixes 88% accent-fill with `--text`. The Home CTAs (`.home-book-all`, `.home-favourite-cta`) are the same fill in a pill with weight 700 and `min-height` 48 / 36 (36 is under the 44 rule: verify its hit-area extension).
- Secondary (`.tm-btn`): `background: var(--surface-2); color: var(--text); border-color: var(--border-strong)`.
- Tertiary / ghost (`.tm-btn-ghost`, `.home-view-all`, onboarding `.app-btn-mini[data-quiet]`): transparent, `--accent` or `--text-secondary` text, optional inset 1px `--border-strong`.
- Destructive: modern has two, `.tm-btn-danger` (solid `--danger`, hard-coded `#fff`/`#1a1a1a` text) and `.tm-btn-danger-ghost` (transparent, `--danger` text, 45% `--danger` border). Recommend the ghost as the default destructive and the solid only on the final confirm.
- Modifiers: `-sm` (`padding: 0 12px; font-size: var(--text-sm)`), `-pill` (radius 999), `-block` (full width).
- Disabled: `opacity: .55` (`.tm-btn`); legacy `.app-btn:disabled` instead swaps fill to `--surface-2` and text to `--text-tertiary`. Pick one.

Chip / pill: `.tm-chip` (interactive: `min-height: 44px; padding: 0 12px 0 6px; radius 999; surface-2; 1px border-strong; 600 13px`), `.tm-pill` (read-only status: `padding: 3px 10px; radius 999; 600 12px/1.3; background: color-mix(in srgb, var(--text) 6%, transparent); color: var(--text-secondary)`), `.tt-team-badge` (accent 12% tint, 700 12px, 30px high). Rule: chips are interactive and 44px; pills are labels, 12px, sentence case.

List row (`.tm-list`, `.tm-li`, `.tm-sw-row`, `.tm-mrow`): the list is one card (`surface`, `1px --border`, radius 20, `overflow: hidden`) with `> * + *` `border-top: 1px solid var(--border)`; row is `display: flex; gap: 12px; padding: 12px 14px; min-height: 56px`, title `600 14px` (`.tm-t`), sub `13px --text-secondary` (`.tm-li-sub`), trailing chevron `--text-tertiary`; tappable rows get `hover: color-mix(var(--text) 4%, transparent)` (no hover on touch matters little). Dense variant 52px (`.app-workout-class .tm-sw-row`).

Section header: two live recipes. Teams `.tm-group-title` = Fraunces 600 19px, `margin: 22px 2px 8px` (first child 4px; 24px between `[data-sec]` blocks). Home `.home-widget-title` = Inter at `--text-xl` 18px, `--lh-snug`, in a flex heading row `gap: 12px; min-height: 28px; margin-bottom: var(--space-3)`; sections separated by 48px on mobile. Pick one: serif 18-19px with 24px above / 8-12px below. The page title is `--page-title-size` 22 (26 at 768px+) at 600, or `--text-display` on Teams.

Sheet / modal: modern uses three. Onboarding page-sheet `.app-onb-sheet` (`max-width: 480px; padding: 8px var(--onb-gutter) calc(env(safe-area-inset-bottom) + 12px); gap: 12px`, gutter 20px, 28px wide). Teams overlay `.tm-ovl` (`background: color-mix(in srgb, var(--bg) 60%, transparent)`, card `.tm-ovl-card`: `background: var(--bg); border: 1px solid var(--border-strong); radius 24; shadow-card; max-height: min(86vh, 860px)`). Invariant 7 (every modal is a full-screen page on mobile via `modal-nav.js`) applies to all; the card chrome is desktop-only. Recipe: bg `--bg`, border `--border-strong`, radius `--radius-sheet`, `--shadow-sheet`, overlay `color-mix(--bg 60-70%, transparent)` with no blur.

Input (`.tm-input`): `min-height: 44px; padding: 0 14px; radius 12; background: var(--surface-inset); border: 1px solid var(--border-strong); color: var(--text); font: 400 16px var(--font-sans)`; focus `border-color: var(--accent)` (add the ring from 3.7). Label `.tm-field-label` 600 13px, field gap 6px. Legacy value contrast in section b.

Toggle: three exist. `.tm-switch-track` 48x28, 20px knob, checked = `--success` green; `.app-onb-switch` 44x26, 18px knob, checked = `--accent-fill`; legacy `.app-switch` 36x20, checked = `--accent-fill`. Pick `.app-onb-switch` geometry (44x26) with `--accent-fill` (consistent with the one brand accent; green is a status colour). Row = `.tm-sw-row` (56px).

Empty state: `.tm-empty` (centered column, `gap: 16px; padding: 28px 20px`, body `max-width: 36ch`, 15px/1.5, `--text-secondary`) for page-level; `.home-widget-empty` (`font: 400 13px/1.4 --text-secondary; margin: 4px 0 0`) for widget-level. Loading: `.tm-loading-skeleton` (`i` bars `radius 8`, `color-mix(--text 8%)`, `personal-skeleton 1.8s ease-in-out infinite alternate`) rather than a spinner, spinner `tm-spin .8s` only for in-flight actions. Legacy has no equivalent (the only empty-ish rule outside is `.app-card-error`).

Glass (modern use, narrowly): `--lg-blur` (`blur(24px) saturate(1.8) brightness(1.04)`) on the onboarding body/footer/hero/progress/back-top/feature-card group (L11357) and the login form (L11560); `blur(10px) saturate(1.3)` on Teams hero objects `.tm-orb`, `.tm-tav-orb`, `.tm-goal`; `blur(14px)` on `.tm-tav-badge`; `blur(8px)` on `.tm-info-text`. Each is paired with an `@supports not` opaque `--glass-solid` fallback and a `prefers-reduced-transparency` swap (L11313, L11372, L11569, L11572, L11686, L11691).

### a3. Which button family is "modern"

`.tm-btn*` is the modern one. Evidence: 15 files / 104 uses, 100% tokenised, `min-height: var(--tap-min)`, ghost/danger-ghost/sm/pill/block modifiers, no `!important`. It was written for Teams but is already used by Home (`home.js`, `home-teams.js`), `workout-log-page.js`, `class-history-page.js`, `member-features.js`. The `app-` prefix is the neutral one (invariant 11), so the consolidated name should be `.app-btn` with the `.tm-btn` values; `tm-` is a Teams prefix that has spread beyond Teams.

Buttons on screen (families found, 11): (1) `.app-btn` + `.primary/.danger/.warning` + `-primary/-secondary/-ghost/-destructive`; (2) `.app-btn-mini` / `.app-action-btn-mini` + 7 `variant-*` colour classes (danger, danger-strong, warning, warning-solid, success, success-muted, autoupgrade, neutral, debug); (3) `.tm-btn*`; (4) `.abtn-*` (not a visual family: the async busy/success/settle state layer wrapped around any of the others, only `async-button.js`); (5) timetable action lanes `.app-tt-*`, `.app-mobile-seg`; (6) onboarding and setup `.app-onb-continue`, `.app-onb-footer .app-btn-primary` (gradient + inset highlight), `.app-onb-back-top`, `.app-onb-skip`, `.app-setup-primary` (48px); (7) Home CTAs `.home-book-all`, `.home-favourite-cta` (+5 variants), `.home-view-all`, `.home-widget-retry`; (8) chips and pills: `.tm-chip`, `.tm-pill`, `.fr-chip` (32px), `.tt-team-badge`, `.badge-pill`, `.app-refreshing-chip`; (9) icon buttons: `.tm-icon-btn`, `.app-modal-close-btn`, `.app-toggle-btn` (64px circle), `.app-hbar-back`, `.app-tab-refresh-btn`; (10) segmented: `.app-segmented`, `.tm-seg`; (11) bottom nav `.app-bottom-nav-btn`. Six of them (1, 2, 3, 5, 6, 7) compete as "the action button" with near-identical base values but different heights (36 / 40 / 44 / 48), radii (8 / 10 / 12 / 999) and weights (600 / 700).

Files per family (non-test JS): `.app-btn` 18, `.app-btn-mini` 8, `.tm-btn` 15, `.abtn-` 1, `.app-tt-` 3, `.badge-pill` 2, chips 15, `.app-segmented` 2. Note `onboarding.js` emits `.app-btn` 24 times and `.app-btn-primary` 14 times, then restyles them with `.app-onb-footer` / `.app-onboarding-container` overrides, so the "modern" onboarding is legacy buttons plus overrides.

## (b) Legacy to modern mapping

| Legacy selector / pattern | Where used (screens) | Modern replacement |
|---|---|---|
| `.app-btn` base (surface-2, 44px, 12px radius) and `.app-btn-primary` (`padding: 14px`, 700, no border, `--shadow-card`) | 18 JS files incl. timetable, settings, bookings, credits, calendar, gym settings, spotmap, spot-setup, overlap, feedback, booking-chrome, policies, auth (`main.js`) | `.tm-btn` / `.tm-btn-primary` values under the `.app-btn` name; drop the per-screen overrides (`.app-settings-card .app-btn` 13px/10px radius, `.app-gym-conn-actions .app-btn` 11px, `.app-bk-compact .app-btn` 48px/16px, `.app-overlap-actions .app-btn`) |
| `.app-btn.danger` / `.cancel-confirm`, `.app-btn-destructive` (solid `--danger` + `#fff`, dark theme re-skinned as tinted ghost via `:root:not([data-theme=light])`) | settings, bookings, booking modal, credits | `.tm-btn-danger-ghost` default; solid only for the final confirm; text colour from `--on-danger` |
| `.app-btn-mini` + `.app-action-btn-mini` (36px, radius 8, 12-13px) with 9 `variant-*` colour classes | 8 files: settings, gym-settings-section, timetable, credits, home-connections, main, onboarding, bookings | `.app-btn` + `-sm` (44px hit area via padding or pseudo-element); drop colour variants, keep 4 semantics (primary, secondary, ghost, destructive); `variant-debug` and `variant-autoupgrade` removed |
| `.app-btn-secondary, .home-widget-retry` (36px) | credits, calendar, home | `.tm-btn` (44px) |
| `.app-tt-seg-more`, `.app-mobile-seg` timetable lanes (122px segment + 40px caret, 22px chip) | timetable | Keep as a timetable-specific control; align radius 12 / 44px / `--accent-fill`, remove `--feat-autoupgrade` scheduled state |
| `.badge-pill` (radius 6, 12px, uppercase 0.3px, 11+ state modifiers, `border: none !important`) | credits, timetable | `.tm-pill` (radius 999, 12px, sentence case) with 4 states: success, warning, danger, neutral |
| `.fr-chip` (32px, 11px body), `.tm-wday` (14px radius, 10px uppercase day name) | filter rail, timetable day strip | `.tm-chip` (44px, 13px) in the sheet; day strip name to 12px sentence case |
| `.app-section` (radius 20, padding 20, border, shadow; on My Bookings radius 20 to 0 on mobile pages, padding 16) | credits (the only JS user), My Bookings panel via CSS | `.tm-card` (padding 16) |
| `.app-section h3` (18px, later 16px `!important`, later 13px 700 uppercase with underline, My Bookings 22px) | My Bookings, credits | `.tm-group-title` serif 18-19px, no underline, no uppercase |
| `.app-modal-content` (radius 24, width 960, header on `--surface-inset`) / `.app-modal-card` (520px) / `.app-modal-header` / `.app-modal-body` 13px | 10 files: timetable, booking-chrome, overlap-modal, spot-setup, modal-nav, credits, bookings, main, settings, policies | `.tm-ovl-card` recipe (bg `--bg`, border-strong, radius 24, shadow-sheet); body text 14px not 13px; on mobile the full-screen page (`.app-modal.app-page`, radius 0) as already built |
| `.fr-sheet` (radius `22px 22px 0 0`, `rgba(0,0,0,.55)` overlay, light variant hand-written) | filter rail, share sheet | Same recipe with `--radius-sheet` 24 and overlay `color-mix(in srgb, var(--bg) 60%, transparent)` (removes 2 raw rgba rules at L8699-8700) |
| Inputs: `#app-helper-container input/select` 44px + `.ui-account-name-field .app-input` (padding 11px 14px, border `--border`) + `.app-guest-field .app-input` 13px `!important` + `#app-gym-modal-body .app-input` 48px + older 40px rule in DESIGN 6.3 | main (auth), onboarding, feedback, gym-settings-section, guest-fields, timetable, settings (7 files) | `.tm-input`: 44px, 16px text, `--surface-inset`, `--border-strong`, accent focus border |
| `.app-switch` 36x20 (accent-fill) | gym-settings-section, settings | 44x26 `.app-onb-switch` geometry |
| `--feat-autoupgrade` violet (32 rules) | timetable chip/seg, booking modal (`.app-bk-helper`, `.app-bk-class-release`), spotmap (`.app-spot.is-current`), settings (`.set-*`, `.bk-editor-save`, `.bk-upgrade-submit`), `.ui-terminal-*`, debug and refresh buttons, `.app-upgrade-status-chip` (7 JS files) | `--cta-auto` clay-tint family; see d1 |
| Literal `font-size` px (390 in legacy rules) and sizes under 12px (`.app-bottom-nav-btn` 10px `!important`, `.app-gym-conn-actions .app-btn` 11px, `.tm-wday-name` 10px, `.tt-av` 10px) | Global | `--text-xs..2xl` tokens; bottom nav label 12px |
| `transition: all` (29) and literal durations (61 values outside `--dur-*`; 162 `--dur-*` uses) | Global | `--dur-*` + `--ease-out`, named properties only |
| Inline `style=` colour and layout in JS (timetable 99) | timetable, settings, bookings | Classes with tokens (already the DESIGN rule; modern files have 0 to 4) |
| Credits cart `.cr-*` uses undefined `--text-primary` (9) and `--border-subtle` (6) | credits | `--text`, `--border` (these currently resolve to nothing, so text inherits and borders are missing: verify) |
| Auth pages (`.app-login-container .app-btn-primary` pill 16px/700) and onboarding `.app-onb-footer .app-btn-primary` (gradient + accent-70% border + inset highlight) | login, signup, onboarding | One primary with the pill modifier; the gradient highlight is a decision (d), the default is flat `--accent-fill` |

## (c) Token cleanup

### c1. Dead (declared, never referenced via `var()` in CSS, JS or HTML): 19 of 225

`--auto-not-scheduled`, `--on-auto-not-scheduled`, `--buy-credits-bg`, `--on-buy-credits`, `--feat-waitlist`, `--font-mono`, `--fs-stat`, `--gap-element`, `--gap-section`, `--pad-card`, `--glass-bg`, `--glass-blur`, `--glass-edge`, `--gym-ink-hover`, `--gym-pip`, `--page-solid`, `--space-10`, `--space-filter`, `--space-panel`. (`--fs-stat` has a 768px override at L464 that is also dead.) The comment above `--glass-blur` still says glass is "ONLY bottom nav, sticky top and modal headers" and is itself stale (d2).

### c2. Duplicates and aliases (dark block, same value)

- `#050505`: `--bg`, `--page-solid` (dead)
- `rgba(255,238,215,.10)`: `--border`, `--glass-edge` (dead)
- `#d68b6f`: `--brand-clay` (1 use), `--feat-autobook` (2 uses); near `--accent` `#e09a7f` and `--accent-fill` `#c9785c`
- `#1a1411`: `--on-accent-fill` (29), `--on-accent` (26), `--on-cta`, `--on-effort` (the effort one is legitimately separate); `--on-accent-button` (3) is an alias of `--on-accent-fill`; `--accent-btn-bg` (3) and `--cta-book` (5) are aliases of `--accent-fill`. Collapse to `--accent-fill` / `--on-accent-fill`
- `#d9c4e2`: `--on-auto-pill`, `--on-auto-not-scheduled` (dead)
- `#3a2a22`: `--waitlist-btn-bg`, `--buy-credits-bg` (dead); `#e8c8b8`: `--on-waitlist-btn`, `--on-buy-credits` (dead), `--on-header-credits`; `--header-credits-bg` `#3b2a22` is one hex digit off. `--waitlist-bar-bg/fg` are aliases of the waitlist button pair
- `#e5b03e`: `--feat-quickbook` (2), `--warning` (86)
- Glass material is five parallel families: `--glass-bg/--glass-solid` (old), `--nav-glass-bg`, `--bar-bg`, `--lg-fill`, `--onb-glass-fill`; blur is four: `--glass-blur` (18px, dead), `--bar-blur`, `--nav-glass-blur` (22px), `--lg-blur` (24px)
- `--page-title-size` 22 = `--text-2xl` 22 (both flip to 26 at 768px+); `--header-solid` vs `--header-solid-bg`
- Dead spacing aliases `--gap-element` = `--space-3`, `--pad-card` = `--space-4`, `--gap-section` = `--space-6`
- Total: 8 same-value groups (17 tokens), 5 explicit `var()` aliases, 2 glass families

### c3. Referenced but never defined (9 real tokens, 25 references)

`--text-primary` (9, `.cr-*` credits cart), `--border-subtle` (6, credits cart), `--surface-1` (3), `--surface-hover` (1, with a fallback), `--surface-3` (1, `.ab-hist-page-btn:hover`, no fallback), `--feature-violet` (1, Home, falls back to `--accent-fill`), `--on-danger` (1, falls back to `#fff`), `--gym-settings-accent` (2, set from JS at `gym-settings-section.js:141`), `--abtn-fg` (set from `async-button.js:122`; fine). The last two are runtime-set and legitimate; the other seven are bugs. `--timetable-cta-w`, `--app-header-h`, `--vvh`, `--vvt`, `--i`, `--lens-*` and similar are also runtime-set.

### c4. Out-of-scale values

- Font sizes under the 12px floor: 50 declarations (9px 5, 10px 16, 11px 28, 11.5px 1); 19 modern (e.g. `.tm-captain`, `.tm-wday-name`, `.app-about-eyebrow`, `.tm-spot-pill` 10px; `.tm-hero-state .tm-av` 9px), 31 legacy (`.app-bottom-nav-btn` 10px, `.fr-initials` 10px, `.app-gym-conn-actions .app-btn` 11px)
- Font sizes above 12 not on the token scale (12.5, 13.5, 17, 19, 20, 21, 23, 24, 27, 28, 30, 32, 34, 36, 38, 40): about 46 declarations, plus 16 in `rem`/`em` (0.82em, .85rem, 1.1rem, 1.35rem...). 12px has 151 literal uses where `--text-xs` exists
- Weights outside 400/500/600/700: 650, 750, 800 (11), 850, 900, 300: 17 declarations
- Radii off the 8/12/20/24/999/50% scale: 15 distinct values (2, 3, 4, 5, 6, 7, 9, 10, 13, 14, 16, 18, 22, 28, 32) in about 145 declarations; the big ones are 10px (35), 6px (19), 16px (19), 14px (18), 4px (13). Only 74 of ~290 radius declarations use `--radius-*`
- Raw colour: 230 six-digit hex and 96 `rgba(` in the file (Phase 1 had 215/85 outside token blocks; the counts here include the blocks)
- Motion: 61 literal durations and 29 `transition: all`; literal `cubic-bezier()` curves where 4 easing tokens exist
- `!important`: 935 legacy vs 68 modern
- Spacing tokens barely used: `--space-*` has roughly 90 references against hundreds of literal paddings
- Selectors: tokens are declared in 8+ places (section 0)

## (d) Evidence on the four open questions

### d1. Violet for Auto-Book / Auto-Upgrade versus clay tints

- Modern areas contain zero violet. The only modern reference, `.home-favourite-cta.variant-autoupgrade` (L10359), reads `var(--feature-violet, var(--accent-fill))`. `--feature-violet` is never defined, so Home's Auto-Upgrade CTA already renders clay. The "violet identity" is therefore not visible on Home today.
- 32 CSS rules use `--feat-autoupgrade` (3 of them the token declarations; 89 `var()` references), all legacy and all on advanced surfaces: timetable scheduled chip and segment, `.app-upgrade-status-chip`, `.app-bk-helper` and `.app-bk-class-release` (booking modal), `.app-spot.is-current` (spot map), settings (`.set-credit-row`, `.set-field-checkbox` accent-color, `.set-floor-*`, `.bk-editor-save`, `.bk-upgrade-submit`), and developer chrome (`.ui-terminal-*`, `.app-debug-btn`, `.app-global-refresh-btn`, `variant-debug`). Seven JS files touch it (copy, main, bookings, spotmap, autobook, timetable, settings).
- A comment at L6006 says "Selection is clay, never violet (violet is reserved for Auto-Upgrade)", so the code has already narrowed violet to a single feature. `--cta-auto` (clay family, `#d9967a`) has exactly 1 use; `--auto` plum 10, `--auto-banner` 4, `--feat-autobook` 2.
- Debug and refresh buttons using the Auto-Upgrade violet is a leak, not an identity.
- Recommendation: drop violet. Differentiate Auto-Book and Auto-Upgrade by icon and label inside the clay family (`--cta-auto`, `--accent` tints at the 10/14/22% steps), as Home already does by accident. That removes 89 references and one hue, and the onboarding brief ("no violet/blue feature colours") agrees. Verify in a browser that violet states (scheduled chip, spot-map "current") stay distinguishable from `--cta-book` in both themes before deleting.

### d2. Is glass pervasive in modern areas?

No. It is concentrated on floating or hero objects and on the onboarding and login sheets, and absent from cards and Home entirely.
- Home: zero `backdrop-filter`. Widgets are solid cards (L10639); tiles are tonal gradients with an inset highlight, not blur.
- Teams: `.tm-card`, `.tm-list`, `.tm-btn`, `.tm-input` have no blur. Blur appears on 5 selectors only, all decorative: `.tm-orb` 10px, `.tm-tav-orb` 10px, `.tm-goal` 10px, `.tm-tav-badge` 14px, `.tm-info-text` 8px (L12476-12825). Phase 1's "Teams cards at blur(10px)" is accurate only for the goal card and hero orbs, not the card system.
- Onboarding and login: the one real "glass sheet" use: `--lg-blur` on the body/footer/hero/progress/back-top/feature-card group (L11357) and the login form (L11560), each with an `@supports not` and reduced-transparency fallback. `.app-onb-perk` explicitly sets `backdrop-filter: none` (L11456), so even onboarding opts out for inner items.
- Chrome: bottom nav and timetable sticky bar (`--bar-blur`, `--lg-blur`).
- Overall: 27 non-`none` `backdrop-filter` declarations in the file, which collapse to roughly a dozen distinct selectors once each `@supports`/media duplicate is removed. Verdict: the material is "chrome + auth/onboarding sheet + Teams hero objects". The rule to write is "cards, rows and tiles are never glass"; DESIGN 3.5's "only nav, sticky bars, modal headers" is out of date but the opposite statement ("approved exception covers half the app") overstates it.

### d3. The 12px floor and uppercase labels in modern areas

- The floor is mostly held in modern CSS (117 token sizes vs 82 literal px), but 19 modern rules still go under it: 9px (hero avatar initials, `.tm-tw-time small`), 10px (`.tm-captain`, `.tm-wday-name`, `.tm-attendee-kind`, `.tm-spot-circle`, `.tm-inclass-pill`, `.tm-spot-pill`, `.tm-trending-count/period`, `.app-about-eyebrow`), 11px (`.home-up-day-head`, `.tm-vbar-lab`, `.tm-head-count`, `.tm-pring > span`, `.tm-workout-place`, `.app-hbar-badge`). Almost all are chart axes, counts, avatar initials and micro-pills, i.e. information-density cases, not body text. Legacy has 31 and the worst offender is the bottom nav label (10px `!important`).
- Uppercase: 12 modern rules (`.app-onb-eyebrow`, `.app-setup-eyebrow`, `.app-about-eyebrow` 10px, `.tm-kicker` 12px/700/.08em/accent, `.tm-tw-kicker`, `.tm-list-section`, `.tm-cf-step`, `.tm-cf-label`, `.tm-goal-name`, `.tm-captain` 10px, `.tm-wday-name` 10px, `.home-favourite-when`) versus 34 legacy rules (badges, table headers, `ab-*` banners and spots, `.app-section h3`, filter heads). The modern ones are eyebrows/kickers, so this is the "eyebrow" smell; it appears in every modern area, so it is a house habit, not an accident, and the onboarding brief already calls the eyebrow "optional and subordinate".
- Recommendation: make 12px a hard floor with no exception list (raise the 19 to 12: chart labels shorten or wrap), and allow uppercase only for the single `.tm-kicker` recipe (12px, 700, 0.08em) or drop it entirely; verify in-browser that the 12px chart axis labels still fit.

### d4. Logo marquee behaviour

The code implements the 8 Nov "continuous loop with tap-to-pause" variant, not the 7 Nov "one 4.5s pass then static" variant.
- `client/src/ui/gym-logo-strip.js` line 2: "Decode once, then repeat at 16 CSS px/s". Line 36: `track.animate(..., { duration: distance / 16 * 1000, iterations: Infinity, easing: 'linear' })`.
- Pause conditions (line 12): explicit tap/Enter/Space toggle (`aria-pressed`, with copy `logosPause` / `logosResume`), hover, focus, `prefers-reduced-motion`, and when the strip is inert or hidden. A fallback `.app-onb-gym-logos` is a manual scroller (`overflow-x: auto`, L7656) overridden to `overflow: hidden; cursor: pointer` at L13091.
- Scope: `gym-logo-strip.js` is imported only by `onboarding.js`, so it runs for the duration of onboarding and nowhere in the daily-use app. That is compatible with PLAN-app-restyling's "no continuous ambient animation in the daily-use app". Other infinite animations in the CSS: `tm-spin` (.8s, in-flight) and `personal-skeleton` (1.8s, loading), both state indicators.
- Recommendation: keep the continuous loop, since it is gated to onboarding, user-pausable and reduced-motion-safe, and delete the "4.5s one pass" text from TEAMS-ONBOARDING-DESIGN so the brief matches the code. If the owner prefers the quieter option, change `iterations` to a single pass and drop the pause button copy. Not verified in a browser.

## Other findings worth carrying into Phase 3

- Home widget recipe is "standard card" not "tonal well"; the docs and the dead L10405 block should both be corrected.
- Section headers differ between modern areas (Teams serif 19px vs Home sans 18px vs My Bookings 22px); the serif count is 14 `font-family: var(--font-serif)` declarations, 11 modern, 2 legacy; the doc's "three roles" is easy to honour once headers are unified.
- Teams uses `--success` green for the toggle-on state while the rest of the app uses clay; green should stay a status colour.
- Onboarding adds a gradient plus inset highlight to its primary button (L13015); this is a one-off in a whole app of flat primaries. Decide with the owner whether the "orb" highlight material (`--orb-hi/--orb-lo`) is part of the system (it is used on Home tiles, Teams orbs, onboarding button and About cards) or only for hero objects.
- Home `.home-favourite-cta` is 36px and `.app-btn-mini` is 36px: under the 44px rule unless a pseudo-element extends the hit area (timetable CTAs do this; verify the others).
- Nothing here was checked in a real browser. Per AGENTS.md, anything user-visible in section (a) should be verified in Chrome (CDP :9222) before it becomes a DESIGN.md rule.
