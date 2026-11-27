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
  const rows = [...custom, ...catalog];
  if (!q) return rows;
  const score = e => {
    const names = exerciseNames(e).map(norm);
    if (names[0] === q) return 0;
    if (names.slice(1).includes(q)) return 1;
    if (names[0].startsWith(q)) return 2;
    if (names.slice(1).some(name => name.startsWith(q))) return 3;
    return names.some(name => name.includes(q)) ? 4 : Infinity;
  };
  return rows.map(e => ({ e, rank: score(e) })).filter(x => Number.isFinite(x.rank))
    .sort((a,b) => a.rank-b.rank || a.e.name.localeCompare(b.e.name) || a.e.id.localeCompare(b.e.id)).map(x => x.e);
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
  return {workout:null,suggestion:previous ? {source:{className:previous.className,startAt:previous.startAt},exercises:previous.exercises.map(e=>({id:e.id,name:e.name,hint:{weight:e.weight,unit:e.unit,effort:e.effort,sets:e.sets,reps:e.reps}}))} : null};
}
/** Private all-exercise cards and confirmed, gym-configured class-focus counts. */
function exerciseStats(userId, { gymId, focus, now = Date.now() } = {}) {
  if ((gymId != null && typeof gymId !== 'string') || (focus != null && typeof focus !== 'string')) fail('Invalid exercise stats filter.');
  const eligible = history.strengthFocusHistory(userId,{now});
  const groups = new Map();
  for (const c of eligible) {
    const key = JSON.stringify([c.gymId,c.focus]);
    if (!groups.has(key)) groups.set(key,{gymId:c.gymId,key:c.focus,label:c.label,className:c.className,discipline:c.discipline,startAt:c.startAt,timeZone:c.timeZone,classCount:0,loggedCount:0});
    groups.get(key).classCount++;
  }
  const classFocus = [...groups.values()].sort((a,b)=>a.gymId.localeCompare(b.gymId)||a.label.localeCompare(b.label)||a.key.localeCompare(b.key));
  const selected = eligible.filter(c=>(!gymId || c.gymId===gymId) && (!focus || c.focus===focus));
  const byClass = new Map(selected.map(c=>[JSON.stringify([c.gymId,c.classKey]),c]));
  const byBooking = new Map(selected.map(c=>[JSON.stringify([c.gymId,c.bookingId]),c]));
  const filtered = !!(gymId || focus);
  const rows = db.prepare(`SELECT l.id AS workout_id,l.gym_id,l.class_key,l.booking_id,l.start_at,l.start_ts,l.detailed,
      e.exercise_id,e.exercise_name,e.weight,e.unit,e.effort,e.sets,e.reps
    FROM workout_logs l JOIN workout_exercises e ON e.workout_id=l.id
    WHERE l.user_id=? ORDER BY l.start_ts DESC,l.id DESC,e.position`).all(userId);
  const cards = new Map(), workoutZones = new Map(), loggedWorkouts = new Set();
  // loggedCount: logged workouts per focus, so the client never offers a focus page that would be empty.
  const anyClass = new Map(eligible.map(c=>[JSON.stringify([c.gymId,c.classKey]),c]));
  const anyBooking = new Map(eligible.map(c=>[JSON.stringify([c.gymId,c.bookingId]),c]));
  for (const r of rows) {
    if (loggedWorkouts.has(r.workout_id)) continue;
    loggedWorkouts.add(r.workout_id);
    const c = anyClass.get(JSON.stringify([r.gym_id,r.class_key])) || (r.booking_id && anyBooking.get(JSON.stringify([r.gym_id,r.booking_id])));
    if (c) groups.get(JSON.stringify([c.gymId,c.focus])).loggedCount++;
  }
  for (const r of rows) {
    const cls = byClass.get(JSON.stringify([r.gym_id,r.class_key])) || (r.booking_id && byBooking.get(JSON.stringify([r.gym_id,r.booking_id])));
    if (filtered && !cls) continue;
    let card = cards.get(r.exercise_id);
    if (!card) {
      const definition = catalogById.get(r.exercise_id);
      card={id:r.exercise_id,name:r.exercise_name,primaryMuscle:definition?.primaryMuscle || 'other',equipment:definition?.equipment || null,workoutCount:0,latestWeight:null,heaviestWeight:null,heaviestByUnit:{},points:[]};
      cards.set(r.exercise_id,card);
    }
    card.workoutCount++;
    if (r.weight == null) continue;
    const weightKg = r.unit === 'lb' ? r.weight * 0.45359237 : r.weight;
    const reading = {weight:r.weight,unit:r.unit,weightKg};
    if (!card.latestWeight) card.latestWeight=reading;
    if (!card.heaviestWeight || weightKg>card.heaviestWeight.weightKg) card.heaviestWeight=reading;
    card.heaviestByUnit[r.unit] = Math.max(card.heaviestByUnit[r.unit] ?? -Infinity,r.weight);
    if (r.start_ts>=now-90*864e5 && r.start_ts<now) {
      if (!workoutZones.has(r.workout_id)) {
        const details = cls || (r.booking_id && history.classForWorkout(userId,r.gym_id,r.booking_id));
        workoutZones.set(r.workout_id, details?.timeZone || require('./providers/timezone').zoneOfGym(r.gym_id));
      }
      card.points.push({workoutId:r.workout_id,gymId:r.gym_id,startAt:r.start_at,timeZone:workoutZones.get(r.workout_id),...reading,effort:r.effort,sets:r.sets,reps:r.reps,detailed:!!r.detailed});
    }
  }
  const exercises = [...cards.values()].sort((a,b)=>b.workoutCount-a.workoutCount||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
  for (const card of exercises) card.points.reverse();
  return {days:90,asOf:new Date(now).toISOString(),classFocus,exercises};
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
module.exports={searchExercises,addCustomExercise,saveWorkout,readWorkout,listWorkouts,classWorkout,exerciseHistory,exerciseStats};
