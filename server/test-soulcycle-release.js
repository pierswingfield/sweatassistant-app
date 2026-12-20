// SoulCycle release rule: Monday 12:00 London for everything through the next Monday.
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64);
const assert = require('assert');
const { DateTime } = require('luxon');
const { getGymConfig } = require('./gyms.config');
const SoulCycleProvider = require('./providers/soulcycle');
const gym = getGymConfig('soulcycle-london');
const p = new SoulCycleProvider(gym);
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`  ok  ${name}`); };
const rel = (startLocal) => p.releaseAtFor(DateTime.fromISO(startLocal, { zone: gym.timezone }).toISO());
const at = (iso) => DateTime.fromISO(iso, { setZone: true }).setZone(gym.timezone).toFormat("ccc yyyy-LL-dd HH:mm ZZ");

ok('a Tuesday class opens the Monday of its week at 12:00', () => assert.strictEqual(at(rel('2026-12-22T06:30:00')), 'Mon 2026-12-21 12:00 +00:00'));
ok('a Sunday class opens the Monday of its week', () => assert.strictEqual(at(rel('2026-12-20T08:30:00')), 'Mon 2026-12-14 12:00 +00:00'));
ok('a Monday class opens the Monday BEFORE (7 days earlier)', () => {
  assert.strictEqual(at(rel('2026-12-21T20:30:00')), 'Mon 2026-12-14 12:00 +00:00');
  assert.strictEqual(at(rel('2026-12-21T07:00:00')), 'Mon 2026-12-14 12:00 +00:00');
  assert.strictEqual(at(rel('2026-12-28T20:30:00')), 'Mon 2026-12-21 12:00 +00:00');
});
ok('20 Dec 2026 01:51 UTC observation: through Mon 21 Dec open, Tue 22 Dec onward and Mon 28 Dec not', () => {
  const now = DateTime.fromISO('2026-12-20T01:51:00Z');
  const open = (s) => now >= DateTime.fromISO(rel(s));
  assert.ok(open('2026-12-20T08:30:00'));
  assert.ok(open('2026-12-21T20:30:00'));
  assert.ok(!open('2026-12-22T06:30:00'));
  assert.ok(!open('2026-12-28T07:00:00'));
});
ok('the flip is exactly Monday 12:00 London (and BST uses +01:00)', () => {
  assert.strictEqual(at(rel('2026-12-22T06:30:00')), 'Mon 2026-12-21 12:00 +00:00');
  assert.strictEqual(at(rel('2027-03-31T07:00:00')), 'Mon 2027-03-29 12:00 +01:00'); // Tue after the clocks go forward on 28 Mar 2027
  assert.strictEqual(at(rel('2027-03-28T09:00:00')), 'Mon 2027-03-22 12:00 +00:00');
});
ok('window arguments from other gyms are ignored; unknown start gives undefined, never "open now"', () => {
  assert.strictEqual(p.releaseAtFor(DateTime.fromISO('2026-12-22T06:30:00', { zone: gym.timezone }).toISO(), { offsetDays: 15 }), rel('2026-12-22T06:30:00'));
  assert.strictEqual(p.releaseAtFor(undefined), undefined);
  assert.strictEqual(p.releaseAtFor('not a date'), undefined);
  assert.deepStrictEqual(p.resolveBookingWindow(), { offsetDays: 7, cutoffISO: null, source: 'gym-policy' });
});
console.log(`🎉 ${n}/${n} soulcycle release checks passed.`);
