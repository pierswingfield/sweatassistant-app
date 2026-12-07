import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./edge-swipe-back.js', () => ({ EDGE_PX: 24, isEdgeSwipeActive: () => false }));

import {
  SWIPE, canStartAt, lockAxis, rubberBand, dragOffset, velocityOf, shouldSnapOpen, shouldPeek, isTap,
  wireCardSwipe, SWIPE_USED_KEY,
} from './card-swipe.js';
import { wireRailToggle, closeAllRails, swipeOpenDistance } from './cards.js';

describe('card swipe gesture logic', () => {
  it('leaves touches near the left edge to the back-swipe', () => {
    expect(canStartAt(5)).toBe(false);
    expect(canStartAt(24)).toBe(false);
    expect(canStartAt(25)).toBe(true);
    expect(canStartAt(200)).toBe(true);
  });

  it('locks the axis only after a few px, then by the dominant direction', () => {
    expect(lockAxis(3, 2)).toBe('pending');
    expect(lockAxis(-7, 7)).toBe('pending');
    expect(lockAxis(-12, 4)).toBe('horizontal');
    expect(lockAxis(4, 12)).toBe('vertical');
    expect(lockAxis(9, -9)).toBe('vertical'); // a diagonal is a scroll, never a swipe
    expect(lockAxis(SWIPE.AXIS_LOCK_PX, 0)).toBe('horizontal');
  });

  it('rubber-bands past either end with diminishing travel, never past one rail width', () => {
    expect(rubberBand(0, 58)).toBe(0);
    const a = rubberBand(20, 58), b = rubberBand(40, 58), c = rubberBand(4000, 58);
    expect(a).toBeGreaterThan(0);
    expect(a).toBeLessThan(20);
    expect(b - a).toBeLessThan(a); // each extra px moves less
    expect(c).toBeLessThan(58);
  });

  it('follows the finger between closed and open, resisting beyond', () => {
    expect(dragOffset(0, -30, 58)).toBe(-30);
    expect(dragOffset(-58, 20, 58)).toBe(-38);
    expect(dragOffset(0, -58, 58)).toBe(-58);
    const past = dragOffset(0, -100, 58);
    expect(past).toBeLessThan(-58);
    expect(past).toBeGreaterThan(-100);
    const right = dragOffset(0, 40, 58);
    expect(right).toBeGreaterThan(0);
    expect(right).toBeLessThan(40);
  });

  it('measures velocity over the recent window only', () => {
    expect(velocityOf([{ t: 0, x: 100 }])).toBe(0);
    expect(velocityOf([{ t: 0, x: 100 }, { t: 50, x: 80 }, { t: 100, x: 60 }])).toBeCloseTo(-0.4);
    // An old slow start does not dilute a late flick.
    expect(velocityOf([{ t: 0, x: 200 }, { t: 500, x: 195 }, { t: 540, x: 175 }, { t: 560, x: 165 }])).toBeCloseTo(-0.5);
  });

  it('a flick after a little travel wins; otherwise opening needs most of the way and closing half', () => {
    expect(shouldSnapOpen(-24, -0.6, 64)).toBe(true); // a short fast flick left opens
    expect(shouldSnapOpen(-10, -0.6, 64)).toBe(false); // ...but not a twitch: too little travel to commit
    expect(shouldSnapOpen(-55, 0.6, 64)).toBe(false); // flick right closes even when nearly open
    expect(shouldSnapOpen(-32, 0, 64)).toBe(false); // half way is not enough to open
    expect(shouldSnapOpen(-40, 0, 64)).toBe(true); // past OPEN_COMMIT opens
    expect(shouldSnapOpen(-40, 0, 64, true)).toBe(true); // an open card dragged a little right stays open
    expect(shouldSnapOpen(-28, 0, 64, true)).toBe(false); // ...and closes past half way
    expect(shouldSnapOpen(-40, 0.6, 64, true)).toBe(false); // a flick right after some travel closes it
    expect(shouldSnapOpen(-60, 0.6, 64, true)).toBe(true); // a twitch on an open card does not
  });

  it('a tap is a pointer that barely moved; a scroll is not', () => {
    expect(isTap({ x: 10, y: 10 }, { x: 14, y: 12 })).toBe(true);
    expect(isTap({ x: 10, y: 10 }, { x: 10, y: 40 })).toBe(false);
    expect(isTap(null, { x: 10, y: 10 })).toBe(false);
  });

  it('peeks once per session, never after a swipe or under reduced motion', () => {
    expect(shouldPeek({ swipeUsed: false, peekedThisSession: false, reducedMotion: false })).toBe(true);
    expect(shouldPeek({ swipeUsed: true, peekedThisSession: false, reducedMotion: false })).toBe(false);
    expect(shouldPeek({ swipeUsed: false, peekedThisSession: true, reducedMotion: false })).toBe(false);
    expect(shouldPeek({ swipeUsed: false, peekedThisSession: false, reducedMotion: true })).toBe(false);
  });
});

