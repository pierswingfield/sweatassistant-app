process.env.ENCRYPTION_KEY ||= 'a'.repeat(64); process.env.DB_PATH=':memory:';process.env.NODE_ENV='test';process.env.JWT_SECRET='stats-fixture';
const assert=require('node:assert/strict'); const express=require('express'); const jwt=require('jsonwebtoken');
const db=require('./db'),kit=require('./testkit'),history=require('./class-history'),logs=require('./workout-log');
const NOW=Date.parse('2026-02-01T12:00:00Z');
const row=(bookingId,eventId,name,status,startAt)=>({bookingId,eventId,name,status,startAt,timeZone:'Europe/London'});
async function main(){
 const owner=kit.createUser(db,'exercise-stats-owner@test.local','enc:pw'),other=kit.createUser(db,'exercise-stats-other@test.local','enc:pw');
 db.linkGym(owner,'jab-boxing',{encryptedPassword:'enc:pw'}); db.linkGym(owner,'barrys-uk',{encryptedPassword:'enc:pw'});
 const jab=[row('a','a','TRAIN - Core & Glutes','attended','2026-01-10T09:00:00Z'),{...row('b','b','TRAIN - Core & Glutes','attended','2026-01-11T09:00:00Z'),discipline:'TRAIN'},row('no-log','no-log','TRAIN - Chest, Back, Arms','attended','2026-01-12T09:00:00Z'),row('uncertain','uncertain','TRAIN - Core & Glutes','unconfirmed','2026-01-13T09:00:00Z'),row('guest1','guest','TRAIN - Core & Glutes','attended','2026-01-14T09:00:00Z'),row('guest2','guest','TRAIN - Core & Glutes','unconfirmed','2026-01-14T09:00:00Z'),row('boxing','boxing','BOXING Core & Power','attended','2026-01-15T09:00:00Z'),{...row('guest-only','guest-only','TRAIN - Core & Glutes','attended','2026-01-16T09:00:00Z'),attendeeKind:'guest'},row('old','old','TRAIN - Core & Glutes','attended','2025-01-01T09:00:00Z'),row('cutoff','cutoff','TRAIN - Full Body Conditioning','attended',new Date(NOW-90*864e5).toISOString()),row('outside','outside','TRAIN - Full Body Conditioning','attended',new Date(NOW-90*864e5-1).toISOString())];
 history.upsertEntries(owner,'jab-boxing',jab);history.upsertEntries(other,'jab-boxing',[row('secret','secret','TRAIN - Core & Glutes','attended','2026-01-20T09:00:00Z')]);
 history.upsertEntries(owner,'jab-boxing',[row('guest-only','guest-only','TRAIN - Core & Glutes','attended','2026-01-16T09:00:00Z')]);
 assert.equal(history.listHistory(owner,'jab-boxing').find(x=>x.bookingId==='guest-only').attendeeKind,'guest','omitted provider identity cannot erase a known guest');
 history.upsertEntries(owner,'barrys-uk',[row('barry','barry','RUN x LIFT: Arms & Abs (50 min)','attended','2026-01-18T09:00:00Z'),row('unknown','unknown','Mystery Strength','attended','2026-01-19T09:00:00Z')]);
 const e=logs.searchExercises(owner,'Chest Press')[0]; const save=(bookingId,weight,unit)=>logs.saveWorkout(owner,{gymId:'jab-boxing',bookingId,detailed:false,exercises:[{id:e.id,weight,unit}]});
 save('a',10,'kg');save('b',20,'lb');save('uncertain',100,'kg');save('old',5,'kg');
 const all=logs.exerciseStats(owner,{now:NOW});assert.equal(all.days,90);assert.equal(all.exercises[0].workoutCount,4);assert.equal(all.exercises[0].points.length,3,'chart excludes logs outside 90 days');
 const core=all.classFocus.find(x=>x.gymId==='jab-boxing'&&x.key==='core-glutes');assert.equal(core.classCount,2);assert.equal(core.className,'TRAIN - Core & Glutes');assert.equal(core.startAt,'2026-01-11T09:00:00Z');assert.equal(core.discipline,'TRAIN');
 assert.equal(all.classFocus.find(x=>x.gymId==='jab-boxing'&&x.key==='chest-back-arms').classCount,1,'focus survives without a workout log');assert.equal(all.classFocus.find(x=>x.gymId==='jab-boxing'&&x.key==='chest-back-arms').loggedCount,0,'a focus with no logged workout reports loggedCount 0');assert.ok(core.loggedCount>0,'a focus with logged workouts counts them');
 assert.equal(all.classFocus.find(x=>x.gymId==='barrys-uk'&&x.key==='arms-abs').classCount,1);assert.equal(all.classFocus.find(x=>x.gymId==='jab-boxing'&&x.key==='full-body').classCount,1,'90-day cutoff is inclusive');assert.equal(all.classFocus.length,4);
 const scoped=logs.exerciseStats(owner,{now:NOW,gymId:'jab-boxing',focus:'core-glutes'});assert.equal(scoped.exercises[0].workoutCount,2);assert.equal(scoped.exercises[0].latestWeight.unit,'lb');assert.deepEqual(scoped.exercises[0].heaviestWeight,{weight:10,unit:'kg',weightKg:10});assert.equal(scoped.exercises[0].points.length,2);assert.equal(scoped.exercises[0].points[0].timeZone,'Europe/London');assert.equal(scoped.exercises[0].primaryMuscle,'chest');assert.equal(scoped.exercises[0].equipment,'dumbbell');
 assert.deepEqual(logs.exerciseStats(other,{now:NOW}).exercises,[]);assert.deepEqual(logs.exerciseStats(owner,{now:NOW,gymId:'jab-boxing',focus:'chest-back-arms'}).exercises,[]);
 const provider=require('./providers').getProvider('jab-boxing'),original=provider.request;
 provider.request=async()=>({ok:true,json:async()=>({results:[
  {id:'self',status:'check in',is_booked_for_me:true,class_session:{id:'1',name:'TRAIN - Core & Glutes',start_datetime:'2020-01-01T09:00:00Z'}},
  {id:'guest-flag',status:'check in',is_booked_for_me:false,class_session:{id:'2',name:'TRAIN - Core & Glutes',start_datetime:'2020-01-02T09:00:00Z'}},
  {id:'guest-email',status:'check in',guest_email:'guest@fixture.test',class_session:{id:'3',name:'TRAIN - Core & Glutes',start_datetime:'2020-01-03T09:00:00Z'}},
  {id:'legacy',status:'check in',class_session:{id:'4',name:'TRAIN - Core & Glutes',start_datetime:'2020-01-04T09:00:00Z'}}],links:{next:null}})});
 try {const mapped=await provider.listBookingHistory({accessToken:'fixture'});assert.deepEqual(mapped.map(r=>r.attendeeKind),['self','guest','guest',undefined]);}finally{provider.request=original;}
 const app=express();app.use('/api',require('./routes-normalized'));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));try{const url=`http://127.0.0.1:${server.address().port}/api/workouts/exercise-stats`;assert.equal((await fetch(url)).status,401);const res=await fetch(`${url}?userId=${owner}&gymId=jab-boxing`,{headers:{authorization:`Bearer ${jwt.sign({userId:other},process.env.JWT_SECRET)}`}});assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'private, no-store');assert.deepEqual((await res.json()).exercises,[]);}finally{await new Promise(r=>server.close(r))}
 db.db.prepare('DELETE FROM user_gyms WHERE user_id=? AND gym_id=?').run(owner,'jab-boxing');
 const afterUnlink=logs.exerciseStats(owner,{now:NOW});assert.ok(!afterUnlink.classFocus.some(x=>x.gymId==='jab-boxing'));assert.equal(afterUnlink.exercises[0].workoutCount,4,'user logs survive unlink');
 console.log('PASS private exercise stats: linked account scope, confirmed distinct class focus, empty groups, 90 days, filtered cards, mixed-unit comparison and authenticated endpoint');
}
main().then(()=>process.exit(0)).catch(e=>{console.error(e.message);process.exit(1)});
