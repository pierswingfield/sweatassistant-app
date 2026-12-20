const { DateTime } = require('luxon');
const { disciplineHead } = require('./class-name');
const db = require('./db');
const pushService = require('./push');
const { getGymConfig, listEnabledGyms } = require('./gyms.config');
const { isRollingWeekly } = require('./providers/booking-window');
const { appName } = require('./config');

const { zoneOfGym } = require('./providers/timezone');
// Display zone for a notification: the gym it is about, never a literal.
const zoneFor = (gymId) => zoneOfGym(gymId);

// Default notification preferences. Stored per-user under settings.notifications.
const DEFAULT_PREFS = {
  gymLoginRequired: { enabled: true },
  booking: { enabled: true, scope: 'all' },          // scope: 'all' | 'autobook'
  upgrade: { enabled: true },
  creditWarning: { enabled: true },
  cancellationReminder: { enabled: true, timing: '24h' }, // timing: '24h' | '14h'
  bookingWindow: { enabled: true },
  // C2-3: the provider is rate-limiting/blocking us, so auto-book has paused
  // for that gym. Minimal by design — no scope/timing sub-options, since
  // there's exactly one situation it fires for and no useful variant of it.
  providerThrottled: { enabled: true },
  // A class booked by the member was cancelled by the studio (MarianaTek is_cancelled).
  classCancelled: { enabled: true },
  // A booked class's instructor changed (a sub), seen by booking-sync.js.
  instructorChanged: { enabled: true },
  // T-5 Teams: "request approved" reaches someone who is not yet a member, so it has no
  // Team page to be set on and stays an account switch (on: §5.6 "approved means a push").
  // Join requests and "a teammate booked a class you're in" are per Team (T-5b,
  // team_members.alerts_enabled, off by default, §5.3), checked by team-notify.js.
  teamApproved: { enabled: true },
};

/**
 * Is the booking-window reminder on for THIS gym?
 *
 * Three layers, most specific first:
 *   1. the member's own per-gym override (`bookingWindow.byGym[gymId]`)
 *   2. the gym's configured default (`gyms.config.js → notifications`)
 *   3. the gym's booking-window KIND — only a gym that releases at one moment a
 *      week has anything to warn about, so a gym that omits the setting gets a
 *      sensible answer instead of a guess.
 *
 * `bookingWindow.enabled` stays the account-level master switch: off means no
 * booking-window pushes from any gym.
 */
function bookingWindowEnabledForGym(userId, gymId) {
  const prefs = getPrefs(userId);
  if (!prefs.bookingWindow.enabled) return false;

  const cfg = getGymConfig(gymId);
  if (!cfg) return false;
  // A rolling / per-class window has no single periodic release to announce: ALWAYS off,
  // whatever the member's stored override (the UI shows the control disabled).
  if (!isRollingWeekly(cfg)) return false;

  const override = (prefs.bookingWindow.byGym || {})[gymId];
  if (typeof override === 'boolean') return override;

  if (typeof cfg.notifications?.bookingWindowReminder === 'boolean') {
    return cfg.notifications.bookingWindowReminder;
  }
  return isRollingWeekly(cfg);
}

// Merge a user's stored prefs over the defaults (shallow per-type merge).
function getPrefs(userId) {
  const settings = db.getUserSettings(userId) || {};
  const n = settings.notifications || {};
  const merged = {};
  for (const key of Object.keys(DEFAULT_PREFS)) {
    merged[key] = { ...DEFAULT_PREFS[key], ...(n[key] || {}) };
  }
  return merged;
}

// ─── Formatting helpers ──────────────────────────────────────────────────────

function firstName(fullName) {
  if (!fullName) return 'your instructor';
  const first = String(fullName).trim().split(/\s+/)[0];
  return first || 'your instructor';
}

// " with Aanya" or "" — U1-16. A missing instructor used to render the literal
// "with your instructor" (firstName's fallback), which read as a bug for any
// class whose payload carried no instructor. Omit the clause instead.
function withInstructor(fullName) {
  const first = String(fullName || '').trim().split(/\s+/)[0];
  return first ? ` with ${first}` : '';
}

