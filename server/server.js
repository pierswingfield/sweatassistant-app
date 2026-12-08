require('dotenv').config();
// Dev convenience: `npm run dev --prefix server` runs with cwd=server/, so the repo-root .env (gitignored)
// is not found by the line above. Load it as a fallback; dotenv never overrides a variable already set.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const express = require('express');
const cors = require('cors');
const path = require('path');
const rateLimit = require('express-rate-limit');
const { ipKeyGenerator } = require('express-rate-limit');
const cancelRebookPolicy = require('./cancel-rebook-policy');
const db = require('./db');
const { normaliseNameSettings, normaliseHeaderGymsSetting, dropInvalidNameSettings } = require('./user-text');
const { log, requestLogger } = require('./logger');
const metrics = require('./metrics');
const auth = require('./auth');
const { handleLogin, authenticateToken, authenticateTokenSSE } = auth;
const pushService = require('./push');
const notifications = require('./notifications');
const scheduler = require('./scheduler');
const { normalizeAutoBookPreferences, participantsForPreferences } = require('./auto-book-preferences');
const { validateScheduledGuestEligibility } = require('./auto-book-guests');
const { getProvider } = require('./providers');
const gymOutbound = require('./gym-outbound');
const poller = require('./poller');
const { resolveSyncScope } = require('./booking-sync-scope');
// T-2: members a Team can see the upcoming classes of are synced on the 2 h cadence (T-B).
require('./booking-sync').setPriorityPredicate(() => require('./teams').priorityMemberIds());
// T-5: Team pushes (join request, approval, a teammate booked a class you're in).
require('./booking-sync').setNewBookingsListener((userId, gymId, rows) => require('./team-notify').newServerBookings(userId, gymId, rows));
require('./teams').setEventListener((evt) => require('./team-notify').onTeamEvent(evt));
const calendar = require('./calendar');
const { normalizeCalendarPrefs, applyCalendarPatch } = require('./calendar-prefs');
const { isRollingWeekly } = require('./providers/booking-window');
const adminRouter = require('./admin');
const normalizedRouter = require('./routes-normalized');
const instructorPhotoRouter = require('./instructor-photo-routes');
const teamsRoutes = require('./teams-routes');
const teams = require('./teams');
const config = require('./config');
const { securityHeaders } = require('./security-headers');
const competing = require('./competing-bookings');
const { getGymConfig } = require('./gyms.config');
const { spotCopy } = require('./providers/spot-map');

// The old CodexFit proxy + cart routes that lived here (WP-D9's removed
// `/api/proxy/*`, and C2-1's retired v1 cart flow) are both gone now — every
// gym-aware call goes through server/routes-normalized.js, which resolves its
// provider per request from the calling user's active gym (WP-D7). Nothing
// in this file should import `./providers` directly again.

const app = express();
const PORT = process.env.PORT || 3000;
// Account/API responses must never enter a shared edge cache.
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});
// Behind the Cloudflare Tunnel every socket peer is cloudflared; without this every
// per-IP limiter shares one bucket. Hop count, never `true` (see config.js).
app.set('trust proxy', config.trustProxy);
// Security audit part 1: nosniff, Referrer-Policy, frame-ancestors/XFO, Permissions-Policy,
// COOP, CSP (per-response inline-script hashes) and production-only HSTS. Mounted first so
// every response, including errors and static files, carries them.
app.use(securityHeaders({ hsts: config.hsts, cspReportOnly: config.cspReportOnly }));

// CORS allowlist. The PWA is served same-origin in production, so only the
// configured public host (and localhost in dev) are permitted. Requests with no
// Origin header (curl, server-to-server, same-origin navigations, native
// calendar clients hitting the .ics feed) are allowed through.
const allowedOrigins = new Set(config.corsOrigins);
if (process.env.NODE_ENV !== 'production') {
  ['http://localhost:5173', 'http://localhost:3000', 'http://127.0.0.1:5173', 'http://127.0.0.1:3000']
    .forEach((o) => allowedOrigins.add(o));
}
// A client-supplied release instant is only kept when it precedes the class; otherwise the scheduler derives it.
function sanePublishedRelease(releaseAt, startAt) {
  if (!releaseAt) return null;
  const r = Date.parse(releaseAt);
  const c = Date.parse(startAt);
  return Number.isFinite(r) && (!Number.isFinite(c) || r < c) ? releaseAt : null;
}

app.use(cors({
  origin(origin, cb) {
    // Allow listed origins (and requests with no Origin: curl, native calendar
    // clients, same-origin navigations). For a disallowed origin, omit the CORS
    // headers rather than throwing — the browser then blocks the response, and
    // we avoid leaking a 500 + stack trace to non-browser callers.
    cb(null, !origin || allowedOrigins.has(origin));
  },
}));
app.use(metrics.httpMetrics()); // C7-3: route-template request counters/histogram
app.use(requestLogger(log)); // C7-3: JSON request log (no bodies/headers/query strings)
app.use(express.json());

// Strict brute-force limiters for the two password endpoints, keyed by IP.
// Active in production only (consistent with the other limiters); dev login
// (a gym's devMock.email) stays frictionless.
// No custom keyGenerator — the library's default keys by client IP with correct
// IPv6 subnet handling (in v8 the `ipKeyGenerator` helper takes an IP string,
// not a req, so a hand-rolled key here would mis-key every request and never
// accumulate a count).
const authLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many login attempts — please try again later.' },
  skip: () => process.env.NODE_ENV !== 'production',
});

// Confirming an emailed link: tokens carry 256 bits, so this only stops pointless hammering.
const verifyEmailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many attempts — please try again later.' },
  skip: () => process.env.NODE_ENV !== 'production',
});

// Self-service password reset. Separate from the login limiter. Production-only like the others;
// RATE_LIMIT_TEST_FORCE=1 turns them on in tests. The per-ACCOUNT cap is DB-counted below.
const resetLimiterOn = () => process.env.NODE_ENV === 'production' || process.env.RATE_LIMIT_TEST_FORCE === '1';
const forgotIpLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many requests. Try again shortly. Please try again later.' },
  skip: () => !resetLimiterOn(),
});
const resetIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many attempts. Please try again later.' },
  skip: () => !resetLimiterOn(),
});

// "I did not create this account" (unauthenticated, link-as-credential): per IP, preview and submit share one budget.
const notMeIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many attempts. Please try again later.' },
  skip: () => !resetLimiterOn(),
});

const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many admin login attempts — please try again later.' },
  skip: () => process.env.NODE_ENV !== 'production',
});

// Per-user rate limiters (keyed on userId set by authenticateToken, not IP —
// all users share the Pi's egress IP so IP-based limiting would be wrong).
// (The former `proxyLimiter` lived here. Its budget moved to
// routes-normalized.js `extrasLimiter` along with the routes that replaced the
// `/api/proxy/*` callers — see the removal note further down.)

const bookingMutationLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.userId ? String(req.userId) : ipKeyGenerator(req.ip),
  message: { message: 'Too many booking requests — please wait before retrying.' },
  // RATE_LIMIT_TEST_FORCE=1 turns it on in tests (as routes-normalized.js does).
  skip: (req) => process.env.NODE_ENV !== 'production' && process.env.RATE_LIMIT_TEST_FORCE !== '1',
});

// Public calendar feed is keyed by IP (no userId — it's token-by-URL). Generous
// limit; calendar clients poll infrequently but several apps may share an IP.
// Uses the library's default IP keyGenerator (correct IPv6 handling in v8) — a
// hand-rolled `ipKeyGenerator(req)` mis-keys every request and never limits.
const calendarFeedLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many requests. Try again shortly.',
  skip: (req) => process.env.NODE_ENV !== 'production',
});

// Per-user background-work quotas. Both are enforced PER GYM, not per account:
// the counters they compare against (db.countPendingAutoBookings /
// countActiveAutoUpgrades) scope to db.resolveActiveGymId, so linking a second
// gym grants a fresh allowance there rather than eating into the first gym's.
// That is deliberate — the cost these caps exist to bound (scheduler dispatch
// work, upgrade polling) is per-gym too. Named so the limit and the message it
// quotes cannot drift apart (WP-G).
const MAX_PENDING_AUTO_BOOKINGS_PER_GYM = 15;
const MAX_ACTIVE_AUTO_UPGRADES_PER_GYM = 10;

// -------------------------------------------------------------
// PUBLIC CONFIG (no auth — needed before login for app name in UI)
// -------------------------------------------------------------

app.get('/api/config', (req, res) => {
  // turnstileSiteKey is public by design; null means the /not-me flow is unavailable on this deploy.
  res.json({ appName: config.appName, publicHost: config.publicHost, turnstileSiteKey: require('./turnstile').siteKey() });
});

// -------------------------------------------------------------
// HEALTH CHECK (no auth)
// Liveness probe for the background services. Each service (scheduler, poller,
// calendar) writes a heartbeat timestamp to server_kv on a fixed cadence; a
// plain HTTP 200 only proves Express is up, so we check those heartbeats to
// detect a silently-crashed in-process timer/cron. Returns 200 when every
// service is fresh, 503 when any is stale — so an uptime monitor watching the
// status code alerts automatically. See AGENTS.md "Health Check & Uptime
// Monitoring" for wiring instructions.
// -------------------------------------------------------------

// Max age (ms) before a service's heartbeat is considered stale. Scheduler and
// poller tick every 60s; calendar polls every 3h.
const HEARTBEAT_LIMITS = {
  scheduler: 3 * 60 * 1000,
  poller: 3 * 60 * 1000,
  calendar: 3.5 * 60 * 60 * 1000,
};

