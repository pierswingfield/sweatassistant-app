/**
 * WN-22 / D11: installing to the Home Screen is required on mobile. Pure decisions only (every input
 * is injected) so each branch is unit-tested; `onboarding.js` reads the browser and renders.
 *
 * - New accounts in a mobile browser tab cannot pass the install step (hard gate).
 * - Existing accounts in a mobile browser tab see a dismissable install page at most once a day.
 * - Never gated: an installed app (standalone), desktop browsers, and the exempt paths below.
 */

/**
 * Paths that never show the gate. The email-token pages (verify, email change, "not me", password
 * reset) are standalone pages that must work from whatever device the mail is opened on; policies and
 * the admin console are not the app. The Team invite link (/t/) is NOT exempt: it runs onboarding,
 * which carries the invite into the installed app.
 */
export const INSTALL_EXEMPT_PATHS = Object.freeze([
  '/verify-email', '/confirm-email', '/not-me', '/reset-password',
  '/policies', '/privacy', '/terms', '/admin',
]);

export function isInstallExemptPath(pathname) {
  const p = String(pathname || '/').replace(/\/+$/, '').toLowerCase() || '/';
  return INSTALL_EXEMPT_PATHS.some((base) => p === base || p.startsWith(`${base}/`) || p.startsWith(`${base}.`));
}

// In-app browsers (Instagram, Facebook, LinkedIn, X, TikTok, Snapchat, Line, Android WebView) cannot
// install a web app: they get "open in Safari / Chrome" steps instead of a dead end.
const IN_APP_RE = /FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|Twitter|TikTok|musical_ly|Snapchat|\bLine\/|; wv\)/;

/**
 * Which install-to-home-screen situation is this browser in?
 * `mobile` = an iOS/Android UA, or a touch device with a narrow viewport. `standalone` = already running as
 * an installed app (display-mode: standalone / navigator.standalone).
 * platform: ios-safari | ios-other | ios-inapp | android-chrome | android-samsung | android-inapp | android-other | other
 */
export function detectInstallContext({
  userAgent = '', standalone = false, displayStandalone = false,
  maxTouchPoints = 0, viewportWidth = 1024, hasPromptEvent = false,
} = {}) {
  const ua = String(userAgent);
  const iPadOS = /Macintosh/.test(ua) && maxTouchPoints > 1;           // iPadOS reports a desktop UA
  const ios = /iPad|iPhone|iPod/.test(ua) || iPadOS;
  const android = /Android/.test(ua);
  const touchNarrow = maxTouchPoints > 0 && viewportWidth <= 820;
  const mobile = ios || android || touchNarrow;
  const inApp = IN_APP_RE.test(ua);
  let platform = 'other';
  if (ios) {
    if (inApp) platform = 'ios-inapp';
    else platform = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|DuckDuckGo|YaBrowser/.test(ua) ? 'ios-other' : 'ios-safari';
  } else if (android) {
    if (inApp) platform = 'android-inapp';
    else if (/SamsungBrowser/.test(ua)) platform = 'android-samsung';
    else if (/Chrome\//.test(ua) && !/EdgA|OPR\/|Firefox|DuckDuckGo/.test(ua)) platform = 'android-chrome';
    else platform = 'android-other';
  }
  return { mobile, platform, standalone: !!(standalone || displayStandalone), canPrompt: !!hasPromptEvent };
}

const PLATFORMS = ['ios-safari', 'ios-other', 'ios-inapp', 'android-chrome', 'android-samsung', 'android-inapp', 'android-other', 'other'];
export const INSTALL_OVERRIDE_KEY = 'appInstallGateOverride';

/**
 * Dev/QA override. Query params win and are remembered (so the override survives navigation):
 *   ?install=force       gate on, even on desktop
 *   ?install=skip        gate off everywhere
 *   ?install=standalone  behave as the installed app (gate off)
 *   ?install=auto        forget any override
 *   ?installPlatform=ios-safari|ios-other|ios-inapp|android-chrome|android-samsung|android-inapp|android-other
 *                        render that platform's steps (implies mobile)
 * Returns { override, store }: `store` is the JSON to write to localStorage, '' to remove it, or null to leave it.
 */
export function readInstallOverride({ search = '', stored = null } = {}) {
  const params = new URLSearchParams(search || '');
  let base = {};
  try { base = stored ? (JSON.parse(stored) || {}) : {}; } catch (_) { base = {}; }
  const mode = params.get('install');
  const platform = params.get('installPlatform');
  if (mode === null && platform === null) return { override: sanitize(base), store: null };
  if (mode === 'auto') return { override: sanitize({}), store: '' };
  const next = { ...base };
  if (mode === 'force' || mode === 'skip') { next.mode = mode; delete next.standalone; }
  if (mode === 'standalone') { next.standalone = true; delete next.mode; }
  if (platform !== null) next.platform = platform;
  const clean = sanitize(next);
  return { override: clean, store: JSON.stringify(clean) };
}

function sanitize(o) {
  return {
    mode: o.mode === 'force' || o.mode === 'skip' ? o.mode : null,
    platform: PLATFORMS.includes(o.platform) ? o.platform : null,
    standalone: o.standalone === true,
  };
}

/** The detected context with a QA override applied. */
export function applyInstallOverride(ctx, override) {
  const o = override || {};
  const next = { ...ctx };
  if (o.platform) { next.platform = o.platform; next.mobile = true; }
  if (o.standalone) next.standalone = true;
  return next;
}

/**
 * Should this page load be gated at all? Exempt paths and an installed app always win, then the QA
 * override, then "mobile browser tab".
 */
export function installGateApplies({ ctx, pathname = '/', override = null } = {}) {
  if (!ctx) return false;
  if (override?.mode === 'skip') return false;
  if (isInstallExemptPath(pathname)) return false;
  if (ctx.standalone) return false;
  if (override?.mode === 'force') return true;
  return !!ctx.mobile;
}

/** Local calendar day, so "once a day" resets at the user's midnight. */
export function localDayKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** The existing-account prompt shows at most once per local day (`lastShownDay` = stored day key). */
export function dailyInstallPromptDue(lastShownDay, now = new Date()) {
  return lastShownDay !== localDayKey(now);
}
