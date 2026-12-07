# Reference: structure, API routes, schema, env vars, feature status

Lookup tables. The code is authoritative; if a row here disagrees with it, fix the row.

<!-- Moved verbatim from AGENTS.md on 2026-12-06. One fact, one place: edit here, not in AGENTS.md. -->

## Project Structure

```
App/
├── server/                  # Express.js backend
│   ├── server.js            # Main server — routes, proxy, cart/checkout, SSE, rate limiters
│   ├── auth.js              # CodexFit login, JWT issuance, auto-relogin on 401
│   ├── db.js                # SQLite schema + CRUD (better-sqlite3, 31 tables)
│   ├── crypto.js            # AES-256-GCM encrypt/decrypt for credentials (env key required)
│   ├── scheduler.js         # Auto-book precision scheduler — queue-driven wake clock
│   │                        #   (WP-I), priority tiers, SSE
│   ├── poller.js            # Auto-upgrade polling + cancellation/window reminders; ticks the booking-sync loop
│   ├── booking-sync.js      # ★ T-B universal background booking sync: the ONLY background writer of booking_cache + waitlist_cache
│   ├── push.js              # Web Push (VAPID) notification fan-out service
│   ├── notifications.js     # Notification dispatch layer (5 types, per-user prefs)
│   ├── calendar.js          # iCalendar (.ics) feed generation, token auth, 3-hourly DB-only republish (no fetch; T-B)
│   ├── metrics.js           # C7-3 hand-rolled Prometheus registry + route-template HTTP middleware
│   ├── logger.js            # C7-3 structured JSON logger + request-log middleware (redacts by key; no bodies/headers/queries)
│   ├── admin.js             # Admin panel API router (user list, detail, priority tiers, delete)
│   ├── admin.html           # Standalone admin SPA served at /admin
│   ├── config.js            # Central env config (appName, publicHost) — single source of truth
│   ├── gyms.config.js       # ★ Gym registry — the single source of gym truth (URLs,
│   │                        #   headers, theme, capabilities, booking-window POLICY)
│   ├── routes-normalized.js # Gym-agnostic API surface (/api/timetable, /api/metadata,
│   │                        #   /api/book, …) — what the client should use
│   ├── providers/           # ★ Platform adapters — the ONLY gym-aware code
│   │   ├── base.js          #   GymProvider contract + Normalized* typedefs
│   │   ├── index.js         #   getProvider(gymId) → an adapter instance
│   │   ├── normalize.js     #   makeEvent/makeSlot/makeMetadata/… shape builders
│   │   ├── booking-window.js#   Policy evaluator (platform- AND gym-agnostic)
│   │   ├── codexfit.js      #   CodexFit protocol (Psycle's platform)
│   │   └── marianatek.js    #   MarianaTek protocol (JAB's platform)
│   ├── mock.js              # Dev-mode mock CodexFit API (the gym's devMock.email)
│   ├── mock-marianatek.js   # Dev-mode mock MarianaTek API (the gym's devMock.email)
│   ├── class-history.js     # ★ H-0 class-history store + sync (the ONLY reader/writer of class_history)
│   ├── teams.js             # ★ T-1 Teams membership core: the ONLY reader/writer of teams/team_members/team_join_requests (roles, invite tokens stored hashed, requests, limits, last-Captain guard)
│   ├── team-sharing.js      # T-1 per-Team share schema + D3 defaults; a MISSING key resolves to PRIVATE (opposite of capability flags)
│   ├── email.js             # ★ The ONLY module that sends mail (Resend via fetch; never throws; no-op without RESEND_API_KEY; no tracking; never logs key/tokens/links)
│   ├── account-email-tokens.js # ★ The ONLY reader/writer of account_email_tokens (30 min, single use, SHA-256 only; a new token supersedes older unused ones of that purpose)
│   ├── feedback.js          # Send Feedback: ONLY reader/writer of `feedback`; POST /api/feedback (5/hour/account, DB-counted), optional GitHub issue with NO email/user id, admin list
│   ├── teams-routes.js      # T-1 /api/teams/* + /api/privacy/sharing router and the invite rate limiters (per IP + per account)
│   ├── landing-events.js    # M step 3: ONLY reader/writer of landing_events + public /_a/pv, /_a/go routes (cookieless, daily-hash visitors)
│   ├── schedule-cache.js    # ★ Shared user-agnostic provider cache (SWR + single-flight)
│   ├── rate-limit-backoff.js # ★ Per-gym provider 429 backoff, shared by scheduler.js AND poller.js (C2-3/C2-3b)
│   ├── run-tests.js         # Test runner — discovers server/test-*.js by filename
│   └── test-*.js            # suites discovered by filename; see Documentation/TESTING.md
├── client/                  # Vite PWA frontend
│   ├── index.html           # SPA shell with 6 tab panels (Home first) + modals + iOS bottom nav
│   ├── src/
│   │   ├── main.js          # App init, auth, tab routing, push, theme, offline, pull-to-refresh, credit badge
│   │   ├── api.js           # API abstraction layer (all server calls)
│   │   ├── lib.js           # Shared utilities (gym-zone formatting, countdown, reads of the server-stamped releaseAt; no booking-window policy)
│   │   ├── nav-stack.js / nav-controller.js # ★ Back navigation: one stack per app, the ONLY history writer (sync vs iOS-standalone flat mode); ui/edge-swipe-back.js is the iOS edge swipe
│   │   ├── cache.js         # IndexedDB v2 wrapper (cache + api-responses stores);
│   │   │                    #   per-user key prefix + accountScopedKey() (C3-24 removed gymScopedKey)
│   │   ├── config.js        # Build-time + runtime app config (appName, publicHost via /api/config)
│   │   ├── styles.css       # Design tokens, light/dark parity (~7300 lines) — the only stylesheet loaded
│   │   ├── lib.test.js      # Client unit tests (vitest) — see Documentation/TESTING.md
│   │   ├── cache.test.js    # Gym-scoped cache-key isolation (WP-G)
│   │   ├── gym-context.js   # ★ Active gym's capabilities/theme/labels — what the UI gates on
│   │   ├── gym-context.test.js
│   │   ├── favourites.js    # ★ F-12 (gym-neutral favourites) pure helpers: slotOfEvent/favouriteId/isFavouriteIn (a favourite = gym + studio + weekday + start time in the class zone)
│   │   ├── favourite-heart.js # F-12 heart button markup; mobileHeartHtml renders ONLY for a favourited card
│   │   └── ui/
│   │       ├── home.js        # Home tab (first tab, default landing): registers the 8 widgets; W4 auto-book count real, rest placeholders (H-1, `workstream` (archived, in git history))
│   │       ├── widget-registry.js # registerWidget + per-widget loading/empty/error(retry) mounter; widgets fail independently
│   │       ├── home-routing.js # Pure default-tab rule: valid URL hash wins, else Home
│   │       ├── timetable.js   # Class timetable, filters, booking modal, quick-book, floor plan, mobile cards
│   │       ├── bookings.js    # My Bookings + Waitlists + Auto-Upgrade setup + edit-spots modal
│   │       ├── autobook.js    # Auto-Book queue, countdown, SSE stream, favourites, edit modal
│   │       ├── autoupgrade.js # Auto-Upgrade monitor list (rendered in Auto-Book tab)
│   │       ├── credits.js     # Buy Credits bundle cards, filters, in-app cart + Stripe checkout
│   │       ├── modal-nav.js   # ★ Mobile modal → full-screen page (openPage/closePage/pushLayer); REQUIRED for every modal
│   │       ├── settings.js    # Account / Your Gyms / About coordination + gym drawer actions
│   │       ├── gym-settings-section.js # Shared explicit-gym settings renderer
│   │       ├── favourites-pane.js # F-12 Settings > Favourites: all linked gyms' favourites by weekday (Mon-Sun), reusing the timetable's own rows via timetable.js renderEventRowsInto; no network of its own
│   │       ├── favourites-pane-model.js # pure grouping + next-upcoming-class resolution for that pane
│   │       ├── header-gyms-state.js # Pure state for the collapsible gym header: 5-gym threshold, total-progress wave, 5 s hold machine, chip-background fade (no DOM)
│   │       ├── header-gyms.js # DOM controller: ring + sliding chip strip, `headerGyms` setting (auto|always|never, ACCOUNT-scoped, server-validated)
│   │       ├── loading-skeleton.js # Shared timetable/card loading placeholders
│   │       ├── status-line.js # Polite aria-live status region for the Auto-Book SSE line (U2-3)
│   │       ├── spotmap.js     # Shared studio floor-plan editor (reused by bookings/timetable/settings/autobook/upgrade)
│   │       ├── tooltips.js    # Instructor + occupancy tooltips (hover + touch tap-to-toggle)
│   │       ├── onboarding.js  # First-run guided flow (intro → login → install (required in a mobile browser) → gyms → name → setup)
│   │       ├── pulltorefresh.js # Reusable pull-to-refresh for scroll containers
│   │       ├── credit-allowance.js # ★ The ONLY credit arithmetic — Infinity when unmetered
│   │       ├── credit-allowance.test.js
│   │       └── cards.js       # Shared SVG icons, discipline tags, gym BRAND assets
│   │                          #   (gymBrand/gymChip/renderGymRail), cleanClassName,
│   │                          #   shortSlotLabels, escapeHtml
│   └── public/
│       ├── manifest.json    # PWA manifest (name: templated from APP_NAME, default "Dibs", standalone, portrait)
│       ├── sw.js             # Service worker (push + offline cache, network-first shell, cache-first assets)
│       └── icons/            # App icons (128, 192, 512 — any + maskable)
├── Dockerfile               # Multi-stage build (client → server/public)
├── docker-compose.yml       # DEV twin: service/container `sweatassistant-dev`, tailnet bind 3005→3000, ./data → /data (app.db)
├── docker-compose.prod.yml  # PROD: service/container `sweatassistant`, no published port (tunnel → sweatassistant:3000 over `edge`)
├── deploy.sh                # oracle deploy to ~/services/sweatassistant-dev (default) or ~/services/sweatassistant (--prod, typed confirmation): rsync + `docker compose -f <file> up -d --build`; --print dry-runs
├── scripts/backup-sqlite.sh # nightly WAL-safe SQLite backups (installed on oracle as sweatassistant-backup-sqlite.sh)
└── package.json             # Root workspace (concurrently dev server + client)
```


