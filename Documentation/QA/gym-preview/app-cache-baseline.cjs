// Bounded local experiment: real schedule-cache + SQLite module; no HTTP routes or provider adapters.
// Node 22: node Documentation/QA/gym-preview/app-cache-baseline.cjs
'use strict';
process.env.DB_PATH = ':memory:';
process.env.ENCRYPTION_KEY = 'a'.repeat(64);
const net = require('node:net');
net.connect = net.createConnection = net.Socket.prototype.connect = () => { throw new Error('NETWORK BLOCKED'); };
const deny = () => { throw new Error('NETWORK BLOCKED'); };
for (const protocol of ['node:http','node:https']) { const h=require(protocol); h.request=h.get=deny; }
for (const method of ['lookup','resolve','resolve4','resolve6']) require('node:dns')[method]=deny;
global.fetch = async () => { throw new Error('NETWORK BLOCKED'); };
const assert = require('node:assert/strict');
const { performance, monitorEventLoopDelay } = require('node:perf_hooks');
const { createCache } = require('../../../server/schedule-cache');
const db = require('../../../server/db');
const count = 18, views = 10, perGym = 100, delayMs = 10;
const ids = Array.from({length:count}, (_,i)=>`fixture-${i}`);
for (const id of ids) db.db.prepare('INSERT INTO gyms (id,name,provider,enabled) VALUES (?,?,?,0)').run(id,id,'fixture');
const user = db.db.prepare("INSERT INTO users (email,encrypted_password,priority) VALUES ('scale@test.invalid','',200)").run().lastInsertRowid;
for (const id of ids) db.upsertUserGym(user,id,{});
const startAt = '2099-01-01T12:00:00Z';
let writes=performance.now();
for (const id of ids) db.replaceBookingCache(user,[{gymId:id,bookingId:'same-id',eventId:'same-event',startAt,className:id}],[id],{origin:'server'});
writes=performance.now()-writes;
const before=db.getBookingCacheAllGyms(user);assert.equal(before.length,count);assert.equal(new Set(before.map(x=>x.gym_id)).size,count);
db.replaceBookingCache(user,[],[ids[0]],{origin:'server'});
const after=db.getBookingCacheAllGyms(user);assert.equal(after.length,count-1);assert(!after.some(x=>x.gym_id===ids[0]));
async function scenario(linked) {
 const cache=createCache();let calls=0,active=0,peak=0;
 const fake=async(id)=>{calls++;active++;peak=Math.max(active,peak);await new Promise(r=>setTimeout(r,delayMs));active--;if(id==='fixture-4')throw Error('fixture failure');return Array.from({length:perGym},(_,n)=>({gymId:id,id:`shared-${n}`}));};
 const read=id=>cache.getOrFetch(`timetable|${id}|2099-01-01|2099-01-08`,()=>fake(id),{ttlMs:60000});
 const loop=monitorEventLoopDelay({resolution:1});loop.enable();const cpu=process.cpuUsage(),t=performance.now();
 const all=await Promise.all(Array.from({length:views},()=>Promise.allSettled(ids.slice(0,linked).map(read))));
 const ms=performance.now()-t,cpuMs=process.cpuUsage(cpu);loop.disable();const failures=all[0].filter(x=>x.status==='rejected').length;
 assert.equal(calls,linked);assert.equal(failures,linked>4?1:0);
 for(const batch of all)for(const [i,result] of batch.entries())if(result.status==='fulfilled')assert(result.value.every(x=>x.gymId===ids[i]));
 const warm=await Promise.allSettled(ids.slice(0,linked).filter(x=>x!=='fixture-4').map(read));assert(warm.every(x=>x.status==='fulfilled'));
 const stats=cache.getStats();assert.equal(stats.coalesced,linked*(views-1));
 console.log(`linked=${linked} views=${views} rows=${(linked-failures)*perGym} providerCalls=${calls} failureGyms=${failures} coalesced=${stats.coalesced} warmHits=${stats.hits} peakFakeConcurrency=${peak} elapsedMs=${ms.toFixed(2)} cpuMs=${((cpuMs.user+cpuMs.system)/1000).toFixed(2)} loopMaxMs=${(loop.max/1e6).toFixed(2)} rssMiB=${(process.memoryUsage().rss/1048576).toFixed(1)}`);
}
(async()=>{console.log(`sqlite=:memory: linked=${count} collidingBookingIds=${before.length} afterScopedClear=${after.length} writesMs=${writes.toFixed(2)} network=blocked`);for(const n of [0,1,5,18])await scenario(n);db.db.close()})().catch(e=>{console.error(e);process.exitCode=1});
