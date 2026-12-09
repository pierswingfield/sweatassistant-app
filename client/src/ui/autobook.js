import { api } from '../api';
import { COPY, formatCopyText } from '../copy.js';
import { getGymShortName, getLinkedGyms, getDefaultGymId, canForGym, capabilityForGym } from '../gym-context.js';
import { getAvailableCreditsForEvent, getTotalCredits, getIneligibleReason } from './credit-allowance.js';
import { showToast, cache, userSettings, refreshUserData, debugConsole } from '../main';
import { getClassReleaseTime, noSept, zoneFor, formatInZone, formatOpensIn } from '../lib';
import { DateTime } from 'luxon';
import { renderStudioFloorPlan } from './spotmap';
import { instructorInlineHtml, instructorNameLengthClass, cleanClassName, icon, disciplineTag, trimLocation, seatNoun, pulseIcon, renderGymRail, equalizeDiscTagWidths, observeLocationWrap, wireRailToggle, reconcileCards, escapeHtml, gymBrand, gymChip } from './cards';
import { renderCardSkeletons } from './loading-skeleton.js';
import { ensureLiveStatusLine, setLiveStatusText } from './status-line.js';
import { instructorAvatar } from './tooltips.js';
import { openBookingModal, renderTimetableGrid, pickStudioPrefs, metadata, loadMetadata, rowGroupsForStudio, mobileRotationForStudio } from './timetable';
import { openPage as openNavPage, closePage as closeNavPage } from './modal-nav.js';
import { applyBookingChrome, bookingContextEl } from './booking-chrome.js';
import { bookingQuantityOptions, maxAttendeesPerClass } from './booking-limits.js';
import { asyncHandler, okResult, failResult, cancelResult } from './async-button.js';

let countdownInterval = null;
let sseEventSource = null;
const statusCache = new Map(); // eventId → current status


// Prefetch all data needed for the Auto-Book tab so it loads instantly on navigation.
// Called fire-and-forget from initApp() right after login.
export async function prefetchAutoBookData() {
  try {
    const [autoBookings, upgrades, studioPrefs] = await Promise.all([
      api.getAutoBookings(),
      api.getAutoUpgrades(),
      api.getStudioPreferences().catch(() => ({}))
    ]);
    cache.autoBookings = autoBookings;
    cache.upgrades = upgrades || [];
    cache.studioPrefs = studioPrefs || {};
  } catch (err) {
    console.warn('[AutoBook] Prefetch failed:', err.message);
  }
}

export async function initAutoBook() {
  refreshUserData(); // Fire-and-forget — don't block tab render (already prefetched in initApp)
  await renderAutoBookTab();
  renderAutoBookControls();
  connectToAutoBookStream();

  // Setup countdown interval
  if (countdownInterval) clearInterval(countdownInterval);
  updateCountdowns();
  countdownInterval = setInterval(updateCountdowns, 1000);
}

// U1-13: re-render the queue/history from the data already loaded, when the
// per-gym credit or eligibility answer arrives after the first paint. No fetch.
export function repaintAutoBookFromCache() {
  const cached = cache.autoBookings;
  if (!Array.isArray(cached)) return;
  renderQueue(cached.filter(x => !x.executed_at));
  renderHistory(cached.filter(x => x.executed_at));
}

// Pull-to-refresh action for the Auto-Book tab — dispatched by the shared
// pull-to-refresh handler in main.js (attached to <main class="app-body">).
export async function refreshAutoBookTab() {
  await Promise.all([renderAutoBookTab(), refreshUserData()]);
}

let sseReconnectTimer = null;
let sseBackoffMs = 2000;

