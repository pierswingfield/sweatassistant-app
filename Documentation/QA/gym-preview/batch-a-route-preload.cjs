'use strict';
// Child process only: use real candidate configs/adapters with fake transport.
require('./loopback-only-preload.cjs');
const registry=require('../../../server/gyms.config');
const ids=['1rebel-uk','karve-london'];
for(const g of Object.values(registry.GYMS)) g.enabled=ids.includes(g.id);
const db=require('../../../server/db');
const uid=db.createAccount('batch-a@fixture.invalid','fixture-local-password-123');
for(const id of ids)db.upsertUserGym(uid,id,{gym_email:'fixture@example.invalid',session_json:JSON.stringify({accessToken:'synthetic-token'})});
const MT=require('../../../server/providers/marianatek');
MT.prototype.classListRequest=async function(path){
 const q=new URLSearchParams(path.split('?')[1]); if(q.get('region')!=='48541') throw Error('region missing');
 const make=(region)=>({id:'collision',name:'Synthetic',start_datetime:'2099-01-01T12:00:00Z',booking_start_datetime:'2098-12-01T12:00:00Z',class_type:{id:'type',name:'Synthetic',duration:45},classroom:{id:'room',name:'Room'},instructors:[],location:{id:'location',name:'Location',timezone:'Europe/London',region:{id:region}}});
 return {ok:true,status:200,headers:{get:()=>null},json:async()=>({results:[make('48541'),make('48542')],meta:{pagination:{pages:1}}})};
};
