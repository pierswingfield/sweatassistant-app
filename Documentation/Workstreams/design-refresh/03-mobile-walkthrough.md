# Design refresh, Phase 3: mobile walkthrough (390 px, light and dark)

Read-only audit, 2026-12-07, against the dev server (localhost:5173) with the dev account. Every number below was read with getComputedStyle / getBoundingClientRect on the rendered element. No screenshots were saved to disk (see Method). Source-file attributions are "likely" (grep of class names), not traced.

## Method

- **Mobile viewport.** The Chrome extension cannot go below a 500 px window (resize_window to 390 left innerWidth at 500). Workaround: navigate the tab to localhost:5173, `window.stop()`, rewrite the document into a harness page holding one same-origin `<iframe>` of exactly 390 x 757 CSS px, and drive/inspect the app through `iframe.contentWindow`. Inside the iframe `innerWidth` = 390 and `matchMedia('(max-width: 768px)')` = true. Mobile detection in the app is width-only (nav-controller.js, modal-nav.js, scroll-collapse.js all use `(max-width: 768px)`); no pointer/hover query gates layout. userAgent and display-mode are read only for iOS standalone detection (nav-controller flat/sync mode, safe-area.js, onboarding install step). I overrode nothing; so the app ran in non-standalone, desktop-UA "sync" nav mode. Consequences: the onboarding **install step** (UA-gated) and standalone safe-area/home-indicator padding were not exercised; bottom-nav overlap with the home indicator is untested.
- **DPR.** Real DPR was 2 (not 3) and cannot be changed. Layout is in CSS px so measurements are unaffected. Hairlines/small text were inspected via zoom (one zoom taken). grep: no `devicePixelRatio` in client JS and no `-webkit-min-device-pixel-ratio` in styles.css, so nothing is DPR-dependent.
- **Dark mode.** Wired via `data-theme` on `<html>` (light block `:root[data-theme="light"]`, auto via `prefers-color-scheme`, in-app setting General > Appearance stored in `localStorage.appTheme`). I set the attribute directly in the iframe (no CSSOM hack needed, nothing persisted). Verified: body background `rgb(5,5,5)`, card `rgb(32,32,32)`, text `rgb(243,237,228)` in dark. The attribute resets on every iframe reload, so I re-applied it after reloads.
- **Screenshots.** CDP at 127.0.0.1:9222 does not respond, so **0 screenshots saved** to `screens/`. Inspection used extension screenshots only.
- **Side effects to know about.** To see logged-out screens I logged out and back in as dev@psycle.com (mock gyms only), so the Chrome profile's local session was cleared and re-created. The onboarding flow wrote `appOnboardingStep:*` localStorage keys; I removed them (completion key `appOnboardingComplete:1` was already `4` and untouched). Nothing was booked, cancelled, bought, saved or submitted; "Save and continue" (name) and all confirm buttons were left alone. 127.0.0.1:5173 does not boot the app (renders unstyled HTML), so I could not use it as a clean logged-out origin.
- **Audit helper.** A scan over the visible DOM: scrollWidth, elements past 390 px, own-text font-size < 12, interactive elements under 43.5 px on either axis, uppercase and monospace text, legacy classes (`app-btn*`, `badge-pill`, `app-section`, `app-modal*`, `fr-sheet`), blue/violet backgrounds, gradient buttons, emoji glyphs, bordered boxes >150x40.
- **Limits.** Scripted `.click()` was used for most navigation; one scripted day-strip click on the timetable left the strip and the list out of sync (see Timetable), which a real click did not fix, so that item is unverified (possibly mock data). No horizontal page overflow was found on any screen (`scrollWidth` = 390 everywhere; the only "overflows" reported were scroll rails and in-transition slide-ins).

Severity: HIGH = visibly off the modern language or a usability defect; MED = inconsistent or below spec; LOW = polish.

## Screens