async function connectToAutoBookStream() {
  // Disconnect old stream if exists
  if (sseEventSource) {
    sseEventSource.close();
    sseEventSource = null;
  }
  if (sseReconnectTimer) { clearTimeout(sseReconnectTimer); sseReconnectTimer = null; }

  // EventSource can't send an Authorization header, so it authenticates with a
  // short-lived single-use ticket (POST /api/auth/sse-ticket) in the URL instead
  // of the long-lived session token, which must never sit in a URL / access log.
  let url;
  try {
    const ticket = await api.getSseTicket();
    url = `/api/auto-book/stream?ticket=${encodeURIComponent(ticket)}`;
  } catch (err) {
    // Offline or signed out: retry quietly; a real logout stops being retried below.
    scheduleSseReconnect();
    return;
  }
  sseEventSource = new EventSource(url);
  const thisSource = sseEventSource;

  sseEventSource.onopen = () => {
    debugConsole('[AutoBook] SSE stream connected');
    sseBackoffMs = 2000;
    // Sync any missed state by fetching the latest auto-book data.
    // This fires on initial connection AND on reconnect after a network interruption.
    api.getAutoBookings().then(data => {
      if (Array.isArray(data)) {
        cache.autoBookings = data;
        const active = data.filter(x => !x.executed_at);
        const history = data.filter(x => x.executed_at);
        renderQueue(active);
        renderHistory(history);
      }
    }).catch(() => { /* offline — silently ignore, native reconnect will retry */ });
  };

  sseEventSource.onmessage = (event) => {
    try {
      const update = JSON.parse(event.data);
      if (!update.eventId) return;

      // Cache the status for this event
      statusCache.set(update.eventId, update);

      // Update the queue display
      updateQueueDisplayForEvent(update.eventId, update);
    } catch (err) {
      console.error('[AutoBook] Failed to parse SSE message:', err);
    }
  };

  sseEventSource.onerror = (err) => {
    console.warn('[AutoBook] SSE stream error:', err);
    // A ticket is single-use, so the browser's own retry (same URL) is rejected and
    // the source ends up CLOSED. Mint a fresh ticket and reconnect with backoff.
    if (thisSource.readyState === 2 /* CLOSED */ && sseEventSource === thisSource) {
      scheduleSseReconnect();
    }
  };
}

function scheduleSseReconnect() {
  if (sseReconnectTimer || !localStorage.getItem('appLocalToken')) return;
  sseReconnectTimer = setTimeout(() => {
    sseReconnectTimer = null;
    connectToAutoBookStream();
  }, sseBackoffMs);
  sseBackoffMs = Math.min(sseBackoffMs * 2, 30000);
}

function updateQueueDisplayForEvent(eventId, update) {
  const queueContainer = document.getElementById('app-autobook-queue-container');
  if (!queueContainer) return;

  // Find the card for this event
  const card = queueContainer.querySelector(`[data-event-id="${CSS.escape(String(eventId))}"]`);
  if (!card) return;

  // Update or create a status line. It is a polite live region (U2-3): screen
  // readers announce status CHANGES only (see status-line.js) — the countdown
  // that ticks every second lives elsewhere and is not announced.
  const { el: statusEl, created } = ensureLiveStatusLine(card.querySelector('.ab-card-main') || card);

  // Colour and a fallback text per status; a server-supplied `message` wins.
  let statusColor = 'var(--text-secondary)';
  let fallbackText = null;

  if (update.status === 'prefetching') {
    statusColor = 'var(--text-tertiary)';
  } else if (update.status === 'planning') {
    statusColor = 'var(--accent)';
    if (update.plannedSlots) fallbackText = formatCopyText(COPY.autoBook.planningSlots).replace('{slots}', update.plannedSlots.join(', '));
  } else if (update.status === 'attempting') {
    statusColor = 'var(--warning)';
    fallbackText = formatCopyText(COPY.autoBook.attemptingSlot).replace('{slot}', update.attemptingSlot).replace('{kind}', update.isPreferred ? 'preferred' : 'fallback');
  } else if (update.status === 'success') {
    statusColor = 'var(--success)';
    fallbackText = formatCopyText(COPY.autoBook.bookedSlotsStatus).replace('{slots}', (update.bookedSlots || []).join(', '));
  } else if (update.status === 'waitlist-fallback') {
    statusColor = 'var(--warning)';
  } else if (update.status === 'waitlist-success') {
    statusColor = 'var(--warning)';
    fallbackText = COPY.autoBook.joinedWaitlistStatus;
  } else if (update.status === 'failed') {
    statusColor = 'var(--danger)';
    fallbackText = `Booking failed. Try again.`.trim();
  }

  statusEl.style.color = statusColor;
  // textContent only (never innerHTML): the message comes from the server.
  setLiveStatusText(statusEl, update.message || fallbackText || statusEl.textContent, { created });
}

