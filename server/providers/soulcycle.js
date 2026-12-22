// SoulCycle provider adapter (HTML + form posts; SoulCycle has no JSON class API).
//
// Platform protocol only. Every tenant fact (base URL, studio ids, region id, timezone, class length,
// headers, cancellation policy, booking window) comes from `this.gym` (server/gyms.config.js).
// Evidence and the Unproven list: Documentation/Services/soulcycle.md; plan:
// Documentation/Workstreams/PLAN-soulcycle-connector.md.
//
// REGION GUARD (the site stores the member's region on the ACCOUNT and a logged-in GET for a studio in
// another region silently changes it):
//   * timetable pages are public and fetched WITHOUT cookies;
//   * no studio id outside gym.allowedStudioIds is ever requested (assertStudioAllowed);
//   * writes first read the account and fail closed unless rider.region === gym.regionId.
// Never calls /logout/ (it revokes the durable sid) or /profile/missed-class/ (a penalty cancel).

const { DateTime } = require('luxon');
const { GymProvider, classifyProviderThrottle } = require('./base');
const { resolveZone } = require('./timezone');
const { spotCopy, studioSpotNoun } = require('./spot-map');
const { makeEvent, makeSlot, makeLayoutObject, makeProfile, makeMetadata, makeBookingResult, makeBooking, makeHistoryEntry } = require('./normalize');
const bookingWindow = require('./booking-window');
const html = require('./soulcycle-html');
const { timedProviderFetch } = require('../logger');

const MOCK_TOKEN = 'mock-soulcycle-sid';
const REQUEST_TIMEOUT_MS = 12_000;
const SID_LIFETIME_MS = 30 * 864e5;
const MAX_WEEKS = 8;
const HISTORY_MAX_PAGES = 20;
const ROSTER_TTL_MS = 6 * 3600e3;
const LAYOUT_TTL_MS = 24 * 3600e3;
const INDEX_TTL_MS = 10 * 60e3;

// Per-gym process caches (keyed by gym id: provider ids collide across gyms).
const layoutCache = new Map(); // `${gymId}|${studioId}` -> { at, seats, instructorCell }
const rosterCache = new Map(); // gymId -> { at, byId: Map }
const eventIndex = new Map();  // gymId -> { at, byId: Map(classId -> NormalizedEvent) }

