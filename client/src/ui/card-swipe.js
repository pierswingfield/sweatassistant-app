// WN-17 follow-up: swipe a My Bookings card left to reveal its action rail (the
// same Edit / Guest / Cancel buttons the "more" glyph opens), and a one-time
// peek that teaches it.
//
// Drawing: in swipe mode (`is-swipe-active`) the WHOLE card is translated by
// --swipe-x, one transform on one element, and its rail sits beside its right
// edge (styles.css "card swipe"). Moving the card as one unit is the fix for
// the gym rail drifting from the rest of the card: the previous build moved
// the gym rail and the main column as two siblings, each with its own
// transform and transition, and a close that started a transition on
// pointerdown and was then cut short by the drag let the two land apart.
// The open state, one-open-at-a-time and every close path live in cards.js
// wireRailToggle (`_openRailSwiped`, `_closeRail`); the more glyph opens the
// same state (and is the keyboard / accessible path). This module drives the
// finger, the tap-outside close and the peek.
//
// Gesture rules (pure helpers below, pinned by card-swipe.test.js):
//  - touches starting within EDGE_PX of the left edge are left to the iOS /
//    app edge back-swipe;
//  - the axis locks after AXIS_LOCK_PX: vertical lets the page scroll and the
//    card ignores the rest of the touch; horizontal takes the touch over;
//  - past the open or closed end the card rubber-bands;
//  - release: opening needs OPEN_COMMIT of the travel (or a flick after at
//    least FLICK_MIN_PX); an open card stays open past half way;
//  - an open card stays open through a tap on it and through scrolling; it
//    closes on a tap outside it, a swipe on another card, a swipe right on it
//    (which drags it closed with the finger), or leaving the page.
import { endSwipeMode, settleSwipe, swipeOpenDistance } from './cards';
import { EDGE_PX, isEdgeSwipeActive } from './edge-swipe-back.js';

export const SWIPE = {
  AXIS_LOCK_PX: 8,
  OPEN_COMMIT: 0.6, // share of the open distance a slow drag must pass to open
  FLICK_MIN_PX: 20, // a flick only counts after this much travel
  TAP_SLOP_PX: 10, // a pointer that moves less than this is a tap
  FLICK_PX_PER_MS: 0.35,
  RUBBER: 0.55,
  VELOCITY_WINDOW_MS: 100,
};
export const PEEK = { DELAY_MS: 600, DISTANCE_PX: 24, DURATION_MS: 700 };
export const SWIPE_USED_KEY = 'appCardSwipeUsed'; // localStorage: the member has swiped a card; never peek again
export const PEEK_SESSION_KEY = 'appCardSwipePeeked'; // sessionStorage: the peek already ran this session

// ── pure gesture logic ─────────────────────────────────────────────────────

/** Whether a touch at clientX may start a card swipe (the left edge belongs to back-swipe). */
export function canStartAt(clientX, edgePx = EDGE_PX) {
  return clientX > edgePx;
}

/** 'pending' until the finger has moved AXIS_LOCK_PX, then 'horizontal' or 'vertical' for the rest of the touch. */
export function lockAxis(dx, dy, lockPx = SWIPE.AXIS_LOCK_PX) {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (ax < lockPx && ay < lockPx) return 'pending';
  return ax > ay ? 'horizontal' : 'vertical';
}

/** iOS-style resistance: `overshoot` px past an end moves the content less, and never more than `dimension`. */
export function rubberBand(overshoot, dimension, c = SWIPE.RUBBER) {
  if (overshoot <= 0) return 0;
  return (1 - 1 / ((overshoot * c) / dimension + 1)) * dimension;
}

/** Card offset for a drag: start offset + finger travel, clamped to [-openW, 0] with rubber-banding past either end. */
export function dragOffset(startOffset, dx, openW) {
  const raw = startOffset + dx;
  if (raw > 0) return rubberBand(raw, openW);
  if (raw < -openW) return -openW - rubberBand(-openW - raw, openW);
  return raw;
}

