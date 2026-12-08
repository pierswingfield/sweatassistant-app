// T-1 Teams tab (PLAN-teams.md §5.2 list, §5.3 Team page shell, §5.6 create).
// Routes: /teams (list), /teams/<id> (Team page), /t/<token> (invite page, teams-join.js).
// T-2 brings the list's class summaries; T-3 the dashboard widgets (teams-dashboard.js).
// T-4 adds Team stats (renderTeamStats in teams-dashboard.js, models in teams-stats-model.js).

import { headerBarHtml, headerActionHtml } from './header-bar.js';
import { currentRoute } from '../router.js';
import { nav } from '../nav-controller.js';
import { teamsApi } from '../teams-api.js';
import { escapeHtml } from './cards.js';
import { showToast } from '../main.js';
import { teamCardModel, teamCardHtml } from './teams-card.js';
import { pitchHtml } from './teams-pitch.js';
import { getGymShortName } from '../gym-context.js';
import { asyncHandler, cancelResult } from './async-button.js';
import { emptyState } from './member-features.js';
import {
  orderTeams, canOfferPin, canTogglePin, pinsUsed,
  consumePendingInvite, TEAMS_HOME_PATH,
} from './teams-model.js';
import {
  T, fmt, avatarStackHtml, mascotHtml, teamAvatar, teamTitleHtml, memberCountLabel, ICONS,
  errorText, pauseWhen, shareInvite, whenOf, segmentsHtml,
} from './teams-ui.js';

let renderSeq = 0;
const membersCache = new Map(); // teamId -> members (for list avatar stacks); refreshed on every list render
// The invite token lives only in memory once read: the address bar is scrubbed to /teams so the
// secret does not linger in the URL, history entry or a copied link. Cleared on any navigation away.
let activeInvite = null;

/** Drop every piece of Teams state that belongs to the signed-in account (logout). */
export function resetTeamsState() {
  membersCache.clear();
  activeInvite = null;
  renderSeq++; // invalidate in-flight renders
}
if (typeof window !== 'undefined') window.addEventListener('app-logout-triggered', resetTeamsState);

function root() { return document.getElementById('app-teams-root'); }

/** Navigate within the Teams tab (the nav controller pushes a level or pops back; re-renders via switchTab). */
export function goTeams(route, { replace = false } = {}) {
  activeInvite = null;
  window.switchTab?.('teams', { teams: route, history: replace ? 'replace' : 'push' });
}

function storage() {
  try { return window.localStorage; } catch (_) { return null; }
}

export async function initTeams({ preserve = false } = {}) {
  const el = root();
  if (!el) return;
  const route = currentRoute().teams || { view: 'list' };
  if (preserve && route.view === 'team' && el.querySelector(`.tm-team-page[data-team-id="${CSS.escape(route.teamId)}"]`)) return;
  const seq = ++renderSeq;
  const stale = () => seq !== renderSeq;
  if (route.view === 'invite' || (route.view === 'list' && activeInvite)) {
    consumePendingInvite(storage()); // consumed: the member is signed in and on the page
    const token = route.view === 'invite' ? route.token : activeInvite;
    activeInvite = token;
    if (route.view === 'invite') {
      try { nav.replaceUrl(TEAMS_HOME_PATH); } catch (_) { /* keep the URL */ }
    }
    const { renderInvite } = await import('./teams-join.js');
    if (!stale()) await renderInvite(el, token, { stale });
    return;
  }
  if (route.view === 'team') {
    const returnMember = history.state?.teamReturnMember;
    const returnMemberRef = returnMember?.teamId === route.teamId ? returnMember.memberRef : null;
    if (returnMemberRef) nav.replaceUrl(null, { teamReturnMember: null });
    await renderTeamPage(el, route.teamId, { stale, returnMemberRef });
    return;
  }
  await renderList(el, { stale });
}

// ---- shared states ---------------------------------------------------------------------------

