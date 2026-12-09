// T-1 Manage page (PLAN-teams.md §5.7): one modal-nav page, sections by role.
//   Everyone: My sharing (§3 sheet; the competition opt-in is unshown, D13), Pause,
//             Alerts (T-5b: this Team's pushes, §5.3 opt-in per Team, off by default),
//             Pin to top (only in more than 3 Teams), Leave.
//   Captains: Join requests, Members (Make/Remove Captain, Remove [+ block]), Team settings
//             (name, emoji, weekly Team goal, Reset link, Joining by link, Delete with typed name).
//   D13 (owner 2026-11-06): the Team goal (§8.1 option B) replaced the Friendly competition
//   switch here; leaderboards (option C) are not approved, so the reserved competition
//   columns stay in the schema and API, unused and unshown.
// Members see the sharing sections inline (mock 04); Captains reach them through rows that
// open a stacked page (mock 04b). Every change saves immediately and re-renders from the server.

import { teamsApi } from '../teams-api.js';
import { escapeHtml } from './cards.js';
import { showToast } from '../main.js';
import {
  canOfferPin, canTogglePin, pinsUsed, PAUSE_OPTIONS, pauseOptionFor, relativeTime, notificationsDisabledReason,
} from './teams-model.js';
import {
  T, fmt, avatarHtml, teamTitleText, ICONS, captainBadgeHtml, errorText, pauseWhen, joinedLabel,
  openTeamsPage, setFooter, confirmPage, renderSharingSheet, switchHtml, shareInvite, leaveBodyText, sharingSummaryText,
} from './teams-ui.js';
import { goTeams } from './teams.js';
import { openEditTeamPage } from './teams-edit.js';
import { devicePushReady } from './device-push.js';
import { validateWeeklyGoal, GOAL_MAX } from './teams-stats-model.js';
import { asyncHandler, okResult, failResult } from './async-button.js';

const PAUSE_LABEL = { '24h': 'pause24h', '7d': 'pause7d', indefinite: 'pauseIndefinite' };

function timeLabels() {
  return { now: T.timeNow, min: T.timeMin, hour: T.timeHour, yesterday: T.timeYesterday, days: T.timeDays };
}

/** Load everything the page needs for this viewer. Requests only for Captains. */
async function load(teamId) {
  const [detail, list, pushReady] = await Promise.all([teamsApi.get(teamId), teamsApi.list().catch(() => ({ teams: [] })), devicePushReady()]);
  const teams = list.teams || [];
  const mine = teams.find((t) => t.id === teamId) || { id: teamId, pinned: false };
  let requests = [];
  let invite = null;
  if (detail.myRole === 'captain') {
    [requests, invite] = await Promise.all([
      teamsApi.listRequests(teamId).then((r) => r.requests || []).catch(() => []),
      teamsApi.getInvite(teamId).catch(() => null),
    ]);
  }
  return { detail, teams, mine, requests, invite, pushReady };
}

function pauseStatus(detail) {
  if (!detail.paused) return '';
  const when = pauseWhen(detail.pausedUntil);
  return when ? fmt(T.hiddenUntilLong, { when }) : T.hiddenUntilUndone;
}

// ---- sections shared by both roles ---------------------------------------------------------

