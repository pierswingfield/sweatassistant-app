# Dibs feature proposals

[Open the interactive HTML mockup](./dibs-prototype.html) directly in a browser. The four flows share one offline Dibs-style shell with light and dark modes and fictional class and Team data. Saved workouts use browser storage where available. Other demo state clears on reload. The mockup embeds Dibs colours, typography, spacing, and patterns from Home, My Bookings, and Teams.

| Proposal | Try it in the mockup |
| --- | --- |
| Shared insights | Teams → Before the Bell → Maya Chen. Tap Amara’s name to open the filtered Timetable. Open Rowan to see the layout without eligible shared insights. |
| All-gym class history | Home → Your class history → View all, or tap the clock icon beside Share in My Bookings. On mobile, tap the leftmost View icon to reveal Combined / Separate. |
| Team pokes | Teams → Before the Bell. Tap the reaction icon in the first widget, then tap a sticker to send it. Use Settings → Prototype controls to simulate receiving a poke and compare the Team widget with the Home greeting. |
| Workout logging | Home → Your stats → Workout log, or Settings → Workout log. Choose the 21 Nov Lower Body class, use your own previous exercises, and log weight and effort. Enable **Log sets and reps** to try the detailed editor. Save, reopen, and tap Goblet squat for its exercise history. |

## 1. Shared insights on a Team member

Add an **In common** card above Upcoming classes and Recent classes. Display up to three short, deterministic bullets. Start with the instructor, one class focus or discipline, and one schedule habit. A concrete class description carries more meaning than a second near-duplicate like boxing when lower-body day already explains most of the same visits.

- **Shared instructor.** Rank gym-qualified instructor IDs by the lower of the two class counts, then their combined count, then the stable gym/instructor key. Require at least two visits per person with that instructor. Use the strongest qualifying match and link to the gym and instructor filters. If the current timetable cannot resolve that instructor, show the name as text.
- **Shared class focus or discipline.** Prefer a specific programming focus such as lower body, upper body, core, glutes, or arms when a gym’s metadata or reviewed class-name mapping identifies it. Fall back to normalized disciplines such as cycle, barre, or boxing. Keep names like “Full Body” out of a specific focus unless the gym provides a reliable label.
- **Shared class time.** Try weekend first, then a morning, lunch, or evening pattern. Evaluate class times in their published gym zones. Proposed windows are before 09:00, 11:30–13:59, and from 17:00. Day and time habits need at least three matching sessions and 60% of eligible sessions for each person.

Use the latest 30 days, require four eligible distinct past events per person, and count attended and unconfirmed provider-history events. Deduplicate by gym and event, with a gym-qualified booking fallback. Build the match from the existing Team recent-class visibility checks, applying both members’ consent and gym choices, live membership, pause state, and the current enabled/viewer-linked gym guards. Only compare histories at gyms eligible for both people. Return approved insight copy keys and relevant gym/instructor IDs only. Omit the card for sparse or private data.

The class-history store records class start and zone, class name and discipline, instructor, studio, location, and status. It lacks a normalized stored booking-created time, even though some provider payloads have timestamps. Defer early-booker and last-minute insights until a provider-backed field has sufficient coverage. Studio overlap is a useful next comparison. Prefer “You both train at Mayfair” over “You trained together” unless the gym-qualified event matches and both entries confirm attendance.

Reuse existing member-profile layout, Teams list and headings, recent-class projection and timetable link construction. [Member profile](../../../client/src/ui/teams-dashboard.js) · [Team projection](../../../server/team-projection.js) · [Sharing settings](../../../server/team-sharing.js) · [Existing instructor URL](../../../client/src/ui/home.js) · [Normalized history](../../../server/providers/normalize.js)

## 2. All-gym class history

Create a **Class history** subpage with a clock button beside the existing **Share** action in the My Bookings toolbar. Keep **View all** on Home’s **Your class history** widget. Start with all linked gyms, newest first, with Gym and Status filters and a load-older action. Retain scroll position when returning from details. Show class, gym, location, instructor, local date/time, and provider status. A missing instructor or location simply drops that field.

