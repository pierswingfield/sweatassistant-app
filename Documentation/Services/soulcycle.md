# SoulCycle: platform and connector reference

Verified 2026-12-20 against `https://www.soul-cycle.com` with plain Node `fetch` plus a cookie jar (no browser) on an owner-created test account (London region, no payment method, no credits). Supersedes the 2026-09-29 browser-only notes. Sanitised captures are in [`server/fixtures/soulcycle/`](../../server/fixtures/soulcycle/). No credentials or personal data are stored here.

Grades: **Verified** (observed live, how stated), **Disproved**, **Unproven** (inferred from site JS or terms only).

## 1. Headline findings

- **Plain HTTP works.** No WAF, challenge, captcha or throttle was met in about 70 sequential requests (500-900 ms apart). Stack: PHP monolith behind `istio-envoy` + CloudFront; `Server: istio-envoy`. Verified.
- **There is no JSON API for classes.** The timetable is server-rendered HTML; only seat availability (`poll-availability`) and the write endpoints return JSON. A grep of `core.js`, `profile.js`, `select_bike/compress.js` and `react-bundle.js` found no api/graphql/`/v1/` host. The login cookie `jwt-auth` is a Firebase custom token (project `podium-production`), which hints at a separate mobile backend, but it was **not needed** and is **unexplored**. Verified (no API in web bundles); mobile API Unproven.
- **Booking is blocked on a fresh account by an emergency-contact gate** (section 7). Writes beyond that are Unproven.
- Class times are naive studio-local wall time (`2026-12-21 20:30:00`), no offset. Verified for London in December (GMT); the BST switch is Unproven.

## 2. Login, session, renewal (Verified)

1. `GET /signin/` returns HTML with `<input name="csrf_token" id="frm-csrf_token" value="64hex">` in `<form method="POST" action="/login/">` and sets `SOULSESSION`, `region`, `_nss`. ([fixture](../../server/fixtures/soulcycle/login-page.form-snippet.html.txt))
2. `POST /login/`, `application/x-www-form-urlencoded`: `email`, `password`, `csrf_token`, `redirect=` (empty), `analytics_location=` (empty). Send `Referer: …/signin/`, `Origin`. A reCAPTCHA script is on the page but **no token was required**.
3. Success: **HTTP 200 JSON** `{"success":true,"message":"success","redirect":"/new-to-soul/","rider":{"id":…}}` and cookies `SOULSESSION`, `user`, `sid` (Max-Age 30 days), `jwt-auth`, `region`. Not a 302. Failure: **HTTP 401 JSON** `{"success":false,"message":"Hmmm, we don't have that combo…"}`. ([success](../../server/fixtures/soulcycle/login-success.json), [bad credentials](../../server/fixtures/soulcycle/login-failure-bad-credentials.json))
4. **The login CSRF token is single-use**: any `POST /login/`, even a failed one, consumes it; the next attempt returned 401 "Your session is no longer active" until `GET /signin/` ran again. ([fixture](../../server/fixtures/soulcycle/login-failure-csrf-expired.json))
5. **Renewal**: `sid` (30 days) alone, sent with no `SOULSESSION`, returned a fully authenticated page and a fresh `SOULSESSION` + `user`. So persist `sid` as the refresh credential; store the password only for re-login after `sid` expiry. Whether `sid` slides on use was not observed (not re-set in the test). `jwt-auth` (Firebase JWT, 1 h) is irrelevant to web booking.
6. **Invalid** `sid`: page reads 302 to `/signin/?login_redirect=…`; write endpoints return HTTP 200 `{"success":false,"message":"You must be logged in…"}` ([fixture](../../server/fixtures/soulcycle/write-unauthenticated.json)). `GET /logout/` revoked `sid` server-side (re-use then redirected to signin); a connector must never call it.
7. Cookie names and attributes: [login-cookies.json](../../server/fixtures/soulcycle/login-cookies.json).

## 3. Profile, region, studios