/** My sharing + Pause + Pin, rendered into `host`. `refresh()` reloads the whole Manage view. */
function renderMemberSections(host, ctx, refresh) {
  const { detail, teams, mine } = ctx;
  const team = detail.team;
  const name = teamTitleText(team);
  const offerPin = canOfferPin(teams.length);
  const pauseMode = detail.paused ? pauseOptionFor(detail.pausedUntil) : null;
  const notifyOff = notificationsDisabledReason({ hidden: !!detail.paused, pushReady: ctx.pushReady !== false });
  host.innerHTML = `
    <h2 class="tm-group-title">${escapeHtml(T.mySharing)}</h2>
    <div class="tm-sheet"></div>

    <h2 class="tm-group-title">${escapeHtml(T.pause)}</h2>
    <div class="tm-list">
      <div class="tm-sw-row tm-sw-wrap">
        <div class="tm-grow"><div class="tm-t">${escapeHtml(T.hideMe)}</div>${detail.paused ? `<div class="tm-d tm-warn">${escapeHtml(pauseStatus(detail))}</div>` : ''}</div>
        ${switchHtml('pause', detail.paused, T.hideMe, 'data-pause-switch')}
        ${detail.paused ? `<span class="tm-seg tm-seg-full" role="group" aria-label="${escapeHtml(T.pause)}">
          ${PAUSE_OPTIONS.map((p) => `<button type="button" data-pause="${p}" aria-pressed="${pauseMode === p}" class="${pauseMode === p ? 'is-on' : ''}">${escapeHtml(T[PAUSE_LABEL[p]])}</button>`).join('')}
        </span>` : ''}
      </div>
    </div>


    <h2 class="tm-group-title">${escapeHtml(T.alerts)}</h2>
    <div class="tm-list dibs-poke-preference" data-poke-preference></div>
    <div class="tm-list${notifyOff ? ' is-disabled' : ''}" data-notify-card>
      <div class="tm-sw-row"><div class="tm-grow"><div class="tm-t">${escapeHtml(T.alertsSwitch)}</div><div class="tm-d${notifyOff ? ' tm-warn' : ''}">${escapeHtml(notifyOff === 'hidden' ? T.alertsDisabledHidden : notifyOff === 'device' ? T.alertsDisabledDevice : (detail.myRole === 'captain' ? T.alertsDesc : T.alertsDescMember))}</div></div>
      ${switchHtml('alerts', !!detail.alertsEnabled, T.alertsSwitch, `data-alerts-switch ${notifyOff ? 'disabled' : ''}`)}</div>
    </div>

    ${offerPin ? `<h2 class="tm-group-title">${escapeHtml(T.pin)}</h2>
    <div class="tm-list">
      <div class="tm-sw-row"><div class="tm-grow"><div class="tm-t">${escapeHtml(fmt(T.pinTeam, { name }))}</div><div class="tm-d">${escapeHtml(fmt(T.pinHelpUsed, { used: pinsUsed(teams) }))}</div></div>
      ${switchHtml('pin', !!mine.pinned, fmt(T.pinTeam, { name }), `data-pin-switch ${canTogglePin(mine, teams) ? '' : 'disabled'}`)}</div>
    </div>
    <p class="tm-group-help tm-mt-s">${escapeHtml(T.pinHelpWhy)}</p>` : ''}`;

  const pokePreference = host.querySelector('[data-poke-preference]');
  import('./team-pokes.js').then(m => { if (pokePreference.isConnected) m.mountPokeAlerts(pokePreference, team.id); });

  renderSharingSheet(host.querySelector('.tm-sheet'), {
    share: detail.myShare,
    competitionTeamName: null, // D13: leaderboards (§8.1 option C) not approved; the opt-in stays unshown
    onChange: async (share) => {
      await teamsApi.updateMe(team.id, { share });
      showToast(T.shareSaved, 'success');
    },
  });

  const setPause = async (pause) => {
    try {
      await teamsApi.updateMe(team.id, { pause });
    } catch (err) {
      showToast(errorText(err), 'error');
    }
    refresh();
  };
  host.querySelector('[data-pause-switch]').addEventListener('change', (e) => setPause(e.target.checked ? 'indefinite' : null));
  host.querySelectorAll('[data-pause]').forEach((b) => b.addEventListener('click', () => setPause(b.getAttribute('data-pause'))));
  host.querySelector('[data-alerts-switch]').addEventListener('change', async (e) => {
    try {
      await teamsApi.updateMe(team.id, { alertsEnabled: e.target.checked });
      showToast(T.alertsSaved, 'success');
    } catch (err) {
      showToast(errorText(err), 'error');
    }
    refresh();
  });
  host.querySelector('[data-pin-switch]')?.addEventListener('change', async (e) => {
    try {
      await teamsApi.setPinned(team.id, e.target.checked);
    } catch (err) {
      showToast(errorText(err), 'error');
    }
    refresh();
  });
}

async function leaveFlow(ctx, page, onChange) {
  const { detail } = ctx;
  const name = teamTitleText(detail.team);
  const captains = (detail.members || []).filter((m) => m.isCaptain).length;
  const lastCaptain = detail.myRole === 'captain' && captains <= 1 && (detail.members || []).length > 1;
  const ok = await confirmPage({
    title: fmt(T.leaveConfirmTitle, { name }),
    body: leaveBodyText(name, detail.myShare) + (lastCaptain ? `\n\n${T.leaveLastCaptainNote}` : ''),
    confirmLabel: fmt(T.leaveTeam, { name }),
    danger: true,
  });
  if (!ok) return;
  try {
    await teamsApi.leave(detail.team.id);
    showToast(fmt(T.left, { name }), 'success');
    page.closeThen(() => { onChange?.('left'); goTeams({ view: 'list' }, { replace: true }); });
  } catch (err) {
    showToast(errorText(err, T.leaveFailed), 'error');
  }
}

