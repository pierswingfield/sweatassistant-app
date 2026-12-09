# Owner feedback — round 1

Applies to DESIGN.proposed.md, 05-proposal.md, 06-copy-changes.md, 07-banners.md and the mockups. Folded into DESIGN.proposed.md, 05-proposal.md, 06-copy-changes.md and 07-banners.md (the mockups are not edited; see the last section for "before" frames that PR #33 made stale).

## R3 buttons
- `.abtn-success` / `.abtn-error`: drop the border; the bordered green/red treatment looks dated. Tint-only states.
- D8: **Option A** (radius 12 everywhere; pills only for chips/switches). DECIDED.
- Timetable after-state: approved.
- New (R2 scope): booked classes in the timetable get a slightly green row background; waitlisted classes get their own subtle tint (not green).
- Onboarding notifications fix: approved.

## Copy table (06)
- Onboarding & welcome: keep the first-person "I" voice during onboarding. Rows **2, 3, 4, 6, 9 rejected**; the rest approved.
- Login, Timetable, Quick-Book, Auto-Book, Auto-Upgrade: approved.
- Teams: row **252** → "What should we call your Team?"; rows **255, 256, 257** unchanged; rest approved.
- Settings, Credits: approved.
- Notifications: row **353** → "Push notifications"; rest approved.
- Errors & toasts, Other: approved.
- Not-rewritten list: agree on moving the listed items behind Debug Mode. "Metafields" is fine for users. Profile explorer is a member feature, but not yet working across all gym adapters.
- Deferred: sweep the landing page (dibs.fit) copy later.

## Banners (07)
- Approved overall, with two exceptions:
  - Item **31** (stickers): must not conflict with the decision to show nothing after a sticker is sent.
  - Item **11**: keep the modal shown when a user attempts to book.

## R4 sheets
- D2: **Option A** (glass only on floating chrome). The R4 agent's note leaned B; owner chooses A. DECIDED.
- Rest approved.

## Round 1b decisions
- D9: **Option B, leave Home tiles as they are today** (tonal gradient + inset highlight). Class cards stay visually distinct as widgets. DECIDED.
- D4: **Option B, keep Fraunces as used today** (titles, section headers, figures). DECIDED.
- D13: **Keep the bottom sheet** as a documented exception to invariant 7 (pushLayer: short choice, no text entry). DECIDED. AGENTS.md wording to be updated when DESIGN.md is swapped in.

All decisions D1–D13 are now closed.

## Next (on owner signal)
- Fold this feedback into DESIGN.proposed.md, 05, 06, 07.
- Mockups R1 (booking sheet + floor plan) then R2 (timetable + filter rail, incl. booked/waitlisted tints).

## R1 booking
- Remove the alternate tinted "Quick-Book" button the R1 agent added beside the primary. The booking page has one primary action only.

## Round 2 — R1/R2 review
- R1: largely agreed. On large scrollable maps, nothing important may scroll out of view: the Auto-Upgrade control, the chosen bikes/spots and the primary action live in the pinned footer. Keep the text Cancel added in PR #33.
- R1: the mockup must state specifically what changes (numbered change list per after-frame), since before/after differences are hard to read.
- R2 section 1 (rows): approved.
- R2 sections 2 (filtered state) and 3 (filter sheet): purpose and difference unclear. Add explicit change lists. If the change is only resizing for uniformity, that is fine.
- Convention for all future mockups: every after-frame carries a numbered "What changes" list keyed to markers on the frame.

## Round 3 — R1/R2/R7
- R1 spot states: too many. Do not mark preferred spots at all. Unavailable stays as a state but is not in the legend. "Yours" is not in the legend. Rest of R1 fine.
- R2: approved.
- Remaining mockups in one round. Keep them simple: show the change and state plainly what changed. Don't over-engineer.

## Round 3 calls — DECIDED
- R9: YES, move "Re-authenticate"/"Unlink" into a per-row ⋯ menu; YES, rename "Re-authenticate" → "Log in again".
- R11 Favourites empty state: "No favourites yet. Add one from the timetable, using the menu on the class." (overrides the mockup wording).
- No further feedback on round 3 mockups. Next: R5 (My Bookings) and R6 (header + nav) on top of PR #33, one pass, approved in one go. Then implement.

## Round 4 — R5/R6 review (mockups/R5-R6-bookings-nav.html)
**Global rule (repeat feedback):** no 1px borders on plain chips/buttons; they look old-fashioned. Separate chips/buttons from the page by background contrast instead. Applies everywhere (DESIGN.proposed + all slices).

(a) My Bookings Combined — most proposals rejected:
- Auto-Book queue card: keep as-is, distinct. A flat card would put it on the same level as View/History/Share.
- View/History/Share: stay subtle; don't enlarge or restyle much.
- Gym logo/slab, text casing, discipline tag: unchanged.
- OK to change: section header (align with rest of app), restyle the count, spot chip case + spacing, card radius, card spacing.
- Waitlisted: keep today's treatment (narrowed card + greyscale). Don't add the blue background.
(b) Separate: fine, same waitlist ruling.
(c) Swipe rail: changes OK; keep the gym slab.
(d) Header: changes OK. Also: make the header a few px shorter at rest, and expand its height when the gyms animate out (before the tap-to-expand loading ring).
(e) Account menu: new take. A vertical version of the bottom nav: icon over caption, same layout as the horizontal nav, so the menu is narrower with less white space.
(f) R5/R6 revised mockup (mockups/R5-R6-bookings-nav.html) approved in one go by owner, 2026-12-08. S25–S27 build to it.

## Copy J1–J9 (06 lines 25–33)
Treated as approved under the owner's section-wide copy approvals (Login, Credits, Auto-Book, Auto-Upgrade, Settings, Timetable: "All fine"). Owner may override any row before S13. J5 uses "Upcoming bookings" (the table's After), not the J-list's "Upcoming and Current".

