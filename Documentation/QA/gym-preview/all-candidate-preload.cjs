'use strict';
// Child-only synthetic registry and provider factory. No shipped config/adapters modified.
require('./loopback-only-preload.cjs');
const fixtures=require('./all-candidate-fixtures.cjs');
const registry=require('../../../server/gyms.config');const example=registry.GYMS['jab-boxing'];
for(const id of Object.keys(registry.GYMS))delete registry.GYMS[id];
for(const f of fixtures)registry.GYMS[f.id]={...example,id:f.id,name:f.name,shortName:f.name,enabled:true,provider:'marianatek',devMock:undefined};
const db=require('../../../server/db');const passwords='fixture-local-password-123';
for(const [label,count] of [['zero',0],['one',1],['many',18]]){
 const uid=db.createAccount(`${label}@fixture.invalid`,passwords);
 for(const f of fixtures.slice(0,count))db.upsertUserGym(uid,f.id,{gym_email:'fixture@example.invalid',session_json:JSON.stringify({accessToken:'synthetic-token'})});
 if(label==='many')db.db.prepare('UPDATE user_gyms SET account_enabled=0 WHERE user_id=? AND gym_id=?').run(uid,fixtures[16].id);
}
const fake=new Map();for(const f of fixtures){const gym=registry.GYMS[f.id];fake.set(f.id,{gym,hasFreshnessStamps:()=>false,fetchTimetable:async()=>{await new Promise(r=>setTimeout(r,f.id===fixtures[14].id?80:10));if(f.id===fixtures[17].id){const e=Error('synthetic unavailable');e.status=503;throw e}return [{id:'same-event-id',gymId:f.id,name:`${f.name} synthetic class`,discipline:'Ride',startAt:'2099-01-01T12:00:00Z',releaseAt:'2098-12-01T12:00:00Z',timeZone:'Europe/London',locationId:'same-location-id'}]}})}
require('../../../server/providers').getProvider=id=>{if(!fake.has(id))throw Error('unknown synthetic gym');return fake.get(id)};
