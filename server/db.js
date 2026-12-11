const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const { encryptV2, decryptV2, isV2 } = require('./crypto');
const { spotCopy } = require('./providers/spot-map');

const dbPath = process.env.DB_PATH || path.join(__dirname, 'sqlite.db');

// Ensure database directory exists
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

const teamPokeSchema = (table) => `
  -- Per-Team poke ledger. Recipients are captured atomically at send time.
  CREATE TABLE IF NOT EXISTS ${table} (
    id TEXT PRIMARY KEY, team_id TEXT NOT NULL, sender_id INTEGER NOT NULL,
    request_key TEXT NOT NULL, day_key TEXT NOT NULL, sticker TEXT NOT NULL,
    sender_name TEXT NOT NULL, sent_at TEXT NOT NULL, expires_at TEXT NOT NULL,
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(sender_id, request_key), UNIQUE(sender_id, team_id, day_key)
  );
`;

// Initialize schema
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    encrypted_password TEXT NOT NULL,
    jwt TEXT,
    jwt_expires_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    -- The account's OWN scrypt password hash (Decision D4), independent of any gym's.
    password_hash TEXT,
    -- Last-selected gym. NULL = never chose; resolution then uses the sole linked gym.
    -- Deliberately NOT a foreign key: a stale value must degrade to the fallback chain.
    active_gym_id TEXT,
    priority INTEGER DEFAULT 100,
    display_name TEXT,
    profile_json TEXT,
    profile_synced_at TEXT,
    last_seen_at TEXT,
    calendar_token TEXT,
    -- JWT revocation (security audit part 2): bumped on password change, admin reset
    -- and account deletion. A token whose tv claim differs is rejected. 0 = never
    -- bumped, in which case pre-existing tokens with no tv claim stay valid.
    token_version INTEGER NOT NULL DEFAULT 0,
    -- Account email verification ("verify, don't block"): NULL = unverified. Every row that
    -- existed when the column was added is stamped verified by the one-time migration below.
    email_verified_at TEXT,
    -- Demo fixture account (server/scripts/seed-team-fixtures.js): looks like a member
    -- but the server never contacts a gym for it and nobody can log in as it.
    is_fixture INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS auto_bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    event_id INTEGER NOT NULL,
    class_name TEXT,
    instructor_name TEXT,
    studio_name TEXT,
    location_name TEXT,
    start_at TEXT,
    preferences TEXT NOT NULL, -- JSON string
    status TEXT DEFAULT 'pending', -- pending, success, failed, waitlist
    execution_message TEXT,
    executed_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    gym_id TEXT NOT NULL,          -- no default on purpose: a forgotten gym is an error, not a guess
    studio_id INTEGER,
    group_name TEXT,               -- event-type group (e.g. "RIDE") for notifications
    release_at TEXT,               -- booking-open instant captured at queue time (WP-D8)
    instructor_image_url TEXT,
    duration_min INTEGER,          -- for competing-booking overlap detection (C5-3)
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  -- Per-person Auto-Book outcomes. A successful primary or named guest is
  -- durable so a retry can reconcile instead of recharging/rebooking them.
  CREATE TABLE IF NOT EXISTS auto_booking_participants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    auto_booking_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    gym_id TEXT NOT NULL,
    event_id TEXT NOT NULL,
    participant_key TEXT NOT NULL,
    participant_type TEXT NOT NULL CHECK(participant_type IN ('self', 'guest')),
    guest_email TEXT,
    guest_name TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'success', 'failed', 'unknown')),
    booking_id TEXT,
    slot_id TEXT,
    failure_code TEXT,
    failure_message TEXT,
    attempted_at TEXT,
    resolved_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(auto_booking_id, participant_key),
    FOREIGN KEY (auto_booking_id) REFERENCES auto_bookings(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS auto_upgrades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    event_id INTEGER NOT NULL,
    booking_id INTEGER NOT NULL,
    current_slot_id INTEGER NOT NULL,
    class_name TEXT,
    instructor_name TEXT,
    studio_name TEXT,
    location_name TEXT,
    start_at TEXT,
    preferences TEXT NOT NULL, -- JSON string (preferredSlots, keepOriginalOnCutoff)
    status TEXT DEFAULT 'active', -- active, upgraded, stopped, paused_no_credits, paused_disabled, cutoff_booked
    status_message TEXT,
    upgraded_slot_id INTEGER,
    upgraded_at TEXT,
    new_booking_id INTEGER,
    last_checked_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    gym_id TEXT NOT NULL,
    studio_id INTEGER,
    group_name TEXT,
    original_slot_id INTEGER,      -- first-booked slot, set once, for "originally bike 40"
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  -- Group Auto-Upgrade: the reservations a multi-seat monitor moves TOGETHER.
  -- Additive (CREATE IF NOT EXISTS), so existing DBs gain it with no migration. A
  -- monitor with no rows here is the legacy single-seat monitor. This set is the
  -- ONLY authority on which bookings a group move may cancel.
  CREATE TABLE IF NOT EXISTS auto_upgrade_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    upgrade_id INTEGER NOT NULL,
    booking_id INTEGER NOT NULL,
    slot_id TEXT NOT NULL,
    original_slot_id TEXT,
    is_guest INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (upgrade_id) REFERENCES auto_upgrades(id) ON DELETE CASCADE,
    UNIQUE(upgrade_id, booking_id)
  );

  CREATE TABLE IF NOT EXISTS studio_preferences (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    gym_id TEXT NOT NULL,
    studio_id INTEGER NOT NULL,    -- a PROVIDER id: unique only within a gym
    preferences TEXT NOT NULL, -- JSON string
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (gym_id) REFERENCES gyms(id),
    UNIQUE(user_id, gym_id, studio_id)
  );

  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    gym_id TEXT NOT NULL,
    preferences TEXT NOT NULL, -- JSON string
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (gym_id) REFERENCES gyms(id),
    UNIQUE(user_id, gym_id)
  );

  -- Account-scoped settings (WP-D6). The "settings" table above is per-GYM; this
  -- holds the keys that belong to the person rather than to any one gym, so a
  -- gym switch does not reset your notification preferences. See
  -- ACCOUNT_SCOPED_SETTING_KEYS in this file for what lives here, and why the
  -- split defaults the OTHER way. (No backticks in here: this whole schema is a
  -- JS template literal.)
  CREATE TABLE IF NOT EXISTS account_settings (
    user_id INTEGER PRIMARY KEY,
    preferences TEXT NOT NULL, -- JSON string
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS push_subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    subscription TEXT NOT NULL, -- JSON string
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS server_kv (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  -- Cached snapshot of a user's upcoming bookings, used to fire cancellation
  -- reminders locally without hammering the CodexFit API. Populated by client
  -- sync (free), the proxy booking hook, and an infrequent discovery poll.
  CREATE TABLE IF NOT EXISTS booking_cache (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    gym_id TEXT NOT NULL,
    booking_id INTEGER NOT NULL,
    event_id INTEGER,
    start_at TEXT,
    class_name TEXT,
    group_name TEXT,
    instructor_name TEXT,
    studio_name TEXT,
    location_name TEXT,
    slot_label TEXT,
    synced_at TEXT DEFAULT CURRENT_TIMESTAMP,
    duration_min INTEGER,
    location_address TEXT,
    -- T-2: who wrote the row. 'server' = booking-sync.js read it from the gym; 'client' =
    -- only the member's own client pushed it (POST /api/bookings/sync). Team projections
    -- show server rows only. Default 'client' so an unmarked row is never shared.
    origin TEXT NOT NULL DEFAULT 'client' CHECK (origin IN ('server', 'client')),
    -- T-2: set when a started server row is kept although the gym's latest list omits it
    -- (started, or late-cancelled). Teams show such a row only once class_history confirms it.
    missing_since TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (gym_id) REFERENCES gyms(id),
    UNIQUE(user_id, gym_id, booking_id)
  );

  -- A guest reservation is provider-side independent, but it is not an
  -- independent booking in the product: JAB requires it to travel with the
  -- member's reservation. Keep that relationship durable so every cancel
  -- surface can remove the guest first and never orphan it.
  CREATE TABLE IF NOT EXISTS guest_booking_groups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    gym_id TEXT NOT NULL,
    event_id TEXT NOT NULL,
    primary_booking_id TEXT NOT NULL,
    guest_booking_id TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (gym_id) REFERENCES gyms(id),
    UNIQUE(user_id, gym_id, guest_booking_id)
  );

  -- F-10-0: minimal per-user CLASS HISTORY (past bookings), shaped so C8-1's
  -- booking_ledger can adopt it. One row per (user, gym, provider booking id), NORMALIZED
  -- fields only. Written ONLY through server/class-history.js. start_ts (epoch ms)
  -- exists because ISO strings with differing zone offsets do not sort lexically.
  CREATE TABLE IF NOT EXISTS class_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    gym_id TEXT NOT NULL,
    booking_id TEXT NOT NULL,
    event_id TEXT,
    status TEXT NOT NULL,
    attendee_kind TEXT CHECK(attendee_kind IS NULL OR attendee_kind IN ('self','guest')),
    start_at TEXT NOT NULL,
    start_ts INTEGER NOT NULL,
    time_zone TEXT,
    duration_min INTEGER,
    class_name TEXT,
    discipline TEXT,
    instructor_id TEXT,
    instructor_name TEXT,
    studio_id TEXT,
    studio_name TEXT,
    location_id TEXT,
    location_name TEXT,
    slot_label TEXT,
    spot_section TEXT,
    fetched_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (gym_id) REFERENCES gyms(id),
    UNIQUE(user_id, gym_id, booking_id)
  );
  CREATE INDEX IF NOT EXISTS idx_class_history_user_gym_ts ON class_history(user_id, gym_id, start_ts);

  -- M step 3: first-party landing-page analytics. Written/read ONLY via server/landing-events.js.
  -- No user id, no IP: visitor_hash is a daily-rotating hash. Purged after 13 months.
  CREATE TABLE IF NOT EXISTS landing_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    type TEXT NOT NULL,
    path TEXT,
    referrer_host TEXT,
    country TEXT,
    device TEXT NOT NULL,
    utm_campaign TEXT,
    cta_src TEXT,
    is_bot INTEGER NOT NULL DEFAULT 0,
    visitor_hash TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_landing_events_ts ON landing_events(ts);

  -- Send Feedback: one row per in-app submission. Written/read ONLY via server/feedback.js.
  -- email is the OPTIONAL follow-up address the member typed; it never leaves this table
  -- (the GitHub issue says only whether one was given). Deleted with the account.
  CREATE TABLE IF NOT EXISTS feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    email TEXT,
    app_version TEXT,
    client_build TEXT,
    platform TEXT,
    user_agent TEXT,
    created_at TEXT NOT NULL,
    github_issue_number INTEGER,
    github_issue_url TEXT,
    github_error TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_feedback_user_created ON feedback(user_id, created_at);

  -- What's New: manually published announcements. Written/read ONLY via server/announcements.js.
  -- published_at NULL = draft/unpublished; only the newest published row is served to members.
  CREATE TABLE IF NOT EXISTS announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    published_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_announcements_published ON announcements(published_at);
  -- Per-account dismissal (D2): hides one announcement on every device. Deleted with the account.
  CREATE TABLE IF NOT EXISTS announcement_dismissals (
    user_id INTEGER NOT NULL,
    announcement_id INTEGER NOT NULL,
    dismissed_at TEXT NOT NULL,
    PRIMARY KEY (user_id, announcement_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (announcement_id) REFERENCES announcements(id) ON DELETE CASCADE
  );

  -- F-10-0: when each (user, gym) history was last pulled, and how it went.
  CREATE TABLE IF NOT EXISTS class_history_sync (
    user_id INTEGER NOT NULL,
    gym_id TEXT NOT NULL,
    last_synced_at TEXT,
    last_attempt_at TEXT,
    last_error TEXT,
    row_count INTEGER NOT NULL DEFAULT 0,
    limited INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, gym_id)
  );

  -- T-B: when each (user, gym) booking_cache + waitlist_cache pair was last
  -- refreshed by server/booking-sync.js (the ONLY writer of this table). Kept
  -- apart from the cache rows because a gym with no upcoming classes has no row
  -- to stamp, yet "Updated 3 h ago" still has to be answerable for it.
  CREATE TABLE IF NOT EXISTS booking_sync_state (
    user_id INTEGER NOT NULL,
    gym_id TEXT NOT NULL,
    last_synced_at TEXT,
    last_attempt_at TEXT,
    last_error TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, gym_id)
  );

  -- Studio-cancelled bookings the member pressed "Remove" on. Pure display state: the
  -- gym is never asked (a cancelled reservation cannot be cancelled again). booking_id is a
  -- PROVIDER id, unique only inside a gym, hence gym_id NOT NULL with no default (WP-D6).
  -- The hide is applied only while the provider still reports the booking cancelled; a row
  -- for a booking that reads as live again is deleted on the next list (un-cancel reappears).
  CREATE TABLE IF NOT EXISTS dismissed_cancelled_bookings (
    user_id INTEGER NOT NULL,
    gym_id TEXT NOT NULL,
    booking_id TEXT NOT NULL,
    dismissed_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (gym_id) REFERENCES gyms(id),
    PRIMARY KEY (user_id, gym_id, booking_id)
  );

  -- F-12: gym-neutral FAVOURITES for gyms with no native bookmarks. A favourite is a
  -- recurring slot (studio + weekday + start time in the class's zone), the same shape as
  -- CodexFit's native bookmark key so one API serves both. studio_id is a PROVIDER id,
  -- unique only inside a gym; gym_id is NOT NULL with no default on purpose (WP-D6).
  -- Label columns are display-only; a later Auto-Book rule (C5-2) may add discipline/instructor
  -- MATCHING columns without touching the unique slot key.
  CREATE TABLE IF NOT EXISTS favourites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    gym_id TEXT NOT NULL,
    studio_id TEXT NOT NULL,
    day_of_week INTEGER NOT NULL,
    start_time TEXT NOT NULL,
    class_name TEXT,
    discipline TEXT,
    instructor_name TEXT,
    studio_name TEXT,
    location_name TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (gym_id) REFERENCES gyms(id),
    UNIQUE(user_id, gym_id, studio_id, day_of_week, start_time)
  );

  -- C7-3: durable record of administrative actions. Never holds secrets (see recordAdminAudit).
  CREATE TABLE IF NOT EXISTS admin_audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    actor TEXT NOT NULL DEFAULT 'admin',
    action TEXT NOT NULL,
    target_user_id INTEGER,
    ip TEXT,
    detail TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_admin_audit_ts ON admin_audit_log(id DESC);

  -- Dedupe ledger for one-shot scheduled notifications (cancellation + booking-window reminders).
  CREATE TABLE IF NOT EXISTS sent_notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    dedupe_key TEXT NOT NULL,
    sent_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user_id, dedupe_key)
  );

  -- Cached snapshot of a user's waitlisted classes, refreshed by the calendar poll.
  -- Mirrors booking_cache; one row per waitlisted class (event).
  CREATE TABLE IF NOT EXISTS waitlist_cache (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    gym_id TEXT NOT NULL,
    event_id INTEGER NOT NULL,
    start_at TEXT,
    class_name TEXT,
    group_name TEXT,
    instructor_name TEXT,
    studio_name TEXT,
    location_name TEXT,
    studio_id INTEGER,
    synced_at TEXT DEFAULT CURRENT_TIMESTAMP,
    location_address TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (gym_id) REFERENCES gyms(id),
    UNIQUE(user_id, gym_id, event_id)
  );

  -- Persistent per-user class store that backs the calendar feed. UPSERTed from
  -- live data (booking_cache + waitlist_cache + auto_bookings) on every snapshot
  -- regeneration. Retains past confirmed classes as history (capped per user).
  CREATE TABLE IF NOT EXISTS calendar_classes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    gym_id TEXT NOT NULL,
    event_id INTEGER NOT NULL,
    start_at TEXT,
    duration_min INTEGER,
    class_name TEXT,
    group_name TEXT,
    instructor_name TEXT,
    studio_name TEXT,
    location_name TEXT,
    slot_label TEXT,           -- confirmed seats, comma-joined (e.g. "3, 4")
    original_slot_label TEXT,  -- first seat ever seen confirmed (for "originally bike 40")
    status TEXT,               -- confirmed | autobook | waitlist
    upgrade_note TEXT,         -- e.g. "Auto-Upgrade is enabled -- originally bike 40"
    sequence INTEGER DEFAULT 0,
    content_hash TEXT,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    location_address TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (gym_id) REFERENCES gyms(id),
    UNIQUE(user_id, gym_id, event_id)
  );

  -- Pre-built per-user ICS feed (the "publish" target). Served verbatim by the feed endpoint.
  CREATE TABLE IF NOT EXISTS calendar_snapshots (
    user_id INTEGER PRIMARY KEY,
    ics TEXT,
    etag TEXT,
    class_count INTEGER DEFAULT 0,
    generated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  -- ─── Modular multi-gym support (Documentation/Archive/2026-09-26/Backlog/modular-gyms/) ────────
  -- Mirror of server/gyms.config.js, kept in sync by syncGymsFromConfig() below.
  -- The config file is the authoritative source; this table exists for referential
  -- integrity (FK from user_gyms) and so the admin panel can list/join on it without
  -- importing the config module.
  CREATE TABLE IF NOT EXISTS gyms (
    id TEXT PRIMARY KEY,           -- a gym id from gyms.config.js
    name TEXT NOT NULL,
    provider TEXT NOT NULL,        -- "codexfit" | "marianatek"
    enabled INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  -- One row per (account, gym) the account has linked. An app account
  -- (the users row) can link multiple gyms -- see PLAN.md D1 (multiple gyms per
  -- account). Per-gym credentials/session live here, NOT on users.
  CREATE TABLE IF NOT EXISTS user_gyms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    gym_id TEXT NOT NULL,
    encrypted_password TEXT,
    session_json TEXT,             -- JSON AuthSession: {accessToken, refreshToken?, expiresAt?, meta?}
    display_name TEXT,
    profile_json TEXT,
    profile_synced_at TEXT,
    calendar_token TEXT UNIQUE,
    priority INTEGER DEFAULT 100,
    status TEXT DEFAULT 'active',  -- active | needs_relogin | disabled
    account_enabled INTEGER NOT NULL DEFAULT 1 CHECK (account_enabled IN (0, 1)),
    account_enabled_at TEXT,
    account_enabled_queue_cutoff INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    -- Gym login identity for THIS link (D5); NULL = never captured, NEVER falls back to users.email.
    gym_email TEXT,
    -- When the credential was last PROVEN against the gym (not updated_at).
    last_authenticated_at TEXT,
    -- Background relogin health (C6-4): consecutive failures / credential rejections / suspension.
    relogin_failures INTEGER NOT NULL DEFAULT 0,
    relogin_rejections INTEGER NOT NULL DEFAULT 0,
    relogin_suspended INTEGER NOT NULL DEFAULT 0,
    last_relogin_failure_at TEXT,
    last_relogin_error TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (gym_id) REFERENCES gyms(id),
    UNIQUE(user_id, gym_id)
  );

  -- T-1 Teams (PLAN-teams.md §7.1). Read and written ONLY by server/teams.js.
  -- Ids are random opaque strings, not sequences, so they reveal no counts.
  -- The invite token is stored as its SHA-256 (hex, for lookup) plus an encrypted copy
  -- (Captain "copy link"). Rotating replaces both, killing every old link.
  CREATE TABLE IF NOT EXISTS teams (
    id TEXT PRIMARY KEY,
    invite_token_hash TEXT UNIQUE,
    invite_token_enc TEXT,         -- AES-256-GCM copy (crypto.js) so a Captain can re-copy the link
    invite_enabled INTEGER NOT NULL DEFAULT 1 CHECK (invite_enabled IN (0, 1)),
    invite_rotated_at TEXT,
    name TEXT NOT NULL,
    emoji TEXT,
    competition_enabled INTEGER NOT NULL DEFAULT 0 CHECK (competition_enabled IN (0, 1)),
    weekly_goal INTEGER CHECK (weekly_goal IS NULL OR (weekly_goal BETWEEN 1 AND 224)),  -- D13 Team goal (Captain); NULL = none. 224 = 16 members x 14
    created_by INTEGER,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
  );

  -- Install-to-first-launch intent, not an account/session. Bearers and invites
  -- remain hashes at rest; teams.js redeems the current encrypted invite once.
  CREATE TABLE IF NOT EXISTS team_install_continuations (
    continuation_hash TEXT PRIMARY KEY,
    team_id TEXT NOT NULL,
    invite_token_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_team_install_expiry ON team_install_continuations(expires_at);

  -- Private, unfinished setup created only by successful new-account signup.
  -- Install bearers never contain an account identity or authentication credential.
  CREATE TABLE IF NOT EXISTS team_signup_onboarding (
    user_id INTEGER PRIMARY KEY,
    team_id TEXT NOT NULL,
    invite_token_hash TEXT NOT NULL,
    step TEXT NOT NULL CHECK (step IN ('gyms', 'name', 'features')),
    expires_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_team_signup_expiry ON team_signup_onboarding(expires_at);


  -- member_ref is the per-Team opaque handle every payload uses; a user id never leaves.
  CREATE TABLE IF NOT EXISTS team_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    team_id TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    member_ref TEXT NOT NULL,
    is_captain INTEGER NOT NULL DEFAULT 0 CHECK (is_captain IN (0, 1)),
    colour_index INTEGER NOT NULL,
    share_json TEXT NOT NULL,      -- validated by server/team-sharing.js; missing key = private
    paused_until TEXT,             -- ISO instant; NULL or past = not paused
    pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0, 1)),  -- per-member pin (max 2; teams.js enforces)
    alerts_enabled INTEGER NOT NULL DEFAULT 0 CHECK (alerts_enabled IN (0, 1)),  -- T-5b per-Team pushes (§5.3: opt-in, off)
    joined_at TEXT NOT NULL,
    FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(team_id, user_id),
    UNIQUE(team_id, member_ref),
    UNIQUE(team_id, colour_index)
  );
  CREATE INDEX IF NOT EXISTS idx_team_members_user ON team_members(user_id);

  ${teamPokeSchema('team_pokes')}
  CREATE TABLE IF NOT EXISTS team_poke_recipients (
    poke_id TEXT NOT NULL, user_id INTEGER NOT NULL, push_claimed INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (poke_id) REFERENCES team_pokes(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (poke_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS team_poke_preferences (
    team_id TEXT NOT NULL, user_id INTEGER NOT NULL, enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
    FOREIGN KEY (team_id, user_id) REFERENCES team_members(team_id, user_id) ON DELETE CASCADE,
    PRIMARY KEY (team_id, user_id)
  );

  -- Private workout logs retain the minimal class label after a gym unlink.
  CREATE TABLE IF NOT EXISTS workout_logs (
    id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, gym_id TEXT NOT NULL, class_key TEXT NOT NULL, booking_id TEXT,
    class_name TEXT NOT NULL, start_at TEXT NOT NULL, start_ts INTEGER NOT NULL, detailed INTEGER NOT NULL CHECK(detailed IN (0,1)),
    updated_at TEXT NOT NULL, FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user_id, gym_id, class_key)
  );
  CREATE TABLE IF NOT EXISTS workout_custom_exercises (
    id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, name TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE TABLE IF NOT EXISTS workout_exercises (
    workout_id TEXT NOT NULL, position INTEGER NOT NULL, exercise_id TEXT NOT NULL, exercise_name TEXT NOT NULL,
    weight REAL, unit TEXT NOT NULL, effort INTEGER CHECK(effort IS NULL OR effort BETWEEN 0 AND 5), sets INTEGER, reps INTEGER,
    PRIMARY KEY (workout_id,position), UNIQUE(workout_id,exercise_id),
    FOREIGN KEY (workout_id) REFERENCES workout_logs(id) ON DELETE CASCADE
  );

  -- share_json is the requester's consent, applied on approval. A blocked request keeps
  -- status 'declined' (blocked looks like declined to the requester, §5.6).
  CREATE TABLE IF NOT EXISTS team_join_requests (
    id TEXT PRIMARY KEY,
    team_id TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'declined', 'withdrawn', 'expired')),
    blocked INTEGER NOT NULL DEFAULT 0 CHECK (blocked IN (0, 1)),
    share_json TEXT,
    created_at TEXT NOT NULL,
    decided_by INTEGER,
    decided_at TEXT,
    FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (decided_by) REFERENCES users(id) ON DELETE SET NULL
  );
  CREATE INDEX IF NOT EXISTS idx_team_requests_team ON team_join_requests(team_id, status);
  CREATE INDEX IF NOT EXISTS idx_team_requests_user ON team_join_requests(user_id, created_at);
  -- teams.js expireStale(): WHERE status = 'pending' AND created_at < ? on every Teams read.
  CREATE INDEX IF NOT EXISTS idx_team_requests_status_created ON team_join_requests(status, created_at);

  -- One-time, emailed account links (verify / reset / email_change). Read and written ONLY by
  -- server/account-email-tokens.js. token_hash is the SHA-256 of the raw token, which is never
  -- stored. used_at is set on consumption AND when a newer token of the same purpose supersedes
  -- this one; created_at is never rewritten, so it also feeds the resend limit.
  CREATE TABLE IF NOT EXISTS account_email_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('verify', 'reset', 'email_change', 'not_me')),
    token_hash TEXT NOT NULL UNIQUE,
    new_email TEXT,
    expires_at INTEGER NOT NULL,
    used_at INTEGER,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_account_email_tokens_user ON account_email_tokens(user_id, purpose, created_at);

  -- "I did not create this account" requests. Written/read ONLY via server/account-deletion-requests.js.
  -- email is kept until the admin marks the request done (then it is masked: the promise is to delete
  -- the address). user_id goes NULL when the account is deleted. No IP is stored.
  CREATE TABLE IF NOT EXISTS account_deletion_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    email TEXT NOT NULL,
    source TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
    created_at TEXT NOT NULL,
    done_at TEXT,
    github_issue_number INTEGER,
    github_issue_url TEXT,
    github_error TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  );
  CREATE INDEX IF NOT EXISTS idx_account_deletion_requests_status ON account_deletion_requests(status, id);
