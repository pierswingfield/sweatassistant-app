// Private user-entered training records. Gym unlink never deletes these records.
const crypto = require('crypto');
const { db } = require('./db');
const history = require('./class-history');
const catalog = require('./exercise-catalog/exercises.json');
const catalogById = new Map(catalog.map(e => [e.id, e]));
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const exerciseNames = exercise => [exercise.name, ...(exercise.aliases || [])];
const norm = s => String(s || '').trim().toLocaleLowerCase('en').replace(/\s+/g, ' ');
function searchExercises(userId, query = '') {
  const q = norm(query).slice(0,100);
  const custom = db.prepare('SELECT id,name FROM workout_custom_exercises WHERE user_id=?').all(userId).map(e=>({...e,equipment:null,custom:true}));
  return [...custom, ...catalog].filter(e => exerciseNames(e).some(name => norm(name).includes(q)));
}
function addCustomExercise(userId, name) {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 100 || /[\x00-\x1f]/.test(name)) fail('Invalid exercise name.');
  const clean = name.trim().replace(/\s+/g, ' ');
  return db.transaction(() => {
    const canonical = catalog.find(e => norm(e.name) === norm(clean))
      || catalog.find(e => (e.aliases || []).some(alias => norm(alias) === norm(clean)));
    const prior = db.prepare('SELECT id,name FROM workout_custom_exercises WHERE user_id=?').all(userId).find(e => norm(e.name) === norm(clean));
    if (prior) return { ...prior, custom: true };
    if (canonical) return canonical;
    const id = `custom:${crypto.randomUUID()}`;
    db.prepare('INSERT INTO workout_custom_exercises (id,user_id,name) VALUES (?,?,?)').run(id,userId,clean);
    return { id, name: clean, custom: true };
  }).immediate();
}
function readWorkout(userId,id) {
  const row=db.prepare('SELECT * FROM workout_logs WHERE id=? AND user_id=?').get(id,userId);
  if (!row) return null;
  const exercises=db.prepare('SELECT exercise_id AS id,exercise_name AS name,weight,unit,effort,sets,reps FROM workout_exercises WHERE workout_id=? ORDER BY position').all(id);
  const details = row.booking_id ? history.classForWorkout(userId, row.gym_id, row.booking_id) : null;
  const { discipline, instructorName, locationName, timeZone } = details || {};
  return {id:row.id,gymId:row.gym_id,classKey:row.class_key,className:row.class_name,startAt:row.start_at,discipline,instructorName,locationName,timeZone,detailed:!!row.detailed,updatedAt:row.updated_at,exercises};
}
function validateEntries(userId, entries, detailed) {
  if (!Array.isArray(entries) || entries.length>100) fail('Invalid exercises.');
  const seen=new Set();
  return entries.map(e=>{
    if (!e || typeof e.id!=='string' || seen.has(e.id)) fail('Invalid or duplicate exercise.'); seen.add(e.id);
    const source=catalogById.get(e.id) || db.prepare('SELECT id,name FROM workout_custom_exercises WHERE id=? AND user_id=?').get(e.id,userId);
    if (!source) fail('Unknown exercise.');
    const weight=e.weight == null ? null : e.weight;
    const effort=e.effort == null ? null : e.effort;
    const sets=e.sets == null ? null : e.sets, reps=e.reps == null ? null : e.reps;
    if (weight!==null && (typeof weight!=='number' || !Number.isFinite(weight) || weight<0 || weight>10000)) fail('Invalid weight.');
    if (effort!==null && (!Number.isInteger(effort) || effort<0 || effort>5)) fail('Invalid effort.');
    if (!['kg','lb'].includes(e.unit || 'kg')) fail('Invalid unit.');
    if ((sets!==null && (!Number.isInteger(sets) || sets<1 || sets>1000)) || (reps!==null && (!Number.isInteger(reps) || reps<1 || reps>1000))) fail('Invalid sets or reps.');
    if (!detailed && (sets!==null || reps!==null)) fail('Sets and reps require detailed mode.');
    return {id:e.id,name:source.name,weight,unit:e.unit || 'kg',effort,sets,reps};
  });
}
function saveWorkout(userId, input) {
  if (!input || typeof input.detailed!=='boolean') fail('Invalid workout.');
  const entries=validateEntries(userId,input.exercises,input.detailed);
  let cls;
  if (input.id) {
    const existing=db.prepare('SELECT * FROM workout_logs WHERE id=? AND user_id=?').get(input.id,userId);
    if (!existing) fail('Workout not found.',404);
    cls={gymId:existing.gym_id,bookingId:existing.booking_id,classKey:existing.class_key,name:existing.class_name,startAt:existing.start_at,startTs:existing.start_ts};
  } else {
    if (typeof input.gymId!=='string' || typeof input.bookingId!=='string') fail('Class is required.');
    cls=history.classForWorkout(userId,input.gymId,input.bookingId);
    if (!cls) fail('Class not found.',404);
  }
  return db.transaction(()=>{
    const old=db.prepare('SELECT id FROM workout_logs WHERE user_id=? AND gym_id=? AND (class_key=? OR booking_id=?) ORDER BY class_key=? DESC LIMIT 1').get(userId,cls.gymId,cls.classKey,cls.bookingId,cls.classKey);
    const id=old?.id || crypto.randomUUID();
    if (old) db.prepare('UPDATE workout_logs SET detailed=?,updated_at=? WHERE id=? AND user_id=?').run(input.detailed?1:0,new Date().toISOString(),id,userId);
    else db.prepare('INSERT INTO workout_logs (id,user_id,gym_id,class_key,booking_id,class_name,start_at,start_ts,detailed,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(id,userId,cls.gymId,cls.classKey,cls.bookingId,cls.name,cls.startAt,cls.startTs,input.detailed?1:0,new Date().toISOString());
    db.prepare('DELETE FROM workout_exercises WHERE workout_id=?').run(id);
    const add=db.prepare('INSERT INTO workout_exercises (workout_id,position,exercise_id,exercise_name,weight,unit,effort,sets,reps) VALUES (?,?,?,?,?,?,?,?,?)');
    entries.forEach((e,i)=>add.run(id,i,e.id,e.name,e.weight,e.unit,e.effort,e.sets,e.reps));
    return readWorkout(userId,id);
  }).immediate();
}
function listWorkouts(userId) { return db.prepare('SELECT id FROM workout_logs WHERE user_id=? ORDER BY start_ts DESC,id DESC LIMIT 200').all(userId).map(r=>readWorkout(userId,r.id)); }
function classWorkout(userId,gymId,bookingId) {
  if (typeof gymId !== 'string' || typeof bookingId !== 'string') fail('Class is required.');
  const cls=history.classForWorkout(userId,gymId,bookingId); if (!cls) fail('Class not found.',404);
  const existing=db.prepare('SELECT id FROM workout_logs WHERE user_id=? AND gym_id=? AND (class_key=? OR booking_id=?) ORDER BY class_key=? DESC LIMIT 1').get(userId,gymId,cls.classKey,cls.bookingId,cls.classKey);
  if (existing) return {workout:readWorkout(userId,existing.id),suggestion:null};
  const candidates=db.prepare('SELECT id,class_name FROM workout_logs WHERE user_id=? AND gym_id=? AND start_ts<? AND start_ts>=? ORDER BY start_ts DESC,id DESC').all(userId,gymId,cls.startTs,cls.startTs-28*864e5);
  const match=candidates.find(x=>norm(x.class_name)===norm(cls.name));
  const previous=match ? readWorkout(userId,match.id) : null;
  return {workout:null,suggestion:previous ? {exercises:previous.exercises.map(e=>({id:e.id,name:e.name,hint:{weight:e.weight,unit:e.unit,effort:e.effort,sets:e.sets,reps:e.reps}}))} : null};
}
function exerciseHistory(userId,id) {
  const rows=db.prepare(`SELECT l.id,l.gym_id,l.start_at,l.start_ts,l.detailed,e.weight,e.unit,e.effort,e.sets,e.reps
    FROM workout_exercises e JOIN workout_logs l ON l.id=e.workout_id WHERE l.user_id=? AND e.exercise_id=? ORDER BY l.start_ts DESC,l.id DESC`).all(userId,id);
  const latest=rows.find(r=>r.weight!==null), prior=latest && rows.find(r=>r.id!==latest.id && r.start_ts<latest.start_ts && r.start_ts>=latest.start_ts-28*864e5 && r.weight!==null && r.unit===latest.unit && r.detailed===latest.detailed && (!latest.detailed || (r.reps!==null && r.reps===latest.reps)));
  const heaviestByUnit = {};
  for (const row of rows) if (row.weight !== null) heaviestByUnit[row.unit] = Math.max(heaviestByUnit[row.unit] ?? -Infinity, row.weight);
  return {entries:rows.map(r=>({workoutId:r.id,gymId:r.gym_id,startAt:r.start_at,detailed:!!r.detailed,weight:r.weight,unit:r.unit,effort:r.effort,sets:r.sets,reps:r.reps})),
    classCount:rows.length, latestWeight:latest ? {weight:latest.weight,unit:latest.unit} : null, heaviestByUnit,
    trend:latest && prior && latest.weight>prior.weight ? {increase:latest.weight-prior.weight,unit:latest.unit,baselineAt:prior.start_at} : null};
}
module.exports={searchExercises,addCustomExercise,saveWorkout,readWorkout,listWorkouts,classWorkout,exerciseHistory};
