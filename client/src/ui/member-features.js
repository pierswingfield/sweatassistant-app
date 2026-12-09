import { COPY } from '../copy.js';
import { apiFetch } from '../api.js';
import { mascotHtml, openTeamsPage } from './teams-ui.js';
import { renderCardSkeletons } from './loading-skeleton.js';

export async function memberRequest(path, { query, method, body, signal, quiet = !!signal } = {}) {
  const search = new URLSearchParams(Object.entries(query || {}).filter(([, value]) => value != null && value !== ''));
  const response = await apiFetch(`/api/${path}${search.size ? '?' + search : ''}`, {
    method, signal, cache: 'no-store', quiet,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.message || data.error || COPY.errors.featureRequest), {
    status: response.status, nextAvailableAt: data.nextAvailableAt,
  });
  return data;
}

let featurePageSequence = 0;

export function featurePage(title, onClose) {
  const page = openTeamsPage({ title, wide: true, backLabel: 'Back', onClose });
  page.overlay.classList.add('dibs-feature-page', 'app-feature-page');
  const titleElement = page.overlay.querySelector('[data-nav-title]');
  titleElement.id ||= `dibs-feature-title-${++featurePageSequence}`;
  page.overlay.setAttribute('aria-labelledby', titleElement.id);
  return page;
}

export function statusMessage(host, message, retry) {
  const line = document.createElement('p');
  line.setAttribute('role', retry ? 'alert' : 'status');
  line.textContent = message;
  if (!retry) {
    // A plain inline status line (no next step): not a card.
    line.className = 'tm-muted tm-sm';
    host.replaceChildren(line);
    return;
  }
  // A failed load stays on the page in the place the content would be: one card, an icon, one 15px
  // sentence and one way forward (DESIGN 3.9). Not a banner, not a toast.
  line.className = 'app-state-error-text';
  const card = document.createElement('div');
  card.className = 'app-state-error';
  const icon = document.createElement('span');
  icon.className = 'app-state-error-icon';
  icon.setAttribute('aria-hidden', 'true');
  const button = document.createElement('button');
  button.className = 'app-btn app-btn--secondary';
  button.type = 'button';
  button.textContent = COPY.memberFeatures.retry;
  button.onclick = retry;
  card.append(icon, line, button);
  host.replaceChildren(card);
}

/** Loading placeholder for a feature page section: card skeletons, never a text line (DESIGN.md §3.9). */
export function loadingState(host, label, count = 3) {
  host.innerHTML = renderCardSkeletons(count, label);
  host.firstElementChild.classList.add('app-feature-skeleton');
}

/** Empty state: the Teams mascot, one line, and an optional action button. */
export function emptyState(host, message, action) {
  const box = document.createElement('div');
  box.className = 'tm-empty app-feature-empty';
  box.setAttribute('role', 'status');
  box.innerHTML = `${mascotHtml({ size: 96 })}<p class="tm-empty-body"></p>`;
  box.querySelector('p').textContent = message;
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'app-btn app-btn--secondary';
    button.textContent = action.label;
    button.onclick = action.onClick;
    box.append(button);
  }
  host.replaceChildren(box);
}

export function widgetLink(label, open) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'app-btn app-btn--secondary';
  button.textContent = label;
  button.onclick = open;
  return button;
}
