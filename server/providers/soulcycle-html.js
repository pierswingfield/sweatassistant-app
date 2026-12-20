'use strict';
// SoulCycle HTML/JSON-in-HTML parsers (pure, no I/O). Platform protocol only: no tenant ids here.
//
// Evidence: Documentation/Services/soulcycle.md and server/fixtures/soulcycle/. Populated reserved /
// history rows have never been captured live, so those two parsers read the attributes the site JS
// is known to use and THROW when a non-empty page yields no rows (a parse failure must not look like
// "no bookings").

const cheerio = require('cheerio');

function parseError(message) {
  const err = new Error(message);
  err.code = 'PROVIDER_PARSE_ERROR';
  err.status = 502;
  return err;
}

const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const attr = ($el, name) => {
  const v = $el.attr(name);
  return v == null || v === '' ? null : String(v);
};

/** Login form CSRF token (single use). */
function parseCsrfToken(html) {
  const $ = cheerio.load(html);
  const v = $('input[name="csrf_token"]').first().attr('value');
  if (!v) throw parseError('Could not find the SoulCycle login token; the page may have changed.');
  return v;
}

/** `window.soulcycle.noncePool` of a logged-in page: one nonce per write. */
function parseNoncePool(html) {
  const m = String(html).match(/noncePool\s*:\s*\[([^\]]*)\]/);
  if (!m) return [];
  return m[1].match(/[0-9a-fA-F]{64}/g) || [];
}