function loadingHtml() {
  return `<div class="tm-loading-skeleton"><p role="status" aria-live="polite">${escapeHtml(T.loadingTeams)}</p><div aria-hidden="true" class="tm-skeleton-head"><i></i><i></i></div>${[0, 1].map(() => '<div class="tm-card tm-skeleton-card" aria-hidden="true"><i class="tm-skeleton-avatar"></i><div><i></i><i></i><i></i></div></div>').join('')}<i class="tm-skeleton-footer" aria-hidden="true"></i></div>`;
}

// WN-13 (D5): nothing cached and the load failed. The mascot, one plain line and Retry; never a
// card, a banner, or the raw browser/provider message (iOS says "Load failed").
function errorState(el, retry) {
  el.setAttribute('aria-busy', 'false');
  emptyState(el, T.cantLoad, { label: T.retry, onClick: retry });
}

// With cached data on screen a failed refresh is a quiet line above it, not an error card.
function refreshNote(page) {
  if (!page || page.querySelector('.tm-refresh-note')) return;
  const note = document.createElement('p');
  note.className = 'tm-refresh-note tm-muted tm-xs';
  note.setAttribute('role', 'status');
  note.textContent = T.couldntRefresh;
  page.prepend(note);
}

const sameData = (a, b) => { try { return JSON.stringify(a) === JSON.stringify(b); } catch (_) { return false; } };

// ---- Teams list (§5.2) ------------------------------------------------------------------------

async function renderList(el, { stale }) {
  // Stale-while-revalidate (D4): paint the cached list at once, then replace it with the fresh one.
  let shown = null;
  if (!el.querySelector('.tm-list-page')) {
    const cached = await teamsApi.peekList();
    if (stale()) return;
    if (cached && Array.isArray(cached.teams)) { shown = cached.teams; paintList(el, shown); }
    else el.innerHTML = loadingHtml();
  }
  el.setAttribute('aria-busy', 'true');
  let teams;
  try {
    teams = (await teamsApi.list()).teams || [];
  } catch (err) {
    if (stale()) return;
    el.setAttribute('aria-busy', 'false');
    const page = el.querySelector('.tm-list-page');
    if (page) refreshNote(page); else errorState(el, () => initTeams());
    return;
  }
  if (stale()) return;
  el.setAttribute('aria-busy', 'false');
  if (shown && sameData(shown, teams)) return;
  paintList(el, teams);
}

