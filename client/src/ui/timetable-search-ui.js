// Timetable wiring for the shared autocomplete. The filter system owns committed
// text and picks. Desktop keeps search inline, mobile opens it from the filter rail.
import { COPY, formatCopyText } from '../copy.js';
import { suggest } from './timetable-search.js';
import { getSearchQuery, setSearchQuery, clearSearch, onSearchChange } from './timetable-search-state.js';
import { buildSearchCombobox } from './search-combobox.js';

const ID = 'app-search';
const GROUP_COPY = { instructor: COPY.search.groupInstructor, class: COPY.search.groupClass, location: COPY.search.groupLocation, gym: COPY.search.groupGym, workout: COPY.search.groupWorkout };
const matchMobile = () => window.matchMedia('(max-width: 768px)').matches;
let hooks;
let search;
let unsub;

function setHostState(open) {
  document.getElementById('app-timetable-filters-container')?.classList.toggle('app-searching', open);
}

export function openSearch({ focus = true, suggestions = true } = {}) {
  if (!search) return;
  const { root, input, paint, close, syncClear } = search;
  root.classList.add('open');
  setHostState(true);
  input.value = getSearchQuery();
  syncClear();
  if (focus) input.focus();
  if (suggestions) paint(); else close();
}

function collapse(refocus = false) {
  if (!search) return;
  search.close();
  search.root.classList.remove('open');
  setHostState(false);
  if (refocus) document.querySelector('#app-filter-rail [data-fr-search]')?.focus();
}

function commitText(text) {
  setSearchQuery(text);
  search.close();
  if (matchMobile()) collapse(); else search.input.blur();
}

function build() {
  const clear = () => { if (getSearchQuery()) clearSearch(); };
  return buildSearchCombobox({
    id: ID,
    label: COPY.search.label,
    placeholder: COPY.search.placeholder,
    getSuggestions(text) {
      const groups = [{ items: [{
        value: { type: 'text', label: text },
        label: formatCopyText(COPY.search.searchFor, { text }),
        icon: 'search',
      }] }];
      if (hooks.isLoading()) return { groups, message: COPY.search.loading };
      for (const group of suggest(hooks.getIndex(), text)) {
        groups.push({
          label: GROUP_COPY[group.type] || group.type,
          items: group.items.map(item => ({
            value: item, label: item.label, detail: item.sub,
            trailing: formatCopyText(COPY.search.count, { count: item.count }),
          })),
        });
      }
      return { groups };
    },
    onPick(item) {
      if (item.type === 'text' || item.type === 'class') {
        if (item.type === 'class') search.input.value = item.label;
        commitText(item.label);
        return;
      }
      search.input.value = '';
      search.syncClear();
      search.close();
      hooks.applyPick(item);
      if (matchMobile()) collapse();
    },
    onEnter(text) {
      if (text.trim()) commitText(text);
      else { clearSearch(); if (matchMobile()) collapse(); }
    },
    onClear: clear,
    onBlur() { if (matchMobile()) collapse(); },
    cancel() {
      search.input.value = '';
      search.syncClear();
      search.close();
      clear();
      if (matchMobile()) {
        collapse(true);
        // Clearing the query can replace the filter rail and its search toggle.
        requestAnimationFrame(() => {
          if (!search?.root.classList.contains('open')) document.querySelector('#app-filter-rail [data-fr-search]')?.focus();
        });
      } else search.input.blur();
    },
  });
}

/** Reposition the search field on re-render without replacing its text or focus. */
export function ensureSearchUi(renderHooks) {
  hooks = renderHooks;
  const host = document.getElementById('app-timetable-filters-container');
  if (!host) return;
  search ||= build();
  const { root, input, syncClear } = search;
  const mobile = matchMobile();
  const row = host.querySelector('.app-filters-row');
  const parent = mobile || !row ? host : row;
  if (root.parentElement !== parent) {
    if (parent === host) host.appendChild(root); else row.prepend(root);
    if (!mobile) { root.classList.remove('open'); setHostState(false); }
  }
  if (document.activeElement !== input) { input.value = getSearchQuery(); syncClear(); }
  unsub ||= onSearchChange(q => {
    if (search && document.activeElement !== search.input) {
      search.input.value = q;
      search.syncClear();
    }
  });
}

export function removeSearchUi() {
  search?.root.remove();
  search = null;
  unsub?.();
  unsub = null;
  setHostState(false);
}