## Server API Routes

```
# Public Config + Health (no auth)
GET    /api/config                # Returns { appName, publicHost, turnstileSiteKey|null } — needed before login to render UI
GET    /metrics                   # C7-3 Prometheus text metrics; Bearer METRICS_TOKEN or admin JWT (401/403 otherwise); aggregate labels only, bounds in metrics.js
GET    /api/account/email/pending     # (auth) { pending: {newEmail, expiresAt} | null }; DELETE cancels it
POST   /api/auth/not-me/preview       # { token } -> { email } (does not consume); POST /api/auth/not-me { token, turnstileToken } -> deletion request
GET    /api/health                # Liveness probe — 200 when heartbeats are fresh, 503 if degraded

# Admin Panel
GET    /admin                     # Serves admin.html (standalone admin SPA)
POST   /api/admin/login           # Verify ADMIN_PASSWORD, issue 1h admin JWT
GET    /api/admin/audit           # C7-3 audit log, newest first (?limit<=500&offset)
GET    /api/admin/users           # List all users with queue counts + priority
GET    /api/admin/users/:id       # Full user detail (profile, credits, bookings, queue, monitors, spot maps)
PUT    /api/admin/users/:id/priority  # Update a user's priority tier (1–999)
POST   /api/admin/users/:id/reset-password  # Generate a temp password (shown once); clears gym creds by default
POST   /api/admin/users/:id/link-gym  # Link a gym to a user (no credential verification — DB link only)
DELETE /api/admin/users/:id       # Delete user + all CASCADE data

# Auth
POST   /api/auth/login              # Login → CodexFit BFF, returns local JWT
GET    /api/auth/status             # Check local JWT validity
POST   /api/account/email           # C6-2: { newEmail, password } -> 200 { ok } (identical when the address is taken); 403 WRONG_PASSWORD, 400 INVALID_EMAIL/SAME_EMAIL, 429 EMAIL_CHANGE_RATE_LIMITED
POST   /api/auth/confirm-email      # C6-2: { token } (no auth) -> fresh { token, user } session; generic 400 INVALID_TOKEN
POST   /api/auth/verify-email       # { token } -> consume an emailed verify link (no auth; 400 INVALID_TOKEN for any bad/used/expired token)
POST   /api/auth/forgot             # { email } -> always 200 { ok: true }; mail only if the account exists (10/hour/IP, 3 tokens/hour/account)
POST   /api/auth/reset              # { token, password } -> { token, user, gymsReset } (signed in); 400 INVALID_TOKEN | WEAK_PASSWORD
GET    /reset-password              # (production) SPA shell, no-referrer + noindex; never acts on GET
POST   /api/account/verify-email/resend  # auth; { ok, sent } | { ok, alreadyVerified }; 429 VERIFY_EMAIL_RATE_LIMITED. /api/auth/status also returns emailVerified
POST   /api/auth/sse-ticket         # Mint a single-use 60 s ticket for GET /api/auto-book/stream?ticket= (replaces the JWT in the URL)
DELETE /api/auth/me                 # Delete all user data (account, creds, queue, prefs, push)

# Normalized gym-agnostic API (WP-N1/D9) — WHAT NEW CODE SHOULD USE
# Every route below returns Normalized* shapes (see providers/base.js) and works
# for any gym. Backed by routes-normalized.js → a provider adapter.
GET    /api/timetable               # NormalizedEvent[] (releaseAt stamped per event)
GET    /api/metadata                # { locations, studios, instructors, classTypes }
GET    /api/events/:id              # { event, slots, objects, maxBookableSlots }
GET    /api/studios/:id/layout      # { slots, objects } — empty slots = no floor map
GET    /api/bookings                # NormalizedBooking[]
GET    /api/waitlists               # NormalizedBooking[]
GET    /api/attendance-totals       # Official attended total + this week/month/year + milestones (gyms with capabilities.attendanceTotals; 501 otherwise)
GET    /api/history                 # H-0: past classes for the gym in x-gym-id (+ sync state + topInstructors); ?days&limit&top
GET    /api/profile                 # NormalizedProfile
GET    /api/credits                 # Credit inventory (empty for membership-based gyms)
GET    /api/cancel-penalty/:id      # Whether cancelling incurs a penalty
POST   /api/book                    # NormalizedBookingResult
POST   /api/cancel
POST   /api/swap                    # Atomic spot swap (gyms with capabilities.atomicSwap)
POST   /api/waitlist/join
POST   /api/waitlist/leave

# Capability-gated provider extras (WP-D9). The raw /api/proxy passthrough is
# GONE — no client code can name a provider's own URL. A feature only one
# platform has gets a NAMED route gated on the gym's capability flag (501
# CAPABILITY_UNSUPPORTED otherwise), never a passthrough.
# (REMOVED 2026-09-14 — its last callers became the capability-gated routes below.)
GET    /api/bundles                 # Credit packs (gyms with capabilities.creditPurchase)
PUT    /api/bookmarks/:identifier   # Save a class (gyms with capabilities.bookmarks)
DELETE /api/bookmarks/:identifier

# Favourites (F-12) — the client uses these for EVERY gym; native bookmarks where capabilities.bookmarks, else local table
GET    /api/favourites              # { gymId, native, favourites: [{ id, studioId, dayOfWeek, startTime, …labels }] }
PUT    /api/favourites              # Save a recurring slot { studioId, dayOfWeek, startTime, …labels } (idempotent)
DELETE /api/favourites/:id          # id = studioId+"0000"+dayOfWeek+"0000"+HHmm
POST   /api/profile/update          # Profile Explorer's hidden edit mode

# Gyms (multi-gym)
GET    /api/gyms                    # Public catalogue of configured gyms + capability flags
GET    /api/my-gyms                 # Gyms THIS account is linked to + activeGymId
POST   /api/my-gyms/active          # Persist the user's gym choice (403 if unlinked/disabled/unknown)
POST   /api/my-gyms/link            # Link a gym, or re-authenticate a stale credential (same op)
DELETE /api/my-gyms/:gymId          # Unlink a gym; the SA account survives (D4)
POST   /api/account/password        # Change the Sweat Assistant password (independent of any gym)

# Account setup (no auth)
POST   /api/auth/signup             # Create an SA account (no gym attached) — returns { token, needsGym }
# NOTE: no recovery endpoints — the gym-login mechanism was removed (see above)

# Auto-Book
GET    /api/auto-book               # List user's auto-book queue
POST   /api/auto-book               # Add to auto-book queue
PUT    /api/auto-book/:id           # Update auto-book preferences
DELETE /api/auto-book/:id           # Remove from auto-book queue
POST   /api/simulate-release        # Debug: force-execute all pending bookings now
GET    /api/auto-book/stream        # SSE: real-time auto-book execution status (?ticket=; legacy ?token= for one more release)

# Auto-Upgrade
GET    /api/auto-upgrade            # List user's auto-upgrade monitors
POST   /api/auto-upgrade            # Set up auto-upgrade
PUT    /api/auto-upgrade/:id        # Update auto-upgrade
DELETE /api/auto-upgrade/:id        # Cancel auto-upgrade

# Settings & Preferences
GET    /api/settings                # Get user settings
PUT    /api/settings                # Update user settings
GET    /api/studio-preferences      # Get all studio preference maps
PUT    /api/studio-preferences/:id  # Update studio preference map

# Calendar Feed
GET    /api/calendar/:token.ics     # Public-by-token iCalendar feed
GET    /api/calendar/status         # Feed status, links, last-generated timestamp
POST   /api/calendar/enable         # Enable feed, generate/rotate token, rebuild snapshot
POST   /api/calendar/disable        # Disable feed, revoke token
POST   /api/calendar/rotate         # Rotate token + republish snapshot
POST   /api/calendar/refresh        # Debounced async refresh

# Backup & Migration
GET    /api/config/export           # Export all preferences as JSON
POST   /api/config/import           # Import preferences from JSON

# Cart (Legacy BFF Endpoints - Upstream migrating to CodexFit v2)
POST   /api/cart/add-bundle/:id     # Add bundle to cart (legacy v1 fallback)
POST   /api/cart/checkout/init/:bundleId  # In-app checkout step 1: add bundle + list saved cards
POST   /api/cart/checkout/confirm         # In-app checkout step 2: place order, poll Stripe, return status
# Upstream CodexFit v2 API: POST /api/customer/v2/cart/{uuid}/lines, POST .../finalise

# Push Notifications
GET    /api/push/vapid-public-key   # Get VAPID public key
POST   /api/push/subscribe          # Register push subscription
POST   /api/push/unsubscribe        # Unregister push subscription by endpoint
POST   /api/push/test               # Send generic test push
POST   /api/push/test/:type         # Send typed sample notification (debug)

# Notifications & Sync
POST   /api/notify/booking-success  # Client reports manual/quick booking → server fans out push
POST   /api/bookings/sync           # Client pushes bookings to warm server reminder cache

# Teams (T-1 membership core; teams-routes.js -> teams.js). Any authz failure for a
# non-member (unknown Team, bad/rotated/disabled token) is 404, never 403; a member
# asking for a Captain-only action on their own Team is 403. Payloads carry no user
# id, email or gym identity: members are addressed by memberRef. No class data yet (T-2).
GET    /api/teams                   # My Teams (name, emoji, role, memberCount, paused, pinned; pinned first; no pending counts)
POST   /api/teams                   # Create { name<=40, emoji?, share? } -> 201 { team, inviteToken } (token shown once)
GET    /api/teams/:id               # Team + members (memberRef, name, colourIndex, isCaptain) + my role + my share/pause
PATCH  /api/teams/:id               # Captain: { name, emoji, competitionEnabled }
DELETE /api/teams/:id               # Captain: delete
POST   /api/teams/:id/invite/rotate # Captain: new link token (old links die)
PUT    /api/teams/:id/invite        # Captain: { enabled }
GET    /api/teams/invite/:token     # Preview: { name, emoji, myRequestStatus: none|pending|member|notMember|expired } ONLY (declined/blocked/removed all read notMember) (rate limited per IP + account)
POST   /api/teams/invite/:token/request   # { share } -> pending (idempotent; 10/hour/account)
DELETE /api/teams/invite/:token/request   # Withdraw
GET    /api/teams/:id/requests      # Captains only (members 403, non-members 404)
POST   /api/teams/:id/requests/:rid # { decision: approve|decline|block } (TEAM_FULL at 16)
PUT    /api/teams/:id/pin           # { pinned } per-member; max 2, only when in more than 3 Teams (409 PIN_LIMIT)
PUT    /api/teams/:id/me            # { share (patch), pause: 24h|7d|indefinite|null }
DELETE /api/teams/:id/me            # Leave (last Captain leaving promotes the longest-standing member)
PUT    /api/teams/:id/members/:memberRef  # Captain: { captain } (LAST_CAPTAIN guard)
DELETE /api/teams/:id/members/:memberRef  # Captain: remove
GET    /api/privacy/sharing         # "Who can see my classes": every Team, its share + pause, my pending requests

# Send Feedback (server/feedback.js; UI: Settings > Send Feedback, client/src/ui/feedback.js)
POST   /api/feedback                # { type: bug|gym|feature|general, title<=120, message<=5000, email?, build? } -> 201 { id }; 400 INVALID_FEEDBACK { errors }; 429 FEEDBACK_RATE_LIMITED (5/hour/account). Always stored; a GitHub issue is ALSO filed when GITHUB_FEEDBACK_TOKEN + GITHUB_FEEDBACK_REPO are set (title "[<Type>]: <title>", labels bug|gym-request|enhancement|question + feedback; body sections ### Type / Title / Message / Follow-up / Context, member text passed through `neutralise()` so @mentions, #123/GH-123 refs, headings, rules, fences and HTML cannot ping, link, close or break anything; template mirrored in `.github/ISSUE_TEMPLATE/feedback.md`). The issue NEVER carries the follow-up email, account email, user id or raw user agent (only "Email provided: yes/no (see admin feedback `#id`)" and an OS/browser summary); a GitHub failure/timeout (8 s) never fails the submission
GET    /api/whats-new               # Latest published What's New post this account has not dismissed: { announcement | null } (server/announcements.js)
POST   /api/whats-new/:id/dismiss   # Idempotent per-account dismissal (404 unknown/unpublished)
GET|POST /api/admin/whats-new, PATCH /:id, POST /:id/publish|unpublish  # Admin JSON; see accounts-security.md "What's New"
GET    /api/admin/feedback          # Admin: submissions newest first, incl. follow-up email (?limit<=500&offset)
GET    /t/:token                    # (production) SPA shell with GENERIC Open Graph tags + Referrer-Policy: no-referrer
```


## SQLite Schema (31 tables)

| Table | Purpose | Key columns |
|-------|---------|-------------|
| `users` | SA account identity | `email` (**the SA login, never a gym's**), `password_hash` (scrypt, the SA credential — D4), `active_gym_id` (last-selected gym), plus vestigial dual-written `encrypted_password`/`jwt`/`priority`/`display_name`/`profile_json`/`calendar_token` columns that `user_gyms` superseded in WP-D3 |
| `gyms` | Registry mirror of `gyms.config.js` | `id`, `name`, `provider`, `enabled`. Synced from the config on every boot — the **config file is authoritative**, this exists for referential integrity + admin display |
| `user_gyms` | One row per (account, gym) link — the real source of truth for auth/session/priority/calendar since WP-D3 | `gym_email` (**that gym's login, distinct from `users.email` — D5**), `encrypted_password`, `session_json` (AuthSession incl. refresh token), `calendar_token`, `priority`, `status`, `UNIQUE(user_id, gym_id)` |
| `auto_bookings` | Auto-book queue + history | `event_id`, `preferences` (JSON), `status`, `executed_at`, `studio_id`, `group_name` |
| `auto_upgrades` | Auto-upgrade monitors | `event_id`, `booking_id`, `current_slot_id`, `preferences` (JSON), `status`, `upgraded_slot_id`, `studio_id`, `original_slot_id` |
| `studio_preferences` | Shared spot maps | `studio_id`, `preferences` (JSON: `{preferredSlots[], preferredRows[]}`), `UNIQUE(user_id, studio_id)` |
| `settings` | Per-**gym** settings | `gym_id`, `preferences` (JSON blob — the gym-scoped keys: detectedBookingOffset, cartInstanceId, calendar, autoBookFavourites…), `UNIQUE(user_id, gym_id)` |
| `account_settings` | Per-**account** settings (WP-D6) | `preferences` (JSON blob — `ACCOUNT_SCOPED_SETTING_KEYS` only: notifications, debugMode, autoUpgrade*, prefetchWeeks, theme). Merged with the gym row by `getUserSettings()` |
| `push_subscriptions` | Web Push endpoints | `subscription` (JSON string) |
| `booking_cache` | Upcoming bookings per (user, gym), refreshed by `booking-sync.js` (+ client push) | `booking_id`, `event_id`, `start_at`, `slot_label`, `duration_min`, `location_address`, `UNIQUE(user_id, booking_id)` |
| `waitlist_cache` | Waitlists per (user, gym), refreshed by `booking-sync.js` | `event_id`, `start_at`, `studio_id`, `location_address`, `UNIQUE(user_id, event_id)` |
| `class_history` | H-0 past classes, one row per (user, gym, provider booking id), normalized fields only (`status`: attended/unconfirmed/late-cancel/cancelled/no-show/class-cancelled; `start_ts` epoch ms for range queries). Written ONLY via `server/class-history.js`; shaped for C8-1 to adopt | `gym_id` NOT NULL, `booking_id`, `instructor_id/name`, `start_at`, `UNIQUE(user_id, gym_id, booking_id)` |
| `class_history_sync` | Per (user, gym) last-synced time/error/row count | `last_synced_at`, `last_error`, PK `(user_id, gym_id)` |
| `booking_sync_state` | T-B: per (user, gym) booking/waitlist sync time ("Updated 3 h ago"), last attempt, last error. Written only by `booking-sync.js` | `last_synced_at`, `last_attempt_at`, `last_error`, PK `(user_id, gym_id)` |
| `landing_events` | M step 3 landing analytics (pageview/cta/open). No user id, no IP: `visitor_hash` is a daily-rotating hash. Written/read ONLY via `server/landing-events.js`; purged after 13 months (poller cron 03:40) | `ts`, `type`, `referrer_host`, `country`, `device`, `utm_campaign`, `cta_src`, `is_bot` |
| `favourites` | F-12 gym-neutral favourites for gyms without native bookmarks (Psycle uses native; capability `bookmarks`). One row per recurring slot | `gym_id` NOT NULL, `studio_id`, `day_of_week` (Sun=0), `start_time` HHmm (class-local), display labels, `UNIQUE(user_id, gym_id, studio_id, day_of_week, start_time)` |
| `sent_notifications` | Notification dedupe | `dedupe_key`, `UNIQUE(user_id, dedupe_key)` |
| `calendar_classes` | Per-user calendar event rows | `event_id`, `start_at`, `class_name`, `slot_label`, `status`, `upgrade_note`, `sequence`, `content_hash`, `UNIQUE(user_id, event_id)` |
| `calendar_snapshots` | Generated .ics per user | `ics`, `etag`, `class_count`, `generated_at` (PK `user_id`) |
| `admin_audit_log` | C7-3 admin action audit trail (append-only; never holds passwords/tokens; no FK so `user.delete` rows survive) | `ts`, `actor`, `action`, `target_user_id`, `ip`, `detail` (JSON, key-redacted) |
| `teams` | T-1 Teams. Random text id; only `server/teams.js` reads/writes | `invite_token_hash` (SHA-256 of the 128-bit link token; the raw token is never stored), `invite_enabled`, `name`, `emoji`, `competition_enabled`, `created_by` (FK SET NULL) |
| `team_members` | T-1 one row per (Team, account) | `member_ref` (per-Team opaque handle; the only member id in payloads), `is_captain`, `colour_index` (unique per Team, palette 16), `share_json` (`team-sharing.js`), `paused_until`, `joined_at`; `UNIQUE(team_id, user_id)`, cascades from `teams` and `users` |
| `team_join_requests` | T-1 join requests | `status` (pending/approved/declined/withdrawn/expired), `blocked` (stored as declined), `share_json` (consent, applied on approval), `created_at`, `decided_by`, `decided_at`; 7-day decline cooldown, 14-day expiry |
| `feedback` | Send Feedback submissions. Written/read ONLY via `server/feedback.js`; cascades on account delete | `user_id`, `type`, `title`, `message`, `email` (optional follow-up, admin-only, never sent to GitHub), `app_version`, `client_build`, `platform`, `user_agent`, `created_at`, `github_issue_number`/`github_issue_url`/`github_error` |
| `account_email_tokens` | One-time emailed links (verify now; reset / email_change later). Only `account-email-tokens.js` touches it; cascades on account delete | `user_id`, `purpose`, `token_hash` (SHA-256; raw token never stored), `new_email`, `expires_at`, `used_at` (consumed or superseded), `created_at` |
| `account_deletion_requests` | "I did not create this account" requests. Written/read ONLY via `server/account-deletion-requests.js`; no IP | `user_id` (SET NULL), `email` (masked once done), `source`, `status` open/done, `github_issue_*` |
| `server_kv` | Key-value store | `jwt_secret`, `vapid_public_key`, `vapid_private_key`, `locations_json`, `studio_name_map` |


- **Schema is one canonical `CREATE TABLE` block (2026-10-07)**: the WP-D1/D2/D6 migrations, `ensureColumn` calls, the `DEFAULT 'psycle-london'` DDL defaults, `backfillUserGyms`/`backfillGymEmails` and the rebuild-and-drop-default machinery are deleted; every per-gym table is born with `gym_id NOT NULL` and no default (including `auto_bookings`/`auto_upgrades`, which were nullable before). A DB created by an older build is not supported: recreate it. The three settings-scope data migrations (`migrateAutoUpgradeSettingsScope`, `migrateCalendarSettingsToAccountScope`, `migrateAutoBookPausedToAccountScope`) remain as no-ops on a fresh DB.

## Environment Variables

| Variable | Used by | Purpose |
|----------|---------|---------|
| `PORT` | `server.js` | HTTP server port (default 3000) |
| `NODE_ENV` | `server.js` | If `production`, serves SPA static files |
| `DB_PATH` | `db.js` | SQLite database file path (Docker: `/data/app.db`) |
| `JWT_SECRET` | `secrets.js` → `auth.js`, `admin.js` | Root secret for user session JWTs; the admin-session secret is HMAC-derived from it. **Set it in production** (otherwise generated into `server_kv`, so into the DB and its backups). Changing it logs everyone out once. |
| `ENCRYPTION_KEY` | `crypto.js` | **Required** (server exits if absent). Any string works (key = sha256 of it); 32 bytes (`openssl rand -hex 32`) is recommended and anything weaker logs a warning. Master key for AES-256-GCM (gym passwords, and `user_gyms.session_json` under the `s2:` prefix). No DB fallback. Never change it on a live DB. |
| `VAPID_PUBLIC_KEY` | `push.js` | VAPID public key for Web Push (auto-generated + DB-stored fallback) |
| `VAPID_PRIVATE_KEY` | `push.js` | VAPID private key for Web Push (auto-generated + DB-stored fallback) |
| `VAPID_EMAIL` | `server/config.js` → `push.js` | `mailto:`/`https://` VAPID contact. **Required when `NODE_ENV=production`** (startup error otherwise); dev falls back to an inert localhost value. |
| `RATE_LIMIT_TEST_FORCE` | `routes-normalized.js` | Test-only: enables the production-only read/refresh limiters so suites can assert 429s. |
| `LOG_LEVEL` | `logger.js` | `debug`/`info`/`warn`/`error` (default `info`). `debug` adds a line per upstream provider call (gym, method, path, status, durationMs) and health/static request lines. `LOG_PRETTY=1` indents the JSON. |
| `METRICS_TOKEN` | `server.js` | Bearer token for `GET /metrics` (Prometheus text). Alternative: a valid admin session JWT. If neither this nor `ADMIN_PASSWORD` is set, `/metrics` returns 503; it is never unauthenticated. |
| `ADMIN_PASSWORD` | `admin.js` | Password for admin panel login. If absent, all `/api/admin/*` routes return 503. |
| `APP_NAME` | `server/config.js` → all server modules + client via `/api/config` | App display name (default `Dibs`, renamed from Sweat Assistant 2026-10-24; host .env files set `Dibs Dev` / `Dibs Experiment`, defined ONLY in `config.js`). `index.html`, `manifest.json`, `sw.js` and `admin.html` carry the placeholder `__APP_NAME__`, templated per request (`server.js sendTemplated`; the `template-app-name` Vite plugin in dev). Never hardcode the name; `test-no-hardcoded-app-name.js` enforces it. |
| `TURNSTILE_SITE_KEY` | `server/turnstile.js` -> `/api/config` | Public Cloudflare Turnstile site key for `/not-me`. Production needs it together with the secret or the feature is unavailable (503). |
| `TURNSTILE_SECRET_KEY` | `server/turnstile.js` | Server-side siteverify secret. Never logged or sent to the client. Unset outside production = Cloudflare's always-pass test pair. |
| `GITHUB_FEEDBACK_TOKEN` | `server/feedback.js` | Optional. Fine-grained PAT for ONE repo with Issues: read/write only. With `GITHUB_FEEDBACK_REPO`, each Send Feedback submission is also filed as an issue. Never logged. |
| `GITHUB_FEEDBACK_REPO` | `server/feedback.js` | Optional. `owner/name` of the repo that receives feedback issues. Unset (either var) = DB only. |
| `RESEND_API_KEY` | `server/email.js` | Optional. Resend API key; unset = every email feature is a silent no-op. Never logged. |
| `EMAIL_FROM` | `server/config.js` → `email.js` | Optional sender, default `${APP_NAME} <hello@mail.dibs.fit>`. |
| `EMAIL_REPLY_TO` | `server/config.js` → `email.js` | Optional Reply-To sent as `reply_to` on every account mail, default `hello@dibs.fit` (answered by the hello-autoreply Worker); an empty value disables it. |
| `PUBLIC_ORIGIN` | `server/config.js` → `email.js` | Optional origin for links in mail; default `https://$PUBLIC_HOST` (`http://localhost:5173` when PUBLIC_HOST is the bare `localhost`). |
| `PUBLIC_HOST` | `server/config.js` → `calendar.js`, client via `/api/config` | Public domain for calendar feed URLs, UIDs and the CORS allowlist. **Required when `NODE_ENV=production`** (startup error otherwise); dev falls back to `localhost`. See `.env.example`. |
| `CORS_ORIGINS` | `server/config.js` → `server.js` | Comma-separated browser-origin allowlist for CORS. Defaults to `https://$PUBLIC_HOST` + `http://$PUBLIC_HOST`. |

