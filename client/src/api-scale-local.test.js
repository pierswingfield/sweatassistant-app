// Local fake transport: exercises the real client timetable aggregator without a server.
import { beforeAll, afterEach, expect, it, vi } from 'vitest';
vi.mock('./main.js', () => ({ debugLog: vi.fn() }));
let api;
beforeAll(async () => { ({ api } = await import('./api.js')); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
it.each(['getTimetable','getTimetableProgressive'])('%s aggregates independently and excludes a failed gym', async (method) => {
  const gyms = Array.from({length:18}, (_,i)=>({gym_id:`fixture-${i}`,gym_name:`Fixture ${i}`}));
  vi.spyOn(api,'getMyGyms').mockResolvedValue({gyms});
  let active=0, peak=0, calls=0;
  vi.stubGlobal('fetch', vi.fn(async (_url,opts) => {
    const gym=opts.headers['x-gym-id']; calls++; active++; peak=Math.max(peak,active);
    await new Promise(resolve=>setTimeout(resolve,10)); active--;
    if(gym==='fixture-4') return {ok:false,status:503};
    return {ok:true,json:async()=>({events:[{id:'same-provider-id',startAt:'2099-01-01T12:00:00Z'}]})};
  }));
  const events=method==='getTimetable'?await api.getTimetable():await api.getTimetableProgressive({}, {graceMs:100,silent:true});
  expect(calls).toBe(18);expect(peak).toBe(18);expect(events).toHaveLength(17);
  expect(new Set(events.map(e=>e.gymId)).size).toBe(17);expect(events.some(e=>e.gymId==='fixture-4')).toBe(false);
  console.log(`actual getTimetable: calls=${calls} peakFakeConcurrency=${peak} returned=${events.length} failedGymExcluded=true`);
});
