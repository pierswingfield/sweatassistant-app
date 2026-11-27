// "Popular in this class type": anonymous aggregate over OTHER members, shown only once at least
// POPULAR_MIN_MEMBERS (3) distinct members logged an exercise for that class type at that gym.
process.env.ENCRYPTION_KEY ||= 'a'.repeat(64); process.env.DB_PATH = ':memory:';
const assert = require('node:assert/strict');
const db = require('./db'); const testkit = require('./testkit'); const history = require('./class-history'); const logs = require('./workout-log');

assert.equal(logs.POPULAR_MIN_MEMBERS, 3);
const GYM = 'barrys-uk', ARMS = 'Run x Lift: Arms & Abs', FULL = 'Run x Lift: Total Body';
const users = ['me', 'p1', 'p2', 'p3', 'p4'].map(n => testkit.createUser(db, `pop-${n}@test.local`, 'enc:pw', GYM));
const [me, p1, p2, p3, p4] = users;
const id = q => logs.searchExercises(me, q)[0].id;
const [curl, press, rowEx, plank] = [id('Dumbbell Bicep Curl'), id('Chest Press'), id('Supinated Dumbbell Row'), id('Plank')];
let n = 0;
const log = (user, name, ids, gym = GYM) => {
  const bookingId = `b${++n}`;
  history.upsertEntries(user, gym, [{ bookingId, eventId: bookingId, status: 'attended', startAt: `2020-01-${String(n).padStart(2, '0')}T10:00:00Z`, name, timeZone: 'UTC' }]);
  return logs.saveWorkout(user, { gymId: gym, bookingId, detailed: false, exercises: ids.map(e => ({ id: e, weight: 20 })) });
};
const target = () => { history.upsertEntries(me, GYM, [{ bookingId: 'target', eventId: 'target', status: 'attended', startAt: '2020-02-20T10:00:00Z', name: ARMS }]); return logs.classWorkout(me, GYM, 'target').suggestion; };

// Below the threshold: two other members is not enough, and the card has nothing to show.
log(p1, ARMS, [press, plank]); log(p2, ARMS, [press, plank]);
assert.equal(target(), null, 'two members never surface an exercise');
// One member logging it many times still counts once.
log(p1, ARMS, [press]); log(p1, ARMS, [press]);
assert.equal(target(), null, 'repeat logs by one member do not reach the threshold');

// Third distinct member: press now qualifies; plank (2 members) still does not.
log(p3, 'Run X Lift: Arms & Abs (60 min)', [press, curl]);
let s = target();
assert.deepEqual(s.popular, [{ id: press, name: s.popular[0].name }]);
assert.deepEqual(Object.keys(s.popular[0]).sort(), ['id', 'name'], 'no counts, ids or dates per exercise');
assert.deepEqual(s.exercises, [], 'the member has no own history yet');
assert.equal(s.source, null);

// A different class type and a different gym do not count toward this type.
log(p4, FULL, [curl]); log(p2, FULL, [curl]);
db.upsertUserGym(p4, 'jab-boxing', { gym_email: 'x@test.local', encrypted_password: 'enc:pw', priority: 200 });
log(p4, ARMS, [curl], 'jab-boxing');
assert.ok(!target().popular.some(e => e.id === curl), 'curl: 1 member of this type here, others elsewhere');
// Ranking: more members first.
log(p4, ARMS, [curl, rowEx]); log(p2, ARMS, [curl, rowEx]); log(p1, ARMS, [rowEx]);
log(p4, ARMS, [press]);
s = target();
const names = Object.fromEntries(s.popular.map(e => [e.id, e.name]));
const tied = [curl, rowEx].sort((a, b) => names[a].localeCompare(names[b]));
assert.deepEqual(s.popular.map(e => e.id), [press, ...tied], 'press (4 members) first, then the 3-member tie by name');

// The requester's own logs never count toward the threshold, and own exercises are not duplicated.
log(me, ARMS, [plank, press]);
s = target();
assert.ok(!s.popular.some(e => e.id === plank), 'my own log does not lift plank (2 others) over the threshold');
assert.ok(!s.popular.some(e => e.id === press), 'press is already in my own list');
assert.deepEqual(s.exercises.map(e => e.id).sort(), [plank, press].sort());

// No identity anywhere in the popular payload.
const json = JSON.stringify(s.popular);
assert.ok(!/"(user_?id|userId|memberRef|member_ref|email|count|n|startAt|weight)"/.test(json), 'only id and name keys');
assert.ok(!json.includes('pop-'), 'no emails');
// Three members' custom-named entries never appear (catalogue exercises only).
for (const u of [p1, p2, p3]) { const c = logs.addCustomExercise(u, 'Secret move'); log(u, ARMS, [c.id]); }
assert.ok(!target().popular.some(e => /secret/i.test(e.name)), 'custom exercises are never aggregated');
console.log('PASS workout popular: 3-member threshold, distinct members, class type and gym scoped, own logs excluded, no identity, catalogue only');