- Every logged-in page embeds `window.__APP_STATE__ = Object.assign({}, JSON.parse(decodeURIComponent('…')))` ([fixture](../../server/fixtures/soulcycle/app-state.profile-page.json)). Regex: `/__APP_STATE__ = Object\.assign\(\{\}, JSON\.parse\(decodeURIComponent\('([^']+)'\)\)/`. Contains `rider` (id, region, region_title, country…), `rider_series` (credits), `studios_by_country_and_region`. Verified.
- Rider id and region: `rider.id`, `rider.region` (London = **26**). Studio list: **United Kingdom → region 26 → studio 1103 "Soho London"** only. 54 studios worldwide (US regions 1-39) in [studios-all.json](../../server/fixtures/soulcycle/studios-all.json) (from `GET /studios/all/`, public). Region tree with studio ids also in [regions.json](../../server/fixtures/soulcycle/regions.json). No timezone field exists anywhere; London is `Europe/London` by configuration.
- **Region is stored on the account, not the cookie.** A `GET /find-a-class/studio/<id>/` for a studio in another region answers 302 to itself and silently changes `rider.region` (and the credit region). This happened during research (region switched to 2, restored to 26 by one GET of studio 1103; end state verified). A London connector must only request studio 1103; never probe other studio ids with a real login. The explicit switch is `POST /profile/change-region/` with `targetRegion`. Verified (side effect observed).
- Instructors: `GET /instructors/` is a separate Next.js app; `__NEXT_DATA__.props.pageProps.instructorList` is filtered by the account region and carries `instructor_id`, `nickname`, `key_image_url`, `profile_image_url` (CloudFront). London: 9 instructors ([fixture](../../server/fixtures/soulcycle/instructors-london.json)). Timetable `data-instructor-id` joins to `instructor_id`. Verified.

## 4. Timetable (Verified)

- **Source: HTML week pages, public (no login needed).** `GET /find-a-class/studio/1103/` (current week) and `/find-a-class/studio/1103/<YYYY-MM-DD>/` (the Monday-based week containing that date). XHR returns `{"success":false,"message":"This route does not support AJAX."}`. Each page spans Monday to the next Monday (8 day columns `div.column-day[data-date]`). Header `span.week-info[data-week-start][data-week-end]`. ([snippet](../../server/fixtures/soulcycle/timetable-week.snippet.html.txt))
- Per class `div.session` with state classes (counts in [timetable-state-classes.json](../../server/fixtures/soulcycle/timetable-state-classes.json)):
  `open` (bookable), `full`, `expired` (started/past), `supersoul` (= **not open yet**; the "Not Open Yet" link is the same row).
  Fields: `data-class-id`, `aria-label` ("Sunday 20th, 8:30AM SoulCycle class with Fiona"), `data-class-time="YYYY-MM-DD HH:MM:SS"`, `data-class-type` (class name; special themes are free text), `data-instructor` / `data-instructor-id` / `data-instructor-nickname`, `data-studio`, reserve link `/find-a-class/select-bike/<id>/?new=1`.