app.get('/api/health', async (req, res) => {
  const now = Date.now();
  const services = {};
  let allHealthy = true;

  for (const [name, limit] of Object.entries(HEARTBEAT_LIMITS)) {
    const raw = db.getKV(`heartbeat:${name}`);
    const last = raw ? Number(raw) : null;
    const ageMs = last ? now - last : null;
    const healthy = last != null && ageMs <= limit;
    if (!healthy) allHealthy = false;
    services[name] = {
      healthy,
      lastHeartbeatAgoSec: ageMs != null ? Math.round(ageMs / 1000) : null,
      staleAfterSec: Math.round(limit / 1000),
    };
  }

  // Surface the instant the auto-book scheduler is actually armed for, so a wrong
  // wake clock is visible from outside the process (layer I). Since the clock is
  // driven by the queue, this is **null when nothing is queued** — that is the
  // honest answer, not a fault. It is no longer always a Monday: a per-class gym
  // arms whatever instant its API published.
  const nextRelease = db.getKV('scheduler_next_release') || null;

  // Shared schedule-cache counters. Exposed because "the timetable is slow" was
  // diagnosable only by asking a user whether the SECOND load was slow too —
  // a hit rate makes the same question answerable from outside the process.
  // A hit rate near zero with a healthy entry count means keys are too specific
  // (a user id crept into one); misses climbing with entries flat means the TTL
  // is shorter than the gap between visits.
  let scheduleCacheStats = null;
  try { scheduleCacheStats = require('./schedule-cache').getStats(); } catch (_) {}
  let layoutCacheStats = null;
  try { layoutCacheStats = require('./routes-normalized').layoutCacheStats(); } catch (_) {}
  let instructorPhotoCache = null;
  try {
    const photoCache = require('./instructor-photo');
    instructorPhotoCache = { ...photoCache.getStats(), ...(await photoCache.cacheUsage()) };
  } catch (_) {}

  res.status(allHealthy ? 200 : 503).json({
    status: allHealthy ? 'ok' : 'degraded',
    time: new Date(now).toISOString(),
    uptimeSec: Math.round(process.uptime()),
    scheduleCache: scheduleCacheStats,
    freshness: (() => { try { return require('./freshness').getStats(); } catch (_) { return null; } })(),
    // T-B: universal background booking sync (cycles, users/gyms synced, skipped, failed).
    bookingSync: (() => { try { return require('./booking-sync').getStats(); } catch (_) { return null; } })(),
    layoutCache: layoutCacheStats,
    instructorPhotoCache,
    nextReleaseAt: nextRelease,
    services,
  });
});

// -------------------------------------------------------------
// METRICS (C7-3 step 3) — Prometheus text format. NOT public: requires
// `Authorization: Bearer <METRICS_TOKEN>` or a valid admin session JWT.
// 503 when neither METRICS_TOKEN nor ADMIN_PASSWORD is configured. Aggregate
// counters only; label bounds are documented in metrics.js.
// -------------------------------------------------------------
app.get('/metrics', (req, res) => {
  if (!process.env.METRICS_TOKEN && !process.env.ADMIN_PASSWORD) {
    return res.status(503).type('text/plain').send('Metrics not configured.\n');
  }
  const h = req.headers.authorization;
  const token = h && h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).type('text/plain').send('Bearer token required.\n');
  const eq = (a, b) => {
    const x = require('crypto').createHash('sha256').update(String(a)).digest();
    const y = require('crypto').createHash('sha256').update(String(b)).digest();
    return require('crypto').timingSafeEqual(x, y);
  };
  const ok = (process.env.METRICS_TOKEN && eq(token, process.env.METRICS_TOKEN)) || adminRouter.verifyAdminToken(token);
  if (!ok) return res.status(403).type('text/plain').send('Forbidden.\n');

  const now = Date.now();
  const gauge = (name, help, samples, type = 'gauge') => ({ name, help, type, samples });
  let cs = { hits: 0, staleHits: 0, misses: 0 };
  let fs = { heartbeatChecks: 0, heartbeatFailures: 0 };
  try { fs = require('./freshness').getStats(); } catch (_) {}
  try { cs = require('./schedule-cache').getStats(); } catch (_) {}
  let bs = { cycles: 0, usersSynced: 0, gymsSynced: 0, gymsFailed: 0, skipped: {} };
  try { bs = require('./booking-sync').getStats(); } catch (_) {}
  let pending = 0;
  try { pending = db.db.prepare("SELECT COUNT(*) AS n FROM auto_bookings WHERE status = 'pending' AND executed_at IS NULL").get().n; } catch (_) {}
  const next = Date.parse(db.getKV('scheduler_next_release') || '');
  const { isGymRateLimited } = require('./rate-limit-backoff');
  const gyms = require('./gyms.config').listGyms();
  const beats = Object.keys(HEARTBEAT_LIMITS).map((n) => {
    const raw = db.getKV(`heartbeat:${n}`);
    return [{ service: n }, raw ? Math.max(0, (now - Number(raw)) / 1000) : -1];
  });
  const mem = process.memoryUsage();
  res.type('text/plain; version=0.0.4; charset=utf-8').send(metrics.render([
    gauge('schedule_cache_events_total', 'Shared schedule cache lookups by result.', [
      [{ result: 'hit' }, cs.hits], [{ result: 'stale' }, cs.staleHits], [{ result: 'miss' }, cs.misses]], 'counter'),
    // C2-5: bounded labels (5 fixed results), no gym/user dimension.
    gauge('schedule_cache_freshness_total', 'Stamp-validated cache outcomes (heartbeat-driven freshness).', [
      [{ result: 'heartbeat_check' }, fs.heartbeatChecks || 0], [{ result: 'heartbeat_failure' }, fs.heartbeatFailures || 0],
      [{ result: 'unchanged_saved' }, cs.stampUnchanged || 0], [{ result: 'refetch_changed' }, cs.stampChanged || 0],
      [{ result: 'refetch_ceiling' }, cs.ceilingRefetches || 0]], 'counter'),
    // T-B: background booking sync. Fixed result labels only; no gym/user dimension.
    gauge('booking_sync_total', 'Background booking sync outcomes (cycles, accounts/gyms synced, failed, skipped by reason).', [
      [{ result: 'cycle' }, bs.cycles || 0], [{ result: 'account_synced' }, bs.usersSynced || 0],
      [{ result: 'gym_synced' }, bs.gymsSynced || 0], [{ result: 'gym_failed' }, bs.gymsFailed || 0],
      [{ result: 'skipped_disabled' }, (bs.skipped && bs.skipped.disabled) || 0],
      [{ result: 'skipped_throttled' }, (bs.skipped && bs.skipped.throttled) || 0],
      [{ result: 'skipped_needs_relogin' }, (bs.skipped && bs.skipped.needsRelogin) || 0],
      [{ result: 'skipped_force_limited' }, (bs.skipped && bs.skipped.forceLimited) || 0]], 'counter'),
    gauge('scheduler_pending_bookings', 'Pending auto-book queue entries (all users, all gyms).', [[{}, pending]]),
    gauge('scheduler_next_release_timestamp_seconds', 'Armed next auto-book release (unix seconds; 0 when idle).', [[{}, Number.isFinite(next) ? Math.round(next / 1000) : 0]]),
    gauge('service_heartbeat_age_seconds', 'Seconds since a background service last wrote its heartbeat (-1 = never).', beats),
    gauge('rate_limit_backoff_active', '1 while a gym is in provider rate-limit backoff.', gyms.map((g) => [{ gym: g.id }, isGymRateLimited(g.id) ? 1 : 0])),
    gauge('process_uptime_seconds', 'Process uptime.', [[{}, Math.round(process.uptime())]]),
    gauge('process_resident_memory_bytes', 'Resident set size.', [[{}, mem.rss]]),
    gauge('process_heap_used_bytes', 'V8 heap used.', [[{}, mem.heapUsed]]),
  ]));
});


// -------------------------------------------------------------
// TEMPLATED STATIC FILES
// index.html, manifest.json, sw.js and admin.html carry the placeholder
// __APP_NAME__ wherever the product name appears. It is replaced here, per
// request, with the instance's configured name (config.appName, from APP_NAME)
// escaped for the file's own syntax, so the same built client serves under any
// name with no rebuild and no flash of a wrong name. The default name lives
// only in config.js.
// -------------------------------------------------------------