/** `window.__APP_STATE__` JSON (rider, rider_series, ...). null when absent. */
function parseAppState(html) {
  const m = String(html).match(/__APP_STATE__ = Object\.assign\(\{\}, JSON\.parse\(decodeURIComponent\('([^']+)'\)\)/);
  if (!m) return null;
  try { return JSON.parse(decodeURIComponent(m[1])); } catch (_) { return null; }
}

/**
 * Week page -> sessions. state flags come from the div's class list.
 * @returns {{weekStart:(string|null), sessions:Object[]}}
 */
function parseTimetable(html) {
  const $ = cheerio.load(html);
  const week = $('span.week-info').first();
  const sessions = [];
  $('div.session').each((_, node) => {
    const $s = $(node);
    const classes = (($s.attr('class')) || '').split(/\s+/);
    // A day with no classes (e.g. 25 Dec) renders one placeholder `div.session.no-sessions` with no id or time.
    if (classes.includes('no-sessions')) return;
    const id = attr($s, 'data-class-id');
    const time = attr($s.find('[data-class-time]').first(), 'data-class-time');
    if (!id || !time) throw parseError('A SoulCycle timetable row had no class id or time; the page may have changed.');
    const reserve = $s.find('a.reserve').first();
    const instructorLink = $s.find('a.instructor-info').first();
    sessions.push({
      id,
      classTime: time,
      name: clean($s.find('span.class-type').first().text()) || attr(reserve, 'data-class-type') || '',
      instructorId: attr(reserve, 'data-instructor-id') || attr($s.find('[data-instructor-id]').first(), 'data-instructor-id'),
      instructorName: attr(reserve, 'data-instructor') || clean(instructorLink.text()) || null,
      studioName: attr(reserve, 'data-studio') || attr($s.find('[data-studio-name]').first(), 'data-studio-name'),
      state: {
        open: classes.includes('open'),
        full: classes.includes('full'),
        expired: classes.includes('expired'),
        notOpenYet: classes.includes('supersoul'),
      },
    });
  });
  if (!sessions.length && !week.length) throw parseError('The SoulCycle timetable page was not recognised; it may have changed.');
  return { weekStart: week.length ? attr(week, 'data-week-start') : null, sessions };
}

/** select-bike page -> container attributes, seats and the instructor cell. */
function parseSeatMap(html) {
  const $ = cheerio.load(html);
  const c = $('.select-bike-container').first();
  if (!c.length) throw parseError('The SoulCycle bike map was not recognised; the page may have changed.');
  const seats = [];
  $('div.seat').each((_, node) => {
    const $n = $(node);
    if ($n.hasClass('instructor')) return;
    const id = attr($n, 'data-id');
    const x = Number($n.attr('data-x'));
    const y = Number($n.attr('data-y'));
    if (!id || !Number.isFinite(x) || !Number.isFinite(y)) throw parseError('A SoulCycle bike had no id or position.');
    seats.push({ id, number: attr($n, 'data-value') || clean($n.find('.seat_number').text()) || id, x, y });
  });
  if (!seats.length) throw parseError('The SoulCycle bike map had no bikes.');
  const inst = $('div.instructor.seat').first();
  const img = inst.length ? inst.find('img').first().attr('src') : null;
  return {
    container: {
      studioId: attr(c, 'data-studio-id'),
      classId: attr(c, 'data-class-id'),
      capacity: Number(c.attr('data-capacity')) || null,
      instructorId: attr(c, 'data-instructor-id'),
      instructorName: attr(c, 'data-instructor-nickname'),
      classType: attr(c, 'data-class-type'),
      classTime: attr(c, 'data-class-time'),
      studioName: attr(c, 'data-studio-name'),
      hasMadeReservation: attr(c, 'data-has-made-reservation') === 'true',
    },
    seats,
    instructorCell: inst.length ? { x: Number(inst.attr('data-x')), y: Number(inst.attr('data-y')), imgUrl: img || null } : null,
  };
}

function rowFrom($, node) {
  const $r = $(node);
  const btn = $r.find('.profile-button--unreserve').first();
  const pick = (name) => attr(btn, name) || attr($r, name) || attr($r.find(`[${name}]`).first(), name);
  const reservationId = attr($r, 'data-reservation-id') || attr(btn, 'data-reservation-id');
  const classId = pick('data-class-id');
  const classTime = pick('data-class-time');
  if (!reservationId || !classId || !classTime) throw parseError('A SoulCycle booking row was missing its id or class time; the page may have changed.');
  const seatId = attr(btn, 'data-seat-id');
  return {
    reservationId, classId, classTime, seatId,
    seatNumber: attr(btn, 'data-seat-number') || attr($r, 'data-seat-number'),
    studioName: pick('data-studio-name'),
    instructorId: pick('data-instructor-id'),
    instructorName: pick('data-instructor-nickname') || pick('data-instructor'),
    classType: pick('data-class-type'),
    isWaitlist: !seatId || $r.hasClass('profile-class-container--waitlist'),
  };
}

function parseRows(html, what) {
  const $ = cheerio.load(html);
  const rows = [];
  $('.profile-class-container').each((_, n) => rows.push(rowFrom($, n)));
  if (rows.length) return rows;
  if ($('.profile-no-classes').length) return [];
  throw parseError(`The SoulCycle ${what} page was not recognised; it may have changed.`);
}

/** Reserved + waitlisted rows. Populated DOM is UNVERIFIED live; see header comment. */
const parseReservedClasses = (html) => parseRows(html, 'bookings');
/** History rows (same unverified DOM family). */
const parseHistoryClasses = (html) => parseRows(html, 'history');

/** "Has taken N classes since YYYY" header. null when absent (never 0 by default). */
function parseProfileHeader(html) {
  const $ = cheerio.load(html);
  const n = Number(clean($('.profile__header__classes').first().text()));
  return { attendedTotal: Number.isInteger(n) && n >= 0 && $('.profile__header__classes').length ? n : null };
}

/** `/instructors/` Next.js page -> roster. */
function parseInstructors(html) {
  const $ = cheerio.load(html);
  const raw = $('script#__NEXT_DATA__').first().html();
  if (!raw) return [];
  let data;
  try { data = JSON.parse(raw); } catch (_) { return []; }
  const list = data && data.props && data.props.pageProps && data.props.pageProps.instructorList;
  if (!Array.isArray(list)) return [];
  return list.filter((i) => i && (i.instructor_id ?? i.id) != null).map((i) => ({
    id: String(i.instructor_id ?? i.id),
    nickname: i.nickname,
    imageUrl: i.profile_image_url || i.key_image_url || null,
    thumbUrl: i.key_image_url || i.profile_image_url || null,
  }));
}

module.exports = {
  parseError, parseCsrfToken, parseNoncePool, parseAppState, parseTimetable, parseSeatMap,
  parseReservedClasses, parseHistoryClasses, parseProfileHeader, parseInstructors,
};
