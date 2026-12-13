// Synthetic UX workload only: no app, database, scheduler, upstream or network.
// Run: node Documentation/QA/gym-preview/offline-baseline.cjs
const { performance, monitorEventLoopDelay } = require('node:perf_hooks');
const candidateCount = 18, linkedCounts = [0, 1, 5, 18], eventsPerGym = 100, parallelRequests = 10;
async function run(linked) {
  let fetches = 0, hits = 0, active = 0, peak = 0;
  const cache = new Map(), inflight = new Map();
  async function get(gym) {
    if (cache.has(gym)) { hits++; return cache.get(gym); }
    if (inflight.has(gym)) { hits++; return inflight.get(gym); }
    const p = new Promise(resolve => setImmediate(() => {
      fetches++; active++; peak = Math.max(peak, active);
      const rows = Array.from({ length: eventsPerGym }, (_, n) => ({ id: `${gym}:${n}`, gym }));
      active--; cache.set(gym, rows); resolve(rows);
    }));
    inflight.set(gym, p); try { return await p; } finally { inflight.delete(gym); }
  }
  const loop = monitorEventLoopDelay({ resolution: 10 }); loop.enable();
  const start = performance.now();
  const batches = await Promise.all(Array.from({length: parallelRequests}, () => Promise.all(Array.from({length: linked}, (_, i) => get(`gym-${i}`)))));
  const ms = performance.now() - start; loop.disable();
  const rows = batches[0].flat();
  if (fetches !== linked || hits !== linked * (parallelRequests - 1) || rows.length !== linked * eventsPerGym || new Set(rows.map(x => x.id)).size !== rows.length) throw new Error('Synthetic single-flight or tenant-key invariant failed');
  console.log(`linked=${linked}/${candidateCount} concurrentViews=${parallelRequests} rows=${rows.length} fakeFetches=${fetches} shared=${hits} peakFakeWork=${peak} elapsedMs=${ms.toFixed(2)} loopMaxMs=${(loop.max / 1e6).toFixed(2)} rssMiB=${(process.memoryUsage().rss / 1048576).toFixed(1)}`);
}
(async()=>{for(const linked of linkedCounts) await run(linked)})().catch(e=>{console.error(e.message);process.exitCode=1});
