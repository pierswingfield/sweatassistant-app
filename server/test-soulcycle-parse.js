// SoulCycle HTML parsing from the sanitised live fixtures (server/fixtures/soulcycle/).
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'a'.repeat(64);
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const h = require('./providers/soulcycle-html');
const FIX = path.join(__dirname, 'fixtures', 'soulcycle');
const txt = (f) => fs.readFileSync(path.join(FIX, f), 'utf8');
const json = (f) => JSON.parse(txt(f));
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log(`  ok  ${name}`); };

ok('live week with an empty day: the no-sessions placeholder is skipped, not a parse error', () => {
  const html = txt('timetable-week-empty-day.live.html.txt');
  assert.ok(/class="session no-sessions"/.test(html), 'fixture still contains the placeholder');
  const { sessions, weekStart } = h.parseTimetable(html);
  assert.strictEqual(weekStart, 'Dec 21, 2026');
  assert.strictEqual(sessions.length, 9);
  assert.ok(sessions.every((s) => s.id && s.classTime && s.name && s.instructorId));
});

ok('timetable snippet: four state blocks parse to flags, ids and naive times', () => {
  const { sessions, weekStart } = h.parseTimetable(txt('timetable-week.snippet.html.txt'));
  assert.strictEqual(weekStart, 'Dec 14, 2026');
  assert.strictEqual(sessions.length, 4);
  const [expired, fullExpired, open, supersoul] = sessions;
  assert.deepStrictEqual([expired.id, expired.classTime, expired.name, expired.instructorId, expired.instructorName, expired.studioName],
    ['2440602', '2026-12-14 07:00:00', 'SoulCycle', '10548', 'Liv D.', 'Soho London']);
  assert.ok(expired.state.expired && !expired.state.open);
  assert.ok(fullExpired.state.full && fullExpired.state.expired);
  assert.strictEqual(fullExpired.name, 'HOT GIRL HOLIDAY');
  assert.ok(open.state.open && !open.state.notOpenYet && !open.state.full);
  assert.ok(supersoul.state.notOpenYet && supersoul.state.open);
});
ok('timetable: an unrecognised page is an error, an empty known week is not', () => {
  assert.throws(() => h.parseTimetable('<html><body>maintenance</body></html>'), (e) => e.code === 'PROVIDER_PARSE_ERROR');
  assert.deepStrictEqual(h.parseTimetable('<span class="week-info" data-week-start="Dec 14, 2026"></span>').sessions, []);
  assert.throws(() => h.parseTimetable('<span class="week-info"></span><div class="session open"></div>'), /no class id or time/);
});
ok('select-bike snippet: container attributes and seats', () => {
  const m = h.parseSeatMap(txt('select-bike-page.snippet.html.txt'));
  assert.deepStrictEqual([m.container.studioId, m.container.classId, m.container.classTime, m.container.hasMadeReservation], ['1103', '2440724', '2026-12-21 20:30:00', false]);
  assert.deepStrictEqual(m.seats.map((s) => [s.id, s.number, s.x, s.y]), [['309861', '1', 16, 4], ['309877', '32', 16, 5]]);
  assert.throws(() => h.parseSeatMap('<div>nope</div>'), (e) => e.code === 'PROVIDER_PARSE_ERROR');
});
ok('login form csrf, nonce pool and __APP_STATE__', () => {
  assert.strictEqual(h.parseCsrfToken(txt('login-page.form-snippet.html.txt')), '<NONCE64>');
  assert.throws(() => h.parseCsrfToken('<form></form>'));
  const pool = Array.from({ length: 10 }, (_, i) => String(i).repeat(64).slice(0, 64));
  const state = json('app-state.profile-page.json');
  const page = `<script>window.soulcycle = { noncePool : [${pool.map((x) => `"${x}"`).join(', ')}] };</script><script>window.__APP_STATE__ = Object.assign({}, JSON.parse(decodeURIComponent('${encodeURIComponent(JSON.stringify(state))}')));</script>`;
  assert.deepStrictEqual(h.parseNoncePool(page), pool);
  const s = h.parseAppState(page);
  assert.strictEqual(s.rider.region, 26);
  assert.strictEqual(s.rider_series.usable_credits, 0);
  assert.strictEqual(h.parseAppState('<html></html>'), null);
});
ok('empty reserved and history fragments are empty lists; unknown markup throws', () => {
  assert.deepStrictEqual(h.parseReservedClasses(txt('reserved-classes.empty.fragment.html.txt')), []);
  assert.deepStrictEqual(h.parseHistoryClasses(txt('history-classes.empty.fragment.html.txt')), []);
  assert.throws(() => h.parseReservedClasses('<div id="reserved_classes-tabpanel">redesigned</div>'), (e) => e.code === 'PROVIDER_PARSE_ERROR');
});
ok('SYNTHETIC populated row (attributes from the site JS): reserved vs waitlist', () => {
  const page = `<div class="profile-class-container" data-reservation-id="7"><button class="profile-button--unreserve" data-class-id="55" data-seat-id="309861" data-class-time="2026-12-21 20:30:00" data-studio-name="Soho London" data-instructor-id="10592"></button></div>
    <div class="profile-class-container" data-reservation-id="8"><button class="profile-button--unreserve" data-class-id="56" data-class-time="2026-12-22 07:00:00"></button></div>`;
  const [a, b] = h.parseReservedClasses(page);
  assert.deepStrictEqual([a.reservationId, a.classId, a.seatId, a.isWaitlist], ['7', '55', '309861', false]);
  assert.deepStrictEqual([b.reservationId, b.seatId, b.isWaitlist], ['8', null, true]);
  assert.throws(() => h.parseReservedClasses('<div class="profile-class-container" data-reservation-id="9"></div>'), /missing its id/);
});
ok('profile header attended count: null (unknown) when absent, never 0', () => {
  assert.strictEqual(h.parseProfileHeader('<span class="profile__header__classes">12</span>').attendedTotal, 12);
  assert.strictEqual(h.parseProfileHeader('<span class="profile__header__classes">0</span>').attendedTotal, 0);
  assert.strictEqual(h.parseProfileHeader('<p>none</p>').attendedTotal, null);
});
ok('instructor roster from __NEXT_DATA__', () => {
  const list = json('instructors-london.json').instructors.map((i) => ({ instructor_id: i.id, nickname: i.nickname, key_image_url: i.key_image_url, profile_image_url: i.profile_image_url }));
  const page = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { instructorList: list } } })}</script>`;
  const r = h.parseInstructors(page);
  assert.strictEqual(r.length, 9);
  assert.ok(r.every((i) => /^https:\/\//.test(i.imageUrl)));
  assert.deepStrictEqual(h.parseInstructors('<p>x</p>'), []);
});
console.log(`🎉 ${n}/${n} soulcycle parse checks passed.`);