const APP_NAME_TOKEN = '__APP_NAME__';
function escapeForType(name, contentType) {
  if (/html/.test(contentType)) return name.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  if (/json/.test(contentType)) return JSON.stringify(name).slice(1, -1);
  if (/javascript/.test(contentType)) return JSON.stringify(name).slice(1, -1).replace(/'/g, "\\'");
  return name;
}

const fs = require('fs');
const fileCache = {};
// Built client directory. Overridable so tests (and the browser check) can serve a build from elsewhere.
const PUBLIC_DIR = process.env.PUBLIC_DIR || path.join(__dirname, 'public');

// Cache the templated file keyed by path AND mtime: a rebuilt client (new hashed bundle names in
// index.html) is served on the next request instead of after a process restart.
function sendTemplated(filePath, res, contentType, transform = null, cacheControl = 'no-cache') {
  let mtimeMs;
  try {
    mtimeMs = fs.statSync(filePath).mtimeMs;
  } catch {
    return res.status(404).send('Not found');
  }
  let entry = fileCache[filePath];
  if (!entry || entry.mtimeMs !== mtimeMs) {
    try {
      entry = { mtimeMs, text: fs.readFileSync(filePath, 'utf8') };
      fileCache[filePath] = entry;
    } catch {
      return res.status(404).send('Not found');
    }
  }
  let content = entry.text.replaceAll(APP_NAME_TOKEN, escapeForType(config.appName, contentType));
  if (transform) content = transform(content);
  // Always revalidate. Without an explicit header Cloudflare cached sw.js at
  // the edge for 4 h, so phones kept installing a worker that precached the
  // previous build's deleted chunks; its install failed and push never started.
  res.set('Cache-Control', cacheControl);
  res.type(contentType).send(content);
}

// Serves the client SPA files in production Docker container.
// index.html, manifest.json and sw.js are served via templated routes so the
// app name can be injected; everything else goes through express.static.
if (process.env.NODE_ENV === 'production') {
  // Intercept index.html (both '/' and '/index.html') before express.static
  // so the app name can be template-replaced.
  app.get(['/', '/index.html'], (req, res) => {
    sendTemplated(path.join(PUBLIC_DIR, 'index.html'), res, 'text/html');
  });
  app.get('/manifest.json', (req, res) => {
    sendTemplated(path.join(PUBLIC_DIR, 'manifest.json'), res, 'application/manifest+json');
  });
  app.get('/sw.js', (req, res) => {
    sendTemplated(path.join(PUBLIC_DIR, 'sw.js'), res, 'application/javascript');
  });
  // Gym wordmarks: long-lived + stale-while-revalidate (art changes bump the ?v= in gyms.config.js), and the
  // right MIME (avif was served as application/octet-stream). Everything else keeps Express's defaults.
  app.use('/gyms', express.static(path.join(PUBLIC_DIR, 'gyms'), {
    maxAge: '1d',
    setHeaders: (res, filePath) => {
      res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
      if (/\.avif$/i.test(filePath)) res.type('image/avif');
      if (/\.svg$/i.test(filePath)) res.type('image/svg+xml');
    },
  }));
  // Hashed build output never changes under one name; everything else at the
  // root (icons, characters, favicon) can, so it revalidates instead of being
  // cached by the edge for hours under a stale body.
  app.use(express.static(PUBLIC_DIR, {
    setHeaders: (res, filePath) => {
      const rel = path.relative(PUBLIC_DIR, filePath).split(path.sep).join('/');
      // Policy readers import <main> without executing injected scripts. Keep
      // Cloudflare from replacing contact links with decoder-dependent markup.
      const isPolicy = /^policies\/(terms|privacy)(-\d{4}-\d{2}-\d{2})?\.html$/.test(rel);
      res.setHeader('Cache-Control', isPolicy ? 'no-cache, no-transform' : rel.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  }));
}

// -------------------------------------------------------------
// ADMIN PANEL
// Requires ADMIN_PASSWORD env var. All routes protected by admin JWT.
// -------------------------------------------------------------

app.get('/admin', (req, res) => {
  sendTemplated(path.join(__dirname, 'admin.html'), res, 'text/html');
});

// M step 3: public landing analytics (pageview pixel + CTA redirect), own limiter inside.
app.use('/_a', require('./landing-events').router);

app.use('/api/admin/login', adminLoginLimiter);
app.use('/api/admin', adminRouter);
app.use('/api', instructorPhotoRouter);
app.use('/api', normalizedRouter);
app.use('/api', teamsRoutes.router); // T-1 Teams
app.use('/api', require('./announcements').router); // What's New (manual posts, per-account dismissal)
app.use('/api', require('./feedback').router); // Send Feedback (stored; optional GitHub issue)

// -------------------------------------------------------------
// BFF AUTHENTICATION
// -------------------------------------------------------------

app.post('/api/auth/login', authLoginLimiter, async (req, res) => {
  const { email, password } = req.body;
  try {
    const result = await handleLogin(email, password);
    res.json(result);
  } catch (err) {
    console.error('[Auth] BFF login error:', err.message);
    res.status(401).json({ message: err.message });
  }
});

// Create an app account (Decision D4) — no gym involved. Shares the
// login limiter: both are unauthenticated credential endpoints on the same IP.
app.get('/api/policies', (req, res) => {
  const { TERMS_VERSION, PRIVACY_VERSION } = require('./policies');
  res.json({ termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION });
});

app.post('/api/auth/signup', authLoginLimiter, async (req, res) => {
  const { email, password } = req.body || {};
  try {
    const result = await auth.handleSignup(email, password, req.body?.policyAcceptance, { teamInviteToken: req.body?.teamInviteToken });
    result.user.emailVerified = false;
    res.json(result);
    // Verify, don't block: the welcome mail is fire-and-forget and can never fail the signup.
    require('./email').issueAndSendVerification(result.user.id, result.user.email, { welcome: true }).catch(() => {});
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Account recovery endpoints were REMOVED 2026-08-31 — they proved identity via
// a linked gym's login, which re-coupled the account to the gym and defeated
// Decision D4. The replacement mechanism is an open decision (Workstreams C6-1);
// until then a forgotten account password requires an admin reset.

app.get('/api/auth/status', authenticateToken, (req, res) => {
  res.json({ userId: req.userId, email: req.email, emailVerified: !!db.getEmailVerifiedAt(req.userId) });
});

// Confirm an emailed verification link. No auth: the link is the credential, and it is opened
// on whatever device the mail is read on. The landing page POSTs here from a button; a GET
// never consumes the token (mail scanners pre-fetch links). Every failure is the same answer.
app.post('/api/auth/verify-email', verifyEmailLimiter, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const hit = require('./account-email-tokens').consume(req.body && req.body.token, 'verify');
  if (!hit) return res.status(400).json({ message: 'This link is invalid or has expired. Request a new one from Settings.', code: 'INVALID_TOKEN' });
  db.markEmailVerified(hit.userId);
  res.json({ ok: true });
});

// --- Self-service password reset (C6-1) ---
// Proof of identity is control of the account's mailbox, never a gym credential (Decision D5).
// POST /api/auth/forgot always answers the same 200 whatever the address, and the answer is sent
// BEFORE any lookup or mail work, so neither the body nor the timing says whether an account exists.
const RESET_MAILS_PER_HOUR = 3;
app.post('/api/auth/forgot', forgotIpLimiter, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const raw = req.body && req.body.email;
  res.json({ ok: true });
  setImmediate(async () => {
    try {
      const clean = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
      if (!clean || clean.length > 254 || !clean.includes('@')) return;
      const user = db.getUserByEmail(clean);
      if (!user || !db.hasAccountPassword(user.id)) return; // fixtures and password-less rows cannot reset
      const tokens = require('./account-email-tokens');
      if (tokens.countRecent(user.id, 'reset', Date.now() - 60 * 60 * 1000) >= RESET_MAILS_PER_HOUR) return;
      await require('./email').issueAndSendReset(user.id, user.email);
    } catch (err) { console.warn('[Auth] forgot-password work failed:', err.message); }
  });
});

// POST /api/auth/reset { token, password }: one generic failure for unknown/expired/used tokens.
// A reset revokes every session (token_version), clears stored gym credentials (links, queues,
// spot maps and tiers survive; each gym is re-linked), confirms the email (the mailbox was proved)
// and signs the member in with a fresh token.
app.post('/api/auth/reset', resetIpLimiter, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { token, password } = req.body || {};
  try { db.validateAccountPassword(password); } catch (err) { return res.status(400).json({ message: err.message, code: 'WEAK_PASSWORD' }); }
  const result = db.db.transaction(() => {
    const hit = require('./account-email-tokens').consume(token, 'reset');
    if (!hit) return null;
    db.setAccountPassword(hit.userId, password);
    const clearedGyms = db.resetGymCredentials(hit.userId);
    db.markEmailVerified(hit.userId);
    return { userId: hit.userId, clearedGyms };
  })();
  if (!result) return res.status(400).json({ message: 'This link is invalid or has expired. Request a new one.', code: 'INVALID_TOKEN' });
  const user = db.getUserById(result.userId);
  const session = auth.accountSession(result.userId, user.email);
  require('./email').notifyPasswordChanged(user.email);
  res.json({ ...session, gymsReset: result.clearedGyms.length });
});

// Resend the verification mail. Limit is counted in the DB (restart-proof): the signup mail plus
// three resends per rolling hour per account. No-op when already verified.
const VERIFY_MAILS_PER_HOUR = 4;
app.post('/api/account/verify-email/resend', authenticateToken, async (req, res) => {
  if (db.getEmailVerifiedAt(req.userId)) return res.json({ ok: true, alreadyVerified: true });
  const tokens = require('./account-email-tokens');
  if (tokens.countRecent(req.userId, 'verify', Date.now() - 60 * 60 * 1000) >= VERIFY_MAILS_PER_HOUR) {
    res.set('Retry-After', '3600');
    return res.status(429).json({ message: 'Too many verification emails. Try again in a little while.', code: 'VERIFY_EMAIL_RATE_LIMITED' });
  }
  const result = await require('./email').issueAndSendVerification(req.userId, req.email);
  res.json({ ok: true, sent: !!result.ok });
});

// --- Change account email (C6-2) ---
// Re-auth with the CURRENT Dibs password, then a 30-minute single-use link goes to the NEW address
// and a masked notice to the OLD one. users.email only: user_gyms.gym_email (a gym's login) is
// never read or written here (D4/D5). Every attempt, including a wrong password or an address that
// belongs to someone else, is counted in the DB (restart-proof) and the success and taken answers
// are byte-identical, so the form is not an oracle for which addresses have accounts.
const EMAIL_CHANGE_ATTEMPTS_PER_HOUR = 5;
const EMAIL_CHANGE_ANSWER = { ok: true };
app.post('/api/account/email', authenticateToken, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { newEmail, password } = req.body || {};
  const tokens = require('./account-email-tokens');
  if (tokens.countRecent(req.userId, 'email_change', Date.now() - 60 * 60 * 1000) >= EMAIL_CHANGE_ATTEMPTS_PER_HOUR) {
    res.set('Retry-After', '3600');
    return res.status(429).json({ message: 'Too many email change attempts. Try again in a little while.', code: 'EMAIL_CHANGE_RATE_LIMITED' });
  }
  if (!db.hasAccountPassword(req.userId) || typeof password !== 'string' || !db.verifyAccountPassword(req.userId, password)) {
    tokens.recordAttempt(req.userId, 'email_change');
    return res.status(403).json({ message: 'Current password is incorrect', code: 'WRONG_PASSWORD' });
  }
  const clean = typeof newEmail === 'string' ? newEmail.trim().toLowerCase() : '';
  if (!clean || clean.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
    return res.status(400).json({ message: 'Enter a valid email address.', code: 'INVALID_EMAIL' });
  }
  const me = db.getUserById(req.userId);
  if (!me) return res.status(401).json({ message: 'Log in to continue.' });
  if (clean === String(me.email).toLowerCase()) {
    return res.status(400).json({ message: 'That is already your email address.', code: 'SAME_EMAIL' });
  }
  const holder = db.getUserByEmail(clean);
  if (holder) {
    tokens.recordAttempt(req.userId, 'email_change'); // counted, nothing sent, same answer as success
    return res.json(EMAIL_CHANGE_ANSWER);
  }
  const t = tokens.issue(req.userId, 'email_change', { newEmail: clean }); // supersedes any older pending change
  res.json(EMAIL_CHANGE_ANSWER);
  const mail = require('./email');
  mail.sendEmailChangeLink(clean, t.token, t.id).catch(() => {});
  mail.notifyEmailChangeRequested(me.email, clean);
});

// Confirm an emailed change link (no auth: the link is the credential, opened on any device).
// One generic failure for unknown/expired/used/superseded/taken. Success moves the Dibs email,
// marks it verified, revokes every older session and signs THIS browser in with a fresh token.
const confirmEmailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many attempts. Please try again later.' },
  skip: () => !resetLimiterOn(),
});
app.post('/api/auth/confirm-email', confirmEmailLimiter, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const fail = () => res.status(400).json({ message: 'This link is invalid or has expired. Request a new one from Settings, Account.', code: 'INVALID_TOKEN' });
  const result = db.db.transaction(() => {
    const hit = require('./account-email-tokens').consume(req.body && req.body.token, 'email_change');
    if (!hit || !hit.newEmail) return null;
    const changed = db.changeAccountEmail(hit.userId, hit.newEmail); // re-checks uniqueness now (race)
    return changed ? { userId: hit.userId, oldEmail: changed.oldEmail, newEmail: hit.newEmail } : null;
  })();
  if (!result) return fail();
  const session = auth.accountSession(result.userId, result.newEmail);
  require('./email').notifyEmailChanged(result.oldEmail, result.newEmail);
  res.json(session);
});

