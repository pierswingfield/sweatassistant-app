process.env.ENCRYPTION_KEY ||= 'a'.repeat(64);process.env.DB_PATH=':memory:';process.env.JWT_SECRET='feature-http-test';process.env.NODE_ENV='test';
const assert=require('node:assert/strict');const express=require('express');const jwt=require('jsonwebtoken');const db=require('./db');const teams=require('./teams');const sharing=require('./team-sharing');const history=require('./class-history');const push=require('./push');
async function main(){
 const user=email=>db.db.prepare("INSERT INTO users (email,encrypted_password,priority) VALUES (?,'',200)").run(email).lastInsertRowid;
 const a=user('http-a@test.local'),b=user('http-b@test.local'); db.upsertUserGym(a,'psycle-london',{});
 const {team,inviteToken}=teams.createTeam(a,{name:'HTTP Team',share:sharing.defaultShare()});const r=teams.requestJoin(b,inviteToken,sharing.defaultShare());teams.decideRequest(a,team.id,r.requestId,'approve');teams.setPokeAlerts(b,team.id,true);
 history.upsertEntries(a,'psycle-london',[{bookingId:'class',eventId:'class',status:'unconfirmed',startAt:'2020-01-01T10:00:00Z',name:'Workout'}]);
 let attempts=0;push.sendNotification=async()=>{attempts++;throw Error('simulated transport failure');};
 const app=express();app.use(express.json());app.use('/api',require('./teams-routes').router);app.use('/api',require('./routes-normalized'));const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base=`http://127.0.0.1:${server.address().port}/api`;
 const auth=id=>({authorization:`Bearer ${jwt.sign({userId:id},process.env.JWT_SECRET)}`,'content-type':'application/json'});
 try {
  assert.equal((await fetch(`${base}/workouts`)).status,401);
  const query=await fetch(`${base}/exercises?q=squat`,{headers:auth(a)});assert.equal(query.status,200);assert.equal(query.headers.get('cache-control'),'private, no-store');const exercise=(await query.json()).exercises[0];
  const created=await fetch(`${base}/workouts`,{method:'POST',headers:auth(a),body:JSON.stringify({gymId:'psycle-london',bookingId:'class',detailed:false,exercises:[{id:exercise.id,effort:0}]})});assert.equal(created.status,200);const workout=await created.json();assert.equal(workout.exercises[0].effort,0);
  assert.equal((await fetch(`${base}/workouts/${workout.id}`,{headers:auth(b)})).status,404);
  const data={requestKey:'http-test-key-1234',sticker:'good-luck'};const url=`${base}/teams/${team.id}/pokes`;
  const first=await fetch(url,{method:'POST',headers:auth(a),body:JSON.stringify(data)});assert.equal(first.status,200);const sent=await first.json();await new Promise(r=>setTimeout(r,20));assert.equal(attempts,1);
  const retry=await fetch(url,{method:'POST',headers:auth(a),body:JSON.stringify(data)});assert.equal((await retry.json()).poke.id,sent.poke.id);await new Promise(r=>setTimeout(r,20));assert.equal(attempts,1);
  const limited=await fetch(url,{method:'POST',headers:auth(a),body:JSON.stringify({...data,requestKey:'http-test-key-5678'})});assert.equal(limited.status,429);assert.ok((await limited.json()).nextAvailableAt);
  const inbox=await fetch(`${base}/teams/pokes/active`,{headers:auth(b)});assert.equal((await inbox.json()).pokes.length,1);
 } finally {await new Promise(r=>server.close(r));}
 console.log('PASS HTTP: authentication, private workouts, effort zero, poke idempotency and failed push at-most-once');
}
main().then(()=>process.exit(0)).catch(e=>{console.error(e.message);process.exit(1)});
