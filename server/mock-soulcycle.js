// Stateful in-process SoulCycle SITE SIMULATOR (dev mock + test double).
//
// It speaks the real wire format (HTML pages, form posts, JSON writes, cookies, single-use login CSRF,
// one-shot write nonces) so the adapter's real code path is what runs against it: the adapter's mock mode
// simply swaps `fetch` for `handle()`. Shapes are copied from server/fixtures/soulcycle/* (invariant 5).
//
// SYNTHETIC (never captured live, per Documentation/Services/soulcycle.md s7-s8; keep labelled):
//   - the successful reserve-bike / join-waitlist / unreserve-class bodies
//   - the populated reserved-classes / history row DOM (`syntheticRow`)
//   - the response to a not-open reserve and a non-full waitlist join (a stale nonce IS live-observed: 403)
// Everything else reuses fixture shapes. Tenant ids come from the gym config passed in, never literals.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DateTime } = require('luxon');

const FIX = path.join(__dirname, 'fixtures', 'soulcycle');
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(FIX, f), 'utf8'));
const LAYOUT = readJson('select-bike-layout.json');
const INSTRUCTORS = readJson('instructors-london.json').instructors;
const APP_STATE = readJson('app-state.profile-page.json');
const EPOCH = DateTime.fromISO('2026-01-01', { zone: 'utc' });
const ID_BASE = 2500000;

const WEEKDAY = [['07:00', 'SoulCycle'], ['08:30', 'SoulCycle'], ['12:15', 'SoulCycle'], ['17:30', 'HOT GIRL HOLIDAY'], ['18:30', 'SoulCycle'], ['19:30', 'SoulCycle']];
const WEEKEND = [['09:00', 'SoulCycle'], ['10:30', 'SoulCycle'], ['12:00', 'SoulCycle']];

const states = new Map();
const hex = (n = 32) => crypto.randomBytes(n).toString('hex');

function fresh(gym) {
  const past = (d, i) => { const c = classesOn(DateTime.now().setZone(zoneOf(gym)).minus({ days: d }))[i]; return { id: String(8000 + d), classId: String(c.id), seatId: String(LAYOUT.seats[i].id), seatNumber: LAYOUT.seats[i].number }; };
  return {
    credits: 6, emergencyContactSet: true, region: gym.regionId, now: null, forceFull: new Set(),
    reservations: new Map(), waitlist: new Map(), history: [past(3, 1), past(10, 2)], // SYNTHETIC history rows
    nextId: 9000,
    csrf: new Set(), nonces: new Set(), sids: new Set(), log: [], regionChanged: false, loggedOut: false,
  };
}
function stateFor(gym) {
  if (!states.has(gym.id)) states.set(gym.id, fresh(gym));
  return states.get(gym.id);
}
/** Test/dev hook: state of the simulated site (mutable), or reset it. */
function site(gym, { reset = false } = {}) {
  if (reset) states.set(gym.id, fresh(gym));
  return stateFor(gym);
}

const zoneOf = (gym) => gym.timezone;
const nowOf = (st, gym) => (st.now ? DateTime.fromISO(st.now, { zone: zoneOf(gym) }) : DateTime.now().setZone(zoneOf(gym)));

// --- schedule -----------------------------------------------------------------
function classesOn(day) {
  const n = Math.floor(day.startOf('day').setZone('utc', { keepLocalTime: true }).diff(EPOCH, 'days').days);
  const slots = day.weekday >= 6 ? WEEKEND : WEEKDAY;
  return slots.map(([hm, type], i) => {
    const [h, m] = hm.split(':').map(Number);
    const id = ID_BASE + n * 10 + i;
    const name = day.weekday === 1 && i === 4 ? 'TAYLOR SWIFT(MAS) MONDAY' : type;
    return { id, start: day.set({ hour: h, minute: m, second: 0, millisecond: 0 }), name, instructor: INSTRUCTORS[(n + i) % INSTRUCTORS.length] };
  });
}
function findClass(id, gym) {
  const num = Number(id) - ID_BASE;
  if (!Number.isInteger(num) || num < 0) return null;
  const day = DateTime.fromObject({ year: 2026, month: 1, day: 1 }, { zone: zoneOf(gym) }).plus({ days: Math.floor(num / 10) });
  return classesOn(day).find((c) => c.id === Number(id)) || null;
}
// Written independently of providers/booking-window.js: Monday-noon release for the booking week.
function releaseOf(start) {
  const d = start.startOf('day');
  let monday = d.minus({ days: d.weekday - 1 });
  if (d.weekday === 1) monday = monday.minus({ weeks: 1 });
  return monday.set({ hour: 12, minute: 0 });
}
const isFull = (c, st) => st.forceFull.has(String(c.id)) || c.id % 13 === 0;
const stateOf = (c, st, gym) => {
  const now = nowOf(st, gym);
  return { expired: c.start <= now, notOpenYet: now < releaseOf(c.start), full: isFull(c, st) };
};
const takenSeats = (c, st) => {
  const taken = new Set();
  for (const s of LAYOUT.seats) if (isFull(c, st) || (s.id + c.id) % 3 === 0) taken.add(String(s.id));
  for (const r of st.reservations.values()) if (r.classId === String(c.id)) taken.add(String(r.seatId));
  return taken;
};
const mineSeats = (c, st) => new Set([...st.reservations.values()].filter((r) => r.classId === String(c.id)).map((r) => String(r.seatId)));