`);

// A dev DB made before 'not_me' existed has the old CHECK: rebuild that table once (nothing is deployed with it).
{
  const t = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'account_email_tokens'").get();
  if (t && !t.sql.includes("'not_me'")) {
    db.exec(`ALTER TABLE account_email_tokens RENAME TO account_email_tokens_old;
      CREATE TABLE account_email_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
        purpose TEXT NOT NULL CHECK (purpose IN ('verify', 'reset', 'email_change', 'not_me')),
        token_hash TEXT NOT NULL UNIQUE, new_email TEXT, expires_at INTEGER NOT NULL, used_at INTEGER, created_at INTEGER NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE);
      INSERT INTO account_email_tokens SELECT id, user_id, purpose, token_hash, new_email, expires_at, used_at, created_at FROM account_email_tokens_old;
      DROP TABLE account_email_tokens_old;
      CREATE INDEX IF NOT EXISTS idx_account_email_tokens_user ON account_email_tokens(user_id, purpose, created_at);`);
  }
}

// token_version arrived after prod's first DB: add it in place (PRAGMA-guarded, safe to re-run).
if (!db.prepare('PRAGMA table_info(users)').all().some((col) => col.name === 'token_version')) {
  db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0');
}
// email_verified_at: adding the column stamps EVERY existing account verified (they pre-date email
// verification and must not suddenly read as unverified). Only runs when the column is absent, so
// accounts created afterwards start NULL. A fresh DB has the column from CREATE TABLE and no rows.
if (!db.prepare('PRAGMA table_info(users)').all().some((col) => col.name === 'email_verified_at')) {
  db.exec('ALTER TABLE users ADD COLUMN email_verified_at TEXT');
  db.exec("UPDATE users SET email_verified_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')");
}
if (!db.prepare('PRAGMA table_info(users)').all().some((col) => col.name === 'is_fixture')) {
  db.exec('ALTER TABLE users ADD COLUMN is_fixture INTEGER NOT NULL DEFAULT 0');
}

// Optional gym login: additive migration, never recreate an existing database.
for (const [table, columns] of Object.entries({
  users: { terms_version: 'TEXT', privacy_version: 'TEXT', policy_accepted_at: 'TEXT' },
  user_gyms: { remember_login: 'INTEGER NOT NULL DEFAULT 0', login_disclosure_version: 'TEXT', login_choice_at: 'TEXT', connection_revision: 'INTEGER NOT NULL DEFAULT 0', login_incident: 'TEXT', login_required_at: 'TEXT', login_required_reason: 'TEXT' },
})) {
  const existing = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name));
  for (const [name, type] of Object.entries(columns)) if (!existing.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
}
db.exec(`CREATE TABLE IF NOT EXISTS gym_login_notifications (
  incident TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  gym_id TEXT NOT NULL, attempted_at TEXT, delivered_at TEXT,
  FOREIGN KEY(user_id,gym_id) REFERENCES user_gyms(user_id,gym_id) ON DELETE CASCADE
)`);

// --- user_gyms.session_json encryption at rest (security audit part 2) -------
// The column holds live gym access/refresh tokens. New writes are `s2:`-prefixed
// AES-256-GCM ciphertext (crypto.js encryptV2, AAD-bound to this column); a legacy
// plaintext value is JSON and starts with `{`, so the two are told apart by the
// prefix and BOTH read fine. Every writer goes through upsertUserGym -> sealSession
// and every reader through openSession, so nothing else needs to know the format.
// AAD binds each ciphertext to its (user_id, gym_id) row, both immutable for the life
// of a link, so a sealed value copied onto another row fails authentication.
const sessionAad = (userId, gymId) => `dibs:user_gyms.session_json:v3:${userId}:${gymId}`;
function sealSession(value, userId, gymId) {
  if (value == null || value === '') return null;
  return isV2(value) ? value : encryptV2(value, sessionAad(userId, gymId));
}
/** Plaintext JSON string for a stored value (legacy plaintext passes through); null if unreadable. */
function openSession(stored, userId, gymId) {
  if (!stored) return null;
  if (!isV2(stored)) return stored;
  try { return decryptV2(stored, sessionAad(userId, gymId)); } catch (_) { return null; }
}
function withOpenSession(row) {
  return row ? { ...row, session_json: openSession(row.session_json, row.user_id, row.gym_id) } : row;
}
/**
 * Idempotent: seals every plaintext session_json row; clears the vestigial plaintext users.jwt copy.
 * Never throws: a row that cannot be sealed is logged and skipped (it keeps reading as legacy
 * plaintext), so a bad row can never stop the server booting.
 */
function migrateSessionEncryption() {
  let sealed = 0;
  try {
    const rows = db.prepare("SELECT id, user_id, gym_id, session_json FROM user_gyms WHERE session_json IS NOT NULL AND session_json != '' AND session_json NOT LIKE 's2:%'").all();
    const upd = db.prepare('UPDATE user_gyms SET session_json = ? WHERE id = ?');
    db.transaction(() => {
      for (const r of rows) {
        try { upd.run(sealSession(r.session_json, r.user_id, r.gym_id), r.id); sealed++; }
        catch (err) { console.error(`[db] session_json sealing skipped for user_gyms.id=${r.id}: ${err.message}`); }
      }
      // users.jwt was a dual-written plaintext copy of the active gym token; nothing reads it.
      db.prepare('UPDATE users SET jwt = NULL WHERE jwt IS NOT NULL').run();
    })();
  } catch (err) {
    console.error(`[db] session_json sealing pass failed (continuing to boot): ${err.message}`);
  }
  return sealed;
}
migrateSessionEncryption();

// Duplicate rows for one endpoint (written before addPushSubscription was an upsert)
// each cost an extra push. Keep the newest row per endpoint.
function dedupePushSubscriptions() {
  try {
    const seen = new Set(); let removed = 0;
    for (const r of db.prepare('SELECT id, subscription FROM push_subscriptions ORDER BY id DESC').all()) {
      let ep; try { ep = JSON.parse(r.subscription).endpoint; } catch (_) { continue; }
      if (!ep) continue;
      if (seen.has(ep)) { db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(r.id); removed++; } else seen.add(ep);
    }
    return removed;
  } catch (_) { return 0; }
}
dedupePushSubscriptions();

// Rebuild the parent table without cascading deletes to its existing recipients.
function migrateTeamPokeQuota() {
  const foreignKeys = db.pragma('foreign_keys', { simple: true });
  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      const hasLegacyQuota = db.prepare("SELECT sql FROM sqlite_master WHERE name='team_pokes'").get().sql.includes('UNIQUE(sender_id, day_key)');
      if (!hasLegacyQuota) return;
      db.exec(teamPokeSchema('team_pokes_new'));
      db.exec(`
        INSERT INTO team_pokes_new SELECT * FROM team_pokes;
        DROP TABLE team_pokes;
        ALTER TABLE team_pokes_new RENAME TO team_pokes;
      `);
      if (db.pragma('foreign_key_check(team_poke_recipients)').length) {
        throw new Error('Team poke quota migration left orphaned recipients');
      }
    }).immediate();
  } finally {
    db.pragma(`foreign_keys = ${foreignKeys}`);
  }
}
migrateTeamPokeQuota();

// Older history rows did not retain whether a provider identified a guest.
if (!db.prepare('PRAGMA table_info(class_history)').all().some((col) => col.name === 'attendee_kind')) {
  db.exec("ALTER TABLE class_history ADD COLUMN attendee_kind TEXT CHECK(attendee_kind IS NULL OR attendee_kind IN ('self','guest'))");
}

// Retain the original booking identity when a provider later fills in its event ID.
if (!db.prepare('PRAGMA table_info(workout_logs)').all().some((col) => col.name === 'booking_id')) {
  db.exec('ALTER TABLE workout_logs ADD COLUMN booking_id TEXT');
}

// Existing account links predate the per-account gym visibility switch.
// Preserve their existing behavior when upgrading an established database.
if (!db.prepare('PRAGMA table_info(user_gyms)').all().some((col) => col.name === 'account_enabled')) {
  db.exec('ALTER TABLE user_gyms ADD COLUMN account_enabled INTEGER NOT NULL DEFAULT 1 CHECK (account_enabled IN (0, 1))');
}
if (!db.prepare('PRAGMA table_info(user_gyms)').all().some((col) => col.name === 'account_enabled_at')) {
  db.exec('ALTER TABLE user_gyms ADD COLUMN account_enabled_at TEXT');
}
// T-5b (PLAN-teams.md §5.3 "opt-in per Team"): a DB created before the column existed.
if (!db.prepare('PRAGMA table_info(team_members)').all().some((col) => col.name === 'alerts_enabled')) {
  db.exec('ALTER TABLE team_members ADD COLUMN alerts_enabled INTEGER NOT NULL DEFAULT 0 CHECK (alerts_enabled IN (0, 1))');
}
// D13 Team goal (PLAN-teams.md §8.1 option B, owner 2026-11-06): a DB created before the column.
if (!db.prepare('PRAGMA table_info(teams)').all().some((col) => col.name === 'weekly_goal')) {
  db.exec('ALTER TABLE teams ADD COLUMN weekly_goal INTEGER CHECK (weekly_goal IS NULL OR (weekly_goal BETWEEN 1 AND 224))');
}
// T-2: booking_cache row origin. Rows written before this column existed are marked
// 'client' (never shown to a Team) until the next server sync rewrites them.
if (!db.prepare('PRAGMA table_info(booking_cache)').all().some((col) => col.name === 'origin')) {
  db.exec("ALTER TABLE booking_cache ADD COLUMN origin TEXT NOT NULL DEFAULT 'client' CHECK (origin IN ('server', 'client'))");
}
if (!db.prepare('PRAGMA table_info(booking_cache)').all().some((col) => col.name === 'missing_since')) {
  db.exec('ALTER TABLE booking_cache ADD COLUMN missing_since TEXT');
}
if (!db.prepare('PRAGMA table_info(user_gyms)').all().some((col) => col.name === 'account_enabled_queue_cutoff')) {
  db.exec('ALTER TABLE user_gyms ADD COLUMN account_enabled_queue_cutoff INTEGER');
}
const hadGymDisabledIntervals = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'gym_disabled_intervals'").get();
db.exec(`CREATE TABLE IF NOT EXISTS gym_disabled_intervals (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, gym_id TEXT NOT NULL,
  disabled_at TEXT NOT NULL, enabled_at TEXT, queue_cutoff INTEGER,
  FOREIGN KEY (user_id, gym_id) REFERENCES user_gyms(user_id, gym_id) ON DELETE CASCADE
)`);
if (!hadGymDisabledIntervals) {
  // Older builds retained only the end of the last interval. Preserve their
  // conservative suppression; the actual start cannot be reconstructed.
  db.exec(`INSERT INTO gym_disabled_intervals(user_id,gym_id,disabled_at,enabled_at,queue_cutoff)
    SELECT user_id,gym_id,'0001-01-01T00:00:00.000Z',account_enabled_at,account_enabled_queue_cutoff
    FROM user_gyms WHERE account_enabled_at IS NOT NULL AND account_enabled_queue_cutoff IS NOT NULL`);
  db.exec(`INSERT INTO gym_disabled_intervals(user_id,gym_id,disabled_at)
    SELECT user_id,gym_id,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM user_gyms WHERE account_enabled = 0`);
}

// Retain failed queue entries even when the member removes them from My Bookings.
// Account deletion still cascades to these records. No credentials or provider
// response bodies are stored in this diagnostic snapshot.
const hadAutoBookingFailures = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'auto_booking_failures'").get();
db.exec(`CREATE TABLE IF NOT EXISTS auto_booking_failures (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL,
  auto_booking_id INTEGER NOT NULL UNIQUE, gym_id TEXT NOT NULL, event_id TEXT NOT NULL,
  snapshot_json TEXT NOT NULL, recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
)`);
function archiveAutoBookingFailure(row, trace = []) {
  const participants = db.prepare('SELECT * FROM auto_booking_participants WHERE auto_booking_id = ? AND user_id = ? ORDER BY id').all(row.id, row.user_id);
  db.prepare('INSERT OR IGNORE INTO auto_booking_failures (user_id, auto_booking_id, gym_id, event_id, snapshot_json) VALUES (?, ?, ?, ?, ?)')
    .run(row.user_id, row.id, row.gym_id, String(row.event_id), JSON.stringify({ booking: row, participants, trace }));
}
if (!hadAutoBookingFailures) {
  db.transaction(() => {
    for (const row of db.prepare("SELECT * FROM auto_bookings WHERE status = 'failed'").all()) archiveAutoBookingFailure(row);
  })();
}

// --- Gym registry mirror ---
// Keeps the `gyms` table in sync with the static registry (server/gyms.config.js
// is authoritative) on every boot; user_gyms and the per-gym tables reference it.
// Idempotent: safe to run on every boot and against a fresh DB. No account is ever
// auto-linked to a gym — linking is always an explicit POST /api/my-gyms/link.
function syncGymsFromConfig() {
  const { listGyms } = require('./gyms.config');
  const upsert = db.prepare(`
    INSERT INTO gyms (id, name, provider, enabled, updated_at)
    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name, provider = excluded.provider, enabled = excluded.enabled, updated_at = CURRENT_TIMESTAMP
  `);
  for (const g of listGyms()) {
    upsert.run(g.id, g.name, g.provider, g.enabled ? 1 : 0);
  }
}

// F-7 Stage B: admin-edited presentation overrides live in server_kv as one JSON
// map { gymId: presentation }. Re-validated on every boot; a bad or stale entry
// is skipped (registry value stays) rather than blocking startup.
const PRESENTATION_KV = 'gym_presentation_overrides';
function readPresentationOverrides() {
  const row = db.prepare('SELECT value FROM server_kv WHERE key = ?').get(PRESENTATION_KV);
  try { const v = row ? JSON.parse(row.value) : {}; return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
function writePresentationOverrides(map) {
  db.prepare('INSERT OR REPLACE INTO server_kv (key, value) VALUES (?, ?)').run(PRESENTATION_KV, JSON.stringify(map));
}
function applyPresentationOverrides() {
  const { setPresentation } = require('./gyms.config');
  for (const [gymId, p] of Object.entries(readPresentationOverrides())) {
    try { setPresentation(gymId, p); } catch (e) { console.warn(`[gyms] ignoring stored presentation for ${gymId}: ${e.message}`); }
  }
}

syncGymsFromConfig();
applyPresentationOverrides();

// --- the app account password hashing (Decision D4) ---
// node:crypto scrypt — deliberately no new dependency. Parameters are stored in
// the hash string so they can be raised later without invalidating existing rows.
const nodeCrypto = require('crypto');
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

const DUMMY_SALT = nodeCrypto.randomBytes(16);

function hashPassword(password) {
  const salt = nodeCrypto.randomBytes(16);
  const derived = nodeCrypto.scryptSync(String(password), salt, SCRYPT.keylen,
    { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('hex')}$${derived.toString('hex')}`;
}