### Logged-out welcome / onboarding (intro, gyms, name, features reached; install and authchoice not reached)
Screenshots: none saved.
- HIGH. Intro step is five identical bordered perk cards (`li.app-onb-perk`, radius 18, off the 12/20 scale) with a marketing headline ("I'm your boutique fitness concierge!"). A uniform bordered grid plus marketing copy. `ui/onboarding.js`, styles `.app-onb-perk`.
- HIGH. "Make it yours" (features step) is the same card-grid again: each card carries a button that restates its title ("Calendar Sync" / "Set up Calendar Sync", "Preferred Spot Maps" / "Set up Preferred Spot Maps"), an empty radio ring top-right, and a green "Recommended" pill. The Auto-Upgrade card's disabled button is labelled with an instruction ("Turn on Auto-Upgrade for studios with preferred spots"), with the same message repeated below it. `ui/onboarding.js`, `ui/setup-guide.js`.
- MED. Primary button is a gradient (`linear-gradient(160deg, white 17%, ...)`) with inset highlight on `.app-onb-auth`, `.app-onb-name-save`, `.app-onb-finish`, `.app-onb-back-top`; every other primary is flat `--accent-fill`.
- MED. Gyms step: uppercase eyebrow "CONNECTED STUDIOS & GYMS"; each row shows a green check glyph AND a "Connected" pill (redundant status, pill is a fake-status smell since all rows are always connected). The ✓ is a text glyph.
- MED. Intro footer (Log In / Create Account) overlaps the last perk card (Teams) at 757 px height; it is a sticky bar over scrolling content.
- LOW. "Can I call you Dev?" name step: 18 px bubble radius (`.tm-cf-bubble`) differs from the 20 px card radius.
- LOW. Dark: legible; perk cards lose their border contrast but remain readable.

### Login and create account
- HIGH. Primary is `.app-login-container .app-btn-primary`: pill 999 px, 16 px/700, whereas every other primary on the app is a 12 px-radius, 14 px/600 button (create-account primary is 12 px radius, 14 px). Inconsistent between login and signup and with the family. `main.js`, styles `.app-login-container`.
- MED. Labels are uppercase micro-labels ("EMAIL ADDRESS", "PASSWORD", "CONFIRM PASSWORD").
- MED. Tap targets: "Create an account" 124x17, "Forgot password?" 121x17, "Back to log in" 90x17, Terms/Privacy links 16 px tall; signup checkbox 22x22.
- MED. The same 2-sentence encryption paragraph ("Your Dibs account is separate from your gym logins...decrypted on our server...") repeats on login and signup; it leaks implementation detail on a screen where it is not needed.
- LOW. The consent checkbox sits in its own bordered inner box on the form card (card in card).
- Dark: fine; cards and fields keep contrast.

### Home (all widgets: Find a class, Your stats, Class history, Trending instructors, Your Teams, Credits & passes)
- MED. Bottom-nav labels are 10 px (`.app-bottom-nav-btn`, 76x55); header gym chips 56x28 / 58x28 with 11 px text (`.app-hgb-pill`); account initials 10 px (`.app-account-initials`). All under the 12 px floor, and the chips are under 44 px tall.
- MED. Nested cards: every widget is a 20 px card (`section.home-widget`) containing 14 px tonal tiles (`.home-credits-tile`, `.home-attendance-tile`, `.home-instructor-card` 12 px) with gradient highlight + shadow; Stats is three levels deep (widget > tile > chart tile). Tile radius 14 is off the scale. The spec calls this the one allowed card-in-card, but it reads as stacked boxes.
- MED. Stats pager dots are 7x7 buttons. Chart axis labels (`.tm-vbar-lab`, `.personal-chart-period`) are 11 px. "Busiest days" bars are near-uniform height so the chart says little.
- LOW. Find a class: the Psycle logo chip (dark) nearly disappears on the dark card (low contrast at the chip edge).
- LOW. Teams widget "Create a Team" is a small outlined pill (not the primary), while "See full timetable" is a 48 px solid pill (weight 700); two CTA treatments on one page.
- Modern signals: serif titles, flat primary fill `rgb(181,89,61)` with no violet, no uppercase, no emoji. This is the closest screen to the target.