function groupToken(groupName, className) {
  // U1-19b: JAB's `discipline` can be the whole class name ("TRAIN - Lower
  // (Focus)"); a push body names the discipline, so take its head only.
  const g = disciplineHead(groupName);
  if (g) return g.toUpperCase();
  // Fallback: if the class name leads with an uppercase word, use it; else generic.
  const lead = (className || '').trim().split(/\s+/)[0];
  return lead ? lead.toUpperCase() : 'CLASS';
}

// "Fri 06:30" when the class is ≤6 days away; "Fri 19 Jun 06:30" when further out.
function formatDayTime(startAt, zone = zoneFor()) {
  const dt = DateTime.fromISO(startAt, { zone });
  if (!dt.isValid) return '';
  const now = DateTime.now().setZone(zone);
  const days = dt.startOf('day').diff(now.startOf('day'), 'days').days;
  const time = dt.toFormat('HH:mm');
  if (days <= 6) return `${dt.toFormat('ccc')} ${time}`;
  return `${dt.toFormat('ccc d LLL')} ${time}`;
}

function formatTime(startAt, zone = zoneFor()) {
  const dt = DateTime.fromISO(startAt, { zone });
  return dt.isValid ? dt.toFormat('HH:mm') : '';
}

function spotsLabel(slots) {
  const arr = Array.isArray(slots) ? slots : [slots];
  const clean = arr.filter(s => s != null && s !== '');
  return clean.join(', ');
}

// ─── Gym naming (C3-5) ───────────────────────────────────────────────────────
//
// Every title/body below used to hardcode "Psycle" — true only for a
// single-gym build. `ctx.gymId` is how every notify() caller (see below) names
// the gym a notification is actually about; falling back to a generic label
// rather than throwing keeps a caller that forgets it from crashing a
// push send outright, but every real call site names its own gym explicitly.
function gymShortName(gymId) {
  const cfg = getGymConfig(gymId);
  return (cfg && cfg.shortName) || 'Your gym';
}

// ─── Body builders ───────────────────────────────────────────────────────────

// No preferred spot map existed for the studio (removed or never set).
function buildNoSpotMap(ctx) {
  const gym = gymShortName(ctx.gymId);
  const what = [ctx.groupName, ctx.className].filter(Boolean).join(' ') || 'your class';
  const studio = ctx.studioName ? ` for ${ctx.studioName}` : ' for this studio';
  if (ctx.upgrade) {
    return {
      title: `${gym}: Auto-Upgrade stopped`,
      body: `No preferred spot map${studio}, so Auto-Upgrade for ${what} was stopped. Set one in Settings > Spot Maps and re-enable it.`,
    };
  }
  const outcome = ctx.bookAny
    ? 'Booking any available spot instead.'
    : 'With nothing to aim for, it may not book (or will join the waitlist).';
  return {
    title: `${gym}: No preferred spot map`,
    body: `No preferred spot map${studio} for ${what}. ${outcome}`,
  };
}

function buildBooking(ctx) {
  if (ctx.kind === 'noSpotMap') return buildNoSpotMap(ctx);
  const gym = gymShortName(ctx.gymId);
  const spots = spotsLabel(ctx.slots);
  const spotPart = spots ? ` - Spot ${spots}` : '';
  return {
    title: `${gym}: Spot Booked`,
    body: `${formatDayTime(ctx.startAt, zoneFor(ctx.gymId))} ${groupToken(ctx.groupName, ctx.className)}${withInstructor(ctx.instructorName)}${spotPart}.`,
  };
}

function buildUpgrade(ctx) {
  const gym = gymShortName(ctx.gymId);
  let body = `You're now on Spot ${ctx.slot} for ${formatDayTime(ctx.startAt, zoneFor(ctx.gymId))} ${groupToken(ctx.groupName, ctx.className)}${withInstructor(ctx.instructorName)}.`;
  if (ctx.keptOriginal) {
    body += ` Your previous spot was not cancelled, speak to ${gym} to cancel without penalty.`;
  }
  return { title: `${gym}: Spot Upgraded`, body };
}

