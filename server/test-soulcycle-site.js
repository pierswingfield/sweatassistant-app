// SoulCycle adapter REAL code path (cookies, single-use login CSRF, sid renewal, nonces, region guard,
// error-code mapping) driven against the in-process site simulator (mock-soulcycle.js) via a fake fetch.
process.env.NODE_ENV = 'test';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64);
process.env.DB_PATH = process.env.DB_PATH || ':memory:';
const assert = require('assert');
const { DateTime, Settings } = require('luxon');
const { getGymConfig } = require('./gyms.config');
const SoulCycleProvider = require('./providers/soulcycle');
const site = require('./mock-soulcycle');

const gym = getGymConfig('soulcycle-london');
const EMAIL = gym.devMock.email;
Settings.now = () => Date.parse('2026-12-20T01:51:00Z'); // the 20 Dec 2026 observation instant
// A copy whose mock identity differs so login() takes the REAL path through fetch.
const adapter = new SoulCycleProvider({ ...gym, devMock: { email: 'nobody@example.invalid' } });
const calls = [];
global.fetch = async (url, opts = {}) => {
  const u = new URL(url);
  assert.strictEqual(u.origin, gym.baseUrl, 'only the configured tenant host is contacted');
  calls.push({ method: opts.method || 'GET', path: u.pathname + u.search, headers: opts.headers || {}, body: opts.body });
  return site.handle({ method: opts.method || 'GET', path: u.pathname + u.search, headers: opts.headers || {}, body: opts.body }, gym);
};
const st = () => site.site(gym);
let n = 0;
const ok = async (name, fn) => { site.site(gym, { reset: true }); calls.length = 0; await fn(); n++; console.log(`  ok  ${name}`); };
const login = () => adapter.login({ email: EMAIL, password: 'pw' });
const firstOpen = async (session, pred = () => true) => {
  const ev = await adapter.fetchTimetable({ startDate: '2026-12-20', endDate: '2026-12-21' }, session);
  return ev.find((e) => e.raw.state.open && !e.raw.state.notOpenYet && !e.raw.state.expired && !e.raw.state.full && pred(e));
};