### Timetable, search and filter rail
- HIGH. Filter trigger row: Filters 82x32, Search 32x32, gym quick-toggles 28x28 (`.fr-trigger`, `.fr-search-btn`, `.fr-gymquick-btn`), all under 44. Row actions "Quick Book" / "Join Waitlist" are `.app-mobile-seg.primary` 91x40 (a timetable-specific button, not `.tm-btn`), and every row shows the same solid clay button, so the list is a wall of identical primaries.
- MED. Day strip names (`.wk-name`, 21 instances) are 11 px.
- MED. The row overflow icon (hamburger "≡", `.app-mobile-seg.ellipsis`) is described elsewhere as "the ⋯ menu" (Favourites empty state copy).
- MED. Filter sheet (`.fr-sheet`, radius 22/22/0/0, overlay `rgba(0,0,0,.55)`): legacy chrome; close is a text "✕" at 32x32 (`.fr-close`), "Reset all" 61x28; spec wants radius 24 sheet and 44 px targets. Chip rows inside are nested bordered boxes (Locations group inside a bordered group card, then chips).
- MED. Disciplines tag "Recovery" renders uppercase (`.ab-disc-tag`); all tags (BOXING, RIDE, BARRE...) are uppercase pills.
- LOW. Possible stale list after a day-strip jump (strip showed 20..26 with 25 selected while the heading stayed "Monday, 7 December"); unverified, may be mock data for those dates.
- Search field: 16 px text, focus ring in clay; fine. Dark: fine.
Likely source: `ui/timetable.js`, `ui/filter-rail.js`, `ui/timetable-search-ui.js`.

### Class detail / booking modal and floor plan
- HIGH. Booking modal uses the legacy chrome: `.app-modal` / `.app-modal-card` / `.app-modal-header` / `.app-modal-body` (header title "Book your spot", close ×). Inside it: bordered classcard (radius 12) > bordered floor plan > bordered controls: three nested boxes. `ui/booking-chrome.js`, `ui/spotmap.js`, `ui/timetable.js`.
- HIGH. Spot buttons are 40x28 with 10 px bold text (`.app-spot`, 40 of them on the Ride floor), well under both the 44 px and 12 px floors.
- MED. Auto-Upgrade helper banner (`.app-bk-helper`) carries a violet-tinted border (`rgba(185,162,245,.18)`) and a purple-black surface in dark (`rgb(19,17,24)`); this is the `--feat-autoupgrade` violet the language says to retire. Its instruction text is italic and sits beside a "Set up spots" button that restates it.
- MED. Primary "Book Selected Bikes" is `#btn-book-simple.app-btn` 44 px at 12 px radius (OK size) but a different class from `.tm-btn-primary`.
- Not reached: the quick-book confirm sheet (the "Quick Book" row button books directly; not pressed).

### Quick book setup ("Set your preferred spots")
- HIGH (relative to language). Uppercase eyebrow "SET UP ONCE PER STUDIO" (`.app-setup-eyebrow`, 12 px / 700 / 0.72 px letter-spacing). Headline is 27 px serif where the spec's page title is 28.
- MED. The secondary action "Choose a spot for now" renders in Arial 15 px (button without `font-family: inherit`), unlike every other control (Inter). `.app-setup-footer`.
- MED. Header is the legacy `.app-modal-header` with step labels at 11 px (`span.n`, `text.pv-n`).
- Modern signals: flat primary, serif headline, 44 px primary.

### My Bookings (Combined view only; Separate not reached)
- HIGH. Dates are uppercase ("MON 5 OCT", `.ab-card-date`), spot chips are uppercase ("BIKE 53", `.ab-spot-upgrade-chip`) and only 69x23, discipline tag uppercase, "Edit" button 57x28 (`.ab-rail-toggle`), History/Share 94x36 and 84x36 (`.app-share-btn`). Cards are the older `.app-autobook-card.ab-card` (12 px radius) rather than `.tm-card`.
- MED. Section header "Active Bookings (3)" uses `.app-section-header` / `.app-section-count`, i.e. the legacy section chrome, in serif but left-aligned flush to 0 px gutter versus 16 px elsewhere.
- MED. The brand-colour slab on the left of each card (full-bleed black "PSY" tile) differs from the 12 px gym chip used on Timetable and History.
- LOW. The Auto-Book Queue bar shows a "0" count badge; an empty count adds noise.
- Not reached: the Combined/Separate control (appears only with bookings in more than one gym; the dev account has only Psycle bookings).

### Auto-Book (queue/dashboard; the per-class setup form was not reached)
- HIGH. The "Next booking in / Nothing queued" banner is a solid purple block `rgb(90,62,99)` (`.ab-banner`, radius 16) with uppercase 12 px labels "NEXT BOOKING IN", "NO CLASSES WAITING TO BOOK", "PAUSE AUTO-BOOK" (uppercase button text, 12 px / 700): the clearest violet and eyebrow hit in the app. It also states "Nothing queued" twice. `ui/autobook.js`.
- MED. Empty state is a bordered dashed-looking box with a sentence ("Visit the Timetable tab to add classes") and no action button; the History card (20 px) and queue box (16 px) disagree on radius.
- Back control "← Back" 64x44 is OK; same pattern as other drill-downs.

