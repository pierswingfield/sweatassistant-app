import { gymLoginChoiceHtml, bindGymLoginChoice } from './ui/gym-login-choice.js';
import { initPolicyLinks } from './ui/policies.js';
import { observeEdgeFades } from './ui/edge-fades.js';
import { parseLocation, legacyHashToPath, ACCOUNT_TABS } from './url-state.js';
import { currentRoute, navigate, pathFor, migrateLegacyHash, migrateLegacyPath, initRouter, stashReturnTo, takeReturnTo } from './router.js';
import { api, setToken, isLoggedIn } from './api';
import { setLinkedGyms, setGymCatalogue, getLinkedGyms, getAllLinkedGyms, getGymShortName, getDefaultGymId, getGymPresentation, canForGym } from './gym-context.js';
import { initTooltips } from './ui/tooltips';
import { setupPullToRefresh, cancelPullToRefresh } from './ui/pulltorefresh';
import { markScrollBusy, isScrollBusy } from './ui/scroll-state.js';
import { nextCollapseState, collapseMode, MOBILE_QUERY, SHORT_LANDSCAPE_QUERY } from './ui/scroll-collapse.js';
import { initGymLogoLoader } from './ui/gym-logo-loader.js';
import { initNavLens } from './nav-lens.js';
import { navNameLabel, measureNavLabel } from './ui/nav-name.js';
import { setCacheKeyPrefix, clearApiCache, invalidateApiCache } from './cache.js';
import { appConfig, initConfig } from './config';
import { coldBootDestination, shouldOpenInviteImmediately } from './ui/onboarding-routing.js';
import { restoreTeamInvite, pendingTeamInvite, prepareTeamInstall, finishTeamInviteHandoff, markTeamInviteSignup, syncTeamInviteSignup } from './team-invite-intent.js';
import { shouldShowOnboarding, resumeOnboarding, getPostLoginDestination, isOnboardingActive, advanceAfterLogin, maybeShowDailyInstallPrompt } from './ui/onboarding';
import { noSept } from './lib';
import { indexFavourites } from './favourites.js';
import { canBookAtAll, getIneligibleReason, unmeteredBadgeLabel } from './ui/credit-allowance.js';
import { escapeHtml, gymBrand, closeAllRails } from './ui/cards';
import { installBookingState } from './ui/booking-state.js';
import { applyGymLoadState, onGymLoadChange } from './ui/gym-load-state.js';
import { gymProblem, anyGymProblem, onGymProblemChange, syncLinkProblems } from './ui/gym-problem-state.js';
import * as headerGyms from './ui/header-gyms.js';
import { applyStaticCopy } from './copy.js';
import { COPY, formatCopyText } from './copy.js';
import { isSessionExpiredError, friendlyError } from './error-mapper.js';
import { resetWindowScroll, installStaleScrollGuard } from './scroll-reset.js';
import { syncTabScrollState } from './tab-scroll-state.js';
import { verifyEmailRequest, showVerifyEmailPage } from './ui/verify-email.js';
import { confirmEmailRequest, showConfirmEmailPage } from './ui/confirm-email.js';
import { notMeRequest, showNotMePage } from './ui/not-me.js';
import { resetPasswordRequest, showResetPasswordPage } from './ui/reset-password.js';
import { parseTeamsPath, stashPendingInvite, consumePendingInvite, clearPendingInvite } from './ui/teams-model.js';
import { initHeaderBars } from './ui/header-bar.js';
import { nav } from './nav-controller.js';
import { openAccountMenu, closeAccountMenu, isAccountMenuOpen } from './ui/account-menu.js';
import { initEdgeSwipeBack } from './ui/edge-swipe-back.js';
import { initSafeArea } from './safe-area.js';
import { installPressFeedback } from './ui/async-button.js';
import { createToastStack } from './ui/toast-stack.js';

installStaleScrollGuard();

// --- PWA install prompt capture ---
// Android/desktop Chromium fire `beforeinstallprompt` before the page is ready
// to act on it. Stash the event so the onboarding install step can trigger a
// native one-tap install. iOS never fires this — that path uses manual steps.
let installPromptEvent = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPromptEvent = e;
});
// Returns the captured prompt event once, then clears it (it's single-use).
export function consumeInstallPrompt() {
  const e = installPromptEvent;
  installPromptEvent = null;
  return e;
}

// Warm the caches the app needs to feel instant after onboarding: timetable
// (also feeds the active-studio list for spot maps) and the Auto-Book tab data.
export async function warmCaches() {
  try {
    const { prefetchTimetableData } = await import('./ui/timetable');
    prefetchTimetableData().catch(() => {});
  } catch (_) {}
  import('./ui/autobook').then(m => m.prefetchAutoBookData()).catch(() => {});
}

// Propagate the app name from the single source of truth (the server's
// config.js, via the templated index.html and /api/config) to all user-visible
// static surfaces that can't import it at runtime. initConfig() is called in
// checkAuth() to refresh it with the server's configured value.
const appleMeta = document.querySelector('meta[name="apple-mobile-web-app-title"]');

// Propagate the configured app name to the document title, the iOS web-app
// title meta, and every static [data-app-name] span in the SPA shell. The
// variable is the primary source; the server-side template-replace of the
// __APP_NAME__ placeholder remains as the no-JS fallback.
function applyAppName() {
  if (!appConfig.appName) return;
  document.title = appConfig.appName;
  if (appleMeta) appleMeta.setAttribute('content', appConfig.appName);
  document.querySelectorAll('[data-app-name]').forEach((el) => {
    el.textContent = appConfig.appName;
  });
  document.querySelectorAll('.app-logo').forEach((el) => {
    el.setAttribute('alt', `${appConfig.appName} logo`);
  });
  applyStaticCopy(document, { appName: appConfig.appName });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready.then((registration) => {
      registration.active?.postMessage({ type: 'SET_APP_NAME', appName: appConfig.appName });
    }).catch(() => {});
  }
}

applyStaticCopy();
applyAppName();

// Default settings — the single source of truth for new-user defaults.
// Reset to this on logout so a new user never inherits the previous user's settings.
const DEFAULT_SETTINGS = {
  manualBookingWindowWeeks: null, // debug-only override (1-4 weeks), null = use detected
  autoUpgradeEnabled: true,
  autoUpgradeInterval: '15min',
  autoUpgradeByDefault: true,     // auto-upgrade spots after every booking by default
  autoUpgradeKeepOriginalByDefault: false,
  debugMode: false,
  prefetchWeeks: 4,
  headerGyms: 'auto'              // how the app header shows gym chips: auto | always | never
};

// Global App State
export let currentUser = null;

function storedAccountEmail() {
  try { return localStorage.getItem('appUserEmail') || ''; } catch { return ''; }
}
function rememberAccountEmail(email) {
  try { if (email) localStorage.setItem('appUserEmail', email); } catch { /* storage unavailable */ }
}
export let userSettings = { ...DEFAULT_SETTINGS };

// UI Cache data to avoid constant reloading
export let cache = {
  profile: null,
  bookings: [],
  waitlists: [],
  bundles: [],
  timetable: {}, // keyed by date string
  autoBookings: null, // prefetch target for Auto-Book tab
  upgrades: undefined, // prefetch target for Auto-Book/Auto-Upgrade
  studioPrefs: null, // prefetch target for Auto-Book/Auto-Upgrade
  // C3-17 / C3-18: per-gym, keyed by gym id. `profile` above is only "the first
  // linked gym's", kept for the few single-gym fallbacks; anything asking about
  // ONE gym reads these through profileForGym() / gymSetting().
  profilesByGym: {},
  gymSettings: {},
  // F-12: one favourites index PER GYM ({ items, ids }), keyed by gym id. A missing key
  // means "not loaded" (callers treat it as no favourite, never as another gym's list).
  favouritesByGym: {},
};

// The gym-scoped half of settings for one gym, e.g. autoUpgradeByDefault. Falls
// back to the merged `userSettings` blob only when no gym is named or none has
// loaded yet (the same "unknown is permissive" rule as the capability flags).
export function gymSetting(gymId, key) {
  const perGym = gymId && cache.gymSettings ? cache.gymSettings[gymId] : null;
  if (perGym && key in perGym) return perGym[key];
  return userSettings[key];
}

/**
 * Whether Auto-Upgrade is enabled by default for new bookings at this gym.
 * Returns true iff the gym has the capability, the engine is enabled,
 * and default auto-upgrading is turned on in gym settings.
 */
export function isAutoUpgradeDefaultEnabled(gymId) {
  return canForGym('autoUpgrade', gymId)
    && gymSetting(gymId, 'autoUpgradeEnabled') !== false
    && !!gymSetting(gymId, 'autoUpgradeByDefault');
}

export function setGymSettingLocal(gymId, key, value) {
  if (!gymId) { userSettings[key] = value; return; }
  cache.gymSettings[gymId] = { ...(cache.gymSettings[gymId] || {}), [key]: value };
}

// One gym's profile (bookmarks live here). null when that gym's profile has not
// loaded, which callers treat as "no bookmarks", never as another gym's list.
export function profileForGym(gymId) {
  return (gymId && cache.profilesByGym && cache.profilesByGym[gymId]) || null;
}

// F-12: ONE gym's favourites index, or null when it has not loaded. Never falls back to
// another gym's list: provider studio ids collide across gyms.
export function favouritesForGym(gymId) {
  return (gymId && cache.favouritesByGym && cache.favouritesByGym[gymId]) || null;
}

// Apply a successful toggle locally (the server answered ok) so the heart flips with no refetch.
export function setFavouriteLocal(gymId, slot, on) {
  if (!gymId) return;
  const cur = favouritesForGym(gymId)?.items || [];
  const id = `${slot.studioId}0000${slot.dayOfWeek}0000${slot.startTime}`;
  const rest = cur.filter((f) => f.id !== id);
  cache.favouritesByGym[gymId] = indexFavourites(on ? [...rest, { ...slot, id }] : rest);
  window.dispatchEvent(new Event('app-favourites-changed'));
}

// --- THEME (Auto / Light / Dark) ---
// 'auto' follows the OS via prefers-color-scheme; 'light'/'dark' force via data-theme.
const THEME_KEY = 'appTheme';

export function getTheme() {
  return localStorage.getItem(THEME_KEY) || 'auto';
}

export function applyTheme(mode = getTheme()) {
  const root = document.documentElement;
  let effective;
  if (mode === 'light' || mode === 'dark') {
    root.setAttribute('data-theme', mode);
    effective = mode;
  } else {
    root.removeAttribute('data-theme'); // auto → CSS prefers-color-scheme decides
    effective = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  syncThemeColorMeta();
}

// Status-bar / safe-area colour comes from the EXPLICIT solid tokens (--header-solid while the header
// shows, --bg once it has scrolled away): no runtime alpha compositing, so the value is exactly
// what the design tokens say (light #EBEAE4 / #F4F2EC, dark #070A12 / #090D16).
function headerBackgroundHex() {
  const cs = getComputedStyle(document.documentElement);
  // Android / desktop Chrome only (iOS ignores theme-color). Always the header colour: the page-colour
  // switch on header hide only flickered the Android bar.
  return (cs.getPropertyValue('--header-solid').trim() || '#050505').toLowerCase();
}
// iOS does not re-read a media-scoped <meta name="theme-color"> when its content
// attribute changes, so drop the static tags and REPLACE one unscoped tag each time.
export function syncThemeColorMeta() {
  if (!document.body) return;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  meta.content = headerBackgroundHex();
  document.head.appendChild(meta);
}

export function setTheme(mode) {
  if (mode === 'auto') localStorage.removeItem(THEME_KEY);
  else localStorage.setItem(THEME_KEY, mode);
  applyTheme(mode);
}

// Apply persisted choice immediately (before first paint of the app shell).
applyTheme();
// <body> may not exist yet when this module first runs; colour it once it does.
document.addEventListener('DOMContentLoaded', syncThemeColorMeta);

// Re-sync theme-color when the OS theme changes (only matters in 'auto' mode,
// where the app follows the system and the notch colour must follow too).
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (getTheme() === 'auto') applyTheme('auto');
});

// --- TOAST NOTIFICATIONS ---
let toastStack = null;
function getToastStack(container) {
  if (!toastStack || toastStack.container !== container) { toastStack = createToastStack(container); toastStack.container = container; }
  return toastStack;
}
export function showToast(message, type = 'info') {
  // In-flight tactile buttons (async-button.js) read a flow's outcome from its success/error toast.
  if (type === 'success' || type === 'error') {
    try { window.dispatchEvent(new CustomEvent('app-haptic', { detail: { type, source: 'toast' } })); } catch (_) {}
  }
  const container = document.getElementById('app-toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `app-toast ${type}`;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
  toast.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');

  const icons = {
    success: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>',
    error: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>',
    warning: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>',
    info: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>',
  };

  const inner = document.createElement('div');
  inner.className = 'app-toast-inner';

  const iconEl = document.createElement('span');
  iconEl.className = 'app-toast-icon toast-icon';
  iconEl.innerHTML = icons[type] || icons.info;

  const msgEl = document.createElement('span');
  msgEl.className = 'app-toast-message toast-message';
  msgEl.textContent = message;

  const closeBtn = document.createElement('button');
  closeBtn.className = 'app-toast-close toast-close';
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', COPY.notifications.dismiss);
  closeBtn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';

  inner.append(iconEl, msgEl, closeBtn);
  toast.appendChild(inner);

  let handle = null;
  const dismiss = () => handle?.dismiss();
  closeBtn.addEventListener('click', dismiss);

  // Swipe up to dismiss gesture
  let startTouchY = 0;
  let currentTouchDelta = 0;
  let isTrackingTouch = false;

  toast.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
      isTrackingTouch = true;
      startTouchY = e.touches[0].clientY;
      currentTouchDelta = 0;
    }
  }, { passive: true });

  toast.addEventListener('touchmove', (e) => {
    if (!isTrackingTouch) return;
    const dy = e.touches[0].clientY - startTouchY;
    if (dy < 0) {
      currentTouchDelta = dy;
      toast.style.transition = 'none';
      toast.style.transform = `translateY(${dy}px)`;
    }
  }, { passive: true });

  toast.addEventListener('touchend', () => {
    if (!isTrackingTouch) return;
    isTrackingTouch = false;
    if (currentTouchDelta < -18) {
      toast.style.transition = '';
      dismiss(); // exit animates on from the dragged position
    } else {
      toast.style.transition = '';
      toast.style.transform = '';
    }
  }, { passive: true });

  // Tap anywhere on the toast to dismiss it; every variant auto-dismisses, errors linger longer.
  toast.addEventListener('click', dismiss);
  toast.addEventListener('mouseenter', () => handle?.pause());
  toast.addEventListener('mouseleave', () => handle?.resume());

  handle = getToastStack(container).show(toast, { duration: type === 'error' ? 6000 : 4000 });
  return handle;
}