function fail(message, props = {}) {
  return Object.assign(new Error(message), props);
}
function httpError(message, res) {
  const err = fail(message, { status: res && res.status });
  const ra = res && res.headers && typeof res.headers.get === 'function' ? Number(res.headers.get('retry-after')) : NaN;
  if (Number.isFinite(ra) && ra > 0) err.retryAfterMs = ra * 1000;
  return err;
}
const sessionExpired = (gym) => fail(`${gym.shortName || 'The gym'} session expired. Sign in again.`, { status: 401, code: 'GYM_SESSION_EXPIRED' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class SoulCycleProvider extends GymProvider {
  get mockToken() { return MOCK_TOKEN; }

  // --- guards -----------------------------------------------------------------

  assertStudioAllowed(studioId) {
    const allowed = (this.gym.allowedStudioIds || []).map(String);
    if (!allowed.includes(String(studioId))) {
      throw fail(`Studio ${studioId} is outside this gym's configured studios.`, { status: 403, code: 'OUT_OF_SCOPE' });
    }
    return String(studioId);
  }

  _site() { try { return new URL(this.gym.websiteUrl).host.replace(/^www\./, ''); } catch (_) { return this.gym.shortName || 'the gym site'; } }
  _zone() { return resolveZone(this.gym); }
  _gap() { return process.env.NODE_ENV === 'test' ? 0 : (this.gym.requestGapMs || 0); }
  _isMock(session) { return !!session && session.accessToken === MOCK_TOKEN; }

  // --- transport --------------------------------------------------------------

  baseHeaders(extra = {}) {
    return { accept: 'text/html,application/json,*/*', ...(this.gym.headers || {}), ...extra };
  }

  /**
   * One HTTP exchange. `cookies` is a plain name->value object. Never follows redirects (a redirect to
   * /signin/ is the session-expired signal). `mock` routes to the in-process site simulator.
   */
  async _send(path, { method = 'GET', form, cookies, headers = {}, mock = false, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
    if (!/^\/[^/]/.test(path) && path !== '/') throw fail('Invalid SoulCycle path.');
    const gymOutbound = require('../gym-outbound');
    gymOutbound.assertNotFixtureToken(cookies && cookies.sid, this.gym.id);
    require('../gym-mutation-gate').beforeRequest(this.gym.id, method);
    const h = this.baseHeaders(headers);
    if (cookies && Object.keys(cookies).length) h.cookie = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');
    let body;
    if (form) {
      h['content-type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
      body = new URLSearchParams(form).toString();
    }
    if (mock) return require('../mock-soulcycle').handle({ method, path, headers: h, body }, this.gym);
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
    try {
      return await timedProviderFetch(this.gym.id, method, path, () => fetch(this.gym.baseUrl + path, { method, headers: h, body, redirect: 'manual', signal: controller.signal }));
    } catch (err) {
      if (timedOut) throw fail('SoulCycle did not respond in time. Check My Bookings before trying again.', { status: 504, code: 'BOOKING_TIMEOUT' });
      throw err;
    } finally { clearTimeout(timer); }
  }

  /** A page GET. Redirect to /signin/ => 401; any other 3xx/4xx/5xx => readable error. */
  async _page(path, { session, xhr = false, auth = true, extraCookies } = {}) {
    const cookies = { ...(extraCookies || {}) };
    if (auth && session && session.accessToken) cookies.sid = session.accessToken;
    if (auth && !cookies.sid) throw sessionExpired(this.gym);
    const res = await this._send(path, { cookies, headers: xhr ? { 'x-requested-with': 'XMLHttpRequest' } : {}, mock: this._isMock(session) });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location') || '';
      if (/\/signin\//.test(loc)) throw sessionExpired(this.gym);
      throw fail(`SoulCycle redirected unexpectedly (${loc || res.status}).`, { status: 502, code: 'PROVIDER_REDIRECT', location: loc });
    }
    if (!res.ok) throw httpError(`SoulCycle returned ${res.status}. Try again.`, res);
    return res.text();
  }

  /** Account page (full, non-XHR): rider, credits, nonce pool and reserved rows in one read. */
  async _account(session) {
    const text = await this._page('/profile/upcoming/reserved_classes/', { session });
    const state = html.parseAppState(text);
    if (!state || !state.rider) throw html.parseError('The SoulCycle account page was not recognised; it may have changed.');
    return { text, state, rider: state.rider, series: state.rider_series || null, nonces: html.parseNoncePool(text) };
  }

  regionOk(rider) { return !!rider && rider.region != null && String(rider.region) === String(this.gym.regionId); }

  /** Write preflight: region guard + one nonce. Fails closed. */
  async _preflight(session) {
    const acct = await this._account(session);
    if (!this.regionOk(acct.rider)) {
      throw fail(`Your ${this.gym.shortName || 'gym'} account is not set to the ${this.gym.name} region, so changes are blocked. Switch region on ${this._site()} first.`, { status: 409, code: 'REGION_MISMATCH' });
    }
    if (!acct.nonces.length) throw html.parseError('SoulCycle gave no booking token; the page may have changed.');
    return { ...acct, nonce: acct.nonces[0] };
  }

  /**
   * XHR form POST. Returns { res, data }. 200 {success:false,'must be logged in'} => 401. A spent/stale nonce
   * answers 403 {message:"Your session expired..."} (observed live 2026-12-20) before anything runs, so one retry
   * with a freshly read nonce is safe.
   */
  async _post(path, form, session, nonce, retried = false) {
    const res = await this._send(path, {
      method: 'POST', form: { ...form, csrf_token: nonce }, cookies: { sid: session.accessToken },
      headers: { 'x-requested-with': 'XMLHttpRequest', referer: this.gym.baseUrl + '/find-a-class/', origin: this.gym.baseUrl },
      mock: this._isMock(session),
    });
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch (_) { data = {}; }
    if (res.status === 401 || (data && data.success === false && /must be logged in/i.test(data.message || ''))) throw sessionExpired(this.gym);
    if (res.status === 403 && /session expired|reload the page/i.test((data && data.message) || '')) {
      if (retried) throw fail('SoulCycle rejected the booking token twice. Try again in a moment.', { status: 503, code: 'NONCE_REJECTED' });
      const pre = await this._preflight(session);
      return this._post(path, form, session, pre.nonce, true);
    }
    return { res, data: data || {} };
  }

  // --- auth -------------------------------------------------------------------

  async login({ email, password }) {
    if (this.isMockLogin(email)) {
      const session = { accessToken: MOCK_TOKEN, expiresAt: new Date(Date.now() + 365 * 864e5).toISOString() };
      return { session, profile: await this.getProfile(session), raw: { mock: true } };
    }
    const jar = {};
    const absorb = (res) => {
      const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
      for (const raw of list) {
        const [pair] = raw.split(';');
        const eq = pair.indexOf('=');
        if (eq > 0) jar[pair.slice(0, eq).trim()] = pair.slice(eq + 1).trim();
      }
    };
    const signin = await this._send('/signin/');
    if (!signin.ok) throw httpError(`Couldn't load the ${this.gym.shortName} login page. Try again.`, signin);
    absorb(signin);
    const csrf = html.parseCsrfToken(await signin.text());
    const res = await this._send('/login/', {
      method: 'POST', cookies: jar,
      form: { email, password, csrf_token: csrf, redirect: '', analytics_location: '' },
      headers: { referer: this.gym.baseUrl + '/signin/', origin: this.gym.baseUrl, 'x-requested-with': 'XMLHttpRequest' },
    });
    absorb(res);
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 || (res.status === 200 && data.success === false)) {
      throw fail(`${this.gym.shortName} rejected your login: ${data.message || 'check your email and password.'}`, { status: 401, code: 'GYM_CREDENTIAL_REJECTED' });
    }
    if (!res.ok || data.success !== true) throw httpError(`Couldn't log in to ${this.gym.shortName}. Try again.`, res);
    if (!jar.sid) throw fail(`${this.gym.shortName} did not return a durable session. Try again.`, { status: 502, code: 'GYM_PROVIDER_UNAVAILABLE' });
    const session = { accessToken: jar.sid, expiresAt: new Date(Date.now() + SID_LIFETIME_MS).toISOString() };
    const profile = await this.getProfile(session);
    return { session, profile, raw: { riderId: data.rider && data.rider.id } };
  }

  async validateSession(session) {
    if (!session || !session.accessToken) return false;
    try { await this._page('/profile/upcoming/reserved_classes/', { session, xhr: true }); return true; }
    catch (err) { if (err.status === 401) return false; throw err; }
  }

  // sid replay first (verified: sid alone restores a session), then re-login with stored credentials.
  async refreshSession(session, credentials) {
    if (session && session.accessToken && await this.validateSession(session)) return session;
    if (credentials && credentials.email && credentials.password) return (await this.login(credentials)).session;
    throw sessionExpired(this.gym);
  }

  // --- timetable --------------------------------------------------------------

  releaseAtFor(startAt /* , window */) {
    // Gym policy only. The scheduler passes a per-member Psycle-style offset for any rolling-weekly
    // gym; it means nothing here, so `window` is deliberately ignored.
    const policy = bookingWindow.policyOf(this.gym);
    const dt = bookingWindow.releaseFor(startAt, bookingWindow.fallbackOffsetDays(policy, {}), policy);
    return dt ? dt.toISO() : undefined;
  }

  resolveBookingWindow() {
    const policy = bookingWindow.policyOf(this.gym);
    if (policy.kind !== 'rolling-weekly') return null;
    return { offsetDays: bookingWindow.fallbackOffsetDays(policy, {}), cutoffISO: null, source: 'gym-policy' };
  }

  _toEvent(s, studioId, studioName) {
    const zone = this._zone();
    const dt = DateTime.fromFormat(s.classTime, 'yyyy-MM-dd HH:mm:ss', { zone });
    if (!dt.isValid) throw html.parseError(`SoulCycle class ${s.id} had an unreadable time.`);
    const startAt = dt.toISO({ suppressMilliseconds: true });
    const minutes = Number(this.gym.defaultClassMinutes) || undefined;
    const st = s.state || {};
    const roster = (rosterCache.get(this.gymId) || {}).byId;
    const r = roster && s.instructorId ? roster.get(String(s.instructorId)) : null;
    return makeEvent({
      id: s.id, gymId: this.gymId, name: s.name || 'SoulCycle', discipline: this.gym.discipline || 'Ride',
      startAt, timeZone: zone, durationMin: minutes,
      endAt: minutes ? dt.plus({ minutes }).toISO({ suppressMilliseconds: true }) : undefined,
      releaseAt: this.releaseAtFor(startAt),
      locationId: studioId, locationName: s.studioName || studioName, studioId,
      // One room per site: the room label (e.g. 'Ride') keeps headers from repeating the location name.
      studioName: this.gym.roomName || s.studioName || studioName,
      instructors: s.instructorId ? [{ id: String(s.instructorId), name: s.instructorName || '', imageUrl: r && r.imageUrl || undefined, thumbUrl: r && r.thumbUrl || undefined }] : [],
      isFull: st.full === true ? true : undefined,
      waitlistAvailable: st.full === true && !st.expired && !st.notOpenYet,
      layoutFormat: 'pick-a-spot',
      credits: this.gym.capabilities && this.gym.capabilities.metered ? { required: 1, acceptedTypeIds: [] } : undefined,
      raw: { state: st },
    });
  }

  _remember(events) {
    let idx = eventIndex.get(this.gymId);
    if (!idx || Date.now() - idx.at > INDEX_TTL_MS) { idx = { at: Date.now(), byId: new Map() }; eventIndex.set(this.gymId, idx); }
    for (const e of events) idx.byId.set(e.id, e);
  }

  async _roster(session) {
    const hit = rosterCache.get(this.gymId);
    if (hit && Date.now() - hit.at < ROSTER_TTL_MS) return hit.byId;
    let byId = new Map();
    try {
      // Public page, filtered by REGION COOKIE (never the member's sid).
      const text = await this._page('/instructors/', { auth: false, session, extraCookies: { region: encodeURIComponent(JSON.stringify({ id: Number(this.gym.regionId) })) } });
      byId = new Map(html.parseInstructors(text).map((i) => [i.id, i]));
    } catch (_) { /* photos are decoration */ }
    rosterCache.set(this.gymId, { at: Date.now(), byId });
    return byId;
  }

  async _weekEvents(studioId, monday, session) {
    this.assertStudioAllowed(studioId);
    const text = await this._page(`/find-a-class/studio/${studioId}/${monday.toISODate()}/`, { auth: false, session });
    return html.parseTimetable(text).sessions.map((s) => this._toEvent(s, String(studioId)));
  }

  async fetchTimetable(params = {}, session) {
    const zone = this._zone();
    const studios = (this.gym.allowedStudioIds || []).map(String);
    const wanted = params.studioId || params.locationId;
    if (wanted && !studios.includes(String(wanted))) return [];
    const start = (params.startDate ? DateTime.fromISO(params.startDate, { zone }) : DateTime.now().setZone(zone)).startOf('day');
    const end = (params.endDate ? DateTime.fromISO(params.endDate, { zone }) : start.plus({ days: 6 })).endOf('day');
    if (!start.isValid || !end.isValid) throw fail('Choose a valid date range.', { status: 400 });
    await this._roster(session);
    const out = new Map();
    let monday = start.startOf('week');
    for (let n = 0; monday <= end; n++) {
      if (n >= MAX_WEEKS) throw fail('That date range is too long for SoulCycle. Choose a shorter one.', { status: 400 });
      if (n) await sleep(this._gap());
      for (const sid of studios) for (const e of await this._weekEvents(sid, monday, session)) out.set(e.id, e);
      monday = monday.plus({ weeks: 1 });
    }
    const events = [...out.values()].filter((e) => {
      const t = DateTime.fromISO(e.startAt, { zone });
      return t >= start && t <= end;
    }).sort((a, b) => a.startAt.localeCompare(b.startAt));
    this._remember(events);
    return events;
  }

  async _findEvent(eventId, session) {
    const idx = eventIndex.get(this.gymId);
    const hit = idx && Date.now() - idx.at < INDEX_TTL_MS && idx.byId.get(String(eventId));
    if (hit) return hit;
    const today = DateTime.now().setZone(this._zone());
    const events = await this.fetchTimetable({ startDate: today.toISODate(), endDate: today.plus({ days: 14 }).toISODate() }, session);
    return events.find((e) => e.id === String(eventId)) || null;
  }

  // --- seat map ---------------------------------------------------------------

  _slots(map, availability, allClosed) {
    const taken = availability || {};
    return map.seats.map((s) => makeSlot({
      id: s.id, label: s.number, x: s.x, y: s.y,
      isAvailable: !allClosed && !taken[s.id],
    }));
  }

  _objects(cell) {
    return cell ? [makeLayoutObject({ id: 'instructor', label: 'Instructor', x: cell.x, y: cell.y, objectType: 'instructor' })] : [];
  }

  async _availability(eventId, session) {
    const res = await this._send(`/find-a-class/poll-availability/?class=${encodeURIComponent(eventId)}`, {
      cookies: { sid: session.accessToken }, headers: { 'x-requested-with': 'XMLHttpRequest' }, mock: this._isMock(session),
    });
    if (!res.ok) throw httpError('Could not load bike availability. Try again.', res);
    const data = await res.json().catch(() => null);
    if (!data || data.success !== true || typeof data.reservations !== 'object') throw html.parseError('SoulCycle availability was not recognised.');
    const { reservation_info: _ignored, ...map } = data.reservations;
    return map;
  }

  /** @returns {{open:boolean, map?:Object}} open=false when the class is not open yet (302 to the studio page). */
  async _selectBike(eventId, session) {
    const path = `/find-a-class/select-bike/${encodeURIComponent(eventId)}/?new=1`;
    const res = await this._send(path, { cookies: { sid: session.accessToken }, mock: this._isMock(session) });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location') || '';
      if (/\/signin\//.test(loc)) throw sessionExpired(this.gym);
      if (/\/find-a-class\/studio\//.test(loc)) return { open: false };
      throw fail('SoulCycle redirected unexpectedly.', { status: 502 });
    }
    if (!res.ok) throw httpError('Could not load the bike map. Try again.', res);
    const map = html.parseSeatMap(await res.text());
    this.assertStudioAllowed(map.container.studioId);
    layoutCache.set(`${this.gymId}|${map.container.studioId}`, { at: Date.now(), seats: map.seats, instructorCell: map.instructorCell });
    return { open: true, map };
  }

  _cachedLayout(studioId) {
    const hit = layoutCache.get(`${this.gymId}|${studioId}`);
    return hit && Date.now() - hit.at < LAYOUT_TTL_MS ? hit : null;
  }

  async fetchEventDetails(eventId, session) {
    if (!session || !session.accessToken) throw sessionExpired(this.gym);
    const known = await this._findEvent(eventId, session).catch(() => null);
    const sel = await this._selectBike(eventId, session);
    if (!sel.open) {
      if (!known) throw fail('Class not found.', { status: 404 });
      const layout = this._cachedLayout(known.studioId) || await this._anyLayout(known.studioId, session);
      return {
        event: known, slots: layout ? this._slots(layout, null, true) : [], objects: layout ? this._objects(layout.instructorCell) : [],
        maxBookableSlots: this.gym.capabilities && this.gym.capabilities.maxSpotsPerClass != null ? this.gym.capabilities.maxSpotsPerClass : undefined,
      };
    }
    const { map } = sel;
    const taken = await this._availability(eventId, session);
    const base = known || this._toEvent({
      id: String(eventId), classTime: map.container.classTime, name: map.container.classType,
      instructorId: map.container.instructorId, instructorName: map.container.instructorName, studioName: map.container.studioName,
      state: {},
    }, String(map.container.studioId));
    const slots = this._slots(map, taken, false);
    const free = slots.filter((s) => s.isAvailable).length;
    const mine = map.container.hasMadeReservation || Object.values(taken).includes('booked');
    const event = makeEvent({ ...base, gymId: this.gymId, capacity: slots.length, availableCount: free, isFull: free === 0, isUserBooked: mine || undefined });
    return { event: { ...event, isFull: free === 0 }, slots, objects: this._objects(map.instructorCell),
      maxBookableSlots: this.gym.capabilities && this.gym.capabilities.maxSpotsPerClass != null ? this.gym.capabilities.maxSpotsPerClass : undefined };
  }

  /** Any open class's bike map (the room layout is class-independent). null when none can be read. */
  async _anyLayout(studioId, session) {
    const today = DateTime.now().setZone(this._zone());
    const events = await this.fetchTimetable({ startDate: today.toISODate(), endDate: today.plus({ days: 7 }).toISODate() }, session).catch(() => []);
    const open = events.find((e) => e.raw && e.raw.state && e.raw.state.open && !e.raw.state.expired && !e.raw.state.notOpenYet && String(e.studioId) === String(studioId));
    if (!open) return null;
    const sel = await this._selectBike(open.id, session);
    return sel.open ? { seats: sel.map.seats, instructorCell: sel.map.instructorCell } : null;
  }

  async fetchStudioLayout(studioId, session) {
    this.assertStudioAllowed(studioId);
    const layout = this._cachedLayout(String(studioId)) || (session && session.accessToken ? await this._anyLayout(String(studioId), session) : null);
    if (!layout) return { slots: [], objects: [] };
    return { slots: this._slots(layout, null, false), objects: this._objects(layout.instructorCell) };
  }

  async fetchMetadata(params = {}, session) {
    const today = DateTime.now().setZone(this._zone());
    const events = await this.fetchTimetable({ startDate: params.startDate || today.toISODate(), endDate: params.endDate || today.plus({ days: 14 }).toISODate() }, session);
    const studios = new Map();
    const instructors = new Map();
    for (const e of events) {
      if (e.studioId && !studios.has(e.studioId)) {
        const ref = { id: e.studioId, name: e.studioName };
        studios.set(e.studioId, { id: e.studioId, name: e.studioName, locationId: e.locationId, locationName: e.locationName, hasLayout: true, rowGroups: false, spotNoun: studioSpotNoun(this.gym, ref) });
      }
      for (const i of e.instructors || []) if (i && i.id && !instructors.has(i.id)) instructors.set(i.id, i);
    }
    const locations = [...studios.values()].map((s) => ({ id: s.locationId, name: s.locationName, timeZone: this._zone() }));
    const disc = this.gym.discipline || 'Ride';
    return makeMetadata({ gymId: this.gymId, locations, studios: [...studios.values()], instructors: [...instructors.values()], classTypes: [{ id: disc, name: disc, group: disc }] });
  }

  async findInstructorPhoto(instructorId) {
    const byId = await this._roster(null);
    const i = byId.get(String(instructorId));
    const ok = (u) => (typeof u === 'string' && /^https:\/\//.test(u) ? u : undefined);
    if (!i || !(ok(i.imageUrl) || ok(i.thumbUrl))) return null;
    return { imageUrl: ok(i.imageUrl) || ok(i.thumbUrl), thumbUrl: ok(i.thumbUrl) || ok(i.imageUrl) };
  }

  isPublicRead(method, path) {
    if (method !== 'GET') return false;
    const studios = (this.gym.allowedStudioIds || []).map(String);
    const m = String(path).match(/^\/find-a-class\/studio\/(\d+)\//);
    if (m) return studios.includes(m[1]);
    return /^\/(find-a-class\/poll-availability|instructors)\//.test(path);
  }

  async publicRequest(path, { method = 'GET' } = {}) {
    if (!this.isPublicRead(method, path)) throw fail('That SoulCycle path is not a public read.', { status: 403, code: 'OUT_OF_SCOPE' });
    return this._send(path, { method });
  }

  // The scheduler/poller reach a gym through request(path, {token,...}) for the few CodexFit-shaped paths
  // below; translate them to the contract so they still work. Anything else is "not supported".
  async request(path, { token, method = 'GET' } = {}) {
    const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
    const session = { accessToken: token };
    let m;
    try {
      if (method === 'PUT' && (m = String(path).match(/^\/waitlists\/([^/?]+)/))) {
        const ok = await this.joinWaitlist(decodeURIComponent(m[1]), session);
        return json(ok ? 200 : 400, { ok });
      }
      if (method === 'DELETE' && (m = String(path).match(/^\/bookings\/([^/?]+)/))) {
        const ok = await this.cancelBooking(decodeURIComponent(m[1]), session);
        return json(ok ? 200 : 400, { ok });
      }
    } catch (err) {
      return json(err.status || 500, { message: err.message, code: err.code });
    }
    return json(404, { message: 'Not supported for this gym.' });
  }

  // --- account ----------------------------------------------------------------

  async getProfile(session) {
    const { rider } = await this._account(session);
    const regionOk = this.regionOk(rider);
    return makeProfile({
      id: rider.id, firstName: rider.first_name, lastName: rider.last_name,
      raw: {
        rider: { id: rider.id, first_name: rider.first_name, last_name: rider.last_name, region: rider.region, region_title: rider.region_title, country: rider.country },
        emergencyContactSet: !!(rider.emergency_contact_name && rider.emergency_contact_phone),
        regionOk,
        warning: regionOk ? undefined : `This SoulCycle account is set to region ${rider.region_title || rider.region}, not ${this.gym.name}. Booking is disabled until you switch region on ${this._site()}.`,
      },
    });
  }

  async getCredits(session) {
    const { series } = await this._account(session);
    const n = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
    const usable = series ? n(series.usable_credits) : null;
    if (usable == null) throw html.parseError('SoulCycle credits were not recognised; the balance is unknown.');
    if (series.has_unlimited === true) return [{ typeId: 'unlimited', typeName: 'Unlimited', count: Math.max(usable, 1), raw: series }];
    return usable > 0 ? [{ typeId: 'usable', typeName: 'Ride credit', count: usable, raw: series }] : [];
  }

  async getEligibility(session) {
    let credits;
    try { credits = await this.getCredits(session); } catch (_) { return { canBook: true }; } // unknown => permissive
    return credits.some((c) => c.count > 0) ? { canBook: true } : { canBook: false, reason: 'No credits' };
  }

  async getMilestones(session) {
    const { text } = await this._account(session);
    const { attendedTotal } = html.parseProfileHeader(text);
    if (attendedTotal == null) throw html.parseError('SoulCycle attendance total was not recognised.');
    return { attendedTotal, milestones: [] };
  }

  // --- bookings ---------------------------------------------------------------

  async _eventForRow(row, session) {
    const hit = await this._findEventByTime(row, session);
    if (hit) return hit;
    const studioId = (this.gym.allowedStudioIds || [])[0];
    return this._toEvent({ id: row.classId, classTime: row.classTime, name: row.classType || 'SoulCycle', instructorId: row.instructorId, instructorName: row.instructorName, studioName: row.studioName, state: {} }, String(studioId));
  }

  async _findEventByTime(row, session) {
    const idx = eventIndex.get(this.gymId);
    const known = idx && idx.byId.get(String(row.classId));
    if (known) return known;
    try {
      const day = DateTime.fromFormat(row.classTime, 'yyyy-MM-dd HH:mm:ss', { zone: this._zone() });
      if (!day.isValid) return null;
      const events = await this.fetchTimetable({ startDate: day.toISODate(), endDate: day.toISODate() }, session);
      return events.find((e) => e.id === String(row.classId)) || null;
    } catch (_) { return null; }
  }

  _seatLabel(row) {
    if (row.seatNumber) return String(row.seatNumber);
    const layout = this._cachedLayout((this.gym.allowedStudioIds || [])[0]);
    const seat = layout && row.seatId ? layout.seats.find((s) => s.id === String(row.seatId)) : null;
    return seat ? String(seat.number) : undefined;
  }

  async _listRows(session, waitlist) {
    const { text } = await this._account(session);
    const rows = html.parseReservedClasses(text).filter((r) => r.isWaitlist === waitlist);
    const out = [];
    for (const r of rows) {
      const event = await this._eventForRow(r, session);
      out.push(makeBooking({
        bookingId: r.reservationId, eventId: r.classId, slotId: waitlist ? undefined : r.seatId, slotLabel: waitlist ? undefined : this._seatLabel(r),
        isWaitlist: waitlist, event, raw: r,
      }));
    }
    return out;
  }

  async listBookings(session) { return this._listRows(session, false); }
  async listWaitlists(session) { return this._listRows(session, true); }

  async listBookingHistory(session, { sinceDate } = {}) {
    const out = [];
    const seen = new Set();
    const nowMs = Date.now();
    const sinceMs = sinceDate ? Date.parse(sinceDate) : null;
    for (let page = 1; page <= HISTORY_MAX_PAGES; page++) {
      const text = await this._page(page === 1 ? '/profile/history/classes/' : `/profile/history/classes/page/${page}/`, { session, xhr: true });
      const rows = html.parseHistoryClasses(text).filter((r) => !seen.has(r.reservationId));
      if (!rows.length) break;
      for (const r of rows) {
        seen.add(r.reservationId);
        const event = await this._eventForRow(r, session);
        const t = Date.parse(event.startAt);
        if (!Number.isFinite(t) || t >= nowMs || (sinceMs && t < sinceMs)) continue;
        // 'unconfirmed': the tab lists "classes taken" but its row DOM is unverified live, so attendance is not asserted.
        out.push(makeHistoryEntry({ bookingId: r.reservationId, eventId: r.classId, status: 'unconfirmed', event, attendeeKind: 'self', slotLabel: this._seatLabel(r), raw: r }));
      }
      await sleep(this._gap());
    }
    return out;
  }

  async bookSlot(eventId, slotIds, session) {
    const seatId = slotIds && slotIds[0];
    if (!seatId) return makeBookingResult({ ok: false, status: 400, code: 'SPOT_REQUIRED', error: spotCopy('Choose a {spotNoun} to book this class.', 'bike') });
    let pre;
    try { pre = await this._preflight(session); } catch (err) {
      if (err.status === 401 || err.code === 'REGION_MISMATCH') return makeBookingResult({ ok: false, status: err.status, code: err.code, error: err.message });
      throw err;
    }
    const { res, data } = await this._post('/find-a-class/reserve-bike/', { seat_id: seatId, class_id: eventId }, session, pre.nonce);
    const throttle = classifyProviderThrottle(res, data);
    if (throttle.limited) return makeBookingResult({ ok: false, status: res.status, code: 'PROVIDER_RATE_LIMITED', retryAfterMs: throttle.retryAfterMs, error: 'SoulCycle is rate limiting requests. Try again shortly.' });
    if (!data.success) return this._bookingFailure(data, res);
    // The live success body and reservation id source are UNCAPTURED: use an id if the body carries one,
    // else find the new row on the reserved-classes page.
    let bookingId = data.reservation_id || data.reservationId || (data.reservation && data.reservation.id) || undefined;
    let row;
    if (!bookingId) {
      try { row = html.parseReservedClasses((await this._account(session)).text).find((r) => String(r.classId) === String(eventId) && String(r.seatId) === String(seatId)); } catch (_) { row = null; }
      bookingId = row && row.reservationId;
    }
    const label = (row && this._seatLabel(row)) || this._seatLabel({ seatId });
    return makeBookingResult({ ok: true, bookingId, slotId: String(seatId), slotLabel: label, raw: data });
  }

  _bookingFailure(data, res) {
    const code = String(data.code || '').toLowerCase();
    const bike = (t) => spotCopy(t, 'bike');
    const map = {
      taken: ['SPOT_UNAVAILABLE', bike('That {spotNoun} was just taken. Pick another.')],
      noseat: ['SPOT_UNAVAILABLE', bike('That {spotNoun} is not available. Pick another.')],
      insufficientseries: ['NOT_ELIGIBLE', `You have no ${this.gym.shortName} credits left to book this class. Add credits on ${this._site()}.`],
      insufficientseriesnewrider: ['NOT_ELIGIBLE', `You have no ${this.gym.shortName} credits left to book this class. Add credits on ${this._site()}.`],
      emergencycontactrequired: ['NOT_ELIGIBLE', `${this.gym.shortName} needs an emergency contact before you can book. Add one on ${this._site()}, then try again.`],
      insertfailure: [undefined, 'SoulCycle could not complete the booking. Try again.'],
    };
    const [norm, msg] = map[code] || [undefined, data.message || 'SoulCycle did not accept the booking. Try again.'];
    return makeBookingResult({ ok: false, status: res.status === 200 ? (norm === 'SPOT_UNAVAILABLE' ? 409 : 400) : res.status, code: norm, error: msg, raw: data });
  }

  _freeUntil(classTime) {
    const p = this.gym.cancelPolicy;
    if (!p || !p.freeUntilTime) return null;
    const dt = DateTime.fromFormat(classTime || '', 'yyyy-MM-dd HH:mm:ss', { zone: this._zone() });
    if (!dt.isValid) return null;
    return dt.minus({ days: p.freeUntilDaysBefore ?? 1 }).set({ hour: p.freeUntilTime.hour, minute: p.freeUntilTime.minute || 0, second: 0, millisecond: 0 });
  }

  async _findRow(bookingId, session, acct) {
    const a = acct || await this._account(session);
    return html.parseReservedClasses(a.text).find((r) => String(r.reservationId) === String(bookingId)) || null;
  }

  async getCancelPenalty(bookingId, session) {
    const row = await this._findRow(bookingId, session);
    const deadline = row && this._freeUntil(row.classTime);
    if (!deadline) return { penalty: 'unknown' };
    const text = deadline.toFormat("ccc d LLL, h:mm a");
    if (DateTime.now() < deadline) return { penalty: 'none', isPenalty: false, message: `Free to cancel until ${text}.`, deadline: text };
    return { penalty: 'credit', isPenalty: true, message: `Free cancellation closed at ${text}. The class stays charged to your series and can't be cancelled online.`, deadline: text };
  }

  async cancelBooking(bookingId, session) {
    const pre = await this._preflight(session);
    const row = await this._findRow(bookingId, session, pre);
    if (!row) return false;
    const deadline = this._freeUntil(row.classTime);
    if (deadline && DateTime.now() >= deadline) {
      throw fail("Free cancellation has closed for this class, and SoulCycle doesn't allow later cancellation online.", { status: 409, code: 'CANCEL_WINDOW_CLOSED' });
    }
    const { res, data } = await this._post('/profile/unreserve-class/', { reservation_id: bookingId }, session, pre.nonce);
    if (data.success === true) return true;
    throw fail(data.message || "SoulCycle couldn't cancel this booking. Try again.", { status: res.status >= 400 ? res.status : 400 });
  }

  async joinWaitlist(eventId, session, { requireEligibleFullClass = false } = {}) {
    if (requireEligibleFullClass) {
      const ev = await this._findEvent(eventId, session);
      if (!ev || ev.isFull !== true || ev.waitlistAvailable !== true) return false;
    }
    const pre = await this._preflight(session);
    const { res, data } = await this._post('/find-a-class/join-waitlist/', { class_id: eventId }, session, pre.nonce);
    if (data.success === true) return true;
    if (res.status === 429) throw httpError('SoulCycle is rate limiting requests. Try again shortly.', res);
    const failure = this._bookingFailure(data, res);
    if (requireEligibleFullClass) return false;
    throw fail(failure.error, { status: failure.status, code: failure.code });
  }

  // Leave is UNPROVEN live: waitlist rows share the unreserve button, so this assumes unreserve-class.
  async leaveWaitlist(eventId, session) {
    const pre = await this._preflight(session);
    const row = html.parseReservedClasses(pre.text).find((r) => r.isWaitlist && String(r.classId) === String(eventId));
    if (!row) return false;
    const { data } = await this._post('/profile/unreserve-class/', { reservation_id: row.reservationId }, session, pre.nonce);
    return data.success === true;
  }

  async swapSpots() {
    return makeBookingResult({ ok: false, status: 501, code: 'SWAP_UNSUPPORTED', error: spotCopy('Changing {spotNoun} is not supported here. Cancel and book another.', 'bike') });
  }
}

module.exports = SoulCycleProvider;
module.exports.MOCK_TOKEN = MOCK_TOKEN;
