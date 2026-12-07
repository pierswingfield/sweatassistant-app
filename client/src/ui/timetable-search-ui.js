// Timetable wiring for the shared autocomplete. The filter system owns committed
// text and picks. Desktop keeps search inline, mobile opens it from the filter rail.
import { COPY, formatCopyText } from '../copy.js';
import { suggest } from './timetable-search.js';
import { getSearchQuery, setSearchQuery, clearSearch, onSearchChange, inSearchScope } from './timetable-search-state.js';
import { buildSearchCombobox } from './search-combobox.js';

const ID = 'app-search';
const GROUP_COPY = { instructor: COPY.search.groupInstructor, class: COPY.search.groupClass, location: COPY.search.groupLocation, gym: COPY.search.groupGym, workout: COPY.search.groupWorkout };
const matchMobile = () => window.matchMedia('(max-width: 768px)').matches;
let hooks;
let search;
let unsub;

// Two bar states share ONE element and look: 'typing' (rail hidden, suggestions) and 'results'
// (committed text or filter-only search; the rail stays under the bar so gym ticks and chips work).
function setHostState(open, results = false) {
  const host = document.getElementById('app-timetable-filters-container');
  host?.classList.toggle('app-searching', open && !results);
  host?.classList.toggle('app-search-results', open && results);
  search?.root.classList.toggle('is-results', open && results);
}

const hasCommitted = () => !!getSearchQuery() || inSearchScope();

/** One-line result count under the bar (mobile). */
export function setSearchMeta(text) {
  if (search) search.meta.textContent = text || '';
}

export function openSearch({ focus = true, suggestions = true, results = false } = {}) {
  if (!search) return;
  const { root, input, paint, close, syncClear } = search;
  root.classList.add('open');
  setHostState(true, results && !focus);
  if (document.activeElement !== input) input.value = getSearchQuery();
  syncClear();
  if (focus) input.focus();
  if (suggestions) paint(); else close();
}

function collapse(refocus = false) {
  if (!search) return;
  search.close();
  // A committed search keeps its bar (results state); only a finished search folds back into the icon.
  if (matchMobile() && hasCommitted()) {
    search.root.classList.add('open');
    setHostState(true, true);
    return;
  }
  search.root.classList.remove('open');
  setHostState(false);
  if (refocus) document.querySelector('#app-filter-rail [data-fr-search]')?.focus();
}

function commitText(text) {
  setSearchQuery(text);
  search.close();
  if (matchMobile()) { collapse(); search.input.blur(); } else search.input.blur();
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
      if (matchMobile()) {
        hooks.exit();   // restores the filters and gym selection from before the search
        collapse(true);
        // Clearing the query can replace the filter rail and its search toggle.
        requestAnimationFrame(() => {
          if (!search?.root.classList.contains('open')) document.querySelector('#app-filter-rail [data-fr-search]')?.focus();
        });
      } else { clear(); search.input.blur(); }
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
  if (!input.dataset.wp7) { input.dataset.wp7 = '1'; input.addEventListener('focus', () => { if (root.classList.contains('open')) setHostState(true, false); }); }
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