// --- DEBUG LOG TERMINAL ---
let debugLogExpanded = true;

export function debugLog(message, type = 'info') {
  if (!userSettings.debugMode) return;
  
  const logEl = document.getElementById('app-debug-log');
  const terminal = document.getElementById('app-debug-terminal');
  if (!logEl || !terminal) return;
  
  terminal.style.display = 'block';
  
  const timestamp = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const colors = {
    info: 'var(--text-secondary)',
    success: 'var(--success)',
    error: 'var(--danger)',
    warning: 'var(--warning)',
    network: 'var(--info)',
    action: 'var(--accent)'
  };
  const color = colors[type] || colors.info;
  const prefix = type === 'network' ? '→' : type === 'action' ? '⚡' : type === 'error' ? '✕' : type === 'success' ? '✓' : '•';
  
  const line = document.createElement('div');
  line.style.cssText = `margin: 2px 0; line-height: 1.4; word-break: break-all;`;
  line.innerHTML = `<span style="color: var(--text-tertiary);">${timestamp}</span> <span style="color: ${color};">${prefix}</span> <span style="color: ${color};">${escapeHtml(message)}</span>`;
  logEl.appendChild(line);
  
  // Keep max 200 entries
  while (logEl.children.length > 200) {
    logEl.removeChild(logEl.firstChild);
  }
  
  if (debugLogExpanded) {
    logEl.scrollTop = logEl.scrollHeight;
  }
}

// Developer console logging, gated behind debug mode so production consoles
// stay quiet. Use for diagnostics that don't belong in the on-screen debug
// terminal (e.g. raw payload dumps during the auto-upgrade flow).
export function debugConsole(...args) {
  if (userSettings.debugMode) console.log(...args);
}

export function updateDebugTerminalVisibility() {
  const terminal = document.getElementById('app-debug-terminal');
  if (!terminal) return;
  terminal.style.display = userSettings.debugMode ? 'block' : 'none';
  applyCreditsTabGate();
}

// TEMP: credits hidden unless debugMode (restore by removing gate).
// Remove creditsTabAllowed/applyCreditsTabGate and their call sites (switchTab,
// updateDebugTerminalVisibility, init, popstate) to bring the Credits tab back.
function creditsTabAllowed() {
  return !!userSettings.debugMode;
}

function applyCreditsTabGate() {
  const allowed = creditsTabAllowed();
  document.querySelectorAll('.app-nav-btn[data-tab="buy-credits"]').forEach(btn => {
    btn.hidden = !allowed;
    btn.style.display = allowed ? '' : 'none';
  });
  document.documentElement.setAttribute('data-credits-tab', allowed ? 'on' : 'off');
  try { localStorage.setItem('appCreditsTabHint', allowed ? '1' : '0'); } catch (e) {}
  if (!allowed && currentTabId === 'buy-credits') switchTab('class-timetable');
  applyBackupMigrationGate();
}

// Developer group (Settings > General, R12 / D11): Timetable range, Backup & Migration and Test
// notifications are hidden until Debug mode is on. Export/import code is intact. Rides on
// applyCreditsTabGate's call sites, so it applies at init and whenever debug toggles, no reload needed.
function applyBackupMigrationGate() {
  const group = document.getElementById('app-settings-developer');
  if (!group) return;
  group.hidden = !userSettings.debugMode;
}

// --- TAB ROUTING ---
const tabButtons = document.querySelectorAll('.app-nav-btn');
const panels = document.querySelectorAll('.app-tab-content');

// Assigned by initHeaderAutoHide once its stateful scroll controller is ready.
// Routing can run earlier during boot, when a no-op is the safe behaviour.
let resetHeaderAutoHide = () => {};

// Expose on window so inline onclick handlers (e.g. "Buy Credits" button in timetable) can call it
window.switchTab = switchTab;


// The currently active tab — used by the shared pull-to-refresh dispatcher.
let currentTabId = null;
// Returning to Teams reopens the Team page that was showing when the member left the tab.
let lastTeamsRoute = null;
window.addEventListener('app-logout-triggered', () => { lastTeamsRoute = null; });

export function updateAccountNav() {
  const first = String(userSettings.firstName || '').trim().split(/\s+/)[0];
  const last = String(userSettings.lastName || '').trim();
  const initials = [first, last].filter(Boolean).map((n) => Array.from(n)[0]).join('').toLocaleUpperCase() || 'ME';
  // WN-25: the same account item in the mobile bottom nav and the desktop top nav; it opens the account menu.
  document.querySelectorAll('.app-nav-btn[data-tab="settings"]').forEach((button) => {
    button.removeAttribute('data-copy-text');
    button.removeAttribute('data-copy-aria-label');
    button.setAttribute('aria-label', first ? `${first}, account menu` : 'Account menu');
    if (!button.querySelector('.app-account-initials')) button.innerHTML = '<span class="app-account-initials" aria-hidden="true"></span><span class="app-account-nav-name"></span>';
    button.querySelector('.app-account-initials').textContent = initials;
    const nameEl = button.querySelector('.app-account-nav-name');
    const name = first || 'Account';
    // R5c: in the bottom nav a name that does not fit its tab reads "Me".
    nameEl.textContent = button.classList.contains('app-bottom-nav-btn')
      ? navNameLabel(name, button.clientWidth, (t) => measureNavLabel(nameEl, t))
      : name;
  });
}
if (typeof ResizeObserver !== 'undefined') {
  let navW = 0;
  const watch = () => {
    const nav = document.querySelector('.app-bottom-nav');
    if (!nav) return;
    new ResizeObserver(() => { if (nav.clientWidth !== navW) { navW = nav.clientWidth; updateAccountNav(); } }).observe(nav);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
}
window.addEventListener('app-account-name-changed', updateAccountNav);

// Phase 5 motion: a directional one-shot enter (opacity + 12px translate, CSS-owned) on the panel that
// becomes visible. Direction follows the bottom-nav order. Not played on first paint or for the same tab;
// the class is removed on animationend with a timeout fallback so a skipped event can never leave it on.
const TAB_ORDER = ['home', 'class-timetable', 'my-bookings', 'auto-book', 'teams', 'buy-credits', 'workout-log', 'favourites', 'settings', 'about'];
function playTabEnter(panel, fromId, toId) {
  if (!panel || !fromId || fromId === toId) return;
  const dir = TAB_ORDER.indexOf(toId) >= TAB_ORDER.indexOf(fromId) ? 'fwd' : 'back';
  panel.classList.remove('tab-enter-fwd', 'tab-enter-back');
  void panel.offsetWidth; // restart on rapid repeated taps
  panel.classList.add(`tab-enter-${dir}`);
  const done = () => panel.classList.remove('tab-enter-fwd', 'tab-enter-back');
  panel.addEventListener('animationend', done, { once: true });
  setTimeout(done, 400);
}

// opts.history: 'push' (default: a user-initiated change; the nav controller pushes a drill-down level or
// re-bases the back stack to [Home, tab]), 'replace' (swap the current level), or 'none' (boot / back:
// the URL already says where we are). opts.section: settings pane.
let savedTimetableScroll = null; // { body, grid } captured when leaving the Timetable tab
function switchTab(tabId, opts = {}) {
  let historyMode = opts.history || 'push';
  // TEMP: credits hidden unless debugMode (restore by removing gate)
  if (tabId === 'buy-credits' && !creditsTabAllowed()) { tabId = 'class-timetable'; if (historyMode === 'none') historyMode = 'replace'; }
  // A route change always starts with the full header. Reset the controller as
  // well as its classes so a later scroll can hide it again.
  resetHeaderAutoHide();
  cancelPullToRefresh();
  closeAccountMenu({ focusAnchor: false }); // a route change (Back, a link) never leaves the menu floating
  // Search (text + picked suggestion filter) now survives leaving the tab; a re-tap of Timetable resets it.
  const prevTabId = currentTabId;
  if (prevTabId !== tabId) closeAllRails(); // leaving a page closes any card left swiped open there
  // Remember where the Timetable was scrolled so coming back restores it (re-tapping resets instead).
  if (prevTabId === 'class-timetable' && tabId !== 'class-timetable') {
    savedTimetableScroll = { body: document.querySelector('main.app-body')?.scrollTop || 0, grid: document.querySelector('#app-timetable-grid')?.scrollTop || 0 };
  }
  if (prevTabId === 'teams' && currentRoute().teams?.view === 'team') lastTeamsRoute = { ...currentRoute().teams };
  const preserveTeams = tabId === 'teams' && prevTabId !== 'teams' && !opts.teams && !!lastTeamsRoute;
  if (preserveTeams) opts = { ...opts, teams: lastTeamsRoute };
  if (tabId === 'teams' && opts.teams?.view === 'list') lastTeamsRoute = null;
  currentTabId = tabId;
  const targetPanelId = `app-panel-${tabId}`;

  // Update nav buttons (top, bottom, and subnav share the .app-nav-btn class).
  // data-tab-group lets one button (e.g. the merged mobile Settings tab) stay
  // active across several tab ids (settings + about).
  tabButtons.forEach(btn => {
    const group = btn.getAttribute('data-tab-group');
    const match = btn.getAttribute('data-tab') === tabId
      || (group && group.split(' ').includes(tabId));
    btn.classList.toggle('active', match);
  });

  // Update panels
  panels.forEach(panel => {
    if (panel.id === targetPanelId) {
      panel.style.display = 'flex';
    } else {
      panel.style.display = 'none';
    }
  });

  playTabEnter(document.getElementById(targetPanelId), prevTabId, tabId);

  const bodyScroller = document.querySelector('main.app-body');
  syncTabScrollState(bodyScroller, tabId);

  // Each tab starts at the top (window on mobile, inner scroller on desktop).
  try {
    resetWindowScroll();
    if (!(tabId === 'class-timetable' && savedTimetableScroll)) {
      bodyScroller?.scrollTo?.(0, 0);
      document.querySelector('#app-timetable-grid')?.scrollTo?.(0, 0);
    }
  } catch (e) { /* jsdom */ }

  // U4-19: the tab lives in the PATH (/bookings, /settings/about ...) so refresh, back/forward
  // and shared links restore it. Skip when the URL already names this tab (keeps any query).
  if (historyMode !== 'none' && routeDiffers(tabId, opts.section, opts.teams)) {
    navigate(pathFor(tabId === 'about' ? { tab: 'settings', section: 'about' } : { tab: tabId, section: opts.section, teams: opts.teams }),
      { replace: historyMode === 'replace' });
  }

  // Trigger tab-specific loading/rendering
  triggerTabRender(tabId, { preserveTeams });
}

function routeDiffers(tabId, section, teams) {
  const r = currentRoute();
  const want = tabId === 'about' ? 'settings' : tabId;
  if (!r.valid || r.tab !== want) return true;
  // T-1: Teams has sub-routes (/teams/<id>, /t/<token>); tapping the Teams tab returns to the list.
  if (want === 'teams') return pathFor({ tab: 'teams', teams: teams || { view: 'list' } }) !== pathFor({ tab: 'teams', teams: r.teams });
  return want === 'settings' && !!section && r.section !== section;
}

async function triggerTabRender(tabId, { preserveTeams = false } = {}) {
  try {
    await nav.idle(); // a back-stack re-base may still be settling the URL the tab reads
    if (tabId === 'home') {
      const { initHome } = await import('./ui/home');
      initHome();
    } else if (tabId === 'class-timetable') {
      const { initTimetable } = await import('./ui/timetable');
      const keep = savedTimetableScroll; savedTimetableScroll = null;
      const done = initTimetable();
      if (keep) {
        const restore = () => { try { const b = document.querySelector('main.app-body'), g = document.querySelector('#app-timetable-grid'); if (b) b.scrollTop = keep.body; if (g) g.scrollTop = keep.grid; } catch (e) { /* jsdom */ } };
        restore(); requestAnimationFrame(restore); done.then(restore, () => {});
      }
    } else if (tabId === 'my-bookings') {
      const { renderBookings } = await import('./ui/bookings');
      renderBookings();
    } else if (tabId === 'auto-book') {
      const { initAutoBook } = await import('./ui/autobook');
      initAutoBook();
    } else if (tabId === 'teams') {
      const { initTeams } = await import('./ui/teams');
      initTeams({ preserve: preserveTeams });
    } else if (tabId === 'buy-credits') {
      refreshUserData(true); // fire-and-forget — update credit badge with fresh counts
      const { initBundles } = await import('./ui/credits');
      initBundles();
    } else if (tabId === 'settings') {
      const { initSettings } = await import('./ui/settings');
      initSettings();
    } else if (tabId === 'workout-log') {
      const { renderWorkoutLog } = await import('./ui/workout-log-page.js');
      renderWorkoutLog();
    } else if (tabId === 'favourites') {
      const { initFavouritesPane, renderFavouritesPane } = await import('./ui/favourites-pane.js');
      initFavouritesPane();
      renderFavouritesPane(); // painted from live caches each time it is shown
    }
  } catch (err) {
    console.error(`Error rendering tab ${tabId}:`, err);
    showToast(COPY.static.errorOpeningTab, 'error');
  }
}

// Attach Tab Navigation Listeners
tabButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    const tabId = btn.getAttribute('data-tab');
    // An open account menu does not swallow nav taps: another tab closes the menu (its back-stack level
    // pops first) and then navigates there, the glass lens moving straight to it.
    if (tabId !== 'settings' && isAccountMenuOpen()) {
      closeAccountMenu({ focusAnchor: false, then: () => btn.click() });
      return;
    }
    // Re-tapping Timetable while already on the Timetable tab restores default filters.
    if (tabId === 'class-timetable' && currentTabId === 'class-timetable') {
      import('./ui/timetable.js').then(m => m.resetToDefaultFilters?.());
      try { document.querySelector('main.app-body')?.scrollTo?.(0, 0); document.querySelector('#app-timetable-grid')?.scrollTo?.(0, 0); } catch (e) { /* jsdom */ }
      return;
    }
    // WN-25 (D12): the account item opens the account menu on every tap.
    if (tabId === 'settings') {
      const current = currentTabId === 'about' ? 'settings' : (ACCOUNT_TABS.includes(currentTabId) ? currentTabId : null);
      openAccountMenu(btn, { current, onChoose: openAccountTab });
      return;
    }
    switchTab(tabId, tabId === 'teams' && currentTabId === 'teams' ? { teams: { view: 'list' } } : {});
  });
});