/** Finger velocity in px/ms over the last `windowMs` of samples [{ t, x }]. */
export function velocityOf(samples, windowMs = SWIPE.VELOCITY_WINDOW_MS) {
  if (!samples || samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  let first = samples[0];
  for (let i = samples.length - 2; i >= 0; i--) {
    if (last.t - samples[i].t > windowMs) break;
    first = samples[i];
  }
  const dt = last.t - first.t;
  return dt > 0 ? (last.x - first.x) / dt : 0;
}

/**
 * Release decision for a card at `offset` (0 closed, -openW open) that started `wasOpen`.
 * A flick (after FLICK_MIN_PX of travel) wins: left opens, right closes. Otherwise a closed card
 * opens only past OPEN_COMMIT of the way, and an open card stays open until dragged past half way.
 */
export function shouldSnapOpen(offset, velocity, openW, wasOpen = false, flick = SWIPE.FLICK_PX_PER_MS) {
  const travel = wasOpen ? offset + openW : -offset;
  if (Math.abs(travel) >= SWIPE.FLICK_MIN_PX) {
    if (velocity <= -flick) return true;
    if (velocity >= flick) return false;
  }
  return wasOpen ? offset < -openW / 2 : offset < -openW * SWIPE.OPEN_COMMIT;
}

/** Whether a pointer that went down at `down` and up at `up` ({ x, y }) was a tap, not a scroll or drag. */
export function isTap(down, up, slop = SWIPE.TAP_SLOP_PX) {
  return !!down && !!up && Math.abs(up.x - down.x) < slop && Math.abs(up.y - down.y) < slop;
}

/** The peek runs at most once per session, never after the member has swiped a card, never under reduced motion. */
export function shouldPeek({ swipeUsed, peekedThisSession, reducedMotion }) {
  return !swipeUsed && !peekedThisSession && !reducedMotion;
}

// ── storage ────────────────────────────────────────────────────────────────

function readFlag(store, key) {
  try { return store?.getItem(key) === '1'; } catch { return false; }
}
function writeFlag(store, key) {
  try { store?.setItem(key, '1'); } catch { /* storage unavailable */ }
}
const local = () => (typeof localStorage === 'undefined' ? null : localStorage);
const session = () => (typeof sessionStorage === 'undefined' ? null : sessionStorage);
const reducedMotion = () => { try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; } catch { return false; } };

export function markSwipeUsed() { writeFlag(local(), SWIPE_USED_KEY); cancelPeek(); }

// ── DOM wiring ─────────────────────────────────────────────────────────────

const swipeable = (card) => !!(card && card._openRailSwiped && card.querySelector(':scope > .ab-card-rail .ab-rail-btn'));

let docWired = false;
function wireDocumentOnce() {
  if (docWired || typeof document === 'undefined') return;
  docWired = true;
  // A TAP outside the swiped-open card closes it. A tap on the card itself (or its
  // actions) does not, and a scroll or drag anywhere is not a tap (it moves, or
  // the browser cancels the pointer), so scrolling the list leaves it open.
  let down = null;
  document.addEventListener('pointerdown', (e) => {
    down = e.isPrimary === false ? null : { x: e.clientX, y: e.clientY };
  }, true);
  document.addEventListener('pointercancel', () => { down = null; }, true);
  document.addEventListener('pointerup', (e) => {
    const d = down; down = null;
    if (!isTap(d, { x: e.clientX, y: e.clientY })) return;
    document.querySelectorAll('.ab-card.is-rail-swiped.is-rail-open').forEach((open) => {
      if (!open.contains(e.target)) open._closeRail?.();
    });
  }, true);
}

