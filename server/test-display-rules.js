// Per-gym display rules: class-name rules (Homerun "Base (X)") and instructor aliases (JAB).
const assert = require('assert');
const { applyClassNameRules, applyInstructorAlias } = require('./providers/display-rules');
const { makeEvent } = require('./providers/normalize');

let r = applyClassNameRules('homerun-london', 'Base (Upper Body)', 'Base (Upper Body)');
assert.deepStrictEqual(r, { name: 'Upper Body', discipline: 'Base' });
r = applyClassNameRules('homerun-london', 'Base (Lower Body)', 'Base (Lower Body)');
assert.strictEqual(r.name, 'Lower Body');
for (const n of ['Speed', 'Endurance', 'Speed (Fast)', 'Base']) {
  assert.deepStrictEqual(applyClassNameRules('homerun-london', n, n), { name: n, discipline: n }, n);
}
assert.deepStrictEqual(applyClassNameRules('psycle-london', 'Base (X)', 'Base (X)'), { name: 'Base (X)', discipline: 'Base (X)' });
assert.deepStrictEqual(applyClassNameRules(undefined, 'a', 'b'), { name: 'a', discipline: 'b' });

for (const n of ['Luis Javier Pareja Munoz', 'Luis Javier Pareja Muñoz', ' luis  javier pareja MUÑOZ ']) {
  assert.strictEqual(applyInstructorAlias('jab-boxing', n), 'Luis Javier', n);
}
assert.strictEqual(applyInstructorAlias('jab-boxing', 'Someone Else'), 'Someone Else');
assert.strictEqual(applyInstructorAlias('psycle-london', 'Luis Javier Pareja Munoz'), 'Luis Javier Pareja Munoz');

const ev = makeEvent({ id: 1, gymId: 'homerun-london', name: 'Base (Upper Body)', discipline: 'Base (Upper Body)', instructors: [] });
assert.strictEqual(ev.name, 'Upper Body'); assert.strictEqual(ev.discipline, 'Base');
const ev2 = makeEvent({ id: 2, gymId: 'jab-boxing', name: 'x', discipline: 'y', instructors: [{ id: 1, name: 'Luis Javier Pareja Muñoz' }] });
assert.strictEqual(ev2.instructors[0].name, 'Luis Javier');

// Psycle publishes "MOVEMENT & WELLNESS"; one sentence-case discipline everywhere. Other groups are untouched.
assert.strictEqual(applyClassNameRules('psycle-london', 'Mobility Flow 40', 'MOVEMENT & WELLNESS').discipline, 'Wellness');
assert.strictEqual(applyClassNameRules('psycle-london', 'Ride 45', 'Ride').discipline, 'Ride');
assert.strictEqual(applyClassNameRules('homerun-london', 'x', 'MOVEMENT & WELLNESS').discipline, 'MOVEMENT & WELLNESS');
const { studioXStretch } = require('./providers/spot-map');
const { getGymConfig } = require('./gyms.config');
const jab = getGymConfig('jab-boxing');
assert.ok(studioXStretch(jab, { id: '6482' }) > 1 && studioXStretch(jab, { id: '6482' }) <= 1.5);
assert.strictEqual(studioXStretch(jab, { id: '6481' }), 1);
assert.strictEqual(studioXStretch(getGymConfig('aarmy'), { id: '6184' }), 1);
// JAB Fundamentals levels: the chip says "Fundamentals", so the class name is just the level.
assert.deepStrictEqual(applyClassNameRules('jab-boxing', 'Beginners Fundamentals', 'Beginners Fundamentals'), { name: 'Beginner', discipline: 'Fundamentals' });
assert.deepStrictEqual(applyClassNameRules('jab-boxing', 'Advanced Fundamentals', 'Advanced Fundamentals'), { name: 'Advanced', discipline: 'Fundamentals' });
assert.deepStrictEqual(applyClassNameRules('jab-boxing', 'BOXING Fundamentals', 'BOXING Fundamentals'), { name: 'BOXING Fundamentals', discipline: 'Fundamentals' });
assert.strictEqual(makeEvent({ id: 3, gymId: 'jab-boxing', name: 'Advanced Fundamentals', discipline: 'Advanced Fundamentals', instructors: [] }).name, 'Advanced');
assert.strictEqual(applyClassNameRules('psycle-london', 'Beginners Fundamentals', 'x').name, 'Beginners Fundamentals');
console.log('display-rules: ok');

// Gym expansion: map observed class types without discarding branded names or levels.
assert.deepStrictEqual(applyClassNameRules('karve-london', 'KARVE Advance', 'KARVE'), { name: 'KARVE Advanced', discipline: 'Transformer' });
assert.deepStrictEqual(applyClassNameRules('karve-london', 'KARVE Advanced', 'KARVE'), { name: 'KARVE Advanced', discipline: 'Transformer' });
for (const [source, expected] of [['RUMBLE', 'Boxing'], ['RESHAPE REPS', 'Conditioning'], ['RESET 60', 'Recovery'], ['RADIATE RHYTHM', 'Infrared']]) {
  assert.deepStrictEqual(applyClassNameRules('1rebel-uk', source, source), { name: source, discipline: expected });
}
assert.deepStrictEqual(applyClassNameRules('jab-boxing', 'RESET', 'RESET'), { name: 'RESET', discipline: 'RESET' });