// WN-25: a choice from the account menu. Workout log, Favourites and Settings are ROOT pages, like
// the other bottom-nav tabs: choosing one re-bases the back stack to Home > page (flat mode: just the
// page), so Back never lands on whatever screen the menu was opened from (that used to be Settings
// when the account item was already active). On mobile, choosing Settings inside a Settings pane
// returns to the Settings list.
function openAccountTab(tab) {
  if (tab === 'settings') {
    if ((currentTabId === 'settings' || currentTabId === 'about') && window.matchMedia('(max-width: 900px)').matches) {
      const lay = document.querySelector('.app-settings-layout');
      if (lay && lay.classList.contains('show-pane')) { navigate('/settings'); lay.classList.remove('show-pane'); return; }
    }
    switchTab('settings');
    return;
  }
  switchTab(tab, currentTabId === tab ? { history: 'none' } : {}); // same page: repaint, no new level
}

initHeaderBars();
// T8: mobile Bookings -> Auto-Book bar, and the Auto-Book page's Back button.
document.getElementById('app-bookings-autobook-bar')?.addEventListener('click', () => switchTab('auto-book'));
document.getElementById('app-autobook-back-btn')?.addEventListener('click', () => {
  // Auto-Book's parent is Bookings (mobile): the stack always has it below, deep link or not.
  if (nav.canGoBack()) nav.back({ source: 'button' });
  else switchTab('my-bookings', { history: 'replace' });
});

// --- PULL-TO-REFRESH ---
// Most mobile tabs scroll inside <main class="app-body">. The timetable's class
// rows use their own scrollport so its pinned date/filter rails do not bounce.
async function refreshActiveTab() {
  headerGyms.markStrong(); // chips return to full strength, then fade again
  try {
    if (currentTabId === 'home') {
      await invalidateApiCache('/api/auto-book');
      await invalidateApiCache('/api/auto-upgrade');
      await invalidateApiCache('/api/bookings');
      await invalidateApiCache('/api/favourites');
      await invalidateApiCache('/api/profile');
      await invalidateApiCache('/api/credits');
      await invalidateApiCache('/api/eligibility');
      await invalidateApiCache('/api/membership');
      await invalidateApiCache('/api/attendance-totals');
      await invalidateApiCache('/api/history');
      await invalidateApiCache('/api/metadata');
      const { refreshHome } = await import('./ui/home');
      await refreshHome();
    } else if (currentTabId === 'class-timetable') {
      // Events are fetched without TTL (always fresh), but bookings/waitlists
      // use a 2-min API cache — invalidate so the refresh is a true reload.
      // Profile too, so the credit badge updates on refresh.
      await invalidateApiCache('/api/bookings');
      await invalidateApiCache('/api/waitlists');
      await invalidateApiCache('/api/profile');
      // Credits are now cached too; a refresh that drops the profile but keeps
      // a stale balance shows the old credit count next to fresh bookings.
      await invalidateApiCache('/api/credits');
      const { prefetchTimetableData } = await import('./ui/timetable');
      await prefetchTimetableData(true);
      refreshUserData(true); // fire-and-forget badge update
    } else if (currentTabId === 'my-bookings') {
      await invalidateApiCache('/api/bookings');
      await invalidateApiCache('/api/waitlists');
      await invalidateApiCache('/api/auto-upgrade');
      await invalidateApiCache('/api/profile');
      // Credits are now cached too; a refresh that drops the profile but keeps
      // a stale balance shows the old credit count next to fresh bookings.
      await invalidateApiCache('/api/credits');
      const { renderBookings } = await import('./ui/bookings');
      await renderBookings();
      refreshUserData(true); // fire-and-forget badge update
    } else if (currentTabId === 'auto-book') {
      await invalidateApiCache('/api/auto-book');
      await invalidateApiCache('/api/auto-upgrade');
      await invalidateApiCache('/api/profile');
      // Credits are now cached too; a refresh that drops the profile but keeps
      // a stale balance shows the old credit count next to fresh bookings.
      await invalidateApiCache('/api/credits');
      await invalidateApiCache('/api/settings');
      const { refreshAutoBookTab } = await import('./ui/autobook');
      await refreshAutoBookTab();
    } else if (currentTabId === 'teams') {
      const { initTeams } = await import('./ui/teams');
      await initTeams();
    } else if (currentTabId === 'buy-credits') {
      await invalidateApiCache('/api/bundles');
      await invalidateApiCache('/api/profile');
      // Credits are now cached too; a refresh that drops the profile but keeps
      // a stale balance shows the old credit count next to fresh bookings.
      await invalidateApiCache('/api/credits');
      cache.bundles = [];
      const { initBundles } = await import('./ui/credits');
      await initBundles();
      refreshUserData(true); // fire-and-forget badge update
    } else if (currentTabId === 'settings') {
      // Re-fetch settings from the server so the refresh is a true data reload,
      // not just a re-application of in-memory state.
      await invalidateApiCache('/api/settings');
      // Drop every linked gym's SWR entries (prefix match covers each `?gymId=`),
      // so the re-render below truly refetches instead of serving a fresh-enough row.
      for (const path of ['/api/membership', '/api/credits', '/api/eligibility', '/api/profile', '/api/favourites', '/api/my-gyms']) {
        await invalidateApiCache(path).catch(() => {});
      }
      refreshUserData(true); // fire-and-forget: credit badges / per-gym profile
      const settings = await api.getSettings();
      if (settings && Object.keys(settings).length > 0) {
        Object.assign(userSettings, settings);
        headerGyms.setMode(userSettings.headerGyms);
        updateAccountNav();
      }
      const { initSettings } = await import('./ui/settings');
      await initSettings();
    } else if (currentTabId === 'workout-log') {
      const { renderWorkoutLog } = await import('./ui/workout-log-page.js');
      renderWorkoutLog();
    } else if (currentTabId === 'favourites') {
      await invalidateApiCache('/api/favourites').catch(() => {});
      await refreshUserData(true);
      const { renderFavouritesPane } = await import('./ui/favourites-pane.js');
      renderFavouritesPane();
    }
  } catch (err) {
    console.error('[PullToRefresh] refreshActiveTab failed:', err);
  }
}

const scrollBody = document.querySelector('main.app-body');
if (scrollBody) {
  // Timetable has a separate class-list scroller so its sticky rails stay outside native bounce.
  // Settings now refreshes too (gym membership/credits/eligibility/profile): see refreshActiveTab.
  setupPullToRefresh(scrollBody, refreshActiveTab, {
    isEnabled: () => currentTabId !== 'class-timetable',
    getScrollTop: () => scrollBody.scrollTop,
    getMaxScroll: () => Math.max(0, scrollBody.scrollHeight - scrollBody.clientHeight),
    scrollTargets: [scrollBody, window],
  });
}
const timetableScroll = document.querySelector('#app-timetable-grid');
if (timetableScroll) {
  setupPullToRefresh(timetableScroll, refreshActiveTab, {
    isEnabled: () => currentTabId === 'class-timetable',
    getScrollTop: () => timetableScroll.scrollTop,
    getMaxScroll: () => Math.max(0, timetableScroll.scrollHeight - timetableScroll.clientHeight),
    scrollTargets: [timetableScroll],
  });
}

// --- TAB REFRESH BUTTONS ---
document.querySelectorAll('.app-tab-refresh-btn').forEach(btn => {
  btn.addEventListener('click', async () => {
    if (btn.classList.contains('refreshing')) return;
    btn.classList.add('refreshing');
    try {
      await refreshActiveTab();
    } finally {
      btn.classList.remove('refreshing');
    }
  });
});

// --- SERVICE WORKER & PUSH REGISTRATION ---
let serviceWorkerRegistration = null;
// What the worker did on this device, shown with the "not ready" error so a
// phone (no devtools) can report why push cannot start.
const swDiagnostics = { registerError: '', lastState: '', registeredAt: Date.now() };
// The worker's own lifecycle breadcrumbs (sw.js swDiag), posted as messages.
// Listening at module load catches the install step of a first registration.
const swTrail = [];
if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type !== 'SW_DIAG') return;
    swTrail.push(event.data);
    if (swTrail.length > 12) swTrail.shift();
  });
  navigator.serviceWorker.startMessages?.();
}
function swInstallTrail() {
  if (!swTrail.length) return '; sw: no messages';
  const t0 = swTrail[0].t;
  return `; sw: ${swTrail.map((s) => `+${Math.round((s.t - t0) / 1000)}s ${s.step}${s.detail ? ` ${s.detail}` : ''}`).join(' > ')}`;
}
function swStateSummary(reg) {
  const parts = [
    `active=${reg?.active?.state || 'none'}`,
    `installing=${reg?.installing?.state || 'none'}`,
    `waiting=${reg?.waiting?.state || 'none'}`,
    `controlled=${!!navigator.serviceWorker?.controller}`,
  ];
  if (swDiagnostics.lastState) parts.push(`last=${swDiagnostics.lastState}`);
  if (swDiagnostics.registerError) parts.push(`register: ${swDiagnostics.registerError}`);
  return parts.join(', ');
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    // Versioned by this bundle's own hashed file name. An edge cache keys on
    // the full URL, so each build fetches a fresh worker even if an older
    // /sw.js is still cached somewhere (Cloudflare held one for 4 h).
    const swVersion = new URL(import.meta.url).pathname.split('/').pop().replace(/\.js$/, '');
    const reg = await navigator.serviceWorker.register(`/sw.js?v=${encodeURIComponent(swVersion)}`, { scope: '/' });
    serviceWorkerRegistration = reg;
    debugConsole('[SW] Service Worker registered successfully scope:', reg.scope);
    swDiagnostics.registerError = '';
    const trackInstall = (worker) => worker?.addEventListener('statechange', () => {
      swDiagnostics.lastState = `${worker.state}@${Math.round((Date.now() - swDiagnostics.registeredAt) / 1000)}s`;
    });
    trackInstall(reg.installing);
    reg.addEventListener('updatefound', () => trackInstall(reg.installing));
    
    // Listen for messages from the service worker (e.g. push notification deep links)
    navigator.serviceWorker.addEventListener('message', async (event) => {
      if (!event.data) return;
      if (event.data.type === 'NAVIGATE') {
        // New SW sends {path}; a still-cached old SW sends {hash}. Either way go through the router.
        const target = event.data.path || (event.data.hash ? legacyHashToPath(event.data.hash) : null);
        if (target) {
          const r = parseLocation(target.split('?')[0], '');
          // T-5: a Team push opens its Team page, so the Teams sub-route travels too.
          if (r.valid) switchTab(r.tab, { section: r.section, ...(r.teams ? { teams: r.teams } : {}) });
        }
      } else if (event.data.type === 'PUSH_RECEIVED') {
        // If we are on the bookings tab, refresh it automatically so they see the new spot
        if (currentTabId === 'my-bookings') {
          try {
            const { invalidateApiCache } = await import('./cache');
            await invalidateApiCache('/api/bookings').catch(() => {});
            await invalidateApiCache('/api/auto-upgrade').catch(() => {});
            const { renderBookings } = await import('./ui/bookings');
            renderBookings();
          } catch (e) {
            console.warn('[App] Failed to auto-refresh bookings after push', e);
          }
        }
      }
    });
    
    updatePushStatusUI();
  } catch (err) {
    swDiagnostics.registerError = `${err?.name || 'Error'}: ${err?.message || err}`;
    console.error('[SW] Service Worker registration failed:', err);
    updatePushStatusUI();
  }
}

export async function updatePushStatusUI() {
  const toggleBtn = document.getElementById('app-push-toggle-btn');
  const statusDesc = document.getElementById('app-push-status-desc');
  if (!toggleBtn || !statusDesc) return;

  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  const isStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;

  // If SW not yet registered in this session, try to get existing registration (e.g. page reload)
  if (!serviceWorkerRegistration && 'serviceWorker' in navigator) {
    try {
      const existing = await navigator.serviceWorker.getRegistration('/');
      if (existing) serviceWorkerRegistration = existing;
    } catch (_) {}
  }

  if (!serviceWorkerRegistration) {
    if (isIOS && !isStandalone) {
      toggleBtn.textContent = COPY.notifications.requiresInstall;
      toggleBtn.disabled = true;
      statusDesc.textContent = COPY.notifications.iosInstallHelp;
    } else {
      toggleBtn.textContent = COPY.notifications.unsupported;
      toggleBtn.disabled = true;
      statusDesc.textContent = COPY.notifications.unsupportedHelp;
    }
    return;
  }

  if (!('PushManager' in window)) {
    if (isIOS && isStandalone) {
      toggleBtn.textContent = COPY.notifications.unsupported;
      toggleBtn.disabled = true;
      statusDesc.textContent = COPY.notifications.iosVersionHelp;
    } else {
      toggleBtn.textContent = COPY.notifications.unsupported;
      toggleBtn.disabled = true;
      statusDesc.textContent = COPY.notifications.unsupportedHelp;
    }
    return;
  }

  const subscription = serviceWorkerRegistration.active
    ? await serviceWorkerRegistration.pushManager.getSubscription().catch(() => null)
    : null;
  if (subscription) {
    toggleBtn.textContent = COPY.notifications.disablePush;
    toggleBtn.className = 'app-btn app-btn--sm app-btn--secondary ui-enable-push';
    statusDesc.textContent = COPY.notifications.pushEnabled;
  } else {
    toggleBtn.textContent = COPY.notifications.enablePush;
    toggleBtn.className = 'app-btn app-btn--sm app-btn--secondary ui-enable-push';
    statusDesc.textContent = formatCopyText(COPY.notifications.pushHelp);
  }
}