// ---- Captain sections -----------------------------------------------------------------------

function renderRequests(host, ctx, refresh) {
  const { detail, requests } = ctx;
  const teamId = detail.team.id;
  const infoId = `tm-req-info-${teamId}`;
  host.innerHTML = `
    <h2 class="tm-group-title">${escapeHtml(T.joinRequests)}${requests.length ? ` <span class="tm-count">${requests.length}</span>` : ''}</h2>
    <div class="tm-list">
      ${requests.length ? requests.map((r) => `<div class="tm-mrow" data-request="${escapeHtml(r.id)}">
          ${avatarHtml(r, { size: 'lg' })}
          <div class="tm-grow tm-min0"><div class="tm-li-title tm-ellip">${escapeHtml(r.name)}</div><div class="tm-li-sub">${escapeHtml(fmt(T.requestedVia, { when: relativeTime(r.requestedAt, Date.now(), timeLabels()) }))}</div></div>
          <div class="tm-acts">
            <button type="button" class="app-btn app-btn--sm app-btn--primary" data-decide="approve">${escapeHtml(T.approve)}</button>
            <button type="button" class="app-btn app-btn--secondary app-btn--sm" data-decide="decline">${escapeHtml(T.decline)}</button>
            <button type="button" class="app-btn app-btn--sm app-btn--destructive" data-decide="block">${escapeHtml(T.declineBlock)}</button>
          </div></div>`).join('') : `<div class="tm-li"><span class="tm-muted">${escapeHtml(T.noRequests)}</span></div>`}
      <div class="tm-info-row">
        <button type="button" class="tm-info-btn" data-info-toggle aria-expanded="false" aria-controls="${infoId}">${ICONS.info}<span>${escapeHtml(T.requestsInfoLabel)}</span></button>
        <p class="tm-info-text" id="${infoId}" hidden>${escapeHtml(T.requestsHelp)}</p>
      </div>
    </div>`;
  const infoBtn = host.querySelector('[data-info-toggle]');
  infoBtn.addEventListener('click', () => {
    const open = infoBtn.getAttribute('aria-expanded') !== 'true';
    infoBtn.setAttribute('aria-expanded', String(open));
    infoBtn.nextElementSibling.hidden = !open;
  });
  host.querySelectorAll('[data-request]').forEach((row) => {
    const rid = row.getAttribute('data-request');
    const req = requests.find((r) => r.id === rid);
    row.querySelectorAll('[data-decide]').forEach((b) => b.addEventListener('click', async () => {
      const decision = b.getAttribute('data-decide');
      row.querySelectorAll('button').forEach((x) => { x.disabled = true; });
      try {
        await teamsApi.decideRequest(teamId, rid, decision);
        showToast(decision === 'approve' ? fmt(T.approved, { name: req?.name || '' }) : decision === 'block' ? T.blocked : T.declined, 'success');
      } catch (err) {
        showToast(errorText(err), 'error');
      }
      refresh();
    }));
  });
}

