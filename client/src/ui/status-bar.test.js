import { describe, it, expect, beforeEach, vi } from 'vitest';
import { statusBarToken, themeColorTags, syncStatusBar, initStatusBar, _resetStatusBarForTests } from './status-bar.js';
import { openPage, closePage, _resetForTests as resetModalNav } from './modal-nav.js';

// Token values as styles.css defines them (light / dark).
const TOKENS = { light: { '--header-solid': '#eee7da', '--bg': '#f6f1e8' }, dark: { '--header-solid': '#101010', '--bg': '#050505' } };
const readToken = (scheme, token) => TOKENS[scheme][token];
const tags = () => Array.from(document.querySelectorAll('meta[name="theme-color"]')).map((m) => [m.getAttribute('content'), m.getAttribute('media') || '']);

let mode = 'auto';
let pageOpen = false;
let mqListeners = [];
function stubMatchMedia(mobile = false) {
  window.matchMedia = (q) => ({
    matches: q.includes('max-width') ? mobile : false, media: q,
    addEventListener: (_t, fn) => { if (q.includes('prefers-color-scheme')) mqListeners.push(fn); }, removeEventListener() {},
  });
}

beforeEach(() => {
  _resetStatusBarForTests();
  document.head.innerHTML = '<meta name="theme-color" content="#eee7da" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#050505" media="(prefers-color-scheme: dark)">';
  document.body.innerHTML = '<div class="app-onboarding-container" style="display: none;"></div><div class="app-login-container" style="display: none;"></div>';
  mode = 'auto'; pageOpen = false; mqListeners = [];
  stubMatchMedia();
});

describe('statusBarToken', () => {
  it('is the header colour on the app shell and the page colour under a full-screen page or a flow', () => {
    expect(statusBarToken({})).toBe('--header-solid');
    expect(statusBarToken({ pageOpen: true })).toBe('--bg');
    expect(statusBarToken({ flowOpen: true })).toBe('--bg');
  });
});

describe('themeColorTags', () => {
  it('keeps one media-scoped tag per scheme in Auto so the browser follows a system switch on its own', () => {
    expect(themeColorTags('auto', { light: '#a', dark: '#b' })).toEqual([
      { content: '#a', media: '(prefers-color-scheme: light)' },
      { content: '#b', media: '(prefers-color-scheme: dark)' },
    ]);
  });
  it('writes one unscoped tag for a forced theme', () => {
    expect(themeColorTags('dark', { dark: '#b' })).toEqual([{ content: '#b', media: '' }]);
  });
});

describe('syncStatusBar', () => {
  it('Auto keeps both scheme tags (the old sync collapsed them to one unscoped tag, so a system switch could not apply)', () => {
    initStatusBar({ getMode: () => mode, isPageOpen: () => pageOpen, readToken });
    expect(tags()).toEqual([['#eee7da', '(prefers-color-scheme: light)'], ['#101010', '(prefers-color-scheme: dark)']]);
  });

  it('follows a theme preference change', () => {
    initStatusBar({ getMode: () => mode, isPageOpen: () => pageOpen, readToken });
    mode = 'dark'; syncStatusBar();
    expect(tags()).toEqual([['#101010', '']]);
    mode = 'light'; syncStatusBar();
    expect(tags()).toEqual([['#eee7da', '']]);
  });

  it('re-syncs on a system appearance change, on return to the app and on pageshow', () => {
    initStatusBar({ getMode: () => mode, isPageOpen: () => pageOpen, readToken });
    expect(mqListeners.length).toBe(1);
    mode = 'dark';
    mqListeners[0]();
    expect(tags()).toEqual([['#101010', '']]);
    mode = 'light';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(tags()).toEqual([['#eee7da', '']]);
    mode = 'dark';
    window.dispatchEvent(new Event('pageshow'));
    expect(tags()).toEqual([['#101010', '']]);
  });

  it('takes the page colour while a full-screen page is open and gives it back when it closes', () => {
    initStatusBar({ getMode: () => mode, isPageOpen: () => pageOpen, readToken });
    mode = 'light';
    pageOpen = true; window.dispatchEvent(new Event('app-pages-change'));
    expect(tags()).toEqual([['#f6f1e8', '']]);
    pageOpen = false; window.dispatchEvent(new Event('app-pages-change'));
    expect(tags()).toEqual([['#eee7da', '']]);
  });

  it('takes the page colour while onboarding or login shows, and restores it after', async () => {
    initStatusBar({ getMode: () => mode, isPageOpen: () => pageOpen, readToken });
    mode = 'light';
    const onb = document.querySelector('.app-onboarding-container');
    onb.style.display = 'flex';
    await Promise.resolve();
    expect(tags()).toEqual([['#f6f1e8', '']]);
    onb.style.display = 'none';
    await Promise.resolve();
    expect(tags()).toEqual([['#eee7da', '']]);
  });
});

describe('the band under an in-app notification (R5o)', () => {
  it('publishes the status-bar token as --status-bar-bg for whatever slides over the band, and follows a page opening', () => {
    initStatusBar({ getMode: () => mode, isPageOpen: () => pageOpen, readToken });
    const root = document.documentElement;
    expect(root.style.getPropertyValue('--status-bar-bg')).toBe('var(--header-solid)');
    pageOpen = true; window.dispatchEvent(new Event('app-pages-change'));
    expect(root.style.getPropertyValue('--status-bar-bg')).toBe('var(--bg)');
    pageOpen = false; window.dispatchEvent(new Event('app-pages-change'));
    expect(root.style.getPropertyValue('--status-bar-bg')).toBe('var(--header-solid)');
  });

  it('re-states the theme-color tags (new nodes) when a toast arrives or leaves, so iOS re-reads the band', () => {
    initStatusBar({ getMode: () => mode, isPageOpen: () => pageOpen, readToken });
    const before = Array.from(document.querySelectorAll('meta[name="theme-color"]'));
    window.dispatchEvent(new CustomEvent('app-toast-change', { detail: { count: 0 } }));
    const after = Array.from(document.querySelectorAll('meta[name="theme-color"]'));
    expect(after.length).toBe(before.length);
    expect(after.some((m) => before.includes(m))).toBe(false);
    expect(tags()).toEqual([['#eee7da', '(prefers-color-scheme: light)'], ['#101010', '(prefers-color-scheme: dark)']]);
  });
});

describe('modal-nav announces page open and close', () => {
  it('fires app-pages-change when a mobile page opens and when it closes', async () => {
    stubMatchMedia(true);
    resetModalNav();
    window.scrollTo = vi.fn();
    const el = document.createElement('div');
    el.className = 'app-ovl'; el.style.display = 'none';
    el.innerHTML = '<div class="app-ovl-card"><div class="app-ovl-header"><h4>T</h4><button class="app-ovl-close">x</button></div></div>';
    document.body.appendChild(el);
    const seen = vi.fn();
    window.addEventListener('app-pages-change', seen);
    openPage(el, { id: 'p' });
    expect(seen).toHaveBeenCalledTimes(1);
    closePage(el);
    await new Promise((r) => setTimeout(r, 20));
    expect(seen).toHaveBeenCalledTimes(2);
    window.removeEventListener('app-pages-change', seen);
  });
});
