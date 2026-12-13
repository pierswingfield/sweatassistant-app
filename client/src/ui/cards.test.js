import { describe, it, expect } from 'vitest';
import { cleanClassName, getDiscipline, SVG_PATHS, seatNoun } from './cards.js';

it('has a distinct plus glyph for guest-booking actions', () => {
  expect(SVG_PATHS.plus).toContain('M8 3v10');
});

describe('cleanClassName (U1-11)', () => {
  it("JAB: `discipline` is the full class_type.name, so the head 'TRAIN' is dropped", () => {
    const n = 'TRAIN - Upper (Focus)';
    expect(cleanClassName(n, n)).toBe('Upper (Focus)');
    expect(cleanClassName(n, 'TRAIN')).toBe('Upper (Focus)');
    expect(cleanClassName('TRAIN - Full Body Conditioning', 'TRAIN - Full Body Conditioning')).toBe('Full Body Conditioning');
    expect(cleanClassName('TRAIN – Core & Glutes', 'train')).toBe('Core & Glutes');
  });

  it('JAB: no separator at all', () => {
    expect(cleanClassName('BOXING Core & Power', 'BOXING Core & Power')).toBe('Core & Power');
  });

  it("Psycle: 'DISCIPLINE: name' and case-insensitive matches", () => {
    expect(cleanClassName('Ride: Signature 45', 'Ride')).toBe('Signature 45');
    expect(cleanClassName('RECOVERY (Members)', 'Recovery')).toBe('Recovery (Members)');
    expect(cleanClassName('barre - Burn', 'BARRE')).toBe('Burn');
  });

  it('does not strip arbitrary dashes or a prefix that is not the discipline', () => {
    expect(cleanClassName('Upper - Lower Split', 'TRAIN')).toBe('Upper - Lower Split');
    expect(cleanClassName('Pilates - Core', 'RIDE')).toBe('Pilates - Core');
    expect(cleanClassName('Full Body - Fast', 'Ride')).toBe('Full Body - Fast');
  });

  it('removes decorative leading separators, including after the discipline', () => {
    expect(cleanClassName('LAGREE | Lagree & Free Shake (Signature 50)', 'Lagree')).toBe('Lagree & Free Shake (Signature 50)');
    expect(cleanClassName('\u00a0 | | – \u2003| Signature 45', 'Ride')).toBe('Signature 45');
    expect(cleanClassName('Ride｜ | Signature 45', 'Ride')).toBe('Signature 45');
    expect(cleanClassName('Ride - | — Signature 45', 'Ride')).toBe('Signature 45');
  });

  it('preserves meaningful initial punctuation and internal separators', () => {
    for (const name of ['#1 Ride', '“Flow” & Focus', '(Members) Flow', '-5 Challenge', 'Ride | Flow', 'Core - Lower', 'A: B']) {
      expect(cleanClassName(name)).toBe(name);
    }
    expect(cleanClassName('Ride: #1 Challenge', 'Ride')).toBe('#1 Challenge');
    expect(cleanClassName(' | “Flow” | Focus', '')).toBe('“Flow” | Focus');
  });

  it('never blanks a name or leaves a bare number', () => {
    expect(cleanClassName('BOXING', 'BOXING')).toBe('Boxing');
    expect(cleanClassName('Barre 55', 'Barre')).toBe('Barre 55');
    expect(cleanClassName('', 'TRAIN')).toBe('');
  });
});

describe('JAB Recovery discipline label (U6-12)', () => {
  it('normalises the member-qualified provider discipline to Recovery', () => {
    expect(getDiscipline('RECOVERY (Members)').label).toBe('Recovery');
  });
});

describe('getDiscipline & passesDisciplineFilter (Pilates vs Reformer)', () => {
  it('differentiates Pilates and Reformer labels while sharing the reformer key/icon', async () => {
    const { getDiscipline } = await import('./cards.js');
    const pil = getDiscipline('Pilates');
    expect(pil.label).toBe('Pilates');
    expect(pil.key).toBe('reformer');
    expect(pil.icon).toBe('reformer');

    const ref = getDiscipline('Reformer');
    expect(ref.label).toBe('Reformer');
    expect(ref.key).toBe('reformer');
    expect(ref.icon).toBe('reformer');
  });

  it('treats Pilates and Reformer as semantically equivalent for filtering', async () => {
    const { passesDisciplineFilter } = await import('./cards.js');
    expect(passesDisciplineFilter(['Pilates'], 'Pilates')).toBe(true);
    expect(passesDisciplineFilter(['Pilates'], 'Reformer')).toBe(true);
    expect(passesDisciplineFilter(['Reformer'], 'Pilates')).toBe(true);
    expect(passesDisciplineFilter(['Reformer'], 'Reformer')).toBe(true);
    expect(passesDisciplineFilter(['Ride'], 'Pilates')).toBe(false);
    expect(passesDisciplineFilter(['Ride'], 'Reformer')).toBe(false);
  });

  it('labels Lagree separately and keeps it distinct from Reformer/Pilates', async () => {
    const { getDiscipline, passesDisciplineFilter } = await import('./cards.js');
    const lag = getDiscipline('Lagree');
    expect(lag.label).toBe('Lagree');
    expect(lag.key).toBe('reformer');

    expect(passesDisciplineFilter(['Lagree'], 'Lagree')).toBe(true);
    expect(passesDisciplineFilter(['Lagree'], 'Reformer')).toBe(false);
    expect(passesDisciplineFilter(['Lagree'], 'Pilates')).toBe(false);
    expect(passesDisciplineFilter(['Reformer'], 'Lagree')).toBe(false);
    expect(passesDisciplineFilter(['Pilates'], 'Lagree')).toBe(false);
  });
});

