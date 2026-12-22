// A gym logo renders through ui/cards.js (square, half, full) and nowhere else, and the 1:1 form is
// sized by one CSS rule, so a gym looks the same on every surface that shows that form.
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { setGymCatalogue } from './gym-context.js';
import { gymBrand, gymSquareChip, gymDot } from './ui/cards.js';

const { GYMS } = createRequire(import.meta.url)(resolve(process.cwd(), '../server/gyms.config.js'));
const gyms = Object.values(GYMS);
const src = resolve(process.cwd(), 'src');
const OWNERS = ['ui/cards.js', 'gym-context.js', 'gym-logo-sprite.js', 'ui/gym-brand-fixture.js'];

beforeAll(() => setGymCatalogue(gyms.map((g) => ({ id: g.id, name: g.name, presentation: g.presentation }))));

describe('gym logos have one component per form', () => {
  it('no other module reads logo assets or names a logo file', () => {
    const offenders = readdirSync(src, { recursive: true })
      .filter((f) => f.endsWith('.js') && !f.endsWith('.test.js') && !OWNERS.includes(f))
      .filter((f) => /wordmark(\?)?\.(full|compact|mark)\b|\bwordmarkElement\(|['"`]\/gyms\//.test(readFileSync(join(src, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '')));
    expect(offenders).toEqual([]);
  });

  it('no stylesheet rule resizes the logo per location on a square plate', () => {
    const css = readFileSync(join(src, 'styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = css.match(/[^{}]+(?=\{)/g).map((s) => s.trim());
    expect(selectors.filter((s) => /\.(app-gym-mark|fr-gym-dot|app-hgb-logo)\b[^,]*\.gym-logo(?!.*is-(loaded|late|failed))/.test(s))).toEqual([]);
    expect(selectors.filter((s) => s.includes('.gym-logo--square'))).toEqual(['.gym-logo.gym-logo--square']);
  });

  it.each(gyms.map((g) => [g.id, g]))('%s: every square plate shows the same 1:1 asset', (id, gym) => {
    const { logo } = gymBrand(id, 'square');
    expect(logo).toContain(gym.presentation.wordmark.mark.src);
    expect(logo).toContain('gym-logo--square');
    expect(gymSquareChip(id)).toContain(logo);
    expect(gymDot(id)).toContain(logo);
  });

  it.each(gyms.map((g) => [g.id, g]))('%s: the 1:1 asset is a square frame', (_id, gym) => {
    const file = resolve(process.cwd(), 'public', gym.presentation.wordmark.mark.src.split('?')[0].slice(1));
    let w, h;
    if (file.endsWith('.png')) {
      const png = readFileSync(file);
      [w, h] = [png.readUInt32BE(16), png.readUInt32BE(20)];
    } else {
      [, w, h] = readFileSync(file, 'utf8').match(/viewBox="[\d.]+ [\d.]+ ([\d.]+) ([\d.]+)"/) || [];
    }
    expect(Number(w)).toBeGreaterThan(0);
    expect(w).toBe(h);
  });
});