function paintList(el, teams) {
  if (!teams.length) { renderEmpty(el); return; }

  const ordered = orderTeams(teams);
  const offerPin = canOfferPin(teams.length);
  const hasPinned = ordered.some((t) => t.pinned);
  const cardUi = { escapeHtml, mascotHtml, avatarStackHtml, segmentsHtml, copy: T, fmt };
  const card = (t) => {
    // T-2: the list payload carries today's summary and the active-today avatars.
    if (t.members) membersCache.set(t.id, t.members);
    const m = teamCardModel({ ...t, members: t.members || membersCache.get(t.id) || [] }, { when: whenOf, copy: T, gymName: getGymShortName, memberCountLabel });
    const pinControl = offerPin
      ? `<button type="button" class="tm-icon-btn tm-pin${t.pinned ? ' is-on' : ''}" data-pin="${escapeHtml(t.id)}" aria-pressed="${t.pinned ? 'true' : 'false'}" aria-label="${escapeHtml(t.pinned ? T.unpin : fmt(T.pinTeam, { name: t.name }))}" ${canTogglePin(t, teams) ? '' : 'disabled'}>${ICONS.pin}</button>`
      : '';
    const until = t.pausedUntil ? pauseWhen(t.pausedUntil) : null;
    const untilHtml = t.paused ? `<br><span class="tm-muted tm-xs">${escapeHtml(until ? fmt(T.hiddenUntil, { when: until }) : T.hiddenIndefinite)}</span>` : '';
    const hidden = t.paused ? `<div class="tm-hidden-banner">${ICONS.hidden}<span class="tm-grow"><b>${escapeHtml(T.hiddenFromTeam)}</b>${untilHtml}</span><button type="button" class="app-btn app-btn--secondary app-btn--sm" data-unhide="${escapeHtml(t.id)}">${escapeHtml(T.unhide)}</button></div>` : '';
    return teamCardHtml(m, cardUi, { extras: `${pinControl}${hidden}` });
  };
  const pinned = ordered.filter((t) => t.pinned);
  const rest = ordered.filter((t) => !t.pinned);
  el.innerHTML = `<div class="tm-list-page">
    <div class="tm-page-head">
      <h3 class="t-page-title tm-page-title">${escapeHtml(T.myTeamsTitle)}</h3>
      <button type="button" class="app-btn app-btn--primary" data-create>${escapeHtml(T.createTeam)}</button>
    </div>
    <div class="tm-teams-grid">
      ${hasPinned ? `<p class="tm-list-section">${escapeHtml(T.pinnedSection)}</p>${pinned.map(card).join('')}<p class="tm-list-section">${escapeHtml(T.allSection)}</p>` : ''}
      ${rest.map(card).join('')}
    </div>
    ${offerPin ? `<p class="tm-muted tm-xs tm-pin-help">${escapeHtml(fmt(T.pinHelpUsed, { used: pinsUsed(teams) }))}</p>` : ''}
  </div>`;

  el.querySelector('[data-create]').addEventListener('click', () => openCreateFlow());
  el.querySelectorAll('[data-open-team]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    goTeams({ view: 'team', teamId: a.getAttribute('data-open-team') });
  }));
  el.querySelectorAll('[data-pin]').forEach((b) => b.addEventListener('click', async () => {
    const team = teams.find((t) => t.id === b.getAttribute('data-pin'));
    if (!team) return;
    b.disabled = true;
    try {
      await teamsApi.setPinned(team.id, !team.pinned);
    } catch (err) {
      showToast(errorText(err), 'error');
    }
    initTeams();
  }));
  el.querySelectorAll('[data-unhide]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try { await teamsApi.updateMe(b.getAttribute('data-unhide'), { pause: null }); } catch (err) { showToast(errorText(err), 'error'); }
    initTeams();
  }));
}

function renderEmpty(el) {
  el.innerHTML = `<div class="tm-list-page tm-list-page-empty">
    ${pitchHtml(T, { escapeHtml, mascotHtml })}
  </div>`;
  el.querySelector('[data-create]').addEventListener('click', () => openCreateFlow());
}

// ---- Create (§5.6 step 1; T10 guided flow in teams-create.js) --------------------------------

export async function openCreateFlow() {
  const { openCreateTeamFlow } = await import('./teams-create.js');
  return openCreateTeamFlow({
    onCreated: () => { if (currentRoute().teams?.view === 'list') initTeams(); },
    onGoToTeam: (team) => goTeams({ view: 'team', teamId: team.id }),
  });
}

// ---- Team dashboard (§5.3; T-3 widgets in teams-dashboard.js) ----------------------------------

let dashTimer = null;
let dashListener = null;
function stopDashboardTimers() {
  if (dashTimer) { clearInterval(dashTimer); dashTimer = null; }
  if (dashListener) { window.removeEventListener('app-timetable-rendered', dashListener); dashListener = null; }
}