// Convert URL-safe base64 string to Uint8Array for VAPID key
function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding)
    .replace(/\-/g, '+')
    .replace(/_/g, '/');

  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

// Safari rejects pushManager calls ("requires a service worker") while the
// registration has no ACTIVE worker yet, e.g. the first launch after a deploy
// or a fresh Add to Home Screen. Wait for one, bounded so a failed install
// shows a message instead of hanging the button.
async function activeRegistration(timeoutMs = 10000) {
  if (serviceWorkerRegistration?.active) return serviceWorkerRegistration;
  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((resolve) => setTimeout(() => resolve(null), timeoutMs)),
  ]);
  if (reg) serviceWorkerRegistration = reg;
  return reg;
}

// Single-flight: a second tap (or the onboarding handler plus a card handler)
// while one toggle is running joins it instead of starting another, which used
// to subscribe twice and store two rows (two pushes per notification).
let pushToggleInFlight = null;

function setPushBusy(busy) {
  const btn = document.getElementById('app-push-toggle-btn');
  if (!btn) return;
  btn.disabled = busy;
  btn.setAttribute('aria-busy', busy ? 'true' : 'false');
  if (busy) btn.textContent = COPY.notifications.enablingPush || 'Enabling…';
}

export function togglePushSubscription() {
  if (!serviceWorkerRegistration) return Promise.resolve();
  if (pushToggleInFlight) return pushToggleInFlight;
  pushToggleInFlight = runPushToggle().finally(() => { pushToggleInFlight = null; });
  return pushToggleInFlight;
}

async function runPushToggle() {
  setPushBusy(true);
  try {
    // Permission first and synchronously from the tap (iOS wants it inside the
    // gesture), while the key fetch and worker activation run alongside it
    // instead of before it. Previously the activation wait (up to 10 s on a
    // fresh Home Screen install) ran before the prompt.
    const existing = serviceWorkerRegistration.active
      ? await serviceWorkerRegistration.pushManager.getSubscription().catch(() => null)
      : null;
    if (existing) {
      await existing.unsubscribe();
      await api.unsubscribePush(existing.endpoint);
      showToast(COPY.notifications.pushDisabled, 'info');
      return;
    }
    const permissionP = Notification.permission === 'granted' ? Promise.resolve('granted') : Notification.requestPermission();
    const keyP = api.getVapidPublicKey();
    const regP = activeRegistration();
    keyP.catch(() => {}); regP.catch(() => {});
    const permission = await permissionP;
    if (permission !== 'granted') throw new Error(COPY.notifications.permissionDenied);
    const registration = await regP;
    if (!registration) throw new Error(`${COPY.notifications.workerNotReady} (${swStateSummary(serviceWorkerRegistration)}${swInstallTrail()})`);
    // A subscription may already exist (activation raced the check above): reuse it.
    let sub = await registration.pushManager.getSubscription();
    if (!sub) {
      sub = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(await keyP),
      });
    }
    // The server stores one row per endpoint and sends the single confirmation
    // push itself; the UI does not wait for that push.
    await api.subscribePush(sub);
    showToast(COPY.notifications.pushEnabledToast, 'success');
  } catch (err) {
    console.error('[Push] Toggle failed:', err);
    showToast(friendlyError(err), 'error');
  } finally {
    setPushBusy(false);
    updatePushStatusUI();
  }
}

// --- MULTI-GYM CREDIT & STATUS BADGE UPDATE ---

// Sums NormalizedCredit (`{ typeName, count }`). It used to require a raw
// `c.credit_type` object and skipped every entry without one — once /api/credits
// started returning normalized rows, the header badge read "0 cr" for an account
// holding 14 credits. A credit total that silently reads zero is worse than an
// error: it looks like a real balance.
function sumCredits(credits) {
  return (credits || []).reduce((sum, c) => {
    const count = Number(c.count) || 0;
    return count > 0 ? sum + count : sum;
  }, 0);
}

// Gym logo on the gym's brand plate. The header ALWAYS uses the 1:1 (square) form on one fixed-size square
// plate, so every gym's chip is the same size and shape (DESIGN.md §3.3 gym identity: one variant per surface).
// A gym with no mark asset gets its first letter (gymBrand's own fallback), never another form.
function gymBadgeLogo(gymId) {
  const square = gymBrand(gymId, 'square');
  return `<span class="app-hgb-logo" aria-hidden="true" style="background:${square.brandBg}">${square.logo}</span>`;
}

function renderGymBadge(container, gymId, shortName, isMetered, total, credits) {
  const badge = document.createElement('button');
  badge.type = 'button';
  badge.className = 'app-header-gym-badge';
  badge.setAttribute('data-gym', gymId);
  if (isMetered) {
    badge.innerHTML = `${gymBadgeLogo(gymId)}<span class="app-hgb-pill">${escapeHtml(total)}<span class="app-hgb-unit"> ${COPY.shell.creditUnit}</span></span>`;
    badge.title = formatCopyText(COPY.shell.creditBadgeTitle, { gymName: shortName, total, plural: total !== 1 ? 's' : '' });
  } else if (canBookAtAll(gymId)) {
    // "Active" alone reads as "this is the currently-selected gym" rather than
    // "your membership is active" — found ambiguous 2026-09-02, back when the
    // app did have a gym switcher. The switcher is gone, but "Member" is still
    // the clearer word for what this badge means; the full sentence lives in
    // the hover title. Gated on `canBookAtAll` (C3-3): permissive while
    // eligibility hasn't loaded yet (same unknown-defaults-ON rule as
    // capabilities), but never shown once the server has confirmed this
    // account has no active membership at this gym.
    badge.innerHTML = `${gymBadgeLogo(gymId)}<span class="app-hgb-pill member">${escapeHtml(unmeteredBadgeLabel(gymId))}</span>`;
    badge.title = formatCopyText(COPY.shell.membershipBadgeTitle, { gymName: shortName });
  } else {
    // C3-3: an unmetered gym with no active membership (and no usable
    // credits) is a real, confirmed state — showing "Member" here was the
    // bug this branch exists to fix, not a permissive default to preserve.
    badge.innerHTML = `${gymBadgeLogo(gymId)}<span class="app-hgb-pill">${COPY.shell.noMembershipBadge}</span>`;
    badge.title = formatCopyText(COPY.shell.ineligibleBadgeTitle, { gymName: shortName, reason: getIneligibleReason(gymId) || COPY.shell.noActiveMembership });
  }
  // The chip is a shortcut to that gym's own Settings pane (the credit modal it
  // used to open is gone). Keep the hover title (it carries the balance) but
  // give assistive tech the action.
  badge.setAttribute('aria-label', formatCopyText(COPY.shell.openGymSettings, { gymName: shortName }));
  badge.onclick = () => {
    switchTab('settings');
    import('./ui/settings').then((m) => m.openGymSettings(gymId)).catch((err) => console.error('Open gym settings failed:', err));
  };
  badge.insertAdjacentHTML('afterbegin', '<span class="app-hgb-bg" aria-hidden="true"></span>'); // the fading plate (see styles.css)
  badge.dataset.shortName = shortName;
  container.appendChild(badge);
  // U4-2: a chip rebuilt mid-load must keep animating.
  applyGymLoadState(container);
  applyGymProblemState(container);
  fitHeaderBadges(true);
  requestAnimationFrame(() => fitHeaderBadges(true)); // re-check once layout has settled
}

// Switch ALL badges to the small mark when the full set would overflow the header.
// Full width is measured (with the wide logos) on each render and cached; resize
// only compares against that cache, with 24px hysteresis so it cannot oscillate.
// U4-2: header chips double as per-gym loading indicators (state in gym-load-state.js).
onGymLoadChange(() => applyGymLoadState(document.getElementById('app-header-credits')));
onGymProblemChange(() => { const box = document.getElementById('app-header-credits'); applyGymProblemState(box); syncHeaderGyms(); });

/**
 * Header gym dot: a chip with a LOADING problem (login needed, re-login paused, throttled, load failed) swaps its
 * pill for the problem and reads in the warning colour (the existing `.inactive` pill). Zero credits / no
 * membership are ordinary balances and never touch this. Idempotent; the normal pill is restored when it clears.
 */
const GYM_PROBLEM_COPY = {
  'needs-relogin': { label: COPY.shell.gymLabelRelogin, title: COPY.shell.gymTitleRelogin },
  'relogin-suspended': { label: COPY.shell.gymLabelRelogin, title: COPY.shell.gymTitleSuspended },
  throttled: { label: COPY.shell.gymLabelThrottled, title: COPY.shell.gymTitleThrottled },
  'load-failed': { label: COPY.shell.gymLabelFailed, title: COPY.shell.gymTitleFailed },
};
function applyGymProblemState(root) {
  if (!root || !root.querySelectorAll) return;
  root.querySelectorAll('.app-header-gym-badge[data-gym]').forEach((chip) => {
    const pill = chip.querySelector('.app-hgb-pill');
    if (!pill) return;
    const kind = gymProblem(chip.getAttribute('data-gym'));
    if ((chip.dataset.problem || '') === (kind || '')) return;
    const name = chip.dataset.shortName || chip.getAttribute('data-gym');
    if (kind) {
      if (chip.dataset.problem === undefined) { chip.dataset.pillHtml = pill.innerHTML; chip.dataset.pillClass = pill.className; chip.dataset.title = chip.title; }
      chip.dataset.problem = kind;
      pill.className = 'app-hgb-pill inactive';
      pill.textContent = GYM_PROBLEM_COPY[kind].label;
      chip.title = formatCopyText(GYM_PROBLEM_COPY[kind].title, { gymName: name });
    } else {
      pill.className = chip.dataset.pillClass || 'app-hgb-pill';
      pill.innerHTML = chip.dataset.pillHtml || '';
      chip.title = chip.dataset.title || '';
      delete chip.dataset.problem; delete chip.dataset.pillHtml; delete chip.dataset.pillClass; delete chip.dataset.title;
    }
  });
}
document.addEventListener('hgym-mode', () => requestAnimationFrame(() => fitHeaderBadges(true)));
let fullBadgesWidth = 0;
let badgeFitObserver = null;
function fitHeaderBadges(remeasure) {
  const box = document.getElementById('app-header-credits');
  const header = document.querySelector('.app-header');
  if (!box || !header) return;
  const wasCompact = box.classList.contains('app-badges-compact');
  if (headerGyms.getMode() === 'collapsible') return; // overlay strip: sized by its own CSS, measured on expand
  if (remeasure) {
    box.classList.remove('app-badges-compact');
    const kids = [...box.children];
    const gap = parseFloat(getComputedStyle(box).columnGap) || 0;
    fullBadgesWidth = kids.reduce((n, k) => n + k.getBoundingClientRect().width, 0) + gap * Math.max(0, kids.length - 1);
  }
  const cs = getComputedStyle(header);
  const title = header.querySelector('.app-title-area');
  const email = header.querySelector('.app-user-email');
  const emailW = email && getComputedStyle(email).display !== 'none' ? email.getBoundingClientRect().width + 16 : 0;
  const avail = header.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
    - (title ? title.getBoundingClientRect().width : 0) - emailW - 16;
  const compact = wasCompact ? fullBadgesWidth + 24 > avail : fullBadgesWidth > avail;
  box.classList.toggle('app-badges-compact', compact);
  // Collapsed strips are hidden (zero widths): never measure them. Plain-mode overflow scrolls instead of clipping.
  if (headerGyms.getMode() === 'plain') {
    headerGyms.setOverflow(box.scrollWidth > box.clientWidth + 1 && box.clientWidth > 0);
  }
  if (!badgeFitObserver && typeof ResizeObserver !== 'undefined') {
    badgeFitObserver = new ResizeObserver(() => fitHeaderBadges(false));
    badgeFitObserver.observe(header);
  }
}


// `availableCredits`, when passed, is always the ACTIVE gym's inventory (the
// only kind `/api/credits` ever returns without an explicit gymId). With a
// single linked gym that's also the only badge shown, so no fan-out is
// needed (WP-D8: n=1 must not pay for multi-gym plumbing). With 2+ linked
// gyms each badge needs ITS OWN gym's balance, which `availableCredits` can't
// provide — those are fetched here via `api.getCreditsByGym()`.
export async function updateCreditBadge(availableCredits = null) {
  try { return await updateCreditBadgeInner(availableCredits); } finally { syncHeaderGyms(); }
}

/** Tell the header ring which chips exist and whether any gym has a LOADING problem (never zero credits / no membership). */
function syncHeaderGyms() {
  const box = document.getElementById('app-header-credits');
  if (!box) return;
  const chips = [...box.querySelectorAll('.app-header-gym-badge[data-gym]')];
  const attention = anyGymProblem(chips.map((c) => c.getAttribute('data-gym')));
  headerGyms.syncGyms(chips.map((c) => c.getAttribute('data-gym')), attention);
  syncSettingsTabDot(attention);
}