// --- HTML ---------------------------------------------------------------------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const fmtTime = (d) => d.toFormat('h:mma');
const naive = (d) => d.toFormat('yyyy-MM-dd HH:mm:ss');

function sessionBlock(c, st, gym, studioId, studioName) {
  const s = stateOf(c, st, gym);
  const cls = ['session', s.full ? 'full' : '', s.expired ? 'expired' : '', !s.expired && s.notOpenYet ? 'supersoul' : '', !s.expired ? 'open' : ''].filter(Boolean).join(' ');
  const t = naive(c.start);
  const ins = c.instructor;
  return `<div class="${cls}" data-class-id="${c.id}"
 aria-label="${esc(c.start.toFormat('cccc d, h:mma'))} ${esc(c.name)} class with ${esc(ins.nickname)}"
 aria-disabled="${s.expired}" tabindex="0">
 <img alt="Toggle bookmark - Not bookmarked" class="bookmark" data-class-time="${t}" data-class-type="${esc(c.name)}" data-instructor-id="${ins.id}" data-instructor-nickname="${esc(ins.nickname)}" data-studio-name="${esc(studioName)}" />
 <span class="time">
 ${fmtTime(c.start)} </span>
 <span class="class-type">${esc(c.name)}</span>
 <span class="session-heading-2 "><a href="${esc(ins.link)}" class="instructor-info">
 ${esc(ins.nickname)}
 </a></span>
 <a href="/find-a-class/select-bike/${c.id}/?new=1" class="open-modal reserve yellow-button" data-class-id="${c.id}" data-instructor="${esc(ins.nickname)}" data-instructor-id="${ins.id}" data-studio="${esc(studioName)}" data-class-type="${esc(c.name)}" data-class-time="${t}">Reserve</a>
 <a href="#" data-class-time="${t}" class="waitlist">Waitlist</a>
 <a href="#" class="open-modal supersoul">Not Open Yet</a>
 <div class="reserved-text">reserved</div>
 <div class="waitlisted-text">waitlisted</div>
 </div>`;
}

function weekPage(monday, st, gym, studioId) {
  const studioName = (gym.mockStudioName) || 'Soho London';
  const cols = [];
  for (let i = 0; i < 8; i++) {
    const day = monday.plus({ days: i });
    cols.push(`<div data-date="${day.toFormat('dd')}" class="column-day">${classesOn(day).map((c) => sessionBlock(c, st, gym, studioId, studioName)).join('\n')}</div>`);
  }
  const end = monday.plus({ days: 7 });
  return `<!doctype html><html><body><span class="week-info" data-week-start="${monday.toFormat('LLL d, yyyy')}" data-week-end="${end.toFormat('LLL d, yyyy')}">Week</span>${cols.join('\n')}</body></html>`;
}

function newNonces(st, n = 10) {
  const out = [];
  for (let i = 0; i < n; i++) { const v = hex(32); st.nonces.add(v); out.push(v); }
  return out;
}

function syntheticRow(r, c, gym, waitlist) {
  const attrs = `data-class-id="${r.classId}" ${waitlist ? '' : `data-seat-id="${r.seatId}" data-seat-number="${r.seatNumber}"`} data-class-time="${naive(c.start)}" data-studio-name="Soho London" data-instructor-id="${c.instructor.id}" data-instructor-nickname="${esc(c.instructor.nickname)}" data-class-type="${esc(c.name)}"`;
  return `<div class="profile-class-container${waitlist ? ' profile-class-container--waitlist' : ''}" data-reservation-id="${r.id}">
 <span class="profile-class__type">${esc(c.name)}</span>
 <button class="profile-button--unreserve" ${attrs}>Cancel</button>
</div>`;
}

