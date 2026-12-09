import { COPY } from '../copy.js';
import { escapeHtml } from './cards.js';
import { stickerFor, stickers } from './dibs-sticker-art.js';
import { featurePage, memberRequest, widgetLink } from './member-features.js';
import { attendeeAvatarHtml, switchHtml } from './teams-ui.js';

import { showToast } from '../main.js';

// The original filled smiling drop with a circled plus (droplet_react_v2.svg, drawn as a CSS mask in styles.css).
const pokeIcon = '<span class="dibs-poke-droplet" aria-hidden="true"></span>';
// The tick's path spans x 5-19, y 7-17, so it centres on the 24-unit box; drawn at 20px in the 48px disc.
const sentIcon = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 13 4 4L19 7"/></svg>';
export const POKE_CONFIRM_MS = 2000; // the green tick confirms a send this long, then the button hides until the next day
function reportPokeError(announcement, message) {
  announcement.textContent = message;
  return showToast(message, 'error');
}
const retryKeys = new Map();
const pathFor = (teamId) => teamId ? `teams/${encodeURIComponent(teamId)}/pokes` : 'teams/pokes/active';
const active = (rows) => rows.filter(row => row.sticker && Date.parse(row.expiresAt) > Date.now());

function stickerHtml(key, { row, teamNames, onTeam } = {}) {
  const { name, src, alt } = stickerFor(key);
  const content = `<img class="dibs-sticker-img" src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" width="80" height="80" decoding="async" draggable="false"><span class="dibs-sticker-name">${escapeHtml(name)}</span>`;
  if (!row) return `<button type="button" class="dibs-sticker" data-sticker-art="${escapeHtml(key)}" data-sticker="${escapeHtml(key)}">${content}</button>`;
  const sender = row.sender || { name: row.senderName, colourIndex: row.senderColourIndex };
  const teamName = teamNames?.get(row.teamId);
  const label = escapeHtml(`${name} from ${sender.name}${onTeam && teamName ? `, ${teamName}` : ''}`);
  const tag = onTeam ? 'button' : 'span';
  const action = onTeam ? `type="button" data-poke-team="${escapeHtml(row.teamId)}"` : 'role="img"';
  return `<${tag} class="dibs-sticker" data-sticker-art="${escapeHtml(key)}" aria-label="${label}" ${action} title="${escapeHtml(sender.name)}">
    ${content}<span class="dibs-sticker-sender">${attendeeAvatarHtml(sender)}</span></${tag}>`;
}

function wireInbox(host, onTeam) {
  if (!onTeam) return;
  host.onclick = event => {
    const button = event.target.closest('[data-poke-team]');
    if (button) onTeam(button.dataset.pokeTeam);
  };
}

function mountInbox(host, rows, teamNames, onTeam) {
  const activeRows = active(rows);
  const signature = JSON.stringify(activeRows.map(row => [row.id, row.sender, row.expiresAt, teamNames?.get(row.teamId)]));
  if (host.dataset.activeStickers === signature) return activeRows;
  host.dataset.activeStickers = signature;
  const render = row => stickerHtml(row.sticker, { row, teamNames, onTeam });
  host.innerHTML = activeRows.slice(0, 3).map(render).join('');
  wireInbox(host, onTeam);
  if (activeRows.length > 3) {
    const button = widgetLink(`+${activeRows.length - 3}`, () => {
      let timer;
      const page = featurePage('Team stickers', () => clearTimeout(timer));
      if (onTeam) wireInbox(page.body, teamId => page.closeThen(() => onTeam(teamId)));
      const paint = () => {
        const visible = active(rows);
        page.body.innerHTML = visible.length ? `<ul class="tm-list">${visible.map(row => `<li class="tm-li">
          ${render(row)}<span class="tm-grow tm-min0"><span class="tm-li-title">${escapeHtml(row.sender?.name || row.senderName)}</span>
          ${teamNames?.has(row.teamId) ? `<span class="tm-li-sub">${escapeHtml(teamNames.get(row.teamId))}</span>` : ''}</span></li>`).join('')}</ul>` : '<p class="tm-muted">No active stickers.</p>';
        if (visible.length) timer = setTimeout(paint, Math.max(20, Math.min(...visible.map(row => Date.parse(row.expiresAt))) - Date.now()));
      };
      paint();
    });
    button.setAttribute('aria-label', `Show all ${activeRows.length} stickers`);
    button.classList.add('dibs-sticker-overflow');
    host.append(button);
  }
  return activeRows;
}