## Feature Implementation Status

| Feature | Status | Notes |
|---------|--------|-------|
| **Login/Auth** | ✅ Functional | Server BFF + JWT, direct login + auto-relogin on 401 |
| **Home** | ⚠️ Shell only | First tab and default landing (valid hash still wins). Widget framework + 8 widgets; only W4 (auto-book count) is real, the rest are "coming soon" placeholders (`H` (archived, in git history), formerly F-10) |
| **Timetable** | ✅ Functional | Filters, date carousel, status badges, IndexedDB 4hr TTL cache |
| **Studio Floor Plan** | ✅ Functional | Occupancy tooltip + booking modal with spot selection |
| **Instructor Tooltip** | ✅ Functional | Hover tooltip (1s delay) + touch tap-to-toggle; Instagram/Spotify links |
| **Quick Book** | ✅ Functional | One-click if prefs exist, else opens floor-plan modal |
| **Auto-Book** | ✅ Functional | Server-side precision scheduler + priority tiers + SSE live status stream |
| **Auto-Upgrade** | ✅ Functional | Server-side cron + 12h/1h cutoff + auto-register after booking |
| **My Bookings** | ✅ Functional | Penalty warning, double-click confirm, auto-upgrade toggle per row |
| **Waitlists** | ✅ Functional | Join from timetable, leave from bookings, double-click confirm |
| **Bookmarks** | ✅ Functional | Native CodexFit bookmarks, "favourites only" filter |
| **Buy Credits** | ✅ Functional | Bundle cards, 8 filters, two-click cart → in-app Stripe checkout (website fallback for 3DS) |
| **Settings** | ✅ Functional | Send Feedback (accent row, form -> POST /api/feedback) / General / Notifications / Account / Your Gyms / About, plus **one sidebar entry per linked gym**. Your Gyms is a connection table (health + last authenticated). No drawer, no gym switcher. |
| **Debug Mode** | ✅ Functional | Per-class debug modal, debug log terminal, simulate release |
| **Push Notifications** | ✅ Functional | VAPID, 5 types, per-user prefs, auto-generated keys, click deep-linking, open-app auto-refresh |
| **Config Export/Import**| ✅ Functional | JSON configuration backup and restore |
| **Smart Caching** | ✅ Functional | Account-scoped unified timetable cache paints first, then metadata/action/timetable data refresh in the background; normalized API responses remain user+gym scoped |
| **Prefetch Weeks Setting**| ✅ Functional | 1-8 weeks dropdown in Settings |
| **Multi-slot Booking** | ✅ Functional | Qty selector in quick-book + auto-book modal; multi-spot selection in simple book mode |
| **Spot Map Editor** | ✅ Functional | Shared map editor in Settings, reused by all booking flows |
| **Profile Explorer** | ✅ Functional | Categorized CodexFit profile viewer + Konami-code edit mode |
| **Notification Prefs** | ✅ Functional | Per-type toggles + scope/timing dropdowns |
| **Cancellation Reminders**| ✅ Functional | 24h/14h before class, deduped, reads booking cache |
| **Booking Window Reminder**| ✅ Functional | 1hr before Monday release, contextual tip |
| **SSE Live Status** | ✅ Functional | Real-time auto-book execution updates via Server-Sent Events |
| **Booking Cache Sync** | ✅ Functional | T-B: server refreshes every account's bookings + waitlists for every enabled gym in the background (see Architecture Constraints); the client may also push what it fetched |
| **Calendar Feed** | ✅ Functional | Per-**account** .ics feed spanning every linked gym (webcal/Google), token auth, built from the background booking sync, VALARM, Europe/London VTIMEZONE |
| **First-run Onboarding** | ✅ Functional | guided flow (intro → login → install (required in a mobile browser) → gyms → name → setup) |
| **Offline Support** | ✅ Functional | SW network-first shell + cache-first assets, offline banner, button disabling |
| **Pull-to-refresh** | ✅ Functional | Reusable pull-to-refresh on scroll containers (timetable, bookings, auto-book) |
| **Theme Toggle** | ✅ Functional | Auto/Light/Dark segmented control, persisted to localStorage |
| **Admin Panel** | ✅ Functional | Standalone SPA at /admin, user list/detail, priority-tier editing, delete |
| **Rate Limiting & Quotas**| ✅ Functional | 3 per-user limiters + auto-book (15) / auto-upgrade (10) quotas |
| **Auto-Book Favourites** | ⚠️ Incomplete | UI saves favourite list to settings, but server doesn't auto-populate queue from it |
| **.ics File Download** | ❌ Not Planned | A live calendar *feed* is provided instead of a one-off file download |


