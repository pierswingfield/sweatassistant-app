// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { placeMenu, openAccountMenu, closeAccountMenu, isAccountMenuOpen, navGlyph } from './account-menu.js';
import { lensTarget } from '../nav-lens.js';

const tick = (ms = 10) => new Promise((r) => setTimeout(r, ms));

describe('placeMenu (WN-25 account menu)', () => {
  const vw = 360, vh = 740;
  const navItem = { left: 288, right: 348, top: 676, bottom: 732, width: 60, height: 56 };

  it('a bottom-nav anchor opens upwards, above the item', () => {
    const p = placeMenu(navItem, { width: 200, height: 160, vw, vh });
    expect(p.up).toBe(true);
    expect(p.top).toBe(676 - 8 - 160);
  });

  it('with alignX the menu icon column is centred on the nav icon x', () => {
    const iconCx = 318; // centre of the initials disc
    const p = placeMenu(navItem, { width: 200, height: 160, vw, vh, alignX: iconCx, iconX: 172 });
    expect(p.left + 172).toBe(iconCx);
  });

  it('stays inside the viewport edge even when alignment would push it out', () => {
    const p = placeMenu(navItem, { width: 200, height: 160, vw, vh, alignX: 355, iconX: 172 });
    expect(p.left).toBe(vw - 8 - 200);
  });

  it('a top-nav anchor opens downwards', () => {
    const p = placeMenu({ left: 900, right: 1000, top: 10, bottom: 50, width: 100, height: 40 }, { width: 200, height: 160, vw: 1280, vh: 800 });
    expect(p.up).toBe(false);
    expect(p.top).toBe(58);
  });
});

describe('menu glyphs', () => {
  it('are drawn in the bottom-nav icon style (24 grid, 1.8 stroke, round caps, no fill)', () => {
    for (const name of ['workout-log', 'favourites', 'settings']) {
      const g = navGlyph(name);
      expect(g).toContain('viewBox="0 0 24 24"');
      expect(g).toContain('stroke-width="1.8"');
      expect(g).toContain('stroke-linecap="round"');
      expect(g).toContain('fill="none"');
    }
  });
});

describe('glass lens follows the open menu (WN-25)', () => {
  let nav, home, acct;
  beforeEach(() => {
    window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
    document.body.innerHTML = `<nav class="app-bottom-nav">
      <button class="app-bottom-nav-btn active" data-tab="home"></button>
      <button class="app-bottom-nav-btn" data-tab="settings" aria-expanded="false"><span class="app-account-initials"></span></button></nav>`;
    nav = document.querySelector('.app-bottom-nav');
    [home, acct] = nav.querySelectorAll('button');
  });
  afterEach(() => { closeAccountMenu(); });

  it('sits under the account item while the menu is open, and returns when it closes without a choice', async () => {
    expect(lensTarget(nav)).toBe(home);
    openAccountMenu(acct, { onChoose() {} });
    expect(isAccountMenuOpen()).toBe(true);
    expect(lensTarget(nav)).toBe(acct);
    closeAccountMenu();
    expect(lensTarget(nav)).toBe(home);
  });

  it('on a choice the page activates the account item before the item collapses (no flick back)', async () => {
    const seen = [];
    openAccountMenu(acct, {
      onChoose(tab) {
        seen.push([tab, acct.getAttribute('aria-expanded')]);
        home.classList.remove('active'); acct.classList.add('active'); // what switchTab does
      },
    });
    document.querySelector('[data-account-tab="favourites"]').click();
    expect(lensTarget(nav)).toBe(acct);
    await tick();
    expect(seen).toEqual([['favourites', 'true']]);
    expect(acct.getAttribute('aria-expanded')).toBe('false');
    expect(lensTarget(nav)).toBe(acct);
  });
});
