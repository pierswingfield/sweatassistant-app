// The one banner (DESIGN 3.15, 07-banners 3): a gym session expired, so bookings there are paused
// until the user logs in again. Account-level and blocking, so it is the only thing that earns a banner.
// Top of Home and Timetable content, never dismissible, at most one at a time (several gyms collapse
// to "Reconnect {n} gyms"), and it clears when the state clears.
import { COPY, formatCopyText } from '../copy.js';
import { escapeHtml, gymSquareChip } from './cards.js';
import { connectionStates } from '../gym-availability.js';

/** The gyms whose session expired, from a gym list ({gym_id, status, gym_name}). */
export function expiredGyms(gyms) {
  return (gyms || [])
    .filter((g) => g && g.status === 'needs_relogin')
    .map((g) => ({ gym_id: g.gym_id, name: g.gym_name || g.name || g.gym_id }));
}

/** The same list from the last known connection states (what the Timetable has without a request). */
export function expiredGymsFromStates() {
  return Object.entries(connectionStates())
    .filter(([, s]) => s && s.status === 'needs_relogin')
    .map(([gym_id, s]) => ({ gym_id, name: s.name || gym_id }));
}

/** Banner markup, or '' when nothing is expired. Every gym name is escaped. */
export function gymBannerHtml(expired) {
  if (!expired || !expired.length) return '';
  const many = expired.length > 1;
  const first = expired[0];
  const title = many
    ? formatCopyText(COPY.banner.reconnectTitleMany, { count: expired.length })
    : formatCopyText(COPY.banner.reconnectTitle, { gym: first.name });
  const aria = many
    ? title
    : formatCopyText(COPY.banner.reconnectAria, { gym: first.name });
  return `<div class="app-banner" role="status">`
    + `<span class="app-banner-mark" aria-hidden="true">${gymSquareChip(first.gym_id)}<i class="app-banner-dot"></i></span>`
    + `<span class="app-banner-text"><strong class="app-banner-title">${escapeHtml(title)}</strong>`
    + `<span class="app-banner-line">${escapeHtml(many ? COPY.banner.reconnectLineMany : COPY.banner.reconnectLine)}</span></span>`
    + `<button type="button" class="app-btn app-btn--sm app-btn--secondary app-banner-action" data-reconnect-gym="${escapeHtml(many ? '' : first.gym_id)}" aria-label="${escapeHtml(aria)}">${escapeHtml(COPY.banner.reconnectAction)}</button>`
    + `</div>`;
}

/** Paint the banner into `host` and wire its button (one gym: its login page; several: Your Gyms). */
export function renderGymBanner(host, expired, { onReconnectOne, onReconnectMany } = {}) {
  if (!host) return null;
  host.innerHTML = gymBannerHtml(expired);
  host.hidden = !expired || !expired.length;
  const button = host.querySelector('[data-reconnect-gym]');
  if (button) {
    button.addEventListener('click', () => {
      if (expired.length === 1) onReconnectOne?.(expired[0]);
      else onReconnectMany?.(expired);
    });
  }
  return button;
}
