'use strict';
// Child-only fixture. Nothing here writes production config or contacts providers.
require('./loopback-only-preload.cjs');
const db=require('../../../server/db'),{getProvider}=require('../../../server/providers');
const uid=db.createAccount('route-local@example.invalid','local-test-password-123');
for(const gym of ['psycle-london','jab-boxing']){
 db.db.prepare('UPDATE gyms SET enabled=1 WHERE id=?').run(gym);
 db.upsertUserGym(uid,gym,{gym_email:'local@example.invalid',session_json:JSON.stringify({accessToken:'synthetic-token'})});
 const provider=getProvider(gym);provider.hasFreshnessStamps=()=>false;
 provider.fetchTimetable=async()=>{console.log(`FAKE_TIMETABLE ${gym}`);await new Promise(r=>setTimeout(r,30));if(gym==='jab-boxing'){const e=Error('fixture unavailable');e.status=503;throw e}return [{id:'collision-id',gymId:gym,name:'Fixture',startAt:'2099-01-01T12:00:00Z',releaseAt:'2098-12-01T12:00:00Z'}]};
}