function reservedFragment(st, gym) {
  const rows = [];
  for (const r of st.reservations.values()) rows.push(syntheticRow(r, findClass(r.classId, gym), gym, false));
  for (const r of st.waitlist.values()) rows.push(syntheticRow(r, findClass(r.classId, gym), gym, true));
  const body = rows.length ? rows.join('\n') : '<div class="profile-no-classes profile-no-classes--active"><h4 class="profile-no-classes__message">No reservations.</h4></div>';
  return `<div id="reserved_classes-tabpanel" class="profile-content-container profile-content-container--upcoming" role="tabpanel">\n${body}\n</div>`;
}

function historyFragment(st, gym, page) {
  const rows = page === 1 ? st.history.map((h) => syntheticRow(h, findClass(h.classId, gym), gym, false)) : [];
  const body = rows.length ? rows.join('\n') : '<div class="profile-no-classes profile-no-classes--active"><h4 class="profile-no-classes__message">No classes taken.</h4></div>';
  return `<div id="classes-tabpanel" class="profile-content-container profile-content-container--history" role="tabpanel">\n${body}\n</div>`;
}

function appState(st, gym) {
  const rider = { ...APP_STATE.rider, id: '1', first_name: 'Dev', last_name: 'Rider', email: '<mock>', phone_number: null, region: st.region, region_title: String(st.region) === String(gym.regionId) ? 'London' : 'Other',
    emergency_contact_name: st.emergencyContactSet ? 'Mock Contact' : null, emergency_contact_phone: st.emergencyContactSet ? '00000' : null };
  const series = { ...APP_STATE.rider_series, total_credits: st.credits, usable_credits: st.credits, base_credits: st.credits };
  return { rider, rider_series: series, studios_by_country_and_region: APP_STATE.studios_by_country_and_region };
}

function accountPage(st, gym) {
  const pool = newNonces(st);
  const json = encodeURIComponent(JSON.stringify(appState(st, gym)));
  return `<!doctype html><html><head><script>
window.soulcycle = { rider : {"id":1}, noncePool : [${pool.map((n) => `"${n}"`).join(', ')}], countryCode : "GB" };
</script><script>window.__APP_STATE__ = Object.assign({}, JSON.parse(decodeURIComponent('${json}')));</script></head><body>
<div class="profile__header__rider-info">Has taken <span class="profile__header__classes">${st.history.length}</span> classes since <span class="profile__header__joined">2026</span>.</div>
${reservedFragment(st, gym)}
</body></html>`;
}

function seatPage(c, st, gym, studioId) {
  const taken = takenSeats(c, st);
  const seats = LAYOUT.seats.map((s) => `<div class="seat open " aria-disabled="false" data-id="${s.id}" data-value="${s.number}" data-x="${s.x}" data-y="${s.y}" role="button" tabindex="0"><span class="seat_number">${s.number}</span></div>`).join('\n');
  const cell = LAYOUT.instructor_cell;
  const mine = st.reservations.size && [...st.reservations.values()].some((r) => r.classId === String(c.id));
  void taken;
  const pool = newNonces(st);
  return `<!doctype html><html><head><script>window.soulcycle = { noncePool : [${pool.map((n) => `"${n}"`).join(', ')}] };</script></head><body>
<div id="crosshairs" class="select-bike-container" data-studio-id="${studioId}" data-class-id="${c.id}" data-capacity="73" data-instructor-nickname="${esc(c.instructor.nickname)}" data-instructor-id="${c.instructor.id}" data-studio-name="Soho London" data-class-type="${esc(c.name)}" data-class-time="${naive(c.start)}" data-has-made-reservation="${mine ? 'true' : 'false'}">
<div class="seats cols-16 rows-6" data-cols="16" data-rows="6">
<div class="instructor seat" data-x="${cell.x}" data-y="${cell.y}"><img src="${cell.img_url}" /></div>
${seats}
</div></div></body></html>`;
}

// --- HTTP plumbing ------------------------------------------------------------
function respond(status, body, { cookies = [], headers = {}, json = false } = {}) {
  const h = new Headers({ 'content-type': json ? 'application/json' : 'text/html; charset=utf-8', ...headers });
  for (const c of cookies) h.append('set-cookie', c);
  return new Response(status === 204 || (status >= 300 && status < 400) ? null : body, { status, headers: h });
}
const redirect = (to) => respond(302, null, { headers: { location: to } });
const jsonRes = (data, status = 200, extra = {}) => respond(status, JSON.stringify(data), { json: true, ...extra });
const parseCookies = (h) => Object.fromEntries(String(h || '').split(/;\s*/).filter(Boolean).map((p) => { const i = p.indexOf('='); return [p.slice(0, i), p.slice(i + 1)]; }));

