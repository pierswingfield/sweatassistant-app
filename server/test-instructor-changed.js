// A booked class's instructor changes (a sub) or the class is cancelled: the
// member gets an instructorChanged push (on by default, can be switched off) and
// the calendar feed updates the same event in place (same UID, SEQUENCE bumped)
// or drops it.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64);
process.env.NODE_ENV = 'test';
process.env.DB_PATH = require('path').join(require('os').tmpdir(), `instructor-changed-${process.pid}.db`);

const assert = require('assert');
const db = require('./db');
const testkit = require('./testkit');
const push = require('./push');
const notifications = require('./notifications');
const bookingSync = require('./booking-sync');
const calendar = require('./calendar');
const { getProvider } = require('./providers');

const GYM = 'jab-boxing';
const checks = [];
const check = (name, fn) => checks.push({ name, fn });

const sent = [];
push.sendNotification = async (userId, title, body, data) => { sent.push({ userId, title, body, data }); };

const inDays = (d) => new Date(Date.now() + d * 864e5).toISOString();
const booking = (id, eventId, startAt, instructor, extra = {}) => ({
  bookingId: id, eventId, isWaitlist: false, isCancelled: false, slotLabel: '5',
  event: { id: eventId, name: 'TRAIN - Fullbody', discipline: 'TRAIN - Fullbody', startAt, durationMin: 50,
    instructors: instructor ? [{ name: instructor }] : [], studioName: 'TRAIN', locationName: 'SW1' },
  ...extra,
});
let seq = 0;
function user() {
  const uid = testkit.createUser(db, `ic-${++seq}@test.local`, 'x');
  db.upsertUserGym(uid, GYM, { gym_email: 'dev@jabboxing.mock', encrypted_password: 'x', session_json: JSON.stringify({ accessToken: 'mock-mt-token' }) });
  return uid;
}
async function withBookings(list, fn) {
  const provider = getProvider(GYM);
  const orig = provider.listBookings;
  provider.listBookings = async () => list;
  try { return await fn(); } finally { provider.listBookings = orig; }
}
const sync = (uid, list) => withBookings(list, () => bookingSync.syncUserGym(uid, GYM, { force: true }));

check('default pref is on; text names class, time, new and old instructor', () => {
  assert.strictEqual(notifications.DEFAULT_PREFS.instructorChanged.enabled, true);
  const zone = require('./providers/timezone').zoneOfGym(GYM);
  const startAt = require('luxon').DateTime.fromISO('2030-01-07T18:00:00', { zone }).toISO();
  const b = notifications.buildInstructorChanged({ gymId: GYM, className: 'TRAIN - Fullbody', startAt, instructorName: 'Abi Skipper', previousInstructorName: 'George' });
  assert.ok(b.title.endsWith('Instructor Changed'), b.title);
  assert.ok(b.body.startsWith('TRAIN - Fullbody on ') && b.body.includes('18:00') && b.body.endsWith('is now with Abi Skipper, not George.'), b.body);
  assert.ok(notifications.buildSample('instructorChanged'));
});

check('a sub notifies once per class; first sync, same name, blank name and past classes stay silent', async () => {
  const uid = user();
  sent.length = 0;
  const soon = inDays(2);
  const past = inDays(-0.02); // started ~30 min ago, still retained in booking_cache
  await sync(uid, [booking(1, 'e1', soon, 'George'), booking(2, 'e1', soon, 'George'), booking(3, 'e3', past, 'Elsa')]);
  assert.strictEqual(sent.length, 0, 'first sync has no "before"');
  await sync(uid, [booking(1, 'e1', soon, 'george '), booking(2, 'e1', soon, 'George'), booking(3, 'e3', past, 'Elsa')]);
  assert.strictEqual(sent.length, 0, 'case/space difference is not a change');
  await sync(uid, [booking(1, 'e1', soon, ''), booking(2, 'e1', soon, ''), booking(3, 'e3', past, 'Elsa')]);
  assert.strictEqual(sent.length, 0, 'a missing instructor is not a change');
  await sync(uid, [booking(1, 'e1', soon, 'George'), booking(2, 'e1', soon, 'George'), booking(3, 'e3', past, 'Elsa')]);
  await sync(uid, [booking(1, 'e1', soon, 'Abi Skipper'), booking(2, 'e1', soon, 'Abi Skipper'), booking(3, 'e3', past, 'Louie')]);
  assert.strictEqual(sent.length, 1, 'one notice for the class (guest spot shares it); the started class is silent');
  assert.strictEqual(sent[0].data.type, 'instructorChanged');
  assert.strictEqual(sent[0].data.url, '/bookings');
  assert.ok(sent[0].body.includes('now with Abi Skipper, not George'), sent[0].body);
  await sync(uid, [booking(1, 'e1', soon, 'Abi Skipper'), booking(2, 'e1', soon, 'Abi Skipper')]);
  assert.strictEqual(sent.length, 1, 'repeat sync is silent');
});

check('switching the pref off sends nothing', async () => {
  const uid = user();
  db.setUserSettings(uid, { notifications: { instructorChanged: { enabled: false } } });
  sent.length = 0;
  await sync(uid, [booking(10, 'e10', inDays(3), 'George')]);
  await sync(uid, [booking(10, 'e10', inDays(3), 'Abi')]);
  assert.strictEqual(sent.length, 0);
});

check('calendar feed: a sub updates the same event in place; a cancelled class leaves the feed', async () => {
  const uid = user();
  const start = inDays(4);
  const event = (ics, id) => ics.split('BEGIN:VEVENT').find((v) => v.includes(`-${id}@`)) || null;
  await sync(uid, [booking(20, 'e20', start, 'George Smith'), booking(21, 'e21', inDays(5), 'Elsa')]);
  let ics = calendar.regenerateSnapshot(uid).ics;
  assert.ok(event(ics, 'e20').includes('SUMMARY:JAB: Train with George'), event(ics, 'e20'));
  assert.ok(event(ics, 'e20').includes('SEQUENCE:0'));

  await sync(uid, [booking(20, 'e20', start, 'Abi Skipper'), booking(21, 'e21', inDays(5), 'Elsa')]);
  ics = calendar.regenerateSnapshot(uid).ics;
  assert.ok(event(ics, 'e20').includes('SUMMARY:JAB: Train with Abi'), 'title names the new instructor');
  assert.ok(event(ics, 'e20').includes('SEQUENCE:1'), 'SEQUENCE bumps so calendar apps replace the event');

  // Studio cancels e21; the member cancels e20.
  await sync(uid, [booking(21, 'e21', inDays(5), 'Elsa', { isCancelled: true })]);
  ics = calendar.regenerateSnapshot(uid).ics;
  assert.strictEqual(event(ics, 'e20'), null, 'member-cancelled class removed');
  assert.strictEqual(event(ics, 'e21'), null, 'studio-cancelled class removed');
});

(async () => {
  let failed = 0;
  for (const c of checks) {
    try { await c.fn(); console.log(`  ok   ${c.name}`); }
    catch (e) { failed++; console.log(`  FAIL ${c.name}: ${e.message}`); }
  }
  console.log(`${checks.length - failed}/${checks.length} passed`);
  for (const f of [process.env.DB_PATH, `${process.env.DB_PATH}-wal`, `${process.env.DB_PATH}-shm`]) { try { require('fs').unlinkSync(f); } catch (_) {} }
  process.exit(failed ? 1 : 0);
})();