function verifyPassword(password, stored) {
  try {
    const [scheme, N, r, p, saltHex, hashHex] = String(stored).split('$');
    if (scheme !== 'scrypt') return false;
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(hashHex, 'hex');
    const derived = nodeCrypto.scryptSync(String(password), salt, expected.length,
      { N: Number(N), r: Number(r), p: Number(p) });
    // Constant-time — a length mismatch would make timingSafeEqual throw.
    return derived.length === expected.length && nodeCrypto.timingSafeEqual(derived, expected);
  } catch (_) {
    return false;
  }
}

// --- Modular multi-gym account/session resolution (WP-D3 seam, WP-C2 implementation) ---
//
// This replaced a stub that always returned one fixed gym. It is called from ~10
// places inside db.js — every auth, session, priority and calendar-token read —
// and none of those call sites (nor their callers in auth.js / server.js /
// scheduler.js / poller.js / calendar.js / admin.js) pass a gym. Threading one
// through all of them was the thing WP-D3 explicitly bought its way out of, so
// the request's gym arrives out-of-band instead, via AsyncLocalStorage.
//
// better-sqlite3 is synchronous, so a db call made anywhere in an awaited request
// chain still sees the store. Background work (scheduler/poller/calendar cron)
// runs with no store at all and falls through to the persisted/sole-gym path —
// per-row gym routing for those services is WP-S3, not this slice.
const { AsyncLocalStorage } = require('async_hooks');
const gymContext = new AsyncLocalStorage();

/**
 * Run `fn` with an explicit active gym for one user. The caller MUST have already
 * verified the user is linked to that gym — resolveActiveGymId trusts this.
 */
function runWithGymContext(userId, gymId, fn) {
  return gymContext.run({ userId: String(userId), gymId, memo: new Map() }, fn);
}

function resolveActiveGymId(userId) {
  if (userId == null) return null;
  const ctx = gymContext.getStore();

  // 1. The gym this request explicitly asked for. Scoped to its own user on
  //    purpose: an admin request reading ANOTHER account's row (admin.js does
  //    exactly this) must not inherit the admin's own active gym.
  if (ctx && ctx.gymId && ctx.userId === String(userId)) return ctx.gymId;

  // Memoise the fallback chain per request — resolveActiveGymId is called
  // several times while serving one request and steps 2/3 both hit the DB.
  if (ctx && ctx.memo && ctx.memo.has(String(userId))) return ctx.memo.get(String(userId));

  const resolved = resolvePersistedGymId(userId);
  if (ctx && ctx.memo) ctx.memo.set(String(userId), resolved);
  return resolved;
}

/**
 * Resolve the gym for a per-gym WRITE — and refuse to guess (stage 1 of the
 * active-gym audit, Documentation/Archive/2026-09-26/Backlog/active-gym-audit.md).
 *
 * There is no "active gym" in this product: one account, many gyms, every list
 * merged. `resolveActiveGymId` still guesses one for the ~17 accessors that
 * cannot yet be told which gym they mean, and that guess is the single largest
 * source of cross-gym bugs — it is right on a single-gym account, so it survives
 * review, then silently writes to the wrong gym on a multi-gym one. Three such
 * bugs shipped on 2026-09-15 alone (auto-book queued against the wrong gym,
 * auto-upgrade monitors stored against the wrong gym, credits read from it).
 *
 * So: an explicit gym wins, the request's own gym context is next, and a
 * single-gym account is unambiguous. A multi-gym account with neither is a bug
 * at the CALL SITE, and gets an exception naming it rather than a plausible
 * wrong answer.
 */
function resolveGymStrict(userId, explicitGymId, opName) {
  if (explicitGymId) return explicitGymId;
  const ctx = gymContext.getStore();
  if (ctx && ctx.gymId && ctx.userId === String(userId)) return ctx.gymId;

  const links = db.prepare('SELECT gym_id FROM user_gyms WHERE user_id = ? AND account_enabled = 1').all(userId);
  if (links.length > 1) {
    throw new Error(
      `${opName}: no gym specified for an account linked to ${links.length} gyms (user ${userId}). `
      + 'There is no active gym — pass the row\'s own gymId explicitly.',
    );
  }
  const resolved = resolveActiveGymId(userId);
  if (!resolved) {
    // No link at all: there is no gym to write to, and none is invented.
    const err = new Error(`${opName}: no gym linked to this account yet (user ${userId}).`);
    err.code = 'NO_GYM_LINKED';
    throw err;
  }
  return resolved;
}

// The "stored choice" step (a persisted `users.active_gym_id`) was removed in
// the active-gym audit's stage 4 (2026-09-15): the client switcher it served
// was already deleted, `POST /api/my-gyms/active` had no remaining caller, and
// keeping a rememberable "current gym" is the exact concept this product
// doesn't have — every list is merged, and every real write now names its own
// gym explicitly (stage 1-3). The column itself is left in place (harmless,
// unread) rather than run a destructive migration for a nullable field — same
// call already made for `users.encrypted_password`.
function resolvePersistedGymId(userId) {
  const links = db.prepare('SELECT gym_id FROM user_gyms WHERE user_id = ? AND account_enabled = 1 ORDER BY id').all(userId);

  // 1. Sole linked gym: unambiguous.
  if (links.length === 1) return links[0].gym_id;

  // 2. No links: there is NO gym to resolve, and none is invented. Callers treat
  //    null as "no gym linked" (routes answer 409 NO_GYM_LINKED; per-gym reads
  //    match nothing; per-gym writes fail on the NOT NULL gym_id).
  if (links.length === 0) return null;

  // 3. Several links and no per-request gym named (cron, reads with no context):
  //    the earliest-linked gym, so the answer is stable rather than preferring any
  //    particular gym. Per-row background work never reaches here (it names its
  //    row's gym), and gym-scoped routes demand an explicit gym (GYM_REQUIRED).
  return links[0].gym_id;
}

// Merge a bare `users` identity row with its resolved-gym `user_gyms` link into the
// legacy "users row" shape every call site already expects (user.jwt, user.priority,
// user.calendar_token, ...). This is what makes user_gyms the actual source of truth
// for auth/session data without touching call sites in auth.js/server.js/scheduler.js/
// poller.js/admin.js/calendar.js — see PROGRESS.md WP-D3 handoff for the full rationale.
// Falls back to the (vestigial, dual-written) `users` columns if no gym link exists yet,
// which should only happen for a user created before the D1 backfill ran.
// --- Settings scope split (WP-D6) -------------------------------------------
//
// Settings keys that belong to the PERSON, not to any one gym. Everything not
// listed here is treated as gym-scoped.
//
// The default runs this way round deliberately. The gym-scoped set is the one
// that grows — every new provider capability tends to add a gym-derived key —
// and forgetting to list one of those would leak it across gyms silently, which
// is the exact failure mode this phase exists to remove. Forgetting to list an
// account-scoped key is merely annoying: the user sets it once per gym, and can
// see that they did. Visible annoyance beats invisible wrongness.
//
// Deliberately gym-scoped, in case any of these look account-ish:
//   detectedBookingOffset / advancedBooking / advancedBookingCredit /
//   manualBookingWindow* — all describe ONE gym's booking window
//   cartInstanceId       — a provider-side cart id
//   autoBookFavourites   — provider bookmark identifiers
const ACCOUNT_SCOPED_SETTING_KEYS = new Set([
  'notifications',        // per-type push preferences — the person's choice
  'debugMode',            // app-level developer toggle
  'prefetchWeeks',
  'theme',
  'headerGyms',           // how the app header shows gym chips: 'auto' | 'always' | 'never' (a display preference of the person)
  // `calendar` moved here on 2026-09-14. It WAS gym-scoped because the feed
  // token lived on user_gyms, which made the feed per-gym — one .ics URL per
  // gym, each showing a third of your week. A person has one calendar; they
  // subscribe once and expect every class in it. The token therefore moved to
  // users.calendar_token (an account-level column that already existed), the
  // feed now fans out across every linked gym, and this key follows.
  //
  // NOTE the trap this replaces: while the token lived on user_gyms, listing
  // `calendar` here would have made getCalendarEnabledUserIds find nobody and
  // silently stop the feed cron. That function now reads account_settings, so
  // the two are consistent — change them together or not at all.
  'calendar',
  // `autoBookPaused` moved here on 2026-09-15. It was gym-scoped by the default
  // rule, but the UI is a single "Pause Auto-Book" button sitting above a
  // MERGED queue — there is no gym for it to belong to, and the member plainly
  // means "stop auto-booking for me". Left gym-scoped it was also unsavable:
  // the Auto-Book tab has no single gym to name.
  'autoBookPaused',
  // Saved default timetable filters. The timetable is a MERGED multi-gym view,
  // so the filters (which include a gym selector) belong to the person.
  'defaultFilters',
  // A person chooses what the app calls them once; gym profiles are merely the
  // onboarding suggestion and must never change this account-level choice.
  'firstName',
  // T-1 (PLAN-teams.md 5.8): the last name sits beside it. Teams show only its
  // initial, and only when two members of a Team share a first name.
  'lastName',
  // My Bookings view mode ('combined' | 'separate'). The tab is a MERGED
  // multi-gym list, so how it is laid out is the person's choice, not a gym's.
  'bookingsView',
]);

function parseJsonOr(raw, fallback) {
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch (_) { return fallback; }
}

function splitSettingsByScope(preferences) {
  const account = {};
  const gym = {};
  for (const [k, v] of Object.entries(preferences || {})) {
    (ACCOUNT_SCOPED_SETTING_KEYS.has(k) ? account : gym)[k] = v;
  }
  return { account, gym };
}

// One-time move of account-scoped keys out of the per-gym rows (WP-D6).
// Idempotent: a row whose account keys have already been lifted has none left to
// lift, so the second pass is a no-op. Runs across ALL gym rows, not just the
// default, so a pre-split second-gym link contributes its account keys too.
function splitExistingSettings() {
  const rows = db.prepare('SELECT user_id, gym_id, preferences FROM settings').all();
  if (rows.length === 0) return;
  const readAcct = db.prepare('SELECT preferences FROM account_settings WHERE user_id = ?');
  const writeAcct = db.prepare(`
    INSERT INTO account_settings (user_id, preferences, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id) DO UPDATE SET preferences = excluded.preferences, updated_at = CURRENT_TIMESTAMP
  `);
  const writeGym = db.prepare('UPDATE settings SET preferences = ? WHERE user_id = ? AND gym_id = ?');
  const tx = db.transaction(() => {
    for (const r of rows) {
      const { account, gym } = splitSettingsByScope(parseJsonOr(r.preferences, {}));
      if (Object.keys(account).length === 0) continue; // already split
      // Merge rather than overwrite: two gym rows may each carry account keys.
      const existing = parseJsonOr((readAcct.get(r.user_id) || {}).preferences, {});
      writeAcct.run(r.user_id, JSON.stringify({ ...existing, ...account }));
      writeGym.run(JSON.stringify(gym), r.user_id, r.gym_id);
    }
  });
  tx();
}
splitExistingSettings();

// Settings-scope correction (2026-09-12): Auto-Upgrade operates against one
// gym's provider, capabilities, bookings and polling cost, so its controls are
// gym-scoped. Earlier WP-D6 code lifted three keys into account_settings while
// `autoUpgradeKeepOriginalByDefault` remained gym-scoped by accident. Backfill
// the former account values onto every existing link, preserve an already-set
// gym value, then remove the account copies. Idempotent: after the first pass
// there are no account keys left to migrate.
const AUTO_UPGRADE_GYM_KEYS = [
  'autoUpgradeEnabled',
  'autoUpgradeByDefault',
  'autoUpgradeInterval',
  'autoUpgradeKeepOriginalByDefault',
];

function migrateAutoUpgradeSettingsScope() {
  const accountRows = db.prepare('SELECT user_id, preferences FROM account_settings').all();
  if (accountRows.length === 0) return;

  const linkedGyms = db.prepare('SELECT gym_id FROM user_gyms WHERE user_id = ?');
  const readGym = db.prepare('SELECT preferences FROM settings WHERE user_id = ? AND gym_id = ?');
  const writeGym = db.prepare(`
    INSERT INTO settings (user_id, gym_id, preferences, updated_at)
    VALUES (?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id, gym_id) DO UPDATE SET
      preferences = excluded.preferences, updated_at = CURRENT_TIMESTAMP
  `);
  const writeAccount = db.prepare(`
    UPDATE account_settings SET preferences = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?
  `);

  const tx = db.transaction(() => {
    for (const row of accountRows) {
      const account = parseJsonOr(row.preferences, {});
      const values = {};
      for (const key of AUTO_UPGRADE_GYM_KEYS) {
        if (Object.prototype.hasOwnProperty.call(account, key)) values[key] = account[key];
      }
      if (Object.keys(values).length === 0) continue;

      for (const { gym_id: gymId } of linkedGyms.all(row.user_id)) {
        const existingRow = readGym.get(row.user_id, gymId);
        const existing = parseJsonOr(existingRow && existingRow.preferences, {});
        // Existing per-gym values win; account values are only a backfill.
        writeGym.run(row.user_id, gymId, JSON.stringify({ ...values, ...existing }));
      }

      for (const key of AUTO_UPGRADE_GYM_KEYS) delete account[key];
      writeAccount.run(JSON.stringify(account), row.user_id);
    }
  });
  tx();
}
migrateAutoUpgradeSettingsScope();

/**
 * Promote the `calendar` setting from gym scope to account scope (2026-09-14).
 *
 * Runs in the OPPOSITE direction to migrateAutoUpgradeSettingsScope above: that
 * one fanned an account key out to every gym; this one folds every gym's copy
 * back into one account value.
 *
 * Without it, an existing subscriber's `calendar.enabled` stays in their
 * `settings` row where nothing reads it any more, getCalendarEnabledUserIds
 * finds nobody, and the feed cron silently stops for everyone who already had
 * it on — no error, just a calendar that quietly stops updating. That is the
 * failure this migration exists to prevent, so do not remove it as "old".
 *
 * Idempotent: once the gym rows no longer carry `calendar`, it is a no-op.
 * "Enabled anywhere" wins, because the user did opt in; the richest non-empty
 * settings object is kept so alarm/includeTentative choices survive.
 */
function migrateCalendarSettingsToAccountScope() {
  const gymRows = db.prepare('SELECT user_id, gym_id, preferences FROM settings').all();
  if (gymRows.length === 0) return;

  const byUser = new Map();
  for (const row of gymRows) {
    const prefs = parseJsonOr(row.preferences, {});
    if (!Object.prototype.hasOwnProperty.call(prefs, 'calendar')) continue;
    const cal = prefs.calendar || {};
    const prev = byUser.get(row.user_id);
    if (!prev) byUser.set(row.user_id, cal);
    else {
      byUser.set(row.user_id, {
        ...prev,
        ...cal,
        enabled: !!(prev.enabled || cal.enabled),
      });
    }
  }
  if (byUser.size === 0) return;

  const readAccount = db.prepare('SELECT preferences FROM account_settings WHERE user_id = ?');
  const writeAccount = db.prepare(`
    INSERT INTO account_settings (user_id, preferences, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id) DO UPDATE SET
      preferences = excluded.preferences, updated_at = CURRENT_TIMESTAMP
  `);
  const writeGym = db.prepare('UPDATE settings SET preferences = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND gym_id = ?');

  const tx = db.transaction(() => {
    for (const [userId, calendar] of byUser) {
      const account = parseJsonOr(readAccount.get(userId)?.preferences, {});
      // An account value already set by the new code wins over the old gym copy.
      if (!Object.prototype.hasOwnProperty.call(account, 'calendar')) {
        account.calendar = calendar;
        writeAccount.run(userId, JSON.stringify(account));
      }
    }
    for (const row of gymRows) {
      const prefs = parseJsonOr(row.preferences, {});
      if (!Object.prototype.hasOwnProperty.call(prefs, 'calendar')) continue;
      delete prefs.calendar;
      writeGym.run(JSON.stringify(prefs), row.user_id, row.gym_id);
    }
  });
  tx();
}
migrateCalendarSettingsToAccountScope();

/**
 * Fold each gym's `autoBookPaused` into one account-level value (2026-09-15).
 *
 * Same shape as the calendar migration above, and the same trap: `getUserSettings`
 * spreads the gym blob OVER the account one, so leaving a stale gym copy behind
 * would silently override the account value forever. The key must be deleted
 * from the gym rows, not just copied up.
 *
 * Conflict rule: paused ANYWHERE wins. This is a safety switch on an automated
 * action — erring towards "don't book on my behalf" is the recoverable
 * direction; the member can unpause in one tap.
 */
function migrateAutoBookPausedToAccountScope() {
  const gymRows = db.prepare('SELECT user_id, gym_id, preferences FROM settings').all();
  if (gymRows.length === 0) return;

  const byUser = new Map();
  for (const row of gymRows) {
    const prefs = parseJsonOr(row.preferences, {});
    if (!Object.prototype.hasOwnProperty.call(prefs, 'autoBookPaused')) continue;
    byUser.set(row.user_id, !!(byUser.get(row.user_id) || prefs.autoBookPaused));
  }
  if (byUser.size === 0) return;

  const readAccount = db.prepare('SELECT preferences FROM account_settings WHERE user_id = ?');
  const writeAccount = db.prepare(`
    INSERT INTO account_settings (user_id, preferences, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id) DO UPDATE SET
      preferences = excluded.preferences, updated_at = CURRENT_TIMESTAMP
  `);
  const writeGym = db.prepare('UPDATE settings SET preferences = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND gym_id = ?');

  const tx = db.transaction(() => {
    for (const [userId, paused] of byUser) {
      const account = parseJsonOr(readAccount.get(userId)?.preferences, {});
      if (!Object.prototype.hasOwnProperty.call(account, 'autoBookPaused')) {
        account.autoBookPaused = paused;
        writeAccount.run(userId, JSON.stringify(account));
      }
    }
    for (const row of gymRows) {
      const prefs = parseJsonOr(row.preferences, {});
      if (!Object.prototype.hasOwnProperty.call(prefs, 'autoBookPaused')) continue;
      delete prefs.autoBookPaused;
      writeGym.run(JSON.stringify(prefs), row.user_id, row.gym_id);
    }
  });
  tx();
}
migrateAutoBookPausedToAccountScope();

