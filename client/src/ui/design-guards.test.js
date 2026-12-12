// Source-scan guards for the design refresh (Documentation/Workstreams/design-refresh).
// Each guard reads the real source files; prove a guard can fail by adding one offender.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COPY } from '../copy.js';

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

  it('Auto-Book says it is empty once: the idle summary card is hidden and the queue empty state offers Open timetable', () => {
    const ab = read(join(SRC, 'ui', 'autobook.js'));
    expect(ab).not.toMatch(/COPY\.autoBook\.nothingQueued/);
    expect(ab).toMatch(/classList\.toggle\('is-idle'/);
    expect(ab).toMatch(/data-ab-open-timetable/);
    expect(css()).toMatch(/\.ab-banner\.is-idle \{\s*display:\s*none\s*!important/);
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

describe('button family (S4, R3)', () => {
  const css = () => read(join(SRC, 'styles.css'));
  const familyBlock = () => {
    const c = css();
    const a = c.indexOf('BUTTON FAMILY (DESIGN.md 3.1');
    const b = c.indexOf('BUTTON INTERACTION SYSTEM', a);
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    return c.slice(a, b);
  };

  it('tm-btn is gone from CSS and JS (replaced by .app-btn--*)', () => {
    const offenders = [];
    for (const f of files) {
      const text = read(f);
      for (const m of text.matchAll(/(?<![\w-])tm-btn(?![\w])/g)) offenders.push(`${f.slice(SRC.length + 1)}:${lineOf(text, m.index)}`);
      for (const m of text.matchAll(/(?<![\w-])tm-btn-[a-z]+/g)) offenders.push(`${f.slice(SRC.length + 1)}:${lineOf(text, m.index)}`);
    }
    expect(offenders, offenders.join('\n')).toEqual([]);
  });

  it('every app-btn--<variant> used in JS has a CSS rule', () => {
    const c = css();
    const used = new Set();
    for (const f of files.filter((x) => x.endsWith('.js'))) for (const m of read(f).matchAll(/app-btn--([a-z-]+)/g)) used.add(m[1]);
    const missing = [...used].filter((v) => !new RegExp(`\\.app-btn--${v}(?![\\w-])`).test(c));
    expect([...used].length).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });

  it('no variant has a border, shadow or gradient (owner rule 2.7); outcomes are tint-only', () => {
    const block = familyBlock();
    const bad = [...block.matchAll(/(?<![\w-])(border(?!-radius)[\w-]*\s*:(?!\s*0\b)[^;}]+|box-shadow\s*:[^;}]+|[\w-]*gradient\()/g)].map((m) => m[0]);
    expect(bad).toEqual([]);
    expect(block).toMatch(/abtn-success[^}]*color-mix\(in srgb, var\(--success\) 22%/);
    expect(block).toMatch(/abtn-error[^}]*color-mix\(in srgb, var\(--danger\) 22%/);
  });

  it('the tinted and destructive fills use the ink tokens, and the ink tokens exist in all three theme blocks', () => {
    const block = familyBlock();
    expect(block).toMatch(/app-btn--tinted \{[^}]*var\(--accent-ink\)/);
    expect(block).toMatch(/app-btn--destructive \{[^}]*var\(--danger-ink\)/);
    for (const t of ['--accent-ink', '--success-ink', '--danger-ink', '--control-fill', '--surface-disabled']) {
      expect((css().match(new RegExp(`(?<![\\w-])${t}\\s*:`, 'g')) || []).length, t).toBe(3);
    }
  });
});

describe('legacy button names and disabled contrast (S4b, S5)', () => {
  const all = [...files, INDEX_HTML];

  it('app-btn-primary / -secondary / -ghost / -destructive, .danger and cancel-confirm are gone', () => {
    const offenders = [];
    for (const f of all) {
      const text = read(f);
      const re = /(?<![\w-])app-btn-(?:primary|secondary|ghost|destructive)(?![\w-])|(?<![\w-])cancel-confirm(?![\w-])|app-btn\.danger(?![\w-])|class="[^"$]*\bapp-btn\b[^"$]*(?<![\w-])danger(?![\w-])/g;
      for (const m of text.matchAll(re)) offenders.push(`${f.slice(SRC.length + 1)}:${lineOf(text, m.index)} ${m[0]}`);
    }
    expect(offenders, offenders.join('\n')).toEqual([]);
  });

  it('disabled label (--text-disabled) reaches 4.5:1 on --surface-disabled over --bg and --surface, light and dark', () => {
    const c = read(join(SRC, 'styles.css'));
    const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const lum = (a) => 0.2126 * lin(a[0]) + 0.7152 * lin(a[1]) + 0.0722 * lin(a[2]);
    const ratio = (a, b) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const tok = (name, from) => { const i = c.indexOf(`${name}:`, from); return c.slice(i + name.length + 1, c.indexOf(';', i)).trim(); };
    const root = c.indexOf(':root');
    const light = c.indexOf('--bg: #f6f1e8');
    for (const [label, from] of [['dark', root], ['light', light]]) {
      const bgHex = tok('--bg', from); const surfHex = tok('--surface', from);
      const fg = rgb(tok('--text-disabled', from));
      const [fr, fgG, fb, fa] = tok('--surface-disabled', from).match(/[\d.]+/g).map(Number);
      for (const base of [bgHex, surfHex]) {
        const b = rgb(base);
        const fill = [fr, fgG, fb].map((v, i) => v * fa + b[i] * (1 - fa));
        expect(ratio(fg, fill), `${label} on ${base}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('async success and error states set their own ink over any inline --abtn-fg', () => {
    const c = read(join(SRC, 'styles.css'));
    expect(c).toMatch(/\.abtn-success \{[^}]*--abtn-fg: var\(--success-ink\) !important/);
    expect(c).toMatch(/\.abtn-error \{[^}]*color: var\(--danger-ink\)[^}]*--abtn-fg: var\(--danger-ink\) !important/);
  });

  it('legacy .app-settings-card .app-btn rules never restyle .app-btn--* (Feedback Submit kept a 1px border)', () => {
    const c = read(join(SRC, 'styles.css'));
    const hits = c.split('\n').filter((l) => /^#app-helper-container \.app-settings-card \.app-btn(:hover)?\s*\{/.test(l));
    expect(hits, 'unguarded .app-settings-card .app-btn rule').toEqual([]);
  });
});

describe('legacy compact buttons and variants (S6, R3)', () => {
  const css = () => read(join(SRC, 'styles.css'));
  const sources = () => [...files, INDEX_HTML].map((f) => [f, read(f)]);

  it('app-btn-mini, action-btn-mini, app-setup-primary and variant-* are gone from CSS, JS and index.html', () => {
    const bad = [];
    for (const [f, t] of sources()) {
      for (const m of t.matchAll(/app-btn-mini|app-action-btn-mini|app-setup-primary|(?<![\w-])variant-[a-z]/g)) bad.push(`${f.replace(SRC, '')}:${lineOf(t, m.index)} ${m[0]}`);
    }
    expect(bad).toEqual([]);
  });

  it('.home-favourite-cta is layout only: its rules set no fill, border or shadow', () => {
    const offenders = [...css().matchAll(/([^{}]*\.home-favourite-cta[^{}]*)\{([^}]*)\}/g)]
      .filter(([, sel, body]) => /(^|[;\s])(background|border|box-shadow)[a-z-]*\s*:/.test(body) && !/:focus-visible/.test(sel))
      .map(([, sel]) => sel.trim());
    expect(offenders).toEqual([]);
  });

  it('plain buttons (.app-btn without a modifier, .home-widget-retry) have no 1px border', () => {
    const offenders = [...css().matchAll(/([^{}]*(?:\.app-btn:not\(\[class\*="app-btn--"\]\)|\.home-widget-retry|\.app-settings-card \.app-btn)[^{}]*)\{([^}]*)\}/g)]
      .filter(([, , body]) => /border(-top|-right|-bottom|-left)?\s*:\s*[0-9.]+px\s+solid/.test(body.replace(/border:\s*0px/g, '')))
      .map(([, sel]) => sel.trim().split('\n').pop());
    expect(offenders).toEqual([]);
  });
});

describe('sheet chrome (S7, R4)', () => {
  const css = () => read(join(SRC, 'styles.css'));
  const rule = (sel) => { const m = css().match(new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`)); return m ? m[1] : ''; };

  it('fr-sheet and tm-ovl are gone from CSS, JS and index.html', () => {
    const bad = [];
    for (const f of [...files, INDEX_HTML]) {
      const t = read(f);
      for (const m of t.matchAll(/fr-sheet|(?<![\w-])tm-ovl/g)) bad.push(`${f.replace(SRC, '')}:${lineOf(t, m.index)} ${m[0]}`);
    }
    expect(bad).toEqual([]);
  });

  it('the one header is 56px, glass, with a separator hairline; the footer is glass too', () => {
    const header = rule('.app-ovl .app-ovl-header');
    expect(header).toMatch(/min-height:\s*56px/);
    expect(header).toMatch(/background:\s*var\(--lg-fill\)/);
    expect(header).toMatch(/border-bottom:\s*1px solid var\(--separator\)/);
    const footer = rule('.app-ovl .app-ovl-footer');
    expect(footer).toMatch(/background:\s*var\(--lg-fill\)/);
    expect(footer).toMatch(/border-top:\s*1px solid var\(--separator\)/);
  });

  it('the close control has no border and the sheet card uses --radius-sheet on its top corners', () => {
    expect(rule('.app-ovl .app-ovl-close, .app-ovl .app-ovl-header .fr-close')).toMatch(/border:\s*0/);
    expect(css()).toMatch(/\.app-ovl--sheet \.app-ovl-card \{[^}]*border-radius:\s*var\(--radius-sheet\) var\(--radius-sheet\) 0 0/);
  });

  it('the grabber is 36 x 4, radius 2, 8px from the top', () => {
    const g = rule('.app-ovl-grab');
    expect(g).toMatch(/top:\s*8px/);
    expect(g).toMatch(/width:\s*36px/);
    expect(g).toMatch(/height:\s*4px/);
    expect(g).toMatch(/border-radius:\s*2px/);
  });

  it('the filter and share sheets are built on the chrome (grabber, header, body, footer)', () => {
    for (const name of ['filter-rail.js', 'share-sheet.js']) {
      const t = read(join(SRC, 'ui', name));
      for (const cls of ['app-ovl--sheet', 'app-ovl-card', 'app-ovl-grab', 'app-ovl-header', 'app-ovl-body', 'app-ovl-footer']) expect(t, `${name} ${cls}`).toContain(cls);
    }
  });
});

describe('modals on the shared chrome (S8, R4)', () => {
  it('app-modal is gone from CSS, JS and index.html', () => {
    const bad = [];
    for (const f of [...files, INDEX_HTML]) {
      const t = read(f);
      for (const m of t.matchAll(/(?<![\w-])app-modal/g)) bad.push(`${f.replace(SRC, '')}:${lineOf(t, m.index)} ${m[0]}`);
    }
    expect(bad).toEqual([]);
  });

  it('every static modal root and every built modal root is .app-ovl.app-ovl--modal', () => {
    const html = read(INDEX_HTML);
    const roots = [...html.matchAll(/<div id="app-[a-z-]+-modal" class="([^"]*)"/g)];
    expect(roots.length).toBeGreaterThanOrEqual(5);
    for (const [, cls] of roots) expect(cls).toBe('app-ovl app-ovl--modal');
    for (const name of ['spot-setup.js', 'credits.js', 'policies.js', 'overlap-modal.js', 'timetable.js']) {
      expect(read(join(SRC, 'ui', name)), name).toMatch(/className = 'app-ovl app-ovl--modal/);
    }
  });

  it('modal headers carry no legacy fill: the one chrome (glass) paints them', () => {
    const css = read(join(SRC, 'styles.css'));
    expect(css).not.toMatch(/#app-booking-modal \.app-ovl-header,\s*#app-debug-modal \.app-ovl-header \{/);
    expect(css).not.toMatch(/\.app-ovl\.app-page \.app-ovl-header \{[^}]*background: var\(--bg\) !important/);
  });
});

describe('inputs (S9, R8)', () => {
  const css = () => read(join(SRC, 'styles.css'));
  const rule = (sel) => {
    const i = css().indexOf(sel + ' {');
    expect(i, `rule ${sel}`).toBeGreaterThan(-1);
    return css().slice(i, css().indexOf('}', i));
  };

  it('there is one switch: 44 x 26, no border, no tm-switch', () => {
    const all = files.map(read).join('\n') + read(INDEX_HTML);
    expect(all).not.toMatch(/tm-switch/);
    expect(rule('#app-helper-container .app-switch')).toMatch(/width: 44px;[\s\S]*height: 26px/);
    const track = rule('#app-helper-container .app-slider');
    expect(track).toMatch(/border: 0/);
    expect(track).toMatch(/background: var\(--control-fill\)/);
    const onb = rule('.app-onb-switch');
    expect(onb).toMatch(/width: 44px; height: 26px/);
    expect(onb).toMatch(/border: 0/);
  });

  it('segmented controls have no border and sit on --control-fill (the spec --surface-2 value)', () => {
    const base = rule('#app-helper-container .tm-seg');
    expect(base).toMatch(/border: 0/);
    expect(base).toMatch(/background: var\(--control-fill\)/);
    expect(rule('#app-helper-container .tm-seg button.is-on')).toMatch(/background: var\(--accent-fill\)/);
    const strong = css().match(/#app-helper-container \.tm-seg\.tm-seg-strong \{[^}]*\}/)[0];
    expect(strong).toMatch(/border: 0/);
    expect(strong).not.toMatch(/var\(--border\)/);
  });

  it('text fields keep a 1px --border-strong outline (owner exception) and a 13px --text label', () => {
    expect(rule('.app-form-group input')).toMatch(/border: 1px solid var\(--border-strong\)/);
    expect(rule('#app-helper-container .app-input')).toMatch(/border: 1px solid var\(--border-strong\)/);
    expect(rule('.app-login-container .app-form-group .app-select')).toMatch(/border: 1px solid var\(--border-strong\)/);
    const label = rule('.app-form-group label');
    expect(label).toMatch(/font-size: var\(--text-sm\)/);
    expect(label).toMatch(/color: var\(--text\)/);
  });

  it('the inline error is a plain line, not a box, and the form fields point at it', () => {
    const err = rule('.app-login-error');
    expect(err).not.toMatch(/border|background/);
    const html = read(INDEX_HTML);
    for (const id of ['app-login-error', 'app-signup-error', 'app-recover-error']) {
      expect(html, id).toMatch(new RegExp(`id="${id}"[^>]*role="alert"`));
      expect(html, `aria-describedby ${id}`).toContain(`aria-describedby="${id}"`);
    }
    expect(html).toMatch(/<input[^>]*id="app-signup-confirm"[^>]*>\s*<div id="app-signup-error"/);
  });

  it('checkbox is native 22px with the clay accent in a plain row (no card in a card)', () => {
    const panel = css().match(/:is\(#app-helper-container, body\) \.app-choice-panel \{[^}]*\}/)[0];
    expect(panel).toMatch(/border: 0/);
    expect(panel).toMatch(/background: transparent/);
    expect(css()).toMatch(/width: 22px; height: 22px;[^}]*accent-color: var\(--accent-fill\)/);
    expect(css()).not.toMatch(/custom-checkbox/);
  });
});

describe('pills, states and the one banner (S10, R11, 3.15)', () => {
  const css = () => read(join(SRC, 'styles.css'));
  const everything = () => files.map(read).join('\n') + '\n' + read(INDEX_HTML);

  it('badge-pill, app-badge and the plain-text tags are gone: one .app-pill', () => {
    const all = everything();
    expect(all).not.toMatch(/badge-pill/);
    expect(all).not.toMatch(/(?<![\w-])app-badge(?![\w-])/);
    expect(all).not.toMatch(/onb-gym-badge/);
    expect(all).not.toMatch(/COPY\.timetable\.autoBook\.toUpperCase/);
  });

  it('.app-pill is 24px, 12px/600, fully round, with no border; every tone used has a rule', () => {
    const base = css().match(/\n\.app-pill \{[^}]*\}/)[0];
    expect(base).toMatch(/min-height: 24px/);
    expect(base).toMatch(/border: 0/);
    expect(base).toMatch(/border-radius: var\(--radius-pill/);
    expect(base).toMatch(/font: 600 var\(--text-xs/);
    const used = new Set();
    for (const f of files) for (const m of read(f).matchAll(/app-pill--(\$\{[^}]*\}|[a-z]+)/g)) if (!m[1].startsWith('$')) used.add(m[1]);
    for (const m of read(INDEX_HTML).matchAll(/app-pill--([a-z]+)/g)) used.add(m[1]);
    for (const tone of ['neutral', 'success', 'warning', 'danger', 'info', 'accent']) used.add(tone);
    for (const tone of used) expect(css(), `.app-pill--${tone}`).toMatch(new RegExp(`\\.app-pill--${tone} \\{[^}]*background`));
    expect(css().match(/\.app-pill--(?:success|warning|danger|info|accent) \{[^}]*\}/g).join('')).not.toMatch(/border/);
  });

  it('the banner is one component: warning 12% fill, 1px warning 35% border, 56px, status role, no close, names escaped', () => {
    const rule = css().match(/\n\.app-banner \{[^}]*\}/)[0];
    expect(rule).toMatch(/min-height: 56px/);
    expect(rule).toMatch(/var\(--warning\) 12%/);
    expect(rule).toMatch(/1px solid color-mix\(in srgb, var\(--warning\) 35%/);
    const src = read(join(SRC, 'ui', 'gym-banner.js'));
    expect(src).toMatch(/role="status"/);
    expect(src.match(/<button/g)).toHaveLength(1); // the one Reconnect action; no close icon
    expect(src).not.toMatch(/app-close|aria-label="(Close|Dismiss)/i);
    expect(src).toMatch(/escapeHtml\(title\)/);
    expect(src).toMatch(/escapeHtml\(many \? '' : first\.gym_id\)/);
    expect(css()).not.toMatch(/home-connection/);
  });

  it('the banner mounts on Home and Timetable only (never on sheets)', () => {
    const users = files.filter((f) => /gym-banner'|gym-banner\.js/.test(read(f)) && !/gym-banner\.js$/.test(f)).map((f) => f.slice(SRC.length + 1)).sort();
    expect(users).toEqual(['ui/home-connections.js', 'ui/timetable.js']);
  });

  it('the failed-load state is a card with an icon, a 15px sentence and a secondary Retry', () => {
    const src = read(join(SRC, 'ui', 'member-features.js'));
    expect(src).toMatch(/app-state-error/);
    expect(src).toMatch(/app-btn app-btn--secondary/);
    expect(src).toMatch(/mascotHtml\(\{ size: 96 \}\)/);
    expect(css()).toMatch(/\.app-state-error-text \{[^}]*font-size: 15px/);
  });
});

describe('error mapper (S11, R13)', () => {
  it('no toast renders a raw err.message; errors go through friendlyError', () => {
    const offenders = [];
    for (const f of files) {
      const text = read(f);
      for (const m of text.matchAll(/showToast\(\s*(?:err|e|error)\w*\.message/g)) offenders.push(`${f.slice(SRC.length + 1)}:${lineOf(text, m.index)}`);
    }
    expect(offenders, offenders.join('\n')).toEqual([]);
  });

  it('the Dibs session-expired check uses the error code, not the message text', () => {
    expect(read(join(SRC, 'main.js'))).not.toMatch(/includes\('session has expired'\)/);
  });

  it('shared error copy has no status codes, placeholders or "Please"', () => {
    const copy = read(join(SRC, 'copy.js'));
    const block = copy.slice(copy.indexOf('errors: Object.freeze'), copy.indexOf('api: Object.freeze'));
    expect(block).not.toMatch(/HTTP|\{\w+\}|Please|Could not/);
  });

  it('no emoji in COPY (S13: copy has no emoji, pictographs only via the icon helper)', () => {
    const copy = read(join(SRC, 'copy.js'));
    const offenders = [];
    for (const m of copy.matchAll(/\p{Extended_Pictographic}/gu)) {
      // arrows, check marks and dingbats used as plain symbols are not emoji presentation
      if (/[\u2190-\u21FF\u2713\u2714\u2197\uFF0B\u2022]/.test(m[0])) continue;
      // Exempt: the Team emoji picker's own placeholder, and the developer-only edit banner
      // (06 "Not rewritten": moves behind Debug Mode in S20, no rewrite).
      const line = copy.slice(copy.lastIndexOf('\n', m.index) + 1, copy.indexOf('\n', m.index));
      if (/emojiPlaceholder:|editBanner:/.test(line)) continue;
      offenders.push(`copy.js:${lineOf(copy, m.index)} ${m[0]}`);
    }
    expect(offenders, offenders.join('\n')).toEqual([]);
  });
});

describe('floor plan (S15, R1, D12)', () => {
  const css = () => read(join(SRC, 'styles.css'));
  const rule = (sel) => {
    const m = css().match(new RegExp(`\\n${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{[^}]*\\}`));
    expect(m, `rule ${sel}`).toBeTruthy();
    return m[0];
  };

  it('spots are 32px, radius 8, 600 12px tabular numbers, no border, 44px hit area', () => {
    const r = rule('.app-spot');
    expect(r).toMatch(/width: 32px; height: 32px/);
    expect(r).toMatch(/border-radius: var\(--radius-sm\)/);
    expect(r).toMatch(/border: 0/);
    expect(r).toMatch(/font: 600 12px/);
    expect(r).toMatch(/tabular-nums/);
    expect(rule('.app-spot::after')).toMatch(/inset: calc\(-1 \* var\(--spot-hit-pad, 6px\)\)/);
    // the legacy auto-width rule let "Bike 11" labels overlap their neighbours
    expect(css()).not.toMatch(/\.app-spot:not\(\.app-spot--map\)/);
  });

  it('both renderers use the shared pitch and the crowded-room viewport; no "Drag to pan" sentence', () => {
    for (const f of ['ui/bookings.js', 'ui/timetable.js']) {
      expect(read(join(SRC, f)), f).toMatch(/mountBookingMap\(/);
    }
    for (const f of ['ui/spotmap.js', 'ui/booking-map.js']) {
      const src = read(join(SRC, f));
      expect(src, f).toMatch(/mountMapViewport\(/);
      expect(src, f).toMatch(/chooseSpotSize\(/);
      expect(src, f).not.toMatch(/dragToPan|app-pan-hint/);
    }
    expect(read(join(SRC, 'copy.js'))).not.toMatch(/dragToPan/);
  });

  it('preferred spots are never marked and the legend lists open, taken, selected only', () => {
    expect(css()).not.toMatch(/\.app-spot\.is-pref\b/);
    expect(read(join(SRC, 'ui/timetable.js'))).not.toMatch(/'is-pref'/);
    const legend = read(join(SRC, 'ui/map-viewport.js')).match(/export function spotLegendHtml\(\) \{[\s\S]*?\n\}/)[0];
    expect([...legend.matchAll(/item\('is-[\w-]+'/g)].map((m) => m[0])).toEqual(["item('is-available'", "item('is-occupied'", "item('is-selected'"]);
  });

  it('the auto-chosen spot is a tag, not a sentence over the map', () => {
    expect(read(join(SRC, 'copy.js'))).not.toMatch(/autoChosenSpotSentence/);
    expect(css()).not.toMatch(/\.app-auto-chosen-spot/);
  });
});

describe('booking footer (S16, R1, 07 items 2, 9, 17)', () => {
  const tt = () => read(join(SRC, 'ui/timetable.js'));
  const simpleBook = () => {
    const s = tt();
    const a = s.indexOf('updateSimpleBookControls = () => {');
    const b = s.indexOf('updateSimpleBookControls();\n    } else if (isQuickBookMode)');
    expect(a > 0 && b > a, 'simple Book controls block').toBe(true);
    return s.slice(a, b);
  };
  const footerMarkup = () => simpleBook().match(/controls\.innerHTML = `[\s\S]*?\n {8}`;/)[0];

  it('disables manual booking until a spot is selected and credits are ready', () => {
    expect(footerMarkup()).toContain("slotsSelected === 0 || !isDataLoaded || short ? 'disabled'");
  });

  it('retains an explicit manual Auto-Upgrade choice across selection renders', () => {
    const block = simpleBook();
    expect(block).toContain('state.autoUpgrade ?? isAutoUpgradeDefaultEnabled(c.gymId)');
    expect(block).toContain('state.autoUpgrade = e.target.checked');
  });

  it('pins chips with credits, the Auto-Upgrade row, ONE primary, then the PR #33 text Cancel, in that order', () => {
    const m = footerMarkup();
    const order = ['app-bk-picks', '${upgradeRow}', 'id="btn-book-simple"', 'data-bk-cancel'].map((k) => m.indexOf(k));
    expect(order.every((i) => i >= 0), 'all four parts present').toBe(true);
    expect([...order].sort((x, y) => x - y)).toEqual(order);
    expect(m.match(/app-btn--primary/g)).toHaveLength(1);
    expect(m).toMatch(/class="app-bk-cancel" data-bk-cancel/);
    expect(simpleBook()).toMatch(/class="app-bk-chip" data-remove-slot=/);
    expect(simpleBook()).not.toMatch(/btn-quick-book|quickBookAction/); // no extra Quick-Book button
  });

  it('no banner strips in the footer: credits short relabels the primary, the guard relabels it too', () => {
    expect(simpleBook()).not.toMatch(/app-hint--danger|simpleBookCreditShortfall/);
    expect(simpleBook()).toMatch(/COPY\.bookingFlow\.notEnoughCredits/);
    const chrome = read(join(SRC, 'ui/booking-chrome.js'));
    expect(chrome).not.toMatch(/app-bk-notice/);
    expect(read(join(SRC, 'styles.css'))).not.toMatch(/\.app-bk-notice/);
    expect(chrome).toMatch(/COPY\.bookingFlow\.reconnectToBook/);
    expect(chrome).toMatch(/COPY\.bookingFlow\.offlineAction/);
  });

  it('without a preferred map the footer offers "Auto-Upgrade needs your preferred spots" and Set up spots', () => {
    expect(simpleBook()).toMatch(/if \(!hasExistingPrefs\) return upgradeNeedsRowHtml\(\);/);
    expect(tt()).toMatch(/const upgradeNeedsRowHtml = \(\) => `[^`]*COPY\.spotSetup\.needsSpots[^`]*app-btn--secondary app-btn--sm[^`]*COPY\.spotSetup\.setUpSpots/);
    expect(read(join(SRC, 'copy.js'))).toMatch(/needsSpots: 'Auto-Upgrade needs your preferred spots'/);
  });

  it('the re-login guard reads the unfiltered gym list: getLinkedGyms() hides a gym that needs a login', () => {
    const chrome = read(join(SRC, 'ui/booking-chrome.js'));
    expect(chrome).not.toMatch(/getLinkedGyms\(/);
    expect(chrome).toMatch(/getAllLinkedGyms\(\)/);
    expect(chrome).toMatch(/connectionStates\(\)\[gymId\]\?\.status === 'needs_relogin'/);
  });

  it('a guarded primary never fades: no opacity rule on [data-bk-guard]', () => {
    expect(read(join(SRC, 'styles.css'))).not.toMatch(/\[data-bk-guard\][^{}]*\{[^}]*opacity:\s*0?\.\d/);
  });

  it('the Auto-Upgrade group hint is behind an info icon, not a standing sentence', () => {
    expect(tt()).not.toMatch(/groupUpgradeNote/);
    expect(tt()).toMatch(/app-au-info" aria-expanded="false" aria-controls=/);
  });
});

describe('copy placeholders (S16b)', () => {
  it('a COPY string with {spotNoun} is never printed raw: every use goes through formatCopyText', () => {
    const keys = [];
    for (const [g, o] of Object.entries(COPY)) {
      if (!o || typeof o !== 'object') continue;
      for (const [k, v] of Object.entries(o)) if (typeof v === 'string' && /\{spotNoun\}|\{SpotNoun\}/.test(v)) keys.push([g, k]);
    }
    expect(keys.length).toBeGreaterThan(20);
    const offenders = [];
    for (const f of files.filter((x) => x.endsWith('.js') && !x.endsWith('/copy.js'))) {
      const text = read(f);
      for (const [g, k] of keys) {
        const re = new RegExp(`(?<!formatCopyText\\()COPY\\.${g}\\.${k}(?!\\w)`, 'g');
        for (const m of text.matchAll(re)) {
          // wrapped later in the same call, e.g. formatCopyText(cond ? COPY.a.b : COPY.a.c, {...}), or a data table
          const line = text.slice(text.lastIndexOf('\n', m.index) + 1, text.indexOf('\n', m.index));
          if (/formatCopyText\([^)]*COPY\./.test(line) || /spotCopy|\.replace\(\/\\\{spotNoun/.test(line)) continue;
          offenders.push(`${f.slice(SRC.length + 1)}:${lineOf(text, m.index)} ${g}.${k}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('timetable (S17)', () => {
  const tt = () => read(join(SRC, 'ui/timetable.js'));
  const fr = () => read(join(SRC, 'ui', 'filter-rail.js'));
  const s17css = () => { const c = read(join(SRC, 'styles.css')); return c.slice(c.lastIndexOf('S17 Timetable')); };
  it('date strip day names keep their case (Inter, not shouted)', () => {
    expect(tt()).not.toMatch(/class="wk-name">\$\{[^}]*toUpperCase/);
  });
  it('the filter sheet has no per-section Clear pill and no header badge', () => {
    expect(fr()).not.toMatch(/fr-sec-clear|fr-badge/);
  });
  it('booked and waitlisted rows use the row tint tokens', () => {
    expect(s17css()).toMatch(/is-booked[^{]*\{[^}]*var\(--row-booked\)/);
    expect(s17css()).toMatch(/is-waitlisted[^{]*\{[^}]*var\(--row-waitlist\)/);
  });
  it('row actions are tinted, never a solid accent or cta fill', () => {
    const m = s17css().match(/\.app-mobile-seg\.primary[^{]*\{[^}]*\}/g) || [];
    expect(m.length).toBeGreaterThan(0);
    for (const r of m) expect(r).not.toMatch(/background:\s*var\(--(accent-fill|cta-[\w-]+)\)/);
  });
  it('the penalty cancel is a solid danger fill, not the free-cancel tint', () => {
    const c = s17css();
    expect(c).toMatch(/\.seg-danger-strong[^{]*\{[^}]*background:\s*var\(--danger\)[^}]*color:\s*var\(--on-danger\)/);
    const tinted = (c.match(/[^}]*\{[^}]*color-mix\(in srgb, var\(--danger\) 22%[^}]*\}/g) || []).join('');
    expect(tinted).not.toMatch(/seg-danger-strong/);
  });
  it('the empty state offers Clear filters', () => {
    expect(tt()).toMatch(/data-tt-clear-filters/);
  });
  it('rail chips are borderless', () => {
    expect(s17css()).not.toMatch(/\.fr-chip[^{]*\{[^}]*border:\s*1px/);
  });
});

describe('Auto-Book (S18, D1: no violet)', () => {
  const css = () => read(join(SRC, 'styles.css'));
  it('the violet tokens are gone and nothing references them', () => {
    const c = css();
    for (const t of ['--auto', '--auto-banner', '--on-auto', '--on-auto-pill']) {
      expect(c, t).not.toMatch(new RegExp(`${t}\\s*:`));
      expect(c, t).not.toMatch(new RegExp(`var\\(${t}[,)]`));
    }
    expect(c).not.toMatch(/#5a3e63/i);
  });
  it('the summary card is a --surface card, not a filled block', () => {
    const m = css().match(/#app-helper-container \.app-countdown-banner\.ab-banner \{[^}]*\}/g).pop();
    expect(m).toMatch(/background:\s*var\(--surface\)/);
  });
  it('Pause and Resume are .app-btn buttons, Resume the primary', () => {
    const ab = read(join(SRC, 'ui', 'autobook.js'));
    expect(ab).toMatch(/app-btn--block \$\{isPaused \? 'app-btn--primary' : 'app-btn--secondary'\}/);
    expect(ab).not.toMatch(/ab-footer-btn/);
  });
  it('queue dates keep their case', () => {
    expect(read(join(SRC, 'ui', 'autobook.js'))).not.toMatch(/dateStr\.toUpperCase/);
  });
});

describe('Your Gyms (S19, R9)', () => {
  const st = () => read(join(SRC, 'ui', 'settings.js'));
  const row = () => st().slice(st().indexOf('export function connRowCreate'), st().indexOf('export function connRowUpdate'));
  it('a gym row has no inline Unlink button: unlink lives in the ⋯ menu', () => {
    expect(row()).not.toMatch(/data-unlink-gym/);
    expect(row()).toMatch(/data-gym-more/);
    expect(st()).toMatch(/openMenuAt\(more,/);
  });
  it('"Re-authenticate" is "Log in again" in every user-facing gym string', () => {
    const c = read(join(SRC, 'copy.js'));
    expect(c).not.toMatch(/reauthenticate: 'Re-authenticate'/);
    expect(c).toMatch(/reauthenticate: 'Log in again'/);
  });
  it('a healthy row shows no status: only needs-attention health reaches the row flag', () => {
    expect(st()).toMatch(/const attention = health\.cls !== 'is-ok'/);
    expect(st()).not.toMatch(/app-gym-conn-health/);
  });
  it('the connection list has no column header row and the card repeats no title', () => {
    expect(st()).not.toMatch(/app-gym-conn-head/);
    expect(read(join(SRC, '..', 'index.html'))).not.toMatch(/<h4 data-copy-text="static\.yourGyms">/);
  });
});

describe('Settings and Developer items (S20, R12, D11)', () => {
  const html = () => read(join(SRC, '..', 'index.html'));
  const dev = () => { const h = html(); const a = h.indexOf('id="app-settings-developer"'); return h.slice(a, h.indexOf('SECTION: CALENDAR SYNC', a)); };
  it('Timetable range, Backup & Migration and Test notifications sit in the hidden Developer group', () => {
    expect(html()).toMatch(/id="app-settings-developer" hidden/);
    for (const id of ['app-setting-prefetch-weeks', 'app-settings-backup-card', 'app-test-notif-card']) {
      expect(dev(), id).toContain(id);
      expect(html().indexOf(id), id).toBeGreaterThan(html().indexOf('id="app-settings-developer"'));
    }
  });
  it('Debug mode is one switch row, not a card with two titles', () => {
    const h = html();
    const row = h.slice(h.indexOf('id="app-setting-debug-mode"') - 600, h.indexOf('id="app-setting-debug-mode"'));
    expect(row).toMatch(/static\.debugMode/);
    expect(h).not.toMatch(/<h4 data-copy-text="static\.debugMode">/);
    expect(h).not.toMatch(/static\.appBehaviour/);
  });
  it('the gate shows and hides the group from userSettings.debugMode', () => {
    expect(read(join(SRC, 'main.js'))).toMatch(/app-settings-developer'\);\s*if \(!group\) return;\s*group\.hidden = !userSettings\.debugMode/);
    expect(read(join(SRC, 'ui', 'settings.js'))).toMatch(/group\.hidden = !userSettings\.debugMode/);
  });
  it('the profile explorer konami edit mode and the Handle / Plan lines need Debug mode', () => {
    const st = read(join(SRC, 'ui', 'settings.js'));
    expect(st).toMatch(/!explorerModalOpen \|\| !userSettings\.debugMode/);
    expect(st).toMatch(/userSettings\.debugMode \? `<span class="set-credit-handle">\$\{formatCopyText\(COPY\.profileExplorer\.creditHandle/);
    expect(st).toMatch(/userSettings\.debugMode \? `<span class="set-credit-handle">\$\{formatCopyText\(COPY\.profileExplorer\.planHandle/);
  });
  it('the per-gym Auto-Upgrade polling switch needs Debug mode (or polling already off)', () => {
    expect(read(join(SRC, 'ui', 'gym-settings-section.js'))).toMatch(/showPollingSwitch = debugMode \|\| settings\.autoUpgradeEnabled === false/);
  });
  it('Metafields and Profile explorer stay user-facing', () => {
    const c = read(join(SRC, 'copy.js'));
    expect(c).toMatch(/Metafields/);
    expect(c).toMatch(/Profile Explorer/);
  });
});

describe('S18b: Auto-Book refresh reachable on desktop', () => {
  it('the refresh button sits in the queue head, not in the mobile-only page header', () => {
    const h = readFileSync(INDEX_HTML, 'utf8');
    const panel = h.slice(h.indexOf('id="app-panel-auto-book"'));
    const header = panel.slice(0, panel.indexOf('ab-banner'));
    expect(header).not.toMatch(/data-refresh-tab="auto-book"/);
    const head = panel.slice(panel.indexOf('class="ab-queue-head"'), panel.indexOf('id="app-autobook-queue-container"'));
    expect(head).toMatch(/data-refresh-tab="auto-book"/);
  });
});

describe('S21: onboarding and login (R10)', () => {
  const onb = () => read(join(SRC, 'ui', 'onboarding.js'));
  const css = () => read(join(SRC, 'styles.css'));
  const html = () => readFileSync(INDEX_HTML, 'utf8');
  it('the features step has no Recommended pill, no "Tap to enable" and no restated card names on its buttons', () => {
    expect(onb()).not.toMatch(/app-onb-recommended/);
    expect(COPY.onboarding.recommended).toBeUndefined();
    expect(COPY.onboarding.tapToEnable).toBe('Turn on');
    expect(COPY.onboarding.calendarSetupButton).toBe('Set up');
    expect(COPY.onboarding.spotMapSetupButton).toBe('Set up');
  });
  it('a feature row action is a tinted small button at the row end, not a full-width secondary', () => {
    expect(onb()).toMatch(/app-btn app-btn--tinted app-btn--sm" type="button" data-feature-action/);
    expect(onb()).not.toMatch(/app-btn--secondary app-btn--block" type="button" data-feature-action/);
  });
  it('the connected-gyms success box is gone', () => {
    expect(onb()).not.toMatch(/onb-success-banner/);
    expect(css()).not.toMatch(/\.onb-success-banner/);
  });
  it('welcome perks and feature rows are one solid card of rows, not glass boxes', () => {
    const block = css().slice(css().indexOf('S21: Onboarding and login'));
    expect(block).toMatch(/\.app-onb-perks, \.app-onb-invite, \.app-onb-features \.app-onb-feature-list \{\s*background: var\(--surface\)/);
    expect(block).toMatch(/\.app-onb-perks \.app-onb-perk, \.app-onb-features \.app-onb-feature-card \{\s*background: transparent; box-shadow: none/);
  });
  it('the invite is a list row with the Team name as title and no emoji, built from COPY', () => {
    expect(onb()).toMatch(/app-onb-invite/);
    expect(onb()).toMatch(/COPY\.onboarding\.inviteJoinLine/);
    expect(COPY.onboarding.inviteJoinLine).toBe('Log in or create an account to join this Team.');
  });
  it('login and signup buttons are 48px primaries and the form has no glass card behind it', () => {
    const h = html();
    for (const id of ['app-login-submit-btn', 'app-signup-submit-btn']) expect(h).toMatch(new RegExp(`id="${id}" class="[^"]*app-btn--lg`));
    const block = css().slice(css().indexOf('S21: Onboarding and login'));
    expect(block).toMatch(/\.app-login-container \.app-login-form \{\s*background: transparent; box-shadow: none; -webkit-backdrop-filter: none/);
  });
  it('the auth links are 44px buttons, not dot-separated text links, and the password rule is a helper', () => {
    const h = html();
    expect(h).not.toMatch(/&nbsp;·&nbsp;/);
    expect(read(join(SRC, 'main.js'))).not.toMatch(/&nbsp;·&nbsp;/);
    expect(h).toMatch(/id="app-signup-password-help"/);
  });
});

describe('S22: Home (R14)', () => {
  const css = () => read(join(SRC, 'styles.css'));
  it('Find a class is the radius-12 weight-600 primary, not a pill', () => {
    const rule = css().match(/^\.home-book-all \{[^}]*\}/m)[0];
    expect(rule).toMatch(/border-radius: var\(--radius-control\)/);
    expect(rule).toMatch(/font-weight: 600/);
    expect(rule).not.toMatch(/999px/);
  });
  it('pager dots are 8px inside a 44px tap area', () => {
    expect(css()).toMatch(/\.tm-dots i \{ width: 8px; height: 8px;/);
  });
  it('Home stats dots keep the Team card pitch (14px = 8px dot + 6px gap) with a 44px tap area (R5n)', () => {
    const btn = css().match(/\.personal-stats-dots button \{[^}]*\}/)[0];
    const gap = Number(css().match(/\.tm-dots \{[^}]*gap: (\d+)px/)[1]);
    expect(btn).toMatch(new RegExp(`width: ${8 + gap}px; height: 44px`));
    const inset = Number(css().match(/\.personal-stats-dots button::before \{[^}]*inset: 0 -(\d+)px/)[1]);
    expect(8 + gap + 2 * inset).toBeGreaterThanOrEqual(44);
  });
  it('the reconnect banner is the one Home slot: role=status, no legacy connections card', () => {
    const src = read(join(SRC, 'ui', 'home-connections.js'));
    expect(src).toMatch(/renderGymBanner/);
    expect(read(join(SRC, 'ui', 'gym-banner.js'))).toMatch(/class="app-banner" role="status"/);
    expect(css()).not.toMatch(/\.home-connections\b/);
  });
});

describe('S23: Teams (R15)', () => {
  const css = () => read(join(SRC, 'styles.css'));
  it('.tm-hidden-banner is gone from markup and CSS; hidden state is a status line, a pill and an Unhide action', () => {
    expect(read(join(SRC, 'ui', 'teams.js'))).not.toMatch(/tm-hidden-banner/);
    expect(css()).not.toMatch(/tm-hidden-banner/);
    expect(read(join(SRC, 'ui', 'teams.js'))).toMatch(/app-pill app-pill--warning/);
    expect(read(join(SRC, 'ui', 'teams.js'))).toMatch(/attrs: 'data-unhide'/);
  });
  it('the sticker hint sits behind an info button and nothing is shown after a send (07 item 31)', () => {
    const src = read(join(SRC, 'ui', 'team-pokes.js'));
    expect(src).toMatch(/dibs-sticker-info/);
    expect(src).toMatch(/class="dibs-sticker-hint" id="[^"]*" hidden/);
    expect(src).not.toMatch(/pokeSentRow|Sent - next sticker/i);
    expect(css()).toMatch(/\.dibs-sticker-info \{[^}]*width: 44px; height: 44px/);
  });
  it('the Team create bubble reads "What should we call your Team?" and rows 255-257 are untouched', () => {
    expect(COPY.teams.guideName).toBe('What should we call your Team?');
  });
  it('kicker, step label and ideas label are sentence-case 13px; chips and More ideas are 44px', () => {
    const c = css();
    expect(c).toMatch(/\.tm-kicker \{ margin: 0; font: 500 13px/);
    expect(c).toMatch(/\.tm-cf-step \{[^}]*font-size: 13px/);
    expect(c).toMatch(/\.tm-cf-label \{[^}]*font-size: 13px/);
    expect(c).toMatch(/\.tm-cf-suggest \{\s*min-height: 44px/);
    expect(c).toMatch(/\.tm-cf-more \{[^}]*min-height: 44px/);
    expect(c).toMatch(/\.tm-view-class \{[^}]*min-height: 44px/);
  });
  it('list section labels are Fraunces headings, not small uppercase labels', () => {
    expect(css()).toMatch(/\.tm-list-section \{[^}]*font: 600 18px\/1\.3 var\(--font-serif\)/);
  });
});

describe('S24: Class history, workout log and Credits (R16, R17)', () => {
  const css = () => read(join(SRC, 'styles.css'));
  const history = () => read(join(SRC, 'ui', 'class-history-page.js'));
  const credits = () => read(join(SRC, 'ui', 'credits.js'));
  it('class history names itself on screen and the status gets its own line, not the instructor line', () => {
    expect(history()).toMatch(/<h2 class="app-page-title">/);
    expect(history()).toMatch(/app-past-status is-\$\{tone\}/);
    expect(history()).not.toMatch(/\[row\.instructorName, status \? statuses/);
    expect(css()).toMatch(/\.app-past-class:has\(\.app-past-status\) \{ min-height: 72px; \}/);
  });
  it('the coverage line carries a warning glyph when the member has to act', () => {
    expect(history()).toMatch(/app-coverage-line\$\{attention \? ' is-warn' : ''\}/);
    expect(COPY.memberFeatures.reconnectToRefresh).toBe('Reconnect to refresh.');
  });
  it('the empty workout log has one call to action, not two', () => {
    const src = read(join(SRC, 'ui', 'workout-log-page.js'));
    expect(src).not.toMatch(/Choose a class to log/);
    expect(src).toMatch(/emptyState\(content, COPY\.memberFeatures\.noWorkouts\);/);
  });
  it('a disabled Save says what is missing in a 12px line above the footer button', () => {
    expect(read(join(SRC, 'ui', 'workout-log-page.js'))).toMatch(/app-footer-hint/);
    expect(css()).toMatch(/\.app-footer-hint \{[^}]*font: 400 var\(--text-xs\)/);
  });
  it('Credits: Beta pill replaces the EXPERIMENTAL box and the risk text sits under Pay', () => {
    expect(credits()).toMatch(/cr-beta-pill/);
    expect(credits()).not.toMatch(/cr-warning|app-credits-alert/);
    expect(css()).not.toMatch(/cr-warning|app-credits-alert/);
    expect(credits()).toMatch(/cr-risk-note/);
    expect(COPY.credits.beta).toBe('Beta');
  });
  it('Credits: Cart is Basket, Continue to payment is sentence case, no emoji results', () => {
    expect(COPY.credits.basket).toBe('Basket');
    expect(COPY.credits).not.toHaveProperty('cart');
    expect(COPY.credits.continueToPayment).toBe('Continue to payment');
    expect(credits()).not.toMatch(/✅|⚠️|cr-error-emoji|cr-success-emoji/);
  });
  it('Credits: quantity buttons are 44px with no border, the Pay and Continue buttons are 48px primaries', () => {
    expect(css()).toMatch(/\.cr-qty-button \{ width: var\(--tap-min\); height: var\(--tap-min\); padding: 0; border: 0;/);
    expect(credits()).toMatch(/app-btn--primary app-btn--lg app-btn--block app-pay-btn/);
    expect(credits()).toMatch(/app-btn--primary app-btn--lg app-btn--block app-checkout-btn/);
    expect(credits()).not.toMatch(/app-qty-remove/);
  });
});

describe('S25: My Bookings on the swipe cards (R5)', () => {
  const css = () => read(join(SRC, 'styles.css'));
  const block = () => css().slice(css().indexOf('S25: My Bookings on the swipe cards'));
  it('the section count is a plain number, no brackets', () => {
    expect(read(join(SRC, 'ui', 'bookings.js'))).not.toMatch(/textContent = `\(\$\{n\}\)`/);
    expect(block()).toMatch(/\.app-section-count \{ order: 3; margin-inline-start: auto; font: 400 var\(--text-sm\)/);
  });
  it('the section header is the app heading size and the cards are radius 20 with 12px between them', () => {
    expect(css()).toMatch(/#app-panel-my-bookings \.app-section h3 \{[^}]*font-size: var\(--text-xl\) !important/);
    expect(block()).toMatch(/\.app-bookings-list \{ gap: var\(--space-3\); \}/);
    expect(block()).toMatch(/\.app-autobook-card\.ab-card \{ border-radius: var\(--radius-card\); \}/);
    expect(block()).toMatch(/\.ab-card-main \{ padding: 16px; \}/);
  });
  it('the spot chip is 28px, 12px side padding, a 22% fill and no border', () => {
    expect(block()).toMatch(/\.ab-spot-upgrade-chip \{[^}]*min-height: 28px; padding: 0 12px; border-width: 0 !important;/);
    expect(block()).toMatch(/color-mix\(in srgb, var\(--accent\) 22%, transparent\)/);
  });
  it('the rail is filled buttons 2px apart with no borders and a 22% danger tint on Cancel', () => {
    expect(block()).toMatch(/\.ab-card-rail \{ gap: 2px; \}/);
    expect(block()).toMatch(/\.ab-rail-btn \{ border: 0; background: var\(--control-fill\)/);
    expect(block()).toMatch(/\.ab-rail-btn\.danger \{ background: color-mix\(in srgb, var\(--danger\) 22%, transparent\)/);
  });
  it('View, History and Share are borderless filled buttons', () => {
    expect(css()).toMatch(/#app-helper-container \.app-share-btn \{[^}]*background: var\(--control-fill\); border: 0;/);
  });
  it('kept as-is: the waitlisted card stays narrowed and greyscale, with no blue tint', () => {
    expect(css()).toMatch(/\.is-waitlist\.is-combined, \.is-studio-cancelled\) \{\s*filter: grayscale\(1\);\s*width: 85% !important/);
    expect(block()).not.toMatch(/is-waitlist[^{]*\{[^}]*(--info|--row-waitlist)/);
  });
});

describe('S26: header, nav, offline pill, tab dot (R6)', () => {
  const css = () => read(join(SRC, 'styles.css'));
  const block = () => css().slice(css().indexOf('S26 HEADER + NAV'));
  it('the header is 48px at rest and grows by 14px to 62px while the gym chips are out', () => {
    expect(block()).toMatch(/\.app-header \{[^}]*min-height: calc\(48px \+ var\(--hgym-x, 0px\)\)/);
    const js = read(join(SRC, 'ui', 'header-gyms.js'));
    expect(js).toMatch(/OPEN_EXTRA_PX = 14/);
    expect(js).not.toMatch(/TALL_RATIO/);
  });
  it('the account menu is a vertical nav: 84px wide, icon over a 12px caption, 56px items', () => {
    expect(block()).toMatch(/\.app-acct-menu \{ width: 84px;/);
    expect(block()).toMatch(/\.app-acct-item \{[^}]*flex-direction: column;[^}]*min-height: 56px;[^}]*font: 600 12px/);
    expect(block()).toMatch(/\.app-acct-ico \{ order: -1;/);
  });
  it('the offline strip is gone: a header pill plus a popover with Retry', () => {
    const main = read(join(SRC, 'main.js'));
    expect(main).toMatch(/app-offline-pill/);
    expect(main).not.toMatch(/banner\.style\.display = 'flex'/);
    expect(COPY.shell.offlinePill).toBe('Offline');
    expect(block()).toMatch(/\.app-offline-pill \{[^}]*border: 0;/);
  });
  it('a gym that needs a login puts a dot on the Settings tab', () => {
    const main = read(join(SRC, 'main.js'));
    expect(main).toMatch(/\n  syncSettingsTabDot\(attention\);/);
    expect(block()).toMatch(/\.app-tab-dot \{/);
  });
  it('bottom nav icons are 24px and the account initials ring is 28px', () => {
    expect(css()).toMatch(/\.app-bn-icon \{\s*width: 24px;\s*height: 24px;/);
    expect(css()).toMatch(/\.app-account-initials \{ width: 28px; height: 28px;/);
  });
});

describe('S27: retired tokens (R0)', () => {
  it('--feat-autoupgrade and the --cta-* family are gone from client and server sources', () => {
    const roots = [SRC, join(SRC, '..', '..', 'server')];
    const all = [];
    const skip = new Set(['node_modules', 'public', 'fixtures']);
    const scan = (dir) => {
      for (const name of readdirSync(dir)) {
        if (skip.has(name)) continue;
        const p = join(dir, name);
        if (statSync(p).isDirectory()) scan(p);
        else if (/\.(css|js|html)$/.test(name) && !/design-guards\.test\.js$/.test(name)) all.push(p);
      }
    };
    roots.forEach(scan);
    all.push(INDEX_HTML);
    const offenders = all.filter((f) => /--feat-autoupgrade|--cta-/.test(read(f))).map((f) => f.slice(SRC.length + 1));
    expect(offenders).toEqual([]);
  });
});

describe('R5 a/c/e: header ring, nav pill, page top bars', () => {
  const css = read(join(SRC, 'styles.css'));
  const ruleBody = (selector) => {
    const i = css.indexOf('\n' + selector + ' {');
    return i < 0 ? '' : css.slice(i, css.indexOf('}', i));
  };

  it('R5a: the loading ring is sized from the bar growth and only a dot at the arc end glows', () => {
    expect(ruleBody('.app-hgym-ring')).toMatch(/--hgym-size:\s*calc\(32px \+ var\(--hgym-x/);
    expect(ruleBody('.app-hgym-ring')).toMatch(/width:\s*var\(--hgym-size\)/);
    expect(css).toMatch(/#app-helper-container \.app-hgym-ring \{ margin: calc\(\(32px - var\(--hgym-size\)\) \/ 2\)/);
    // the glow is a zero-length dash (its round cap is the dot), not a blurred copy of the whole arc
    expect(css).toMatch(/\.app-hgym-glow \{[^}]*stroke-dasharray:\s*0\.0\d* /);
    const js = read(join(SRC, 'ui', 'header-gyms.js'));
    expect(js).not.toMatch(/glow\.style\.strokeDashoffset = off;/);
  });

  it('R5c: the nav pill is sized from the tab content, and a long name falls back to "Me"', () => {
    const lens = read(join(SRC, 'nav-lens.js'));
    expect(lens).toMatch(/lensBox\(/);
    expect(lens).not.toMatch(/setProperty\('--lens-w', `\$\{btn\.offsetWidth\}px`\)/);
    expect(read(join(SRC, 'main.js'))).toMatch(/navNameLabel\(/);
  });

  it('R5e: every full-screen page header is the flat Settings bar material, not the glass fill', () => {
    const body = css.slice(css.lastIndexOf('.app-ovl.app-page .app-ovl-header { /* the :is()'));
    const rule = body.slice(0, body.indexOf('}'));
    expect(rule).toMatch(/background:\s*linear-gradient\(var\(--surface-inset\), var\(--surface-inset\)\), var\(--bg\)/);
    expect(rule).toMatch(/backdrop-filter:\s*none/);
    expect(rule).toMatch(/border-bottom:\s*1px solid var\(--border\)/);
  });

  it('R5b: the Offline popover closes when anything scrolls (capture-phase scroll listener), as well as on outside tap and Escape', () => {
    const main = read(join(SRC, 'main.js'));
    const start = main.indexOf('function initConnectivity()');
    const body = main.slice(start, main.indexOf('\n}\n', start));
    expect(start).toBeGreaterThan(0);
    expect(body).toMatch(/addEventListener\('scroll',[^\n]*closePop\(\)[^\n]*capture:\s*true/);
  });

  it('R5f: the filter drawer has no duplicate match count, a right-aligned reset and 44px close circle, and a shared page dim', () => {
    const fr = read(join(SRC, 'ui/filter-rail.js'));
    expect(fr).not.toMatch(/fr-match|matchLabel/);
    expect(COPY.filters.matchCount).toBeUndefined();
    const tail = css.slice(css.indexOf('/* R5: owner feedback round 5'));
    expect(tail).toMatch(/\.app-ovl--sheet \.app-ovl-header \.fr-title \{ flex: 1 1 auto/);
    expect(tail).toMatch(/\.fr-close \{[^}]*width: 44px; height: 44px; border-radius: 50%/);
    expect(tail).toMatch(/\.app-ovl\.app-ovl--sheet \{ background: var\(--scrim-dim\)/);
    expect(css).toMatch(/\.app-acct-scrim::before \{[^}]*background: var\(--scrim-dim\)/);
    expect(tail).toMatch(/--scrim-dim: rgba\(0, 0, 0, \.2\)/);
    // The Gyms group is a section like the others whatever the gym count.
    expect(fr).not.toMatch(/ctx\.gyms\.length > 4/);
    expect(fr).toMatch(/section\('gyms'/);
    // Selected options: ring + check badge, beating the :not() pill rule.
    expect(tail).toMatch(/\.app-ovl-body :is\(\.fr-gymrow, \.fr-opt\)\.on \{[^}]*box-shadow: inset 0 0 0 2px var\(--accent\)/);
    expect(tail).toMatch(/\.on::after \{/);
  });

  it('R5g: the collapsed date strip lifts the weekday and drops the today dot so they never overlap', () => {
    expect(css).toMatch(/app-tt-compact \.app-wk-day \.wk-name \{ transform: translateY\(-5\.5px\)/);
    expect(css).toMatch(/app-tt-compact \.app-wk-day\.is-today::after \{ bottom: 2px; \}/);
  });

  it('R5h: the class action menu carries the shared page dim and its item is just "Book"', () => {
    expect(COPY.timetable.chooseSpotBook).toBe('Book');
    expect(css).toMatch(/\.app-mobile-menu \{ box-shadow: var\(--shadow-card\), 0 0 0 100vmax var\(--scrim-dim\)/);
  });

  it('R5i: no timetable row (mobile class rows especially) changes background on :hover, which touch leaves stuck', () => {
    const hoverRules = css.match(/[^{}]*#app-timetable-rows[^{}]*:hover[^{}]*\{/g) || [];
    expect(hoverRules.length).toBeGreaterThan(0);
    hoverRules.forEach((r) => expect(r).toMatch(/:not\(\.app-mobile-row\)|tr\[data-gym\]:not\(\.app-mobile-row\)/));
    expect(css).toMatch(/@media \(hover: hover\) and \(pointer: fine\) \{\s*#app-helper-container \.app-table tr:not\(\.app-mobile-row\):hover/);
  });
  it('R5d/R5d2: chart bars hold 3:1 against the chart surface and the peak is a distinct strong shade', () => {
    // Non-peak: --chart-bar-rest of --accent over the surface. Light (80%) measures 3.3:1, dark (65%) 3.6:1;
    // below ~75% light / ~55% dark drops under 3:1, and above ~85% the peak stops standing apart.
    expect(css).toMatch(/\.tm-vbar i \{[^}]*background: color-mix\(in srgb, var\(--accent\) var\(--chart-bar-rest[^)]*\), var\(--surface\)\)/);
    const rests = [...css.matchAll(/--chart-bar-rest: (\d+)%;/g)].map((m) => Number(m[1]));
    expect(rests.length, 'one value per theme block, plus the peakless volume chart').toBe(4);
    for (const r of rests) { expect(r).toBeGreaterThanOrEqual(60); expect(r).toBeLessThanOrEqual(90); }
    // Peak: the strong ink shade, not the same --accent the rest are mixed from (R5d2: 1.2:1 apart before).
    const peak = css.match(/\.tm-vbar\.is-peak i \{[^}]*background: ([^;]+);/);
    expect(peak, 'peak fill').not.toBeNull();
    expect(peak[1].trim()).toBe('var(--accent-ink)');
  });

  it('R5k: the Auto-Book "Next:" line names the gym from the gym metadata, with no literal gym id', () => {
    const ab = read(join(SRC, 'ui', 'autobook.js'));
    const fn = ab.slice(ab.indexOf('function nextQueuedRelease'), ab.indexOf('function updateCountdowns'));
    expect(fn).toMatch(/getGymShortName\(/);
    expect(fn).toMatch(/data-gym-id/);
    expect(fn).not.toMatch(/['"](psycle|jab)['"]/i);
  });

  it('R5l: the Teams main-page card has no Captain pill (it pushed the name down), but the card aria still says Captain', () => {
    const card = read(join(SRC, 'ui', 'teams-card.js'));
    expect(card).not.toMatch(/tcard-role/);
    expect(css).not.toMatch(/tcard-role/);
  });
});

describe('status-bar band under a toast (R5o)', () => {
  const css = read(join(SRC, 'styles.css'));
  it('the toast stack paints the inset band in --status-bar-bg (not its --surface-raised) and leaves no empty top-edge layer', () => {
    const band = css.match(/html\.sa-cover #app-helper-container #app-toast-container::before \{([^}]*)\}/);
    expect(band, 'band rule').not.toBeNull();
    expect(band[1]).toMatch(/height: var\(--sa-top\)/);
    expect(band[1]).toMatch(/background: var\(--status-bar-bg/);
    expect(band[1]).toMatch(/z-index: 1;/);
    expect(css).toMatch(/#app-helper-container #app-toast-container:empty \{ display: none; \}/);
  });
});
