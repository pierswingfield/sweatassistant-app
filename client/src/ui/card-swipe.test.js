import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./edge-swipe-back.js', () => ({ EDGE_PX: 24, isEdgeSwipeActive: () => false }));

import {
  SWIPE, canStartAt, lockAxis, rubberBand, dragOffset, velocityOf, shouldSnapOpen, shouldPeek,
  wireCardSwipe, SWIPE_USED_KEY,
} from './card-swipe.js';
import { wireRailToggle, closeAllRails } from './cards.js';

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

  it('snaps by flick first, else by position', () => {
    expect(shouldSnapOpen(-10, -0.6, 58)).toBe(true); // short fast flick left opens
    expect(shouldSnapOpen(-55, 0.6, 58)).toBe(false); // flick right closes even when nearly open
    expect(shouldSnapOpen(-30, 0, 58)).toBe(true);
    expect(shouldSnapOpen(-28, 0.1, 58)).toBe(false);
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

  it('only one card is open at a time, and a tap elsewhere closes it', () => {
    const list = mount();
    const [a, b] = list.children;
    for (const card of [a, b]) {
      touch(card, 'touchstart', 300, 100, 0);
      touch(card, 'touchmove', 260, 100, 20);
      touch(card, 'touchend', 0, 0, 30);
    }
    expect(a.classList.contains('is-rail-open')).toBe(false);
    expect(b.classList.contains('is-rail-open')).toBe(true);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(b.classList.contains('is-rail-open')).toBe(false);
  });
});