describe('card swipe wiring', () => {
  afterEach(() => { closeAllRails(); document.body.replaceChildren(); localStorage.clear(); });

  const mount = () => {
    const list = document.createElement('div');
    list.id = 'app-bookings-list';
    list.innerHTML = ['a', 'b'].map((id) => `<div class="ab-card" data-gym="g" data-event-id="${id}">
      <div class="ab-card-gym-rail"></div>
      <div class="ab-card-main"><div class="ab-card-footer"></div></div>
      <div class="ab-card-rail"><button class="ab-rail-btn danger">Cancel</button></div></div>`).join('');
    document.body.append(list);
    wireRailToggle(list);
    wireCardSwipe(list);
    return list;
  };
  const touch = (el, type, x, y, t) => {
    const ev = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'touches', { value: type === 'touchend' ? [] : [{ clientX: x, clientY: y }] });
    Object.defineProperty(ev, 'timeStamp', { value: t });
    el.dispatchEvent(ev);
    return ev;
  };

  it('a left flick opens the card through the shared open state and remembers the swipe', () => {
    const list = mount();
    const [card] = list.children;
    touch(card, 'touchstart', 300, 100, 0);
    const move = touch(card, 'touchmove', 270, 102, 30);
    expect(move.defaultPrevented).toBe(true);
    touch(card, 'touchmove', 230, 102, 60);
    touch(card, 'touchend', 0, 0, 70);
    expect(card.classList.contains('is-rail-open')).toBe(true);
    expect(card.classList.contains('is-rail-swiped')).toBe(true);
    expect(card.querySelector('.ab-card-rail').hasAttribute('inert')).toBe(false);
    expect(localStorage.getItem(SWIPE_USED_KEY)).toBe('1');
  });

  it('a vertical move gives the touch back to the page', () => {
    const list = mount();
    const [card] = list.children;
    touch(card, 'touchstart', 300, 100, 0);
    expect(touch(card, 'touchmove', 302, 130, 30).defaultPrevented).toBe(false);
    expect(touch(card, 'touchmove', 200, 140, 60).defaultPrevented).toBe(false);
    touch(card, 'touchend', 0, 0, 70);
    expect(card.classList.contains('is-rail-open')).toBe(false);
    expect(card.classList.contains('is-swipe-active')).toBe(false);
  });

  it('ignores a swipe that starts in the left edge zone', () => {
    const list = mount();
    const [card] = list.children;
    touch(card, 'touchstart', 10, 100, 0);
    expect(touch(card, 'touchmove', 80, 100, 30).defaultPrevented).toBe(false);
    touch(card, 'touchend', 0, 0, 40);
    expect(card.classList.contains('is-swipe-active')).toBe(false);
  });

  const pointer = (el, type, x, y) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));
  const tap = (el, x = 50, y = 50) => { pointer(el, 'pointerdown', x, y); pointer(el, 'pointerup', x, y); };
  const swipeOpen = (card) => {
    touch(card, 'touchstart', 300, 100, 0);
    touch(card, 'touchmove', 260, 100, 20);
    touch(card, 'touchend', 0, 0, 30);
  };

  it('only one card is open at a time, and a tap elsewhere closes it', () => {
    const list = mount();
    const [a, b] = list.children;
    swipeOpen(a);
    swipeOpen(b);
    expect(a.classList.contains('is-rail-open')).toBe(false);
    expect(b.classList.contains('is-rail-open')).toBe(true);
    tap(document.body);
    expect(b.classList.contains('is-rail-open')).toBe(false);
  });

  it('a slow drag short of most of the way springs back closed', () => {
    const list = mount();
    const [card] = list.children;
    touch(card, 'touchstart', 300, 100, 0);
    touch(card, 'touchmove', 290, 100, 200);
    touch(card, 'touchmove', 270, 100, 400); // 30px of 64, slowly
    touch(card, 'touchend', 0, 0, 600);
    expect(card.classList.contains('is-rail-open')).toBe(false);
  });

  it('an open card stays open through a tap on it and through scrolling', () => {
    const list = mount();
    const [a, b] = list.children;
    swipeOpen(a);
    tap(a.querySelector('.ab-card-main'));
    expect(a.classList.contains('is-rail-open')).toBe(true);
    // A scroll that starts on another card: the pointer moves (or is cancelled), so it is no tap.
    pointer(b, 'pointerdown', 100, 100);
    touch(b, 'touchstart', 100, 100, 0);
    touch(b, 'touchmove', 102, 140, 20);
    pointer(b, 'pointerup', 102, 160);
    touch(b, 'touchend', 0, 0, 30);
    pointer(b, 'pointerdown', 100, 100);
    b.dispatchEvent(new MouseEvent('pointercancel', { bubbles: true }));
    pointer(b, 'pointerup', 100, 100);
    expect(a.classList.contains('is-rail-open')).toBe(true);
  });

  it('a swipe right on an open card drags it closed from where it is', () => {
    const list = mount();
    const [card] = list.children;
    swipeOpen(card);
    expect(swipeOpenDistance(card)).toBe(64); // rail 58 + gap 6 (the CSS fallbacks in jsdom)
    // A touch on the open card does not close it; the drag starts from the open position,
    // so a slow 20px nudge right leaves it open (from 0 it would have closed)...
    pointer(card, 'pointerdown', 200, 100);
    touch(card, 'touchstart', 200, 100, 1000);
    expect(card.classList.contains('is-rail-open')).toBe(true);
    touch(card, 'touchmove', 210, 100, 1200);
    touch(card, 'touchmove', 220, 100, 1400);
    touch(card, 'touchend', 0, 0, 1600);
    expect(card.classList.contains('is-rail-open')).toBe(true);
    // ...and a longer swipe right drags it closed.
    touch(card, 'touchstart', 200, 100, 2000);
    touch(card, 'touchmove', 210, 100, 2200);
    touch(card, 'touchmove', 250, 100, 2400);
    touch(card, 'touchend', 0, 0, 2600);
    expect(card.classList.contains('is-rail-open')).toBe(false);
  });

  it('the more glyph opens the same swipe reveal and closes it again', () => {
    const list = mount();
    const [card] = list.children;
    const more = card.querySelector('.ab-rail-toggle');
    more.click();
    expect(card.classList.contains('is-rail-open')).toBe(true);
    expect(card.classList.contains('is-rail-swiped')).toBe(true);
    expect(card.classList.contains('is-swipe-active')).toBe(true);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    more.click();
    expect(card.classList.contains('is-rail-open')).toBe(false);
    expect(more.getAttribute('aria-expanded')).toBe('false');
  });
});
