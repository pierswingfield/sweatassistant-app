// Booking pages share a class summary with Teams. Mobile pages keep the gym
// strip only until a summary is present, including while a room is loading.

import { COPY, formatCopyText } from '../copy.js';
import { isMobile } from './modal-nav.js';
import { gymSquareChip, gymBrand, trimLocation, displayStudioName, renderGymRail, disciplineTag, stripClassNamePrefix } from './cards.js';
import { instructorAvatar } from './tooltips.js';
import { formatInZone, zoneFor } from '../lib.js';
import { getAllLinkedGyms } from '../gym-context.js';
import { connectionStates } from '../gym-availability.js';

const HELPER_KEY = (id) => `appHelperDismissed:${id}`;

export function helperDismissed(id) {
  try { return localStorage.getItem(HELPER_KEY(id)) === '1'; } catch (_) { return false; }
}
function dismissHelper(id) {
  try { localStorage.setItem(HELPER_KEY(id), '1'); } catch (_) { /* storage unavailable: dismissal lasts for this view only */ }
}
/** Static task title + identity strip. Call after the flow's own title assignments. */
export function applyBookingChrome(modal, { titleText, gymId, locationName, studioName, stepper = null, stepBookLabel = null }) {
  clearBookingFooter(modal);
  if (!isMobile() || !modal) return;
  const title = modal.querySelector('.app-ovl-header h4');
  if (title && titleText) title.textContent = titleText;
  const card = modal.querySelector('.app-ovl-card');
  const header = card?.querySelector('.app-ovl-header');
  if (!card || !header) return;
  let strip = card.querySelector(':scope > .app-bk-identity');
  if (!strip) {
    strip = document.createElement('div');
    strip.className = 'app-bk-identity';
    header.insertAdjacentElement('afterend', strip);
  }
  const brand = gymBrand(gymId);
  const loc = trimLocation(locationName || '', brand.name);
  const studio = studioName ? displayStudioName(gymId, studioName) : '';
  const where = [loc, studio].filter(Boolean).join(' · ');
  strip.innerHTML = `${gymSquareChip(gymId)}<div class="app-bk-identity-text"><strong></strong><span></span></div>`;
  const txt = strip.querySelector('.app-bk-identity-text');
  txt.querySelector('strong').textContent = brand.name;
  txt.querySelector('span').textContent = where;
  upsertStepper(card, strip, stepper, stepBookLabel);
  watchBookingGuards(modal, gymId);
}

/** Two-step progress cue (spec section 8): only while a flow includes Step A. 'A' | 'A2' | 'B' | null (remove). */
function upsertStepper(card, strip, which, stepBookLabel = null) {
  let st = card.querySelector(':scope > .app-stepper');
  if (!which) { st?.remove(); return; }
  if (!st) {
    st = document.createElement('ol');
    st.className = 'app-stepper';
    strip.insertAdjacentElement('afterend', st);
  }
  const s1 = which === 'A' ? 'current' : 'complete';
  const s2 = which === 'B' ? 'current' : 'upcoming';
  const bookLabel = stepBookLabel || COPY.spotSetup.stepBook;
  st.setAttribute('aria-label', which === 'B' ? `Step 2 of 2: ${bookLabel}` : COPY.spotSetup.stepLabelA);
  st.innerHTML = `<li class="is-${s1}"${s1 === 'current' ? ' aria-current="step"' : ''}><span class="n">${s1 === 'complete' ? '✓' : '1'}</span> ${COPY.spotSetup.stepYourSpots}</li>`
    + `<li class="is-${s2}"${s2 === 'current' ? ' aria-current="step"' : ''}><span class="n">2</span> ${bookLabel}</li>`;
}

