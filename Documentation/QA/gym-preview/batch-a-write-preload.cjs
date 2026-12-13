'use strict';
// Child process only: use real candidate configs/adapters with fake transport.
require('./loopback-only-preload.cjs');
const registry=require('../../../server/gyms.config');
const ids=['1rebel-uk','karve-london'];
for(const g of Object.values(registry.GYMS)) g.enabled=ids.includes(g.id);
const db=require('../../../server/db');
const uid=db.createAccount('batch-a@fixture.invalid','fixture-local-password-123');
for(const id of ids)db.upsertUserGym(uid,id,{gym_email:'fixture@example.invalid',session_json:JSON.stringify({accessToken:'synthetic-'+id})});
const other=db.createAccount('other@fixture.invalid','fixture-local-password-123');
db.upsertUserGym(other,'1rebel-uk',{gym_email:'other@fixture.invalid',session_json:JSON.stringify({accessToken:'other-1rebel-uk'})});
const MT=require('../../../server/providers/marianatek');
MT.prototype.classListRequest=async function(path){
 const q=new URLSearchParams(path.split('?')[1]); if(q.get('region')!=='48541') throw Error('region missing');
 const make=(region)=>({id:'collision',name:'Synthetic',start_datetime:'2099-01-01T12:00:00Z',booking_start_datetime:'2098-12-01T12:00:00Z',class_type:{id:'type',name:'Synthetic',duration:45},classroom:{id:'room',name:'Room'},instructors:[],location:{id:'location',name:'Location',timezone:'Europe/London',region:{id:region}}});
 return {ok:true,status:200,headers:{get:()=>null},json:async()=>({results:[make('48541'),make('48542')],meta:{pagination:{pages:1}}})};
};

MT.prototype._reservationClassEvents=async()=>new Map();
MT.prototype.request=async function(path,opts={}) {
 const token=opts.token || ''; if(!token.endsWith(this.gymId)) throw Error('synthetic session leaked across gyms');
 const other=token.startsWith('other-'); const prefix=other?'other':this.gymId;
 const event=(region,date)=>({id:'same-class',name:'Fixture',start_datetime:date,booking_start_datetime:'2020-01-01T00:00:00Z',class_type:{id:'type',name:'Fixture',duration:45},classroom:{id:'room',name:'Room'},instructors:[],location:{id:'location',name:'Location',timezone:'Europe/London',region:{id:region}}});
 const reservation=(id,kind,region,date,status='pending')=>({id:prefix+'-'+id,reservation_type:kind,status,class_session:event(region,date)});
 let body; if(path==='/me/account') body={id:prefix,first_name:'Fixture'};
 else if(path==='/me/credits') body={results:[{id:prefix+'-credit',name:prefix+' credits',count:2}]};
 else if(path==='/me/memberships') body={results:[]};
 else if(path.includes('is_upcoming=false')) body={results:[reservation('past','standard','48541','2026-01-01T12:00:00Z','check in')]};
 else if(path.includes('/me/reservations?')) body={results:[reservation('booked','standard','48541','2099-01-01T12:00:00Z'),reservation('wait','waitlist','48541','2099-01-01T12:00:00Z'),reservation('foreign','standard','48542','2099-01-01T12:00:00Z')]};
 else throw Error('unexpected synthetic request '+path);
 return {ok:true,status:200,headers:{get:()=>null},json:async()=>body};
};
const accountRequest=MT.prototype.request;
MT.prototype.request=async function(path,opts={}){
 const respond=(ok,status,data)=>({ok,status,headers:{get:()=>null},json:async()=>data});
 if(path.startsWith('/classes/') && !path.endsWith('/payment_options')) {
  const id=path.split('/')[2];return respond(true,200,{id,name:'Synthetic',start_datetime:'2099-01-01T12:00:00Z',booking_start_datetime:'2098-12-01T12:00:00Z',class_type:{id:'t',name:'Fixture',duration:45},classroom:{id:'r',name:'Room'},instructors:[],location:{id:'l',name:'Location',timezone:'Europe/London',region:{id:id==='foreign'?'48542':'48541'}}});
 }
 if(path.endsWith('/payment_options'))return respond(true,200,{user_payment_options:path.includes('/ineligible/')?[]:[{id:'fake-payment'}],guest_payment_options:[]});
 if(path==='/me/reservations' && opts.method==='POST')return opts.body.class_session.id==='failure'?respond(false,409,{detail:'spot unavailable'}):respond(true,201,{id:'fake-booking'});
 if(path.includes('/cancel') && opts.method==='POST')return respond(true,200,{});
 return accountRequest.call(this,path,opts);
};