Keep Combined / Separate visible at desktop widths. On mobile, its leftmost slot becomes an icon-only **View** button. It animates the existing control open and collapses it after five seconds of inactivity. Interacting with the control restarts the timer and the selected view stays applied when it closes. Keep Share and Class history reachable while it is open. Preserve accessible labels for all icon-only controls and respect reduced-motion preferences. [Existing My Bookings toolbar](../../../client/index.html)

Extend the private class-history store with an account-scoped, cursor-paged list over the user’s linked gyms. Use a stable cursor ordered by start instant and gym-qualified row identity, with a distinct event row for multispot counts. Where multiple history rows represent one event, prefer the account holder’s row when the provider identifies it. Use a documented status precedence when the provider lacks attendee identity, and avoid representing a guest attendance signal as the account holder’s confirmed attendance. Apply filters before paging. The existing provider-history sync brings in gym-side bookings regardless of booking channel, so this view needs no Dibs-origin filter. Backfill and refresh with the existing sync paths. Show per-gym coverage and reconnect states alongside any saved data. A gym that returns partial history or temporary errors should never hide another gym’s results.

Use the six normalized statuses where providers report them. CodexFit’s existing past-bookings list cannot distinguish attendance/no-shows, so use **Attendance unconfirmed** and keep the past booking visible. Mariana Tek can expose distinct attendance and cancellation states, subject to the gym’s returned history. Class history covers retained provider records. The current unlink flow deletes local history for the gym, so unlinked gym rows disappear. Training logs are user-entered records with a separate retention decision below.

Reuse the Home widget action slot, gym marks, upcoming booking row details, mobile subpage navigation, and class-history store. [Home widgets](../../../client/src/ui/home.js) · [Widget action slot](../../../client/src/ui/widget-registry.js) · [History endpoints](../../../server/routes-normalized.js) · [CodexFit history](../../../server/providers/codexfit.js) · [Mariana Tek history](../../../server/providers/marianatek.js) · [Unlink behaviour](../../../server/db.js)

## 3. Team pokes

Place a reaction icon with the accessible name **Send a poke** in the first widget on the Team page, beside the Team name. The first tap animates a sticker picker open inside the widget. The second tap sends the chosen sticker and closes the picker. The sticker appears immediately in the Team widget and the icon changes to a checkmark for the rest of the day. An inline status message reports the send.

One send reaches every other current, unpaused member of the selected Team, regardless of gym links. The sender has one account-wide send per calendar day. Use the account’s timezone, with London as the prototype default. Enforce the limit with an atomic account/day uniqueness constraint, an idempotency key, and a transaction that records recipients before send. Retrying with the same key returns the original result.

The first Team widget is the main home for stickers. Recipients also see them in their Home greeting. Each sticker carries a small circle with the sender’s initials and an accessible full name. Both surfaces show up to three recent stickers and a **+N** button for the active stack. Each sticker expires 12 hours from send. Leaving or pausing a Team removes its active deliveries from view. Use server timestamps for expiry and refresh active stickers on each surface.

Use a **Poke alerts** switch in each recipient’s Team settings, off by default. Stickers remain visible with alerts off. Queue push after the transaction, check current membership and preference at dispatch, and deduplicate per poke and recipient. A recipient-side cap can limit bursts of lock-screen alerts. Reuse the Team deep link and delivery infrastructure. Suggested lock-screen copy is “Your Team sent you a poke”.

The stickers use new 2D SVG interpretations of the existing Dibs mascot poses. **Good luck!** uses Champion, **Great sweat!** uses Stretch, **Ready for more** uses Running, **Big pump!** uses Dumbbell, **Rest up!** uses Bed, and **You showed up!** uses Boxing. Each uses a distinct tint and a readable text label. The prototype simulates receiving, changing the push preference, and advancing time. [Branded character art](../../../client/public/characters) · [Team settings](../../../client/src/ui/teams-manage.js) · [Team push and dedupe](../../../server/team-notify.js) · [Home greeting](../../../client/src/ui/home.js)

## 4. Workout logging

