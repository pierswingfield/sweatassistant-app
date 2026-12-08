# 07 Banner reduction

Owner direction: reduce in-app banners wherever the same information can be said through UX (state on the element, icon or badge, disabled or tinted control, tab dot, inline row status, progressive disclosure, a toast only after a user action, or removal). Code-only pass over `client/src` (no browser). Copy cites the rewrite in 06 where one exists; "(none)" means 06 has no row for it. Item IDs: R# are the mockup areas in 05-proposal.md section 4 (R1 booking sheet and floor plan, R2 timetable and filter rail, R4 sheet chrome, R5 My Bookings, R6 header and bottom nav, R7 Auto-Book dashboard, R9 Your Gyms, R10 onboarding, R11 pills and empty/loading/error states, R12 settings sub-pages, R13 copy and errors, R14 Home, R15 Teams, R17 Credits).

Totals: 31 surfaces. REMOVE 7, REPLACE 15, DEMOTE 8, KEEP 1. Items 4, 6 and 32 are gone: PR #33 ("What's New, mobile polish, nav account menu, install gate") deleted the live-spot helper (4), the purple "Set up spots" banner (6) and the Team week hint (32), so their rows and replacement patterns were removed. Item numbers are kept stable (no renumbering) because 05-proposal.md cites them. Two install-gate surfaces added by PR #33 are classified in section 3b; they are page content, not banners, so they are not in the count. `file:line` cites in the table date from the audit (a206c0a) and have not been refreshed; the class and file names are verified at 7c51bed.

Frequency key: every = every session; state = only while the trigger holds; once = first use; rare = unusual path.

## 1. Inventory and classification

