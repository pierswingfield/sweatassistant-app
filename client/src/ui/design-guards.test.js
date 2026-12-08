// Source-scan guards for the design refresh (Documentation/Workstreams/design-refresh).
// Each guard reads the real source files; prove a guard can fail by adding one offender.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const INDEX_HTML = join(SRC, '..', 'index.html');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const files = walk(SRC).filter((f) => /\.(css|js)$/.test(f) && !/\.test\.js$/.test(f));
const read = (f) => readFileSync(f, 'utf8');
const lineOf = (text, idx) => text.slice(0, idx).split('\n').length;

describe('design tokens (R0)', () => {
  it('every var(--x) without a fallback is defined in CSS or set from JS', () => {
    const sources = [...files, INDEX_HTML].map((f) => ({ f, text: read(f) }));
    const defined = new Set();
    for (const { text } of sources) {
      for (const m of text.matchAll(/(?<![\w-])(--[\w-]+)\s*:/g)) defined.add(m[1]);
      // setProperty('--x', ...) and quoted names
      for (const m of text.matchAll(/['"`](--[\w-]+)['"`]/g)) defined.add(m[1]);
    }
    const offenders = [];
    for (const { f, text } of sources) {
      for (const m of text.matchAll(/var\(\s*(--[\w-]+)(\s*\$\{)?\s*([,)])?/g)) {
        if (m[2]) continue; // dynamic name, e.g. var(--gym-${id}-ink)
        if (m[3] === ',') continue; // has a fallback
        if (!defined.has(m[1])) offenders.push(`${f.slice(SRC.length + 1)}:${lineOf(text, m.index)} ${m[1]}`);
      }
    }
    expect(offenders, `undefined tokens used without a fallback:\n${offenders.join('\n')}`).toEqual([]);
  });

  it('the new R0 tokens exist in dark and both light paths', () => {
    const css = read(join(SRC, 'styles.css'));
    for (const t of ['--text-disabled', '--on-danger', '--info-ink']) {
      expect((css.match(new RegExp(`(?<![\\w-])${t}\\s*:`, 'g')) || []).length, t).toBeGreaterThanOrEqual(3);
    }
    for (const t of ['--text-display', '--press-dim', '--row-booked', '--row-waitlist']) {
      expect(css, t).toMatch(new RegExp(`(?<![\\w-])${t}\\s*:`));
    }
  });

  it('the retired tokens are gone', () => {
    const dead = ['auto-not-scheduled', 'on-auto-not-scheduled', 'buy-credits-bg', 'on-buy-credits', 'feat-waitlist', 'font-mono', 'fs-stat', 'gap-element', 'gap-section', 'pad-card', 'glass-bg', 'glass-blur', 'glass-edge', 'page-solid', 'space-10', 'space-filter', 'space-panel',
      'on-accent', 'on-accent-button', 'accent-btn-bg', 'cta-book', 'page-title-size', 'header-solid-bg'];
    const text = files.map(read).join('\n');
    const alive = dead.filter((d) => new RegExp(`(?<![\\w-])--${d}(?![\\w-])`).test(text));
    expect(alive).toEqual([]);
  });
});

describe('quick wins (S2)', () => {
  const css = () => read(join(SRC, 'styles.css'));

  it('.app-setup-link inherits the app font (it rendered in Arial)', () => {
    const rule = css().match(/(?<![\w-])\.app-setup-link\s*\{[^}]*\}/);
    expect(rule, '.app-setup-link rule').not.toBeNull();
    expect(rule[0]).toMatch(/font:\s*inherit/);
  });

  it('.app-input has a base rule with the .tm-input values', () => {
    const rule = css().match(/#app-helper-container \.app-input\s*\{[^}]*\}/);
    expect(rule, 'base .app-input rule').not.toBeNull();
    for (const v of ['border-radius: var(--radius-control', 'background: var(--surface-inset)', 'border: 1px solid var(--border-strong)', 'font: 400 16px var(--font-sans)']) expect(rule[0]).toContain(v);
  });

  it('Auto-Book says "Nothing queued" once: the idle banner hides its label and status line', () => {
    const ab = read(join(SRC, 'ui', 'autobook.js'));
    expect(ab.match(/COPY\.autoBook\.nothingQueued/g) || []).toHaveLength(1);
    expect(ab).toMatch(/classList\.toggle\('is-idle'/);
    const idle = css().match(/\.ab-banner\.is-idle \.ab-banner-label,[^{]*\.ab-banner\.is-idle \.ab-banner-status\s*\{\s*display:\s*none/);
    expect(idle, 'idle banner hides label and status').not.toBeNull();
  });
});

describe('type floor and case (S3, D3)', () => {
  const sources = () => files.map((f) => ({ f, text: read(f) }));
  const rel = (f) => f.slice(SRC.length + 1);

  it('no font-size or font shorthand below 12px (CSS and inline JS styles)', () => {
    const offenders = [];
    for (const { f, text } of sources()) {
      for (const m of text.matchAll(/font-size:\s*(\d+(?:\.\d+)?)(px|em|rem)\b/g)) {
        const v = parseFloat(m[1]);
        const px = m[2] === 'px' ? v : v * 16;
        // em is relative to an unknown parent, so only rem and px are checked for size
        if (m[2] === 'em' ? v < 1 : px < 12) offenders.push(`${rel(f)}:${lineOf(text, m.index)} ${m[0]}`);
      }
      for (const m of text.matchAll(/font:\s*(?:[a-z]+\s+)*\d+\s+(\d+(?:\.\d+)?)px/g)) {
        if (parseFloat(m[1]) < 12) offenders.push(`${rel(f)}:${lineOf(text, m.index)} ${m[0]}`);
      }
    }
    expect(offenders, offenders.join('\n')).toEqual([]);
  });

  it('no text-transform: uppercase anywhere (sentence case)', () => {
    const offenders = [];
    for (const { f, text } of sources()) {
      for (const m of text.matchAll(/text-transform:\s*uppercase|textTransform\s*=\s*['"]uppercase/g)) offenders.push(`${rel(f)}:${lineOf(text, m.index)}`);
    }
    expect(offenders, offenders.join('\n')).toEqual([]);
  });
});