describe('action rail state', () => {
  it('is a quiet glyph named by its aria-label, on a studio-cancelled card too (D8)', async () => {
    const { wireRailToggle } = await import('./cards.js');
    const c = document.createElement('div'); c.id = 'cancelled-test'; document.body.appendChild(c);
    c.innerHTML = '<div class="ab-card is-studio-cancelled" data-event-id="9" data-gym="g"><div class="ab-card-footer"></div><div class="ab-card-rail"><button class="ab-rail-btn"></button></div></div>';
    wireRailToggle(c);
    const t = c.querySelector('.ab-rail-toggle');
    expect(t.textContent).toBe('');
    expect(t.querySelector('svg[width="20"]')).not.toBeNull();
    expect(t.getAttribute('aria-label')).toBe('Show actions (edit or cancel)');
    expect(t.getAttribute('aria-label')).not.toMatch(/remove/i);
    c.remove();
  });

  it('preserves the same gym-qualified card across refresh and resets on logout', async () => {
    const { wireRailToggle, closeAllRails } = await import('./cards.js');
    closeAllRails();
    const container = document.createElement('div'); container.id = 'refresh-test'; document.body.appendChild(container);
    const paint = (gym = 'g') => {
      container.innerHTML = `<div class="ab-card" data-event-id="1" data-gym="${gym}"><div class="ab-card-footer"></div><div class="ab-card-rail"><button class="ab-rail-btn"></button></div></div>`;
      wireRailToggle(container);
    };
    paint(); container.querySelector('.ab-rail-toggle').click();
    paint();
    expect(container.querySelector('.ab-rail-toggle').getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('.ab-card-rail').hasAttribute('inert')).toBe(false);
    paint('other'); expect(container.querySelector('.is-rail-open')).toBeNull();
    paint(); expect(container.querySelector('.is-rail-open')).not.toBeNull();
    expect(closeAllRails()).toBe(1);
    paint(); expect(container.querySelector('.is-rail-open')).toBeNull();
    container.querySelector('.ab-rail-toggle').click();
    window.dispatchEvent(new Event('app-logout-triggered'));
    paint(); expect(container.querySelector('.is-rail-open')).toBeNull();
    container.remove();
  });
});

describe('JAB discipline glyphs and Fundamentals (WN-24)', () => {
  it('Train keeps its label and colour key but uses the dumbbell glyph', () => {
    expect(getDiscipline('TRAIN')).toEqual({ key: 'conditioning', label: 'Train', icon: 'strength' });
  });
  it('Fundamentals is one label with the boxing glyph', () => {
    expect(getDiscipline('Fundamentals')).toEqual({ key: 'boxing', label: 'Fundamentals', icon: 'boxing' });
    expect(getDiscipline('Beginners Fundamentals').label).toBe('Fundamentals');
  });
});

describe('concept aliases and glyphs', () => {
  it('Movement & Wellness shows in sentence case with the leaf glyph, in any casing', () => {
    for (const raw of ['MOVEMENT & WELLNESS', 'Movement & Wellness', 'Movement & wellness', 'Wellness']) {
      expect(getDiscipline(raw)).toEqual({ key: 'yoga', label: 'Wellness', icon: 'wellness' });
    }
  });
  it('JAB RESET reuses the yoga glyph', () => {
    for (const raw of ['RESET', 'Reset']) expect(getDiscipline(raw)).toEqual({ key: 'yoga', label: 'Reset', icon: 'yoga' });
  });
  it('At Home, Barre, Base, Endurance and Speed each get their own glyph and label', () => {
    expect(getDiscipline('At Home')).toEqual({ key: 'other', label: 'At home', icon: 'home' });
    expect(getDiscipline('BARRE')).toEqual({ key: 'barre', label: 'Barre', icon: 'barre' });
    expect(getDiscipline('Base')).toEqual({ key: 'strength', label: 'Base', icon: 'strength' });
    expect(getDiscipline('Endurance')).toEqual({ key: 'conditioning', label: 'Endurance', icon: 'conditioning' });
    expect(getDiscipline('Speed')).toEqual({ key: 'conditioning', label: 'Speed', icon: 'speed' });
  });
  it('new glyphs exist, and a class name that merely contains the words is not aliased', () => {
    ['wellness', 'home', 'speed'].forEach((g) => expect(SVG_PATHS[g]).toBeTruthy());
    expect(getDiscipline('BOXING Drills & Endurance').label).toBe('Boxing');
  });
});

describe('seatNoun (D6)', () => {
  it('uses the studio noun from the server when there is one', () => {
    expect(seatNoun('Barre', 'bike')).toBe('bike');
    expect(seatNoun('Ride', 'Mat')).toBe('mat');
    expect(seatNoun('Ride', ' ')).toBe('bike');
  });
  it('falls back unchanged: bike for cycle disciplines, spot for everything else', () => {
    expect(seatNoun('Ride')).toBe('bike');
    expect(seatNoun('Spin')).toBe('bike');
    expect(seatNoun('Barre')).toBe('spot');
    expect(seatNoun()).toBe('spot');
    expect(seatNoun('Barre', null)).toBe('spot');
  });
});

describe('KARVE Transformer discipline', () => {
  it('keeps the branded label with the reformer colour and icon', () => {
    expect(getDiscipline('Transformer')).toEqual({ key: 'reformer', label: 'Transformer', icon: 'reformer' });
  });
});