function buildCreditWarning(ctx) {
  const gym = gymShortName(ctx.gymId);
  const dt = formatDayTime(ctx.startAt, zoneFor(ctx.gymId));
  const grp = groupToken(ctx.groupName, ctx.className);
  const who = withInstructor(ctx.instructorName);
  let body;
  if (ctx.kind === 'autoupgrade') {
    body = `Auto-Upgrade is on for ${dt} ${grp}${who}, but you need a spare credit. Top up credits.`;
  } else {
    const spots = ctx.spots || 1;
    const Y = Math.max(1, ctx.creditsShort || 1);
    const spotsClause = spots > 1 ? `for ${spots} spots in` : 'for';
    body = `Auto-Book was set up ${spotsClause} ${dt} ${grp}${who}, but you don't have enough credits. Buy ${Y} more credit${Y !== 1 ? 's' : ''}.`;
  }
  return { title: `${gym}: Credit Warning`, body };
}

function buildCancellationReminder(ctx) {
  const gym = gymShortName(ctx.gymId);
  const start = DateTime.fromISO(ctx.startAt, { zone: zoneFor(ctx.gymId) });
  const hoursUntil = start.isValid ? start.diff(DateTime.now(), 'hours').hours : 0;
  const freeHours = Math.max(0, Math.round(hoursUntil - 12));
  const spotPart = ctx.slot != null && ctx.slot !== '' ? ` (Spot ${ctx.slot})` : '';
  return {
    title: `Reminder: ${gym} Class`,
    body: `You're booked for ${formatTime(ctx.startAt, zoneFor(ctx.gymId))} ${groupToken(ctx.groupName, ctx.className)}${withInstructor(ctx.instructorName)}${spotPart}. You have ${freeHours} hour${freeHours !== 1 ? 's' : ''} to cancel for free.`,
  };
}

function buildProviderThrottled(ctx) {
  const gymName = (getGymConfig(ctx.gymId) || {}).name || 'The gym';
  return {
    title: `${gymName}: Booking Paused`,
    body: `${gymName} is busy right now, so Auto-Book is paused and will resume automatically.`,
  };
}

function buildClassCancelled(ctx) {
  const gym = gymShortName(ctx.gymId);
  const gymName = (getGymConfig(ctx.gymId) || {}).name || gym;
  const what = (ctx.className || '').trim() || `${groupToken(ctx.groupName, ctx.className)} class`;
  return {
    title: `${gym}: Class Cancelled`,
    body: `${what} on ${formatDayTime(ctx.startAt, zoneFor(ctx.gymId))} has been cancelled by ${gymName}.`,
  };
}

function buildInstructorChanged(ctx) {
  const gym = gymShortName(ctx.gymId);
  const what = (ctx.className || '').trim() || `${groupToken(ctx.groupName, ctx.className)} class`;
  const from = String(ctx.previousInstructorName || '').trim();
  const to = String(ctx.instructorName || '').trim();
  return {
    title: `${gym}: Instructor Changed`,
    body: `${what} on ${formatDayTime(ctx.startAt, zoneFor(ctx.gymId))} is now with ${to}${from ? `, not ${from}` : ''}.`,
  };
}

function buildBookingWindow(ctx) {
  const gym = gymShortName(ctx.gymId);
  return {
    title: `${gym}: Booking Window`,
    body: `${gym} booking opens in 1 hour.\n${ctx.tip || ''}`.trimEnd(),
  };
}

// ─── Teams (T-5) ─────────────────────────────────────────────────────────────
// Lock screens are visible to others: no requester names, no locations, no spots, no
// ids. Only a Team name the recipient belongs to and, for teamBooked, the booker's
// Team display name and class time, which the recipient's Team page already shows.

