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
  if (!response.ok) throw Object.assign(new Error(data.message || data.error || 'Request failed.'), {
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
  line.className = 'tm-muted tm-sm';
  line.setAttribute('role', retry ? 'alert' : 'status');
  line.textContent = message;
  host.replaceChildren(line);
  if (retry) {
    const button = document.createElement('button');
    button.className = 'app-btn app-btn--secondary';
    button.type = 'button';
    button.textContent = COPY.memberFeatures.retry;
    button.onclick = retry;
    host.append(button);
  }
}

/** Loading placeholder for a feature page section: card skeletons, never a text line (DESIGN §9). */
export function loadingState(host, label, count = 3) {
  host.innerHTML = renderCardSkeletons(count, label);
  host.firstElementChild.classList.add('app-feature-skeleton');
}

/** Empty state: the Teams mascot, one line, and an optional action button. */
export function emptyState(host, message, action) {
  const box = document.createElement('div');
  box.className = 'tm-empty app-feature-empty';
  box.setAttribute('role', 'status');
  box.innerHTML = `${mascotHtml({ size: 72 })}<p class="tm-empty-body"></p>`;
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
