import { beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ loggedIn: false, invite: 'invite', signup: false }));
const api = vi.hoisted(() => ({ getGyms: vi.fn(), getMyGyms: vi.fn(), teamSignupOnboarding: vi.fn(), getSettings: vi.fn() }));
vi.mock('../api', () => ({ api, isLoggedIn: () => state.loggedIn }));
vi.mock('../team-invite-intent.js', () => ({ pendingTeamInvite: () => state.invite, isTeamInviteSignup: () => state.signup, publicTeamPreview: async () => null }));
vi.mock('../main', () => ({ consumeInstallPrompt: vi.fn(), initApp: vi.fn(), togglePushSubscription: vi.fn(), warmCaches: vi.fn(), showToast: vi.fn() }));
vi.mock('./settings', () => ({ openManageSpotMapsModal: vi.fn() }));
vi.mock('./calendar-section.js', () => ({ openCalendarSettingsModal: vi.fn() }));
vi.mock('./gym-logo-strip.js', () => ({ startGymLogoDiscovery: vi.fn(), setGymLogoDiscoveryVisible: vi.fn() }));
// Its own file: a required-install flow in another suite never resolves, leaving onboarding active.
import { maybeShowDailyInstallPrompt } from './onboarding.js';

beforeEach(() => {
  vi.clearAllMocks();
  state.loggedIn = false; state.invite = 'invite'; state.signup = false;
  localStorage.clear(); sessionStorage.clear();
  history.replaceState(null, '', '/');
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Mozilla/5.0 (iPhone) AppleWebKit Safari' });
  window.matchMedia = () => ({ matches: false });
  document.body.innerHTML = '<div id="app-login-container"><button id="app-auth-to-login"></button><button id="app-auth-to-signup"></button></div><div id="app-container"></div><div id="app-onboarding-container"></div>';
  api.getGyms.mockResolvedValue([{ id: 'alpha', name: 'Alpha' }]);
  api.getMyGyms.mockResolvedValue({ gyms: [] });
  api.teamSignupOnboarding.mockResolvedValue({});
  api.getSettings.mockResolvedValue({});
});

const gate = () => document.querySelector('#app-onboarding-container').dataset.installGate;
const DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

describe('daily install page for existing accounts (WN-22)', () => {
  it('shows once, Not now dismisses, and it does not return the same day', async () => {
    state.loggedIn = true;
    const first = maybeShowDailyInstallPrompt();
    await vi.waitFor(() => expect(gate()).toBe('prompt'));
    document.querySelector('.app-onb-skip-inline').click();
    await first;
    expect(document.querySelector('#app-onboarding-container').style.display).toBe('none');
    await maybeShowDailyInstallPrompt();
    expect(document.querySelector('#app-onboarding-container').innerHTML).toBe('');
  });
  it('returns on a later day', async () => {
    localStorage.setItem('appInstallPromptDay', '2000-01-01');
    maybeShowDailyInstallPrompt();
    await vi.waitFor(() => expect(gate()).toBe('prompt'));
  });
  it('never shows on desktop, in the installed app, or on an exempt page', async () => {
    window.matchMedia = (query) => ({ matches: query === '(display-mode: standalone)' });
    await maybeShowDailyInstallPrompt();
    window.matchMedia = () => ({ matches: false });
    history.replaceState(null, '', '/reset-password?token=x');
    await maybeShowDailyInstallPrompt();
    history.replaceState(null, '', '/');
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: DESKTOP });
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1400 });
    await maybeShowDailyInstallPrompt();
    expect(document.querySelector('#app-onboarding-container').innerHTML).toBe('');
    expect(localStorage.getItem('appInstallPromptDay')).toBeNull();
  });
});