function renderAutoBookControls() {
  // Populate the segmented footer baked into the countdown banner
  const bar = document.getElementById('app-autobook-controls-bar');
  if (!bar) return;
  bar.innerHTML = '';

  const isPaused = !!userSettings.autoBookPaused;
  const tile = document.querySelector('.ab-banner-tile');
  if (tile && !tile.firstChild) tile.innerHTML = icon('bolt', 22);

  // Pause / Resume button
  const pauseBtn = document.createElement('button');
  pauseBtn.className = `app-btn app-btn--block ${isPaused ? 'app-btn--primary' : 'app-btn--secondary'}`;
  pauseBtn.innerHTML = isPaused
    ? `${icon('play', 14)}<span>${COPY.autoBook.resume}</span>`
    : `${icon('pause', 14)}<span>${COPY.autoBook.pause}</span>`;
  pauseBtn.addEventListener('click', asyncHandler(async () => {
    pauseBtn.disabled = true;
    try {
      const newPaused = !userSettings.autoBookPaused;
      // Account-scoped: one Pause button over a MERGED queue means "stop
      // auto-booking for me", not "for one gym" — there isn't one to name here.
      await api.updateSettings({ autoBookPaused: newPaused });
      userSettings.autoBookPaused = newPaused;
      showToast(newPaused ? COPY.autoBook.paused : COPY.autoBook.resumed, newPaused ? 'info' : 'success');
      renderAutoBookControls();
      return okResult();
    } catch (err) {
      showToast(formatCopyText(COPY.autoBook.failed, { error: err.message }), 'error');
      return failResult(err);
    } finally {
      pauseBtn.disabled = false;
    }
  }));

  bar.appendChild(pauseBtn);

  // Simulate button (debug mode only)
  if (userSettings.debugMode) {
    const simBtn = document.createElement('button');
    simBtn.className = 'app-btn app-btn--block app-btn--secondary';
    simBtn.innerHTML = `${icon('bolt', 14)}<span>${COPY.autoBook.simulateRelease}</span>`;
    simBtn.addEventListener('click', asyncHandler(async () => {
      simBtn.disabled = true;
      simBtn.innerHTML = `${icon('bolt', 14)}<span>${COPY.autoBook.firing}</span>`;
      try {
        await api.simulateRelease();
        showToast(COPY.autoBook.simulatedRelease, 'success');
        // Refresh queue/history after a short delay to let bookings complete
        setTimeout(() => renderAutoBookTab(), 4000);
        return okResult();
      } catch (err) {
        showToast(formatCopyText(COPY.autoBook.failed, { error: err.message }), 'error');
        return failResult(err);
      } finally {
        simBtn.disabled = false;
        simBtn.innerHTML = `${icon('bolt', 14)}<span>${COPY.autoBook.simulateRelease}</span>`;
      }
    }));
    bar.appendChild(simBtn);
  }
}

async function renderAutoBookTab() {
  const queueContainer = document.getElementById('app-autobook-queue-container');
  const historyList = document.getElementById('app-autobook-history-list');

  // Show cached data immediately if available (from prefetch)
  if (cache.autoBookings) {
    const cached = cache.autoBookings;
    const active = cached.filter(x => !x.executed_at);
    const history = cached.filter(x => x.executed_at);
    renderQueue(active);
    renderHistory(history);
  } else {
    // First visit — no cached data yet
    if (queueContainer) {
      queueContainer.innerHTML = renderCardSkeletons(3, COPY.autoBook.loadingQueueLabel);
    }
    if (historyList) {
      historyList.innerHTML = renderCardSkeletons(2, COPY.autoBook.loadingHistoryLabel);
    }
  }

  // instructorAvatar() reads metadata.instructors, otherwise only filled by the
  // Timetable prefetch. Landing here first left every avatar missing until the
  // user visited Timetable and back. Load it and repaint when it arrives.
  if (!metadata.instructors.length) {
    loadMetadata().then(repaintAutoBookFromCache).catch(() => {});
  }

  // Fetch fresh data in the background
  try {
    const res = await api.getAutoBookings();
    cache.autoBookings = res;

    // Separate active vs executed (history)
    const active = res.filter(x => !x.executed_at);
    const history = res.filter(x => x.executed_at);

    renderQueue(active);
    renderHistory(history);
  } catch (err) {
    console.error('[AutoBook] Failed to load:', err);
    if (queueContainer && !cache.autoBookings) {
      queueContainer.innerHTML = `<div class="app-empty-state ab-empty-container"><p class="ab-empty-title">${COPY.autoBook.noCachedData}</p><p class="ab-empty-help">${COPY.autoBook.noCachedDataHelp}</p></div>`;
    }
  }

}


function setQueueCount(n) {
  const el = document.getElementById('app-autobook-queue-count');
  if (el) el.textContent = n ? formatCopyText(n === 1 ? COPY.autoBook.classCountOne : COPY.autoBook.classCountMany, { count: n }) : '';
}

