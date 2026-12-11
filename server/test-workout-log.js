process.env.ENCRYPTION_KEY ||= 'a'.repeat(64); process.env.DB_PATH=':memory:';
const assert=require('node:assert/strict');const db=require('./db');const testkit=require('./testkit');const history=require('./class-history');const logs=require('./workout-log');
const a=testkit.createUser(db,'workout-a@test.local','enc:pw'), b=testkit.createUser(db,'workout-b@test.local','enc:pw');
const row=(id,date)=>({bookingId:id,eventId:id,status:'unconfirmed',startAt:date,name:'Lower Body',timeZone:'UTC',discipline:'Strength',instructorName:'Fixture Coach',locationName:'Fixture Studio'});
history.upsertEntries(a,'psycle-london',[row('one','2020-01-01T10:00:00Z'),row('two','2020-01-10T10:00:00Z'),row('three','2020-01-15T10:00:00Z')]);
const exercise=logs.searchExercises(a,'squat')[0]; assert.ok(exercise);
const catalog = logs.searchExercises(a);
assert.equal(catalog.length, 965);
assert.equal(new Set(catalog.map(entry => entry.id)).size, catalog.length);
assert.ok(catalog.every(entry => entry.primaryMuscle));
const { exerciseMatchRank } = require('../client/src/exercise-search.mjs');
for (const entry of catalog) {
  const word = entry.name.match(/[a-zA-Z]{4,}/) || entry.name.match(/[a-zA-Z]{3,}/);
  assert.ok(word, `cannot construct typo for ${entry.name}`);
  const index = word.index + 1;
  const typo = entry.name.slice(0, index) + entry.name.slice(index + 1);
  assert.ok(Number.isFinite(exerciseMatchRank(entry.name, typo)), `${entry.name} should match ${typo}`);
}
for (const [query, id] of [['paloff', 'Pallof_Press'], ['kneeling paloff press', 'Kneeling_Pallof_Press'], ['dumbel hip thrust', 'Dumbbell_Hip_Thrust'], ['dumbell wodd chop', 'Dumbbell_Wood_Chop']]) {
  assert.ok(logs.searchExercises(a, query).some(entry => entry.id === id), `${query} finds ${id}`);
}
assert.equal(logs.searchExercises(a, 'Pallof Press')[0].id, 'Pallof_Press', 'exact matches rank above typo matches');
assert.equal(logs.searchExercises(a, 'this has no plausible match').length, 0);
for (const variant of ['curtsy lunge', 'curtsey lunge', 'curtsy lunges', 'curtsey lunges']) {
  const [entry] = logs.searchExercises(a, variant);
  assert.deepEqual([entry.id, entry.name, entry.primaryMuscle], ['Curtsy_Lunge', 'Curtsy Lunge', 'quadriceps']);
}
for (const variant of ['Curtsy Lunge', '  CURTSEY   LUNGES ']) {
  assert.equal(logs.addCustomExercise(a, variant).id, 'Curtsy_Lunge');
}
assert.equal(logs.searchExercises(a).length, catalog.length, 'catalog names and aliases do not create custom duplicates');
assert.ok(logs.searchExercises(a, 'Crossover Reverse Lunge').every(entry => entry.id !== 'Curtsy_Lunge'));
for (const [query,id] of [['Chest Press','Dumbbell_Bench_Press'],['Chest Flyes','Dumbbell_Flyes'],['Narrow Chest Press','Close_Grip_Double_Dumbbell_Bench_Press'],['Supernated Dumbbell Row','Supinated_Dumbbell_Row'],['Humanmaker','Dumbbell_Man_Maker']]) {
  assert.equal(logs.searchExercises(a,query)[0]?.id,id,query);
}
assert.notEqual(logs.searchExercises(a,'Narrow Chest Press')[0].id,logs.searchExercises(a,'Narrow Floor Chest Press')[0].id);
assert.notEqual(logs.searchExercises(a,'Single Dumbbell Narrow Chest Press')[0].id,logs.searchExercises(a,'Narrow Chest Press')[0].id);
assert.ok(logs.searchExercises(a,'Chest Press').some(e=>e.id==='Barbell_Bench_Press_-_Medium_Grip' && e.equipment==='barbell'));
assert.ok(logs.searchExercises(a,'Bench Press').some(e=>e.id==='Dumbbell_Bench_Press' && e.equipment==='dumbbell'));
assert.equal(logs.searchExercises(a,'Barbell Pendlay Row')[0].equipment,'barbell');
assert.equal(logs.searchExercises(a,'Dumbbell Pendlay Row')[0].equipment,'dumbbell');
const custom=logs.addCustomExercise(a,'My private move');assert.equal(logs.addCustomExercise(a,'  my   private move ').id,custom.id);
assert.equal(logs.searchExercises(b,'My private move').length,0);
const save=(bookingId,weight,extra={})=>logs.saveWorkout(a,{gymId:'psycle-london',bookingId,detailed:false,exercises:[{id:exercise.id,weight,effort:0},...((extra.custom)?[{id:custom.id,weight:null}]:[])]});
const one=save('one',10,{custom:true});assert.equal(one.exercises[0].effort,0);assert.deepEqual([one.discipline,one.instructorName,one.locationName,one.timeZone],['Strength','Fixture Coach','Fixture Studio','UTC']);assert.equal(one.exercises[1].effort,null);
assert.equal(save('one',10).id,one.id);assert.equal(logs.readWorkout(b,one.id),null);
assert.throws(()=>logs.saveWorkout(b,{gymId:'psycle-london',bookingId:'one',detailed:false,exercises:[]}),e=>e.status===404);
assert.throws(()=>logs.saveWorkout(b,{gymId:'psycle-london',bookingId:'x',detailed:false,exercises:[{id:custom.id}]}));
const suggestion=logs.classWorkout(a,'psycle-london','two').suggestion;assert.equal(suggestion.exercises[0].id,exercise.id);assert.equal(suggestion.exercises[0].hint.weight,10);assert.equal(suggestion.exercises[0].count,1);assert.deepEqual([suggestion.source.className,suggestion.source.startAt],['Lower Body','2020-01-01T10:00:00Z']);assert.deepEqual(suggestion.source.exercises.map(e=>e.id),[exercise.id]);
const two=save('two',12);assert.equal(logs.exerciseHistory(a,exercise.id).trend.increase,2);
logs.saveWorkout(a,{gymId:'psycle-london',bookingId:'three',detailed:true,exercises:[{id:exercise.id,weight:15,sets:3,reps:8}]});
assert.equal(logs.exerciseHistory(a,exercise.id).trend,null);
assert.throws(()=>logs.saveWorkout(a,{id:two.id,detailed:false,exercises:[{id:exercise.id,effort:6}]}));
assert.equal(logs.readWorkout(a,two.id).exercises[0].weight,12);
history.upsertEntries(a,'psycle-london',[{bookingId:'no-event',status:'unconfirmed',startAt:'2020-01-20T10:00:00Z',name:'Lower Body'}]);
const fallback=save('no-event',8);
history.upsertEntries(a,'psycle-london',[{bookingId:'no-event',eventId:'later-event',status:'unconfirmed',startAt:'2020-01-20T10:00:00Z',name:'Lower Body'}]);
assert.equal(logs.classWorkout(a,'psycle-london','no-event').workout.id,fallback.id);
assert.equal(save('no-event',9).id,fallback.id);
db.db.prepare('DELETE FROM user_gyms WHERE user_id=? AND gym_id=?').run(a,'psycle-london');
assert.equal(logs.readWorkout(a,one.id).className,'Lower Body');
assert.equal(logs.saveWorkout(a,{id:one.id,detailed:false,exercises:[{id:exercise.id,effort:0}]}).exercises[0].effort,0);
db.deleteAllUserData(a);assert.equal(db.db.prepare('SELECT COUNT(*) n FROM workout_logs WHERE user_id=?').get(a).n,0);
console.log('PASS workouts: personal catalog, idempotent class identity, effort zero, privacy, suggestion, comparable trends, unlink retention and deletion');
