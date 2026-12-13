// Phase 4 Batch A: isolated fake transport; no live gym is enabled.
process.env.NODE_ENV = 'test';
process.env.ENCRYPTION_KEY = 'a'.repeat(64);
const assert = require('assert');
const { getGymConfig, listEnabledGyms } = require('./gyms.config');
const { getProvider } = require('./providers');
const MarianaTekProvider = require('./providers/marianatek');
const detailObservations = require('../Documentation/Services/gym-expansion-evidence-2026-11-22/public-class-details-2026-12-19.json').observations;
global.fetch = async () => { throw new Error('Unexpected network'); };
const fake = (region, id) => ({ id, name: 'Fixture', start_datetime: '2030-01-15T10:00:00Z', booking_start_datetime: '2030-01-01T10:00:00Z', class_type: { id: 'type', name: 'Fixture', duration: 45 }, classroom: { id: 'room', name: 'Room' }, instructors: [], location: { id: 'location', name: 'Fixture', timezone: 'Europe/London', region: { id: region } } });
(async () => {
 for (const [id, host] of [['1rebel-uk','1rebel.marianatek.com'],['karve-london','karveclub.marianatek.com']]) {
  const gym = getGymConfig(id); assert(gym); assert.strictEqual(gym.enabled,false); assert(!listEnabledGyms().some(g=>g.id===id)); assert.equal(new URL(gym.apiBaseUrl).host,host); assert.deepStrictEqual(gym.allowedRegionIds,['48541']);
  assert.equal(gym.oauthBaseUrl, 'https://' + host + '/o');
  assert.equal(gym.loginPageUrl, 'https://' + host + '/auth/login/');
  assert.equal(gym.redirectUri, 'https://' + gym.tenant + '.marianaiframes.com/iframe/callback/');
  assert.equal(gym.clientId, getGymConfig('jab-boxing').clientId);
  assert.equal(gym.scope, 'read:account');
  assert.equal(gym.bookingWindow.kind,'per-class'); assert.equal(gym.capabilities.nativeWaitlist,false); assert.equal(gym.capabilities.creditPurchase,false);
  const provider = getProvider(id);
  await assert.rejects(()=>provider.fetchTimetable({startDate:'2030-01-15',endDate:'2030-01-15'}), e=>e.code==='GYM_DISABLED');
  {
   const local = new MarianaTekProvider(gym);
   local.classListRequest=async path=>{ assert.equal(new URLSearchParams(path.split('?')[1]).get('region'),'48541'); return {ok:true,status:200,headers:{get:()=>null},json:async()=>({results:[fake('48541','same-id'),fake('48542','foreign-id')],meta:{pagination:{pages:1}}})}; };
   const events=await local.fetchTimetable({startDate:'2030-01-15',endDate:'2030-01-15'});
   assert.equal(events.length,1); assert.equal(events[0].id,'same-id'); assert.equal(events[0].gymId,id); assert.equal(events[0].releaseAt,'2030-01-01T10:00:00Z');
  }
  console.log(`PASS ${id}: disabled guard, local region isolation and per-class release`);

  // Replay the sanitized, naturally published class details, with transport fully offline.
  const observed = detailObservations.find((item) => item.gym_id === id);
  assert.equal(observed.status, 200);
  const providerDetails = new MarianaTekProvider(gym);
  const detail = observed.detail;
  let fixture = detail;
  providerDetails.publicRequest = async (pathname) => {
   assert.equal(gym.apiBaseUrl + pathname, observed.source);
   return Response.json(fixture);
  };
  const result = await providerDetails.fetchEventDetails(detail.id);
  assert.equal(result.event.gymId, id);
  assert.equal(result.event.locationId, String(detail.location.id));
  assert.equal(result.event.layoutFormat, detail.layout_format);
  assert.equal(result.event.releaseAt, detail.booking_start_datetime);
  if (id === '1rebel-uk') {
   assert.equal(result.slots.length, 20);
   assert.equal(result.slots.filter((slot) => slot.isAvailable).length, 8);
   assert.ok(result.slots.every((slot) => Number.isFinite(slot.x) && Number.isFinite(slot.y)));
   assert.equal(result.slots.find((slot) => slot.spotType === 'Trainer')?.isAvailable, false);
  } else {
   assert.equal(detail.layout, null);
   assert.deepEqual(result.slots, []);
  }

  fixture = { ...detail, location: { ...detail.location, region: { id: '48542' } } };
  await assert.rejects(() => providerDetails.fetchEventDetails(detail.id), /outside this gym/);
  console.log(`PASS ${id}: observed ${detail.layout_format}, ${result.slots.length} normalized slots and out-of-region detail blocked`);
 }
})().catch(e=>{console.error('FAIL candidate registry:',e.message);process.exitCode=1});