- **Not in the timetable HTML**: duration (site copy says 45 minutes; Unproven as a per-class value), capacity, booked count, instructor photo, room. Bookable-seat total comes from the seat map (63 seats for studio 1103; `data-capacity` on select-bike says 73, 10 more than the map, matching the terms' "SOUL may hold up to ten bikes"; treat 63 as bookable, Unproven). Booked count: `poll-availability.reservation_info.booked_count`.
- `full` and waitlist button visibility were seen only on an `expired` row; the live `session full open` combination is **Unproven** (no full future class existed). Reserved/waitlisted-by-me flags (`reserved-text`, `waitlisted-text` divs exist in every row) are Unproven for a booked account.
- **Bookability probe**: `GET select-bike/<id>/?new=1` returns 200 with the layout when open, **302 to the studio page when not open yet**, 302 to signin when logged out. ([fixture](../../server/fixtures/soulcycle/select-bike-not-open.json))

## 5. Booking release rule

- **Official** (UK terms, `https://www.soul-cycle.com/uk/legal/terms-and-conditions/`, section B): "You can reserve classes online up to 1 week in advance (Monday at noon through the following Monday unless you participate in the Soul Early feature), but not later than 30 minutes prior to class time." UK FAQ (`/uk/faq/`) and `/faq/` repeat "Monday at noon for the following week". **Soul Early** (paid, £10 per bike, non-refundable) opens Sunday noon instead.
- **Data check (Verified)**: on Sunday 2026-12-20 01:51 UTC, London classes through Monday 2026-12-21 20:30 were `open`; Tuesday 22nd onwards, and Monday 28th, were `supersoul`. That equals "the latest Monday-noon release opens everything through the next Monday". The same horizon held for a US studio.
- Rule to implement: release instant for a class on local date D = **12:00 studio-local on the Monday that is on or before D, minus 7 days if D itself is a Monday** (so Tue-Sun open on the Monday of that week; Mondays open the Monday before). Equivalently the booking week runs Tuesday to Monday. Per-class `releaseAt` computed on the server, `null` if the studio is unknown.
- **Unproven**: the exact flip at 12:00 (not observed; next flip is Monday 2026-12-21 12:00 London) and whether it is local noon. The 30-minute pre-class booking cutoff is from the terms only.

## 6. Seat map and availability (Verified)

- `GET /find-a-class/select-bike/<classId>/?new=1` (login required). `div#crosshairs.select-bike-container[data-studio-id,data-class-id,data-capacity,data-instructor-id,data-class-time,data-has-made-reservation]`; `div.seats[data-cols=16][data-rows=6]`; each `div.seat[data-id,data-value,data-x,data-y]` with `span.seat_number`; the instructor cell is `div.instructor.seat[data-x,data-y]` with a photo URL. Full layout of studio 1103: 63 seats, ids 309831-309893, numbers 1-63, one room ([layout](../../server/fixtures/soulcycle/select-bike-layout.json), [snippet](../../server/fixtures/soulcycle/select-bike-page.snippet.html.txt)). Coordinates are 1-based grid cells (x left to right, y top to bottom; y=1 is the instructor row, y=3 is an aisle). Seat ids are stable per room.
- The HTML renders every seat `open`. Live status: `GET /find-a-class/poll-availability/?class=<id>` (**public**, JSON): `{"success":true,"message":null,"reservations":{"reservation_info":{"booked_count":N},"<seatId>":"taken"|"booked"}}`; absent id = open; `booked` = held by the caller (from site JS). ([fixture](../../server/fixtures/soulcycle/poll-availability.json))

## 7. Writes (shape only; no booking succeeded)

All writes are XHR POSTs (`X-Requested-With: XMLHttpRequest`, form-encoded) with a `csrf_token` nonce. Evidence for endpoints other than reserve-bike is the site JS (`core.js`, `profile.js`, `select_bike/compress.js`), so they are **Unproven live**.

| Action | Endpoint | Body | Notes |
|---|---|---|---|
| Reserve | `POST /find-a-class/reserve-bike/` | `seat_id`, `class_id`, `csrf_token` | **Live-observed**: rejection below. JS codes: `success`/`booked` (message has `%d` for the seat; `_links.schedule`, `_links.bookmarks`), `taken`, `insufficientseries`, `insufficientseriesnewrider`, `emergencycontactrequired`, `noseat`, `insertfailure`. |
| Join waitlist | `POST /find-a-class/join-waitlist/` | `class_id`, `csrf_token` | JS: success decrements a credit (`SC.utils.ui.incrementOrDecrementSeriesMenu(data,"decrement")`); same `insufficientseries` / `emergencycontactrequired` handling. |
| Cancel (free) | `POST /profile/unreserve-class/` | `reservation_id`, `csrf_token` | `{success:true}`; response data increments the series count. The profile row's unreserve button gains class `after-5pm` when the free window is over; the JS then refuses without calling the server. |
| Late cancel (penalty) | `POST /profile/missed-class/` | `reservation_id`, `csrf_token` | Codes `class_started`, `group_booking`, `bilt`, `invalid`, `noreservation`. Never call. |
| Leave waitlist | not separate in JS; waitlist rows share the unreserve button without a `seat-id`. Likely `unreserve-class` | | Unproven. After 5 PM the JS says a waitlisted credit "will be returned … after the class is over". |
| Swap seat | **none** | | No endpoint in any bundle: swap = unreserve then reserve (not atomic). |

- **Observed rejection** (single allowed reserve attempt, class >48 h away): HTTP 200 `{"success":false,"code":"emergencycontactrequired","message":"Please add an emergency contact to book your ride."}` ([fixture](../../server/fixtures/soulcycle/reserve-bike-rejection-emergency-contact.json)). The check runs before the credit check, so `insufficientseries` was **not** reached. The fix is `POST /profile/emergency-contact/` (`emergency_contact_name`, `emergency_contact_phone`, `csrf_token`). **Run 2026-12-20 on the owner-approved test account: HTTP 204, empty body**; the next page's `__APP_STATE__.rider.emergency_contact_name/phone` were set ([fixture](../../server/fixtures/soulcycle/emergency-contact-success.json)). The phone validator returned 422 `{"fieldErrors":{"emergency_contact_phone":["Please enter a valid phone number."]}}` for the Ofcom drama number in four formats; a fictional E.164 NANP number was accepted. A stale nonce (pool read before an earlier write) gave 403 `{"message":"Your session expired. Please reload the page and try again."}`; re-read a page for a fresh pool after each write. Real users will have set it, but the connector must map this code to a clear "add an emergency contact on soul-cycle.com" error.
- **Nonces**: every logged-in page has `window.soulcycle.noncePool = [10 × 64-hex]` (`<script>` before `__APP_STATE__`). Each write consumes one; each write response carries `X-Directus-New-Request-Nonces: <1 nonce>` (and may carry `X-Directus-Full-Request-Nonce-Pool` to replace the pool). Reads carry neither. A nonce worked on the first use. **A fresh pool can be fetched server-side** by any logged-in page GET (e.g. `/profile/upcoming/reserved_classes/` AJAX fragment does not include it; use the full page). Reuse of a spent nonce was not tested. ([snippet](../../server/fixtures/soulcycle/noncepool.snippet.txt))
- Booking window is gated by session class (`supersoul`): server-side behaviour of `reserve-bike` for a not-yet-open class is Unproven.

## 8. Account reads

| Need | Source | Status |
|---|---|---|
| Upcoming reservations | `GET /profile/upcoming/reserved_classes/` (302 from `/profile/upcoming/`); header `X-Requested-With` returns only the tab fragment. Rows are `.profile-class-container[data-reservation-id]` with a `.profile-button--unreserve` carrying `data-class-id`, `data-seat-id`, `data-class-time`, `data-studio-name`, `data-instructor-id` (from JS) | Empty state **Verified** ([fixture](../../server/fixtures/soulcycle/reserved-classes.empty.fragment.html.txt)); populated DOM **Unproven** |
| Waitlists | Same page; no separate tab (tabs: Reserved Classes, Bookmarks) | Unproven |
| Credits | `__APP_STATE__.rider_series`: `total_credits`, `usable_credits`, `base_credits`, `transferable_credits`, `unusable_credits`, `has_unlimited`, `series[]`, `usable_skus`, `usable_soul30_credits`, region ids | Empty object **Verified** (all 0, `series: []`); non-empty `series[]` row shape **Unproven**. Treat missing/unparseable as `null`, not 0. |
| History | `GET /profile/history/classes/` (+ `/page/<N>/` for more, from JS) | Empty **Verified**; row DOM **Unproven** |
| Attended count | Header of every profile page: "Has taken **N** classes since YYYY" (`.profile__header__classes`) | Verified for N=0; account-wide scope Unproven |
| Bookmarks | `/profile/upcoming/bookmarks/`; add via `POST /find-a-class/bookmark-class/` (`class_id`, `target_state`) | Read verified empty; write Unproven |

## 9. Cancellation and waitlist policy

Source: UK terms (`/uk/legal/terms-and-conditions/`, section E) and UK FAQ (`/uk/faq/`).

- Free cancel: **before 5 PM on the night before the class** (studio-local). The class returns to the account. After that the class is charged to the series; no cancellation is offered online (profile JS blocks it).
- Bikes are released **4 minutes** before class if not claimed; late riders more than 10 minutes are not admitted.
- Soul Early fee (£10/bike) is never refunded.
- Reserving closes 30 minutes before class (terms).
- Waitlist: no published rules in terms or FAQ (SuperSoul members have priority). Site JS implies joining spends a credit up front, returned after the class if never promoted. Unproven.

## 10. Branding

- Wordmark: inline SVG in the page header (no stable public URL), `viewBox="0 0 356 48"`, one `<path>`, no `fill` attribute (inherits colour), true vector. Local copy: `/private/tmp/claude-501/s/685837132046/scratchpad/soulcycle/brand/logo-inline-signin-1.svg`.
- Square mark: the yellow spoked wheel, **raster only**: `https://soul-cdn.com/pss/72e9b1f/static/images/apple-touch-icon.png` (180×180 RGBA), `https://soul-cdn.com/assets/images/sc_home_icon.png` (120×120), `https://www.soul-cycle.com/favicon.ico` (16/32/48). Local copies in the same `brand/` folder. No vector mark found.
- Colours (from `main.css`): yellow `#FEE000` (primary buttons, text `#333`), near-black `#0A0A0A` / `#212121`, white, grey `#F8F8F8`, `#BABABA`, `#65656A`, red `#E02020`.
- Instructor photos: CloudFront URLs from the instructors page (`key_image_url`, `profile_image_url`).

## 11. Contract map for a `GymProvider`

| Method | SoulCycle | Confidence |
|---|---|---|
| `login` / `validateSession` / `refreshSession` | `GET /signin/` → `POST /login/`; probe with a cheap logged-in GET; renew via `sid`, fall back to re-login | High |
| `fetchTimetable` | Weekly HTML pages, public, parse `div.session` | High (read) |
| `fetchEventDetails` / layout | `select-bike` HTML (login) + `poll-availability` (public) | High |
| `fetchStudioLayout` | Seat map of any open class at studio 1103 (ids are per room) | High |
| `fetchMetadata` | Studios from `__APP_STATE__` / `regions.json`; instructors from the Next.js page; class types derived from the timetable | High |
| `findInstructorPhoto` | Instructors page `key_image_url`/`profile_image_url` | High |
| `getProfile` / `getCredits` / `getEligibility` | `__APP_STATE__.rider`, `rider_series`; `usable_credits` | Medium (non-empty series unseen) |
| `resolveBookingWindow` / `releaseAtFor` | Rolling weekly rule in section 5 (policy in `gyms.config.js`) | Medium |
| `bookSlot` | `POST /find-a-class/reserve-bike/` + nonce | Medium; blocked by emergency contact on the test account |
| `joinWaitlist` | `POST /find-a-class/join-waitlist/` | Low |
| `leaveWaitlist` | Likely `unreserve-class` | Low |
| `cancelBooking` | `POST /profile/unreserve-class/` | Medium |
| `getCancelPenalty` | Derive from class start vs 5 PM previous day (studio-local); no endpoint | Medium |
| `listBookings` / `listWaitlists` | Reserved-classes page | Low (populated DOM unseen) |
| `listBookingHistory` / `getMilestones` | History page; attended count in header | Low / Medium |
| `swapSpots` | None: cancel then rebook | n/a |
| Bundles/cart | Out of scope (payment) | n/a |

## 12. Blockers and open questions

1. ~~Emergency contact required~~ Resolved 2026-12-20: the test account now has a dummy contact (see §7). The post-contact `reserve-bike` retry is still pending: on 2026-12-20 02:05 London no `open` class was >48 h away (open horizon ended Mon 2026-12-21 20:30; everything later was `supersoul`, and `select-bike` for a supersoul class 302s to the studio page). Retry after the Mon 2026-12-21 12:00 London release, with a class starting after Tue 2026-12-22 12:00. No class was `full`, so the waitlist join was not attempted.
2. Account has 0 credits: `insufficientseries` shape, successful reserve JSON, reservation id source and populated reserved/history DOM are all uncaptured. A credit would need a purchase, which is out of bounds.
3. No full future class existed: waitlist join/leave and the `full` state are unobserved.
4. Release flip at Monday 12:00 London, BST handling and the sid sliding window need a later observation.
5. Mobile app API (Firebase `podium-production`) unexplored; not needed unless the web form-flow proves fragile.

## 13. Disproved earlier claims

- "Next.js / React micro-frontends hide a JSON schedule": **Disproved**; the schedule is plain PHP HTML. Next.js only serves marketing pages (`/instructors/`, `/faq/`, `/legal/`), which have their own `pssid` cookies and must not share the booking cookie jar.
- Login success as a "302 redirect": **Disproved**; it is HTTP 200 JSON (failure 401 JSON).
- Login `csrf_token` reusable: **Disproved**; single use.
- Static `data-class-id`/`data-capacity` rows on `/studios/uk-london/` showing availability: that page lists only the next ~10 classes and `data-capacity` was `0`; use the weekly page.
- `noncePool` "replenished by an endpoint": **Disproved**; replenished by response headers and fresh page loads.
