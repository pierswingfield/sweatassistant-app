import { nav } from '../nav-controller.js';
import { gymLoginChoiceHtml, bindGymLoginChoice, setContinuePending } from './gym-login-choice.js';
// first-run onboarding flow.
//
// Runs before login on first launch and guides the user through:
//   welcome → account access → gym connection → optional setup.
//
// It is *resumable*: progress is persisted to localStorage so that iOS (which
// cold-launches a fresh standalone instance after "Add to Home Screen") can pick
// the flow back up at the right step instead of restarting. Every step is
// skippable and steps that don't apply (already installed / already granted /
// already has spot maps) auto-advance.
//
// Visual language follows DESIGN.md (warm token system) — all styling lives in
// the `/* === ONBOARDING === */` section of styles.css. No inline colours here.

import { publicTeamPreview, pendingTeamInvite, isTeamInviteSignup } from '../team-invite-intent.js';
import { api, isLoggedIn } from '../api';
import { consumeInstallPrompt, initApp, togglePushSubscription, warmCaches, showToast } from '../main';
import { openManageSpotMapsModal } from './settings';
import { openCalendarSettingsModal } from './calendar-section.js';
import { appConfig } from '../config';
import { setGymCatalogue } from '../gym-context.js';
import { COPY, formatCopyText, appCopy } from '../copy.js';
import { setupGuideHtml } from './setup-guide.js';
import { escapeHtml, gymLogoBanner } from './cards';
import { runButton, pressAndAdvance, okResult, failResult, cancelResult } from './async-button.js';
import { enableAutoUpgradeForGyms, gymsWithPreferredSlots, gymsWithAutoUpgradeOn, getPostLoginDestination as choosePostLoginDestination, hasSavedAccountName } from './onboarding-routing.js';
import { detectInstallContext, applyInstallOverride, installGateApplies, readInstallOverride, INSTALL_OVERRIDE_KEY, dailyInstallPromptDue, localDayKey } from './install-gate.js';
import { cleanNameField, onboardingNameSuggestion } from './name-capture.js';
import { startGymLogoDiscovery, setGymLogoDiscoveryVisible } from './gym-logo-strip.js';

const COMPLETE_KEY = 'appOnboardingComplete';
const STEP_KEY = 'appOnboardingStep';
// Bump to re-trigger onboarding for all users after a significant change.
// v4: focused, resumable flow with one optional setup roll-up.
const ONBOARDING_VERSION = '4';

// Install comes after the account (WN-22): logging in to an existing account in a mobile browser is allowed,
// while a new account cannot continue to gym setup until the app is installed.
const STEPS = ['intro', 'login', 'install', 'gyms', 'name', 'features'];

// --- platform / capability detection (mirrors main.js:279) ---
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
const isStandalone = () =>
  window.navigator.standalone === true ||
  window.matchMedia('(display-mode: standalone)').matches;
const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

let active = false;
let loginResolver = null;
let requestedAuthMode = 'login';
let justAuthenticated = false;
let skipSetupAfterLogin = false;
let resumeStepAfterLogin = null;
let newSignupAfterLogin = false;

// ---- presentation state (animation direction + progress capsule); no effect on step logic ----
// `enter` says whether the next show() is a NEW step (play the entrance) or a re-render of the same one.
const enter = { pending: false, dir: 'fwd' };
// Progress phases: Welcome, Account, Install (only in a gated mobile browser), Gyms, Name, Setup.
const PHASE_OF = { intro: 'intro', install: 'install', login: 'account', gyms: 'gyms', name: 'name', features: 'features' };
let phases = ['intro', 'gyms', 'name', 'features'];
let lastProgress = 0;
let currentStep = 'intro';
let finishDestination = '/';
let focusedStep = '';
function focusStepTitle() {
  if (focusedStep === currentStep) return;
  focusedStep = currentStep;
  requestAnimationFrame(() => container()?.querySelector('.app-onb-title')?.focus({ preventScroll: true }));
}

function planPhases(optionalOnly) {
  phases = ['intro', 'account', 'install', 'gyms', 'name', 'features'].filter((ph) => {
    if (optionalOnly) return ph === 'features'; // the post-login "finish setup" roll-up is one screen
    if (ph === 'install') return installRequired();
    if (ph === 'account') return !isLoggedIn();
    return true;
  });
}

/** Glass top bar: optional Back (left) + progress capsule (centre). Presentation only. */
function topBarHtml(backHtml = '') {
  const idx = phases.indexOf(PHASE_OF[currentStep]);
  const total = phases.length;
  const show = active && idx >= 0 && total > 1;
  const p = show ? (idx + 1) / total : 0;
  const label = formatCopyText(COPY.onboarding.progressLabel, { current: idx + 1, total });
  const bar = show
    ? `<div class="app-onb-progress" role="progressbar" aria-label="${escapeHtml(label)}" aria-valuemin="1" aria-valuemax="${total}" aria-valuenow="${idx + 1}" style="--p:${p.toFixed(3)};--p-from:${lastProgress.toFixed(3)}"><span class="app-onb-progress-fill"></span></div>`
    : '';
  if (show) lastProgress = p;
  return `<div class="app-onb-top">${backHtml}${bar}</div>`;
}

export function isOnboardingActive() {
  return active;
}

export function shouldShowOnboarding() {
  // Completion belongs to an account, not this browser. In the pre-login state
  // there is no account to complete, so always keep onboarding available.
  return localStorage.getItem(onboardingKey(COMPLETE_KEY)) !== ONBOARDING_VERSION;
}

function onboardingKey(base) {
  const accountId = localStorage.getItem('appUserId');
  return accountId ? `${base}:${accountId}` : `${base}:anonymous`;
}

// Called by main.js onLoginSuccess() while onboarding is active.
export function advanceAfterLogin({ skipSetup = false, resumeStep = null, newSignup = false } = {}) {
  skipSetupAfterLogin = skipSetup;
  resumeStepAfterLogin = resumeStep;
  newSignupAfterLogin = newSignup;
  if (loginResolver) {
    const r = loginResolver;
    loginResolver = null;
    justAuthenticated = true;
    r();
  }
}

function container() {
  return document.getElementById('app-onboarding-container');
}

function show() {
  document.getElementById('app-login-container').style.display = 'none';
  document.getElementById('app-container').style.display = 'none';
  const c = container();
  c.style.display = 'flex';
  c.dataset.step = currentStep;
  c.dataset.dir = enter.dir;
  c.classList.toggle('is-entering', enter.pending);
  enter.pending = false;
  return c;
}

// ---- public entry points ----

export function startOnboarding() {
  return runFrom(0);
}

export function resumeOnboarding({ optionalOnly = false, step = null } = {}) {
  if (isLoggedIn() && ['gyms', 'name', 'features'].includes(step)) return runFrom(STEPS.indexOf(step));
  if (optionalOnly) return runFrom(STEPS.indexOf('features'), true);
  const saved = localStorage.getItem(onboardingKey(STEP_KEY));
  let idx = saved ? STEPS.indexOf(saved) : 0;
  if (idx < 0) idx = 0;
  // Older anonymous progress may point at the pre-auth install screen.
  if (!isLoggedIn() && pendingTeamInvite() && saved === 'install') idx = 0;
  // If we're not logged in yet, never resume past the login step.
  if (!isLoggedIn()) idx = Math.min(idx, STEPS.indexOf('login'));
  return runFrom(idx);
}