/** R6: a gym that needs a fresh login puts a warning dot on the Settings tab (where Your Gyms lives). */
function syncSettingsTabDot(attention) {
  document.querySelectorAll('.app-nav-btn[data-tab="settings"]').forEach((btn) => {
    let dot = btn.querySelector('.app-tab-dot');
    if (!attention) { dot?.remove(); return; }
    if (dot) return;
    dot = document.createElement('span');
    dot.className = 'app-tab-dot';
    dot.innerHTML = `<span class="app-tab-dot-label">${COPY.shell.hgymAttention}</span>`;
    btn.appendChild(dot);
  });
}

async function updateCreditBadgeInner(availableCredits = null) {
  const creditsContainer = document.getElementById('app-header-credits');
  if (!creditsContainer) return;

  const linked = getLinkedGyms();
  // Gyms whose login was rejected have no usable session (so no balance), but still get a chip so the
  // problem is visible in the header (the pill reads "Log in", see applyGymProblemState).
  const broken = getAllLinkedGyms().filter((g) => g.account_enabled !== 0 && g.account_enabled !== false && g.status === 'needs_relogin');
  const renderBroken = () => broken.forEach((gym) => {
    const gymId = gym.gym_id || gym.id;
    renderGymBadge(creditsContainer, gymId, gym.shortName || gym.name || gymId, gym.capabilities?.metered !== false, 0, []);
  });

  if (!linked || linked.length === 0) {
    if (getAllLinkedGyms().length) {
      creditsContainer.innerHTML = '';
      renderBroken();
      return;
    }
    const credits = availableCredits || cache.credits || [];
    const total = sumCredits(credits);
    creditsContainer.innerHTML = '';
    renderGymBadge(creditsContainer, getDefaultGymId(), getGymShortName(getDefaultGymId()), true, total, credits);
    debugLog(`Credits updated: ${total} total (no linked gyms, fallback)`, 'info');
    return;
  }

  if (linked.length === 1) {
    const gym = linked[0];
    const gymId = gym.gym_id || gym.id;
    const credits = availableCredits || cache.credits || [];
    const total = sumCredits(credits);
    creditsContainer.innerHTML = '';
    cache.creditsByGym = { [gymId]: credits };
    renderGymBadge(creditsContainer, gymId, gym.shortName || gym.name || gymId, gym.capabilities?.metered !== false, total, credits);
    renderBroken();
    debugLog(`Credits updated: ${total} total for ${gymId}`, 'info');
    return;
  }

  const byGym = await api.getCreditsByGym().catch(() => ({}));
  // Publish for the credit arithmetic: a merged timetable needs EACH row's own
  // gym's balance, and `cache.credits` only ever holds one gym's.
  // A gym whose fetch failed is absent from `byGym` (unknown); keep the last
  // value we DID have for it rather than dropping to zero (U1-13).
  cache.creditsByGym = { ...(cache.creditsByGym || {}), ...byGym };
  // Same reason as eligibilityByGym: rows rendered before this landed were
  // rendered permissively and need the real answer.
  repaintTimetableIfVisible();
  repaintAutoBookIfVisible();
  creditsContainer.innerHTML = '';
  linked.forEach(gym => {
    const gymId = gym.gym_id || gym.id;
    const credits = cache.creditsByGym[gymId] || [];
    const total = sumCredits(credits);
    renderGymBadge(creditsContainer, gymId, gym.shortName || gym.name || gymId, gym.capabilities?.metered !== false, total, credits);
  });
  renderBroken();
  debugLog(`Credits updated per-gym across ${linked.length} linked gyms`, 'info');
}

/**
 * Re-render the timetable rows in place, if that tab is on screen.
 *
 * Used when per-gym credit/eligibility data arrives after the first paint. Safe
 * to call when the tab is hidden or the module is not loaded — it does nothing.
 */
function repaintTimetableIfVisible() {
  if (currentTabId !== 'class-timetable') return;
  import('./ui/timetable')
    .then((m) => { if (typeof m.renderTimetableGrid === 'function') m.renderTimetableGrid(); })
    .catch(() => {});
}

/**
 * U1-13: the Auto-Book / Auto-Upgrade cards decide "Insufficient Credits" from
 * cache.creditsByGym / eligibilityByGym at paint time and used to never repaint,
 * so a card painted before (or without) the real answer kept its wrong state.
 * Repaints from the already-loaded queue; no refetch.
 */
function repaintAutoBookIfVisible() {
  if (currentTabId !== 'auto-book') return;
  import('./ui/autobook')
    .then((m) => { if (typeof m.repaintAutoBookFromCache === 'function') m.repaintAutoBookFromCache(); })
    .catch(() => {});
}

// --- OFFLINE CONNECTIVITY ---
let isOffline = false;
let probeTimeout = null;
let lastOfflineSnapshotAt = null;

function setOffline(reason) {
  if (isOffline) return;
  isOffline = true;
  document.documentElement.classList.add('app-offline');
  showOfflineBanner(reason);
  debugLog(`You're offline. Check your connection.`, 'warning');
}

function setOnline() {
  if (!isOffline) return;
  isOffline = false;
  lastOfflineSnapshotAt = null;
  document.documentElement.classList.remove('app-offline');
  hideOfflineBanner();
  debugLog('Back online', 'success');
}

function showOfflineBanner(reason) {
  const banner = document.getElementById('app-offline-banner');
  if (!banner) return;
  const textSpan = banner.querySelector('.offline-text');
  if (textSpan) {
    textSpan.textContent = lastOfflineSnapshotAt
      ? formatCopyText(COPY.shell.offlineSavedData, {
        time: noSept(new Date(lastOfflineSnapshotAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })),
      })
      : COPY.shell.offline;
  }
  const pill = document.getElementById('app-offline-pill');
  if (pill) pill.hidden = false;
}

function hideOfflineBanner() {
  const banner = document.getElementById('app-offline-banner');
  const pill = document.getElementById('app-offline-pill');
  if (pill) { pill.hidden = true; pill.setAttribute('aria-expanded', 'false'); }
  if (banner) banner.hidden = true;
}

// Real reachability check. ANY HTTP response from our own server (even 401/5xx)
// proves the network path works; only a thrown fetch means unreachable.
async function checkReachable() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4000);
  try {
    await fetch('/api/health?_=' + Date.now(), { cache: 'no-store', signal: controller.signal });
    return true;
  } catch (_) {
    return false;
  } finally {
    clearTimeout(timeoutId);
  }
}

let recoveryTimer = null;
function scheduleRecovery(delayMs = 5000) {
  if (recoveryTimer || !isOffline) return;
  recoveryTimer = setTimeout(async () => {
    recoveryTimer = null;
    if (!isOffline) return;
    await probeConnectivity(0);
    if (isOffline) scheduleRecovery(Math.min(delayMs * 2, 30000));
  }, delayMs);
}

// Resolves true when online. delayMs=0 probes immediately (Retry button).
function probeConnectivity(delayMs = 300) {
  if (probeTimeout) clearTimeout(probeTimeout);
  return new Promise((resolve) => {
    probeTimeout = setTimeout(async () => {
      probeTimeout = null;
      let ok = await checkReachable();
      if (!ok && navigator.onLine !== false) ok = await checkReachable(); // one fresh-socket retry
      if (ok) setOnline();
      resolve(ok);
    }, delayMs);
  });
}

// A failed request is only a hint: confirm with a real probe before latching offline.
async function verifyThenSetOffline(reason) {
  if (isOffline) return;
  if (navigator.onLine === false) { setOffline(reason); return; }
  const ok = await checkReachable() || await checkReachable();
  if (ok) { setOnline(); return; }
  setOffline(reason);
  scheduleRecovery();
}

export function getIsOffline() {
  return isOffline;
}

function initConnectivity() {
  const container = document.getElementById('app-container');
  if (!container) return;
  if (document.getElementById('app-offline-banner')) return;

  // R6 (07 item 1): the header carries a warning dot plus an "Offline" pill; tapping it opens a small
  // popover with "Last updated {time}" and Retry. The popover lives on the container, not in the clipped header.
  const pill = document.createElement('button');
  pill.type = 'button';
  pill.className = 'app-offline-pill';
  pill.id = 'app-offline-pill';
  pill.hidden = true;
  pill.setAttribute('aria-expanded', 'false');
  pill.setAttribute('aria-controls', 'app-offline-banner');
  pill.innerHTML = `<span class="app-offline-dot" aria-hidden="true"></span><span>${COPY.shell.offlinePill}</span>`;
  const actions = document.getElementById('app-header-user-status');
  if (actions) actions.insertBefore(pill, actions.firstChild); else container.insertBefore(pill, container.firstChild);

  const banner = document.createElement('div');
  banner.className = 'app-offline-banner';
  banner.id = 'app-offline-banner';
  banner.hidden = true;
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-live', 'polite');
  banner.innerHTML = '<span class="offline-text"></span><button type="button" class="app-offline-retry">Retry</button>';
  container.insertBefore(banner, container.firstChild);

  const closePop = () => { banner.hidden = true; pill.setAttribute('aria-expanded', 'false'); };
  pill.addEventListener('click', () => {
    const open = banner.hidden;
    banner.hidden = !open;
    pill.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', (e) => {
    if (!banner.hidden && !banner.contains(e.target) && !pill.contains(e.target)) closePop();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !banner.hidden) { closePop(); pill.focus(); }
  });
  // R5b: scrolling anything (the page or any inner scroller) puts the popover away. Scroll does not bubble, so listen in the capture phase.
  document.addEventListener('scroll', () => { if (!banner.hidden) closePop(); }, { capture: true, passive: true });

  banner.querySelector('.app-offline-retry')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = '…';
    try { await probeConnectivity(0); } finally { btn.disabled = false; btn.textContent = label; }
  });

  window.addEventListener('offline', () => { setOffline('browser'); scheduleRecovery(); });
  window.addEventListener('online', () => probeConnectivity(0));
  window.addEventListener('app-network-fail', () => verifyThenSetOffline('network-error'));
  // A successful API response IS proof of connectivity — no extra probe needed.
  window.addEventListener('app-network-ok', () => { if (isOffline && navigator.onLine !== false) setOnline(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && isOffline) probeConnectivity(0);
  });
  window.addEventListener('app-offline-snapshot', (event) => {
    const savedAt = Number(event.detail?.savedAt);
    if (!Number.isFinite(savedAt)) return;
    lastOfflineSnapshotAt = Math.max(lastOfflineSnapshotAt || 0, savedAt);
    if (isOffline) showOfflineBanner('snapshot');
  });

  if (!navigator.onLine) {
    setOffline('initial');
    scheduleRecovery();
  }
}

// --- INITIALIZATION & USER SESSION ---

// Fetch core user data and update UI header. Pass force=true after mutations
// (booking, cancellation, spot edits) to bypass the 5-min profile cache and
// fetch fresh credit counts from CodexFit.
export async function loadGymContext({ refresh = false } = {}) {
  try {
    const [{ gyms: linked }, catalogueRes] = await Promise.all([
      api.getMyGyms({ refresh }),
      api.getGyms(),
    ]);
    const catalogue = catalogueRes.gyms || catalogueRes || [];
    setGymCatalogue(catalogue);
    const linkedFull = (linked || []).map(lg => {
      const found = catalogue.find(cg => cg.id === (lg.gym_id || lg.id));
      return found ? { ...found, ...lg } : lg;
    });
    // C3-6: this used to also pick ONE gym (`linked[0]`) and call
    // `setGymContext(active)` — an ambient "the active gym" the rest of
    // gym-context.js defaulted to whenever a caller hadn't been threaded with
    // an explicit gym, the client twin of the server-side "active gym" bug
    // class removed 2026-09-16. `setLinkedGyms()` now does everything that
    // mattered without picking one: it gates capabilities per row
    // (`canForGym`/`capabilityForGym`, already explicit-gym everywhere they're
    // called) and fans theming/copy out across every linked gym instead of
    // guessing one (`applyGymFonts`/`applyGymNames`).
    setLinkedGyms(linkedFull);
    syncLinkProblems(linkedFull);
    if (linkedFull.length > 0) {
      debugLog(`Linked gyms: ${linkedFull.map((g) => `${g.name} (${Object.entries(g.capabilities || {}).filter(([, v]) => v === true).map(([k]) => k).join(', ') || 'no flags'})`).join('; ')}`, 'info');
    }
  } catch (err) {
    // Leave the defaults in place: a gym whose flags we couldn't fetch keeps the
    // full feature set rather than losing features to a failed request.
    console.warn('[App] Could not load gym capabilities:', err.message);
  }
}

// A stale-while-revalidate context can paint a returning account immediately.
// Reapply it when either source is refreshed so a gym link/unlink made in
// another session never leaves Home using an old capability or brand map.
window.addEventListener('app-data-refreshed', (event) => {
  const endpoint = String(event.detail?.endpoint || '');
  if (endpoint === '/api/gyms' || endpoint === '/api/my-gyms') {
    loadGymContext();
  }
});

