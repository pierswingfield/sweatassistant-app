# Dibs design system

The rules for every screen of the Dibs PWA. Read it before writing or restyling UI; extend it before adding a new colour, component or pattern, so the app stays one system. Behaviour and wiring (modal-nav, back stack, safe areas, caches) live in [client.md](Architecture/client.md); this file covers how things look and read.

**Status: implemented on branch `design-refresh` (S1 to S27), not yet on prod; where this file and the code disagree, the code wins and this file gets fixed.**

**Reference viewport: 390 x 844 CSS px, light and dark.** Design there first; desktop (769px and up) is an adaptation (§2.5). A change is done when it looks right at 390 in both themes, at 200% text zoom, and with reduced motion and reduced transparency on.

## 1. Principles

- **Calm.** One accent (clay), one filled button per screen, flat surfaces; the class, the time and the spot carry the screen, so chrome stays quiet.
- **Consistent.** Each component below is specified once and reused; a screen that needs something new extends this file first, because per-screen variants drift apart.
- **Tokens, not values.** Component CSS reads `var(--token)`; the one derived-colour idiom is `color-mix(in srgb, var(--token) N%, transparent)` (§2.3), so a theme change is a one-place edit.
- **Light/dark parity.** Every component is checked in both themes; light mode exposes contrast failures first, dark mode exposes muddy tints.
- **The user's gym, Dibs's chrome.** A gym's colour appears only on elements that identify that gym (`--gym-*`, injected by `gym-context.js`); app chrome never reads it, so multi-gym screens stay readable.

## 2. Foundations

### 2.1 Where tokens live

All tokens sit in the token layer at the top of `client/src/styles.css`: one theme-independent `:root` block, one dark `:root` block (dark is the default), then the light values twice, in `@media (prefers-color-scheme: light) :root:not([data-theme="dark"])` and `:root[data-theme="light"]`. `data-theme` on `<html>` is the user's manual choice. Edit both light blocks together. A token declared anywhere else (a component block, `#app-helper-container`) belongs in this layer.

### 2.2 Colour

Text pairs reach 4.5:1 on `--bg` and `--surface` (3:1 for 18px+ or 600-weight 14px+). Check with `node scripts/contrast.mjs`; it is the source of the measured ratios.

| Token | Dark | Light | Use |
|---|---|---|---|
| `--bg` | `#050505` | `#f6f1e8` | page |
| `--surface` | `#202020` | `#fcfaf5` | cards, lists, sheets |
| `--surface-2` | `rgba(255,238,215,.045)` | `rgba(84,56,24,.035)` | the faint tonal well: a wash behind a group inside a card. It keeps its original value; a control never uses it, because 1.3 against the surface needs `--control-fill` |
| `--control-fill` | `rgba(255,238,215,.14)` | `rgba(84,56,24,.16)` | the neutral control fill: secondary button, chip, neutral pill, segmented track (1.35 to 1.51 dark, 1.32 light against both `--bg` and `--surface`) |
| `--control-fill-hover` | `rgba(255,238,215,.19)` | `rgba(84,56,24,.20)` | hover fill of the same controls (1.58 to 1.76 dark, 1.41 to 1.42 light) |
| `--surface-disabled` | `rgba(255,238,215,.08)` | `rgba(84,56,24,.08)` | fill of a disabled control; below 1.3 on purpose, a disabled control is exempt |
| `--surface-inset` | `rgba(0,0,0,.22)` | `rgba(84,56,24,.055)` | inputs, switch tracks, occupied spots |
| `--surface-raised` | `#2a2a2a` | `#fffdf9` | toasts, popovers, menus |
| `--text` | `#f3ede4` | `#1f1b16` | primary text |
| `--text-secondary` | `#b9ae9f` | `#655b4c` | supporting lines, labels |
| `--text-tertiary` | `#948a7c` | `#6e6352` | captions, chevrons, placeholders |
| `--text-disabled` | `#a69c8e` | `#6e6352` | label of a disabled control (§3.1) |
| `--border` | `rgba(255,238,215,.10)` | `rgba(84,56,24,.13)` | card hairline |
| `--border-strong` | `rgba(255,238,215,.18)` | `rgba(84,56,24,.22)` | input, popover and sheet outline; never a chip or button (§2.7) |
| `--separator` | `rgba(255,238,215,.07)` | `rgba(84,56,24,.09)` | row dividers |
| `--accent` | `#e09a7f` | `#a8553a` | links, ghost text, focus ring, selected chip |
| `--accent-fill` / `-hover` | `#c9785c` / `#d58768` | `#b5593d` / `#9e4a30` | the only filled-control colour |
| `--on-accent-fill` | `#1a1411` | `#ffffff` | text on `--accent-fill` |
| `--success` | `#4cc794` | `#047857` | booked, available, done |
| `--warning` | `#e5b03e` | `#9a6600` | needs attention, low credits |
| `--danger` / `--on-danger` | `#f08a82` / `#1a1411` | `#b84343` / `#ffffff` | destructive, failed |
| `--info` | `#7fb0f0` | `#2f6bd1` | guests, neutral notices; never chrome |
| `--row-booked` | `color-mix(in srgb, var(--success) 8%, var(--surface))` = `#242d29` | same recipe, 8% = `#e8f0e8` | booked timetable row background |
| `--row-waitlist` | `color-mix(in srgb, var(--info) 8%, var(--surface))` = `#282c31` | same recipe, 8% = `#eceff2` | waitlisted row background (blue-grey, never green) |
| `--info-ink` | `#96bcee` | `#2a5399` | `--info` text on a waitlisted row or a 22% info fill |
| `--accent-ink` | `#e4ab93` | `#7f442f` | `--accent` text on a 22% accent fill (tinted button, selected chip) |
| `--success-ink` | `#6dcfa4` | `#0c5c44` | `--success` text on a 22% success fill |
| `--danger-ink` | `#f19e96` | `#8a3736` | `--danger` text on a 22% danger fill |
| `--tone-ink` | `var(--text)` | `#5a3d22` | darkens a surface warmly for tiles |
| `--brand-clay` | `#d68b6f` | `#c9785c` | logo and large decorative glyphs only, never text |
| `--nav-ink` | `rgba(243,237,228,.78)` | `#5c4333` | inactive bottom-nav icon and label |
| `--shadow-card` | `0 4px 12px rgba(0,0,0,.30)` | `0 4px 12px rgba(84,56,24,.10)` | level 1 |
| `--shadow-sheet` | `0 18px 48px rgba(0,0,0,.50)` | `0 18px 48px rgba(84,56,24,.15)` | sheets, toasts |
| `--lg-fill`, `--lg-blur`, `--lg-shadow`, `--glass-solid` | see styles.css | | glass material (§2.7) |

