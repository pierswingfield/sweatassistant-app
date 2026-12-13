'use strict';

process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.ENCRYPTION_KEY ||= 'a'.repeat(64);
global.fetch = async () => { throw new Error('Unexpected live request'); };

const assert = require('node:assert/strict');
const { getGymConfig } = require('./gyms.config');
const karve = 'karve-london';
const rebel = '1rebel-uk';
const jab = 'jab-boxing';
for (const gymId of [karve, rebel, jab]) getGymConfig(gymId).enabled = true;
const db = require('./db');
const scheduler = require('./scheduler');
const calendar = require('./calendar');
const push = require('./push');
const MarianaTek = require('./providers/marianatek');
const calls = [];
const notifications = [];
const refreshes = [];

const starts = new Date(Date.now() + 3 * 86400_000).toISOString();
const released = new Date(Date.now() - 60_000).toISOString();
push.sendNotification = async (_user, title, body) => notifications.push({ title, body });
calendar.scheduleRefresh = (_uid, _delay, gymId) => refreshes.push(gymId);

function classDetail(id, gymId) {
  const slotless = gymId !== rebel;
  const full = id.startsWith('full-');
  return {
    id, name: 'Fixture class', start_datetime: starts, booking_start_datetime: released,
    class_type: { id: 'type', name: 'Fixture', duration: 45 },
    classroom: { id: 'room', name: 'Room' },
    location: { id: 'location', name: 'Location', timezone: 'Europe/London', region: { id: '48541' } },
    available_spot_count: full ? 0 : 2,
    spot_options: { waitlist_availability: id.startsWith('full-open-') ? 1 : 0 },
    is_free_class: id === 'free',
    layout_format: slotless ? 'first-come-first-serve' : 'pick-a-spot',
    layout: slotless ? null : { spots: [{ id: 'seat-1', name: '1', is_available: true }] },
  };
}

MarianaTek.prototype.request = async function (path, { method = 'GET', token, body } = {}) {
  assert.equal(token, 'fixture-' + this.gymId);
  if (method === 'GET' && path.endsWith('/payment_options')) {
    const eligible = !path.includes('no-credit/') && !path.includes('/free/');
    return Response.json({ user_payment_options: eligible ? [{ id: 'test-option' }] : [] });
  }
  if (method === 'GET' && path.startsWith('/classes/')) return Response.json(classDetail(path.split('/')[2], this.gymId));
  calls.push({ gymId: this.gymId, method, path, body });
  if (path === '/me/reservations' && method === 'POST') return Response.json({ id: 'fixture-reservation' }, { status: 201 });
  return Response.json({ message: 'Unexpected fixture write' }, { status: 404 });
};

(async () => {
  const uid = db.createAccount('scheduler-fixture@example.invalid', 'fixture-local-password-123');
  for (const gymId of [karve, rebel, jab]) db.upsertUserGym(uid, gymId, {
    gym_email: 'fixture@example.invalid', session_json: JSON.stringify({ accessToken: 'fixture-' + gymId }),
  });
  db.runWithGymContext(uid, rebel, () => db.setStudioPreference(uid, 'room', { preferredSlots: ['seat-1'] }));
  async function run(gymId, eventId) {
    calls.length = 0;
    const item = {
      user_id: uid, gym_id: gymId, event_id: eventId, studio_id: 'room',
      start_at: starts, release_at: released, class_name: 'Fixture', preferences: JSON.stringify({ requiredCount: 1, bookAny: true }),
    };
    await scheduler.executeAutoBookForClass(item);
    return [...calls];
  }
  const fcfs = await run(karve, 'available');
  assert.equal(fcfs.length, 1);
  assert.equal(fcfs[0].path, '/me/reservations', 'FCFS scheduler must use the adapter, not the legacy waitlist route');
  assert.equal(fcfs[0].body.reservation_type, 'standard');
  assert.equal(fcfs[0].body.spot, undefined);
  assert.equal(fcfs[0].body.payment_option.id, 'test-option');
  console.log('PASS slotless KARVE class sends one standard reservation, without spot');

  const full = await run(karve, 'full-open-waitlist');
  assert.equal(full.length, 1);
  assert.equal(full[0].path, '/me/reservations');
  assert.equal(full[0].body.reservation_type, 'waitlist');
  assert.deepEqual(await run(karve, 'full-closed-waitlist'), []);
  assert.deepEqual(await run(karve, 'no-credit'), []);
  assert.deepEqual(await run(karve, 'full-open-no-credit'), []);
  console.log('PASS full slotless class uses only an available waitlist; ineligible or closed cases do not write');

  const free = await run(jab, 'free');
  assert.equal(free.length, 1);
  assert.equal(free[0].path, '/me/reservations');
  assert.deepEqual(free[0].body, { class_session: { id: 'free' }, is_booked_for_me: true, reservation_type: 'standard' });
  console.log('PASS JAB first-come-first-served free class sends neither spot nor payment option');

  const pickSpot = await run(rebel, 'available');
  assert.equal(pickSpot.length, 1);
  assert.equal(pickSpot[0].body.spot.id, 'seat-1');
  assert.deepEqual(refreshes, [karve, jab, rebel]);
  assert.ok(notifications.some(({ title, body }) => (title + body).includes('KARVE')));
  assert.ok(notifications.some(({ title, body }) => (title + body).includes('1Rebel')));
  console.log('PASS 1Rebel selected-seat dispatch, per-gym calendar refreshes and simulated booking notifications');
})().then(() => process.exit(0)).catch(error => { console.error(error.message); process.exit(1); });
