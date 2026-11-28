import { escapeHtml as esc } from '../escape-html.js';

export function homeViewLink(label, action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'home-view-all';
  button.textContent = label;
  button.addEventListener('click', action);
  return button;
}

export function homeCardMarkup(title, body = '') {
  return `<div class="home-widget-heading"><h3 class="home-widget-title">${esc(title)}</h3><span class="home-widget-meta" data-widget-meta></span><span data-widget-action></span></div><div data-widget-body>${body}</div>`;
}