Row tints (measured on `--surface`; both are 8% in both themes, and the light waitlist status uses `--info-ink` because `--info` itself drops to 4.39 on the tint):

| Row | Theme | `--text` | `--text-secondary` | status text (tone) | tint vs `--surface` |
|---|---|---|---|---|---|
| Booked | dark | 12.17 | 6.49 | `--success` 6.68 | 1.15 |
| Booked | light | 14.72 | 5.73 | `--success` 4.72 | 1.11 |
| Waitlisted | dark | 12.07 | 6.43 | `--info-ink` 7.17 | 1.16 |
| Waitlisted | light | 14.83 | 5.77 | `--info-ink` 6.51 | 1.11 |

The tint is deliberately faint, so state is never colour alone: the row's inline status (icon plus "Booked" or "Waitlist 3", §3.15) says it, and there is no pill where the tint already says it. On a tinted row use only `--text` and `--text-secondary` (and the status tone) for text; `--text-tertiary` drops to 4.16 on the dark tint, so it is limited to non-text chevrons (3:1).

Data colours are separate families with their own light and dark values: `--disc-*` (discipline tags), `--effort-1..5` + `--on-effort` (workout effort scale), `--gym-*` (runtime gym identity). Auto-Book and Auto-Upgrade have no colour of their own: they use the clay family and are told apart by icon and label (owner decision D1). The old per-feature violet tokens and the per-button call-to-action tokens are retired and must not return (`design-guards.test.js` pins them); a solid fill is `--accent-fill`, an accent mark is `--accent`.

### 2.3 Tints

Tint a token with `color-mix(in srgb, var(--token) N%, transparent)` at one of five steps, so tints read as a set: **6** (ghost hover), **10** (read-only status pill fill), **14** (pressed), **22** (every filled tinted control: tinted and destructive button, selected chip, selected date cell, available spot, async success and error fill). The old 45 step is gone, because tinted controls carry no border. A 22% fill measures 1.33 to 1.37 against `--surface` and `--bg` in light and 1.38 to 1.56 in dark; the text on it is the matching `--*-ink` token (§2.2), 5.0 or better in light and 5.2 or better in dark. Darken a surface with `color-mix(in srgb, var(--tone-ink) 5%, var(--surface))` so it goes warm, never grey.

### 2.4 Type

Inter is the UI face. Fraunces 600 stays exactly where it is today (owner decision D4): page titles, section headers, sheet and modal titles, hero figures and the product wordmark. Everything else is Inter: card titles, row titles, class names, times, the date strip and buttons. Roles are classes in the TYPE ROLES block of `styles.css`; semantic level (h1-h4) is independent of role, and a component never sets `font-family: var(--font-serif)` itself.

| Role | Face | Size (token) | Weight | Line-height |
|---|---|---|---|---|
| Display | Fraunces | 28 (`--text-display`) | 600 | 1.15 |
| Page title | Fraunces | 22, 26 at 769px+ (`--text-2xl`) | 600 | 1.15 |
| Section header | Fraunces | 18 (`--text-xl`) | 600 | 1.3 |
| Sheet and page header title | Fraunces | 16 (`--text-lg`) | 600 | 1.3 |
| Large body | Inter | 16 (`--text-lg`) | 400 / 600 | 1.3 |
| Card title | Inter | 15 (`--text-md`) | 600 | 1.3 |
| Body, row title, button | Inter | 14 (`--text-base`) | 400 / 600 | 1.45 |
| Compact body, row sub-line, field label | Inter | 13 (`--text-sm`) | 400 / 600 | 1.4 |
| Caption, pill, chart label, nav label | Inter | 12 (`--text-xs`) | 400 / 600 | 1.4 |
| Hero figure (stat tiles, countdown) | Fraunces, `lining-nums tabular-nums` | 28 | 600 | 1.05 |
| Figure in a row (times, counts, credits), date-strip day number | Inter, `tabular-nums` | 15-20 | 600 | 1.2 |
| Input text | Inter | 16 | 400 | 1.3 |

- **12px is the floor for every glyph, including chart axes, avatar initials, spot numbers and nav labels** (owner decision D3), because the app is read at arm's length on a phone. When text does not fit at 12, shorten it, wrap it or give it room.
- **Sentence case everywhere, never `text-transform: uppercase`** (owner decision D3); hierarchy comes from size and weight.
- Weights are 400, 500, 600, 700. Buttons are 600.
- Input text is 16px so iOS does not zoom on focus.

