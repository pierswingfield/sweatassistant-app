import { escapeHtml } from './cards.js';
import { stickers } from './dibs-sticker-art.js';
import { featurePage, memberRequest, statusMessage, widgetLink } from './member-features.js';
import { switchHtml } from './teams-ui.js';

const pokeIcon = '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M12 2v5m7-2-3 4M5 5l3 4m1 4 3-3v7l2-2c1-1 2-1 3 0l1 2v3H9l-3-4c-1-2 1-4 3-3Z"/></svg>';
const sentIcon = '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>';
const retryKeys = new Map();
const pathFor = (teamId) => teamId ? `teams/${encodeURIComponent(teamId)}/pokes` : 'teams/pokes/active';
const active = (rows) => rows.filter(row => stickers[row.sticker] && Date.parse(row.expiresAt) > Date.now());

function stickerHtml(key, sender) {
  const { name, art } = stickers[key];
  const content = `<svg aria-hidden="true" viewBox="0 0 64 64">${art}</svg><span>${escapeHtml(name)}</span>`;
  if (!sender) return `<button type="button" class="dibs-sticker" data-sticker-art="${key}" data-sticker="${key}">${content}</button>`;
  const initials = sender.trim().split(/\s+/).slice(0,2).map(part => part[0]).join('').toUpperCase();
  return `<span class="dibs-sticker" data-sticker-art="${key}" aria-label="${escapeHtml(`${name} from ${sender}`)}" role="img" title="${escapeHtml(sender)}">
    ${content}<span aria-hidden="true" class="tm-av tm-av-sm tm-av-c0 dibs-sticker-sender">${escapeHtml(initials)}</span></span>`;
}

function mountInbox(host, rows, teamNames) {
  const activeRows = active(rows);
  host.innerHTML = activeRows.slice(0, 3).map(row => stickerHtml(row.sticker, row.senderName)).join('');
  if (activeRows.length > 3) {
    const button = widgetLink(`+${activeRows.length - 3}`, () => {
      let timer;
      const page = featurePage('Team stickers', () => clearTimeout(timer));
      const paint = () => {
        const visible = active(activeRows);
        page.body.innerHTML = visible.length ? `<ul class="tm-list">${visible.map(row => `<li class="tm-li">
          ${stickerHtml(row.sticker, row.senderName)}<span class="tm-grow tm-min0"><span class="tm-li-title">${escapeHtml(row.senderName)}</span>
          ${teamNames?.has(row.teamId) ? `<span class="tm-li-sub">${escapeHtml(teamNames.get(row.teamId))}</span>` : ''}</span></li>`).join('')}</ul>` : '<p class="tm-muted">No active stickers.</p>';
        if (visible.length) timer = setTimeout(paint, Math.max(20, Math.min(...visible.map(row => Date.parse(row.expiresAt))) - Date.now()));
      };
      paint();
    });
    button.setAttribute('aria-label', `Show all ${activeRows.length} stickers`);
    host.append(button);
  }
  return activeRows;
}

