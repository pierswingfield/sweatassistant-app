import { describe, it, expect } from 'vitest';
import { navNameLabel } from './nav-name.js';
import { lensBox } from '../nav-lens.js';

const fake = (t) => t.length * 6.2; // ~12px 700-weight width per char
describe('navNameLabel (R5c)', () => {
  it('keeps a name that fits its tab and shows "Me" for one that does not', () => {
    expect(navNameLabel('Jo', 72, fake)).toBe('Jo');
    expect(navNameLabel('Piers', 72, fake)).toBe('Piers');
    expect(navNameLabel('Alexandria', 72, fake)).toBe('Alexandria');
    expect(navNameLabel('Maximilian-Hugo', 72, fake)).toBe('Me');
  });
  it('shows the name while the tab has no width yet', () => {
    expect(navNameLabel('Maximilian-Hugo', 0, fake)).toBe('Maximilian-Hugo');
  });
});

describe('lensBox (R5c)', () => {
  it('covers the label with 12px each side, centred, and stays inside the nav', () => {
    const b = lensBox(88, 72, 57, 366); // Timetable
    expect(b.w).toBe(81);
    expect(b.x).toBeCloseTo(88 + (72 - 81) / 2);
    expect(lensBox(0, 72, 18, 366).w).toBe(56);       // never narrower than 56
    expect(lensBox(0, 72, 120, 366).w).toBe(84);      // never more than 12px past the tab
    expect(lensBox(294, 72, 65, 372).x + lensBox(294, 72, 65, 372).w).toBeLessThanOrEqual(372);
  });
});