(async () => {
  await ok('login: GET /signin/ then POST /login/ with the single-use token; session = durable sid', async () => {
    const { session, profile } = await login();
    assert.deepStrictEqual(calls.slice(0, 2).map((c) => `${c.method} ${c.path}`), ['GET /signin/', 'POST /login/']);
    assert.ok(/^mocksid-/.test(session.accessToken));
    assert.ok(Date.parse(session.expiresAt) > Date.now() + 29 * 864e5);
    assert.strictEqual(profile.raw.regionOk, true);
    assert.ok(!('email' in profile.raw.rider), 'no personal contact data in the stored profile');
  });
  await ok('login failure maps to a credential rejection (401) and needs a fresh token each attempt', async () => {
    await assert.rejects(() => adapter.login({ email: EMAIL, password: 'wrong-password' }), (e) => e.status === 401 && e.code === 'GYM_CREDENTIAL_REJECTED' && /SoulCycle rejected your login/.test(e.message));
    const again = await login(); // a new GET /signin/ supplies a new token
    assert.ok(again.session.accessToken);
    assert.strictEqual(calls.filter((c) => c.path === '/signin/').length, 3 - 1);
  });
  await ok('renewal: refreshSession replays sid alone; revoked sid falls back to re-login; no credentials => 401', async () => {
    const { session } = await login();
    calls.length = 0;
    assert.strictEqual(await adapter.refreshSession(session), session);
    assert.ok(calls.every((c) => c.headers.cookie === `sid=${session.accessToken}`), 'only sid is replayed');
    st().sids.delete(session.accessToken);
    assert.strictEqual(await adapter.validateSession(session), false);
    await assert.rejects(() => adapter.refreshSession(session), (e) => e.status === 401);
    const renewed = await adapter.refreshSession(session, { email: EMAIL, password: 'pw' });
    assert.notStrictEqual(renewed.accessToken, session.accessToken);
    assert.strictEqual(await adapter.validateSession(renewed), true);
  });
  await ok('an expired session on a write maps to 401 so callers re-login; /logout/ is never called', async () => {
    const { session } = await login();
    const ev = await firstOpen(session);
    st().sids.delete(session.accessToken);
    await assert.rejects(() => adapter.listBookings(session), (e) => e.status === 401);
    const r = await adapter.bookSlot(ev.id, ['309861'], session).catch((e) => e);
    assert.strictEqual(r.status, 401);
    assert.ok(!calls.some((c) => /logout|missed-class/.test(c.path)));
  });
  await ok('timetable is fetched WITHOUT cookies, only for the configured studio', async () => {
    const { session } = await login();
    calls.length = 0;
    const ev = await adapter.fetchTimetable({ startDate: '2026-12-20', endDate: '2026-12-29' }, session);
    const pages = calls.filter((c) => c.path.startsWith('/find-a-class/studio/'));
    assert.ok(pages.length >= 2);
    assert.ok(pages.every((c) => !c.headers.cookie), 'no cookie on a timetable page');
    assert.ok(pages.every((c) => c.path.startsWith(`/find-a-class/studio/${gym.allowedStudioIds[0]}/`)));
    assert.ok(ev.every((e) => e.studioId === gym.allowedStudioIds[0] && e.gymId === gym.id));
    assert.strictEqual(new Set(ev.map((e) => e.id)).size, ev.length, 'overlapping Monday columns are de-duplicated');
    assert.ok(ev.every((e) => e.startAt >= '2026-12-20' && e.startAt < '2026-12-30'));
  });
  await ok('region guard: other studio ids are refused, never requested; the account region is untouched', async () => {
    const { session } = await login();
    calls.length = 0;
    assert.throws(() => adapter.assertStudioAllowed('30'), (e) => e.code === 'OUT_OF_SCOPE');
    await assert.rejects(() => adapter.fetchStudioLayout('30', session), (e) => e.code === 'OUT_OF_SCOPE');
    assert.deepStrictEqual(await adapter.fetchTimetable({ startDate: '2026-12-20', endDate: '2026-12-21', locationId: '30' }, session), []);
    await assert.rejects(() => adapter.publicRequest('/find-a-class/studio/30/'), (e) => e.code === 'OUT_OF_SCOPE');
    assert.strictEqual(calls.length, 0);
    assert.strictEqual(st().regionChanged, false);
    assert.strictEqual(adapter.isPublicRead('GET', '/find-a-class/studio/1103/'), true);
    assert.strictEqual(adapter.isPublicRead('GET', '/find-a-class/studio/30/'), false);
  });
  await ok('region guard: a member in another region logs in with a warning and every write fails closed', async () => {
    const { session } = await login();
    const ev = await firstOpen(session);
    st().region = 2;
    const profile = await adapter.getProfile(session);
    assert.strictEqual(profile.raw.regionOk, false);
    assert.ok(/switch region/i.test(profile.raw.warning));
    const book = await adapter.bookSlot(ev.id, ['309861'], session);
    assert.strictEqual(book.ok, false);
    assert.strictEqual(book.code, 'REGION_MISMATCH');
    await assert.rejects(() => adapter.joinWaitlist(ev.id, session), (e) => e.code === 'REGION_MISMATCH');
    await assert.rejects(() => adapter.cancelBooking('1', session), (e) => e.code === 'REGION_MISMATCH');
    assert.ok(!calls.some((c) => c.method === 'POST' && c.path !== '/login/'), 'no write was sent');
  });
  await ok('write error codes map to readable errors and normalized codes', async () => {
    const { session } = await login();
    const ev = await firstOpen(session);
    const details = await adapter.fetchEventDetails(ev.id, session);
    const free = details.slots.filter((s) => s.isAvailable);
    const takenSlot = details.slots.find((s) => !s.isAvailable);
    let r = await adapter.bookSlot(ev.id, [takenSlot.id], session);
    assert.deepStrictEqual([r.ok, r.code], [false, 'SPOT_UNAVAILABLE']);
    assert.ok(/bike/.test(r.error));
    st().credits = 0;
    r = await adapter.bookSlot(ev.id, [free[0].id], session);
    assert.deepStrictEqual([r.ok, r.code], [false, 'NOT_ELIGIBLE']);
    assert.ok(/credits/i.test(r.error));
    st().credits = 3; st().emergencyContactSet = false;
    r = await adapter.bookSlot(ev.id, [free[0].id], session);
    assert.deepStrictEqual([r.ok, r.code], [false, 'NOT_ELIGIBLE']);
    assert.ok(/emergency contact/i.test(r.error));
    r = await adapter.bookSlot(ev.id, [], session);
    assert.strictEqual(r.code, 'SPOT_REQUIRED');
    assert.deepStrictEqual(Object.keys(adapter._bookingFailure({ code: 'insertfailure' }, { status: 200 })).includes('error'), true);
    assert.strictEqual(adapter._bookingFailure({ code: 'insufficientseriesnewrider' }, { status: 200 }).code, 'NOT_ELIGIBLE');
    assert.strictEqual(adapter._bookingFailure({ code: 'noseat' }, { status: 200 }).code, 'SPOT_UNAVAILABLE');
  });
  await ok('every write uses one fresh nonce; a stale-nonce 403 is retried once with a new pool', async () => {
    const { session } = await login();
    const ev = await firstOpen(session);
    const slot = (await adapter.fetchEventDetails(ev.id, session)).slots.find((s) => s.isAvailable);
    calls.length = 0;
    // Spend the whole nonce pool between the read and the write so the first POST is stale.
    const real = adapter._preflight.bind(adapter);
    let first = true;
    adapter._preflight = async (s) => { const pre = await real(s); if (first) { first = false; st().nonces.clear(); } return pre; };
    const r = await adapter.bookSlot(ev.id, [slot.id], session);
    adapter._preflight = real;
    assert.strictEqual(r.ok, true);
    const posts = calls.filter((c) => c.method === 'POST');
    assert.strictEqual(posts.length, 2);
    assert.notStrictEqual(new URLSearchParams(posts[0].body).get('csrf_token'), new URLSearchParams(posts[1].body).get('csrf_token'));
    assert.strictEqual(st().credits, 5);
  });
  await ok('cancel penalty: none before 17:00 the day before, credit after, unknown when the row is unknown', async () => {
    const { session } = await login();
    const ev = await firstOpen(session, (e) => e.startAt.startsWith('2026-12-21'));
    const slot = (await adapter.fetchEventDetails(ev.id, session)).slots.find((s) => s.isAvailable);
    const b = await adapter.bookSlot(ev.id, [slot.id], session);
    assert.ok(b.ok && b.bookingId);
    let pen = await adapter.getCancelPenalty(b.bookingId, session);
    assert.deepStrictEqual([pen.penalty, pen.isPenalty], ['none', false]);
    assert.strictEqual(require('./cancel-rebook-policy').penaltyIsNone(pen), true, 'Auto-Upgrade may cancel & rebook');
    assert.ok(/Sun 20 Dec, 5:00 PM/.test(pen.deadline));
    Settings.now = () => Date.parse('2026-12-20T17:00:00Z');
    pen = await adapter.getCancelPenalty(b.bookingId, session);
    assert.deepStrictEqual([pen.penalty, pen.isPenalty], ['credit', true]);
    assert.strictEqual(require('./cancel-rebook-policy').penaltyIsNone(pen), false, 'Auto-Upgrade must not cancel');
    await assert.rejects(() => adapter.cancelBooking(b.bookingId, session), (e) => e.code === 'CANCEL_WINDOW_CLOSED');
    assert.strictEqual(st().reservations.size, 1, 'a late cancel is never sent');
    assert.ok(!calls.some((c) => c.path === '/profile/missed-class/'));
    Settings.now = () => Date.parse('2026-12-20T01:51:00Z');
    assert.strictEqual((await adapter.getCancelPenalty('does-not-exist', session)).penalty, 'unknown');
    assert.strictEqual(await adapter.cancelBooking('does-not-exist', session), false);
  });
  await ok('credits: unloaded balance is an error (unknown), not 0; positive balance is a credit entry', async () => {
    const { session } = await login();
    assert.deepStrictEqual((await adapter.getCredits(session)).map((c) => c.count), [6]);
    assert.deepStrictEqual(await adapter.getEligibility(session), { canBook: true });
    st().credits = 0;
    assert.deepStrictEqual(await adapter.getCredits(session), []);
    assert.deepStrictEqual(await adapter.getEligibility(session), { canBook: false, reason: 'No credits' });
    const real = adapter._account.bind(adapter);
    adapter._account = async () => ({ series: null, text: '', rider: {}, state: {}, nonces: [] });
    await assert.rejects(() => adapter.getCredits(session), (e) => e.code === 'PROVIDER_PARSE_ERROR');
    assert.deepStrictEqual(await adapter.getEligibility(session), { canBook: true });
    adapter._account = real;
  });
  console.log(`🎉 ${n}/${n} soulcycle site checks passed.`);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