export function renderMembers(host, ctx, refresh, { full = false } = {}) {
  const { detail } = ctx;
  const teamId = detail.team.id;
  const members = detail.members || [];
  const captain = detail.myRole === 'captain';
  if (members.length > 5 && !full) {
    host.innerHTML = `<h2 class="tm-group-title">${escapeHtml(T.members)}</h2><div class="tm-list"><button type="button" class="tm-li tm-li-link" data-all-members><span class="tm-grow">View all ${members.length} members</span>${ICONS.chevron}</button></div>`;
    host.querySelector('[data-all-members]').onclick = () => openMembersPage(ctx, refresh);
    return;
  }
  const row = (m) => `<div class="tm-mrow" data-member="${escapeHtml(m.memberRef)}">
      ${avatarHtml(m, { size: 'lg' })}
      <div class="tm-grow tm-min0"><div class="tm-li-title"><span class="tm-ellip">${escapeHtml(m.isMe ? T.you : m.name)}</span>${m.isCaptain ? captainBadgeHtml() : ''}</div><div class="tm-li-sub">${escapeHtml(joinedLabel(m.joinedAt))}</div></div>
      ${captain ? `<div class="tm-acts">
        <button type="button" class="app-btn app-btn--secondary app-btn--sm" data-captain="${m.isCaptain ? 'off' : 'on'}">${escapeHtml(m.isCaptain ? T.removeCaptain : T.makeCaptain)}</button>
        ${m.isMe ? '' : `<button type="button" class="app-btn app-btn--sm app-btn--destructive" data-remove>${escapeHtml(T.removeFromTeam)}</button>`}
      </div>` : ''}</div>`;
  host.innerHTML = `
    <h2 class="tm-group-title">${escapeHtml(T.members)} <span class="tm-muted tm-sm tm-sans">${escapeHtml(fmt(T.membersCount, { count: members.length }))}</span></h2>
    <div class="tm-list">${members.map(row).join('')}${captain ? `<button type="button" class="tm-li tm-li-link tm-invite-row" data-invite-members>${ICONS.share}<span class="tm-grow">${escapeHtml(T.inviteMembers)}</span></button>` : ''}</div>`;
  host.querySelector('[data-invite-members]')?.addEventListener('click', asyncHandler(() => shareInvite(detail.team)));
  host.querySelectorAll('[data-member]').forEach((el) => {
    const m = members.find((x) => x.memberRef === el.getAttribute('data-member'));
    el.querySelector('[data-captain]')?.addEventListener('click', async (e) => {
      const on = e.currentTarget.getAttribute('data-captain') === 'on';
      e.currentTarget.disabled = true;
      try {
        await teamsApi.setCaptain(teamId, m.memberRef, on);
        showToast(fmt(on ? T.madeCaptain : T.unmadeCaptain, { name: m.isMe ? T.you : m.name }), 'success');
      } catch (err) {
        showToast(errorText(err), 'error');
      }
      refresh();
    });
    el.querySelector('[data-remove]')?.addEventListener('click', async () => {
      const res = await confirmPage({
        title: fmt(T.removeConfirmTitle, { name: m.name }),
        body: fmt(T.removeConfirmBody, { name: m.name }),
        confirmLabel: T.removeAction,
        danger: true,
        checkbox: T.blockToo,
      });
      if (!res.ok) return;
      try {
        await teamsApi.removeMember(teamId, m.memberRef, res.checked);
        showToast(fmt(T.removed, { name: m.name }), 'success');
      } catch (err) {
        showToast(errorText(err), 'error');
      }
      refresh();
    });
  });
}

function openMembersPage(ctx, refreshManage) {
  const page = openTeamsPage({ id: 'teams-all-members', title: T.members, onClose: () => refreshManage() });
  const refresh = async () => {
    try {
      const fresh = await load(ctx.detail.team.id);
      if (page.isClosed()) return;
      const scroll = page.body.scrollTop;
      renderMembers(page.body, fresh, refresh, { full: true });
      page.body.scrollTop = scroll;
    } catch (err) { showToast(errorText(err), 'error'); }
  };
  renderMembers(page.body, ctx, refresh, { full: true });
}

function renderTeamSettings(host, ctx, refresh, onChange, managePage) {
  const { detail, invite } = ctx;
  const team = detail.team;
  const inviteEnabled = invite ? !!invite.enabled : !!team.inviteEnabled;
  host.innerHTML = `
    <h2 class="tm-group-title">${escapeHtml(T.teamSettings)}</h2>
    <div class="tm-list">
      <button type="button" class="tm-li tm-li-link" data-edit="name"><span class="tm-grow tm-min0"><span class="tm-li-sub">${escapeHtml(T.nameEmojiRow)}</span><span class="tm-li-title tm-ellip">${escapeHtml(team.emoji ? `${team.emoji} ${team.name}` : team.name)}</span></span>${ICONS.chevron}</button>
      <button type="button" class="tm-li tm-li-link" data-edit="goal"><span class="tm-grow"><span class="tm-li-sub">${escapeHtml(T.goalRow)}</span><span class="tm-li-title">${escapeHtml(team.weeklyGoal ? fmt(T.goalRowValue, { n: team.weeklyGoal }) : T.goalRowNone)}</span></span>${ICONS.chevron}</button>
      <button type="button" class="tm-li tm-li-link" data-reset><span class="tm-grow"><span class="tm-li-title">${escapeHtml(T.resetLink)}</span></span>${ICONS.chevron}</button>
      <div class="tm-sw-row"><div class="tm-grow"><div class="tm-t">${escapeHtml(T.joiningByLink)}</div></div>${switchHtml('inviteEnabled', inviteEnabled, T.joiningByLink, 'data-joining')}</div>
    </div>`;

  host.querySelector('[data-edit="name"]').addEventListener('click', () => openEditTeamPage(team, { onSaved: () => { refresh(); onChange?.(); } }));
  host.querySelector('[data-edit="goal"]').addEventListener('click', () => openGoalPage(team, { onSaved: () => { refresh(); onChange?.(); } }));
  host.querySelector('[data-joining]').addEventListener('change', async (e) => {
    try { await teamsApi.setInviteEnabled(team.id, e.target.checked); } catch (err) { showToast(errorText(err), 'error'); }
    refresh();
  });
  host.querySelector('[data-reset]').addEventListener('click', async () => {
    const ok = await confirmPage({ title: T.resetConfirmTitle, body: T.resetConfirmBody, confirmLabel: T.resetAction });
    if (!ok) return;
    try {
      const { inviteToken } = await teamsApi.rotateInvite(team.id);
      showToast(T.linkReset, 'success');
      refresh();
      if (inviteEnabled) shareInvite(team, { url: inviteToken });
    } catch (err) {
      showToast(errorText(err), 'error');
    }
  });
  void managePage;
}