### Teams (pitch screen and create step 1 reached; dashboard, join, manage, today not reached)
- MED. Pitch screen: marketing headline ("Training is more fun together!"), two uniform rows inside one card (card in card), an "Open it to join that Team" hint line, and a lock line. `.tm-pitch`, `.tm-pitch-row` (radius 16). Otherwise modern: `.tm-card` 20, `.tm-btn-primary.tm-btn-pill`.
- MED. Create step 1: uppercase "STEP 1 OF 3" and "NEED IDEAS?" labels (`.tm-cf-step`, `.tm-cf-label`); suggestion chips 40 px tall (`.tm-cf-suggest`, `.tm-cf-more` 40 px) under the 44 px chip spec.
- LOW. Mascot-in-speech-bubble pattern on every step is a recognisable template.
- Not reached (needs a Team; I did not create one because that writes data): dashboard, manage, today, join.

### Favourites
- MED. Empty state is bare text on the page (`.app-fav-empty-help`, 13 px) with no card, no mascot, no action; other empty states (Workout log) use an illustration and a button. Copy says "(or the ⋯ menu...)" but the timetable menu icon is "≡" and the copy leaks "weekly slot".
- Populated favourites not reached (none in the dev data).

### Settings menu, General, Your Gyms, gym detail, Calendar Sync, Notifications, Privacy, About, Account, Send Feedback
- Menu (reached). Modern: one grouped 20 px card of 57 px rows, clay accent on "Send Feedback". MED: "Unverified" pill on Account. LOW: the first row tinted differently from the rest.
- General. MED: copy leaks implementation ("Timetable Prefetch Range", "Show raw API diagnostics, class JSON", "Debug Mode" exposed to every user); switch is legacy `.app-switch` 36x20 (spec: 44x26). Segmented controls (`.app-segmented`) are modern-looking.
- Your Gyms. HIGH: legacy `.app-btn.app-btn-mini` 36 px buttons (Re-authenticate 127x36, Unlink 66x36, "＋ Connect a gym" 137x36) with a full-width plus glyph; platform ids "marianatek" / "codexfit" shown as visible text; "Your Gyms" appears as page title, section title and card title (3x); ✓ glyph (11 px) plus "Connected" text on every row.
- Gym detail (JAB / Psycle). MED: stack of 20 px cards each followed by a full-width 36 px `.app-btn-mini` ("Manage maps", "Open gym site ↗", "Buy credits →"); copy leaks "Auto-Upgrade Engine", "Enable Auto-Upgrade Polling", "Polling check interval", "Session only"; "Connected" pill; 11 px text on `.app-gym-conn-dot`.
- Add a gym (gym login choice). HIGH: the Email and Password inputs are essentially unstyled: radius 0, 2 px inset browser border `rgb(118,118,118)`, white background in light, flat grey boxes in dark (`input#app-link-gym-email.app-input.set-gym-select`); the gym `<select>` next to them is styled (radius 10). Legacy `.app-modal` chrome. The "Remember your gym login" choice is a bordered panel (radius 12) with a 22x22 native checkbox and two dense paragraphs. `ui/settings.js`, styles around L2197 `#app-gym-modal-body .app-input`.
- Calendar Sync. MED: one card, a hint ("Turn on to get a personal calendar link.") directly above a button that restates it ("Turn on calendar feed"); button is legacy `.app-btn` 10 px radius with a power glyph.
- Notifications. MED: "Web Push Notifications / Push Subscription Status / Enable Push" is implementation vocabulary; "Enable Push" is `.app-btn-mini` 36 px; hint restates the button.
- Privacy. Modern (`.tm-card`); LOW only.
- About. HIGH: uppercase 10 px eyebrow "YOUR FITNESS, IN GOOD COMPANY" (`.app-about-eyebrow`, under the floor), marketing hero ("Make yourself at home", "Meet your fitness concierge"), nested card for tour (24 px) and privacy (22 px), Terms/Privacy links 17 px tall.
- Account. MED: every action is legacy `.app-btn` (10 px radius, full width); "Log Out" and "Delete All My Data" in Title Case with the danger treatment on a full-width legacy button; copy leaks "Clear local session tokens", "push subscriptions", "encrypted credentials, queues".
- Send Feedback. MED: uppercase "BETA" badge, "Dibs is in beta and we would like your feedback!" marketing line; the type picker is four equal bordered tiles; inputs are the styled `.app-feedback-input` (12 px radius), so these are the correct form fields; legacy `.app-btn-primary` for Submit.

