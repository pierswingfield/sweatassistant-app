// The one owner of the status-bar / safe-area colour (R5m).
//
// The colour iOS and Android paint behind the status bar comes from <meta name="theme-color"> (iOS
// before 26, Android, desktop Chrome) or from the page pixels at the top edge (iOS 26+). Both must say
// the same thing, and both must be re-stated whenever either input changes:
//   - the surface on top: an open full-screen page (modal-nav) or an onboarding/login flow shows --bg at
//     the top edge; otherwise the app header (--header-solid) does;
//   - the theme: the user's Auto/Light/Dark choice and, in Auto, the system appearance.
// In Auto the tags stay media-scoped (one per scheme), so the browser itself follows a system switch
// even while the app is suspended and no script runs. A forced theme writes one unscoped tag.
// Tags are REPLACED, never edited: iOS does not re-read a theme-color whose content attribute changes.
// The same decision is published to CSS as --status-bar-bg (`var(<token>)` on <html>), so anything that
// slides over the inset band (the toast stack, R5o) paints the band in the status-bar colour instead of
// its own surface: a toast's --surface-raised there turned the notch white on iOS 26+.

const FLOW_SEL = '.app-onboarding-container, .app-login-container';

/** Which token paints the top edge: '--bg' under a full-screen page or a pre-app flow, else the header. */
export function statusBarToken({ pageOpen = false, flowOpen = false } = {}) {
  return pageOpen || flowOpen ? '--bg' : '--header-solid';
}

/**
 * The theme-color tags for one state. mode: 'auto' | 'light' | 'dark'; colours: { light, dark } hex.
 * Auto keeps one media-scoped tag per scheme so the UA picks the right one natively on a system switch.
 */
export function themeColorTags(mode, colours) {
  if (mode === 'light' || mode === 'dark') return [{ content: colours[mode], media: '' }];
  return [
    { content: colours.light, media: '(prefers-color-scheme: light)' },
    { content: colours.dark, media: '(prefers-color-scheme: dark)' },
  ];
}

const FALLBACK = { light: '#eee7da', dark: '#101010' };

function liveScheme(doc, win) {
  const forced = doc.documentElement.getAttribute('data-theme');
  if (forced === 'light' || forced === 'dark') return forced;
  return win.matchMedia?.('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light';
}

// Resolve a token as it is under one scheme. The scheme on screen is read live. The other one (Auto
// mode needs both) is read by forcing data-theme for one synchronous read (no frame is painted in
// between) and putting it back; that value is cached per token and flow state, so the swap runs a
// handful of times per session, not on every sync.
const otherSchemeCache = new Map();
function readTokenFor(doc, win, scheme, token, flowOpen) {
  const css = (el) => getComputedStyle(el).getPropertyValue(token).trim().toLowerCase();
  const root = doc.documentElement;
  if (scheme === liveScheme(doc, win)) return css(root) || FALLBACK[scheme];
  const key = `${scheme}|${token}|${flowOpen ? 1 : 0}`;
  if (otherSchemeCache.has(key)) return otherSchemeCache.get(key);
  const prev = root.getAttribute('data-theme');
  root.setAttribute('data-theme', scheme);
  let v = '';
  try { v = css(root); }
  finally { if (prev === null) root.removeAttribute('data-theme'); else root.setAttribute('data-theme', prev); }
  v = v || FALLBACK[scheme];
  otherSchemeCache.set(key, v);
  return v;
}

function isFlowOpen(doc) {
  return Array.from(doc.querySelectorAll(FLOW_SEL)).some((el) => el.style.display !== 'none' && !el.hidden);
}

let deps = { getMode: () => 'auto', isPageOpen: () => false, readToken: null };

/** Current state of the inputs (exported for tests and debugging). */
export function statusBarState(doc = document, win = window) {
  const mode = deps.getMode();
  const flowOpen = isFlowOpen(doc);
  const token = statusBarToken({ pageOpen: !!deps.isPageOpen(), flowOpen });
  const read = deps.readToken || ((scheme, t) => readTokenFor(doc, win, scheme, t, flowOpen));
  const colours = {};
  for (const scheme of mode === 'auto' ? ['light', 'dark'] : [mode]) colours[scheme] = read(scheme, token);
  return { mode, token, tags: themeColorTags(mode, colours), cssValue: statusBarCssValue(token) };
}

/** The --status-bar-bg value for a token: the token itself, so it follows the theme with no re-sync. */
export function statusBarCssValue(token) {
  return `var(${token})`;
}

/** Re-derive the colour and replace the theme-color tags. Safe to call at any time and often. */
export function syncStatusBar(doc = document) {
  if (!doc.head) return null;
  const state = statusBarState(doc);
  doc.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  for (const t of state.tags) {
    const meta = doc.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    if (t.media) meta.setAttribute('media', t.media);
    meta.setAttribute('content', t.content);
    doc.head.appendChild(meta);
  }
  doc.documentElement.style.setProperty('--status-bar-bg', state.cssValue);
  return state;
}

let wired = false;
/**
 * Wire the re-sync triggers once: system appearance change, return to the app (visibilitychange,
 * pageshow), full-screen page open/close (modal-nav's `app-pages-change`), a toast showing or leaving
 * (toast-stack's `app-toast-change`), and a pre-app flow showing or hiding. Theme preference changes call syncStatusBar() directly (main.js applyTheme).
 */
export function initStatusBar({ getMode, isPageOpen, readToken } = {}, win = window, doc = document) {
  deps = { getMode: getMode || deps.getMode, isPageOpen: isPageOpen || deps.isPageOpen, readToken: readToken || null };
  if (!wired) {
    wired = true;
    const sync = () => syncStatusBar(doc);
    win.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener?.('change', sync);
    doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'visible') sync(); });
    win.addEventListener('pageshow', sync);
    win.addEventListener('app-pages-change', sync);
    // A toast arriving over or leaving the band (toast-stack.js): re-state the tags so iOS re-reads the
    // band colour once the notification is gone instead of keeping the toast's (R5o).
    win.addEventListener('app-toast-change', sync);
    if (typeof win.MutationObserver === 'function') {
      const watch = () => {
        const mo = new win.MutationObserver(sync);
        doc.querySelectorAll(FLOW_SEL).forEach((el) => mo.observe(el, { attributes: true, attributeFilter: ['style', 'hidden'] }));
      };
      if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', watch, { once: true });
      else watch();
    }
  }
  return syncStatusBar(doc);
}

export function _resetStatusBarForTests() { wired = false; otherSchemeCache.clear(); deps = { getMode: () => 'auto', isPageOpen: () => false, readToken: null }; }