/** Read-only class information, without the booking card's actions or swipe handlers. */
export function classCardEl(info) {
  const { gymId, locationName, studioName, discipline, startAt, spotsLeft, countdownAt } = info;
  const instructor = info.instructors?.[0];
  const instructorName = info.instructorName || instructor?.name;
  const photo = info.instructorPhoto || instructor?.thumbUrl || instructor?.imageUrl;
  const avatar = instructorName ? instructorAvatar(instructorName, gymId, photo) : '';
  const when = startAt ? formatInZone(startAt, zoneFor(info)) : null;
  const location = trimLocation(locationName || '', gymBrand(gymId).name);
  const studio = studioName ? displayStudioName(gymId, studioName) : '';
  const el = document.createElement('div');
  el.className = 'app-bk-classcard';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', COPY.bookingFlow.thisClass);
  el.innerHTML = `
    ${renderGymRail(gymId)}
    <div class="app-bk-classcard-main">
      <div class="app-bk-classcard-text">
        <strong class="app-bk-class-when"></strong>
        <div class="app-bk-class-line">${discipline ? disciplineTag(discipline) : ''}<strong class="app-bk-class-name"></strong></div>
        <span class="app-bk-class-instructor"></span>
        <span class="app-bk-class-where"></span>
        <span class="app-bk-class-release" hidden></span>
      </div>
      ${avatar}
    </div>`;
  el.querySelector('.app-bk-class-name').textContent = stripClassNamePrefix(info.className || info.name, discipline);
  el.querySelector('.app-bk-class-instructor').textContent = instructorName || '';
  const where = [location, studio, info.currentSpot].filter(Boolean);
  if (Number.isFinite(spotsLeft)) where.push(formatCopyText(spotsLeft === 1 ? COPY.bookingFlow.spotLeft : COPY.bookingFlow.spotsLeft, { count: spotsLeft }));
  el.querySelector('.app-bk-class-where').textContent = where.join(' · ');
  if (when?.time) el.querySelector('.app-bk-class-when').textContent = `${when.date}, ${when.timeLabel}`;
  const rel = el.querySelector('.app-bk-class-release');
  if (countdownAt) { rel.dataset.releaseAt = countdownAt; rel.hidden = false; paintRelease(rel); startTicker(); } else rel.remove();
  return el;
}

// Auto-Book release countdown (updates while a card is on screen; one shared timer).
let ticker = null;
function fmtCountdown(ms) {
  const m = Math.floor(ms / 60000);
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  return d > 0 ? `${d}d ${h}h` : (h > 0 ? `${h}h ${mm}m` : `${Math.max(mm, 1)}m`);
}
function paintRelease(n) {
  const ms = new Date(n.dataset.releaseAt).getTime() - Date.now();
  n.textContent = ms > 0 ? formatCopyText(COPY.bookingFlow.opensIn, { countdown: fmtCountdown(ms) }) : COPY.bookingFlow.bookingOpen;
}
function tickReleases() {
  const nodes = document.querySelectorAll('.app-bk-class-release[data-release-at]');
  nodes.forEach(paintRelease);
  if (!nodes.length && ticker) { clearInterval(ticker); ticker = null; }
}
function startTicker() { if (!ticker) ticker = setInterval(tickReleases, 30000); }

/**
 * WN-19: the flow's controls (prompt, options, primary action) as a card-level footer on a mobile page,
 * outside the scrolling body, so it sits on the card's bottom edge at every scroll position
 * (DESIGN.md §3.7). A sticky footer inside the body floated above the body's bottom padding.
 * No-op above 768px: the desktop card keeps the controls inline at the end of the body.
 */
export function pinBookingFooter(modal, el) {
  if (!isMobile() || !modal?.classList.contains('app-page') || !el) return;
  const card = modal.querySelector('.app-ovl-card');
  const body = card?.querySelector(':scope > .app-ovl-body');
  if (!body) return;
  let foot = card.querySelector(':scope > .app-bk-footer');
  if (!foot) {
    foot = document.createElement('div');
    foot.className = 'app-bk-footer';
    body.insertAdjacentElement('afterend', foot);
  }
  foot.replaceChildren(el);
}

/** Drop the previous flow's (or view's) footer; every flow that reuses the shell starts without one. */
export function clearBookingFooter(modal) {
  modal?.querySelector('.app-ovl-card > .app-bk-footer')?.remove();
}