function mergeUserWithGym(user, gymId) {
  if (!user) return null;
  const ug = db.prepare('SELECT * FROM user_gyms WHERE user_id = ? AND gym_id = ?').get(user.id, gymId);
  let session = null;
  if (ug && ug.session_json) { try { session = JSON.parse(openSession(ug.session_json, user.id, gymId)); } catch (_) {} }
  return {
    ...user,
    // `|| null` so the vestigial empty-string placeholder a gym-less account
    // carries can never be handed to decrypt() as if it were a real credential.
    encrypted_password: (ug ? ug.encrypted_password : user.encrypted_password) || null,
    jwt: session ? session.accessToken : null,
    jwt_expires_at: session ? session.expiresAt : null,
    priority: ug ? ug.priority : (user.priority ?? 100),
    display_name: ug ? ug.display_name : user.display_name,
    profile_json: ug ? ug.profile_json : user.profile_json,
    profile_synced_at: ug ? ug.profile_synced_at : user.profile_synced_at,
    calendar_token: ug ? ug.calendar_token : user.calendar_token,
    gym_id: gymId,
    // The email this account logs in to THIS gym with (WP-D5). Deliberately a
    // SEPARATE field from `.email`, which stays the the app account
    // identity — conflating them is the coupling D4 exists to break. NULL means
    // "not captured": re-authentication needs the user, not a fallback.
    gym_email: ug ? ug.gym_email : null,
  };
}

// C7-3: admin audit log. No FK on target_user_id on purpose: a 'user.delete' row must outlive the user.
const AUDIT_SECRET_KEY = /pass(word)?|token|secret|jwt|authorization/i;
function redactAudit(v, depth = 0) {
  if (v === null || typeof v !== 'object' || depth > 4) return v;
  if (Array.isArray(v)) return v.map((x) => redactAudit(x, depth + 1));
  const out = {};
  for (const [k, val] of Object.entries(v)) out[k] = AUDIT_SECRET_KEY.test(k) ? '[redacted]' : redactAudit(val, depth + 1);
  return out;
}
function recordAdminAudit({ action, targetUserId = null, ip = null, detail = null, actor = 'admin' }) {
  try {
    db.prepare('INSERT INTO admin_audit_log (actor, action, target_user_id, ip, detail) VALUES (?, ?, ?, ?, ?)')
      .run(actor, String(action), targetUserId, ip, detail ? JSON.stringify(redactAudit(detail)) : null);
  } catch (err) {
    console.error('[Audit] failed to record admin action:', err.message); // never break the admin action itself
  }
}
function listAdminAudit({ limit = 100, offset = 0 } = {}) {
  const lim = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 500);
  const off = Math.max(parseInt(offset, 10) || 0, 0);
  return db.prepare('SELECT * FROM admin_audit_log ORDER BY id DESC LIMIT ? OFFSET ?').all(lim, off)
    .map((r) => ({ ...r, detail: r.detail ? JSON.parse(r.detail) : null }));
}

