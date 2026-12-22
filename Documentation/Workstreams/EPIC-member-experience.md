# Epic: Reported bugs and feedback

**Status:** Closed (2026-12-22). All U6 items and U4-19 (the `q` search URL wiring) are resolved, superseded, or dropped (`U6-12`, the JAB Recovery label cleanup, was dropped by the owner).
**Source record:** the detailed original feedback is preserved in [`U6 user-reported polish`](../Archive/2026-10-08/U6-user-reported-polish.md).

## Work

| ID | Outcome | Disposition |
|---|---|---|
| **U6-1** | **Bug:** Fix calendar-feed handoff from the PWA so returning from Mobile Safari does not leave a blank webview. | Done (owner-confirmed 2026-12-22). |
| **U6-2** | **Bug:** Recolour the safe-area header when system light/dark mode changes while the app is open. | Done (`ui/status-bar.js`, Design Refresh PR #35). |
| **U6-3** | Make the timetable action text-only: “Quick Book”, with no lightning icon. | Done (landed in `master`). |
| **U6-4** | Slightly increase timetable time text size on mobile. | Done (CSSv2 `9bc0fa66`). |
| **U6-5** | Tapping a booking's spot opens actions for Change spot, Auto-Upgrade when available, or Cancel; each opens the correct full-screen flow. | Done (landed in `master`). |
| **U6-6** | Show the Auto-Upgrade tip once, only if not enabled in every linked gym where available. Copy: “[emoji] Tip: Enable Auto-Upgrade in gym settings so I can automatically grab you a better spot when one becomes available!” | Done (landed in `master`; updated copy in `copy.js`). |
| **U6-7** | Move the offline banner above the app header so it does not obscure page content. | Done (replaced by header offline pill in Design Refresh PR #35). |
| **U6-8** | **Bug:** Fix instructor autocomplete filtering across gyms and restore the exact pre-search filter state on exit or clear. | Done (landed in `master`). |
| **U6-9** | Vertically align the collapsed “N Locations” label in the mobile filter bar. | Done (landed in `master`). |
| **U6-10** | Remove the dark line at the top of collapsed `fr-gymquick`; verify the iOS rendering. | Done (clipped blur seam in CSS; physical check closed by owner 2026-12-22). |
| **U6-11** | Disable the My Bookings refresh animation on mobile, where pull-to-refresh is already available. | Done (CSSv2 `fbdece22`). |
| **U6-12** | **Regression:** Display JAB Recovery classes as “Recovery”, without “(MEMBERS)”. | Dropped by owner (2026-12-22). |
| **U6-13** | Adjust mobile timetable layout for timezone-extended times: move gym logo and class type chip right to make room, and nudge time right for optical alignment. | Done (`26dedd81`). |
| **U6-14** | Re-order collapsed mobile filter gym logos: place active (unfiltered) gym logos leftmost and on top of blurred logos in z-index, with blurred logos behind and to the right. | Done (`26dedd81`). |
| **U6-15** | Collapse mobile instructor filter on scroll to grand total count (e.g. “8 instructors” or “8+ instructors” if any configured gym has no instructor filter applied). | Done (`26dedd81`). |
| **U6-16** (cancelled timetable classes) | ✓ Verified 2026-12-18. The shared timetable action model had ignored `isCancelled`. In the headed mock browser, the JAB SW1 fixture changed from enabled Book and Quick-Book actions to a visible, disabled “Cancelled” action at 1280 px and 390 px. The label fit on both layouts and the booking menu was absent. [Smoke regression](../../tests/smoke/timetable.spec.cjs). | Done (PR #46). |
| **U4-19** | Wire the existing `q` URL parameter to the timetable search UI. Preserve the documented history and clear/restore behavior. | Done (`url-state.js` wired to `setSearchQuery` in `timetable.js`). |

## Acceptance notes

- All open items in this epic were closed on 2026-12-22. The dated booking-map notes below are preserved as historical verification evidence.

## Booking pages and occupancy · 2026-12-12

At 402 × 810, Booking actions and Auto-Upgrade had zero space between controls and sections. The chooser had no footer, the editor had no section layout or button variants, and a zoom preview rule shrank occupancy dots to 3px. The gym strip duplicated class context and a redundant instruction kept an empty selection row open.

Headed Chromium at 402 × 810, using local mocks, showed one 105px summary including the gym mark across all five pages. The chooser and upgrade actions had 8px gaps, the upgrade sections had 12px gaps, and the footer ended at 810px. The 40-place occupancy preview used 16px markers without shadows. The booking map started at 241px, previously 268px. Teams now uses the same read-only summary in place of a full booking card with its action rail removed.

### Book and change maps · 2026-12-12

The edit screen independently scaled each axis and dimmed every open spot at the personal limit. In headed Chromium at 402 × 810 the first mock spot started at 388px on Edit vs 247px on Book. All 14 open spots were dimmed. On live SW1 maps, TRAIN needed 486px and BOXING needed 478px for a 370px viewport. The staggered room used the same scale for dense vertical rows and more widely spaced columns. A local manual booking also reset an explicit Auto-Upgrade choice when a spot was selected because the footer re-read the gym default.

Verified in headed Chromium at 402 × 810. With the shared picker the same mock room started at 189px in both flows and all 14 open spots stayed legible. The manual switch retained its choice through selection and removal. Replaying the two measured room shapes with mock availability put the first spots at 190px, with all 40 spots accessible by vertical scrolling alone. TRAIN turned clockwise, BOXING retained its staggered banks. The mock editor allowed replacing a single spot, restoring the original, removing and restoring a guest and enforcing the two-personal-spot limit. Live inspections were read-only.

In the mock picker at 402 × 810, the booking button checked credit readiness alone. It remained enabled on opening and after removing the last spot. Tapping it with no selection produced only a warning.

Headed Chromium at 320 × 568 and 402 × 810 confirmed the booking button stayed disabled until selection, enabled on the first pick and disabled after removing it. At 320px the staggered BOXING map retained its own pan and zoom controls. The page did not overflow horizontally. The mock editor showed the release-first warning when the provider could not move a spot atomically.

### Consistent map orientation · 2026-12-12

A headed 402 × 810 replay of the same 40-place TRAIN room showed its first two spots stacked in Book and Change but side by side in capacity, summary, preferences and guest selection. The automatic turn only ran for the manual picker. The explicit studio policy was the only rotation used elsewhere. Both booking screens still carried redundant keys. The occupancy key and count used danger styling for ordinary reservations.

At 402 × 810, headed Chromium showed the same 40 spots stacked vertically in Book, Change, capacity, summary, preferences, read-only, guest and row-selection views. The first two views had no legend. Capacity showed 17px markers with a neutral hatch matching the key. Spot and row selections preserved the original identifiers. Guest removal, restore and the personal limit also passed in mock replay.

### Studio Occupancy legend · 2026-12-12

At 402 × 810, headed Chromium showed “Available” and “Booked” beneath the map in addition to the counts above it. The shared occupancy renderer appended a separate legend even after the booking and change screens had dropped theirs.

The shared renderer now omits that legend. The headed replay kept the same totals (40 spots, 30 open, 10 booked), all 40 accessible labels and 10 hatched booked markers. The [occupancy regression test](../../client/src/ui/spot-rotation.test.js) checks the counts, labels and absence of the legend.