### 2.5 Spacing and layout

Scale: `--space-1..6` = 4, 8, 12, 16, 20, 24 and `--space-8` = 32. Padding, gap and margin use these steps.

- **Page gutter at 390:** `max(8px, safe-area inset)`; cards run nearly edge to edge and horizontal rails bleed to the screen edge (`--home-rail-bleed`). Page titles and section headers align with the card edge plus `--space-1`.
- **Rhythm:** 12 between related elements, 24 between sections, 8 from a section header to its content; card padding 16; row padding 12 x 14.
- **Bottom clearance:** every scroll container pads its bottom by `--nav-clear` so the last item clears the bottom nav.
- **Mobile is `max-width: 768px`**, the same query `modal-nav.js` and `nav-controller.js` use. At 769px+: content centres at `--ab-card-max-w` (680), gutter `--page-gutter-desktop` (24), page title 26, sheets become centred cards (§3.7), and pointer hover states apply inside `@media (hover: hover)`.

### 2.6 Radius

| Token | Value | Use |
|---|---|---|
| `--radius-sm` | 8 | spot buttons, skeleton bars, dense inner controls |
| `--radius-control` | 12 | buttons, inputs, selects, segmented controls, tiles, popovers |
| `--radius-card` | 20 | cards and lists |
| `--radius-sheet` | 24 | sheets and desktop modals |
| `--radius-pill` | 999 | chips, pills, switches, bottom-nav capsule |

Circles (avatars, toast icon) use `50%`. These five values are the whole scale, so nested corners stay visually concentric.

### 2.7 Surfaces, elevation and glass

- **No borders on plain chips and buttons (owner rule, round 4).** A chip, pill, secondary, tinted, ghost or destructive button, segmented control, icon button or spot is separated from the page by its fill alone: `--control-fill` (neutral) or a 22% token tint, both at least 1.3:1 against `--bg` and `--surface` in light and dark, with `border: 0`. Borders stay on cards (§3.4), inputs (§3.8), popovers, sheets and the warning banner.
- **Level 0** `--bg`. **Level 1** card: `--surface`, 1px `--border`, `--shadow-card`. **Level 2** `--surface-raised` for toasts, popovers and menus. **Sheets** `--shadow-sheet`. In dark mode elevation comes mainly from the lighter surface.
- **Tiles** keep today's Home material (owner decision D9): a tonal gradient, `linear-gradient(155deg, --orb-hi 28%, transparent 65%)` over `--surface` 91% / `--tone-ink` 9%, with an inset 1px `--orb-hi` highlight and a soft `--tone-ink` 7% shadow, radius 12, no border. One level only: a tile never holds a tile. **Class cards stay distinct widgets** (§3.4, §3.5) and never take the tile material.
- **Glass is for floating chrome, the surfaces that sit over moving content** (owner decision D2): the bottom nav, sticky top bars (app header, timetable date bar, `.app-hbar-sticky`), the header and footer of a page or sheet (§3.7, the body scrolls under them) and the onboarding action tray. Material: `--lg-fill` + `--lg-blur` + `--lg-shadow`, plus a 1px `--separator` hairline on the edge facing the body. Each glass rule carries `@supports not (backdrop-filter: blur(1px))` and `prefers-reduced-transparency` fallbacks to `--glass-solid`. A footer's 12px helper text must stay at 4.5:1 over coloured spots, so the footer fill is tuned until the worst case passes. Cards, rows, tiles, sheet bodies, popovers, the login form and Teams orbs are solid.

### 2.8 Motion

- Durations `--dur-fast` 100 (press, colour), `--dur-base` 180 (toggles), `--dur-slow` 240 (sheets, cards), `--dur-page` 300 (page and tab transitions); `--dur-slow-header` 520 for the header hide only. Easings `--ease-out` (default), `--ease-in-out` (between two resting states), `--ease-spring` (button release only), `--ease-header`.
- Animate `transform` and `opacity` by named property, so layout never thrashes.
- A card name that still overflows scrolls (`ui/card-marquee.js`): 3s after paint, 30px/s, 2s hold, twice per visit, paused off-screen or hidden, off under reduced motion. A swipeable card (My Bookings) peeks its action rail 12px once per install, transform only.
- Entrances are short: 12px travel, 25-35ms stagger, under 450ms total, played once when content first renders, never on re-render.
- The daily-use app has no continuous ambient animation; loops are state indicators only (in-flight spinner, skeleton pulse). The onboarding logo strip is the one exception: it loops, pauses on tap, hover, focus and reduced motion (owner decision D5).
- Reduced motion is one block at the end of `styles.css`: transitions 1ms, one-shot animations off, pages and toasts keep an opacity fade.

### 2.9 Focus and hit area

- Every interactive control has a 44 x 44px hit area (`--tap-min`). A visual under 44 (36px small button, chip in a dense rail) extends its hit area with padding or an `::after` inset that does not overlap a neighbour.
- One focus ring: 2px solid `--accent`, 2px offset (`--focus-ring-width`, `--focus-ring-offset`), on `:focus-visible` only, so touch draws no ring. Replace an outline whenever you remove one.

## 3. Components

### 3.1 Button

One family, `.app-btn` (the `.tm-btn` values, now the one family; `.app-btn-mini`, `variant-*` and the onboarding and setup buttons map onto it): `display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 16px; border: 0; border-radius: var(--radius-control); font: 600 14px/1.1 var(--font-sans)`. Shape is radius 12 for every size and variant (owner decision D8); pills belong to chips, pills and switches only, so there is no `--pill` button modifier.

