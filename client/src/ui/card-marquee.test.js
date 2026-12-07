// WN-16 / D9: only overflowing class names move, 3 s after paint, twice, never under
// reduced motion, once per visit. jsdom has no layout, IntersectionObserver or WAAPI,
// so widths, the observer and Element.animate are stubbed.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

let reduce = false;
let observed;
let animateCalls;

function card(over) {
  const el = document.createElement('span');
  el.className = 'ab-card-class';
  el.innerHTML = '<span class="ab-card-class-text">Name</span>';
  Object.defineProperty(el, 'clientWidth', { value: 200, configurable: true });
  Object.defineProperty(el, 'scrollWidth', { value: 200 + over, configurable: true });
  return el;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  reduce = false; observed = []; animateCalls = [];
  window.matchMedia = () => ({ matches: reduce, addEventListener() {}, removeEventListener() {} });
  globalThis.IntersectionObserver = class {
    constructor(cb) { this.cb = cb; }
    observe(el) { observed.push(el); this.cb([{ target: el, isIntersecting: true }]); }
    unobserve() {}
  };
  Element.prototype.animate = function (frames, opts) {
    const a = { frames, opts, playing: false, play() { this.playing = true; }, pause() { this.playing = false; }, cancel() {}, onfinish: null };
    animateCalls.push(a);
    return a;
  };
});
afterEach(() => { vi.useRealTimers(); delete Element.prototype.animate; });

describe('card marquee (WN-16)', () => {
  it('moves only an overflowing name, 3 s after paint, twice, at 30 px/s with a 2 s hold', async () => {
    const m = await import('./card-marquee.js');
    const list = document.createElement('div');
    const long = card(60); const short = card(0);
    list.append(long, short); document.body.appendChild(list);
    m.newMarqueeVisit();
    m.scheduleCardMarquees(list);
    vi.advanceTimersByTime(2999);
    expect(animateCalls).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(animateCalls).toHaveLength(1);
    const [a] = animateCalls;
    expect(a.opts.iterations).toBe(2);
    expect(a.frames[1].transform).toBe('translateX(-60px)');
    expect(a.opts.duration).toBe(2000 * 2 + 2000 + 1000); // 60px at 30px/s each way, hold, rest
    expect(a.playing).toBe(true);
    expect(long.classList.contains('is-marquee')).toBe(true);
    expect(short.classList.contains('is-marquee')).toBe(false);
    // A background re-render in the same visit does not restart it.
    m.scheduleCardMarquees(list);
    vi.advanceTimersByTime(3000);
    expect(animateCalls).toHaveLength(1);
    // Finishing puts the ellipsis back.
    a.onfinish();
    expect(long.classList.contains('is-marquee')).toBe(false);
    // The next visit runs it again.
    m.newMarqueeVisit();
    m.scheduleCardMarquees(list);
    vi.advanceTimersByTime(3000);
    expect(animateCalls).toHaveLength(2);
    list.remove();
  });

  it('never runs under prefers-reduced-motion', async () => {
    reduce = true;
    const m = await import('./card-marquee.js');
    const list = document.createElement('div');
    list.append(card(80)); document.body.appendChild(list);
    m.newMarqueeVisit();
    m.scheduleCardMarquees(list);
    vi.advanceTimersByTime(10000);
    expect(animateCalls).toHaveLength(0);
    list.remove();
  });
});