## Round 3 calls — original framing
- R9 (mockups/R9-gyms.html:627-638): today each gym row has inline mini buttons "Re-authenticate" and "Unlink" (copy.js:557, settings.js:1298-1299). Mockup moves both into one icon-only "more" button (44px) per row; renames "Re-authenticate" → "Log in again"; a gym that needs reconnecting shows "Log in again" as a visible button instead.
- R11 (mockups/R11-states.html:389) Favourites empty state. Today (copy.js:784-785): title "No favourites yet" + "Open the timetable and use the heart (or the ⋯ menu, then Favourite) on a class to save its weekly slot here." (the "⋯ menu" reference is wrong; icon is ≡). Mockup: "No favourites yet. Tap the heart on a class in the timetable to save it here." + button "Open timetable".
- R12 (mockups/R12-settings.html:384) General page: no new feature; shows the already-approved Debug Mode gating. Behind Debug Mode: Timetable range (was "Timetable Prefetch Range"), Export settings, Import settings, Test notifications, per-gym Auto-Upgrade polling toggle.

## "Before" frames made stale by PR #33 (code comparison only, a206c0a to 7c51bed)

The mockups are untouched. A "before" frame is stale when the shipped UI it claims to show has since changed. "After" frames are proposals and are not affected by this list.

**R3-buttons.html**
- *Section 3, Timetable rows, Before light and dark (both): stale.* The frame is a one-line row (time, name and sub-line, a `Quick Book` segmented button, a "Booked" pill). The shipped row is now a taller three-line card: the class name takes the full row width (with a name marquee), studio and instructor sit on row 3, and the action rail floats with the CTA low (`timetable.js`, `styles.css`, commits cc03ce5 and a7df1a3). The labels in the frame also predate the rename to Quick-Book.
- *Same frames, rail: stale.* Filters (82 x 32), Search (32 x 32 circle) and the 28px gym circles are gone. Search is a 44px filled field with a leading icon, round clear and Cancel (WP7); the Filters chip has a count badge; rail chips use the `.tm-chip` language (pill, 13px/600, 32px tall); gym toggles are logo ticks. Part of the R2 problem list in 05 (Filters 82 x 32, Search 32 x 32, gym toggles 28 x 28) is therefore already fixed.
- *Section 3, Onboarding notifications step, Before light and dark: still matches.* PR #33 changed the install and auth-choice steps only; the features step (Recommended pill, "Set up Calendar Sync", Continue and Skip for now) is unchanged.