| # | Surface (file:line) | Screen | Trigger | Copy | Dismiss | Freq | Class |
|---|---|---|---|---|---|---|---|
| 1 | Offline strip `main.js:1339` (`.app-offline-banner`) | every screen, top | offline or probe fails | "You're offline! Last updated {time}." -> 06 #399/#400 "Offline - last updated {time}." | no (clears itself; Retry button) | state | REPLACE |
| 2 | Booking-sheet guard notice `booking-chrome.js:156` (`.app-bk-notice`) | booking sheet | offline, or gym `needs_relogin` | "You're offline. Reconnect to book." / "Reconnect {gym} to book." + Reconnect | no | state | REPLACE |
| 3 | Gym needs reconnect: `home-connections.js:9` widget, plus toast `main.js:2108`, row chip `gym-connections.js:118` | Home, Your Gyms | gym session `needs_relogin` (401 `GYM_SESSION_EXPIRED`) | `COPY.gyms.reconnect`, `COPY.auth.sessionExpired` (none in 06) | no | state | KEEP |
| 5 | Setup helper (`helperSetup`, `spot-setup.js:237`, `bookings.js:1796`) | spot setup | opening setup | "Tap studio spots in the order you prefer them..." (none) | yes, persisted | once | REPLACE |
| 7 | Shared-map banner `timetable.js:4762-4764` (`.app-hint--upgrade`) | Auto-Book / Auto-Upgrade setup sheet | map editor opens | `sharedMapForStudioHtml`, `editingSharedMapHtml` (none) | no | every | REMOVE |
| 8 | Quick-Book banner `timetable.js:5072-5075` | Quick-Book setup | sheet opens | `quickBookBannerHtml` "Quick-Book uses your preferred spot map..." (none) | no | every | REMOVE |
| 9 | Credit warning `timetable.js:4781,4942,5092` (`.app-hint--danger`) | Auto-Book and Quick-Book sheets | credits short | built string, "Insufficient Credits" -> 06 #347/#349 "Not enough credits" | no | state | REPLACE |
| 10 | Auto-Book form warnings `autobook.js:355-357` (`.ab-credit-warning`) | per-class Auto-Book form | ineligible or short credits | `ineligibleReason`, "Insufficient Credits" -> "Not enough credits" | no | state | REPLACE |
| 11 | Clash warnings `autobook.js:363`, `overlap-modal.js:158` | Auto-Book form, overlap dialog | overlapping class | server `w.message`, `info.lead` (none) | no | rare | DEMOTE |
| 12 | Unmapped-spots warning `timetable.js:4780,5687` (inline-styled) | booking sheet | some spots lack coordinates | unmapped-spots sentence (none) | no | rare | REPLACE |
| 13 | Auto-chosen spot notice `timetable.js:4644` | booking sheet | Quick-Book picked a spot | "{appName} chose spot {slot} based on your spot map." (none) | no | state | REPLACE |
| 14 | Pan hint `timetable.js:4320` (`.app-pan-hint`) | large floor plans | plan needs panning | `spotMapEditor.dragToPan` "Drag to pan the map" (none) | no | state | REMOVE |
| 15 | Filtered overlay `timetable.js:758` (`.app-url-overlay-banner`) | Timetable | URL filters applied | "Filtered: {labels}" + Clear (none) | Clear button | state | REPLACE |
| 16 | Upgrade-editor banner `bookings.js:1770` (`.bk-upgrade-banner`) | My Bookings, spot edit | editor opens | `bookingEditor.sharedSpotMapHtml` + "Your current spot is X" (none) | no | every | REMOVE |
| 17 | Auto-Upgrade group hint `bookings.js:1688` (`.bk-upgrade-hint`) | My Bookings, multi-spot booking | group booking | `autoUpgradeGroupAtomic` (none) | no | rare | REPLACE |
| 18 | Guest warning `bookings.js:988` (`.bk-guest-warning`) | My Bookings row | booking has guests | "Cancel guest spots first" (none) | no | state | REPLACE |
| 19 | Booking error `bookings.js:974` (`.bk-error-alert`) | My Bookings | cancel or edit fails | server text mapped per 06 errors section | no | rare | DEMOTE |
| 20 | Auto-Book banner `autobook.js:685-737` (`.ab-banner`, solid purple) | Auto-Book | always | "Next booking in", "Nothing queued" (said twice), "Auto-Book paused", "No classes waiting to book" (06 rewrites the empty state) | no | every | REPLACE |
| 21 | Credits experimental alert `credits.js:265` (`.app-credits-alert`) | Credits, purchase | bundles view | "EXPERIMENTAL" + `experimentalPurchaseNotice` (none) | no | every | REPLACE |
| 22 | Secure notice and hint `credits.js:809-815` | Credits checkout | checkout form | "secure" notice / hint (none) | no | state | DEMOTE |
| 23 | Edit-mode banner `settings.js:346` (`.set-edit-banner`) | Settings (konami unlock) | dev unlock | "Edit Mode Enabled..." (none) | exit link | rare (dev) | REPLACE |
| 24 | Shared floor banner `settings.js:1087` (`.set-floor-banner`), `spotmap.js:182` | Settings spot-map editor | editor opens | `spotMaps.sharedSpotMapHtml` (none) | no | every | REMOVE |
| 25 | Remove-gym warning `settings.js:937` (`.app-spm-remove-warning`) | Settings | removing a spot map | removal sentence (none) | no | rare | DEMOTE |
| 26 | Notification help `main.js` `updatePushStatusUI`, `copy.js:239-242` | Settings > Notifications | iOS not installed / unsupported | "Requires Install", `iosInstallHelp`, `unsupportedHelp` (none) | no | state | DEMOTE |
| 27 | Onboarding success `onboarding.js:690` (`.onb-success-banner`) | Onboarding | all gyms connected | "All available gyms are connected!" / "All set to book" | no | once | REMOVE |
| 28 | Hidden-from-team `teams.js:121,241` (`.tm-hidden-banner`) | Teams list and team page | member paused sharing | "Hidden from this Team" + Until + Unhide | Unhide | state | REPLACE |
| 29 | In-card error blocks `teams.js:87,200`, `teams-privacy.js:37`, `widget-registry.js:198` (`role="alert"`) | Teams, Home widgets | a load fails | "Couldn't load..." + Retry | Retry | rare | DEMOTE |
| 30 | History coverage line `class-history-page.js:133` | Class history | stale, partial or failed sync | "History may be out of date", "Reconnect to refresh history" | no | state | DEMOTE |
| 31 | Poke hint `team-pokes.js:135` (`.dibs-sticker-hint`) | Team page | sticker picker open | `pokeHint` "You can send this Team one sticker a day..." (none) | no | every | REPLACE |
| 33 | Feedback beta title `feedback.js:22` | Feedback sheet | sheet opens | "{app} is in beta and we would like your feedback!" (none) | no | on open | REMOVE |
| 34 | Gym-login remember notice `gym-login-choice.js:7-12` | Link gym, onboarding | checkbox toggled | remembered / session notice (none) | no | on open | DEMOTE |

Not counted (not banners): field validation errors (`app-feedback-error`, `tm-cf-error`, `tm-field-error`), empty-state lines (`fr-hint`), the Teams "Updated {ago}" meta line (`teams-dashboard.js:355`, already an inline row status), and the per-booking `cancel-info` text (inline row status).

## 2. Replacement pattern per banner

REMOVE (the info is redundant)
- 7, 8, 16, 24 shared-map and Quick-Book banners: say the same sentence four ways. The sheet header already names the studio. The "this map is shared" fact moves to a 13px caption under the map title, with an info icon opening a one-line popover on tap.
- 14 pan hint: the plan is clipped at the edge, which is the affordance. The Settings editor keeps the cursor and scroll behaviour.
- 27 onboarding success: the Continue button and a check on each gym chip say it.
- 33 beta title: the existing Beta badge stays; the sentence goes.