export async function refreshUserData(force = false) {
  try {
    if (force) {
      await invalidateApiCache('/api/profile');
      // Credits are now cached too; a refresh that drops the profile but keeps
      // a stale balance shows the old credit count next to fresh bookings.
      await invalidateApiCache('/api/credits');
    }
    // 1. Profile, via the gym-agnostic route (WP-D12).
    //
    // `.raw` is the provider's own payload and is deliberately still used below:
    // `available_credits` and `metafields.bookmarks` have no normalized
    // equivalent yet, and both are CodexFit-only concepts (a membership gym has
    // neither). They are read through capability-gated helpers rather than
    // assumed — see credit-allowance.js — and reaching into `.raw` is the honest
    // marker that this is provider-shaped data, not a normalized field.
    // Profile and credits are independent, so they go in parallel — sequentially
    // they add a visible delay before the header badge appears. Credits are
    // allowed to fail on their own: a membership gym has no credit route worth
    // blocking the whole refresh on.
    //
    // C3-17: one fetch set PER LINKED GYM, each naming its gym. These used to be
    // asked with no gym, so on a multi-gym account the answer was whichever gym
    // the server defaults to, and everything downstream (bookmarks, the
    // detected booking window, credit fallbacks) silently read that one gym's
    // data as if it were the account's. A gym whose fetch fails is left out; the
    // refresh only fails if every gym does.
    const linkedGyms = getLinkedGyms() || [];
    const gymIds = linkedGyms.map((g) => g.gym_id || g.id).filter(Boolean);
    const targets = gymIds.length ? gymIds : [null]; // no gym linked yet: ambient, as before
    const perGym = await Promise.all(targets.map(async (gymId) => {
      try {
        const [normalized, credits, eligibility, gymSettings, favs] = await Promise.all([
          api.getNormalizedProfile(gymId),
          api.getNormalizedCredits(gymId).catch(() => null),
          // Allowed to fail on its own too — an adapter with no real
          // implementation defaults permissive server-side, so losing this
          // fetch should never itself block booking; see credit-allowance.js.
          api.getEligibility(gymId).catch(() => null),
          api.getSettings(gymId).catch(() => null),
          // F-12: this gym's favourites (native or local, the server decides). Failing
          // alone leaves the gym "not loaded", never blocks the refresh.
          gymId ? api.getFavourites(gymId).catch(() => null) : Promise.resolve(null),
        ]);
        return { gymId, profile: { ...(normalized.raw || {}), ...normalized }, credits, eligibility, gymSettings, favs };
      } catch (error) {
        return { gymId, error };
      }
    }));
    const loaded = perGym.filter((r) => r.profile);
    if (!loaded.length) throw perGym[0].error;

    cache.profilesByGym = {};
    cache.gymSettings = { ...(cache.gymSettings || {}) };
    // Keep a still-linked gym's last known favourites if its fetch failed this time;
    // drop an unlinked gym's entirely (nothing may leak across a change of gym set).
    const prevFavs = cache.favouritesByGym || {};
    cache.favouritesByGym = Object.fromEntries(gymIds.filter((g) => prevFavs[g]).map((g) => [g, prevFavs[g]]));
    for (const r of loaded) {
      if (!r.gymId) continue;
      if (r.favs && Array.isArray(r.favs.favourites)) cache.favouritesByGym[r.gymId] = indexFavourites(r.favs.favourites);
      cache.profilesByGym[r.gymId] = r.profile;
      if (r.gymSettings) cache.gymSettings[r.gymId] = r.gymSettings;
    }
    window.dispatchEvent(new Event('app-favourites-changed')); // F-12: Settings > Favourites repaints

    // `cache.profile`/`cache.eligibility` remain as the SINGLE-gym fallbacks the
    // credit arithmetic reads when no gym is named. With several gyms they are
    // simply the first loaded gym's; nothing that asks about one gym reads them.
    const first = loaded[0];
    const profile = first.profile;
    cache.profile = profile;
    cache.eligibility = first.eligibility;
    if (gymIds.length) {
      // Per-gym eligibility for merged lists. Until it lands the unknown-defaults-
      // permissive rule keeps rows safe; a failed gym is null, not the default's.
      cache.eligibilityByGym = Object.fromEntries(
        perGym.map((r) => [r.gymId, r.error ? null : r.eligibility]),
      );
      // Re-render now that the real per-gym answers exist: rows painted before
      // this were rendered permissively (see credit-allowance.js).
      repaintTimetableIfVisible();
      repaintAutoBookIfVisible();
      // C3-3: same for the header "Member" badge.
      updateCreditBadge().catch(() => {});
    }

    const emailEl = document.querySelector('.app-user-email');
    if (emailEl) {
      // The SA account's own email only. `profile.email` is a GYM's profile (the first linked
      // gym's, or an offline snapshot of it), never the account identity.
      emailEl.textContent = currentUser?.email || storedAccountEmail();
    }

    // 2. Settings. The account-scoped keys are identical whichever gym's merged
    // blob they come from; the gym-scoped keys live in `cache.gymSettings` and
    // are read through gymSetting(). The blob is only the no-gym fallback.
    const settings = first.gymSettings || (gymIds.length ? null : await api.getSettings());
    if (settings && Object.keys(settings).length > 0) {
      Object.assign(userSettings, settings);
      headerGyms.setMode(userSettings.headerGyms);
        updateAccountNav();
    }

    // 3. Credit inventory, via the gym-agnostic route. Empty for a membership
    // gym, which is correct — there is no balance to draw down.
    const availableCredits = first.credits ?? (profile.available_credits || []);
    cache.credits = availableCredits;
    // Keep `.available_credits` populated for the credit arithmetic, which reads
    // it off the cached profile.
    cache.profile.available_credits = availableCredits;

    // Update credit badge in header
    updateCreditBadge(availableCredits);

  } catch (err) {
    console.error('[App] Failed to refresh user credentials:', err);
  }
}

export async function initApp() {
  // WN-22: an existing account in a mobile browser tab sees the install page (at most once a day) before
  // the app shell paints, so no app content flashes behind it.
  await maybeShowDailyInstallPrompt().catch(() => {});
  // U1-15: any booking/cancel/swap/waitlist mutation updates the shared booked
  // state at once and repaints the timetable (idempotent).
  installBookingState(() => { repaintTimetableIfVisible(); import('./ui/bookings.js').then((m) => m.repaintBookingsFromCache()).catch(() => {}); });
  document.getElementById('app-login-container').style.display = 'none';
  document.getElementById('app-container').style.display = 'flex';
  
  // Set helper expanded classes to trigger standard styles
  document.body.id = 'app-helper-container';
  document.body.className = 'app-helper-expanded';

  // Load the active gym's capabilities + theme BEFORE the first render, so the
  // UI doesn't briefly show features this gym lacks. Awaited rather than
  // fire-and-forget: it is two small requests, and the alternative is a visible
  // flash of Buy Credits on a membership gym.
  await loadGymContext({ refresh: true });

  // Prefetch auto-book tab data in the background for instant tab load
  import('./ui/autobook').then(m => m.prefetchAutoBookData()).catch(() => {});

  // Setup debug terminal
  updateDebugTerminalVisibility();
  const terminal = document.getElementById('app-debug-terminal');
  const debugHeader = document.getElementById('app-debug-terminal-header');
  const debugLog = document.getElementById('app-debug-log');
  const debugClearBtn = document.getElementById('app-debug-clear-btn');
  const debugToggleIcon = document.getElementById('app-debug-toggle-icon');
  const debugFab = document.getElementById('app-debug-fab');

  // Minimize: collapse to a tiny "D" circle. Expand: restore full panel.
  function setDebugMinimized(minimized) {
    debugLogExpanded = !minimized;
    if (minimized) {
      terminal.classList.add('app-debug-minimized');
      debugLog.style.maxHeight = '0';
      debugLog.style.padding = '0 12px';
      if (debugToggleIcon) debugToggleIcon.textContent = '▶';
    } else {
      terminal.classList.remove('app-debug-minimized');
      debugLog.style.maxHeight = '230px';
      debugLog.style.padding = '8px 12px';
      if (debugToggleIcon) debugToggleIcon.textContent = '▼';
    }
  }

  // Header click → toggle minimize (but not when clicking Clear)
  if (debugHeader) {
    debugHeader.addEventListener('click', (e) => {
      if (e.target === debugClearBtn) return;
      setDebugMinimized(debugLogExpanded);
    });
  }
  // FAB circle click → expand
  if (debugFab) {
    debugFab.addEventListener('click', () => setDebugMinimized(false));
  }
  if (debugClearBtn) {
    debugClearBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      debugLog.innerHTML = '';
    });
  }
  
  // Set build timestamp in version stamp
  const buildTimeEl = document.getElementById('app-build-time');
  if (buildTimeEl) buildTimeEl.textContent = noSept(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }));

  // Restore tab from URL hash if available, otherwise default to Home
  // A valid hash (deep link / push click / refresh) wins; a fresh session lands on Home.
  // U4-19: legacy #hash (old bookmarks / push payloads) -> clean path first, permanently.
  migrateLegacyHash();
  migrateLegacyPath(); // WN-25: /settings/favourites -> /favourites
  // U4-19 phase 7: a validated returnTo (stashed when the login screen showed) restores the page the
  // member was on if the URL was reset to the bare root in between. A URL that already names a page wins.
  {
    const rt = takeReturnTo();
    if (rt && location.pathname === '/' && !location.search && !location.hash) nav.replaceUrl(rt);
  }
  // T-1 (PLAN-teams.md §5.6): an invite link opened while signed out resumes here once the
  // member has logged in or signed up (and finished onboarding). The token is never logged.
  {
    const pendingInvite = consumePendingInvite(safeLocalStorage()); // single use: removed as it is acted on
    if (pendingInvite && !(parseTeamsPath(location.pathname)?.view === 'invite')) {
      nav.replaceUrl(`/t/${pendingInvite}`);
    }
  }
  if (parseTeamsPath(location.pathname)?.view === 'invite') await finishTeamInviteHandoff();
  // Make the back stack and browser history agree with the URL (deep link -> parent chain, reload).
  await nav.boot();
  initEdgeSwipeBack();
  const route = currentRoute();
  applyCreditsTabGate(); // TEMP: credits hidden unless debugMode (restore by removing gate)
  // The URL already names the tab ('none'); an unknown path is normalised to Home ('replace').
  switchTab(route.valid ? route.tab : 'home', { section: route.section, history: route.valid ? 'none' : 'replace' });

  // First paint is deliberately limited to the authenticated, account-scoped
  // gym context and each widget's own cached response. Profile, credit and
  // eligibility validation may take seconds on a provider-backed account, so
  // refresh it after the Home route has mounted. The event lets visible Home
  // widgets reconcile against changed data without replacing their stable DOM.
  refreshUserData().finally(() => {
    window.dispatchEvent(new Event('app-user-data-refreshed'));
  });
}

// Check auth status on launch
async function checkAuth() {
  // Fetch runtime config (app name, public host) before any UI renders so
  // onboarding, login, and the app shell all show the correct name.
  await initConfig();
  applyAppName();
  // Email confirmation link: a standalone page that acts only on a button press. The rest of the
  // boot (login, onboarding, nav) is skipped; "Continue" does a full load of the app root.
  const verifyRequest = verifyEmailRequest(location);
  if (verifyRequest) { showVerifyEmailPage(verifyRequest, { verify: (t) => api.verifyEmail(t) }); return; }
  // Email change link: standalone; only the button acts. The fresh token is stored on success.
  const confirmEmail = confirmEmailRequest(location);
  if (confirmEmail) { showConfirmEmailPage(confirmEmail, { confirm: (t) => api.confirmEmailChange(t) }); return; }
  // "I did not create this account" link: standalone; a Turnstile check plus a two-press button act.
  const notMe = notMeRequest(location);
  if (notMe) { showNotMePage(notMe, { preview: (t) => api.notMePreview(t), submit: (t, ts) => api.notMeSubmit(t, ts), siteKey: appConfig.turnstileSiteKey }); return; }
  // Password reset link: same standalone treatment; only the form's submit acts.
  const resetRequest = resetPasswordRequest(location);
  if (resetRequest) {
    showResetPasswordPage(resetRequest, {
      reset: (t, pw) => api.resetPassword(t, pw),
      forgot: (email) => api.forgotPassword(email),
      // A full load of the app root: the fresh token is already stored, so boot continues signed in.
      go: () => window.location.assign('/'),
    });
    return;
  }
  await restoreTeamInvite();
  if (!isLoggedIn() && pendingTeamInvite()) await prepareTeamInstall();

  // U4-19: a logged-out visit to a deep link (including via onboarding, which never calls showLogin)
  // remembers where it was headed.
  if (!isLoggedIn()) { stashReturnTo(location.pathname + location.search); rememberInviteForAuth(); }
  if (isLoggedIn()) {
    // Restore per-user cache key prefix from localStorage so cached data
    // is found on reload (the prefix was set during login but is lost on reload).
    const storedUserId = localStorage.getItem('appUserId');
    const bootToken = localStorage.getItem('appLocalToken');
    let checkedUserId = storedUserId;
    const stillCurrent = () => isLoggedIn() && localStorage.getItem('appLocalToken') === bootToken && localStorage.getItem('appUserId') === checkedUserId;
    if (storedUserId) setCacheKeyPrefix(storedUserId);

    try {
      const status = await api.getStatus();
      if (!stillCurrent()) return;
      currentUser = { id: status.userId, email: status.email, emailVerified: status.emailVerified !== false };
      rememberAccountEmail(status.email);
      setCacheKeyPrefix(currentUser.id);
      localStorage.setItem('appUserId', currentUser.id);
      checkedUserId = String(currentUser.id);
      const signupStep = await syncTeamInviteSignup(currentUser.id, (invite) => api.teamSignupOnboarding(invite));
      if (!stillCurrent()) return;
      if (signupStep) { resumeOnboarding({ step: signupStep }); return; }
      if (shouldOpenInviteImmediately({ hasInvite: !!pendingTeamInvite() })) {
        await initApp();
        return;
      }
      // Cold load: honour an earlier "Set up later" (completion is per account); don't nag on every launch.
      const destination = coldBootDestination(await getPostLoginDestination().catch(() => null), !shouldShowOnboarding());
      if (destination === 'full') {
        resumeOnboarding();
        return;
      }
      if (destination === 'optional') {
        resumeOnboarding({ optionalOnly: true });
        return;
      }
      initApp();
    } catch (err) {
      if (!stillCurrent()) return;
      // Distinguish auth failure (401) from network error (offline).
      // 401 errors fire 'app-logout-triggered' which already calls showLogin() + clears cache.
      // Network errors (offline) should NOT log out — the token may still be valid.
      if (err.code === 'TEAM_SETUP_UNAVAILABLE') { showLogin(); showToast(friendlyError(err), 'error'); return; }
      const isAuthError = isSessionExpiredError(err);
      if (isAuthError) {
        // 401 — showLogin() already called by app-logout-triggered handler
      } else if (getIsOffline() || err instanceof TypeError) {
        // Network error (server unreachable) with valid token — init app with cached data.
        // The offline banner is already showing via the app-network-fail event handler.
        // Cache prefix was restored above from localStorage.
        // A cold reload can reach this catch before the connectivity event has
        // updated module state, so the fetch TypeError is also authoritative.
        if (!getIsOffline()) { setOffline('status-request'); scheduleRecovery(); }
        // Onboarding can only advance with live requests. A returning account
        // with cached data must see its read-only app while offline instead of
        // an onboarding shell that hides both the login and app containers.
        initApp();
      } else {
        // Online but getStatus failed for unknown reason — show login as fallback
        showLogin();
      }
    }
  } else if (shouldShowOnboarding()) {
    // First run (or onboarding not yet completed) — run the guided flow, which
    // shows the login form at the right step. Resumes mid-flow on iOS after the
    // install relaunch.
    resumeOnboarding();
  } else {
    // Existing, logged-out user: in a mobile browser tab the daily install page first, then the login screen.
    maybeShowDailyInstallPrompt().catch(() => {}).finally(showLogin);
  }
}