function renderQueue(queue) {
  const container = document.getElementById('app-autobook-queue-container');
  if (!container) return;

  if (queue.length === 0) {
    container.__abSig = null;
    container.innerHTML = `
      <div class="app-tt-empty ab-empty" role="status">
        <span class="app-tt-empty-ico" aria-hidden="true">${icon('bolt', 40)}</span>
        <p>${COPY.autoBook.noScheduledClasses}</p>
        <button type="button" class="app-btn app-btn--primary" data-ab-open-timetable="1">${COPY.autoBook.openTimetable}</button>
      </div>
    `;
    const openTt = container.querySelector('[data-ab-open-timetable]');
    if (openTt) openTt.onclick = () => window.switchTab('class-timetable');
    setQueueCount(0);
    return;
  }

  setQueueCount(queue.length);
  // Sort chronologically by class start time
  const sorted = [...queue].sort((a, b) => new Date(a.start_at) - new Date(b.start_at));
  // Skip a re-render that would produce identical cards: entering the tab fires cache paint,
  // metadata repaint and fresh-fetch render back to back, and each one re-created every logo
  // <img> (visible flicker). Anything the card markup depends on is in the signature.
  let sig = null;
  try {
    sig = JSON.stringify([sorted, metadata.instructors.length, cache.credits, cache.creditsByGym, cache.eligibility, cache.eligibilityByGym, userSettings, (getLinkedGyms() || []).map(g => g.gym_id || g.id)]);
  } catch (e) { sig = null; }
  if (sig && container.__abSig === sig && container.childElementCount > 0) return;
  container.__abSig = sig;
  if (!container.querySelector(':scope > .ab-card')) container.innerHTML = '';
  const builtCards = [];
  sorted.forEach(q => {
    const card = document.createElement('div');
    card.className = 'app-autobook-card ab-card';
    card.setAttribute('data-event-id', q.event_id);
    card.setAttribute('data-gym', q.gym_id || getDefaultGymId());

    const fmt = formatInZone(q.start_at, zoneFor(q));
    const dateStr = noSept(fmt.date);
    const timeOnly = fmt.timeLabel;

    const prefs = q.preferences || {};
    const creditsNeeded = prefs.requiredCount || 1;
    const className = cleanClassName(q.class_name || '', q.group_name || '') || q.group_name || COPY.autoBook.class;
    // No fallback to a placeholder string — a recovery class genuinely has no
    // instructor, and the empty-string branch below omits the label entirely
    // rather than rendering a meaningless "TBA" (same fix as timetable's B6).
    const instructorName = q.instructor_name || '';
    // Stored at queue time — the by-name lookup inside instructorAvatar can't
    // be relied on here, since a queue row is read back long after the
    // timetable metadata that would resolve it.
    const instructorPhotoUrl = q.instructor_image_url || null;
    const locationLine = [q.studio_name, trimLocation(q.location_name, getGymShortName(q.gym_id))].filter(Boolean).join(', ');

    // Via the shared module so the unmetered case is handled once: it returns
    // Infinity for a membership gym, where "insufficient credits" is meaningless.
    // A membership gym still needs its OWN gate though — getIneligibleReason()
    // (WP-J) — since Infinity credits says nothing about membership status.
    const ineligibleReason = getIneligibleReason(q.gym_id);
    const hasInsufficientCredits = getTotalCredits(q.gym_id) < creditsNeeded;

    const creditWarning = ineligibleReason
      ? `<div class="ab-credit-warning">${icon('warning', 13)}<span>${escapeHtml(ineligibleReason)}</span></div>`
      : hasInsufficientCredits
        ? `<div class="ab-credit-warning">${icon('warning', 13)}<span>${COPY.autoBook.insufficientCredits}</span></div>`
        : '';

    // C5-3: server-computed clashes with the member's other queued classes or
    // bookings. Messages are server text, so escape them.
    const clashWarnings = (q.warnings || [])
      .map(w => `<div class="ab-credit-warning ab-clash-warning" data-code="${escapeHtml(w.code)}">${icon('warning', 13)}<span>${escapeHtml(w.message)}</span></div>`)
      .join('');

    card.innerHTML = `
      ${renderGymRail(q.gym_id || getDefaultGymId())}
      <div class="ab-card-main">
        <div class="ab-card-body">
          <div class="ab-card-lines">
            <div class="ab-card-line1">
              <span class="ab-card-date">${escapeHtml(dateStr)}</span>
              <span class="ab-card-time">${timeOnly}</span>
            </div>
            <div class="ab-card-line2">
              <span class="ab-card-titlegroup">${disciplineTag(q.group_name || q.class_name)}
              <span class="ab-card-class">${escapeHtml(className)}</span></span>
              ${instructorInlineHtml(instructorName)}
              ${locationLine ? `<span class="ab-meta-dot">·</span><span class="ab-card-location">${escapeHtml(locationLine)}</span>` : ''}
            </div>
          </div>
          ${(instructorAvatar(instructorName, q.gym_id, instructorPhotoUrl) || instructorName)
          ? `<div class="ab-card-figure ${instructorNameLengthClass(instructorName)}">${instructorAvatar(instructorName, q.gym_id, instructorPhotoUrl) || ''}${instructorName ? `<span class="ab-card-instructor ${instructorNameLengthClass(instructorName)}">${escapeHtml(instructorName)}</span>` : ''}</div>` : ''}
        </div>
        <div class="ab-card-footer">
          <span class="ab-countdown state-pending" data-start-at="${escapeHtml(q.start_at)}" data-gym-id="${escapeHtml(q.gym_id || '')}" ${(() => { const r = getClassReleaseTime(q); return r ? `data-release-at="${escapeHtml(r.toISO())}"` : ''; })()}>
            ${icon('clock', 13)}<span class="ab-countdown-val">…</span>
          </span>
          <div class="ab-chip-group"><span class="ab-spots-pill">${creditsNeeded} ${seatNoun(q.group_name)[0].toUpperCase() + seatNoun(q.group_name).slice(1)}${creditsNeeded !== 1 ? 's' : ''}</span></div>
        </div>
        ${creditWarning}
        ${clashWarnings}
      </div>
      <div class="ab-card-rail">
        <button class="ab-rail-btn edit-autobook-btn" data-id="${q.id}" aria-label="${COPY.autoBook.edit}">${icon('edit', 17)}<span>${COPY.autoBook.edit}</span></button>
        <button class="ab-rail-btn danger delete-autobook-btn" data-id="${q.id}" aria-label="${COPY.bookings.cancel}">${icon('close', 17)}<span>${COPY.bookings.cancel}</span></button>
      </div>
    `;

    // Delete click listener (two-tap confirm — mirrors booking cancellation)
    wireCancelAutoBook(card.querySelector('.delete-autobook-btn'), card, q);

    // Edit click listener
    card.querySelector('.edit-autobook-btn').addEventListener('click', () => {
      openAutoBookEditModal(q);
    });

    builtCards.push(card);
  });
  reconcileCards(container, builtCards);

  equalizeDiscTagWidths(container);
  observeLocationWrap(container);
  wireRailToggle(container);
  // Fill the countdowns now from each row's own release time; waiting for the
  // interval (which starts only after the first network fetch) left "…" for 1-2s.
  updateCountdowns();
}