/**
 * D13 Team goal page (Captains): a whole number of classes a week for the whole Team, or
 * Remove goal. A modal-nav page (full screen on mobile) like every Teams page.
 */
export function openGoalPage(team, { onSaved = null } = {}) {
  const page = openTeamsPage({ id: 'teams-goal', title: T.goalTitle });
  page.body.innerHTML = `<label class="tm-field"><span class="tm-field-label"></span>
      <input type="text" inputmode="numeric" pattern="[0-9]*" class="tm-input tm-input-goal" autocomplete="off" maxlength="3">
      <span class="tm-field-help"></span></label><p class="tm-field-error" role="alert" hidden></p>`;
  page.body.querySelector('.tm-field-label').textContent = T.goalLabel;
  page.body.querySelector('.tm-field-help').textContent = fmt(T.goalHelp, { max: GOAL_MAX });
  const input = page.body.querySelector('input');
  const errEl = page.body.querySelector('.tm-field-error');
  input.value = team.weeklyGoal ? String(team.weeklyGoal) : '';
  const fail = (msg, btn) => { if (btn) btn.disabled = false; errEl.textContent = msg; errEl.hidden = false; return failResult(msg); };
  const save = async (btn, weeklyGoal) => {
    if (btn) btn.disabled = true;
    try {
      await teamsApi.update(team.id, { weeklyGoal });
      showToast(weeklyGoal == null ? T.goalCleared : T.saved, 'success');
      page.close();
      onSaved?.();
      return okResult();
    } catch (err) { return fail(errorText(err), btn); }
  };
  const submit = (btn) => {
    const v = validateWeeklyGoal(input.value);
    if (!v.ok) return fail(v.error === 'range' ? fmt(T.goalRange, { max: GOAL_MAX }) : v.error === 'whole' ? T.goalWhole : T.goalRequired, null);
    return save(btn, v.value);
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(null); } });
  const buttons = [];
  if (team.weeklyGoal) buttons.push({ label: T.goalClear, kind: 'ghost', onClick: (btn) => save(btn, null) });
  buttons.push({ label: T.save, kind: 'primary', onClick: submit });
  setFooter(page, buttons);
  setTimeout(() => input.focus({ preventScroll: true }), 60);
  return page;
}

async function deleteFlow(ctx, page, onChange) {
  const team = ctx.detail.team;
  const ok = await confirmPage({
    title: fmt(T.deleteTitle, { name: team.name }),
    body: T.deleteBody,
    confirmLabel: T.deleteAction,
    danger: true,
    typeToConfirm: team.name,
    typeLabel: T.deleteTypeLabel,
  });
  if (!ok) return;
  try {
    await teamsApi.remove(team.id);
    showToast(fmt(T.deleted, { name: team.name }), 'success');
    page.closeThen(() => { onChange?.('deleted'); goTeams({ view: 'list' }, { replace: true }); });
  } catch (err) {
    showToast(errorText(err), 'error');
  }
}

// ---- the page ---------------------------------------------------------------------------------

