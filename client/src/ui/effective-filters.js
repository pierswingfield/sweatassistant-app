// The EFFECTIVE timetable filter selection: the stored picks that can still
// match something under the other filters. Pure, no DOM.
//
// timetable.js keeps every pick the user made (stored), so a pick hidden by a
// gym toggle comes back when that gym is shown again. Everything that SHOWS a
// selection (rail chips, drawer summaries, the Filters count) and everything
// that FILTERS rows reads this instead, so a count never includes a pick that
// cannot apply and the rows always agree with the count.
//
// Rules (each pick is judged by its own gym; unknown means permissive, so a
// pick is dropped only when it is KNOWN to be unreachable):
// - gyms: picks that are linked gyms. None = every linked gym is active.
// - locations: picks with a location in an active gym (or not in the pool).
// - The location filter is strict (passesLocationFilter): with location picks,
//   only the gyms owning them can show rows, so later sections are judged
//   against those gyms ("reachable").
// - eventTypes: labels a reachable gym offers (Pilates/Reformer equivalent),
//   or labels the pool does not know at all. The workout filter is global, so
//   workout picks narrow the reachable gyms again (gyms offering none drop out).
// - instructors: tokens whose gym is still reachable (bare legacy ids are kept).
// Empty everywhere still means "all".

const s = (v) => (v == null ? '' : String(v));

function tokenGym(token) {
  const t = s(token);
  const i = t.indexOf(':');
  return i > 0 && i < t.length - 1 ? t.slice(0, i) : null;
}

// Same equivalence as passesDisciplineFilter (cards.js), kept local so this module stays pure.
function sameWorkout(a, b) {
  if (a === b) return true;
  const pair = new Set([a, b]);
  return pair.has('Pilates') && pair.has('Reformer');
}

/**
 * @param {{gyms?:string[],locations?:string[],instructors?:string[],eventTypes?:string[],bookmarks?:boolean}} state stored picks
 * @param {{gymIds?:string[], locations?:{id:*,gymId:*}[], workouts?:{id:string,gymId:*}[]}} pools every linked gym's options (not narrowed by the gym filter)
 * @returns {{gyms:string[],locations:string[],instructors:string[],eventTypes:string[],bookmarks:boolean,activeGymIds:string[]|null,reachableGymIds:string[]|null}}
 *   activeGymIds/reachableGymIds are null when the linked gyms are unknown.
 */
export function effectiveFilterState(state = {}, pools = {}) {
  const st = {
    gyms: (state.gyms || []).map(s),
    locations: (state.locations || []).map(s),
    instructors: (state.instructors || []).map(s),
    eventTypes: (state.eventTypes || []).map(s),
    bookmarks: !!state.bookmarks,
  };
  const linked = (pools.gymIds || []).map(s);
  if (!linked.length) return { ...st, activeGymIds: null, reachableGymIds: null };

  const gyms = st.gyms.filter(g => linked.includes(g));
  const active = gyms.length ? gyms : linked;
  const activeSet = new Set(active);

  const locPool = pools.locations || [];
  const locGyms = (id) => locPool.filter(l => s(l.id) === id).map(l => s(l.gymId));
  // A location id with no gym in the pool is unknown: keep it, and it can reach any active gym.
  let anyUnknownLoc = false;
  const locations = st.locations.filter(id => {
    const owners = locGyms(id);
    if (!owners.length || owners.some(g => !g)) { anyUnknownLoc = true; return true; }
    return owners.some(g => activeSet.has(g));
  });
  const reachable = !locations.length || anyUnknownLoc
    ? active
    : active.filter(g => locations.some(id => locGyms(id).includes(g)));
  const reachSet = new Set(reachable);

  const wPool = pools.workouts || [];
  const offersOf = (label) => wPool.filter(w => sameWorkout(s(w.id), label));
  const eventTypes = st.eventTypes.filter(label => {
    const offers = offersOf(label);
    if (!offers.length) return true;   // unknown label: permissive
    return offers.some(w => !s(w.gymId) || reachSet.has(s(w.gymId)));
  });

  // The workout filter is global too: a gym offering none of the picked workouts shows no rows.
  const unknownWorkout = eventTypes.some(label => offersOf(label).every(w => !s(w.gymId)));
  const reachable2 = !eventTypes.length || unknownWorkout
    ? reachable
    : reachable.filter(g => eventTypes.some(label => offersOf(label).some(w => s(w.gymId) === g)));
  const reach2Set = new Set(reachable2);

  const instructors = st.instructors.filter(t => { const g = tokenGym(t); return g == null || reach2Set.has(g); });

  return { gyms, locations, instructors, eventTypes, bookmarks: st.bookmarks, activeGymIds: active, reachableGymIds: reachable2 };
}

/** Number of effective picks: the Filters badge. */
export const effectiveCount = (eff) =>
  eff.gyms.length + eff.locations.length + eff.eventTypes.length + eff.instructors.length + (eff.bookmarks ? 1 : 0);