function handle({ method, path: rawPath, headers = {}, body }, gym) {
  const st = stateFor(gym);
  const { MOCK_TOKEN } = require('./providers/soulcycle');
  const url = new URL(rawPath, 'http://mock.local');
  const p = url.pathname;
  const cookies = parseCookies(headers.cookie || headers.Cookie);
  const sid = cookies.sid;
  const authed = !!sid && (sid === MOCK_TOKEN || st.sids.has(sid));
  const xhr = String(headers['x-requested-with'] || '').toLowerCase() === 'xmlhttprequest';
  st.log.push({ method, path: rawPath, authed, cookies: Object.keys(cookies) });
  const form = body ? Object.fromEntries(new URLSearchParams(String(body))) : {};
  const studioId = String((gym.allowedStudioIds || [])[0]);
  const notLoggedIn = () => jsonRes({ success: false, message: 'You must be logged in to view this page or perform this action.' });
  const reply = (data, extra = {}) => {
    const next = newNonces(st, 1);
    return jsonRes(data, 200, { headers: { 'x-directus-new-request-nonces': next[0] }, ...extra });
  };
  const useNonce = () => { const n = form.csrf_token; if (n && st.nonces.has(n)) { st.nonces.delete(n); return true; } return false; };
  // Observed live 2026-12-20 (emergency-contact-success.json): a stale nonce answers 403 with this body.
  const staleNonce = () => jsonRes({ message: 'Your session expired. Please reload the page and try again.' }, 403, { headers: { 'x-directus-new-request-nonces': newNonces(st, 1)[0] } });

  if (method === 'GET' && p === '/signin/') {
    const token = hex(32);
    st.csrf.add(token);
    return respond(200, `<form method="POST" action="/login/"><input type="hidden" name="csrf_token" id="frm-csrf_token" value="${token}" /></form>`, { cookies: [`SOULSESSION=${hex(8)}; path=/; HttpOnly`] });
  }
  if (method === 'POST' && p === '/login/') {
    if (!st.csrf.delete(form.csrf_token)) return jsonRes({ success: false, message: 'Your session is no longer active. Please refresh the page and try again.' }, 401);
    const email = String(form.email || '').toLowerCase();
    if (email !== String(gym.devMock && gym.devMock.email).toLowerCase() || form.password === 'wrong-password') {
      return jsonRes({ success: false, message: "Hmmm, we don't have that combo in our records. Please try again." }, 401);
    }
    const newSid = `mocksid-${hex(8)}`;
    st.sids.add(newSid);
    return jsonRes({ success: true, message: 'success', redirect: '/new-to-soul/', rider: { id: '1', first_name: 'Dev' } }, 200,
      { cookies: [`SOULSESSION=${hex(8)}; path=/; HttpOnly`, `user=${hex(4)}; HttpOnly`, `sid=${newSid}; Max-Age=2592000; HttpOnly`] });
  }
  if (p === '/logout/') { st.loggedOut = true; if (sid) st.sids.delete(sid); return redirect('/signin/'); }

  let m = p.match(/^\/find-a-class\/studio\/(\d+)\/(?:(\d{4}-\d{2}-\d{2})\/)?$/);
  if (method === 'GET' && m) {
    if (m[1] !== studioId) { if (authed) { st.region = 2; st.regionChanged = true; } return redirect(p); } // the real site silently changes the account region
    const day = m[2] ? DateTime.fromISO(m[2], { zone: zoneOf(gym) }) : nowOf(st, gym);
    return respond(200, weekPage(day.startOf('week'), st, gym, studioId));
  }
  if (method === 'GET' && p === '/instructors/') {
    const list = INSTRUCTORS.map((i) => ({ instructor_id: i.id, nickname: i.nickname, key_image_url: i.key_image_url, profile_image_url: i.profile_image_url }));
    return respond(200, `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { instructorList: list } } })}</script>`);
  }
  m = p.match(/^\/find-a-class\/poll-availability\/$/);
  if (method === 'GET' && m) {
    const c = findClass(url.searchParams.get('class'), gym);
    if (!c) return jsonRes({ success: false, message: 'Unknown class' }, 404);
    const mine = authed ? mineSeats(c, st) : new Set();
    const out = {};
    for (const id of takenSeats(c, st)) out[id] = mine.has(id) ? 'booked' : 'taken';
    out.reservation_info = { booked_count: takenSeats(c, st).size };
    return jsonRes({ success: true, message: null, reservations: out });
  }
  m = p.match(/^\/find-a-class\/select-bike\/(\d+)\/$/);
  if (method === 'GET' && m) {
    if (!authed) return redirect(`/signin/?login_redirect=${encodeURIComponent(rawPath)}`);
    const c = findClass(m[1], gym);
    if (!c) return respond(404, 'Not found');
    const s = stateOf(c, st, gym);
    if (s.notOpenYet || s.expired) return redirect(`/find-a-class/studio/${studioId}/`);
    return respond(200, seatPage(c, st, gym, studioId));
  }
  if (method === 'GET' && p === '/profile/upcoming/reserved_classes/') {
    if (!authed) return redirect('/signin/?login_redirect=%2Fprofile%2Fupcoming%2Freserved_classes%2F');
    return respond(200, xhr ? reservedFragment(st, gym) : accountPage(st, gym));
  }
  m = p.match(/^\/profile\/history\/classes\/(?:page\/(\d+)\/)?$/);
  if (method === 'GET' && m) {
    if (!authed) return redirect('/signin/?login_redirect=%2Fprofile%2Fhistory%2Fclasses%2F');
    return respond(200, historyFragment(st, gym, Number(m[1] || 1)));
  }

  if (method === 'POST' && p === '/find-a-class/reserve-bike/') {
    if (!authed) return notLoggedIn();
    if (!useNonce()) return staleNonce();
    const c = findClass(form.class_id, gym);
    if (!st.emergencyContactSet) return reply({ success: false, code: 'emergencycontactrequired', message: 'Please add an emergency contact to book your ride.' });
    if (!c) return reply({ success: false, code: 'noseat', message: 'Class not found.' });
    const s = stateOf(c, st, gym);
    if (s.notOpenYet || s.expired) return reply({ success: false, message: 'This class is not open for booking.' }); // SYNTHETIC
    if (st.credits < 1) return reply({ success: false, code: 'insufficientseries', message: "You don't have enough credits." }); // message SYNTHETIC
    const seat = LAYOUT.seats.find((x) => String(x.id) === String(form.seat_id));
    if (!seat) return reply({ success: false, code: 'noseat', message: 'That bike does not exist.' });
    if (takenSeats(c, st).has(String(seat.id))) return reply({ success: false, code: 'taken', message: 'Sorry, that bike was just taken.' });
    if ([...st.reservations.values()].some((r) => r.classId === String(c.id))) return reply({ success: false, message: 'You already have a reservation for this class.' }); // SYNTHETIC
    const id = String(st.nextId++);
    st.reservations.set(id, { id, classId: String(c.id), seatId: String(seat.id), seatNumber: seat.number });
    st.credits -= 1;
    // SYNTHETIC success body: attributes taken from the site JS (code success/booked, %d seat, _links).
    return reply({ success: true, code: 'success', message: `Bike ${seat.number} reserved.`, _links: { schedule: '/find-a-class/', bookmarks: '/profile/upcoming/bookmarks/' } });
  }
  if (method === 'POST' && p === '/find-a-class/join-waitlist/') {
    if (!authed) return notLoggedIn();
    if (!useNonce()) return staleNonce();
    const c = findClass(form.class_id, gym);
    if (!st.emergencyContactSet) return reply({ success: false, code: 'emergencycontactrequired', message: 'Please add an emergency contact to book your ride.' });
    if (!c || !stateOf(c, st, gym).full) return reply({ success: false, message: 'This class has space; reserve a bike instead.' }); // SYNTHETIC
    if (st.credits < 1) return reply({ success: false, code: 'insufficientseries', message: "You don't have enough credits." });
    const id = String(st.nextId++);
    st.waitlist.set(id, { id, classId: String(c.id) });
    st.credits -= 1;
    return reply({ success: true, message: 'You are on the waitlist.' }); // SYNTHETIC
  }
  if (method === 'POST' && p === '/profile/unreserve-class/') {
    if (!authed) return notLoggedIn();
    if (!useNonce()) return staleNonce();
    const id = String(form.reservation_id);
    if (st.reservations.delete(id) || st.waitlist.delete(id)) { st.credits += 1; return reply({ success: true }); } // SYNTHETIC body
    return reply({ success: false, message: 'Reservation not found.' });
  }
  if (p === '/profile/missed-class/') return reply({ success: false, message: 'penalty cancel is never used by the adapter' });
  return respond(404, 'Not found');
}

module.exports = { handle, site, findClass, releaseOf, LAYOUT, INSTRUCTORS };