**R4-sheets.html**
- *Section 3(a) booking modal, Before light and dark: stale.* The frame ends with an italic "Set preferred spots for Auto-Upgrade" line and a "Set up spots" button; PR #33 removed the purple Set up spots banner and the preferred-spots helper (WP6). It also shows the `1 bike selected` / `Book Selected Bikes` controls inside the card; they are now pinned to the card's bottom edge with a text Cancel under the primary action, and the regular flow says "Selected spots" in the pinned bar (0ed9b4c). The 40 x 28 spots and nested boxes are not covered by the PR.
- *Section 3(b) share sheet, Before: sheet still matches* (`share-sheet.js` is unchanged); *the Timetable underlay is stale* (old one-line rows).
- *Section 3(c) filter sheet, Before: partly stale.* The shipped drawer gained a "Gyms" section heading, a 44px filled Instructors search field with an even 12px rhythm, per-gym "All" pills (title case) and effective-filter counts (`filter-rail.js`, 71af176, af0dd39). The 32px close, 28px Reset and boxes-in-boxes problems the frame shows still apply. The Timetable underlay is stale as above.
- *Section 1 "Today" anatomy: unchanged in substance* (three chromes remain), except that the booking-modal footer now has a text Cancel row.

**D4-D9-type-and-tiles.html** (its "as used today" frames are B in each pair)
- *D9 B (Home tiles), light and dark: partly stale.* Home now opens with the What's New card when a post exists (first widget, before connections and Booked classes), the greeting text aligns with the card headers with the mascot after it, and "All teams" shows only for members of more than one Team. The section title is "Booked classes", which the frame already uses (earlier text was "Booked Classes"). The tonal gradient and inset highlight on tiles are unchanged, which is what D9 B keeps.
- *D4 B, Home top section: partly stale* for the same Home header and What's New reasons; the Fraunces titles it shows are unchanged.
- *D4 B, My Bookings: stale.* Real My Bookings entries are swipe cards (swipe left to reveal the action rail, a quiet 20px more glyph instead of Edit, the discipline chip before the class name with a 52px figure, marquee for long names; WP8, WN-16/17), not the flat avatar and text tiles shown.

## Round 5 (2026-12-09, experiment review)

Owner feedback after reviewing the experiment build. These items are binding.

1. Top-bar loading ring scales up and down in proportion to the expanded top bar height; remove its glow, and keep a glow only at the leading end of the round progress arc.
2. The Offline popover disappears on scroll.
3. The nav selector (active pill) does not fully cover "Timetable", is close on "Bookings", and may be worse on the user's name. It should expand smoothly to fit the label. For long names, past a length threshold, show "Me".
4. Home stats widget bars do not contrast enough with their background.
5. My Bookings > Class history top bar colour does not match any other navigation (e.g. the Settings top bar). Same for the Teams > team settings top bar.
6. Timetable filter drawer:
   - Selected gyms are barely distinguishable from unselected.
   - The bottom safe area is a bit too large.
   - "Reset all" and the close × are misaligned: both right-aligned, with the × larger and more obvious.
   - Remove the duplicate class-match count; keep it only in the Show button.
   - The scrim should darken (like the Settings nav-item menu), not lighten.
   - The Gyms group selector must match the other groups' treatment.
   - An expanded group gets a slightly different fill.
7. Timetable date strip, collapsed on scroll: the indicator dot overlaps the weekday.
8. Class context menu: use the same darken/fade scrim as the main nav's expanded menu; rename "Book (choose a spot)" to "Book".
9. Timetable dark mode: the row under the finger when scrolling changes background; remove that.
10. Scheduling an Auto-Book still produces two notifications: show a working state in the UI and notify only on success.
11. Auto-Book: include the gym name in the "Next:" line.
12. Teams main page: remove the Captain pill (it pushes the team name down and leaves the pin in place).
