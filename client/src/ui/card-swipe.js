// WN-17 follow-up: swipe a My Bookings card left to reveal its action rail (the
// same Edit / Guest / Cancel buttons the "more" glyph opens), and a one-time
// peek that teaches it.
//
// Drawing: while a card is in swipe mode (`is-swipe-active`) its rail sits
// absolutely at the right edge and the card's content (gym rail + main) is
// translated by --swipe-x over it (styles.css "card swipe"). The open state
// itself, one-open-at-a-time and every close path live in cards.js
// wireRailToggle (`_openRailSwiped`, `_closeRail`); this module only drives
// the finger and the peek. The "more" glyph stays the keyboard/accessible path.
//
// Gesture rules (pure helpers below, pinned by card-swipe.test.js):
//  - touches starting within EDGE_PX of the left edge are left to the iOS /
//    app edge back-swipe;
//  - the axis locks after AXIS_LOCK_PX: vertical lets the page scroll and the
//    card ignores the rest of the touch; horizontal takes the touch over;
//  - past the open or closed end the content rubber-bands;
//  - release snaps by velocity first (a flick), else by position (half way);
//  - swipe right, a tap on the card's content or a tap anywhere else closes.
import { endSwipeMode, settleSwipe } from './cards';
import { EDGE_PX, isEdgeSwipeActive } from './edge-swipe-back.js';

export const SWIPE = {
  AXIS_LOCK_PX: 8,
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

/** Content offset for a drag: start offset + finger travel, clamped to [-railW, 0] with rubber-banding past either end. */
export function dragOffset(startOffset, dx, railW) {
  const raw = startOffset + dx;
  if (raw > 0) return rubberBand(raw, railW);
  if (raw < -railW) return -railW - rubberBand(-railW - raw, railW);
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

/** Release decision: a flick wins (left opens, right closes); otherwise open if past half the rail. */
export function shouldSnapOpen(offset, velocity, railW, flick = SWIPE.FLICK_PX_PER_MS) {
  if (velocity <= -flick) return true;
  if (velocity >= flick) return false;
  return offset < -railW / 2;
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

const railWidthOf = (card) => parseFloat(getComputedStyle(card).getPropertyValue('--ab-rail-w')) || 58;
const swipeable = (card) => !!(card && card._openRailSwiped && card.querySelector(':scope > .ab-card-rail .ab-rail-btn'));
const contentOf = (card) => card.querySelectorAll(':scope > .ab-card-gym-rail, :scope > .ab-card-main');

let docWired = false;
function wireDocumentOnce() {
  if (docWired || typeof document === 'undefined') return;
  docWired = true;
  // A tap anywhere outside a swiped-open card's rail closes it. A tap on that
  // card's own content only closes it (the click does not also open things).
  document.addEventListener('pointerdown', (e) => {
    const open = document.querySelector('.ab-card.is-rail-swiped.is-rail-open');
    if (!open || open.querySelector(':scope > .ab-card-rail')?.contains(e.target)) return;
    if (open.contains(e.target)) {
      const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
      document.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => document.removeEventListener('click', swallow, true), 600);
    }
    open._closeRail?.();
  }, true);
}

const wiredContainers = new WeakSet();
/** Touch swipe on every wired card in `container` (call after wireRailToggle). Idempotent per container. */
export function wireCardSwipe(container) {
  if (!container || wiredContainers.has(container) || typeof document === 'undefined') return;
  wiredContainers.add(container);
  wireDocumentOnce();
  let s = null; // { card, sx, sy, start, railW, axis, mode, offset, samples, raf }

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
    if (swiped && card.querySelector(':scope > .ab-card-rail')?.contains(e.target)) return; // a tap on an action
    const railW = railWidthOf(card);
    s = {
      card, sx: t.clientX, sy: t.clientY, railW, axis: 'pending', raf: 0,
      // A rail opened by the more glyph (content narrowed, not translated) only closes on a swipe right.
      mode: open && !swiped ? 'close-only' : 'drag',
      start: swiped ? -railW : 0, offset: swiped ? -railW : 0,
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
        clearTimeout(s.card._swipeSettleTimer);
        s.card.classList.remove('is-swipe-settling');
        s.card.classList.add('is-swipe-active', 'is-swipe-dragging');
      }
    }
    if (e.cancelable) e.preventDefault(); // horizontal: keep the page (and pull-to-refresh) still
    s.samples.push({ t: e.timeStamp || performance.now(), x: t.clientX });
    if (s.samples.length > 12) s.samples.shift();
    if (s.mode !== 'drag') return;
    s.offset = dragOffset(s.start, dx, s.railW);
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
      if (!cancelled && (v >= SWIPE.FLICK_PX_PER_MS || x.samples[x.samples.length - 1].x - x.sx > x.railW / 2)) card._closeRail?.();
      return;
    }
    card.style.setProperty('--swipe-x', `${x.offset}px`);
    const open = !cancelled && shouldSnapOpen(x.offset, v, x.railW);
    if (open) {
      markSwipeUsed();
      if (!card.classList.contains('is-rail-open')) card._openRailSwiped();
      settleSwipe(card, -x.railW);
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
 * visible), slide its content PEEK.DISTANCE_PX left to show the rail's edge,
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
    peek.anims = Array.from(contentOf(card), (el) => el.animate(frames, { duration: PEEK.DURATION_MS }));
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