REPLACE
- 1 offline: header gets a `--warning` dot plus "Offline" pill (tap shows "Last updated {time}" and Retry in a popover). All primary buttons disable, with the label "Offline" on the one that matters. A toast "You're offline" only on the transition, then "Back online" on recovery.
- 2 booking guard: the primary button becomes the state. Offline: disabled, label "Offline". Needs re-login: enabled, label "Reconnect {gym} to book", and it opens the gym reconnect page. No strip.
- 5 setup helper: a one-line step title on the sheet ("Pick your spots in order") with a progress count "2 chosen", instead of an italic paragraph.
- 9, 10 credits short: the Book or Save button disables and relabels "Not enough credits"; the credit-cost chip beside it turns `--warning`. No separate box.
- 12 unmapped: spots without coordinates get a dashed outline and a count chip "2 unplaced" beside the legend.
- 13 auto-chosen: the chosen spot is selected on the map with a small "Auto" tag; no sentence.
- 15 filtered overlay: the Filters chip shows a count badge and `--accent` tint; active filters show as removable chips in the day strip row. Clear is the chip's x.
- 17 group hint: an info icon on the Auto-Upgrade row; the sentence appears on tap (progressive disclosure).
- 18 guest warning: the Cancel button is disabled and a `--info` guest chip with the count sits on the row; tapping the disabled button opens a toast "Cancel guest spots first" (this follows a user action, so a toast is allowed).
- 20 Auto-Book banner: per R7, a card whose hero figure is the countdown; "Paused" is a pill and a dimmed card, "Nothing queued" is only the empty state with its action (06 rewrite), and "No classes waiting to book" is deleted (a tab dot already marks the queue).
- 21 experimental: a "Beta" pill on the Bundles heading; the full risk text (no 3-D Secure, saved cards) moves into the purchase confirm sheet, which the user must pass before paying.
- 23 edit mode: a tinted "Edit" pill in the page header; exit is a ghost action there.
- 28 hidden from team: an eye-off badge on the team row and team header; "Until {when}" and Unhide sit in the row menu and header action.
- 31 poke hint: shows nothing after a sticker is sent. The existing behaviour (`team-pokes.js`, `POKE_CONFIRM_MS`) is a green tick for 2 seconds, then the button hides outright until the next day (`usedUntil`); no muted button and no text status. The earlier "Sent - next sticker tomorrow" row status conflicted with that decision and is withdrawn. Before sending, the picker's one-sticker-a-day line (`COPY.memberFeatures.pokeHint`, rendered at `team-pokes.js:144`) is the only text; it is a first-use explainer inside an opened picker, so it moves behind the picker's info icon (progressive disclosure) or is dropped, and nothing replaces it after a send.

DEMOTE
- 11 clashes: an inline `--warning` status line on the clashing class row (icon + "Clashes with {class}") where a clash is already visible. The overlap modal (`overlap-modal.js`, "{Book/Auto-Book/Quick-Book} anyway") is KEPT and still opens whenever the user attempts to book, Quick-Book or Auto-Book a clashing class (owner ruling); the inline line supplements it and never replaces or suppresses it. It is a decision dialog, not a banner.
- 19 booking error: a danger toast, because it follows a user action; the row returns to its prior state.
- 22 secure notice: a 13px caption under the card field.
- 25 remove warning: the first line of the confirm sheet.
- 26 notification help: a settings row with a status value ("Add to Home Screen to enable"); no banner outside Settings.
- 29 in-card errors: the existing 3.9 error state (message plus secondary Retry) inside the widget; no change in anatomy, named here so nothing gets restyled as a banner.
- 30 history coverage: a per-gym status glyph and caption on the gym row.
- 34 remember notice: a 13px helper line under the checkbox.

## 3. The one KEEP: the gym reconnect banner

Surface 3 only: the gym session expired, so bookings, Auto-Book and sync for that gym will fail until the user logs in again. It is account-level, blocking and needs the user.