async function runFrom(startIndex, optionalOnly = false) {
  active = true;
  let completed = true;
  skipSetupAfterLogin = false;
  resumeStepAfterLogin = null;
  newSignupAfterLogin = false;
  focusedStep = '';
  finishDestination = '/';
  // Apply the body id that unlocks all #app-helper-container-scoped CSS
  // (font-family, .app-btn, etc.) so modals opened during onboarding
  // look identical to those opened from the main app.
  document.body.id = 'app-helper-container';
  try {
    const steps = STEPS;
    let i = startIndex;
    planPhases(optionalOnly);
    lastProgress = 0;
    enter.dir = 'fwd';
    while (i < steps.length) {
      // A resume that jumps straight to gym setup still meets the required install first (WN-22).
      const step = steps[i] === 'gyms' && installRequired() ? 'install' : steps[i];
      localStorage.setItem(onboardingKey(STEP_KEY), step);
      const accountId = localStorage.getItem('appUserId');
      if (['gyms', 'name', 'features'].includes(step) && isTeamInviteSignup(accountId) && pendingTeamInvite()) {
        // The previous saved step remains safe to resume if this best-effort update fails.
        await api.teamSignupOnboarding(pendingTeamInvite(), { method: 'PUT', step }).catch(() => {});
      }
      currentStep = step;
      enter.pending = true;
      const action = await STEP_HANDLERS[step]();
      enter.dir = action === 'back' ? 'back' : 'fwd';
      // On login, route existing connected accounts according to their actual
      // setup state. The local completion flag alone can be stale after account
      // changes, or after a user finishes setup in Settings.
      if (step === 'login' && justAuthenticated) {
        justAuthenticated = false;
        if (['gyms', 'name', 'features'].includes(resumeStepAfterLogin)) {
          i = steps.indexOf(resumeStepAfterLogin === 'gyms' ? 'install' : resumeStepAfterLogin);
          continue;
        }
        if (skipSetupAfterLogin) {
          completed = false;
          i = steps.length;
          break;
        }
        const destination = await getPostLoginDestination().catch(() => null);
        if (destination === 'home') {
          i = steps.length;
          break;
        }
        if (destination === 'optional') {
          i = steps.indexOf('name');
          continue;
        }
      }
      if (action === 'back') {
        i = Math.max(0, i - 1);
        // Back never lands on a step that has nothing to show.
        while (i > 0 && !stepApplies(steps[i])) i--;
      }
      else if (action === 'welcome') i = 0;
      else i++;
    }
  } finally {
    active = false;
  }
  await finish({ completed });
}

export async function getPostLoginDestination() {
  const mine = await api.getMyGyms();
  const linkedGyms = mine.gyms || [];
  if (!linkedGyms.length) return 'full';

  const gymIds = linkedGyms.map((gym) => gym.gym_id || gym.gymId || gym.id).filter(Boolean);
  const [preferences, calendar, notificationsEnabled] = await Promise.all([
    Promise.all(gymIds.map((gymId) => api.getStudioPreferences(gymId).catch(() => null))),
    api.getCalendarStatus().catch(() => ({ enabled: false })),
    (async () => {
      try {
        if (!('Notification' in window) || Notification.permission !== 'granted' || !('serviceWorker' in navigator)) return false;
        const registration = await navigator.serviceWorker.getRegistration();
        return !!(await registration?.pushManager?.getSubscription());
      } catch (_) { return false; }
    })(),
  ]);
  const hasPreferredSpotMap = preferences.some((prefs) => Object.values(prefs || {})
    .some((pref) => pref?.preferredSlots?.length || pref?.preferredRows?.length));
  return choosePostLoginDestination({
    linkedGymCount: linkedGyms.length,
    hasPreferredSpotMap,
    calendarEnabled: !!calendar.enabled,
    notificationsEnabled,
  });
}

async function finish({ completed = true } = {}) {
  const accountId = localStorage.getItem('appUserId');
  if (completed && isTeamInviteSignup(accountId) && pendingTeamInvite()) {
    try { await api.teamSignupOnboarding(pendingTeamInvite(), { method: 'DELETE' }); }
    catch (_) {
      showToast(COPY.onboarding.setupSaveFailed, 'error');
      // Keep setup visible and retryable until completion is saved server-side.
      if (!container().querySelector('[data-setup-retry]')) {
        const retry = document.createElement('button');
        retry.type = 'button'; retry.className = 'app-btn app-btn--primary app-btn--block';
        retry.dataset.setupRetry = ''; retry.textContent = COPY.onboarding.retrySetup;
        retry.addEventListener('click', () => finish());
        container().append(retry);
      }
      return;
    }
  }
  if (accountId && completed) {
    localStorage.setItem(onboardingKey(COMPLETE_KEY), ONBOARDING_VERSION);
    localStorage.removeItem(onboardingKey(STEP_KEY));
  }
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduced && container().animate) {
    const exit = container().animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-8px)' }], { duration: 240, easing: 'ease-out' });
    // Background tabs can freeze the animation timeline: completion must still finish.
    await Promise.race([exit.finished.catch(() => {}), new Promise((done) => setTimeout(done, 300))]);
    exit.cancel();
  }
  container().style.display = 'none';
  container().innerHTML = '';
  container().classList.remove('is-entering');
  const invite = pendingTeamInvite();
  nav.replaceUrl(invite ? `/t/${invite}` : finishDestination);
  await initApp();
  if (location.pathname === '/') {
    // Home's greeting is mounted asynchronously and survives widget refreshes.
    const { renderHome } = await import('./home.js');
    await renderHome();
    const heading = document.querySelector('#app-panel-home > .app-tab-header h1, #app-panel-home > .app-tab-header h3');
    if (heading) { heading.setAttribute('tabindex', '-1'); heading.focus({ preventScroll: true }); }
  }
}

// ---- shared layout helpers ----

// Renders a standard centred step "sheet" and returns its inner body element.
// `onBack` adds the shared top Back button (same position and style on every screen).
const backButtonHtml = () => `<button class="app-onb-back-top" type="button">${COPY.onboarding.back}</button>`;
function renderSheet({ eyebrow, title, message, body, footer, onBack, hero }) {
  const c = show();
  c.innerHTML = `
    ${topBarHtml(onBack ? backButtonHtml() : '')}
    <div class="app-onb-sheet" role="dialog" aria-modal="true">
      ${setupGuideHtml({ title, message })}
      <div class="app-onb-body">${body || ''}</div>
      <div class="app-onb-footer">${footer || ''}</div>
    </div>`;
  if (onBack) c.querySelector('.app-onb-back-top').addEventListener('click', onBack);
  focusStepTitle();
  return c.querySelector('.app-onb-sheet');
}

// ---- feature icons (inline SVG, themed via currentColor) ----
const ICON = {
  autobook: '<svg viewBox="0 0 32 32" fill="currentColor"><g data-name="Layer 2" id="Layer_2"><path d="M18,11a1,1,0,0,1-1,1,5,5,0,0,0-5,5,1,1,0,0,1-2,0,5,5,0,0,0-5-5,1,1,0,0,1,0-2,5,5,0,0,0,5-5,1,1,0,0,1,2,0,5,5,0,0,0,5,5A1,1,0,0,1,18,11Z"/><path d="M19,24a1,1,0,0,1-1,1,2,2,0,0,0-2,2,1,1,0,0,1-2,0,2,2,0,0,0-2-2,1,1,0,0,1,0-2,2,2,0,0,0,2-2,1,1,0,0,1,2,0,2,2,0,0,0,2,2A1,1,0,0,1,19,24Z"/><path d="M28,17a1,1,0,0,1-1,1,4,4,0,0,0-4,4,1,1,0,0,1-2,0,4,4,0,0,0-4-4,1,1,0,0,1,0-2,4,4,0,0,0,4-4,1,1,0,0,1,2,0,4,4,0,0,0,4,4A1,1,0,0,1,28,17Z"/></g></svg>',
  autoupgrade: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="m6 11 6-6 6 6"/></svg>',
  quickbook: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>',
  push: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8.5" r="3.4"/><path d="M2.8 19.5c1.1-3 3.4-4.6 6.2-4.6s5.1 1.6 6.2 4.6"/><circle cx="16.8" cy="9.6" r="2.7"/><path d="M15.6 14.3c2.6-.3 4.6 1.1 5.6 3.9"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-7.1-7.1l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.1 0l-3 3a5 5 0 0 0 7.1 7.1l1.7-1.7"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M12 8v6M9.5 11.5 12 14l2.5-2.5"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5 10 17.5 19 7"/></svg>',
  calendarSync: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="M8 16.5A2.5 2.5 0 0 1 13 15"/><path d="M16 15.5A2.5 2.5 0 0 1 11 17"/><path d="M13 13.5v2h2"/><path d="M11 18.5v-2H9"/></svg>',
};

// Lazy getter — reads appConfig.appName at render time, not at module load,
// so it picks up the runtime value from /api/config (initConfig runs before
// onboarding starts).
function getSlides() {
  return [
    { welcome: true, title: appCopy(COPY.onboarding.welcomeTitle) },
  ];
}