function teamLabel(name) {
  const n = String(name || '').trim();
  return n || 'Your Team';
}

function buildTeamRequest(ctx) {
  const n = Math.max(1, Number(ctx.pending) || 1);
  return {
    title: teamLabel(ctx.teamName),
    body: n === 1 ? 'Someone asked to join. Open the Team to approve or decline.'
      : `${n} people are waiting to join. Open the Team to approve or decline.`,
  };
}

function buildTeamApproved(ctx) {
  return { title: "You're in", body: `Your request to join ${teamLabel(ctx.teamName)} was approved.` };
}

function buildTeamBooked(ctx) {
  const when = formatDayTime(ctx.startAt, ctx.timeZone || zoneFor(ctx.gymId));
  const what = groupToken(ctx.discipline, ctx.className);
  const others = Math.max(0, Number(ctx.others) || 0);
  const going = others > 0 ? ` ${others + 1} teammates are going.` : '';
  return {
    title: teamLabel(ctx.teamName),
    body: `${ctx.bookerName || 'A teammate'} booked ${when} ${what}, a class you're in.${going}`,
  };
}

// ─── Dispatch ────────────────────────────────────────────────────────────────

// Send a notification of the given type, honouring the user's preferences.
async function notify(userId, type, ctx = {}) {
  const prefs = getPrefs(userId);
  let built;
  switch (type) {
    case 'gymLoginRequired':
      if (!prefs.gymLoginRequired.enabled) return;
      built = { title: `Log in to ${gymShortName(ctx.gymId)} again`, body: `Syncing, Auto-Book and Auto-Upgrade are paused for ${getGymConfig(ctx.gymId)?.name || gymShortName(ctx.gymId)}.` };
      break;
    case 'booking':
      if (!prefs.booking.enabled) return;
      if (prefs.booking.scope === 'autobook' && ctx.source !== 'autobook') return;
      built = buildBooking(ctx);
      break;
    case 'upgrade':
      if (!prefs.upgrade.enabled) return;
      built = ctx.kind === 'noSpotMap' ? buildNoSpotMap({ ...ctx, upgrade: true }) : buildUpgrade(ctx);
      break;
    case 'creditWarning':
      if (!prefs.creditWarning.enabled) return;
      built = buildCreditWarning(ctx);
      break;
    case 'cancellationReminder':
      if (!prefs.cancellationReminder.enabled) return;
      built = buildCancellationReminder(ctx);
      break;
    case 'bookingWindow':
      if (!prefs.bookingWindow.enabled) return;
      built = buildBookingWindow(ctx);
      break;
    case 'providerThrottled':
      if (!prefs.providerThrottled.enabled) return;
      built = buildProviderThrottled(ctx);
      break;
    case 'classCancelled':
      if (!prefs.classCancelled.enabled) return;
      built = buildClassCancelled(ctx);
      break;
    case 'instructorChanged':
      if (!prefs.instructorChanged.enabled) return;
      built = buildInstructorChanged(ctx);
      break;
    case 'teamRequest':
      // Per-Team opt-in, checked by team-notify.js (the only caller).
      built = buildTeamRequest(ctx);
      break;
    case 'teamApproved':
      if (!prefs.teamApproved.enabled) return;
      built = buildTeamApproved(ctx);
      break;
    case 'teamBooked':
      // Per-Team opt-in, checked by team-notify.js (the only caller).
      built = buildTeamBooked(ctx);
      break;
    default:
      return;
  }
  // T-5: a Team push deep-links to the Team page (a route only members can open).
  const data = { type };
  if (ctx.incident) data.tag = `gym-login-${ctx.incident}`;
  if (typeof ctx.url === 'string' && ctx.url.startsWith('/')) data.url = ctx.url;
  await pushService.sendNotification(userId, built.title, built.body, data, { retryFailures: type === 'gymLoginRequired' });
  return built;
}

// ─── Debug samples (force-send, ignore prefs) ────────────────────────────────

