// Offline synthetic account contracts; these do not establish tenant compatibility.
process.env.ENCRYPTION_KEY = 'a'.repeat(64); process.env.NODE_ENV = 'test';
const assert = require('assert');
const { getProvider } = require('../../../server/providers');
global.fetch = async () => { throw new Error('network forbidden'); };
const p = getProvider('jab-boxing'); p.gym = { ...p.gym, allowedRegionIds: ['48541'] };
const sess = { accessToken: 'synthetic' };
const cls = (id, region, date) => ({ id, name: 'Synthetic class', start_datetime: date, booking_start_datetime: '2025-01-01T00:00:00Z', class_type: { id:'type', name:'Synthetic', duration:45 }, location: {id:'place', name:'Synthetic', region:{id:region}}, classroom:{id:'room',name:'Room'}, instructors:[] });
const rows = [
 {id:'a',reservation_type:'standard',status:'pending',class_session:cls('a','48541','2099-01-01T12:00:00Z')},
 {id:'b',reservation_type:'waitlist',status:'pending',class_session:cls('b','48541','2099-01-01T12:00:00Z')},
 {id:'c',reservation_type:'standard',status:'pending',class_session:cls('c','48542','2099-01-01T12:00:00Z')},
];
let empty=false, denied=false, calls=[];
p.request = async (url) => { calls.push(url); if(denied) return {ok:false,status:401,headers:{get:()=>null},json:async()=>({})}; let body;
 if(url==='/me/account') body={id:'synthetic',first_name:'Fixture'};
 else if(url==='/me/credits') body={results:empty?[]:[{id:'credit',name:'Fixture credits',count:3},{id:'expired',is_expired:true,count:5}]};
 else if(url==='/me/memberships') body={results:empty?[]:[{id:'member',name:'Fixture membership',status:'active'}]};
 else if(url.includes('/payment_options')) body={user_payment_options:empty?[]:[{id:'unusable',error_code:'INELIGIBLE'},{id:'usable'}],guest_payment_options:[]};
 else if(url.includes('is_upcoming=false')) body={results:empty?[]:[{id:'past',status:'check in',reservation_type:'standard',class_session:cls('past','48541','2020-01-01T12:00:00Z')}]};
 else if(url.includes('/me/reservations?')) body={results:empty?[]:rows};
 else throw new Error('unexpected fake path '+url);
 return {ok:true,status:200,headers:{get:()=>null},json:async()=>body}; };
p._reservationClassEvents=async()=>new Map();
(async()=>{
 assert.equal((await p.getProfile(sess)).id,'synthetic'); let c=await p.getCredits(sess); assert.equal(c[0].count,3);assert.equal(c[1].count,0);assert.equal((await p.getMemberships(sess)).length,1);
 assert.equal((await p.listBookings(sess)).length,1);assert.equal((await p.listWaitlists(sess)).length,1);assert.equal((await p.listBookingHistory(sess)).length,1);
 assert.equal(await p.resolvePaymentOption('synthetic',sess),'usable');console.log('PASS synthetic populated: profile, credits, memberships, bookings, waitlist, history, eligible option; foreign region excluded');
 empty=true; assert.deepEqual(await p.getCredits(sess),[]);assert.deepEqual(await p.getMemberships(sess),[]);assert.deepEqual(await p.listBookings(sess),[]);assert.deepEqual(await p.listWaitlists(sess),[]);assert.deepEqual(await p.listBookingHistory(sess),[]);assert.equal(await p.resolvePaymentOption('synthetic',sess),null);console.log('PASS synthetic empty: credits, memberships, bookings, waitlist, history, no payment option');
 empty=false;const old=p.request;p.request=async url=>url.includes('/payment_options')?{ok:true,json:async()=>({user_payment_options:[{id:'bad',error_code:'INELIGIBLE'}]})}:old(url);assert.equal(await p.resolvePaymentOption('synthetic',sess),null);p.request=old;
 denied=true;await assert.rejects(()=>p.getProfile(sess),/401/);await assert.rejects(()=>p.listBookings(sess),/401/);console.log('PASS synthetic ineligible and 401: unusable option rejected; read failures propagated; network blocked');
})().catch(e=>{console.error('FAIL synthetic account check:',e.message);process.exit(1)});