async function renderTeamPage(el, teamId, { stale, returnMemberRef }) {
  stopDashboardTimers();
  el.setAttribute('aria-busy', 'true');
  const onPage = el.querySelector(`.tm-team-page[data-team-id="${CSS.escape(teamId)}"]`);
  const dashLoad = import('./teams-dashboard.js');
  let shown = null;
  if (!onPage) {
    const cached = await teamsApi.peekToday(teamId);
    if (stale()) return;
    if (cached && cached.team) {
      try {
        const dash = await dashLoad;
        if (stale()) return;
        shown = cached;
        paintTeamPage(el, teamId, cached, dash, { stale, returnMemberRef });
      } catch (_) { shown = null; }
    }
    if (!shown) el.innerHTML = loadingHtml();
  }
  let data;
  let dash;
  try {
    // One projection call (GET /api/teams/:id/today): members, classes, today, mascot.
    [data, dash] = await Promise.all([teamsApi.today(teamId), dashLoad]);
  } catch (err) {
    if (stale()) return;
    el.setAttribute('aria-busy', 'false');
    if (err.status === 404) {
      el.innerHTML = `<section class="tm-card tm-error" role="alert"><p>${escapeHtml(T.teamGone)}</p><button type="button" class="app-btn app-btn--secondary">${escapeHtml(T.backToTeams)}</button></section>`;
      el.querySelector('button').addEventListener('click', () => goTeams({ view: 'list' }, { replace: true }));
      return;
    }
    const page = el.querySelector('.tm-team-page');
    if (page) refreshNote(page); else errorState(el, () => initTeams());
    return;
  }
  if (stale()) return;
  el.setAttribute('aria-busy', 'false');
  if (shown && sameData(shown, data)) return;
  paintTeamPage(el, teamId, data, dash, { stale, returnMemberRef: shown ? null : returnMemberRef });
}