export function mountTeamPokes(host, { teamId, paused = false, teamNames, actionHost } = {}) {
  const listeners = new AbortController();
  host.classList.add('dibs-pokes');
  host.innerHTML = `<div class="dibs-poke-bar"><div class="dibs-sticker-tray" aria-label="Team stickers"></div>
    ${teamId && !paused ? `<button class="tm-btn dibs-icon-button" type="button" aria-label="Send a poke" title="Send a poke" aria-expanded="false" data-poke disabled>${pokeIcon}</button>` : ''}</div>
    <div class="dibs-sticker-picker" inert><div class="dibs-sticker-grid" role="group" aria-label="Poke stickers"></div></div>
    <div class="dibs-poke-status" role="status" aria-live="polite"></div>`;
  const tray = host.querySelector('.dibs-sticker-tray');
  const picker = host.querySelector('.dibs-sticker-picker');
  const toggle = host.querySelector('[data-poke]');
  if (toggle && actionHost) actionHost.append(toggle);
  const grid = host.querySelector('.dibs-sticker-grid');
  const status = host.querySelector('.dibs-poke-status');
  const path = pathFor(teamId);
  const keyScope = JSON.stringify([localStorage.getItem('appUserId'), teamId]);
  let rows = [];
  let usedUntil = 0;
  let timer;
  let sending = false;
  let revision = 0;
  const announce = message => { status.textContent = message; };
  const closePicker = () => {
    if (picker.contains(document.activeElement)) toggle?.focus();
    picker.inert = true;
    toggle?.setAttribute('aria-expanded', 'false');
  };
  const paint = () => {
    clearTimeout(timer);
    if (!host.isConnected) { listeners.abort(); return; }
    if (toggle) {
      const used = usedUntil > Date.now() && !retryKeys.has(keyScope);
      toggle.disabled = used;
      toggle.setAttribute('aria-label', used ? 'Daily poke used' : 'Send a poke');
      toggle.title = used ? 'Daily poke used' : 'Send a poke';
      toggle.innerHTML = used ? sentIcon : pokeIcon;
      if (used) closePicker();
    }
    const unexpired = mountInbox(tray, rows, teamNames);
    const next = Math.min(...unexpired.map(row => Date.parse(row.expiresAt)), usedUntil > Date.now() ? usedUntil : Infinity);
    if (Number.isFinite(next)) timer = setTimeout(paint, Math.max(20, next - Date.now()));
    host.hidden = !toggle && !unexpired.length;
  };
  const load = async () => {
    const request = ++revision;
    try {
      const data = await memberRequest(path);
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
    grid.innerHTML = Object.keys(stickers).map(key => stickerHtml(key)).join('');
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
        announce(`Retry ${stickers[pending.sticker].name} to check whether your first poke was sent.`);
        return;
      }
      const operation = pending || { sticker, requestKey: crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('') };
      retryKeys.set(keyScope, operation);
      sending = true;
      grid.setAttribute('aria-busy', 'true');
      announce('Sending poke…');
      try {
        ++revision;
        const result = await memberRequest(path, { method: 'POST', body: operation, quiet: true });
        retryKeys.delete(keyScope);
        if (!host.isConnected) return;
        rows = [result.poke, ...rows.filter(row => row.id !== result.poke.id)];
        usedUntil = Date.parse(result.nextAvailableAt) || 0;
        closePicker();
        paint();
        announce('Poke sent.');
        window.dispatchEvent(new Event('dibs-poke-sent'));
      } catch (error) {
        if (error.status >= 400 && error.status < 500) retryKeys.delete(keyScope);
        if (!host.isConnected) return;
        if (error.nextAvailableAt) {
          usedUntil = Date.parse(error.nextAvailableAt);
          closePicker();
          paint();
        }
        announce(retryKeys.has(keyScope) ? `Couldn’t confirm the poke. Tap ${stickers[sticker].name} to retry.` : error.message);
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
      const data = await memberRequest(`${base}/pokes`);
      if (!host.isConnected) return;
      host.innerHTML = `<div class="tm-sw-row"><div class="tm-grow"><div class="tm-t">Poke push alerts</div>
        <div class="tm-d">Notify me when someone pokes this Team.</div></div>
        ${switchHtml('poke-alerts', data.alertsEnabled, 'Poke push alerts')}</div><div data-poke-status role="status"></div>`;
      const input = host.querySelector('input');
      const status = host.querySelector('[data-poke-status]');
      input.onchange = async () => {
        input.disabled = true;
        status.textContent = '';
        try {
          const result = await memberRequest(`${base}/poke-alerts`, { method: 'PUT', body: { enabled: input.checked } });
          input.checked = result.enabled;
        } catch (error) {
          input.checked = !input.checked;
          status.textContent = error.message;
        } finally { input.disabled = false; }
      };
    } catch (error) {
      if (host.isConnected) statusMessage(host, error.message, load);
    }
  };
  load();
}
