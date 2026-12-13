'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net'),{spawn}=require('node:child_process'),assert=require('node:assert/strict'),{performance}=require('node:perf_hooks');
const root=path.resolve(__dirname,'../../..'),temp=fs.mkdtempSync(path.join(os.tmpdir(),'dibs-batch-a-'));let child,output='';const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function port(){return new Promise((resolve,reject)=>{const s=net.createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const n=s.address().port;s.close(()=>resolve(n))})})}
(async()=>{const n=await port(),base=`http://127.0.0.1:${n}`;child=spawn(process.execPath,['-r',path.join(__dirname,'batch-a-write-preload.cjs'),'server.js'],{cwd:path.join(root,'server'),env:{PATH:process.env.PATH,PORT:String(n),NODE_ENV:'test',DB_PATH:path.join(temp,'test.db'),JWT_SECRET:'local-only-jwt-secret',ENCRYPTION_KEY:'a'.repeat(64)},stdio:['ignore','pipe','pipe']});child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);let ready=false;for(let i=0;i<120;i++){if(child.exitCode!==null)throw Error(`child exited: ${output.slice(-400)}`);try{if((await fetch(base+'/api/config')).ok){ready=true;break}}catch{}await sleep(50)}assert(ready,'server startup timeout');
async function login(name){const r=await fetch(base+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:`${name}@fixture.invalid`,password:'fixture-local-password-123'})});assert.equal(r.status,200);return (await r.json()).token}
async function get(path,token,gym){return fetch(base+path,{headers:{authorization:`Bearer ${token}`,...(gym?{'x-gym-id':gym}:{})},signal:AbortSignal.timeout(5000)})}
const token=await login('batch-a'),other=await login('other');
async function post(route,t,id,body){return fetch(base+route,{method:'POST',headers:{authorization:`Bearer ${t}`,'x-gym-id':id,'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(5000)})}
for(const id of ['1rebel-uk','karve-london']){
 let r=await post('/api/book',token,id,{eventId:'success'});assert.equal(r.status,200);assert.equal((await r.json()).ok,true);
 r=await post('/api/book',token,id,{eventId:'ineligible'});assert.equal(r.status,403);assert.equal((await r.json()).code,'NOT_ELIGIBLE');
 r=await post('/api/book',token,id,{eventId:'failure'});assert.equal(r.status,409);assert.equal((await r.json()).code,'SPOT_UNAVAILABLE');
 r=await post('/api/book',token,id,{eventId:'foreign'});assert(r.status>=400);
 r=await post('/api/cancel',token,id,{bookingId:id+'-booked'});assert.equal(r.status,200);assert.equal((await r.json()).ok,true);
 r=await post('/api/cancel',token,id,{bookingId:id+'-foreign'});assert(r.status>=400);
 r=await post('/api/waitlist/join',token,id,{eventId:'success'});assert.equal(r.status,200);assert.equal((await r.json()).ok,true);
 r=await post('/api/waitlist/join',token,id,{eventId:'failure'});assert.equal(r.status,200);assert.equal((await r.json()).ok,false);
 r=await post('/api/waitlist/leave',token,id,{eventId:'same-class'});assert.equal(r.status,200);assert.equal((await r.json()).ok,true);
 r=await post('/api/waitlist/join',token,id,{eventId:'foreign'});assert(r.status>=400);
 console.log(`PASS ${id}: fake book, eligibility, errors, cancel, waitlist join/leave and region isolation`);
}
let r=await post('/api/book',other,'karve-london',{eventId:'success'});assert.equal(r.status,403);console.log('PASS account isolation: unlinked gym write forbidden');

})().catch(e=>{console.error('FAIL:',e.message);process.exitCode=1}).finally(async()=>{if(child){child.kill('SIGTERM');await Promise.race([new Promise(r=>child.once('exit',r)),sleep(1500)])}fs.rmSync(temp,{recursive:true,force:true})});