// Two-tap confirm cancel for an auto-book queue entry (mirrors booking cancellation).
function wireCancelAutoBook(btn, card, q) {
  if (!btn) return;
  const labelSpan = btn.querySelector('span');
  let confirmState = false;

  btn.addEventListener('click', asyncHandler(async () => {
    if (!confirmState) {
      confirmState = true;
      labelSpan.textContent = COPY.autoBook.confirm;
      btn.classList.add('confirming');
      setTimeout(() => {
        confirmState = false;
        labelSpan.textContent = COPY.bookings.cancel;
        btn.classList.remove('confirming');
      }, 3000);
      return cancelResult(); // armed the confirm; nothing removed yet
    }
    confirmState = false;
    btn.classList.remove('confirming');
    card.style.opacity = '0.6';
    card.querySelectorAll('button').forEach(b => b.disabled = true);
    labelSpan.textContent = '…';
    try {
      showToast(COPY.autoBook.removing, 'info');
      await api.deleteAutoBooking(q.id);
      showToast(COPY.autoBook.removed, 'success');
      renderAutoBookTab();
      return okResult();
    } catch (err) {
      showToast(formatCopyText(COPY.autoBook.failed, { error: err.message }), 'error');
      card.style.opacity = '1';
      card.querySelectorAll('button').forEach(b => b.disabled = false);
      labelSpan.textContent = COPY.bookings.cancel;
      return failResult(err);
    }
  }));
}

