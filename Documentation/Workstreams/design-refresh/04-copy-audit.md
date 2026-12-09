# 04 Copy audit

Scope: 2,894 UI strings extracted to a scratchpad TSV (file:line, kind, text). First pass by Gemini (flash-high, 6 chunks of 500 rows). Every hit below was matched against its source line (all 495 found at the stated file:line; text matched). Rewrites are proposals, lightly edited by hand (Gemini's "Sign in" swapped to "Log in", the "Cart" to "Basket" suggestion dropped). Not every hit was judged for semantic correctness one by one: treat rewrites as drafts for the design pass.

Caveats: most copy lives in `client/src/copy.js`, so line numbers there are dense. Where a string is a thrown `Error` message in `client/src/api.js` or `server/*`, it only matters if it reaches the screen. 123 UI call sites read `e.message`/`err.message`, so assume it does. Hits that are a symptom of one pattern (for example every `Failed to X: ${res.status}` in api.js) are listed individually but fixed once: make the client map error codes to friendly copy and never show `message` raw.

## Counts per category

| Category | Hits |
|---|---|
| 1. Context leakage | 183 |
| 2. Performative marketing copy | 33 |
| 3. Hints that restate their button | 8 |
| 4. Emoji decoration | 25 |
| 5. Fake telemetry / status words / uppercase eyebrows | 11 |
| 6. Inconsistency | 118 |
| 7. Unclear or unhelpful errors | 117 |
| Total (a string can appear in one category only here) | 495 |

Corpus signals (grep over all 2,894 strings): 71 contain "!"; 44 contain "please"; 41 contain "try again"; 49 contain "failed to"; 27 use three dots "..." vs 36 the ellipsis character; "Could not" 52 vs "Couldn't" 19; Auto-Book 52 / Auto-book 9 / auto-book 16 / AutoBook 4; Log in 17 / Sign in 6 / Login 4.

## Proposed voice and tone rules

1. Say what happened, then what to do next. "Couldn't save changes. Try again." beats "Save failed: {error}".
2. Plain, short sentences. One idea per sentence, no stacked slogans.
3. No exclamation marks, except genuine one-off celebration. Confirmations are statements: "Booking cancelled." not "Booking cancelled successfully!".
4. No persona. The app never says "I" or "my badge" and is not a concierge. It speaks as Dibs, in second person ("your bookings").
5. No emoji in headings, buttons, toasts, push or email. Icons come from the design system.
6. Never show internals: no HTTP codes, field names, "cache", "polling", "monitor", "engine", "API", "metafields", `{error}` interpolations. Log them, show a human cause.
7. Sentence case everywhere, including buttons and headings. Feature names (Auto-Book, Auto-Upgrade, Quick-Book, Team) are proper nouns and keep capitals.
8. Say it once. A hint must add information the button label does not ("Cancel 2 hours or more before class to avoid a fee"), never restate it. Disabled buttons keep their label; the reason sits beside them.
9. State, not telemetry. Status words describe a real, current state ("Watching for spots", "Paused for this gym"), never decorate a static one (LIVE, ACTIVE, VERIFIED).
10. British English: cancelled, favourite, colour, centre, organise. Ellipsis character, not three dots.

Best existing strings (the tone to copy): "Your account is ready. Add a gym login to start booking." / "No spots chosen yet" / "No favourites yet" / "Booking cancelled." / "Booking opens: {date}" / "Saved spot map for {studio}" / "Your account is separate from your gym logins..." (the clearest explainer in the app).

## Terminology glossary

| Canonical term | Variants found (count where measured) |
|---|---|
| Auto-Book (feature) / auto-book (verb in prose: "Auto-Book will try...") | Auto-Book 52, Auto-book 9, auto-book 16, AutoBook 4, auto booking, Autobook |
| Auto-Upgrade | Auto-Upgrade 41, auto-upgrade 15, Auto-upgrade 9, AutoUpgrade 6, "Auto Upgrade", "upgrade monitor", "Auto-Upgrade Engine", "Polling" |
| Quick-Book | Quick-Book 14, Quick Book 3, Quick book 2, quick book, quick-book |
| spot (the place you ride/lie in a studio) | spot 187, slot 38, seat 13, bike 3, "place" |
| spot map | spot map 25, floor map 7, floor plan 3, seat map 1, "studio layout", "slot layout", "floor map layout" |
| Log in / Log out (verb), gym login (noun, two words "gym login") | Log in 17, Sign in 6, Login 4 (as noun and button), log out 4, "Re-authenticate", "Last authenticated" |
| waitlist | waitlist 49, waiting list 2, WL, "wait list" |
| class (what you book) | class 268, session 19, workout 23, "workout types" |
| studio vs gym | gym 290 vs studio 83; studio is the room/location, gym is the brand. Mixed in single sentences ("All Studios" next to "Connect Gym") |
| Notifications | "Push", "Web Push alerts", "Push Subscription Status", "alerts" |
| Confirm (email) | Verified/Unverified, "verification email", "verify" vs "confirmed" 12 |
| credits | "Insufficient Credits", "Cart", "bundles", "packs" |
| Could not / Couldn't | Could not 52, Couldn't 19; pick Couldn't |

## Findings

Format: file:line | current | proposed rewrite.

### 1. Context leakage (183)

- client/src/copy.js:383 | Purchasing bundles works but is not well-tested. This app sends the order directly to {gymName} using your saved cards, so it never sees your payment … | Card orders go straight to {gymName} using your saved cards—Dibs never sees your details. 3-D Secure isn’t supported yet, so some payments may fail.
- client/src/cache.js:76 | IndexedDB not available | Offline storage isn’t available in this browser. Try another browser.
- client/src/cache.js:278 | HTTP ${res.status} | Could not load data. Try again.
- client/src/cache.js:335 | Cache account changed during request | Your account changed mid-request. Try again.
- client/src/api.js:68 | Gym connection changed during request | Your gym connection changed. Try again.
- client/src/copy.js:321 | No cached data available | Nothing saved offline yet.
- client/src/api.js:817 | Failed to load timetable metadata | Could not load timetable details. Try again.
- client/src/api.js:1715 | Failed to rotate calendar | Could not reset your calendar link. Try again.
- client/src/api.js:422 | Not authenticated | Your session has expired. Log in again.
- client/src/api.js:447 | Failed to load bundles: ${res.status} | Could not load credit bundles. Try again.
- client/src/api.js:463 | Failed to update bookmark: ${res.status} | Could not save bookmark. Try again.
- client/src/api.js:486 | Failed to load favourites: ${res.status} | Could not load favourites. Try again.
- client/src/api.js:502 | Failed to update favourite: ${res.status} | Could not update favourite. Try again.
- client/src/api.js:518 | Failed to update profile: ${res.status} | Could not save your profile. Try again.
- client/src/api.js:989 | Booking failed (${res.status}). | Could not complete your booking. Try again.
- client/src/api.js:1395 | Could not schedule auto-book (${res.status}) | Could not schedule Auto-Book. Try again.
- client/src/api.js:1415 | Could not update auto-book (${res.status}) | Could not update Auto-Book. Try again.
- client/src/api.js:1619 | Import failed (${res.status}) | Could not import settings. Try again.
- client/src/api.js:1372 | Overlap check failed | Could not check for clashing classes. Try again.
- client/src/api.js:1582 | Failed to load spot map usage | Could not check your spot map. Try again.
- client/src/copy.js:225 | Progressive Web App for auto-booking and monitoring your gym classes. | App for auto-booking and tracking your gym classes.
- client/src/copy.js:244 | Push notification permission denied by user. | Notifications are blocked. Allow them in your device settings.
- client/src/copy.js:324 | Fetching studio floor map... | Loading studio floor map…
- client/src/copy.js:313 | Error: {error} | Something went wrong. Try again.
- client/src/copy.js:313 | Error loading layout: {error} | Could not load the studio map. Try again.
- client/src/copy.js:314 | Error loading spot layout: {error} | Could not load the studio map. Try again.
- client/src/copy.js:609 | Enter konami code again to exit | Exit edit mode
- client/src/copy.js:609 | 🔓 Edit Mode Enabled — modify fields and click Save Changes | Edit mode on. Update details and tap Save changes.
- client/src/copy.js:611 | Metafields & Preferences | Extra details & preferences
- client/src/copy.js:608 | Handle: {handle} | Account ref: {handle}
- client/src/copy.js:609 | Plan: {handle} | Plan ref: {handle}
- client/src/copy.js:533 | One-minute checks are faster but use more API calls. | One-minute checks are faster but may hit gym limits.
- client/src/copy.js:795 | {gymName}: the gym is rate-limiting requests, retrying shortly | {gymName} is busy — trying again shortly.
- client/src/copy.js:652 | No cached timetable available | No timetable saved offline
- client/src/copy.js:596 | Import failed: Invalid JSON or format. {error} | Couldn't import settings — check the file and try again.
- client/src/copy.js:641 | Failed to load filters metadata. | Couldn't load filters. Pull down to try again.
- client/src/copy.js:664 | Error generating bookmark ID. | Couldn't save bookmark. Try again.
- client/src/copy.js:519 | View the profile, membership and booking metadata returned by this gym. | View your profile, membership and booking details from this gym.
- client/src/copy.js:518 | Profile Explorer | Gym profile
- client/src/copy.js:520 | Open Profile Explorer | View gym profile
- client/src/copy.js:607 | {gymName} Profile Explorer | {gymName} profile
- client/src/copy.js:571 | Preparing config export... | Preparing export…
- client/src/copy.js:572 | Config exported successfully! | Settings exported.
- client/src/copy.js:572 | Importing configuration... | Importing settings…
- client/src/copy.js:573 | Config imported successfully! Reloading data... | Settings imported. Reloading…
- client/src/copy.js:538 | Gym account email not captured | Gym email not saved
- client/src/copy.js:506 | The saved gym session could not be renewed. Re-authenticate to resume background bookings and calendar updates. | Your gym login expired. Log in again to resume auto-bookings and updates.
- client/src/copy.js:548 | Re-authenticate {gym} | Log in to {gym} again
- client/src/copy.js:561 | Last authenticated | Last logged in
- client/src/copy.js:515 | Auto-Upgrade Engine | Auto-Upgrade
- client/src/copy.js:523 | Enable Auto-Upgrade Polling | Check for better spots automatically
- client/src/copy.js:525 | Polling is off: existing monitors at this gym are paused (not deleted) and the options below are disabled until you turn it back on. | Auto-Upgrade checks are off for this gym. Existing upgrades are paused until you turn this back on.
- client/src/copy.js:532 | Polling check interval | Check frequency
- client/src/copy.js:469 | Paused: polling off for this gym | Paused for this gym
- client/src/copy.js:463 | Loading auto-upgrade monitors | Loading auto-upgrades…
- client/src/copy.js:474 | Stopping upgrade monitor... | Stopping auto-upgrade…
- client/src/copy.js:475 | Upgrade monitor stopped. | Auto-upgrade stopped.
- client/src/copy.js:670 | Auto-upgrade monitor started for {count} spot(s). | Watching for a better spot ({count} selected).
- client/src/copy.js:437 | Simulated release fired — all pending bookings executing now. Check history shortly. | Test release started — running queued bookings now.
- client/src/copy.js:455 | No execution history yet. | No booking history yet.
- client/src/copy.js:419 | Firing… | Booking…
- client/src/copy.js:679 | ⚠ Currently occupied — will be targeted when booking fires. | Currently taken — Auto-Book will try for it when booking opens.
- client/src/copy.js:590 | Unable to load profile data. Connect to the internet to sync. ({error}) | Couldn't load your profile. Connect to the internet and try again.
- client/src/copy.js:591 | Unable to load studios. Connect to the internet to sync. ({error}) | Couldn't load studios. Connect to the internet and try again.
- client/src/copy.js:592 | Unable to load floor plan. Connect to the internet to sync. ({error}) | Couldn't load spot map. Connect to the internet and try again.
- client/src/copy.js:993 | Failed to load slot layout. | Couldn't load the spot map. Refresh and try again.
- client/src/copy.js:1181 | Class-local times | Studio local times
- client/src/teams-api.js:25 | Request failed (${res.status}) | Something went wrong loading your team. Please try again.
- client/src/copy.js:1200 | Error opening tab: {error} | Could not open this tab. Please try again.
- client/src/main.js:1238 | Offline: ${reason} | You're offline. Check your connection.
- client/src/copy.js:1267 | Show raw API diagnostics, class JSON and troubleshooting controls. | Show technical details and troubleshooting tools.
- client/src/copy.js:1264 | Import or export configuration JSON compatible with the Chrome extension. | Import or export your settings file for the Chrome extension.
- client/src/copy.js:1265 | Export Config JSON | Export settings
- client/src/copy.js:1265 | Import Config JSON | Import settings
- client/src/copy.js:1217 | Gym sessions and any login details you choose to save are encrypted at rest and decrypted on our server when needed for syncing and booking. Your {app… | Any gym logins you save are stored securely and only used to sync and book your classes. Deleting your account removes all your data.
- client/src/copy.js:1216 | Your {appName} account is separate from your gym logins. Gym sessions and any login details you choose to save are encrypted at rest and decrypted on … | Your {appName} account is separate from your gym logins. Any gym details you save are stored securely and only used to sync and book classes. Delete y…
- client/src/copy.js:1225 | {appName} stores your gym passwords and sessions encrypted at rest, and decrypts them on our server when needed for syncing and booking. Your account … | {appName} stores your gym logins securely and only uses them to sync and book classes. Delete your account and data from Account settings.
- client/src/copy.js:1259 | Timetable Prefetch Range | Timetable range
- client/src/copy.js:1260 | Number of weeks to prefetch when loading the timetable (1–8). | How many weeks of classes to load ahead (1–8).
- client/src/copy.js:1325 | Clear local session tokens and log out of {appName}. | Log out of {appName} on this device.
- client/src/copy.js:1328 | Permanently delete this account, encrypted credentials, queues, preferences and push subscriptions. This cannot be undone. | Permanently delete your account, saved gym logins, queues, preferences and notification settings. This cannot be undone.
- client/src/copy.js:1244 | Intro/welcome offers, partner, event, promotional, free/test and expired bundles | Intro offers, partner, event, promo and expired bundles
- client/src/copy.js:1254 | Choose how gym loading indicators and credits appear in the app header. By default, many logos may collapse to show a simpler view. | Choose how your gyms and credits appear at the top of the screen. Extra logos may group together to keep things tidy.
- client/src/copy.js:1273 | Push Subscription Status | Device notifications
- client/src/copy.js:1252 | Replay Onboarding | Replay welcome guide
- client/src/copy.js:1232 | Fetching timetable classes... | Loading classes…
- client/src/ui/feedback.js:175 | Could not reach the server. Check your connection and try again. | Could not connect. Check your internet connection and try again.
- server/feedback.js:164 | GitHub ${res.status} | Couldn't send feedback. Please try again.
- client/src/ui/timetable.js:5198 | Your class was booked, but preferred spots were not saved: ${mapError.message} | Your class is booked, but your preferred spots didn't save. Edit them in your bookings.
- server/favourites.js:63 | A favourite needs studioId, dayOfWeek and startTime. | Choose a studio, day and time to save a favourite.
- server/favourites.js:65 | studioId is required. | Choose a studio.
- server/favourites.js:67 | dayOfWeek must be 0 (Sunday) to 6. | Choose a valid day of the week.
- server/favourites.js:71 | startTime must be HHmm. | Enter a valid start time.
- client/src/ui/settings.js:158 | Metafields & Preferences | Gym preferences
- server/account-deletion-requests.js:50 | deletion request GitHub issue not created | Couldn't submit your deletion request. Please try again.
- server/admin.js:40 | Admin access is not configured (ADMIN_PASSWORD not set). | Admin sign-in isn't set up yet.
- server/admin.js:380 | userId and gymId are required. | Select both a user and a gym.
- server/account-email-tokens.js:21 | Unknown token purpose | This link isn't valid. Request a new one.
- server/auth.js:206 | Authorization token required | Log in to continue.
- server/auth.js:211 | Invalid or expired session token | Your session has expired. Log in again.
- server/auth.js:263 | Invalid or expired stream ticket | Live updates disconnected. Refresh to reconnect.
- server/auth.js:342 | Session renewal unavailable | Couldn't keep you signed in. Log in to this gym again.
- server/db.js:1656 | The preferred-spot draft must belong to this class studio. | Your saved spot picks are for a different studio. Pick spots for this studio instead.
- server/db.js:1659 | The preferred-spot draft belongs to another gym. | Your saved spot picks are for a different gym. Pick spots for this gym instead.
- server/db.js:1826 | Replaced by a group Auto-Upgrade monitor. | Replaced by a group Auto-Upgrade.
- server/db.js:1895 | Booking was cancelled — monitoring stopped. | Booking was cancelled, so Auto-Upgrade stopped.
- server/db.js:1693 | Auto-Book entry not found. | Auto-Book not found. Refresh and try again.
- client/src/ui/timetable.js:5829 | Open native booking page | Open gym booking page
- client/src/ui/timetable.js:5877 | Error loading debug data: ${escapeHtml(err.message)} | Couldn't load debug data. Tap Retry.
- server/providers/marianatek.js:283 | MarianaTek login step 1 (authorize) failed: expected a redirect, got ${res.status} | Could not connect to your gym login. Please try again.
- server/providers/marianatek.js:363 | MarianaTek token exchange failed: ${errData.error \|\| tokenRes.status} | Could not finish logging in to your gym. Please try again.
- server/providers/marianatek.js:294 | MarianaTek login step 2 (login page) failed: ${res.status} | Could not load your gym login page. Please try again.
- server/providers/codexfit.js:526 | fetchTimetable /events failed: ${res.status} | Could not load the timetable. Please try again.
- server/providers/codexfit.js:644 | fetchMetadata ${path} failed: ${res.status} | Could not load gym details. Please try again.
- server/providers/codexfit.js:556 | fetchEventDetails failed: ${res.status} | Could not load class details. Please try again.
- server/providers/codexfit.js:613 | fetchStudioLayout failed: ${res.status} | Could not load the studio map. Please try again.
- server/providers/codexfit.js:695 | heartbeat failed: ${res.status} | Could not check your gym connection. Please try again.
- server/providers/codexfit.js:925 | getCancelPenalty failed: ${res.status} | Could not check the cancellation policy. Please try again.
- server/providers/codexfit.js:997 | listBookings failed: ${res.status} | Could not load your bookings. Please try again.
- server/providers/codexfit.js:1054 | listBookingHistory failed: ${res.status} | Could not load your booking history. Please try again.
- server/providers/codexfit.js:1091 | getMilestones failed: ${res.status} | Could not load your milestones. Please try again.
- server/providers/codexfit.js:1118 | listWaitlists failed: ${res.status} | Could not load your waitlists. Please try again.
- server/providers/codexfit.js:325 | profile fetch failed: ${res.status} | Could not load your gym profile. Please try again.
- server/providers/codexfit.js:249 | login failed with status ${res.status} | Could not log in to your gym. Please try again.
- server/providers/codexfit.js:891 | HTTP ${res.status} | The gym did not respond. Please try again.
- server/providers/codexfit.js:1219 | Failed to load bundles (HTTP ${res.status}) | Could not load credit bundles. Please try again.
- server/providers/codexfit.js:1319 | Failed to update bookmark (HTTP ${res.status}) | Could not update bookmark. Please try again.
- server/providers/codexfit.js:1350 | Failed to update profile (HTTP ${res.status}) | Could not update your profile. Please try again.
- server/providers/codexfit.js:1190 | Booking ${bookingId} not found — cannot determine event for rebooking. | Could not find that booking. Refresh My Bookings and try again.
- server/providers/codexfit.js:1204 | Cancelled original booking but failed to rebook target spot: ${rebookResult.error} | Your previous booking was cancelled, but the new spot could not be booked. Check My Bookings.
- server/providers/marianatek.js:132 | listReservations failed: ${res.status} | Could not load your bookings. Please try again.
- server/providers/marianatek.js:421 | Gym refresh unavailable (${res.status}) | Could not refresh your gym session. Please try again.
- server/providers/marianatek.js:442 | getProfile failed: ${res.status} | Could not load your gym profile. Please try again.
- server/providers/marianatek.js:469 | getCredits failed: ${res.status} | Could not load your credits. Please try again.
- server/providers/marianatek.js:485 | getMemberships failed: ${res.status} | Could not load your memberships. Please try again.
- server/providers/marianatek.js:570 | fetchTimetable failed: ${res.status} | Could not load the timetable. Please try again.
- server/providers/marianatek.js:775 | fetchEventDetails failed: ${res.status} | Could not load class details. Please try again.
- server/providers/marianatek.js:1049 | getClassPaymentOptions failed: ${res.status} | Could not check payment options. Please try again.
- server/providers/marianatek.js:1260 | getCancelPenalty failed: ${res.status} | Could not check the cancellation policy. Please try again.
- server/providers/marianatek.js:1374 | listBookingHistory failed: ${res.status} | Could not load your booking history. Please try again.
- server/providers/marianatek.js:1416 | getMilestones failed: ${res.status} | Could not load your milestones. Please try again.
- server/providers/marianatek.js:1185 | HTTP ${res.status} | The gym did not respond. Please try again.
- server/scheduler.js:547 | Provider rate limit hit — pausing this gym's bookings until ${new Date(until).toISOString()}. | This gym is busy right now — bookings are paused until ${formatTime(until)}.
- server/scheduler.js:466 | Planning to book from: [${slotsToTry.join(', ')}] | Trying spots: ${slotsToTry.join(', ')}
- server/scheduler.js:768 | Booking and Waitlist fallback failed: ${errMsg} | Could not book a spot or join the waitlist. Please try again.
- server/scheduler.js:773 | Failed: ${errMsg} | Booking failed. Please try again.
- server/poller.js:466 | An extra spot is held: the new spot was booked but the old one (booking ${old.bookingId}, spot ${mv.from}) could not be cancelled. Please cancel it ma… | Extra spot held: your new spot is booked, but Spot ${mv.from} could not be cancelled. Please cancel it in My Bookings.
- server/poller.js:472 | Could not release the old spot: ${err.message} | Could not cancel your previous spot. Check My Bookings.
- server/poller.js:525 | Unexpected error during the move: ${err.message} | Could not complete the spot move. Check My Bookings and try again.
- server/poller.js:83 | Failed to cancel booking ${bookingId} | Could not cancel this booking. Please try again.
- server/server.js:1124 | Could not verify your bookings: ${err.message} | Could not verify your bookings. Refresh and try again.
- server/routes-normalized.js:542 | eventId is required | Select a class and try again.
- server/routes-normalized.js:672 | bookingId is required | Select a booking and try again.
- server/routes-normalized.js:730 | bookingId and targetSlotId are required | Select a booking and a new spot, then try again.
- server/routes-normalized.js:784 | bookingIds must be 1-20 booking ids | Select between 1 and 20 bookings.
- server/routes-normalized.js:1155 | instance and paymentMethodId are required | Select a gym and payment method, then try again.
- server/server.js:847 | eventId and startAt are required | Class details are missing. Refresh and try again.
- server/server.js:895 | eventId and preferences are required | Choose a class and your spot preferences, then try again.
- server/server.js:1115 | Each group member needs a bookingId and slotId. | Each person in the group needs a booking and a spot.
- server/team-sharing.js:58 | share.gyms must be "all" or a list of gym ids | Choose which gyms to share, then try again.
- server/team-sharing.js:64 | share.${key} must be true or false | Invalid sharing setting. Refresh and try again.
- server/feedback.js:166 | GitHub response had no issue number | Could not submit your feedback. Please try again.
- server/feedback.js:169 | GitHub timeout | Feedback timed out. Please try again.
- server/feedback.js:169 | GitHub request failed | Could not submit your feedback. Please try again.
- server/feedback.js:204 | feedback GitHub issue not created | Could not submit your feedback. Please try again.
- server/gym-mutation-gate.js:14 | Gym was turned off before the provider mutation | This gym was turned off before your change went through.
- server/instructor-photo.js:78 | Photo upstream throttled or unavailable. | Instructor photo is temporarily unavailable. Try again shortly.
- server/server.js:687 | Too many open stream tickets, try again shortly. | Too many active connections. Try again shortly.
- server/server.js:712 | Subscription object required | Could not enable notifications on this device. Please try again.
- server/server.js:715 | Subscription endpoint required | Could not enable notifications on this device. Please try again.
- server/notifications.js:212 | ${gymName} is rate-limiting requests right now, so I've paused Auto-Book for this gym and will resume automatically once it clears. | ${gymName} is busy right now, so Auto-Book is paused and will resume automatically.
- server/scheduler.js:407 | Booking paused: the gym is rate-limiting requests. Will resume automatically. | Booking paused: the gym is busy right now. It will resume automatically.
- server/poller.js:440 | The gym is rate-limiting requests. | The gym is busy right now. Please try again shortly.
- server/notifications.js:365 | Your ${appName} server is ready to notify you! | Notifications are ready on this device.
- server/notifications.js:377 | Unknown notification type: | Could not display this notification.
- server/server.js:597 | Unauthorized | Please log in to continue.
- client/index.html:717 | Timetable Prefetch Range | Timetable range
- client/index.html:718 | Number of weeks to prefetch when loading the timetable (1–8). | Number of weeks to load in the timetable (1–8).
- client/index.html:729 | Import or export configuration JSON compatible with the Chrome extension. | Import or export your settings file (compatible with the Chrome extension).
- client/index.html:731 | Export Config JSON | Export settings
- client/index.html:732 | Import Config JSON | Import settings
- client/index.html:786 | Push Subscription Status | Notification status
- client/index.html:789 | Enable Push | Enable notifications

### 2. Performative marketing copy (33)

- client/src/copy.js:21 | {appName} — your boutique fitness concierge. | {appName} books your gym classes automatically.
- client/src/copy.js:30 | Welcome to your boutique fitness concierge! | Welcome to {appName}.
- client/src/copy.js:91 | I’m your boutique fitness concierge! | Set up {appName}.
- client/src/copy.js:92 | Connect your favourite studios, and I’ll help you manage them! | Connect your favourite gyms to start booking.
- client/src/copy.js:119 | Can I call you {name}? | Is {name} right?
- client/src/copy.js:69 | All available gyms are connected! | All available gyms are connected.
- client/src/copy.js:80 | Set up these features to help {appName} work for you! | Turn on the features you want to use.
- client/src/copy.js:203 | Logged in successfully! | Logged in.
- client/src/copy.js:247 | Push notifications are enabled on this device! | Notifications are on for this device.
- client/src/copy.js:256 | Gym connected successfully! | Gym connected.
- client/src/copy.js:305 | Auto-upgrade monitor started! Monitoring for a better spot. | Auto-Upgrade is on. Looking for a better spot.
- client/src/copy.js:410 | Credits purchased! | Credits added.
- client/src/copy.js:677 | 💡 Tip: Enable Auto-Upgrade in gym settings so I can automatically grab you a better spot when one becomes available! | Tip: turn on Auto-Upgrade in gym settings to swap into better spots automatically.
- client/src/copy.js:454 | Auto-book configuration updated! | Auto-Book updated.
- client/src/copy.js:669 | Can't set auto-upgrade because you don't have a preferred spot map for {studio}. Please configure one! | Set your preferred spots for {studio} before turning on Auto-Upgrade.
- client/src/copy.js:672 | Successfully scheduled auto-book for {className}! | Auto-Book scheduled for {className}.
- client/src/copy.js:736 | Tap studio spots in the order you prefer them. Choose as many as you like! | Tap spots in order of preference.
- client/src/copy.js:788 | You're offline! | You're offline
- client/src/copy.js:789 | You're offline! Last updated {time}. | Offline — last updated {time}.
- client/src/copy.js:1067 | Hi! I'll help you set this up. What should we call your Team? | What would you like to call your Team?
- client/src/copy.js:1068 | Great name! Now pick an emoji. It goes on my badge. | Pick an emoji for the Team badge.
- client/src/copy.js:1158 | Bring your workouts out of the group chat with a Team! Teams are private groups to make training a shared habit. | Create a private Team to share your workout schedule and book classes together.
- client/src/copy.js:1157 | Training is more fun together! | Train together
- client/src/copy.js:1069 | Nearly there! You're always in charge of what you share. | Nearly done. You control what you share.
- client/src/copy.js:1073 | Your Team is ready! | Your Team is ready
- client/src/copy.js:1171 | You have no classes booked! Why not choose a session? | No classes booked yet. Find one on the timetable.
- client/src/copy.js:1218 | Automatically book at the exact millisecond a class is opened for your account, helping you secure the best spots. | Automatically book a class as soon as bookings open.
- client/src/copy.js:1221 | Save your favourite seat positions per studio. Set this up for each studio to power Quick-Book, Auto-Book, and Auto-Upgrade. | Save your favourite spots for each studio. Quick-Book, Auto-Book and Auto-Upgrade all use these.
- client/src/copy.js:1222 | Receive instant alerts on your device when you\'re Auto-Booked or Auto-Upgraded. | Get notifications when Auto-Book or Auto-Upgrade books a spot for you.
- client/src/ui/onboarding.js:818 | A personal introduction. | How Dibs works.
- client/index.html:672 | Meet your fitness concierge. A quick guide to getting started. | A quick guide to getting started.
- client/index.html:676 | Your fitness, in good company | About Dibs
- server/notifications.js:186 | Auto-Upgrade is enabled for ${dt} ${grp}${who}, but I need a spare credit to make the booking. Buy more credits. | Auto-Upgrade is on for ${dt} ${grp}${who}, but you need a spare credit. Top up credits.

### 3. Hints that restate their button (8)

- client/src/copy.js:240 | Add this app to your Home Screen to enable push notifications on iOS. Tap the Share button, then "Add to Home Screen". | Add to Home Screen
- client/src/copy.js:250 | Click to enable Web Push alerts on auto-bookings and upgrades. | Get alerts for auto-bookings and upgrades.
- client/src/copy.js:737 | You can also choose entire rows with the + button, but individual spots will be most preferred when booking. | Tap + to select a whole row (individual spots still take priority).
- client/src/copy.js:1274 | Click button to enable notifications on this device. | Enable notifications
- client/src/copy.js:1290 | Tap the button to confirm this email address for {appName}. | Confirm your email address for {appName}.
- client/src/copy.js:1305 | Tap the button to change the email address on your {appName} account. | Change the email address on your {appName} account.
- client/index.html:112 | Tap the button to confirm this email address. | (Remove; button label is clear)
- client/index.html:787 | Click button to enable notifications on this device. | (Remove; button label is clear)

### 4. Emoji decoration (25)

- client/src/copy.js:252 | Push notifications enabled successfully! 🔔 | Notifications turned on.
- client/src/copy.js:385 | ✔ Rtn Customer | Returning customers
- client/src/copy.js:385 | ✔ Rpt Purchase | Repeat purchases
- client/src/copy.js:676 | 💡 Tip: Enable "Auto-upgrade spots by default" in Settings to monitor for better slots automatically! | Tip: turn on "Auto-upgrade spots by default" in Settings to look for better spots.
- client/src/copy.js:417 | 📋 Planning: attempting slots [{slots}] | Trying spots {slots}…
- client/src/copy.js:418 | 🎯 Attempting slot {slot} ({kind})... | Booking spot {slot}…
- client/src/copy.js:419 | ✅ Success! Booked slots [{slots}] | Booked spots {slots}.
- client/src/copy.js:421 | ✅ Joined waitlist | Joined waitlist
- client/src/copy.js:466 | ⚠ Insufficient Credits | Not enough credits
- client/src/copy.js:610 | 📝 Change Log | Change log
- client/src/copy.js:610 | 💾 Save Changes | Save changes
- client/src/copy.js:671 | Spot booked successfully!{note} 🎉 | Spot booked.{note}
- client/src/copy.js:689 | Quick-booked! 🎉 | Quick-booked.
- client/src/copy.js:706 | Quick-booked{slots}!{upgrade} 🎉 | Quick-booked{slots}.{upgrade}
- client/src/copy.js:709 | ⚠ This {noun} is occupied or unavailable. | This {noun} is taken or unavailable.
- client/src/copy.js:710 | ⚠ Additional Available Spots: | Other available spots:
- client/src/copy.js:719 | ✓ Booking window is open | Booking open
- client/src/copy.js:763 | Successfully booked {count} {noun}{plural}!{note} 🎉 | Booked {count} {noun}{plural}.{note}
- client/src/copy.js:767 | ✓ Saved! | Saved
- client/src/ui/autobook.js:179 | ❌ Failed: ${update.message \|\| ''} | Booking failed. Please try again.
- client/src/copy.js:1276 | 🔔 Test Notifications | Test notifications
- client/src/copy.js:1231 | ♡ Favourites | Favourites
- client/src/ui/onboarding.js:392 | ${escapeHtml(preview.emoji \|\| '')} Sign in or join ${escapeHtml(appConfig.appName)} to join | Log in or join ${escapeHtml(appConfig.appName)}
- server/notifications.js:352 | ⚠️ You have 3 classes set to Auto-Book, but you don\'t have enough credits. | You have 3 classes set to Auto-Book, but not enough credits.
- client/index.html:794 | 🔔 Test Notifications | Test notifications

### 5. Fake telemetry / status words / uppercase eyebrows (11)

- client/src/copy.js:102 | One live calendar feed for classes from all your connected gyms. | One calendar feed for classes across all your connected gyms.
- client/src/copy.js:141 | Tap below to add the live feed to your calendar. | Tap below to add the feed to your calendar.
- client/src/copy.js:468 | Monitoring Active | Watching for spots
- client/src/copy.js:560 | Profile saved and verified | Profile saved
- client/src/copy.js:702 | Not Live | Not open yet
- client/src/copy.js:1230 | WORKOUT TYPES | Workout types
- client/src/ui/onboarding.js:1026 | All your connected studios in one live calendar. | All your connected gyms in one calendar.
- client/src/copy.js:1235 | Active Bookings | Upcoming bookings
- client/src/copy.js:1235 | Active Waitlists | Current waitlists
- client/index.html:385 | WORKOUT TYPES | Workout types
- client/index.html:682 | account is separate from your gym logins. Gym sessions and any login details you choose to save are encrypted at rest and decrypted on our server for … | Your Dibs account is separate from your gym logins. Credentials are encrypted and used only for syncing and booking. You control Team sharing and can …

### 6. Inconsistency (118)

- client/src/copy.js:308 | Could not determine your current spot. Open the booking details to find your slot. | Could not find your spot. Open the booking details to check.
- client/src/copy.js:298 | Starting upgrade monitor... | Turning on Auto-Upgrade…
- client/src/copy.js:246 | Disable Push | Turn off notifications
- client/src/copy.js:248 | Enable Push | Turn on notifications
- client/src/copy.js:152 | Log In | Log in
- client/src/copy.js:153 | Create Account | Create an account
- client/src/copy.js:168 | Connect Gym | Connect a gym
- client/src/copy.js:62 | Connect Another Gym | Connect another gym
- client/src/copy.js:64 | Connect Your Gym Account | Connect your gym account
- client/src/copy.js:65 | Select Gym | Select gym
- client/src/copy.js:66 | Gym Login Email/Username | Gym email or username
- client/src/copy.js:67 | Gym Password | Gym password
- client/src/copy.js:239 | Requires Install | Install app first
- client/src/copy.js:306 | Start Monitoring | Start Auto-Upgrade
- client/src/copy.js:307 | Save Changes | Save changes
- client/src/copy.js:326 | Disable Auto-Upgrade | Turn off Auto-Upgrade
- client/src/copy.js:329 | Enable Auto-Upgrade | Turn on Auto-Upgrade
- client/src/copy.js:384 | All Studios | All studios
- client/src/copy.js:384 | Select Studios | Select studios
- client/src/copy.js:385 | All Workouts | All classes
- client/src/copy.js:390 | Finish on Website | Finish on website
- client/src/copy.js:407 | Favourite Bundles | Favourite bundles
- client/src/copy.js:408 | All Credits | All credits
- client/src/copy.js:409 | Continue to Payment → | Continue to payment →
- client/src/copy.js:263 | Cancelling booking... | Cancelling booking…
- client/src/copy.js:294 | Leaving waitlist... | Leaving waitlist…
- client/src/copy.js:394 | Loading bundles... | Loading bundles…
- client/src/copy.js:414 | Pin to favorites | Pin to favourites
- client/src/copy.js:449 | Slots to book: | Spots to book:
- client/src/copy.js:450 | Book any slot if preferred is unavailable | Book any spot if preferred is taken
- client/src/copy.js:668 | No eligible slots available matching preferences. | No spots match your preferences.
- client/src/copy.js:516 | Manage the seat preferences used by booking and Auto-Upgrade at this gym. | Manage your preferred spots for booking and Auto-Upgrade at this gym.
- client/src/copy.js:617 | No Studios With Seat Maps | No studios with spot maps
- client/src/copy.js:619 | No studios with seat layouts were found in the current timetable. | No studios with spot maps in this timetable.
- client/src/copy.js:637 | Schedule Auto-Book (Any Seat) | Schedule Auto-Book (any spot)
- client/src/copy.js:708 | Seat {label} | Spot {label}
- client/src/copy.js:447 | No floor map layout available for this studio. | No spot map for this studio.
- client/src/copy.js:622 | No floor map available | No spot map available
- client/src/copy.js:635 | Fetching studio floor map… | Loading spot map…
- client/src/copy.js:661 | Leave WL | Leave waitlist
- client/src/copy.js:705 | Sched. | Scheduled
- client/src/copy.js:663 | Quick Book | Quick-Book
- client/src/copy.js:663 | Quick book | Quick-Book
- client/src/copy.js:427 | Auto-book paused | Auto-Book paused
- client/src/copy.js:428 | Auto-book resumed | Auto-Book resumed
- client/src/copy.js:816 | Share my classes | Share classes
- client/src/copy.js:441 | Insufficient Credits | Not enough credits
- client/src/copy.js:556 | Delete All My Data | Delete all my data
- client/src/copy.js:682 | Clear Filters | Clear filters
- client/src/copy.js:682 | Save Defaults | Save as default
- client/src/copy.js:976 | No floor map is available for this studio. Auto-Upgrade requires a spot map. | No spot map is available for this studio. Auto-Upgrade needs a spot map.
- client/src/copy.js:975 | No floor map is available for this studio, so {noun}s can’t be changed here. | No spot map is available for this studio, so {noun}s can’t be changed here.
- client/src/copy.js:905 | Spot {label} (Your current seat) | Spot {label} (your current spot)
- client/src/copy.js:907 | Spot {label} — preference #{priority} (your current seat) | Spot {label} — preference #{priority} (your current spot)
- client/src/copy.js:883 | New auto-book | New Auto-Book
- client/src/copy.js:883 | Auto-book anyway | Auto-Book anyway
- client/src/copy.js:884 | Auto-book will try to book both, and you can cancel one later. | Auto-Book will try to book both, and you can cancel one later.
- client/src/copy.js:885 | You already have a booking in this class. Auto-book will have nothing to add. | You already have a booking in this class. Auto-Book will have nothing to add.
- client/src/copy.js:1089 | Auto-book queue | Auto-Book queue
- client/src/copy.js:1187 | No active auto-book entries yet. Tap to set one up. | No active Auto-Books yet. Tap to set one up.
- client/src/copy.js:988 | Class Occupancy | Class occupancy
- client/src/copy.js:999 | Create Team | Create a Team
- client/src/copy.js:1171 | Booked Classes | Booked classes
- client/src/copy.js:1192 | Class Timetable | Class timetable
- client/src/copy.js:1193 | Credits & Membership | Credits & membership
- client/src/copy.js:1001 | A Team is a private group (like friends, or a group chat) that can share their workout schedule and book in together. You can choose what your team se… | A Team is a private group (like friends, or a group chat) that can share their workout schedule and book in together. You can choose what your Team se…
- client/src/copy.js:1074 | Share the link with the members of your team. You'll need to approve each request. | Share the link with the members of your Team. You'll need to approve each request.
- client/src/copy.js:1220 | Books your preferred spot in any class in one click, using your saved seat preferences per studio. | Books your preferred spot in one tap, using your saved spots for each studio.
- client/src/copy.js:1234 | Manage your active slots, waiting list status, and seat upgrade preferences. | Manage your bookings, waitlist status and spot upgrade preferences.
- client/src/ui/gym-settings-section.js:152 | Hide the gym everywhere in the app, and disables Auto-Book, Auto Upgrade, calendar and notifications. Your bookings and waitlists aren't changed. | Hides this gym across the app and turns off Auto-Book, Auto-Upgrade, calendar and notifications. Your bookings and waitlists won't change.
- client/src/copy.js:1205 | Refresh auto-book queue | Refresh Auto-Book queue
- client/src/ui/autobook.js:699 | Auto-book paused | Auto-Book paused
- client/src/copy.js:1207 | Select Studio Seat | Select studio spot
- client/src/copy.js:1326 | Log Out | Log out
- client/src/ui/home-connections.js:16 | Log in again | Log in again
- client/src/copy.js:1287 | Verified | Confirmed
- client/src/copy.js:1287 | Unverified | Unconfirmed
- client/src/copy.js:1289 | Resend verification email | Resend confirmation email
- client/src/copy.js:1296 | Click below to tell {appName} that you did NOT create an account using email address {address}. This will delete any record we have of the address. | Tap below if you did not create an account with {address}. We'll delete any record of it.
- client/src/copy.js:1297 | Press again to confirm | Tap again to confirm
- client/src/ui/onboarding.js:667 | Choose a gym or studio | Choose a gym
- client/src/ui/onboarding.js:702 | Your studios | Your gyms
- client/src/copy.js:1211 | Email Address | Email address
- client/src/copy.js:1203 | Unknown Location | Unknown location
- client/src/copy.js:1198 | Auto-Book Queue | Auto-Book queue
- client/src/copy.js:1209 | Notification Preferences | Notification preferences
- client/src/copy.js:1252 | Welcome Tour | Welcome tour
- client/src/copy.js:1257 | App Behaviour | App behaviour
- client/src/copy.js:1268 | Enable Debug Mode | Enable debug mode
- client/src/copy.js:1275 | Customise Notifications | Customise notifications
- client/src/ui/home.js:698 | ${n} Pending | ${n} pending
- client/src/ui/timetable.js:5827 | Auto-Book Config | Auto-Book settings
- client/src/ui/timetable.js:3122 | Quick Book | Quick-Book
- client/src/ui/share-bookings.js:107 | (auto-book, TBC) | (Auto-Book, TBC)
- server/competing-bookings.js:113 | This class is already in your auto-book queue. | This class is already in your Auto-Book queue.
- client/src/ui/timetable.js:3856 | No remaining spot was available for your guest. | No remaining place was available for your guest.
- server/db.js:1629 | A participant with a successful reservation cannot be changed. | You can't change a participant whose booking is already confirmed.
- client/index.html:422 | Manage your active slots, waiting list status, and seat upgrade preferences. | Manage your booked spots, waitlists and Auto-Upgrade preferences.
- server/scheduler.js:485 | Slot ${targetSlot} is being claimed by another user — trying next. | Spot ${targetSlot} is being claimed by someone else — trying the next one.
- server/scheduler.js:494 | Slot ${targetSlot} already taken externally — trying next. | Spot ${targetSlot} is already taken — trying the next one.
- server/scheduler.js:510 | Attempting ${isPreferred ? 'preferred' : 'fallback'} slot ${targetSlot}... | Trying ${isPreferred ? 'preferred' : 'fallback'} spot ${targetSlot}...
- server/scheduler.js:744 | All slots taken. Attempting waitlist... | All spots are taken. Trying the waitlist...
- server/providers/marianatek.js:1169 | Only one self reservation is available per class. | You can only book one spot for yourself in this class.
- server/server.js:919 | Auto-book queue limit reached (${MAX_PENDING_AUTO_BOOKINGS_PER_GYM} pending entries). Please remove some entries before adding more. | Auto-Book queue is full (${MAX_PENDING_AUTO_BOOKINGS_PER_GYM} queued). Remove one before adding another.
- server/server.js:990 | Simulated release fired — check auto-book history shortly. | Test release started — check Auto-Book history shortly.
- server/server.js:1095 | Missing required auto-upgrade fields | Choose your spot preferences and try again.
- server/server.js:1106 | Auto-upgrade monitor limit reached (${MAX_ACTIVE_AUTO_UPGRADES_PER_GYM} active monitors). Please cancel some before adding more. | Auto-Upgrade limit reached (${MAX_ACTIVE_AUTO_UPGRADES_PER_GYM} active). Cancel one before adding another.
- server/server.js:1142 | These spots already have an auto-upgrade monitor. | These spots already have Auto-Upgrade enabled.
- server/server.js:1149 | This spot is already part of a group auto-upgrade monitor. | This spot is already part of a group Auto-Upgrade.
- server/server.js:1163 | This spot already has an auto-upgrade monitor. | This spot already has Auto-Upgrade enabled.
- client/index.html:195 | Email Address | Email address
- client/index.html:204 | Log In | Log in
- client/index.html:225 | Create Account | Create account
- client/index.html:287 | Class Timetable | Class timetable
- client/index.html:399 | Clear All Filters | Clear all filters
- client/index.html:791 | Customise Notifications | Customise notifications
- client/index.html:847 | Log Out | Log out
- client/index.html:850 | Delete All My Data | Delete all my data

### 7. Unclear or unhelpful errors (117)

- client/src/api.js:91 | Request failed | Could not complete that request. Try again.
- client/src/api.js:38 | Gym needs login | Log in to this gym again.
- client/src/api.js:286 | Failed to load studio layout | Could not load studio map. Try again.
- client/src/api.js:304 | Login failed | Could not log in. Check your details and try again.
- client/src/api.js:321 | Could not create account | Could not create your account. Try again.
- client/src/api.js:330 | Could not confirm your email | Could not confirm your email. Request a new link and try again.
- client/src/api.js:338 | Could not start the email change | Could not start the email change. Try again.
- client/src/api.js:346 | Could not confirm your new email | Could not confirm your new email. Request a new link and try again.
- client/src/api.js:355 | Link not valid | This link has expired or is invalid. Request a new one.
- client/src/api.js:361 | Could not send your request | Could not send your request. Try again.
- client/src/api.js:373 | Could not cancel the change | Could not cancel the email change. Try again.
- client/src/api.js:381 | Could not send the email | Could not send the email. Try again.
- client/src/api.js:399 | Could not reset your password | Could not reset your password. Request a new link and try again.
- client/src/api.js:480 | Failed to load favourites | Could not load favourites. Try again.
- client/src/api.js:543 | Failed to load gyms | Could not load gyms. Try again.
- client/src/api.js:559 | Failed to load your gyms | Could not load your gyms. Try again.
- client/src/api.js:603 | Could not link that gym | Could not connect that gym. Check your login and try again.
- client/src/api.js:623 | Could not change gym availability | Could not update gym status. Try again.
- client/src/api.js:636 | Could not forget gym login | Could not remove gym login. Try again.
- client/src/api.js:645 | Could not unlink that gym | Could not disconnect that gym. Try again.
- client/src/api.js:658 | Could not change password | Could not change your password. Try again.
- client/src/api.js:668 | Could not open live status | Could not load live status. Try again.
- client/src/api.js:688 | Failed to load timetable | Could not load the timetable. Try again.
- client/src/api.js:934 | Failed to load event details | Could not load class details. Try again.
- client/src/api.js:940 | Could not confirm booking eligibility | Could not check if you can book this class. Try again.
- client/src/api.js:1090 | Failed to load bookings | Could not load your bookings. Try again.
- client/src/api.js:1129 | Some gym bookings could not be checked | Could not check all gym bookings. Pull to refresh.
- client/src/api.js:1174 | Failed to load waitlists | Could not load your waitlists. Try again.
- client/src/api.js:1222 | Failed to load eligibility | Could not check your booking allowance. Try again.
- client/src/api.js:1283 | Failed to load profile | Could not load your profile. Try again.
- client/src/api.js:1305 | Failed to load class history | Could not load your class history. Try again.
- client/src/api.js:1315 | Failed to load attendance totals | Could not load your attendance totals. Try again.
- client/src/api.js:1454 | Failed to add auto-upgrade monitor | Could not turn on Auto-Upgrade. Try again.
- client/src/api.js:1467 | Failed to update auto-upgrade monitor | Could not update Auto-Upgrade. Try again.
- client/src/api.js:1487 | Failed to load settings | Could not load your settings. Try again.
- client/src/api.js:1516 | Failed to save settings | Could not save your settings. Try again.
- client/src/api.js:1536 | Failed to load studio preferences | Could not load studio preferences. Try again.
- client/src/api.js:1593 | Failed to update studio preferences | Could not save studio preferences. Try again.
- client/src/api.js:1661 | Failed to send test notification | Could not send test notification. Check permissions and try again.
- client/src/api.js:1692 | Failed to load calendar status | Could not load calendar settings. Try again.
- client/src/api.js:1703 | Failed to enable calendar | Could not turn on calendar feed. Try again.
- client/src/api.js:1709 | Failed to disable calendar | Could not turn off calendar feed. Try again.
- client/src/api.js:1721 | Failed to refresh calendar | Could not refresh calendar feed. Try again.
- client/src/api.js:1742 | Failed to start checkout | Could not start checkout. Try again.
- client/src/api.js:1757 | Checkout failed | Payment could not be completed. Check your card details and try again.
- client/src/copy.js:133 | Connection failed | Could not connect. Check your gym login and try again.
- client/src/copy.js:184 | Could not load gyms | Could not load gyms. Try again.
- client/src/copy.js:216 | {action} failed | {action} did not work. Try again.
- client/src/copy.js:216 | Failed to check cancel penalty | Could not check the cancellation fee. Try again.
- client/src/copy.js:281 | Guest booking failed: {error} | Could not book your guest. Try again.
- client/src/copy.js:309 | Cancellation failed: {error} | Could not cancel this booking. Try again.
- client/src/copy.js:323 | Couldn't update {noun}s: {error} | Could not update your {noun}s. Try again.
- client/src/copy.js:372 | Couldn't load calendar settings ({error}) | Could not load calendar settings. Try again.
- client/src/copy.js:401 | The payment was declined. | Card declined. Check your card at {gym} or try another.
- client/src/copy.js:401 | Couldn't load payment options: {error} | Could not load payment options. Try again.
- client/src/copy.js:430 | Failed: {error} | Booking failed. Check your connection and try again.
- client/src/copy.js:433 | Failed to load studio layout: {error} | Couldn't load studio map. Try again.
- client/src/copy.js:422 | Failed | Booking failed — check details and try again
- client/src/copy.js:560 | Saved but verification failed: {error} | Saved, but couldn't verify. Refresh to check.
- client/src/copy.js:561 | Save failed: {error} | Couldn't save changes. Try again.
- client/src/copy.js:585 | Couldn't load your gyms ({error}) | Couldn't load your gyms. Pull down to try again.
- client/src/copy.js:586 | Couldn't save {gym} settings: {error} | Couldn't save {gym} settings. Try again.
- client/src/copy.js:587 | Couldn't unlink gym: {error} | Couldn't unlink gym. Try again.
- client/src/copy.js:587 | Couldn't load gym settings ({error}) | Couldn't load gym settings. Try again.
- client/src/copy.js:594 | Failed to save notification settings: {error} | Couldn't save notification settings. Try again.
- client/src/copy.js:595 | Test failed: {error} | Test notification failed. Try again.
- client/src/copy.js:595 | Error saving settings: {error} | Couldn't save settings. Try again.
- client/src/copy.js:596 | Export failed: {error} | Couldn't export settings. Try again.
- client/src/copy.js:596 | Delete failed: {error} | Couldn't delete your data. Try again.
- client/src/copy.js:600 | Could not save your name: {error} | Couldn't save your name. Try again.
- client/src/copy.js:671 | Booking failed: {error} | Couldn't book this class. Try again.
- client/src/copy.js:672 | Cancel failed: {error} | Couldn't cancel booking. Try again.
- client/src/copy.js:673 | Failed to schedule auto-book: {error} | Couldn't schedule Auto-Book. Try again.
- client/src/copy.js:674 | Quick Book error: {error} | Quick-Book failed. Try again.
- client/src/copy.js:674 | Waitlist failed: {error} | Couldn't join waitlist. Try again.
- client/src/copy.js:675 | Error leaving waitlist: {error} | Couldn't leave waitlist. Try again.
- client/src/copy.js:731 | Quick book failed: {error} | Quick-Book failed. Choose a spot manually.
- client/src/copy.js:690 | Failed to quick book any slots. | Couldn't Quick-Book any spots. Choose a spot manually.
- client/src/copy.js:651 | Failed to save filters. | Couldn't save filters. Try again.
- client/src/copy.js:665 | Failed to update class bookmark. | Couldn't update bookmark. Try again.
- client/src/copy.js:666 | Could not load class data. | Couldn't load class details. Try again.
- client/src/copy.js:667 | Booking was declined | Booking declined by the gym. Check your credits or membership.
- client/src/copy.js:766 | Failed to load occupancy data. | Couldn't load available spots. Try again.
- client/src/copy.js:820 | Could not open the share sheet. | Couldn't open sharing. Copy to clipboard instead.
- client/src/copy.js:1168 | Couldn't load this. | Couldn't load this section. Pull down to refresh.
- client/src/copy.js:1124 | That didn't work. Try again. | Couldn't save those details. Check your connection and try again.
- client/src/copy.js:1035 | Couldn't show this part. | Couldn't load join requests. Pull down to refresh.
- client/src/copy.js:937 | We couldn't load the floor plan. | Couldn't load the spot map. Check your connection and try again.
- client/src/copy.js:1007 | Couldn't load your Teams. | Couldn't load your Teams. Pull down to refresh.
- client/src/copy.js:1061 | Couldn't get the invite link. | Couldn't load the invite link. Try again.
- client/src/copy.js:1092 | Couldn't save that change. | Couldn't update sharing settings. Try again.
- client/src/copy.js:1109 | Couldn't leave the Team. | Couldn't leave this Team. Check your connection and try again.
- client/src/copy.js:1170 | Couldn't check your gyms. | Couldn't check your linked gyms. Try again.
- client/src/copy.js:1187 | Auto-Book status unavailable. | Couldn't check Auto-Book status. Pull down to refresh.
- client/src/ui/member-features.js:13 | Request failed. | Could not load this feature. Please try again.
- client/src/layout-cache.js:92 | Failed to load studio layout | Could not load the studio map. Please try again.
- client/src/ui/booking-attempts.js:35 | Booking was declined. | Your booking was declined. Check your gym credits or try another class.
- client/src/ui/class-history-page.js:16 | History refresh failed | Could not refresh your history. Try again.
- client/src/copy.js:1302 | The check did not pass. Please try again. | Verification failed. Refresh and try again.
- client/src/copy.js:1301 | This feature is unavailable right now. Please try again later. | This isn't available right now. Please try again in a few minutes.
- client/src/ui/quickbook-guest.js:9 | Your guest could not be booked. | Couldn't book your guest. Check their details and try again.
- server/auth.js:342 | Gym rejected your login | Your gym didn't accept those login details. Check them and try again.
- server/teams-routes.js:50 | Something went wrong. | Could not complete that request. Please try again.
- server/providers/codexfit-cart.js:126 | Checkout failed | Checkout did not go through. Check your payment details and try again.
- server/poller.js:441 | Spot swap failed. | Could not swap spots. Please try again.
- server/poller.js:499 | A spot was released but could not be re-booked. | Your spot was released, but the new one could not be booked. Check My Bookings.
- server/providers/codexfit.js:1196 | Failed to cancel current booking before rebooking target spot. | Could not cancel your current spot. Refresh My Bookings and try again.
- server/providers/marianatek.js:134 | Invalid reservation page | Could not load your bookings. Please try again.
- server/routes-normalized.js:1164 | Checkout was accepted but no order ID was returned | Payment went through, but we could not confirm the order. Check your email or credits.
- server/routes-normalized.js:1181 | The card was declined. | Your card was declined. Check your details or try another card.
- server/routes-normalized.js:1190 | Payment requires authentication. | Complete your bank's verification check and try again.
- server/scheduler.js:619 | Guest booking result could not be confirmed. | Could not confirm your guest booking. Check My Bookings.
- server/server.js:666 | This feature is unavailable right now. | This feature is unavailable right now. Please try again later.
- server/server.js:1185 | Missing preferences | Choose your spot preferences and try again.
- server/server.js:1282 | Error generating calendar. | Could not create your calendar feed. Please try again.
- server/landing-events.js:135 | Too many requests. | Too many requests. Try again shortly.
- server/server.js:186 | Too many requests. | Too many requests. Try again shortly.

## Notes for the design pass

- Category 1 and 7 overlap with a code fix: add a client error-mapper so `message` from api.js and server routes is never rendered raw, then rewrite the leftovers in `copy.js`.
- "Debug / edit mode" strings (konami code, Profile Explorer, Metafields, raw JSON, Change Log) are developer tools; either hide them behind a clearly labelled Developer section or leave them out of the audit.
- `copy.js` autoBook status strings (`planningSlots`, `attemptingSlot`, `firing`) are the clearest context leakage: they narrate the booking engine.
- Welcome and onboarding copy (`copy.js:21`, `:30`, `:91`, `:92`, `:1067`, `:1068`, `onboarding.js:818`) is the "concierge" voice and should be replaced as one set.
- No occurrences of "Sweat Assistant" or "Psycle Assistant" in the extracted UI strings, so the old-name check is clean for this corpus.