// ---- STEP: intro carousel ----
function stepIntro() {
  return new Promise((resolve) => {
    const slides = getSlides();
    const c = show();
    const O = COPY.onboarding;
    const perks = [
      { icon: 'autobook', title: O.perkAutoBookTitle, text: O.perkAutoBookText },
      { icon: 'autoupgrade', title: O.perkAutoUpgradeTitle, text: O.perkAutoUpgradeText },
      { icon: 'calendarSync', title: O.perkCalendarTitle, text: O.perkCalendarText },
      { icon: 'push', title: O.perkNotifyTitle, text: O.perkNotifyText },
      { icon: 'users', title: O.perkTeamsTitle, text: O.perkTeamsText },
    ].map((p) => ({ ...p, text: appCopy(p.text) }));
    c.innerHTML = `
      ${topBarHtml()}
      <div class="app-onb-sheet app-onb-intro" role="dialog" aria-modal="true" aria-labelledby="app-onb-welcome-title">
        <div class="app-onb-carousel">
          <div class="app-onb-track">
            ${slides.map((s) => s.welcome ? `
              <div class="app-onb-slide app-onb-slide-welcome">
                <div class="app-onb-team-preview" aria-live="polite"></div>
                ${setupGuideHtml({ title: `Welcome to ${appConfig.appName}`, message: COPY.onboarding.welcomeConcierge, id: 'app-onb-welcome-title' })}
                <ul class="app-onb-perks" role="list">
                  ${perks.map((p, i) => `
                  <li class="app-onb-perk" style="--i: ${i};">
                    <span class="app-onb-perk-icon" aria-hidden="true">${ICON[p.icon]}</span>
                    <div class="app-onb-perk-body">
                      <strong>${p.title}</strong>
                      <span>${p.text}</span>
                    </div>
                  </li>`).join('')}
                </ul>
                <p class="app-onb-gyms-line">${COPY.onboarding.welcomeGyms}</p>
              </div>` : `
              <div class="app-onb-slide">
                <div class="app-onb-icon">${s.icon}</div>
                <h2 class="app-onb-title">${s.title}</h2>
                <p class="app-onb-slide-text">${s.text}</p>
              </div>`).join('')}
          </div>
        </div>
          ${slides.length > 1 ? `<div class="app-onb-dots">${slides.map((_, i) => `<button class="app-onb-dot${i === 0 ? ' is-active' : ''}" type="button" aria-label="${COPY.onboarding.slideLabel.replace('{number}', i + 1)}"></button>`).join('')}</div>` : ''}
        <div class="app-onb-footer">
          ${isLoggedIn() ? `<button class="app-btn app-btn--primary app-btn--block app-onb-auth" type="button" data-auth-mode="continue">${COPY.onboarding.continueSetup}</button>` : `<button class="app-btn app-btn--primary app-btn--block app-onb-auth" type="button" data-auth-mode="login">${COPY.onboarding.logInButton}</button><button class="app-btn app-btn--secondary app-btn--block app-onb-auth" type="button" data-auth-mode="signup">${COPY.onboarding.createAccountButton}</button>`}
        </div>
      </div>`;

    const previewTarget = c.querySelector('.app-onb-team-preview');
    publicTeamPreview().then((preview) => {
      if (!preview?.name || !previewTarget.isConnected) return;
      previewTarget.innerHTML = `<p class="app-onb-lead">${escapeHtml(preview.emoji || '')} Sign in or join ${escapeHtml(appConfig.appName)} to join <strong>${escapeHtml(preview.name)}</strong>!</p>`;
    });
    const track = c.querySelector('.app-onb-track');
    const dots = [...c.querySelectorAll('.app-onb-dot')];
    let index = 0;

    const goto = (i) => {
      index = Math.max(0, Math.min(slides.length - 1, i));
      track.style.transform = `translateX(-${index * 100}%)`;
      dots.forEach((d, di) => d.classList.toggle('is-active', di === index));
    };

    c.querySelectorAll('[data-auth-mode]').forEach((button) => button.addEventListener('click', () => {
      pressAndAdvance(button, () => { requestedAuthMode = button.dataset.authMode; resolve(); });
    }));
    dots.forEach((d, di) => d.addEventListener('click', () => goto(di)));
    c.querySelector('.app-onb-skip')?.addEventListener('click', (e) => pressAndAdvance(e.currentTarget, resolve));

    // Touch swipe
    let startX = 0, dragging = false;
    const carousel = c.querySelector('.app-onb-carousel');
    carousel.addEventListener('touchstart', (e) => { if (e.__edgeBack) return; startX = e.touches[0].clientX; dragging = true; }, { passive: true });
    carousel.addEventListener('touchend', (e) => {
      if (!dragging) return;
      dragging = false;
      const dx = e.changedTouches[0].clientX - startX;
      if (Math.abs(dx) > 40) goto(index + (dx < 0 ? 1 : -1));
    }, { passive: true });

    goto(0);
    focusStepTitle();
  });
}

// ---- STEP: install to home screen (WN-22, D11) ----
// Decisions live in install-gate.js. In a gated mobile browser tab the onboarding step has no way past it
// (a new account cannot continue in the browser); an existing account sees the same screen, dismissable, at
// most once a local day (`appInstallPromptDay`). Installed apps, desktop and exempt paths are never gated.
const INSTALL_PROMPT_DAY_KEY = 'appInstallPromptDay';
let cachedOverride = null;
let cachedSearch = null;
function installOverride() {
  if (cachedOverride && cachedSearch === location.search) return cachedOverride;
  let stored = null;
  try { stored = localStorage.getItem(INSTALL_OVERRIDE_KEY); } catch (_) {}
  const { override, store } = readInstallOverride({ search: location.search, stored });
  try {
    if (store === '') localStorage.removeItem(INSTALL_OVERRIDE_KEY);
    else if (store) localStorage.setItem(INSTALL_OVERRIDE_KEY, store);
  } catch (_) {}
  cachedOverride = override;
  cachedSearch = location.search;
  return override;
}
const installContext = () => applyInstallOverride(detectInstallContext({
  userAgent: navigator.userAgent,
  standalone: window.navigator.standalone === true,
  displayStandalone: window.matchMedia('(display-mode: standalone)').matches,
  maxTouchPoints: navigator.maxTouchPoints || 0,
  viewportWidth: window.innerWidth,
}), installOverride());
/** Is this page load in a gated mobile browser tab? Synchronous, so it decides before anything paints. */
export function installRequired() {
  return installGateApplies({ ctx: installContext(), pathname: location.pathname, override: installOverride() });
}
// Which steps apply right now (used to skip them when walking Back).
const stepApplies = (step) => (step === 'install' ? installRequired() : step === 'login' ? !isLoggedIn() : true);

// Inline glyphs for the numbered steps (currentColor, so they follow the theme tokens).
const INSTALL_ICON = {
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>',
  addSquare: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/></svg>',
  kebab: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  install: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M12 8v6M9.5 11.5 12 14l2.5-2.5"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5 10 17.5 19 7"/></svg>',
  open: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><path d="M8 12h8M13 9l3 3-3 3"/></svg>',
};

/** Numbered, illustrated steps for a platform. */
function installStepsHtml(platform) {
  const O = COPY.onboarding;
  const s = (icon, html) => `<li class="app-install-step"><span class="app-install-ico" aria-hidden="true">${INSTALL_ICON[icon]}</span><span class="app-install-txt">${html}</span></li>`;
  const iosSteps = [s('share', O.installStepIosShare), s('addSquare', O.installStepIosAdd), s('check', O.installStepIosConfirm), s('open', appCopy(O.installStepIosOpen))];
  let steps;
  if (platform === 'ios-safari' || platform === 'ios-other') steps = iosSteps;
  else if (platform === 'ios-inapp') steps = [s('kebab', O.installStepInAppIos), ...iosSteps];
  else if (platform === 'android-chrome') {
    steps = [s('kebab', O.installStepAndroidMenu), s('install', O.installStepAndroidInstall), s('check', O.installStepAndroidConfirm)];
  } else if (platform === 'android-samsung') {
    steps = [s('menu', O.installStepSamsungMenu), s('addSquare', O.installStepSamsungAdd), s('check', O.installStepIosConfirm)];
  } else if (platform === 'android-inapp') {
    steps = [s('kebab', O.installStepInAppAndroid), s('kebab', O.installStepAndroidMenu), s('install', O.installStepAndroidInstall)];
  } else {
    steps = [s('kebab', O.installStepGenericMenu), s('addSquare', O.installStepGenericAdd)];
  }
  const note = platform === 'ios-other' ? `<p class="app-install-note">${O.installIosOtherNote}</p>`
    : platform === 'ios-inapp' || platform === 'android-inapp' ? `<p class="app-install-note">${appCopy(O.installInAppNote)}</p>` : '';
  return `${note}<ol class="app-install-steps">${steps.join('')}</ol>`;
}