// T-1: keep an invite link's token across login/signup/onboarding (validated, short TTL,
// never logged). Leaving the login screen from any other page drops a stale one.
function safeLocalStorage() {
  try { return window.localStorage; } catch (_) { return null; }
}
function rememberInviteForAuth() {
  const r = parseTeamsPath(location.pathname);
  if (r && r.view === 'invite') stashPendingInvite(safeLocalStorage(), r.token);
}

function showLogin() {
  stashReturnTo(location.pathname + location.search);   // U4-19: same-origin path only; validated on both ends
  rememberInviteForAuth();
  setCacheKeyPrefix('');
  clearApiCache().catch(() => {});
  localStorage.removeItem('appUserId');
  try { localStorage.removeItem('appUserEmail'); } catch { /* ignore */ }
  // Reset settings to defaults so a new user doesn't inherit the previous
  // user's settings (e.g. debugMode). The server returns {} for a brand-new
  // user, which would skip the Object.assign merge and leave stale values.
  Object.keys(userSettings).forEach(k => delete userSettings[k]);
  Object.assign(userSettings, DEFAULT_SETTINGS);
  headerGyms.setMode(DEFAULT_SETTINGS.headerGyms);
  updateAccountNav();
  // Per-gym copies belong to the previous account too.
  cache.profilesByGym = {};
  cache.gymSettings = {};
  cache.favouritesByGym = {};
  document.body.id = 'app-helper-container';
  document.body.className = 'app-helper-expanded';
  document.getElementById('app-container').style.display = 'none';
  document.getElementById('app-login-container').style.display = 'flex';
}

// Shared post-login routing. During onboarding we hand control back to the flow
// (which calls initApp() at its finish step); otherwise we boot the app directly.
async function onLoginSuccess({ newSignup = false } = {}) {
  if (newSignup) markTeamInviteSignup(currentUser?.id);
  const accountId = currentUser?.id;
  const loginToken = localStorage.getItem('appLocalToken');
  const stillCurrent = () => isLoggedIn() && currentUser?.id === accountId && localStorage.getItem('appUserId') === String(accountId) && localStorage.getItem('appLocalToken') === loginToken;
  let signupStep;
  try { signupStep = await syncTeamInviteSignup(accountId, (invite) => api.teamSignupOnboarding(invite)); }
  catch (err) { if (!stillCurrent()) return; throw err; }
  if (!stillCurrent()) return;
  const openInvite = shouldOpenInviteImmediately({ hasInvite: !!pendingTeamInvite(), newSignup: newSignup || !!signupStep });
  if (isOnboardingActive()) {
    advanceAfterLogin({ skipSetup: openInvite, resumeStep: signupStep, newSignup });
    return;
  }
  if (signupStep) { resumeOnboarding({ step: signupStep }); return; }
  if (openInvite) { await initApp(); return; }
  const destination = await getPostLoginDestination().catch(() => null);
  if (destination === 'full') {
    resumeOnboarding();
    return;
  }
  if (destination === 'optional') {
    resumeOnboarding({ optionalOnly: true });
    return;
  }
  if (destination === 'home') {
    await initApp();
    return;
  }

  if (shouldShowOnboarding()) {
    resumeOnboarding();
    return;
  }

  // An app account can exist with no gym linked (signup is
  // gym-independent since Decision D4). Booting the full app in that state shows
  // an empty timetable and a wall of failing requests, so route to a dedicated
  // "connect a gym" screen instead. The server tells us with a 409/NO_GYM_LINKED.
  try {
    const mine = await api.getMyGyms();
    if (!mine.gyms || mine.gyms.length === 0) {
      showNoGymScreen();
      return;
    }
  } catch (_) {
    // Best-effort: if this check itself fails, fall through and let the app boot
    // normally rather than stranding a working account on a setup screen.
  }

  await initApp();

  // Auto-enable push if the user has already granted notification permission.
  if (serviceWorkerRegistration) {
    const permission = await navigator.permissions?.query({ name: 'notifications' });
    if (permission?.state === 'granted') {
      togglePushSubscription();
    }
  }
}

// Login Form Submit Listener
const loginForm = document.getElementById('app-login-form');
if (loginForm) {
  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('app-login-email').value;
    const password = document.getElementById('app-login-password').value;
    const submitBtn = document.getElementById('app-login-submit-btn');

    const errorEl = document.getElementById('app-login-error');
    if (errorEl) errorEl.style.display = 'none';

    try {
      submitBtn.disabled = true;
      submitBtn.querySelector('span').textContent = COPY.auth.loggingIn;

      const user = await api.login(email, password);
      currentUser = user;
      rememberAccountEmail(user && user.email);
      setCacheKeyPrefix(currentUser.id);
      localStorage.setItem('appUserId', currentUser.id);
      showToast(COPY.auth.loginSuccess, 'success');

      await onLoginSuccess();
    } catch (err) {
      const isNetworkErr = err instanceof TypeError;
      const msg = err.code === 'TEAM_SETUP_UNAVAILABLE' ? err.message
        : isNetworkErr ? COPY.auth.connectionFailed : COPY.auth.incorrectCredentials;
      if (errorEl) { errorEl.textContent = msg; errorEl.style.display = 'block'; }
      else showToast(msg, 'error');
    } finally {
      submitBtn.disabled = false;
      submitBtn.querySelector('span').textContent = COPY.auth.logIn;
    }
  });
}

// Shown when an app account has no gym attached — after signup, or
// after unlinking the last one. Reuses the login card so there is no third
// full-screen layout to maintain.
function showNoGymScreen() {
  document.getElementById('app-container').style.display = 'none';
  const loginContainer = document.getElementById('app-login-container');
  loginContainer.style.display = 'flex';
  document.getElementById('app-auth-title').textContent = COPY.auth.connectGym;
  document.getElementById('app-auth-subtitle').textContent =
    formatCopyText(COPY.auth.accountReady, { appName: appConfig.appName });
  ['app-login-form', 'app-signup-form', 'app-recover-form'].forEach(id => {
    document.getElementById(id).style.display = 'none';
  });

  let panel = document.getElementById('app-nogym-panel');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'app-nogym-panel';
    panel.className = 'app-login-form';
    document.querySelector('.app-login-card').insertBefore(
      panel, document.querySelector('.app-login-footer'));
  }
  panel.style.display = '';
  panel.innerHTML = `
    <div class="app-form-group">
      <label for="app-nogym-gym">${COPY.static.gym}</label>
      <select id="app-nogym-gym" class="app-select" style="width:100%;"><option>${COPY.static.loading}</option></select>
    </div>
    <div class="app-form-group">
      <label for="app-nogym-email">${COPY.auth.gymEmail}</label>
      <input type="email" id="app-nogym-email" placeholder="${COPY.static.emailPlaceholder}" autocomplete="off">
    </div>
    <div class="app-form-group">
      <label for="app-nogym-password">${COPY.auth.gymPassword}</label>
      <input type="password" id="app-nogym-password" placeholder="${COPY.static.passwordPlaceholder}" autocomplete="off">
    </div>
    ${gymLoginChoiceHtml('app-nogym-remember')}
    <div id="app-nogym-error" class="app-login-error" style="display:none;"></div>
    <button type="button" id="app-nogym-submit" class="app-btn app-btn--primary app-btn--block"><span>${COPY.auth.connectGymButton}</span></button>
  `;

  bindGymLoginChoice(panel);
  const sel = panel.querySelector('#app-nogym-gym');
  const errorEl = panel.querySelector('#app-nogym-error');
  api.getGyms().then(gyms => {
    const available = gyms.filter(g => g.enabled);
    sel.innerHTML = available.length
      ? available.map(g => `<option value="${escapeHtml(g.id)}">${escapeHtml(g.name)}</option>`).join('')
      : `<option value="">${COPY.auth.noGymsAvailable}</option>`;
  }).catch(() => { sel.innerHTML = `<option value="">${COPY.auth.couldNotLoadGyms}</option>`; });

  panel.querySelector('#app-nogym-submit').onclick = async () => {
    const btn = panel.querySelector('#app-nogym-submit');
    errorEl.style.display = 'none';
    const gymId = sel.value;
    const email = panel.querySelector('#app-nogym-email').value.trim();
    const password = panel.querySelector('#app-nogym-password').value;
    if (!gymId || !email || !password) {
      errorEl.textContent = COPY.auth.requiredGymCredentials;
      errorEl.style.display = 'block';
      return;
    }
    btn.disabled = true;
    btn.querySelector('span').textContent = COPY.auth.connecting;
    try {
      await api.linkGym(gymId, email, password, panel.querySelector('[data-remember-gym-login]').checked);
      panel.querySelector('#app-nogym-password').value = '';
      panel.querySelector('#app-nogym-email').value = '';
      panel.style.display = 'none';
      showToast(COPY.auth.gymConnected, 'success');
      await onLoginSuccess();
    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.style.display = 'block';
      btn.disabled = false;
      btn.querySelector('span').textContent = COPY.auth.connectGymButton;
    }
  };
  applyAppName();
}

// ─── Auth screen modes (WP-C2 / Decision D4) ──────────────────────────────────
// One card, three modes: sign in, create account, recover. An app
// account is its own thing now, so signing up no longer means handing over a gym
// credential — gyms are linked afterwards.
const AUTH_MODES = {
  login:  { title: COPY.auth.logInSentenceCase, subtitle: COPY.auth.signInSubtitle },
  signup: { title: COPY.auth.createAccount, subtitle: COPY.auth.signupSubtitle },
  // C1-4: this used to describe the gym-login recovery flow removed by
  // Decision D5 (2026-08-31) — a gym credential can no longer prove identity
  // for the the app account. There is no self-service reset yet
  // (Workstreams C6-1); say so plainly instead of describing a flow that
  // can't complete.
  recover:{ title: COPY.auth.resetPassword, subtitle: COPY.auth.resetSubtitle },
};

function setAuthMode(mode) {
  const cfg = AUTH_MODES[mode] || AUTH_MODES.login;
  document.getElementById('app-auth-title').textContent = cfg.title;
  document.getElementById('app-auth-subtitle').textContent =
    formatCopyText(cfg.subtitle, { appName: appConfig.appName });
  document.getElementById('app-login-form').style.display = mode === 'login' ? '' : 'none';
  document.getElementById('app-signup-form').style.display = mode === 'signup' ? '' : 'none';
  document.getElementById('app-recover-form').style.display = mode === 'recover' ? '' : 'none';

  // Recovery always restarts at step 1 — landing mid-flow with a stale gym list
  // would be confusing and could show gyms for a different email.
  //
  // C1-4: `#app-recover-step2` was the gym-picker step of the self-service
  // gym-login recovery flow removed by Decision D5 (2026-08-31, see the
  // AGENTS.md "Never make a gym credential a recovery factor" note). The
  // markup went with it (client/index.html now has only `#app-recover-
  // step1`), but this reference to step2 didn't, so every "Forgot password?"
  // click threw a TypeError on `.style` of null and the mode never rendered.
  if (mode === 'recover') {
    document.getElementById('app-recover-step1').style.display = 'block';
  }
  document.querySelectorAll('.app-login-error').forEach(el => { el.style.display = 'none'; });
  const recoverSent = document.getElementById('app-recover-sent');
  if (recoverSent) recoverSent.style.display = 'none';
  const noGym = document.getElementById('app-nogym-panel');
  if (noGym) noGym.style.display = 'none';

  const switcher = document.getElementById('app-auth-switcher');
  switcher.innerHTML = mode === 'login'
    ? `<a href="#" class="app-auth-link" id="app-auth-to-signup">${COPY.auth.createAnAccount}</a><a href="#" class="app-auth-link" id="app-auth-to-recover">${COPY.auth.forgotPassword}</a>`
    : `<a href="#" class="app-auth-link" id="app-auth-to-login">${COPY.auth.backToLogIn}</a>`;
  wireAuthSwitcher();
  applyAppName();
}

function wireAuthSwitcher() {
  const bind = (id, mode) => {
    const el = document.getElementById(id);
    if (el) el.onclick = (e) => { e.preventDefault(); setAuthMode(mode); };
  };
  bind('app-auth-to-signup', 'signup');
  bind('app-auth-to-recover', 'recover');
  bind('app-auth-to-login', 'login');
}
wireAuthSwitcher();

// --- create account ---
initPolicyLinks();
const signupForm = document.getElementById('app-signup-form');
if (signupForm) {
  signupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('app-signup-email').value.trim();
    const password = document.getElementById('app-signup-password').value;
    const confirm = document.getElementById('app-signup-confirm').value;
    const errorEl = document.getElementById('app-signup-error');
    const btn = document.getElementById('app-signup-submit-btn');
    const fail = (m) => { errorEl.textContent = m; errorEl.style.display = 'block'; };
    errorEl.style.display = 'none';

    if (password.length < 8) return fail(COPY.auth.passwordMinLength);
    if (password !== confirm) return fail(COPY.auth.passwordMismatch);

    btn.disabled = true;
    btn.querySelector('span').textContent = COPY.auth.creating;
    try {
      if (!document.getElementById('app-signup-policy').checked) throw new Error('Please agree to the Terms and Conditions and acknowledge the Privacy Policy.');
      const { user } = await api.signup(email, password, { teamInviteToken: pendingTeamInvite() });
      currentUser = user;
      rememberAccountEmail((user && user.email) || email);
      setCacheKeyPrefix(currentUser.id || email);
      localStorage.setItem('appUserId', currentUser.id || email);
      await onLoginSuccess({ newSignup: true });
    } catch (err) {
      if (err.code === 'TEAM_SETUP_UNAVAILABLE') {
        // Account creation succeeded. Offer its normal login path instead of another signup.
        setAuthMode('login');
        document.getElementById('app-login-email').value = email;
        const loginError = document.getElementById('app-login-error');
        loginError.textContent = COPY.onboarding.signupCreatedRetry;
        loginError.style.display = 'block';
      } else fail(err instanceof TypeError ? COPY.auth.connectionFailed : friendlyError(err));
    } finally {
      btn.disabled = false;
      btn.querySelector('span').textContent = COPY.auth.createAccountButton;
    }
  });
}