// Edit modal for updating an existing auto-book queue entry's configuration
// (spot preferences, quantity, fallback toggle). Reuses the shared booking modal.
export async function openAutoBookEditModal(q) {
  // The creation and edit screens deliberately share the same preferred-map
  // renderer. Their submit boundaries stay separate: this callback can update
  // only this queue entry and can never create a second one.
  const prefs = q.preferences || {};
  const guestRows = Array.isArray(q.participants)
    ? q.participants.filter((participant) => participant.participant_type === 'guest')
    : [];
  const guests = Array.isArray(prefs.guests) && prefs.guests.length
    ? prefs.guests
    : guestRows.map((participant) => ({ email: participant.guest_email, name: participant.guest_name || null }));
  const event = {
    id: q.event_id,
    gymId: q.gym_id,
    studioId: q.studio_id,
    name: q.class_name || q.group_name || COPY.autoBook.class,
    discipline: q.group_name || q.class_name || COPY.autoBook.class,
    instructors: q.instructor_name ? [{ name: q.instructor_name, imageUrl: q.instructor_image_url || null }] : [],
    studioName: q.studio_name || '',
    locationName: q.location_name || '',
    startAt: q.start_at,
    releaseAt: q.release_at || null,
    timeZone: q.time_zone || q.timeZone,
    durationMin: q.duration_min || null,
  };
  await openBookingModal(event, 'autobook', {
    overlapChecked: true,
    setupDone: true,
    setupFlow: true,
    autoBookEdit: {
      id: q.id,
      preferences: { ...prefs, guests },
      onRemove: ({ close }) => removeAutoBookEntry(q.id, close),
      onSubmit: ({ slots, rows, qty, bookAny, prioritizeTogether, autoUpgrade, guests: draftGuests, close }) =>
        saveAutoBookEdit(q.id, q.studio_id || event.studioId, slots, rows, qty, bookAny, close, q.gym_id, {
          prioritizeTogether,
          autoUpgrade,
          guests: draftGuests,
        }),
    },
  });
}

// Remove from the edit screen (the only removal outside the Auto-Book tab).
async function removeAutoBookEntry(entryId, closeModal) {
  try {
    showToast(COPY.autoBook.removing, 'info');
    await api.deleteAutoBooking(entryId);
    showToast(COPY.autoBook.removed, 'success');
    closeModal();
    renderAutoBookTab();
    renderTimetableGrid().catch(() => {});
    return okResult();
  } catch (err) {
    showToast(formatCopyText(COPY.autoBook.failed, { error: err.message }), 'error');
    return failResult(err);
  }
}

// Save updated queue preferences and the studio-map draft atomically. A rejected
// update keeps the editor open and leaves the shared map/cache unchanged.
async function saveAutoBookEdit(entryId, studioId, slots, rows, qty, bookAny, closeModal, gymId = null, { prioritizeTogether = false, autoUpgrade = false, guests = [] } = {}) {
  try {
    showToast(COPY.autoBook.savingChanges, 'info');
    const studioPreferenceDraft = studioId
      ? { gymId, studioId, preferences: { preferredSlots: slots, preferredRows: rows } }
      : null;
    await api.updateAutoBooking(entryId, {
      preferredSlots: slots,
      preferredRows: rows,
      requiredCount: qty,
      bookAny,
      prioritizeTogether: qty > 1 && prioritizeTogether,
      autoUpgrade,
      guests,
    }, studioPreferenceDraft);
    if (studioPreferenceDraft) {
      cache.studioPreferences = { ...(cache.studioPreferences || {}), [`${gymId}:${studioId}`]: studioPreferenceDraft.preferences };
    }
    showToast(COPY.autoBook.updated, 'success');
    closeModal();
    renderAutoBookTab();
    return okResult();
  } catch (err) {
    showToast(formatCopyText(COPY.autoBook.failed, { error: err.message }), 'error');
    return failResult(err);
  }
}

const HISTORY_PAGE_SIZE = 10;
let _historyAll = [];
let _historyPage = 0;

function renderHistory(history) {
  // Wire the collapsible toggle once
  const toggle = document.getElementById('app-autobook-history-toggle');
  const content = document.getElementById('app-autobook-history-content');
  const chevron = document.getElementById('app-autobook-history-chevron');
  const histIcon = document.querySelector('.ab-history-icon');
  if (histIcon) histIcon.innerHTML = icon('history', 18);
  if (chevron) chevron.innerHTML = icon('chevron', 18);
  if (toggle && !toggle.dataset.listener) {
    toggle.dataset.listener = 'true';
    toggle.addEventListener('click', () => {
      const open = content.style.display !== 'none';
      content.style.display = open ? 'none' : 'block';
      toggle.classList.toggle('is-open', !open);
    });
  }

  history.sort((a, b) => new Date(b.executed_at) - new Date(a.executed_at));
  // Same identical-render skip as the queue (rows carry gym logos that flicker when rebuilt).
  const histList = document.getElementById('app-autobook-history-list');
  let histSig = null;
  try { histSig = JSON.stringify([history, metadata.instructors.length]); } catch (e) { histSig = null; }
  if (histSig && histList && histList.__histSig === histSig && histList.childElementCount > 0) return;
  if (histList) histList.__histSig = histSig;
  _historyAll = history;
  _historyPage = 0;
  renderHistoryPage();
}