/**
 * The install screen. `dismissable` (the existing-account daily prompt) adds "Not now"; otherwise there is
 * no way forward in the browser (only `onBack`, when the caller has somewhere to go back to).
 */
function stepInstall({ dismissable = false, onBack = null } = {}) {
  return new Promise((resolve) => {
    if (!installRequired()) return resolve();
    const ctx = installContext();
    const O = COPY.onboarding;
    const ios = ctx.platform.startsWith('ios');
    // iOS never fires beforeinstallprompt; a captured one (desktop QA with an iOS platform override) is left alone.
    const promptEvent = ios ? null : consumeInstallPrompt();
    const lead = appCopy(dismissable ? (ios ? O.installForHomeScreen : O.installForExperience) : O.installRequiredLead);
    // Android Chrome: a native one-tap Install when the browser handed us the prompt; steps otherwise.
    const body = `<p class="app-onb-lead">${lead}</p><div class="app-install-done" hidden><p class="app-onb-lead">${appCopy(O.installDoneOpenApp)}</p></div><div class="app-install-manual"${promptEvent ? ' hidden' : ''}>${installStepsHtml(ctx.platform)}</div>`;
    const primary = promptEvent
      ? `<button class="app-btn app-btn--primary app-btn--block app-onb-install" type="button"><span>${O.installButton}</span></button>` : '';
    const dismiss = dismissable ? `<button class="app-btn app-btn--ghost app-btn--block app-onb-skip-inline" type="button">${O.installNotNow}</button>` : '';

    const sheet = renderSheet({
      title: appCopy(O.installTitle),
      body,
      footer: `${primary}${dismiss}`,
      onBack: onBack ? () => onBack(resolve) : null,
    });
    sheet.closest('#app-onboarding-container')?.setAttribute('data-install-gate', dismissable ? 'prompt' : 'required');

    sheet.querySelector('.app-onb-skip-inline')?.addEventListener('click', (e) => pressAndAdvance(e.currentTarget, () => resolve()));
    const installBtn = sheet.querySelector('.app-onb-install');
    if (installBtn && promptEvent) {
      // The browser's own install sheet; once accepted, point at the installed app (a required gate stays put).
      installBtn.addEventListener('click', () => pressAndAdvance(installBtn, async () => {
        let outcome = 'dismissed';
        try {
          promptEvent.prompt();
          outcome = (await promptEvent.userChoice)?.outcome || outcome;
        } catch (_) {}
        // The prompt is single-use: either way the button goes; declined falls back to the manual steps.
        installBtn.hidden = true;
        if (outcome === 'accepted') {
          sheet.querySelector('.app-install-done').hidden = false;
          if (dismissable) resolve();
        } else sheet.querySelector('.app-install-manual').hidden = false;
      }, { showDelayMs: 0 }));
    }
  });
}

/**
 * Existing accounts in a gated mobile browser tab: the install screen, dismissable, at most once a local
 * day. Awaited before the app shell paints (initApp) and before the login screen, so nothing flashes.
 */
export async function maybeShowDailyInstallPrompt() {
  if (active || !installRequired()) return;
  let last = null;
  try { last = localStorage.getItem(INSTALL_PROMPT_DAY_KEY); } catch (_) {}
  if (!dailyInstallPromptDue(last)) return;
  try { localStorage.setItem(INSTALL_PROMPT_DAY_KEY, localDayKey()); } catch (_) {}
  document.body.id = 'app-helper-container';
  currentStep = 'install';
  focusedStep = '';
  await stepInstall({ dismissable: true });
  const c = container();
  if (c) { c.style.display = 'none'; c.innerHTML = ''; c.removeAttribute('data-install-gate'); }
}