const wiredContainers = new WeakSet();
/** Touch swipe on every wired card in `container` (call after wireRailToggle). Idempotent per container. */
export function wireCardSwipe(container) {
  if (!container || typeof document === 'undefined') return;
  container.classList.add('ab-swipe-list'); // the more glyph opens these cards with the same reveal (cards.js)
  if (wiredContainers.has(container)) return;
  wiredContainers.add(container);
  wireDocumentOnce();
  let s = null; // { card, sx, sy, start, openW, axis, mode, offset, wasOpen, samples, raf }

  const paint = () => {
    if (!s) return;
    s.raf = 0;
    s.card.style.setProperty('--swipe-x', `${s.offset}px`);
  };

  container.addEventListener('touchstart', (e) => {
    if (s || e.touches.length !== 1) return;
    const t = e.touches[0];
    if (!canStartAt(t.clientX) || isEdgeSwipeActive() || e.__edgeBack) return;
    const card = e.target.closest?.('.ab-card');
    if (!card || card.parentElement !== container || !swipeable(card)) return;
    const open = card.classList.contains('is-rail-open');
    const swiped = open && card.classList.contains('is-rail-swiped');
    const openW = swipeOpenDistance(card);
    // Where the card is right now (it may still be settling), so the finger picks it up in place.
    const now = parseFloat(card.style.getPropertyValue('--swipe-x'));
    const at = swiped ? (Number.isFinite(now) ? now : -openW) : 0;
    s = {
      card, sx: t.clientX, sy: t.clientY, openW, axis: 'pending', raf: 0, wasOpen: swiped,
      // A rail opened by the more glyph on a wide layout (content narrowed, not translated) only closes on a swipe right.
      mode: open && !swiped ? 'close-only' : 'drag',
      start: at, offset: at,
      samples: [{ t: e.timeStamp || performance.now(), x: t.clientX }],
    };
  }, { passive: true });

  container.addEventListener('touchmove', (e) => {
    if (!s) return;
    const t = e.touches[0];
    const dx = t.clientX - s.sx, dy = t.clientY - s.sy;
    if (s.axis === 'pending') {
      s.axis = lockAxis(dx, dy);
      if (s.axis === 'pending') return;
      if (s.axis === 'vertical') { s = null; return; } // the page scrolls; this touch is not a swipe
      cancelPeek();
      if (s.mode === 'drag') {
        document.querySelectorAll('.ab-card.is-rail-open').forEach((o) => { if (o !== s.card) o._closeRail?.(); });
        const { card } = s;
        clearTimeout(card._swipeSettleTimer);
        if (card.classList.contains('is-swipe-settling')) {
          // Catch the card where the settle has it, then follow the finger from there.
          const tf = getComputedStyle(card).transform;
          const m = typeof DOMMatrixReadOnly === 'function' && tf && tf !== 'none' ? new DOMMatrixReadOnly(tf) : null;
          s.offset = m ? m.m41 : s.offset;
          s.start = s.offset - dx; // the next frame starts exactly where the card is
          card.style.setProperty('--swipe-x', `${s.offset}px`);
        }
        card.classList.remove('is-swipe-settling');
        card.classList.add('is-swipe-active', 'is-swipe-dragging');
      }
    }
    if (e.cancelable) e.preventDefault(); // horizontal: keep the page (and pull-to-refresh) still
    s.samples.push({ t: e.timeStamp || performance.now(), x: t.clientX });
    if (s.samples.length > 12) s.samples.shift();
    if (s.mode !== 'drag') return;
    s.offset = dragOffset(s.start, dx, s.openW);
    if (!s.raf) s.raf = requestAnimationFrame(paint);
  }, { passive: false });

  const end = (cancelled) => {
    if (!s) return;
    const x = s; s = null;
    if (x.raf) cancelAnimationFrame(x.raf);
    if (x.axis !== 'horizontal') return;
    const { card } = x;
    card.classList.remove('is-swipe-dragging');
    const v = velocityOf(x.samples);
    if (x.mode === 'close-only') {
      if (!cancelled && (v >= SWIPE.FLICK_PX_PER_MS || x.samples[x.samples.length - 1].x - x.sx > x.openW / 2)) card._closeRail?.();
      return;
    }
    card.style.setProperty('--swipe-x', `${x.offset}px`);
    const open = cancelled ? x.wasOpen : shouldSnapOpen(x.offset, v, x.openW, x.wasOpen);
    if (open) {
      markSwipeUsed();
      if (!card.classList.contains('is-rail-open')) card._openRailSwiped();
      settleSwipe(card, -x.openW);
    } else if (card.classList.contains('is-rail-open')) {
      card._closeRail(); // slides back and leaves swipe mode
    } else {
      settleSwipe(card, 0, () => { if (!card.classList.contains('is-rail-open')) endSwipeMode(card); });
    }
  };
  container.addEventListener('touchend', () => end(false), { passive: true });
  container.addEventListener('touchcancel', () => end(true), { passive: true });
}