function renderHistoryPage() {
  const list = document.getElementById('app-autobook-history-list');
  const paginationEl = document.getElementById('app-autobook-history-pagination');
  if (!list) return;

  if (_historyAll.length === 0) {
    list.innerHTML = `<div class="app-table-empty">${COPY.autoBook.noHistory}</div>`;
    if (paginationEl) paginationEl.innerHTML = '';
    return;
  }

  const start = _historyPage * HISTORY_PAGE_SIZE;
  const page = _historyAll.slice(start, start + HISTORY_PAGE_SIZE);
  const totalPages = Math.ceil(_historyAll.length / HISTORY_PAGE_SIZE);

  list.innerHTML = '';
  page.forEach(h => {
    const fmt = formatInZone(h.executed_at, zoneFor(h));
    const dateStr = noSept(fmt.date);
    const timeStr = fmt.timeLabel;

    let state, statusText, statusGlyph;
    if (h.status === 'success')      { state = 'success';  statusText = COPY.autoBook.bookedStatus;     statusGlyph = 'checkCircle'; }
    else if (h.status === 'waitlist') { state = 'waitlist'; statusText = COPY.autoBook.waitlistedStatus; statusGlyph = 'clock'; }
    else                              { state = 'failed';   statusText = COPY.autoBook.failedStatus;     statusGlyph = 'error'; }

    const className = cleanClassName(h.class_name || '', h.group_name || '') || h.group_name || COPY.autoBook.class;
    const details = [
      `${dateStr} · ${timeStr}`,
      h.instructor_name,
      [h.studio_name, trimLocation(h.location_name, getGymShortName(h.gym_id))].filter(Boolean).join(', ')
    ].filter(Boolean).join(' · ');

    const card = document.createElement('div');
    card.className = `ab-hist-card state-${state}`;
    card.setAttribute('data-gym', h.gym_id || getDefaultGymId());
    card.innerHTML = `
      <div class="ab-hist-row1">
        <div class="ab-hist-name">
          ${disciplineTag(h.group_name || h.class_name)}
          ${gymChip(h.gym_id || getDefaultGymId())}
          <span class="ab-card-class">${escapeHtml(className)}</span>
        </div>
        <span class="ab-history-status state-${state}">${icon(statusGlyph, 12)} ${statusText}</span>
      </div>
      <div class="ab-hist-row2">${escapeHtml(details)}</div>
    `;
    list.appendChild(card);
  });

  equalizeDiscTagWidths(list);

  // Pagination controls
  if (paginationEl) {
    if (totalPages <= 1) {
      paginationEl.innerHTML = '';
    } else {
      paginationEl.innerHTML = `
        <button class="ab-hist-page-btn" id="ab-hist-prev" ${_historyPage === 0 ? 'disabled' : ''}>${icon('chevron', 14)} ${COPY.autoBook.previousPage}</button>
        <span class="ab-hist-page-info">${_historyPage + 1} / ${totalPages}</span>
        <button class="ab-hist-page-btn" id="ab-hist-next" ${_historyPage >= totalPages - 1 ? 'disabled' : ''}>${COPY.autoBook.nextPage} ${icon('chevron', 14)}</button>
      `;
      paginationEl.querySelector('#ab-hist-prev')?.addEventListener('click', () => { _historyPage--; renderHistoryPage(); });
      paginationEl.querySelector('#ab-hist-next')?.addEventListener('click', () => { _historyPage++; renderHistoryPage(); });
    }
  }
}

// Banner countdown: drop precision as the target nears.
//   > 24h  → "3d 22h"      (days + hours)
//   12–24h → "18h 40m"     (hours + minutes)
//   < 12h  → "8h 40m 12s"  (hours + minutes + seconds)
function formatBannerCountdown(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (ms > 24 * 3600e3) return `${days}d ${hours}h`;
  if (ms > 12 * 3600e3) return `${hours}h ${mins}m`;
  return `${hours}h ${mins}m ${secs}s`;
}

// The soonest release among the cards currently on screen, with the class it
// belongs to. Reads the DOM rather than the queue array so it always agrees with
// what the user can actually see.
function nextQueuedRelease() {
  let best = null;
  document.querySelectorAll('.ab-countdown[data-release-at]').forEach(el => {
    const at = DateTime.fromISO(el.getAttribute('data-release-at')).toMillis();
    if (!Number.isFinite(at)) return;
    if (!best || at < best.at) {
      const card = el.closest('.ab-card-main') || el.parentElement;
      const text = (sel) => ((card && card.querySelector(sel)) || {}).textContent?.trim() || '';
      // "Class · Gym · Tue 10 Dec, 07:00": the gym name comes from the gym metadata (getGymShortName), never a literal id.
      const cls = text('.ab-card-class').slice(0, 40);
      const gym = getGymShortName(el.getAttribute('data-gym-id') || '');
      const when = [text('.ab-card-date'), text('.ab-card-time')].filter(Boolean).join(', ');
      best = { at, label: cls ? [cls, gym, when].filter(Boolean).join(' · ') : null };
    }
  });
  return best;
}

