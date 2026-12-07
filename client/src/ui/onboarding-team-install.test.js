import { beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ loggedIn: false, invite: 'invite', signup: false }));
const api = vi.hoisted(() => ({ getGyms: vi.fn(), getMyGyms: vi.fn(), teamSignupOnboarding: vi.fn(), getSettings: vi.fn() }));
vi.mock('../api', () => ({ api, isLoggedIn: () => state.loggedIn }));
vi.mock('../team-invite-intent.js', () => ({ pendingTeamInvite: () => state.invite, isTeamInviteSignup: () => state.signup, publicTeamPreview: async () => null }));
vi.mock('../main', () => ({ consumeInstallPrompt: vi.fn(), initApp: vi.fn(), togglePushSubscription: vi.fn(), warmCaches: vi.fn(), showToast: vi.fn() }));
vi.mock('./settings', () => ({ openManageSpotMapsModal: vi.fn() }));
vi.mock('./calendar-section.js', () => ({ openCalendarSettingsModal: vi.fn() }));
vi.mock('./gym-logo-strip.js', () => ({ startGymLogoDiscovery: vi.fn(), setGymLogoDiscoveryVisible: vi.fn() }));
import { startOnboarding, resumeOnboarding, advanceAfterLogin } from './onboarding.js';
import { initApp } from '../main';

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
const step = () => document.querySelector('#app-onboarding-container').dataset.step;
const DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

describe('required install in a mobile browser (WN-22)', () => {
  it('shows Log in and Create account on the intro (no install before the account choice)', () => {
    state.invite = null; startOnboarding();
    expect(document.querySelector('[data-auth-mode="login"]')).not.toBeNull();
    expect(document.querySelector('[data-auth-mode="signup"]')).not.toBeNull();
  });
  it('Create account meets the install screen with no way forward, only Back', async () => {
    state.invite = null; startOnboarding();
    document.querySelector('[data-auth-mode="signup"]').click();
    await vi.waitFor(() => expect(gate()).toBe('required'));
    expect(step()).toBe('install');
    expect(document.querySelector('.app-onb-skip-inline')).toBeNull();
    expect(document.querySelector('#app-login-container').style.display).not.toBe('flex');
    document.querySelector('.app-onb-back-top').click();
    await vi.waitFor(() => expect(step()).toBe('intro'));
  });
  it("the login card's own Create an account link meets the same required install", async () => {
    state.invite = null; startOnboarding();
    document.querySelector('[data-auth-mode="login"]').click();
    await vi.waitFor(() => expect(document.querySelector('#app-login-container').style.display).toBe('flex'));
    const toSignup = vi.fn();
    document.querySelector('#app-auth-to-signup').onclick = toSignup;
    document.querySelector('#app-auth-to-signup').click();
    expect(toSignup).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(gate()).toBe('required'));
    expect(document.querySelector('#app-login-container').style.display).toBe('none');
  });
  it('a Team invite signup is gated the same way', async () => {
    startOnboarding();
    document.querySelector('[data-auth-mode="signup"]').click();
    await vi.waitFor(() => expect(gate()).toBe('required'));
  });
  it('a new account (no gym) after login meets the required install before gym setup', async () => {
    startOnboarding();
    document.querySelector('[data-auth-mode="login"]').click();
    await vi.waitFor(() => expect(document.querySelector('#app-login-container').style.display).toBe('flex'));
    state.loggedIn = true; state.signup = true;
    advanceAfterLogin({ resumeStep: 'gyms', newSignup: true });
    await vi.waitFor(() => expect(step()).toBe('install'));
    expect(gate()).toBe('required');
    expect(document.querySelector('.app-onb-skip-inline')).toBeNull();
    expect(document.querySelector('.app-onb-back-top')).toBeNull();
  });
  it('a resume straight to gym setup still meets the required install', async () => {
    state.loggedIn = true;
    resumeOnboarding({ step: 'gyms' });
    await vi.waitFor(() => expect(step()).toBe('install'));
  });
  it('takes a returning Team login straight to the invite without install or setup', async () => {
    const flow = startOnboarding();
    document.querySelector('[data-auth-mode="login"]').click();
    await vi.waitFor(() => expect(document.querySelector('#app-login-container').style.display).toBe('flex'));
    state.loggedIn = true;
    advanceAfterLogin({ skipSetup: true });
    await flow;
    expect(initApp).toHaveBeenCalledOnce();
    expect(location.pathname).toBe('/t/invite');
  });
  it('standalone: Create account opens the form and setup continues to gyms', async () => {
    window.matchMedia = (query) => ({ matches: query === '(display-mode: standalone)' });
    startOnboarding();
    document.querySelector('[data-auth-mode="signup"]').click();
    await vi.waitFor(() => expect(document.querySelector('#app-login-container').style.display).toBe('flex'));
    state.loggedIn = true; state.signup = true;
    advanceAfterLogin({ resumeStep: 'gyms', newSignup: true });
    await vi.waitFor(() => expect(step()).toBe('gyms'));
  });
  it('desktop is never gated', async () => {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: DESKTOP });
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1400 });
    startOnboarding();
    document.querySelector('[data-auth-mode="signup"]').click();
    await vi.waitFor(() => expect(document.querySelector('#app-login-container').style.display).toBe('flex'));
  });
  it('?install=skip turns the gate off for QA', async () => {
    history.replaceState(null, '', '/?install=skip');
    startOnboarding();
    document.querySelector('[data-auth-mode="signup"]').click();
    await vi.waitFor(() => expect(document.querySelector('#app-login-container').style.display).toBe('flex'));
  });
  it('does not resume the old anonymous install step before authentication', async () => {
    localStorage.setItem('appOnboardingStep:anonymous', 'install');
    resumeOnboarding();
    expect(document.querySelector('[data-auth-mode="signup"]')).not.toBeNull();
    expect(step()).toBe('intro');
  });
});
