// SoulCycle dev mock: login routing and the full book / waitlist / cancel lifecycle through the adapter.
process.env.NODE_ENV = 'test';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64);
process.env.DB_PATH = process.env.DB_PATH || ':memory:';
process.env.SOULCYCLE_ENABLED = 'true';
const assert = require('assert');
const { Settings } = require('luxon');
const { getGymConfig, findDevMockGym, listEnabledGyms } = require('./gyms.config');
const { getProvider } = require('./providers');
const site = require('./mock-soulcycle');

const gym = getGymConfig('soulcycle-london');
Settings.now = () => Date.parse('2026-12-20T01:51:00Z');
global.fetch = async () => { throw new Error('Unexpected network: the mock must not leave the process'); };
let n = 0;
const ok = async (name, fn) => { site.site(gym, { reset: true }); await fn(); n++; console.log(`  ok  ${name}`); };

(async () => {
  const p = getProvider(gym.id);
  const { session } = await p.login({ email: gym.devMock.email, password: 'anything' });
  const range = { startDate: '2026-12-20', endDate: '2026-12-23' };

  await ok('registry: devMock resolves to this gym and the flag enables it', async () => {
    assert.strictEqual(findDevMockGym(gym.devMock.email).id, gym.id);
    assert.ok(listEnabledGyms().some((g) => g.id === gym.id));
    assert.strictEqual(p.isMockLogin(gym.devMock.email), true);
    assert.strictEqual(p.isMockUser({ email: 'x@example.com' }, session), true);
    assert.strictEqual(session.accessToken, p.mockToken);
  });
  await ok('timetable: gym-qualified events with server-stamped release; not-open and expired states', async () => {
    const ev = await p.fetchTimetable(range, session);
    assert.ok(ev.length > 10);
    assert.ok(ev.every((e) => e.gymId === gym.id && e.releaseAt && e.layoutFormat === 'pick-a-spot' && e.discipline === 'Ride' && e.durationMin === 45));
    const tue = ev.find((e) => e.startAt.startsWith('2026-12-22'));
    assert.ok(tue.raw.state.notOpenYet);
    assert.strictEqual(new Date(tue.releaseAt).toISOString(), '2026-12-21T12:00:00.000Z');
    const sunLate = ev.find((e) => e.startAt.startsWith('2026-12-20T17') || e.startAt.startsWith('2026-12-20T12'));
    assert.ok(sunLate.raw.state.open && !sunLate.raw.state.notOpenYet);
    assert.ok(ev.find((e) => e.startAt.startsWith('2026-12-20T09')).raw.state.expired === false);
  });
  await ok('bike map for an open class and an all-unavailable map for a not-open one', async () => {
    const ev = await p.fetchTimetable(range, session);
    const open = ev.find((e) => e.raw.state.open && !e.raw.state.notOpenYet && !e.raw.state.full);
    const d = await p.fetchEventDetails(open.id, session);
    assert.strictEqual(d.slots.length, 63);
    assert.strictEqual(d.event.capacity, 63);
    assert.ok(d.slots.some((s) => s.isAvailable) && d.slots.some((s) => !s.isAvailable));
    assert.ok(d.slots.every((s) => Number.isFinite(s.x) && Number.isFinite(s.y)));
    assert.deepStrictEqual(d.objects.map((o) => o.id), ['instructor']);
    assert.strictEqual(d.maxBookableSlots, 1);
    const closed = ev.find((e) => e.raw.state.notOpenYet);
    const c = await p.fetchEventDetails(closed.id, session);
    assert.strictEqual(c.slots.length, 63);
    assert.ok(c.slots.every((s) => !s.isAvailable));
    const layout = await p.fetchStudioLayout(gym.allowedStudioIds[0], session);
    assert.strictEqual(layout.slots.length, 63);
  });
  await ok('lifecycle: book -> listed with seat -> cancel restores the credit and the bike', async () => {
    const ev = await p.fetchTimetable(range, session);
    const open = ev.find((e) => e.startAt.startsWith('2026-12-21') && !e.raw.state.full);
    const before = await p.fetchEventDetails(open.id, session);
    const slot = before.slots.find((s) => s.isAvailable);
    const b = await p.bookSlot(open.id, [slot.id], session);
    assert.strictEqual(b.ok, true);
    assert.strictEqual(b.slotId, slot.id);
    assert.ok(b.bookingId);
    const list = await p.listBookings(session);
    assert.strictEqual(list.length, 1);
    assert.deepStrictEqual([list[0].bookingId, list[0].eventId, list[0].slotId, list[0].isWaitlist], [b.bookingId, open.id, slot.id, false]);
    assert.strictEqual(list[0].event.gymId, gym.id);
    assert.strictEqual((await p.getCredits(session))[0].count, 5);
    const after = await p.fetchEventDetails(open.id, session);
    assert.strictEqual(after.event.isUserBooked, true);
    assert.strictEqual(after.event.availableCount, before.event.availableCount - 1);
    assert.strictEqual((await p.bookSlot(open.id, [after.slots.find((s) => s.isAvailable).id], session)).ok, false, 'a second bike in the same class is refused');
    assert.strictEqual(await p.cancelBooking(b.bookingId, session), true);
    assert.strictEqual((await p.listBookings(session)).length, 0);
    assert.strictEqual((await p.getCredits(session))[0].count, 6);
    assert.strictEqual((await p.fetchEventDetails(open.id, session)).event.availableCount, before.event.availableCount);
  });
  await ok('waitlist: join only when full, listed without a bike, leave returns the credit', async () => {
    const ev = await p.fetchTimetable(range, session);
    const full = ev.find((e) => e.raw.state.full && e.raw.state.open && !e.raw.state.notOpenYet);
    const notFull = ev.find((e) => !e.raw.state.full && e.raw.state.open && !e.raw.state.notOpenYet);
    assert.ok(full.isFull && full.waitlistAvailable);
    assert.strictEqual(await p.joinWaitlist(notFull.id, session, { requireEligibleFullClass: true }), false);
    assert.strictEqual(await p.joinWaitlist(full.id, session), true);
    const wl = await p.listWaitlists(session);
    assert.deepStrictEqual([wl.length, wl[0].eventId, wl[0].isWaitlist, wl[0].slotId], [1, full.id, true, undefined]);
    assert.strictEqual((await p.listBookings(session)).length, 0);
    assert.strictEqual(await p.leaveWaitlist(full.id, session), true);
    assert.strictEqual((await p.listWaitlists(session)).length, 0);
    assert.strictEqual((await p.getCredits(session))[0].count, 6);
    assert.strictEqual(await p.leaveWaitlist(full.id, session), false);
  });
  await ok('history, milestones, profile, instructor photo and unsupported swap', async () => {
    const h = await p.listBookingHistory(session);
    assert.strictEqual(h.length, 2);
    assert.ok(h.every((x) => x.status === 'unconfirmed' && x.studioId === gym.allowedStudioIds[0]));
    assert.deepStrictEqual(await p.getMilestones(session), { attendedTotal: 2, milestones: [] });
    assert.strictEqual((await p.getProfile(session)).raw.regionOk, true);
    const ev = await p.fetchTimetable(range, session);
    const photo = await p.findInstructorPhoto(ev[0].instructors[0].id.replace(/^.*\//, ''));
    assert.ok(photo === null || /^https:\/\//.test(photo.imageUrl));
    const swap = await p.swapSpots('1', 'a', 'b', session);
    assert.strictEqual(swap.ok, false);
    assert.strictEqual(p.capabilities.atomicSwap, false);
  });
  await ok('request() shim serves the scheduler waitlist path and refuses anything else', async () => {
    const ev = await p.fetchTimetable(range, session);
    const full = ev.find((e) => e.raw.state.full && e.raw.state.open && !e.raw.state.notOpenYet);
    const res = await p.request(`/waitlists/${full.id}`, { token: p.mockToken, method: 'PUT' });
    assert.strictEqual(res.ok, true);
    assert.strictEqual((await p.request('/profile', { token: p.mockToken })).status, 404);
  });
  await ok('mock state is per gym id (provider ids collide across gyms)', async () => {
    const other = { ...gym, id: 'another-gym' };
    site.site(other).credits = 1;
    assert.strictEqual(site.site(gym).credits, 6);
  });
  console.log(`🎉 ${n}/${n} soulcycle mock checks passed.`);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