| Variant | Fill | Text | Use |
|---|---|---|---|
| Primary `--primary` | `--accent-fill` | `--on-accent-fill` | the one main action of a screen or sheet |
| Secondary `--secondary` | `--control-fill` | `--text` | alternative actions |
| Tinted `--tinted` | `--accent` 22% | `--accent-ink` | an action repeated per row: Book, Quick-Book, Auto-Book (owner decision D7) |
| Ghost `--ghost` | transparent | `--accent` | tertiary actions, "View all", inline links; the one text-only variant, with no fill to separate |
| Destructive `--destructive` | `--danger` 22% | `--danger-ink` | Cancel booking, Unlink, Delete (first step) |
| Destructive strong `--destructive-strong` | `--danger` | `--on-danger` | only the final confirm of a destructive flow |

No variant has a border (§2.7). Measured, fill against `--bg` / `--surface`: secondary light 1.32 / 1.32, dark 1.35 / 1.51; tinted light 1.33 / 1.34, dark 1.41 / 1.53; destructive light 1.36 / 1.37, dark 1.38 / 1.49. Text on the fill: `--text` on secondary 11.6 to 12.4 light, 9.3 to 13.0 dark; `--accent-ink` on tinted 5.1 to 5.4 light, 5.4 to 7.3 dark; `--danger-ink` 5.1 to 5.5 light, 5.2 to 7.1 dark. Hover: secondary `--control-fill-hover`; tinted and destructive go to a 26% fill.

- **Sizes.** `--sm` 36 visual (13px text, `0 12px`, 44px hit area via an `::after` inset), default 44, `--lg` 48 (a sheet footer primary).
- **Modifiers.** `--block` full width; `--icon` 44 x 44, 22px glyph in `--text-secondary`, no fill and no border (close is the × icon from `cards.js`, back the chevron).
- **Pressed:** `--press-scale` .96 and `--press-dim: brightness(.92)`, applied by `.is-pressed` (§3.2); the filter dims text with the fill, so primary text stays at 4.5:1 or better (light 4.51, dark 4.79). An icon button scales the glyph (`--press-scale-icon` .86) and never dims its hit box.
- **Disabled:** `aria-disabled="true"`, fill `--surface-disabled`, text `--text-disabled`, no border; the label keeps its action and the reason sits beside it as helper text (§4). Opacity is never the signal because dimmed clay fails contrast on dark. `--text-disabled` on `--surface-disabled` measures light 4.57 (over `--bg`) and 4.92 (over `--surface`), dark 6.56 and 4.86; dark has its own lighter value because `--text-tertiary` would fall to about 4.2 on `--surface`.
- **Split button** (`.app-mobile-seg`): same height, radius and variants; the caret is an icon button after a 1px gap showing the page through (shared fill, no outline).
- No `box-shadow`, glow or gradient on any button. The async layer (§3.2) adds `.is-busy`, `.abtn-success` and `.abtn-error`, which are tint-only: a token 22% fill with its `--*-ink` text and no border, never a bordered green or red treatment.

### 3.2 Async and press states (`ui/async-button.js`)

Every button uses the shared layer instead of hand-rolled "Saving…" labels or `disabled` toggles, so feedback is identical app-wide.

- **Press:** `installPressFeedback()` (main.js) adds `.is-pressed` (held at least 110ms) and a one-shot `.is-released` spring; filled buttons scale to `--press-scale` (.96) with `--press-dim` through the `scale` property. Icon buttons react on the glyph (scale .86 + dim), never with a background on the hit box. A new button class joins the selector list in the BUTTON INTERACTION SYSTEM block of `styles.css`.
- **Async:** wrap the handler, not the business logic: `btn.onclick = asyncHandler(async () => {...})` or `runButton(btn, fn, opts)`. It gives single-flight, `aria-busy`, a spinner over the width-locked label, a 350ms minimum once shown (`showDelayMs` hides it for fast work), then a check morph (`.abtn-success`) or a shake (`.abtn-error`). Both end states are tint-only, with no border: `--success` or `--danger` 22% fill over the button's surface and `--success-ink` or `--danger-ink` as text (light 5.2 to 5.6 and 5.1 to 5.5; dark 5.5 to 7.5 and 5.2 to 7.1, on `--bg` and `--surface`).
- **The action reports its own outcome** to the button that started it, because toasts and haptics are global and would cross-report between two actions. Return anything or `okResult()` for success; `failResult(err)` or `{ ok: false }` for a handled failure (a `throw` looks the same); `cancelResult()` for a quiet restore when the tap only armed a two-tap confirm, opened a modal or page, or changed nothing. A bare `undefined` is success, so a handler that opens something returns `cancelResult()`.
- When the action re-renders its button, pass `settle: () => newButton`. `successLabel` / `errorLabel` go to one polite live region. Onboarding uses `pressAndAdvance(btn, resolve)`; Teams footers run `onClick` through `runButton`.
- A tick appears only after the save succeeds. Reduced motion drops scale, spring and shake; dim, spinner and check stay.

### 3.3 Chip, pill and tag

