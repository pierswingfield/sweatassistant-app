import { describe, it, expect } from 'vitest';
import { effectiveFilterState, effectiveCount } from './effective-filters.js';

const pools = {
  gymIds: ['p', 'j'],
  locations: [
    { id: '13', gymId: 'p' }, { id: '15', gymId: 'p' },
    { id: '48751', gymId: 'j' },
  ],
  workouts: [
    { id: 'Ride', gymId: 'p' }, { id: 'Pilates', gymId: 'p' }, { id: 'Recovery', gymId: 'p' },
    { id: 'Boxing', gymId: 'j' }, { id: 'Recovery', gymId: 'j' },
  ],
};
const stored = {
  gyms: [], locations: ['13', '15'], instructors: ['p:1', 'p:2', 'j:9'], eventTypes: ['Ride', 'Recovery'], bookmarks: false,
};

describe('effectiveFilterState', () => {
  it('nothing selected means all: every list empty, every gym active', () => {
    const e = effectiveFilterState({}, pools);
    expect(e).toMatchObject({ gyms: [], locations: [], instructors: [], eventTypes: [], bookmarks: false });
    expect(e.activeGymIds).toEqual(['p', 'j']);
    expect(effectiveCount(e)).toBe(0);
  });

  it('gym toggled off: its locations, instructors and workouts stop counting, the stored picks are untouched', () => {
    const st = { ...stored, gyms: ['j'] };
    const e = effectiveFilterState(st, pools);
    expect(e.gyms).toEqual(['j']);
    expect(e.locations).toEqual([]);
    expect(e.instructors).toEqual(['j:9']);
    expect(e.eventTypes).toEqual(['Recovery']);   // Ride is Psycle-only; Recovery JAB offers too
    expect(st.locations).toEqual(['13', '15']);    // not mutated
    expect(effectiveCount(e)).toBe(3);
  });

  it('location excluded: location picks narrow the reachable gyms (location filter is strict)', () => {
    const e = effectiveFilterState(stored, pools);
    expect(e.locations).toEqual(['13', '15']);
    expect(e.reachableGymIds).toEqual(['p']);
    expect(e.instructors).toEqual(['p:1', 'p:2']);   // JAB has no location left, so its instructor cannot apply
  });

  it('workout picks narrow the gyms instructors are judged against (the workout filter is global)', () => {
    const e = effectiveFilterState({ instructors: ['p:1', 'j:9'], eventTypes: ['Ride'] }, pools);
    expect(e.reachableGymIds).toEqual(['p']);
    expect(e.instructors).toEqual(['p:1']);   // no JAB class can be a Ride
  });

  it('workout type not offered by any selected gym is dropped; Pilates and Reformer are equivalent', () => {
    expect(effectiveFilterState({ gyms: ['j'], eventTypes: ['Ride', 'Boxing'] }, pools).eventTypes).toEqual(['Boxing']);
    expect(effectiveFilterState({ gyms: ['p'], eventTypes: ['Reformer'] }, pools).eventTypes).toEqual(['Reformer']);
    expect(effectiveFilterState({ gyms: ['j'], eventTypes: ['Reformer'] }, pools).eventTypes).toEqual([]);
  });

  it('unknown means permissive: unknown ids, bare instructor ids and unloaded gyms are kept', () => {
    const e = effectiveFilterState({ gyms: ['j'], locations: ['999'], instructors: ['7'], eventTypes: ['Workshop'] }, pools);
    expect(e.locations).toEqual(['999']);
    expect(e.instructors).toEqual(['7']);
    expect(e.eventTypes).toEqual(['Workshop']);
    expect(e.reachableGymIds).toEqual(['j']);
    const none = effectiveFilterState(stored, { gymIds: [] });
    expect(none.locations).toEqual(stored.locations);
    expect(none.activeGymIds).toBeNull();
  });

  it('colliding location ids count for whichever owning gym is active', () => {
    const p2 = { ...pools, gymIds: ['p', 'j', 'b'], locations: [...pools.locations, { id: '48751', gymId: 'b' }] };
    const e = effectiveFilterState({ gyms: ['b'], locations: ['48751'] }, p2);
    expect(e.locations).toEqual(['48751']);
    expect(e.reachableGymIds).toEqual(['b']);
  });

  it('a gym pick that is not linked is ignored (all gyms stay active)', () => {
    const e = effectiveFilterState({ gyms: ['gone'] }, pools);
    expect(e.gyms).toEqual([]);
    expect(e.activeGymIds).toEqual(['p', 'j']);
  });
});
