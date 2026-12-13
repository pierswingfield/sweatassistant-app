'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net'),{spawn}=require('node:child_process'),assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const root=path.resolve(__dirname,'../../..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'dibs-batch-a-'));let child,output='';const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function port(){return new Promise((resolve,reject)=>{const s=net.createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const n=s.address().port;s.close(()=>resolve(n))})})}
(async()=>{const n=await port(),base=`http://127.0.0.1:${n}`;child=spawn(process.execPath,['-r',path.join(__dirname,'batch-a-account-preload.cjs'),'server.js'],{cwd:path.join(root,'server'),env:{PATH:process.env.PATH,PORT:String(n),NODE_ENV:'test',DB_PATH:path.join(temp,'test.db'),JWT_SECRET:'local-only-jwt-secret',ENCRYPTION_KEY:'a'.repeat(64)},stdio:['ignore','pipe','pipe']});child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);let ready=false;for(let i=0;i<120;i++){if(child.exitCode!==null)throw Error(`child exited: ${output.slice(-400)}`);try{if((await fetch(base+'/api/config')).ok){ready=true;break}}catch{}await sleep(50)}assert(ready,'server startup timeout');
async function login(name){const r=await fetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:`${name}@fixture.invalid`,password:'fixture-local-password-123'})});assert.equal(r.status,200);return (await r.json()).token}
async function get(path,token,gym){return fetch(base+path,{headers:{authorization:`Bearer ${token}`,...(gym?{'x-gym-id':gym}:{})},signal:AbortSignal.timeout(5000)})}
const token=await login('batch-a'), other=await login('other');
for(const id of ['1rebel-uk','karve-london']) {
 async function json(route,t=token){const res=await get(route,t,id);assert.equal(res.status,200,route+' '+id);return res.json()}
 let profile=await json('/api/profile');assert.equal(profile.id,id);assert.equal(profile.gymId,id);
 let credits=await json('/api/credits');
 assert.deepEqual(credits.credits.map((credit)=>[credit.id,credit.count]),[[id+'-credit',2],[id+'-second-credit',3]],id+' credits must include page two');
 const {membership}=await json('/api/membership');
 assert.equal(membership.id,id+'-active',id+' membership must include the active second page');
 let bookings=await json('/api/bookings');assert.equal(bookings.bookings.length,1);assert.equal(bookings.bookings[0].bookingId,id+'-booked');
 let waits=await json('/api/waitlists');assert.equal(waits.waitlists.length,1);assert.equal(waits.waitlists[0].bookingId,id+'-wait');
 let hist=await json('/api/history?days=3650');assert.equal(hist.gymId,id);assert.equal(hist.history.length,1);
 console.log(`PASS ${id}: real profile, paginated credits and membership, bookings, waitlist and history; foreign region excluded`);
}
let otherProfile=await get('/api/profile',other,'1rebel-uk');assert.equal(otherProfile.status,200);assert.equal((await otherProfile.json()).id,'other');let forbidden=await get('/api/profile',other,'karve-london');assert.equal(forbidden.status,403);console.log('PASS account isolation: independent session and unlinked gym forbidden');
const unsafeNext=await get('/api/credits',other,'1rebel-uk');
assert.equal(unsafeNext.status,500);
assert.match((await unsafeNext.json()).message,/Unsafe credit pagination link/i);
const interruptedToken=await login('interrupted');
const interruptedNext=await get('/api/credits',interruptedToken,'1rebel-uk');
assert.equal(interruptedNext.status,503);
assert.equal((await interruptedNext.json()).credits,undefined);
console.log('PASS pagination safety: foreign next rejected, failed page never returns a partial balance');

const enabled = await fetch(base + '/api/calendar/enable', { method: 'POST', headers: { authorization: `Bearer ${token}` } });
assert.equal(enabled.status, 200);
const { links } = await enabled.json();
const calendarPath = new URL(links.https).pathname;
let feed;
for (let attempt = 0; attempt < 100; attempt++) {
 const response = await fetch(base + calendarPath);
 assert.equal(response.status, 200);
 assert.match(response.headers.get('content-type'), /^text\/calendar/);
 feed = (await response.text()).replace(/\r\n[ \t]/g, '');
 if (feed.includes('CATEGORIES:1Rebel,') && feed.includes('CATEGORIES:KARVE,')) break;
 await sleep(50);
}
const uids = [...feed.matchAll(/^UID:(.+)$/gm)].map((match) => match[1].trim());
assert.equal(uids.length, 2, 'both confirmed reservations are present');
assert.equal(new Set(uids).size, 2, 'colliding provider class IDs must produce distinct calendar UIDs');
assert.ok(uids.some(uid => uid.includes('1rebel-uk:same-class@')));
assert.ok(uids.some(uid => uid.includes('karve-london:same-class@')));
console.log('PASS calendar feed: confirmed 1Rebel and KARVE reservations with matching provider class IDs have distinct UIDs');

})().catch(e=>{console.error('FAIL:',e.message);process.exitCode=1}).finally(async()=>{if(child){child.kill('SIGTERM');await Promise.race([new Promise(r=>child.once('exit',r)),sleep(1500)])}fs.rmSync(temp,{recursive:true,force:true})});
