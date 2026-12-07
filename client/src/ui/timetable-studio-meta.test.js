// A studio harvested from timetable events is a stub: no mobileRotation / front / xStretch.
// A persisted stub (unified metadata cache) must not stop loadMetadata fetching the real studio,
// or the rotated EC1 Train map renders flat on every entry path (WN-26 follow-up).
import { describe, it, expect, beforeAll, vi } from 'vitest';

const FULL = [
  { id: '6482', name: 'Train Studio', locationId: '1', hasLayout: true, rowGroups: false, mobileRotation: 90, front: 'top', xStretch: 1.1, gymId: 'jab-boxing' },
];
const getMetadata = vi.fn(async () => ({ locations: [{ id: '1', gymId: 'jab-boxing' }], instructors: [{ id: 'i', gymId: 'jab-boxing' }], eventTypes: [{ id: 'Boxing', gymId: 'jab-boxing' }], studios: FULL }));
vi.mock('../api', () => ({ api: new Proxy({}, { get: (_t, k) => (k === 'getMetadata' ? getMetadata : vi.fn(async () => ({}))) }) }));

let tt;
beforeAll(async () => {
  window.matchMedia = window.matchMedia || (() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  await import('../main.js');
  tt = await import('./timetable.js');
});

const ev = (o) => ({ id: 'e1', gymId: 'jab-boxing', studioId: '6482', studioName: 'Train Studio', locationId: '1', ...o });

describe('studio metadata stubs', () => {
  it('a harvested stub has no rotation and is detected as a stub', () => {
    tt.metadata.studios = []; tt.metadata.locations = []; tt.metadata.instructors = []; tt.metadata.eventTypes = [];
    tt.mergeMetadataFromEvents([ev()]);
    expect(tt.mobileRotationForStudio('6482', 'jab-boxing')).toBe(0);
    expect(tt.metadataHasStudioStubs()).toBe(true);
  });

  it('loadMetadata replaces persisted stubs with the server studio (rotation, front, xStretch)', async () => {
    tt.metadata.locations = [{ id: '1' }]; tt.metadata.instructors = [{ id: 'i' }]; tt.metadata.eventTypes = [{ id: 'x' }];
    expect(tt.metadata.studios.length).toBeGreaterThan(0);
    await tt.loadMetadata();
    expect(getMetadata).toHaveBeenCalled();
    expect(tt.metadataHasStudioStubs()).toBe(false);
    expect(tt.mobileRotationForStudio('6482', 'jab-boxing')).toBe(90);
    expect(tt.frontForStudio('6482', 'jab-boxing')).toBe('top');
    expect(tt.xStretchForStudio('6482', 'jab-boxing')).toBeCloseTo(1.1);
  });

  it('harvest keys studios by gym + id (provider ids collide across gyms)', () => {
    tt.metadata.studios = [{ id: '6482', gymId: 'psycle-london', mobileRotation: 0 }];
    tt.mergeMetadataFromEvents([ev()]);
    expect(tt.metadata.studios.filter(s => s.id === '6482').map(s => s.gymId).sort()).toEqual(['jab-boxing', 'psycle-london']);
  });
});