// Helper methods
module.exports = {
  recordAdminAudit,
  listAdminAudit,
  // Direct access if needed
  db,
  migrateSessionEncryption, // boot migration, exported for its test
  dedupePushSubscriptions,
  sessionAad,
  migrateAutoUpgradeSettingsScope,
  migrateCalendarSettingsToAccountScope,

  readPresentationOverrides,
  writePresentationOverrides,
  applyPresentationOverrides,

  // Key-value store
  getKV(key) {
    const row = db.prepare('SELECT value FROM server_kv WHERE key = ?').get(key);
    return row ? row.value : null;
  },
  setKV(key, value) {
    db.prepare('INSERT OR REPLACE INTO server_kv (key, value) VALUES (?, ?)').run(key, value);
  },

  // User management
  getUserByEmail(email) {
    return db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  },
  // Returns the account row merged with its resolved-gym link (WP-D3) — see
  // mergeUserWithGym above. `user.jwt`, `.encrypted_password`, `.priority`,
  // `.display_name`, `.profile_json`, `.profile_synced_at`, `.calendar_token` all
  // resolve from `user_gyms` transparently; every existing call site is unaffected.
  getUserById(id) {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    return mergeUserWithGym(user, resolveActiveGymId(id));
  },
  // Create an app account with NO gym attached (Decision D4).
  // The only way an account is created (signup and the dev mock login): it is
  // gym-independent by design — the account can outlive any membership, so linking
  // a gym is a separate, explicit step (POST /api/my-gyms/link).
  createAccount(email, password) {
    // `users.encrypted_password` is NOT NULL — a leftover from when an account
    // literally WAS a gym login. It has been vestigial since WP-D3 (user_gyms is
    // the source of truth), but dropping the constraint means rebuilding `users`,
    // which ~10 tables cascade-reference; not worth that risk for a dead column.
    // Writing '' instead, and mergeUserWithGym treats an empty value as absent so
    // nothing downstream can mistake it for a credential. Removing the column
    // properly is on the backlog.
    const result = db.prepare("INSERT INTO users (email, encrypted_password, priority) VALUES (?, '', 200)").run(email);
    const userId = result.lastInsertRowid;
    this.setAccountPassword(userId, password, { revokeTokens: false }); // brand new: nothing to revoke
    return userId;
  },

  // Invalidate every stored gym credential on the account. Called by account
  // recovery: if an account needed recovering, its stored secrets should not be
  // assumed safe. Clearing the password and session (rather than deleting the
  // link) keeps the user's queue, spot maps and priority tier intact — they just
  // re-authenticate each gym before those can be used again. Returns the gym ids
  // reset so the UI can name them.
  //
  // `exceptGymId` exists only for callers that have *just* verified a specific
  // gym in the same flow; recovery no longer does (it stopped using gym logins
  // as proof of identity), so it passes nothing and everything is reset.
  resetGymCredentials(userId, exceptGymId = null) {
    const others = db.prepare('SELECT gym_id FROM user_gyms WHERE user_id = ? AND gym_id IS NOT ?')
      .all(userId, exceptGymId).map((r) => r.gym_id);
    const tx = db.transaction(() => {
      for (const gymId of others) {
        db.prepare(`UPDATE user_gyms SET encrypted_password = NULL, session_json = NULL,
                    status = 'needs_relogin', updated_at = CURRENT_TIMESTAMP,
                    relogin_failures = 0, relogin_rejections = 0, relogin_suspended = 0,
                    last_relogin_failure_at = NULL, last_relogin_error = NULL
                    WHERE user_id = ? AND gym_id = ?`).run(userId, gymId);
      }
    });
    tx();
    return others;
  },

  // Both fire from a LOGIN — one specific gym, known to the caller at the point
  // of call (the gym that was just authenticated against). Accepting it
  // explicitly avoids a second, independent resolution landing on a different
  // gym than the one the login actually used.
  updateUserCredentials(userId, encryptedPassword, jwt, jwtExpiresAt, gymId = null) {
    // users.jwt is no longer written: it duplicated the gym token in plaintext (see migrateSessionEncryption).
    db.prepare('UPDATE users SET encrypted_password = ?, jwt = NULL, jwt_expires_at = ? WHERE id = ?')
      .run(encryptedPassword, jwtExpiresAt, userId);
    this.upsertUserGym(userId, gymId || resolveActiveGymId(userId), {
      encrypted_password: encryptedPassword,
      session_json: jwt ? JSON.stringify({ accessToken: jwt, expiresAt: jwtExpiresAt || null }) : null,
      // A login just proved the credential against the gym (U1-9). Only when a
      // session was actually issued — storing a password alone proves nothing.
      ...(jwt ? { last_authenticated_at: new Date().toISOString() } : {}),
    });
  },
  updateUserJWT(userId, jwt, jwtExpiresAt, gymId = null) {
    db.prepare('UPDATE users SET jwt = NULL, jwt_expires_at = ? WHERE id = ?')
      .run(jwtExpiresAt, userId);
    this.upsertUserGym(userId, gymId || resolveActiveGymId(userId), {
      session_json: jwt ? JSON.stringify({ accessToken: jwt, expiresAt: jwtExpiresAt || null }) : null,
      ...(jwt ? { last_authenticated_at: new Date().toISOString() } : {}), // U1-9, as above
    });
  },
  // Persist a full AuthSession against an EXPLICIT gym (WP-D7).
  //
  // updateUserJWT above resolves the active gym and stores only an access token.
  // Neither is right for background session renewal: the cron has no request
  // context and may be renewing a gym the user isn't currently looking at, and
  // dropping `refreshToken`/`meta` would throw away exactly what a refresh-token
  // platform like MarianaTek needs to renew again next time.
  setGymSession(userId, gymId, session) {
    if (!gymId) throw new Error('setGymSession requires an explicit gymId');
    this.upsertUserGym(userId, gymId, {
      session_json: session ? JSON.stringify(require('./policies').sessionMaterial(session)) : null,
      // A new session means the stored credential was just proven against the
      // gym. Only stamped when a session is actually issued — clearing a session
      // (a failed renewal) must not look like a successful authentication.
      ...(session ? { last_authenticated_at: new Date().toISOString() } : {}),
    });
    // Dual-write the vestigial users.* columns only when this IS the active gym,
    // so renewing a background gym can't overwrite the active one's token.
    if (gymId === resolveActiveGymId(userId)) {
      db.prepare('UPDATE users SET jwt = NULL, jwt_expires_at = ? WHERE id = ?')
        .run(session ? (session.expiresAt || null) : null, userId);
    }
  },
  getUserSession(userId, gymId) {
    const resolvedGym = gymId || resolveActiveGymId(userId);
    const link = this.getUserGym(userId, resolvedGym);
    if (link && link.session_json) {
      try {
        const s = JSON.parse(openSession(link.session_json));
        if (s && s.accessToken) return s;
      } catch (_) {}
    }
    const user = this.getUserById(userId);
    return user?.jwt ? { accessToken: user.jwt } : null;
  },
  updateUserDisplayName(userId, displayName, gymId = null) {
    db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(displayName, userId);
    this.upsertUserGym(userId, gymId || resolveActiveGymId(userId), { display_name: displayName });
  },
  // Cache the full CodexFit profile JSON for the admin detail view. Also backfills
  // display_name so the user list stays populated even if it was never set.
  // A profile is per gym — caching it against a guessed gym overwrites that
  // gym's real profile with another's. Callers wrap this in try/catch (it's
  // always best-effort), so a strict throw here is safe to let surface.
  cacheUserProfile(userId, profile, gymId = null) {
    if (!profile || typeof profile !== 'object') return;
    const targetGym = resolveGymStrict(userId, gymId, 'cacheUserProfile');
    const displayName = [profile.first_name, profile.last_name].filter(Boolean).join(' ') || null;
    const profileJson = JSON.stringify(require('./policies').withoutLoginDetails(profile));
    const profileSyncedAt = new Date().toISOString();
    // The vestigial `users.*` dual-write only means anything for the ACTIVE gym
    // (same rule as setGymSession) — writing it for a background gym would show
    // that gym's name/profile in places that read the account-level columns.
    if (targetGym === resolveActiveGymId(userId)) {
      db.prepare('UPDATE users SET profile_json = ?, profile_synced_at = CURRENT_TIMESTAMP WHERE id = ?')
        .run(profileJson, userId);
      if (displayName) db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(displayName, userId);
    }
    const fields = { profile_json: profileJson, profile_synced_at: profileSyncedAt };
    if (displayName) fields.display_name = displayName;
    this.upsertUserGym(userId, targetGym, fields);
  },
  // Called from `authenticateToken`, i.e. on EVERY authenticated request, so it
  // is throttled in SQL rather than firing a write per call. The predicate does
  // the throttling without a preceding read.
  //
  // It used to live on `/api/proxy/*` only, which made it CodexFit-only by
  // accident: a MarianaTek account never touches the proxy, so its `last_seen_at`
  // never moved and the admin panel reported every JAB user as dormant. As the
  // client migrated off the proxy the same staleness started reaching Psycle
  // accounts too.
  touchUserLastSeen(userId) {
    db.prepare(`
      UPDATE users SET last_seen_at = CURRENT_TIMESTAMP
      WHERE id = ?
        AND (last_seen_at IS NULL OR last_seen_at < datetime('now', '-5 minutes'))
    `).run(userId);
  },

  // Auto-bookings
  getPendingAutoBookings() {
    // ── Gym scoping rule for everything below (WP-D6) ────────────────────────
    //
    // Two kinds of query, and getting them the wrong way round breaks something
    // silently in one direction or the other:
    //
    //   Per-user accessors  → scope to resolveActiveGymId(userId). These serve a
    //     request or render a list, so they must show one gym's rows only. Note
    //     several of these tables key on PROVIDER ids (studio_id, event_id) which
    //     are only unique within a gym — Psycle studio 138 and a JAB studio 138
    //     are different rooms, and an unscoped read merges them.
    //
    //   Cross-user background scanners → NO gym filter, but must select gym_id so
    //     the caller can route per row. A user's JAB auto-book must fire while
    //     their ACTIVE gym is Psycle; filtering these to the active gym would
    //     quietly stop background work for every non-active gym. That is
    //     getPendingAutoBookings, getActiveAutoUpgrades and getAllBookingCache.
    //
    // Accessors keyed on a table's own primary key (id) are deliberately left
    // alone: `id` is globally unique, so adding a gym predicate buys nothing and
    // introduces a silent no-op whenever the row's gym isn't the active one.

    // JOIN user_gyms (scoped to each booking's own gym_id, WP-D3) for gym-specific
    // priority so the scheduler can tier-sort + shuffle within tier. LEFT JOIN +
    // COALESCE defends against a booking whose gym link is somehow missing.
    // Lower priority value = higher precedence (default 100; set to e.g. 10 for VIPs).
    return db.prepare(`
      SELECT ab.*, COALESCE(ug.priority, 100) AS priority
      FROM auto_bookings ab
      LEFT JOIN user_gyms ug ON ug.user_id = ab.user_id AND ug.gym_id = ab.gym_id
      WHERE ab.status = 'pending' AND ab.executed_at IS NULL AND ug.account_enabled = 1 AND ug.status = 'active'
      ORDER BY priority ASC, ab.created_at ASC
    `).all();
  },
  getUserAutoBookings(userId, gymId = undefined) {
    if (gymId === 'all') {
      return db.prepare('SELECT * FROM auto_bookings WHERE user_id = ? ORDER BY id DESC').all(userId);
    }
    const resolvedGym = gymId !== undefined ? gymId : resolveActiveGymId(userId);
    if (!resolvedGym) {
      return db.prepare('SELECT * FROM auto_bookings WHERE user_id = ? ORDER BY id DESC').all(userId);
    }
    return db.prepare('SELECT * FROM auto_bookings WHERE user_id = ? AND gym_id = ? ORDER BY id DESC')
      .all(userId, resolvedGym);
  },
  // C5-3: everything this ONE user has queued, across every gym — competing-
  // booking detection compares across gyms, so this is deliberately not
  // gym-scoped. Scoped to the user, so it never sees anyone else's queue.
  getPendingAutoBookingsAllGyms(userId) {
    return db.prepare("SELECT * FROM auto_bookings WHERE user_id = ? AND status = 'pending' AND executed_at IS NULL ORDER BY id DESC").all(userId);
  },
  // Per-GYM quota, not per-account: a Psycle queue must not consume a JAB
  // allowance. (The limit itself lives in server.js — see layer G.)
  countPendingAutoBookings(userId, gymId = null) {
    const targetGym = resolveGymStrict(userId, gymId, 'countPendingAutoBookings');
    return db.prepare("SELECT COUNT(*) AS n FROM auto_bookings WHERE user_id = ? AND gym_id = ? AND status = 'pending' AND executed_at IS NULL")
      .get(userId, targetGym).n;
  },
  addAutoBooking(userId, eventId, className, instructorName, studioName, locationName, startAt, preferences, studioId = null, groupName = null, releaseAt = null, gymId = null, instructorImageUrl = null, durationMin = null) {
    const targetGym = resolveGymStrict(userId, gymId, 'addAutoBooking');
    const result = db.prepare(`
      INSERT INTO auto_bookings (user_id, gym_id, event_id, studio_id, class_name, instructor_name, instructor_image_url, studio_name, location_name, start_at, preferences, group_name, release_at, duration_min)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(userId, targetGym, eventId, studioId, className, instructorName, instructorImageUrl, studioName, locationName, startAt, JSON.stringify(preferences), groupName, releaseAt, Number(durationMin) > 0 ? Number(durationMin) : null);
    return result.lastInsertRowid;
  },
  updatePendingAutoBookingRelease(id, previousRelease, releaseAt) {
    return db.prepare(`UPDATE auto_bookings SET release_at = ?
      WHERE id = ? AND status = 'pending' AND executed_at IS NULL AND release_at IS ?`).run(releaseAt, id, previousRelease).changes;
  },
  updateAutoBookingPreferences(id, userId, preferences) {
    db.prepare('UPDATE auto_bookings SET preferences = ? WHERE id = ? AND user_id = ?')
      .run(JSON.stringify(preferences), id, userId);
  },
  getAutoBookingParticipants(autoBookingId, userId) {
    return db.prepare(`SELECT * FROM auto_booking_participants
      WHERE auto_booking_id = ? AND user_id = ? ORDER BY id ASC`).all(autoBookingId, userId);
  },
  replaceAutoBookingParticipants(autoBookingId, userId, gymId, eventId, participants) {
    const tx = db.transaction(() => {
      const current = this.getAutoBookingParticipants(autoBookingId, userId);
      const currentByKey = new Map(current.map((row) => [row.participant_key, row]));
      for (const row of current.filter((item) => item.status === 'success')) {
        const incoming = participants.find((item) => item.participantKey === row.participant_key);
        if (!incoming || incoming.participantType !== row.participant_type || incoming.guestEmail !== row.guest_email || incoming.guestName !== row.guest_name) {
          const error = new Error('You can\'t change a participant whose booking is already confirmed.');
          error.code = 'BOOKED_PARTICIPANT_LOCKED'; error.status = 409; throw error;
        }
      }
      db.prepare(`DELETE FROM auto_booking_participants
        WHERE auto_booking_id = ? AND user_id = ? AND status != 'success'`).run(autoBookingId, userId);
      const put = db.prepare(`INSERT INTO auto_booking_participants
        (auto_booking_id, user_id, gym_id, event_id, participant_key, participant_type, guest_email, guest_name)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(auto_booking_id, participant_key) DO NOTHING`);
      participants.forEach((item) => put.run(autoBookingId, userId, gymId, String(eventId), item.participantKey, item.participantType, item.guestEmail, item.guestName));
    });
    tx();
  },
  markAutoBookingParticipant(autoBookingId, userId, participantKey, patch = {}) {
    const status = patch.status || 'pending';
    db.prepare(`UPDATE auto_booking_participants SET status = ?, booking_id = COALESCE(?, booking_id),
      slot_id = COALESCE(?, slot_id), failure_code = ?, failure_message = ?, attempted_at = CURRENT_TIMESTAMP,
      resolved_at = CASE WHEN ? IN ('success', 'failed', 'unknown') THEN CURRENT_TIMESTAMP ELSE resolved_at END,
      updated_at = CURRENT_TIMESTAMP
      WHERE auto_booking_id = ? AND user_id = ? AND participant_key = ?`)
      .run(status, patch.bookingId == null ? null : String(patch.bookingId), patch.slotId == null ? null : String(patch.slotId), patch.failureCode || null, patch.failureMessage || null, status, autoBookingId, userId, participantKey);
  },
  saveAutoBookingWithStudioDraft({ mode, id = null, userId, gymId, eventId, booking = null, preferences, participants, studioDraft = null }) {
    const targetGym = resolveGymStrict(userId, gymId, 'saveAutoBookingWithStudioDraft');
    if (studioDraft) {
      if (String(studioDraft.studioId) !== String(booking?.studioId)) {
        const error = new Error(spotCopy('Your saved {spotNoun} picks are for a different studio. Pick {spotNoun}s for this studio instead.')); error.code = 'STUDIO_DRAFT_MISMATCH'; error.status = 400; throw error;
      }
      if (studioDraft.gymId && studioDraft.gymId !== targetGym) {
        const error = new Error(spotCopy('Your saved {spotNoun} picks are for a different gym. Pick {spotNoun}s for this gym instead.')); error.code = 'STUDIO_DRAFT_GYM_MISMATCH'; error.status = 400; throw error;
      }
    }
    const writeParticipants = (autoBookingId) => {
      const existing = db.prepare(`SELECT * FROM auto_booking_participants WHERE auto_booking_id = ? AND user_id = ?`).all(autoBookingId, userId);
      for (const row of existing.filter((item) => item.status === 'success')) {
        const incoming = participants.find((item) => item.participantKey === row.participant_key);
        if (!incoming || incoming.participantType !== row.participant_type || incoming.guestEmail !== row.guest_email || incoming.guestName !== row.guest_name) {
          const error = new Error('You can\'t change a participant whose booking is already confirmed.'); error.code = 'BOOKED_PARTICIPANT_LOCKED'; error.status = 409; throw error;
        }
      }
      db.prepare(`DELETE FROM auto_booking_participants WHERE auto_booking_id = ? AND user_id = ? AND status != 'success'`).run(autoBookingId, userId);
      const put = db.prepare(`INSERT INTO auto_booking_participants
        (auto_booking_id, user_id, gym_id, event_id, participant_key, participant_type, guest_email, guest_name)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(auto_booking_id, participant_key) DO NOTHING`);
      participants.forEach((item) => put.run(autoBookingId, userId, targetGym, String(eventId), item.participantKey, item.participantType, item.guestEmail, item.guestName));
    };
    const writeDraft = () => {
      if (!studioDraft) return;
      const hasSelections = (studioDraft.preferences?.preferredSlots?.length || 0) > 0 || (studioDraft.preferences?.preferredRows?.length || 0) > 0;
      if (!hasSelections) db.prepare('DELETE FROM studio_preferences WHERE user_id = ? AND gym_id = ? AND studio_id = ?').run(userId, targetGym, studioDraft.studioId);
      else db.prepare(`INSERT INTO studio_preferences (user_id, gym_id, studio_id, preferences, updated_at)
        VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP) ON CONFLICT(user_id, gym_id, studio_id) DO UPDATE SET preferences = excluded.preferences, updated_at = CURRENT_TIMESTAMP`)
        .run(userId, targetGym, studioDraft.studioId, JSON.stringify(studioDraft.preferences));
    };
    return db.transaction(() => {
      let autoBookingId = id;
      if (mode === 'create') {
        const result = db.prepare(`INSERT INTO auto_bookings (user_id, gym_id, event_id, studio_id, class_name, instructor_name, instructor_image_url, studio_name, location_name, start_at, preferences, group_name, release_at, duration_min)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(userId, targetGym, eventId, booking.studioId, booking.className, booking.instructorName, booking.instructorImageUrl, booking.studioName, booking.locationName, booking.startAt, JSON.stringify(preferences), booking.groupName, booking.releaseAt, Number(booking.durationMin) > 0 ? Number(booking.durationMin) : null);
        autoBookingId = result.lastInsertRowid;
      } else {
        const result = db.prepare('UPDATE auto_bookings SET preferences = ? WHERE id = ? AND user_id = ? AND gym_id = ?').run(JSON.stringify(preferences), id, userId, targetGym);
        if (!result.changes) { const error = new Error('Auto-Book not found. Refresh and try again.'); error.code = 'AUTO_BOOK_NOT_FOUND'; error.status = 404; throw error; }
      }
      writeParticipants(autoBookingId);
      writeDraft();
      return autoBookingId;
    })();
  },
  deleteAutoBooking(id, userId) {
    db.prepare('DELETE FROM auto_bookings WHERE id = ? AND user_id = ?').run(id, userId);
  },
  // Gym-scoped because event_id is a PROVIDER id — unique within a gym, not
  // across them. Without the predicate a JAB event could mark a Psycle queue
  // entry executed, and vice versa.
  //
  // `gymId` is an explicit argument, NOT resolveActiveGymId(userId), because the
  // only caller is the scheduler — background, no request context — processing a
  // row that may well belong to a gym other than the user's currently-selected
  // one. Resolving here would silently fail to mark exactly those rows. Pass
  // `booking.gym_id` from the row being executed.
  markAutoBookingExecuted(eventId, userId, gymId, status, message, executedAt, statusUpdates = {}) {
    if (!gymId) throw new Error('markAutoBookingExecuted requires the gym_id of the row being executed');
    db.transaction(() => {
      const rows = db.prepare('SELECT id FROM auto_bookings WHERE event_id = ? AND user_id = ? AND gym_id = ? AND executed_at IS NULL').all(eventId, userId, gymId);
      db.prepare(`UPDATE auto_bookings SET status = ?, execution_message = ?, executed_at = ?
        WHERE event_id = ? AND user_id = ? AND gym_id = ? AND executed_at IS NULL`).run(status, message, executedAt, eventId, userId, gymId);
      if (status === 'failed') {
        for (const { id } of rows) archiveAutoBookingFailure(db.prepare('SELECT * FROM auto_bookings WHERE id = ?').get(id), statusUpdates.trace || []);
      }
    })();
  },

  // A studio-cancelled class can never be booked: retire its pending queue entries as
  // 'cancelled' (executed_at set, so scheduler and Teams queue reads, both filtered on
  // pending + executed_at IS NULL, drop them) instead of leaving them 'pending'.
  cancelPendingAutoBookingsForEvent(userId, gymId, eventId, message = 'Class was cancelled by the studio.') {
    if (!gymId || eventId == null || eventId === '') return 0;
    return db.prepare(`
      UPDATE auto_bookings SET status = 'cancelled', execution_message = ?, executed_at = ?
      WHERE user_id = ? AND gym_id = ? AND event_id = ? AND status = 'pending' AND executed_at IS NULL
    `).run(message, new Date().toISOString(), userId, gymId, Number(eventId)).changes;
  },

  // Auto-upgrades
  getActiveAutoUpgrades() {
    return db.prepare("SELECT au.* FROM auto_upgrades au JOIN user_gyms ug ON ug.user_id = au.user_id AND ug.gym_id = au.gym_id WHERE au.status = 'active' AND ug.account_enabled = 1 AND ug.status = 'active'").all();
  },
  // C5-1: monitors the poller paused because the balance was empty. Cross-user
  // background scanner, so — like getActiveAutoUpgrades — it must NOT filter by
  // gym; the caller routes per row via row.gym_id.
  getPausedNoCreditsAutoUpgrades() {
    return db.prepare("SELECT au.* FROM auto_upgrades au JOIN user_gyms ug ON ug.user_id = au.user_id AND ug.gym_id = au.gym_id WHERE au.status = 'paused_no_credits' AND ug.account_enabled = 1 AND ug.status = 'active'").all();
  },
  // Monitors paused because the gym's polling switch is off. Background scanner:
  // no gym filter, the caller routes per row.
  getPausedDisabledAutoUpgrades() {
    return db.prepare("SELECT au.* FROM auto_upgrades au JOIN user_gyms ug ON ug.user_id = au.user_id AND ug.gym_id = au.gym_id WHERE au.status = 'paused_disabled' AND ug.account_enabled = 1 AND ug.status = 'active'").all();
  },
  getUserAutoUpgrades(userId, gymId = undefined) {
    if (gymId === 'all') {
      return db.prepare('SELECT * FROM auto_upgrades WHERE user_id = ? ORDER BY id DESC').all(userId);
    }
    const resolvedGym = gymId !== undefined ? gymId : resolveActiveGymId(userId);
    if (!resolvedGym) {
      return db.prepare('SELECT * FROM auto_upgrades WHERE user_id = ? ORDER BY id DESC').all(userId);
    }
    return db.prepare('SELECT * FROM auto_upgrades WHERE user_id = ? AND gym_id = ? ORDER BY id DESC')
      .all(userId, resolvedGym);
  },
  countActiveAutoUpgrades(userId, gymId = null) {
    const targetGym = resolveGymStrict(userId, gymId, 'countActiveAutoUpgrades');
    return db.prepare("SELECT COUNT(*) AS n FROM auto_upgrades WHERE user_id = ? AND gym_id = ? AND status = 'active'")
      .get(userId, targetGym).n;
  },
  addAutoUpgrade(userId, eventId, bookingId, currentSlotId, className, instructorName, studioName, locationName, startAt, preferences, studioId = null, groupName = null, gymId = null, members = null) {
    const targetGym = resolveGymStrict(userId, gymId, 'addAutoUpgrade');
    const result = db.prepare(`
      INSERT INTO auto_upgrades (user_id, gym_id, event_id, studio_id, booking_id, current_slot_id, original_slot_id, class_name, instructor_name, studio_name, location_name, start_at, preferences, group_name)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(userId, targetGym, eventId, studioId, bookingId, currentSlotId, currentSlotId, className, instructorName, studioName, locationName, startAt, JSON.stringify(preferences), groupName);
    // More than one reservation = a GROUP monitor (moved together). One row per
    // reservation (the lead is included).
    if (Array.isArray(members) && members.length > 1) {
      const ins = db.prepare('INSERT OR IGNORE INTO auto_upgrade_members (upgrade_id, booking_id, slot_id, original_slot_id, is_guest) VALUES (?, ?, ?, ?, ?)');
      for (const m of members) ins.run(result.lastInsertRowid, Number(m.bookingId), String(m.slotId), String(m.slotId), m.isGuest ? 1 : 0);
    }
    return result.lastInsertRowid;
  },
  getAutoUpgradeMembers(upgradeId) {
    return db.prepare('SELECT * FROM auto_upgrade_members WHERE upgrade_id = ? ORDER BY id ASC').all(upgradeId);
  },
  // After a member's spot moves: follow its new booking id and slot. Keeps the row (and
  // original_slot_id) so "originally spot X" survives.
  replaceAutoUpgradeMember(upgradeId, oldBookingId, newBookingId, newSlotId) {
    db.prepare('UPDATE auto_upgrade_members SET booking_id = ?, slot_id = ? WHERE upgrade_id = ? AND booking_id = ?')
      .run(Number(newBookingId), String(newSlotId), upgradeId, Number(oldBookingId));
  },
  setAutoUpgradeMemberSlot(upgradeId, bookingId, slotId) {
    db.prepare('UPDATE auto_upgrade_members SET slot_id = ? WHERE upgrade_id = ? AND booking_id = ?')
      .run(String(slotId), upgradeId, Number(bookingId));
  },
  // [Claude 2026-10-11] Re-add a member after a cancel-first rebook (the row was removed when the
  // old reservation was released, so persisted state never names a cancelled booking).
  addAutoUpgradeMember(upgradeId, bookingId, slotId, originalSlotId = null) {
    db.prepare('INSERT OR REPLACE INTO auto_upgrade_members (upgrade_id, booking_id, slot_id, original_slot_id, is_guest) VALUES (?, ?, ?, ?, 0)')
      .run(upgradeId, Number(bookingId), String(slotId), String(originalSlotId ?? slotId));
  },
  // [Claude 2026-10-11] A live GROUP monitor (>1 members) covering any of these bookings.
  findLiveGroupAutoUpgradeForBookings(userId, gymId, bookingIds) {
    const ids = (bookingIds || []).map(Number).filter(Number.isFinite);
    if (!ids.length) return null;
    const q = ids.map(() => '?').join(',');
    return db.prepare(`
      SELECT u.* FROM auto_upgrades u
      WHERE u.user_id = ? AND u.gym_id = ? AND u.status IN ('active','paused_no_credits','paused_disabled')
        AND (SELECT COUNT(*) FROM auto_upgrade_members m WHERE m.upgrade_id = u.id) > 1
        AND (u.booking_id IN (${q}) OR u.id IN (SELECT upgrade_id FROM auto_upgrade_members WHERE booking_id IN (${q})))
      LIMIT 1
    `).get(userId, gymId, ...ids, ...ids) || null;
  },
  removeAutoUpgradeMember(upgradeId, bookingId) {
    db.prepare('DELETE FROM auto_upgrade_members WHERE upgrade_id = ? AND booking_id = ?').run(upgradeId, Number(bookingId));
  },
  // Gym-scoped duplicate check: a live monitor that already covers this booking (as lead or member).
  findLiveAutoUpgradeForBookings(userId, gymId, bookingIds) {
    const ids = (bookingIds || []).map(Number).filter(Number.isFinite);
    if (!ids.length) return null;
    const q = ids.map(() => '?').join(',');
    return db.prepare(`
      SELECT u.* FROM auto_upgrades u
      WHERE u.user_id = ? AND u.gym_id = ? AND u.status IN ('active','paused_no_credits','paused_disabled')
        AND (u.booking_id IN (${q}) OR u.id IN (SELECT upgrade_id FROM auto_upgrade_members WHERE booking_id IN (${q})))
      LIMIT 1
    `).get(userId, gymId, ...ids, ...ids) || null;
  },
  // A new group monitor REPLACES single-seat monitors already covering its reservations, so a
  // group and a lone-seat monitor can never act on the same booking at once. Returns the count.
  replaceSingleAutoUpgradesForBookings(userId, gymId, bookingIds, message = 'Replaced by a group Auto-Upgrade.') {
    const ids = (bookingIds || []).map(Number).filter(Number.isFinite);
    if (!ids.length) return 0;
    const q = ids.map(() => '?').join(',');
    return db.prepare(`
      UPDATE auto_upgrades SET status = 'stopped', status_message = ?
      WHERE user_id = ? AND gym_id = ? AND status IN ('active','paused_no_credits','paused_disabled')
        AND booking_id IN (${q})
        AND NOT EXISTS (SELECT 1 FROM auto_upgrade_members m WHERE m.upgrade_id = auto_upgrades.id)
    `).run(message, userId, gymId, ...ids).changes;
  },
  hasGuestBookingGroupForEvent(userId, gymId, eventId) {
    return !!db.prepare('SELECT 1 FROM guest_booking_groups WHERE user_id = ? AND gym_id = ? AND event_id = ? LIMIT 1')
      .get(userId, gymId, String(eventId));
  },
  // All upgrade monitors for a user keyed by event_id — used by the calendar feed to
  // annotate confirmed classes with "(Auto-Upgrade is enabled -- originally bike X)".
  getUserAutoUpgradesByEvent(userId) {
    const rows = db.prepare('SELECT event_id, status, current_slot_id, original_slot_id, upgraded_slot_id FROM auto_upgrades WHERE user_id = ? AND gym_id = ?')
      .all(userId, resolveActiveGymId(userId));
    const map = {};
    for (const r of rows) map[String(r.event_id)] = r;
    return map;
  },
  updateAutoUpgrade(id, userId, status, statusMessage, updates = {}) {
    const setClause = [];
    const params = [status, statusMessage];

    if (updates.currentSlotId !== undefined) {
      setClause.push('current_slot_id = ?');
      params.push(updates.currentSlotId);
    }
    if (updates.upgradedSlotId !== undefined) {
      setClause.push('upgraded_slot_id = ?');
      params.push(updates.upgradedSlotId);
    }
    if (updates.upgradedAt !== undefined) {
      setClause.push('upgraded_at = ?');
      params.push(updates.upgradedAt);
    }
    if (updates.bookingId !== undefined && updates.bookingId !== null) {
      // Cancel-then-rebook mints a new booking id; the monitor must follow it.
      setClause.push('booking_id = ?');
      params.push(updates.bookingId);
    }
    if (updates.newBookingId !== undefined) {
      setClause.push('new_booking_id = ?');
      params.push(updates.newBookingId);
    }
    if (updates.lastCheckedAt !== undefined) {
      setClause.push('last_checked_at = ?');
      params.push(updates.lastCheckedAt);
    }
    if (updates.preferences !== undefined) {
      setClause.push('preferences = ?');
      params.push(JSON.stringify(updates.preferences));
    }

    const setStr = setClause.length > 0 ? ', ' + setClause.join(', ') : '';
    db.prepare(`UPDATE auto_upgrades SET status = ?, status_message = ? ${setStr} WHERE id = ? AND user_id = ?`)
      .run(...params, id, userId);
  },
  // Re-point a monitor at the booking that now holds its seat (no status change).
  relinkAutoUpgradeBooking(id, userId, bookingId) {
    db.prepare('UPDATE auto_upgrades SET booking_id = ? WHERE id = ? AND user_id = ?').run(Number(bookingId), id, userId);
  },
  // A cancelled booking must end its monitor. Otherwise the poller sees a "better
  // seat" and books the class again for a member who just cancelled it.
  // gym_id is explicit: booking ids are unique only within a gym.
  stopAutoUpgradesForBooking(userId, gymId, bookingId, message = 'Booking was cancelled, so Auto-Upgrade stopped.') {
    if (bookingId == null || bookingId === '') return 0;
    const id = Number(bookingId);
    return db.prepare(`
      UPDATE auto_upgrades SET status = 'stopped', status_message = ?
      WHERE user_id = ? AND gym_id = ? AND status IN ('active', 'paused_no_credits', 'paused_disabled')
        AND (booking_id = ? OR new_booking_id = ?
          OR id IN (SELECT upgrade_id FROM auto_upgrade_members WHERE booking_id = ?))
    `).run(message, userId, gymId, id, id, id).changes;
  },
  deleteAutoUpgrade(id, userId) {
    db.prepare('DELETE FROM auto_upgrades WHERE id = ? AND user_id = ?').run(id, userId);
  },

  // F-12 favourites (gym-neutral). Per-user accessors scope to ONE gym; `studio_id` is a provider
  // id, so an unscoped read would hand one gym's favourite to another's timetable. A multi-gym
  // account with no gym named is a call-site bug (resolveGymStrict throws), not a guess.
  listFavourites(userId, gymId = null) {
    const g = resolveGymStrict(userId, gymId, 'listFavourites');
    return db.prepare(`SELECT studio_id, day_of_week, start_time, class_name, discipline,
        instructor_name, studio_name, location_name FROM favourites
        WHERE user_id = ? AND gym_id = ? ORDER BY day_of_week, start_time, studio_id`).all(userId, g)
      .map((r) => {
        const o = { studioId: r.studio_id, dayOfWeek: r.day_of_week, startTime: r.start_time };
        if (r.class_name) o.className = r.class_name;
        if (r.discipline) o.discipline = r.discipline;
        if (r.instructor_name) o.instructorName = r.instructor_name;
        if (r.studio_name) o.studioName = r.studio_name;
        if (r.location_name) o.locationName = r.location_name;
        return o;
      });
  },
  countFavourites(userId, gymId = null) {
    const g = resolveGymStrict(userId, gymId, 'countFavourites');
    return db.prepare('SELECT COUNT(*) c FROM favourites WHERE user_id = ? AND gym_id = ?').get(userId, g).c;
  },
  // Idempotent: re-adding refreshes the labels and keeps the one row.
  addFavourite(userId, gymId, slot) {
    const g = resolveGymStrict(userId, gymId, 'addFavourite');
    db.prepare(`INSERT INTO favourites (user_id, gym_id, studio_id, day_of_week, start_time,
        class_name, discipline, instructor_name, studio_name, location_name)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, gym_id, studio_id, day_of_week, start_time) DO UPDATE SET
          class_name = COALESCE(excluded.class_name, class_name),
          discipline = COALESCE(excluded.discipline, discipline),
          instructor_name = COALESCE(excluded.instructor_name, instructor_name),
          studio_name = COALESCE(excluded.studio_name, studio_name),
          location_name = COALESCE(excluded.location_name, location_name)`)
      .run(userId, g, String(slot.studioId), slot.dayOfWeek, slot.startTime,
        slot.className || null, slot.discipline || null, slot.instructorName || null,
        slot.studioName || null, slot.locationName || null);
    return true;
  },
  removeFavourite(userId, gymId, slot) {
    const g = resolveGymStrict(userId, gymId, 'removeFavourite');
    return db.prepare(`DELETE FROM favourites WHERE user_id = ? AND gym_id = ? AND studio_id = ?
        AND day_of_week = ? AND start_time = ?`)
      .run(userId, g, String(slot.studioId), slot.dayOfWeek, slot.startTime).changes > 0;
  },

  // Dismissed studio-cancelled bookings (display-only hide; see the table comment).
  dismissCancelledBookings(userId, gymId, bookingIds) {
    const g = resolveGymStrict(userId, gymId, 'dismissCancelledBookings');
    const ins = db.prepare('INSERT OR IGNORE INTO dismissed_cancelled_bookings (user_id, gym_id, booking_id) VALUES (?, ?, ?)');
    db.transaction(() => { for (const id of bookingIds) ins.run(userId, g, String(id)); })();
    return bookingIds.length;
  },
  getDismissedCancelledBookingIds(userId, gymId = null) {
    const g = resolveGymStrict(userId, gymId, 'getDismissedCancelledBookingIds');
    return new Set(db.prepare('SELECT booking_id FROM dismissed_cancelled_bookings WHERE user_id = ? AND gym_id = ?')
      .all(userId, g).map((r) => r.booking_id));
  },
  undismissBookings(userId, gymId, bookingIds) {
    const g = resolveGymStrict(userId, gymId, 'undismissBookings');
    const del = db.prepare('DELETE FROM dismissed_cancelled_bookings WHERE user_id = ? AND gym_id = ? AND booking_id = ?');
    db.transaction(() => { for (const id of bookingIds) del.run(userId, g, String(id)); })();
  },

  // Studio Preferences
  // studio_id is a PROVIDER id, so these MUST be gym-scoped: Psycle studio 138
  // and a JAB studio 138 are different rooms with different floor plans, and an
  // unscoped read would hand one gym's spot map to the other's booking flow.
  getStudioPreferences(userId, gymId = null) {
    return db.prepare('SELECT * FROM studio_preferences WHERE user_id = ? AND gym_id = ?')
      .all(userId, gymId || resolveActiveGymId(userId));
  },
  // How many queued Auto-Books and live Auto-Upgrades depend on one studio's shared
  // map (this gym + studio only). Shown before the member removes the map.
  countStudioMapDependents(userId, studioId, gymId = null) {
    const targetGym = resolveGymStrict(userId, gymId, 'countStudioMapDependents');
    const sid = String(studioId);
    const autoBooks = db.prepare("SELECT COUNT(*) AS n FROM auto_bookings WHERE user_id = ? AND gym_id = ? AND CAST(studio_id AS TEXT) = ? AND status = 'pending' AND executed_at IS NULL")
      .get(userId, targetGym, sid).n;
    const autoUpgrades = db.prepare("SELECT COUNT(*) AS n FROM auto_upgrades WHERE user_id = ? AND gym_id = ? AND CAST(studio_id AS TEXT) = ? AND status IN ('active','paused_no_credits','paused_disabled')")
      .get(userId, targetGym, sid).n;
    return { autoBooks, autoUpgrades };
  },
  // Resolve a single studio's live preferred spot map (the shared source of truth).
  // `studio_id` is a PROVIDER id, unique only inside one gym — pass the ROW's own
  // gym whenever you have one, exactly as the writer (setStudioPreference) does.
  getStudioPreference(userId, studioId, gymId = null) {
    if (studioId == null) return null;
    const row = db.prepare('SELECT preferences FROM studio_preferences WHERE user_id = ? AND gym_id = ? AND studio_id = ?')
      .get(userId, gymId || resolveActiveGymId(userId), studioId);
    return row ? JSON.parse(row.preferences) : null;
  },
  // `studio_id` is a PROVIDER id, unique only inside one gym, so a map saved
  // without a named gym lands on whichever one happens to resolve — writing one
  // gym's preferred spots over another's studio of the same id.
  setStudioPreference(userId, studioId, preferences, gymId = null) {
    const targetGym = resolveGymStrict(userId, gymId, 'setStudioPreference');
    const hasSelections = (preferences?.preferredSlots?.length || 0) > 0
      || (preferences?.preferredRows?.length || 0) > 0;
    if (!hasSelections) {
      db.prepare('DELETE FROM studio_preferences WHERE user_id = ? AND gym_id = ? AND studio_id = ?')
        .run(userId, targetGym, studioId);
      return;
    }
    db.prepare(`
      INSERT INTO studio_preferences (user_id, gym_id, studio_id, preferences, updated_at)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, gym_id, studio_id) DO UPDATE SET preferences = excluded.preferences, updated_at = CURRENT_TIMESTAMP
    `).run(userId, targetGym, studioId, JSON.stringify(preferences));
  },

  // Settings — one flat blob to every caller, two rows underneath (WP-D6).
  //
  // The blob mixes two scopes. `notifications` is about the person; a Psycle
  // `detectedBookingOffset` driving a JAB countdown is exactly the silent-wrong
  // failure this phase exists to remove. So the store splits, and the split is
  // invisible above this seam: get merges, set fans out, callers are unchanged.
  // `gymId` matters only for the gym-scoped half — pass a ROW's own gym
  // whenever you have one (a booking, an upgrade monitor). Background code with
  // no row to read it from (a cron sweep with no request context) falls back to
  // the deterministic default, same as every other still-ambient read.
  getUserSettings(userId, gymId = null) {
    const acct = db.prepare('SELECT preferences FROM account_settings WHERE user_id = ?').get(userId);
    const gym = db.prepare('SELECT preferences FROM settings WHERE user_id = ? AND gym_id = ?')
      .get(userId, gymId || resolveActiveGymId(userId));
    if (!acct && !gym) return null;
    return { ...parseJsonOr(acct && acct.preferences, {}), ...parseJsonOr(gym && gym.preferences, {}) };
  },
  // Export halves (C3-16): the account-scoped keys, and ONE gym's keys. Kept
  // separate because a backup that flattened them could not say which gym a
  // gym-scoped key belonged to, and restoring it then had to guess.
  getAccountSettings(userId) {
    const row = db.prepare('SELECT preferences FROM account_settings WHERE user_id = ?').get(userId);
    return parseJsonOr(row && row.preferences, {});
  },
  getGymSettings(userId, gymId) {
    const row = db.prepare('SELECT preferences FROM settings WHERE user_id = ? AND gym_id = ?').get(userId, gymId);
    return parseJsonOr(row && row.preferences, {});
  },
  splitSettingsByScope,
  /**
   * MERGE a patch of settings — only the keys the caller actually changed.
   *
   * This used to REPLACE both blobs wholesale, which is why every caller sent
   * the entire merged settings object back on every save. That made each save
   * gym-ambiguous: a request to change your theme also rewrote the gym half,
   * and nothing in it said which gym that half belonged to.
   *
   * Merging lets a caller send `{ theme: 'dark' }` and nothing else. The gym is
   * then only required when the patch actually touches a gym-scoped key — and
   * on a multi-gym account it is required rather than guessed.
   *
   * Note this means a key can be changed but never removed. Settings are set,
   * not deleted; removing one would need its own operation.
   */
  setUserSettings(userId, patch, gymId = null) {
    const { account, gym } = splitSettingsByScope(patch);
    const hasAccount = Object.keys(account).length > 0;
    const hasGym = Object.keys(gym).length > 0;
    // Resolved BEFORE the transaction: an unnamed gym must fail without having
    // written the account half, or a rejected save is still half-applied.
    const targetGym = hasGym ? resolveGymStrict(userId, gymId, 'setUserSettings') : null;

    const tx = db.transaction(() => {
      if (hasAccount) {
        const row = db.prepare('SELECT preferences FROM account_settings WHERE user_id = ?').get(userId);
        const merged = { ...parseJsonOr(row && row.preferences, {}), ...account };
        db.prepare(`
          INSERT INTO account_settings (user_id, preferences, updated_at)
          VALUES (?, ?, CURRENT_TIMESTAMP)
          ON CONFLICT(user_id) DO UPDATE SET preferences = excluded.preferences, updated_at = CURRENT_TIMESTAMP
        `).run(userId, JSON.stringify(merged));
      }
      if (hasGym) {
        const row = db.prepare('SELECT preferences FROM settings WHERE user_id = ? AND gym_id = ?')
          .get(userId, targetGym);
        const merged = { ...parseJsonOr(row && row.preferences, {}), ...gym };
        db.prepare(`
          INSERT INTO settings (user_id, gym_id, preferences, updated_at)
          VALUES (?, ?, ?, CURRENT_TIMESTAMP)
          ON CONFLICT(user_id, gym_id) DO UPDATE SET preferences = excluded.preferences, updated_at = CURRENT_TIMESTAMP
        `).run(userId, targetGym, JSON.stringify(merged));
      }
    });
    tx();
  },

  // Push Subscriptions
  getPushSubscriptions(userId) {
    return db.prepare('SELECT * FROM push_subscriptions WHERE user_id = ?').all(userId);
  },
  deleteAllUserData(userId) {
    db.pragma('foreign_keys = ON');
    // T-1 §7.5: hand over any Team this account is the last Captain of BEFORE the
    // cascade removes its memberships. Lazy require: teams.js depends on this module.
    // One transaction: a failed delete must not leave a handover applied.
    db.transaction(() => {
      require('./teams').beforeAccountDelete(userId);
      db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    })();
  },

  // User lookups (for background notification jobs)
  getUserIdsWithPushSubs() {
    return db.prepare('SELECT DISTINCT user_id FROM push_subscriptions').all().map(r => r.user_id);
  },

  // Booking cache (for cancellation reminders — no per-minute API polling)
  // The DELETE is gym-scoped too, and that matters more than the INSERT: an
  // unscoped "replace this user's cache" would wipe the OTHER gym's bookings
  // every time one gym synced, so whichever gym synced last would be the only
  // one with reminders.
  /**
   * Replace the reminder cache, filing each booking under ITS OWN gym.
   *
   * This used to resolve one gym and write every row under it. The client syncs
   * the MERGED list (one call, every linked gym), so on a two-gym account every
   * JAB booking was stored as a Psycle row while the other gym's rows were
   * never refreshed — they just went stale and kept firing reminders, because
   * the cancellation scanner reads every row and routes by `gym_id`.
   *
   * @param scopeGymIds the gyms this call is AUTHORITATIVE for. They are cleared
   *   even when the payload has no rows for them, which is how the last booking
   *   at a gym actually disappears. Defaults to just the gyms present in the
   *   payload, so a single-gym caller cannot wipe another gym's cache.
   */
  /*
   * T-2 options: `origin` ('server' only from booking-sync.js's own fetch; anything else
   * is stored as 'client'); `serverBookingIds` (a Set of GYM-QUALIFIED `gymId:bookingId`
   * keys for the server's own rows carried through a client merge, stored as 'server'.
   * Bare ids collide across gyms: a client push to gym B must never inherit gym A's
   * server origin); `retainStartedMs` keeps SERVER rows that started within that window
   * and are absent from the payload (a gym's list drops a class once it starts). A kept
   * row is left AS IS (not stamped `missing_since`): dropping off the upcoming list after
   * the start is expected, not a cancellation. A row that vanished BEFORE its start is
   * deleted here (a real cancel). Rows stamped by older builds are tolerated by the Team
   * projection (missing_since at/after start counts as attended).
   */
  replaceBookingCache(userId, bookings, scopeGymIds = null, { origin = 'client', serverBookingIds = null, retainStartedMs = 0, now = Date.now() } = {}) {
    const list = Array.isArray(bookings) ? bookings : [];
    const baseOrigin = origin === 'server' ? 'server' : 'client';
    const rowsByGym = new Map();
    for (const b of list) {
      if (b.bookingId == null || !b.startAt) continue;
      const gym = b.gymId || resolveGymStrict(userId, null, 'replaceBookingCache');
      if (!rowsByGym.has(gym)) rowsByGym.set(gym, []);
      rowsByGym.get(gym).push(b);
    }
    const scope = (scopeGymIds && scopeGymIds.length)
      ? [...new Set(scopeGymIds)]
      : [...rowsByGym.keys()];

    const del = db.prepare('DELETE FROM booking_cache WHERE user_id = ? AND gym_id = ?');
    const delOne = db.prepare('DELETE FROM booking_cache WHERE id = ?');
    const sel = db.prepare("SELECT id, booking_id, start_at, origin FROM booking_cache WHERE user_id = ? AND gym_id = ?");
    const ins = db.prepare(`
      INSERT OR REPLACE INTO booking_cache
        (user_id, gym_id, booking_id, event_id, start_at, class_name, group_name, instructor_name, studio_name, location_name, slot_label, duration_min, location_address, origin, synced_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `);
    const keepStarted = (row, incoming) => {
      if (!(retainStartedMs > 0) || row.origin !== 'server' || incoming.has(String(row.booking_id))) return false;
      const t = Date.parse(row.start_at);
      return Number.isFinite(t) && t <= now && t > now - retainStartedMs;
    };
    const tx = db.transaction((uid) => {
      for (const gym of scope) {
        if (!(retainStartedMs > 0)) { del.run(uid, gym); continue; }
        const incoming = new Set((rowsByGym.get(gym) || []).map((b) => String(b.bookingId)));
        for (const row of sel.all(uid, gym)) {
          if (!keepStarted(row, incoming)) delOne.run(row.id);
        }
      }
      for (const [gym, rows] of rowsByGym) {
        if (!scope.includes(gym)) continue; // not ours to write
        for (const b of rows) {
          const rowOrigin = baseOrigin === 'server' || (serverBookingIds && serverBookingIds.has(`${gym}:${b.bookingId}`)) ? 'server' : 'client';
          ins.run(uid, gym, b.bookingId, b.eventId ?? null, b.startAt, b.className ?? null, b.groupName ?? null,
            b.instructorName ?? null, b.studioName ?? null, b.locationName ?? null, String(b.slotLabel ?? ''), b.durationMin ?? null, b.locationAddress ?? null, rowOrigin);
        }
      }
    });
    tx(userId);
  },

  // A guest reservation is linked to its member reservation, rather than being
  // a second self-attendee. The provider does not expose that relationship in
  // its list response, so retain it locally for safe cancellation. Every method
  // is idempotent: retries and provider/list recovery can safely re-record or
  // remove the same edge.
  upsertGuestBookingGroup(userId, gymId, eventId, primaryBookingId, guestBookingId) {
    db.prepare(`
      INSERT INTO guest_booking_groups
        (user_id, gym_id, event_id, primary_booking_id, guest_booking_id, updated_at)
      VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, gym_id, guest_booking_id) DO UPDATE SET
        event_id = excluded.event_id,
        primary_booking_id = excluded.primary_booking_id,
        updated_at = CURRENT_TIMESTAMP
    `).run(userId, gymId, String(eventId), String(primaryBookingId), String(guestBookingId));
  },
  getGuestBookingGroupByMember(userId, gymId, bookingId) {
    return db.prepare(`
      SELECT * FROM guest_booking_groups
      WHERE user_id = ? AND gym_id = ?
        AND (primary_booking_id = ? OR guest_booking_id = ?)
      ORDER BY id ASC
    `).all(userId, gymId, String(bookingId), String(bookingId));
  },
  getGuestBookingIdsForPrimary(userId, gymId, primaryBookingId) {
    return db.prepare(`
      SELECT guest_booking_id FROM guest_booking_groups
      WHERE user_id = ? AND gym_id = ? AND primary_booking_id = ?
      ORDER BY id ASC
    `).all(userId, gymId, String(primaryBookingId)).map((row) => String(row.guest_booking_id));
  },
  deleteGuestBookingGroupForGuest(userId, gymId, guestBookingId) {
    db.prepare('DELETE FROM guest_booking_groups WHERE user_id = ? AND gym_id = ? AND guest_booking_id = ?')
      .run(userId, gymId, String(guestBookingId));
  },
  deleteGuestBookingGroupsForPrimary(userId, gymId, primaryBookingId) {
    db.prepare('DELETE FROM guest_booking_groups WHERE user_id = ? AND gym_id = ? AND primary_booking_id = ?')
      .run(userId, gymId, String(primaryBookingId));
  },
  // Cross-user background scanner (cancellation reminders) — deliberately NOT
  // gym-filtered. Rows carry gym_id; the caller routes per row.
  getAllBookingCache() {
    return db.prepare('SELECT * FROM booking_cache').all();
  },
  // C5-3: this user's cached bookings across every gym (see getPendingAutoBookingsAllGyms).
  getBookingCacheAllGyms(userId) {
    return db.prepare('SELECT * FROM booking_cache WHERE user_id = ? AND start_at >= ?')
      .all(userId, new Date(Date.now() - 864e5).toISOString());
  },
  getBookingCacheForUser(userId) {
    return db.prepare('SELECT * FROM booking_cache WHERE user_id = ? AND gym_id = ?')
      .all(userId, resolveActiveGymId(userId));
  },
  // T-B: every (user, gym) link whose member has it switched on — the population
  // of the universal background booking sync. Cross-user scanner: deliberately
  // NOT scoped to an active gym (rule 2 of WP-D6).
  getEnabledGymLinks() {
    return db.prepare(`SELECT user_id, gym_id, status, relogin_suspended, account_enabled, connection_revision FROM user_gyms
      WHERE account_enabled = 1 ORDER BY user_id ASC, gym_id ASC`).all();
  },
  getBookingSyncState(userId, gymId) {
    return db.prepare('SELECT * FROM booking_sync_state WHERE user_id = ? AND gym_id = ?').get(userId, gymId) || null;
  },
  // Partial upsert: a field left undefined keeps its stored value.
  setBookingSyncState(userId, gymId, { lastSyncedAt, lastAttemptAt, lastError } = {}) {
    db.prepare(`INSERT INTO booking_sync_state (user_id, gym_id, last_synced_at, last_attempt_at, last_error)
      VALUES (@u, @g, @s, @a, @e)
      ON CONFLICT(user_id, gym_id) DO UPDATE SET
        last_synced_at = CASE WHEN @hasS THEN @s ELSE last_synced_at END,
        last_attempt_at = CASE WHEN @hasA THEN @a ELSE last_attempt_at END,
        last_error = CASE WHEN @hasE THEN @e ELSE last_error END`).run({
      u: userId, g: gymId,
      s: lastSyncedAt ?? null, a: lastAttemptAt ?? null, e: lastError ?? null,
      hasS: lastSyncedAt !== undefined ? 1 : 0, hasA: lastAttemptAt !== undefined ? 1 : 0, hasE: lastError !== undefined ? 1 : 0,
    });
  },
  pruneWaitlistCache(beforeISO) {
    db.prepare('DELETE FROM waitlist_cache WHERE start_at < ?').run(beforeISO);
  },
  pruneBookingCache(beforeISO) {
    db.prepare('DELETE FROM booking_cache WHERE start_at < ?').run(beforeISO);
  },

  // Sent-notification dedupe ledger (one-shot scheduled reminders)
  wasNotificationSent(userId, key) {
    return !!db.prepare('SELECT 1 FROM sent_notifications WHERE user_id = ? AND dedupe_key = ?').get(userId, key);
  },
  markNotificationSent(userId, key, sentAt = null) {
    // T-5: an explicit sent_at (SQLite 'YYYY-MM-DD HH:MM:SS', UTC) lets a rate limit read
    // the ledger on an injected clock; omitted, the column default applies as before.
    if (sentAt) db.prepare('INSERT OR IGNORE INTO sent_notifications (user_id, dedupe_key, sent_at) VALUES (?, ?, ?)').run(userId, key, sentAt);
    else db.prepare('INSERT OR IGNORE INTO sent_notifications (user_id, dedupe_key) VALUES (?, ?)').run(userId, key);
  },
  // T-5: how many ledger rows with this key prefix were written at or after `sinceSql`.
  countNotificationsSince(userId, keyPrefix, sinceSql) {
    const like = String(keyPrefix).replace(/[\\%_]/g, (c) => `\\${c}`) + '%';
    return db.prepare("SELECT COUNT(*) c FROM sent_notifications WHERE user_id = ? AND dedupe_key LIKE ? ESCAPE '\\' AND sent_at >= ?")
      .get(userId, like, sinceSql).c;
  },
  pruneSentNotifications(beforeISO) {
    db.prepare('DELETE FROM sent_notifications WHERE sent_at < ?').run(beforeISO);
  },

  // Admin queries (WP-D3: priority/display_name/profile_synced_at/session come
  // from user_gyms, scoped to each user's resolved gym).
  // C3-7: this used to LEFT JOIN user_gyms on one hardcoded gym id, so an account
  // not linked to that gym showed a blank display_name, default priority and no
  // session. Each user's
  // display_name/priority/profile_synced_at/session now come from THEIR OWN
  // resolved gym (resolveActiveGymId — sole link, else their earliest link; same
  // fallback chain used everywhere else with no request context), not a hardcoded one. `active_gym_id` is exposed so the admin UI
  // can label which gym a row's summary fields belong to.
  getAllUsers() {
    const rows = db.prepare(`
      SELECT
        u.id, u.email, u.created_at, u.last_seen_at, u.is_fixture,
        u.display_name AS legacy_display_name,
        u.priority AS legacy_priority,
        u.profile_synced_at AS legacy_profile_synced_at,
        (SELECT COUNT(*) FROM auto_bookings WHERE user_id = u.id AND status = 'pending' AND executed_at IS NULL) AS pending_bookings,
        (SELECT COUNT(*) FROM auto_upgrades WHERE user_id = u.id AND status = 'active') AS active_upgrades,
        (SELECT COUNT(*) FROM user_gyms WHERE user_id = u.id) AS gym_count
      FROM users u
    `).all();

    const withGym = rows.map((r) => {
      const gymId = resolveActiveGymId(r.id);
      const ug = db.prepare(
        'SELECT display_name, priority, profile_synced_at, session_json FROM user_gyms WHERE user_id = ? AND gym_id = ?'
      ).get(r.id, gymId);
      let jwtExpiresAt = null;
      if (ug && ug.session_json) { try { jwtExpiresAt = JSON.parse(openSession(ug.session_json, r.id, gymId)).expiresAt || null; } catch (_) {} }
      return {
        id: r.id,
        email: r.email,
        created_at: r.created_at,
        last_seen_at: r.last_seen_at,
        display_name: (ug ? ug.display_name : null) ?? r.legacy_display_name,
        priority: (ug ? ug.priority : null) ?? r.legacy_priority ?? 100,
        profile_synced_at: (ug ? ug.profile_synced_at : null) ?? r.legacy_profile_synced_at,
        pending_bookings: r.pending_bookings,
        active_upgrades: r.active_upgrades,
        gym_count: r.gym_count,
        active_gym_id: gymId,
        // C6-4: EVERY linked gym with background relogin trouble, not just the
        // resolved one — a JAB failure must show on an account whose summary
        // row reads Psycle.
        relogin_issues: db.prepare(`
          SELECT ug.gym_id, g.name AS gym_name, ug.relogin_failures AS failures,
                 ug.relogin_suspended AS suspended, ug.last_relogin_failure_at
          FROM user_gyms ug JOIN gyms g ON g.id = ug.gym_id
          WHERE ug.user_id = ? AND ug.relogin_failures > 0
          ORDER BY ug.gym_id`).all(r.id).map((i) => ({ ...i, suspended: !!i.suspended })),
        jwt_expires_at: jwtExpiresAt,
      };
    });

    withGym.sort((a, b) => (a.priority - b.priority) || (new Date(a.created_at) - new Date(b.created_at)));
    return withGym;
  },
  // Full per-user bundle for the admin detail drawer. Parses cached profile + all
  // per-user JSON blobs so the route layer can shape the response.
  getUserDetail(userId) {
    const gymId = resolveActiveGymId(userId);
    const base = db.prepare('SELECT id, email, created_at, last_seen_at FROM users WHERE id = ?').get(userId);
    if (!base) return null;
    const ug = db.prepare('SELECT * FROM user_gyms WHERE user_id = ? AND gym_id = ?').get(userId, gymId);
    let jwtExpiresAt = null;
    if (ug && ug.session_json) { try { jwtExpiresAt = JSON.parse(openSession(ug.session_json, userId, gymId)).expiresAt || null; } catch (_) {} }
    const user = {
      ...base,
      display_name: ug ? ug.display_name : null,
      priority: ug ? ug.priority : 100,
      profile_synced_at: ug ? ug.profile_synced_at : null,
      jwt_expires_at: jwtExpiresAt,
    };

    let profile = null;
    const profileJson = ug ? ug.profile_json : null;
    if (profileJson) { try { profile = JSON.parse(profileJson); } catch (_) {} }

    // Merged view (WP-D6): the admin drawer should show what the user actually
    // has in effect for this gym — account-scoped keys plus this gym's own.
    let settings = null;
    const sRow = db.prepare('SELECT preferences FROM settings WHERE user_id = ? AND gym_id = ?').get(userId, gymId);
    const aRow = db.prepare('SELECT preferences FROM account_settings WHERE user_id = ?').get(userId);
    if (sRow || aRow) {
      settings = { ...parseJsonOr(aRow && aRow.preferences, {}), ...parseJsonOr(sRow && sRow.preferences, {}) };
    }

    const parsePrefs = (rows) => rows.map(r => {
      let preferences = {};
      try { preferences = JSON.parse(r.preferences || '{}'); } catch (_) {}
      return { ...r, preferences };
    });

    return {
      user,
      profile,
      settings,
      autoBookings: parsePrefs(db.prepare('SELECT * FROM auto_bookings WHERE user_id = ? ORDER BY start_at ASC, id DESC').all(userId)),
      autoUpgrades: parsePrefs(db.prepare('SELECT * FROM auto_upgrades WHERE user_id = ? ORDER BY start_at ASC, id DESC').all(userId)),
      studioPreferences: parsePrefs(db.prepare('SELECT * FROM studio_preferences WHERE user_id = ? ORDER BY studio_id ASC').all(userId)),
      bookings: db.prepare('SELECT * FROM booking_cache WHERE user_id = ? ORDER BY start_at ASC').all(userId),
      gyms: this.getUserGymsPublic(userId), // WP-D4: linked gyms for the admin panel
    };
  },
  // Build a { studio_id: studio_name } map purely from DB rows (no API call).
  // Scans auto_bookings + auto_upgrades for rows that have both a studio_id and
  // a non-empty studio_name. Used as a fallback for the admin detail view's
  // studioNames field when live provider metadata cannot be fetched. Studio ids
  // are only unique within a gym, so callers should pass their selected gym.
  getStudioNameMap(gymId) {
    const gymFilter = gymId ? ' AND gym_id = ?' : '';
    const params = gymId ? [gymId] : [];
    const rows = db.prepare(`
      SELECT studio_id, MAX(studio_name) AS studio_name FROM (
        SELECT studio_id, studio_name FROM auto_bookings WHERE studio_id IS NOT NULL AND studio_name IS NOT NULL AND studio_name != ''${gymFilter}
        UNION ALL
        SELECT studio_id, studio_name FROM auto_upgrades WHERE studio_id IS NOT NULL AND studio_name IS NOT NULL AND studio_name != ''${gymFilter}
      ) GROUP BY studio_id
    `).all(...params, ...params);
    const map = {};
    for (const row of rows) {
      if (row.studio_id != null && row.studio_name) map[String(row.studio_id)] = row.studio_name;
    }
    return map;
  },
  // Priority is genuinely per-gym-registration — the scheduler joins
  // `user_gyms.priority` for a booking's OWN gym (WP-D3) — but the admin panel
  // has one "VIP" control per user, no per-gym picker. Defaulting to
  // resolveActiveGymId silently left every OTHER linked gym at the old
  // priority, so a user marked VIP kept queuing at default priority everywhere
  // except whichever gym happened to be active. Applying to every linked gym
  // when no gym is named matches what the single control actually promises.
  setUserPriority(userId, priority, gymId = null) {
    db.prepare('UPDATE users SET priority = ? WHERE id = ?').run(priority, userId);
    if (gymId) {
      this.upsertUserGym(userId, gymId, { priority });
    } else {
      for (const g of this.getUserGyms(userId)) {
        this.upsertUserGym(userId, g.gym_id, { priority });
      }
    }
  },
  deleteUser(userId) {
    db.transaction(() => { // T-1 §7.5, as deleteAllUserData: handover + delete atomically
      require('./teams').beforeAccountDelete(userId);
      db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    })();
  },

  // Idempotent per device: one row per endpoint. A repeat subscribe for the same
  // endpoint refreshes the stored keys instead of adding a row (each extra row was
  // one extra push per notification). An endpoint belongs to one browser profile,
  // so a row for it under another account is a stale one and is dropped.
  // Returns { created } so the caller can send exactly one confirmation.
  addPushSubscription(userId, subscription) {
    const endpoint = subscription && subscription.endpoint;
    const json = JSON.stringify(subscription);
    return db.transaction(() => {
      if (typeof endpoint === 'string' && endpoint) {
        const same = db.prepare('SELECT id, user_id, subscription FROM push_subscriptions').all()
          .filter((r) => { try { return JSON.parse(r.subscription).endpoint === endpoint; } catch (_) { return false; } });
        const mine = same.find((r) => r.user_id === userId);
        for (const r of same) if (!mine || r.id !== mine.id) db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(r.id);
        if (mine) {
          db.prepare('UPDATE push_subscriptions SET subscription = ? WHERE id = ?').run(json, mine.id);
          return { created: false };
        }
      }
      db.prepare('INSERT INTO push_subscriptions (user_id, subscription) VALUES (?, ?)').run(userId, json);
      return { created: true };
    })();
  },
  deletePushSubscription(userId, endpoint) {
    // We need to parse JSON subscriptions to compare endpoints, or just match endpoints in subscription string
    db.prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND subscription LIKE ?")
      .run(userId, `%${endpoint}%`);
  },

  // ─── Calendar feed (WP-D3: token lives on user_gyms; users.calendar_token is a
  // dual-written vestige for defense-in-depth during the transition) ──────────
  // The feed is ACCOUNT-level: one token, one URL, every linked gym's classes.
  // `users.calendar_token` is the source of truth; the per-gym
  // `user_gyms.calendar_token` is read only as a migration fallback, so anyone
  // already subscribed to a per-gym URL keeps working and is promoted in place
  // the first time it is read.
  getCalendarToken(userId) {
    const u = db.prepare('SELECT calendar_token FROM users WHERE id = ?').get(userId);
    if (u && u.calendar_token) return u.calendar_token;
    const ug = db.prepare('SELECT calendar_token FROM user_gyms WHERE user_id = ? AND calendar_token IS NOT NULL ORDER BY gym_id LIMIT 1').get(userId);
    if (!ug || !ug.calendar_token) return null;
    // Promote the existing per-gym token to the account so the URL the user has
    // already added to their calendar app keeps resolving.
    db.prepare('UPDATE users SET calendar_token = ? WHERE id = ?').run(ug.calendar_token, userId);
    return ug.calendar_token;
  },
  setCalendarToken(userId, token) {
    db.prepare('UPDATE users SET calendar_token = ? WHERE id = ?').run(token, userId);
    // Clear every per-gym token: leaving them live would keep old single-gym
    // feed URLs serving, which is exactly the leak a rotation is meant to close.
    db.prepare('UPDATE user_gyms SET calendar_token = NULL WHERE user_id = ?').run(userId);
  },
  getUserByCalendarToken(token) {
    if (!token) return null;
    const user = db.prepare('SELECT * FROM users WHERE calendar_token = ?').get(token);
    if (user) return mergeUserWithGym(user, resolveActiveGymId(user.id));
    // Migration fallback: a token issued before the feed became account-level.
    const ug = withOpenSession(db.prepare('SELECT * FROM user_gyms WHERE calendar_token = ?').get(token));
    if (!ug) return null;
    const legacy = db.prepare('SELECT * FROM users WHERE id = ?').get(ug.user_id);
    return mergeUserWithGym(legacy, ug.gym_id);
  },
  // Users who have turned the calendar feed on (account token + calendar.enabled).
  getCalendarEnabledUserIds() {
    const ids = [];
    const rows = db.prepare('SELECT id FROM users WHERE calendar_token IS NOT NULL').all();
    for (const r of rows) {
      try {
        const aRow = db.prepare('SELECT preferences FROM account_settings WHERE user_id = ?').get(r.id);
        const prefs = aRow ? JSON.parse(aRow.preferences) : {};
        if (prefs.calendar && prefs.calendar.enabled) ids.push(r.id);
      } catch (_) {}
    }
    return ids;
  },

  // Waitlist cache (one row per waitlisted class)
  // Gym-scoped DELETE for the same reason as replaceBookingCache: an unscoped
  // wipe would drop the other gym's waitlists on every sync.
  // scopeGymIds: if provided, only these gyms' rows are cleared/replaced; defaults
  // to the active gym for backward compatibility (legacy callers), or to the gyms
  // present in the payload if scopeGymIds is explicitly an array.
  replaceWaitlistCache(userId, list, scopeGymIds = null) {
    const allList = Array.isArray(list) ? list : [];
    const rowsByGym = new Map();
    for (const w of allList) {
      if (w.eventId == null || !w.startAt) continue;
      const gym = w.gymId || resolveActiveGymId(userId);
      if (!rowsByGym.has(gym)) rowsByGym.set(gym, []);
      rowsByGym.get(gym).push(w);
    }
    // If scopeGymIds not provided, use active gym for backward compatibility.
    const scope = (scopeGymIds && scopeGymIds.length)
      ? [...new Set(scopeGymIds)]
      : [resolveActiveGymId(userId)];

    const del = db.prepare('DELETE FROM waitlist_cache WHERE user_id = ? AND gym_id = ?');
    const ins = db.prepare(`
      INSERT OR REPLACE INTO waitlist_cache
        (user_id, gym_id, event_id, start_at, class_name, group_name, instructor_name, studio_name, location_name, studio_id, location_address, synced_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `);
    const tx = db.transaction((uid) => {
      for (const gym of scope) del.run(uid, gym);
      for (const [gym, rows] of rowsByGym) {
        if (!scope.includes(gym)) continue; // not ours to write
        for (const w of rows) {
          ins.run(uid, gym, w.eventId, w.startAt, w.className ?? null, w.groupName ?? null,
            w.instructorName ?? null, w.studioName ?? null, w.locationName ?? null, w.studioId ?? null, w.locationAddress ?? null);
        }
      }
    });
    tx(userId);
  },
  getWaitlistCacheForUser(userId) {
    return db.prepare('SELECT * FROM waitlist_cache WHERE user_id = ? AND gym_id = ?')
      .all(userId, resolveActiveGymId(userId));
  },

  // calendar_classes — the persistent store backing the feed
  // `gymId` omitted = EVERY linked gym, which is what the account-level feed
  // serializes. Pass one explicitly only when reconciling a single gym's rows.
  getCalendarClasses(userId, gymId) {
    if (gymId) {
      return db.prepare('SELECT * FROM calendar_classes WHERE user_id = ? AND gym_id = ? ORDER BY start_at ASC')
        .all(userId, gymId);
    }
    return db.prepare('SELECT * FROM calendar_classes WHERE user_id = ? ORDER BY start_at ASC').all(userId);
  },
  // Upsert one class; bumps sequence when the content hash changes so calendar
  // clients re-render the event in place.
  upsertCalendarClass(userId, c, explicitGymId) {
    // Explicit gym, because the feed writes rows for gyms the user is not
    // currently "on" — resolving the active gym here would file every gym's
    // classes under whichever one happened to be selected.
    const gymId = explicitGymId || c.gymId || resolveActiveGymId(userId);
    const existing = db.prepare('SELECT sequence, content_hash FROM calendar_classes WHERE user_id = ? AND gym_id = ? AND event_id = ?')
      .get(userId, gymId, c.eventId);
    let sequence = 0;
    if (existing) {
      sequence = existing.sequence || 0;
      if (existing.content_hash !== c.contentHash) sequence += 1;
    }
    db.prepare(`
      INSERT INTO calendar_classes
        (user_id, gym_id, event_id, start_at, duration_min, class_name, group_name, instructor_name,
         studio_name, location_name, location_address, slot_label, original_slot_label, status, upgrade_note, sequence, content_hash, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, gym_id, event_id) DO UPDATE SET
        start_at = excluded.start_at, duration_min = excluded.duration_min,
        class_name = excluded.class_name, group_name = excluded.group_name,
        instructor_name = excluded.instructor_name, studio_name = excluded.studio_name,
        location_name = excluded.location_name, location_address = excluded.location_address,
        slot_label = excluded.slot_label,
        original_slot_label = COALESCE(calendar_classes.original_slot_label, excluded.original_slot_label),
        status = excluded.status, upgrade_note = excluded.upgrade_note,
        sequence = excluded.sequence, content_hash = excluded.content_hash,
        updated_at = CURRENT_TIMESTAMP
    `).run(userId, gymId, c.eventId, c.startAt, c.durationMin ?? null, c.className ?? null, c.groupName ?? null,
      c.instructorName ?? null, c.studioName ?? null, c.locationName ?? null, c.locationAddress ?? null, c.slotLabel ?? null,
      c.originalSlotLabel ?? null, c.status, c.upgradeNote ?? null, sequence, c.contentHash);
  },
  // Delete future classes (start_at > nowISO) whose event_id is not in keepEventIds —
  // i.e. they were cancelled/unbooked. Past classes are never removed here (history).
  reconcileFutureCalendarClasses(userId, nowISO, keepEventIds, explicitGymId) {
    const gymId = explicitGymId || resolveActiveGymId(userId);
    const future = db.prepare('SELECT event_id FROM calendar_classes WHERE user_id = ? AND gym_id = ? AND start_at > ?').all(userId, gymId, nowISO);
    const keep = new Set(keepEventIds.map(String));
    const del = db.prepare('DELETE FROM calendar_classes WHERE user_id = ? AND gym_id = ? AND event_id = ?');
    const tx = db.transaction(() => {
      for (const r of future) {
        if (!keep.has(String(r.event_id))) del.run(userId, gymId, r.event_id);
      }
    });
    tx();
  },
  // Keep at most `max` most-recent past classes per user (by start_at), drop older history.
  // Caps the account's TOTAL retained history, not each gym's separately — the
  // user sees one calendar, so one budget.
  capPastCalendarClasses(userId, nowISO, max) {
    const past = db.prepare('SELECT id FROM calendar_classes WHERE user_id = ? AND start_at <= ? ORDER BY start_at DESC')
      .all(userId, nowISO);
    if (past.length <= max) return;
    const toDrop = past.slice(max).map(r => r.id);
    const del = db.prepare('DELETE FROM calendar_classes WHERE id = ?');
    const tx = db.transaction(() => { for (const id of toDrop) del.run(id); });
    tx();
  },

  // calendar_snapshots — the published ICS
  getCalendarSnapshot(userId) {
    return db.prepare('SELECT * FROM calendar_snapshots WHERE user_id = ?').get(userId);
  },
  saveCalendarSnapshot(userId, ics, etag, classCount) {
    db.prepare(`
      INSERT INTO calendar_snapshots (user_id, ics, etag, class_count, generated_at)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id) DO UPDATE SET ics = excluded.ics, etag = excluded.etag,
        class_count = excluded.class_count, generated_at = CURRENT_TIMESTAMP
    `).run(userId, ics, etag, classCount);
  },

  // ─── Modular multi-gym (WP-D1 schema, now the real source of truth for auth/
  // session data as of WP-D3 — see mergeUserWithGym / resolveActiveGymId above) ──
  getGyms() {
    return db.prepare('SELECT * FROM gyms ORDER BY name ASC').all();
  },
  getGym(gymId) {
    return db.prepare('SELECT * FROM gyms WHERE id = ?').get(gymId);
  },
  getUserGyms(userId) {
    return db.prepare('SELECT * FROM user_gyms WHERE user_id = ? ORDER BY gym_id ASC').all(userId).map(withOpenSession);
  },
  // Gym links with secrets stripped (no encrypted_password/session_json) and gym
  // metadata joined in — safe to serialize in an API response. Used by the admin
  // panel (WP-D4) and, eventually, a user-facing "linked gyms" view (Phase 5).
  getUserGymsPublic(userId) {
    return db.prepare(`
      SELECT ug.gym_id, g.name AS gym_name, g.provider, g.enabled AS gym_enabled,
             ug.display_name,
             -- T-1: the gym profile's own name fields, so name capture never has to
             -- guess where a multi-word display_name splits into first and last.
             CASE WHEN json_valid(ug.profile_json) THEN COALESCE(json_extract(ug.profile_json, '$.first_name'), json_extract(ug.profile_json, '$.data.first_name')) END AS first_name,
             CASE WHEN json_valid(ug.profile_json) THEN COALESCE(json_extract(ug.profile_json, '$.last_name'), json_extract(ug.profile_json, '$.data.last_name')) END AS last_name,
             ug.gym_email, ug.status, ug.priority, ug.account_enabled, ug.remember_login, ug.connection_revision, ug.login_incident, ug.login_required_at, ug.login_required_reason,
             (ug.encrypted_password IS NOT NULL AND ug.gym_email IS NOT NULL) AS has_saved_login,
             (SELECT COUNT(*) FROM auto_bookings ab WHERE ab.user_id = ug.user_id AND ab.gym_id = ug.gym_id AND ab.status = 'pending') AS paused_booking_count,
             (SELECT COUNT(*) FROM auto_upgrades au WHERE au.user_id = ug.user_id AND au.gym_id = ug.gym_id AND au.status = 'active') AS paused_upgrade_count,
             (ug.calendar_token IS NOT NULL) AS calendar_enabled,
             ug.created_at, ug.updated_at, ug.last_authenticated_at,
             ug.relogin_failures, ug.relogin_rejections, ug.relogin_suspended,
             ug.last_relogin_failure_at, ug.last_relogin_error
      FROM user_gyms ug
      JOIN gyms g ON g.id = ug.gym_id
      WHERE ug.user_id = ?
      ORDER BY ug.gym_id ASC
    `).all(userId);
  },
  getUserGym(userId, gymId) {
    return withOpenSession(db.prepare('SELECT * FROM user_gyms WHERE user_id = ? AND gym_id = ?').get(userId, gymId));
  },
  setUserGymEnabled(userId, gymId, enabled, disabledAt = null) {
    return db.transaction(() => {
      const link = this.getUserGym(userId, gymId);
      if (!link) return false;
      if (Boolean(link.account_enabled) === enabled) return true;
      const now = new Date().toISOString();
      if (enabled) {
        const cutoff = db.prepare('SELECT COALESCE(MAX(id),0) AS n FROM auto_bookings WHERE user_id = ? AND gym_id = ?').get(userId, gymId).n;
        db.prepare('UPDATE gym_disabled_intervals SET enabled_at = ?, queue_cutoff = ? WHERE user_id = ? AND gym_id = ? AND enabled_at IS NULL').run(now, cutoff, userId, gymId);
        db.prepare('UPDATE user_gyms SET account_enabled = 1, account_enabled_at = ?, account_enabled_queue_cutoff = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND gym_id = ?').run(now, cutoff, userId, gymId);
      } else {
        db.prepare('INSERT INTO gym_disabled_intervals(user_id,gym_id,disabled_at) VALUES(?,?,?)').run(userId, gymId, disabledAt || now);
        db.prepare('UPDATE user_gyms SET account_enabled = 0, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND gym_id = ?').run(userId, gymId);
      }
      return true;
    })();
  },
  wasReleaseDuringGymDisable(userId, gymId, bookingId, releaseAt) {
    return !!db.prepare(`SELECT 1 FROM gym_disabled_intervals WHERE user_id = ? AND gym_id = ?
      AND disabled_at <= ? AND enabled_at IS NOT NULL AND enabled_at >= ? AND queue_cutoff >= ? LIMIT 1`)
      .get(userId, gymId, releaseAt, releaseAt, bookingId);
  },
  isUserGymEnabled(userId, gymId) {
    return !!db.prepare('SELECT 1 FROM user_gyms WHERE user_id = ? AND gym_id = ? AND account_enabled = 1').get(userId, gymId);
  },
  recordPolicyAcceptance(userId, acceptance) {
    const { TERMS_VERSION, PRIVACY_VERSION } = require('./policies');
    db.prepare('UPDATE users SET terms_version = ?, privacy_version = ?, policy_accepted_at = ? WHERE id = ?')
      .run(TERMS_VERSION, PRIVACY_VERSION, new Date().toISOString(), userId);
  },
  forgetGymLogin(userId, gymId) {
    db.prepare("UPDATE users SET encrypted_password = '' WHERE id = ?").run(userId);
    return db.prepare(`UPDATE user_gyms SET gym_email = NULL, encrypted_password = NULL, remember_login = 0,
      login_choice_at = ?, connection_revision = connection_revision + 1 WHERE user_id = ? AND gym_id = ?`)
      .run(new Date().toISOString(), userId, gymId).changes > 0;
  },
  commitGymLogin(userId, gymId, fields, rememberLogin, expectedRevision) {
    return db.transaction(() => {
      const current = this.getUserGym(userId, gymId);
      if ((current?.connection_revision ?? null) !== expectedRevision) return false;
      this.upsertUserGym(userId, gymId, fields);
      db.prepare(`UPDATE user_gyms SET remember_login = ?, login_disclosure_version = ?, login_choice_at = ?,
        connection_revision = connection_revision + 1, login_incident = NULL, login_required_at = NULL,
        login_required_reason = NULL WHERE user_id = ? AND gym_id = ?`)
        .run(rememberLogin ? 1 : 0, require('./policies').DISCLOSURE_VERSION, new Date().toISOString(), userId, gymId);
      this.clearReloginFailures(userId, gymId);
      return true;
    })();
  },
  commitGymRenewal(userId, gymId, session, expectedRevision) {
    return db.transaction(() => {
      const current = this.getUserGym(userId, gymId);
      if (!current || current.connection_revision !== expectedRevision || current.status !== 'active') return false;
      this.setGymSession(userId, gymId, require('./policies').sessionMaterial(session));
      db.prepare('UPDATE user_gyms SET connection_revision = connection_revision + 1 WHERE user_id = ? AND gym_id = ?').run(userId, gymId);
      this.clearReloginFailures(userId, gymId);
      return true;
    })();
  },
  requireGymLogin(userId, gymId, reason, expectedRevision = null) {
    return db.transaction(() => {
      const link = this.getUserGym(userId, gymId);
      if (!link || link.login_incident || (expectedRevision !== null && link.connection_revision !== expectedRevision)) return false;
      const incident = nodeCrypto.randomUUID();
      db.prepare('INSERT INTO gym_disabled_intervals(user_id,gym_id,disabled_at) VALUES(?,?,?)').run(userId, gymId, new Date().toISOString());
      const now = new Date().toISOString();
      db.prepare(`UPDATE user_gyms SET status = 'needs_relogin', session_json = NULL,
        login_incident = ?, login_required_at = ?, login_required_reason = ?, relogin_suspended = 1,
        connection_revision = connection_revision + 1 WHERE user_id = ? AND gym_id = ?`).run(incident, now, reason, userId, gymId);
      db.prepare('INSERT INTO gym_login_notifications(incident,user_id,gym_id) VALUES(?,?,?)').run(incident, userId, gymId);
      return true;
    })();
  },
  finishGymReconnect(userId, gymId, revision) {
    return db.transaction(() => {
      const link = this.getUserGym(userId, gymId);
      if (!link || link.connection_revision !== revision || link.status !== 'syncing') return false;
      db.prepare("UPDATE user_gyms SET status = 'active' WHERE user_id = ? AND gym_id = ?").run(userId, gymId);
      const cutoff = db.prepare('SELECT COALESCE(MAX(id),0) AS n FROM auto_bookings WHERE user_id = ? AND gym_id = ?').get(userId, gymId).n;
      db.prepare('UPDATE gym_disabled_intervals SET enabled_at = ?, queue_cutoff = ? WHERE user_id = ? AND gym_id = ? AND enabled_at IS NULL').run(new Date().toISOString(), cutoff, userId, gymId);
      return true;
    })();
  },
  isUserGymAvailable(userId, gymId) {
    return !!db.prepare("SELECT 1 FROM user_gyms WHERE user_id = ? AND gym_id = ? AND account_enabled = 1 AND status = 'active'").get(userId, gymId);
  },
  // Flag a link's health (WP-D7): 'active' | 'needs_relogin' | 'disabled'.
  // Set to 'needs_relogin' when session renewal fails, so the UI can prompt for a
  // re-link instead of the user meeting silent empty screens. The link itself is
  // never removed on a renewal failure — a transient provider outage must not
  // cost someone their queue, spot maps and calendar token (Decision D4).
  setUserGymStatus(userId, gymId, status) {
    db.prepare('UPDATE user_gyms SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND gym_id = ?')
      .run(status, userId, gymId);
  },
  // C6-4: record one failed background renewal. `rejected` = the gym refused the
  // credential (as opposed to an outage/timeout); only rejections count toward
  // suspension, so a provider outage can never lock a member out of retries.
  // Returns the post-update counters.
  recordReloginFailure(userId, gymId, { rejected = false, error = '', maxRejections = 3 } = {}) {
    db.prepare(`UPDATE user_gyms SET
        relogin_failures = relogin_failures + 1,
        relogin_rejections = CASE WHEN ? THEN relogin_rejections + 1 ELSE relogin_rejections END,
        last_relogin_failure_at = ?, last_relogin_error = ?, updated_at = CURRENT_TIMESTAMP
      WHERE user_id = ? AND gym_id = ?`)
      .run(rejected ? 1 : 0, new Date().toISOString(), String(error || '').slice(0, 300), userId, gymId);
    db.prepare('UPDATE user_gyms SET relogin_suspended = 1 WHERE user_id = ? AND gym_id = ? AND relogin_rejections >= ?')
      .run(userId, gymId, maxRejections);
    return db.prepare('SELECT relogin_failures, relogin_rejections, relogin_suspended FROM user_gyms WHERE user_id = ? AND gym_id = ?')
      .get(userId, gymId);
  },
  // Reset after a successful renewal, a re-link with fresh credentials, or an admin credential reset.
  clearReloginFailures(userId, gymId) {
    db.prepare(`UPDATE user_gyms SET relogin_failures = 0, relogin_rejections = 0, relogin_suspended = 0,
        last_relogin_failure_at = NULL, last_relogin_error = NULL
      WHERE user_id = ? AND gym_id = ? AND (relogin_failures != 0 OR relogin_rejections != 0 OR relogin_suspended != 0
        OR last_relogin_failure_at IS NOT NULL OR last_relogin_error IS NOT NULL)`).run(userId, gymId);
  },
  // Generic upsert for the (user, gym) link — pass any subset of the mutable
  // columns. Used by WP-D3 (account bootstrap + gym linking) and WP-D4 (query
  // rewiring) once application code starts writing through this table.
  upsertUserGym(userId, gymId, fields = {}) {
    const existing = this.getUserGym(userId, gymId);
    const merged = { gym_email: null, encrypted_password: null, session_json: null, display_name: null, profile_json: null,
      profile_synced_at: null, calendar_token: null, priority: 100, status: 'active', last_authenticated_at: null,
      ...existing, ...fields };
    // U1-9: `last_authenticated_at` MUST be in both column lists below. It was in
    // neither for months, so every caller that passed it (setGymSession,
    // linkGymAccount) had it silently dropped and Settings always read "Not recorded".
    db.prepare(`
      INSERT INTO user_gyms
        (user_id, gym_id, gym_email, encrypted_password, session_json, display_name, profile_json, profile_synced_at, calendar_token, priority, status, last_authenticated_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, gym_id) DO UPDATE SET
        gym_email = excluded.gym_email,
        encrypted_password = excluded.encrypted_password, session_json = excluded.session_json,
        display_name = excluded.display_name, profile_json = excluded.profile_json,
        profile_synced_at = excluded.profile_synced_at, calendar_token = excluded.calendar_token,
        priority = excluded.priority, status = excluded.status,
        last_authenticated_at = excluded.last_authenticated_at, updated_at = CURRENT_TIMESTAMP
    `).run(userId, gymId, merged.gym_email, merged.encrypted_password, sealSession(merged.session_json, userId, gymId), merged.display_name,
      merged.profile_json, merged.profile_synced_at, merged.calendar_token, merged.priority, merged.status,
      merged.last_authenticated_at);
  },
  // Explicit "link a second gym to this account" entry point (WP-D3 AC). Thin
  // wrapper over upsertUserGym — not yet exposed via any route (that's Phase 5's
  // client gym picker); exists so the capability can be tested/used standalone.
  // `credentials` is optional: { encryptedPassword } for password-based providers.
  linkGym(userId, gymId, credentials = {}) {
    if (!this.getGym(gymId)) throw new Error(`Cannot link unknown gym "${gymId}".`);
    this.upsertUserGym(userId, gymId, {
      encrypted_password: credentials.encryptedPassword ?? null,
      priority: 200,
    });
    return this.getUserGym(userId, gymId);
  },
  // --- the app's own credential (Decision D4) ------------------------
  //
  // scrypt with a per-user random salt. Stored as `scrypt$N$r$p$salt$hash`, all
  // hex, so the work factor travels with the hash and can be raised later without
  // invalidating existing ones. Verification is constant-time.
  /** The ONE password rule (signup, change, reset). Throws the user-facing message. */
  validateAccountPassword(password) {
    if (typeof password !== 'string' || password.length < 8) {
      throw new Error('Password must be at least 8 characters.');
    }
  },
  setAccountPassword(userId, password, { revokeTokens = true } = {}) {
    this.validateAccountPassword(password);
    db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + ? WHERE id = ?').run(hashPassword(password), revokeTokens ? 1 : 0, userId);
    // ^ every password change (self-service, admin reset) revokes all previously issued JWTs.
  },

  /** Dummy scrypt with the live parameters: keeps unknown-email logins as slow as real ones. */
  burnPasswordCheck(password) {
    nodeCrypto.scryptSync(String(password || ''), DUMMY_SALT, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  },
  // --- JWT revocation (security audit part 2) ---
  /** Current token_version, or null when the user no longer exists (deleted account). */
  getTokenVersion(userId) {
    const row = db.prepare('SELECT token_version FROM users WHERE id = ?').get(userId);
    return row ? row.token_version : null;
  },
  /** Invalidate every JWT issued for this user so far; returns the new version. */
  bumpTokenVersion(userId) {
    db.prepare('UPDATE users SET token_version = token_version + 1 WHERE id = ?').run(userId);
    return this.getTokenVersion(userId);
  },

  // --- Account email verification (verify, don't block) ---
  /** ISO time the account's email was verified, or null (unverified / unknown user). */
  getEmailVerifiedAt(userId) {
    const row = db.prepare('SELECT email_verified_at FROM users WHERE id = ?').get(userId);
    return row ? row.email_verified_at : null;
  },
  /** Stamp the email verified (idempotent: the first stamp wins). */
  markEmailVerified(userId) {
    db.prepare("UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?").run(new Date().toISOString(), userId);
  },

  /**
   * Change the account's Dibs email (users.email ONLY; user_gyms.gym_email is a different
   * identity, D4/D5, and is never touched). Stamps it verified (the mailbox was just proved)
   * and revokes every older JWT. Returns { oldEmail } or null when the address is taken
   * (or the account is gone). `email` must already be normalised.
   */
  changeAccountEmail(userId, email) {
    return db.transaction(() => {
      const row = db.prepare('SELECT email FROM users WHERE id = ?').get(userId);
      if (!row) return null;
      const holder = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (holder && holder.id !== userId) return null;
      try {
        db.prepare('UPDATE users SET email = ?, email_verified_at = ?, token_version = token_version + 1 WHERE id = ?').run(email, new Date().toISOString(), userId);
      } catch (_) { return null; } // UNIQUE race
      return { oldEmail: row.email };
    })();
  },

  /** True for a demo fixture account (users.is_fixture). Never contacts a gym; cannot log in. */
  isFixtureUser(userId) {
    if (userId == null) return false;
    const row = db.prepare('SELECT is_fixture FROM users WHERE id = ?').get(userId);
    return !!(row && row.is_fixture);
  },

  hasAccountPassword(userId) {
    const row = db.prepare('SELECT password_hash, is_fixture FROM users WHERE id = ?').get(userId);
    return !!(row && row.password_hash && !row.is_fixture);
  },

  verifyAccountPassword(userId, password) {
    const row = db.prepare('SELECT password_hash, is_fixture FROM users WHERE id = ?').get(userId);
    if (!row || !row.password_hash || row.is_fixture || !password) return false;
    return verifyPassword(password, row.password_hash);
  },

  // Remove a (user, gym) link and everything scoped to it. The account row itself
  // is untouched (Decision D4). If the unlinked gym was the active one,
  // resolveActiveGymId's fallback chain takes over — active_gym_id is cleared
  // here anyway so the stale value doesn't linger in the row.
  unlinkGym(userId, gymId) {
    const tx = db.transaction(() => {
      for (const table of ['auto_bookings', 'auto_upgrades', 'studio_preferences', 'settings',
                           'booking_cache', 'waitlist_cache', 'calendar_classes', 'guest_booking_groups',
                           'class_history', 'class_history_sync', 'favourites', 'booking_sync_state',
                           'dismissed_cancelled_bookings']) {
        try { db.prepare(`DELETE FROM ${table} WHERE user_id = ? AND gym_id = ?`).run(userId, gymId); }
        catch (_) { /* table may predate its gym_id column on an old DB — skip */ }
      }
      db.prepare('DELETE FROM user_gyms WHERE user_id = ? AND gym_id = ?').run(userId, gymId);
    });
    tx();
  },

  // Is this account linked to this gym? The authorisation check behind every
  // gym switch and every `x-gym-id` header — a user must never be able to select
  // a gym they have not linked, since that would resolve another account's
  // session/credentials path.
  isGymLinked(userId, gymId) {
    if (!gymId) return false;
    return !!db.prepare('SELECT 1 FROM user_gyms WHERE user_id = ? AND gym_id = ?').get(userId, gymId);
  },

  // Exported so WP-N1's normalized routes resolve gym context through the same
  // seam as everything else in db.js, rather than hardcoding a gym
  // a second time.
  resolveActiveGymId,
  // Explicit gym, else request gym, else the sole linked gym; throws for a multi-gym
  // account that names none. Exported for routes-normalized (C3-28).
  resolveGymStrict,
  // Establish the per-request active gym (see the note on resolveActiveGymId).
  // The caller must have verified the link first — auth.js's middleware does.
  runWithGymContext,
  // The user of the current request's gym context, or null (background work).
  // Read by gym-outbound.js's provider backstop for the member's own gym switch.
  currentGymContextUserId() {
    const ctx = gymContext.getStore();
    return ctx && ctx.userId != null ? ctx.userId : null;
  },
};