export function mountTeamPokes(host, { teamId, paused = false, teamNames, actionHost, onTeam } = {}) {
  const listeners = new AbortController();
  host.classList.add('dibs-pokes');
  host.innerHTML = `<div class="dibs-poke-bar"><div class="dibs-sticker-tray" aria-label="Team stickers"></div>
    ${teamId && !paused ? `<button class="app-btn app-btn--secondary dibs-icon-button" type="button" aria-label="Send a poke" title="Send a poke" aria-expanded="false" data-poke disabled>${pokeIcon}</button>` : ''}</div>
    <div class="dibs-sticker-picker" inert><div class="dibs-sticker-grid" role="group" aria-label="Poke stickers"></div></div>
    <span class="u-visually-hidden" aria-live="polite" data-poke-announcement></span>`;
  const tray = host.querySelector('.dibs-sticker-tray');
  const picker = host.querySelector('.dibs-sticker-picker');
  const toggle = host.querySelector('[data-poke]');
  if (toggle && actionHost) actionHost.append(toggle);
  const grid = host.querySelector('.dibs-sticker-grid');
  const announcement = host.querySelector('[data-poke-announcement]');
  const path = pathFor(teamId);
  const keyScope = JSON.stringify([localStorage.getItem('appUserId'), teamId]);
  let rows = [];
  let usedUntil = 0;
  let confirmUntil = 0; // set only by a send in this session; a reload never shows the tick
  let timer;
  let sending = false;
  let revision = 0;
  let errorToast;
  const dismissError = () => {
    errorToast?.dismiss();
    errorToast = undefined;
  };
  const announce = message => {
    dismissError();
    errorToast = reportPokeError(announcement, message);
  };
  const closePicker = () => {
    if (picker.contains(document.activeElement)) toggle?.focus();
    picker.inert = true;
    toggle?.setAttribute('aria-expanded', 'false');
  };
  const paint = () => {
    clearTimeout(timer);
    if (!host.isConnected) { listeners.abort(); return; }
    if (toggle) {
      // Once per day: right after a send a green tick confirms it for POKE_CONFIRM_MS, then the button
      // is gone entirely, and the timer below brings it back at usedUntil.
      const used = usedUntil > Date.now() && !retryKeys.has(keyScope);
      const confirming = used && confirmUntil > Date.now();
      toggle.hidden = used && !confirming;
      toggle.disabled = used;
      toggle.classList.toggle('is-sent', confirming);
      toggle.setAttribute('aria-label', confirming ? COPY.memberFeatures.pokeSent : 'Send a poke');
      toggle.title = confirming ? COPY.memberFeatures.pokeSent : 'Send a poke';
      const icon = confirming ? sentIcon : pokeIcon;
      if (toggle.dataset.icon !== (confirming ? 'sent' : 'poke')) { toggle.innerHTML = icon; toggle.dataset.icon = confirming ? 'sent' : 'poke'; }
      if (used) closePicker();
    }
    const unexpired = mountInbox(tray, rows, teamNames, onTeam);
    const next = Math.min(...unexpired.map(row => Date.parse(row.expiresAt)), usedUntil > Date.now() ? usedUntil : Infinity, confirmUntil > Date.now() ? confirmUntil : Infinity);
    if (Number.isFinite(next)) timer = setTimeout(paint, Math.max(20, next - Date.now()));
    host.hidden = !toggle && !unexpired.length;
  };
  const load = async () => {
    const request = ++revision;
    try {
      const data = await memberRequest(path, { quiet: true });
      if (request !== revision || !host.isConnected) return;
      rows = data.pokes;
      usedUntil = data.used ? Date.parse(data.nextAvailableAt) : 0;
      paint();
    } catch (err) {
      if (request !== revision || !host.isConnected || !toggle) return;
      toggle.disabled = false;
      announce(err.message);
    }
  };
  if (toggle) {
    // 07 item 31: the one-a-day line is a first-use explainer, so it sits behind an info button, not in the picker.
    grid.innerHTML = `<div class="dibs-sticker-hint-row"><button type="button" class="dibs-sticker-info" aria-expanded="false" aria-controls="dibs-sticker-hint-${escapeHtml(String(teamId || 'all'))}" aria-label="${escapeHtml(COPY.memberFeatures.pokeInfo)}"></button><p class="dibs-sticker-hint" id="dibs-sticker-hint-${escapeHtml(String(teamId || 'all'))}" hidden>${escapeHtml(COPY.memberFeatures.pokeHint)}</p></div>`
      + Object.keys(stickers).map(key => stickerHtml(key)).join('');
    const infoBtn = grid.querySelector('.dibs-sticker-info');
    infoBtn.addEventListener('click', () => {
      const hint = grid.querySelector('.dibs-sticker-hint');
      hint.hidden = !hint.hidden;
      infoBtn.setAttribute('aria-expanded', String(!hint.hidden));
    });
    toggle.onclick = () => {
      if (!picker.inert) { closePicker(); return; }
      picker.inert = false;
      toggle.setAttribute('aria-expanded', 'true');
      const retry = retryKeys.get(keyScope);
      grid.querySelector(`[data-sticker="${retry?.sticker || 'good-luck'}"]`)?.focus();
    };
    picker.addEventListener('keydown', e => { if (e.key === 'Escape') closePicker(); });
    grid.onclick = async event => {
      const button = event.target.closest('[data-sticker]');
      if (!button || sending) return;
      const { sticker } = button.dataset;
      const pending = retryKeys.get(keyScope);
      if (pending && pending.sticker !== sticker) {
        announce(`Retry ${stickerFor(pending.sticker).name} to check whether your first poke was sent.`);
        return;
      }
      const operation = pending || { sticker, requestKey: crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('') };
      retryKeys.set(keyScope, operation);
      sending = true;
      dismissError();
      grid.setAttribute('aria-busy', 'true');
      announcement.textContent = COPY.memberFeatures.sendingPoke;
      try {
        ++revision;
        const result = await memberRequest(path, { method: 'POST', body: operation, quiet: true });
        retryKeys.delete(keyScope);
        if (!host.isConnected) return;
        rows = [result.poke, ...rows.filter(row => row.id !== result.poke.id)];
        usedUntil = Date.parse(result.nextAvailableAt) || 0;
        confirmUntil = Date.now() + POKE_CONFIRM_MS;
        closePicker();
        paint();
        announcement.textContent = COPY.memberFeatures.pokeSent;
        window.dispatchEvent(new Event('dibs-poke-sent'));
      } catch (error) {
        if (error.status >= 400 && error.status < 500) retryKeys.delete(keyScope);
        if (!host.isConnected) return;
        if (error.nextAvailableAt) {
          usedUntil = Date.parse(error.nextAvailableAt);
          closePicker();
          paint();
        }
        announcement.textContent = '';
        announce(retryKeys.has(keyScope) ? `Couldn’t confirm the poke. Tap ${stickerFor(sticker).name} to retry.` : error.message);
      } finally {
        sending = false;
        grid.removeAttribute('aria-busy');
      }
    };
  }
  const options = { signal: listeners.signal };
  const refresh = () => {
    if (!host.isConnected) { listeners.abort(); return; }
    if (document.visibilityState !== 'visible') return;
    paint();
    if (!sending) load();
  };
  document.addEventListener('visibilitychange', refresh, options);
  if (!teamId) window.addEventListener('dibs-poke-sent', refresh, options);
  window.addEventListener('app-logout-triggered', () => {
    ++revision;
    retryKeys.clear();
    dismissError();
    clearTimeout(timer);
    listeners.abort();
    toggle?.remove();
    host.replaceChildren();
  }, options);
  host.hidden = !toggle;
  load();
  return refresh;
}