- **Chip** (interactive: filter, suggestion, gym toggle): `min-height: 44px` (36 visual in a dense rail, hit area extended), `padding: 0 12px`, radius pill, `--control-fill`, no border, 600 13px, text `--text`. Selected: `--accent` 22% fill, `--accent-ink` text, `aria-pressed`, no border.
- **Pill** (read-only state): 600 12px/1.3, `padding: 3px 10px`, radius pill, no border, sentence case. Tones: neutral (`--control-fill`, `--text`), success, warning, danger (token 10% fill, token text). A read-only pill is not a control, so the 1.3 fill rule does not apply and its text carries the state. A pill shows a state that varies between items and matters now: Paused, Unverified email, a booked class outside a tinted row. A tinted timetable row uses inline status instead (§3.15).
- **Discipline tag**: a pill tinted by its `--disc-*` colour (`disciplineTag()` in `cards.js`).
- **Gym identity** uses the logo-plate helpers in `cards.js` (`gymSquareChip`, the 30px compact plate); every screen shows a gym the same way. There are three forms: 1:1 (every square or round plate, sized by one CSS rule; the mark asset is a square frame with the glyph at about 2/3), half and full. A location picks a form and never resizes the logo inside it.
- **Date strip** (timetable day picker): seven equal columns, gap 4, cell min 56 tall, radius 12, transparent, no border; day name Inter 400 12px `--text-secondary`, day number Inter 600 20px `tabular-nums`. Selected cell (`aria-pressed`): `--accent` 22% fill, name and number in `--accent-ink`; no border, glow or lift. Today carries a 4px dot under the number.
- A count is plain text after its label; a zero count is hidden.

### 3.4 Card

`background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-card); box-shadow: var(--shadow-card); padding: 16px`. A card holds one level of content: text, rows, one chart, or a row of tiles (§2.7). A class card (timetable, My Bookings, Home booked classes) is its own widget and keeps its card material, distinct from tiles. Several options are a list (§3.5), not a grid of bordered cards. Hover (`@media (hover: hover)` only): `--border-strong`.

**My Bookings card** (the swipe card, `ab-card`): radius 20, 16px padding, 12px between cards; the section header is Fraunces 18 with the count as a plain number at its right. The spot chip is 28px, borderless, on a 22% fill. Swiping left reveals an action rail of filled buttons 2px apart: Cancel on a 22% danger tint (a penalty cancel is a solid `--danger` fill with `--on-danger` text, distinct from the free cancel), and View, History and Share borderless on `--control-fill`.

### 3.5 List row

A list is one card with `overflow: hidden`; rows are separated by 1px `--separator`. Row: `display: flex; align-items: center; gap: 12px; padding: 12px 14px; min-height: 56px`; title 600 14px `--text`, sub-line 13px `--text-secondary` (truncate the sub-line, never the title); leading 32-36px icon tile or gym plate; trailing chevron (`--text-tertiary`), one action, a switch, or a success check. A tappable row is one tap target with no nested buttons. Timetable rows carry their booking state in the row: booked = `--row-booked`, waitlisted = `--row-waitlist` (§2.2), with an inline status line (§3.15) and no state pill. A setting is a row with a trailing switch (`.tm-sw-row` + `switchHtml`), never a card of its own. Past classes always use `pastClassRowHtml` (`ui/class-history-page.js`).

### 3.6 Page title and section header

- **Each screen names itself once.** A tab root shows its page title in the body; a drill-down page shows it in the header bar (`.app-hbar`). A card never repeats the section title above it.
- **Section header**: Fraunces 600 18px (§2.4), 24px above, 8px below, aligned with the card edge plus `--space-1`; an optional trailing ghost action (`homeViewLink`). A section with nothing to show hides entirely, heading included, unless the user chose the thing that is missing (then it keeps an empty state).

### 3.7 Sheet and modal

One chrome, two variants chosen by the task. Wiring (`openPage`, `pushLayer`, `closePage`, history, focus, Escape) is in [client.md](Architecture/client.md); invariant 7 applies with one documented exception (owner decision D13): the bottom sheet below.