// Pending change-of-address hint for Settings > Account, and Cancel (invalidates the live link).
app.get('/api/account/email/pending', authenticateToken, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ pending: require('./account-email-tokens').pendingEmailChange(req.userId) });
});
app.delete('/api/account/email/pending', authenticateToken, (req, res) => {
  res.set('Cache-Control', 'no-store');
  require('./account-email-tokens').cancel(req.userId, 'email_change');
  res.json({ ok: true });
});

// --- "I did NOT create this account" (/not-me) ---
// The emailed link carries a 14-day single-use not_me token. GET /not-me never acts. Preview only
// names the address (does not consume). Submit needs a Cloudflare Turnstile pass (verified server-side
// BEFORE the token is spent, so a failed check leaves the link usable), then records ONE open
// deletion request per account and files a GitHub issue (masked address only) after answering.
const notMeInvalid = (res) => res.status(400).json({ message: 'This link is invalid or has expired.', code: 'INVALID_TOKEN' });
app.post('/api/auth/not-me/preview', notMeIpLimiter, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const hit = require('./account-email-tokens').peek(req.body && req.body.token, 'not_me');
  const user = hit && db.getUserById(hit.userId);
  if (!user) return notMeInvalid(res);
  res.json({ email: user.email });
});
app.post('/api/auth/not-me', notMeIpLimiter, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const turnstile = require('./turnstile');
  if (!turnstile.available()) return res.status(503).json({ message: 'This feature is unavailable right now. Try again later.', code: 'NOT_ME_UNAVAILABLE' });
  const { token, turnstileToken } = req.body || {};
  const check = await turnstile.verify(turnstileToken, req.ip);
  if (!check.ok) {
    if (check.reason === 'unavailable') return res.status(503).json({ message: 'The check could not be completed. Please try again.', code: 'TURNSTILE_UNAVAILABLE' });
    return res.status(400).json({ message: 'The check failed. Please try again.', code: 'TURNSTILE_FAILED' });
  }
  const reqs = require('./account-deletion-requests');
  const result = db.db.transaction(() => {
    const hit = require('./account-email-tokens').consume(token, 'not_me');
    const user = hit && db.getUserById(hit.userId);
    return user ? reqs.create(user.id, user.email, 'not_me') : null;
  })();
  if (!result) return notMeInvalid(res);
  res.json({ ok: true });
  if (result.created) setImmediate(() => reqs.fileIssue(result.id).catch(() => {}));
});

// Single-use, 60 s ticket for the auto-book EventSource (replaces the session JWT in the URL).
app.post('/api/auth/sse-ticket', authenticateToken, (req, res) => {
  const minted = auth.mintSseTicket(req);
  if (!minted) return res.status(503).json({ message: 'Too many active connections. Try again shortly.' });
  res.set('Cache-Control', 'no-store');
  res.json(minted);
});