### Credits
Not reached. `buy-credits` is gated by `creditsTabAllowed()` (capability `creditPurchase`); both mock gyms redirect to the timetable and "Buy credits →" on the gym page lands on Timetable. Code-only finding (from 02-design-language): `.cr-*` uses undefined `--text-primary` / `--border-subtle`.

### Personal stats (Home carousel) and exercise stats
- Home stats carousel (4 slides: Training volume, Busiest days, Gym mix, Busiest times) reached; findings are in Home. Gym mix bars use per-gym colour (JAB maroon, Psycle black) with a faint track; fine. Bars in "Busiest days" and "Training volume" are near-uniform.
- Exercise stats ("All exercises") shows an empty state only ("No logged exercises yet.", mascot, no action). Populated chart/tiles not reached (no logged workouts).

### Class history and workout log
- Class history. MED: metadata line truncates ("George Davies · Atten...", "Adam · Attendance un..."); "Log" is a 45x44 ghost button in clay (OK size) but 13 px; the page has no on-screen title (title lives in the header bar only). Modern otherwise (`.tm-list` 20, `.tm-btn-ghost.tm-btn-sm`).
- Workout log. MED: empty state shows two identical CTAs ("Choose a class to log" inline and "Choose a class" in the sticky footer). Stats row "Top lifts this month" is a nested card. Log workout editor: sticky "Save workout" disabled state is a washed-out clay that is low contrast in dark (brown on near-black).
- Class picker (Choose a class) is modern and consistent with history.

### Share sheet (Bookings > Share)
- HIGH. Legacy `.fr-sheet` chrome (reused from the filter rail), close is a text "✕" 32x32, uppercase labels "WINDOW" and "PREVIEW" (`.share-label`), native 20x20 checkbox, jargon "TBC (waitlists and scheduled for Auto-Book)", and a status pill "No classes in this window" that duplicates the preview text below. Both Copy and Share buttons are disabled (washed out) because the window is empty. `ui/share-sheet.js`.

### Feedback
Covered under Settings (Send Feedback).

### Header gym switcher
- MED. The header badges (`.app-header-gym-badge`) 56x28 and 58x28 with 11 px text open the gym's settings page rather than a switcher; the timetable's J/P toggles (`.fr-gymquick-btn` 28x28) are the real gym filter. Two gym-chip components with different geometry and no shared look.
- Dark: badges lose edge contrast against the header.

### Toast, empty and error states
- Toast: "Logged in successfully!" reached (white card with check icon and a close x; the toast fired and left before I could measure it, so no size data). A success toast on login adds nothing.
- Empty states reached: Favourites (bare text), Workout log (mascot + CTA), All exercises (mascot, no CTA), Auto-Book queue (bordered text box), Teams pitch, Privacy. Three different empty-state treatments.
- Error states (failed load, gym problem, offline): not reached; no failure could be triggered without touching live or mock backends.

## Cross-screen inconsistencies