- **Page, via `openPage`:** the task has its own title, a text field, a map, more than one step, or a commit action (booking, setup, Add a gym, Teams create, Log workout). Full screen on mobile; at 769px+ a centred card, 520px for forms, 760px for feature pages.
- **Bottom sheet, via `pushLayer` (the exception to "every modal is a full-screen page"):** a short choice for the screen beneath that fits in 86% height, needs no text entry except an in-place filter field and opens nothing further (filters, share, studio picker). The filter sheet's instructor search narrows the list in place (`filter-rail.js`) and commits nothing. It registers on the back stack like a page, so hardware back, the iOS edge swipe and Escape close it. Centred card at 769px+.
- **Chrome, both:** body surface `--bg`; header and footer are glass (§2.7) with `--separator` hairlines toward the body. Page: radius 0, no border, no shadow, no scrim. Sheet: top radius `--radius-sheet`, 1px `--border-strong`, `--shadow-sheet`, max height 86%, scrim `color-mix(in srgb, var(--bg) 60%, transparent)` with no blur.
- **Header** 56px under the status-bar band. Page: leading Back chevron (`--icon`, 44 x 44, inset 4px), then the title in Fraunces 600 16/1.3 (`--text-lg`, §2.4), one line with ellipsis, left-aligned after the back button. Sheet: title with 16px left padding and a trailing × icon button, no chevron. The title never repeats in the body.
- **Trailing action** (optional, one only): a 44px ghost text button (Reset all, Edit) or an icon button; never a primary, because the commit action lives in the footer.
- **Grabber** (sheet only): 36 x 4, radius 2, `--border-strong`, 8px from the top edge, decorative; the whole header is the drag handle.
- **Body** scrolls as the only scroller, padding 16; 24 between sections, 12 between related blocks, 8 from label to content. Inputs and rows follow §3.5 and §3.8; chips in a sheet are 44 tall.
- **Footer** pinned inside the card, padding 12 16 plus the safe-area bottom, one primary `--block --lg`; a second action sits under it as ghost 44 (the booking modal's text Cancel) or beside it as secondary 48; a 12px helper goes above the button, never beside it. The shared booking modal pins its controls to the card's bottom edge with `pinBookingFooter` ([client.md](Architecture/client.md)).
- **Booking page footer** (`pinBookingFooter`, the one page whose footer holds state): nothing the user needs scrolls out of view, so only the class row and the map scroll. Pinned in this order: the chosen bikes or spots as removable chips (32px, 44px hit area) with the credits left at the right; the Auto-Upgrade row (44px; the switch with a 14px label and 12px helper once the studio has preferred spots, otherwise the shipped needs-spots row: "Auto-Upgrade needs your preferred spots" and a 36px secondary "Set up spots" button that opens the existing setup, unchanged; hidden when the gym lacks the capability or the booking has guests); the single primary (`--lg`, names the pick: "Book Bike 12", "Book 2 bikes"); the text Cancel from PR #33, unchanged. Padding 8 16 plus the safe-area inset; about 231px at 390 x 844, leaving 511px for the scrolling area.
- Markup is `.app-ovl` > `.app-ovl-card` > `.app-ovl-header` / `.app-ovl-body` / footer.
- **Popover** (occupancy, instructor): `--surface-raised`, 1px `--border-strong`, radius 12, `--shadow-card`, body text `--text`, opened by tap.

### 3.8 Inputs

- **Text input, select, textarea**: `min-height: 44px; padding: 0 14px; border-radius: var(--radius-control); background: var(--surface-inset); border: 1px solid var(--border-strong); color: var(--text); font: 400 16px var(--font-sans)`. Textarea `min-height: 96px; padding: 12px 14px`. Placeholder `--text-tertiary` at 4.5:1. Focus: `--accent` border plus the focus ring. Error: `--danger` border and a 12px `--danger` message linked by `aria-describedby`. The class is `.app-input`; it is styled wherever it is mounted, inside or outside `#app-helper-container`.
- **Inputs keep their 1px border (owner exception, confirmed by the approved R8 mockup, which uses `--surface-inset` fields with a `--border-strong` outline).** A field is not a plain chip or button, and the outline is how a user finds where to type: the fill alone (`--surface-inset`) is too faint to do it. Only the focus treatment is `--accent` border plus ring.
- **Field**: label above (600 13px `--text`, sentence case), 6px gap, helper below (12px `--text-secondary`).
- **Switch**: track 44 x 26, radius pill, off `--control-fill` with no border, on `--accent-fill`; knob 20px; real checkbox or `role="switch"` semantics. Green is a status colour, not an on-state. The booking footer's Auto-Upgrade is the one switch that depends on another setting: today's code (`ui/timetable.js`, `tryAutoRegisterUpgrade`) registers an upgrade only when the studio has a saved preferred-spot map, so with none the switch is replaced by the "Set up spots" row (§3.7) rather than shown off or hidden. Preferred spots are not marked on the map (owner, round 3); the setup itself is unchanged.
- **Checkbox**: native, 22px, `accent-color: var(--accent-fill)`, inside a 44px-tall label; for consent and multi-select only.
- **Segmented** (`.tm-seg`, 2-3 options; `.tm-seg-strong` for a scale such as effort): 44px, radius 12, `--surface-inset` track, selected segment `--accent-fill` with `--on-accent-fill`; no border, and the track uses `--control-fill` (1.3 or better on both surfaces) in place of `--surface-inset`.
- Hide suggestions while a text field is focused, and let fixed trays follow `visualViewport`, so the iOS keyboard never covers the field.

### 3.9 Empty, loading and error states

The helpers are in `ui/member-features.js`; every screen uses them, so the three states look the same everywhere.
- **Empty, page level** (`emptyState(host, message, action)`): centred, the Teams mascot at 96px, one sentence 15px `--text-secondary` max 36ch, and one button when there is a next step.
- **Empty, widget level**: one line, 13px `--text-secondary`, inside the widget's card, with an optional ghost action.
- **Loading**: skeletons shaped like the content (`loadingState`, `renderCardSkeletons`, `renderFloorPlanSkeleton`); a spinner only on an in-flight action. Refreshing keeps the current content in place.
- **Error** (`statusMessage(host, message, retry)`): "Couldn't load your bookings." plus a secondary Retry button.
- **Unknown values** read "Unavailable"; a confirmed zero reads 0 (invariant 6).

### 3.10 Toast

Top-anchored bar: `--surface-raised`, bottom 1px `--border-strong`, `--shadow-sheet`, padding under the safe area and `--sa-edge`; a 28px circular icon tinted by variant (success, warning, danger, info) and a 14px 500 message. Auto-dismisses, swipe up to dismiss. Use a toast for an outcome the screen does not already show (a background booking, an undoable change); skip it when the screen itself changes to show the result. Every variant has a CSS rule ([client.md](Architecture/client.md)).

### 3.11 Floor-plan spots

Book and Change use the same `booking-map.js` renderer. The preference editor, guest picker, summaries and occupancy view use the same orientation as the booking map. On phones, rooms without a configured rotation first close excess gaps between columns. If the room still overflows, a clockwise quarter turn is used when it preserves the 44px pitch and fits the width. Labels stay upright. Remaining oversized rooms keep pan and zoom.
- **Size and pitch.** Visual at least 32 x 32px, radius 8, number 600 12px `tabular-nums` (owner decision D12). Hit area is 44px: a 32px spot at a 44px pitch extends a 6px `::after` on every side so the boxes tile without overlap; a gap above 44px needs less. A room with few columns may use 48px spots (number 14px, 24px gaps, square grid, no stagger); 48px already clears 44, so its `::after` is 4px. Size is chosen per room, never per spot.
- **States.** Available (`--success` 22% fill, no border, `--success-ink` text); unavailable (taken: `--surface-inset`, no border, `--text-tertiary` number, 1px 135-degree hatch at `--text` 10%, not tappable, `aria-label` says taken; a position with no spot is an 8px `--border-strong` dot); row band (`--accent` 8%, radius 12); selected (`--accent-fill`, `--on-accent-fill`, 2px `--surface` + 2px `--accent-fill` ring, its order shown); current booking (2px dashed `--accent` border); guest (`--info`); conflict (2px `--danger` ring). Preferred spots are never marked on the map (owner, round 3). Book, Change and Studio Occupancy identify spots by state and accessible labels without a separate legend. Studio Occupancy shows counts above the map and uses a neutral hatch for booked spots.
- **Waitlist button.** When every spot is taken the one footer action is Join waitlist: `--tinted` shape with `--info` 22% fill and `--info-ink` text, no border; after joining, a pill says the position.
- **Crowded rooms.** When a room cannot fit at 32px within 390, the plan pans and pinch-zooms (`data-no-swipe-back`) at its natural spot size. A 28px gradient fade (`--surface` to transparent) marks each edge that has more room beyond it. Above the map, a tools row holds a 96 x 36 minimap (`--surface-inset`, radius 8, 3px dots, `--accent-fill` for the user's pick, a 1.5px `--accent` frame for the visible window) and zoom out/in icon buttons (`--icon`, 44 x 44) at the right. No sentence explains them.
- Colour is never the only key: selected spots show their order, the current spot its dashed border, and taken spots their hatch.

### 3.12 App chrome

- **Bottom nav**: glass capsule when installed, docked bar otherwise; icons 24px, labels 12px 600 (`--nav-ink` inactive, `--accent` active inside the sliding lens); every tab at least 56px tall. Detection, `?nav=` overrides and the lens are in [client.md](Architecture/client.md).
- **Header (mobile)**: a 48px bar at rest that grows to 62px while the gym chips slide out (the growth is an overlay, so content never moves). Gym chips are 36px tall with a 13px 600 count and use the §3.3 plate; the account initials ring is 28px. Status-bar band, `--sa-edge` and header collapse are in client.md.
- **Offline pill**: when the app is offline the header shows a 36px `--control-fill` pill with a `--warning` dot and "Offline" (44px hit area). Tapping it opens a popover with "Last updated" and Retry. There is no offline strip (§3.15).
- **Tab dot**: a 9px `--warning` dot on the Settings tab when a gym needs a login (§3.15).
- **Account menu**: a vertical nav, 84px wide, items 56px tall with the icon over a 12px caption, the open page in `--accent` on the nav's soft lens, no outline; it uses the bottom-nav icon style.
- Teams nav icon is the trophy.

### 3.13 Feature pages

Account features opened from Home or Settings (Workout log, Class history, exercise stats) are built from parts that exist: `featurePage(title)` (`ui/member-features.js`) for the page and footer; sections are `homeCardMarkup(title)` on `.home-widget.app-feature-section`, each one card (§3.4) holding a list, a row of tiles or one `chartCard`; stats are `exerciseStatsCardHtml`, shown only when there is data. Charts: zero baseline, integer axis, straight segments, each card states its period, colour never the only key, a text alternative.

### 3.14 Onboarding and login

- Step order: Back and progress, centred display title, the guide (Teams orb 96px, 80 on short screens) with a one-sentence bubble in the guide's first-person voice (Inter 500 14px, max 30ch), task rows (§3.5), then the action tray.
- Surfaces are solid cards on `--bg`; the action tray is glass (§2.7). The primary is the flat primary button.
- Login and signup: in-flow form (no fixed tray, the container scrolls), 16px / 44px fields (§3.8); under 720px height the hero shrinks, under 600px it hides, so three fields and submit fit in 390 x 500.
- Focus moves to the new heading on each step; step logic and persistence are in client.md.

### 3.15 Status and feedback

Say each fact once, at the lowest level that carries it, so the screen shows state through the UI and words are the last resort. Prefer no text at all: a disabled, tinted, badged or relabelled control, a dot or a changed icon beats a sentence.

1. **Element state:** a control or chip carries its own state (a Book button reading "Not enough credits", a Filters chip with a count badge, an eye-off badge on a hidden Team). Use when the fact is about one control.
2. **Inline status:** an icon plus a 13px line inside the row or card it describes (a clash on a class row, a sync glyph on a gym, "Booked" or "Waitlist 3" on a tinted timetable row). Use when the fact is about one item and needs words. Where a row tint already says the state, the status line replaces the pill.
3. **Toast (§3.10):** only the outcome of an action the user just took that the screen does not already show; never a standing condition.
4. **Banner:** only a blocking, account-level problem the user must fix, such as an expired gym session. Offline is not one: it is the header pill (§3.12).
- **Tab dot:** marks a tab with an unresolved item, so a banner is never repeated on other tabs. **Tips and explainers** use progressive disclosure (an info icon opening a one-line popover, a sheet subtitle); a persistent box that repeats the screen is not allowed.
- **The one banner, `.app-banner`:** radius 12, `--warning` 12% fill, 1px `--warning` 35% border, 16px side padding, min height 56px; a 20px gym logo chip with a warning dot, a 14px 600 `--text` title ("Reconnect {gym}"), a 13px `--text-secondary` line, one secondary "Reconnect" button, no close icon, `role="status"`. It sits at the top of Home and Timetable content, below the header; never on sheets (the booking button carries the state there). One at a time: several gyms collapse to "Reconnect {n} gyms". It clears when the state clears. The tone is `--warning`, not `--danger`, because nothing is lost yet.
- Before adding a banner, name the element the fact could live on; if the user can still do their task, it is not a banner.

## 4. Voice and copy

All UI wording lives in `client/src/copy.js`; markup reads it, so one edit changes every screen.

- **Say what happened, then what to do.** "Couldn't save changes. Try again." Errors pass through the client error mapper; a raw `message`, status code or `{error}` never reaches the screen.
- **Plain and short.** One idea per sentence. Statements, not exclamations: "Booking cancelled."
- **Dibs speaks in the second person** ("your bookings") and never as "I"; the mascot illustrates, the copy states the task (owner decision D10). The one exception is onboarding, which keeps its first-person guide voice ("Can I call you Piers?"); that voice does not leave onboarding.
- **Sentence case** for every heading, button, label and toast. Feature names are proper nouns: Auto-Book, Auto-Upgrade, Quick-Book, Team, Dibs.
- **British English** (cancelled, favourite, colour); "Couldn't", not "Could not"; the ellipsis character "…".
- **Say it once.** A hint adds a fact its button lacks ("Free to cancel until 2 hours before class"). A disabled button keeps its action label and the reason sits beside it.
- **Show the member's world, not ours.** Users see classes, spots, gyms and bookings: cache, API, polling, monitor, engine, session token, platform ids and how credentials are stored stay out of UI copy (the account-deletion and privacy pages may say what is stored, in plain words). Developer tools sit in a Developer section shown only when Debug Mode is on (owner decision D11). "Metafields" and Profile explorer are user-facing words: Profile explorer is a member feature (not yet working on every gym).
- **Product, not marketing.** In-app copy states the task; slogans belong on the landing page, whose own copy sweep is a later pass.

Glossary (use the left column; the variants are retired):

- **spot**: the generic term for the place you take in a class (owner decision D6). A studio whose places are bikes says "bike" ("Bike 53", "Book selected bikes"); the noun comes from the gym or studio data or `gyms.config.js`, "spot" is the fallback, and core code never names a gym (AGENTS.md invariant 1). Not slot, seat or place.
- **spot map**: the studio layout; not floor map, floor plan, seat map or layout.
- **class**: what you book; not session. A **workout** is what you log.
- **gym** is the brand you connect; **studio** is a room or location inside it.
- **log in / log out** (verb), **gym login** (noun); not sign in, re-authenticate.
- **Auto-Book**, **Auto-Upgrade**, **Quick-Book**: capitalised and hyphenated everywhere.
- **waitlist**: one word, lower case in prose.
- **notifications**: not push, Web Push or alerts.
- **confirm your email**: not verify.
- **credits**; the in-app purchase list is a **basket**.

## 5. Don't

Each line names the target first, then the pattern it replaces.

- **Labels in sentence case at 12px+, or no label**: no uppercase or monospace eyebrows, kickers, step labels ("STEP 1 OF 3") or table headers.
- **Pills only for states that vary and matter**: no "Connected" on every connected row, no "Recommended", "Beta", "Live", "Active", or a 0 count.
- **SVG icons from `cards.js`**: no emoji in app-authored copy, and no text glyphs (✓ ✕ ＋ ≡ ⋯) standing in for icons. A user's own Team emoji is their content and stays.
- **One card, one level**: no card inside a card, no bordered box inside a card, no uniform grid of identical bordered cards; options are list rows, figures are tiles.
- **Clay and neutrals, flat fills**: no violet or purple (and none of the retired tokens, §2.2), no gradient on buttons or cards (Home tiles keep their tonal gradient, §2.7), no default "AI" palette.
- **A flat `--bg` page**: no aurora, radial washes or blob backgrounds.
- **Hints that add a fact**: none that restate their button ("Turn on to get a calendar link" above "Turn on calendar feed").
- **Disabled buttons named for their action**: never an instruction as the label ("Turn on Auto-Upgrade for studios with preferred spots").
- **Tokens and steps**: no raw hex or `rgba()` in component CSS, no `transition: all`, no literal durations, no off-scale radius or font size, no inline `style=` colour or layout from JS.
- **State on the element, not a banner**: no banner, hint box or notice for information the UI can show through a control state, badge, dot, inline row status or toast (§3.15).
- **Quiet buttons**: no `box-shadow` or glow on a button.
- **Filled, not outlined, chips and buttons**: no 1px border on a chip, pill, secondary, tinted, destructive or icon button, segmented control or spot; separate it from the page with `--control-fill` or a 22% tint (§2.7). Cards, inputs, popovers and sheets keep their borders.
- **New rules at component specificity**: new CSS needs no `!important`.

## 6. Where things live

- `client/src/styles.css`: the token layer, TYPE ROLES, components and the BUTTON INTERACTION SYSTEM block; the only stylesheet the app loads.
- `client/src/copy.js`: every UI string. `client/src/ui/cards.js`: icons, discipline tags, gym plates.
- `ui/async-button.js` (§3.2), `ui/modal-nav.js` (§3.7), `ui/member-features.js` (§3.9, §3.13), `ui/spotmap.js` (§3.11).
- `scripts/contrast.mjs`: contrast ratios for every token pair.
- Install gate (mobile browser tabs must install first): [client.md](Architecture/client.md). Timetable filters read effective picks, never the stored arrays: `ui/effective-filters.js`.
- Module map: [Architecture/README.md](Architecture/README.md). Escaping and safe URLs in markup: [accounts-security.md](Architecture/accounts-security.md).