app.delete('/api/auth/me', authenticateToken, (req, res) => {
  try {
    db.deleteAllUserData(req.userId);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// -------------------------------------------------------------
// WEB PUSH SUBSCRIPTIONS
// -------------------------------------------------------------

app.get('/api/push/vapid-public-key', (req, res) => {
  res.json({ publicKey: pushService.vapidPublicKey });
});

app.post('/api/push/subscribe', authenticateToken, (req, res) => {
  const { subscription } = req.body;
  if (!subscription) {
    return res.status(400).json({ message: 'Couldn\'t enable notifications on this device. Try again.' });
  }
  if (typeof subscription.endpoint !== 'string' || !subscription.endpoint) {
    return res.status(400).json({ message: 'Couldn\'t enable notifications on this device. Try again.' });
  }
  const { created } = db.addPushSubscription(req.userId, subscription);
  res.json({ success: true, created });
  // Exactly one confirmation per enable action, to the new device only, after the
  // response so the client never waits on the push round-trip. A repeat subscribe
  // for a known endpoint (double tap, retry) sends nothing.
  if (created) {
    require('./notifications').sendGenericTest(req.userId, { onlyEndpoint: subscription.endpoint })
      .catch((err) => console.error('[Push] confirmation failed:', err.message));
  }
});

app.post('/api/push/unsubscribe', authenticateToken, (req, res) => {
  const { endpoint } = req.body;
  if (!endpoint) {
    return res.status(400).json({ message: 'Couldn\'t enable notifications on this device. Try again.' });
  }
  db.deletePushSubscription(req.userId, endpoint);
  res.json({ success: true });
});

// For testing push notifications manually
app.post('/api/push/test', authenticateToken, async (req, res) => {
  try {
    await require('./notifications').sendGenericTest(req.userId);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Debug: send a fully-formed sample of a specific notification type to all devices.
app.post('/api/push/test/:type', authenticateToken, async (req, res) => {
  try {
    await notifications.sendSample(req.userId, req.params.type);
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Client-reported booking success → fan out a "Spot Booked" notification to all
// devices (honours the user's scope preference: all bookings vs auto-book only).
// bookingMutationLimiter: each call fans out a push to every device and schedules a
// calendar refresh, so it shares the booking-write budget (Teams security review, low).
app.post('/api/notify/booking-success', authenticateToken, bookingMutationLimiter, async (req, res) => {
  try {
    const { eventId, className, groupName, instructorName, startAt, slots, source, gymId: bodyGymId } = req.body;
    // C3-19: the booking's OWN gym names the push. A gym the account is not
    // linked to is refused, never quietly replaced. Only a caller that sends
    // none (an out-of-date PWA) falls back to the ambient resolution.
    if (bodyGymId && !db.isGymLinked(req.userId, bodyGymId)) {
      return res.status(403).json({ message: 'That gym is not linked to this account.' });
    }
    await notifications.notify(req.userId, 'booking', {
      source: source || 'manual', eventId, className, groupName, instructorName, startAt, slots,
      gymId: bodyGymId || db.resolveActiveGymId(req.userId),
    });
    // Refresh the calendar feed shortly after a manual/quick booking.
    try { calendar.scheduleRefresh(req.userId, undefined, bodyGymId || db.resolveActiveGymId(req.userId)); } catch (_) {}
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Client pushes its freshly-fetched bookings to keep the reminder cache warm (no extra CodexFit calls).
app.post('/api/bookings/sync', authenticateToken, (req, res) => {
  try {
    const { bookings, gymIds } = req.body;
    const userGyms = db.getUserGyms(req.userId).filter((g) => g.account_enabled && g.status === 'active').map((g) => g.gym_id);

    // If gymIds is provided, use it (only for gyms that actually loaded).
    // Otherwise fall back to legacy behavior (all user's gyms).
    // Validate that provided gymIds are a subset of the user's linked gyms.
    const { scope, skip } = resolveSyncScope(gymIds, userGyms);
    if (skip) return res.json({ success: true }); // nothing loaded: touch nothing

    // T-B review: the background sync stays authoritative. A gym it synced in the
    // last few minutes (or is syncing now) ignores the push; otherwise the rows are
    // merged keeping the sync's enriched fields. Response contract unchanged.
    require('./booking-sync').acceptClientBookings(
      req.userId,
      Array.isArray(bookings) ? bookings : [],
      scope,
    );
    // Keep the calendar feed current the moment the client reports a change.
    try { calendar.regenerateSnapshot(req.userId); } catch (_) {}
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// -------------------------------------------------------------
// AUTO-BOOK QUEUE MANAGEMENT
// -------------------------------------------------------------

// C5-3: the member's pending queue + cached bookings, in the shape the pure
// detector (competing-bookings.js) wants. Cross-gym on purpose; own user only.
function competingContextFor(userId) {
  return {
    queued: db.getPendingAutoBookingsAllGyms(userId).filter(r => db.isUserGymAvailable(userId, r.gym_id)).map(r => ({
      id: r.id, gymId: r.gym_id, eventId: r.event_id, startAt: r.start_at,
      durationMin: r.duration_min, className: r.class_name,
      groupName: r.group_name, instructorName: r.instructor_name,
      instructorImageUrl: r.instructor_image_url, locationName: r.location_name, studioName: r.studio_name,
    })),
    // booking_cache is client/poller-synced, so it can lag the gym slightly:
    // fine for a warning, which is all it feeds.
    booked: db.getBookingCacheAllGyms(userId).filter(r => db.isUserGymAvailable(userId, r.gym_id)).map(r => ({
      gymId: r.gym_id, eventId: r.event_id, startAt: r.start_at,
      durationMin: r.duration_min, className: r.class_name,
      groupName: r.group_name, instructorName: r.instructor_name,
      locationName: r.location_name, studioName: r.studio_name,
    })),
    opts: {
      zoneOf: (g) => getGymConfig(g)?.timezone,
      labelOf: (g) => getGymConfig(g)?.shortName || getGymConfig(g)?.name || null,
    },
  };
}

// U1-12: "does booking this class right now clash with something I already hold?"
// Asked by the client BEFORE a manual Book / Quick-Book, so the same confirmation
// as auto-book (U1-6) can precede every other modal. Read-only: nothing is
// inserted. The rule is competing-bookings.js's, cross-gym, own user only; the
// client never re-derives an overlap.
app.post('/api/overlap-check', authenticateToken, (req, res) => {
  const { eventId, startAt, durationMin, className, gymId: reqGymId } = req.body || {};
  if (!eventId || !startAt) {
    return res.status(400).json({ message: 'Class details are missing. Refresh and try again.' });
  }
  try {
    const gymId = reqGymId || req.headers['x-gym-id'] || null;
    const ctx = competingContextFor(req.userId);
    const targetGymId = gymId || db.resolveActiveGymId(req.userId);
    const warnings = competing.detectManualBookingOverlaps(
      { gymId: targetGymId, eventId, startAt, durationMin, className }, ctx.queued, ctx.booked, ctx.opts);
    res.json({ warnings });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.get('/api/auto-book', authenticateToken, (req, res) => {
  try {
    const gymId = req.query.gymId || (req.headers['x-gym-id'] ? undefined : 'all');
    // History is bounded: pending rows always come back; executed rows only for
    // the last 90 days and at most the 50 most recent (rows are id DESC).
    const historyCutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
    let keptHistory = 0;
    const bookings = db.getUserAutoBookings(req.userId, gymId).filter(b => {
      if (!db.isUserGymAvailable(req.userId, b.gym_id)) return false;
      if (!b.executed_at) return true;
      const t = Date.parse(b.executed_at);
      if (Number.isFinite(t) && t < historyCutoff) return false;
      return ++keptHistory <= 50;
    });
    // C5-3: judged against the member's WHOLE queue + bookings, not just the
    // gym filter above, or a cross-gym overlap would vanish from a per-gym view.
    const ctx = competingContextFor(req.userId);
    const conflicts = competing.detectQueueConflicts(ctx.queued, ctx.booked, ctx.opts);
    // Parse preferences JSON string
    const formatted = bookings.map(b => ({
      ...b,
      preferences: JSON.parse(b.preferences),
      participants: db.getAutoBookingParticipants(b.id, req.userId),
      warnings: conflicts[b.id] || [],
    }));
    res.json(formatted);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.post('/api/auto-book', authenticateToken, bookingMutationLimiter, async (req, res) => {
  const { eventId, studioId, className, instructorName, instructorImageUrl, studioName, locationName, startAt, preferences, skipImmediate, groupName, creditShortfall, releaseAt, durationMin, confirmOverlap, studioPreferenceDraft = null, gymId: reqGymId } = req.body;
  if (!eventId || !preferences) {
    return res.status(400).json({ message: spotCopy('Choose a class and your {spotNoun} preferences, then try again.') });
  }
  const gymId = reqGymId || req.headers['x-gym-id'] || null;
  try {
    const targetGymId = gymId || db.resolveActiveGymId(req.userId);
    // An account with no gym is legitimate (signup is gym-less): say so, not a 500.
    if (!targetGymId) return res.status(409).json({ code: 'NO_GYM_LINKED', message: 'No gym linked to this account yet.' });
    const normalizedPreferences = normalizeAutoBookPreferences(preferences);
    const caps = getGymConfig(targetGymId)?.capabilities || {};
    const maxSpots = caps.selfBookingPolicy === 'one-per-class' ? 1 : Number(caps.maxSpotsPerClass);
    const requestedSpots = normalizedPreferences.selfCount;
    if (Number.isFinite(maxSpots) && maxSpots > 0 && requestedSpots > maxSpots) {
      return res.status(400).json({
        code: 'ATTENDEE_LIMIT_EXCEEDED',
        message: `This gym allows at most ${maxSpots} self spot per class.`,
      });
    }
    gymOutbound.assertOutboundAllowed(targetGymId, req.userId); // disabled gym/link: 409, no provider call
    const guestEligibility = await validateScheduledGuestEligibility({
      provider: getProvider(targetGymId), eventId, session: db.getUserSession(req.userId, targetGymId) || undefined,
      guestCount: normalizedPreferences.guests.length,
    });
    const pendingCount = db.countPendingAutoBookings(req.userId, gymId);
    if (pendingCount >= MAX_PENDING_AUTO_BOOKINGS_PER_GYM) {
      return res.status(429).json({ message: `Auto-Book queue is full (${MAX_PENDING_AUTO_BOOKINGS_PER_GYM} queued). Remove one before adding another.` });
    }
    // C5-3: competing bookings. An exact duplicate (same gym + event, already
    // pending) is rejected: a second entry can never help — at best a no-op, at
    // worst a double claim — and the client would otherwise announce success for
    // something that did nothing. Everything else (overlaps, already booked) is a
    // WARNING returned alongside the success: auto-book is speculative and a
    // member may deliberately queue two alternatives, so the server can't block it.
    const ctx = competingContextFor(req.userId);
    const warnings = competing.detectCompetingBookings(
      { gymId: targetGymId, eventId, startAt, durationMin, className }, ctx.queued, ctx.booked, ctx.opts);
    const dup = warnings.find(w => w.code === 'DUPLICATE_QUEUED');
    if (dup) {
      return res.status(409).json({ code: 'DUPLICATE_AUTO_BOOK', message: dup.message, warnings });
    }
    // U1-6: overlaps are still allowed, but only once the member has SEEN them.
    // Without `confirmOverlap: true` the request is refused with 409
    // OVERLAP_CONFIRM_REQUIRED and NOTHING is inserted — no row to delete if they
    // back out, no scheduler re-arm, no queue churn — and the client shows the
    // clashing classes and resubmits the same body with the flag. The rule itself
    // stays here (competing-bookings.js); the client never re-derives an overlap.
    if (warnings.length > 0 && confirmOverlap !== true) {
      return res.status(409).json({
        code: 'OVERLAP_CONFIRM_REQUIRED',
        message: warnings.length === 1
          ? warnings[0].message
          : `This class clashes with ${warnings.length} other classes you have queued or booked.`,
        warnings,
      });
    }

    // Capture the class's own release instant when the gym publishes one (WP-D8).
    // A per-class gym's release has no weekday rule to recompute it from later,
    // so if it isn't stored now it is gone.
    const id = db.saveAutoBookingWithStudioDraft({
      mode: 'create', userId: req.userId, gymId: targetGymId, eventId, preferences: normalizedPreferences,
      participants: participantsForPreferences(normalizedPreferences), studioDraft: studioPreferenceDraft,
      booking: { studioId: studioId ?? null, className, instructorName, instructorImageUrl: instructorImageUrl ?? null, studioName, locationName, startAt, groupName: groupName ?? null, releaseAt: sanePublishedRelease(releaseAt, startAt), durationMin },
    });

    // Warn (via push) if the user set this up without enough credits.
    if (creditShortfall && creditShortfall > 0) {
      notifications.notify(req.userId, 'creditWarning', {
        kind: 'autobook', startAt, groupName, className, instructorName, gymId,
        spots: normalizedPreferences.requiredCount, creditsShort: creditShortfall,
      });
    }

    // Check if the release window is already open; if so, trigger booking immediately in background
    // UNLESS skipImmediate is set (e.g., for forcing open classes to wait until next release window)
    if (!skipImmediate) {
      scheduler.checkAndRunImmediateBookings(req.userId);
    }
    // The wake clock is driven by the queue (layer I), and this class may release
    // sooner than whatever is currently armed — so re-arm rather than waiting for
    // the next dispatch to recompute it.
    scheduler.rearm();

    res.json({ id, success: true, warnings, guestEligibilityWarning: guestEligibility.warning });
  } catch (err) {
    // A gym-ambiguous write is a client bug (the caller didn't name its gym),
    // not a server fault — say so with a 400 rather than a generic 500.
    const status = err.status || (/no gym specified/i.test(err.message) ? 400 : 500);
    res.status(status).json({ code: err.code, message: err.message });
  }
});

app.post('/api/simulate-release', authenticateToken, bookingMutationLimiter, (req, res) => {
  try {
    console.log(`[Server] Simulated release triggered by user ${req.userId}`);
    scheduler.runAllPendingBookings(req.userId);
    res.json({ success: true, message: 'Test release started — check Auto-Book history shortly.' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.get('/api/auto-book/stream', authenticateTokenSSE, (req, res) => {
  // Server-Sent Events endpoint for real-time auto-book status updates
  const userId = req.userId;
  console.log(`[Server] SSE stream connected for user ${userId}`);

  // Set SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('Access-Control-Allow-Origin', '*');

  // Register this client
  scheduler.registerSSEClient(userId, res);

  // Handle disconnect
  req.on('close', () => {
    console.log(`[Server] SSE stream closed for user ${userId}`);
    scheduler.unregisterSSEClient(userId, res);
  });

  // Send a connection confirmation
  res.write(': SSE stream connected\n\n');
});

app.put('/api/auto-book/:id', authenticateToken, async (req, res) => {
  const id = parseInt(req.params.id);
  const { preferences, studioPreferenceDraft = null } = req.body;
  if (!preferences) {
    return res.status(400).json({ message: 'preferences are required' });
  }
  try {
    const entry = db.getUserAutoBookings(req.userId, 'all').find((row) => Number(row.id) === id);
    const normalizedPreferences = normalizeAutoBookPreferences(preferences);
    const caps = entry ? (getGymConfig(entry.gym_id)?.capabilities || {}) : {};
    const maxSpots = caps.selfBookingPolicy === 'one-per-class' ? 1 : Number(caps.maxSpotsPerClass);
    const requestedSpots = normalizedPreferences.selfCount;
    if (Number.isFinite(maxSpots) && maxSpots > 0 && requestedSpots > maxSpots) {
      return res.status(400).json({
        code: 'ATTENDEE_LIMIT_EXCEEDED',
        message: `This gym allows at most ${maxSpots} self spot per class.`,
      });
    }
    if (!entry) return res.status(404).json({ code: 'AUTO_BOOK_NOT_FOUND', message: 'Auto-Book entry not found.' });
    if (!db.isUserGymAvailable(req.userId, entry.gym_id)) return res.status(409).json({ code: 'GYM_DISABLED', message: 'This gym is turned off in Settings.' });
    gymOutbound.assertOutboundAllowed(entry.gym_id, req.userId); // disabled gym/link: 409, no provider call
    const guestEligibility = await validateScheduledGuestEligibility({
      provider: getProvider(entry.gym_id), eventId: entry.event_id, session: db.getUserSession(req.userId, entry.gym_id) || undefined,
      guestCount: normalizedPreferences.guests.length,
    });
    if (!db.isUserGymAvailable(req.userId, entry.gym_id)) return res.status(409).json({ code: 'GYM_DISABLED', message: 'This gym is turned off in Settings.' });
    db.saveAutoBookingWithStudioDraft({
      mode: 'edit', id, userId: req.userId, gymId: entry.gym_id, eventId: entry.event_id,
      preferences: normalizedPreferences, participants: participantsForPreferences(normalizedPreferences),
      studioDraft: studioPreferenceDraft, booking: { studioId: entry.studio_id },
    });
    res.json({ success: true, guestEligibilityWarning: guestEligibility.warning });
  } catch (err) {
    res.status(err.status || 500).json({ code: err.code, message: err.message });
  }
});

app.delete('/api/auto-book/:id', authenticateToken, (req, res) => {
  const id = parseInt(req.params.id);
  try {
    const entry = db.getUserAutoBookings(req.userId, 'all').find(row => Number(row.id) === id);
    if (!entry) return res.status(404).json({ code: 'AUTO_BOOK_NOT_FOUND', message: 'Auto-Book entry not found.' });
    if (!db.isUserGymAvailable(req.userId, entry.gym_id)) return res.status(409).json({ code: 'GYM_DISABLED', message: 'This gym is turned off in Settings.' });
    db.deleteAutoBooking(id, req.userId);
    // This may have been the only entry the wake clock was armed for (layer I).
    scheduler.rearm();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// -------------------------------------------------------------
// AUTO-UPGRADE JOBS
// -------------------------------------------------------------

app.get('/api/auto-upgrade', authenticateToken, (req, res) => {
  try {
    const gymId = req.query.gymId || (req.headers['x-gym-id'] ? undefined : 'all');
    const upgrades = db.getUserAutoUpgrades(req.userId, gymId).filter(u => db.isUserGymAvailable(req.userId, u.gym_id));
    const formatted = upgrades.map(u => ({
      ...u,
      preferences: JSON.parse(u.preferences),
      // Group monitors list every reservation they move together (empty = single seat).
      members: db.getAutoUpgradeMembers(u.id),
    }));
    res.json(formatted);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.post('/api/auto-upgrade', authenticateToken, bookingMutationLimiter, async (req, res) => {
  const { eventId, studioId, bookingId, currentSlotId, className, instructorName, studioName, locationName, startAt, preferences, groupName, creditShortfall, gymId: reqGymId, members: reqMembers } = req.body;
  if (eventId == null || bookingId == null || currentSlotId == null || !preferences) {
    return res.status(400).json({ message: spotCopy('Choose your {spotNoun} preferences and try again.') });
  }
  const gymId = reqGymId || req.headers['x-gym-id'] || null;
  try {
    // An account with no gym is legitimate (signup is gym-less): say so, not a 500.
    if (!gymId && !db.resolveActiveGymId(req.userId)) {
      return res.status(409).json({ code: 'NO_GYM_LINKED', message: 'No gym linked to this account yet.' });
    }
    // Quota: cap active monitors per user
    const activeCount = db.countActiveAutoUpgrades(req.userId, gymId);
    if (activeCount >= MAX_ACTIVE_AUTO_UPGRADES_PER_GYM) {
      return res.status(429).json({ message: `Auto-Upgrade limit reached (${MAX_ACTIVE_AUTO_UPGRADES_PER_GYM} active). Cancel one before adding another.` });
    }

    // GROUP monitor: several reservations moved together. Guests are refused server-side
    // (swapping a guest reservation is unproven), so a hand-built request can't bypass the UI.
    let members = null;
    if (Array.isArray(reqMembers) && reqMembers.length > 1) {
      const resolvedGym = gymId || db.resolveActiveGymId(req.userId);
      if (reqMembers.some(m => m == null || m.bookingId == null || m.slotId == null)) {
        return res.status(400).json({ message: spotCopy('Each person in the group needs a booking and a {spotNoun}.') });
      }
      if (reqMembers.some(m => m.isGuest) || db.hasGuestBookingGroupForEvent(req.userId, resolvedGym, eventId)) {
        return res.status(400).json({ code: 'GUEST_GROUP_UNSUPPORTED', message: "Auto-Upgrade isn't available yet for bookings that include a guest." });
      }
      // [Claude 2026-10-11] Client ids are only a SELECTION: members come from the user's own live
      // bookings for this gym + event, so a foreign or other-event id can never reach a cancel.
      let liveBookings;
      try { liveBookings = await poller.listBookingsWithRelogin(req.userId, resolvedGym); }
      catch (err) { return res.status(502).json({ message: `Couldn't verify your bookings. Refresh and try again.` }); }
      const mine = (liveBookings || []).filter(b => b && !b.isWaitlist && String(b.eventId) === String(eventId));
      const seen = new Set();
      const verified = [];
      for (const m of reqMembers) {
        const row = mine.find(b => String(b.bookingId) === String(m.bookingId));
        if (!row || seen.has(String(row.bookingId))) {
          return res.status(400).json({ code: 'MEMBER_NOT_FOUND', message: 'One of the selected spots is not one of your current bookings for this class.' });
        }
        seen.add(String(row.bookingId));
        verified.push({ bookingId: row.bookingId, slotId: row.slotId, isGuest: !!row.isGuest });
      }
      if (verified.some(m => m.isGuest)) {
        return res.status(400).json({ code: 'GUEST_GROUP_UNSUPPORTED', message: "Auto-Upgrade isn't available yet for bookings that include a guest." });
      }
      members = verified;
      // Duplicate check BEFORE any state change (a 409 must leave existing monitors untouched).
      const dup = db.findLiveGroupAutoUpgradeForBookings(req.userId, resolvedGym, members.map(m => m.bookingId));
      if (dup) return res.status(409).json({ code: 'DUPLICATE_AUTO_UPGRADE', existingId: dup.id, message: spotCopy('These {spotNoun}s already have Auto-Upgrade enabled.') });
      // Existing single-seat monitors on these bookings are replaced by the group.
      db.replaceSingleAutoUpgradesForBookings(req.userId, resolvedGym, members.map(m => m.bookingId));
    } else {
      // A lone-seat monitor must not start on a reservation a live group already moves.
      const g = db.findLiveAutoUpgradeForBookings(req.userId, gymId || db.resolveActiveGymId(req.userId), [bookingId]);
      if (g && db.getAutoUpgradeMembers(g.id).length > 1) {
        return res.status(409).json({ code: 'DUPLICATE_AUTO_UPGRADE', existingId: g.id, message: spotCopy('This {spotNoun} is already part of a group Auto-Upgrade.') });
      }
    }

    // One live monitor per held seat. Matches on booking id OR event+slot (a re-booked
    // seat has a new booking id) and counts paused monitors too — the same set the
    // client list shows as "has a monitor".
    const live = db.getUserAutoUpgrades(req.userId, gymId).find(u =>
      ['active', 'paused_no_credits', 'paused_disabled'].includes(u.status) &&
      (String(u.booking_id) === String(bookingId) ||
        (String(u.event_id) === String(eventId) && String(u.current_slot_id) === String(currentSlotId)))
    );
    if (live) {
      if (String(live.booking_id) !== String(bookingId)) db.relinkAutoUpgradeBooking(live.id, req.userId, bookingId);
      return res.status(409).json({ code: 'DUPLICATE_AUTO_UPGRADE', existingId: live.id, message: spotCopy('This {spotNoun} already has Auto-Upgrade enabled.') });
    }

    const id = db.addAutoUpgrade(req.userId, eventId, members ? members[0].bookingId : bookingId, members ? members[0].slotId : currentSlotId, className, instructorName, studioName, locationName, startAt, preferences, studioId ?? null, groupName ?? null, gymId, members);

    // Warn (via push) if auto-upgrade is enabled without a spare credit to book the upgraded seat.
    if (creditShortfall && creditShortfall > 0) {
      notifications.notify(req.userId, 'creditWarning', {
        kind: 'autoupgrade', startAt, groupName, className, instructorName, gymId,
      });
    }

    res.json({ id, success: true });
  } catch (err) {
    // See POST /api/auto-book: an unnamed gym on a multi-gym account is a 400.
    res.status(/no gym specified/i.test(err.message) ? 400 : 500).json({ message: err.message });
  }
});

app.put('/api/auto-upgrade/:id', authenticateToken, (req, res) => {
  const id = parseInt(req.params.id);
  const { preferences, bookingId } = req.body;
  if (!preferences) return res.status(400).json({ message: spotCopy('Choose your {spotNoun} preferences and try again.') });
  try {
    const entry = db.getUserAutoUpgrades(req.userId, 'all').find(row => Number(row.id) === id);
    if (!entry) return res.status(404).json({ code: 'AUTO_UPGRADE_NOT_FOUND', message: 'Auto-Upgrade entry not found.' });
    if (!db.isUserGymAvailable(req.userId, entry.gym_id)) return res.status(409).json({ code: 'GYM_DISABLED', message: 'This gym is turned off in Settings.' });
    // Reset cutoffAttempted so the new prefs get a fresh attempt window
    const cleanPrefs = { ...preferences, cutoffAttempted: false };
    db.updateAutoUpgrade(id, req.userId, 'active', 'Preferences updated. Monitoring...', { preferences: cleanPrefs, bookingId: bookingId ?? undefined });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.delete('/api/auto-upgrade/:id', authenticateToken, (req, res) => {
  const id = parseInt(req.params.id);
  try {
    const entry = db.getUserAutoUpgrades(req.userId, 'all').find(row => Number(row.id) === id);
    if (!entry) return res.status(404).json({ code: 'AUTO_UPGRADE_NOT_FOUND', message: 'Auto-Upgrade entry not found.' });
    if (!db.isUserGymAvailable(req.userId, entry.gym_id)) return res.status(409).json({ code: 'GYM_DISABLED', message: 'This gym is turned off in Settings.' });
    db.deleteAutoUpgrade(id, req.userId);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// -------------------------------------------------------------
// USER SETTINGS & STUDIO PREFERENCES
// -------------------------------------------------------------

app.get('/api/settings', authenticateToken, (req, res) => {
  try {
    const settings = db.getUserSettings(req.userId) || {};
    // Gym-scoped default lives in ONE place (cancel-rebook-policy.js); the client reads the resolved value.
    settings.autoUpgradeCancelRebook = cancelRebookPolicy.cancelRebookEnabled(settings);
    res.json(settings);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.put('/api/settings', authenticateToken, (req, res) => {
  try {
    // A PATCH of just the changed keys. The gym comes from `x-gym-id` context
    // and is only needed when the patch touches a gym-scoped key.
    // T-1: firstName/lastName are shown to teammates, so they pass the shared
    // person-name rule (server/user-text.js) and are stored normalised.
    try { normaliseNameSettings(req.body); normaliseHeaderGymsSetting(req.body); } catch (e) {
      return res.status(400).json({ code: e.code, message: e.message });
    }
    db.setUserSettings(req.userId, req.body);
    // Calendar prefs (includeTentative / alarm) live in settings — republish on change.
    try { if (req.body && req.body.calendar) calendar.regenerateSnapshot(req.userId); } catch (_) {}
    res.json({ success: true });
  } catch (err) {
    if (err.code === 'NO_GYM_LINKED') return res.status(409).json({ code: 'NO_GYM_LINKED', message: 'No gym linked to this account yet.' });
    res.status(/no gym specified/i.test(err.message) ? 400 : 500).json({ message: err.message });
  }
});

// -------------------------------------------------------------
// CALENDAR FEED
// -------------------------------------------------------------

// Public-by-token feed. MUST be excluded from Cloudflare Access (see
// Documentation/CALENDAR_FEED_PLAN.md §7) — calendar clients can't pass Access auth.
app.get('/api/calendar/:token.ics', calendarFeedLimiter, (req, res) => {
  try {
    const token = req.params.token;
    const user = db.getUserByCalendarToken(token);
    if (!user) return res.status(410).type('text/plain').send('This calendar feed has been turned off.');

    const settings = db.getUserSettings(user.id) || {};
    if (!settings.calendar || !settings.calendar.enabled) {
      return res.status(410).type('text/plain').send('This calendar feed has been turned off.');
    }

    let snap = db.getCalendarSnapshot(user.id);
    if (!snap || !snap.ics) {
      calendar.regenerateSnapshot(user.id);
      snap = db.getCalendarSnapshot(user.id);
    }
    if (!snap || !snap.ics) return res.status(503).type('text/plain').send('Calendar not ready yet, try again shortly.');

    // Set these before conditional delivery so 304 has the same privacy policy.
    res.set('ETag', snap.etag);
    res.set('Cache-Control', 'private, no-cache, max-age=0');
    if (req.headers['if-none-match'] && req.headers['if-none-match'] === snap.etag) {
      return res.status(304).end();
    }

    res.set('Content-Type', 'text/calendar; charset=utf-8');
    res.set('Content-Disposition', 'inline; filename="sweat.ics"');
    res.set('ETag', snap.etag);
    res.send(snap.ics);
  } catch (err) {
    res.status(500).type('text/plain').send('Couldn\'t create your calendar feed. Try again.');
  }
});

app.get('/api/calendar/status', authenticateToken, (req, res) => {
  try {
    const settings = db.getUserSettings(req.userId) || {};
    const cal = settings.calendar || {};
    const prefs = normalizeCalendarPrefs(cal);
    const token = db.getCalendarToken(req.userId);
    const snap = db.getCalendarSnapshot(req.userId);
    res.json({
      enabled: !!cal.enabled,
      ...prefs,
      // Legacy shape, derived, for older clients.
      includeTentative: prefs.includeWaitlists || prefs.includeAutoBook,
      // Gyms on a weekly release schedule (from gyms.config bookingWindow.kind).
      // The client shows "remind me when booking opens" only when this is non-empty.
      weeklyGyms: (db.getUserGymsPublic(req.userId) || [])
        .filter((g) => { const cfg = getGymConfig(g.gym_id); return cfg && isRollingWeekly(cfg); })
        .map((g) => ({ id: g.gym_id, name: (getGymConfig(g.gym_id).shortName || g.gym_name || g.gym_id) })),
      links: token ? calendar.buildLinks(token) : null,
      generatedAt: snap ? snap.generated_at : null,
      classCount: snap ? snap.class_count : 0,
      // Which gyms feed this calendar. The feed is account-level, so the UI has
      // to be able to say "every class from X and Y" — otherwise a user with two
      // gyms has no way to tell whether the single URL really covers both.
      gyms: (db.getUserGymsPublic(req.userId) || []).map((g) => ({ id: g.gym_id, name: g.gym_name || g.gym_id })),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.post('/api/calendar/enable', authenticateToken, (req, res) => {
  try {
    const token = calendar.ensureToken(req.userId);
    // C3-14: patch ONLY the account-scoped `calendar` key. Writing back the whole
    // merged blob dragged the default gym's gym-scoped keys along, which a
    // multi-gym account rightly refuses to place.
    const cal = applyCalendarPatch((db.getUserSettings(req.userId) || {}).calendar || {}, req.body);
    cal.enabled = true;
    db.setUserSettings(req.userId, { calendar: cal });
    calendar.regenerateSnapshot(req.userId);
    // Warm the location-address cache + pull fresh bookings/waitlists shortly after,
    // so the feed gains addresses and the latest classes without waiting for the cycle.
    try { calendar.scheduleRefresh(req.userId, 2000); } catch (_) {}
    res.json({ success: true, links: calendar.buildLinks(token) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.post('/api/calendar/disable', authenticateToken, (req, res) => {
  try {
    const cal = { ...((db.getUserSettings(req.userId) || {}).calendar || {}), enabled: false };
    db.setUserSettings(req.userId, { calendar: cal });
    // Revoke the token so the public URL stops working (device subscription goes stale).
    db.setCalendarToken(req.userId, null);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.post('/api/calendar/rotate', authenticateToken, (req, res) => {
  try {
    const token = calendar.rotateToken(req.userId);
    calendar.regenerateSnapshot(req.userId);
    res.json({ success: true, links: calendar.buildLinks(token) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.post('/api/calendar/refresh', authenticateToken, (req, res) => {
  try {
    const settings = db.getUserSettings(req.userId);
    const cal = settings.calendar || {};
    if (!cal.enabled) return res.status(400).json({ message: 'Calendar feed is not enabled.' });
    calendar.scheduleRefresh(req.userId, 5000);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.get('/api/studio-preferences', authenticateToken, (req, res) => {
  try {
    const prefs = db.getStudioPreferences(req.userId);
    const formatted = {};
    prefs.forEach(p => {
      formatted[p.studio_id] = JSON.parse(p.preferences);
    });
    res.json(formatted);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.get('/api/studio-preferences/:id/usage', authenticateToken, (req, res) => {
  try {
    res.json(db.countStudioMapDependents(req.userId, req.params.id));
  } catch (err) {
    res.status(/no gym specified/i.test(err.message) ? 400 : 500).json({ message: err.message });
  }
});

app.put('/api/studio-preferences/:id', authenticateToken, (req, res) => {
  // MarianaTek provider ids can be opaque strings; preserve them exactly.
  const studioId = req.params.id;
  const { preferences } = req.body;
  try {
    // The gym comes from the request's `x-gym-id` context (the client names it
    // on every spot-map save); a multi-gym account with none is a 400, not a
    // silent write to whichever gym resolved.
    db.setStudioPreference(req.userId, studioId, preferences);
    res.json({ success: true });
  } catch (err) {
    res.status(/no gym specified/i.test(err.message) ? 400 : 500).json({ message: err.message });
  }
});

// -------------------------------------------------------------
// CONFIG EXPORT & IMPORT
// -------------------------------------------------------------

app.get('/api/config/export', authenticateToken, (req, res) => {
  try {
    const gymIds = db.getUserGyms(req.userId).map((g) => g.gym_id).filter(Boolean);
    // C3-16: settings split by scope, each gym's block naming its gym.
    const accountSettings = db.getAccountSettings(req.userId);
    const gymSettings = gymIds.map((gymId) => ({ gymId, settings: db.getGymSettings(req.userId, gymId) }));

    // EVERY linked gym. Both of these are keyed by PROVIDER ids, which are
    // unique only within one gym, so a backup that captured a single gym would
    // restore one gym's spot maps over another's identically-numbered studios.
    const studioPreferences = [];   // gym-qualified, what an import reads
    const formattedBookings = [];
    for (const gymId of gymIds) {
      db.runWithGymContext(req.userId, gymId, () => {
        for (const p of db.getStudioPreferences(req.userId) || []) {
          const prefs = JSON.parse(p.preferences);
          studioPreferences.push({ gymId, studioId: p.studio_id, preferences: prefs });
        }
        for (const b of db.getUserAutoBookings(req.userId, gymId) || []) {
          formattedBookings.push({
            gymId,
            eventId: b.event_id,
            className: b.class_name,
            instructorName: b.instructor_name,
            studioName: b.studio_name,
            locationName: b.location_name,
            startAt: b.start_at,
            preferences: JSON.parse(b.preferences),
          });
        }
      });
    }

    res.json({
      version: '2.0.0',
      accountSettings,
      gymSettings,
      studioPreferences,
      autoBookings: formattedBookings,
      // T-1: the member's OWN per-Team share settings only, never other members' data.
      teamSharing: teams.exportMyShares(req.userId),
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

app.post('/api/config/import', authenticateToken, (req, res) => {
  const { accountSettings, gymSettings, studioPreferences, autoBookings, teamSharing } = req.body;
  const skipped = []; // human-readable notes on anything not restored
  try {
    const linkedIds = db.getUserGyms(req.userId).map((g) => g.gym_id).filter(Boolean);
    if (accountSettings || Array.isArray(gymSettings)) {
      // New format: account keys, then each gym block onto ITS OWN gym.
      if (accountSettings && Object.keys(accountSettings).length) {
        db.setUserSettings(req.userId, dropInvalidNameSettings(db.splitSettingsByScope(accountSettings).account));
      }
      for (const block of (Array.isArray(gymSettings) ? gymSettings : [])) {
        if (!block || !block.gymId || !block.settings) continue;
        if (!linkedIds.includes(block.gymId)) {
          skipped.push(`Settings for ${block.gymId} were skipped: that gym is not linked to this account.`);
          continue;
        }
        const gymKeys = db.splitSettingsByScope(block.settings).gym;
        if (Object.keys(gymKeys).length) db.setUserSettings(req.userId, gymKeys, block.gymId);
      }
    }

    // Gym-qualified list: each spot map names its gym, so it can never land on
    // another gym's identically-numbered studio.
    if (Array.isArray(studioPreferences)) {
      studioPreferences.forEach((p) => {
        if (p.gymId && !linkedIds.includes(p.gymId)) { skipped.push(`Spot map for studio ${p.studioId} was skipped: ${p.gymId} is not linked.`); return; }
        db.setStudioPreference(req.userId, p.studioId, p.preferences, p.gymId || null);
      });
    }

    if (autoBookings && Array.isArray(autoBookings)) {
      autoBookings.forEach(b => {
        if (!b.gymId && linkedIds.length > 1) { skipped.push(`Auto-book entry for ${b.className || b.eventId} was skipped: no gym recorded and several are linked.`); return; }
        if (b.gymId && !linkedIds.includes(b.gymId)) { skipped.push(`Auto-book entry for ${b.className || b.eventId} was skipped: ${b.gymId} is not linked.`); return; }
        // Duplicate check is per gym: the same provider event id can legitimately
        // exist in two gyms' queues.
        const existing = db.getUserAutoBookings(req.userId, b.gymId || undefined)
          .filter(x => x.event_id === b.eventId && x.executed_at === null);
        if (existing.length === 0) {
          db.addAutoBooking(
            req.userId,
            b.eventId,
            b.className,
            b.instructorName,
            b.studioName,
            b.locationName,
            b.startAt,
            b.preferences,
            null,
            null,
            null,
            b.gymId || null,
          );
        }
      });
    }
    // T-1: only to Teams this account is still a member of; never joins or creates one.
    if (Array.isArray(teamSharing)) skipped.push(...teams.importMyShares(req.userId, teamSharing).skipped);
    res.json({ success: true, skipped });
  } catch (err) {
    res.status(/no gym specified/i.test(err.message) ? 400 : 500).json({ message: err.message });
  }
});

// -------------------------------------------------------------
// SPA FALLBACK
// -------------------------------------------------------------

// U4-19: the client uses clean paths (/, /timetable, /bookings, /auto-book, /credits,
// /workout-log, /favourites, /settings[/:section]). ONLY those get index.html; this is an allowlist, never a
// catch-all, so a mistyped /api/* can never come back as HTML. Keep in step with
// client/src/url-state.js TAB_TO_PATH.
const SPA_PATH_RE = /^\/(?:index\.html|timetable|bookings|auto-book|credits|workout-log|favourites|teams(?:\/[A-Za-z0-9_-]{4,64})?|settings(?:\/[a-z0-9][a-z0-9_-]{0,79})?)\/?$/i;

if (process.env.NODE_ENV === 'production') {
  app.get(SPA_PATH_RE, (req, res) => {
    sendTemplated(path.join(PUBLIC_DIR, 'index.html'), res, 'text/html');
  });

  // T-1 Teams invite link (PLAN-teams.md §2 principle 4, §7.4). The shell is served for
  // ANY token, valid or not. Each response has the same shape with a fresh opaque
  // handoff; neither the Team name nor whether the token works is disclosed in HTML.
  // Open Graph tags are generic because a chat unfurl is seen by everyone in the chat,
  // not just the invitee. no-referrer keeps the token out of every third-party request
  // the page makes. Client routing for /t/ is T-1 UI work (waits for mock-ups).
  // Verification link landing: the same shell, never acting on GET. The token rides in the query
  // (not logged: requestLogger drops queries) and no-referrer keeps it out of every request the page makes.
  app.get('/verify-email', (req, res) => {
    res.set('Referrer-Policy', 'no-referrer');
    res.set('X-Robots-Tag', 'noindex');
    sendTemplated(path.join(PUBLIC_DIR, 'index.html'), res, 'text/html', null, 'no-store');
  });

  // Email-change link landing: same shell and rules. Never acts on GET.
  app.get('/confirm-email', (req, res) => {
    res.set('Referrer-Policy', 'no-referrer');
    res.set('X-Robots-Tag', 'noindex');
    sendTemplated(path.join(PUBLIC_DIR, 'index.html'), res, 'text/html', null, 'no-store');
  });

  // "I did not create this account" landing: same shell and rules; never acts on GET. Its CSP
  // additionally allows the Turnstile script and frame (security-headers.js, scoped to this path).
  app.get('/not-me', (req, res) => {
    res.set('Referrer-Policy', 'no-referrer');
    res.set('X-Robots-Tag', 'noindex');
    sendTemplated(path.join(PUBLIC_DIR, 'index.html'), res, 'text/html', null, 'no-store');
  });

  // Reset link landing: same shell and rules as /verify-email. Never acts on GET.
  app.get('/reset-password', (req, res) => {
    res.set('Referrer-Policy', 'no-referrer');
    res.set('X-Robots-Tag', 'noindex');
    sendTemplated(path.join(PUBLIC_DIR, 'index.html'), res, 'text/html', null, 'no-store');
  });

  app.get('/t/:token', teamsRoutes.inviteIpLimiter, (req, res) => {
    const continuation = require('./teams').createInitialInstallContinuation(req.params.token);
    const inviteHash = require('crypto').createHash('sha256').update(req.params.token).digest('hex');
    const invite = escapeForType(`You've been invited to a Team on ${config.appName}`, 'text/html');
    const desc = escapeForType(`Open the link to see the invite in ${config.appName}.`, 'text/html');
    const tags = `<meta property="og:title" content="${invite}">`
      + `<meta property="og:description" content="${desc}">`
      + '<meta property="og:type" content="website">'
      + '<meta name="robots" content="noindex">'
      + '<meta name="referrer" content="no-referrer">';
    res.set('Referrer-Policy', 'no-referrer');
    res.set('X-Robots-Tag', 'noindex');
    sendTemplated(path.join(PUBLIC_DIR, 'index.html'), res, 'text/html', (html) => {
      const titled = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${invite}</title>`)
        .replace(/<link\s+rel="manifest"\s+href="\/manifest\.json"\s*\/?\s*>/i, `<link rel="manifest" href="/api/teams/install-manifest/${continuation}" data-team-invite-hash="${inviteHash}">`);
      return /<\/head>/i.test(titled) ? titled.replace(/<\/head>/i, `${tags}</head>`) : `${tags}${titled}`;
    }, 'no-store');
  });
}

// Unknown /api/* is a JSON 404 in every mode (never the SPA shell).
app.use('/api', (req, res) => {
  res.status(404).json({ message: 'Not found', code: 'NOT_FOUND' });
});

// Anything else unmatched (production): plain 404.
if (process.env.NODE_ENV === 'production') {
  app.use((req, res) => {
    res.status(404).type('text/plain').send('Not found');
  });
}

// Start Server
app.listen(PORT, () => {
  console.log(`[Server] Express server running on port ${PORT} in ${process.env.NODE_ENV || 'development'} mode.`);
  
  // Start schedulers
  scheduler.init();
  poller.init();
  calendar.init();
});