Give **Workout log** entries in Settings and on the Home stats widget. The log opens recent workouts, a class picker across gyms, and exercise history. **Log** and **Edit log** on eligible Class history rows open the same editor. Every new workout starts in simple mode with one weight and optional effort per exercise. **Log sets and reps** is a switch for that workout. Turn it on to add multiple sets with optional reps. Use a searchable catalogue and a custom entry when search misses. Show the user’s last values as hints. Start with kg and store the unit with the value.

**Effort.** Record an optional 0–5 rating for each exercise in the workout. The colour scale runs from green at 0 (Easy) to red at 5 (Hard). Show numbers and provide text labels so both the picker and history work independently of colour. Store an unset rating separately from 0. A single rating applies to the exercise across its sets.

**Class suggestions.** For an unlogged class, offer the user’s latest earlier workout at that gym with the same normalized class name within 28 days. The suggestion copies exercise IDs and order. Weight, effort, and reps start blank, with prior values available as hints. The user can start from scratch. Workout history and suggestions are private to the account.

**Exercise history.** Use the existing stats tile pattern for latest weight, heaviest weight, and number of classes. Chart the heaviest recorded weight per class. Show dates, gyms, weights, and effort scores with their colour indicators in a table. Show reps when the history includes detailed workouts. Compare simple-mode weights with other simple-mode weights. Compare detailed weights at the same rep count. Show a positive increase when the latest comparable weight exceeds a baseline from the preceding 28 days. Keep all readings in the chart and table. Save should be idempotent per account and gym-qualified class session. Retain user-entered logs after gym unlink with a minimal class label and date. Reattach on relink when the gym-qualified event is found. Account deletion removes the log.

**Open-source fit.** Adopt a catalogue for the first cut and use Dibs’ existing JavaScript, SQLite and UI for the logging workflow. Pin a version of free-exercise-db and import exercise names, stable IDs and equipment metadata, keeping its provenance. Keep imagery and instructions out of the first cut. Validate aliases and actual class exercises against the catalogue before using it in production. [free-exercise-db](https://github.com/yuhonas/free-exercise-db) · [Catalogue licence](https://github.com/yuhonas/free-exercise-db/blob/main/LICENSE.md)

| Option | Fit |
| --- | --- |
| Forge | MIT-licensed, local-first React/Vite PWA with a small JavaScript engine. Consider selected engine helpers if they measurably simplify a spike. Its program model and local storage are separate from Dibs’ account- and class-based model. Its media have separate terms. [Project](https://github.com/Alpit-K/forge#how-it-works) · [Licence](https://github.com/Alpit-K/forge/blob/main/LICENSE) · [Media notice](https://github.com/Alpit-K/forge/blob/main/NOTICE) |
| wger | Its workout API and catalogue make it viable when a separate training service is desirable. It adds a Django service, authenticated REST integration and account/class mapping. The code is AGPL-3.0-or-later and catalogue entries carry per-entry Creative Commons licensing. [Project and licence](https://github.com/wger-project/wger#license) · [API documentation](https://github.com/wger-project/docs/blob/master/docs/api/api.rst) |
| LiftLog | Useful reference for quick set logging. Its React Native/Expo architecture, current lack of web build, and AGPL-3.0 licence make full integration a larger project. [Project](https://github.com/LiamMorrow/LiftLog#overview) |

Reuse the existing Settings navigation, Home stats widget action, personal stats tiles and Teams chart patterns for Dibs integration. [Settings](../../../client/src/ui/settings.js) · [Personal stats](../../../client/src/ui/personal-stats.js) · [Teams charts](../../../client/src/ui/teams-dashboard.js)

## Proposed build order

1. Ship class history first to establish the account-wide past-class surface and stable class identity for logs.
2. Build deterministic insights on the existing Team-scoped recent projection. Add privacy fixtures for paused or non-sharing users, hidden gyms, thin data and ties.
3. Ship simple workout logging, optional per-workout sets and reps, personal class suggestions, and exercise history with effort.
4. Build pokes independently. Exercise the cross-Team daily cap, retry dedupe, opt-out delivery, and per-sticker expiry with two recipient accounts.