- Component: `.app-banner` (one shared class; retire `.app-offline-banner`, `.app-bk-banner`, `.app-bk-notice`, `.tm-hidden-banner`, `.home-connections` card).
- Anatomy: radius `--radius-control` (12), `--warning` 12% tint fill with 1px `--warning` 35% border, 16px side padding, min height 56px. Left: 20px gym logo chip with a `--warning` dot. Centre: 14px 600 `--text` title ("Reconnect {gym}") and 13px `--text-secondary` line ("Bookings there are paused until you log in."). Right: one secondary button "Reconnect" (44px hit area). No close icon.
- Placement: top of Home and Timetable content, below the header, above the first card; not on sheets (the booking button carries the state there, pattern 2). In Your Gyms the row itself carries the state (`gym-connections.js:118` chip), so no banner there.
- One at a time: at most one banner on screen. If several gyms need re-login, one banner "Reconnect {n} gyms" opening the gym list.
- Dismiss rules: never dismissible; it disappears when the state clears. It is not reinstated by a re-render while the user is on the reconnect flow. The Bookings and Auto-Book tabs show a `--warning` dot on the tab icon instead of repeating the banner.
- Tone: `--warning`, not `--danger`, because nothing is lost yet; announce with `role="status"`.

## 3b. Install gate and other PR #33 surfaces

Checked in `ui/onboarding.js`, `ui/install-gate.js` and `ui/home-whats-new.js` at 7c51bed. None is a banner (nothing sits above content and repeats a fact); the gate is a full install page.
- **Install page** (`app-onb-lead` lead, `installRequiredLead` / `installForHomeScreen`): page content that is the task itself; KEEP as is. The existing-account version adds a "Not now" button (dismissable once a local day); the new-account version has no way forward, by design (the blocking state is the page, not a banner).
- **`.app-install-note`** (iOS non-Safari note, and the new in-app-browser note `installInAppNote` with the Safari/Chrome steps): inline instruction text inside the install steps. Classify as page content (step text), not a banner; do not restyle as `.app-banner`. Keep it one sentence above the steps.
- **`.app-install-done`** (hidden until the app is installed, "{app} is installed. Open it from your Home Screen to continue."): an inline status line on the same page; correct level per section 3.15 (inline status), not a banner.
- **What's New Home card** (`home-whats-new.js`): a Home widget with its own dismiss, hidden when there is no post or offline. Content card, not a banner; no `.app-banner` styling.

## 4. Proposed text for DESIGN.proposed.md

```
### 3.15 Status and feedback

Say each fact once, at the lowest level that carries it. Hierarchy, lowest first:
1. Element state: disabled, tinted, badged or relabelled control (a Book button reading "Not enough credits", a Filters chip with a count). Use when the fact is about one control.
2. Inline status: an icon plus a 13px line inside the row or card it describes (a clash on a class row, "Last synced" on a gym). Use when the fact is about one item and needs words.
3. Toast (3.10): only the outcome of an action the user just took that the screen does not already show. Never for a standing condition.
4. Banner: only for a blocking, account-level problem the user must fix (a gym session expired). One `.app-banner` at a time, never dismissible, clears when the state clears.
Tab dot: marks a tab that holds an unresolved item; it replaces repeating a banner on other tabs.
Tips and explainers: progressive disclosure (an info icon, a sheet subtitle, a first-use only hint). Never a persistent box that repeats the screen.
Before adding a banner, name the element it could live on. If the answer is "none", it is a banner; if the user can still do their task, it is not.
```

(Ten content lines, within the 12-line cap.)

## 5. Mockups that need the replacement patterns (05-proposal.md areas)

- R1 Booking sheet and floor plan: 2, 5, 9, 12, 13, 14, 17 (4 and 6 were removed by PR #33); shared-map caption plus info popover (7, 8, 24).
- R2 Timetable and filter rail: 15 (Filters chip badge and removable chips); Offline pill (1).
- R4 Sheet and modal chrome: 25 (confirm sheet first line), 21 (purchase confirm carries the risk text), 19.
- R5 My Bookings: 16, 17, 18, 19, 11 (clash row status).
- R6 Header and bottom nav: Offline pill (1), tab dot for reconnect needs (3).
- R7 Auto-Book dashboard: 20, 10, 11.
- R9 Your Gyms: row-level reconnect state (3), 30 gym status glyph.
- R10 Onboarding, login and signup: 27, 34.
- R11 Pills, tags, empty, loading and error states: 29, 30, Beta and Edit pills (21, 23), "Auto" tag (13).
- R12 Settings sub-pages: 23, 24, 26.
- R13 Copy and error mapping: toast rules for 19 and 1; remove the strings behind the REMOVE items.
- R14 Home: the single KEEP banner (3) replaces the connections widget card.
- R15 Teams: 28, 31 (32 was removed by PR #33).
- R17 Credits: 21, 22.
- R16 Class history: 30 only if the history page stays separate from R9.

## 6. Notes

- Copy deletions (REMOVE and the REPLACE items that end in no sentence) shrink the 06 table; 06 rows for the removed strings should be dropped when this is accepted. Strings that move rather than vanish: the credits risk text (21) and the shared-map caption (7).
- No source was edited and no browser was used; frequencies are inferred from trigger conditions in code, not measured.