// Tick loop updates countdown texts on the screen
function updateCountdowns() {
  const banner = document.querySelector('.ab-banner');
  const mainCountdown = document.getElementById('app-autobook-countdown');
  const statusIcon = document.querySelector('.ab-status-icon');
  const statusText = document.querySelector('.ab-status-text');

  // 1. Update global Monday 12PM countdown (colour handled by banner state classes)
  if (mainCountdown) {
    let paused = false, urgent = false, active = false;
    let statusGlyph = 'checkCircle', statusLabel = 'Standing by to book';
    // The next release among the QUEUED classes — not a fixed weekly instant.
    // A rolling-continuous gym has no weekly release at all, and even on Psycle
    // different membership tiers open the same class at different times, so a
    // single hardcoded Monday was only ever right by coincidence.
    const next = nextQueuedRelease();
    const diffMs = next ? next.at - Date.now() : null;
    if (userSettings.autoBookPaused) {
      // Paused keeps the figure (it is what would open) and the Paused pill says it once.
      paused = true;
      mainCountdown.textContent = next ? formatBannerCountdown(Math.max(0, diffMs)) : '—';
      statusGlyph = 'pause'; statusLabel = COPY.autoBook.bookingPaused;
    } else if (!next) {
      // Nothing queued: the banner is hidden (is-idle) and the queue's empty state is the only statement.
      mainCountdown.textContent = '—';
      statusGlyph = 'clock'; statusLabel = COPY.autoBook.noClassesWaiting;
    } else if (diffMs <= 0) {
      mainCountdown.textContent = COPY.autoBook.openNow;
      active = true;
      statusGlyph = 'bolt'; statusLabel = COPY.autoBook.bookingWindowOpen;
    } else {
      mainCountdown.textContent = formatBannerCountdown(diffMs);
      urgent = diffMs <= 30000;
      statusLabel = next.label ? COPY.autoBook.nextLabel.replace('{label}', next.label) : COPY.autoBook.standingBy;
    }
    const lab = banner && banner.querySelector('.ab-banner-label');
    if (lab) lab.textContent = paused ? COPY.autoBook.wouldOpenIn : COPY.static.nextBookingIn;
    const pill = banner && banner.querySelector('.ab-banner-pill');
    if (pill) pill.hidden = !paused;
    if (statusText && statusText.textContent !== statusLabel) {
      statusText.textContent = statusLabel;
      if (statusIcon) {
        if (statusGlyph === 'checkCircle') {
          statusIcon.innerHTML = pulseIcon(13);
        } else {
          statusIcon.innerHTML = icon(statusGlyph, 13);
        }
      }
    }
    if (banner) {
      banner.classList.toggle('is-paused', paused);
      banner.classList.toggle('is-idle', !paused && !next);
      const qc = document.getElementById('app-autobook-queue-container');
      if (qc) qc.classList.toggle('is-paused', paused);
      banner.classList.toggle('is-urgent', urgent);
      banner.classList.toggle('is-active', active);
    }
  }

  // 2. Update individual card countdowns
  document.querySelectorAll('.ab-countdown').forEach(el => {
    const startAt = el.getAttribute('data-start-at');
    if (!startAt) return;
    const valEl = el.querySelector('.ab-countdown-val') || el;

    // Each card carries its OWN release instant, resolved when it was rendered.
    // Not recomputed here from a shared rule: on a rolling-continuous gym two
    // classes on the same day open at different times, so there is no single
    // "next release" a card could be measured against.
    const stamped = el.getAttribute('data-release-at');
    const classRelease = stamped ? DateTime.fromISO(stamped) : null;
    if (!classRelease) { valEl.textContent = COPY.autoBook.releaseUnknown; return; }
    const diff = classRelease.toMillis() - Date.now();

    if (diff <= 0) {
      valEl.textContent = COPY.autoBook.bookingNow;
      el.classList.remove('state-pending');
      el.classList.add('state-active');
    } else {
      valEl.innerHTML = formatOpensIn(diff);
      el.classList.remove('state-active');
      el.classList.add('state-pending');
    }
  });
}

// initAutoBook is exported as async function on line 8
