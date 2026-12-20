// SoulCycle registry entry: default-off gate, capabilities as planned, tenant facts live in config only.
process.env.NODE_ENV = 'test';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64);
process.env.DB_PATH = process.env.DB_PATH || ':memory:';
delete process.env.SOULCYCLE_ENABLED;
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { getGymConfig, listEnabledGyms, validatePresentation } = require('./gyms.config');
const { getProvider } = require('./providers');
global.fetch = async () => { throw new Error('Unexpected network'); };
const gym = getGymConfig('soulcycle-london');
let n = 0;
const ok = async (name, fn) => { await fn(); n++; console.log(`  ok  ${name}`); };

(async () => {
  await ok('off unless SOULCYCLE_ENABLED=true; the disabled guard rejects every I/O call', async () => {
    assert.strictEqual(gym.enabled, false);
    assert.ok(!listEnabledGyms().some((g) => g.id === gym.id));
    await assert.rejects(() => getProvider(gym.id).fetchTimetable({ startDate: '2030-01-15', endDate: '2030-01-15' }), (e) => e.code === 'GYM_DISABLED');
  });
  await ok('capabilities exactly as planned', () => {
    assert.deepStrictEqual(gym.capabilities, {
      atomicSwap: false, cancelRebookUpgrade: false, nativeWaitlist: true, metered: true, creditPurchase: false,
      bookmarks: false, autoUpgrade: false, attendanceTotals: true, bookingWindow: 'rolling-weekly',
      maxSpotsPerClass: 1, bookingEntitlement: false, guestBooking: false, spotMaps: true,
    });
    assert.strictEqual(gym.calendarScopedUids, true);
    assert.deepStrictEqual(gym.labels, { class: 'ride', spot: 'bike' });
    assert.strictEqual(gym.presentation.light.btn, '#0A0A0A'); // styles.css: .btn uses --gym-on text on --gym-btn, so they must contrast
    assert.notStrictEqual(gym.presentation.light.btn, gym.presentation.light.on);
    assert.notStrictEqual(gym.presentation.dark.btn, gym.presentation.dark.on);
    assert.strictEqual(gym.roomName, 'Ride');
    validatePresentation(gym.presentation, gym.id);
  });
  await ok('tenant facts are config; the adapter names no studio, gym, zone or host', () => {
    assert.deepStrictEqual(gym.allowedStudioIds, ['1103']);
    assert.strictEqual(gym.regionId, 26);
    for (const f of ['providers/soulcycle.js', 'providers/soulcycle-html.js']) {
      const src = fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/\/\/.*$/gm, '');
      assert.ok(!/1103|soulcycle-london|Europe\/London|soul-cycle\.com/.test(src), `${f} must not hardcode tenant facts`);
    }
  });
  await ok('the asset files exist and set an explicit fill', () => {
    for (const f of ['soulcycle-wordmark.svg', 'soulcycle-mark.svg']) {
      const svg = fs.readFileSync(path.join(__dirname, '..', 'client', 'public', 'gyms', f), 'utf8');
      assert.ok(/fill="#/.test(svg) && /viewBox="0 0 \d+ \d+"/.test(svg));
      // A repeated attribute makes the SVG invalid XML: browsers refuse the <img> and the chip shows a bare initial.
      for (const tag of svg.match(/<[a-zA-Z][^>]*>/g) || []) {
        const names = [...tag.matchAll(/\s([a-zA-Z:-]+)="/g)].map((m) => m[1]);
        assert.strictEqual(new Set(names).size, names.length, `${f}: repeated attribute in ${tag.slice(0, 40)}`);
      }
    }
    assert.ok(/viewBox="0 0 174 174"/.test(fs.readFileSync(path.join(__dirname, '..', 'client', 'public', 'gyms', 'soulcycle-mark.svg'), 'utf8')));
  });
  console.log(`🎉 ${n}/${n} soulcycle registry checks passed.`);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
