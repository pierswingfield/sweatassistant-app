import { describe, expect, it } from 'vitest';
import {
  detectInstallContext, isInstallExemptPath, INSTALL_EXEMPT_PATHS, readInstallOverride, applyInstallOverride,
  installGateApplies, localDayKey, dailyInstallPromptDue,
} from './install-gate.js';

const IOS_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
const IOS_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0.0.0 Mobile/15E148 Safari/604.1';
const IOS_INSTAGRAM = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.0';
const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';
const ANDROID_WEBVIEW = 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.0.0 Mobile Safari/537.36';
const ANDROID_FIREFOX = 'Mozilla/5.0 (Android 14; Mobile; rv:125.0) Gecko/125.0 Firefox/125.0';
const SAMSUNG = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/24.0 Chrome/117.0.0.0 Mobile Safari/537.36';
const DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

describe('detectInstallContext', () => {
  it('classifies every mobile platform', () => {
    expect(detectInstallContext({ userAgent: IOS_SAFARI }).platform).toBe('ios-safari');
    expect(detectInstallContext({ userAgent: IOS_CHROME }).platform).toBe('ios-other');
    expect(detectInstallContext({ userAgent: IOS_INSTAGRAM }).platform).toBe('ios-inapp');
    expect(detectInstallContext({ userAgent: ANDROID_CHROME }).platform).toBe('android-chrome');
    expect(detectInstallContext({ userAgent: ANDROID_WEBVIEW }).platform).toBe('android-inapp');
    expect(detectInstallContext({ userAgent: ANDROID_FIREFOX }).platform).toBe('android-other');
    expect(detectInstallContext({ userAgent: SAMSUNG }).platform).toBe('android-samsung');
    for (const ua of [IOS_SAFARI, IOS_CHROME, IOS_INSTAGRAM, ANDROID_CHROME, ANDROID_WEBVIEW, ANDROID_FIREFOX, SAMSUNG]) {
      expect(detectInstallContext({ userAgent: ua }).mobile).toBe(true);
    }
  });

  it('treats desktop browsers as not mobile', () => {
    expect(detectInstallContext({ userAgent: DESKTOP })).toMatchObject({ mobile: false, platform: 'other' });
    expect(detectInstallContext({ userAgent: WINDOWS, maxTouchPoints: 10, viewportWidth: 1400 }).mobile).toBe(false);
  });

  it('treats iPadOS (desktop UA + touch) and narrow touch devices as mobile', () => {
    expect(detectInstallContext({ userAgent: DESKTOP, maxTouchPoints: 5 }).platform).toBe('ios-safari');
    expect(detectInstallContext({ userAgent: 'Unknown', maxTouchPoints: 2, viewportWidth: 400 }).mobile).toBe(true);
    expect(detectInstallContext({ userAgent: 'Unknown', maxTouchPoints: 2, viewportWidth: 1400 }).mobile).toBe(false);
  });

  it('reports standalone from either signal, and the install prompt', () => {
    expect(detectInstallContext({ userAgent: IOS_SAFARI, standalone: true }).standalone).toBe(true);
    expect(detectInstallContext({ userAgent: ANDROID_CHROME, displayStandalone: true }).standalone).toBe(true);
    expect(detectInstallContext({ userAgent: IOS_SAFARI }).standalone).toBe(false);
    expect(detectInstallContext({ userAgent: ANDROID_CHROME, hasPromptEvent: true }).canPrompt).toBe(true);
  });
});

describe('route exemptions', () => {
  it('exempts the email-token pages, policies and admin, with or without a trailing slash or sub-path', () => {
    for (const p of INSTALL_EXEMPT_PATHS) {
      expect(isInstallExemptPath(p)).toBe(true);
      expect(isInstallExemptPath(`${p}/`)).toBe(true);
    }
    expect(isInstallExemptPath('/reset-password')).toBe(true);
    expect(isInstallExemptPath('/policies/terms.html')).toBe(true);
    expect(isInstallExemptPath('/privacy.html')).toBe(true);
  });
  it('gates the app routes and the Team invite link', () => {
    for (const p of ['/', '', '/timetable', '/bookings', '/settings/account', '/teams', '/t/abcdef', '/reset-passwordx', '/verify']) {
      expect(isInstallExemptPath(p)).toBe(false);
    }
  });
});

