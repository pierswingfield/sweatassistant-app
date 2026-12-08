# 06 Copy changes: before/after for approval

Status: owner round 1 applied (see 08-owner-feedback.md) and citations refreshed against master 7c51bed (after PR #33, "What's New, mobile polish, nav account menu, install gate"). Docs only; no source has been edited. Built from [04-copy-audit.md](04-copy-audit.md) and the Voice & copy section of [DESIGN.proposed.md](DESIGN.proposed.md), with the owner rulings below applied (they override 04 where they differ).

## Rulings applied

- **Spot noun.** "Spot" is the generic term, but studios that use bikes (for example Psycle's ride studios) say "bike". Any rewrite that touches the noun uses the placeholder `{spotNoun}` (plural `{spotNoun}s`, sentence-start `{SpotNoun}`), a label supplied by the gym or studio config, never hard-coded in core copy (AGENTS.md invariant 1). No "bike" string is rewritten to "spot" anywhere below. The existing `{noun}` placeholders in `client/src/copy.js` already follow this pattern and should be reused where they exist, so `{spotNoun}` here is a name for the review, not a settled code name.
- No persona ("concierge", "I", "my badge"), no emoji, sentence case (Auto-Book, Auto-Upgrade, Quick-Book and Team keep capitals), British spelling, no implementation terms shown to users (HTTP codes, field names, cache, polling, monitor, engine, API, metafields).
- Where 04 proposed "Could not" or "Please try again", these rows use "Couldn't" and "Try again" (DESIGN.proposed.md Voice & copy). Generic user-facing errors are fixed once through the client error mapper; each row lists every site that feeds it.
- Rows are merged when the same rewrite applies at several sites (listed in the file:line column, with ×N) and when a pure casing, hyphenation or ellipsis rule is applied mechanically. Error rows with an identical After are merged into one.
- File:line is relative to the repo root with `client/src/` shortened to `c/`, `server/providers/` to `s/p/` and `server/` to `s/`.

- **Owner round 1 rulings.** Onboarding & welcome rows 2, 3, 4, 6 and 9 are rejected and stay unchanged: onboarding keeps its first-person "I" voice (the rest of that group is approved). Teams row 252 becomes "What should we call your Team?" and rows 255, 256 and 257 stay unchanged. Notifications row 353 becomes "Push notifications". "Metafields" and Profile explorer stay user-facing; the Debug Mode list in the last section is approved. Every other group is approved as drafted. Landing page (dibs.fit) copy is deferred to a later sweep.

## Totals

- **411 rows** cover **481 findings** after the PR #33 refresh (the 04 audit lists 495; 1 dropped as stale and 1 as a no-op in the first pass, 1 more dropped because PR #33 changed its string, 3 rows added for new PR #33 strings, 17 held back with no rewrite, see the last section). Of the 411 rows, 8 are owner-unchanged (rows 2, 3, 4, 6, 9, 255, 256, 257), so 403 carry a rewrite.
- Rows per group (findings in brackets): Onboarding & welcome 19 (22); Login & account 37 (46); Home 5 (7); Timetable & search 25 (34); Booking sheet & floor plan 44 (49); Quick-Book 8 (10); My Bookings 29 (36); Auto-Book 40 (50); Auto-Upgrade 36 (36); Teams 20 (20); Settings & gyms 71 (79); Credits 20 (27); Notifications (push) 25 (30); Emails 0 (0); Errors & toasts (shared) 23 (24); Other 9 (11).
- Rows per tag (findings in brackets): leak 150 (171); error 112 (117); marketing 33 (33); emoji 22 (23); restates-button 8 (8); status-word 9 (9); term 58 (61); casing 19 (59).
- **Citation refresh (PR #33).** All 06 citations were re-resolved against master 7c51bed by diffing a206c0a..HEAD and re-checking each Before string at its new line. 281 rows moved: 222 changed a `c/copy.js` line (shifts of +1 to +10 as PR #33 added strings above them) and 59 changed only a line in another file (`onboarding.js`, `timetable.js`, `client/index.html` and similar). Rows whose cited lines did not move are untouched. Every other Before string was matched at its cited line.
- **Removed by PR #33.** Row 164 (`Booked Classes` to `Booked classes`, `home.upcoming`) is dropped because PR #33 made that edit itself; the row number is not reused. No other 06 row cited a string PR #33 deleted: the removed `authChoiceTitle`, `authChoiceLead`, `continueInBrowser`, `simpleSetupBanner` and `helperLive` strings never had rows here, and `simpleBookPrompt` (split into two strings) was not in the audit. Rows 410 to 412 are new (below), numbered after the original 409 so existing numbers stay stable.

### Needs owner judgement (meaning changes, not just wording)

1. **J1**, row 21: Privacy statement. 04 dropped "encrypted at rest", "hashed" and "live data" and said "removes all your data". The rewrite here keeps the facts in plainer words; the same ruling applies to the sibling rows for `copy.js:1217`, `copy.js:1225` and `index.html:682`. Needs your or legal sign-off.
2. **J2**, row 334: Payment warning. Keeps "new and not fully tested" and the 3-D Secure caveat; 04 had silently dropped the first. Decide whether the caveat stays.
3. **J3**, row 186: Drops the "exact millisecond" speed claim. Is a timing promise worth keeping in the feature description?
4. **J4**, row 328: Drops "verified", so the app no longer claims the save was checked against the gym. Confirm the check still happens.
5. **J5**, row 158: "Active" becomes "Upcoming" and "Current". Only right if these lists show future items only.
6. **J6**, row 348: "Workouts" becomes "classes" in the bundle filter. The glossary reserves "workout" for what you log; confirm the filter is about classes.
7. **J7**, row 65: "Class-local" becomes "Studio local". Meaning is the same only if class time zone equals studio time zone.
8. **J8**, row 231: "Monitoring Active" becomes "Watching for {spotNoun}s", which describes what Auto-Upgrade is doing rather than a switch state. Confirm this pill should name the activity.
9. **J9**, row 117: The compound "{spotNoun} map" can read oddly ("bike map"). Alternative: "studio map" everywhere. One decision covers every row that says "{spotNoun} map".
10. **J10**, row 2: retired. The owner rejected the rewrite and onboarding keeps its first-person voice, so row 2 is unchanged.

## Onboarding & welcome

19 rows covering 22 findings (rows 2, 3, 4, 6 and 9 are owner-unchanged, so 14 carry a rewrite): error 1, marketing 10, emoji 1, status-word 3, term 3, casing 1.

| # | Before | After | Why | file:line |
|---|---|---|---|---|
| 1 | `Connection failed` | `Couldn't connect. Check your gym login and try again.` | error | c/copy.js:139 |
| 2 | `Can I call you {name}?` | (unchanged) | Owner ruling: unchanged (rejected rewrite). Keeps the first-person "I" voice in onboarding. | c/copy.js:125 |
| 3 | `{appName} — your boutique fitness concierge.` | (unchanged) | Owner ruling: unchanged (rejected rewrite). Keeps the first-person "I" voice in onboarding. | c/copy.js:22 |
| 4 | `Welcome to your boutique fitness concierge!` | (unchanged) | Owner ruling: unchanged (rejected rewrite). Keeps the first-person "I" voice in onboarding. | c/copy.js:31 |
| 5 | `All available gyms are connected!` | `All available gyms are connected.` | marketing | c/copy.js:75 |
| 6 | `Set up these features to help {appName} work for you!` | (unchanged) | Owner ruling: unchanged (rejected rewrite). Keeps the first-person "I" voice in onboarding. | c/copy.js:86 |
| 7 | `I’m your boutique fitness concierge!` | `Set up {appName}.` | marketing | c/copy.js:97 |
| 8 | `Connect your favourite studios, and I’ll help you manage them!` | `Connect your favourite gyms to start booking.` | marketing | c/copy.js:98 |
| 9 | `A personal introduction.` | (unchanged) | Owner ruling: unchanged (rejected rewrite). Keeps the first-person "I" voice in onboarding. | c/ui/onboarding.js:848 |
| 10 | `Meet your fitness concierge. A quick guide to getting started.` | `A quick guide to getting started.` | marketing | client/index.html:686 |
| 11 | `Your fitness, in good company` | `About Dibs` | marketing | client/index.html:690 |
| 12 | `${escapeHtml(preview.emoji \|\| '')} Sign in or join ${escapeHtml(appConfig.appName)} to join` | `Log in or create an account to join ${preview.name}.` | emoji | c/ui/onboarding.js:392 |
| 13 | `One live calendar feed for classes from all your connected gyms.` | `One calendar feed for classes across all your connected gyms.` | status-word | c/copy.js:108 |
| 14 | `Tap below to add the live feed to your calendar.` | `Tap below to add the feed to your calendar.` | status-word | c/copy.js:147 |
| 15 | `All your connected studios in one live calendar.` | `All your connected gyms in one calendar.` | status-word | c/ui/onboarding.js:1056 |
| 16 | `Gym Login Email/Username` | `Gym email or username` | term | c/copy.js:72 |
| 17 | `Choose a gym or studio` | `Choose a gym` | term | c/ui/onboarding.js:697 |
| 18 | `Your studios` | `Your gyms` | term | c/ui/onboarding.js:732 |
| 19 | Rule: Title Case → sentence case<br>`Connect Another Gym`<br>`Connect Your Gym Account`<br>`Select Gym`<br>`Gym Password` | `Connect another gym`<br>`Connect your gym account`<br>`Select gym`<br>`Gym password` | casing ×4 | c/copy.js:68, c/copy.js:70, c/copy.js:71, c/copy.js:73 |

## Login & account

37 rows covering 46 findings: leak 11, error 13, marketing 1, restates-button 3, status-word 1, term 6, casing 2.

| # | Before | After | Why | file:line |
|---|---|---|---|---|
| 20 | `Not authenticated`<br>`Invalid or expired session token` | `Your session has expired. Log in again.` | leak ×2 | c/api.js:422, s/auth.js:211 |
| 21 | `Your {appName} account is separate from your gym logins. Gym sessions and any login details you choose to save are encrypted at rest and decrypted on …` | `Your {appName} account is separate from your gym logins. Gym logins you choose to save are encrypted and only used to sync and book. Delete your account and live data from Settings.` | leak **J1** | c/copy.js:1226 |
| 22 | `Gym sessions and any login details you choose to save are encrypted at rest and decrypted on our server when needed for syncing and booking. Your {app…` | `Gym logins you choose to save are encrypted and only used to sync and book. Your {appName} password is hashed. Deleting your account removes your live data.` | leak | c/copy.js:1227 |
| 23 | `{appName} stores your gym passwords and sessions encrypted at rest, and decrypts them on our server when needed for syncing and booking. Your account …` | `{appName} encrypts the gym logins you save and only uses them to sync and book. Your account password is hashed. Delete your account and live data from Account settings.` | leak | c/copy.js:1235 |
| 24 | `Clear local session tokens and log out of {appName}.` | `Log out of {appName} on this device.` | leak | c/copy.js:1335 |
| 25 | `Permanently delete this account, encrypted credentials, queues, preferences and push subscriptions. This cannot be undone.` | `Permanently delete your account, saved gym logins, queues, preferences and notification settings. This cannot be undone.` | leak | c/copy.js:1338 |
| 26 | `deletion request GitHub issue not created` | `Couldn't submit your deletion request. Try again.` | leak | s/account-deletion-requests.js:50 |
| 27 | `Unknown token purpose` | `This link isn't valid. Request a new one.` | leak | s/account-email-tokens.js:21 |
| 28 | `Authorization token required`<br>`Unauthorized` | `Log in to continue.` | leak ×2 | s/auth.js:206, s/server.js:598 |
| 29 | `Invalid or expired stream ticket` | `Live updates disconnected. Refresh to reconnect.` | leak | s/auth.js:263 |
| 30 | `Session renewal unavailable` | `Couldn't keep you logged in. Log in to this gym again.` | leak | s/auth.js:342 |
| 31 | `Login failed` | `Couldn't log in. Check your details and try again.` | error | c/api.js:304 |
| 32 | `Could not create account` | `Couldn't create your account. Try again.` | error | c/api.js:321 |
| 33 | `Could not confirm your email` | `Couldn't confirm your email. Request a new link and try again.` | error | c/api.js:330 |
| 34 | `Could not start the email change` | `Couldn't start the email change. Try again.` | error | c/api.js:338 |
| 35 | `Could not confirm your new email` | `Couldn't confirm your new email. Request a new link and try again.` | error | c/api.js:346 |
| 36 | `Link not valid` | `This link has expired or is invalid. Request a new one.` | error | c/api.js:355 |
| 37 | `Could not send your request` | `Couldn't send your request. Try again.` | error | c/api.js:361 |
| 38 | `Could not cancel the change` | `Couldn't cancel the email change. Try again.` | error | c/api.js:373 |
| 39 | `Could not send the email` | `Couldn't send the email. Try again.` | error | c/api.js:381 |
| 40 | `Could not reset your password` | `Couldn't reset your password. Request a new link and try again.` | error | c/api.js:399 |
| 41 | `Could not change password` | `Couldn't change your password. Try again.` | error | c/api.js:658 |
| 42 | `Could not save your name: {error}` | `Couldn't save your name. Try again.` | error | c/copy.js:605 |
| 43 | `Gym rejected your login` | `Your gym didn't accept those login details. Check them and try again.` | error | s/auth.js:342 |
| 44 | `Logged in successfully!` | `Logged in.` | marketing | c/copy.js:207 |
| 45 | `Tap the button to confirm this email address for {appName}.` | `Confirm your email address for {appName}.` | restates-button | c/copy.js:1300 |
| 46 | `Tap the button to change the email address on your {appName} account.` | `Change the email address on your {appName} account.` | restates-button | c/copy.js:1315 |
| 47 | `Tap the button to confirm this email address.` | `(Remove; button label is clear)` | restates-button | client/index.html:112 |
| 48 | `account is separate from your gym logins. Gym sessions and any login details you choose to save are encrypted at rest and decrypted on our server for …` | `Your {appName} account is separate from your gym logins. Gym logins you choose to save are encrypted and only used to sync and book. You control Team sharing. Delete your account and live data from Account settings.` | status-word | client/index.html:696 |
| 49 | `Verified` | `Confirmed` | term | c/copy.js:1297 |
| 50 | `Unverified` | `Unconfirmed` | term | c/copy.js:1297 |
| 51 | `Resend verification email` | `Resend confirmation email` | term | c/copy.js:1299 |
| 52 | `Click below to tell {appName} that you did NOT create an account using email address {address}. This will delete any record we have of the address.` | `Tap below if you did not create an account with {address}. {appName} will delete any record of it.` | term | c/copy.js:1306 |
| 53 | `Press again to confirm` | `Tap again to confirm` | term | c/copy.js:1307 |
| 54 | `Create Account` | `Create an account` | term | c/copy.js:157 |
| 55 | Rule: Title Case → sentence case<br>`Log In`<br>`Delete All My Data`<br>`Log Out`<br>`Email Address` | `Log in`<br>`Delete all my data`<br>`Log out`<br>`Email address` | casing ×8 | c/copy.js:156, c/copy.js:561, c/copy.js:1336, c/copy.js:1221, client/index.html:195, client/index.html:204, client/index.html:852, client/index.html:855 |
| 56 | `Create Account` | `Create an account` | casing | client/index.html:225 |

## Home

5 rows covering 7 findings: error 1, marketing 1, emoji 1, casing 2 (row 411 added for PR #33).

| # | Before | After | Why | file:line |
|---|---|---|---|---|
| 57 | `Couldn't check your gyms.` | `Couldn't check your linked gyms. Try again.` | error | c/copy.js:1180 |
| 58 | `💡 Tip: Enable Auto-Upgrade in gym settings so I can automatically grab you a better spot when one becomes available!` | `Tip: turn on Auto-Upgrade in gym settings to swap into better {spotNoun}s automatically.` | marketing | c/copy.js:682 |
| 59 | `💡 Tip: Enable "Auto-upgrade spots by default" in Settings to monitor for better slots automatically!` | `Tip: turn on "Auto-Upgrade {spotNoun}s by default" in Settings to look for better {spotNoun}s.` | emoji | c/copy.js:681 |
| 60 | Rule: Title Case → sentence case<br>`Unknown Location`<br>`${n} Pending` | `Unknown location`<br>`${n} pending` | casing ×2 | c/copy.js:1213, c/ui/home.js:706 |
| 411 | `What's New`<br>`Dismiss What's New` | `What's new`<br>`Dismiss What's new` | casing ×2 (a section title, not a feature name) | c/copy.js:1174, c/copy.js:1174 |

## Timetable & search

25 rows covering 34 findings: leak 15, error 5, emoji 1, status-word 1, term 1, casing 2 (row 412 added for PR #33).

| # | Before | After | Why | file:line |
|---|---|---|---|---|
| 61 | `Failed to update bookmark: ${res.status}`<br>`Error generating bookmark ID.` | `Couldn't save bookmark. Try again.` | leak ×2 | c/api.js:463, c/copy.js:669 |
| 62 | `Failed to load favourites: ${res.status}` | `Couldn't load favourites. Try again.` | leak | c/api.js:486 |
| 63 | `Failed to update favourite: ${res.status}` | `Couldn't update favourite. Try again.` | leak | c/api.js:502 |
| 64 | `Failed to load timetable metadata` | `Couldn't load timetable details. Try again.` | leak | c/api.js:817 |
| 65 | `Class-local times` | `Studio local times` | leak **J7** | c/copy.js:1191 |
| 66 | `Fetching timetable classes...` | `Loading classes…` | leak | c/copy.js:1242 |
| 67 | `Failed to load filters metadata.` | `Couldn't load filters. Pull down to try again.` | leak | c/copy.js:646 |
| 68 | `No cached timetable available` | `No timetable saved offline` | leak | c/copy.js:657 |
| 69 | `A favourite needs studioId, dayOfWeek and startTime.` | `Choose a studio, day and time to save a favourite.` | leak | s/favourites.js:63 |
| 70 | `studioId is required.` | `Choose a studio.` | leak | s/favourites.js:65 |
| 71 | `dayOfWeek must be 0 (Sunday) to 6.` | `Choose a valid day of the week.` | leak | s/favourites.js:67 |
| 72 | `startTime must be HHmm.` | `Enter a valid start time.` | leak | s/favourites.js:71 |
| 73 | `fetchTimetable /events failed: ${res.status}`<br>`fetchTimetable failed: ${res.status}` | `Couldn't load the timetable. Try again.` | leak ×2 | s/p/codexfit.js:526, s/p/marianatek.js:570 |
| 74 | `fetchEventDetails failed: ${res.status}` | `Couldn't load class details. Try again.` | leak ×2 | s/p/codexfit.js:556, s/p/marianatek.js:775 |
| 75 | `fetchMetadata ${path} failed: ${res.status}` | `Couldn't load gym details. Try again.` | leak | s/p/codexfit.js:644 |
| 76 | `Failed to load favourites` | `Couldn't load favourites. Try again.` | error | c/api.js:480 |
| 77 | `Failed to load timetable` | `Couldn't load the timetable. Try again.` | error | c/api.js:688 |
| 78 | `Failed to load event details`<br>`Could not load class data.` | `Couldn't load class details. Try again.` | error ×2 | c/api.js:934, c/copy.js:671 |
| 79 | `Failed to save filters.` | `Couldn't save filters. Try again.` | error | c/copy.js:656 |
| 80 | `Failed to update class bookmark.` | `Couldn't update bookmark. Try again.` | error | c/copy.js:670 |
| 81 | `♡ Favourites` | `Favourites` | emoji | c/copy.js:1241 |
| 82 | `Not Live` | `Not open yet` | status-word | c/copy.js:707 |
| 83 | `Save Defaults` | `Save as default` | term | c/copy.js:687 |
| 84 | Rule: Title Case → sentence case<br>`WORKOUT TYPES`<br>`Clear Filters`<br>`Class Timetable`<br>`Clear All Filters` | `Workout types`<br>`Clear filters`<br>`Class timetable`<br>`Clear all filters` | casing ×6 | c/copy.js:1240, client/index.html:385, c/copy.js:687, c/copy.js:1202, client/index.html:287, client/index.html:399 |
| 412 | `At Home` | `At home` | casing (discipline name) | c/copy.js:240 |

## Booking sheet & floor plan

44 rows covering 49 findings: leak 11, error 11, marketing 1, emoji 6, restates-button 1, term 13, casing 1 (row 410 added for PR #33).

| # | Before | After | Why | file:line |
|---|---|---|---|---|
| 85 | `Failed to load spot map usage` | `Couldn't check your {spotNoun} map. Try again.` | leak | c/api.js:1595 |
| 86 | `Error: {error}` | `Something went wrong. Try again.` | leak | c/copy.js:318 |
| 87 | `Error loading layout: {error}`<br>`Error loading spot layout: {error}`<br>`fetchStudioLayout failed: ${res.status}` | `Couldn't load the studio map. Try again.` | leak ×3 | c/copy.js:318, c/copy.js:319, s/p/codexfit.js:613 |
| 88 | `Fetching studio floor map...` | `Loading {spotNoun} map…` | leak | c/copy.js:329 |
| 89 | `Unable to load floor plan. Connect to the internet to sync. ({error})` | `Couldn't load {spotNoun} map. Connect to the internet and try again.` | leak | c/copy.js:597 |
| 90 | `Failed to load slot layout.` | `Couldn't load the {spotNoun} map. Refresh and try again.` | leak | c/copy.js:1000 |
| 91 | `Your class was booked, but preferred spots were not saved: ${mapError.message}` | `Your class is booked, but your preferred {spotNoun}s didn't save. Edit them in your bookings.` | leak | c/ui/timetable.js:5234 |
| 92 | `Error loading debug data: ${escapeHtml(err.message)}` | `Couldn't load debug data. Tap Retry.` | leak | c/ui/timetable.js:5913 |
| 93 | `The preferred-spot draft must belong to this class studio.` | `Your saved {spotNoun} picks are for a different studio. Pick {spotNoun}s for this studio instead.` | leak | s/db.js:1678 |
| 94 | `The preferred-spot draft belongs to another gym.` | `Your saved {spotNoun} picks are for a different gym. Pick {spotNoun}s for this gym instead.` | leak | s/db.js:1681 |
| 95 | `eventId is required` | `Select a class and try again.` | leak | s/routes-normalized.js:542 |
| 96 | `Failed to load eligibility` | `Couldn't check your booking allowance. Try again.` | error | c/api.js:1222 |
| 97 | `Failed to load studio layout`<br>`Failed to load studio layout: {error}` | `Couldn't load studio map. Try again.` | error ×2 | c/api.js:286, c/copy.js:438 |
| 98 | `Could not confirm booking eligibility` | `Couldn't check if you can book this class. Try again.` | error | c/api.js:940 |
| 99 | `Guest booking failed: {error}` | `Couldn't book your guest. Try again.` | error | c/copy.js:286 |
| 100 | `Couldn't update {noun}s: {error}` | `Couldn't update your {noun}s. Try again.` | error | c/copy.js:328 |
| 101 | `Booking was declined` | `Booking declined by the gym. Check your credits or membership.` | error | c/copy.js:672 |
| 102 | `Booking failed: {error}` | `Couldn't book this class. Try again.` | error | c/copy.js:676 |
| 103 | `Failed to load occupancy data.` | `Couldn't load available {spotNoun}s. Try again.` | error | c/copy.js:772 |
| 104 | `We couldn't load the floor plan.` | `Couldn't load the {spotNoun} map. Check your connection and try again.` | error | c/copy.js:944 |
| 105 | `Failed to load studio layout` | `Couldn't load the studio map. Try again.` | error | c/layout-cache.js:92 |
| 106 | `Booking was declined.` | `Your booking was declined. Check your gym credits or try another class.` | error | c/ui/booking-attempts.js:35 |
| 107 | `Tap studio spots in the order you prefer them. Choose as many as you like!` | `Tap {spotNoun}s in order of preference.` | marketing | c/copy.js:741 |
| 108 | `Spot booked successfully!{note} 🎉` | `{SpotNoun} booked.{note}` | emoji | c/copy.js:676 |
| 109 | `⚠ This {noun} is occupied or unavailable.` | `This {noun} is taken or unavailable.` | emoji | c/copy.js:714 |
| 110 | `⚠ Additional Available Spots:` | `Other available {spotNoun}s:` | emoji | c/copy.js:715 |
| 111 | `✓ Booking window is open` | `Booking open` | emoji | c/copy.js:724 |
| 112 | `Successfully booked {count} {noun}{plural}!{note} 🎉` | `Booked {count} {noun}{plural}.{note}` | emoji | c/copy.js:769 |
| 113 | `✓ Saved!` | `Saved` | emoji | c/copy.js:773 |
| 114 | `You can also choose entire rows with the + button, but individual spots will be most preferred when booking.` | `Tap + to select a whole row (individual {spotNoun}s still take priority).` | restates-button | c/copy.js:742 |
| 115 | `Select Studio Seat` | `Select studio {spotNoun}` | term | c/copy.js:1217 |
| 116 | `Could not determine your current spot. Open the booking details to find your slot.` | `Couldn't find your {spotNoun}. Open the booking details to check.` | term | c/copy.js:313 |
| 117 | `No floor map layout available for this studio.` | `No {spotNoun} map for this studio.` | term **J9** | c/copy.js:452 |
| 118 | `No Studios With Seat Maps` | `No studios with {spotNoun} maps` | term | c/copy.js:622 |
| 119 | `No studios with seat layouts were found in the current timetable.` | `No studios with {spotNoun} maps in this timetable.` | term | c/copy.js:624 |
| 120 | `No floor map available` | `No {spotNoun} map available` | term | c/copy.js:627 |
| 121 | `Fetching studio floor map…` | `Loading {spotNoun} map…` | term | c/copy.js:640 |
| 122 | `No eligible slots available matching preferences.` | `No {spotNoun}s match your preferences.` | term | c/copy.js:673 |
| 123 | `No floor map is available for this studio, so {noun}s can’t be changed here.` | `No {spotNoun} map is available for this studio, so {spotNoun}s can’t be changed here.` | term | c/copy.js:982 |
| 124 | `No floor map is available for this studio. Auto-Upgrade requires a spot map.` | `No {spotNoun} map is available for this studio. Auto-Upgrade needs a {spotNoun} map.` | term | c/copy.js:983 |
| 125 | `No remaining spot was available for your guest.` | `No remaining {spotNoun} was available for your guest.` | term | c/ui/timetable.js:3859 |
| 126 | `A participant with a successful reservation cannot be changed.` | `You can't change a participant whose booking is already confirmed.` | term | s/db.js:1651 |
| 127 | `Class Occupancy` | `Class occupancy` | casing | c/copy.js:995 |
| 410 | `This class has no assigned spots: first come, first served.`<br>`This class has no assigned spots, so we will book you in as soon as it opens.`<br>`This class has no assigned spots, so we will book you in straight away.` | `This class has no assigned {spotNoun}s: first come, first served.`<br>`This class has no assigned {spotNoun}s, so we will book you in as soon as it opens.`<br>`This class has no assigned {spotNoun}s, so we will book you in straight away.` | term ×3 (D6: the noun comes from the studio) | c/copy.js:966, c/copy.js:967, c/copy.js:968 |

## Quick-Book

8 rows covering 10 findings: error 4, emoji 2, term 1, casing 1.

| # | Before | After | Why | file:line |
|---|---|---|---|---|
| 128 | `Quick Book error: {error}` | `Quick-Book failed. Try again.` | error | c/copy.js:679 |
| 129 | `Failed to quick book any slots.` | `Couldn't Quick-Book any {spotNoun}s. Choose a {spotNoun} manually.` | error | c/copy.js:695 |
| 130 | `Quick book failed: {error}` | `Quick-Book failed. Choose a {spotNoun} manually.` | error | c/copy.js:736 |
| 131 | `Your guest could not be booked.` | `Couldn't book your guest. Check their details and try again.` | error | c/ui/quickbook-guest.js:9 |
| 132 | `Quick-booked! 🎉` | `Quick-booked.` | emoji | c/copy.js:694 |
| 133 | `Quick-booked{slots}!{upgrade} 🎉` | `Quick-booked{slots}.{upgrade}` | emoji | c/copy.js:711 |
| 134 | `Books your preferred spot in any class in one click, using your saved seat preferences per studio.` | `Books your preferred {spotNoun} in one tap, using your saved {spotNoun}s for each studio.` | term | c/copy.js:1230 |
| 135 | Rule: feature name form (Auto-Book, Auto-Upgrade, Quick-Book)<br>`Quick Book`<br>`Quick book` | `Quick-Book`<br>`Quick-Book` | casing ×3 | c/copy.js:668, c/copy.js:668, c/ui/timetable.js:3127 |

## My Bookings

29 rows covering 36 findings: leak 11, error 10, marketing 1, status-word 2, term 4, casing 1 (row 164 dropped by PR #33).

| # | Before | After | Why | file:line |
|---|---|---|---|---|
| 136 | `Booking failed (${res.status}).` | `Couldn't complete your booking. Try again.` | leak | c/api.js:989 |
| 137 | `listBookingHistory failed: ${res.status}` | `Couldn't load your booking history. Try again.` | leak ×2 | s/p/codexfit.js:1054, s/p/marianatek.js:1375 |
| 138 | `getMilestones failed: ${res.status}` | `Couldn't load your milestones. Try again.` | leak ×2 | s/p/codexfit.js:1091, s/p/marianatek.js:1417 |
| 139 | `listWaitlists failed: ${res.status}` | `Couldn't load your waitlists. Try again.` | leak | s/p/codexfit.js:1118 |
| 140 | `Cancelled original booking but failed to rebook target spot: ${rebookResult.error}` | `Your previous booking was cancelled, but the new {spotNoun} could not be booked. Check My Bookings.` | leak | s/p/codexfit.js:1204 |
| 141 | `getCancelPenalty failed: ${res.status}` | `Couldn't check the cancellation policy. Try again.` | leak ×2 | s/p/codexfit.js:925, s/p/marianatek.js:1261 |
| 142 | `listBookings failed: ${res.status}`<br>`listReservations failed: ${res.status}` | `Couldn't load your bookings. Try again.` | leak ×2 | s/p/codexfit.js:997, s/p/marianatek.js:132 |
| 143 | `bookingId is required` | `Select a booking and try again.` | leak | s/routes-normalized.js:672 |
| 144 | `bookingId and targetSlotId are required` | `Select a booking and a new {spotNoun}, then try again.` | leak | s/routes-normalized.js:730 |
| 145 | `bookingIds must be 1-20 booking ids` | `Select between 1 and 20 bookings.` | leak | s/routes-normalized.js:784 |
| 146 | `Could not verify your bookings: ${err.message}` | `Couldn't verify your bookings. Refresh and try again.` | leak | s/server.js:1125 |
| 147 | `Failed to load bookings`<br>`Invalid reservation page` | `Couldn't load your bookings. Try again.` | error ×2 | c/api.js:1090, s/p/marianatek.js:134 |
| 148 | `Some gym bookings could not be checked` | `Couldn't check all gym bookings. Pull to refresh.` | error | c/api.js:1129 |
| 149 | `Failed to load waitlists` | `Couldn't load your waitlists. Try again.` | error | c/api.js:1174 |
| 150 | `Failed to load class history` | `Couldn't load your class history. Try again.` | error | c/api.js:1305 |
| 151 | `Failed to load attendance totals` | `Couldn't load your attendance totals. Try again.` | error | c/api.js:1315 |
| 152 | `Cancellation failed: {error}` | `Couldn't cancel this booking. Try again.` | error | c/copy.js:314 |
| 153 | `Cancel failed: {error}` | `Couldn't cancel booking. Try again.` | error | c/copy.js:677 |
| 154 | `Waitlist failed: {error}` | `Couldn't join waitlist. Try again.` | error | c/copy.js:679 |
| 155 | `Error leaving waitlist: {error}` | `Couldn't leave waitlist. Try again.` | error | c/copy.js:680 |
| 156 | `History refresh failed` | `Couldn't refresh your history. Try again.` | error | c/ui/class-history-page.js:16 |
| 157 | `You have no classes booked! Why not choose a session?` | `No classes booked yet. Find one on the timetable.` | marketing | c/copy.js:1181 |
| 158 | `Active Bookings` | `Upcoming bookings` | status-word **J5** | c/copy.js:1245 |
| 159 | `Active Waitlists` | `Current waitlists` | status-word | c/copy.js:1245 |
| 160 | `Manage your active slots, waiting list status, and seat upgrade preferences.` | `Manage your bookings, waitlists and {spotNoun} upgrade preferences.` | term ×2 | c/copy.js:1244, client/index.html:422 |
| 161 | `Leave WL` | `Leave waitlist` | term | c/copy.js:666 |
| 162 | `Sched.` | `Scheduled` | term | c/copy.js:710 |
| 163 | `Only one self reservation is available per class.` | `You can only book one {spotNoun} for yourself in this class.` | term | s/p/marianatek.js:1170 |
| 165 | Rule: three dots → ellipsis character<br>`Cancelling booking...`<br>`Leaving waitlist...` | `Cancelling booking…`<br>`Leaving waitlist…` | casing ×2 | c/copy.js:268, c/copy.js:299 |

## Auto-Book

40 rows covering 50 findings: leak 15, error 5, marketing 3, emoji 5, term 11, casing 1.

| # | Before | After | Why | file:line |
|---|---|---|---|---|
| 166 | `Overlap check failed` | `Couldn't check for clashing classes. Try again.` | leak | c/api.js:1372 |
| 167 | `Could not schedule auto-book (${res.status})` | `Couldn't schedule Auto-Book. Try again.` | leak | c/api.js:1395 |
| 168 | `Could not update auto-book (${res.status})` | `Couldn't update Auto-Book. Try again.` | leak | c/api.js:1415 |
| 169 | `Firing…` | `Booking…` | leak | c/copy.js:424 |
| 170 | `Simulated release fired — all pending bookings executing now. Check history shortly.` | `Test release started — running queued bookings now.` | leak | c/copy.js:442 |
| 171 | `No execution history yet.` | `No booking history yet.` | leak | c/copy.js:460 |
| 172 | `⚠ Currently occupied — will be targeted when booking fires.` | `Currently taken — Auto-Book will try for it when booking opens.` | leak | c/copy.js:684 |
| 173 | `Auto-Book entry not found.` | `Auto-Book not found. Refresh and try again.` | leak | s/db.js:1715 |
| 174 | `Booking paused: the gym is rate-limiting requests. Will resume automatically.` | `Booking paused: the gym is busy right now. It will resume automatically.` | leak | s/scheduler.js:407 |
| 175 | `Planning to book from: [${slotsToTry.join(', ')}]` | `Trying {spotNoun}s: ${slotsToTry.join(', ')}` | leak | s/scheduler.js:466 |
| 176 | `Provider rate limit hit — pausing this gym's bookings until ${new Date(until).toISOString()}.` | `This gym is busy right now — bookings are paused until ${formatTime(until)}.` | leak | s/scheduler.js:547 |
| 177 | `Booking and Waitlist fallback failed: ${errMsg}` | `Couldn't book a {spotNoun} or join the waitlist. Try again.` | leak | s/scheduler.js:768 |
| 178 | `Failed: ${errMsg}` | `Booking failed. Try again.` | leak | s/scheduler.js:773 |
| 179 | `eventId and startAt are required` | `Class details are missing. Refresh and try again.` | leak | s/server.js:848 |
| 180 | `eventId and preferences are required` | `Choose a class and your {spotNoun} preferences, then try again.` | leak | s/server.js:896 |
| 181 | `Auto-Book status unavailable.` | `Couldn't check Auto-Book status. Pull down to refresh.` | error | c/copy.js:1197 |
| 182 | `Failed` | `Booking failed — check details and try again` | error | c/copy.js:427 |
| 183 | `Failed: {error}` | `Booking failed. Check your connection and try again.` | error | c/copy.js:435 |
| 184 | `Failed to schedule auto-book: {error}` | `Couldn't schedule Auto-Book. Try again.` | error | c/copy.js:678 |
| 185 | `Guest booking result could not be confirmed.` | `Couldn't confirm your guest booking. Check My Bookings.` | error | s/scheduler.js:619 |
| 186 | `Automatically book at the exact millisecond a class is opened for your account, helping you secure the best spots.` | `Automatically book a class as soon as bookings open.` | marketing **J3** | c/copy.js:1228 |
| 187 | `Auto-book configuration updated!` | `Auto-Book updated.` | marketing | c/copy.js:459 |
| 188 | `Successfully scheduled auto-book for {className}!` | `Auto-Book scheduled for {className}.` | marketing | c/copy.js:677 |
| 189 | `📋 Planning: attempting slots [{slots}]` | `Trying {spotNoun}s {slots}…` | emoji | c/copy.js:422 |
| 190 | `🎯 Attempting slot {slot} ({kind})...` | `Booking {spotNoun} {slot}…` | emoji | c/copy.js:423 |
| 191 | `✅ Success! Booked slots [{slots}]` | `Booked {spotNoun}s {slots}.` | emoji | c/copy.js:424 |
| 192 | `✅ Joined waitlist` | `Joined waitlist` | emoji | c/copy.js:426 |
| 193 | `❌ Failed: ${update.message \|\| ''}` | `Booking failed. Try again.` | emoji | c/ui/autobook.js:179 |
| 194 | `No active auto-book entries yet. Tap to set one up.` | `No active Auto-Books yet. Tap to set one up.` | term | c/copy.js:1197 |
| 195 | `Slots to book:` | `{SpotNoun}s to book:` | term | c/copy.js:454 |
| 196 | `Book any slot if preferred is unavailable` | `Book any {spotNoun} if preferred is taken` | term | c/copy.js:455 |
| 197 | `Schedule Auto-Book (Any Seat)` | `Schedule Auto-Book (any {spotNoun})` | term | c/copy.js:642 |
| 198 | `Auto-Book Config` | `Auto-Book settings` | term | c/ui/timetable.js:5863 |
| 199 | `Slot ${targetSlot} is being claimed by another user — trying next.` | `{SpotNoun} ${targetSlot} is being claimed by someone else — trying the next one.` | term | s/scheduler.js:485 |
| 200 | `Slot ${targetSlot} already taken externally — trying next.` | `{SpotNoun} ${targetSlot} is already taken — trying the next one.` | term | s/scheduler.js:494 |
| 201 | `Attempting ${isPreferred ? 'preferred' : 'fallback'} slot ${targetSlot}...` | `Trying ${isPreferred ? 'preferred' : 'fallback'} {spotNoun} ${targetSlot}…` | term | s/scheduler.js:510 |
| 202 | `All slots taken. Attempting waitlist...` | `All {spotNoun}s are taken. Trying the waitlist…` | term | s/scheduler.js:744 |
| 203 | `Auto-book queue limit reached (${MAX_PENDING_AUTO_BOOKINGS_PER_GYM} pending entries). Please remove some entries before adding more.` | `Auto-Book queue is full (${MAX_PENDING_AUTO_BOOKINGS_PER_GYM} queued). Remove one before adding another.` | term | s/server.js:920 |
| 204 | `Simulated release fired — check auto-book history shortly.` | `Test release started — check Auto-Book history shortly.` | term | s/server.js:991 |
| 205 | Rule: feature name casing<br>`Auto-book paused`<br>`Auto-book resumed`<br>`New auto-book`<br>`Auto-book anyway`<br>+6 more | `Auto-Book paused`<br>`Auto-Book resumed`<br>`New Auto-Book`<br>`Auto-Book anyway`<br>+6 more | casing ×11 | c/copy.js:432, c/copy.js:433, c/copy.js:890, c/copy.js:890, c/copy.js:891, c/copy.js:892, c/copy.js:1096, c/copy.js:1215, c/ui/autobook.js:699, c/copy.js:1208, s/competing-bookings.js:113 |

## Auto-Upgrade

36 rows covering 36 findings: leak 18, error 5, marketing 2, status-word 1, term 9, casing 1.

| # | Before | After | Why | file:line |
|---|---|---|---|---|
| 206 | `Loading auto-upgrade monitors` | `Loading auto-upgrades…` | leak | c/copy.js:468 |
| 207 | `Paused: polling off for this gym` | `Paused for this gym` | leak | c/copy.js:474 |
| 208 | `Stopping upgrade monitor...` | `Stopping Auto-Upgrade…` | leak | c/copy.js:479 |
| 209 | `Upgrade monitor stopped.` | `Auto-Upgrade stopped.` | leak | c/copy.js:480 |
| 210 | `Auto-Upgrade Engine` | `Auto-Upgrade` | leak | c/copy.js:520 |
| 211 | `Enable Auto-Upgrade Polling` | `Check for better {spotNoun}s automatically` | leak | c/copy.js:528 |
| 212 | `Polling is off: existing monitors at this gym are paused (not deleted) and the options below are disabled until you turn it back on.` | `Auto-Upgrade checks are off for this gym. Existing upgrades are paused until you turn this back on.` | leak | c/copy.js:530 |
| 213 | `Polling check interval` | `Check frequency` | leak | c/copy.js:537 |
| 214 | `One-minute checks are faster but use more API calls.` | `One-minute checks are faster but may hit gym limits.` | leak | c/copy.js:538 |
| 215 | `Auto-upgrade monitor started for {count} spot(s).` | `Watching for a better {spotNoun} ({count} selected).` | leak | c/copy.js:675 |
| 216 | `Replaced by a group Auto-Upgrade monitor.` | `Replaced by a group Auto-Upgrade.` | leak | s/db.js:1848 |
| 217 | `Booking was cancelled — monitoring stopped.` | `Booking was cancelled, so Auto-Upgrade stopped.` | leak | s/db.js:1917 |
| 218 | `The gym is rate-limiting requests.` | `The gym is busy right now. Try again shortly.` | leak | s/poller.js:440 |
| 219 | `An extra spot is held: the new spot was booked but the old one (booking ${old.bookingId}, spot ${mv.from}) could not be cancelled. Please cancel it ma…` | `Extra {spotNoun} held: your new {spotNoun} is booked, but {SpotNoun} ${mv.from} could not be cancelled. Cancel it in My Bookings.` | leak | s/poller.js:466 |
| 220 | `Could not release the old spot: ${err.message}` | `Couldn't cancel your previous {spotNoun}. Check My Bookings.` | leak | s/poller.js:472 |
| 221 | `Unexpected error during the move: ${err.message}` | `Couldn't complete the {spotNoun} move. Check My Bookings and try again.` | leak | s/poller.js:525 |
| 222 | `Failed to cancel booking ${bookingId}` | `Couldn't cancel this booking. Try again.` | leak | s/poller.js:83 |
| 223 | `Each group member needs a bookingId and slotId.` | `Each person in the group needs a booking and a {spotNoun}.` | leak | s/server.js:1116 |
| 224 | `Failed to add auto-upgrade monitor` | `Couldn't turn on Auto-Upgrade. Try again.` | error | c/api.js:1454 |
| 225 | `Failed to update auto-upgrade monitor` | `Couldn't update Auto-Upgrade. Try again.` | error | c/api.js:1467 |
| 226 | `Spot swap failed.` | `Couldn't swap {spotNoun}s. Try again.` | error | s/poller.js:441 |
| 227 | `A spot was released but could not be re-booked.` | `Your {spotNoun} was released, but the new one could not be booked. Check My Bookings.` | error | s/poller.js:499 |
| 228 | `Missing preferences` | `Choose your {spotNoun} preferences and try again.` | error | s/server.js:1186 |
| 229 | `Auto-upgrade monitor started! Monitoring for a better spot.` | `Auto-Upgrade is on. Looking for a better {spotNoun}.` | marketing | c/copy.js:310 |
| 230 | `Can't set auto-upgrade because you don't have a preferred spot map for {studio}. Please configure one!` | `Set your preferred {spotNoun}s for {studio} before turning on Auto-Upgrade.` | marketing | c/copy.js:674 |
| 231 | `Monitoring Active` | `Watching for {spotNoun}s` | status-word **J8** | c/copy.js:473 |
| 232 | `Starting upgrade monitor...` | `Turning on Auto-Upgrade…` | term | c/copy.js:303 |
| 233 | `Start Monitoring` | `Start Auto-Upgrade` | term | c/copy.js:311 |
| 234 | `Disable Auto-Upgrade` | `Turn off Auto-Upgrade` | term | c/copy.js:331 |
| 235 | `Enable Auto-Upgrade` | `Turn on Auto-Upgrade` | term | c/copy.js:334 |
| 236 | `Missing required auto-upgrade fields` | `Choose your {spotNoun} preferences and try again.` | term | s/server.js:1096 |
| 237 | `Auto-upgrade monitor limit reached (${MAX_ACTIVE_AUTO_UPGRADES_PER_GYM} active monitors). Please cancel some before adding more.` | `Auto-Upgrade limit reached (${MAX_ACTIVE_AUTO_UPGRADES_PER_GYM} active). Cancel one before adding another.` | term | s/server.js:1107 |
| 238 | `These spots already have an auto-upgrade monitor.` | `These {spotNoun}s already have Auto-Upgrade enabled.` | term | s/server.js:1143 |
| 239 | `This spot is already part of a group auto-upgrade monitor.` | `This {spotNoun} is already part of a group Auto-Upgrade.` | term | s/server.js:1150 |
| 240 | `This spot already has an auto-upgrade monitor.` | `This {spotNoun} already has Auto-Upgrade enabled.` | term | s/server.js:1164 |
| 241 | `Save Changes` | `Save changes` | casing | c/copy.js:312 |

## Teams

20 rows covering 20 findings: leak 3, error 7, marketing 6, term 2, casing 2.

| # | Before | After | Why | file:line |
|---|---|---|---|---|
| 242 | `Request failed (${res.status})` | `Something went wrong loading your Team. Try again.` | leak | c/teams-api.js:35 |
| 243 | `share.gyms must be "all" or a list of gym ids` | `Choose which gyms to share, then try again.` | leak | s/team-sharing.js:58 |
| 244 | `share.${key} must be true or false` | `Invalid sharing setting. Refresh and try again.` | leak | s/team-sharing.js:64 |
| 245 | `Couldn't load your Teams.` | `Couldn't load your Teams. Pull down to refresh.` | error | c/copy.js:1014 |
| 246 | `Couldn't show this part.` | `Couldn't load join requests. Pull down to refresh.` | error | c/copy.js:1042 |
| 247 | `Couldn't get the invite link.` | `Couldn't load the invite link. Try again.` | error | c/copy.js:1068 |
| 248 | `Couldn't save that change.` | `Couldn't update sharing settings. Try again.` | error | c/copy.js:1099 |
| 249 | `Couldn't leave the Team.` | `Couldn't leave this Team. Check your connection and try again.` | error | c/copy.js:1116 |
| 250 | `That didn't work. Try again.` | `Couldn't save those details. Check your connection and try again.` | error | c/copy.js:1131 |
| 251 | `Something went wrong.` | `Couldn't complete that request. Try again.` | error | s/teams-routes.js:50 |
| 252 | `Hi! I'll help you set this up. What should we call your Team?` | `What should we call your Team?` | marketing (owner wording) | c/copy.js:1074 |
| 253 | `Great name! Now pick an emoji. It goes on my badge.` | `Pick an emoji for the Team badge.` | marketing | c/copy.js:1075 |
| 254 | `Nearly there! You're always in charge of what you share.` | `Nearly done. You control what you share.` | marketing | c/copy.js:1076 |
| 255 | `Your Team is ready!` | (unchanged) | Owner ruling: unchanged. | c/copy.js:1080 |
| 256 | `Training is more fun together!` | (unchanged) | Owner ruling: unchanged. | c/copy.js:1164 |
| 257 | `Bring your workouts out of the group chat with a Team! Teams are private groups to make training a shared habit.` | (unchanged) | Owner ruling: unchanged. | c/copy.js:1165 |
| 258 | `Share my classes` | `Share classes` | term | c/copy.js:822 |
| 259 | `Create Team` | `Create a Team` | term | c/copy.js:1006 |
| 260 | `A Team is a private group (like friends, or a group chat) that can share their workout schedule and book in together. You can choose what your team se…` | `A Team is a private group (like friends, or a group chat) that can share their workout schedule and book in together. You choose what your Team sees and what stays private.` | casing | c/copy.js:1008 |
| 261 | `Share the link with the members of your team. You'll need to approve each request.` | `Share the link with the members of your Team. You'll need to approve each request.` | casing | c/copy.js:1081 |

## Settings & gyms

71 rows covering 79 findings: leak 36, error 26, marketing 2, emoji 2, status-word 1, term 3, casing 1.

| # | Before | After | Why | file:line |
|---|---|---|---|---|
| 262 | `Import failed (${res.status})` | `Couldn't import settings. Try again.` | leak | c/api.js:1632 |
| 263 | `Failed to rotate calendar` | `Couldn't reset your calendar link. Try again.` | leak | c/api.js:1728 |
| 264 | `Failed to update profile: ${res.status}` | `Couldn't save your profile. Try again.` | leak | c/api.js:518 |
| 265 | `Gym connection changed during request` | `Your gym connection changed. Try again.` | leak | c/api.js:68 |
| 266 | `Replay Onboarding` | `Replay welcome guide` | leak | c/copy.js:1262 |
| 267 | `Choose how gym loading indicators and credits appear in the app header. By default, many logos may collapse to show a simpler view.` | `Choose how your gyms and credits appear at the top of the screen. Extra logos may group together to keep things tidy.` | leak | c/copy.js:1264 |
| 268 | `Timetable Prefetch Range` | `Timetable range` | leak ×2 | c/copy.js:1269, client/index.html:731 |
| 269 | `Number of weeks to prefetch when loading the timetable (1–8).` | `How many weeks of classes to load ahead (1–8).` | leak | c/copy.js:1270 |
| 270 | `Import or export configuration JSON compatible with the Chrome extension.` | `Import or export your settings file for the Chrome extension.` | leak | c/copy.js:1274 |
| 271 | `Export Config JSON` | `Export settings` | leak ×2 | c/copy.js:1275, client/index.html:745 |
| 272 | `Import Config JSON` | `Import settings` | leak ×2 | c/copy.js:1275, client/index.html:746 |
| 273 | `Show raw API diagnostics, class JSON and troubleshooting controls.` | `Show technical details and troubleshooting tools.` | leak | c/copy.js:1277 |
| 274 | `The saved gym session could not be renewed. Re-authenticate to resume background bookings and calendar updates.` | `Your gym login expired. Log in again to resume auto-bookings and updates.` | leak | c/copy.js:511 |
| 275 | `Gym account email not captured` | `Gym email not saved` | leak | c/copy.js:543 |
| 276 | `Re-authenticate {gym}` | `Log in to {gym} again` | leak | c/copy.js:553 |
| 277 | `Last authenticated` | `Last logged in` | leak | c/copy.js:566 |
| 278 | `Preparing config export...` | `Preparing export…` | leak | c/copy.js:576 |
| 279 | `Config exported successfully!` | `Settings exported.` | leak | c/copy.js:577 |
| 280 | `Importing configuration...` | `Importing settings…` | leak | c/copy.js:577 |
| 281 | `Config imported successfully! Reloading data...` | `Settings imported. Reloading…` | leak | c/copy.js:578 |
| 282 | `Unable to load profile data. Connect to the internet to sync. ({error})` | `Couldn't load your profile. Connect to the internet and try again.` | leak | c/copy.js:595 |
| 283 | `Unable to load studios. Connect to the internet to sync. ({error})` | `Couldn't load studios. Connect to the internet and try again.` | leak | c/copy.js:596 |
| 284 | `Import failed: Invalid JSON or format. {error}` | `Couldn't import settings — check the file and try again.` | leak | c/copy.js:601 |
| 285 | `Number of weeks to prefetch when loading the timetable (1–8).` | `Number of weeks to load in the timetable (1–8).` | leak | client/index.html:732 |
| 286 | `Import or export configuration JSON compatible with the Chrome extension.` | `Import or export your settings file (compatible with the Chrome extension).` | leak | client/index.html:743 |
| 287 | `Gym was turned off before the provider mutation` | `This gym was turned off before your change went through.` | leak | s/gym-mutation-gate.js:14 |
| 288 | `Booking ${bookingId} not found — cannot determine event for rebooking.` | `Couldn't find that booking. Refresh My Bookings and try again.` | leak | s/p/codexfit.js:1190 |
| 289 | `Failed to update bookmark (HTTP ${res.status})` | `Couldn't update bookmark. Try again.` | leak | s/p/codexfit.js:1319 |
| 290 | `Failed to update profile (HTTP ${res.status})` | `Couldn't update your profile. Try again.` | leak | s/p/codexfit.js:1350 |
| 291 | `login failed with status ${res.status}` | `Couldn't log in to your gym. Try again.` | leak | s/p/codexfit.js:249 |
| 292 | `profile fetch failed: ${res.status}`<br>`getProfile failed: ${res.status}` | `Couldn't load your gym profile. Try again.` | leak ×2 | s/p/codexfit.js:325, s/p/marianatek.js:442 |
| 293 | `heartbeat failed: ${res.status}` | `Couldn't check your gym connection. Try again.` | leak | s/p/codexfit.js:695 |
| 294 | `MarianaTek login step 1 (authorize) failed: expected a redirect, got ${res.status}` | `Couldn't connect to your gym login. Try again.` | leak | s/p/marianatek.js:283 |
| 295 | `MarianaTek login step 2 (login page) failed: ${res.status}` | `Couldn't load your gym login page. Try again.` | leak | s/p/marianatek.js:294 |
| 296 | `MarianaTek token exchange failed: ${errData.error \|\| tokenRes.status}` | `Couldn't finish logging in to your gym. Try again.` | leak | s/p/marianatek.js:363 |
| 297 | `Gym refresh unavailable (${res.status})` | `Couldn't reconnect to your gym. Try again.` | leak | s/p/marianatek.js:421 |
| 298 | `Failed to load profile` | `Couldn't load your profile. Try again.` | error | c/api.js:1283 |
| 299 | `Failed to load settings` | `Couldn't load your settings. Try again.` | error | c/api.js:1500 |
| 300 | `Failed to save settings` | `Couldn't save your settings. Try again.` | error | c/api.js:1529 |
| 301 | `Failed to load studio preferences` | `Couldn't load studio preferences. Try again.` | error | c/api.js:1549 |
| 302 | `Failed to update studio preferences` | `Couldn't save studio preferences. Try again.` | error | c/api.js:1606 |
| 303 | `Failed to load calendar status`<br>`Couldn't load calendar settings ({error})` | `Couldn't load calendar settings. Try again.` | error ×2 | c/api.js:1705, c/copy.js:377 |
| 304 | `Failed to enable calendar` | `Couldn't turn on calendar feed. Try again.` | error | c/api.js:1716 |
| 305 | `Failed to disable calendar` | `Couldn't turn off calendar feed. Try again.` | error | c/api.js:1722 |
| 306 | `Failed to refresh calendar` | `Couldn't refresh calendar feed. Try again.` | error | c/api.js:1734 |
| 307 | `Gym needs login` | `Log in to this gym again.` | error | c/api.js:38 |
| 308 | `Failed to load gyms`<br>`Could not load gyms` | `Couldn't load gyms. Try again.` | error ×2 | c/api.js:543, c/copy.js:188 |
| 309 | `Failed to load your gyms` | `Couldn't load your gyms. Try again.` | error | c/api.js:559 |
| 310 | `Could not link that gym` | `Couldn't connect that gym. Check your login and try again.` | error | c/api.js:603 |
| 311 | `Could not change gym availability` | `Couldn't update gym status. Try again.` | error | c/api.js:623 |
| 312 | `Could not forget gym login` | `Couldn't remove gym login. Try again.` | error | c/api.js:636 |
| 313 | `Could not unlink that gym` | `Couldn't disconnect that gym. Try again.` | error | c/api.js:645 |
| 314 | `Saved but verification failed: {error}` | `Saved, but couldn't verify. Refresh to check.` | error | c/copy.js:565 |
| 315 | `Save failed: {error}` | `Couldn't save changes. Try again.` | error | c/copy.js:566 |
| 316 | `Couldn't load your gyms ({error})` | `Couldn't load your gyms. Pull down to try again.` | error | c/copy.js:590 |
| 317 | `Couldn't save {gym} settings: {error}` | `Couldn't save {gym} settings. Try again.` | error | c/copy.js:591 |
| 318 | `Couldn't unlink gym: {error}` | `Couldn't unlink gym. Try again.` | error | c/copy.js:592 |
| 319 | `Couldn't load gym settings ({error})` | `Couldn't load gym settings. Try again.` | error | c/copy.js:592 |
| 320 | `Export failed: {error}` | `Couldn't export settings. Try again.` | error | c/copy.js:601 |
| 321 | `Delete failed: {error}` | `Couldn't delete your data. Try again.` | error | c/copy.js:601 |
| 322 | `Failed to cancel current booking before rebooking target spot.` | `Couldn't cancel your current {spotNoun}. Refresh My Bookings and try again.` | error | s/p/codexfit.js:1196 |
| 323 | `Error generating calendar.` | `Couldn't create your calendar feed. Try again.` | error | s/server.js:1283 |
| 324 | `Save your favourite seat positions per studio. Set this up for each studio to power Quick-Book, Auto-Book, and Auto-Upgrade.` | `Save your favourite {spotNoun}s for each studio. Quick-Book, Auto-Book and Auto-Upgrade all use these.` | marketing | c/copy.js:1231 |
| 325 | `Gym connected successfully!` | `Gym connected.` | marketing | c/copy.js:261 |
| 326 | `📝 Change Log` | `Change log` | emoji | c/copy.js:615 |
| 327 | `💾 Save Changes` | `Save changes` | emoji | c/copy.js:615 |
| 328 | `Profile saved and verified` | `Profile saved` | status-word **J4** | c/copy.js:565 |
| 329 | `Connect Gym` | `Connect a gym` | term | c/copy.js:172 |
| 330 | `Manage the seat preferences used by booking and Auto-Upgrade at this gym.` | `Manage your preferred {spotNoun}s for booking and Auto-Upgrade at this gym.` | term | c/copy.js:521 |
| 331 | `Hide the gym everywhere in the app, and disables Auto-Book, Auto Upgrade, calendar and notifications. Your bookings and waitlists aren't changed.` | `Hides this gym across the app and turns off Auto-Book, Auto-Upgrade, calendar and notifications. Your bookings and waitlists won't change.` | term | c/ui/gym-settings-section.js:152 |
| 332 | Rule: Title Case → sentence case<br>`Welcome Tour`<br>`App Behaviour`<br>`Enable Debug Mode` | `Welcome tour`<br>`App behaviour`<br>`Enable debug mode` | casing ×3 | c/copy.js:1262, c/copy.js:1267, c/copy.js:1278 |

## Credits

20 rows covering 27 findings: leak 5, error 8, marketing 1, emoji 1, term 2, casing 3.

| # | Before | After | Why | file:line |
|---|---|---|---|---|
| 333 | `Failed to load bundles: ${res.status}`<br>`Failed to load bundles (HTTP ${res.status})` | `Couldn't load credit bundles. Try again.` | leak ×2 | c/api.js:447, s/p/codexfit.js:1219 |
| 334 | `Purchasing bundles works but is not well-tested. This app sends the order directly to {gymName} using your saved cards, so it never sees your payment …` | `Buying bundles is new and not fully tested. Your order goes straight to {gymName} using your saved cards, so {appName} never sees your payment details. 3-D Secure isn’t supported, so some payments may fail.` | leak **J2** | c/copy.js:388 |
| 335 | `getClassPaymentOptions failed: ${res.status}` | `Couldn't check payment options. Try again.` | leak | s/p/marianatek.js:1050 |
| 336 | `getCredits failed: ${res.status}` | `Couldn't load your credits. Try again.` | leak | s/p/marianatek.js:469 |
| 337 | `instance and paymentMethodId are required` | `Select a gym and payment method, then try again.` | leak | s/routes-normalized.js:1155 |
| 338 | `Failed to start checkout` | `Couldn't start checkout. Try again.` | error | c/api.js:1755 |
| 339 | `Checkout failed` | `Payment could not be completed. Check your card details and try again.` | error | c/api.js:1770 |
| 340 | `The payment was declined.` | `Card declined. Check your card at {gym} or try another.` | error | c/copy.js:406 |
| 341 | `Couldn't load payment options: {error}` | `Couldn't load payment options. Try again.` | error | c/copy.js:406 |
| 342 | `Checkout failed` | `Checkout did not go through. Check your payment details and try again.` | error | s/p/codexfit-cart.js:126 |
| 343 | `Checkout was accepted but no order ID was returned` | `Payment went through, but the order isn't confirmed. Check your email or credits.` | error | s/routes-normalized.js:1164 |
| 344 | `The card was declined.` | `Your card was declined. Check your details or try another card.` | error | s/routes-normalized.js:1181 |
| 345 | `Payment requires authentication.` | `Complete your bank's verification check and try again.` | error | s/routes-normalized.js:1190 |
| 346 | `Credits purchased!` | `Credits added.` | marketing | c/copy.js:415 |
| 347 | `⚠ Insufficient Credits` | `Not enough credits` | emoji | c/copy.js:471 |
| 348 | `All Workouts` | `All classes` | term **J6** | c/copy.js:390 |
| 349 | `Insufficient Credits` | `Not enough credits` | term | c/copy.js:446 |
| 350 | Rule: Title Case → sentence case<br>`All Studios`<br>`Select Studios`<br>`Finish on Website`<br>`Favourite Bundles`<br>+3 more | `All studios`<br>`Select studios`<br>`Finish on website`<br>`Favourite bundles`<br>+3 more | casing ×7 | c/copy.js:389, c/copy.js:389, c/copy.js:395, c/copy.js:412, c/copy.js:413, c/copy.js:414, c/copy.js:1203 |
| 351 | `Loading bundles...` | `Loading bundles…` | casing | c/copy.js:399 |
| 352 | `Pin to favorites` | `Pin to favourites` | casing | c/copy.js:419 |

## Notifications (push)

25 rows covering 30 findings: leak 7, error 4, marketing 3, emoji 3, restates-button 4, term 3, casing 1.

| # | Before | After | Why | file:line |
|---|---|---|---|---|
| 353 | `Push Subscription Status` | `Push notifications` | leak ×2 (owner wording) | c/copy.js:1283, client/index.html:791 |
| 354 | `Push notification permission denied by user.` | `Notifications are blocked. Allow them in your device settings.` | leak | c/copy.js:249 |
| 355 | `Enable Push` | `Turn on notifications` | leak | client/index.html:794 |
| 356 | `${gymName} is rate-limiting requests right now, so I've paused Auto-Book for this gym and will resume automatically once it clears.` | `${gymName} is busy right now, so Auto-Book is paused and will resume automatically.` | leak | s/notifications.js:212 |
| 357 | `Your ${appName} server is ready to notify you!` | `Notifications are ready on this device.` | leak | s/notifications.js:365 |
| 358 | `Unknown notification type:` | `Couldn't display this notification.` | leak | s/notifications.js:377 |
| 359 | `Subscription object required`<br>`Subscription endpoint required` | `Couldn't enable notifications on this device. Try again.` | leak ×2 | s/server.js:713, s/server.js:716 |
| 360 | `Failed to send test notification` | `Couldn't send test notification. Check permissions and try again.` | error | c/api.js:1674 |
| 361 | `Failed to save notification settings: {error}` | `Couldn't save notification settings. Try again.` | error | c/copy.js:599 |
| 362 | `Test failed: {error}` | `Test notification failed. Try again.` | error | c/copy.js:600 |
| 363 | `Error saving settings: {error}` | `Couldn't save settings. Try again.` | error | c/copy.js:600 |
| 364 | `Receive instant alerts on your device when you\'re Auto-Booked or Auto-Upgraded.` | `Get notifications when Auto-Book or Auto-Upgrade books a {spotNoun} for you.` | marketing | c/copy.js:1232 |
| 365 | `Push notifications are enabled on this device!` | `Notifications are on for this device.` | marketing | c/copy.js:252 |
| 366 | `Auto-Upgrade is enabled for ${dt} ${grp}${who}, but I need a spare credit to make the booking. Buy more credits.` | `Auto-Upgrade is on for ${dt} ${grp}${who}, but you need a spare credit. Top up credits.` | marketing | s/notifications.js:186 |
| 367 | `🔔 Test Notifications` | `Test notifications` | emoji ×2 | c/copy.js:1286, client/index.html:799 |
| 368 | `Push notifications enabled successfully! 🔔` | `Notifications turned on.` | emoji | c/copy.js:257 |
| 369 | `⚠️ You have 3 classes set to Auto-Book, but you don\'t have enough credits.` | `You have 3 classes set to Auto-Book, but not enough credits.` | emoji | s/notifications.js:352 |
| 370 | `Click button to enable notifications on this device.` | `(Remove; the button label already says this)` | restates-button | c/copy.js:1284 |
| 371 | `Add this app to your Home Screen to enable push notifications on iOS. Tap the Share button, then "Add to Home Screen".` | `To get notifications on iOS, tap Share, then Add to Home Screen.` | restates-button | c/copy.js:245 |
| 372 | `Click to enable Web Push alerts on auto-bookings and upgrades.` | `Get notifications when Auto-Book or Auto-Upgrade books a {spotNoun} for you.` | restates-button | c/copy.js:255 |
| 373 | `Click button to enable notifications on this device.` | `(Remove; button label is clear)` | restates-button | client/index.html:792 |
| 374 | `Requires Install` | `Install app first` | term | c/copy.js:244 |
| 375 | `Disable Push` | `Turn off notifications` | term | c/copy.js:251 |
| 376 | `Enable Push` | `Turn on notifications` | term | c/copy.js:253 |
| 377 | Rule: Title Case → sentence case<br>`Notification Preferences`<br>`Customise Notifications` | `Notification preferences`<br>`Customise notifications` | casing ×3 | c/copy.js:1219, c/copy.js:1285, client/index.html:796 |

## Emails

0 rows. No strings from this surface were in the audited extraction (see the last section).

## Errors & toasts (shared)

23 rows covering 24 findings: leak 10, error 11, marketing 2.

| # | Before | After | Why | file:line |
|---|---|---|---|---|
| 378 | `HTTP ${res.status}` | `Couldn't load data. Try again.` | leak | c/cache.js:278 |
| 379 | `Cache account changed during request` | `Your account changed mid-request. Try again.` | leak | c/cache.js:335 |
| 380 | `IndexedDB not available` | `Offline storage isn’t available in this browser. Try another browser.` | leak | c/cache.js:76 |
| 381 | `Error opening tab: {error}` | `Couldn't open this tab. Try again.` | leak | c/copy.js:1210 |
| 382 | `No cached data available` | `Nothing saved offline yet.` | leak | c/copy.js:326 |
| 383 | `{gymName}: the gym is rate-limiting requests, retrying shortly` | `{gymName} is busy — trying again shortly.` | leak | c/copy.js:801 |
| 384 | `Offline: ${reason}` | `You're offline. Check your connection.` | leak | c/main.js:1279 |
| 385 | `HTTP ${res.status}` | `The gym did not respond. Try again.` | leak ×2 | s/p/codexfit.js:891, s/p/marianatek.js:1186 |
| 386 | `getMemberships failed: ${res.status}` | `Couldn't load your memberships. Try again.` | leak | s/p/marianatek.js:485 |
| 387 | `Too many open stream tickets, try again shortly.` | `Too many active connections. Try again shortly.` | leak | s/server.js:688 |
| 388 | `Could not open live status` | `Couldn't load live status. Try again.` | error | c/api.js:668 |
| 389 | `Request failed` | `Couldn't complete that request. Try again.` | error | c/api.js:91 |
| 390 | `Couldn't load this.` | `Couldn't load this section. Pull down to refresh.` | error | c/copy.js:1178 |
| 391 | `This feature is unavailable right now. Please try again later.` | `This isn't available right now. Try again in a few minutes.` | error | c/copy.js:1311 |
| 392 | `The check did not pass. Please try again.` | `Verification failed. Refresh and try again.` | error | c/copy.js:1312 |
| 393 | `{action} failed` | `{action} did not work. Try again.` | error | c/copy.js:220 |
| 394 | `Failed to check cancel penalty` | `Couldn't check the cancellation fee. Try again.` | error | c/copy.js:220 |
| 395 | `Could not open the share sheet.` | `Couldn't open sharing. Copy to clipboard instead.` | error | c/copy.js:826 |
| 396 | `Request failed.` | `Couldn't load this feature. Try again.` | error | c/ui/member-features.js:13 |
| 397 | `Too many requests.` | `Too many requests. Try again shortly.` | error | s/server.js:186 |
| 398 | `This feature is unavailable right now.` | `This feature is unavailable right now. Try again later.` | error | s/server.js:667 |
| 399 | `You're offline!` | `You're offline` | marketing | c/copy.js:794 |
| 400 | `You're offline! Last updated {time}.` | `Offline — last updated {time}.` | marketing | c/copy.js:795 |

## Other

9 rows covering 11 findings: leak 8, error 1.

| # | Before | After | Why | file:line |
|---|---|---|---|---|
| 401 | `Progressive Web App for auto-booking and monitoring your gym classes.` | `App for auto-booking and tracking your gym classes.` | leak | c/copy.js:229 |
| 402 | `Could not reach the server. Check your connection and try again.` | `Couldn't connect. Check your internet connection and try again.` | leak | c/ui/feedback.js:175 |
| 403 | `userId and gymId are required.` | `Select both a user and a gym.` | leak | s/admin.js:380 |
| 404 | `Admin access is not configured (ADMIN_PASSWORD not set).` | `Admin login isn't set up.` | leak | s/admin.js:40 |
| 405 | `GitHub ${res.status}` | `Couldn't send feedback. Try again.` | leak | s/feedback.js:164 |
| 406 | `GitHub response had no issue number`<br>`GitHub request failed`<br>`feedback GitHub issue not created` | `Couldn't submit your feedback. Try again.` | leak ×3 | s/feedback.js:166, s/feedback.js:169, s/feedback.js:204 |
| 407 | `GitHub timeout` | `Feedback timed out. Try again.` | leak | s/feedback.js:169 |
| 408 | `Photo upstream throttled or unavailable.` | `Instructor photo is temporarily unavailable. Try again shortly.` | leak | s/instructor-photo.js:78 |
| 409 | `Too many requests.` | `Too many requests. Try again shortly.` | error | s/landing-events.js:135 |

## Not rewritten

17 strings have no proposed rewrite. 04's draft for each is shown for reference only. Owner outcome per row: the Debug Mode list (konami and edit-mode strings, `Handle:`, `Plan:`) is approved; "Metafields" and Profile explorer stay user-facing and unchanged; the rest still need product knowledge.

| Before | 04's draft | Why no rewrite | file:line |
|---|---|---|---|
| `Enter konami code again to exit` | `Exit edit mode` | Approved: developer tool, moves behind Debug Mode (D11), no rewrite. | c/copy.js:614 |
| `🔓 Edit Mode Enabled — modify fields and click Save Changes` | `Edit mode on. Update details and tap Save changes.` | Approved: developer tool, moves behind Debug Mode (D11), no rewrite. | c/copy.js:614 |
| `Metafields & Preferences` | `Extra details & preferences` | Owner ruling: "metafields" stays user-facing, unchanged. | c/copy.js:616 |
| `Handle: {handle}` | `Account ref: {handle}` | Approved: developer field, moves behind Debug Mode (D11), no rewrite. | c/copy.js:613 |
| `Plan: {handle}` | `Plan ref: {handle}` | Approved: developer tool, moves behind Debug Mode (D11), no rewrite. | c/copy.js:614 |
| `View the profile, membership and booking metadata returned by this gym.` | `View your profile, membership and booking details from this gym.` | Owner ruling: Profile explorer is a member feature (not yet working across all gym adapters); name stays, unchanged. | c/copy.js:524 |
| `Profile Explorer` | `Gym profile` | Owner ruling: Profile explorer is a member feature (not yet working across all gym adapters); name stays, unchanged. | c/copy.js:523 |
| `Open Profile Explorer` | `View gym profile` | Owner ruling: Profile explorer is a member feature (not yet working across all gym adapters); name stays, unchanged. | c/copy.js:525 |
| `{gymName} Profile Explorer` | `{gymName} profile` | Owner ruling: Profile explorer is a member feature (not yet working across all gym adapters); name stays, unchanged. | c/copy.js:612 |
| `Intro/welcome offers, partner, event, promotional, free/test and expired bundles` | `Intro offers, partner, event, promo and expired bundles` | List of bundle categories depends on what the gyms actually return; 04's shortening may drop a real category. | c/copy.js:1254 |
| `Metafields & Preferences` | `Gym preferences` | Owner ruling: "metafields" stays user-facing, unchanged. | c/ui/settings.js:157 |
| `✔ Rtn Customer` | `Returning customers` | What "Rtn Customer" and "Rpt Purchase" filter on is gym bundle data; 04 guessed the expansion. | c/copy.js:390 |
| `✔ Rpt Purchase` | `Repeat purchases` | What "Rtn Customer" and "Rpt Purchase" filter on is gym bundle data; 04 guessed the expansion. | c/copy.js:390 |
| `Seat {label}` | `{SpotNoun} {label}` | Unknown whether the gym's `{label}` already contains the noun ("Bike 14"); if so `{spotNoun} {label}` would read "Bike Bike 14". | c/copy.js:713 |
| `Spot {label} (Your current seat)` | `{SpotNoun} {label} (your current {spotNoun})` | Same `{label}` question as above. | c/copy.js:912 |
| `Spot {label} — preference #{priority} (your current seat)` | `{SpotNoun} {label} — preference #{priority} (your current {spotNoun})` | Same `{label}` question as above. | c/copy.js:914 |
| `(auto-book, TBC)` | `(Auto-Book, TBC)` | "TBC" is not explained anywhere; need to know what it stands for before rewording. | c/ui/share-bookings.js:107 |

### Not covered by the audit extraction

- **Emails:** 04's extraction held no strings from `server/email.js` or the email templates, so there is no Emails table. A separate pass over that module is needed before the emails are approved. The confirm-your-email and change-email pages (`copy.js:1297` to `1315`) are in Login & account.
- **Landing page** copy is out of scope here (DESIGN.proposed.md keeps slogans there).
- **Error mapper:** the error and leak rows only change what members see once the client maps error codes to this copy; until then the raw `message` still reaches the screen.
