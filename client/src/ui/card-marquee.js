// WN-16: a booking card's (and, since WN-5 follow-up, a timetable row's) class name that still overflows its line scrolls
// slowly so the whole name can be read (D9). Rules:
//  - starts START_DELAY_MS after the list last painted, moves at SPEED px/s,
//    holds HOLD_MS at the end, returns, rests REST_MS, runs RUNS times, then
//    rests truncated (ellipsis back);
//  - only names with scrollWidth > clientWidth move (`is-marquee`);
//  - transform only, on an inner span, via the Web Animations API, so nothing
//    around it reflows; measuring is one read pass, then one write pass;
//  - pauses while the name is off-screen or the page is hidden;
//  - never runs under prefers-reduced-motion;
//  - runs once per visit: renderBookings() calls newMarqueeVisit(), and a
//    background re-render (reconcileCards keeps the node) does not restart it.
import { escapeHtml } from './cards';

// My Bookings / Waitlist / Home cards, and the mobile timetable row.
const NAME_SELECTOR = '.ab-card-class, .app-mobile-class-name';
export const MARQUEE = { START_DELAY_MS: 3000, SPEED: 30, HOLD_MS: 2000, REST_MS: 1000, RUNS: 2 };

/** Markup for the class name: the inner span is what moves. */
export function classNameHtml(name) {
  return `<span class="ab-card-class-text">${escapeHtml(name)}</span>`;
}

let visit = 0;
const containers = new Set();
const states = new WeakMap();

export function newMarqueeVisit() { visit += 1; }

const reducedMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
const supported = () => typeof window !== 'undefined' && typeof IntersectionObserver !== 'undefined'
  && typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function';

function stateFor(container) {
  let st = states.get(container);
  if (!st) {
    st = { timer: null, anims: new Map(), io: null };
    st.io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        e.target._mqIn = e.isIntersecting;
        syncPlay(st, e.target);
      }
    });
    states.set(container, st);
    containers.add(container);
  }
  return st;
}

function syncPlay(st, el) {
  const anim = st.anims.get(el);
  if (!anim) return;
  if (el._mqIn && document.visibilityState === 'visible') {
    el.classList.add('is-marquee');
    anim.play();
  } else {
    anim.pause();
  }
}

function stop(st, el) {
  const anim = st.anims.get(el);
  if (anim) anim.cancel();
  st.anims.delete(el);
  st.io.unobserve(el);
  el.classList.remove('is-marquee');
}

function stopAll() {
  containers.forEach((c) => {
    const st = states.get(c);
    if (st) { clearTimeout(st.timer); Array.from(st.anims.keys()).forEach((el) => stop(st, el)); }
  });
}

function start(container, st) {
  if (reducedMotion() || !container.isConnected) return;
  // Drop animations whose card was replaced, and restart this visit's stale ones.
  Array.from(st.anims.keys()).forEach((el) => { if (!el.isConnected || el._mqVisit !== visit) stop(st, el); });
  const els = Array.from(container.querySelectorAll(NAME_SELECTOR))
    .filter((el) => el._mqVisit !== visit && el.firstElementChild?.classList.contains('ab-card-class-text'));
  // Read pass.
  const measured = els.map((el) => [el, el.clientWidth, el.scrollWidth - el.clientWidth]);
  // Write pass.
  for (const [el, width, over] of measured) {
    if (width === 0) continue; // not laid out (other view, hidden panel): try again on the next paint
    el._mqVisit = visit;
    if (over <= 1) continue;
    const move = (over / MARQUEE.SPEED) * 1000;
    const dur = move * 2 + MARQUEE.HOLD_MS + MARQUEE.REST_MS;
    const at = (ms) => ms / dur;
    const anim = el.firstElementChild.animate([
      { transform: 'translateX(0)', offset: 0, easing: 'ease-in-out' },
      { transform: `translateX(${-over}px)`, offset: at(move) },
      { transform: `translateX(${-over}px)`, offset: at(move + MARQUEE.HOLD_MS), easing: 'ease-in-out' },
      { transform: 'translateX(0)', offset: at(move * 2 + MARQUEE.HOLD_MS) },
      { transform: 'translateX(0)', offset: 1 },
    ], { duration: dur, iterations: MARQUEE.RUNS });
    anim.pause();
    anim.onfinish = () => stop(st, el);
    st.anims.set(el, anim);
    st.io.observe(el); // the first callback plays it if it is on screen
  }
}

/** Arm (or re-arm) the marquee for `container`, START_DELAY_MS from now. Call after every paint. */
export function scheduleCardMarquees(container) {
  if (!container || !supported() || reducedMotion()) return;
  const st = stateFor(container);
  clearTimeout(st.timer);
  st.timer = setTimeout(() => start(container, st), MARQUEE.START_DELAY_MS);
}

if (supported()) {
  document.addEventListener('visibilitychange', () => {
    containers.forEach((c) => {
      const st = states.get(c);
      if (st) st.anims.forEach((_, el) => syncPlay(st, el));
    });
  });
  const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  mq?.addEventListener?.('change', () => { if (mq.matches) stopAll(); });
  // A width change makes every measured distance stale; let those names rest truncated.
  let lastW = window.innerWidth;
  window.addEventListener('resize', () => {
    if (window.innerWidth === lastW) return;
    lastW = window.innerWidth;
    stopAll();
  });
}