describe('installGateApplies', () => {
  const ios = detectInstallContext({ userAgent: IOS_SAFARI });
  const android = detectInstallContext({ userAgent: ANDROID_CHROME });
  const desktop = detectInstallContext({ userAgent: DESKTOP });
  const installed = detectInstallContext({ userAgent: IOS_SAFARI, standalone: true });

  it('gates mobile browser tabs on app routes', () => {
    expect(installGateApplies({ ctx: ios, pathname: '/' })).toBe(true);
    expect(installGateApplies({ ctx: android, pathname: '/timetable' })).toBe(true);
  });
  it('never gates desktop, an installed app, or an exempt route', () => {
    expect(installGateApplies({ ctx: desktop, pathname: '/' })).toBe(false);
    expect(installGateApplies({ ctx: installed, pathname: '/' })).toBe(false);
    expect(installGateApplies({ ctx: ios, pathname: '/verify-email' })).toBe(false);
    expect(installGateApplies({ ctx: null })).toBe(false);
  });
  it('honours the QA override: force gates desktop, skip ungates mobile; exempt and standalone still win', () => {
    expect(installGateApplies({ ctx: desktop, pathname: '/', override: { mode: 'force' } })).toBe(true);
    expect(installGateApplies({ ctx: ios, pathname: '/', override: { mode: 'skip' } })).toBe(false);
    expect(installGateApplies({ ctx: desktop, pathname: '/reset-password', override: { mode: 'force' } })).toBe(false);
    expect(installGateApplies({ ctx: installed, pathname: '/', override: { mode: 'force' } })).toBe(false);
  });
});

describe('readInstallOverride / applyInstallOverride', () => {
  it('reads and remembers the query param', () => {
    expect(readInstallOverride({ search: '?install=force' })).toEqual({ override: { mode: 'force', platform: null, standalone: false }, store: JSON.stringify({ mode: 'force', platform: null, standalone: false }) });
    expect(readInstallOverride({ search: '?install=skip' }).override.mode).toBe('skip');
    expect(readInstallOverride({ search: '?install=standalone' }).override).toEqual({ mode: null, platform: null, standalone: true });
    expect(readInstallOverride({ search: '?installPlatform=android-chrome' }).override.platform).toBe('android-chrome');
  });
  it('falls back to the stored override, and ?install=auto clears it', () => {
    const stored = JSON.stringify({ mode: 'skip' });
    expect(readInstallOverride({ search: '', stored })).toEqual({ override: { mode: 'skip', platform: null, standalone: false }, store: null });
    expect(readInstallOverride({ search: '?install=auto', stored })).toEqual({ override: { mode: null, platform: null, standalone: false }, store: '' });
  });
  it('ignores junk', () => {
    expect(readInstallOverride({ search: '?install=yes&installPlatform=palm', stored: '{bad' }).override).toEqual({ mode: null, platform: null, standalone: false });
    expect(readInstallOverride({}).store).toBeNull();
  });
  it('a platform override implies mobile; standalone override ungates', () => {
    const desktop = detectInstallContext({ userAgent: DESKTOP });
    expect(applyInstallOverride(desktop, { platform: 'ios-other' })).toMatchObject({ mobile: true, platform: 'ios-other' });
    const sa = applyInstallOverride(detectInstallContext({ userAgent: IOS_SAFARI }), { standalone: true });
    expect(installGateApplies({ ctx: sa, pathname: '/' })).toBe(false);
    expect(applyInstallOverride(desktop, null)).toEqual(desktop);
  });
});

describe('once-per-day prompt', () => {
  it('keys by local calendar day', () => {
    expect(localDayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(localDayKey(new Date(2026, 11, 31, 0, 1))).toBe('2026-12-31');
  });
  it('is due when never shown or shown on an earlier day, not again the same day', () => {
    const now = new Date(2026, 11, 7, 9, 0);
    expect(dailyInstallPromptDue(null, now)).toBe(true);
    expect(dailyInstallPromptDue('2026-12-06', now)).toBe(true);
    expect(dailyInstallPromptDue('2026-12-07', now)).toBe(false);
    expect(dailyInstallPromptDue('2026-12-07', new Date(2026, 11, 7, 23, 59))).toBe(false);
    expect(dailyInstallPromptDue('2026-12-07', new Date(2026, 11, 8, 0, 0))).toBe(true);
  });
});