export function mountPokeAlerts(host, teamId) {
  const base = `teams/${encodeURIComponent(teamId)}`;
  const load = async () => {
    try {
      const data = await memberRequest(`${base}/pokes`, { quiet: true });
      if (!host.isConnected) return;
      host.innerHTML = `<div class="tm-sw-row"><div class="tm-grow"><div class="tm-t">Poke push alerts</div>
        <div class="tm-d">Notify me when someone pokes this Team.</div></div>
        ${switchHtml('poke-alerts', data.alertsEnabled, 'Poke push alerts')}</div><span class="u-visually-hidden" aria-live="polite" data-poke-status></span>`;
      const input = host.querySelector('input');
      const status = host.querySelector('[data-poke-status]');
      input.onchange = async () => {
        input.disabled = true;
        status.textContent = '';
        try {
          const result = await memberRequest(`${base}/poke-alerts`, { method: 'PUT', body: { enabled: input.checked }, quiet: true });
          input.checked = result.enabled;
        } catch (error) {
          input.checked = !input.checked;
          reportPokeError(status, error.message);
        } finally { input.disabled = false; }
      };
    } catch (error) {
      if (host.isConnected) {
        const announcement = document.createElement('span');
        announcement.className = 'u-visually-hidden';
        announcement.setAttribute('role', 'status');
        host.replaceChildren(announcement, widgetLink('Retry poke settings', load));
        reportPokeError(announcement, error.message);
      }
    }
  };
  load();
}