function paintTeamPage(el, teamId, data, dash, { stale, returnMemberRef }) {
  stopDashboardTimers();
  data.members = data.members || [];
  data.classes = data.classes || [];
  data.recent = data.recent || [];
  const { team } = data;
  const isCaptain = data.myRole === 'captain';
  const pending = isCaptain ? Number(data.pendingRequestCount) || 0 : 0;
  const until = data.paused ? (pauseWhen(data.pausedUntil) ? fmt(T.hiddenUntil, { when: pauseWhen(data.pausedUntil) }) : T.hiddenIndefinite) : '';
  const now = Date.now();
  const hero = dash.heroLines(data, now);
  const mascotAlt = data.mascot
    ? fmt(T.mascotStateAlt, { state: T.mascotStates[data.mascot.state] || data.mascot.state, percent: Math.round((Number(data.mascot.ring) || 0) * 100) })
    : T.mascotAlt;
  const manageAria = pending ? `${T.manageAria}. ${fmt(T.requestsWaiting, { count: pending })}` : T.manageAria;

  el.innerHTML = `<div class="tm-team-page" data-team-id="${escapeHtml(team.id)}">
    ${headerBarHtml({
      sticky: true, className: 'tm-dash-top', // no title: the team name lives in the hero card below
      back: { label: T.back, aria: T.backAria, href: '/teams' },
      actionsHtml: `${isCaptain ? headerActionHtml({ iconHtml: ICONS.share, label: T.invite, aria: T.shareAria, attrs: 'data-share' }) : ''}${headerActionHtml({ iconHtml: ICONS.manage, label: T.manage, aria: manageAria, attrs: 'data-manage', badge: pending })}`,
    })}
    <div class="tm-dash">
      <div class="tm-dash-col">
        <section class="tm-card tm-hero">
          ${teamAvatar({ emoji: team.emoji, size: 'lg', dim: data.paused, alt: mascotAlt, mascot: data.mascot || null })}
          <div class="tm-grow tm-min0">
            <h1 class="tm-hero-title">${teamTitleHtml(team)}</h1>
            ${hero.state ? `<p class="tm-hero-state">${avatarStackHtml(hero.avatars, { max: 3 })}<span>${escapeHtml(hero.state)}</span></p>` : ''}
            ${hero.sub ? `<p class="tm-muted tm-sm tm-hero-sub">${escapeHtml(hero.sub)}</p>` : ''}
          </div>
          <div data-poke-action></div>
          <div data-w-pokes hidden></div>
        </section>
        ${data.paused ? `<div class="tm-hidden-banner">${ICONS.hidden}<span class="tm-grow"><b>${escapeHtml(T.hiddenFromTeam)}</b><br><span class="tm-muted tm-xs">${escapeHtml(until)}</span></span><button type="button" class="app-btn app-btn--secondary app-btn--sm" data-unhide>${escapeHtml(T.unhide)}</button></div>` : ''}
        <section class="tm-card tm-today-w" data-w-today hidden></section>
        <section class="tm-card tm-week-w" data-w-week></section>
        <section class="tm-card tm-together-w" data-w-together hidden></section>
      </div>
      <div class="tm-dash-col">
        <section class="tm-card tm-stats-w" data-w-stats aria-label="${escapeHtml(T.teamStats)}"></section>
        <section class="tm-card tm-members" data-members></section>
      </div>
    </div>
  </div>`;

  el.querySelector('[data-back]').addEventListener('click', (e) => { e.preventDefault(); stopDashboardTimers(); if (nav.canGoBack()) nav.back({ source: 'button' }); else goTeams({ view: 'list' }); requestAnimationFrame(() => root()?.animate?.([{ opacity: .3, transform: 'translateX(-10px)' }, { opacity: 1, transform: 'translateX(0)' }], { duration: 220, easing: 'ease-out' })); });
  el.querySelector('[data-share]')?.addEventListener('click', asyncHandler(() => shareInvite(team)));
  el.querySelector('[data-manage]').addEventListener('click', asyncHandler(async () => {
    const { openManage } = await import('./teams-manage.js');
    openManage(team.id, { onChange: () => initTeams() });
    return cancelResult(); // opened the Manage page; nothing completed on this button
  }));
  el.querySelector('[data-unhide]')?.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try { await teamsApi.updateMe(team.id, { pause: null }); } catch (err) { showToast(errorText(err), 'error'); }
    initTeams();
  });

  // Each widget is isolated: one throwing never blanks another.
  const guard = (section, fn) => {
    try { const r = fn(); if (r && typeof r.catch === 'function') r.catch((err) => failWidget(section, err)); } catch (err) { failWidget(section, err); }
  };
  const failWidget = (section, err) => {
    console.error('[Teams] widget failed:', err && err.message);
    section.hidden = false;
    section.innerHTML = `<p class="tm-muted tm-sm" role="alert">${escapeHtml(T.widgetError)}</p>`;
  };
  const todayEl = el.querySelector('[data-w-today]');
  const togetherEl = el.querySelector('[data-w-together]');
  guard(todayEl, () => dash.renderTodaysWorkouts(todayEl, data, now));
  const pokeEl = el.querySelector('[data-w-pokes]');
  import('./team-pokes.js').then(m => {
    if (!stale() && pokeEl.isConnected) m.mountTeamPokes(pokeEl, {
      teamId: team.id, paused: data.paused, actionHost: el.querySelector('[data-poke-action]'),
    });
  });
  guard(el.querySelector('[data-w-week]'), () => dash.renderThisWeek(el.querySelector('[data-w-week]'), data, now));
  guard(el.querySelector('[data-members]'), () => dash.renderMembers(el.querySelector('[data-members]'), data, now));
  const returningMember = returnMemberRef && data.members.find(member => member.memberRef === returnMemberRef);
  if (returningMember) dash.openMemberProfile(returningMember, data, now);
  // D13 Team goal: Captains set or edit it from the stats card (also from Manage).
  const onEditGoal = isCaptain ? async () => {
    const { openGoalPage } = await import('./teams-manage.js');
    openGoalPage(team, { onSaved: () => initTeams() });
  } : null;
  guard(el.querySelector('[data-w-stats]'), () => dash.renderTeamStats(el.querySelector('[data-w-stats]'), data, now, { onEditGoal }));

  // Keep "in class" rings honest on a page left open, and repaint the CTAs once the
  // timetable (the booking flow's own state) loads or changes after a booking.
  dashListener = () => {
    if (stale() || !togetherEl.isConnected) { stopDashboardTimers(); return; }
    guard(el.querySelector('[data-w-stats]'), () => dash.renderTeamStats(el.querySelector('[data-w-stats]'), data, Date.now(), { onEditGoal }));
  };
  window.addEventListener('app-timetable-rendered', dashListener);
  dashTimer = setInterval(() => {
    if (stale() || !todayEl.isConnected) { stopDashboardTimers(); return; }
    guard(todayEl, () => dash.renderTodaysWorkouts(todayEl, data, Date.now()));
  }, 60000);
}
