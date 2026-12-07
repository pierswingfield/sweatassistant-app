import { COPY } from '../copy.js';
import { escapeHtml, icon } from './cards.js';

/** Shared search field and listbox. Callers own the query, matching and selection. */
export function buildSearchCombobox({
  id, label, placeholder, maxLength, suggestionLabel = COPY.search.suggestionsAria,
  cancel, getSuggestions, onPick, onEnter, onClear, onInput, onBlur,
}) {
  const root = document.createElement('div');
  root.id = id;
  root.className = 'app-search';
  root.innerHTML = `<div class="app-search-box">
    <span class="ss-glass" aria-hidden="true">${icon('search', 16)}</span>
    <input class="app-search-input" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-list" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" placeholder="${escapeHtml(placeholder)}" aria-label="${escapeHtml(label)}">
    <button type="button" class="app-search-x" aria-label="${escapeHtml(COPY.search.clearInput)}" hidden><span class="app-search-x-disc" aria-hidden="true">${icon('close', 9)}</span></button>
    </div>${cancel ? `<button type="button" class="app-search-cancel">${escapeHtml(COPY.search.cancel)}</button>` : ''}
    <div class="app-search-meta" role="status" aria-live="polite"></div>
    <div class="app-search-list" id="${id}-list" role="listbox" aria-label="${escapeHtml(suggestionLabel)}" hidden></div>`;

  const input = root.querySelector('input');
  if (maxLength) input.maxLength = maxLength;
  const clear = root.querySelector('.app-search-x');
  const list = root.querySelector('.app-search-list');
  let options = [];
  let active = -1;
  const syncClear = () => { clear.hidden = !input.value; };
  const close = () => {
    list.hidden = true;
    list.replaceChildren();
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    options = [];
    active = -1;
  };
  const paint = () => {
    const text = input.value.trim();
    close();
    if (!text) return;
    const { groups, message } = getSuggestions(text);
    const option = item => {
      const index = options.push(item.value) - 1;
      return `<div class="app-search-opt" role="option" id="${id}-opt-${index}" data-i="${index}" aria-selected="false">`
        + (item.icon ? `<span class="ss-ico">${icon(item.icon, 14)}</span>` : '')
        + `<span class="ss-label">${escapeHtml(item.label)}${item.detail ? ` <span class="ss-sub">${escapeHtml(item.detail)}</span>` : ''}</span>`
        + (item.trailing ? `<span class="ss-count">${escapeHtml(item.trailing)}</span>` : '') + '</div>';
    };
    list.innerHTML = groups.map(({ label, items }) => {
      const html = items.map(option).join('');
      return label ? `<div role="group" aria-label="${escapeHtml(label)}"><div class="app-search-head" aria-hidden="true">${escapeHtml(label)}</div>${html}</div>` : html;
    }).join('') + (message ? `<div class="app-search-note" role="status">${escapeHtml(message)}</div>` : '');
    list.hidden = !options.length && !message;
    input.setAttribute('aria-expanded', String(!list.hidden));
  };
  const setActive = index => {
    active = index;
    list.querySelectorAll('[role=option]').forEach((element, i) => {
      element.setAttribute('aria-selected', String(index === i));
      element.classList.toggle('active', index === i);
      if (index === i) {
        input.setAttribute('aria-activedescendant', element.id);
        element.scrollIntoView?.({ block: 'nearest' });
      }
    });
  };
  const choose = index => {
    const item = options[index];
    if (item !== undefined) onPick(item);
  };

  const cancelButton = root.querySelector('.app-search-cancel');
  cancelButton?.addEventListener('mousedown', event => event.preventDefault());
  cancelButton?.addEventListener('click', cancel);
  input.addEventListener('input', () => { syncClear(); onInput?.(input.value); paint(); });
  input.addEventListener('focus', paint);
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    const count = options.length;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!list.hidden && count) setActive((active + 1) % count); else paint();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (count) setActive(active <= 0 ? count - 1 : active - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (active >= 0) choose(active); else onEnter?.(input.value);
    } else if (event.key === 'Escape' && (!list.hidden || cancel)) {
      event.preventDefault();
      event.stopPropagation();
      if (!list.hidden) close(); else cancel();
    }
  });
  input.addEventListener('blur', () => { if (onBlur) onBlur(); else close(); });
  clear.addEventListener('mousedown', event => event.preventDefault());
  clear.addEventListener('click', () => {
    input.value = '';
    syncClear();
    close();
    onClear?.();
    input.focus();
  });
  list.addEventListener('mousedown', event => event.preventDefault());
  list.addEventListener('click', event => {
    const option = event.target.closest('[role=option]');
    if (option) choose(Number(option.dataset.i));
  });

  return { root, input, close, paint, syncClear, meta: root.querySelector('.app-search-meta') };
}