1. **Button family.** `.tm-btn` (12 px radius, 44 px) on Teams, Workout log, Class history; `.app-btn` (10 px radius, ~44 px) on Account, Calendar, Notifications; `.app-btn-mini` (8 px radius, 36 px) on Your Gyms, gym detail, Bookings; `.app-mobile-seg` (40 px) on Timetable; pill 999 px primaries on Login, Home and Teams; gradient primaries in onboarding. Radii seen: 8, 10, 12, 999.
2. **Modal / sheet chrome.** Booking modal, setup page, Add a gym use `.app-modal*`; Teams create and Log workout use `.tm-ovl`; filter and share use `.fr-sheet` with a text "✕" close; three different headers and close controls.
3. **Inputs.** Feedback and Account inputs are styled (12 px radius, tinted fill); the Add a gym inputs are browser defaults; the login fields are a third look (pill-card, uppercase labels); native checkboxes (20 to 22 px) appear in Add a gym, signup, share.
4. **Status and tag chips.** `.badge-pill`-style uppercase tags (BOXING, RIDE, BIKE 53, BETA, Unverified), sentence-case pills ("Connected", "Recommended"), and 28 px header chips: no single pill spec in use.
5. **Under-floor type and tap targets.** 10 px bottom-nav and initials, 11 px day names, chart labels, header pills; 28 to 40 px controls on Timetable, Bookings, gym settings. Same component, different size per screen.
6. **Violet and gradient leftovers.** Violet banner on Auto-Book, violet-tinted helper in the booking modal, gradient primaries in onboarding, gradient tile highlights on Home.
7. **Page headings.** Serif title in-body on Settings sub-pages but only in the header bar on Class history and Workout log; "Your Gyms" and "Calendar Sync" repeated as page title, section title and card title.
8. **Empty states** (see above) and **card radii** (12, 14, 16, 18, 20, 22, 24 all in use).

## Screens ranked by distance from the modern language (worst first)

1. Add a gym (gym login choice) and Your Gyms / gym detail
2. Booking modal and floor plan
3. Auto-Book dashboard (purple banner)
4. Share sheet and filter sheet
5. My Bookings
6. Settings sub-pages: Account, Calendar Sync, Notifications, About
7. Onboarding (intro and features)
8. Login / create account

Closest to modern: Home, Privacy, Teams pitch, Workout log, Class history.

## LLM-UI smell hits

- Uppercase eyebrows/labels: "SET UP ONCE PER STUDIO", "NEXT BOOKING IN", "STEP 1 OF 3", "NEED IDEAS?", "YOUR FITNESS, IN GOOD COMPANY" (10 px), "CONNECTED STUDIOS & GYMS", "WINDOW", "PREVIEW", login labels, "MON 5 OCT". No monospace and no emoji glyphs were found (only text glyphs ✓, ✕, ＋).
- Fake or redundant status pills: "Connected" next to a ✓ on every gym row; "Recommended"; "Beta"; "No classes in this window" pill above the same text; "0" badge on Auto-Book Queue.
- Marketing copy: "Training is more fun together!", "I'm your boutique fitness concierge!", "Make yourself at home / Meet your fitness concierge", "Dibs is in beta and we would like your feedback!".
- Copy that leaks implementation: "Timetable Prefetch Range", "Show raw API diagnostics, class JSON", "Web Push Notifications / Push Subscription Status", "Auto-Upgrade Engine / Polling", platform ids "marianatek" / "codexfit", "Clear local session tokens", the decrypt-on-our-server paragraph on auth screens, "TBC (waitlists and scheduled for Auto-Book)".
- Hints restating their button / disabled button with instructions: Calendar Sync ("Turn on to get a personal calendar link." above "Turn on calendar feed"), onboarding feature cards ("Calendar Sync" with "Set up Calendar Sync"), Auto-Upgrade disabled button "Turn on Auto-Upgrade for studios with preferred spots", booking-modal helper "Auto-Upgrade needs your preferred spots" beside "Set up spots".
- Nested cards / uniform bordered grids: onboarding perks, Teams pitch rows, Home tiles inside widgets, booking modal classcard > floor plan > controls, feedback type tiles. Purple: Auto-Book banner and booking helper. No aurora/blob washes found; the onboarding and login backgrounds use a soft warm gradient wash (low severity).

## Screens not reached, and why

- Onboarding install step and auth-choice step: install is UA/standalone gated (non-iOS desktop UA skips it); authchoice did not appear in the logged-out flow.
- Quick Book confirm: pressing "Quick Book" books directly; not pressed.
- Auto-Book per-class setup form: no class in the dev data offered an Auto-Book entry (menu showed Book / Configure Quick-Book / Favourite / Studio Occupancy only).
- My Bookings Separate view and the Combined/Separate control: needs bookings at 2 gyms.
- Teams dashboard, manage, today, join: need an existing Team or invite token; creating one would write data.
- Credits (buy-credits tab): gated off for both mock gyms.
- Populated Favourites, exercise stats with data, populated class-history edge states: no data in the dev account.
- Error states (load failure, gym problem, offline), most toasts: could not be triggered safely.
- iOS standalone chrome (safe-area, home-indicator overlap, flat nav mode): not testable without UA/standalone emulation.
