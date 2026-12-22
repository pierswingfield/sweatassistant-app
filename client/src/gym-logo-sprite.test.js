import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadWordmarkSprites, spriteRefFor } from './gym-logo-sprite.js';
import { wordmarkElement } from './ui/cards.js';

describe('square mark in the shared SVG sprite', () => {
  it('keeps the nested sprite viewport at the asset origin so it cannot clip the mark', async () => {
    const src = '/gyms/barrys-mark.svg?v=2';
    const svg = readFileSync(resolve(process.cwd(), 'public/gyms/barrys-mark.svg'), 'utf8');
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => ({ ok: true, text: async () => svg }));
    try {
      loadWordmarkSprites([{ wordmark: { mark: { src } } }]);
      await vi.waitFor(() => expect(spriteRefFor(src)).not.toBeNull());
      const ref = spriteRefFor(src);
      expect(ref.viewBox).toBe('0 0 16 16');
      const symbol = document.getElementById(ref.id);
      expect(symbol.getAttribute('viewBox')).toBe(ref.viewBox);
      expect(symbol.querySelector('path')).not.toBeNull();
      const holder = document.createElement('div');
      holder.innerHTML = wordmarkElement('test-mark', src);
      expect(holder.querySelector('svg').getAttribute('viewBox')).toBe(ref.viewBox);
      expect(holder.querySelector('use').getAttribute('href')).toBe(`#${ref.id}`);
    } finally { globalThis.fetch = originalFetch; }
  });
});

describe('KARVE and 1Rebel marks and wordmarks', () => {
  const read = (f) => readFileSync(resolve(process.cwd(), 'public/gyms', f), 'utf8');
  // Glyph height in the original artwork; the 1:1 circle must leave comfortable padding around it.
  const squares = [['karve-mark-square.svg', 14], ['1rebel-mark-square.svg', 26]];

  it.each(squares)('%s is a zero-origin square with the glyph centred at 50-70%% of the side', (file, glyphH) => {
    const svg = read(file);
    const m = svg.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
    expect(m).not.toBeNull();
    expect(m[1]).toBe(m[2]);
    const side = Number(m[1]);
    const ratio = glyphH / side;
    expect(ratio).toBeGreaterThanOrEqual(0.5);
    expect(ratio).toBeLessThanOrEqual(0.7);
    const t = svg.match(/translate\(([\d.]+) ([\d.]+)\)/);
    expect(Number(t[2])).toBeCloseTo((side - glyphH) / 2, 3);
  });

  it('the 1Rebel full wordmark paints white on every path, since the sprite drops root attributes', () => {
    const svg = read('1rebel-wordmark.svg');
    const paths = svg.match(/<path\b[^>]*>/g);
    expect(paths.length).toBeGreaterThan(1);
    for (const p of paths) expect(p).toMatch(/fill="#fff"/);
    expect(svg).not.toMatch(/currentColor/);
  });
});