// ── peek ───────────────────────────────────────────────────────────────────

let peek = null; // { io, timer, anims, card }
export function cancelPeek() {
  if (!peek) return;
  const p = peek; peek = null;
  p.io?.disconnect();
  clearTimeout(p.timer);
  p.anims?.forEach((a) => a.cancel());
  if (p.card && p.anims) endSwipeMode(p.card);
}

/**
 * PEEK.DELAY_MS after the first card is fully on screen (and the page is
 * visible), slide the whole card PEEK.DISTANCE_PX left to show the rail's edge,
 * then spring back. Once per session; never again once the member has swiped.
 */
export function peekFirstCardOnce(container) {
  if (!container || typeof IntersectionObserver === 'undefined' || typeof Element === 'undefined' || typeof Element.prototype.animate !== 'function') return;
  if (!shouldPeek({ swipeUsed: readFlag(local(), SWIPE_USED_KEY), peekedThisSession: readFlag(session(), PEEK_SESSION_KEY), reducedMotion: reducedMotion() })) return;
  const first = () => {
    const card = container.querySelector(':scope > .ab-card');
    return swipeable(card) ? card : null;
  };
  const target = first();
  if (!target) return;
  if (peek) {
    // Still waiting: follow the first card if a re-render replaced it.
    if (peek.io && peek.card !== target) { peek.io.unobserve(peek.card); peek.card = target; peek.io.observe(target); }
    return;
  }
  peek = { card: target };
  const run = () => {
    if (!peek) return;
    const card = first();
    if (!card || document.visibilityState !== 'visible' || document.querySelector('.ab-card.is-rail-open, .ab-card.is-swipe-active')
      || !shouldPeek({ swipeUsed: readFlag(local(), SWIPE_USED_KEY), peekedThisSession: readFlag(session(), PEEK_SESSION_KEY), reducedMotion: reducedMotion() })) {
      peek = null; return;
    }
    writeFlag(session(), PEEK_SESSION_KEY);
    peek.card = card;
    card.classList.add('is-swipe-active');
    const d = -PEEK.DISTANCE_PX;
    // Out with an ease-out, back with a small spring overshoot.
    const frames = [
      { transform: 'translate3d(0,0,0)', easing: 'cubic-bezier(.25,.8,.35,1)' },
      { transform: `translate3d(${d}px,0,0)`, offset: 0.4, easing: 'cubic-bezier(.45,0,.4,1)' },
      { transform: 'translate3d(3px,0,0)', offset: 0.78, easing: 'ease-out' },
      { transform: 'translate3d(0,0,0)' },
    ];
    peek.anims = [card.animate(frames, { duration: PEEK.DURATION_MS })];
    const p = peek;
    Promise.all(p.anims.map((a) => a.finished)).then(() => {
      if (peek !== p) return;
      peek = null;
      p.anims.forEach((a) => a.cancel());
      if (!card.classList.contains('is-rail-open')) endSwipeMode(card);
    }, () => { /* cancelled */ });
  };
  peek.io = new IntersectionObserver((entries) => {
    if (!peek || !entries.some((e) => e.isIntersecting && e.intersectionRatio >= 0.9) || document.visibilityState !== 'visible') return;
    peek.io.disconnect(); peek.io = null;
    // After the delay, wait two frames so the peek starts on a painted list.
    peek.timer = setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(run)), PEEK.DELAY_MS);
  }, { threshold: [0.9] });
  peek.io.observe(target);
}

if (typeof window !== 'undefined') window.addEventListener('app-logout-triggered', cancelPeek);
