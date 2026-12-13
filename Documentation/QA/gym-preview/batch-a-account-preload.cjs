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
const interrupted=db.createAccount('interrupted@fixture.invalid','fixture-local-password-123');
db.upsertUserGym(interrupted,'1rebel-uk',{gym_email:'interrupted@fixture.invalid',session_json:JSON.stringify({accessToken:'interrupted-1rebel-uk'})});
const MT=require('../../../server/providers/marianatek');
const browserFixture = process.env.BATCH_A_BROWSER_FIXTURE === '1';
const fixtureDate = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
const fixtureRelease = new Date(Date.now() + 3600_000).toISOString();
function browserClass(gymId) {
 const pickSpot = gymId === '1rebel-uk';
 const name = pickSpot ? 'RUMBLE' : 'KARVE Advanced';
 const typeName = pickSpot ? 'RUMBLE' : 'KARVE';
 const seatType = { name: 'Reformer', is_primary: true };
 return {
  id: 'collision', name, start_date: fixtureDate, start_datetime: fixtureDate + 'T12:00:00Z',
  booking_start_datetime: fixtureRelease, class_type: { id: 'type', name: typeName, duration: 45 },
  classroom: { id: 'room', name: 'Shared fixture room' }, instructors: [],
  location: { id: 'location', name: 'Shared fixture location', timezone: 'Europe/London', region: { id: '48541' } },
  layout_format: pickSpot ? 'pick-a-spot' : 'first-come-first-serve',
  layout: pickSpot ? { spots: [
   { id: 'seat-1', name: '1', x_position: 1, y_position: 1, is_available: true, spot_type: seatType },
   { id: 'seat-2', name: '2', x_position: 2, y_position: 1, is_available: true, spot_type: seatType },
  ] } : null,
 };
}
MT.prototype.classListRequest=async function(path){
 const q=new URLSearchParams(path.split('?')[1]); if(q.get('region')!=='48541') throw Error('region missing');
 if (browserFixture) {
  const inRange = (!q.get('min_start_date') || q.get('min_start_date') <= fixtureDate)
    && (!q.get('max_start_date') || q.get('max_start_date') >= fixtureDate);
  return Response.json({results: inRange ? [browserClass(this.gymId)] : [], meta: {pagination: {pages: 1}}});
 }
 const make=(region)=>({id:'collision',name:'Synthetic',start_datetime:'2099-01-01T12:00:00Z',booking_start_datetime:'2098-12-01T12:00:00Z',class_type:{id:'type',name:'Synthetic',duration:45},classroom:{id:'room',name:'Room'},instructors:[],location:{id:'location',name:'Location',timezone:'Europe/London',region:{id:region}}});
 return {ok:true,status:200,headers:{get:()=>null},json:async()=>({results:[make('48541'),make('48542')],meta:{pagination:{pages:1}}})};
};

MT.prototype._reservationClassEvents=async()=>new Map();
MT.prototype.request=async function(path,opts={}) {
 const token=opts.token || ''; if(!token.endsWith(this.gymId)) throw Error('synthetic session leaked across gyms');
 const other=token.startsWith('other-'); const prefix=other?'other':this.gymId;
 const event=(region,date)=>({id:'same-class',name:'Fixture',start_datetime:date,booking_start_datetime:'2020-01-01T00:00:00Z',class_type:{id:'type',name:'Fixture',duration:45},classroom:{id:'room',name:'Room'},instructors:[],location:{id:'location',name:'Location',timezone:'Europe/London',region:{id:region}}});
 const reservation=(id,kind,region,date,status='pending')=>({id:prefix+'-'+id,reservation_type:kind,status,class_session:event(region,date)});
 let body; if(browserFixture && path==='/classes/collision') body=browserClass(this.gymId);
 else if(path==='/me/account') body={id:prefix,first_name:'Fixture'};
 else if(path==='/me/credits') body={
  results:[{id:prefix+'-credit',name:prefix+' credits',count:2}],
  next:(other?'https://external.invalid/api/customer/v1':this.gym.apiBaseUrl)+'/me/credits?page=2',
 };
 else if(path==='/me/credits?page=2') {
  if (other) throw Error('unsafe next was followed');
  if (token.startsWith('interrupted-')) return Response.json({}, {status:503});
  body={results:[{id:prefix+'-second-credit',name:prefix+' page two',count:3}],next:null};
 }
 else if(path==='/me/memberships') body={
  results:[{id:prefix+'-expired',name:'Expired first page',status:'expired',is_active:false}],
  links:{next:this.gym.apiBaseUrl+'/me/memberships?page=2'},
 };
 else if(path==='/me/memberships?page=2') body={results:[{id:prefix+'-active',name:'Active second page',status:'active',is_active:true}],links:{next:null}};
 else if(path.includes('is_upcoming=false')) body={results:[reservation('past','standard','48541','2026-01-01T12:00:00Z','check in')]};
 else if(path.includes('/me/reservations?')) body={results:[reservation('booked','standard','48541','2099-01-01T12:00:00Z'),reservation('wait','waitlist','48541','2099-01-01T12:00:00Z'),reservation('foreign','standard','48542','2099-01-01T12:00:00Z')]};
 else throw Error('unexpected synthetic request '+path);
 return {ok:true,status:200,headers:{get:()=>null},json:async()=>body};
};