// ---- STEP: login ----
function stepLogin() {
  return new Promise((resolve) => {
    if (isLoggedIn()) return resolve(); // already authenticated (resume case)
    // WN-22: a new account cannot be created in a gated mobile browser; it is created in the installed app.
    if (requestedAuthMode === 'signup' && installRequired()) {
      currentStep = 'install';
      stepInstall({ onBack: () => resolve('back') });
      return;
    }

    const login = document.getElementById('app-login-container');
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'app-onb-back-top';
    back.textContent = COPY.onboarding.back;
    // WN-22: the login card's own "Create an account" link meets the same required install.
    const interceptSignup = (e) => {
      if (!e.target.closest('#app-auth-to-signup') || !installRequired()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      loginResolver = null;
      back.remove();
      login.removeEventListener('click', interceptSignup, true);
      login.style.display = 'none';
      currentStep = 'install';
      stepInstall({ onBack: () => resolve('back') });
    };
    login.addEventListener('click', interceptSignup, true);
    back.addEventListener('click', () => {
      loginResolver = null;
      login.removeEventListener('click', interceptSignup, true);
      back.remove();
      login.style.display = 'none';
      show();
      resolve('back');
    });
    login.prepend(back);


    // Hand off to the existing login container + handler in main.js. On success,
    // main.js onLoginSuccess() calls advanceAfterLogin() → resolves this promise.
    loginResolver = () => {
      back.remove();
      login.removeEventListener('click', interceptSignup, true);
      // Kick off background cache warm so the app feels instant at finish.
      warmCaches();
      resolve();
    };
    container().style.display = 'none';
    login.style.display = 'flex';
    // The login card keeps its mode between visits, so always select the one that was chosen.
    document.getElementById(requestedAuthMode === 'signup' ? 'app-auth-to-signup' : 'app-auth-to-login')?.click();
  });
}

/** Two identical fixed-size tracks, with the duplicate hidden from accessibility APIs. */
function gymLogoStripHtml(gyms) {
  if (!gyms.length) return '';
  const logos = gyms.map((g) => `<li class="app-onb-gym-logo">${gymLogoBanner(g.id, { settings: true })}</li>`).join('');
  return `<div class="app-onb-gym-logos" role="button" tabindex="0" aria-pressed="false" aria-label="${escapeHtml(COPY.onboarding.supportedGyms)}"><div class="app-onb-gym-logos-track"><ul class="app-onb-gym-logos-set" role="list">${logos}</ul><ul class="app-onb-gym-logos-set" aria-hidden="true">${logos}</ul></div></div>`;
}

// ---- STEP: gym linking (sequential multi-gym setup) ----
function stepGyms() {
  return new Promise(async (resolve) => {
    let allGyms = [];
    let myGyms = [];
    let addingAnother = false;
    let stableLogoStrip = null;

    const loadData = async () => {
      try {
        const [gymsRes, mineRes] = await Promise.all([
          api.getGyms(),
          api.getMyGyms(),
        ]);
        const rawGyms = gymsRes.gyms || gymsRes || [];
        allGyms = rawGyms.filter((g) => g.enabled !== false);
        setGymCatalogue(allGyms);
        myGyms = mineRes.gyms || mineRes || [];
      } catch (_) {
        allGyms = [];
        myGyms = [];
      }
    };

    await loadData();

    // If no enabled gyms exist in system, auto-advance
    if (allGyms.length === 0) return resolve();

    const render = () => {
      const linkedGymIds = new Set(myGyms.map((g) => g.gym_id || g.gymId || g.id));
      const unlinkedGyms = allGyms.filter((g) => !linkedGymIds.has(g.id));
      const hasLinked = myGyms.length > 0;

      const connectedListHtml = hasLinked
        ? `<div class="app-onb-connected-gyms onb-gyms-margin">
            <div class="onb-gyms-title">${COPY.onboarding.connectedGyms}</div>
            <div class="onb-gyms-stack">
              ${myGyms.map(g => {
                const targetId = g.gym_id || g.gymId || g.id;
                const matchedGym = allGyms.find(ag => ag.id === targetId);
                const gName = g.gym_name || g.name || matchedGym?.name || targetId;
                const gEmail = g.gym_email || g.gymEmail || '';
                return `
                <div class="onb-gym-card">
                  <div class="onb-gym-info">
                    <span class="onb-gym-check">✓</span>
                    <div>
                      <div class="onb-gym-name">${escapeHtml(gName)}</div>
                      ${gEmail ? `<div class="onb-gym-email">${escapeHtml(gEmail)}</div>` : ''}
                    </div>
                  </div>
                  <span class="app-pill app-pill--success">${COPY.gyms.connected}</span>
                </div>
              `;}).join('')}
            </div>
          </div>`
        : '';

      const submitLabel = (id) => {
        const g = unlinkedGyms.find(x => String(x.id) === String(id));
        const name = g && (g.shortName || g.name);
        if (name) return formatCopyText(COPY.onboarding.connectNamedGym, { gym: name });
        return hasLinked ? COPY.onboarding.connectAnotherGym : COPY.auth.connectGymButton;
      };
      let formHtml = '';
      if (unlinkedGyms.length > 0 && (!hasLinked || addingAnother)) {
        formHtml = `
          <div class="app-onb-link-form onb-form-container">
            <div class="onb-form-label">
              ${hasLinked ? COPY.onboarding.connectAnotherGym : COPY.onboarding.connectGymAccount}
            </div>
            <div>
              <label class="onb-select-label" for="app-onb-gym-select">${COPY.onboarding.selectGym}</label>
              <select id="app-onb-gym-select" class="app-select onb-gym-select">
                <option value="">Choose a gym or studio</option>
                ${unlinkedGyms.map(g => `<option value="${escapeHtml(g.id)}">${escapeHtml(g.name)}</option>`).join('')}
              </select>
            </div>
            <div class="app-onb-credentials" hidden>
            <div>
              <label class="onb-select-label" for="app-onb-gym-email">${COPY.onboarding.gymLoginEmail}</label>
              <input class="onb-email-input" type="email" id="app-onb-gym-email" placeholder="${COPY.onboarding.gymEmailPlaceholder}" autocomplete="section-gym username">
            </div>
            <div>
              <label class="onb-select-label" for="app-onb-gym-password">${COPY.onboarding.gymPassword}</label>
              <input class="onb-email-input" type="password" id="app-onb-gym-password" placeholder="${COPY.onboarding.gymPasswordPlaceholder}" autocomplete="section-gym current-password">
              ${gymLoginChoiceHtml('app-onb-gym-remember')}
            </div>
            <div id="app-onb-gym-error" class="app-login-error" style="display:none;margin-top:4px;"></div>
            <button type="button" id="app-onb-gym-submit" class="app-btn app-btn--primary app-btn--block onb-submit-button"><span>${escapeHtml(submitLabel(null))}</span></button>
            </div>
          </div>
        `;
      } else if (unlinkedGyms.length > 0 && hasLinked) {
        formHtml = `<button type="button" id="app-onb-add-another" class="app-btn app-btn--secondary app-btn--block onb-gym-select">${COPY.onboarding.connectAnotherLower}</button>`;
      } else {
        formHtml = `
          <div class="onb-success-banner">
            <strong class="onb-success-title">${COPY.onboarding.allGymsConnected}</strong><br>
            <span class="onb-success-subtitle">${COPY.onboarding.allSetToBook}</span>
          </div>
        `;
      }

      const continueBtnHtml = hasLinked
        ? `<button class="app-btn app-btn--primary app-btn--block app-onb-continue" type="button" ><span>${COPY.onboarding.continue}</span></button>`
        : `<button class="app-btn app-btn--ghost app-btn--block app-onb-skip-inline" type="button">${COPY.onboarding.setupLater}</button>`;

      const sheet = renderSheet({
        title: 'Your studios',
        message: COPY.onboarding.studiosConcierge,
        hero: ICON.link,
        body: `
          <p class="app-onb-lead onb-gyms-margin">${appCopy(COPY.onboarding.connectDescription)}</p>
          ${gymLogoStripHtml(allGyms)}
          ${connectedListHtml}
          ${formHtml}
        `,
        footer: continueBtnHtml,
        onBack: addingAnother && hasLinked ? () => { addingAnother = false; render(); } : () => resolve('welcome'),
      });

      const newStrip = sheet.querySelector('.app-onb-gym-logos');
      if (stableLogoStrip) newStrip.replaceWith(stableLogoStrip);
      else { stableLogoStrip = newStrip; startGymLogoDiscovery(stableLogoStrip); }
      setGymLogoDiscoveryVisible(stableLogoStrip, !hasLinked || addingAnother, { animate: false });
      const addAnotherBtn = sheet.querySelector('#app-onb-add-another');
      if (addAnotherBtn) addAnotherBtn.addEventListener('click', () => { addingAnother = true; render(); });


      const continueBtn = sheet.querySelector('.app-onb-continue');
      if (continueBtn) {
        continueBtn.addEventListener('click', () => pressAndAdvance(continueBtn, resolve));
      }
      const skipBtn = sheet.querySelector('.app-onb-skip-inline');
      if (skipBtn) {
        skipBtn.addEventListener('click', () => pressAndAdvance(skipBtn, resolve));
      }

      bindGymLoginChoice(sheet);
      const submitBtn = sheet.querySelector('#app-onb-gym-submit');
      const gymSel = sheet.querySelector('#app-onb-gym-select');
      if (gymSel && submitBtn) gymSel.addEventListener('change', () => {
        const fields = sheet.querySelector('.app-onb-credentials');
        fields.hidden = !gymSel.value;
        setGymLogoDiscoveryVisible(stableLogoStrip, !gymSel.value, {
          anchor: sheet.querySelector('.app-onb-link-form'), focusTarget: gymSel,
        });
        submitBtn.querySelector('span').textContent = submitLabel(gymSel.value);
        setContinuePending(continueBtn, !!gymSel.value, { label: COPY.onboarding.continue, pendingLabel: COPY.onboarding.continueWithoutConnecting });
        // "Set up later" already says it skips connecting, so it fades but keeps its label.
        setContinuePending(skipBtn, !!gymSel.value, { label: COPY.onboarding.setupLater, pendingLabel: COPY.onboarding.setupLater });
      });
      if (submitBtn) {
        // Spinner while the gym verifies the login, a check once it is linked, then the next view;
        // a missing field or a refused login shakes the button.
        submitBtn.addEventListener('click', () => runButton(submitBtn, async () => {
          const gymSelect = sheet.querySelector('#app-onb-gym-select');
          const emailInput = sheet.querySelector('#app-onb-gym-email');
          const passInput = sheet.querySelector('#app-onb-gym-password');
          const errorEl = sheet.querySelector('#app-onb-gym-error');

          const gymId = gymSelect?.value;
          const email = emailInput?.value?.trim();
          const password = passInput?.value;

          if (!gymId || !email || !password) {
          errorEl.textContent = COPY.onboarding.gymCredentialsRequired;
            errorEl.style.display = 'block';
            return failResult(COPY.onboarding.gymCredentialsRequired);
          }

          errorEl.style.display = 'none';
          submitBtn.querySelector('span').textContent = COPY.onboarding.connecting;

          try {
            await api.linkGym(gymId, email, password, sheet.querySelector('[data-remember-gym-login]').checked);
            emailInput.value = ''; passInput.value = '';
            showToast(COPY.notifications.gymConnectedToast, 'success');
            await loadData();
            addingAnother = false;
            return okResult();
          } catch (err) {
            errorEl.textContent = err.message || COPY.onboarding.connectionFailed;
            errorEl.style.display = 'block';
            submitBtn.querySelector('span').textContent = submitLabel(gymId);
            return failResult(err);
          }
        }, { rethrow: false }).then((r) => { if (r?.ok === true) render(); }));
      }
    };

    render();
  });
}

// ---- STEP: account name (H-2, T-1) ------------------------------------------
// This deliberately runs after, rather than inside, each connection attempt:
// a member may link several gyms and should see one suggestion only after we
// can compare all of the linked profile names. T-1 (PLAN-teams.md §5.8): first AND
// last name, both prefilled from the gym profiles and both editable on one screen.
function stepName() {
  return new Promise(async (resolve) => {
    let linkedGyms = [];
    let settings = {};
    try {
      const [mine, saved] = await Promise.all([api.getMyGyms({ refresh: true }), api.getSettings()]);
      linkedGyms = mine.gyms || mine || [];
      settings = saved || {};
    } catch (_) {
      // A transient read failure must not trap the member in onboarding.
      resolve();
      return;
    }

    if (hasSavedAccountName(settings)) { resolve(); return; }
    const suggestion = onboardingNameSuggestion(settings, linkedGyms);
    const prefillFirst = suggestion.firstName;
    const prefillLast = suggestion.lastName;
    const foundOn = suggestion.sources.length
      ? (suggestion.sources.length === 1 ? appCopy(COPY.onboarding.nameFoundOn, { gym: suggestion.sources[0] }) : appCopy(COPY.onboarding.nameFoundOnGyms)) : '';

    const sheet = renderSheet({
      eyebrow: COPY.onboarding.nameEyebrow,
      title: suggestion.sources.length ? formatCopyText(COPY.onboarding.namePersonalPrompt, { name: prefillFirst }) : appCopy(COPY.onboarding.namePrompt),
      message: 'A personal introduction.',
      hero: ICON.user,
      body: `<p class="app-onb-lead">${escapeHtml([foundOn, COPY.onboarding.nameIdentificationNote].filter(Boolean).join(' '))}</p>
          <label class="onb-select-label" for="app-onb-first-name">${escapeHtml(COPY.onboarding.nameInputLabel)}</label>
          <input class="onb-email-input" id="app-onb-first-name" autocomplete="given-name" maxlength="40" value="${escapeHtml(prefillFirst)}">
          <label class="onb-select-label app-onb-last-name-label" for="app-onb-last-name">${escapeHtml(COPY.onboarding.lastNameInputLabel)}</label>
          <input class="onb-email-input" id="app-onb-last-name" autocomplete="family-name" maxlength="40" value="${escapeHtml(prefillLast)}">
          <div class="app-login-error app-onb-name-error" style="display:none;margin-top:8px;"></div>`,
      footer: `<button class="app-btn app-btn--primary app-btn--block app-onb-name-save" type="button"><span>${COPY.onboarding.saveAndContinue}</span></button>`,
      onBack: () => resolve('back'),
    });
    const firstInput = sheet.querySelector('#app-onb-first-name');
    const lastInput = sheet.querySelector('#app-onb-last-name');
    const errorEl = sheet.querySelector('.app-onb-name-error');
    let saving = false;
    const saveBtn = sheet.querySelector('.app-onb-name-save');
    const saveNow = async () => {
      if (saving) return cancelResult();
      const firstName = cleanNameField(firstInput.value);
      const lastName = cleanNameField(lastInput.value);
      if (!firstName) {
        errorEl.textContent = COPY.onboarding.nameRequired;
        errorEl.style.display = 'block';
        firstInput.focus();
        return failResult(COPY.onboarding.nameRequired);
      }
      errorEl.style.display = 'none';
      try {
        saving = true;
        await api.updateSettings({ firstName, lastName });
        return okResult();
      } catch (err) {
        saving = false;
        errorEl.textContent = err.message || COPY.onboarding.connectionFailed;
        errorEl.style.display = 'block';
        return failResult(err);
      }
    };
    // Spinner while saving, a check once saved, then pending until the next step is on screen.
    const save = () => runButton(saveBtn, saveNow, { rethrow: false })
      .then((r) => { if (r?.ok === true) pressAndAdvance(saveBtn, resolve); });
    saveBtn.addEventListener('click', save);
    for (const input of [firstInput, lastInput]) {
      input.addEventListener('keydown', (event) => { if (event.key === 'Enter') save(); });
    }
  });
}

// ---- STEP: notifications ----
function stepNotifications() {
  return new Promise((resolve) => {
    if (!pushSupported() || Notification.permission === 'granted') return resolve();

    // iOS can only push when installed to the Home Screen.
    if (isIOS() && !isStandalone()) {
      const sheet = renderSheet({
        eyebrow: COPY.onboarding.notificationsEyebrow,
        title: COPY.onboarding.iosNotificationTitle,
        hero: ICON.push,
        body: `<p class="app-onb-lead">${appCopy(COPY.onboarding.iosNotificationHelp)}</p>`,
        footer: `<button class="app-btn app-btn--primary app-btn--block app-onb-continue" type="button"><span>${COPY.onboarding.continue}</span></button>`,
      });
      sheet.querySelector('.app-onb-continue').addEventListener('click', (e) => pressAndAdvance(e.currentTarget, resolve));
      return;
    }

    const sheet = renderSheet({
      eyebrow: COPY.onboarding.notificationsTitle,
      title: COPY.onboarding.enablePushTitle,
      hero: ICON.push,
      body: `<p class="app-onb-lead">${COPY.onboarding.notificationsDescription}</p>`,
      footer: `<button class="app-btn app-btn--primary app-btn--block app-onb-notif-enable" type="button"><span>${COPY.onboarding.enableNotifications}</span></button>
        <button class="app-btn app-btn--ghost app-btn--block app-onb-skip-inline" type="button">${COPY.onboarding.maybeLater}</button>`,
    });

    sheet.querySelector('.app-onb-skip-inline').addEventListener('click', (e) => pressAndAdvance(e.currentTarget, resolve));
    sheet.querySelector('.app-onb-notif-enable').addEventListener('click', (event) => {
      const btn = event.currentTarget;
      // Pending through the browser's permission prompt; a check only if push really is on.
      runButton(btn, async () => {
        btn.querySelector('span').textContent = COPY.notifications.enablingPush;
        try {
          await togglePushSubscription();
        } catch (_) {}
        // Denied or unsupported is not a failure here: restore quietly and move on.
        return typeof Notification !== 'undefined' && Notification.permission === 'granted' ? okResult() : cancelResult();
      }, { rethrow: false })
        .then(() => pressAndAdvance(btn, resolve));
    });
  });
}

// ---- STEP: calendar feed ----
// Unlike push, a subscribed calendar works in any browser context, so this step
// runs whether or not the PWA is installed — and always shows (so a replay still
// offers the subscribe links even when the feed is already enabled server-side).
// Phase 1: prompt to enable. Phase 2: offer Apple/Google + note Settings options.
async function stepCalendar() {
  return new Promise(async (resolve) => {
    const calendarStatus = await api.getCalendarStatus().catch(() => ({ enabled: false }));
    if (calendarStatus.enabled) return resolve(); // already enabled — skip

    const ios = isIOS();

    const showSubscribe = (links) => {
      // webcal:// is the scheme iOS/macOS register for calendar subscriptions; webcals:// is not
      // (Safari reports "invalid address").
      const webcalUrl = links?.webcal || '';
      const gcalUrl = links?.google || '';
      const icsUrl = links?.https || links?.ics || '';

      const sheet = renderSheet({
        eyebrow: COPY.onboarding.calendarEnabled,
        title: COPY.onboarding.subscribeCalendarTitle,
        hero: ICON.calendar,
        body: `
          <p class="app-onb-lead">${COPY.onboarding.addLiveFeed}</p>
          <div class="app-onb-cal-links">
            ${webcalUrl ? `<a href="${escapeHtml(webcalUrl)}" class="app-btn app-btn--primary app-btn--block onb-webcal-button"><span>${ios ? COPY.onboarding.appleCalendarButton : COPY.onboarding.webcalButton}</span></a>` : ''}
            ${gcalUrl && !ios ? `<a href="${escapeHtml(gcalUrl)}" target="_blank" rel="noopener noreferrer" class="app-btn app-btn--secondary app-btn--block onb-webcal-button"><span>${COPY.onboarding.googleCalendarButton}</span></a>` : ''}
            ${icsUrl ? `<button class="app-btn app-btn--sm app-btn--secondary app-onb-copy-ics onb-gym-select" type="button">${COPY.onboarding.copyFeedUrl}</button>` : ''}
          </div>`,
        footer: `<button class="app-btn app-btn--primary app-btn--block app-onb-continue" type="button"><span>${COPY.onboarding.done}</span></button>`,
      });

      const copyBtn = sheet.querySelector('.app-onb-copy-ics');
      if (copyBtn && icsUrl) {
        copyBtn.addEventListener('click', () => runButton(copyBtn, () => navigator.clipboard.writeText(icsUrl).then(() => okResult()), {
          rethrow: false, successMs: 500, successLabel: COPY.onboarding.copied,
        }).then((r) => {
          if (r?.ok !== true) return;
          copyBtn.textContent = COPY.onboarding.copied;
          setTimeout(() => { copyBtn.textContent = COPY.onboarding.copyFeedUrl; }, 2000);
        }));
      }

      sheet.querySelector('.app-onb-continue').addEventListener('click', (e) => pressAndAdvance(e.currentTarget, resolve));
    };

    const sheet = renderSheet({
      eyebrow: COPY.onboarding.calendarTitle,
      title: COPY.onboarding.calendarDescription,
      hero: ICON.calendar,
      body: `<p class="app-onb-lead">${COPY.onboarding.calendarEnableDescription.replace('{calendar}', ios ? 'Apple' : 'your')}</p>`,
      footer: `<button class="app-btn app-btn--primary app-btn--block app-onb-cal-enable" type="button"><span>${COPY.onboarding.enableCalendar}</span></button>
        <button class="app-btn app-btn--ghost app-btn--block app-onb-skip-inline" type="button">${COPY.onboarding.setupLater}</button>`,
    });

    const enableBtn = sheet.querySelector('.app-onb-cal-enable');
    // Spinner while the feed is created, a check, then the subscribe links; a failure shakes and moves on.
    enableBtn.addEventListener('click', () => {
      let res = null;
      runButton(enableBtn, async () => { res = await api.enableCalendar({}); return okResult(); }, { rethrow: false })
        .then(() => { if (res) showSubscribe(res.links || null); else resolve(); });
    });
    sheet.querySelector('.app-onb-skip-inline').addEventListener('click', (e) => pressAndAdvance(e.currentTarget, resolve));
  });
}

// ---- STEP: spot-map setup ----
async function stepSpotMaps() {
  let prefs = {};
  try { prefs = await api.getStudioPreferences(); } catch (_) { prefs = {}; }
  if (prefs && Object.keys(prefs).length > 0) return; // already has maps — skip

  return new Promise((resolve) => {
    const sheet = renderSheet({
      eyebrow: COPY.onboarding.spotMapEyebrow,
      title: COPY.onboarding.spotMapTitle,
      hero: ICON.quickbook,
      body: `<p class="app-onb-lead">${COPY.onboarding.spotMapDescription}</p>`,
      footer: `<button class="app-btn app-btn--primary app-btn--block app-onb-setup" type="button"><span>${COPY.onboarding.setUpNow}</span></button>
        <button class="app-btn app-btn--ghost app-btn--block app-onb-skip-inline" type="button">${COPY.onboarding.maybeLater}</button>`,
    });

    sheet.querySelector('.app-onb-skip-inline').addEventListener('click', (e) => pressAndAdvance(e.currentTarget, resolve));
    sheet.querySelector('.app-onb-setup').addEventListener('click', () => {
      openManageSpotMapsModal({ zIndex: 1000000, onDone: resolve });
    });
  });
}

function stepFeatures() {
  return new Promise(async (resolve) => {
  // T-1 (PLAN-teams.md §5.8): with at least one gym already set up for Auto-Upgrade, the
  // card shows a note instead of the "turn on for all" tickbox.
  let upgradeOn = [];
  let upgradeOnNames = '';
  try {
    const [mine, catalogue] = await Promise.all([api.getMyGyms(), api.getGyms()]);
    const links = mine.gyms || [];
    const ids = links.map((g) => g.gym_id || g.gymId || g.id).filter(Boolean);
    const perGym = await Promise.all(ids.map((gymId) => api.getSettings(gymId).catch(() => null)));
    upgradeOn = gymsWithAutoUpgradeOn(links, catalogue, Object.fromEntries(ids.map((id, i) => [id, perGym[i]])));
    upgradeOnNames = upgradeOn.map((gymId) => catalogue.find((g) => g.id === gymId)?.name
      || links.find((g) => (g.gym_id || g.gymId) === gymId)?.gym_name || gymId).join(', ');
  } catch (_) { /* unknown: keep the tickbox, the current behaviour */ }
  const c = show();
  c.innerHTML = `
    ${topBarHtml(backButtonHtml())}
    <div class="app-onb-sheet app-onb-features" role="dialog" aria-modal="true" aria-labelledby="app-onb-features-title">
      ${setupGuideHtml({ title: COPY.onboarding.makeItYours, message: appCopy(COPY.onboarding.optionalSetupDescription), id: 'app-onb-features-title' })}
      <div class="app-onb-feature-list">
        <section class="app-onb-feature-card" data-feature="notifications">
          <div class="app-onb-feature-heading"><span class="app-onb-icon">${ICON.push}</span><div><h3>${COPY.static.notifications} <span class="app-pill app-pill--success app-onb-recommended">${COPY.onboarding.recommended}</span></h3><p>Booking, upgrade and cancellation updates.</p></div></div>
          <div class="app-onb-feature-action"></div>
        </section>
        <section class="app-onb-feature-card" data-feature="calendar">
          <div class="app-onb-feature-heading"><span class="app-onb-icon">${ICON.calendarSync}</span><div><h3>${COPY.onboarding.calendarFeatureTitle}</h3><p>All your connected studios in one live calendar.</p></div></div>
          <div class="app-onb-feature-action"></div>
        </section>
        <section class="app-onb-feature-card" data-feature="spotmaps">
          <div class="app-onb-feature-heading"><span class="app-onb-icon">${ICON.quickbook}</span><div><h3>${COPY.onboarding.preferredSpotFeatureTitle}</h3><p>Choose favourite spots for booking and upgrades.</p></div></div>
          <div class="app-onb-feature-action"></div>
        </section>
      <section class="app-onb-feature-card" data-feature="autoupgrade">
        <div class="app-onb-feature-heading"><span class="app-onb-icon">${ICON.autoupgrade}</span><div><h3>${COPY.onboarding.autoUpgradeFeatureTitle}</h3><p>Watch for better spots at your studios.</p></div></div>
          <div class="app-onb-auto-upgrade-slot">${upgradeOn.length
    ? `<p class="app-onb-auto-upgrade-note" role="note"><span aria-hidden="true">${ICON.check}</span><span>${escapeHtml(formatCopyText(COPY.onboarding.autoUpgradeAlreadyOn, { gyms: upgradeOnNames }))}</span></p>`
    : `<label class="app-onb-auto-upgrade-option"><input type="checkbox" role="switch" id="app-onb-auto-upgrade-all" disabled aria-describedby="app-onb-upgrade-requirement"><span class="app-onb-switch" aria-hidden="true"></span><span>${COPY.onboarding.autoUpgradeAllGyms}</span></label>`}</div>
        <p id="app-onb-upgrade-requirement" class="app-onb-upgrade-requirement">${COPY.onboarding.preferredSpotsRequired}</p><div class="app-onb-feature-action"></div>
      </section>
      </div>
      <div class="app-onb-footer">
        <button class="app-btn app-btn--primary app-btn--block app-onb-finish" type="button">${appCopy(COPY.onboarding.continueToApp)}</button>
      </div>
    </div>`;

  const notificationCard = c.querySelector('[data-feature="notifications"]');
  const calendarCard = c.querySelector('[data-feature="calendar"]');
  const spotCard = c.querySelector('[data-feature="spotmaps"]');
  const cards = { notifications: notificationCard, calendar: calendarCard, spotmaps: spotCard };
  const completion = { notifications: false, calendar: false, spotmaps: false };

  const setCardStatus = (card, done) => {
    card.classList.toggle('is-complete', done);
    let status = card.querySelector('.app-onb-feature-status');
    if (!status) {
      status = document.createElement('button'); status.type = 'button'; status.className = 'app-onb-feature-status';
      card.appendChild(status);
      status.addEventListener('click', () => {
        if (!card.classList.contains('is-complete')) return;
        const open = card.classList.toggle('is-expanded'); status.setAttribute('aria-expanded', String(open));
      });
    }
    status.innerHTML = done ? ICON.check : '<span class="app-onb-status-ring"></span>';
    status.setAttribute('aria-label', `${card.querySelector('h3').textContent}: ${done ? 'Set up. Show options' : 'Not set up'}`);
    status.setAttribute('aria-expanded', String(!done || card.classList.contains('is-expanded')));
    status.disabled = !done;
  };
  const renderAction = (name, done, text, disabled = false) => {
    completion[name] = done;
    const target = cards[name].querySelector('.app-onb-feature-action');
    const buttonText = done ? (name === 'calendar' ? COPY.onboarding.calendarSettings : COPY.onboarding.reviewSetup) : text;
    if (name === 'notifications' && done) target.textContent = COPY.onboarding.notificationEnabledNote;
    else target.innerHTML = `<button class="app-btn app-btn--secondary app-btn--block" type="button" data-feature-action="${name}" ${disabled ? 'disabled' : ''}>${buttonText}</button>`;
    setCardStatus(cards[name], done);
  };

  let eligibilityRevision = 0;
  let eligibleIds = [];
  const loadEligibility = async () => {
    const revision = ++eligibilityRevision;
    if (upgradeBox && !upgradeBox.checked) upgradeBox.disabled = true;
    const [mine, catalogue] = await Promise.all([api.getMyGyms(), api.getGyms()]);
    const links = mine.gyms || [];
    const results = await Promise.allSettled(links.map(async (link) => {
      const id = link.gym_id || link.gymId || link.id;
      return [id, await api.getStudioPreferences(id)];
    }));
    if (revision !== eligibilityRevision || !c.isConnected) return null;
    const prefs = Object.fromEntries(results.filter((r) => r.status === 'fulfilled').map((r) => r.value));
    eligibleIds = gymsWithPreferredSlots(links, catalogue, prefs);
    if (upgradeBox) upgradeBox.disabled = upgradePending || (!upgradeBox.checked && !eligibleIds.length);
    const note = c.querySelector('#app-onb-upgrade-requirement');
    if (note) note.hidden = !!upgradeOn.length || !!eligibleIds.length;
    return { links, catalogue, eligibleIds: [...eligibleIds], revision };
  };
  const refreshStatus = async () => {
    const supported = pushSupported();
    let notificationsEnabled = false;
    if (supported && Notification.permission === 'granted') {
      try {
        const registration = await navigator.serviceWorker.getRegistration();
        notificationsEnabled = !!(await registration?.pushManager.getSubscription());
      } catch (_) {}
    }
    renderAction('notifications', notificationsEnabled, supported ? (Notification.permission === 'denied' ? COPY.onboarding.blockedBrowserSettings : COPY.onboarding.tapToEnable) : COPY.onboarding.pushUnavailable, !supported || Notification.permission === 'denied');
    const [calendar, prefs, linkedRes] = await Promise.all([
      api.getCalendarStatus().catch(() => ({ enabled: false })),
      api.getStudioPreferences().catch(() => ({})),
      api.getMyGyms().catch(() => ({ gyms: [] })),
    ]);
    renderAction('calendar', !!calendar.enabled, COPY.onboarding.calendarSetupButton);
    const hasSpotMap = Object.values(prefs || {}).some((p) => Array.isArray(p?.preferredSlots) && p.preferredSlots.length > 0);
    await loadEligibility().catch(() => { eligibleIds = []; if (upgradeBox && !upgradeBox.checked) upgradeBox.disabled = true; });
    const linkedGyms = linkedRes.gyms || linkedRes || [];
    renderAction('spotmaps', hasSpotMap, linkedGyms.length ? COPY.onboarding.spotMapSetupButton : COPY.onboarding.connectGymForSpotMaps, linkedGyms.length === 0);
    const complete = Object.values(completion).every(Boolean);
    // Success flourish: the seal's ring pulses once when everything becomes set up.
    c.querySelector('.app-onb-hero')?.classList.toggle('is-done', complete);
    c.querySelector('.app-onb-finish').textContent = appCopy(COPY.onboarding.continueToApp);
  };

  const upgradeCard = c.querySelector('[data-feature="autoupgrade"]');
  const upgradeBox = c.querySelector('#app-onb-auto-upgrade-all');
  setCardStatus(upgradeCard, upgradeOn.length > 0);
  let upgradePending = false;
  upgradeBox?.addEventListener('change', async () => {
    if (upgradePending || !upgradeBox.checked) return;
    upgradePending = true; upgradeBox.disabled = true;
    const feedback = upgradeCard.querySelector('.app-onb-feature-action');
    feedback.setAttribute('role', 'status'); feedback.textContent = COPY.onboarding.setupSaving;
    c.querySelector('.app-onb-finish').disabled = true;
    try {
      const eligibility = await loadEligibility();
      if (!eligibility || !eligibility.eligibleIds.length || eligibility.revision !== eligibilityRevision) throw new Error(COPY.onboarding.preferredSpotsRequired);
      const { links, catalogue, eligibleIds: selected } = eligibility;
      const result = await enableAutoUpgradeForGyms(links, catalogue, api.updateSettings.bind(api), selected);
      if (result.failedGymIds.length || !result.enabledGymIds.length) {
        const names = result.failedGymIds.map((id) => catalogue.find((g) => g.id === id)?.name || id).join(', ');
        throw new Error(names ? `Could not enable Auto-Upgrade for ${names}. Try again.` : 'Connect a supported gym first.');
      }
      feedback.textContent = formatCopyText(COPY.onboarding.autoUpgradeEnabledGyms, { gyms: result.enabledGymIds.map((id) => catalogue.find((g) => g.id === id)?.name || id).join(', ') });
      setCardStatus(upgradeCard, true);
    } catch (err) {
      upgradeBox.checked = false; upgradeBox.disabled = false;
      feedback.textContent = err.message || COPY.onboarding.autoUpgradeRetry;
      setCardStatus(upgradeCard, false);
    } finally { upgradePending = false; if (upgradeBox) upgradeBox.disabled = !upgradeBox.checked && !eligibleIds.length; c.querySelector('.app-onb-finish').disabled = false; }
  });

  const onPreferencesMutated = () => { eligibilityRevision++; loadEligibility().catch(() => { eligibleIds = []; if (upgradeBox && !upgradeBox.checked) upgradeBox.disabled = true; }); };
  window.addEventListener('app-studio-preferences-mutated', onPreferencesMutated);
  const finish = (value) => { window.removeEventListener('app-studio-preferences-mutated', onPreferencesMutated); resolve(value); };
  await refreshStatus();
  focusStepTitle();
  c.querySelector('.app-onb-back-top').addEventListener('click', () => { if (!upgradePending) finish('back'); });
  let leaving = false;
  c.querySelector('.app-onb-finish').addEventListener('click', (event) => {
    if (leaving || upgradePending) return;
    // Pressed and pending until the app has actually replaced setup (finish() awaits a server save).
    leaving = true; pressAndAdvance(event.currentTarget, () => finish(), { timeoutMs: 8000 });
  });

  notificationCard.addEventListener('click', async (event) => {
    const trigger = event.target.closest('[data-feature-action="notifications"]');
    if (trigger) {
      if (trigger.disabled) return;
      await runButton(trigger, async () => {
        trigger.textContent = COPY.notifications.enablingPush;
        try { await togglePushSubscription(); } catch (_) { /* denial and unsupported states stay optional */ }
        await refreshStatus();
      }, { success: false, rethrow: false });
    }
  });
  calendarCard.addEventListener('click', (event) => {
    if (!event.target.closest('[data-feature-action="calendar"]')) return;
    openCalendarSettingsModal({ context: 'onboarding', zIndex: 1000000, onChange: refreshStatus, onClose: refreshStatus });
  });
  spotCard.addEventListener('click', (event) => {
    if (!event.target.closest('[data-feature-action="spotmaps"]')) return;
    openManageSpotMapsModal({ zIndex: 1000000, onDone: refreshStatus });
  });
  });
}

const STEP_HANDLERS = {
  intro: stepIntro,
  install: stepInstall,
  login: stepLogin,
  gyms: stepGyms,
  name: stepName,
  features: stepFeatures,
};