function buildSample(type) {
  // Samples describe the first enabled gym in the registry; no gym is privileged.
  const sampleGymId = (listEnabledGyms()[0] || {}).id;
  const soon = DateTime.now().setZone(zoneFor(sampleGymId)).plus({ days: 1 }).set({ hour: 6, minute: 30, second: 0 }).toISO();
  const base = { startAt: soon, groupName: 'RIDE', className: 'Signature 45', instructorName: 'Aanya Smith', slots: [5], slot: 5, gymId: sampleGymId };
  switch (type) {
    case 'gymLoginRequired':
      if (!prefs.gymLoginRequired.enabled) return;
      built = { title: `Log in to ${gymShortName(ctx.gymId)} again`, body: `Syncing, Auto-Book and Auto-Upgrade are paused for ${getGymConfig(ctx.gymId)?.name || gymShortName(ctx.gymId)}.` };
      break;
    case 'booking': return buildBooking(base);
    case 'upgrade': return buildUpgrade({ ...base, keptOriginal: false });
    case 'upgrade-cutoff': return buildUpgrade({ ...base, keptOriginal: true });
    case 'creditWarning': return buildCreditWarning({ ...base, kind: 'autobook', spots: 2, creditsShort: 2 });
    case 'creditWarning-upgrade': return buildCreditWarning({ ...base, kind: 'autoupgrade' });
    case 'cancellationReminder':
      return buildCancellationReminder({ ...base, startAt: DateTime.now().setZone(zoneFor(sampleGymId)).plus({ hours: 24 }).toISO() });
    case 'bookingWindow': return buildBookingWindow({ gymId: sampleGymId, tip: 'You have 3 classes set to Auto-Book.' });
    case 'bookingWindow-none': return buildBookingWindow({ gymId: sampleGymId, tip: "Don't forget to set up Auto-Book!" });
    case 'bookingWindow-nocredits': return buildBookingWindow({ gymId: sampleGymId, tip: 'You have 3 classes set to Auto-Book, but not enough credits.' });
    case 'providerThrottled': return buildProviderThrottled({ gymId: sampleGymId });
    case 'classCancelled': return buildClassCancelled(base);
    case 'instructorChanged': return buildInstructorChanged({ ...base, previousInstructorName: 'Sam Lee' });
    case 'teamRequest': return buildTeamRequest({ teamName: 'Tuesday Riders', pending: 1 });
    case 'teamApproved': return buildTeamApproved({ teamName: 'Tuesday Riders' });
    case 'teamBooked': return buildTeamBooked({ ...base, discipline: 'RIDE', teamName: 'Tuesday Riders', bookerName: 'Ana', others: 1 });
    default: return null;
  }
}

// Generic "is push working" notification. The only push that names the APP
// rather than a gym, so its text comes from the instance config.
function buildGenericTest() {
  return { title: `${appName}: Test Notification`, body: `Notifications are ready on this device.` };
}

// `onlyEndpoint` confines the confirmation to the device that just subscribed.
// The fixed tag makes any repeat collapse into one notification on the device.
async function sendGenericTest(userId, { onlyEndpoint = null } = {}) {
  const built = buildGenericTest();
  await pushService.sendNotification(userId, built.title, built.body, { type: 'test', tag: 'push-confirmation' }, { onlyEndpoint });
}

async function sendSample(userId, type) {
  const built = buildSample(type);
  if (!built) throw new Error(`Couldn't display this notification (unknown type: ${type}).`);
  await pushService.sendNotification(userId, built.title, built.body, { type, sample: true });
}

module.exports = {
  DEFAULT_PREFS,
  getPrefs,
  bookingWindowEnabledForGym,
  notify,
  sendSample,
  buildSample,
  buildGenericTest,
  sendGenericTest,
  buildClassCancelled,
  buildInstructorChanged,
  buildTeamRequest,
  buildTeamApproved,
  buildTeamBooked,
  // formatting helpers (used by the reminder engine)
  formatDayTime,
  formatTime,
  firstName,
  withInstructor,
  groupToken,
};