export function openManage(teamId, { onChange = null } = {}) {
  const page = openTeamsPage({ id: 'teams-manage', title: '', wide: true, onClose: () => onChange?.('closed') });
  page.body.innerHTML = `<div class="tm-loading" role="status"><span class="tm-spinner" aria-hidden="true"></span></div>`;
  setFooter(page, [{ label: T.done, kind: 'primary', onClick: () => page.close() }]);
  let seq = 0;

  const refresh = async () => {
    const mySeq = ++seq;
    let ctx;
    try {
      ctx = await load(teamId);
    } catch (err) {
      if (mySeq !== seq || page.isClosed()) return;
      if (err.status === 404) { showToast(T.notFound, 'warning'); page.closeThen(() => goTeams({ view: 'list' }, { replace: true })); return; }
      page.body.innerHTML = `<p class="tm-muted" role="alert">${escapeHtml(errorText(err, T.loadFailed))}</p>`;
      return;
    }
    if (mySeq !== seq || page.isClosed()) return;
    const { detail } = ctx;
    const name = teamTitleText(detail.team);
    page.setTitle(name);
    const scroll = page.body.scrollTop;
    const captain = detail.myRole === 'captain';
    setFooter(page, [{ label: captain ? T.done : T.save, kind: 'primary', onClick: () => page.close() }]);
    if (!captain) {
      page.body.innerHTML = `<div data-sec="me"></div><div data-sec="members"></div>
        <h2 class="tm-group-title">${escapeHtml(T.leave)}</h2>
        <section class="tm-card tm-card-flat"><p class="tm-sm">${escapeHtml(fmt(T.leaveBody, { name }))}</p>
          <button type="button" class="app-btn app-btn--destructive app-btn--block tm-mt" data-leave>${escapeHtml(fmt(T.leaveTeam, { name }))}</button></section>`;
      renderMemberSections(page.body.querySelector('[data-sec="me"]'), ctx, refresh);
      renderMembers(page.body.querySelector('[data-sec="members"]'), ctx, refresh);
    } else {
      page.body.innerHTML = `<div data-sec="requests"></div>
        <h2 class="tm-group-title">${escapeHtml(T.mySharing)}</h2>
        <div class="tm-list">
          <button type="button" class="tm-li tm-li-link" data-my-sharing><span class="tm-grow tm-min0"><span class="tm-li-title">${escapeHtml(T.sharingManage)}</span><span class="tm-li-sub">${escapeHtml(sharingSummaryText(detail.myShare))}</span>${detail.paused ? `<span class="tm-li-sub tm-warn">${escapeHtml(pauseStatus(detail))}</span>` : ''}</span>${ICONS.chevron}</button>
        </div>
        <div data-sec="members"></div><div data-sec="settings"></div>
        <h2 class="tm-group-title">${escapeHtml(T.leaveOrDelete)}</h2>
        <section class="tm-card tm-card-flat">
          <button type="button" class="app-btn app-btn--destructive app-btn--block" data-leave>${escapeHtml(fmt(T.leaveTeam, { name }))}</button>
          <button type="button" class="app-btn app-btn--destructive app-btn--block tm-mt-s" data-delete>${escapeHtml(T.deleteTeam)}</button>
        </section>`;
      renderRequests(page.body.querySelector('[data-sec="requests"]'), ctx, refresh);
      renderMembers(page.body.querySelector('[data-sec="members"]'), ctx, refresh);
      renderTeamSettings(page.body.querySelector('[data-sec="settings"]'), ctx, refresh, () => onChange?.('updated'), page);
      page.body.querySelectorAll('[data-my-sharing]').forEach((b) => b.addEventListener('click', () => openMySharingPage(ctx, refresh)));
      page.body.querySelector('[data-delete]').addEventListener('click', () => deleteFlow(ctx, page, onChange));
    }
    page.body.querySelector('[data-leave]').addEventListener('click', () => leaveFlow(ctx, page, onChange));
    page.body.scrollTop = scroll;
  };
  refresh();
  return page;
}

/** Captains: My sharing / Hide / Notifications / Pin on a stacked page, reached from ONE row (T12). */
function openMySharingPage(ctx, refreshManage) {
  const page = openTeamsPage({ id: 'teams-my-sharing', title: T.mySharing, onClose: () => refreshManage() });
  setFooter(page, [{ label: T.save, kind: 'primary', onClick: () => page.close() }]);
  const host = document.createElement('div');
  page.body.appendChild(host);
  const refresh = async () => {
    try {
      const fresh = await load(ctx.detail.team.id);
      if (!page.isClosed()) renderMemberSections(host, fresh, refresh);
    } catch (err) {
      showToast(errorText(err), 'error');
    }
  };
  renderMemberSections(host, ctx, refresh);
}
