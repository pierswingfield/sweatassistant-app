// Suggested exercises by class type: the member's OWN history only, ranked by how many of their
// workouts of that class type include the exercise, with the most recent use breaking ties.
process.env.ENCRYPTION_KEY ||= 'a'.repeat(64); process.env.DB_PATH = ':memory:';
const assert = require('node:assert/strict');
const db = require('./db'); const testkit = require('./testkit'); const history = require('./class-history'); const logs = require('./workout-log');

const GYM = 'barrys-uk';
const a = testkit.createUser(db, 'sugg-a@test.local', 'enc:pw', GYM);
const b = testkit.createUser(db, 'sugg-b@test.local', 'enc:pw', GYM);
db.upsertUserGym(a, 'jab-boxing', { gym_email: 'sugg-a@test.local', encrypted_password: 'enc:pw', priority: 200 });
const row = (id, date, name) => ({ bookingId: id, eventId: id, status: 'attended', startAt: date, name, timeZone: 'UTC', discipline: 'Strength' });
const ARMS = 'Run x Lift: Arms & Abs', ARMS_60 = 'Run X Lift: Arms & Abs (60 min)', FULL = 'Run x Lift: Total Body';
const id = q => logs.searchExercises(a, q)[0].id;
const [curl, press, row1, squat] = [id('Dumbbell Bicep Curl'), id('Chest Press'), id('Supinated Dumbbell Row'), id('squat')];
const save = (user, gym, bookingId, ids, weight = 10) => logs.saveWorkout(user, { gymId: gym, bookingId, detailed: false, exercises: ids.map(e => ({ id: e, weight })) });

// Nothing logged yet: no suggestion at all (the client then shows nothing).
history.upsertEntries(a, GYM, [row('new', '2020-03-01T10:00:00Z', ARMS)]);
assert.equal(logs.classWorkout(a, GYM, 'new').suggestion, null);

history.upsertEntries(a, GYM, [
  row('w1', '2020-01-01T10:00:00Z', ARMS), row('w2', '2020-01-08T10:00:00Z', ARMS_60), row('w3', '2020-01-15T10:00:00Z', ARMS),
  row('other-type', '2020-02-20T10:00:00Z', FULL),
]);
save(a, GYM, 'w1', [curl, press]);
save(a, GYM, 'w2', [curl, row1], 12);
save(a, GYM, 'w3', [press, curl, squat], 14); // counts: curl 3, press 2, squat 1, row 1
save(a, GYM, 'other-type', [squat, row1, press]); // a different class type must not count
// Another member's history for the same gym and class type must never leak in.
history.upsertEntries(b, GYM, [row('b1', '2020-02-01T10:00:00Z', ARMS), row('b2', '2020-02-02T10:00:00Z', ARMS)]);
save(b, GYM, 'b1', [squat]); save(b, GYM, 'b2', [squat]);
// The same class name at another gym is a different class type.
history.upsertEntries(a, 'jab-boxing', [row('j1', '2020-02-05T10:00:00Z', ARMS)]);
save(a, 'jab-boxing', 'j1', [row1]);

const s = logs.classWorkout(a, GYM, 'new').suggestion;
assert.equal(s.label, 'Arms & abs', 'focus label from the gym config groups the 60-min variant');
assert.deepEqual(s.exercises.map(e => [e.id, e.count]), [[curl, 3], [press, 2], [squat, 1], [row1, 1]],
  'frequency first; squat (w3, newer) beats row (w2) on recency');
assert.equal(s.exercises[0].hint.weight, 14, 'hint carries the latest values');
assert.equal(s.exercises.find(e => e.id === row1).hint.weight, 12);
assert.deepEqual(s.source.exercises.map(e => e.id), [press, curl, squat], 'source is the latest same-type workout, in its order');
assert.equal(s.source.startAt, '2020-01-15T10:00:00Z');
assert.ok(!s.exercises.some(e => e.count > 3), 'member B rows are not counted');

// Editing an existing workout excludes that workout's own entries from the ranking.
const w3 = logs.classWorkout(a, GYM, 'w3');
assert.ok(w3.workout);
assert.deepEqual(w3.suggestion.exercises.map(e => [e.id, e.count]), [[curl, 2], [row1, 1], [press, 1]]);
assert.deepEqual(logs.workoutSuggestions(a, w3.workout.id), w3.suggestion);
assert.throws(() => logs.workoutSuggestions(b, w3.workout.id), e => e.status === 404, 'another member cannot read suggestions for my workout');

// Member B gets only their own: one exercise, two workouts.
history.upsertEntries(b, GYM, [row('b-new', '2020-03-02T10:00:00Z', ARMS)]);
assert.deepEqual(logs.classWorkout(b, GYM, 'b-new').suggestion.exercises.map(e => [e.id, e.count]), [[squat, 2]]);

// A class with no configured focus is typed by its cleaned title.
history.upsertEntries(a, 'jab-boxing', [row('j2', '2020-03-01T10:00:00Z', 'run x lift:  arms & abs')]);
assert.deepEqual(logs.classWorkout(a, 'jab-boxing', 'j2').suggestion.exercises.map(e => e.id), [row1]);
assert.equal(logs.classWorkout(a, 'jab-boxing', 'j2').suggestion.label, null);

console.log('PASS workout suggestions: own history only, class-type grouping, frequency then recency, edit excludes itself, empty is null');