// ── offline / reconnect guards (spec section 5) ─────────────────────────────
const PRIMARY = '#btn-book-simple, #btn-save-autobook, #btn-submit-quickbook, #btn-book-any, #btn-save-simple-autobook, #btn-save-autobook-edit, #bk-edit-save';
function guardState(gymId) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { kind: 'offline' };
  // The available-gyms list hides a gym that needs a login, so read the unfiltered list and the stored connection state.
  const link = (getAllLinkedGyms() || []).find((g) => String(g.gym_id ?? g.id) === String(gymId));
  if ((link && link.status === 'needs_relogin') || connectionStates()[gymId]?.status === 'needs_relogin') return { kind: 'relogin', gymName: gymBrand(gymId).name };
  return null;
}
// 07 item 2: the primary button becomes the state, no strip. Offline: disabled, "Offline". Needs re-login:
// enabled, "Reconnect {gym} to book", opening the gym's reconnect page. The original label and disabled
// state are kept on the button and restored when the guard clears.
function guardLabel(g) {
  return g.kind === 'offline' ? COPY.bookingFlow.offlineAction : formatCopyText(COPY.bookingFlow.reconnectToBook, { gym: g.gymName });
}
function releaseGuard(b) {
  if (b.dataset.bkLabel !== undefined) b.innerHTML = b.dataset.bkLabel;
  b.disabled = b.dataset.bkDisabled === '1';
  delete b.dataset.bkLabel; delete b.dataset.bkDisabled; delete b.dataset.bkGuard;
}
function applyGuards(modal, gymId) {
  if (!modal.classList.contains('app-page')) return;
  const card = modal.querySelector('.app-ovl-card');
  if (!card) return;
  const g = guardState(gymId);
  const foot = card.querySelector(':scope > .app-bk-footer');
  if (!g) {
    modal.querySelectorAll('[data-bk-guard]').forEach(releaseGuard);
    if (foot) { foot.classList.remove('is-guarded'); delete foot.dataset.guard; }
    return;
  }
  if (foot) { foot.classList.add('is-guarded'); if (foot.dataset.guard !== g.kind) foot.dataset.guard = g.kind; }
  const label = guardLabel(g);
  modal.querySelectorAll(PRIMARY).forEach((b) => {
    if (b.dataset.bkGuard === undefined) { b.dataset.bkLabel = b.innerHTML; b.dataset.bkDisabled = b.disabled ? '1' : '0'; }
    if (b.dataset.bkGuard !== g.kind) b.dataset.bkGuard = g.kind;
    const disabled = g.kind === 'offline';
    if (b.disabled !== disabled) b.disabled = disabled;
    if (b.textContent !== label) b.textContent = label; // only on change, so the MutationObserver settles
  });
}
async function openReconnect(gymId) {
  const s = await import('./settings.js'); // the route change below closes this booking page itself
  window.switchTab?.('settings');
  s.openGymSettings?.(gymId);
}

/** Keep the primary actions honest: disabled with a visible reason while offline or while the gym needs re-login. */
export function watchBookingGuards(modal, gymId) {
  if (!isMobile() || !modal) return;
  const run = () => applyGuards(modal, gymId);
  modal.__bkGuardRun = run;
  modal.__bkGuardGym = gymId;
  if (!modal.__bkGuardWired) {
    modal.__bkGuardWired = true;
    // Capture phase: the relabelled primary reconnects instead of running its own booking handler.
    modal.addEventListener('click', (e) => {
      if (!e.target.closest?.('[data-bk-guard="relogin"]')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      openReconnect(modal.__bkGuardGym);
    }, true);
    new MutationObserver(() => modal.__bkGuardRun?.()).observe(modal, { childList: true, subtree: true });
    window.addEventListener('online', () => modal.__bkGuardRun?.());
    window.addEventListener('offline', () => modal.__bkGuardRun?.());
    window.addEventListener('app:gyms-changed', () => modal.__bkGuardRun?.());
    window.addEventListener('app-gym-needs-relogin', () => modal.__bkGuardRun?.());
  }
  run();
}

function helperEl(id, text) {
  if (!text || helperDismissed(id)) return null;
  const el = document.createElement('div');
  el.className = 'app-bk-helper';
  el.innerHTML = '<p></p><button type="button" class="app-bk-helper-x"></button>';
  el.querySelector('p').textContent = text;
  const x = el.querySelector('button');
  x.textContent = '×';
  x.setAttribute('aria-label', COPY.bookingFlow.dismissTip);
  x.onclick = () => { dismissHelper(id); el.remove(); };
  return el;
}

/**
 * Helper (dismissible) + class card as one fragment, in the order helper -> class card -> map so the
 * card always sits directly on top of the map whether or not the helper is still showing.
 * Returns null above 768px.
 */
export function bookingContextEl(info, { helperId, helperText, helperOnly = false } = {}) {
  if (!isMobile()) return null;
  const frag = document.createDocumentFragment();
  const h = helperEl(helperId, helperText);
  if (h) frag.appendChild(h);
  if (helperOnly || !info) return h ? frag : null;
  frag.appendChild(classCardEl(info));
  return frag;
}

/** Insert the context before an anchor element (or at the top of `body` with no anchor). */
export function mountBookingContext(body, anchor, info, opts) {
  const frag = bookingContextEl(info, opts);
  if (!frag || !body) return;
  body.querySelectorAll(':scope .app-bk-helper, :scope .app-bk-classcard').forEach((n) => n.remove());
  if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(frag, anchor);
  else body.prepend(frag);
}