// Self-service reset: emails a one-time link (the proof is the mailbox, never a gym login: D5).
// The confirmation is the same for every address; the server never says whether one exists.
const recoverFindBtn = document.getElementById('app-recover-find-btn');
if (recoverFindBtn) {
  recoverFindBtn.onclick = async () => {
    const errorEl = document.getElementById('app-recover-error');
    const sentEl = document.getElementById('app-recover-sent');
    const email = document.getElementById('app-recover-email').value.trim();
    errorEl.style.display = 'none';
    sentEl.style.display = 'none';
    if (!email.includes('@')) { errorEl.textContent = COPY.auth.resetEmailRequired; errorEl.style.display = 'block'; return; }
    const label = recoverFindBtn.querySelector('span');
    recoverFindBtn.disabled = true;
    label.textContent = COPY.auth.resetSending;
    try {
      await api.forgotPassword(email);
      sentEl.textContent = COPY.auth.resetSent;
      sentEl.style.display = 'block';
    } catch (err) {
      errorEl.textContent = err instanceof TypeError ? COPY.auth.connectionFailed : friendlyError(err);
      errorEl.style.display = 'block';
    } finally {
      recoverFindBtn.disabled = false;
      label.textContent = COPY.auth.resetSend;
    }
  };
}

// Listen for global logout triggers (e.g. from api.js 401 interceptor)
window.addEventListener('app-logout-triggered', () => {
  finishTeamInviteHandoff().catch(() => {});
  clearPendingInvite(safeLocalStorage()); // T-1: an invite stashed for one account never resumes for the next
  // ...and the /t/<token> must not be re-stashed by showLogin() for the NEXT account.
  if (parseTeamsPath(location.pathname)) { try { nav.replaceUrl('/'); } catch (_) { /* keep */ } }
  setCacheKeyPrefix('');
  clearApiCache().catch(() => {});
  showToast(COPY.auth.sessionExpired, 'warning');
  showLogin();
});

// C1-2: a single gym's session dying (`GYM_SESSION_EXPIRED`, see
// client/src/auth-failure.js) must route to THAT gym's needs-relogin state,
// not to the whole-app logout above. The server already flags the link
// `needs_relogin` (db.setUserGymStatus) before this fires, so the fix here is
// just to reflect it without delay: toast which gym, and refresh the "Your
// Gyms" list if Settings happens to be open so the "Re-authenticate" prompt
// shows immediately rather than on the next visit to the tab.
let availabilityReloadPending = false;
function reloadForGymAvailability() {
  if (availabilityReloadPending || !isLoggedIn()) return;
  availabilityReloadPending = true;
  // Clearing persistent caches plus a real reload retires every in-memory widget,
  // timetable, bookings and Team request together. The Dibs login is preserved.
  clearApiCache().finally(() => window.location.reload());
}
window.addEventListener('app-gym-needs-relogin', reloadForGymAvailability);
window.addEventListener('app-gym-availability-changed', reloadForGymAvailability);
let checkingConnections = false;
async function refreshGymConnections() {
  if (!isLoggedIn() || checkingConnections || document.visibilityState !== 'visible') return;
  checkingConnections = true;
  try { await loadGymContext({ refresh: true }); } catch (_) {} finally { checkingConnections = false; }
}
document.addEventListener('visibilitychange', refreshGymConnections);
window.addEventListener('pageshow', refreshGymConnections);
window.addEventListener('online', refreshGymConnections);

// Back/forward/swipe: the nav controller (the only popstate consumer) pops pages and layers itself and
// calls this once the top level is a route, so just paint the tab/section it landed on.
initRouter((route) => {
  const tab = route.valid ? route.tab : 'home';
  // Same-tab timetable back/forward (day/filter entries): repaint from the URL, no tab churn or refetch.
  if (tab === 'class-timetable' && currentTabId === 'class-timetable') {
    import('./ui/timetable').then(t => t.restoreTimetableFromUrl(route.timetable));
    return;
  }
  switchTab(tab, { section: route.section, history: 'none' });
  if (tab === 'settings') document.getElementById('app-settings-layout-wrapper')?.__applySettingsRoute?.(route.section);
});

// App Launch
/**
 * Mobile: hide the top header on scroll down, reveal on scroll up / at top.
 * Scroll-safe by construction: the header is an overlay (see styles.css), so toggling it
 * never changes body scrollHeight/clientHeight. Timetable collapse observes its class-list
 * scrollport. Direction detection ignores iOS overscroll
 * (scrollTop < 0 or > max), uses a dead zone, a cool-down after each toggle, and does
 * nothing on pages too short to scroll or inside the top/bottom bounce zones.
 */
function initHeaderAutoHide() {
  const mqMobile = window.matchMedia(MOBILE_QUERY);
  const mqShort = window.matchMedia(SHORT_LANDSCAPE_QUERY);
  const mode = () => collapseMode({ mobile: mqMobile.matches, shortLandscape: mqShort.matches });
  const COOLDOWN_MS = 300;   // ignore samples right after a toggle (transition + momentum)
  let app = null, header = null, ticking = false, target = null;
  let anchor = 0, hidden = false, movingTimer = 0, sticky = null;

  const els = () => {
    if (!app) app = document.getElementById('app-container');
    if (!header) header = document.querySelector('.app-header');
    return app && header;
  };
  const measure = () => {
    if (els() && header.offsetHeight) app.style.setProperty('--app-header-h', (header.offsetHeight - headerGyms.headerExtraPx()) + 'px');
    // The timetable list scrolls UNDER the glass filter block, so it reserves the block's
    // expanded height as padding (styles.css). Only sample the expanded face, never the compact one.
    if (app) {
      sticky = sticky || document.querySelector('.app-sticky-top');
      if (sticky && sticky.offsetHeight && !hidden && !app.classList.contains('app-tt-compact') && !app.classList.contains('app-tt-moving')) {
        app.style.setProperty('--tt-sticky-h', sticky.offsetHeight + 'px');
        // Landscape: the filter bars compress on this same timeline, so their expanded height is a transition endpoint.
        const fc = document.getElementById('app-timetable-filters-container');
        if (fc && fc.scrollHeight) app.style.setProperty('--tt-filters-h', (fc.scrollHeight + 2) + 'px'); // natural height (+ border), not the clamped one
      }
    }
  };
  const setHidden = (hide) => {
    if (!els() || hide === hidden) return;
    hidden = hide;
    if (hide) headerGyms.onHeaderHidden();
    app.classList.toggle('app-hdr-hidden', hide && mode().hideHeader); // landscape keeps its top tab bar
    // Landscape phones hide the search/filter bars entirely while compact: take them out of the focus order and the a11y tree.
    const fbars = document.getElementById('app-timetable-filters-container');
    if (fbars) fbars.inert = !!(hide && mode().enabled && !mode().hideHeader);
    app.classList.toggle('app-tt-compact', hide); // date strip, chips and gym stack shrink on one timeline (styles.css); filter-rail.js reads it too
    // will-change: transform only for the duration of the slide (styles.css .app-tt-moving).
    app.classList.add('app-tt-moving');
    clearTimeout(movingTimer);
    movingTimer = setTimeout(() => { app.classList.remove('app-tt-moving'); measure(); }, 620); // measure once settled: mid-transition heights are not the expanded ones
    // Safe-area cap + theme-color follow the header: header colour while it shows, page colour once it is gone.
    document.documentElement.toggleAttribute('data-hdr-hidden', hide && mode().hideHeader);
    syncThemeColorMeta();
    markScrollBusy(COOLDOWN_MS);
  };
  resetHeaderAutoHide = () => {
    anchor = 0;
    setHidden(false);
  };
  const modalOpen = () =>
    !!document.querySelector('.app-ovl[style*="display: flex"], .app-ovl[style*="display: block"], .app-ovl.open, .app-ovl.active');

  // Landscape only (the bars are hidden there): don't yank the filters away while the search field has focus or a dropdown is open.
  const filtersEngaged = () => {
    const m = mode();
    if (!m.enabled || m.hideHeader) return false;
    const fc = document.getElementById('app-timetable-filters-container');
    if (!fc) return false;
    if (fc.contains(document.activeElement) && document.activeElement.matches('input, textarea, select, button')) return true;
    return !!fc.querySelector('.app-ms-menu:not([style*="display: none"])') || fc.classList.contains('app-searching') || fc.classList.contains('app-overlay-active');
  };

  const update = () => {
    ticking = false;
    if (!target) return;
    if (!mode().enabled) { setHidden(false); return; }
    const sc = target;
    const max = sc.scrollHeight - sc.clientHeight;
    // Pure hysteresis (scroll-collapse.js): header hide and the timetable's compact bar share this one state.
    const next = nextCollapseState({
      top: sc.scrollTop, max, anchor, collapsed: hidden, busy: isScrollBusy(),
      modalOpen: modalOpen(), headerH: (header && header.offsetHeight) || 47,
      holdExpanded: filtersEngaged(),
    });
    anchor = next.anchor;
    setHidden(next.collapsed);
  };

  document.addEventListener('scroll', (e) => {
    let t = e.target;
    if (!t || !t.classList || !(t.classList.contains('app-body') || t.classList.contains('app-main')
        || t.classList.contains('app-timetable-list'))) return;
    if (t !== target) { target = t; anchor = t.scrollTop; }
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true, capture: true });

  // Resize / rotation across either breakpoint: reset to expanded and re-measure.
  for (const m of [mqMobile, mqShort]) m.addEventListener?.('change', () => { setHidden(false); measure(); });
  document.addEventListener('click', (e) => {
    if (e.target.closest?.('.app-bottom-nav-btn, .app-nav-btn')) { setHidden(false); anchor = 0; }
  }, true);
  measure();
  if (typeof ResizeObserver !== 'undefined' && els()) {
    const ro = new ResizeObserver(measure);
    ro.observe(header);
    const stickyEl = document.querySelector('.app-sticky-top');
    if (stickyEl) ro.observe(stickyEl);
  }
  window.addEventListener('resize', measure, { passive: true });
}

document.addEventListener('DOMContentLoaded', () => {
  registerServiceWorker();
  initConnectivity();  // Set up offline listeners BEFORE checkAuth so app-network-fail is caught
  initGymLogoLoader();
  initNavLens();
  // Once the inline-SVG sprite is ready, repaint the header badges so they use it (no <img> decode).
  document.addEventListener('gym-logos-ready', () => { updateCreditBadge().catch(() => {}); });
  // Reveal the shell once auth has decided which screen to show AND the fonts are ready
  // (each capped), so the first visible paint is the styled one. index.html also force-reveals at 3s.
  const reveal = () => document.documentElement.classList.add('app-ready');
  Promise.resolve(checkAuth()).catch(() => {}).then(() =>
    Promise.race([document.fonts?.ready ?? Promise.resolve(), new Promise((r) => setTimeout(r, 1200))])
  ).then(() => requestAnimationFrame(reveal));
  initTooltips();
  initSafeArea();
  installPressFeedback(); // app-wide tactile press state (DESIGN.md §3.2)
  headerGyms.initHeaderGyms();
  initHeaderAutoHide();

  // Global Esc-to-close for all modals
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;

    // Collect all visible modal candidates with their z-index
    const candidates = [];

    // Static .app-ovl elements (booking, profile explorer, debug)
    document.querySelectorAll('.app-ovl').forEach(m => {
      if (m.classList.contains('show') || m.style.display === 'flex') {
        const z = parseInt(getComputedStyle(m).zIndex) || 0;
        candidates.push({ el: m, z, type: 'static' });
      }
    });

    // Dynamic overlay divs (spot maps, auto-book favourites — direct children of body)
    document.body.querySelectorAll(':scope > div').forEach(d => {
      if (d.classList.contains('app-ovl')) return;
      const s = d.style;
      if (s.position === 'fixed' && s.display !== 'none' && s.zIndex) {
        const z = parseInt(s.zIndex) || 0;
        if (z > 0) candidates.push({ el: d, z, type: 'dynamic' });
      }
    });

    if (candidates.length === 0) return;

    // Close the topmost modal (highest z-index)
    candidates.sort((a, b) => b.z - a.z);
    const top = candidates[0];

    if (top.type === 'static') {
      // Click the close button to trigger existing cleanup handlers (state reset, etc.)
      const closeBtn = top.el.querySelector('.app-ovl-close');
      if (closeBtn) {
        closeBtn.click();
      } else {
        top.el.classList.remove('show');
        setTimeout(() => { top.el.style.display = 'none'; }, 300);
      }
    } else {
      // Dynamic overlay — remove from DOM
      top.el.remove();
    }

    e.preventDefault();
    e.stopPropagation();
  });

  // `initApp()` restores the hash after it has restored the account cache key.
  // Do not switch here: this DOM-ready handler runs while `checkAuth()` is
  // awaiting `/api/auth/status`, so an offline reload used to initialise the
  // timetable against the unscoped cache key. Its in-flight empty request then
  // suppressed the correctly scoped initialisation from `initApp()`.
});

// Keep dynamically rendered attendee and spot strips in sync with their hidden edges.
if (typeof ResizeObserver !== 'undefined') observeEdgeFades();
