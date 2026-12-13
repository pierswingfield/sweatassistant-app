'use strict';
// Real scheduler clock with an in-memory queue; dispatch is explicitly fenced.
process.env.DB_PATH=':memory:';process.env.ENCRYPTION_KEY='a'.repeat(64);process.env.NODE_ENV='test';
const net=require('node:net');const deny=()=>{throw Error('network forbidden')};net.connect=net.createConnection=net.Socket.prototype.connect=deny;global.fetch=async()=>deny();
const assert=require('node:assert/strict'),{DateTime}=require('../../../server/node_modules/luxon'),db=require('../../../server/db'),kit=require('../../../server/testkit'),scheduler=require('../../../server/scheduler');
const gym='jab-boxing';db.db.prepare('UPDATE gyms SET enabled=1 WHERE id=?').run(gym);const uid=kit.createUser(db,'wake-local@example.invalid','x',gym);
const target=DateTime.utc().plus({seconds:2});for(let i=0;i<500;i++)db.addAutoBooking(uid,`event-${i}`,'Fixture','','','','2099-01-01T12:00:00Z',{},null,'Ride',target.toISO(),gym);
const actual=db.getPendingAutoBookings.bind(db);let observed=null,fenced=0;db.getPendingAutoBookings=()=>{if(Date.now()>=target.toMillis()){observed??=Date.now();fenced++;return []}return actual()};
assert.equal(scheduler.getNextReleaseInstant().toMillis(),target.toMillis());scheduler.scheduleReleaseWindow();
const watchdog=setTimeout(()=>{console.error('FAIL: scheduler did not reach target in time');process.exit(1)},4000);
const poll=setInterval(()=>{if(observed===null)return;clearTimeout(watchdog);clearInterval(poll);const late=observed-target.toMillis();assert(late>=0&&late<500);console.log(`wakeTargetRows=500 latenessMs=${late} dispatchFenceReads=${fenced} providerCalls=0 network=blocked provisionalSanity=PASS`);db.db.close();process.exit(0)},10);
