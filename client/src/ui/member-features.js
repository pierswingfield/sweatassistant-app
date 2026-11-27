import { COPY } from '../copy.js';
import { apiFetch } from '../api.js';
import { openTeamsPage } from './teams-ui.js';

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
    button.className = 'tm-btn';
    button.type = 'button';
    button.textContent = COPY.memberFeatures.retry;
    button.onclick = retry;
    host.append(button);
  }
}

export function widgetLink(label, open) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'tm-btn tm-btn-pill';
  button.textContent = label;
  button.onclick = open;
  return button;
}
