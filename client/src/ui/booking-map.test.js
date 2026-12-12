// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { bookingMapLayout, mountBookingMap } from './booking-map.js';

const wide = Array.from({ length: 40 }, (_, i) => ({ id: String(i), x: i % 10 + (i % 10 >= 5 ? 1 : 0), y: Math.floor(i / 10) }));
const opts = { boxW: 370, mobile: true };

it('turns a wide room on mobile, leaving labels upright, source rows and identifiers intact', () => {
  const { fit, displaySlots, frontSide } = bookingMapLayout(wide, { ...opts, front: 'top' });
  expect(fit.scrolls).toBe(false);
  expect(frontSide).toBe('right');
  expect(displaySlots[0].x).toBe(displaySlots[1].x);
  expect(displaySlots[1].y).toBeGreaterThan(displaySlots[0].y);
  expect(displaySlots[1]).toMatchObject({ id: '1', sourceY: 0 });
  expect(wide[1]).toEqual({ id: '1', x: 1, y: 0 });
  expect(bookingMapLayout(wide, { ...opts, mobile: false }).fit.scrolls).toBe(true);
});

it('closes excess space between staggered banks and preserves separate hit targets', () => {
  const staggered = [{x:0,y:0},{x:75,y:0},{x:150,y:0},{x:37.5,y:55},{x:112.5,y:55},
    ...[270,350,430].flatMap(x => Array.from({length:10}, (_,i)=>({x,y:i*44})))];
  const { displaySlots, fit } = bookingMapLayout(staggered, opts);
  expect(fit.scrolls).toBe(false);
  expect(displaySlots[0].y).toBe(displaySlots[1].y);
  for (const [i, a] of displaySlots.entries()) for (const b of displaySlots.slice(i+1)) {
    expect(Math.max(Math.abs(a.x-b.x), Math.abs(a.y-b.y)) * fit.scale).toBeGreaterThanOrEqual(43.99);
  }
});

it('keeps a zoomable viewport for a room too wide in either orientation', () => {
  const box = document.createElement('div');
  document.createElement('section').appendChild(box);
  const grid = wide.flatMap(p => [p, { ...p, y: p.y + 4 }]);
  const map = mountBookingMap(box, grid, [], { ...opts, boxW: 300 });
  expect(map.fit.scrolls).toBe(true);
  expect(map.floorContainer.__mapViewport).toBeDefined();
});

it('uses the same orientation for booking, preference modes and summary previews', () => {
  for (const mode of [{ rowGroups: true }, { summary: true }]) {
    const { displaySlots } = bookingMapLayout(wide, { ...opts, ...mode });
    expect(displaySlots[0].x).toBe(displaySlots[1].x);
    expect(displaySlots[1].y).toBeGreaterThan(displaySlots[0].y);
  }
});