- **Auto-Book Favourites incomplete** — The Auto-Book tab has a "♥ Auto-Book Favourites" modal that saves `autoBookFavourites` (a list of bookmark identifiers) to user settings, but nothing in `scheduler.js` consumes this list to auto-create queue entries each week. The auto-sync logic for autoBookFavourites has not yet been built.

## Dev mode mocks

Server runs on port 3000. Vite dev server proxies `/api` to `localhost:3000`.

**Dev mode**: two mock gyms, one per platform.
- **The dev mock is declared per gym in `gyms.config.js` as `devMock: { email }`** and reached only through the adapter hooks `provider.isMockLogin(email)` / `provider.isMockUser(user, session)` + `provider.mockToken` (never a dev email compared in core code — `test-no-gym-privilege.js` bans it). Logging in to the app as any gym's `devMock.email` (non-production only) creates a gym-less account and links every enabled gym that declares one. `server/dev-setup-gym.js` (formerly `dev-setup-jab.js`) scripts a second-gym smoke test.
- `dev@psycle.com` (any password) → `mock.js`, the CodexFit mock: 4 locations, 4 studios, 28 classes, 3 bundles. No mock for booking/waitlist/cancel actions.
- `dev@jabboxing.mock` → `mock-marianatek.js`, the MarianaTek mock, reached via `linkGymAccount`. Unlike the CodexFit mock it **does** cover the write paths (book/cancel/waitlist/swap), because the live JAB test account has no credits to exercise them with.
