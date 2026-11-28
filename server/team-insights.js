// Pure comparison of mutually visible, normalized history. No raw rows leave here.
const { DateTime, IANAZone } = require('luxon');
const { zoneOfGym } = require('./providers/timezone');
const sharing = require('./team-sharing');

function eligible(member, now) {
  const share = sharing.resolveShare(member.share);
  const pause = member.pausedUntil && Date.parse(member.pausedUntil);
  if (!share.recent || (member.pausedUntil && (!Number.isFinite(pause) || pause > now))) return new Map();
  const gyms = new Set((member.links || []).filter(l => l.account_enabled && (!l.status || l.status === 'active')).map(l => l.gym_id));
  const result = new Map();
  for (const row of [...(member.history || [])].sort((a, b) => String(a.booking_id).localeCompare(String(b.booking_id)))) {
    const ts = Number(row.start_ts);
    if (Number(row.duration_min) > 0 && ts + Number(row.duration_min) * 60000 > now) continue;
    if (!['attended', 'unconfirmed'].includes(row.status) || !gyms.has(row.gym_id) || !(share.gyms === 'all' || share.gyms.includes(row.gym_id)) || !Number.isFinite(ts) || ts > now || ts < now - 30 * 864e5) continue;
    const id = row.event_id == null || row.event_id === '' ? `b:${row.booking_id}` : `e:${row.event_id}`;
    if (!row.booking_id && id.startsWith('b:')) continue;
    const key = JSON.stringify([row.gym_id, id]);
    if (!result.has(key)) result.set(key, row);
  }
  return result;
}
function bestCommon(a, b, keyOf, min = 1) {
  const counts = rows => { const m = new Map(); for (const r of rows) { const k = keyOf(r); if (k) m.set(k, (m.get(k) || 0) + 1); } return m; };
  const x = counts(a), y = counts(b);
  return [...x.keys()].filter(k => x.get(k) >= min && (y.get(k) || 0) >= min)
    .sort((p, q) => Math.min(x.get(q), y.get(q)) - Math.min(x.get(p), y.get(p)) || x.get(q) + y.get(q) - x.get(p) - y.get(p) || p.localeCompare(q))[0];
}
function compareMembers(a, b, { now = Date.now() } = {}) {
  const left = [...eligible(a, now).values()], right = [...eligible(b, now).values()];
  const commonGyms = new Set(left.map(x => x.gym_id).filter(g => right.some(y => y.gym_id === g)));
  const x = left.filter(r => commonGyms.has(r.gym_id)), y = right.filter(r => commonGyms.has(r.gym_id));
  if (x.length < 4 || y.length < 4) return [];
  const insights = [];
  const instructor = bestCommon(x, y, r => r.instructor_id ? JSON.stringify([r.gym_id, String(r.instructor_id)]) : '', 2);
  if (instructor) { const [gymId, instructorId] = JSON.parse(instructor); insights.push({ key: 'shared-instructor', gymId, instructorId }); }
  // Only normalized, explicitly supported disciplines are emitted; class-name focus
  // mappings require review before they can become an insight.
  const disciplines = new Set(['cycle', 'barre', 'boxing', 'yoga', 'strength', 'pilates', 'hiit']);
  const subject = bestCommon(x, y, r => { const d = String(r.discipline || '').trim().toLowerCase(); return disciplines.has(d) ? d : ''; });
  if (subject) insights.push({ key: 'shared-focus', value: subject });
  const habit = (r, type) => {
    const d = DateTime.fromMillis(Number(r.start_ts), { zone: IANAZone.isValidZone(r.time_zone) ? r.time_zone : zoneOfGym(r.gym_id) });
    if (!d.isValid) return false;
    const minute = d.hour * 60 + d.minute;
    return type === 'weekend' ? d.weekday >= 6 : type === 'morning' ? minute < 540 : type === 'lunch' ? minute >= 690 && minute < 840 : minute >= 1020;
  };
  for (const type of ['weekend', 'morning', 'lunch', 'evening']) {
    if ([x, y].every(rows => { const n = rows.filter(r => habit(r, type)).length; return n >= 3 && n / rows.length >= 0.6; })) { insights.push({ key: 'shared-time', value: type }); break; }
  }
  return insights;
}
module.exports = { compareMembers };
