import { connectionEpoch, connectionStates, isGymAvailable } from '../gym-availability.js';
import { resetWindowScroll } from '../scroll-reset.js';
import { timetableEntryPlan, isResultSetChangeReason } from './timetable-entry.js';
import { api } from '../api';
import { invalidateApiCache } from '../cache.js';
import { appConfig } from '../config.js';
import { buildWorkoutOptions, stripVariantSuffix } from './workout-options.js';
import { effectiveFilterState } from './effective-filters.js';
import { COPY, formatCopyText } from '../copy.js';
import { getAvailableCreditsForEvent, hasUsableCredit, getIneligibleReason, isMetered, creditShortfall as missingCredits, creditsNeededFor } from './credit-allowance.js';
import { autoBookTapAction, findScheduledEntry } from './autobook-tap.js';
import { guestUnavailableMessage } from './guest-access.js';
import { loadCancelInfo } from './cancel-penalty-info.js';
import { autoBookOutcomeToasts, autoBookFailureToast } from './autobook-outcome.js';
import { bookStepLabel, preferredSummaryText, autoBookCreditWarning } from './booking-copy.js';
import { resolveSpotLabels } from './spot-labels.js';
import { makeDisplayRotator, makeUniformFit, ROTATED_MIN_GAP_PX, displayFrontSide, makeFrontBar, FRONT_BAR_PX } from './spot-rotation.js';
import { isCreditInventoryLoaded, pickStudioPrefs as pickGymStudioPrefs } from './gym-isolation.js';
import { isRollingWeeklyGym } from '../gym-context.js';
import { canForGym, canAny, capabilityForGym, getLinkedGyms, getGymShortName, getLocationAlias, getDefaultGymId, formatSpotLabel } from '../gym-context.js';
import { showToast, currentUser, userSettings, gymSetting, isAutoUpgradeDefaultEnabled, favouritesForGym, setFavouriteLocal, refreshUserData, updateCreditBadge, cache, debugConsole } from '../main';
import { heartButtonHtml, mobileHeartHtml } from '../favourite-heart.js';
import { slotOfEvent, favouriteId, labelsOfEvent, isFavouriteIn } from '../favourites.js';
import { passesLocationFilter, formatFullDate, getClassReleaseTime, isReleaseOpen, isFullWithoutWaitlist, isInGracePeriod, GRACE_PERIOD_MS, startGraceCountdown, noSept, zoneFor, formatInZone, dayKeyInZone, nowInZone, deviceZone } from '../lib';
import { getGymTimeZone, getCatalogueGyms } from '../gym-context.js';
import { DateTime } from 'luxon';
// === WEEK-STRIP DATE SELECTOR (Task F) — set to false to restore the scrolling carousel + old row order ===
// When true: paginated Mon-Sun strip, full-date heading above the class list, and the date row ABOVE the filters.
// The old carousel code path below is untouched and used when this is false. CSS lives in one delimited block
// in styles.css ("WEEK-STRIP DATE SELECTOR").
const WEEK_STRIP_DATE_SELECTOR = true;

// EXPERIMENT (Batch N): small instructor photo left of rows 2-3 on mobile timetable rows. One switch.
const SHOW_TIMETABLE_INSTRUCTOR_PHOTO = true;

// === MOBILE TIMETABLE — import renderMinimap (added Jun 2026; delete this block to revert) ===
import { renderMinimap, instructorAvatar, instructorHoverAttrs } from './tooltips.js';
// === END MOBILE TIMETABLE BLOCK ===
import { openDB, accountScopedKey } from '../cache.js';
import { claimAutoUpgradeTipOnce, hasDisabledAutoUpgradeGym } from './autoupgrade-tip.js';
import { decideRefresh } from './refresh-policy.js';
import { bookingNotifyPayload } from './booking-notify.js';
import { spotSelectionRule } from './spot-selection.js';
import { scheduleCardMarquees, classNameHtml } from './card-marquee';
import { disciplineTag, seatNoun, sparklesIcon, trendingUpIcon, icon, pulseIcon, trimLocation, displayStudioName, equalizeDiscTagWidths , gymChip , cleanClassName, getDiscipline, passesDisciplineFilter, escapeHtml, shortSlotLabels } from './cards';
import { chooseSpotSize, columnCount, hitPad, mountMapViewport, spotLegendHtml } from './map-viewport.js';
import { openEditBookingModal, openGroupedCancellationModal, syncBookingCache } from './bookings';
import { openStudioFloorPlanEditor } from './settings';
import { studioHasRowGroups, rowSelectorVisible } from './spotmap.js';
import { renderFilterRail, removeFilterRail, syncFilterSheetState, isFilterSheetOpen, isFilterSheetHoldingHistory } from './filter-rail.js';
import { nextGymSelection } from './gym-quick-select.js';
import { resolveDefaultFilters } from './default-filters.js';
import { buildSearchIndex, searchEvents, tokenize } from './timetable-search.js';
import { getSearchQuery, setSearchQuery, onSearchChange, inSearchScope, enterSearchScope, leaveSearchScope, emptyFilters, filtersAreEmpty } from './timetable-search-state.js';
import { ensureSearchUi, openSearch, setSearchMeta } from './timetable-search-ui.js';
import { renderTimetableSkeleton, renderFloorPlanSkeleton, renderPanelSkeleton } from './loading-skeleton.js';
import { shouldShowPendingSkeleton } from './pending-gyms.js';
import { markScrollBusy } from './scroll-state.js';
import { sortEvents, carryStaleRows } from './progressive-merge.js';
import { captureScrollAnchor, restoreScrollAnchor } from './scroll-anchor.js';
import { confirmOverlap } from './overlap-modal.js';
import { quickBookTap } from './quickbook-flow.js';
import { redactSensitivePayload } from '../redact.js';
import { haptic } from './haptics.js';
import { runButton, waitUntilSettled, asyncHandler, okResult, failResult, cancelResult, isCancelled } from './async-button.js';
import { keepOriginalForAutoCreate } from './autoupgrade-setup.js';
import { openPage as openNavPage, closePage as closeNavPage, pushLayer, setDesktopBack, isMobile } from './modal-nav.js';
import { applyBookingChrome, mountBookingContext, pinBookingFooter } from './booking-chrome.js';
import { openSpotSetup, setupDeferred, spotSetupBookingOptions } from './spot-setup.js';
import { applyStudioPreferenceMutation, hasStudioPreferences } from './studio-preferences-state.js';
import { instructorToken, addInstructorSearchFilter, migrateInstructorSelection, hasLegacyInstructors, passesInstructorFilter, findInstructor, parseInstructorToken } from './instructor-filter.js';
import { bookCandidateSpots } from './booking-attempts.js';
import { bookingQuantityOptions, maxAttendeesPerClass, normalizeGroupOptions, showTogetherOption, autoBookEditDirty, applyTogetherChange, applyCountChange, applyFallbackChange, scheduledGuestLimit, placeOptions, guestSlotCount, placesLabel, seedGuestDrafts, validateGuestDrafts, buildGuests } from './booking-limits.js';
import { bookGuestAfterPrimary as bookGuestAfterPrimaryStep } from './quickbook-guest.js';
import { renderGymBanner, expiredGymsFromStates } from './gym-banner.js';
import { orderCompanionSlots, orderTogetherSlots } from './companion-slots.js';
import { guestFieldsHtml, wireGuestFields } from './guest-fields.js';
import { renderStudioFloorPlan } from './spotmap.js';
import { chipsFor, chipKey, teamChipHtml, wireTeamChip, loadTeamChips, resetTeamChips } from './team-chips.js';
import { teamsApi } from '../teams-api.js';
import { EDGE_PX, isEdgeSwipeActive } from './edge-swipe-back.js';
import { currentRoute, commitFilterChange, commitNow, replaceCurrent, pathFor } from '../router.js';
import { stateToUrlTimetable, urlToState, savedToState, sameFilters, overlayLabels, guardedSaveDefaults, emptyFilterState } from './timetable-url-sync.js';

async function cacheSet(key, value) {
  const epoch = connectionEpoch();
  if (Object.values(connectionStates()).some(g => ['needs_relogin','syncing'].includes(g.status))) return;
  try {
    const db = await openDB();
    if (epoch !== connectionEpoch()) { db.close(); return; }
    const tx = db.transaction('cache', 'readwrite');
    tx.objectStore('cache').put(value, key);
    await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = rej; });
  } catch (e) {
    // Fallback to localStorage for small values
    try {
      localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    } catch (e2) {
      console.warn(`[Cache] Failed to cache ${key}:`, e2);
    }
  }
}

export async function cacheGet(key) {
  try {
    const db = await openDB();
    const tx = db.transaction('cache', 'readonly');
    const req = tx.objectStore('cache').get(key);
    return new Promise((resolve) => {
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch (e) {
    // Fallback to localStorage
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e2) {
      return null;
    }
  }
}

// Global Timetable State
export let metadata = {
  locations: [],
  instructors: [],
  eventTypes: [],
  studios: []
};

// O(1) lookup Maps — keyed by both int and string IDs (like the Chrome extension)
// Rebuilt after every metadata update
let locationMap = new Map();
let studioMap = new Map();
let studioObjMap = new Map(); // full studio object, for locationId + hasLayout lookups
let instructorMap = new Map();
// Session-level studio layout cache keyed by studio_id — layouts rarely change mid-session
// Floor plans live in api.js's layout cache (gym+studio keyed, IndexedDB-backed).
let eventTypeMap = new Map();
let eventTypeGroupMap = new Map(); // eventTypeId -> group name

// Bounded, browser-visible timing samples for the warm-cache path. These are
// intentionally data-only (no production console noise) so a browser smoke can
// distinguish IndexedDB, metadata, render prerequisites and DOM work. Keeping
// the last 30 samples is enough to compare a warm reload without growing state.
function timetablePerfNow() {
  return globalThis.performance?.now?.() ?? Date.now();
}

function recordTimetableTiming(phase, startedAt, detail = {}) {
  if (typeof window === 'undefined') return;
  const sample = {
    phase,
    durationMs: Math.round((timetablePerfNow() - startedAt) * 10) / 10,
    ...detail,
  };
  const samples = window.__appTimetablePerformance || [];
  samples.push(sample);
  window.__appTimetablePerformance = samples.slice(-30);
  document.documentElement.dataset.timetablePerformance = JSON.stringify(window.__appTimetablePerformance);
  window.dispatchEvent(new CustomEvent('app-timetable-performance', { detail: sample }));
}

// Normalized metadata ids are STRINGS; raw event fields (studio_id, instructor_id,
// event_type_id) are numbers. Strict equality between them is silently false, so
// every metadata lookup goes through this (WP-D9).
const sameId = (a, b) => a != null && b != null && String(a) === String(b);

// A booking matches an event when their ids agree — across a normalized booking
// (`eventId`, a string) and a raw event (`id`, a number). The pre-D9 shape
// (`event_id`) is still accepted so a stale cache degrades rather than breaking.
const matchesEvent = (b, event) => sameId(b.eventId ?? b.event_id ?? b.event?.id, event.id);


/** Rebuild lookup Maps from current metadata arrays. Includes both int and string keys. */
function buildMetaMaps() {
  locationMap = new Map();
  studioMap = new Map();
  studioObjMap = new Map();
  instructorMap = new Map();
  eventTypeMap = new Map();
  eventTypeGroupMap = new Map();

  // Every entry also gets a `${gymId}:${id}` key, not just the bare id.
  // Provider ids are only unique WITHIN a gym (AGENTS.md trap #11/#1) — two
  // gyms can both have a studio/instructor/location "5", and the bare-id key
  // silently let the second gym processed here overwrite the first's entry
  // in the map. That's what broke the config gear and the secondary "Book"
  // button (both gated on `hasMap`, resolved via studioObjMap) and instructor
  // photos/bios for a real multi-gym account — found 2026-09-02. The bare-id
  // keys are kept too, as a single-gym-context fallback (call sites below try
  // the gym-qualified key first via resolve*() helpers, then fall back).
  metadata.locations.forEach(x => {
    locationMap.set(x.id, x.name);
    locationMap.set(String(x.id), x.name);
    if (x.gymId) locationMap.set(`${x.gymId}:${x.id}`, x.name);
  });
  metadata.studios.forEach(x => {
    studioMap.set(x.id, x.name);
    studioMap.set(String(x.id), x.name);
    studioObjMap.set(x.id, x);
    studioObjMap.set(String(x.id), x);
    if (x.gymId) {
      studioMap.set(`${x.gymId}:${x.id}`, x.name);
      studioObjMap.set(`${x.gymId}:${x.id}`, x);
    }
  });
  metadata.instructors.forEach(x => {
    const name = x.full_name || x.name;
    instructorMap.set(x.id, name);
    instructorMap.set(String(x.id), name);
    if (x.gymId) instructorMap.set(`${x.gymId}:${x.id}`, name);
  });
  metadata.eventTypes.forEach(x => {
    eventTypeMap.set(x.id, x.name);
    eventTypeMap.set(String(x.id), x.name);
    if (x.gymId) eventTypeMap.set(`${x.gymId}:${x.id}`, x.name);
    if (x.group) {
      eventTypeGroupMap.set(x.id, x.group);
      eventTypeGroupMap.set(String(x.id), x.group);
      if (x.gymId) eventTypeGroupMap.set(`${x.gymId}:${x.id}`, x.group);
    }
  });
}

// Gym-qualified lookups — prefer `${gymId}:${id}` when the event carries a
// gymId (always true once fetched via the merged multi-gym timetable), else
// fall back to the bare-id key (single-gym / no-gymId contexts).
function gymScopedGet(map, id, gymId) {
  if (id == null) return undefined;
  if (gymId) {
    const v = map.get(`${gymId}:${id}`);
    if (v !== undefined) return v;
  }
  return map.get(id);
}

/** Whether this gym's studio offers the whole-row preference (gym policy, default off). */
export function rowGroupsForStudio(studioId, gymId) {
  const studio = gymScopedGet(studioObjMap, studioId, gymId)
    || metadata.studios.find(s => sameId(s.id, studioId) && (!gymId || s.gymId === gymId));
  return studioHasRowGroups(studio);
}

/** The studio's own word for a place in a class ('bike', ...), from gym config via the server; null = use the default. */
export function spotNounForStudio(studioId, gymId) {
  const studio = gymScopedGet(studioObjMap, studioId, gymId)
    || metadata.studios.find(s => sameId(s.id, studioId) && (!gymId || s.gymId === gymId));
  return typeof studio?.spotNoun === 'string' && studio.spotNoun.trim() ? studio.spotNoun.trim() : null;
}

/** Mobile-only map orientation supplied by the server's per-studio policy. */
export function mobileRotationForStudio(studioId, gymId) {
  const studio = gymScopedGet(studioObjMap, studioId, gymId)
    || metadata.studios.find(s => sameId(s.id, studioId) && (!gymId || s.gymId === gymId));
  const rotation = Number(studio?.mobileRotation);
  return [0, 90, 180, 270].includes(rotation) ? rotation : 0;
}

/** Display-x multiplier for a rotated studio map (gym config spotMap.mobileRotationStudios.xStretch), 1 when unset. */
export function xStretchForStudio(studioId, gymId) {
  const studio = gymScopedGet(studioObjMap, studioId, gymId)
    || metadata.studios.find(s => sameId(s.id, studioId) && (!gymId || s.gymId === gymId));
  const k = Number(studio?.xStretch);
  return Number.isFinite(k) && k > 1 && k <= 1.5 ? k : 1;
}

/** Which side of the room is the front in the ORIGINAL orientation (gym config), or null. */
export function frontForStudio(studioId, gymId) {
  const studio = gymScopedGet(studioObjMap, studioId, gymId)
    || metadata.studios.find(s => sameId(s.id, studioId) && (!gymId || s.gymId === gymId));
  return ['top', 'right', 'bottom', 'left'].includes(studio?.front) ? studio.front : null;
}

/**
 * True while any studio is an event-harvested stub (or a persisted pre-rotation copy): the server's
 * makeStudio always stamps mobileRotation, so a studio without it never came from /api/metadata and
 * carries no rotation / front / xStretch / hasLayout. loadMetadata refetches while this holds.
 */
export function metadataHasStudioStubs() {
  return metadata.studios.some(s => s && s.mobileRotation === undefined);
}

export function mergeMetadataFromEvents(events) {
  if (!Array.isArray(events) || events.length === 0) return;
  const knownInstructorIds = new Set(metadata.instructors.map(i => String(i.id)));
  const knownLocationIds = new Set(metadata.locations.map(l => String(l.id)));
  // Provider ids collide across gyms (invariant 3): key studios by gym + id.
  const knownStudioIds = new Set(metadata.studios.map(s => `${s.gymId || ''}:${s.id}`));
  const knownTypeIds = new Set(metadata.eventTypes.map(t => String(t.id)));

  let added = false;
  events.forEach(ev => {
    // Stamp gymId (matching what api.getMetadata() stamps onto the base
    // fetch) on everything harvested here — a NormalizedInstructor never
    // carries one itself (normalize.js makeInstructor), and without it these
    // entries can't be told apart from another gym's, which is what silently
    // left the filter dropdowns' gym-subheading grouping doing nothing for
    // any entry that only ever came from this harvesting path.
    (ev.instructors || []).forEach(inst => {
      if (inst && inst.id && !knownInstructorIds.has(String(inst.id))) {
        knownInstructorIds.add(String(inst.id));
        metadata.instructors.push({ ...inst, gymId: ev.gymId });
        added = true;
      }
    });
    if (ev.locationId && !knownLocationIds.has(String(ev.locationId))) {
      knownLocationIds.add(String(ev.locationId));
      metadata.locations.push({ id: String(ev.locationId), name: ev.locationName || 'Location', address: ev.locationAddress, gymId: ev.gymId });
      added = true;
    }
    if (ev.studioId && !knownStudioIds.has(`${ev.gymId || ''}:${ev.studioId}`)) {
      knownStudioIds.add(`${ev.gymId || ''}:${ev.studioId}`);
      metadata.studios.push({ id: String(ev.studioId), name: ev.studioName || 'Studio', locationId: ev.locationId ? String(ev.locationId) : null, gymId: ev.gymId });
      added = true;
    }
    if (ev.discipline && !knownTypeIds.has(String(ev.discipline))) {
      knownTypeIds.add(String(ev.discipline));
      metadata.eventTypes.push({ id: String(ev.discipline), name: ev.discipline, group: ev.discipline, gymId: ev.gymId });
      added = true;
    }
  });

  if (added) {
    buildMetaMaps();
  }
}

let selectedGyms = [];
let selectedLocations = [];
let selectedInstructors = [];
let selectedEventTypes = [];
let showBookmarksOnly = false;

let selectedTimetableDate = null;
let weekStripStart = null;          // ISO Monday of the week shown in the strip
let weekStripSeenSelected = null;   // follow the selection only when IT changes (not while paging)
// Live shared studio preference maps, refreshed each grid render so the action
// model can synchronously decide Quick-Book vs Book per studio.
let studioPrefsMap = {};
if (typeof window !== 'undefined') {
  window.addEventListener('app-studio-preferences-mutated', (event) => {
    const detail = event.detail || {};
    cache.studioPrefs = applyStudioPreferenceMutation(cache.studioPrefs || {}, detail);
    cache.studioPreferences = applyStudioPreferenceMutation(cache.studioPreferences || {}, detail);
    studioPrefsMap = applyStudioPreferenceMutation(studioPrefsMap || {}, detail);
    renderTimetableGrid('preferences-mutated').catch(() => {});
  });
}
let timetableEvents = [];
// U1-15: NOT a module-local copy. The timetable used to keep its own
// `userBookings`/`userWaitlists`, refreshed only by its own prefetch, so a booking
// cancelled in My Bookings (which updates cache.bookings) still painted as booked
// here until the next prefetch landed, several seconds on a live provider. One
// source of truth: cache.bookings / cache.waitlists, written by every tab and by
// booking-state.js when any mutation succeeds.
const userBookings = () => cache.bookings || [];
const userWaitlists = () => cache.waitlists || [];
let isPrefetching = false;
let prefetchError = null;
// C3-15: the linked-gym set changed (link, re-auth, unlink) while a fetch may be
// in flight. `prefetchGeneration` lets that fetch know its answer is for the OLD
// gym set (it is dropped rather than painted), and `prefetchQueued` remembers a
// request that arrived during it, so the isPrefetching guard cannot swallow it.
let prefetchGeneration = 0;
let prefetchQueued = false;

let openDropdownId = null;
// === MOBILE TIMETABLE — resize listener (added Jun 2026; delete this block to revert) ===
let lastMobileState = window.matchMedia('(max-width: 768px)').matches;
window.addEventListener('resize', () => {
  const isMobile = window.matchMedia('(max-width: 768px)').matches;
  if (isMobile !== lastMobileState) {
    lastMobileState = isMobile;
    renderTimetableGrid();
  }
});
// === END MOBILE TIMETABLE BLOCK ===

// User-initiated date change only (tap or swipe; background refreshes call renderTimetableGrid directly, unanimated).
// A QUICK plain slide: the new list arrives from the direction of travel (later date => from the right, earlier =>
// from the left): translateX 28px + a short fade, 150ms, transform/opacity only via the Web Animations API.
// A newer change cancels the running animation (cancel() drops fills, so the list can never stay offset or
// transparent), and a watchdog guarantees rest.
// === WEEK STRIP (Task F). Pure Luxon. Day keys are gym-local date strings, so the
// week arithmetic is zone-free (UTC); only "today" needs the gym's own zone. ===
const STRIP_ZONE = 'UTC';
const stripToday = () => nowInZone(getGymTimeZone(getDefaultGymId()) || deviceZone()).toISODate();
function mondayOfIso(iso) { const d = DateTime.fromISO(iso, { zone: STRIP_ZONE }); return d.minus({ days: d.weekday - 1 }).toISODate(); }
let weekStripPage = 0;              // page (week) the user is looking at; survives re-renders
function renderWeekStrip(carousel, daysWithEvents) {
  carousel.classList.remove('app-date-selector');
  carousel.classList.add('app-weekstrip');
  carousel.parentElement?.classList.add('app-dates-first');
  if (!selectedTimetableDate) {
    carousel.innerHTML = `<div class="app-wk-empty">${COPY.timetable.noDates}</div>`;
    return;
  }
  const todayIso = stripToday();
  const withEvents = new Set(daysWithEvents);
  const firstMonday = mondayOfIso(todayIso < selectedTimetableDate ? todayIso : selectedTimetableDate);
  const lastDay = daysWithEvents[daysWithEvents.length - 1] || selectedTimetableDate;
  const lastMonday = mondayOfIso(lastDay > selectedTimetableDate ? lastDay : selectedTimetableDate);
  const weeks = Math.min(26, Math.max(1, Math.round(DateTime.fromISO(lastMonday, { zone: STRIP_ZONE }).diff(DateTime.fromISO(firstMonday, { zone: STRIP_ZONE }), 'weeks').weeks) + 1));
  const selectionChanged = weekStripSeenSelected !== selectedTimetableDate;
  weekStripSeenSelected = selectedTimetableDate;
  const selWeek = Math.round(DateTime.fromISO(mondayOfIso(selectedTimetableDate), { zone: STRIP_ZONE }).diff(DateTime.fromISO(firstMonday, { zone: STRIP_ZONE }), 'weeks').weeks);
  if (selectionChanged) weekStripPage = selWeek;
  weekStripPage = Math.min(weeks - 1, Math.max(0, weekStripPage));

  const start = DateTime.fromISO(firstMonday, { zone: STRIP_ZONE });
  const pages = [];
  for (let w = 0; w < weeks; w++) {
    const cells = [];
    for (let i = 0; i < 7; i++) {
      const d = start.plus({ days: w * 7 + i });
      const iso = d.toISODate();
      const past = iso < todayIso;
      const disabled = past || !withEvents.has(iso);
      const cls = ['app-wk-day', iso === selectedTimetableDate ? 'active' : '', iso === todayIso ? 'is-today' : '', past ? 'is-past' : '', disabled ? 'is-disabled' : ''].filter(Boolean).join(' ');
      cells.push(`<button type="button" class="${cls}" data-day="${iso}" ${disabled ? 'disabled' : ''} aria-pressed="${iso === selectedTimetableDate}" aria-label="${d.setLocale('en-GB').toFormat('cccc d LLLL')}">`
        + `<span class="wk-num">${d.day}</span><span class="wk-name">${d.setLocale('en-GB').toFormat('ccc')}</span></button>`);
    }
    pages.push(`<div class="app-wk-page">${cells.join('')}</div>`);
  }
  const desktop = window.matchMedia('(min-width: 769px)').matches;
  const prevLeft = carousel.querySelector('.app-wk-scroller')?.scrollLeft || 0;
  carousel.innerHTML = `<button type="button" class="app-wk-nav" data-wk-nav="-1" aria-label="${COPY.timetable.prevWeek}">&#x2039;</button>`
    + `<div class="app-wk-scroller"><div class="app-wk-track">${pages.join('')}</div></div>`
    + `<button type="button" class="app-wk-nav" data-wk-nav="1" aria-label="${COPY.timetable.nextWeek}">&#x203A;</button>`;
  const scroller = carousel.querySelector('.app-wk-scroller');
  const track = scroller.firstElementChild;
  const goTo = (smooth) => {
    if (desktop) {
      // Desktop: native free scroll (mouse/trackpad); land on the selected week's first day.
      const left = selWeek * 7 * (scroller.scrollWidth / (weeks * 7));
      scroller.scrollTo({ left: selectionChanged ? left : prevLeft, behavior: smooth ? 'smooth' : 'auto' });
    } else {
      // Mobile: a transform pager (below). No native scroller => no iOS momentum/snap phase to swallow taps.
      track.style.transition = smooth ? 'transform .22s ease-out' : 'none';
      track.style.transform = `translateX(${-weekStripPage * 100}%)`;
    }
  };
  goTo(false);
  if (selectionChanged && weeks > 1) requestAnimationFrame(() => goTo(false));
  // Desktop < > step the strip by one 2-week period.
  carousel.querySelectorAll('.app-wk-nav').forEach((b) => {
    b.onclick = () => scroller.scrollBy({ left: Number(b.dataset.wkNav) * scroller.clientWidth, behavior: 'smooth' });
  });
  const selectDay = (b) => {
    const dayStr = b.dataset.day;
    const dir = dayStr > selectedTimetableDate ? 1 : (dayStr < selectedTimetableDate ? -1 : 0);
    selectedTimetableDate = dayStr;
    // Optimistic: the strip highlight and full-date heading change NOW, before the list re-renders.
    carousel.querySelectorAll('.app-wk-day').forEach((c) => { const on = c === b; c.classList.toggle('active', on); c.setAttribute('aria-pressed', String(on)); });
    const head = document.querySelector('#app-timetable-grid .app-tt-fulldate');
    if (head) head.textContent = formatFullDate(dayStr);
    animateDateChange(dir, () => renderTimetableGrid());
  };
  carousel.querySelectorAll('.app-wk-day:not(.is-disabled)').forEach((b) => { b.onclick = () => selectDay(b); });

  if (!desktop) {
    // Week pager on touch. The strip used to be a native overflow scroller with scroll-snap: after a flick iOS keeps
    // it in momentum/snap-settle for ~1s, and a tap during that phase only stops the scroll (no click). Here horizontal
    // drags are handled in JS (finger-follow + a short transition), so a tap is ALWAYS an ordinary click.
    let sx = null, sy = 0, st = 0, dx = 0, drag = false, decided = false, w = 0, lastDragEnd = 0;
    scroller.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1 || e.__edgeBack || isEdgeSwipeActive()) { sx = null; return; }
      const p = e.touches[0];
      sx = p.clientX; sy = p.clientY; st = performance.now(); dx = 0; drag = false; decided = false; w = scroller.clientWidth || 1;
    }, { passive: true });
    scroller.addEventListener('touchmove', (e) => {
      if (sx == null) return;
      const p = e.touches[0];
      const mx = p.clientX - sx, my = p.clientY - sy;
      if (!decided) {
        if (Math.abs(mx) < 6 && Math.abs(my) < 6) return;
        decided = true; drag = Math.abs(mx) > Math.abs(my);
        if (drag) track.style.transition = 'none';
      }
      if (!drag) return;
      e.preventDefault();
      dx = mx;
      const atEdge = (weekStripPage === 0 && dx > 0) || (weekStripPage === weeks - 1 && dx < 0);
      track.style.transform = `translateX(${-weekStripPage * w + (atEdge ? dx * 0.3 : dx)}px)`;
    }, { passive: false });
    const finish = () => {
      if (sx == null) return;
      sx = null;
      if (!drag) return;
      const v = Math.abs(dx) / Math.max(1, performance.now() - st);
      if (dx < -w * 0.2 || (v > 0.4 && dx < -20)) weekStripPage = Math.min(weeks - 1, weekStripPage + 1);
      else if (dx > w * 0.2 || (v > 0.4 && dx > 20)) weekStripPage = Math.max(0, weekStripPage - 1);
      lastDragEnd = performance.now();
      goTo(true);
    };
    scroller.addEventListener('touchend', finish, { passive: true });
    scroller.addEventListener('touchcancel', finish, { passive: true });
    // A drag is not a tap: swallow the click some browsers still synthesize at the end of one.
    scroller.addEventListener('click', (e) => { if (performance.now() - lastDragEnd < 350) { e.stopPropagation(); e.preventDefault(); } }, true);
  }
}

function pageChild(grid) { return grid.querySelector('.app-table-container') || grid.firstElementChild; }
// === END WEEK STRIP ===

let dateNavToken = 0;
function centreActivePill() {
  const carousel = document.getElementById('app-timetable-carousel');
  const pill = carousel?.querySelector('.app-day-pill.active');
  if (!carousel || !pill) return;
  const scroller = carousel.classList.contains('app-date-selector') ? carousel : carousel.querySelector('.app-date-selector') || carousel;
  scroller.scrollTo?.({ left: pill.offsetLeft - (scroller.clientWidth - pill.offsetWidth) / 2, behavior: 'smooth' });
}
function animateDateChange(dir, render) {
  const grid = document.getElementById('app-timetable-grid');
  const token = ++dateNavToken;
  // DESKTOP: instant. No slide/fade between days (mobile keeps its swipe-style transition).
  if (window.matchMedia('(min-width: 769px)').matches) {
    grid?.querySelectorAll('.app-timetable-page-outgoing').forEach((el) => el.remove());
    render();
    return;
  }
  if (!grid || !dir || typeof grid.animate !== 'function') { render(); return; }

  // Clean up any in-flight transitions or clones from rapid clicks
  grid.querySelectorAll('.app-timetable-page-outgoing').forEach((el) => el.remove());
  grid.getAnimations().forEach((a) => a.cancel());
  grid.style.transform = '';

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) {
    render();
    centreActivePill();
    grid.animate([{ opacity: 0.5 }, { opacity: 1 }], { duration: 120 });
    return;
  }

  const oldChild = pageChild(grid);
  if (!oldChild) {
    render();
    centreActivePill();
    return;
  }

  // Clone outgoing content into an absolute snapshot overlay so both old and new exist simultaneously
  const clone = oldChild.cloneNode(true);
  clone.classList.add('app-timetable-page-outgoing');
  const topOffset = oldChild.offsetTop;
  clone.style.cssText = `position: absolute; top: ${topOffset}px; left: 0; width: 100%; pointer-events: none; z-index: 2; margin: 0; box-sizing: border-box; will-change: transform, opacity;`;

  grid.style.position = 'relative';
  grid.style.overflowX = 'hidden';

  render();
  centreActivePill();
  grid.appendChild(clone);

  const newChild = pageChild(grid);
  const easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const duration = 280;

  // Outgoing page slides sideways off-screen in the direction opposite to entry
  const animOutgoing = clone.animate([
    { transform: 'translateX(0)', opacity: 1 },
    { transform: `translateX(${-dir * 100}%)`, opacity: 0.15 }
  ], { duration, easing });

  animOutgoing.onfinish = () => {
    if (clone.parentNode) clone.remove();
  };

  // Incoming page slides in from the edge to 0
  if (newChild && newChild !== clone) {
    newChild.style.willChange = 'transform, opacity';
    const animIncoming = newChild.animate([
      { transform: `translateX(${dir * 100}%)`, opacity: 0.3 },
      { transform: 'translateX(0)', opacity: 1 }
    ], { duration, easing });
    animIncoming.onfinish = () => {
      newChild.style.willChange = '';
    };
  }
}

// Swipe the list to change day: left => NEXT day, right => PREVIOUS day. Reuses the day pills' own click path (state,
// highlight, animation direction). Horizontal-dominant only; never starts on interactive/scrollable things or in the
// 20px left edge (iOS back / Settings swipe-back); passive listeners, so vertical scroll and pull-to-refresh are untouched.
let swipeWired = false;
function wireTimetableSwipe() {
  const grid = document.getElementById('app-timetable-grid');
  if (!grid || swipeWired) return;
  swipeWired = true;
  const THRESHOLD = 48;
  const EDGE = EDGE_PX; // the left-edge zone belongs to the swipe-back gesture
  const BLOCK = '.app-mobile-seg, .app-mobile-menu, .app-mobile-ellipsis, button, a, input, select, textarea, [data-no-swipe]';
  let sx = 0, sy = 0, st = 0, dx = 0, tracking = false, locked = false;
  const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hScrollable = (el) => {
    for (let n = el; n && n !== grid; n = n.parentElement) {
      const ox = getComputedStyle(n).overflowX;
      if ((ox === 'auto' || ox === 'scroll') && n.scrollWidth > n.clientWidth + 1) return true;
    }
    return false;
  };
  grid.addEventListener('touchstart', (e) => {
    tracking = false; locked = false;
    if (!window.matchMedia('(max-width: 768px)').matches || e.touches.length !== 1) return;
    const t = e.touches[0];
    if (t.clientX <= EDGE || e.__edgeBack || isEdgeSwipeActive()) return;
    if (e.target.closest?.(BLOCK) || hScrollable(e.target)) return;
    sx = t.clientX; sy = t.clientY; st = performance.now(); dx = 0; tracking = true;
  }, { passive: true });
  grid.addEventListener('touchmove', (e) => {
    if (!tracking) return;
    const t = e.touches[0];
    const mx = t.clientX - sx, my = t.clientY - sy;
    if (!locked) {
      if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) { tracking = false; return; }   // vertical scroll wins
      if (Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(my) * 1.5) locked = true; else return;
    }
    dx = mx;
    if (!reduce()) grid.style.transform = `translateX(${Math.max(-14, Math.min(14, dx * 0.2))}px)`; // light finger-follow
  }, { passive: true });
  const end = () => {
    if (!tracking) return;
    tracking = false;
    grid.style.transform = '';
    if (!locked) return;
    locked = false;
    const fast = Math.abs(dx) / Math.max(1, performance.now() - st) > 0.5;
    if (!(Math.abs(dx) >= THRESHOLD || (fast && Math.abs(dx) > 24))) return;
    const pills = [...document.querySelectorAll('#app-timetable-carousel .app-day-pill, #app-timetable-carousel .app-wk-day:not(.is-disabled)')];
    const i = pills.findIndex((p) => p.classList.contains('active'));
    const next = pills[i + (dx < 0 ? 1 : -1)];   // stops at the ends of the available range
    if (next) next.click();
  };
  grid.addEventListener('touchend', end, { passive: true });
  grid.addEventListener('touchcancel', () => { tracking = false; locked = false; grid.style.transform = ''; }, { passive: true });
}

// ── U4-19 phases 4-5: URL <-> timetable state ─────────────────────────────────────────────
// The URL carries day + the filter set when it differs from the SAVED defaults. Filters that
// arrive from a link are an OVERLAY: in memory only, shown with a banner, never persisted.
let savedFilterState = emptyFilterState();   // what localStorage holds (set by loadStoredFilters / save)
let overlayActive = false;                   // current filters came from a URL and differ from saved
let overlayDropped = 0;                      // ids in the link that no longer resolve
let pendingUrlTimetable = null;              // parsed params waiting for metadata
let urlReplaceOnce = true;                   // next sync corrects the current entry instead of pushing
let lastSynced = null;                       // { day, filters } as last reflected in the URL
let lastDefaultDay = null;                   // the day a bare /timetable lands on (omitted from the URL)

const currentFilterState = () => ({ gyms: selectedGyms, locations: selectedLocations, instructors: selectedInstructors, eventTypes: selectedEventTypes, bookmarks: showBookmarksOnly });
function setFilterState(st) {
  selectedGyms = [...st.gyms]; selectedLocations = [...st.locations]; selectedInstructors = [...st.instructors];
  selectedEventTypes = [...st.eventTypes]; showBookmarksOnly = !!st.bookmarks;
}
const copyOf = (st) => ({ gyms: [...st.gyms], locations: [...st.locations], instructors: [...st.instructors], eventTypes: [...st.eventTypes], bookmarks: !!st.bookmarks });

function urlCtx() {
  const workouts = buildWorkoutOptions({
    eventTypes: metadata.eventTypes, events: timetableEvents, gymOk: () => true, labelOf: (g) => getDiscipline(g).label,
  }).map(w => ({ label: w.name, gymId: String(w.gymId) }));
  return {
    linkedGymIds: (getLinkedGyms() || []).map(g => String(g.gym_id || g.id)),
    locations: metadata.locations, instructors: metadata.instructors, workouts,
    gymName: (id) => getGymShortName(id), locationName: (l) => locationBaseLabel(l),
    favouritesLabel: COPY.timetable.overlayFavourites,
  };
}

function timetableTabVisible() {
  return currentRoute().tab === 'class-timetable' && !!document.getElementById('app-timetable-grid');
}

/** Apply parsed URL params (load, deep link, back/forward). Never pushes history. */
function applyUrlTimetable(t) {
  const r = urlToState(t, urlCtx());
  const isManual = typeof history !== 'undefined' && !!(history.state && history.state.manualFilter);
  if (r.ignoredGyms.length) {
    showToast(formatCopyText(COPY.timetable.overlayGymIgnored, { gyms: r.ignoredGyms.map(g => getGymShortName(g) || g).join(', ') }), 'warning');
  }
  if (r.q) {
    // A q deep link starts a search scope over the saved defaults, then applies
    // any URL filters inside that temporary scope. Neither part is persisted.
    if (inSearchScope()) restoreFromSearchScope();
    if (getSearchQuery()) setSearchQuery('');
    setFilterState(copyOf(savedFilterState));
    ensureSearchScope();
    setSearchQuery(r.q);
    setFilterState(r.usesDefaults ? copyOf(emptyFilterState()) : copyOf(r.state));
    overlayActive = !isManual; overlayDropped = r.dropped.length;
  } else if (r.usesDefaults) {
    setFilterState(copyOf(savedFilterState));
    overlayActive = false; overlayDropped = 0;
  } else {
    setFilterState(r.state);
    overlayActive = !isManual && !sameFilters(r.state, savedFilterState);
    overlayDropped = r.dropped.length;
  }
  selectedTimetableDate = r.day || null;   // render validates it against days that have classes
  urlReplaceOnce = true;
}

/** Back/forward within the timetable: restore day + filters from the URL and repaint (no refetch). */
export function restoreTimetableFromUrl(t) {
  if (inSearchScope()) { restoreFromSearchScope(); if (getSearchQuery()) setSearchQuery(''); }
  if (!metadata.locations.length) { pendingUrlTimetable = t || {}; return; }
  applyUrlTimetable(t || {});
  renderTimetableGrid('filter');
}

/** Reflect day + filters in the URL. Called from render once the day is validated. */
function syncUrlFromState(defaultDay = lastDefaultDay) {
  if (!timetableTabVisible() || pendingUrlTimetable || !metadata.locations.length) return;
  // The open filter drawer owns the top history entry: hold until it has closed (filter-rail.js
  // calls ctx.onSheetClosed), then commit the live filters as ONE entry. Pushing now would create
  // an entry that closing the drawer pops straight back past, reverting the edits.
  if (isFilterSheetHoldingHistory()) return;
  const filters = currentFilterState();
  const q = getSearchQuery();
  const day = selectedTimetableDate || null;
  const desired = pathFor({ tab: 'class-timetable', timetable: stateToUrlTimetable(filters, urlCtx(), { day, defaultDay, saved: savedFilterState, q }) });
  const here = location.pathname + location.search;
  const filtersChanged = !lastSynced || !sameFilters(filters, lastSynced.filters);
  const queryChanged = !lastSynced || lastSynced.q !== q;
  const dayChanged = !lastSynced || lastSynced.day !== day;
  const replace = urlReplaceOnce;
  urlReplaceOnce = false;
  // A manual edit ends the overlay: the filters are now the user's own.
  if (lastSynced && (filtersChanged || queryChanged) && !replace) { overlayActive = false; overlayDropped = 0; }
  lastSynced = { day, filters: copyOf(filters), q };
  if (desired === here) return;
  if (replace) replaceCurrent(desired);
  else if (dayChanged && !filtersChanged) commitNow(desired);
  else commitFilterChange(desired);
}

function renderOverlayBanner() {
  const grid = document.getElementById('app-timetable-grid');
  if (!grid || !grid.parentElement) return;
  const filtersCard = document.getElementById('app-timetable-filters-container');
  let el = document.getElementById('app-url-overlay-banner');
  if (!overlayActive) {
    el?.remove();
    filtersCard?.classList.remove('app-overlay-active');
    return;
  }
  filtersCard?.classList.add('app-overlay-active');
  const labels = overlayLabels(currentFilterState(), { ...urlCtx(), searchLabel: (q) => formatCopyText(COPY.search.resultsFor, { text: q }) }, getSearchQuery());
  const text = formatCopyText(COPY.timetable.overlayFiltered, { labels: labels.join(', ') || COPY.timetable.overlayNoFilters })
    + (overlayDropped ? ` · ${formatCopyText(COPY.timetable.overlayUnavailable, { count: overlayDropped })}` : '');
  if (!el) {
    el = document.createElement('div');
    el.id = 'app-url-overlay-banner';
    el.className = 'app-url-overlay-banner';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<span class="app-url-overlay-text"></span><button type="button" class="app-url-overlay-clear"></button>';
    el.querySelector('button').onclick = clearUrlOverlay;
    grid.parentElement.insertBefore(el, grid);
  }
  el.querySelector('.app-url-overlay-text').textContent = text;
  el.querySelector('button').textContent = COPY.timetable.overlayClear;
}

/** Reset to saved defaults and clean URL to /timetable. */
export function resetToDefaultFilters() {
  if (inSearchScope()) restoreFromSearchScope();
  setFilterState(copyOf(savedFilterState));
  if (getSearchQuery()) setSearchQuery('');
  overlayActive = false; overlayDropped = 0;
  selectedTimetableDate = null; // back to today
  urlReplaceOnce = true;
  document.getElementById('app-url-overlay-banner')?.remove();
  document.getElementById('app-timetable-filters-container')?.classList.remove('app-overlay-active');
  replaceCurrent(pathFor({ tab: 'class-timetable' }));
  renderTimetableGrid('filter').then(() => {
    const grid = document.getElementById('app-timetable-grid');
    if (grid) { grid.setAttribute('tabindex', '-1'); grid.focus({ preventScroll: true }); }
  });
}

/** Clear = back to the SAVED set (not wiped), URL params stripped via replace. */
export function clearUrlOverlay() {
  resetToDefaultFilters();
}

export function _overlayStateForTest() { return { overlayActive, savedFilterState }; }

// Initializer
let timetableInitialised = false;
export async function initTimetable() {
  const initStartedAt = timetablePerfNow();
  const r = currentRoute();
  // Switching away and back keeps day, filters and overlay; only a first entry or a URL that names
  // its own params starts over (timetable-entry.js). Re-tapping the open tab is resetToDefaultFilters().
  const resume = timetableEntryPlan({ initialised: timetableInitialised, routeTimetable: r.tab === 'class-timetable' ? r.timetable : null }) === 'resume';
  timetableInitialised = true;
  lastSynced = null; urlReplaceOnce = true; // re-write the URL from the kept state on the next render
  if (resume) {
    pendingUrlTimetable = null;
  } else {
    loadStoredFilters();
    // U4-19: entering the tab from a URL that carries timetable params applies them as an overlay
    // once metadata is available (render). Otherwise the saved defaults stand.
    overlayActive = false; overlayDropped = 0;
    pendingUrlTimetable = r.tab === 'class-timetable' ? r.timetable : null;
  }
  setupDropdownFilters();
  refreshTeamChips();
  await prefetchTimetableData();
  recordTimetableTiming('initialise-total', initStartedAt);
  // Pull-to-refresh is registered centrally on this mobile class list; other
  // tabs continue to use the shared app-body scroller.
}

// Saved filters name PROVIDER ids (locations, instructors, class types), which are
// unique only within a gym — so the key carries the gym (WP-G). Without this, a
// a change in the linked-gym set silently applies the old gym's filter ids, which match
// nothing and render an empty timetable that looks like a data-loading bug.
// There is deliberately NO fallback to the unqualified key when a gym is set: it
// would hand a gym with no saved filters the previous gym's ids, which is the bug
// itself. A single-gym user with no `appActiveGymId` still reads the bare key,
// so the common case keeps its saved filters; anyone who has explicitly selected
// a gym re-saves once. Losing a device-local preference beats loading the wrong
// gym's filters.
const FILTERS_KEY_BASE = 'appUnifiedDefaultFilters';

function defaultFiltersKey() {
  return accountScopedKey(FILTERS_KEY_BASE);
}

// Load default filter selections from localStorage
function applyFilters(parsed) {
  selectedGyms = parsed.gyms || [];
  selectedLocations = parsed.locations || [];
  selectedInstructors = parsed.instructors || [];
  selectedEventTypes = parsed.eventTypes || [];
  showBookmarksOnly = parsed.showBookmarksOnly || false;
}

// Server (account-scoped `defaultFilters` setting, hydrated into userSettings)
// wins; localStorage is the fast/offline fallback. If only the device has
// filters, push them up once (migration).
function loadStoredFilters() {
  try {
    let local = null;
    try { local = JSON.parse(localStorage.getItem(defaultFiltersKey()) || 'null'); } catch (_) {}
    const { filters, pushUp, writeLocal } = resolveDefaultFilters(userSettings && userSettings.defaultFilters, local);
    if (!filters) { savedFilterState = emptyFilterState(); return; }
    applyFilters(filters);
    savedFilterState = savedToState(filters);   // U4-19: the SAVED set a deep-link overlay is cleared back to
    if (writeLocal) {
      try { guardedSaveDefaults(localStorage, defaultFiltersKey(), filters, overlayActive); } catch (_) {}
    }
    if (pushUp) {
      api.updateSettings({ defaultFilters: filters }).catch(() => {});
      if (userSettings) userSettings.defaultFilters = filters;
    }
  } catch (e) {
    console.error('[Timetable] Failed to load default filters:', e);
  }
}

// Load metadata from API proxy. Exported so panels other than the Timetable
// tab (e.g. My Bookings, which needs metadata.instructors for avatar photos)
// can ensure it's populated without waiting for the user to visit Timetable
// first — the whole `metadata` object is otherwise only filled by that tab.
export async function loadMetadata(force = false, { quiet = false } = {}) {
  try {
    if (force || !metadata.locations.length || !metadata.instructors.length
        || !metadata.eventTypes.length || !metadata.studios.length || metadataHasStudioStubs()) {
      // Reuse the same per-gym SWR keys as Home. Explicit refreshes invalidate
      // first; normal timetable bootstrap reads fresh metadata without network.
      if (force) await invalidateApiCache('/api/metadata');
      const m = await api.getMetadata({ ttlMs: 300000, loading: !quiet });
      metadata.locations = m.locations || [];
      metadata.instructors = m.instructors || [];
      metadata.studios = m.studios || [];
      metadata.eventTypes = m.eventTypes || m.classTypes || [];
      buildMetaMaps();   // studioObjMap must stop pointing at the stub objects this replaced
    }
  } catch (err) {
    console.error('[Timetable] Metadata load failed:', err);
    if (!quiet) showToast(COPY.timetable.metadataFailed, 'error');
  }
}

// Fetch all events for the prefetch window in parallel across all linked gyms
// Uses instant SWR: renders cached events in 0ms on startup, refreshes in background
const CACHE_KEY_EVENTS = 'appUnifiedCacheEvents';
const CACHE_KEY_META = 'appUnifiedCacheMeta';
const CACHE_KEY_TIME = 'appUnifiedCacheTime';
let lastContextAt = 0; // when bookings/waitlists were last confirmed by the network

async function cacheDel(key) {
  try {
    const db = await openDB();
    const tx = db.transaction('cache', 'readwrite');
    tx.objectStore('cache').delete(key);
    await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = rej; });
  } catch (_) {}
  try { localStorage.removeItem(key); } catch (_) {}
}

/**
 * C3-15: call after the linked-gym set changes (link, re-auth, unlink). The
 * timetable is a MERGE of every linked gym, held in memory and in the unified
 * IndexedDB cache under an account-scoped key, so neither notices a gym coming
 * or going. Drop both first — otherwise an unlink repaints the removed gym from
 * cache before the network answers — then refetch past the shared server cache.
 */
export async function resetTimetableForGymChange({ refetch = true } = {}) {
  prefetchGeneration++;
  timetableEvents = [];
  resetTeamChips(); // T-5: chips name linked gyms only; a changed gym set refetches them
  if (refetch) refreshTeamChips({ force: true });
  await Promise.all([
    cacheDel(accountScopedKey(CACHE_KEY_EVENTS)),
    cacheDel(accountScopedKey(CACHE_KEY_META)),
    cacheDel(accountScopedKey(CACHE_KEY_TIME)),
  ]);
  if (refetch) return prefetchTimetableData(true);
}

// U4-7: 0 = paint as soon as the first gym answers, merge the rest as they land.
const PROGRESSIVE_GRACE_MS = 0;

// Re-render the grid but keep the reader where they were: a late gym's rows are
// merged into a list someone may already be scrolled down, so anchor on the
// first row in view (by event id) rather than a raw scrollTop that shifts.
// T-5: the Team chips index is ONE request per timetable load (never per row), and a
// row renders without it until it lands; a change repaints only while the tab is open.
function refreshTeamChips({ force = false } = {}) {
  loadTeamChips(() => teamsApi.timetable(), { force }).then((changed) => {
    if (changed && timetableTabVisible() && timetableEvents.length) renderPreservingScroll('team-chips');
  }).catch(() => {});
}

function renderPreservingScroll(reason) {
  const grid = document.getElementById('app-timetable-grid');
  // The list is the scroller on mobile AND on landscape phones (styles.css makes it overflow:auto there);
  // on desktop the page body scrolls. Ask the layout, not the width.
  const bodyEl = document.querySelector('main.app-body');
  const bodyClips = !!bodyEl && getComputedStyle(bodyEl).overflowY === 'hidden';
  const scroller = bodyClips ? grid : bodyEl || grid;
  const anchor = captureScrollAnchor(scroller, grid);
  // Restoring the anchor is a programmatic scroll: the collapse hysteresis must re-baseline, not toggle.
  markScrollBusy(400);
  const result = renderTimetableGrid(reason);
  const restore = () => { markScrollBusy(400); restoreScrollAnchor(scroller, anchor, grid); };
  restore();
  if (result && typeof result.then === 'function') result.then(restore).catch(() => {});
  return result;
}

export async function prefetchTimetableData(force = false) {
  if (isPrefetching) {
    // Never swallow an explicit refresh: run one more pass when this one lands.
    // A plain (non-force) call during a fetch is still redundant and stays dropped.
    if (force) prefetchQueued = true;
    return;
  }

  const ttContainer = document.getElementById('app-timetable-grid');
  if (!ttContainer) return;

  // 1. Instant SWR: Read and display cached events & metadata from IndexedDB immediately (0ms delay!)
  let hasCached = false;
  try {
    const cacheReadStartedAt = timetablePerfNow();
    const [cachedEvents, cachedMeta] = await Promise.all([
      cacheGet(accountScopedKey(CACHE_KEY_EVENTS)),
      cacheGet(accountScopedKey(CACHE_KEY_META)),
    ]);
    recordTimetableTiming('cache-read', cacheReadStartedAt, {
      cacheHit: !!cachedEvents?.length,
      eventCount: cachedEvents?.length || 0,
    });
    if (cachedEvents && cachedEvents.length > 0) {
      timetableEvents = cachedEvents.filter(event => isGymAvailable(event.gymId));
      if (cachedMeta) {
        if (cachedMeta.locations?.length) metadata.locations = cachedMeta.locations;
        if (cachedMeta.studios?.length) metadata.studios = cachedMeta.studios;
        if (cachedMeta.instructors?.length) metadata.instructors = cachedMeta.instructors;
        if (cachedMeta.eventTypes?.length) metadata.eventTypes = cachedMeta.eventTypes;
      }
      const indexStartedAt = timetablePerfNow();
      buildMetaMaps();
      mergeMetadataFromEvents(cachedEvents);
      recordTimetableTiming('cache-index', indexStartedAt, { eventCount: cachedEvents.length });
      hasCached = true;
      renderTimetableGrid('warm-cache');
    }
  } catch (e) {
    console.warn('[Timetable] Cache read failed:', e);
  }

  // Re-entry policy: trust a young timetable cache, keep bookings near-live,
  // and never spin the chips for data that is already painted.
  let cachedAt = 0;
  try { cachedAt = Number(localStorage.getItem(accountScopedKey(CACHE_KEY_TIME))) || 0; } catch (_) {}
  const plan = decideRefresh({
    force, hasCached,
    timetableAgeMs: cachedAt ? Date.now() - cachedAt : Infinity,
    contextAgeMs: lastContextAt ? Date.now() - lastContextAt : Infinity,
  });
  if (plan.skip) return;
  const silent = plan.silent;

  // 2. If cold start without any cached data, show spinner while initial fetch completes
  if (!hasCached) {
    ttContainer.innerHTML = renderTimetableSkeleton();
  }

  isPrefetching = true;
  pendingGymIds = null; // fetch started, nothing flushed yet: every gym counts as pending
  prefetchError = null;
  const generation = prefetchGeneration;

  try {
    // U4-7: progressive load. The page context (metadata, bookings, ...) and the
    // per-gym timetable fetches all start TOGETHER; the grid renders as soon as
    // the first gym answers (or after a 4 s grace window with whatever has
    // landed) instead of waiting for the slowest gym. Late gyms merge in.
    const refreshStartedAt = timetablePerfNow();
    const metadataStartedAt = timetablePerfNow();
    const prefetchWeeks = userSettings.prefetchWeeks || 4;
    const startDate = new Date();
    const startStr = startDate.toISOString().split('T')[0];
    const endDate = new Date();
    endDate.setDate(endDate.getDate() + (prefetchWeeks * 7));
    const endStr = endDate.toISOString().split('T')[0];

    const contextP = Promise.all([
      loadMetadata(force).finally(() => recordTimetableTiming('metadata-refresh', metadataStartedAt)),
      api.getBookings({ silent, cacheTtlMs: 120000 }),
      api.getWaitlists({ silent }),
      api.getAutoBookings().catch(() => cache.autoBookings || []),
      api.getStudioPreferences().catch(() => cache.studioPrefs || {}),
    ]).then(([, bookingsRes, waitlistsRes, autoBookingsRes, studioPrefsRes]) => {
      if (generation !== prefetchGeneration) return;
      lastContextAt = Date.now();
      cache.bookings = bookingsRes || [];
      cache.waitlists = waitlistsRes || [];
      // U1-12: the overlap check reads the server's booking_cache, so keep it as
      // fresh as this view of the bookings (it was only synced from My Bookings).
      syncBookingCache(cache.bookings);
      cache.autoBookings = autoBookingsRes || [];
      cache.studioPrefs = studioPrefsRes || {};
    });
    // Context (bookings etc.) may land after the first paint: repaint so buttons are right.
    contextP.then(() => { if (generation === prefetchGeneration && timetableEvents.length) renderPreservingScroll('context-ready'); }).catch(() => {});
    contextP.catch(() => {}); // a failure is surfaced below; the gate must not throw
    // The first paint waits for the page context only up to the grace window, so
    // a slow bookings call cannot hold the timetable back either.
    const contextGate = Promise.race([contextP.catch(() => {}), new Promise((r) => setTimeout(r, PROGRESSIVE_GRACE_MS))]);

    // Cached rows of a gym that has not answered yet stay on screen (stale while
    // revalidate) so a late gym replaces its own rows in place instead of vanishing.
    const staleEvents = timetableEvents.slice();
    let flushChain = Promise.resolve();
    const applyFlush = async ({ events, pending, failed, final }) => {
      await contextGate;
      if (generation !== prefetchGeneration) return;
      pendingGymIds = final ? [] : (pending || []).map(String);
      if (final && !events.length) { renderPreservingScroll('network-refresh'); return; } // every gym failed/empty: keep what we had, drop the skeleton
      // A failed gym keeps its cached rows exactly like a pending one, and so
      // does the persisted cache below (it never loses a gym to a failed fetch).
      timetableEvents = carryStaleRows(staleEvents, events, { pending, failed }).filter(event => isGymAvailable(event.gymId));
      mergeMetadataFromEvents(timetableEvents);
      buildMetaMaps();
      if (final) {
        try {
          await cacheSet(accountScopedKey(CACHE_KEY_EVENTS), timetableEvents);
          await cacheSet(accountScopedKey(CACHE_KEY_META), {
            locations: metadata.locations,
            studios: metadata.studios,
            instructors: metadata.instructors,
            eventTypes: metadata.eventTypes
          });
          // Carried rows are not fresh: do not restart the cache TTL for them.
          if (!(failed && failed.length)) localStorage.setItem(accountScopedKey(CACHE_KEY_TIME), String(Date.now()));
        } catch (e) {
          console.warn('[Timetable] Failed to cache events:', e);
        }
      }
      // Rows are replaced wholesale on a late merge; keep the reader's place.
      renderPreservingScroll(final ? 'network-refresh' : 'progressive-merge');
    };

    // `force` here is the user pressing refresh (or pull-to-refresh), which is
    // the one case that should reach past the SHARED server cache to the
    // provider. Ordinary renders ride the cache — that is what makes the second
    // load fast.
    const freshEvents = !plan.timetable ? timetableEvents : await api.getTimetableProgressive(
      { startDate: startStr, endDate: endStr, refresh: force },
      { graceMs: PROGRESSIVE_GRACE_MS, silent, onFlush: (info) => { flushChain = flushChain.then(() => applyFlush(info)).catch((e) => console.warn('[Timetable] merge failed:', e)); } },
    );
    await flushChain;
    await contextP;
    recordTimetableTiming('network-refresh', refreshStartedAt, {
      eventCount: freshEvents?.length || 0,
    });
    if (generation !== prefetchGeneration) {
      // The gym set changed mid-flight: this answer belongs to the old set.
      isPrefetching = false;
      prefetchQueued = false;
      return prefetchTimetableData(true);
    }
    isPrefetching = false;
    renderPreservingScroll('network-refresh');
    if (prefetchQueued) { prefetchQueued = false; return prefetchTimetableData(true); }
  } catch (err) {
    isPrefetching = false;
    prefetchError = err.message;
    announceTimetableRendered();
    console.error('[Timetable] Prefetch failed:', err);
    if (!hasCached) {
      ttContainer.innerHTML = `
        <div style="padding: 40px 20px; text-align: center; color: var(--text-secondary);">
          <p style="font-size:16px;margin-bottom:8px">${COPY.timetable.noCachedTimetable}</p>
          <p style="font-size:13px;color:var(--text-tertiary)">${COPY.timetable.connectInternet}</p>
          <button id="app-timetable-retry-btn" class="app-btn app-btn--secondary" style="margin-top: 12px;">${COPY.timetable.retry}</button>
        </div>
      `;
      const retryBtn = document.getElementById('app-timetable-retry-btn');
      if (retryBtn) {
        retryBtn.onclick = () => prefetchTimetableData(true);
      }
    }
  }
}

// Generate the dropdown filter option checklists
// activeIds: { locationIds, instructorIds, classTypeIds } — each a Set of IDs from interdependently-filtered events
function setupDropdownFilters({ locationIds, instructorIds, classTypeIds } = {}) {
  const container = document.getElementById('app-timetable-filters-container');
  if (!container) return;

  // Gym filter (rendered only when >1 gym linked)
  const linked = getLinkedGyms() || [];
  const gymDropdown = document.getElementById('app-ms-gym');
  if (gymDropdown) {
    if (linked.length > 1) {
      gymDropdown.style.display = 'block';
      const gymItems = linked.map(g => ({
        id: g.gym_id || g.id,
        name: g.gym_name || g.name || g.gym_id || g.id,
      }));
      populateOptionsList('app-ms-gym', gymItems, selectedGyms, 'gym');
      updateTriggerLabel('app-ms-gym', selectedGyms, COPY.timetable.allGyms, 'Gym');
    } else {
      gymDropdown.style.display = 'none';
    }
  }

  // These id sets are built from a MIX of sources — raw event fields (numbers)
  // and normalized metadata (strings) — so every membership test compares as a
  // string. A `Number()` here silently matched nothing once studio.locationId
  // became normalized, and the filter rendered empty with no error at all.
  const hasId = (set, id) => set.has(String(id)) || set.has(Number(id));

  const locationsToRender = (!locationIds || locationIds.size === 0)
    ? metadata.locations
    : metadata.locations.filter(l => hasId(locationIds, l.id));

  // Instructors filtered to timetable data, sorted alphabetically
  const instructorPool = (!instructorIds || instructorIds.size === 0)
    ? metadata.instructors
    : metadata.instructors.filter(i => hasId(instructorIds, i.id));
  const instructorsToRender = instructorPool.map(i => ({ ...i, id: instructorToken(i.gymId, i.id) })).sort((a, b) => {
    const nameA = (a.full_name || a.name || '').toLowerCase();
    const nameB = (b.full_name || b.name || '').toLowerCase();
    return nameA.localeCompare(nameB);
  });

  const eventTypesToRender = (!classTypeIds || classTypeIds.size === 0)
    ? metadata.eventTypes
    : metadata.eventTypes.filter(t => hasId(classTypeIds, t.id));

  populateOptionsList('app-ms-location', locationsToRender, selectedLocations, 'location');
  // Normalized instructors expose `name`; the old raw CodexFit shape used
  // `full_name`, and the default labelField is already 'name'.
  populateOptionsList('app-ms-instructor', instructorsToRender, selectedInstructors, 'instructor');

  // Event Type groups (Ride, Strength, etc.)
  // `group` is a plain string on the normalized shape — it is both the id the
  // filter selects by and the label it renders, and it is DELIBERATELY
  // shared across gyms: selecting "Boxing" means "Boxing at either gym",
  // unlike location/instructor where two gyms' entries are genuinely
  // different things that happen to share a name.
  //
  // Bucketed to the SAME coarse categories the discipline pill on each row
  // already renders (getDiscipline() in cards.js) rather than the raw
  // `class_type.name` — a specific MarianaTek class type ("BOXING Core &
  // Power", "BOXING Drills & Endurance", "Small Group PT"…) produced a much
  // longer, noisier filter list than the handful of categories (Boxing,
  // Train, Recovery, PT…) a person actually filters by, and the two were
  // liable to drift out of sync if classified separately. This IS a coarser
  // grouping than before — a saved filter selection from before this change
  // stored the specific class-type string and won't match a bucket label, so
  // an existing "class type" default will show no classes until re-saved.
  const seenGroupKeys = new Set();
  const eventTypeGroups = eventTypesToRender
    .filter(t => t.group)
    .map(t => ({ ...t, bucketLabel: discLabel(t.group, t.gymId) }))
    .filter(t => {
      const key = `${t.gymId || ''}:${t.bucketLabel}`;
      if (seenGroupKeys.has(key)) return false;
      seenGroupKeys.add(key);
      return true;
    })
    .map(t => ({ id: t.bucketLabel, name: t.bucketLabel, gymId: t.gymId }))
    .sort((a, b) => a.name.localeCompare(b.name) || (a.gymId || '').localeCompare(b.gymId || ''));

  populateOptionsList('app-ms-class-type', eventTypeGroups, selectedEventTypes, 'class-type');
  
  // Set labels
  updateTriggerLabel('app-ms-location', selectedLocations, COPY.timetable.allLocations, 'Location');
  updateTriggerLabel('app-ms-instructor', selectedInstructors, COPY.timetable.allInstructors, 'Instructor');
  updateTriggerLabel('app-ms-class-type', selectedEventTypes, COPY.timetable.allTypes, 'Type');

  // Bookmarked button class
  const bookmarksFilterBtn = document.getElementById('app-filter-favorites-only');
  if (bookmarksFilterBtn) {
    if (showBookmarksOnly) {
      bookmarksFilterBtn.classList.add('active');
      bookmarksFilterBtn.textContent = COPY.static.bookmarked.replace('♡', '♥');
    } else {
      bookmarksFilterBtn.classList.remove('active');
      bookmarksFilterBtn.textContent = COPY.static.bookmarked;
    }
  }

  setupFilterEventListeners();
}

// Two gyms can publish a location or instructor under an identical display
// name (e.g. both call a studio "SW1"). The selection is already gym-qualified
// (each item keeps its own id), so this is a label-legibility fix only —
// suffix the gym's short name, but ONLY where the plain label actually
// collides with another item from a DIFFERENT gym; most labels stay as-is.
// `pool` should be the full metadata array (not whatever's currently
// rendered/filtered) so an item's label doesn't flip disambiguated/plain as
// the day or other filters narrow which ids are in view (UI-UX backlog
// T4/C2). Recomputes each pool item's base label rather than caching one onto
// the object — those objects are the same ones persisted to the IndexedDB
// metadata cache, and stamping a throwaway field onto them would serialize it.
function disambiguateGymLabel(item, baseLabel, pool, baseLabelFn) {
  if (!item.gymId || !pool) return baseLabel;
  const collides = pool.some(other =>
    other !== item && other.gymId && other.gymId !== item.gymId &&
    baseLabelFn(other).toLowerCase() === baseLabel.toLowerCase()
  );
  return collides ? `${baseLabel} (${getGymShortName(item.gymId)})` : baseLabel;
}

function locationBaseLabel(item) {
  return trimLocation((item.name || '').trim(), item.gymName || getGymShortName(item.gymId));
}
function instructorBaseLabel(item) {
  return (item.name || item.full_name || `${item.first_name || ''} ${item.last_name || ''}`).trim();
}

// Helper to populate individual dropdown list options
function populateOptionsList(dropdownId, items, selectedArray, type, labelField = 'name') {
  const dropdown = document.getElementById(dropdownId);
  if (!dropdown) return;
  const menu = dropdown.querySelector('.app-ms-menu');
  const list = dropdown.querySelector('.app-ms-options-list');
  if (!list) return;

  // Instructor dropdown: inject instant-search input once, then wire it
  if (dropdownId === 'app-ms-instructor' && menu) {
    let searchInput = menu.querySelector('.app-ms-search');
    if (!searchInput) {
      searchInput = document.createElement('input');
      searchInput.type = 'text';
      searchInput.className = 'app-ms-search';
      searchInput.placeholder = COPY.timetable.searchInstructors;
      menu.insertBefore(searchInput, list);
    }
    searchInput.oninput = () => {
      const q = searchInput.value.toLowerCase();
      // A gym subheading has no text of its own to match — hide it whenever
      // every option below it (up to the next heading) is filtered out,
      // otherwise a search with no matches in one gym leaves its heading
      // floating above an empty gap.
      let currentHeading = null;
      let currentHeadingHasMatch = false;
      const closeGroup = () => { if (currentHeading) currentHeading.style.display = currentHeadingHasMatch ? '' : 'none'; };
      Array.from(list.children).forEach(child => {
        if (child.classList.contains('app-ms-group-heading')) {
          closeGroup();
          currentHeading = child;
          currentHeadingHasMatch = false;
          return;
        }
        const text = child.querySelector('span')?.textContent?.toLowerCase() || '';
        const matches = text.includes(q);
        child.style.display = matches ? '' : 'none';
        if (matches) currentHeadingHasMatch = true;
      });
      closeGroup();
    };
  }

  const isLocation = dropdownId === 'app-ms-location';
  const isInstructor = dropdownId === 'app-ms-instructor';
  const isClassType = dropdownId === 'app-ms-class-type';
  // Location/instructor group AND disambiguate (two gyms' entries can share a
  // display name but are genuinely different things). Class-type groups only
  // — its id is deliberately the same across gyms (see setupDropdownFilters),
  // so suffixing a gym name onto it would imply a distinction that isn't real.
  const groupable = isLocation || isInstructor || isClassType;
  const pool = isLocation ? metadata.locations : isInstructor ? metadata.instructors : null;
  const baseLabelFn = isLocation ? locationBaseLabel : instructorBaseLabel;

  const labelOf = (item) => {
    if (isClassType) return item.name;
    if (!groupable) return (item[labelField] || item.name || `${item.first_name || ''} ${item.last_name || ''}`).trim();
    return disambiguateGymLabel(item, baseLabelFn(item), pool, baseLabelFn);
  };

  list.innerHTML = '';

  // Group under a gym subheading only when THIS list actually spans more than
  // one gym — a single-gym filtered view (or a single-gym account) renders
  // exactly as before, with no subheading at all.
  const distinctGymIds = groupable ? [...new Set(items.filter(i => i.gymId).map(i => i.gymId))] : [];
  if (groupable && distinctGymIds.length > 1) {
    const linkedOrder = (getLinkedGyms() || []).map(g => g.gym_id || g.id);
    const orderedGymIds = [...distinctGymIds].sort((a, b) => linkedOrder.indexOf(a) - linkedOrder.indexOf(b));
    orderedGymIds.forEach(gymId => {
      const heading = document.createElement('div');
      heading.className = 'app-ms-group-heading';
      heading.textContent = getGymShortName(gymId);
      list.appendChild(heading);
      items.filter(i => i.gymId === gymId).forEach(item => list.appendChild(buildFilterOptionLabel(item, labelOf(item), selectedArray, type)));
    });
    // An item with no gymId at all shouldn't happen once every gym stamps
    // one, but this keeps a stray entry visible rather than silently dropped.
    items.filter(i => !i.gymId).forEach(item => list.appendChild(buildFilterOptionLabel(item, labelOf(item), selectedArray, type)));
    return;
  }

  items.forEach(item => list.appendChild(buildFilterOptionLabel(item, labelOf(item), selectedArray, type)));
}

function buildFilterOptionLabel(item, labelText, selectedArray, type) {
  const isChecked = selectedArray.includes(String(item.id));
  const label = document.createElement('label');
  label.className = 'app-ms-option-label';
  label.innerHTML = `
    <input type="checkbox" class="app-ms-checkbox" data-type="${escapeHtml(type)}" data-id="${escapeHtml(item.id)}" ${isChecked ? 'checked' : ''} style="cursor: pointer;">
    <span>${escapeHtml(labelText)}</span>
  `;
  return label;
}

// Update the select button trigger text description
function updateTriggerLabel(dropdownId, selectedArray, defaultText, labelSingular) {
  const dropdown = document.getElementById(dropdownId);
  if (!dropdown) return;
  const labelTextEl = dropdown.querySelector('.app-ms-trigger-text');
  if (!labelTextEl) return;

  if (selectedArray.length === 0) {
    labelTextEl.textContent = defaultText;
  } else if (selectedArray.length === 1) {
    // Resolve single item name
    let name = formatCopyText(COPY.timetable.selectedOne, { count: 1 });
    if (dropdownId === 'app-ms-gym') {
      const g = (getLinkedGyms() || []).find(x => String(x.gym_id || x.id) === selectedArray[0]);
      if (g) name = g.gym_name || g.name || g.gym_id || g.id;
    } else if (dropdownId === 'app-ms-location') {
      const loc = metadata.locations.find(l => String(l.id) === selectedArray[0]);
      if (loc) name = disambiguateGymLabel(loc, locationBaseLabel(loc), metadata.locations, locationBaseLabel);
    } else if (dropdownId === 'app-ms-instructor') {
      const instr = findInstructor(metadata.instructors, selectedArray[0]);
      if (instr) name = disambiguateGymLabel(instr, instructorBaseLabel(instr), metadata.instructors, instructorBaseLabel);
    } else if (dropdownId === 'app-ms-class-type') {
      // The selection id IS the bucket label (see setupDropdownFilters) — no
      // lookup needed, unlike the other dropdowns where the id is a provider id.
      name = selectedArray[0];
    }
    labelTextEl.textContent = name;
  } else {
    labelTextEl.textContent = formatCopyText(COPY.timetable.selectedMany, {
      count: selectedArray.length, label: labelSingular, plural: selectedArray.length !== 1 ? 's' : '',
    });
  }
}

// Setup multiselect dropdown toggle event bindings
function setupFilterEventListeners() {
  const container = document.getElementById('app-timetable-filters-container');
  if (!container) return;

  // 1. Toggle open dropdowns on trigger clicks
  container.querySelectorAll('.app-ms-trigger').forEach(trigger => {
    trigger.onclick = (e) => {
      e.stopPropagation();
      const dropdown = trigger.parentElement;
      const menu = dropdown.querySelector('.app-ms-menu');
      const arrow = trigger.querySelector('.app-ms-arrow');
      const isVisible = menu.style.display === 'block';

      // Close all first
      container.querySelectorAll('.app-ms-menu').forEach(m => m.style.display = 'none');
      container.querySelectorAll('.app-ms-arrow').forEach(a => a.style.transform = 'rotate(0deg)');

      if (!isVisible) {
        menu.style.display = 'block';
        if (arrow) arrow.style.transform = 'rotate(180deg)';
        openDropdownId = dropdown.id;
      } else {
        openDropdownId = null;
      }
    };
  });

  // Stop clicks inside dropdowns from propagating and closing the menu
  container.querySelectorAll('.app-ms-dropdown').forEach(dropdown => {
    dropdown.onclick = (e) => e.stopPropagation();
  });

  // Document listener to close dropdowns when clicking outside
  document.onclick = () => {
    container.querySelectorAll('.app-ms-menu').forEach(m => m.style.display = 'none');
    container.querySelectorAll('.app-ms-arrow').forEach(a => a.style.transform = 'rotate(0deg)');
    openDropdownId = null;
  };

  // 2. Options checkbox change listeners
  container.querySelectorAll('.app-ms-checkbox').forEach(checkbox => {
    checkbox.onchange = (e) => {
      const type = checkbox.getAttribute('data-type');
      const id = checkbox.getAttribute('data-id');
      const isChecked = checkbox.checked;

      if (type === 'gym') {
        if (isChecked) {
          if (!selectedGyms.includes(id)) selectedGyms.push(id);
        } else {
          selectedGyms = selectedGyms.filter(x => x !== id);
        }
        updateTriggerLabel('app-ms-gym', selectedGyms, COPY.timetable.allGyms, 'Gym');
      } else if (type === 'location') {
        if (isChecked) {
          if (!selectedLocations.includes(id)) selectedLocations.push(id);
        } else {
          selectedLocations = selectedLocations.filter(x => x !== id);
        }
        updateTriggerLabel('app-ms-location', selectedLocations, COPY.timetable.allLocations, 'Location');
      } else if (type === 'instructor') {
        if (isChecked) {
          if (!selectedInstructors.includes(id)) selectedInstructors.push(id);
        } else {
          selectedInstructors = selectedInstructors.filter(x => x !== id);
        }
        updateTriggerLabel('app-ms-instructor', selectedInstructors, COPY.timetable.allInstructors, 'Instructor');
      } else if (type === 'class-type') {
        if (isChecked) {
          if (!selectedEventTypes.includes(id)) selectedEventTypes.push(id);
        } else {
          selectedEventTypes = selectedEventTypes.filter(x => x !== id);
        }
        updateTriggerLabel('app-ms-class-type', selectedEventTypes, COPY.timetable.allTypes, 'Type');
      }

      scrollResultsToTop();
      renderTimetableGrid();
    };
  });

  // 3. Clear button inside individual menus
  container.querySelectorAll('.app-ms-dropdown').forEach(dropdown => {
    const clearBtn = dropdown.querySelector('.app-ms-clear-btn');
    if (clearBtn) {
      clearBtn.onclick = (e) => {
        e.stopPropagation();
        const idAttr = dropdown.id;
        dropdown.querySelectorAll('.app-ms-checkbox').forEach(c => c.checked = false);

        if (idAttr === 'app-ms-gym') {
          selectedGyms = [];
          updateTriggerLabel('app-ms-gym', selectedGyms, COPY.timetable.allGyms, 'Gym');
        } else if (idAttr === 'app-ms-location') {
          selectedLocations = [];
          updateTriggerLabel('app-ms-location', selectedLocations, COPY.timetable.allLocations, 'Location');
        } else if (idAttr === 'app-ms-instructor') {
          selectedInstructors = [];
          updateTriggerLabel('app-ms-instructor', selectedInstructors, COPY.timetable.allInstructors, 'Instructor');
        } else if (idAttr === 'app-ms-class-type') {
          selectedEventTypes = [];
          updateTriggerLabel('app-ms-class-type', selectedEventTypes, COPY.timetable.allTypes, 'Type');
        }
        scrollResultsToTop();
        renderTimetableGrid();
      };
    }
  });

  // 4. Global Bookmarked toggle click handler
  const bookmarksFilterBtn = document.getElementById('app-filter-favorites-only');
  if (bookmarksFilterBtn) {
    bookmarksFilterBtn.onclick = () => {
      showBookmarksOnly = !showBookmarksOnly;
      if (showBookmarksOnly) {
        bookmarksFilterBtn.classList.add('active');
        bookmarksFilterBtn.textContent = COPY.static.bookmarked.replace('♡', '♥');
      } else {
        bookmarksFilterBtn.classList.remove('active');
        bookmarksFilterBtn.textContent = COPY.static.bookmarked;
      }
      scrollResultsToTop();
      renderTimetableGrid();
    };
  }

  // 5. Global Clear All click handler
  const clearAllFiltersBtn = document.getElementById('app-btn-clear-all-filters');
  if (clearAllFiltersBtn) {
    clearAllFiltersBtn.onclick = () => {
      selectedGyms = [];
      selectedLocations = [];
      selectedInstructors = [];
      selectedEventTypes = [];
      showBookmarksOnly = false;
      
      container.querySelectorAll('.app-ms-checkbox').forEach(c => c.checked = false);
      
      updateTriggerLabel('app-ms-gym', selectedGyms, COPY.timetable.allGyms, 'Gym');
      updateTriggerLabel('app-ms-location', selectedLocations, COPY.timetable.allLocations, 'Location');
      updateTriggerLabel('app-ms-instructor', selectedInstructors, COPY.timetable.allInstructors, 'Instructor');
      updateTriggerLabel('app-ms-class-type', selectedEventTypes, COPY.timetable.allTypes, 'Type');
      
      if (bookmarksFilterBtn) {
        bookmarksFilterBtn.classList.remove('active');
        bookmarksFilterBtn.textContent = COPY.static.bookmarked;
      }

      scrollResultsToTop();
      renderTimetableGrid();
      showToast(COPY.timetable.allFiltersCleared, 'success');
    };
  }

  // 6. Global Save Defaults click handler
  const saveDefaultFiltersBtn = document.getElementById('app-btn-save-default-filters');
  let isSavingDefaults = false;
  if (saveDefaultFiltersBtn) {
    saveDefaultFiltersBtn.onclick = async () => {
      if (isSavingDefaults) return;
      if (inSearchScope()) { showToast(COPY.search.saveBlocked, 'warning'); return; }   // search-scope filters are never saved
      isSavingDefaults = true;

      const defaultFilters = {
        gyms: selectedGyms,
        locations: selectedLocations,
        instructors: selectedInstructors,
        eventTypes: selectedEventTypes,
        showBookmarksOnly: showBookmarksOnly
      };

      const originalText = saveDefaultFiltersBtn.innerHTML;
      saveDefaultFiltersBtn.style.cursor = 'not-allowed';
      saveDefaultFiltersBtn.innerHTML = COPY.timetable.savingFilters;

      try {
        if (!guardedSaveDefaults(localStorage, defaultFiltersKey(), defaultFilters, overlayActive)) {
          // Filters that came from a link are never persisted (U4-19): Clear them first.
          showToast(COPY.timetable.overlaySaveBlocked, 'warning');
          isSavingDefaults = false;
          saveDefaultFiltersBtn.innerHTML = originalText;
          saveDefaultFiltersBtn.style.cursor = 'pointer';
          return;
        }
        // Persist to the account so it follows the user across devices. A failed
        // network save is non-fatal: the local copy is kept and re-pushed on next load.
        try {
          await api.updateSettings({ defaultFilters });
          userSettings.defaultFilters = defaultFilters;
        } catch (e) { console.warn('[Timetable] Server save of default filters failed:', e); }
        savedFilterState = savedToState(defaultFilters);
        urlReplaceOnce = true; syncUrlFromState();
        setTimeout(() => {
          saveDefaultFiltersBtn.innerHTML = COPY.timetable.savedFilters;
          saveDefaultFiltersBtn.style.background = 'var(--success)';
          saveDefaultFiltersBtn.style.color = 'var(--on-accent-fill)';
          showToast(COPY.timetable.filtersSaved, 'success');
          
          setTimeout(() => {
            saveDefaultFiltersBtn.innerHTML = originalText;
            saveDefaultFiltersBtn.style.background = '';
            saveDefaultFiltersBtn.style.color = '';
            saveDefaultFiltersBtn.style.cursor = 'pointer';
            isSavingDefaults = false;
          }, 1200);
        }, 300);
      } catch (e) {
        showToast(COPY.timetable.filtersSaveFailed, 'error');
        saveDefaultFiltersBtn.innerHTML = originalText;
        saveDefaultFiltersBtn.style.cursor = 'pointer';
        isSavingDefaults = false;
      }
    };
  }
}

// ── Keyword search (pure logic: ui/timetable-search.js, UI: timetable-search-ui.js) ──
// The index is memoised on the events array + the minute, so typing never
// re-walks thousands of events and a class that has started drops out.
let searchIndexMemo = { events: null, minute: 0, index: null };
function getSearchIndex() {
  const minute = Math.floor(Date.now() / 60000);
  if (searchIndexMemo.events !== timetableEvents || searchIndexMemo.minute !== minute) {
    const nowMs = Date.now();
    const linked = getLinkedGyms() || [];
    searchIndexMemo = {
      events: timetableEvents, minute,
      index: buildSearchIndex(timetableEvents.filter(e => new Date(e.startAt).getTime() >= nowMs), {
        gymNames: (id) => {
          const g = linked.find(x => String(x.gym_id || x.id) === String(id));
          const names = [g?.name || g?.gym_name, g?.shortName].filter(Boolean);
          return names.length ? names : [getGymShortName(id)];
        },
        gymLabel: (id) => getGymShortName(id),
        workoutLabel: (d) => (d ? getDiscipline(String(d)).label : ''),
        displayName: (e) => cleanClassName(e.name || '', e.discipline || ''),
        locationIdOf: (e) => eventLocationId(e),
        locationNameOf: (e) => gymScopedGet(locationMap, eventLocationId(e), e.gymId) || '',
      }),
    };
  }
  return searchIndexMemo.index;
}

// Search has its OWN filter scope (see timetable-search-state.js). The filter
// variables below are simply the "current scope": entering search snapshots the
// normal set and blanks them, so results start unfiltered and any chip the user
// adds edits the search scope; leaving restores the snapshot. Nothing in search
// scope reaches saved defaults (the save handler refuses while in scope).
const currentFilters = () => ({ gyms: selectedGyms, locations: selectedLocations, instructors: selectedInstructors, eventTypes: selectedEventTypes, bookmarks: showBookmarksOnly });
function ensureSearchScope() {
  if (!enterSearchScope(currentFilters())) return;
  const e = emptyFilters();
  selectedGyms = e.gyms; selectedLocations = e.locations; selectedInstructors = e.instructors; selectedEventTypes = e.eventTypes; showBookmarksOnly = false;
}
function restoreFromSearchScope() {
  const snap = leaveSearchScope();
  if (!snap) return;
  selectedGyms = snap.gyms; selectedLocations = snap.locations; selectedInstructors = snap.instructors; selectedEventTypes = snap.eventTypes; showBookmarksOnly = snap.bookmarks;
}
// Leave search entirely: restore the normal filters exactly, drop the text.
export function exitSearch() {
  restoreFromSearchScope();
  if (getSearchQuery()) setSearchQuery('');   // its listener repaints
  else renderTimetableGrid('search');
}

// A suggestion becomes a filter on the EXISTING system, in the search scope.
function applySearchPick(item) {
  ensureSearchScope();
  const add = (arr, v) => (arr.includes(String(v)) ? arr : [...arr, String(v)]);
  if (item.type === 'instructor') {
    const next = addInstructorSearchFilter(currentFilters(), item.gymId, item.id);
    selectedGyms = next.gyms;
    selectedInstructors = next.instructors;
  }
  else if (item.type === 'location') selectedLocations = add(selectedLocations, item.id);
  else if (item.type === 'gym') selectedGyms = add(selectedGyms, item.id);
  else if (item.type === 'workout') selectedEventTypes = add(selectedEventTypes, item.id);
  renderTimetableGrid('search');
}

let searchSubscribed = false;
function subscribeSearch() {
  if (searchSubscribed) return;
  searchSubscribed = true;
  // reason 'search' = paint from memory. The default 'interaction' render awaits
  // two API calls (auto-book queue, studio prefs) before drawing; on the dev twin
  // that was ~1s of dead UI after every search tap. Search changes no server state.
  onSearchChange((q) => {
    if (q) ensureSearchScope();
    else if (inSearchScope() && filtersAreEmpty(currentFilters())) restoreFromSearchScope();   // nothing left to search by
    renderTimetableGrid('search');
  });
}

export { passesDisciplineFilter } from './cards';

let deferredFilterTimer = null;

function scheduleDeferredFilterRender() {
  if (deferredFilterTimer) clearTimeout(deferredFilterTimer);
  deferredFilterTimer = setTimeout(() => {
    deferredFilterTimer = null;
    renderTimetableGrid('filter');
  }, 100);
}

export function flushDeferredFilterRender() {
  if (deferredFilterTimer) {
    clearTimeout(deferredFilterTimer);
    deferredFilterTimer = null;
    renderTimetableGrid('filter');
  }
}

// Workout bucket label for a class group. Gyms whose class types carry
// duration/audience variants ("Recovery 30m") fold them into one bucket;
// Psycle's (rolling-weekly) group is left exactly as the provider names it.
function discLabel(group, gymId) {
  const g = String(group);
  return getDiscipline(gymId && !isRollingWeeklyGym(gymId) ? stripVariantSuffix(g) : g).label;
}

// The picks that can still apply under the other filters (ui/effective-filters.js). The stored
// selected* arrays keep hidden picks, so a gym toggled back on restores them; rows, chips and
// drawer summaries all read this, never the stored arrays.
function effectiveFilters() {
  return effectiveFilterState(currentFilterState(), {
    gymIds: (getLinkedGyms() || []).map(g => String(g.gym_id || g.id)),
    locations: metadata.locations,
    workouts: buildWorkoutOptions({
      eventTypes: metadata.eventTypes, events: timetableEvents, gymOk: () => true, labelOf: (g, gid) => discLabel(g, gid),
    }),
  });
}

function countMatchingEventsQuick() {
  const eff = effectiveFilters();
  const now = new Date();
  let count = 0;
  for (let i = 0; i < timetableEvents.length; i++) {
    const e = timetableEvents[i];
    if (new Date(e.startAt) < now) continue;
    if (eff.gyms.length > 0 && (!e.gymId || !eff.gyms.includes(String(e.gymId)))) continue;
    if (!passesLocationFilter(eff.locations, eventLocationId(e))) continue;
    if (!passesInstructorFilter(eff.instructors, e.gymId, (e.instructors || []).map(x => x.id))) continue;
    if (eff.eventTypes.length > 0) {
      const et = metadata.eventTypes.find(t => sameId(t.id, e.classTypeId) && (!e.gymId || t.gymId === e.gymId));
      const rawGroup = e.discipline ?? (et?.group != null ? String(et.group) : null);
      const etGroupId = rawGroup != null ? discLabel(String(rawGroup), e.gymId) : null;
      if (!passesDisciplineFilter(eff.eventTypes, etGroupId)) continue;
    }
    if (showBookmarksOnly && !isFavouriteEvent(e)) continue;
    count++;
  }
  return count;
}

// U2-5: adapter between this module's filter state and ui/filter-rail.js.
// The rail owns no state; every mutation goes through here, then re-renders.
function buildFilterRailCtx(eventsExcluding, resultCount, searchGymIds = null) {
  const arrays = {
    gyms: () => selectedGyms, locations: () => selectedLocations,
    instructors: () => selectedInstructors, eventTypes: () => selectedEventTypes,
  };
  const assign = (key, val) => {
    if (key === 'gyms') selectedGyms = val;
    else if (key === 'locations') selectedLocations = val;
    else if (key === 'instructors') selectedInstructors = val;
    else if (key === 'eventTypes') selectedEventTypes = val;
  };
  const linked = getLinkedGyms() || [];
  // The gym switch is the top of the hierarchy: with any gym on, every list
  // below offers only that gym's options (and stale picks are pruned on toggle).
  const gymOk = (gid) => selectedGyms.length === 0 || selectedGyms.includes(String(gid));
  const workouts = buildWorkoutOptions({
    eventTypes: metadata.eventTypes, events: timetableEvents, gymOk,
    labelOf: (g, gid) => discLabel(g, gid),
  });
  const gymOrder = linked.map(g => g.gym_id || g.id);
  const locations = metadata.locations.filter(l => gymOk(l.gymId)).sort((a, b) =>
    gymOrder.indexOf(a.gymId) - gymOrder.indexOf(b.gymId) || locationBaseLabel(a).localeCompare(locationBaseLabel(b)));
  const rerender = () => renderTimetableGrid('filter');

  const syncQuick = (c) => {
    c.state.gyms = selectedGyms;
    c.state.locations = selectedLocations;
    c.state.instructors = selectedInstructors;
    c.state.eventTypes = selectedEventTypes;
    c.state.bookmarks = showBookmarksOnly;
    c.view = effectiveFilters();
    const gOk = (gid) => selectedGyms.length === 0 || selectedGyms.includes(String(gid));
    const gOrder = linked.map(g => g.gym_id || g.id);
    c.locations = metadata.locations.filter(l => gOk(l.gymId)).sort((a, b) =>
      gOrder.indexOf(a.gymId) - gOrder.indexOf(b.gymId) || locationBaseLabel(a).localeCompare(locationBaseLabel(b)));
    c.workouts = buildWorkoutOptions({
      eventTypes: metadata.eventTypes, events: timetableEvents, gymOk: gOk,
      labelOf: (g, gid) => discLabel(g, gid),
    });
    c.instructors = metadata.instructors.filter(i => gOk(i.gymId)).sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      .map(i => ({ ...i, rawId: i.id, id: instructorToken(i.gymId, i.id) }));
    c.resultCount = countMatchingEventsQuick();
    syncFilterSheetState(c);
    scheduleDeferredFilterRender();
  };

  // Picks of a gym that is filtered out are KEPT (they return when the gym is shown again); what
  // shows and filters is the effective set (effectiveFilters), recomputed on every change.

  const ctx = {
    state: {
      gyms: selectedGyms, locations: selectedLocations, instructors: selectedInstructors,
      eventTypes: selectedEventTypes, bookmarks: showBookmarksOnly,
    },
    // What the chips, badge and drawer summaries show: the effective picks (hidden ones excluded).
    view: effectiveFilters(),
    gyms: linked.map(g => ({ id: g.gym_id || g.id, name: g.gym_name || g.name })),
    locations,
    resultCount,
    locationAlias: (l) => getLocationAlias(l.gymId, locationBaseLabel(l)),
    locationLabel: (l) => disambiguateGymLabel(l, locationBaseLabel(l), metadata.locations, locationBaseLabel),
    workouts,
    // Rail rows carry the gym-qualified token as `id`, so a pick never matches another gym's same provider id.
    instructors: metadata.instructors.filter(i => gymOk(i.gymId)).sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      .map(i => ({ ...i, rawId: i.id, id: instructorToken(i.gymId, i.id) })),
    openSearch,
    searchActive: inSearchScope(),
    searchGymIds,   // WN-5: gyms with results while searching, else null
    canBookmark: true, // F-12: gym-neutral favourites exist for every gym now
    flush: flushDeferredFilterRender,
    // The drawer closed (any way, incl. the back gesture): its edits stand; reflect them in the URL.
    onSheetClosed: () => { syncUrlFromState(); renderOverlayBanner(); },
    // Nothing picked = no filter (every chip shows unselected); picking chips
    // narrows to just those. OR within a section, AND across sections.
    isOn: (key, id) => arrays[key]().includes(String(id)),
    toggle: (key, id) => {
      const cur = arrays[key]();
      const sid = String(id);   // instructors: the id IS a gymId:id token (see instructor-filter.js)
      assign(key, cur.includes(sid) ? cur.filter(x => x !== sid) : [...cur, sid]);
      if (isFilterSheetOpen()) {
        syncQuick(ctx);
      } else {
        rerender();
      }
    },
    // Mobile quick-selector: in-memory only (never touches saved defaults, which change on Save only).
    allGyms: linked.map(g => ({ id: g.gym_id || g.id, name: g.gym_name || g.name })),
    setGymQuick: (gymId) => {
      if (!gymOrder.includes(String(gymId))) return;
      selectedGyms = nextGymSelection(selectedGyms, gymOrder, gymId);
      if (isFilterSheetOpen()) {
        syncQuick(ctx);
      } else {
        rerender();
      }
    },
    clear: (key) => {
      if (key === 'gyms') { selectedGyms = []; selectedLocations = []; } else assign(key, []);
      if (isFilterSheetOpen()) {
        syncQuick(ctx);
      } else {
        rerender();
      }
    },
    clearAll: () => {
      selectedGyms = []; selectedLocations = []; selectedInstructors = []; selectedEventTypes = [];
      showBookmarksOnly = false;
      if (isFilterSheetOpen()) {
        syncQuick(ctx);
      } else {
        rerender();
      }
    },
    toggleBookmarks: () => {
      showBookmarksOnly = !showBookmarksOnly;
      if (isFilterSheetOpen()) {
        syncQuick(ctx);
      } else {
        rerender();
      }
    },
    save: () => document.getElementById('app-btn-save-default-filters')?.click(),
  };
  return ctx;
}

// Instructor picks belong to ONE gym (locations are strict: see passesLocationFilter in lib.js).
// A location or instructor pick belongs to ONE gym. It narrows that gym's
// classes only — picking OC (Psycle) must not hide every JAB class, none of
// which could ever match it. A gym with no picks of its own passes everything.
// (Workout picks stay global: the label is shared across gyms by design.)
function passesGymScoped(selected, pool, gymId, value) {
  if (!selected.length) return true;
  const mine = selected.filter(id => pool.some(x => String(x.id) === id && (!gymId || x.gymId === gymId)));
  if (!mine.length) return true;
  return value != null && value !== '' && mine.includes(String(value));
}

function eventLocationId(e) {
  const studioObj = e.studio || gymScopedGet(studioObjMap, e.studioId, e.gymId);
  return String(studioObj?.locationId || e.locationId || '');
}

// Saved defaults from the old "everything ticked" model list EVERY option, which
// now means a real filter that changes nothing. Fold those back to "no filter"
// once, at load. Never runs again, so a user who ticks every chip on purpose
// keeps their explicit picks.
let storedFiltersNormalized = false;
function normalizeStoredFilters() {
  if (storedFiltersNormalized || !metadata.locations.length) return;
  storedFiltersNormalized = true;
  // Legacy saved defaults hold BARE instructor ids; attribute them to a gym now that metadata is loaded.
  // Never drops a pick; rewrites the stored default only with the migrated values.
  if (hasLegacyInstructors(selectedInstructors)) {
    selectedInstructors = migrateInstructorSelection(selectedInstructors, metadata.instructors, getDefaultGymId());
    try {
      const k = defaultFiltersKey(); const raw = localStorage.getItem(k);
      if (raw) { const o = JSON.parse(raw); if (hasLegacyInstructors(o.instructors)) { o.instructors = migrateInstructorSelection(o.instructors, metadata.instructors, getDefaultGymId()); localStorage.setItem(k, JSON.stringify(o)); } }
    } catch { /* storage unavailable: in-memory migration still applies */ }
  }
  const coversAll = (picked, universe) => picked.length > 0 && universe.every(id => picked.includes(id));
  const gyms = (getLinkedGyms() || []).map(g => String(g.gym_id || g.id));
  selectedGyms = selectedGyms.filter(id => gyms.includes(String(id)));
  if (coversAll(selectedGyms, gyms)) selectedGyms = [];
  if (coversAll(selectedLocations, metadata.locations.map(l => String(l.id)))) selectedLocations = [];
  if (coversAll(selectedInstructors, metadata.instructors.map(i => instructorToken(i.gymId, i.id)))) selectedInstructors = [];
  const labels = [...new Set(metadata.eventTypes.filter(t => t.group).map(t => discLabel(t.group, t.gymId)))];
  if (coversAll(selectedEventTypes, labels)) selectedEventTypes = [];
  savedFilterState = copyOf(currentFilterState());   // saved set, after the one-time fold
}

// C2-4: gyms the current network fetch is still waiting on. null = fetch running, no flush
// yet (all pending); [] = nothing pending. Drives skeleton-vs-empty-state in the grid.
let pendingGymIds = [];

// Core timetable grid and date selector rendering
/** F-12: tell read-only views of the loaded schedule (Settings > Favourites) that it changed or finished loading. */
function announceTimetableRendered() { window.dispatchEvent(new Event('app-timetable-rendered')); }

let ttStaggerPlayed = false;

// A search or filter change swaps the result set, so show it from the top (panel body AND list; desktop and mobile).
// Never called for tab returns or background re-renders.
export function scrollResultsToTop() {
  try {
    document.querySelector('main.app-body')?.scrollTo?.(0, 0);
    document.getElementById('app-timetable-grid')?.scrollTo?.(0, 0);
    resetWindowScroll();
  } catch (e) { /* jsdom */ }
}

function renderTimetableGymBanner() {
  const host = document.getElementById('app-timetable-gym-banner');
  const expired = expiredGymsFromStates();
  renderGymBanner(host, expired, {
    onReconnectOne: async (gym) => {
      const { openLinkGymModal } = await import('./settings.js');
      openLinkGymModal(gym.gym_id, null);
    },
    onReconnectMany: () => (window.switchTab ? window.switchTab('settings', { section: 'gyms' }) : null),
  });
}

export async function renderTimetableGrid(reason = 'interaction') {
  renderTimetableGymBanner();
  if (isResultSetChangeReason(reason)) scrollResultsToTop();
  const renderStartedAt = timetablePerfNow();
  const ttGrid = document.getElementById('app-timetable-grid');
  if (!ttGrid) return;

  // A render that arrives while the first fetch is still running (a credits or
  // eligibility repaint, a resize, a tab switch) has no events to draw and used
  // to wipe the loading skeleton for an empty grid, leaving a blank page until
  // the network answered. Keep the skeleton up until there is something to show.
  if (isPrefetching && timetableEvents.length === 0) {
    if (!ttGrid.querySelector('.app-skeleton, [data-skeleton]')) ttGrid.innerHTML = renderTimetableSkeleton();
    return;
  }

  // Compute interdependent dropdown options: each filter shows only values present in events
  // that match ALL OTHER active filters (but not the filter for that dropdown itself).
  normalizeStoredFilters();
  if (pendingUrlTimetable && metadata.locations.length) {
    const t = pendingUrlTimetable; pendingUrlTimetable = null;
    applyUrlTimetable(t);
  }
  const now = new Date();
  const futureEvents = timetableEvents.filter(e => new Date(e.startAt) >= now);
  // Rows filter by the EFFECTIVE picks, the same set the chips and drawer count.
  const eff = effectiveFilters();

  function eventsExcluding(excludeFilter) {
    return futureEvents.filter(e => {
      if (excludeFilter !== 'gym' && eff.gyms.length > 0) {
        if (!e.gymId || !eff.gyms.includes(String(e.gymId))) return false;
      }
      if (excludeFilter !== 'location' && !passesLocationFilter(eff.locations, eventLocationId(e))) return false;
      if (excludeFilter !== 'instructor' && !passesInstructorFilter(eff.instructors, e.gymId, (e.instructors || []).map(x => x.id))) return false;
      if (excludeFilter !== 'class-type' && eff.eventTypes.length > 0) {
        const et = metadata.eventTypes.find(t => sameId(t.id, e.classTypeId) && (!e.gymId || t.gymId === e.gymId));
        // Bucketed the same way the filter list itself is built (see
        // setupDropdownFilters) — a selected "Boxing" must match any event
        // whose specific class type buckets to Boxing, not just one literal
        // string.
        const etGroupId = (et?.group ?? e.discipline) != null ? discLabel(String(et?.group ?? e.discipline), e.gymId) : null;
        if (!passesDisciplineFilter(eff.eventTypes, etGroupId)) return false;
      }
      return true;
    });
  }

  const locationIds = new Set(eventsExcluding('location').map(e => {
    const studio = metadata.studios.find(s => sameId(s.id, e.studioId) && (!e.gymId || s.gymId === e.gymId));
    return studio ? studio.locationId : null;
  }).filter(Boolean));
  const instructorIds = new Set(eventsExcluding('instructor').map(e => e.instructors?.[0]?.id).filter(Boolean));
  const classTypeIds = new Set(eventsExcluding('class-type').map(e => e.classTypeId).filter(Boolean));

  setupDropdownFilters({ locationIds, instructorIds, classTypeIds });

  // Load auto bookings to check Scheduled indicator
  const prerequisitesStartedAt = timetablePerfNow();
  let autoBookedIds = new Set();
  const applyAutoBookings = (autoBookings = []) => {
    const list = autoBookings.data || autoBookings || [];
    list.forEach(x => {
      const id = x.event_id || x.eventId;
      if (id != null) {
        autoBookedIds.add(id);
        autoBookedIds.add(Number(id));
        autoBookedIds.add(String(id));
      }
    });
  };

  applyAutoBookings(cache.autoBookings || []);

  // Refresh the live shared studio preference maps so each row can synchronously
  // decide whether the primary action is Quick-Book (prefs exist) or Book.
  studioPrefsMap = cache.studioPrefs || studioPrefsMap || {};

  // Cache/network refresh renders already have current action state from
  // prefetchTimetableData(). Interaction renders still refresh it, but in
  // parallel rather than serially. This keeps a warm cached row paint free of
  // API/IndexedDB prerequisites while retaining mutation correctness.
  if (reason === 'interaction') {
    try {
      const [autoBookings, preferences] = await Promise.all([
        api.getAutoBookings(),
        api.getStudioPreferences(),
      ]);
      cache.autoBookings = autoBookings || [];
      cache.studioPrefs = preferences || {};
      autoBookedIds = new Set();
      applyAutoBookings(cache.autoBookings);
      studioPrefsMap = cache.studioPrefs;
    } catch (err) {
      console.warn('[Timetable] Failed to refresh row action state:', err.message);
    }
  }
  recordTimetableTiming('render-prerequisites', prerequisitesStartedAt, {
    reason,
    source: reason === 'interaction' ? 'refreshed' : 'memory',
  });

  const domStartedAt = timetablePerfNow();

  // 1. Filter events by selected dropdown metadata arrays
  const filteredEvents = timetableEvents.filter(e => {
    // Filter out past classes
    if (new Date(e.startAt) < new Date()) return false;

    // Filter by Gym
    if (eff.gyms.length > 0) {
      if (!e.gymId || !eff.gyms.includes(String(e.gymId))) return false;
    }
    // Filter by Location
    if (!passesLocationFilter(eff.locations, eventLocationId(e))) return false;
    // Filter by Instructor
    if (!passesInstructorFilter(eff.instructors, e.gymId, (e.instructors || []).map(x => x.id))) return false;
    // Filter by Class Type Group ID
    if (eff.eventTypes.length > 0) {
      // `discipline` IS the normalized group. Fall back to the metadata lookup
      // for events whose discipline the provider didn't populate. Bucketed
      // the same way the filter list is built (setupDropdownFilters) — a
      // selected "Boxing" must match any event whose specific class type
      // buckets to Boxing, not just one literal string.
      const et = metadata.eventTypes.find(t => sameId(t.id, e.classTypeId) && (!e.gymId || t.gymId === e.gymId));
      const rawGroup = e.discipline ?? (et?.group != null ? String(et.group) : null);
      const etGroupId = rawGroup != null ? discLabel(String(rawGroup), e.gymId) : null;
      if (!passesDisciplineFilter(eff.eventTypes, etGroupId)) return false;
    }
    // Filter by Bookmarked Only
    // F-12: every gym has favourites now (native or local); the row's OWN gym's list decides.
    if (showBookmarksOnly && !isFavouriteEvent(e)) return false;
    return true;
  });

  // 2. Sort remaining filtered events chronologically
  const sortedEvents = [...filteredEvents].sort((a, b) => new Date(a.startAt) - new Date(b.startAt));

  // 2b. Keyword search (Enter on free text): a flat, chronological list across
  // every loaded week, narrowed by the same filters. It replaces the day view
  // only; nothing here touches saved filter defaults.
  subscribeSearch();
  const searchText = getSearchQuery();
  const searchTokens = tokenize(searchText);
  const searching = inSearchScope();
  let searchResults = null;
  if (searching) {
    const keep = new Set(filteredEvents.map(e => `${e.gymId}:${e.id}`));
    // No text (filter-only search) lists everything the scope's filters allow.
    searchResults = searchTokens.length
      ? searchEvents(getSearchIndex(), searchText).filter(e => keep.has(`${e.gymId}:${e.id}`))
      : sortedEvents;
  }

  // 3. Extract unique dates containing matching events
  const daysWithEvents = Array.from(new Set(sortedEvents.map(e => dayKeyInZone(e.startAt, zoneFor(e))))).sort();

  // 4. Validate/Update selected date state
  let defaultDay = null;
  if (daysWithEvents.length > 0) {
    // "Today" is the gym-local day: check each zone present in the list.
    const todays = [...new Set(sortedEvents.map(zoneFor))].map(z => nowInZone(z).toISODate());
    defaultDay = todays.find(t => daysWithEvents.includes(t)) || daysWithEvents[0];
    if (!selectedTimetableDate || !daysWithEvents.includes(selectedTimetableDate)) {
      selectedTimetableDate = defaultDay;
    }
  } else {
    selectedTimetableDate = null;
  }
  // U4-19: reflect day + filters in the URL, and show/hide the deep-link banner.
  lastDefaultDay = defaultDay;
  syncUrlFromState(defaultDay);
  renderOverlayBanner();

  // 5. Render Horizontal Date Carousel
  const carousel = document.getElementById('app-timetable-carousel');
  // WP7 (Option A): the strip stays under the search bar in typing and results states so the bar never
  // moves; over a cross-day list it is inert and dimmed.
  if (carousel) { carousel.hidden = false; carousel.classList.toggle('is-search-inert', searching); carousel.toggleAttribute('inert', searching); }
  if (carousel && searching) {
    // leave the strip as it was
  } else if (carousel && WEEK_STRIP_DATE_SELECTOR) {
    renderWeekStrip(carousel, daysWithEvents);
  } else if (carousel) {
    carousel.innerHTML = '';
    
    if (daysWithEvents.length === 0) {
      carousel.innerHTML = `<div style="color: var(--text-secondary); font-size: 12px; font-style: italic; padding: 8px;">${COPY.timetable.noDates}</div>`;
    } else {
      daysWithEvents.forEach(dayStr => {
        const d = new Date(dayStr);
        const isSelected = dayStr === selectedTimetableDate;
        const dayName = d.toLocaleDateString('en-GB', { weekday: 'short' });
        const dayNum = d.getDate();
        const monthName = noSept(d.toLocaleDateString('en-GB', { month: 'short' }));

        const pill = document.createElement('div');
        pill.className = `app-day-pill ${isSelected ? 'active' : ''}`;
        pill.innerHTML = `
          <span class="day-name">${dayName}</span>
          <div style="display: flex; align-items: baseline; gap: 4px; line-height: 1;">
            <span class="day-num">${dayNum}</span>
            <span class="day-month">${monthName}</span>
          </div>
        `;
        pill.onclick = () => {
          // Direction of travel: a LATER day slides the list out to the left and the new one in from the right.
          const dir = dayStr > selectedTimetableDate ? 1 : (dayStr < selectedTimetableDate ? -1 : 0);
          selectedTimetableDate = dayStr;
          carousel.querySelectorAll('.app-day-pill').forEach(p => p.classList.remove('active'));
          pill.classList.add('active');
          animateDateChange(dir, () => renderTimetableGrid());
        };
        carousel.appendChild(pill);
      });
    }
  }

  // Remove any body-appended mobile menus from the previous render, then inject
  // the mobile filter ellipsis + its menu. Both run BEFORE the table render (and
  // before the no-results early return) so the filter menu survives the purge
  // and is available even when no classes match the current filters.
  document.querySelectorAll('body > .app-mobile-menu').forEach(m => m.remove());
  if (window.matchMedia('(max-width: 768px)').matches) {
    document.getElementById('app-mobile-filter-trigger')?.remove();
    // WN-5: while searching, a gym is ticked only if it has matches (gym filter ignored so a tapped,
    // empty gym still reads as 'no results' rather than hiding the others).
    let searchGymIds = null;
    if (searching) {
      const pool = eventsExcluding('gym');
      const hits = searchTokens.length
        ? new Set(searchEvents(getSearchIndex(), searchText).map(e => `${e.gymId}:${e.id}`))
        : null;
      searchGymIds = new Set(pool.filter(e => !hits || hits.has(`${e.gymId}:${e.id}`)).map(e => String(e.gymId)));
    }
    renderFilterRail(buildFilterRailCtx(eventsExcluding, filteredEvents.length, searchGymIds));
  } else {
    removeFilterRail();
    // Found 2026-09-02: the trigger was only ever REMOVED at the top of
    // injectMobileFilterHamburger(), which only runs on this branch — so a
    // resize from mobile to desktop left the mobile ellipsis stranded in the
    // desktop filter row: present, unstyled for the wider layout, and its
    // click handler pointing at a menu of mobile-only filter controls that
    // no longer make sense next to the real dropdowns now visible.
    document.getElementById('app-mobile-filter-trigger')?.remove();
  }

  ensureSearchUi({
    getIndex: getSearchIndex,
    isLoading: () => isPrefetching && timetableEvents.length === 0,
    applyPick: applySearchPick,
    exit: exitSearch,
  });
  if (getSearchQuery() || searching) openSearch({ focus: false, suggestions: false, results: true });

  // 6. Render the Class Timetable Grid Table
  if (!selectedTimetableDate && !searching) {
    if (shouldShowPendingSkeleton({ pendingGyms: isPrefetching ? pendingGymIds : [], selectedGyms, visibleCount: 0 })) {
      if (!ttGrid.querySelector('.app-skeleton-table')) ttGrid.innerHTML = renderTimetableSkeleton();
      return;
    }
    ttGrid.innerHTML = `
      <div class="app-tt-empty" role="status">
        <span class="app-tt-empty-ico" aria-hidden="true">${icon('calendar', 40)}</span>
        <p>${COPY.timetable.noClasses}</p>
        ${document.getElementById('app-btn-clear-all-filters') ? `<button type="button" class="app-btn app-btn--primary" data-tt-clear-filters="1">${COPY.timetable.clearFilters}</button>` : ''}
      </div>
    `;
    const clearAll = ttGrid.querySelector('[data-tt-clear-filters]');
    if (clearAll) clearAll.onclick = () => document.getElementById('app-btn-clear-all-filters')?.click();
    announceTimetableRendered();
    return;
  }

  const finalEvents = searching ? searchResults : sortedEvents.filter(e => dayKeyInZone(e.startAt, zoneFor(e)) === selectedTimetableDate);
  setSearchMeta(searching ? (finalEvents.length === 1 ? COPY.search.resultsOne : formatCopyText(COPY.search.results, { count: finalEvents.length })) : '');

  // On mobile, #app-timetable-grid is the class-content scrollport. The date and
  // filter rails are its siblings, so native edge bounce cannot move those rails.
  // Desktop keeps the shared app-body scroll surface.
  const fullDateHtml = searching
    ? `<div class="app-tt-searchhead" role="status"><span class="sth-main"><span class="sth-ico" aria-hidden="true">${icon('search', 16)}</span><span class="sth-title" title="${escapeHtml(searchText)}">${escapeHtml(searchTokens.length ? formatCopyText(COPY.search.resultsFor, { text: searchText }) : COPY.search.filteredResults)}</span></span>`
      + `<button type="button" class="sth-clear" id="app-search-clear">${COPY.search.clear}</button>`
      + `<span class="sth-count">${finalEvents.length === 1 ? COPY.search.resultsOne : formatCopyText(COPY.search.results, { count: finalEvents.length })}</span></div>`
      + (finalEvents.length ? '' : `<div class="app-tt-searchnone">${escapeHtml(formatCopyText(COPY.search.none, { text: searchText }))}</div>`)
    : WEEK_STRIP_DATE_SELECTOR
    ? `<div class="app-tt-fulldate">${formatFullDate(selectedTimetableDate)}</div>`
    : '';
  ttGrid.innerHTML = `${fullDateHtml}
    <div class="app-table-container">
      <table class="app-table" style="width: 100%; border-collapse: collapse; text-align: left; table-layout: fixed;">
        <thead>
          <tr>
            <th style="width: 7%;">${COPY.timetable.timeColumn}</th>
            <th style="width: 8%;">${COPY.timetable.gymColumn}</th>
            <th style="width: 27%;">${COPY.timetable.classColumn}</th>
            <th style="width: 12%;">${COPY.timetable.instructorColumn}</th>
            <th style="width: 15%;">${COPY.timetable.locationStudioColumn}</th>
            <th style="width: 11%;">${COPY.timetable.statusColumn}</th>
            <th style="width: 20%; text-align: right;">${COPY.timetable.actionsColumn}</th>
          </tr>
        </thead>
        <tbody id="app-timetable-rows"></tbody>
      </table>
    </div>
  `;

  const tbody = ttGrid.querySelector('#app-timetable-rows');
  const clearBtn = ttGrid.querySelector('#app-search-clear');
  if (clearBtn) clearBtn.onclick = () => exitSearch();
  if (searching && !finalEvents.length) ttGrid.querySelector('.app-table-container')?.remove();
  let lastSearchDay = null;

  finalEvents.forEach(event => {
    if (searching) {
      const dayKey = dayKeyInZone(event.startAt, zoneFor(event));
      if (dayKey !== lastSearchDay) {
        lastSearchDay = dayKey;
        const h = document.createElement('tr');
        h.className = 'app-search-day';
        h.innerHTML = `<td colspan="${window.matchMedia('(max-width: 768px)').matches ? 6 : 7}">${escapeHtml(formatFullDate(dayKey))}</td>`;
        tbody.appendChild(h);
      }
    }
    tbody.appendChild(buildEventRow(event, autoBookedIds));
  });

  // Phase 5 motion: capped stagger (first 8 rows, 24 ms step, CSS-owned) on the FIRST arrival of
  // content only. Never on filter, date, refresh or background re-renders.
  if (!ttStaggerPlayed && finalEvents.length) {
    ttStaggerPlayed = true;
    tbody.classList.add('app-stagger-in');
    setTimeout(() => tbody.classList.remove('app-stagger-in'), 700);
  }

  equalizeDiscTagWidths(ttGrid);
  equalizePrimaryCTAWidths(ttGrid);
  wireTimetableSwipe();
  scheduleCardMarquees(ttGrid);
  recordTimetableTiming('render-dom', domStartedAt, {
    reason,
    eventCount: sortedEvents.length,
  });
  recordTimetableTiming('render-total', renderStartedAt, {
    reason,
    eventCount: sortedEvents.length,
  });
  if (isResultSetChangeReason(reason)) scrollResultsToTop(); // rows just changed height
  // F-12: let read-only views of the loaded schedule (Settings > Favourites) repaint when it changes.
  announceTimetableRendered();
}

function autoBookingIdSet(rows = cache.autoBookings) {
  const ids = new Set();
  (rows?.data || rows || []).forEach((row) => {
    const id = row.event_id || row.eventId;
    if (id != null) { ids.add(id); ids.add(Number(id)); ids.add(String(id)); }
  });
  return ids;
}

/** The booking state consumed by the one shared action decision. */
function eventActionState(event, autoBookedIds = autoBookingIdSet()) {
  const startDate = new Date(event.startAt);
  const isLive = isReleaseOpen(event);
  const isFullyBooked = !!event.isFull;
  const canWaitlist = !isFullWithoutWaitlist(event);
  const eventBookings = userBookings().filter((booking) => matchesEvent(booking, event));
  const isBooked = eventBookings.length > 0;
  const waitlistEntry = userWaitlists().find((entry) => matchesEvent(entry, event));
  let bookingId = null;
  let isPenalty = false;
  let graceDeadline = null;
  if (eventBookings.length === 1) {
    bookingId = eventBookings[0].bookingId ?? eventBookings[0].id;
    const bookedAt = eventBookings[0].bookedAt ?? eventBookings[0].booked_at;
    const diffHours = (startDate - new Date()) / (1000 * 60 * 60);
    isPenalty = diffHours < 12 && diffHours > 0;
    if (bookedAt && isInGracePeriod(bookedAt)) graceDeadline = new Date(bookedAt).getTime() + GRACE_PERIOD_MS;
  }
  return {
    isLive, isBooked, isOnWaitlist: !!waitlistEntry, isFullyBooked, canWaitlist, hasCredit: hasUsableCredit(event),
    isScheduled: autoBookedIds.has(event.id) || autoBookedIds.has(Number(event.id)) || autoBookedIds.has(String(event.id)),
    bookingId, isPenalty, slotsBookedCount: eventBookings.length,
    // Providers leave by event id; they resolve their own waitlist row.
    waitlistId: waitlistEntry ? event.id : null, graceDeadline,
  };
}

/** T-3: whether the signed-in member holds a booking for this event (Teams "You're in"). */
export function isEventBookedByMe(event) {
  if (!event) return false;
  // Gym-qualified (WP-G): two gyms can publish the same event id.
  const gymOf = (b) => b.gymId ?? b.gym_id ?? null;
  return userBookings().some((b) => matchesEvent(b, event) && (!gymOf(b) || !event.gymId || gymOf(b) === event.gymId));
}

/** Complete timetable decision for a Team class sheet, including choose-a-spot. */
export function actionModelForTeamEvent(event) {
  return buildActionModel(event, { ...eventActionState(event), compact: true });
}

/** Primary action for compact, read-only consumers such as Home favourites. */
export function primaryActionForEvent(event) {
  return buildActionModel(event, { ...eventActionState(event), compact: true }).primary;
}

// The ONE per-event timetable row (desktop <tr> or mobile card <tr>). Extracted from renderTimetableGrid's
// loop so the Settings Favourites pane reuses exactly the same rendering instead of a second copy (F-12).
function buildEventRow(event, autoBookedIds) {
  // Primary: use embedded objects from event payload (CodexFit includes these)
  // Fallback: use Maps built from merged metadata (Maps include both int and string keys)
  const studioObj = event.studio || gymScopedGet(studioObjMap, event.studioId, event.gymId);
  const studioName = studioObj?.name || gymScopedGet(studioMap, event.studioId, event.gymId) || '';
  const locName = studioObj?.location?.name
    || gymScopedGet(locationMap, studioObj?.locationId, event.gymId)
    || gymScopedGet(locationMap, event.locationId, event.gymId)
    || '';
  const instrName = event.instructors?.[0]?.name || event.instructor?.name
    || gymScopedGet(instructorMap, event.instructors?.[0]?.id, event.gymId) || '';
  const eventTypeName = event.name || gymScopedGet(eventTypeMap, event.classTypeId, event.gymId) || 'Class';
  const className = event.name || eventTypeName;
  // Group name is the short type label (e.g., "Ride", "Barre", "Yoga")
  const groupName = event.discipline
    || gymScopedGet(eventTypeGroupMap, event.classTypeId, event.gymId)
    || 'Class';
  // Drop the discipline prefix the provider repeats into every class name, and
  // normalise SHOUTING. This used to handle only "TYPE: " (colon + space),
  // which left JAB's "TRAIN - Upper (Focus)" and "BOXING Core & Power"
  // untouched — the discipline pill beside the name then said the same word
  // twice while the name itself was squeezed into what was left.
  const strippedClassName = cleanClassName(className, groupName);

  const formattedTime = formatInZone(event.startAt, zoneFor(event));
  const timeStr = formattedTime.timeLabel;
  const hasTimezone = Boolean(formattedTime.suffix);

  // Cutoff status calculation (instant comparison; zone-free)
  const isLive = isReleaseOpen(event);
  const isFullyBooked = !!event.isFull;
  const canWaitlist = !isFullWithoutWaitlist(event);

  const isBooked = userBookings().some(b => matchesEvent(b, event));
  const isOnWaitlist = userWaitlists().some(w => matchesEvent(w, event));

  const availableSpots = (typeof event.capacity === 'number' && typeof (event.capacity != null && event.availableCount != null ? event.capacity - event.availableCount : undefined) === 'number')
    ? Math.max(0, event.capacity - (event.capacity != null && event.availableCount != null ? event.capacity - event.availableCount : undefined))
    : null;
  const spotsText = availableSpots !== null ? `${availableSpots} / ${event.capacity}` : 'Open';

  // F-12: a favourite is a recurring slot, matched against THIS row's gym's list.
  const isBookmarked = isFavouriteEvent(event);
  const heartChar = isBookmarked ? '♥' : '♡';
  const heartClass = isBookmarked ? 'app-timetable-heart bookmarked' : 'app-timetable-heart unbookmarked';

  // ── Status badge (kept as a restyled column) + shared action model ──
  let statusBadge = '';
  let rowClass = 'app-table-row';
  let bookingId = null, isPenalty = false, slotsBookedCount = 0, waitlistId = null, graceDeadline = null;
  const hasCredit = hasUsableCredit(event);

  const isScheduled = autoBookedIds.has(event.id) || autoBookedIds.has(Number(event.id)) || autoBookedIds.has(String(event.id));

  if (!isLive) {
    if (isScheduled) {
      rowClass = 'app-table-row row-beyond-cutoff row-scheduled';
      statusBadge = `<span class="app-pill app-pill--accent app-occupancy-hover" data-id="${escapeHtml(event.id)}" data-gym-id="${escapeHtml(event.gymId || '')}">${pulseIcon(12)}${COPY.timetable.autoBook}</span>`;
    } else {
      rowClass = 'app-table-row row-beyond-cutoff';
      statusBadge = `<span class="app-pill app-pill--neutral app-occupancy-hover" data-id="${escapeHtml(event.id)}" data-gym-id="${escapeHtml(event.gymId || '')}">${COPY.timetable.notLive}</span>`;
    }
  } else if (isBooked) {
    const eventBookings = userBookings().filter(b => matchesEvent(b, event));
    slotsBookedCount = eventBookings.length;
    statusBadge = `<span class="app-pill app-pill--success app-occupancy-hover" data-id="${escapeHtml(event.id)}" data-gym-id="${escapeHtml(event.gymId || '')}" style="cursor: pointer;">${COPY.timetable.booked}${slotsBookedCount > 1 ? ` (${slotsBookedCount})` : ''}</span>`;
    if (slotsBookedCount === 1) {
      bookingId = eventBookings[0].bookingId ?? eventBookings[0].id;
      const bookedAt = eventBookings[0].bookedAt ?? eventBookings[0].booked_at;
      const diffHours = (new Date(event.startAt) - new Date()) / (1000 * 60 * 60);
      isPenalty = diffHours < 12 && diffHours > 0;
      if (bookedAt && isInGracePeriod(bookedAt)) {
        graceDeadline = new Date(bookedAt).getTime() + GRACE_PERIOD_MS;
      }
    }
  } else if (isOnWaitlist) {
    statusBadge = `<span class="app-pill app-pill--info app-occupancy-hover" data-id="${escapeHtml(event.id)}" data-gym-id="${escapeHtml(event.gymId || '')}" style="cursor: pointer;">${COPY.timetable.waitlisted}</span>`;
    const waitlistEntry = userWaitlists().find(w => matchesEvent(w, event));
    // C2-2 fix (2026-09-26): this read `waitlistEntry.id`, a field that has
    // never existed on a NormalizedBooking (it's `bookingId` — see base.js's
    // doc comment) — so `waitlistId` was always undefined and the "Leave
    // WL" button never rendered (buildActionModel below falls through to a
    // disabled "On Waitlist" pill whenever `waitlistId` is falsy). The
    // provider's leaveWaitlist() takes the CLASS event id and resolves the
    // waitlist row internally (see codexfit.js/marianatek.js), so this
    // passes `event.id`, not any field off the waitlist entry itself.
    if (waitlistEntry) waitlistId = event.id;
  } else if (isFullyBooked) {
    statusBadge = canWaitlist
      ? `<span class="app-pill app-pill--info app-occupancy-hover" data-id="${escapeHtml(event.id)}" data-gym-id="${escapeHtml(event.gymId || '')}" style="cursor: pointer;">${COPY.timetable.waitlist}</span>`
      : `<span class="app-pill app-pill--danger app-occupancy-hover" data-id="${escapeHtml(event.id)}" data-gym-id="${escapeHtml(event.gymId || '')}">${COPY.timetable.full}</span>`;
  } else if (!hasCredit) {
    // Short label in the pill, full reason in the tooltip — the column is
    // narrow and "NO CREDITS AVAILABLE" spends all of it restating "no".
    // NO badge here beyond the occupancy. The row's primary action already
    // says "Buy Credits", so a "No credits" pill beside it is the same fact
    // twice — and it was spending the narrowest column in the table to do it.
    // The reason still reaches the user: it's the button's tooltip.
    statusBadge = `<span class="app-pill app-pill--success app-occupancy-hover" data-id="${escapeHtml(event.id)}" data-gym-id="${escapeHtml(event.gymId || '')}" style="cursor: pointer;" title="${escapeHtml(getIneligibleReason(event.gymId) || COPY.timetable.noCredits)}">${spotsText}</span>`;
  } else {
    statusBadge = `<span class="app-pill app-pill--success app-occupancy-hover" data-id="${escapeHtml(event.id)}" data-gym-id="${escapeHtml(event.gymId || '')}" style="cursor: pointer;">${spotsText}</span>`;
  }

  const actionModel = buildActionModel(event, {
    isLive, isBooked, isOnWaitlist, isFullyBooked, canWaitlist, hasCredit,
    isScheduled,
    bookingId, isPenalty, slotsBookedCount, waitlistId, graceDeadline,
  });

  // T-5: teammates booked into this class (escaped markup; '' when none).
  const teamChip = teamChipHtml(chipsFor(event), chipKey(event));

  // === MOBILE TIMETABLE — PWA MOBILE LAYOUT (added Jun 2026; delete this block to revert) ===
  if (window.matchMedia('(max-width: 768px)').matches) {
    return buildMobileClassRow(event, {
      timeStr, hasTimezone, groupName, strippedClassName, instrName, locName,
      isBookmarked, heartChar, heartClass, rowClass, teamChip,
      rowState: isBooked ? 'booked' : (isOnWaitlist ? 'waitlisted' : '')
    }, actionModel); // skip desktop rendering for this row
  }
  // === END MOBILE TIMETABLE BLOCK ===

  const row = document.createElement('tr');
  row.className = rowClass + (isBooked ? ' row-booked' : (isOnWaitlist ? ' row-waitlisted' : ''));
  row.setAttribute('data-gym', event.gymId || getDefaultGymId());
  // Identity and layout kind on the row itself. Without these a rendered row
  // cannot be traced back to its event from the DOM, which made verifying
  // per-class behaviour ("is this FCFS?") impossible from outside the app —
  // and layoutFormat is per CLASS, not per studio: JAB's BOXING room runs
  // both first-come-first-serve and pick-a-spot classes, so inferring it from
  // the studio is wrong for half of them.
  row.setAttribute('data-event-id', event.id);
  if (event.layoutFormat) row.setAttribute('data-layout-format', event.layoutFormat);
  row.innerHTML = `
    <td class="col-time"><strong>${timeStr}</strong></td>
    <td class="col-gym">${gymChip(event.gymId)}</td>
    <td class="col-class">
      <div class="app-tt-class-cell">
        ${heartButtonHtml({ isFavourite: isBookmarked, eventId: event.id, label: COPY.timetable.favourite, pressedLabel: COPY.timetable.unfavourite })}
        ${disciplineTag(groupName)}
        <span class="app-tt-class-name">${escapeHtml(strippedClassName)}</span>
      </div>
      ${teamChip}
    </td>
    <td class="col-instructor">${instrName ? `<span class="app-instructor-hover" ${instructorHoverAttrs(event.instructors?.[0], event.gymId, instrName)}>${escapeHtml(instrName)}</span>` : ''}</td>
    ${/* MID-WIDTH COLUMN: instructor + top-level location only ("SW1",
         "Oxford Circus"), with the specific studio dropped — at that width
         the studio is the least useful thing on the row and the most
         expensive, since it forces a second line.
         Always rendered; CSS shows exactly one of {instructor+location} or
         {this} at any width, so a resize needs no re-render. */ ''}
    <td class="col-who-where">
      ${instrName ? `<span class="app-ww-who app-instructor-hover" ${instructorHoverAttrs(event.instructors?.[0], event.gymId, instrName)}>${escapeHtml(instrName)}</span>` : ''}
      ${locName ? `<span class="app-ww-loc">${escapeHtml(trimLocation(locName, getGymShortName(event.gymId)))}</span>` : ''}
    </td>
    <td class="col-location">
      <span style="font-weight:600; display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(trimLocation(locName, getGymShortName(event.gymId)))}</span>
      ${studioName ? `<span style="font-size:12px; color:var(--text-secondary); display:block; margin-top:2px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(displayStudioName(event.gymId, studioName))}</span>` : ''}
    </td>
    <td class="col-status">${statusBadge}</td>
    <td class="col-actions"></td>
  `;

  row.querySelector('.col-actions').appendChild(buildDesktopActions(actionModel, event, userSettings.debugMode, isBookmarked));
  wireTeamChip(row);

  // Heart click listener (kept null-safe: an unconditional querySelector that threw
  // once emptied the whole timetable).
  const heartEl = row.querySelector('.app-timetable-heart');
  if (heartEl) {
    heartEl.onclick = (e) => {
      e.stopPropagation();
      const h = e.currentTarget;
      runButton(h, () => toggleFavourite(event, h), { indicator: false, rethrow: false });
    };
  }

  return row;
}

/** F-12: the loaded (unified-cache) timetable events, for read-only consumers such as the Favourites pane. */
export function getLoadedEvents() { return timetableEvents; }

/** F-12: true while the first timetable fetch has produced nothing yet (an absent class is then "not loaded", not "none"). */
export function isScheduleLoading() { return (isPrefetching || scheduleRequested) && timetableEvents.length === 0; }

// Set synchronously by ensureScheduleLoaded: isPrefetching only flips after an await, so without this a caller
// asking and then checking would read "not loading" and conclude "no classes".
let scheduleRequested = false;
let lastScheduleFailAt = 0;

/** F-12: make sure the schedule is (being) loaded. The unified fetch is lazy (first Timetable visit), so a deep link
 *  straight to Settings > Favourites would otherwise find nothing. Reuses the normal prefetch: cache paint first,
 *  then the shared server cache, so this adds no new upstream call shape. */
export function ensureScheduleLoaded() {
  if (timetableEvents.length || isPrefetching || scheduleRequested) return;
  if (Date.now() - lastScheduleFailAt < 30000) return; // a failed load must not loop through the re-render it triggers
  scheduleRequested = true;
  prefetchTimetableData()
    .catch(() => {})
    .finally(() => {
      scheduleRequested = false;
      if (!timetableEvents.length) lastScheduleFailAt = Date.now();
      announceTimetableRendered(); // let Home (and others) re-decide loading vs empty
    });
}

/** F-12: remove a favourite slot that may have no loaded class (Settings > Favourites). Same contract as the heart. */
export async function removeFavouriteSlot(gymId, slot, labels = {}) {
  try {
    await api.setFavourite({ studioId: slot.studioId, dayOfWeek: slot.dayOfWeek, startTime: slot.startTime, ...labels }, false, gymId);
    setFavouriteLocal(gymId, slot, false);
    showToast(COPY.timetable.bookmarkRemoved, 'success');
    setupDropdownFilters();
    renderTimetableGrid();
    return true;
  } catch (err) {
    console.error('[Timetable] Favourite removal failed:', err);
    showToast(COPY.timetable.bookmarkUpdateFailed, 'error');
    return false;
  }
}

/** Render `events` into `tbody` with the timetable's own rows (no filters, search or date strip). */
export function renderEventRowsInto(tbody, events) {
  const autoBookedIds = new Set();
  (cache.autoBookings?.data || cache.autoBookings || []).forEach((x) => {
    const id = x.event_id || x.eventId;
    if (id != null) { autoBookedIds.add(id); autoBookedIds.add(Number(id)); autoBookedIds.add(String(id)); }
  });
  events.forEach((e) => tbody.appendChild(buildEventRow(e, autoBookedIds)));
}

export function equalizePrimaryCTAWidths(container = document) {
  const root = container.querySelector?.('#app-timetable-rows') || container;
  const buttons = [...root.querySelectorAll?.('.app-mobile-seg.primary') || []];
  if (!buttons.length) return;

  const grid = document.getElementById('app-timetable-grid');
  if (!grid) return;

  // Base floor for the compact CTA (Batch N base)
  let maxW = 74;

  // Measure natural content width for each button on this page/date
  // Auto-Book buttons are excluded: their CSS width is derived FROM --timetable-cta-w (+14px), so measuring them
  // fed that width back into the variable and grew every button on each render.
  buttons.filter((b) => !b.classList.contains('seg-autoupgrade')).forEach((btn) => {
    btn.style.width = 'max-content';
    btn.style.minWidth = '0px';
    btn.style.maxWidth = 'none';
    const w = Math.ceil(btn.getBoundingClientRect().width);
    if (w > maxW) maxW = w;
    btn.style.width = '';
    btn.style.minWidth = '';
    btn.style.maxWidth = '';
  });

  // Apply the longest label's width to all primary buttons on this page/date
  grid.style.setProperty('--timetable-cta-w', `${maxW}px`);
}

// ═══════════════════════════════════════════════════════════════════════
//  Unified class-row action model — shared by the desktop table and the
//  mobile card so the primary/secondary/config logic lives in one place.
// ═══════════════════════════════════════════════════════════════════════

// Does this studio have a seat-map layout, and does the user have a saved
// preferred-spot map for it? Read synchronously from the live shared maps.
//
// `hasMap` resolution (found 2026-09-02): a studio not present in the initial
// `/api/metadata` fetch gets a bare fallback stub from mergeMetadataFromEvents()
// — `{id, name, locationId}` only, no `hasLayout` field at all — and that stub
// is permanent (nothing ever backfills it). Treating "no hasLayout key" the
// same as "hasLayout: false" silently and permanently hid Book/config for any
// studio only ever discovered this way (confirmed live: a real Reformer studio
// with a floor plan). Same principle as an unknown capability flag defaulting
// to ON: showing Book for a studio that turns out to have no floor plan
// self-corrects (the modal's own "No floor map available" state handles it);
// hiding one that DOES have a map is a silent dead end. Only an EXPLICIT
// `hasLayout: false` from real metadata should suppress it.
function resolveHasMap(studio) {
  if (!studio) return true;
  if (studio.hasLayout !== undefined) return !!studio.hasLayout;
  if (studio.layout?.slots?.length) return true;
  return true; // bare stub — unknown, not confirmed false
}

export function getStudioMapInfo(event) {
  // The EVENT's own layoutFormat is authoritative and beats any guess from
  // studio metadata. `first-come-first-serve` means the provider does not offer
  // spot selection for this class at all — confirmed on live JAB data, where
  // RECOVERY classes are FCFS.
  //
  // This matters because `resolveHasMap` answers TRUE for an unknown studio
  // (unknown-defaults-ON), and MarianaTek derives its studio list from the class
  // list — so an FCFS class could have no studio entry, fall through to "true",
  // and render "Book" opening a picker with nothing in it. The mocks hid this
  // because their studios always exist.
  if (event && event.layoutFormat === 'first-come-first-serve') {
    return { hasMap: false, hasPrefs: false };
  }
  const studio = event.studio || gymScopedGet(studioObjMap, event.studioId, event.gymId)
    || metadata.studios.find(s => sameId(s.id, event.studioId) && (!event.gymId || s.gymId === event.gymId));
  const hasMap = resolveHasMap(studio);
  const prefs = pickStudioPrefs(studioPrefsMap, event.studioId, event.gymId);
  const hasPrefs = hasStudioPreferences(prefs);
  return { hasMap, hasPrefs };
}

// Generic two-tap inline confirm: first tap swaps the label, second tap runs.
function twoTapConfirm(btn, confirmLabel, run) {
  if (btn.dataset.confirmState === 'confirm') {
    delete btn.dataset.confirmState;
    btn.classList.remove('confirming');
    if (btn.dataset.origLabel != null) { btn.textContent = btn.dataset.origLabel; delete btn.dataset.origLabel; }
    return run(); // returned so a tactile button can show the run's progress (and its outcome)
  }
  haptic('light');
  btn.dataset.confirmState = 'confirm';
  btn.dataset.origLabel = btn.textContent;
  btn.textContent = confirmLabel;
  btn.classList.add('confirming');
  setTimeout(() => {
    if (btn.dataset.confirmState === 'confirm') {
      delete btn.dataset.confirmState;
      if (btn.dataset.origLabel != null) { btn.textContent = btn.dataset.origLabel; delete btn.dataset.origLabel; }
      btn.classList.remove('confirming');
    }
  }, 4000);
  return cancelResult(); // armed the confirm; nothing ran yet
}

// Resolve the primary action, optional secondary action, and optional config
// (⚙ split / "Configure …" menu item) for a class given its current state.
function buildActionModel(event, ctx) {
  const {
    isLive, isBooked, isOnWaitlist, isFullyBooked, canWaitlist, hasCredit,
    isScheduled, bookingId, isPenalty, slotsBookedCount, waitlistId, graceDeadline, compact = false,
  } = ctx;
  const { hasMap } = getStudioMapInfo(event);

  // Not yet live → Auto-Book (configurable via the spot map)
  if (!isLive) {
    return {
      primary: {
        label: isScheduled ? COPY.timetable.scheduled : COPY.timetable.autoBook,
        variant: 'autoupgrade', scheduled: isScheduled,
        run: (btn) => doAutoBookToggle(event, btn, isScheduled),
      },
      config: hasMap ? 'autobook' : null,
      // No ⚙ on the row itself, same as the Quick Book row below — it's still
      // reachable via "Configure Auto-Book" in the overflow menu.
      showConfigButton: false,
      secondary: null,
    };
  }

  // Already booked → Edit (+ Cancel as secondary). No seat map means there is
  // no spot to reassign, so Edit is dropped rather than opening on nothing.
  if (isBooked) {
    const primary = hasMap
      ? { label: COPY.timetable.edit, variant: 'autoupgrade', run: () => doEditBooking(event) }
      : { label: COPY.timetable.booked, variant: 'neutral', disabled: true };
    if (slotsBookedCount === 1 && bookingId) {
      const cancelLabel = graceDeadline
        ? formatCopyText(COPY.bookingWindow.graceCancel, { seconds: Math.ceil((graceDeadline - Date.now()) / 1000) })
        : COPY.bookings.cancel;
      if (!hasMap) {
        // Nothing to edit at all — Cancel is the one real action, so it's the
        // primary rather than a disabled "Booked" plus a secondary button.
        return {
          primary: {
            label: cancelLabel, variant: isPenalty ? 'danger-strong' : 'danger', isCancel: true,
            graceDeadline,
            run: (btn) => cancelBookingDirect(bookingId, isPenalty, btn, event.gymId),
          },
          config: null, secondary: null,
        };
      }
      return {
        primary, config: null,
        secondary: {
          label: cancelLabel, variant: isPenalty ? 'danger-strong' : 'danger', isCancel: true,
          graceDeadline,
          run: (btn) => cancelBookingDirect(bookingId, isPenalty, btn, event.gymId),
        },
      };
    }
    // Multiple spots booked (member + guest, or several records) → Cancel opens
    // the grouped chooser straight away; each spot confirms inside the modal.
    return {
      primary, config: null,
      secondary: {
        label: COPY.bookings.cancel, variant: 'danger', isCancel: true, opensModal: true,
        run: () => doGroupedCancel(event),
      },
    };
  }

  // On the waitlist → Leave (confirmed)
  if (isOnWaitlist) {
    if (waitlistId) {
      return {
        primary: {
          label: COPY.timetable.leaveWaitlist, variant: 'danger', isCancel: true,
          run: (btn) => twoTapConfirm(btn, COPY.timetable.confirmLeave, () => doLeaveWaitlist(waitlistId, btn, event.gymId)),
        },
        secondary: null, config: null,
      };
    }
    return { primary: { label: COPY.timetable.onWaitlist, variant: 'neutral', disabled: true }, secondary: null, config: null };
  }

  // Full → join waitlist if possible
  if (isFullyBooked) {
    if (canWaitlist) {
      return {
        primary: { label: COPY.timetable.joinWaitlist, variant: 'warning-solid', run: (btn) => doJoinWaitlist(event, btn) },
        secondary: null, config: null,
      };
    }
    // Full and no waitlist: the status pill already says so. Blank the action (kept invisible so
    // the column/rail stays aligned) rather than a dead "Full" button.
    return {
      primary: {
        label: compact ? COPY.timetable.full : '', variant: 'neutral', disabled: true, blank: !compact,
      },
      secondary: null, config: null,
    };
  }

  // Not bookable — but WHY differs by gym shape (C3-2). `hasCredit` is
  // `hasUsableCredit()`, which is false either because a metered gym's balance
  // can't afford this class, OR because an unmetered (membership) gym has
  // confirmed this account has no active membership/credits at all
  // (`canBookAtAll()`). Those are different problems with different fixes: a
  // metered gym's fix is "buy more credits" (an in-app flow); an unmetered
  // gym has no credits to buy — `capabilities.creditPurchase` is false for
  // every unmetered gym in `gyms.config.js` — so "Buy Credits" pointed at a
  // purchase flow that gym doesn't have. Show a disabled state describing the
  // real problem instead; the reason is already in the tooltip via the same
  // `getIneligibleReason()` the status pill above uses.
  if (!hasCredit) {
    if (isMetered(event.gymId)) {
      return {
        primary: { label: COPY.timetable.buyCredits, variant: 'danger', topup: true, run: () => window.switchTab('buy-credits') },
        secondary: null, config: null,
      };
    }
    return {
      primary: {
        label: COPY.timetable.noMembership, variant: 'neutral', disabled: true,
        title: getIneligibleReason(event.gymId) || COPY.shell.noMembership,
      },
      secondary: null, config: null,
    };
  }

  // Bookable now — ONE primary, always "Quick-Book". `doQuickBook` routes all
  // three cases, so the label is the same everywhere and the row never asks the
  // user to understand which of them they are in:
  //
  //   • seat map + saved preferences → books your best spot straight away
  //   • no seat map published        → books any open spot straight away
  //   • seat map, no preferences yet → opens the picker, which saves the map
  //                                    for this studio AND books in one step
  //
  // The third case used to read "Book" and be styled as the odd one out. That
  // made the FIRST booking in a studio look like a different, lesser action
  // than every subsequent one, when it is the same action — it just collects
  // the spot map on its way through.
  //
  // `alternate` is the other way to do the same thing, offered in the overflow:
  // "Book (choose a spot)" is the escape hatch when you don't want your
  // preferred spot this time. It only exists where there are spots to choose.
  return {
    primary: { label: COPY.timetable.book, variant: 'success', title: COPY.timetable.quickBookTitle, run: (btn) => doQuickBook(event, btn) },
    // No ⚙ on the row: "Configure Quick-Book" is in the overflow menu, and two
    // affordances for one action spend 40px of every row to save one click on
    // a rare one. `config` is still set so the menu knows to offer it.
    config: hasMap ? 'quickbook' : null,
    showConfigButton: false,
    secondary: null,
    alternate: hasMap ? { label: COPY.timetable.chooseSpotBook, run: () => openBookingModal(event, 'book') } : null,
  };
}

/**
 * The preferred spot map for an event's studio — ONE resolution, shared.
 *
 * Quick-Book and the auto-upgrade registration each had their own copy, and
 * they disagreed: a JAB TRAIN booking would quick-book into a preferred spot
 * (so the map plainly existed) and then immediately toast "you don't have a
 * preferred spot map for this studio". Two lookups for one fact will always
 * drift; this is the fact.
 *
 * Keys are gym-qualified because studio ids are PROVIDER ids — unique only
 * within a gym. The bare `studioId` fallback is for single-gym data saved
 * before that was true.
 */
export function pickStudioPrefs(allPrefs, studioId, gymId) {
  const allowLegacyFallback = !gymId || getLinkedGyms().length === 1;
  return pickGymStudioPrefs(allPrefs, studioId, gymId, allowLegacyFallback);
}

async function resolveStudioPrefs(event) {
  const studioId = event.studioId;
  const prefKey = event.gymId ? `${event.gymId}:${studioId}` : studioId;
  let all = cache.studioPreferences;
  const allowLegacyFallback = !event.gymId || getLinkedGyms().length === 1;
  if (!all || !(prefKey in all || (allowLegacyFallback && studioId in all))) {
    all = await api.getStudioPreferences();
    cache.studioPreferences = all;
  }
  const prefs = pickStudioPrefs(all, studioId, event.gymId);
  const hasPrefs = hasStudioPreferences(prefs);
  return { prefs, hasPrefs };
}

/**
 * U1-12: before ANY manual book / quick-book (and before any other modal: the spot
 * picker, first-time setup), ask the server whether this class clashes with a
 * booking or a queued auto-book in any gym, and show the same confirmation as
 * auto-book (U1-6). Resolves true to carry on, false when the member backs out
 * (nothing happens). The rule is the server's; a failed check lets the booking
 * proceed, as the provider still enforces the real limits.
 */
async function overlapGate(event, mode) {
  let warnings;
  try {
    warnings = await api.checkOverlap({
      eventId: event.id, startAt: event.startAt, durationMin: event.durationMin, className: event.name,
    }, event.gymId);
  } catch (err) {
    console.warn('[Timetable] overlap check failed, continuing:', err.message);
    return true;
  }
  if (!warnings.length) return 'clear';
  const instr = event.instructors?.[0];
  const confirmed = await confirmOverlap({
    subject: {
      gymId: event.gymId || null,
      eventId: event.id,
      startAt: event.startAt,
      className: event.name,
      groupName: event.discipline,
      instructorName: instr?.name || gymScopedGet(instructorMap, instr?.id, event.gymId) || '',
      instructorImageUrl: instr?.thumbUrl || instr?.imageUrl || null,
      studioName: event.studioName || '',
      locationName: event.locationName || '',
    },
    warnings,
    mode,
  });
  return confirmed ? 'acknowledged' : false;
}

async function doQuickBook(event, btn) {
  if (btn.dataset.qbBusy) return; // flow already in progress (overlap modal open)
  const run = async ({ overlapAcknowledged = false } = {}) => {
    // Overlap already asked this attempt (modal acknowledged, or a clean check on
    // the first tap): never ask again, including after first-time setup.
    const opts = { overlapChecked: true, overlapAcknowledged };
    try {
      const { prefs, hasPrefs } = await resolveStudioPrefs(event);
      const { hasMap } = getStudioMapInfo(event);
      if (!hasPrefs && hasMap) { openBookingModal(event, 'quickbook', opts); return cancelResult(); }
      return await quickBookClass(event.id, {
        preferredSlots: prefs.preferredSlots || [],
        preferredRows: prefs.preferredRows || [],
        requiredCount: 1, bookAny: true,
        autoUpgrade: isAutoUpgradeDefaultEnabled(event.gymId),
      }, btn, event.gymId);
    } catch (err) {
      openBookingModal(event, 'quickbook', opts);
      return cancelResult(); // handed over to the modal
    }
  };
  // The row's two-tap confirm only guards the no-modal path. When the overlap
  // modal was shown and acknowledged, that IS the confirmation. `busy` stops a
  // second tap (or the 4s revert timer) interfering while a modal is open.
  const confirmMsg = isWithin12Hours(event.startAt) ? COPY.timetable.confirmSoon : COPY.timetable.confirm;
  btn.dataset.qbBusy = '1';
  let hasUnconfiguredMap = false;
  try {
    const { hasPrefs } = await resolveStudioPrefs(event);
    hasUnconfiguredMap = getStudioMapInfo(event).hasMap && !hasPrefs;
  } catch (_) { /* retain confirmation if preference state is unknown */ }
  const settle = () => { delete btn.dataset.qbBusy; };
  let runResult = null;
  const runCaptured = async (o) => { runResult = await run(o); return runResult; };
  let tap;
  try {
    tap = await quickBookTap({
      busy: false,
      immediate: hasUnconfiguredMap,
      armed: btn.dataset.confirmState === 'confirm',
      gate: async () => { try { return await overlapGate(event, 'quickbook'); } finally { settle(); } },
      arm: () => twoTapConfirm(btn, confirmMsg, runCaptured),
      run: runCaptured,
    });
  } finally { settle(); }
  // Only a flow that actually ran reports its own outcome; arming, a closed overlap
  // confirm or an ignored tap completed nothing.
  return (tap === 'ran' || tap === 'confirmed') && runResult ? runResult : cancelResult();
}

async function doAutoBookToggle(event, btn, isScheduled) {
  if (isScheduled) {
    // A queued class opens its Edit Auto-Book screen (shared summary, update handler). Removal lives
    // there and in the Auto-Book tab; a tap on the row never deletes.
    try {
      const entry = findScheduledEntry(await api.getAutoBookings(), event);
      if (!entry) { showToast(formatCopyText(COPY.timetable.errorPrefix, { error: COPY.timetable.scheduledNotFound }), 'error'); return failResult(COPY.timetable.scheduledNotFound); }
      const { openAutoBookEditModal } = await import('./autobook.js');
      await openAutoBookEditModal(entry);
    } catch (err) {
      showToast(formatCopyText(COPY.timetable.errorPrefix, { error: err.message }), 'error');
      return failResult(err);
    }
    return cancelResult(); // opened the Edit Auto-Book screen; nothing was changed here
  }
  // No seat map for this studio (FCFS/recovery) — nothing to configure, so
  // this is one tap, same as Quick Book's own no-map case.
  const { hasMap } = getStudioMapInfo(event);
  let prefs = {};
  let hasPrefs = false;
  if (hasMap) {
    try { ({ prefs, hasPrefs } = await resolveStudioPrefs(event)); } catch (_) { /* unknown: treat as no saved map */ }
  }
  // Same defaults as one-tap Quick-Book: one place, the member's own book-any setting, together off.
  if (autoBookTapAction({ hasMap, hasPrefs }) === 'queue-now') {
    return await saveAutoBookPreferences(event, prefs.preferredSlots || [], prefs.preferredRows || [], 1, prefs.bookAny !== false, () => {});
  }
  openBookingModal(event, 'autobook'); // no saved map: the shared setup flow
  return cancelResult();
}

// Edit a booked class — reuses the My Bookings edit-spots modal. Builds the
// booking "group" it expects from the timetable's cached bookings + metadata.
// Multi-spot classes skip the single-booking confirmation: the grouped modal
// lists every spot and asks for one confirmation per cancellation.
async function doGroupedCancel(event) {
  const eventBookings = userBookings().filter(b => matchesEvent(b, event));
  if (!eventBookings.length) { showToast(COPY.timetable.bookingNotFound, 'error'); return failResult(COPY.timetable.bookingNotFound); }
  openGroupedCancellationModal(
    { eventId: event.id, event, bookings: eventBookings },
    async () => { await refreshUserData(true); await refreshBookingState(); },
  );
  return cancelResult(); // the modal owns the cancellations
}

async function doEditBooking(event) {
  const eventBookings = userBookings().filter(b => matchesEvent(b, event));
  if (!eventBookings.length) { showToast(COPY.timetable.bookingNotFound, 'error'); return failResult(COPY.timetable.bookingNotFound); }

  const eventTypeName = event.name || gymScopedGet(eventTypeMap, event.classTypeId, event.gymId) || 'Class';
  const groupName = event.discipline || gymScopedGet(eventTypeGroupMap, event.classTypeId, event.gymId) || eventTypeName;
  const instrName = event.instructors?.[0]?.name || event.instructor?.name || gymScopedGet(instructorMap, event.instructors?.[0]?.id, event.gymId) || '';
  const studioObj = event.studio || gymScopedGet(studioObjMap, event.studioId, event.gymId);

  // Normalized shape, with the display values this modal needs resolved. It used
  // to rebuild a CodexFit-shaped object (`event_type.group.name`,
  // `instructor.full_name`), which no other platform emits.
  const enrichedEvent = {
    ...event,
    name: event.name || eventTypeName,
    discipline: event.discipline || groupName,
    instructors: event.instructors?.length ? event.instructors : (instrName ? [{ name: instrName }] : []),
    studioName: event.studioName || studioObj?.name,
  };

  openEditBookingModal(
    { eventId: event.id, event: enrichedEvent, bookings: eventBookings },
    () => prefetchTimetableData(true), // refresh the timetable after spots change
  );
  return cancelResult(); // the edit modal owns the change
}

// Lightweight refresh of booking/waitlist state + re-render the grid.
// Re-fetches only /bookings and /waitlists (the data behind action-button
// state) so buttons flip immediately (Book ↔ Edit/Cancel, Join ↔ Leave WL)
// after a mutation, without a full timetable re-fetch or loading spinner.
// Mutations (proxyPost/proxyDelete/proxyPut) already invalidate the proxy
// cache for these resources, so the GETs return fresh data.
async function refreshBookingState() {
  try {
    // NormalizedBooking[]: `eventId` (a STRING), not raw `event_id` (a number).
    // Use matchesEvent() below rather than comparing directly.
    const [bookingsRes, waitlistsRes] = await Promise.all([
      api.getBookings(),
      api.getWaitlists(),
    ]);
    cache.bookings = bookingsRes || [];
    cache.waitlists = waitlistsRes || [];
  } catch (e) {
    console.warn('[Timetable] refreshBookingState failed:', e);
  }
  renderTimetableGrid();
}

async function doJoinWaitlist(event, btn) {
  btn.disabled = true;
  const orig = btn.textContent;
  btn.textContent = COPY.timetable.joining;
  try {
    await api.joinWaitlist(event.id, event.gymId);
    haptic('success');
    showToast(COPY.timetable.joinedWaitlist, 'success');
    prefetchTimetableData(true);
    return okResult();
  } catch (err) {
    haptic('error');
    showToast(formatCopyText(COPY.timetable.waitlistFailed, { error: err.message }), 'error');
    btn.disabled = false;
    btn.textContent = orig;
    return failResult(err);
  }
}

async function doLeaveWaitlist(waitlistId, btn, gymId = null) {
  btn.disabled = true;
  const orig = btn.textContent;
  btn.textContent = COPY.timetable.leaving;
  try {
    await api.leaveWaitlist(waitlistId, gymId);
    haptic('warning');
    showToast(COPY.timetable.leftWaitlist, 'success');
    await refreshUserData(true);
    await refreshBookingState();
    return okResult();
  } catch (err) {
    haptic('error');
    showToast(formatCopyText(COPY.timetable.leftWaitlistError, { error: err.message }), 'error');
    btn.disabled = false;
    btn.textContent = orig;
    return failResult(err);
  }
}

// ---- Tactile CTAs (DESIGN.md §6.5.1) ------------------------------------------------
// Every row CTA runs through runButton: pressed state, spinner while the request is in flight,
// then the re-rendered row's button arrives with a check (success) or the old one shakes
// (error). Each flow returns its own outcome (okResult/failResult/cancelResult), reported to
// the button that started it; toasts and haptics stay as messaging only.
function ctaKey(event, role) { return `${event.gymId || ''}|${event.id}|${role}`; }
function visibleCtas(key) {
  return [...document.querySelectorAll('[data-tt-key]')]
    .filter((el) => el.dataset.ttKey === key && el.offsetParent !== null && !el.classList.contains('is-blank'));
}
function bindCta(btn, run, event, role) {
  btn.dataset.ttKey = ctaKey(event, role);
  btn.onclick = (e) => { e.stopPropagation(); runCta(btn, () => run(btn), event); };
}
function runCta(btn, fn, event) {
  return runButton(btn, async () => {
    const result = await fn();
    if (isCancelled(result)) return result; // nothing completed (armed a confirm, opened a modal): no waiting
    // Some flows re-render later (a background timetable refresh) and leave the old button
    // disabled until then: stay pending until the replacement arrives.
    await waitUntilSettled(btn, 8000);
    // A refresh can paint twice (cached rows, then fresh ones): let the row settle before
    // the replacement gets its check, or the check lands on a button that is about to go.
    if (!btn.isConnected) {
      const primary = ctaKey(event, 'primary');
      for (let i = 0, prev = null; i < 8; i += 1) {
        await new Promise((r) => setTimeout(r, 180));
        const cur = visibleCtas(primary)[0] || null;
        if (cur && cur === prev) break;
        prev = cur;
      }
    }
    return result;
  }, {
    showDelayMs: 120, rethrow: false,
    settle: () => (btn.isConnected ? null : [...visibleCtas(ctaKey(event, 'primary')), ...visibleCtas(ctaKey(event, 'secondary'))].slice(0, 1)),
  });
}

// Unicode (non-emoji) glyph that prefixes certain action labels.
export function actionGlyph(label) {
  if (label === 'Quick-Book' || label === COPY.timetable.book) return '⚡︎';
  if (label === COPY.timetable.autoBook || label === COPY.timetable.autoBook.replace('-', ' ') || label === COPY.timetable.scheduled || label === COPY.timetable.scheduledShort) return sparklesIcon(16, 'currentColor');
  return '';
}

// Set a button's label with an optional leading glyph icon.
function setSegLabel(btn, label) {
  const glyph = actionGlyph(label);
  if (glyph) btn.innerHTML = `<span class="app-seg-ico" aria-hidden="true">${glyph}</span>${label}`;
  else btn.textContent = label;
}

// Build the desktop actions cell: full-height side-by-side segments
// (primary [+ ⚙ config split] | secondary | debug).
/** Pill-sized version of a server eligibility reason. */
function shortIneligibleLabel(reason) {
  const r = String(reason || '').trim();
  if (!r) return COPY.timetable.noCredits;
  if (/no credits/i.test(r)) return COPY.timetable.noCredits;
  if (/membership/i.test(r)) return COPY.timetable.noMembership;
  return r.length > 18 ? `${r.slice(0, 17)}…` : r;
}

/**
 * The overflow menu's contents — ONE definition, used by the desktop row and the
 * mobile card.
 *
 * Desktop had no overflow at all: its extra actions were a single ⚙ and
 * whatever fitted as a second button, so "Favourite", "Studio Occupancy" and —
 * once Quick Book became the default — "Book (choose a spot)" were simply
 * unreachable on a wide screen while being present on a narrow one. Two menus
 * would drift; this is the menu.
 */
function buildActionMenuItems(event, model, isBookmarked) {
  const items = [];

  if (model.secondary && !model.secondary.disabled && model.secondary.run) {
    const isBookish = /book/i.test(model.secondary.label || '');
    items.push({
      label: model.secondary.label,
      icon: model.secondary.isCancel ? 'close' : (isBookish ? 'bolt' : (/edit/i.test(model.secondary.label || '') ? 'edit' : 'chevron')),
      variant: model.secondary.isCancel ? 'danger' : (isBookish ? 'book' : ''),
      keepOpen: !!model.secondary.isCancel && !model.secondary.opensModal, // cancel runs its own two-tap confirm in place (the grouped chooser is a modal)
      graceDeadline: model.secondary.graceDeadline,
      action: (el) => model.secondary.run(el),
    });
  }

  // The other way to do what the primary does — e.g. pick your own spot when
  // the primary quick-books one for you.
  if (model.alternate && model.alternate.run) {
    items.push({ label: model.alternate.label, icon: 'spot', variant: 'book', action: () => model.alternate.run() });
  }

  if (model.config) {
    items.push({
      label: model.config === 'autobook' ? COPY.timetable.configureAutoBook : COPY.timetable.configureQuickBook,
      icon: 'sliders',
      variant: '',
      action: () => openBookingModal(event, model.config),
    });
  }

  // Guest reservations are a distinct, provider-gated attendee flow. They do
  // not appear in the primary, Quick-Book or Auto-Book paths because they need
  // a guest identity and must consume a guest pass, not another self spot.
  const hasSelfBooking = userBookings().some((booking) => matchesEvent(booking, event) && !booking.isGuest);
  if (canForGym('guestBooking', event.gymId) && hasSelfBooking) {
    items.push({ label: COPY.bookings.guestMenu, icon: 'userPlus', variant: 'book', action: () => openGuestBookingModal(event) });
  }

  items.push({
    label: isBookmarked ? COPY.timetable.unfavourite : COPY.timetable.favourite,
    icon: 'heart',
    variant: 'favourite',
    action: () => toggleFavourite(event, null),
  });

  items.push({ label: COPY.timetable.studioOccupancy, icon: 'users', variant: '', action: () => openOccupancyModal(event) });

  if (userSettings.debugMode) {
    items.push({ label: 'Debug', icon: 'bug', variant: 'debug', action: () => openDebugModal(event) });
  }
  return items;
}

/** Build the floating menu element for a set of items (shared desktop/mobile). */
function buildActionMenuElement(menuItems) {
  const menu = document.createElement('div');
  menu.className = 'app-mobile-menu';
  menu.style.display = 'none';
  menuItems.forEach((item) => {
    const div = document.createElement('div');
    div.className = 'app-mobile-menu-item';
    // Icon + label. The label goes in its own span with textContent — menu
    // labels can include a class name, and those come from the provider.
    if (item.icon) {
      const ic = document.createElement('span');
      ic.className = 'app-menu-item-icon';
      ic.innerHTML = icon(item.icon, 15);
      ic.setAttribute('aria-hidden', 'true');
      div.appendChild(ic);
    }
    const label = document.createElement('span');
    label.className = 'app-menu-item-label';
    label.textContent = item.label;
    div.appendChild(label);
    if (item.variant) div.setAttribute('data-variant', item.variant);
    if (item.graceDeadline) {
      div.setAttribute('data-grace-deadline', item.graceDeadline);
      div.classList.add('grace-cancel');
      startGraceCountdown();
    }
    div.onclick = (e) => {
      e.stopPropagation();
      if (item.keepOpen) { item.action(div); return; }
      menu.style.display = 'none';
      item.action(div);
    };
    menu.appendChild(div);
  });
  // Appended to body (not the row) so `position: fixed` escapes any
  // backdrop-filter containing block and renders above sibling rows.
  document.body.appendChild(menu);
  return menu;
}

function buildDesktopActions(model, event, debugMode, isBookmarked = false) {
  const wrap = document.createElement('div');
  wrap.className = 'app-tt-actions';

  const group = document.createElement('div');
  group.className = 'app-tt-seg-group' + (model.config && model.showConfigButton !== false ? ' has-caret' : '');

  const pbtn = document.createElement('button');
  pbtn.className = `app-tt-seg primary seg-${model.primary.variant}` + (model.primary.scheduled ? ' scheduled' : '') + (model.primary.topup ? ' is-topup' : '');
  setSegLabel(pbtn, model.primary.label);
  if (model.primary.title) { pbtn.title = model.primary.title; pbtn.setAttribute('aria-label', model.primary.title); }
  if (model.primary.disabled) pbtn.disabled = true;
  else if (model.primary.run) bindCta(pbtn, model.primary.run, event, 'primary');
  if (model.primary.blank) { pbtn.classList.add('is-blank'); pbtn.setAttribute('aria-hidden', 'true'); pbtn.tabIndex = -1; }
  group.appendChild(pbtn);

  if (model.config && model.showConfigButton !== false) {
    const caret = document.createElement('button');
    caret.className = `app-tt-seg app-tt-seg-caret primary seg-${model.primary.variant}` + (model.primary.scheduled ? ' scheduled' : '');
    caret.innerHTML = '⚙';
    caret.title = model.config === 'autobook' ? COPY.timetable.configureAutoBookAria : COPY.timetable.configureQuickBookAria;
    caret.onclick = (e) => { e.stopPropagation(); openBookingModal(event, model.config); };
    group.appendChild(caret);
    // NOTE: this stays as a direct affordance AS WELL as appearing in the
    // overflow below — configuring the spot map is the single most common
    // follow-up to a quick-book, and burying it one click deeper for the sake
    // of tidiness costs more than the 40px it saves.
  }
  wrap.appendChild(group);

  if (model.secondary) {
    const sbtn = document.createElement('button');
    sbtn.className = `app-tt-seg secondary seg-${model.secondary.variant}`;
    setSegLabel(sbtn, model.secondary.label);
    if (model.secondary.disabled) sbtn.disabled = true;
    else if (model.secondary.run) bindCta(sbtn, model.secondary.run, event, 'secondary');
    if (model.secondary.graceDeadline) {
      sbtn.setAttribute('data-grace-deadline', model.secondary.graceDeadline);
      sbtn.classList.add('grace-cancel');
      startGraceCountdown();
    }
    wrap.appendChild(sbtn);
  }

  // Overflow — the SAME menu the mobile card gets. Desktop previously had no
  // way to reach "Book (choose a spot)", "Favourite" or "Studio Occupancy": its
  // extras were a lone ⚙ plus whatever second button fitted, so a wide screen
  // offered FEWER actions than a narrow one.
  const menuItems = buildActionMenuItems(event, model, isBookmarked);
  if (menuItems.length > 0) {
    const more = document.createElement('button');
    more.className = 'app-tt-seg app-tt-seg-more';
    more.innerHTML = '⋯';
    more.setAttribute('aria-label', COPY.timetable.moreActions);
    more.setAttribute('aria-haspopup', 'menu');
    more.title = COPY.timetable.moreActions;
    const menu = buildActionMenuElement(menuItems);
    wireMobileMenuToggle(more, menu);
    wrap.appendChild(more);
  }
  return wrap;
}

// Toggle a body-appended fixed context menu anchored under a button.
function wireMobileMenuToggle(btn, menu, onOpen) {
  btn.onclick = (e) => {
    e.stopPropagation();
    const wasOpen = menu.style.display === 'block';
    document.querySelectorAll('.app-mobile-menu').forEach(m => { if (m !== menu) m.style.display = 'none'; });
    if (wasOpen) { menu.style.display = 'none'; return; }
    if (onOpen) onOpen();
    placeMenuAt(btn, menu);
  };
}

/** Build a one-off action menu from `items` ({ label, icon, variant, action, keepOpen }) and open it at `btn`.
 *  Used by Settings (Your Gyms ⋯): the menu is built per open, so a timetable re-render that clears body menus cannot orphan it. */
export function openMenuAt(btn, items) {
  const open = btn._menuAt && btn._menuAt.isConnected && btn._menuAt.style.display === 'block';
  document.querySelectorAll('body > .app-mobile-menu').forEach((m) => m.remove());
  if (open) return;
  btn._menuAt = buildActionMenuElement(items);
  placeMenuAt(btn, btn._menuAt);
}

function placeMenuAt(btn, menu) {
  {
    const rect = btn.getBoundingClientRect();
    menu.style.position = 'fixed';
    menu.style.right = `${window.innerWidth - rect.right}px`;
    menu.style.left = 'auto';
    menu.style.top = '0px';
    menu.style.maxHeight = '';
    // Measure before placing: the menu has to be laid out to know its height,
    // and the height decides whether it opens downward or upward.
    menu.style.visibility = 'hidden';
    menu.style.display = 'block';

    const GAP = 6;
    const MARGIN = 8; // keep clear of the viewport edge
    const menuH = menu.offsetHeight;
    const spaceBelow = window.innerHeight - rect.bottom - GAP - MARGIN;
    const spaceAbove = rect.top - GAP - MARGIN;

    if (menuH <= spaceBelow) {
      // Fits below — the normal case.
      menu.style.top = `${rect.bottom + GAP}px`;
    } else if (menuH <= spaceAbove) {
      // Doesn't fit below but does above: open UPWARD. A row near the bottom of
      // the viewport used to open a menu that ran off the screen and required
      // scrolling to reach its last item — which also dismissed it, since the
      // scroll listener closes the menu.
      menu.style.top = `${rect.top - GAP - menuH}px`;
    } else {
      // Fits in neither direction (a short viewport): pin to the larger side
      // and let the menu scroll INTERNALLY, so it is always fully reachable.
      if (spaceBelow >= spaceAbove) {
        menu.style.top = `${rect.bottom + GAP}px`;
        menu.style.maxHeight = `${Math.max(120, spaceBelow)}px`;
      } else {
        menu.style.top = `${MARGIN}px`;
        menu.style.maxHeight = `${Math.max(120, spaceAbove)}px`;
      }
      menu.style.overflowY = 'auto';
    }
    menu.style.visibility = '';
    const close = (ev) => {
      if (!menu.contains(ev.target) && !btn.contains(ev.target)) {
        menu.style.display = 'none';
        document.removeEventListener('click', close);
        window.removeEventListener('scroll', close, true);
        window.removeEventListener('resize', close);
      }
    };
    setTimeout(() => {
      document.addEventListener('click', close);
      window.addEventListener('scroll', close, true);
      window.addEventListener('resize', close);
    }, 0);
  }
}

// === MOBILE TIMETABLE — injectMobileFilterHamburger (added Jun 2026; delete this block to revert) ===
function injectMobileFilterHamburger() {
  const filtersRow = document.querySelector('#app-timetable-filters-container .app-filters-row');
  if (!filtersRow) return;

  // Rebuild the trigger + menu every render. The grid clears all body-appended
  // .app-mobile-menu nodes on each render (see renderTimetableGrid), which
  // would otherwise orphan a once-created menu and silently break opening.
  document.getElementById('app-mobile-filter-trigger')?.remove();

  const trigger = document.createElement('button');
  trigger.id = 'app-mobile-filter-trigger';
  trigger.className = 'app-mobile-ellipsis app-mobile-filter-ellipsis';
  trigger.innerHTML = '\u22ef';
  trigger.setAttribute('aria-label', COPY.timetable.filterOptions);

  const menu = document.createElement('div');
  menu.className = 'app-mobile-menu';
  menu.style.display = 'none';

  const favBtn = document.getElementById('app-filter-favorites-only');
  const clearBtn = document.getElementById('app-btn-clear-all-filters');
  const saveBtn = document.getElementById('app-btn-save-default-filters');

  const items = [];
  if (clearBtn) items.push({ label: COPY.timetable.clearFilters, icon: 'close', variant: 'danger', action: () => clearBtn.click() });
  if (saveBtn) items.push({ label: COPY.timetable.saveDefaults, icon: 'check', variant: 'success', action: () => saveBtn.click() });

  items.forEach(item => {
    const div = document.createElement('div');
    div.className = 'app-mobile-menu-item';
    // Icon + label. The label goes in its own span with textContent — menu
    // labels can include a class name, and those come from the provider.
    if (item.icon) {
      const ic = document.createElement('span');
      ic.className = 'app-menu-item-icon';
      ic.innerHTML = icon(item.icon, 15);
      ic.setAttribute('aria-hidden', 'true');
      div.appendChild(ic);
    }
    const label = document.createElement('span');
    label.className = 'app-menu-item-label';
    label.textContent = item.label;
    div.appendChild(label);
    if (item.variant) div.setAttribute('data-variant', item.variant);
    div.onclick = (e) => {
      e.stopPropagation();
      menu.style.display = 'none';
      item.action();
    };
    menu.appendChild(div);
  });

  filtersRow.appendChild(trigger);
  document.body.appendChild(menu);
  wireMobileMenuToggle(trigger, menu);
}
// === END MOBILE TIMETABLE BLOCK ===

// === MOBILE TIMETABLE — buildMobileClassRow (added Jun 2026; delete this block to revert) ===
function buildMobileClassRow(event, ctx, model) {
  const {
    timeStr, hasTimezone, groupName, strippedClassName, instrName, locName,
    isBookmarked, heartChar, heartClass, rowClass, teamChip = '', rowState = ''
  } = ctx;

  const tr = document.createElement('tr');
  tr.className = `app-mobile-row ${rowClass || ''}`;

  const td = document.createElement('td');
  td.colSpan = 6;

  const card = document.createElement('div');
  card.className = `app-mobile-class-card${hasTimezone ? ' has-tz' : ''}${rowState ? ` is-${rowState}` : ''}`;
  card.setAttribute('data-gym', event.gymId || getDefaultGymId());

  // Row 3 shows the studio's FULL location name ("Oxford Circus"), not the gym's contracted alias ("OC").
  const displayLoc = trimLocation(locName, getGymShortName(event.gymId));

  // Favourite heart: shown ONLY on a favourited card, right after the class-type chip. Favouriting a class is
  // done from the kebab menu (buildOverflowItems), which carries Favourite/Unfavourite for every class.
  const favIndicator = mobileHeartHtml({ isFavourite: isBookmarked, eventId: event.id, label: COPY.timetable.favourite, pressedLabel: COPY.timetable.unfavourite });

  // Photo (or a soft initial placeholder, same box, so nothing shifts while it loads). The image comes from the
  // ONE shared lookup (instructorAvatar: the event's own thumb first, else metadata by name).
  const firstInstr = event.instructors?.[0];
  const instrId = firstInstr?.id || metadata.instructors?.find(i => (i.name === instrName || i.full_name === instrName) && (!event.gymId || i.gymId === event.gymId))?.id || '';
  const avatarHtml = SHOW_TIMETABLE_INSTRUCTOR_PHOTO && instrName
    ? `<span class="app-mobile-avatar app-instructor-hover" ${instructorHoverAttrs(firstInstr ? { ...firstInstr, id: instrId || firstInstr.id } : { id: instrId }, event.gymId, instrName)} data-initial="${escapeHtml(String(instrName).trim().charAt(0).toUpperCase())}" role="button" tabindex="0" aria-label="${formatCopyText(COPY.timetable.instructorProfileAria, { name: escapeHtml(instrName) })}">${instructorAvatar(instrName, event.gymId, firstInstr?.thumbUrl || firstInstr?.imageUrl || null, { size: 38, lazy: true, cls: 'app-mobile-avatar-img' })}</span>`
    : '';

  card.innerHTML = `
    <div class="app-mobile-content">
      <div class="app-mobile-lead">
        <strong>${timeStr}</strong>
        ${avatarHtml}
      </div>
      <div class="app-mobile-main">
        <div class="app-mobile-top-line">
          ${/* Gym BEFORE the discipline pill (ownership is the first question a merged timetable answers). */ ''}
          ${gymChip(event.gymId)}
          ${disciplineTag(groupName)}
          ${favIndicator}
        </div>
        <div class="app-mobile-line2">
          <span class="app-mobile-class-name">${classNameHtml(strippedClassName)}</span>
        </div>
        <div class="app-mobile-bottom-line">
          <span class="app-mobile-location">${escapeHtml(displayLoc)}</span>
          ${instrName ? `<span class="app-mobile-dot">&middot;</span><span class="app-mobile-instructor app-instructor-hover" ${instructorHoverAttrs(event.instructors?.[0], event.gymId, instrName)}>${escapeHtml(instrName)}</span>` : ''}
        </div>
        ${rowState ? `<div class="app-mobile-status" data-state="${rowState}"><span class="app-mobile-status-ico" aria-hidden="true">${icon(rowState === 'booked' ? 'checkCircle' : 'clock', 16)}</span>${rowState === 'booked' ? COPY.timetable.booked : COPY.timetable.waitlisted}</div>` : ''}
        ${teamChip}
      </div>
    </div>
    <div class="app-mobile-rail"></div>
  `;

  // When a zone suffix is present, measure it after insertion so the gym chip
  // can maintain the same visual gap from the complete label.
  if (hasTimezone) {
    requestAnimationFrame(() => {
      const timeNode = card.querySelector('.app-mobile-lead > strong');
      const lead = card.querySelector('.app-mobile-lead');
      const topLine = card.querySelector('.app-mobile-top-line');
      if (!timeNode || !lead || !topLine || !card.isConnected) return;
      const textRange = document.createRange();
      textRange.selectNodeContents(timeNode);
      const textRight = textRange.getBoundingClientRect().right;
      const gap = 12;
      const shift = Math.max(0, textRight + gap - topLine.getBoundingClientRect().left);
      card.style.setProperty('--tt-tz-chip-shift', `${shift}px`);
    });
  }

  const rail = card.querySelector('.app-mobile-rail');
  wireTeamChip(card);

  const mobileHeart = card.querySelector('.app-timetable-heart');
  if (mobileHeart) {
    mobileHeart.onclick = (e) => { e.stopPropagation(); const h = e.currentTarget; runButton(h, () => toggleFavourite(event, h), { indicator: false, rethrow: false }); };
  }

  // Mobile shows exactly ONE visible action button (the rest collapse into
  // the ellipsis). For an already-booked single-spot class, buildActionModel
  // sets primary="Edit" / secondary="Cancel" — a sensible pair when both show
  // (desktop), but the one people actually reach for on a booked class is
  // Cancel, not Edit. So mobile swaps them here: Cancel becomes the visible
  // button, Edit moves into the overflow menu. Desktop is unaffected — it
  // always renders both primary and secondary as direct buttons.
  const swapForCancel = !!(model.secondary && model.secondary.isCancel);
  const mobilePrimary = swapForCancel ? model.secondary : model.primary;

  // Primary action — a full-height segment flush to the card edge (mirrors the
  // desktop primary segment and the My Bookings rail, but laid out horizontally).
  const pbtn = document.createElement('button');
  pbtn.className = `app-mobile-seg primary seg-${mobilePrimary.variant}` + (mobilePrimary.scheduled ? ' scheduled' : '') + (mobilePrimary.topup ? ' is-topup' : '');
  if (mobilePrimary.scheduled && mobilePrimary.variant === 'autoupgrade') {
    // "Scheduled" is too wide for 52px — abbreviate it.
    setSegLabel(pbtn, COPY.timetable.scheduledShort);
  } else {
    if (mobilePrimary.label === COPY.timetable.book) {
      // U6-3: mobile has a narrow action rail; name Quick Book without its glyph.
      pbtn.textContent = COPY.timetable.quickBookLabel;
    } else {
      setSegLabel(pbtn, mobilePrimary.label);
    }
    // "Auto-Book" stacks as Auto / Book (no hyphen) so the button stays narrow; the accessible name is unchanged.
    if (mobilePrimary.label === COPY.timetable.autoBook) {
      pbtn.innerHTML = `<span class="app-seg-ico" aria-hidden="true">${actionGlyph(COPY.timetable.autoBook)}</span><span class="app-cta-2l"><span>${COPY.timetable.auto}</span><span>${COPY.timetable.book}</span></span>`;
      pbtn.setAttribute('aria-label', mobilePrimary.title || COPY.timetable.autoBook);
    }
  }
  if (mobilePrimary.title) { pbtn.title = mobilePrimary.title; pbtn.setAttribute('aria-label', mobilePrimary.title); }
  if (mobilePrimary.blank) { pbtn.classList.add('is-blank'); pbtn.setAttribute('aria-hidden', 'true'); pbtn.tabIndex = -1; }
  if (mobilePrimary.disabled) pbtn.disabled = true;
  else if (mobilePrimary.run) bindCta(pbtn, mobilePrimary.run, event, 'primary');
  if (mobilePrimary.graceDeadline) {
    pbtn.setAttribute('data-grace-deadline', mobilePrimary.graceDeadline);
    pbtn.classList.add('grace-cancel');
    startGraceCountdown();
  }
  rail.appendChild(pbtn);

  // Secondary action + extras collapse into the ellipsis context menu.
  const ellipsis = document.createElement('button');
  ellipsis.className = 'app-mobile-seg ellipsis';
  ellipsis.innerHTML = icon('menu', 20); // CSSv2: low-emphasis hamburger, top-right of the card, above the CTA
  ellipsis.setAttribute('aria-label', `${COPY.timetable.moreActions} for ${strippedClassName}`);
  ellipsis.setAttribute('aria-haspopup', 'menu');
  rail.appendChild(ellipsis);

  // When Cancel took the visible slot, hide it from the shared overflow
  // builder (it's already reachable directly) and surface Edit there instead
  // — otherwise Edit would be lost entirely on mobile.
  const menuItems = buildActionMenuItems(event, swapForCancel ? { ...model, secondary: null } : model, isBookmarked);
  if (swapForCancel) {
    menuItems.unshift({ label: model.primary.label, icon: /edit/i.test(model.primary.label || '') ? 'edit' : 'chevron', variant: '', action: () => model.primary.run() });
  }
  const menu = buildActionMenuElement(menuItems);

  wireMobileMenuToggle(ellipsis, menu);

  td.appendChild(card);
  tr.appendChild(td);
  return tr;
}
// === END MOBILE TIMETABLE BLOCK ===

// === MOBILE TIMETABLE — openOccupancyModal (added Jun 2026; delete this block to revert) ===
async function openOccupancyModal(event) {
  const overlay = document.createElement('div');
  overlay.className = 'app-ovl app-ovl--modal';
  overlay.style.display = 'flex';
  overlay.style.zIndex = '2000001';

  const modalOverlay = document.createElement('div');
  modalOverlay.className = 'app-ovl-scrim';

  const card = document.createElement('div');
  card.className = 'app-ovl-card app-occupancy-card';

  const header = document.createElement('div');
  header.className = 'app-ovl-header';
  header.innerHTML = `
    <h4>${COPY.timetable.studioOccupancy}</h4>
    <button class="app-ovl-close">&times;</button>
  `;

  const body = document.createElement('div');
  body.className = 'app-ovl-body';
  body.innerHTML = `
    ${renderFloorPlanSkeleton(COPY.occupancy.loadingLayout)}
  `;

  card.appendChild(header);
  card.appendChild(body);
  overlay.appendChild(modalOverlay);
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  openNavPage(overlay, { id: 'occupancy', remove: true, closeFooter: true });

  const closeModal = () => {
    overlay.classList.remove('show');
    setTimeout(() => overlay.remove(), 300);
  };

  header.querySelector('.app-ovl-close').onclick = closeModal;
  modalOverlay.onclick = closeModal;

  try {
    const res = await api.getEventDetails(event.id, event.gymId);
    body.innerHTML = '';
    renderMinimap(res, body);
  } catch (err) {
    body.innerHTML = `
      <div style="padding: 20px; text-align: center; color: var(--danger); font-size: 13px;">
        ${formatCopyText(COPY.timetable.failedOccupancy)}
      </div>
    `;
  }
}
// === END MOBILE TIMETABLE BLOCK ===


// F-12: the favourite key for an event (debug panel only; the server and client share one formula).
function generateBookmarkIdentifier(event) {
  return favouriteId(slotOfEvent(event));
}

// Is this event a favourite at ITS OWN gym? Not loaded (null index) reads as "no".
function isFavouriteEvent(event) {
  return isFavouriteIn(favouritesForGym(event.gymId), event);
}

// Toggle the heart. Works for every gym through one API: the server stores it natively
// (Psycle bookmarks) or locally; the client never asks which.
async function toggleFavourite(event, heartEl) {
  const slot = slotOfEvent(event);
  if (!slot) {
    showToast(COPY.timetable.failedBookmarkId, 'error');
    return failResult(COPY.timetable.failedBookmarkId);
  }
  const wasFavourite = isFavouriteEvent(event);
  if (heartEl) heartEl.classList.add('loading');
  try {
    await api.setFavourite({ ...slot, ...labelsOfEvent(event) }, !wasFavourite, event.gymId);
    setFavouriteLocal(event.gymId, slot, !wasFavourite);
    showToast(wasFavourite ? COPY.timetable.bookmarkRemoved : COPY.timetable.bookmarkAdded, 'success');
    setupDropdownFilters();
    renderTimetableGrid();
    // Tactile pop on the confirmed new favourite only (after the server said yes, never optimistic).
    if (!wasFavourite) {
      document.querySelectorAll(`.app-timetable-heart.bookmarked[data-event-id="${String(event.id).replace(/"/g, '')}"]`)
        .forEach((h) => { h.classList.add('is-pop'); setTimeout(() => h.classList.remove('is-pop'), 400); });
    }
    return okResult();
  } catch (err) {
    console.error('[Timetable] Favourite toggle failed:', err);
    showToast(COPY.timetable.bookmarkUpdateFailed, 'error');
    return failResult(err);
  } finally {
    if (heartEl) heartEl.classList.remove('loading');
  }
}

// Perform instant booking using preferred seat priorities
async function quickBookClass(eventId, prefs, btn, gymId = null) {
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = COPY.timetable.booking;
  }

  const preferredSlots = prefs.preferredSlots || [];
  const preferredRows = prefs.preferredRows || [];
  const requiredCount = prefs.requiredCount || 1;
  const prioritizeTogether = (prefs.requiredCount || 1) + (Array.isArray(prefs.guests) ? prefs.guests.length : 0) > 1 && prefs.prioritizeTogether === true;
  const bookAny = prioritizeTogether || prefs.bookAny !== false;
  const guests = Array.isArray(prefs.guests) ? prefs.guests : [];
  if (guests.length > 1) {
    showToast('Quick-Book currently supports one named guest.', 'warning');
    return failResult('Quick-Book currently supports one named guest.');
  }
  const guest = guests[0] || null;
  // An independent upgrade can split a primary/guest pair. Keep the existing
  // single self behaviour, but never imply it preserves a guest group.
  const autoUpgrade = guest ? false : (prefs.autoUpgrade !== undefined ? prefs.autoUpgrade : isAutoUpgradeDefaultEnabled(gymId));

  const bookGuestAfterPrimary = (candidateSlotId = null) =>
    bookGuestAfterPrimaryStep({ guest, bookGuest: api.bookGuest, eventId, slotId: candidateSlotId, gymId });

  try {
    // WP-C1: reads the normalized event details endpoint instead of the raw
    // proxy. `event.raw` is the CodexFit event object with instructor/
    // event_type/studio already relation-resolved inline (see
    // providers/codexfit.js resolveEventRelations) — a superset of the old
    // bare `eventData`, so every existing raw-field read below still works.
    // `slots` is already the normalized (layout + live availability) merge
    // the old code used to derive by hand from `studio.layout.slots` +
    // `res.slots` — reused directly instead of re-deriving it.
    const { event, slots } = await api.getEventDetails(eventId, gymId);
    const eventData = event.raw;
    if (!eventData) {
      showToast(COPY.timetable.classDataFailed, 'error');
      return failResult(COPY.timetable.classDataFailed);
    }
    if (event.isUserBooked) {
      showToast(COPY.overlap.alreadyBooked, 'warning');
      return cancelResult(); // already booked: nothing to do
    }

    // An empty `slots` array means "no seat map to check" (FCFS studios, or a
    // studio missing layout data) — NOT "zero spots available". A real
    // pick-a-spot class that's genuinely full still has an entry per layout
    // slot, just none with isAvailable. Treating "no layout" as "full" made
    // every FCFS quick-book (e.g. a recovery class) auto-join a waitlist
    // regardless of real availability.
    if (slots.length === 0) {
      try {
        const bookRes = await api.book(eventId, [], gymId);
        if (!bookRes.ok) {
          const declinedAsFull = /full|no availab/i.test(bookRes.error || '');
          if (declinedAsFull) {
            showToast(COPY.timetable.fullyBookedJoining, 'warning');
            try {
              await api.joinWaitlist(eventId, gymId);
              haptic('success');
              showToast(COPY.timetable.waitlistJoined, 'success');
              prefetchTimetableData(true);
              return okResult(); // joined the waitlist instead (the class was full)
            } catch (wlErr) {
              haptic('error');
              showToast(formatCopyText(COPY.timetable.waitlistFailed, { error: wlErr.message }), 'error');
              return failResult(wlErr);
            }
          }
          haptic('error');
          showToast(formatCopyText(COPY.timetable.quickBookFailedMessage, { error: bookRes.error || COPY.timetable.bookingDeclined }), 'error');
          return failResult(bookRes.error || COPY.timetable.bookingDeclined);
        }
        haptic('success');
        showToast(COPY.timetable.quickBooked, 'success');
        api.notifyBookingSuccess(bookingNotifyPayload(event, { source: 'quickbook', gymId, slots: [] })).catch(() => {});
        const guestOutcome = await bookGuestAfterPrimary(null);
        if (!guestOutcome.ok) {
          showToast(`Your place was booked, but ${guestOutcome.message}`, 'warning');
        }
        await refreshUserData(true);
        await refreshBookingState();
        return true;
      } catch (err) {
        haptic('error');
        showToast(formatCopyText(COPY.timetable.quickBookFailedMessage, { error: err.message }), 'error');
        return failResult(err);
      }
    }

    // C1-3: slot ids are strings (see AGENTS.md "Normalized ids are STRINGS,
    // raw event fields are numbers"). MarianaTek's mock spot ids look like
    // `mock-bag-1` — Number() on those is NaN, which collapses every non-
    // numeric spot to the same value and breaks membership checks below.
    const liveAvailable = slots.filter((s) => s.isAvailable).map((s) => String(s.id));

    if (liveAvailable.length === 0) {
      showToast(COPY.timetable.fullyBookedJoining, 'warning');
      try {
        await api.joinWaitlist(eventId, gymId);
        haptic('success');
        showToast(COPY.timetable.waitlistJoined, 'success');
        prefetchTimetableData(true);
        return okResult(); // joined the waitlist instead (the class was full)
      } catch (wlErr) {
        haptic('error');
        showToast(formatCopyText(COPY.timetable.waitlistFailed, { error: wlErr.message }), 'error');
        return failResult(wlErr);
      }
    }

    const primarySlots = preferredSlots.map(String).filter(id => liveAvailable.includes(id));

    let rowSlots = [];
    if (preferredRows && preferredRows.length > 0 && slots.length > 0) {
      preferredRows.forEach(ry => {
        const slotsInRow = slots.filter(s => s.row === ry);
        const rowSlotIds = slotsInRow.map(s => String(s.id));
        rowSlotIds.forEach(id => {
          if (liveAvailable.includes(id) && !primarySlots.includes(id) && !rowSlots.includes(id)) {
            rowSlots.push(id);
          }
        });
      });
    }

    const slotsToTry = [...primarySlots, ...rowSlots];
    const finalBookAny = slots.length === 0 || bookAny;

    if (finalBookAny) {
      const remainingAvailable = liveAvailable.filter(id => !slotsToTry.includes(id));
      slotsToTry.push(...remainingAvailable);
    }

    if (slotsToTry.length === 0) {
      haptic('error');
      showToast(formatCopyText(COPY.timetable.noEligibleSlots), 'error');
      return failResult(formatCopyText(COPY.timetable.noEligibleSlots));
    }

    // Several own spots with togetherness: book the tightest set (adjacent when free).
    if (prioritizeTogether && !guest && requiredCount > 1) {
      const ordered = orderTogetherSlots({ slots, candidates: slotsToTry, count: requiredCount, preferredCount: primarySlots.length + rowSlots.length });
      slotsToTry.splice(0, slotsToTry.length, ...ordered);
    }

    const attemptResult = await bookCandidateSpots({
      candidates: slotsToTry,
      requiredCount,
      book: (targetSlot, requestOptions) => api.book(eventId, [targetSlot], gymId, requestOptions),
    });
    const bookedCount = attemptResult.booked.length;
    const lastBooked = attemptResult.booked.at(-1) || null;
    const lastBookedSlot = lastBooked?.slotId ?? null;
    const lastBookingRes = lastBooked?.result ?? null;
    const bookedSlotLabels = attemptResult.booked.map(({ slotId }) => {
      const slot = slots.find(s => sameId(s.id, slotId));
      return formatSpotLabel(gymId, slot || slotId);
    });
    const qbNoun = seatNoun(event.discipline || eventData.discipline, spotNounForStudio(event.studioId || eventData.studioId, gymId));

    if (bookedCount > 0) {
      // The primary result is durable before this call. Do not retry or roll it
      // back if the separately charged guest attendee fails.
      // With togetherness the guest is re-planned around where the primary actually landed: nearest free spot.
      const guestPool = slotsToTry.filter((slotId) => !attemptResult.booked.some((booked) => String(booked.slotId) === String(slotId)));
      const guestCandidate = guest
        ? (prioritizeTogether
          ? orderCompanionSlots({ slots, candidates: guestPool, primarySlotId: lastBookedSlot })[0]
          : guestPool[0]) || null
        : null;
      const guestOutcome = guest && !guestCandidate
        ? { attempted: false, ok: false, message: formatCopyText('No remaining {spotNoun} was available for your guest.', { spotNoun: qbNoun }) }
        : await bookGuestAfterPrimary(guestCandidate);
      haptic('success');
      api.notifyBookingSuccess(bookingNotifyPayload(event, { source: 'quickbook', gymId, slots: bookedSlotLabels })).catch(() => {});
      let upgradeRegistered = false;
      if (lastBookedSlot !== null) {
        // Several spots booked in one go register ONE group monitor (moved together).
        const groupRes = attemptResult.booked.length > 1
          ? { bookings: attemptResult.booked.map((b) => ({ bookingId: b.result?.bookingId, slotId: b.slotId })) }
          : lastBookingRes;
        const upgradeRes = await tryAutoRegisterUpgrade(event, lastBookedSlot, groupRes, autoUpgrade, { silent: true, prioritizeTogether: prefs.prioritizeTogether === true });
        upgradeRegistered = Boolean(upgradeRes?.registered);
      }
      const slotText = bookedSlotLabels.length > 0 ? ` ${qbNoun} ${bookedSlotLabels.join(', ')}` : '';
      const upgradeNote = upgradeRegistered ? COPY.timetable.upgradeEnabledNote : '';
      showToast(formatCopyText(COPY.timetable.quickBookedDetail, { slots: slotText, upgrade: upgradeNote }), 'success');
      if (!guestOutcome.ok) {
        showToast(`Your place was booked, but ${guestOutcome.message}`, 'warning');
      }

      await refreshUserData(true);
      await refreshBookingState();
      setTimeout(() => {
        if (!upgradeRegistered
          && hasDisabledAutoUpgradeGym(getLinkedGyms(), canForGym, gymSetting)
          && claimAutoUpgradeTipOnce(localStorage, accountScopedKey('timetableAutoUpgradeTipShown'))) {
          showToast(formatCopyText(COPY.timetable.autoUpgradeTip), 'info');
        }
      }, 2500);
      return true;
    } else {
      haptic('error');
      const failure = attemptResult.terminalError;
      showToast(formatCopyText(COPY.timetable.quickBookFailedMessage, {
        error: failure?.error || COPY.timetable.bookingDeclined,
      }), 'error');
      return failResult(failure?.error || COPY.timetable.bookingDeclined);
    }
  } catch (err) {
    showToast(formatCopyText(COPY.timetable.quickBookError, { error: err.message }), 'error');
    return failResult(err);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = COPY.timetable.book;
    }
  }
}

// Modal handler for spot selection layout and auto-book row preference checklist
/**
 * A guest is never an extra self-attendee: MarianaTek requires a guest email
 * and consumes a guest allowance. This small, explicit flow is intentionally
 * reachable only from an existing booking card and the timetable overflow.
 */
export async function openGuestBookingModal(c) {
  if (!canForGym('guestBooking', c.gymId)) {
    showToast(guestUnavailableMessage('GUEST_BOOKING_UNSUPPORTED'), 'warning');
    return;
  }
  const modal = document.getElementById('app-booking-modal');
  const body = document.getElementById('app-booking-modal-body');
  const title = document.getElementById('app-booking-modal-title');
  if (!modal || !body || !title) return;

  title.textContent = COPY.bookings.bookGuest;
  applyBookingChrome(modal, { titleText: COPY.bookings.bookGuest, gymId: c.gymId, locationName: c.locationName, studioName: c.studioName });
  body.innerHTML = renderPanelSkeleton('Checking guest eligibility…', 3);
  openNavPage(modal, { id: 'book-guest' });
  const close = () => {
    if (closeNavPage(modal)) return;
    modal.classList.remove('show');
    setTimeout(() => { modal.style.display = 'none'; }, 300);
  };
  document.getElementById('app-booking-modal-close').onclick = close;
  modal.querySelector('.app-ovl-scrim').onclick = close;

  try {
    const [entitlement, details] = await Promise.all([
      api.getBookingEntitlement(c.id, c.gymId),
      api.getEventDetails(c.id, c.gymId),
    ]);
    if (!entitlement.guestEligible) {
      body.innerHTML = `<div class="app-card-error u-empty-24">${escapeHtml(guestUnavailableMessage(entitlement.guestReason))}</div>`;
      return;
    }
    const slots = details.slots || [];
    const available = slots.filter((slot) => slot.isAvailable);
    // A pick-a-spot class requires a selection; FCFS has no slots and omits it.
    let selectedSlotId = available[0] ? String(available[0].id) : null;
    if ((details.slots || []).length && !selectedSlotId) {
      body.innerHTML = `<div class="app-card-error u-empty-24">${escapeHtml(COPY.bookings.guestNoSpot)}</div>`;
      return;
    }
    const passCount = Number(entitlement.guestPassesRemaining);
    const passNote = Number.isFinite(passCount)
      ? `<p style="margin:0 0 12px;color:var(--text-secondary);font-size:13px;">${formatCopyText(COPY.bookings.guestPassesRemaining, { count: passCount, plural: passCount === 1 ? '' : 'es' })}</p>`
      : '';
    body.innerHTML = `
      <div class="app-guest-booking" style="display:flex;flex-direction:column;gap:14px;">
        ${passNote}
        <label style="display:flex;flex-direction:column;gap:6px;font-size:13px;color:var(--text-secondary);">${COPY.bookings.guestEmail}
          <input id="guest-booking-email" class="app-input" type="email" autocomplete="email" inputmode="email" required>
        </label>
        ${slots.length ? `<div class="guest-live-map"><div style="font-size:13px;color:var(--text-secondary);margin-bottom:8px;">${COPY.bookings.selectGuestSpot}</div>
          <div class="guest-map-legend" aria-label="Spot map key">
            <span class="is-self">${COPY.bookings.guestMapSelf}</span><span class="is-guest">${COPY.bookings.guestMapGuest}</span><span class="is-available">${COPY.bookings.guestMapAvailable}</span><span class="is-unavailable">${COPY.bookings.guestMapUnavailable}</span>
          </div>
          <div id="guest-booking-map"></div>
        </div>` : ''}
        <button class="app-btn" id="guest-booking-submit" style="background:var(--accent-fill);color:var(--on-accent-fill);">${COPY.bookings.guestBookingSubmit}</button>
      </div>`;
    const submit = body.querySelector('#guest-booking-submit');
    if (slots.length) {
      const reservationStates = new Map();
      userBookings().filter((booking) => matchesEvent(booking, c)).forEach((booking) => {
        const slot = booking.slotId ?? booking.slot_id ?? booking.raw?.spot?.id;
        if (slot != null && slot !== '') reservationStates.set(String(slot), booking.isGuest ? 'guest' : 'self');
      });
      renderStudioFloorPlan(body.querySelector('#guest-booking-map'), slots, [], [], () => {}, {
        layoutObjects: details.objects || [],
        availableSlots: available.map((slot) => String(slot.id)),
        slotStates: reservationStates,
        selectionLimit: 1,
        selectionTone: 'guest',
        hideSummary: true,
        hideActions: true,
        hideEditHint: true,
        mobileRotation: mobileRotationForStudio(c.studioId, c.gymId), front: frontForStudio(c.studioId, c.gymId), xStretch: xStretchForStudio(c.studioId, c.gymId),
        onSelectionChange: (selected) => {
          selectedSlotId = selected.length ? String(selected[0]) : null;
          submit.disabled = !selectedSlotId;
        },
      });
    }
    submit.onclick = asyncHandler(async () => {
      const email = body.querySelector('#guest-booking-email').value.trim();
      submit.disabled = true;
      submit.textContent = COPY.timetable.booking;
      try {
        const result = await api.bookGuest(c.id, selectedSlotId, email, c.gymId);
        if (!result.ok) throw new Error(result.error || COPY.bookings.guestBookingUnavailable);
        showToast(COPY.bookings.guestBooked, 'success');
        close();
        await refreshUserData(true);
        await refreshBookingState();
        return okResult();
      } catch (err) {
        showToast(formatCopyText(COPY.bookings.guestBookingError, { error: err.message }), 'error');
        submit.disabled = false;
        submit.textContent = COPY.bookings.guestBookingSubmit;
        return failResult(err);
      }
    });
  } catch (err) {
    body.innerHTML = `<div class="app-card-error u-empty-24">${escapeHtml(formatCopyText(COPY.bookings.guestBookingError, { error: err.message }))}</div>`;
  }
}

export async function openBookingModal(c, mode, opts = {}) {
  // mode: 'book' (simple seat selector) | 'quickbook' (preference setter) | 'autobook' (preference setter)
  // U1-12: book / quickbook both end in a real booking, so the overlap
  // confirmation comes before this modal (or any other) opens. Callers that have
  // already asked pass `overlapChecked`.
  if ((mode === 'book' || mode === 'quickbook') && !opts.overlapChecked) {
    if (!(await overlapGate(c, mode))) return;
  }
  const isAutoBookMode = mode === 'autobook';
  const isQuickBookMode = mode === 'quickbook';
  const isSimpleBookMode = mode === 'book';
  const isSpotFlowStep = !!(opts.setupFlow || opts.oneOffSpots);
  // Step B is a review of the private preferred-map draft. It intentionally
  // differs from Quick-Book's manual "choose for now" surface, which remains
  // an interactive `book` flow.
  const isPreferredSummaryFlow = !!opts.setupFlow && (isAutoBookMode || isQuickBookMode);

  // Mobile, Step A gate (spotmap-booking-flow-spec section 2): Quick-Book / Auto-Book on a map gym
  // with no saved spots go through the one-time setup page first. "Choose a spot" never does.
  if ((isQuickBookMode || isAutoBookMode) && !opts.setupDone) {
    try {
      const { hasPrefs } = await resolveStudioPrefs(c);
      const { hasMap } = getStudioMapInfo(c);
      if (hasMap && !hasPrefs && !setupDeferred(c.gymId, c.studioId)) {
        const next = (extra) => (pageEl, saved) => openBookingModal(c, mode, { ...opts, overlapChecked: true, setupDone: true, replaceEl: pageEl, savedPrefs: saved || null, ...extra });
        openSpotSetup({
          event: c, className: c.discipline || c.name, rowGroups: rowGroupsForStudio(c.studioId, c.gymId), mobileRotation: mobileRotationForStudio(c.studioId, c.gymId), front: frontForStudio(c.studioId, c.gymId), xStretch: xStretchForStudio(c.studioId, c.gymId),
          // Keep this class flow's selections private until its final action.
          // Auto-Book commits them atomically with the queue; Quick-Book saves
          // only after the immediate booking succeeds.
          deferPersist: true,
          stepBookLabel: bookStepLabel(isAutoBookMode ? 'autobook' : 'other'),
          onSaved: () => {},
          onContinue: (pageEl, saved) => openBookingModal(c, mode, spotSetupBookingOptions(opts, pageEl, saved)),
          ...(isQuickBookMode ? { onChooseForNow: (pageEl) => openBookingModal(c, 'book', {
            ...opts, overlapChecked: true, setupDone: true, replaceEl: pageEl, oneOffSpots: true,
          }) } : {}),
        });
        return;
      }
    } catch (_) { /* fall through to the combined modal */ }
  }

  const modal = document.getElementById('app-booking-modal');
  const body = document.getElementById('app-booking-modal-body');
  const title = document.getElementById('app-booking-modal-title');
  if (!modal || !body || !title) return;

  const studioNoun = spotNounForStudio(c.studioId, c.gymId);
  const noun = seatNoun(c.discipline, studioNoun);
  title.textContent = isAutoBookMode ? COPY.timetable.configureAutoBook : (isQuickBookMode ? COPY.bookingFlow.titleFinishQuickBook : `Select a ${noun} in the studio`);
  const bookingChrome = () => applyBookingChrome(modal, {
    titleText: isAutoBookMode ? COPY.bookingFlow.titleAutoBook : (isQuickBookMode ? COPY.bookingFlow.titleFinishQuickBook : COPY.bookingFlow.titleBook),
    gymId: c.gymId, locationName: c.locationName, studioName: c.studioName, stepper: opts.setupFlow ? 'B' : null,
    stepBookLabel: bookStepLabel(isAutoBookMode ? 'autobook' : 'other'),
  });
  bookingChrome();

  // Use cached layout if available — layouts don't change mid-session.
  // WP-C5: the cache now holds NormalizedSlot[]/NormalizedLayoutObject[] (see
  // below), so this is only consulted for the loading-message copy here.
  // C3-21: keyed by gym too — two gyms can publish the same studio id.
  const cachedLayout = api.peekStudioLayout(c.studioId, c.gymId);
  const hasLayout = cachedLayout?.slots?.length > 0;

  body.innerHTML = `
    ${renderFloorPlanSkeleton(hasLayout ? COPY.timetable.checkingAvailability : formatCopyText(COPY.timetable.loadingFloorMap))}
  `;

  openNavPage(modal, { id: 'booking', replaceEl: opts.replaceEl });

  const closeBtn = document.getElementById('app-booking-modal-close');
  const overlay = modal.querySelector('.app-ovl-scrim');

  // Final preferred-map summary: its header Back arrow is a nav layer (see goBackToPreferredEditor).
  let summaryLayer = null;
  let summaryAfterRelease = null;
  const closeModalNow = () => {
    if (closeNavPage(modal)) return; // mobile page: pop its history entry
    modal.classList.remove('show');
    setTimeout(() => modal.style.display = 'none', 300);
  };
  const closeModal = () => {
    if (summaryLayer) { summaryAfterRelease = closeModalNow; summaryLayer.release(); return; }
    closeModalNow();
  };

  closeBtn.onclick = closeModal;
  overlay.onclick = closeModal;
  delete closeBtn.dataset.nav;
  setDesktopBack(modal, false);

  // Refresh credits when opening booking modal (force — user needs accurate counts)
  await refreshUserData(true);

  try {
    // WP-C5: this renderer consumes NormalizedSlot[] / NormalizedLayoutObject[]
    // straight from the adapter — no raw `studio.layout` access anywhere below
    // — so a MarianaTek layout (an entirely different raw shape) renders here
    // unchanged. Slot `.id` arrives as a string and is coerced to Number for
    // every comparison, matching how preferred-spot maps and bookings store
    // slot ids. Credit metadata is read from the NORMALIZED event
    // (`event.credits`) — `.raw` has no gymId and no credits, and reading it
    // here resolved the balance against the wrong gym.
    const {
      event,
      slots: eventSlots,
      objects: eventObjects,
      maxBookableSlots: providerMaxBookableSlots,
    } = await api.getEventDetails(c.id, c.gymId);
    // MarianaTek publishes per-account eligibility rather than a tenant-wide
    // seat count. It is deliberately fetched only for gyms that opt into that
    // normalized contract; existing providers retain their current limits.
    let bookingEntitlement = null;
    if (canForGym('bookingEntitlement', c.gymId)) {
      try { bookingEntitlement = await api.getBookingEntitlement(c.id, c.gymId); }
      catch (_) { /* provider remains authoritative at submit time */ }
    }

    // A studio's floor plan doesn't vary class-to-class, so a previously-seen
    // layout for this studio is a valid stand-in when THIS event's payload
    // arrives without one (the pre-C5 code kept the same defensive
    // fuller-layout-wins rule, but sourced its fallback from the raw /studios
    // list; the cache is now normalized end-to-end, populated only from this
    // same adapter response). Availability is always taken from the event, never
    // the cache — it's per-class and changes constantly.
    const useCached = hasLayout && cachedLayout.slots.length > eventSlots.length;
    const layoutSlots = useCached ? cachedLayout.slots : eventSlots;
    const layoutObjects = useCached ? cachedLayout.objects : eventObjects;
    if (eventSlots.length > 0) {
      api.rememberStudioLayout(c.studioId, c.gymId, eventSlots, eventObjects);
    }
    // C1-3: keep slot ids as strings throughout this modal — see AGENTS.md
    // "Normalized ids are STRINGS, raw event fields are numbers". A MarianaTek
    // studio's spot ids are not guaranteed numeric (the mock uses `mock-bag-1`
    // etc.), and Number() on those collapses distinct spots to NaN, which then
    // silently satisfies Array.includes(NaN) for every one of them.
    const availableIds = new Set(eventSlots.filter(s => s.isAvailable).map(s => String(s.id)));
    const availableSlots = layoutSlots.map(s => String(s.id)).filter(id => availableIds.has(id));
    const attendeeLimit = bookingEntitlement
      ? Math.max(1, Number(bookingEntitlement.maxSelfBookings) || 1)
      : maxAttendeesPerClass({
        providerLimit: providerMaxBookableSlots,
        gymLimit: capabilityForGym('maxSpotsPerClass', c.gymId),
      });
    const attendeeOptions = bookingQuantityOptions(attendeeLimit);
    const showAttendeeSelector = attendeeOptions.length > 1;
    // A scheduled guest has a separately validated entitlement. The live
    // guest allowance can be zero before release or before the primary exists,
    // so do not use it to erase an otherwise supported planned place.
    const scheduledSelfLimit = bookingEntitlement
      ? maxAttendeesPerClass({ providerLimit: bookingEntitlement.selfBookingLimit, gymLimit: capabilityForGym('maxSpotsPerClass', c.gymId) })
      : attendeeLimit;
    const scheduledGuestSupported = bookingEntitlement?.guestSupported === true;
    // [Claude 2026-10-11] Places above the self limit ARE guests (no checkbox): the count options are
    // self limit + supported guest places, and each guest place gets a required email field.
    const scheduledGuestMax = scheduledGuestLimit({ selfLimit: scheduledSelfLimit, guestSupported: scheduledGuestSupported });
    const autoBookAttendeeOptions = placeOptions({ selfLimit: scheduledSelfLimit, guestLimit: scheduledGuestMax });
    // Quick-Book books the guest live, so it also needs the guest to be eligible right now.
    const quickGuestMax = scheduledGuestLimit({ selfLimit: attendeeLimit, guestSupported: scheduledGuestSupported && bookingEntitlement?.guestEligible === true });
    const quickBookOptions = placeOptions({ selfLimit: attendeeLimit, guestLimit: quickGuestMax });
    const guestLimitForMode = (isAutoBookMode ? scheduledGuestMax : quickGuestMax);
    const selfLimitForMode = (isAutoBookMode ? scheduledSelfLimit : attendeeLimit);
    const guestPlacesFor = (qty) => guestSlotCount({ qty, selfLimit: selfLimitForMode, guestLimit: guestLimitForMode });
    const showAutoBookAttendeeSelector = autoBookAttendeeOptions.length > 1;
    // Shown only for a group (more than one of your own spots); wording follows the gym's swap capability.
    // 07 item 17: an info icon on the Auto-Upgrade row; the sentence appears on tap (progressive disclosure).
    const withGroupUpgradeInfo = (rowHtml, qty, gymId) => {
      if ((qty - guestPlacesFor(qty)) <= 1) return rowHtml;
      const text = canForGym('atomicSwap', gymId) ? COPY.timetable.autoUpgradeGroupAtomic : COPY.timetable.autoUpgradeGroupCancelRebook;
      return `<div class="app-au-line">${rowHtml}<button type="button" class="app-btn app-btn--icon app-btn--ghost app-au-info" aria-expanded="false" aria-controls="app-au-group-note" aria-label="${COPY.bookingFlow.groupUpgradeInfo}">${icon('info', 16)}</button></div><div class="u-caption app-au-note" id="app-au-group-note" hidden>${text}</div>`;
    };

    // Determine if booking window is already open
    const classReleaseTime = getClassReleaseTime(c);
    const isLive = isReleaseOpen(c);

    const instrName = metadata.instructors.find(i => sameId(i.id, c.instructors?.[0]?.id) && (!c.gymId || i.gymId === c.gymId))?.name || '';
    const eventType = metadata.eventTypes.find(t => sameId(t.id, c.classTypeId) && (!c.gymId || t.gymId === c.gymId));
    const groupName = c.discipline || eventType?.group || eventType?.name || COPY.autoBook.class;
    const nounCap = seatNoun(groupName, studioNoun)[0].toUpperCase() + seatNoun(groupName, studioNoun).slice(1);
    const startDate = new Date(c.startAt);
    const timeStr = formatInZone(c.startAt, zoneFor(c)).timeLabel;
    const studioName = c.studioName || gymScopedGet(studioMap, c.studioId, c.gymId) || COPY.spotSelection.thisStudio;

    if (isAutoBookMode) {
      title.textContent = formatCopyText(COPY.timetable.autoBookModalTitle, { time: timeStr, className: groupName, instructor: instrName ? ` with ${instrName}` : '' });
    } else if (isQuickBookMode) {
      title.textContent = formatCopyText(COPY.timetable.quickBookModalTitle, { studio: studioName, time: timeStr, className: groupName, instructor: instrName ? ` with ${instrName}` : '' });
    } else {
      title.textContent = formatCopyText(COPY.timetable.chooseSeatFor, { noun: seatNoun(groupName, studioNoun), time: timeStr, className: groupName, instructor: instrName ? ` with ${instrName}` : '' });
    }
    // Mobile: static title + identity strip (class details move to the class card above the map).
    applyBookingChrome(modal, {
      titleText: isAutoBookMode ? COPY.bookingFlow.titleAutoBook : COPY.bookingFlow.titleBook,
      gymId: c.gymId, locationName: c.locationName, studioName, stepper: opts.setupFlow ? 'B' : null,
      stepBookLabel: bookStepLabel(isAutoBookMode ? 'autobook' : 'other'),
    });
    const classCtx = {
      className: groupName === c.name || !c.name ? groupName : c.name, instructorName: instrName || c.instructors?.[0]?.name || '',
      instructorPhoto: c.instructors?.[0]?.thumbUrl || c.instructors?.[0]?.imageUrl, startAt: c.startAt,
      // A first-come-first-served class has no slots, so its count comes from the event, never "0 spots left".
      spotsLeft: layoutSlots.length ? availableSlots.length : (c.availableCount != null && Number.isFinite(Number(c.availableCount)) ? Number(c.availableCount) : undefined),
      gymId: c.gymId, timeZone: c.timeZone,
    };
    // Auto-Book: the map is for preferences, picked when booking OPENS (release instant), not live occupancy.
    const releaseDT = isAutoBookMode ? getClassReleaseTime(c) : null;
    if (releaseDT) classCtx.releaseAt = releaseDT.toISO();
    const releaseWhen = releaseDT ? formatInZone(releaseDT.toISO(), zoneFor(c)) : null;
    const classHelper = {
      helperId: 'spotmap-live',
          helperText: opts.oneOffSpots
        ? COPY.bookingFlow.oneOffSpots
        // Once booking is open, "picked the moment booking opens at <past time>" is untrue: no helper.
        : isAutoBookMode && isLive ? null
        : isAutoBookMode
        ? (releaseWhen ? formatCopyText(COPY.bookingFlow.helperAutoBookAt, { time: `${releaseWhen.date}, ${releaseWhen.timeLabel}` }) : COPY.bookingFlow.helperAutoBook)
        // WN-20: Book and Quick-Book have no helper. Book never shows saved spots (its numbers are the live
        // pick order) and its footer says what to tap; Quick-Book's map is read-only and its banner already
        // explains the preferred map, so "tap any free spot" was both repeated and untrue there.
        : null,
    };

    if (layoutSlots.length === 0) {
      // Mobile compact page for Auto-Book on a class with no assigned spots: explanation, quantity, one action.
      const compactAuto = isAutoBookMode;
      body.innerHTML = compactAuto ? `
        <div class="app-bk-compact">
          <p>${isLive ? formatCopyText(COPY.bookingFlow.fcfsAutoBookOpen) : formatCopyText(COPY.bookingFlow.fcfsAutoBook)}</p>
          ${showAttendeeSelector ? `<label class="app-bk-compact-qty"><span>${COPY.bookingFlow.spotsToBook}</span>
            <select id="compact-autobook-qty" class="app-select">${attendeeOptions.map(n => `<option value="${n}">${n}</option>`).join('')}</select></label>` : ''}
          <button class="app-btn" id="btn-save-simple-autobook" style="background: var(--feat-autoupgrade); color:var(--on-accent-fill); display:flex; align-items:center; justify-content:center; gap:6px;">${COPY.bookingFlow.titleAutoBook}</button>
        </div>` : `
        <div style="padding: 24px; text-align: center; color: var(--text-secondary);">
          <p style="margin-bottom: 16px;">${isAutoBookMode ? formatCopyText(COPY.timetable.noFloorMap) : formatCopyText(COPY.bookingFlow.fcfsBook)}</p>
          ${isAutoBookMode
            ? `<button class="app-btn" id="btn-save-simple-autobook" style="background: var(--feat-autoupgrade); color:var(--on-accent-fill); display:flex; align-items:center; justify-content:center; gap:6px;">${sparklesIcon(14, 'currentColor')} ${formatCopyText(COPY.timetable.scheduleAnySeat)}</button>`
            : `<button class="app-btn" id="btn-book-any" style="background:var(--accent-fill);color:var(--on-accent-fill);">${formatCopyText(COPY.timetable.bookAnyAvailable, { noun: nounCap })}</button>`
          }
        </div>
      `;

      mountBookingContext(body, null, classCtx, { helperId: 'spotmap-live' });
      // WN-19: the one action sits on the card's bottom edge on a phone, as on the map pages.
      pinBookingFooter(modal, body.querySelector('#btn-save-simple-autobook, #btn-book-any'));
      if (isAutoBookMode) {
        document.getElementById('btn-save-simple-autobook').onclick = asyncHandler(() => {
          const qtyEl = document.getElementById('compact-autobook-qty');
          return saveAutoBookPreferences(c, [], [], qtyEl ? (parseInt(qtyEl.value) || 1) : 1, true, closeModal);
        });
      } else {
        document.getElementById('btn-book-any').onclick = asyncHandler(() => bookSeatDirect(
          c.id, availableSlots[0], closeModal, c, layoutSlots.find((slot) => sameId(slot.id, availableSlots[0]))
        ));
      }
      return;
    }

    // The quick-book and live booking map has its own interaction surface, so
    // transform only its display coordinates here. Stored preference rows,
    // booking candidates and provider layout coordinates remain unrotated.
    const mobileRotation = isMobile() ? mobileRotationForStudio(c.studioId, c.gymId) : 0;
    const frontSide = displayFrontSide(frontForStudio(c.studioId, c.gymId), mobileRotation);
    const rotateForDisplay = makeDisplayRotator(layoutSlots, mobileRotation, { xStretch: xStretchForStudio(c.studioId, c.gymId) });
    const displaySlots = layoutSlots.map(rotateForDisplay);
    const displayObjects = layoutObjects.map(rotateForDisplay);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    displaySlots.forEach(s => {
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.y < minY) minY = s.y;
      if (s.y > maxY) maxY = s.y;
    });

    const widthRange = maxX - minX || 1;
    const heightRange = maxY - minY || 1;

    // Slots are positioned across 72% of the map height and are 28px tall. To keep a
    // minimum gap between rows (so they never overlap), give the map a minimum height
    // informed by the row count: ~56px per row (28px slot + 12px gap over the 72% span).
    const rowCount = new Set(layoutSlots.map(s => s.y)).size;
    const minMapHeight = Math.max(340, rowCount * 56);

    // The blurred summary preview is clipped to this height so the whole summary page (class line,
    // overlay + "Edit preferred spots", controls, CTA) fits a ~393x852 phone without scrolling.
    const SUMMARY_MAP_MAX_H = 140;
    let initialMapHeight = isPreferredSummaryFlow ? Math.min(200, minMapHeight) : minMapHeight;
    // One uniform scale for both axes (relative geometry kept); grow the box when a tall rotated room needs it.
    // The map's box is the body's CONTENT width (clientWidth includes the 16px side padding, which made
    // the % layout squeeze every pitch by ~8% and broke the 44px pitch).
    const bodyCs = getComputedStyle(body);
    const bodyContentW = (body.clientWidth || 340) - (parseFloat(bodyCs.paddingLeft) || 0) - (parseFloat(bodyCs.paddingRight) || 0);
    const fitBoxW = Math.max(240, bodyContentW);
    // Vertical padding is 6px (spot edge to map edge) unless the front bar sits on the top or bottom edge.
    const padY = frontSide === 'top' || frontSide === 'bottom' ? 10 + FRONT_BAR_PX : 6;
    // D12: 32px spots at a 44px pitch; a few-column room that fits at 72px uses 48px spots (size per room).
    const padX = frontSide ? 10 + FRONT_BAR_PX : 10;
    const padRightX = rowGroupsForStudio(c.studioId, c.gymId) ? 36 : padX;
    let nearestUnits = Infinity;
    for (let i = 0; i < displaySlots.length; i++) for (let j = i + 1; j < displaySlots.length; j++) {
      const d = Math.hypot(displaySlots[i].x - displaySlots[j].x, displaySlots[i].y - displaySlots[j].y);
      if (d > 0 && d < nearestUnits) nearestUnits = d;
    }
    const spotSize = mobileRotation !== 0
      ? { spotPx: 32, pitchPx: ROTATED_MIN_GAP_PX }
      : chooseSpotSize({ cols: columnCount(displaySlots), availW: fitBoxW - padX - padRightX, widthUnits: widthRange, minNeighbourUnits: nearestUnits });
    const fitOpts = { boxW: fitBoxW, pad: padX, padY, padRight: padRightX, lockWidth: mobileRotation !== 0 || isPreferredSummaryFlow, rotated: mobileRotation !== 0, itemPx: spotSize.spotPx, minGapPx: spotSize.pitchPx };
    let fit = makeUniformFit(displaySlots, { ...fitOpts, boxH: initialMapHeight });
    // Fit the box to the spots: the row-count floor above only guards against overlap, which the uniform scale
    // already guarantees, and it left tall blank bands above and below a wide map. Refit at the needed height so
    // the scale is unchanged (the preferred-summary preview keeps its fixed height).
    if (!isPreferredSummaryFlow) fit = makeUniformFit(displaySlots, { ...fitOpts, boxH: fit.neededH });
    initialMapHeight = isPreferredSummaryFlow ? Math.max(initialMapHeight, fit.neededH) : fit.neededH;
    if (isPreferredSummaryFlow) title.textContent = isAutoBookMode ? COPY.bookingFlow.titleAutoBook : COPY.bookingFlow.titleFinishQuickBook;
    const preferredSummaryIdentity = isPreferredSummaryFlow
      ? `<div class="app-preferred-summary-identity"><strong>${escapeHtml(classCtx.className)}</strong>${classCtx.instructorName ? `<span>${escapeHtml(formatCopyText(COPY.bookingFlow.withInstructor, { instructor: classCtx.instructorName }))}</span>` : ''}</div>${isAutoBookMode && !opts.autoBookEdit ? '<p class="app-preferred-summary-impact">Changing these studio preferences also affects your other Auto-Books here.</p>' : ''}`
      : '';
    body.innerHTML = `
      <div id="app-ovl-info-banner" style="margin-bottom:10px;"></div>
      ${preferredSummaryIdentity}
      <div id="app-floor-plan-container" class="app-floor-plan-container${isPreferredSummaryFlow ? ' is-preferred-summary' : ''}" style="position:relative;height:${isPreferredSummaryFlow ? Math.min(initialMapHeight, SUMMARY_MAP_MAX_H) : initialMapHeight}px;overflow:hidden;--spot-hit-pad:${hitPad(spotSize.spotPx, spotSize.pitchPx)}px;">
        <div id="app-floor-plan-grid" style="position:relative;width:100%;height:${isPreferredSummaryFlow ? `${initialMapHeight}px` : '100%'};"></div>
      </div>
      ${isPreferredSummaryFlow ? '' : `${spotLegendHtml()}<div id="app-map-hint"></div>`}
      <div id="app-slot-summary" style="font-size:12px;color:var(--text-secondary);margin-bottom:12px;min-height:16px;${opts.setupFlow ? 'display:none;' : ''}"></div>
      <div id="app-ovl-controls-container"></div>
    `;

    const floorGrid = body.querySelector('#app-floor-plan-grid');
    const floorContainer = body.querySelector('#app-floor-plan-container');
    // WN-19: on a phone the controls leave the scrolling body for a footer on the card's bottom edge.
    const controls = body.querySelector('#app-ovl-controls-container');
    controls.addEventListener('click', (e) => {
      const info = e.target.closest?.('.app-au-info');
      if (!info) return;
      const note = controls.querySelector(`#${info.getAttribute('aria-controls')}`);
      if (!note) return;
      note.hidden = !note.hidden;
      info.setAttribute('aria-expanded', String(!note.hidden));
    });
    pinBookingFooter(modal, controls);
    // Unrotated maps keep a minimum spot size: wider than the box = pan sideways (rotated maps and the
    // blurred summary preview are width-locked and never scroll).
    // The class context sits above the map (and above the crowded-room tools row mounted below).
    if (!isPreferredSummaryFlow) mountBookingContext(body, floorContainer, classCtx, classHelper);
    // Crowded room (D12, 07 item 14): natural spot size, pan and pinch-zoom, edge fades, minimap and zoom
    // buttons; no "Drag to pan" sentence. The grid is zoomed; the box grows with it so the page scrolls.
    if (fit.scrolls) {
      floorContainer.style.overflowX = 'auto';
      floorContainer.style.overflowY = 'hidden';
      floorGrid.style.width = `${fit.boxWUsed}px`;
      floorGrid.style.height = `${initialMapHeight}px`;
      mountMapViewport({
        scroller: floorContainer, content: floorGrid,
        onZoom: (z) => { floorContainer.style.height = `${Math.ceil(initialMapHeight * z)}px`; },
        fitZoom: () => (floorContainer.clientWidth || fitBoxW) / fit.boxWUsed,
      });
    }
    { const frontBar = makeFrontBar(frontSide); if (frontBar) floorContainer.appendChild(frontBar); }

    // Render Stage — NormalizedLayoutObject[]; empty for providers with none.
    displayObjects.forEach(obj => {
      const left = fit.xPct(obj.x);
      const top = fit.yPct(obj.y);
      const stage = document.createElement('div');
      stage.className = 'app-minimap-stage';
      stage.style.cssText = `position: absolute; left: ${left}%; top: ${top}%; transform: translate(-50%, -50%); background: color-mix(in srgb, var(--text) 15%, transparent); border: 1px solid color-mix(in srgb, var(--text) 30%, transparent); padding: 4px 16px; border-radius: 6px; font-size: 12px; font-weight: bold; color: #fff;`;
      stage.textContent = COPY.timetable.stage;
      floorGrid.appendChild(stage);
    });

    // ── State ──────────────────────────────────────────────────────────
    const availableCredits = getAvailableCreditsForEvent(c);
    const upgradeCreditsNeeded = isAutoBookMode ? availableCredits + 1 : 0; // auto-upgrade needs +1 for the upgrade spot before cancelling
    // THIS class's own gym — not the ambient one. Reading the wrong gym here
    // either wrongly capped a Psycle class to JAB's 1-spot limit, or let a JAB
    // class (1 primary spot per member) be booked past that limit.
    const gymMaxSpots = capabilityForGym('maxSpotsPerClass', c.gymId) ?? null;
    const effectiveLimit = gymMaxSpots != null ? Math.min(gymMaxSpots, availableCredits) : availableCredits;
    const legacyMaxBookableSlots = Math.min(providerMaxBookableSlots ?? (availableSlots.length || 1), effectiveLimit);
    const maxBookableSlots = bookingEntitlement
      ? Math.min(attendeeLimit, availableSlots.length || attendeeLimit)
      : legacyMaxBookableSlots;
    const rowGroups = rowGroupsForStudio(c.studioId, c.gymId);
    const state = {
      selectedSlots: [],    // ordered array of slot IDs (index 0 = priority 1)
      selectedRows: new Set(),
      qty: isSimpleBookMode ? maxBookableSlots : 1,  // simple-book: limit selection to max available; quick-book/auto-book: qty selector controls this
      bookAny: true,
      prioritizeTogether: false,
      guestDrafts: [],      // one { email, name } per guest place; derived from the count, never a checkbox
      autoUpgrade: opts.autoBookEdit?.preferences?.autoUpgrade ?? null,
    };

    // Pre-populate from saved studio prefs (auto-book and quick-book modes)
    let hasExistingPrefs = false;
    // The LIVE shared map (what Auto-Book will actually use). Edit seeds from this,
    // never from the queue entry's snapshot, so a removed map stays removed.
    let liveMapPrefs = { preferredSlots: [], preferredRows: [] };
    try {
      const studioPrefs = await api.getStudioPreferences();
      const prefs = (c.gymId && studioPrefs[`${c.gymId}:${c.studioId}`]) || studioPrefs[c.studioId] || {};
      liveMapPrefs = { preferredSlots: prefs.preferredSlots || [], preferredRows: prefs.preferredRows || [] };
      hasExistingPrefs = (prefs.preferredSlots?.length > 0) || (prefs.preferredRows?.length > 0);
      if (isAutoBookMode || isQuickBookMode) {
        (prefs.preferredSlots || []).forEach(s => state.selectedSlots.push(String(s)));
        if (rowGroups) (prefs.preferredRows || []).forEach(r => state.selectedRows.add(Number(r)));
        state.qty = prefs.requiredCount || 1;
        state.bookAny = prefs.bookAny !== false;
        state.prioritizeTogether = prefs.prioritizeTogether === true;
      }
    } catch (e) {}
    // Existing Auto-Book edits seed from the queue snapshot rather than only
    // the studio-global map. The map stays shared, while count, fallback,
    // togetherness and participant identity remain queue-specific drafts.
    if (opts.autoBookEdit?.preferences) {
      const editPrefs = opts.autoBookEdit.preferences;
      state.selectedSlots.length = 0;
      liveMapPrefs.preferredSlots.forEach((slot) => state.selectedSlots.push(String(slot)));
      state.selectedRows = new Set(rowGroups ? liveMapPrefs.preferredRows.map(Number) : []);
      state.qty = Number(editPrefs.requiredCount) || 1;
      state.bookAny = editPrefs.bookAny !== false;
      state.prioritizeTogether = editPrefs.prioritizeTogether === true;
      state.guestDrafts = seedGuestDrafts(editPrefs.guests || [], editPrefs.guests?.length || 0);
      state.seededGuests = editPrefs.guests || [];
      hasExistingPrefs = state.selectedSlots.length > 0 || state.selectedRows.size > 0;
    }
    // Arrived from Step A: use exactly what was just saved (a refetch can race the cache invalidation).
    if (opts.savedPrefs && (isAutoBookMode || isQuickBookMode)) {
      state.selectedSlots.length = 0;
      (opts.savedPrefs.slots || []).forEach(s => state.selectedSlots.push(String(s)));
      state.selectedRows = new Set(rowGroups ? (opts.savedPrefs.rows || []).map(Number) : []);
      hasExistingPrefs = state.selectedSlots.length > 0 || state.selectedRows.size > 0;
    }
    // Returning from the Your Spots editor (Back on the final summary): restore the in-memory
    // count/options/guest draft that was on screen.
    if (opts.summaryDraft) {
      const d = opts.summaryDraft;
      if (d.qty != null) state.qty = d.qty;
      if (d.bookAny != null) state.bookAny = d.bookAny;
      if (d.prioritizeTogether != null) state.prioritizeTogether = d.prioritizeTogether;
      if (d.autoUpgrade !== undefined) state.autoUpgrade = d.autoUpgrade;
      if (d.guestDrafts !== undefined) state.guestDrafts = d.guestDrafts;
      if (d.seededGuests !== undefined) state.seededGuests = d.seededGuests;
    }
    const autoBookCurrentLimit = autoBookAttendeeOptions.at(-1);
    const requestedQty = Number(state.qty) || 1;
    // An existing queue outside a newly-reported allowance remains visible so
    // the member can correct it. Never silently turn a three-place queue into
    // a one-place queue during edit.
    state.qty = isAutoBookMode && opts.autoBookEdit
      ? Math.max(1, requestedQty)
      : Math.max(1, Math.min(isAutoBookMode ? autoBookCurrentLimit : quickBookOptions.at(-1), requestedQty));
    // Guest places follow the count; togetherness only means something between SELF places.
    state.guestDrafts = seedGuestDrafts(state.guestDrafts, guestPlacesFor(state.qty));
    if (state.qty <= 1) state.prioritizeTogether = false;
    state.seededGuests = state.seededGuests || [];

    // Quick-Book shows the saved map read-only until the user explicitly unlocks it.
    // First-time setup (no saved prefs) starts editable since there's nothing to lock.
    let preferredSummary = isPreferredSummaryFlow;
    // Auto-Book always opens editable (no read-only state, so no unlock toggle); the setup flow's
    // read-only summary has its own Back-to-editor control.
    let mapEditing = preferredSummary ? false : !(isQuickBookMode && hasExistingPrefs);

    // Back on the final summary returns to the same Your Spots editor step (no confirmation page),
    // carrying the count/options/guest draft. The header Back arrow is the control (modal-nav layer).
    const goBackToPreferredEditor = () => {
      const draft = {
        qty: state.qty, bookAny: state.bookAny, prioritizeTogether: state.prioritizeTogether,
        autoUpgrade: state.autoUpgrade, guestDrafts: state.guestDrafts, seededGuests: state.seededGuests,
      };
      openSpotSetup({
        event: c, className: c.discipline || c.name, rowGroups: rowGroupsForStudio(c.studioId, c.gymId),
        mobileRotation: mobileRotationForStudio(c.studioId, c.gymId), front: frontForStudio(c.studioId, c.gymId), xStretch: xStretchForStudio(c.studioId, c.gymId),
        initialStep: 'editor', deferPersist: true, skipSavedConfirm: true, replaceEl: modal,
        initialPrefs: { preferredSlots: [...state.selectedSlots], preferredRows: [...state.selectedRows] },
        stepBookLabel: bookStepLabel(isAutoBookMode ? 'autobook' : 'other'),
        onSaved: () => {},
        onContinue: (pageEl, saved) => openBookingModal(c, mode, { ...spotSetupBookingOptions(opts, pageEl, saved), summaryDraft: draft }),
        // Back from the editor without saving: return to the summary exactly as it was.
        onCancelEdit: (pageEl) => openBookingModal(c, mode, {
          ...spotSetupBookingOptions(opts, pageEl, { slots: [...state.selectedSlots], rows: [...state.selectedRows] }), summaryDraft: draft,
        }),
      });
    };
    if (preferredSummary && !opts.autoBookEdit) {
      summaryLayer = pushLayer({
        id: 'preferred-summary-back', captureHeader: true, desktop: true,
        onBack: () => {
          summaryLayer = null;
          setDesktopBack(modal, false);
          const next = summaryAfterRelease; summaryAfterRelease = null;
          // Deferred: onBack runs inside modal-nav's pop loop, which would tear down any page or
          // layer opened synchronously from here.
          setTimeout(next || goBackToPreferredEditor, 0);
        },
      });
      closeBtn.dataset.nav = 'back';
      setDesktopBack(modal, true);
    }

    // Snapshot so we can detect whether the user changed the spot map from its saved state.
    const initialSlots = [...state.selectedSlots];
    const initialRowsArr = [...state.selectedRows];
    // Edit-mode dirty state: always compared with the seeded queue entry (not with whatever the editor
    // round-trip handed back), so reverting every change returns the CTA to "Exit without changes".
    const editBaseline = () => {
      const ep = opts.autoBookEdit?.preferences || {};
      const qty = Math.max(1, Number(ep.requiredCount) || 1);
      const guestCount = guestPlacesFor(qty);
      return {
        qty, bookAny: ep.bookAny !== false, prioritizeTogether: ep.prioritizeTogether === true,
        guestEmails: (ep.guests || []).slice(0, guestCount).map((g) => g.email),
        autoUpgrade: guestCount > 0 ? false : (ep.autoUpgrade ?? isAutoUpgradeDefaultEnabled(c.gymId)) === true,
        slots: liveMapPrefs.preferredSlots.map(String), rows: rowGroups ? liveMapPrefs.preferredRows.map(Number) : [],
      };
    };
    const editCurrent = () => {
      const guestCount = guestPlacesFor(state.qty);
      return {
        qty: state.qty, bookAny: state.bookAny, prioritizeTogether: state.prioritizeTogether,
        guestEmails: state.guestDrafts.slice(0, guestCount).map((g) => g.email),
        autoUpgrade: guestCount > 0 ? false : (state.autoUpgrade ?? isAutoUpgradeDefaultEnabled(c.gymId)) === true,
        slots: [...state.selectedSlots], rows: [...state.selectedRows],
      };
    };
    const mapChanged = () => {
      if (state.selectedSlots.length !== initialSlots.length) return true;
      if (state.selectedSlots.some((id, i) => id !== initialSlots[i])) return true;
      if (state.selectedRows.size !== initialRowsArr.length) return true;
      for (const r of state.selectedRows) if (!initialRowsArr.includes(r)) return true;
      return false;
    };

    // ── Render floor plan with row selection overlay ──────────────────
    const rowYs = [...new Set(layoutSlots.map(s => s.y))].sort((a, b) => a - b);
    // The spot shows its number ("12", not "Bike 12"); the full label stays in the title and aria-label.
    const shortLabels = shortSlotLabels(layoutSlots);
    const slotsByRow = new Map(); // y → slots
    rowYs.forEach(y => { slotsByRow.set(y, layoutSlots.filter(s => s.y === y)); });

    // Hoisted so the read-only map's edit toggle can refresh banners/controls
    let updateSimpleBookControls = null;
    // Auto-Upgrade without saved spots: a visible, tappable way to fix it (never a silently greyed box).
    const upgradeNeedsRowHtml = () => `<div class="app-au-row app-au-needs"><span class="t">${COPY.spotSetup.needsSpots}</span><button type="button" class="app-btn app-btn--secondary app-btn--sm app-au-setup" data-au-setup>${COPY.spotSetup.setUpSpots}</button></div>`;
    let openSetupChild = () => {};
    let updateQuickBookControls = null;
    let updateAutoBookControls = null;

    const autoChosenSlot = () => {
      const preferred = state.selectedSlots.map(String).filter(id => availableSlots.includes(id));
      const rowPreferred = rowYs
        .filter(y => state.selectedRows.has(y))
        .flatMap(y => (slotsByRow.get(y) || []).map(slot => String(slot.id)))
        .filter(id => availableSlots.includes(id) && !preferred.includes(id));
      const ordered = [...preferred, ...rowPreferred];
      if (state.bookAny) ordered.push(...availableSlots.filter(id => !ordered.includes(id)));
      return ordered[0] || null;
    };

    const render = () => {
      floorGrid.innerHTML = '';
      const summaryEl = body.querySelector('#app-slot-summary');

      // Cyan row backdrops (rendered first, so they stay behind)
      state.selectedRows.forEach(y => {
        const rowSlots = displaySlots.filter((slot) => slot.sourceY === y);
        if (rowSlots.length === 0) return;
        const minYinRow = Math.min(...rowSlots.map(s => s.y));
        const maxYinRow = Math.max(...rowSlots.map(s => s.y));
        const minXinRow = Math.min(...rowSlots.map(s => s.x));
        const maxXinRow = Math.max(...rowSlots.map(s => s.x));

        const width = fit.wPct(maxXinRow - minXinRow);
        const height = fit.hPct(maxYinRow - minYinRow);
        const left = fit.xPct(minXinRow) - (spotSize.spotPx / 2 / fit.boxWUsed * 100);
        const top = fit.yPct(minYinRow) - (spotSize.spotPx / 2 / initialMapHeight * 100);

        const backdrop = document.createElement('div');
        backdrop.className = 'app-spot-rowband';
        backdrop.style.cssText = `left:${left}%;top:${top}%;width:${width}%;height:${height}%;`;
        floorGrid.appendChild(backdrop);
      });

      // Slot bubbles
      const chosenSlotId = !preferredSummary && opts.setupFlow && isQuickBookMode ? autoChosenSlot() : null;
      displaySlots.forEach(slot => {
        const slotId = String(slot.id);
        const isAvailable = availableSlots.includes(slotId);
        // A final preferred-map summary conveys the map, not a live plan. Do
        // not imply that these are specific booked seats.
        const priority = preferredSummary ? 0 : state.selectedSlots.indexOf(slotId) + 1;
        const inRow = !preferredSummary && state.selectedRows.has(slot.sourceY);

        const left = fit.xPct(slot.x);
        const top = fit.yPct(slot.y);
        const fullLabel = slot.label || String(slotId);
        const label = shortLabels.get(String(slot.id)) || fullLabel;

        const bubble = document.createElement('div');
        bubble.className = 'app-spot' + (spotSize.spotPx > 32 ? ' app-spot--lg' : '');
        bubble.style.left = `${left}%`;
        bubble.style.top = `${top}%`;
        if (mapEditing) bubble.classList.add('is-editable');
        bubble.title = formatCopyText(COPY.timetable.seatTitle, { label: fullLabel });

        if (opts.setupFlow && isQuickBookMode && priority > 0) {
          // On the final setup step only the actual candidate is marked (is-chosen below); preferred
          // spots are never marked on the map (owner, round 3), so the rest show their live state.
          bubble.classList.add(isAvailable ? 'is-available' : 'is-occupied');
          bubble.textContent = label;
        } else if (priority > 0) {
          // Selected
          bubble.classList.add('is-selected');
          // Preference flows rank picks (1, 2, ...); a plain booking names the spot, matching its footer chip (S16).
          bubble.textContent = isSimpleBookMode ? label : String(priority);
          // Occupied but selected = danger ring
          if (!isAvailable) bubble.classList.add('is-conflict');
        } else if (inRow) {
          // In a selected row
          bubble.classList.add('is-in-row');
          bubble.textContent = label;
        } else if (isAvailable) {
          // Available, not selected
          bubble.classList.add('is-available');
          bubble.textContent = label;
        } else {
          // Occupied, not selected: taken (hatched, not tappable)
          bubble.classList.add('is-occupied');
          bubble.textContent = label;
          bubble.setAttribute('aria-label', formatCopyText(COPY.timetable.seatTaken, { label: fullLabel }));
        }

        if (chosenSlotId === slotId) {
          // 07 item 13: the chosen spot is selected on the map with a small "Auto" tag; no sentence.
          bubble.classList.remove('is-available', 'is-occupied');
          bubble.classList.add('is-chosen');
          bubble.textContent = label;
          const tag = document.createElement('span');
          tag.className = 'app-spot-auto';
          tag.setAttribute('aria-hidden', 'true');
          tag.textContent = COPY.bookingFlow.autoTag;
          bubble.appendChild(tag);
          bubble.setAttribute('aria-label', formatCopyText(COPY.bookingFlow.autoChosenSpot, { label: fullLabel }));
        }

        if (mapEditing) bubble.addEventListener('click', () => {
          const idx = state.selectedSlots.indexOf(slotId);
          if (idx !== -1) {
            // Already selected — deselect
            state.selectedSlots.splice(idx, 1);
          } else {
            // Not selected — try to select. U1-14: only a real booking refuses an
            // occupied spot; quick-book / auto-book are choosing PREFERENCES.
            const rule = spotSelectionRule({ mode, isAvailable });
            if (!rule.allowed) {
              showToast(formatCopyText(COPY.timetable.occupiedUnavailable, { noun: seatNoun(groupName, studioNoun) }), 'warning');
              return;
            }
            if (rule.notice === 'will-target') {
              showToast(COPY.timetable.occupiedNow, 'info');
            }
            // Simple-book: limit selection to qty (credits/max-spots). Quick-book &
            // auto-book are preference setters — the spot map is unlimited; only the
            // "Slots to book" dropdown is policed by credits (via credit warning).
            const qtyLimit = isSimpleBookMode ? state.qty : Infinity;
            if (state.selectedSlots.length < qtyLimit) {
              state.selectedSlots.push(slotId);
            } else if (isSimpleBookMode && qtyLimit === 1) {
              // Single-spot limit: replace existing choice with new spot
              state.selectedSlots = [slotId];
            } else {
              showToast(formatCopyText(COPY.timetable.maxSpots, { count: state.qty, noun: seatNoun(groupName, studioNoun), plural: state.qty !== 1 ? 's' : '' }), 'info');
              return;
            }
          }
          render();
        });

        floorGrid.appendChild(bubble);
      });


      floorContainer.querySelector('.app-preferred-summary-overlay')?.remove();
      if (preferredSummary) {
        const overlay = document.createElement('div');
        overlay.className = 'app-preferred-summary-overlay';
        const text = document.createElement('div');
        const noMapOnEdit = !!opts.autoBookEdit && state.selectedSlots.length === 0 && state.selectedRows.size === 0;
        text.textContent = noMapOnEdit
          ? COPY.bookingFlow.noPreferredMap
          : preferredSummaryText(isAutoBookMode ? 'autobook' : 'quickbook', state.qty, appConfig.appName || document.title);
        if (noMapOnEdit) text.id = 'app-no-preferred-map';
        overlay.appendChild(text);
        if (opts.autoBookEdit) {
          // Editing an existing Auto-Book has no header Back to the map editor; this link replaces it.
          overlay.classList.add('has-action');
          const link = document.createElement('button');
          link.type = 'button';
          link.className = 'app-preferred-summary-edit';
          link.id = 'btn-edit-preferred-spots';
          link.textContent = noMapOnEdit ? COPY.bookingFlow.setPreferredSpots : COPY.bookingFlow.editPreferredSpots;
          link.onclick = () => goBackToPreferredEditor();
          overlay.appendChild(link);
        } else {
          overlay.setAttribute('aria-hidden', 'true');
        }
        floorContainer.appendChild(overlay);
      }

      // Row +/- buttons (overlaid on right edge) — only for preference modes, not simple book, and only while editing
      if (rowSelectorVisible({ rowGroups, rowCount: rowYs.length, editing: !isSimpleBookMode && mapEditing })) {
        rowYs.forEach((y, idx) => {
          const isOn = state.selectedRows.has(y);
          const rowSlots = displaySlots.filter((slot) => slot.sourceY === y);
          if (rowSlots.length === 0) return;
          const midY = (Math.min(...rowSlots.map(s => s.y)) + Math.max(...rowSlots.map(s => s.y))) / 2;

          const top = fit.yPct(midY);
          const btn = document.createElement('button');
          btn.style.cssText = `position:absolute;left:95.5%;top:${top}%;transform:translate(-50%,-50%);width:26px;height:26px;padding:0;border-radius:50%;background:${isOn ? 'color-mix(in srgb, var(--info) 30%, transparent)' : 'var(--surface-inset)'};border:1px solid ${isOn ? 'color-mix(in srgb, var(--info) 50%, transparent)' : 'var(--border-strong)'};color:${isOn ? 'var(--info)' : 'var(--text-secondary)'};font-size:16px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all 0.1s;z-index:2;`;
          btn.textContent = isOn ? '−' : '+';
          btn.title = isOn ? formatCopyText(COPY.timetable.removeRow, { row: idx + 1 }) : formatCopyText(COPY.timetable.addRow, { row: idx + 1 });
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (state.selectedRows.has(y)) state.selectedRows.delete(y);
            else state.selectedRows.add(y);
            render();
          });
          floorGrid.appendChild(btn);
        });
      }

      // Update summary
      if (summaryEl && isSimpleBookMode) {
        // Regular choose-a-spot flow: the choice is chips in the pinned footer (S16), never in the body
        // ("Preferred" belongs to the spot-map editor and Auto-Upgrade).
        summaryEl.style.display = 'none';
      } else if (summaryEl) {
        const { labels: spotLabels, unresolved: unresolvedSpots } = resolveSpotLabels(state.selectedSlots, layoutSlots, {
          format: (slot) => formatSpotLabel(c.gymId, slot),
        });
        const rowLabels = Array.from(state.selectedRows).map(y => rowYs.indexOf(y)).filter(idx => idx >= 0).map(idx => String(idx + 1));
        if (spotLabels.length === 0 && rowLabels.length === 0 && unresolvedSpots === 0) {
          summaryEl.innerHTML = `<span style="color:var(--text-tertiary);font-style:italic;">${COPY.spotMapEditor.noneSelected}</span>`;
        } else {
          const fmt = (labels, noun) => {
            const shown = labels.slice(0, 3);
            const rest = labels.length > 3 ? ` <span style="color:var(--text-tertiary);">${formatCopyText(COPY.timetable.moreCount, { count: labels.length - 3 })}</span>` : '';
            return `<span style="color:var(--text-secondary);font-size:12px;">${noun}</span> <span class="u-strong">${shown.map(escapeHtml).join(', ')}</span>${rest}`;
          };
          const parts = [];
          if (spotLabels.length > 0) parts.push(fmt(spotLabels, COPY.timetable.spotLabel));
          if (unresolvedSpots > 0) parts.push(`<span class="u-strong">${unresolvedSpots}</span> <span style="color:var(--text-secondary);font-size:12px;">${COPY.timetable.spotLabel}${spotLabels.length ? ' more' : ''}</span>`);
          if (rowLabels.length > 0) parts.push(fmt(rowLabels, COPY.timetable.rowLabel));
          const sep = ' <span style="color:var(--text-tertiary);margin:0 4px;">›</span> ';
          summaryEl.innerHTML = `<span style="color:var(--text-tertiary);font-size:12px;margin-right:6px;">${COPY.timetable.preferredLabel}</span>${parts.join(sep)}`;
        }
      }

      // Unmapped warning
      if (isAutoBookMode) {
        const layoutSlotIds = new Set(layoutSlots.map(s => String(s.id)));
        const unmappedSlots = availableSlots.filter(id => !layoutSlotIds.has(id));
        const unmappedEl = controls.querySelector('#app-unmapped-warning');
        if (unmappedEl) {
          unmappedEl.style.display = unmappedSlots.length > 0 ? 'block' : 'none';
          if (unmappedSlots.length > 0) {
            unmappedEl.innerHTML = `<strong>${formatCopyText(COPY.timetable.additionalAvailableSpots, { spotNoun: noun })}</strong> ${unmappedSlots.map(escapeHtml).join(', ')}`;
          }
        }
      }

      floorContainer.__mapViewport?.refresh(); // minimap dots follow the picks

      // Update simple book controls to reflect current selection
      if (isSimpleBookMode && typeof updateSimpleBookControls !== 'undefined') {
        updateSimpleBookControls();
      }
    };

    // ── Auto-Book controls ─────────────────────────────────────────────
    if (isAutoBookMode) {
      const layoutSlotIds = new Set(layoutSlots.map(s => String(s.id)));
      const unmappedSlots = availableSlots.filter(id => !layoutSlotIds.has(id));
      const releaseStr = isLive || !classReleaseTime ? '' : classReleaseTime.setZone(zoneFor(c)).toFormat('EEE d MMM, HH:mm');

      updateAutoBookControls = () => {
        const selectedQty = state.qty;
        const autoBookQtyOptions = selectedQty > autoBookCurrentLimit
          ? bookingQuantityOptions(selectedQty)
          : autoBookAttendeeOptions;
        const countOverLimit = selectedQty > autoBookCurrentLimit;
        const creditsNeeded = creditsNeededFor({ places: selectedQty, hasGuest: guestPlacesFor(selectedQty) > 0, guestSource: bookingEntitlement?.guestSource });
        const hasEnoughCredits = availableCredits >= creditsNeeded;
        const creditWarning = hasEnoughCredits ? '' : autoBookCreditWarning(missingCredits(availableCredits, creditsNeeded));

        body.querySelector('#app-ovl-info-banner').hidden = !!(opts.setupFlow || opts.oneOffSpots);
        body.querySelector('#app-ovl-info-banner').innerHTML = mapEditing
          ? `<div class="app-hint app-hint--upgrade">${formatCopyText(COPY.timetable.editingSharedMapHtml, { studio: escapeHtml(studioName), features: 'Quick-Book and Auto-Upgrade too' })}</div>`
          : `<div class="app-hint app-hint--upgrade">${formatCopyText(COPY.timetable.sharedMapForStudioHtml, { studio: escapeHtml(studioName) })}</div>`;

        const toggleEl = body.querySelector('#app-map-hint');
        if (toggleEl && mapEditing && !opts.setupFlow && !opts.oneOffSpots) {
          const hint = toggleEl.querySelector('.ab-map-hint');
          if (!hint) {
            const h = document.createElement('div');
            h.className = 'ab-map-hint';
            h.style.cssText = 'font-size:12px;color:var(--text-secondary);font-style:italic;margin:8px 0 4px;';
            h.textContent = `${formatCopyText(COPY.timetable.mapEditInstructionHtml, { spotNoun: noun })}${rowGroups && rowYs.length > 1 ? ` ${formatCopyText(COPY.timetable.mapEditRowsInstruction, { spotNoun: noun })}` : ''}`;
            toggleEl.appendChild(h);
          }
        }

        controls.innerHTML = `
          <div class="app-booking-controls${isSpotFlowStep ? ' is-spot-flow' : ''}" style="display:flex;flex-direction:column;gap:12px;background:var(--surface-inset);padding:14px;border-radius:12px;border:1px solid var(--border);">
            ${unmappedSlots.length > 0 ? `<div id="app-unmapped-warning" style="font-size:12px;color:var(--warning);background:color-mix(in srgb,var(--warning) 8%,transparent);border:1px solid color-mix(in srgb,var(--warning) 20%,transparent);border-radius:6px;padding:6px 10px;"></div>` : ''}
            ${creditWarning ? `<div class="app-hint app-hint--danger">${creditWarning}</div>` : ''}
            <div style="display:flex;gap:14px;align-items:center;${guestLimitForMode > 0 ? 'flex-wrap:wrap;' : ''}">
              ${showAutoBookAttendeeSelector ? `<div style="${guestLimitForMode > 0 ? 'flex:1 1 100%;min-width:0;' : 'width:110px;'}">
                <label class="u-field-label">${formatCopyText(COPY.timetable.slotsToBook, { spotNoun: noun })}</label>
                <select id="autobook-qty" class="app-select" style="width:100%;padding:6px 8px;font-size:13px;">
                  ${autoBookQtyOptions.map(n => `<option value="${n}" ${state.qty===n?'selected':''}>${placesLabel(n, { selfLimit: selfLimitForMode, guestLimit: guestLimitForMode })}</option>`).join('')}
                </select>
              </div>` : ''}
              <div style="flex:1;padding-top:14px;">
                <label class="app-check-row">
                  <input type="checkbox" class="app-ms-checkbox" id="autobook-fallback-any" ${state.bookAny ? 'checked' : ''}>
                  <span>${formatCopyText(COPY.timetable.bookAnyPreferredFallback, { spotNoun: noun })}</span>
                </label>
                ${showTogetherOption({ qty: selectedQty }) ? `<label style="display:flex;align-items:flex-start;gap:8px;font-size:13px;cursor:pointer;color:var(--text-secondary);user-select:none;margin-top:8px;">
                  <input type="checkbox" class="app-ms-checkbox" id="autobook-prioritize-together" ${state.prioritizeTogether ? 'checked' : ''}>
                  <span>Prioritise spots together over location</span>
                </label>` : ''}
              </div>
            </div>
            ${guestFieldsHtml({ idPrefix: 'autobook', drafts: state.guestDrafts, count: guestPlacesFor(selectedQty) })}
            ${guestPlacesFor(selectedQty) > 0 && bookingEntitlement?.guestEligible === false ? '<small style="display:block;color:var(--text-tertiary);">Guest eligibility will be checked again when Auto-Book runs.</small>' : ''}
            ${countOverLimit ? `<div class="app-card-error" style="font-size:12px;padding:8px 10px;">This Auto-Book requests ${selectedQty} places, but this class currently allows ${autoBookCurrentLimit}. Choose ${autoBookCurrentLimit} or fewer to save.</div>` : ''}
            ${(() => {
              const hasLayout = layoutSlots.length > 0;
              const hasPrefs = state.selectedSlots.length > 0 || state.selectedRows.size > 0;
              if (!hasLayout || !canForGym('autoUpgrade', c.gymId)) return '';
              if (guestPlacesFor(selectedQty) > 0) return `<div class="u-caption">${COPY.timetable.autoUpgradeGuestUnavailable}</div>`;
              if (!hasPrefs && isMobile()) return upgradeNeedsRowHtml();
              if (!hasPrefs) return `
                <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--text-tertiary);user-select:none;cursor:not-allowed;">
                  <input type="checkbox" class="app-ms-checkbox" id="autobook-auto-upgrade" disabled>
                  <span class="app-upgrade-label-text">${trendingUpIcon(12, 'currentColor', 2)} ${COPY.timetable.autoUpgradeConfigurePrompt}</span>
                </label>`;
              return withGroupUpgradeInfo(`<label class="app-check-row">
                  <input type="checkbox" class="app-ms-checkbox" id="autobook-auto-upgrade" ${(state.autoUpgrade ?? isAutoUpgradeDefaultEnabled(c.gymId)) ? 'checked' : ''}>
                  <span class="app-upgrade-label-text">${trendingUpIcon(12, 'currentColor', 2)} ${COPY.timetable.autoUpgradeKeepSearchingLabel}</span>
                </label>`, selectedQty, c.gymId);
            })()}
            <button class="app-btn" id="btn-save-autobook" style="width:100%;background:var(--feat-autoupgrade);color:var(--on-accent-fill);display:flex;align-items:center;justify-content:center;gap:6px;">${sparklesIcon(14, 'currentColor')} ${!opts.oneOffSpots && mapChanged() ? `${COPY.spotMapEditor.saveMapAnd} ` : ''}${COPY.timetable.scheduleAutoBook}</button>
            ${opts.autoBookEdit?.onRemove ? `<button type="button" class="app-btn" id="btn-remove-autobook" style="width:100%;background:transparent;border:1px solid var(--danger);color:var(--danger);">${COPY.timetable.removeAutoBook}</button>` : ''}
            <button type="button" class="app-bk-cancel" data-bk-cancel>${COPY.common.cancel}</button>
            <div class="app-ab-release" style="font-size:12px;text-align:center;color:${isLive ? 'var(--success)' : 'var(--text-tertiary)'};">
              ${isLive ? COPY.timetable.bookingWindowIsOpen : !releaseStr ? COPY.autoBook.releaseUnknown : `${formatCopyText(COPY.timetable.bookingOpens, { date: `<span class="u-text-2">${escapeHtml(releaseStr)}</span>` })}`}
            </div>
          </div>
        `;

        controls.querySelector('[data-au-setup]')?.addEventListener('click', () => openSetupChild());
        controls.querySelector('[data-bk-cancel]')?.addEventListener('click', () => closeModal());
        const qtySelector = controls.querySelector('#autobook-qty');
        if (qtySelector) qtySelector.onchange = () => {
          Object.assign(state, applyCountChange(state, parseInt(qtySelector.value) || 1));
          state.guestDrafts = seedGuestDrafts(state.guestDrafts, guestPlacesFor(state.qty));
          if (state.qty <= 1) Object.assign(state, applyTogetherChange(state, false));
          if (preferredSummary) render(); // the summary sentence follows the count live
          updateAutoBookControls();
        };
        controls.querySelector('#autobook-fallback-any').onchange = (event) => {
          Object.assign(state, applyFallbackChange(state, event.target.checked));
          updateAutoBookControls();
        };
        controls.querySelector('#autobook-prioritize-together')?.addEventListener('change', (event) => {
          Object.assign(state, applyTogetherChange(state, event.target.checked));
          updateAutoBookControls();
        });
        controls.querySelector('#autobook-auto-upgrade')?.addEventListener('change', (event) => {
          state.autoUpgrade = event.target.checked;
        });
        wireGuestFields(controls, { state, count: guestPlacesFor(selectedQty), cta: controls.querySelector('#btn-save-autobook') })();

        const removeBtn = controls.querySelector('#btn-remove-autobook');
        if (removeBtn) removeBtn.onclick = asyncHandler(() => twoTapConfirm(removeBtn, COPY.timetable.confirmRemoveAutoBook, () => opts.autoBookEdit.onRemove({ close: closeModal })));
        // Editing an existing Auto-Book: the CTA is a filled primary only while something differs from the
        // seeded entry (count, options, guest, map draft); otherwise it is a plain "Exit without changes".
        const saveCta = controls.querySelector('#btn-save-autobook');
        const refreshEditCta = () => {
          if (!opts.autoBookEdit) return;
          const dirty = autoBookEditDirty(editBaseline(), editCurrent());
          saveCta.dataset.dirty = dirty ? '1' : '0';
          if (dirty) {
            saveCta.style.cssText = 'width:100%;background:var(--feat-autoupgrade);color:var(--on-accent-fill);display:flex;align-items:center;justify-content:center;gap:6px;';
            saveCta.innerHTML = `${sparklesIcon(14, 'currentColor')} ${COPY.timetable.saveChanges}`;
            saveCta.classList.remove('is-secondary');
          } else {
            saveCta.style.cssText = 'width:100%;background:transparent;border:1px solid var(--border-strong);color:var(--text);display:flex;align-items:center;justify-content:center;gap:6px;';
            saveCta.textContent = COPY.timetable.exitWithoutChanges;
            saveCta.classList.add('is-secondary');
            saveCta.disabled = false;
          }
        };
        refreshEditCta();
        controls.__refreshEditCta = refreshEditCta;
        if (!controls.dataset.editCtaWired) {
          controls.dataset.editCtaWired = '1';
          controls.addEventListener('input', () => controls.__refreshEditCta?.());
          controls.addEventListener('change', () => controls.__refreshEditCta?.());
        }
        saveCta.onclick = asyncHandler(() => {
          if (opts.autoBookEdit && saveCta.dataset.dirty === '0') { closeModal(); return cancelResult(); } // nothing changed
          const qty = parseInt(controls.querySelector('#autobook-qty')?.value || state.qty) || 1;
          const { bookAny: fallbackAny, prioritizeTogether } = normalizeGroupOptions({
            qty,
            bookAny: controls.querySelector('#autobook-fallback-any').checked,
            prioritizeTogether: controls.querySelector('#autobook-prioritize-together')?.checked ?? false,
          });
          const guestCount = guestPlacesFor(qty);
          // Groups are upgraded together; only a guest in the booking keeps Auto-Upgrade off.
          const autoUpgrade = guestCount > 0 ? false : (controls.querySelector('#autobook-auto-upgrade')?.checked ?? false);
          state.autoUpgrade = autoUpgrade;
          if (!validateGuestDrafts(state.guestDrafts, guestCount).ok) return failResult('guest details');
          const preferredSlots = [...state.selectedSlots];
          const preferredRows = [...state.selectedRows];
          const guests = buildGuests(state.guestDrafts, guestCount, state.seededGuests);
          if (qty > autoBookCurrentLimit) {
            showToast(`Choose ${autoBookCurrentLimit} or fewer places for this class.`, 'warning');
            return failResult('too many places');
          }
          const preferredCapacity = new Set([
            ...preferredSlots,
            ...rowYs.filter((y) => state.selectedRows.has(y)).flatMap((y) => (slotsByRow.get(y) || []).map((slot) => String(slot.id))),
          ]).size;
          if (!fallbackAny && preferredCapacity < qty) {
            showToast(`Choose at least ${qty} preferred spots or allow an available fallback.`, 'warning');
            return failResult('not enough preferred spots');
          }
          if (opts.autoBookEdit?.onSubmit) {
            return opts.autoBookEdit.onSubmit({ slots: preferredSlots, rows: preferredRows, qty, bookAny: fallbackAny, prioritizeTogether, autoUpgrade, guests, close: closeModal });
          }
          return saveAutoBookPreferences(c, preferredSlots, preferredRows, qty, fallbackAny, closeModal, isLive, autoUpgrade, !opts.oneOffSpots, prioritizeTogether, guests);
        });

      };

      updateAutoBookControls();
    } else if (isSimpleBookMode) {
      // ── Simple Book controls (just pick slots, no preferences) ────────────────────

      // Mobile: set up preferred spots as a Back-arrow child; the live selection on this page survives.
      const openSimpleSetup = () => openStudioFloorPlanEditor(c.studioId, studioName, (slots = [], rows = []) => {
        hasExistingPrefs = slots.length > 0 || rows.length > 0;     // from the saved payload, not a racing refetch
        cache.studioPreferences = { ...(cache.studioPreferences || {}), [`${c.gymId}:${c.studioId}`]: { preferredSlots: slots, preferredRows: rows } };
        updateSimpleBookControls();
      }, { gymId: c.gymId });

      // S16 (R1, DESIGN.proposed 3.7 "Booking page footer"): the chosen spots as removable chips with the
      // credits at the right, the Auto-Upgrade row, ONE primary that names the pick, then PR #33's text Cancel.
      // Each banner state lives on the primary (07 items 2 and 9): "Not enough credits" here, Offline and
      // Reconnect from booking-chrome.js.
      const primaryLabel = () => {
        const n = state.selectedSlots.length;
        if (n === 1) {
          const slot = layoutSlots.find((ls) => String(ls.id) === String(state.selectedSlots[0]));
          return formatCopyText(COPY.bookingFlow.bookPick, { label: formatSpotLabel(c.gymId, slot || state.selectedSlots[0]) });
        }
        const noun = seatNoun(groupName, studioNoun);
        return n > 1 ? formatCopyText(COPY.bookingFlow.bookCount, { count: n, noun }) : formatCopyText(COPY.bookingFlow.bookNone, { noun });
      };
      updateSimpleBookControls = () => {
        const slotsSelected = state.selectedSlots.length || 0;
        const isDataLoaded = isCreditInventoryLoaded(cache, c.gymId, isMetered(c.gymId));
        const hasEnoughCredits = slotsSelected === 0 || availableCredits >= slotsSelected;
        const short = isDataLoaded && !hasEnoughCredits;
        const noun = seatNoun(groupName, studioNoun);
        const chips = state.selectedSlots.map((id) => {
          const slot = layoutSlots.find((ls) => String(ls.id) === String(id));
          const label = formatSpotLabel(c.gymId, slot || id);
          return `<button type="button" class="app-bk-chip" data-remove-slot="${escapeHtml(String(id))}" aria-label="${escapeHtml(formatCopyText(COPY.bookingFlow.removePick, { label }))}">${escapeHtml(label)}${icon('close', 14)}</button>`;
        }).join('');
        // Unknown balance (not loaded, or a membership / free balance of Infinity) says nothing, never 0 (invariant 6).
        const credits = isDataLoaded && Number.isFinite(availableCredits)
          ? `<span class="app-bk-credits${short ? ' is-short' : ''}">${formatCopyText(availableCredits === 1 ? COPY.bookingFlow.creditLeft : COPY.bookingFlow.creditsLeft, { count: availableCredits })}</span>`
          : '';
        const upgradeRow = (() => {
          if (!layoutSlots.length || !canForGym('autoUpgrade', c.gymId)) return '';
          // tryAutoRegisterUpgrade bails without a preferred map, so the switch is replaced, never shown off.
          if (!hasExistingPrefs) return upgradeNeedsRowHtml();
          return `<label class="app-au-row">
              <span class="app-au-text"><span class="app-au-label">${COPY.bookingFlow.autoUpgradeLabel}</span><span class="app-au-help">${escapeHtml(formatCopyText(COPY.bookingFlow.autoUpgradeHelp, { noun }))}</span></span>
              <span class="app-switch"><input type="checkbox" role="switch" id="simplebook-auto-upgrade" ${isAutoUpgradeDefaultEnabled(c.gymId) ? 'checked' : ''}><span class="app-slider"></span></span>
            </label>`;
        })();

        controls.innerHTML = `
          <div class="app-booking-controls app-bk-foot${isSpotFlowStep ? ' is-spot-flow' : ''}">
            <div class="app-bk-picks">
              <div class="app-bk-chips">${chips || `<span class="app-bk-prompt">${formatCopyText(COPY.timetable.simpleBookPrompt, { noun })}</span>`}</div>
              ${credits}
            </div>
            ${upgradeRow}
            <button class="app-btn app-btn--primary app-btn--lg app-btn--block" id="btn-book-simple" ${!isDataLoaded || short ? 'disabled' : ''}>${short ? COPY.bookingFlow.notEnoughCredits : escapeHtml(primaryLabel())}</button>
            <button type="button" class="app-bk-cancel" data-bk-cancel>${COPY.common.cancel}</button>
          </div>
        `;

        controls.querySelectorAll('[data-remove-slot]').forEach((chip) => chip.addEventListener('click', () => {
          const idx = state.selectedSlots.indexOf(chip.dataset.removeSlot);
          if (idx !== -1) state.selectedSlots.splice(idx, 1);
          render();
        }));
        controls.querySelector('[data-bk-cancel]')?.addEventListener('click', () => closeModal());
        const configLink = controls.querySelector('[data-au-setup]');
        if (configLink) {
          configLink.onclick = (e) => {
            e.preventDefault();
            if (isMobile()) { openSimpleSetup(); return; }
            // Close the booking modal synchronously to avoid transition race conditions
            modal.classList.remove('show');
            modal.style.display = 'none';
            // Open the dedicated studio floor plan editor from settings
            openStudioFloorPlanEditor(c.studioId, studioName, () => {
              // Re-open the simple booking modal when the preferences are saved
              openBookingModal(c, 'book', { overlapChecked: true });
            }, { gymId: c.gymId });
          };
        }

        controls.querySelector('#btn-book-simple').onclick = asyncHandler(async () => {
          if (state.selectedSlots.length === 0) {
            showToast(formatCopyText(COPY.timetable.pleaseSelectSpots, { noun: seatNoun(groupName, studioNoun) }), 'warning');
            return failResult('no spot selected');
          }
          if (state.selectedSlots.length > availableCredits) {
            showToast(formatCopyText(COPY.timetable.simpleBookSelectedCredits, { credits: availableCredits, creditPlural: availableCredits !== 1 ? 's' : '', count: state.selectedSlots.length, noun: seatNoun(groupName, studioNoun), nounPlural: state.selectedSlots.length !== 1 ? 's' : '' }), 'warning');
            return failResult('not enough credits');
          }
          const btn = controls.querySelector('#btn-book-simple');
          if (isWithin12Hours(c.startAt) && btn.dataset.confirmState !== 'confirm') {
            btn.dataset.confirmState = 'confirm';
            btn.textContent = COPY.timetable.confirmSoon;
            btn.style.background = 'var(--warning)';
            setTimeout(() => {
              if (btn.dataset.confirmState === 'confirm') {
                delete btn.dataset.confirmState;
                btn.textContent = primaryLabel();
                btn.style.background = '';
              }
            }, 4000);
            return cancelResult(); // armed the "book soon" confirm
          }
          delete btn.dataset.confirmState;
          btn.disabled = true;
          btn.textContent = COPY.timetable.booking;
          try {
            // One request per spot: api.book() books exactly one, because
            // MarianaTek creates one reservation per call (see base.js). Sequential
            // rather than parallel so a mid-way failure leaves a knowable state —
            // `results` says which spots actually got booked.
            const results = [];
            for (const slotId of state.selectedSlots) {
              const r = await api.book(c.id, [slotId], c.gymId);
              if (!r.ok) {
                if (results.length === 0) throw new Error(r.error || COPY.timetable.bookingDeclined);
                // Partial success: keep what we got and tell the truth about it.
                showToast(formatCopyText(COPY.timetable.bookCountPartial, { booked: results.length, total: state.selectedSlots.length, declined: r.error || COPY.timetable.remainingDeclined }), 'error');
                break;
              }
              results.push(r);
            }
            if (results.length === 0) return failResult(COPY.timetable.bookingDeclined);
            const bookingRes = { ok: true, bookings: results, bookingId: results[0]?.bookingId, slotId: results[0]?.slotId };
            const bookedSlots = state.selectedSlots.slice(0, results.length);
            const bookedLabels = bookedSlots.map(id => {
              const s = layoutSlots.find(ls => String(ls.id) === String(id));
              return formatSpotLabel(c.gymId, s || id);
            });
            api.notifyBookingSuccess({
              source: 'manual', eventId: c.id, gymId: c.gymId || null, className: c.name || groupName, groupName,
              instructorName: instrName, startAt: c.startAt, slots: bookedLabels,
            }).catch(() => {});
            const autoUpgrade = controls.querySelector('#simplebook-auto-upgrade')?.checked ?? false;
            closeModal();
            let upgradeRegistered = false;
            if (bookedSlots.length > 0) {
              const upgradeRes = await tryAutoRegisterUpgrade(c, bookedSlots[0], bookingRes, autoUpgrade, { silent: true });
              upgradeRegistered = Boolean(upgradeRes?.registered);
            }
            if (results.length === state.selectedSlots.length) {
              const upgradeNote = upgradeRegistered ? COPY.timetable.upgradeEnabledNote : '';
              showToast(formatCopyText(COPY.timetable.bookedCount, { count: state.selectedSlots.length, noun: seatNoun(groupName, studioNoun), plural: state.selectedSlots.length > 1 ? 's' : '', note: upgradeNote }), 'success');
            }
            await refreshUserData(true);
            await refreshBookingState();
            return okResult();
          } catch (err) {
            showToast(formatCopyText(COPY.timetable.bookingFailed, { error: err.message }), 'error');
            btn.disabled = false;
            btn.textContent = primaryLabel();
            return failResult(err);
          }
        });
      };

      updateSimpleBookControls();
    } else if (isQuickBookMode) {
      // ── Quick-Book controls (preference setter) ────────────────────────────────────────

      updateQuickBookControls = () => {
        const selectedQty = state.qty;
        const creditsNeeded = selectedQty;
        const hasEnoughCredits = availableCredits >= creditsNeeded;
        const creditWarning = !hasEnoughCredits
          ? `${formatCopyText(COPY.timetable.quickBookCreditShortfall, { count: creditsNeeded - availableCredits, plural: creditsNeeded - availableCredits !== 1 ? 's' : '' })}`
          : '';

        body.querySelector('#app-ovl-info-banner').hidden = !!(opts.setupFlow || opts.oneOffSpots);
        body.querySelector('#app-ovl-info-banner').innerHTML = !mapEditing
          ? `<div class="app-hint app-hint--upgrade">${COPY.timetable.quickBookBannerHtml}</div>`
          : (hasExistingPrefs
            ? `<div class="app-hint app-hint--upgrade">${formatCopyText(COPY.timetable.editingQuickBookMapHtml, { studio: escapeHtml(studioName) })}</div>`
            : `<div style="font-size:12px;color:var(--text-tertiary);background:color-mix(in srgb,var(--feat-autoupgrade) 7%,transparent);border:1px solid color-mix(in srgb,var(--feat-autoupgrade) 15%,transparent);border-radius:8px;padding:10px 12px;line-height:1.5;">${formatCopyText(COPY.timetable.quickBookFirstSetupHtml, { studio: escapeHtml(studioName) })}</div>`);

        const qbToggleEl = body.querySelector('#app-map-hint');
        if (qbToggleEl && mapEditing && !opts.setupFlow && !opts.oneOffSpots && !qbToggleEl.querySelector('.ab-map-hint')) {
          const h = document.createElement('div');
          h.className = 'ab-map-hint';
          h.style.cssText = 'font-size:12px;color:var(--text-secondary);font-style:italic;margin:8px 0 4px;';
          h.textContent = `${formatCopyText(COPY.timetable.mapEditInstructionHtml, { spotNoun: noun })}${rowGroups && rowYs.length > 1 ? ` ${formatCopyText(COPY.timetable.mapEditRowsInstruction, { spotNoun: noun })}` : ''}`;
          qbToggleEl.appendChild(h);
        } else if (qbToggleEl && !mapEditing) {
          const existing = qbToggleEl.querySelector('.ab-map-hint');
          if (existing) existing.remove();
        }

        controls.innerHTML = `
          <div class="app-inset-card">
            ${creditWarning ? `<div class="app-hint app-hint--danger">${creditWarning}</div>` : ''}
            <div style="display:flex;gap:14px;align-items:center;${quickGuestMax > 0 ? 'flex-wrap:wrap;' : ''}">
              ${quickBookOptions.length > 1 ? `<div style="${quickGuestMax > 0 ? 'flex:1 1 100%;min-width:0;' : 'width:110px;'}">
                <label class="u-field-label">${formatCopyText(COPY.timetable.slotsToBook, { spotNoun: noun })}</label>
                <select id="quickbook-qty" class="app-select" style="width:100%;padding:6px 8px;font-size:13px;">
                  ${quickBookOptions.map(n => `<option value="${n}" ${state.qty===n?'selected':''}>${placesLabel(n, { selfLimit: attendeeLimit, guestLimit: quickGuestMax })}</option>`).join('')}
                </select>
              </div>` : ''}
              <div style="flex:1;padding-top:14px;">
                <label class="app-check-row">
                  <input type="checkbox" class="app-ms-checkbox" id="quickbook-fallback-any" ${state.bookAny ? 'checked' : ''}>
                  <span>${formatCopyText(COPY.timetable.bookAnyPreferredFallback, { spotNoun: noun })}</span>
                </label>
                ${showTogetherOption({ qty: selectedQty }) ? `<label style="display:flex;align-items:flex-start;gap:8px;font-size:13px;cursor:pointer;color:var(--text-secondary);user-select:none;margin-top:8px;">
                  <input type="checkbox" class="app-ms-checkbox" id="quickbook-prioritize-together" ${state.prioritizeTogether ? 'checked' : ''}>
                  <span>Prioritise spots together over location</span>
                </label>` : ''}
              </div>
            </div>
            ${guestFieldsHtml({ idPrefix: 'quickbook', drafts: state.guestDrafts, count: guestPlacesFor(selectedQty) })}
            ${(() => {
              const hasLayout = layoutSlots.length > 0;
              const hasPrefs = state.selectedSlots.length > 0 || state.selectedRows.size > 0;
              if (!hasLayout || !canForGym('autoUpgrade', c.gymId)) return '';
              if (guestPlacesFor(selectedQty) > 0) return `<div class="u-caption">${COPY.timetable.autoUpgradeGuestUnavailable}</div>`;
              if (!hasPrefs && isMobile()) return upgradeNeedsRowHtml();
              if (!hasPrefs) return `
                <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--text-tertiary);user-select:none;cursor:not-allowed;">
                  <input type="checkbox" class="app-ms-checkbox" id="quickbook-auto-upgrade" disabled>
                  <span class="app-upgrade-label-text">${trendingUpIcon(12, 'currentColor', 2)} ${COPY.timetable.autoUpgradeConfigurePrompt}</span>
                </label>`;
              return withGroupUpgradeInfo(`<label class="app-check-row">
                  <input type="checkbox" class="app-ms-checkbox" id="quickbook-auto-upgrade" ${isAutoUpgradeDefaultEnabled(c.gymId) ? 'checked' : ''}>
                  <span class="app-upgrade-label-text">${trendingUpIcon(12, 'currentColor', 2)} ${COPY.timetable.autoUpgradeKeepSearchingLabel}</span>
                </label>`, selectedQty, c.gymId);
            })()}
            <button class="app-btn" id="btn-submit-quickbook" style="width:100%;background:var(--accent-fill);color:var(--on-accent-fill);">${!opts.oneOffSpots && mapChanged() ? `${COPY.spotMapEditor.saveMapAnd} ` : ''}${COPY.timetable.quickBook}</button>
            <button type="button" class="app-bk-cancel" data-bk-cancel>${COPY.common.cancel}</button>
          </div>
        `;

        controls.querySelector('[data-au-setup]')?.addEventListener('click', () => openSetupChild());
        controls.querySelector('[data-bk-cancel]')?.addEventListener('click', () => closeModal());
        wireGuestFields(controls, { state, count: guestPlacesFor(selectedQty), cta: controls.querySelector('#btn-submit-quickbook') })();
        controls.querySelector('#btn-submit-quickbook').onclick = asyncHandler(async () => {
          if (state.selectedSlots.length === 0 && state.selectedRows.size === 0) {
            showToast(formatCopyText(COPY.timetable.pleaseSelectSpotOrRow, { noun: seatNoun(groupName, studioNoun) }), 'warning');
            return failResult('no spot selected');
          }
          const btn = controls.querySelector('#btn-submit-quickbook');
          const baseLabel = `${!opts.oneOffSpots && mapChanged() ? `${COPY.spotMapEditor.saveMapAnd} ` : ''}${COPY.timetable.quickBook}`;
          if (isWithin12Hours(c.startAt) && btn.dataset.confirmState !== 'confirm') {
            btn.dataset.confirmState = 'confirm';
            btn.textContent = COPY.timetable.confirmSoon;
            btn.style.background = 'var(--warning)';
            setTimeout(() => {
              if (btn.dataset.confirmState === 'confirm') {
                delete btn.dataset.confirmState;
                btn.textContent = baseLabel;
                btn.style.background = '';
              }
            }, 4000);
            return cancelResult(); // armed the "book soon" confirm
          }
          delete btn.dataset.confirmState;
          btn.disabled = true;
          btn.textContent = COPY.timetable.booking;
          try {
            const qty = parseInt(controls.querySelector('#quickbook-qty')?.value || state.qty) || 1;
            const guestCount = guestPlacesFor(qty);
            const { bookAny: fallbackAny, prioritizeTogether } = normalizeGroupOptions({
              qty,
              bookAny: controls.querySelector('#quickbook-fallback-any').checked,
              prioritizeTogether: controls.querySelector('#quickbook-prioritize-together')?.checked ?? false,
            });
            const autoUpgrade = guestCount > 0 ? false : (controls.querySelector('#quickbook-auto-upgrade')?.checked ?? false);
            if (!validateGuestDrafts(state.guestDrafts, guestCount).ok) return failResult('guest details');
            const slots = [...state.selectedSlots];
            const rows = [...state.selectedRows];
            const requestedPlaces = qty - guestCount;
            const preferredCapacity = new Set([
              ...slots,
              ...rowYs.filter((y) => state.selectedRows.has(y)).flatMap((y) => (slotsByRow.get(y) || []).map((slot) => String(slot.id))),
            ]).size;
            if (!fallbackAny && preferredCapacity < requestedPlaces) {
              showToast(`Choose at least ${requestedPlaces} preferred spots or allow an available fallback.`, 'warning');
              return failResult('not enough preferred spots');
            }
            const booked = await quickBookClass(c.id, {
              preferredSlots: slots,
              preferredRows: rows,
              // The selected count remains a total in the UI. A named guest
              // is booked through its provider path after one primary place.
              requiredCount: qty - guestCount,
              bookAny: fallbackAny,
              prioritizeTogether,
              autoUpgrade,
              guests: buildGuests(state.guestDrafts, guestCount, [])
            }, null, c.gymId);
            // `quickBookClass` owns the provider sequence and reports false if
            // no primary booking succeeded. Never publish a draft after that.
            if (!booked || booked.ok === false) return failResult(booked?.error);
            if (mapChanged() && c.studioId && !opts.oneOffSpots) {
              try {
                await api.updateStudioPreferences(c.studioId, { preferredSlots: slots, preferredRows: rows }, c.gymId);
                cache.studioPreferences = { ...(cache.studioPreferences || {}), [`${c.gymId}:${c.studioId}`]: { preferredSlots: slots, preferredRows: rows } };
              } catch (mapError) {
                showToast(formatCopyText("Your class is booked, but your preferred {spotNoun}s didn't save. Edit them in your bookings.", { spotNoun: noun }), 'warning');
              }
            }
            closeModal();
            return okResult();
          } catch (err) {
            showToast(formatCopyText(COPY.timetable.quickBookError, { error: err.message }), 'error');
            return failResult(err);
          } finally {
            btn.disabled = false;
            btn.textContent = baseLabel;
          }
        });

        controls.querySelector('#quickbook-fallback-any').onchange = (event) => {
          Object.assign(state, applyFallbackChange(state, event.target.checked));
          updateQuickBookControls();
        };
        controls.querySelector('#quickbook-prioritize-together')?.addEventListener('change', (event) => {
          Object.assign(state, applyTogetherChange(state, event.target.checked));
          updateQuickBookControls();
        });
        const quickbookQtySelector = controls.querySelector('#quickbook-qty');
        if (quickbookQtySelector) quickbookQtySelector.onchange = () => {
          state.qty = parseInt(quickbookQtySelector.value) || 1;
          if (state.qty <= 1) Object.assign(state, applyTogetherChange(state, false));
          state.guestDrafts = seedGuestDrafts(state.guestDrafts, guestPlacesFor(state.qty));
          if (preferredSummary) render(); // the summary sentence follows the count live
          updateQuickBookControls();
        };
      };

      updateQuickBookControls();
    }

    // Step A as a Back-arrow child of this page; on save the selection becomes the saved map and the
    // controls re-render with Auto-Upgrade enabled (qty / fallback live in `state`, so they are untouched).
    openSetupChild = () => openStudioFloorPlanEditor(c.studioId, studioName, (slots = [], rows = []) => {
      // The fallback box is only read from the DOM at submit time; capture it before the controls re-render.
      const fb = controls.querySelector('#autobook-fallback-any, #quickbook-fallback-any');
      if (fb) state.bookAny = fb.checked;
      state.selectedSlots.length = 0;
      slots.forEach(s => state.selectedSlots.push(String(s)));
      state.selectedRows = new Set(rowGroups ? rows.map(Number) : []);
      initialSlots.length = 0; initialSlots.push(...state.selectedSlots);
      initialRowsArr.length = 0; initialRowsArr.push(...state.selectedRows);
      hasExistingPrefs = state.selectedSlots.length > 0 || state.selectedRows.size > 0;
      cache.studioPreferences = { ...(cache.studioPreferences || {}), [`${c.gymId}:${c.studioId}`]: { preferredSlots: slots, preferredRows: rows } };
      mapEditing = isAutoBookMode ? true : !hasExistingPrefs;
      render();
      if (typeof updateQuickBookControls === 'function') updateQuickBookControls();
      if (typeof updateAutoBookControls === 'function') updateAutoBookControls();
    }, { gymId: c.gymId });

    render();
  } catch (err) {
    console.error('[Timetable] Modal load floor map failed:', err);
    body.innerHTML = `<div class="app-card-error" style="color: var(--danger); padding: 20px 0; text-align: center;">${formatCopyText(COPY.timetable.errorLoadingLayout, { error: escapeHtml(err.message) })}</div>`;
  }
}

// Auto-register upgrade monitor after a successful booking if the setting is on
async function tryAutoRegisterUpgrade(event, bookedSlotId, bookingRes, enableOverride, { silent = false, prioritizeTogether = false } = {}) {
  const shouldRegister = enableOverride !== undefined ? enableOverride : isAutoUpgradeDefaultEnabled(event?.gymId);
  debugConsole('[AutoUpgrade] tryAutoRegisterUpgrade called', { shouldRegister, bookedSlotId, eventId: event?.id });
  if (!shouldRegister) {
    debugConsole('[AutoUpgrade] Skipping — auto-upgrade is disabled. userSettings:', JSON.stringify(userSettings));
    return { registered: false };
  }
  if (event?.gymId && gymSetting(event.gymId, 'autoUpgradeEnabled') === false) {
    try {
      await api.updateSettings({ autoUpgradeEnabled: true }, event.gymId);
      if (cache.gymSettings?.[event.gymId]) cache.gymSettings[event.gymId].autoUpgradeEnabled = true;
    } catch (e) {
      console.warn('[AutoUpgrade] Failed to enable autoUpgradeEnabled on explicit upgrade:', e.message);
    }
  }
  try {
    const studioId = event.studioId;
    debugConsole('[AutoUpgrade] Studio ID:', studioId, '| event.studio:', event.studio);

    // Same resolution Quick-Book used, so the two cannot disagree.
    const { prefs, hasPrefs } = await resolveStudioPrefs(event);
    debugConsole('[AutoUpgrade] Resolved prefs:', prefs, 'hasPrefs:', hasPrefs);
    if (!hasPrefs) {
      const studioName = event.studioName || gymScopedGet(studioMap, studioId, event.gymId) || COPY.spotSelection.thisStudio;
      debugConsole('[AutoUpgrade] No preferred spot map for studio:', studioName, '| prefs:', prefs);
      if (!silent) {
        showToast(formatCopyText(COPY.timetable.autoUpgradeMapRequired, { studio: studioName }), 'warning');
      }
      return { registered: false, reason: 'no_prefs' };
    }

    // Resolve booking IDs and slot IDs from response
    const registerPromises = [];
    
    // A NormalizedBookingResult carries { bookingId, slotId } directly, for every
    // provider. This used to unpack CodexFit's `{ bookings: { id: slot } }` map
    // and fall back through two more raw shapes — none of which MarianaTek emits.
    const booked = [];
    if (Array.isArray(bookingRes?.bookings) && bookingRes.bookings.filter(b => b?.bookingId != null).length > 1) {
      // Several of your own spots: ONE group monitor, moved together.
      for (const b of bookingRes.bookings) {
        if (b?.bookingId != null) booked.push({ bookingId: b.bookingId, slotId: b.slotId ?? bookedSlotId });
      }
    } else if (bookingRes?.bookingId != null) {
      booked.push({ bookingId: bookingRes.bookingId, slotId: bookingRes.slotId ?? bookedSlotId });
    } else if (Array.isArray(bookingRes?.bookings)) {
      // Multi-slot: one result per booked spot.
      for (const b of bookingRes.bookings) {
        if (b?.bookingId != null) booked.push({ bookingId: b.bookingId, slotId: b.slotId ?? bookedSlotId });
      }
    }
    const monitorBody = (b, members) => ({
        eventId: event.id,
        // See the addAutoBooking note: without this the monitor is stored
        // against the account's active gym, not this class's own.
        gymId: event.gymId || null,
        studioId: studioId || null,
        bookingId: Number(b.bookingId),
        currentSlotId: b.slotId,
        className: event.name || event.name || 'Class',
        instructorName: event.instructors?.[0]?.name || (event.instructors?.[0]?.name) || '',
        studioName: event.studioName || event.studioName || '',
        locationName: event.locationName || event.locationName || '',
        startAt: event.startAt || event.startAt,
        preferences: {
          keepOriginalOnCutoff: keepOriginalForAutoCreate(gymSetting(event.gymId, 'autoUpgradeKeepOriginalByDefault')),
          ...(prioritizeTogether ? { prioritizeTogether: true } : {}),
        },
        ...(members ? { members: members.map(m => ({ bookingId: Number(m.bookingId), slotId: m.slotId })) } : {}),
    });
    if (booked.length > 1) {
      registerPromises.push(api.addAutoUpgrade(monitorBody(booked[0], booked)));
    } else {
      for (const b of booked) registerPromises.push(api.addAutoUpgrade(monitorBody(b, null)));
    }

    if (registerPromises.length === 0) {
      console.warn('[AutoUpgrade] Could not resolve any booking IDs — giving up. Response:', bookingRes);
      return { registered: false, reason: 'no_booking_id' };
    }

    await Promise.all(registerPromises);
    if (!silent) {
      showToast(formatCopyText(COPY.timetable.monitorStartedCount, { count: registerPromises.length }), 'info');
    }
    debugConsole('[AutoUpgrade] Monitors registered successfully.');
    return { registered: true, count: registerPromises.length };
  } catch (err) {
    console.warn('[AutoUpgrade] Failed to auto-register:', err.message, err);
    return { registered: false, error: err };
  }
}

// Perform direct booking of spot ID
async function bookSeatDirect(eventId, slotId, callback, event, slot = null) {
  try {
    showToast(formatCopyText(COPY.timetable.bookingSpot, { slot: formatSpotLabel(event?.gymId, slot || slotId) }), 'info');
    const bookingRes = await api.book(eventId, slotId == null ? [] : [slotId], event?.gymId);
    if (!bookingRes.ok) throw new Error(bookingRes.error || COPY.timetable.bookingDeclined);
    callback();
    let upgradeRes = null;
    if (event) upgradeRes = await tryAutoRegisterUpgrade(event, slotId, bookingRes, undefined, { silent: true });
    const upgradeNote = upgradeRes?.registered ? COPY.timetable.upgradeEnabledNote : '';
    haptic('success');
    showToast(formatCopyText(COPY.timetable.spotBooked, { note: upgradeNote }), 'success');
    await refreshUserData(true);
    prefetchTimetableData(true);
    return okResult();
  } catch (err) {
    haptic('error');
    showToast(formatCopyText(COPY.timetable.bookingFailed, { error: err.message }), 'error');
    return failResult(err);
  }
}

function isWithin12Hours(startAt) {
  if (!startAt) return false;
  const diff = new Date(startAt) - new Date();
  return diff > 0 && diff <= 12 * 60 * 60 * 1000;
}

// Cancel Booking direct — requires a second click to confirm, unless within
// the 60s grace period (data-grace-deadline attribute present), in which case
// the cancel fires immediately without confirmation.
/**
 * `gymId` is REQUIRED, not optional.
 *
 * This was the only write in this module that didn't carry it, so a cancel from
 * a merged timetable row went to whichever gym the server resolves by default
 * — a JAB booking id looked up against Psycle, which answers "Cancelling
 * failed". The same action from My Bookings worked, because that module has
 * always passed the row's gym. Per-row actions carry their own gym; the active
 * gym is never a substitute for one.
 */
async function cancelBookingDirect(bookingId, isPenalty, btn, gymId) {
  const performCancel = async () => {
    btn.disabled = true;
    btn.textContent = COPY.timetable.cancelling;
    try {
      showToast(COPY.timetable.cancelBooking, 'info');
      await api.cancel(bookingId, gymId);
      haptic('warning');
      showToast(COPY.timetable.cancelled, 'success');

      // Remove any active upgrade monitor for this booking
      const activeUpgrade = cache.upgrades?.find(u =>
        String(u.booking_id) === String(bookingId) &&
        ['active', 'paused_no_credits'].includes(u.status)
      );
      if (activeUpgrade) {
        try {
          await api.deleteAutoUpgrade(activeUpgrade.id, gymId);
        } catch (e) {
          console.warn('[Cancel] Could not remove upgrade monitor:', e.message);
        }
      }

      await refreshUserData(true);
      await refreshBookingState();
      return okResult();
    } catch (err) {
      haptic('error');
      showToast(formatCopyText(COPY.timetable.cancelFailed, { error: err.message }), 'error');
      btn.disabled = false;
      btn.textContent = COPY.bookings.cancel;
      btn.style.background = '';
      btn.style.borderColor = '';
      btn.style.color = '';
      return failResult(err);
    }
  };

  // 60s grace period: cancel immediately, no confirmation
  if (btn.hasAttribute('data-grace-deadline')) {
    btn.removeAttribute('data-grace-deadline');
    return performCancel();
  }

  if (btn.dataset.confirmState !== 'confirm') {
    haptic('medium');
    btn.dataset.confirmState = 'confirm';
    btn.textContent = isPenalty ? COPY.timetable.confirmPenaltyCancel : COPY.timetable.confirmCancel;
    // The provider's own answer on what this cancel costs (or an honest "unknown").
    loadCancelInfo(api, bookingId, gymId).then((info) => showToast(info.text, info.kind === 'free' ? 'info' : 'warning'));
    btn.style.background = 'var(--danger)';
    btn.style.borderColor = 'var(--danger)';
    btn.style.color = 'var(--on-accent-fill)';

    // Auto-reset confirmation state after 4 seconds
    setTimeout(() => {
      if (btn.dataset.confirmState === 'confirm') {
        btn.removeAttribute('data-confirm-state');
        btn.textContent = COPY.bookings.cancel;
        btn.style.background = '';
        btn.style.borderColor = '';
        btn.style.color = '';
      }
    }, 4000);
    return cancelResult(); // armed the confirm; the cancel itself has not run
  }

  btn.removeAttribute('data-confirm-state');
  return performCancel();
}

// Save scheduled auto-booking record to database
async function saveAutoBookPreferences(c, slots, rows, qty, bookAny, callback, skipImmediate = false, autoUpgrade = false, persistStudioMap = true, prioritizeTogether = false, guests = []) {
  const gymMatch = (x) => !c.gymId || x.gymId === c.gymId;
  // The EVENT's own instructor wins over a metadata lookup: the caller already
  // has the name and photo, and for MarianaTek the by-id lookup misses often
  // enough that real names were being dropped. Empty (not a literal
  // "Instructor" placeholder) when a class genuinely has no instructor — that
  // string was being written straight into auto_bookings.instructor_name and
  // rendering as a real name forever.
  const eventInstructor = c.instructors?.[0] || null;
  const instructor = eventInstructor
    || metadata.instructors.find(i => sameId(i.id, c.instructors?.[0]?.id) && gymMatch(i))
    || { name: '' };
  // Persisted because a queue row is read back long after the timetable
  // metadata that could resolve a photo by name has moved on (MarianaTek's
  // instructor list only covers the upcoming-class window).
  const instructorImageUrl = eventInstructor?.thumbUrl || eventInstructor?.imageUrl
    || metadata.instructors.find(i => sameId(i.id, eventInstructor?.id) && gymMatch(i))?.thumbUrl
    || null;
  const studio = metadata.studios.find(s => sameId(s.id, c.studioId) && gymMatch(s)) || { name: 'Studio' };
  const classType = metadata.eventTypes.find(t => sameId(t.id, c.classTypeId) && gymMatch(t)) || { name: 'Class' };
  const studioLocationId = studio.locationId || selectedLocations[0] || c.locationId;
  const location = metadata.locations.find(l => String(l.id) === String(studioLocationId) && gymMatch(l)) || { name: 'Location' };

  // Strip event type prefix from class name (e.g., "RIDE: Signature 45" → "Signature 45")
  const groupName = c.discipline || classType?.group || classType.name || 'Class';
  // U1-19b: this used its own "TYPE: " prefix test, which never matched JAB's
  // "TRAIN - Lower (Focus)" (so the toast and the queued row's class_name kept
  // the prefix). Use the one shared rule.
  const fullClassName = c.name || classType.name;
  const strippedClassName = cleanClassName(fullClassName, groupName) || fullClassName;

  try {
    showToast(COPY.timetable.scheduling, 'info');

    // Keep a map change as a wizard draft until the queue save succeeds. The
    // server commits this with the queue and participants in one transaction.
    const studioPreferenceDraft = persistStudioMap && c.studioId
      ? { gymId: c.gymId || null, studioId: c.studioId, preferences: { preferredSlots: slots, preferredRows: rows } }
      : null;

    const availForAB = getAvailableCreditsForEvent(c);
    const creditShortfall = Number.isFinite(availForAB) ? Math.max(0, qty - availForAB) : 0;

    const autoBookBody = {
      eventId: c.id,
      durationMin: c.durationMin || null,
      // Without this the server falls back to db.resolveActiveGymId(userId) —
      // the ACCOUNT's globally active gym, not this class's own — so
      // auto-booking a JAB class while Psycle is active silently queued it
      // against Psycle: wrong gym rail, wrong (Psycle) credit balance checked.
      gymId: c.gymId || null,
      studioId: c.studioId || null,
      className: strippedClassName,
      groupName,
      instructorName: instructor.full_name || instructor.name || '',
      instructorImageUrl,
      studioName: studio.name,
      locationName: location.name,
      startAt: c.startAt,
      // The gym's own release instant, when it publishes one (WP-D8). A
      // per-class gym has no weekday rule for the scheduler to recompute this
      // from later, so if it isn't captured here it is gone.
      releaseAt: c.releaseAt || null,
      skipImmediate,
      creditShortfall,
      preferences: {
        preferredSlots: slots,
        preferredRows: rows,
        requiredCount: qty,
        bookAny,
        prioritizeTogether: qty > 1 && prioritizeTogether,
        autoUpgrade,
        guests
      },
      studioPreferenceDraft
    };

    // U1-6: the server refuses an overlapping auto-book (409 OVERLAP_CONFIRM_REQUIRED,
    // nothing inserted) until the member has seen what it clashes with. Show it as
    // a confirmation; only "Auto-book anyway" resubmits with confirmOverlap. Backing
    // out leaves the config modal open and nothing queued. (An exact duplicate is a
    // different, unconfirmable 409 and falls through to the error toast below.)
    let queued;
    try {
      queued = await api.addAutoBooking(autoBookBody);
    } catch (err) {
      if (err.code !== 'OVERLAP_CONFIRM_REQUIRED') throw err;
      const confirmed = await confirmOverlap({
        subject: {
          gymId: c.gymId || null,
          startAt: c.startAt,
          className: strippedClassName,
          groupName,
          instructorName: instructor.full_name || instructor.name || '',
          instructorImageUrl,
          studioName: studio.name,
          locationName: location.name,
        },
        warnings: err.warnings,
      });
      if (!confirmed) return cancelResult(); // member backed out of the overlap confirm
      queued = await api.addAutoBooking({ ...autoBookBody, confirmOverlap: true });
    }

    if (studioPreferenceDraft) {
      cache.studioPreferences = { ...(cache.studioPreferences || {}), [`${c.gymId}:${c.studioId}`]: studioPreferenceDraft.preferences };
    }
    autoBookOutcomeToasts({
      className: strippedClassName, warnings: queued?.warnings, shortfall: creditShortfall, guestWarning: queued?.guestEligibilityWarning,
    }).forEach((t) => showToast(t.text, t.type));
    callback();
    renderTimetableGrid();
    return okResult();
  } catch (err) {
    const failure = autoBookFailureToast(err);
    showToast(failure.text, failure.type);
    return failResult(err);
  }
}

// ─── Debug Mode ──────────────────────────────────────────────────


export async function openDebugModal(event) {
  const modal = document.getElementById('app-debug-modal');
  const body = document.getElementById('app-debug-modal-body');
  const title = document.getElementById('app-debug-modal-title');
  if (!modal || !body || !title) return;

  // Debug modal: deliberately the RAW provider name (it exists to show what the API sent).
  title.textContent = `Debug: ${event.name || 'Class'} — ${event.startAt || ''}`;
  body.innerHTML = `
    ${renderPanelSkeleton('Loading debug data...', 5)}
  `;

  openNavPage(modal, { id: 'debug-class', closeFooter: true });

  const closeBtn = document.getElementById('app-debug-modal-close');
  const overlay = modal.querySelector('.app-ovl-scrim');

  const closeModal = () => {
    modal.classList.remove('show');
    setTimeout(() => modal.style.display = 'none', 300);
  };

  // Clean up previous listeners by cloning
  const newCloseBtn = closeBtn.cloneNode(true);
  closeBtn.parentNode.replaceChild(newCloseBtn, closeBtn);
  newCloseBtn.onclick = closeModal;
  overlay.onclick = closeModal;

  try {
    // Fetch full event data from proxy
    const res = await api.getEventDetails(event.id, event.gymId);
    const eventData = res.data || res;
    const relations = res.relations || eventData.relations || {};

    // Fetch slot availability for the Slots tab
    const studio = metadata.studios.find(s => sameId(s.id, event.studioId) && (!event.gymId || s.gymId === event.gymId));
    const layoutSlots = studio?.layout?.slots || [];
    // Note: /events/{id}/slots endpoint not available; use layout data from studio
    let availableSlots = [];

    // Find matching booking and waitlist for this event
    const matchingBooking = userBookings().find(b => matchesEvent(b, event)) || null;
    const matchingWaitlist = userWaitlists().find(w => matchesEvent(w, event)) || null;

    // Compute key values
    const classRelease = getClassReleaseTime(event);
    const isLive = isReleaseOpen(event);
    const bookingCutoff = event.booking_cutoff || 'N/A';
    const extendedCutoff = event.extended_cutoff || 'N/A';

    // Build tab navigation
    const tabs = [
      { id: 'event-data', label: 'Event Data' },
      { id: 'relations', label: 'Relations' },
    ];
    if (matchingBooking) tabs.push({ id: 'booking-data', label: 'Booking Data' });
    if (matchingWaitlist) tabs.push({ id: 'waitlist-data', label: 'Waitlist Data' });
    tabs.push({ id: 'slots', label: 'Slots' });

    let activeTab = tabs[0]?.id || 'event-data';

    function renderDebugTab(tabId) {
      activeTab = tabId;

      // Update tab buttons
      tabBar.querySelectorAll('.app-debug-tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tab === tabId);
        const isActive = btn.dataset.tab === tabId;
        btn.style.background = isActive ? 'color-mix(in srgb, var(--feat-autoupgrade) 20%, transparent)' : 'transparent';
        btn.style.borderColor = isActive ? 'color-mix(in srgb, var(--feat-autoupgrade) 40%, transparent)' : 'var(--border)';
        btn.style.color = isActive ? 'var(--feat-autoupgrade)' : 'var(--text-secondary)';
      });

      // Slots tab: show layout vs availability breakdown
      if (tabId === 'slots') {
        const totalLayout = layoutSlots.length;
        const totalAvail = availableSlots.length;
        const occupied = totalLayout - availableSlots.filter(id => layoutSlots.some(s => Number(s.id) === id)).length;
        const unmapped = availableSlots.filter(id => !layoutSlots.some(s => Number(s.id) === id));
        const rows = [...new Set(layoutSlots.map(s => s.y))].sort((a,b)=>a-b);

        let rowsHtml = rows.map((y, idx) => {
          const rowSlots = layoutSlots.filter(s => s.y === y);
          const rowAvail = rowSlots.filter(s => availableSlots.includes(Number(s.id)));
          return `<tr style="font-size:12px;"><td style="padding:3px 8px;color:var(--text-secondary);">Row ${idx+1}</td><td style="padding:3px 8px;color:var(--text);">${rowSlots.length} spots</td><td style="padding:3px 8px;color:var(--success);">${rowAvail.length} available</td><td style="padding:3px 8px;color:var(--danger);">${rowSlots.length - rowAvail.length} occupied</td></tr>`;
        }).join('');

        contentArea.innerHTML = `
          <div style="background:color-mix(in srgb, var(--feat-autoupgrade) 8%, transparent);border:1px solid color-mix(in srgb, var(--feat-autoupgrade) 20%, transparent);border-radius:10px;padding:14px;margin-bottom:12px;">
            <h5 style="color:var(--feat-autoupgrade);margin:0 0 10px 0;font-size:13px;font-weight:700;">Spot Availability</h5>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px 0;font-size:12px;">
              <span class="u-text-2">Layout spots:</span><span class="u-strong">${totalLayout}</span><span></span>
              <span class="u-text-2">Available:</span><span style="color:var(--success);font-weight:600;">${totalAvail}</span><span></span>
              <span class="u-text-2">Occupied:</span><span style="color:var(--danger);font-weight:600;">${occupied}</span><span></span>
              <span class="u-text-2">Capacity:</span><span class="u-strong">${escapeHtml(event.capacity ?? 'N/A')}</span><span></span>
              <span class="u-text-2">Occupancy:</span><span class="u-strong">${(event.capacity != null && event.availableCount != null ? event.capacity - event.availableCount : undefined) ?? 'N/A'}</span><span></span>
            </div>
          </div>
          ${unmapped.length > 0 ? `<div style="font-size:12px;color:var(--warning);background:color-mix(in srgb, var(--warning) 8%, transparent);border:1px solid color-mix(in srgb, var(--warning) 20%, transparent);border-radius:6px;padding:8px 12px;margin-bottom:12px;">⚠ ${unmapped.length} available slot${unmapped.length>1?'s are':' is'} not on the layout map — IDs: ${escapeHtml(unmapped.join(', '))}</div>` : ''}
          ${rows.length > 0 ? `<table style="width:100%;border-collapse:collapse;"><thead><tr style="font-size:12px;color:var(--text-tertiary);"><th class="u-cell">Row</th><th class="u-cell">Total</th><th class="u-cell">Available</th><th class="u-cell">Occupied</th></tr></thead><tbody>${rowsHtml}</tbody></table>` : ''}
          <div style="margin-top:12px;"><h5 style="color:var(--feat-autoupgrade);margin:0 0 6px 0;font-size:12px;font-weight:600;">Available Slot IDs</h5><pre style="background:var(--surface-inset);border:1px solid var(--border);border-radius:8px;padding:10px;font-size:12px;color:var(--text);white-space:pre-wrap;word-break:break-all;margin:0;">${escapeHtml(JSON.stringify(availableSlots))}</pre></div>
        `;
        return;
      }

      // Render content
      let jsonData = {};
      let tabLabel = '';

      if (tabId === 'event-data') {
        jsonData = eventData;
        tabLabel = 'Raw Event Data';
      } else if (tabId === 'relations') {
        jsonData = relations;
        tabLabel = 'Raw Relations Metadata';
      } else if (tabId === 'booking-data' && matchingBooking) {
        jsonData = matchingBooking;
        tabLabel = 'Raw Booking Data';
      } else if (tabId === 'waitlist-data' && matchingWaitlist) {
        jsonData = matchingWaitlist;
        tabLabel = 'Raw Waitlist Data';
      }

      // Build computed values section for event-data tab
      let computedHtml = '';
      if (tabId === 'event-data') {
        const studio = metadata.studios.find(s => sameId(s.id, event.studioId) && (!event.gymId || s.gymId === event.gymId));
        const loc = studio ? metadata.locations.find(l => sameId(l.id, studio.locationId) && (!event.gymId || l.gymId === event.gymId)) : null;
        const instructor = metadata.instructors.find(i => sameId(i.id, event.instructors?.[0]?.id) && (!event.gymId || i.gymId === event.gymId));
        const typeInfo = metadata.eventTypes.find(t => sameId(t.id, event.classTypeId) && (!event.gymId || t.gymId === event.gymId));

        computedHtml = `
          <div class="app-debug-computed" style="background:color-mix(in srgb, var(--feat-autoupgrade) 8%, transparent); border:1px solid color-mix(in srgb, var(--feat-autoupgrade) 20%, transparent); border-radius:10px; padding:14px; margin-bottom:16px;">
            <h5 style="color:var(--feat-autoupgrade); margin:0 0 10px 0; font-size:13px; font-weight:700;">Key Computed Values</h5>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px 16px; font-size:12px;">
              <span class="u-text-2">isLive:</span><span class="u-strong">${isLive}</span>
              <span class="u-text-2">classReleaseTime:</span><span class="u-strong">${classRelease ? classRelease.toISO() : 'unknown'}</span>
              <span class="u-text-2">bookingCutoff:</span><span class="u-strong">${escapeHtml(bookingCutoff)}</span>
              <span class="u-text-2">extendedCutoff:</span><span class="u-strong">${escapeHtml(extendedCutoff)}</span>
              <span class="u-text-2">isFullyBooked:</span><span class="u-strong">${!!event.isFull}</span>
              <span class="u-text-2">isAlwaysBookable:</span><span class="u-strong">${!!event.alwaysBookable}</span>
              <span class="u-text-2">capacity:</span><span class="u-strong">${escapeHtml(event.capacity ?? 'N/A')}</span>
              <span class="u-text-2">occupancy:</span><span class="u-strong">${(event.capacity != null && event.availableCount != null ? event.capacity - event.availableCount : undefined) ?? 'N/A'}</span>
              ${studio ? `<span class="u-text-2">Studio:</span><span class="u-strong">${escapeHtml(studio.name)} (ID: ${escapeHtml(studio.id)})</span>` : ''}
              ${loc ? `<span class="u-text-2">Location:</span><span class="u-strong">${escapeHtml(loc.name)} (ID: ${escapeHtml(loc.id)})</span>` : ''}
              ${instructor ? `<span class="u-text-2">Instructor:</span><span class="u-strong">${escapeHtml(instructor.full_name || instructor.name)} (ID: ${escapeHtml(instructor.id)})</span>` : ''}
              ${typeInfo ? `<span class="u-text-2">Event Type:</span><span class="u-strong">${escapeHtml(typeInfo.name)} (ID: ${escapeHtml(typeInfo.id)})</span>` : ''}
              <span class="u-text-2">Bookmark ID:</span><span style="color:var(--text); font-weight:600; word-break:break-all;">${escapeHtml(generateBookmarkIdentifier(event) || 'N/A')}</span>
            </div>
          </div>
        `;
      }

      // Relations map on the relations tab
      let relationsMapHtml = '';
      if (tabId === 'relations') {
        relationsMapHtml = buildRelationsMapHtml(relations, event);
      }

      contentArea.innerHTML = `
        ${computedHtml}
        ${relationsMapHtml}
        <div class="app-debug-json-block">
          <h5 style="color:var(--feat-autoupgrade); margin:0 0 8px 0; font-size:12px; font-weight:600; ">${tabLabel}</h5>
          <pre style="background:var(--surface-inset); border:1px solid var(--border); border-radius:8px; padding:14px; font-size:12px; line-height:1.5; color:var(--text); max-height:440px; overflow:auto; white-space:pre-wrap; word-break:break-all; margin:0;">${escapeHtml(JSON.stringify(redactSensitivePayload(jsonData), null, 2))}</pre>
        </div>
      `;
    }

    // Helper: build human-readable relations map
    function buildRelationsMapHtml(rels, evt) {
      let html = '<div class="app-debug-relations-map" style="background:color-mix(in srgb, var(--feat-autoupgrade) 8%, transparent); border:1px solid color-mix(in srgb, var(--feat-autoupgrade) 20%, transparent); border-radius:10px; padding:14px; margin-bottom:16px;">';
      html += '<h5 style="color:var(--feat-autoupgrade); margin:0 0 10px 0; font-size:13px; font-weight:700;">Relations Map</h5>';

      // Studios
      const studioList = rels.studios || [];
      html += '<div class="u-mb-2"><strong class="u-text-12">Studios:</strong>';
      if (studioList.length === 0) {
        html += '<span class="u-meta-ml-sm">None</span>';
      } else {
        studioList.forEach(s => {
          html += `<div class="u-meta-ml">• ${escapeHtml(s.name || 'Unnamed')} (ID: ${escapeHtml(s.id)}, Location ID: ${escapeHtml(s.locationId)})</div>`;
        });
      }
      html += '</div>';

      // Locations
      const locList = rels.locations || [];
      html += '<div class="u-mb-2"><strong class="u-text-12">Locations:</strong>';
      if (locList.length === 0) {
        html += '<span class="u-meta-ml-sm">None</span>';
      } else {
        locList.forEach(l => {
          html += `<div class="u-meta-ml">• ${escapeHtml(l.name || 'Unnamed')} (ID: ${escapeHtml(l.id)})</div>`;
        });
      }
      html += '</div>';

      // Instructors
      const instrList = rels.instructors || [];
      html += '<div class="u-mb-2"><strong class="u-text-12">Instructors:</strong>';
      if (instrList.length === 0) {
        html += '<span class="u-meta-ml-sm">None</span>';
      } else {
        instrList.forEach(i => {
          html += `<div class="u-meta-ml">• ${escapeHtml(i.full_name || i.name || 'Unnamed')} (ID: ${escapeHtml(i.id)})</div>`;
        });
      }
      html += '</div>';

      // Event Types
      const etList = rels.event_types || [];
      html += '<div style="margin-bottom:4px;"><strong class="u-text-12">Event Types:</strong>';
      if (etList.length === 0) {
        html += '<span class="u-meta-ml-sm">None</span>';
      } else {
        etList.forEach(et => {
          const groupName = et.group || '';
          html += `<div class="u-meta-ml">• ${escapeHtml(et.name || 'Unnamed')} (ID: ${escapeHtml(et.id)}${groupName ? `, Group: ${escapeHtml(groupName)}` : ''})</div>`;
        });
      }
      html += '</div>';

      html += '</div>';
      return html;
    }

    // C3-27: the gym's OWN class page, from its config; a gym with none gets no
    // button. This was hardcoded to psyclelondon.com for every gym.
    const classPageTemplate = (getLinkedGyms() || []).find((g) => (g.gym_id || g.id) === event.gymId)?.classPageUrl || '';
    const nativePageUrl = classPageTemplate ? classPageTemplate.replace('{id}', encodeURIComponent(event.id)) : '';

    // Build the modal UI
    body.innerHTML = `
      <div style="display:flex; flex-direction:column; gap:4px;">
        <!-- Quick-Book / Auto-Book / native page buttons -->
        <div id="app-debug-action-bar" style="display:flex; gap:8px; padding-bottom:12px; border-bottom:1px solid var(--border); margin-bottom:4px; flex-wrap:wrap;">
          <button id="app-debug-quick-book-btn" class="app-btn app-btn--sm app-btn--tinted">Quick-Book</button>
          <button id="app-debug-auto-book-btn" class="app-btn app-btn--sm app-btn--secondary">Auto-Book settings</button>
          ${nativePageUrl ? `<a href="${escapeHtml(nativePageUrl)}" target="_blank" rel="noopener noreferrer" class="app-btn app-btn--sm app-btn--secondary">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
            Open native booking page
          </a>` : ''}
        </div>
        <!-- Tab bar -->
        <div class="app-debug-tab-bar" style="display:flex; gap:4px; border-bottom:1px solid var(--border); padding-bottom:8px; margin-bottom:12px; flex-wrap:wrap;">
          ${tabs.map(t => `
            <button class="app-debug-tab-btn" data-tab="${t.id}" style="background:${t.id === activeTab ? 'color-mix(in srgb, var(--feat-autoupgrade) 20%, transparent)' : 'transparent'}; border:1px solid ${t.id === activeTab ? 'color-mix(in srgb, var(--feat-autoupgrade) 40%, transparent)' : 'var(--border)'}; color:${t.id === activeTab ? 'var(--feat-autoupgrade)' : 'var(--text-secondary)'}; padding:6px 14px; border-radius:8px; cursor:pointer; font-size:12px; font-weight:600; transition:all 0.15s;">
              ${t.label}
            </button>
          `).join('')}
        </div>
        <!-- Content area -->
        <div id="app-debug-content" style="min-height:200px;"></div>
      </div>
    `;

    body.querySelector('#app-debug-quick-book-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      closeModal();
      setTimeout(() => openBookingModal(event, 'quickbook'), 320);
    });
    body.querySelector('#app-debug-auto-book-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      closeModal();
      setTimeout(() => openBookingModal(event, 'autobook'), 320);
    });

    const tabBar = body.querySelector('.app-debug-tab-bar');
    const contentArea = body.querySelector('#app-debug-content');

    // Tab switching
    tabBar.addEventListener('click', (e) => {
      const btn = e.target.closest('.app-debug-tab-btn');
      if (btn) {
        renderDebugTab(btn.dataset.tab);
      }
    });

    // Render initial tab
    renderDebugTab(activeTab);

  } catch (err) {
    console.error('[Debug Modal] Failed to load event data:', err);
    body.innerHTML = `
      <div style="padding:20px; text-align:center;">
        <p style="color:var(--danger); margin-bottom:12px;">Couldn't load debug data. Tap Retry.</p>
        <button class="app-btn app-btn--sm app-btn--tinted" id="app-debug-retry-btn">Retry</button>
      </div>
    `;
    const retryBtn = body.querySelector('#app-debug-retry-btn');
    if (retryBtn) {
      retryBtn.onclick = () => openDebugModal(event);
    }
  }
}
