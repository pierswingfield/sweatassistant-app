import { featurePage, loadingState, memberRequest, statusMessage } from './member-features.js';
import { buildSearchCombobox } from './search-combobox.js';
import { ICONS, setFooter } from './teams-ui.js';
import { failResult, okResult } from './async-button.js';

const normalize = value => value.trim().toLocaleLowerCase('en').replace(/\s+/g, ' ');
const names = exercise => [exercise.name, ...(exercise.aliases || [])];
const rank = (name, query) => name === query ? 0 : name.startsWith(query) ? 1 : 2;
const label = value => value === 'body only' ? 'Bodyweight' : value.charAt(0).toUpperCase() + value.slice(1);
let sequence = 0;

export function openExercisePicker(onAdd, state) {
  const controller = new AbortController();
  const page = featurePage('Add exercise', () => controller.abort());
  page.body.classList.add('dibs-exercise-picker');
  page.body.addEventListener('scroll', () => { state.scrollTop = page.body.scrollTop; }, { passive: true });
  const filters = document.createElement('div');
  filters.className = 'app-filter-fields dibs-exercise-filters';
  filters.innerHTML = `<label class="tm-field"><span class="tm-field-label">Body area</span><select class="tm-input" data-area></select></label>
    <label class="tm-field"><span class="tm-field-label">Equipment</span><select class="tm-input" data-equipment></select></label>
    <button type="button" class="app-btn app-btn--ghost app-btn--sm app-filter-clear" hidden>Clear filters</button>`;
  const area = filters.querySelector('[data-area]');
  const equipment = filters.querySelector('[data-equipment]');
  const clearFilters = filters.querySelector('button');
  const results = document.createElement('div');
  results.className = 'tm-list app-picker-groups';
  const summary = document.createElement('p');
  summary.className = 'tm-muted tm-sm';
  summary.setAttribute('role', 'status');
  const error = document.createElement('div');
  let catalog = [];
  let filtered = [];
  let exact = false;
  let loaded = false;
  let create;
  const add = exercise => { onAdd(exercise); page.close(); };

  const control = buildSearchCombobox({
    id: `dibs-exercise-search-${++sequence}`,
    label: 'Search exercises',
    placeholder: 'Search by exercise name',
    maxLength: 100,
    suggestionLabel: 'Matching exercises',
    getSuggestions() {
      return { groups: [{ items: filtered.slice(0, 8).map(item => ({
        value: item.exercise, label: item.exercise.name,
        detail: item.matchedAlias || (item.exercise.equipment ? label(item.exercise.equipment) : ''),
      })) }] };
    },
    onPick: add,
    onEnter: () => control.close(),
    onInput: value => { state.query = value; paint(); },
    onClear: () => { state.query = ''; paint(); },
  });
  control.root.classList.add('dibs-exercise-search', 'open');
  control.input.value = state.query || '';
  control.syncClear();
  page.body.append(control.root, filters, summary, error, results);

  function paint() {
    if (!loaded) return;
    const query = normalize(state.query || '');
    filtered = catalog.flatMap(exercise => {
      if ((state.area && exercise.primaryMuscle !== state.area) || (state.equipment && exercise.equipment !== state.equipment)) return [];
      const matches = names(exercise).map((name, index) => ({ name, index, normalized: normalize(name) }))
        .filter(({ normalized }) => normalized.includes(query))
        .sort((a, b) => rank(a.normalized, query) - rank(b.normalized, query));
      const match = matches[0];
      return match ? [{ exercise, matchedAlias: match.index ? match.name : '', rank: rank(match.normalized, query) }] : [];
    }).sort((a, b) => a.rank - b.rank || a.exercise.name.localeCompare(b.exercise.name));
    const groups = new Map();
    for (const { exercise, matchedAlias } of filtered) {
      const group = exercise.custom ? 'Your exercises' : label(exercise.primaryMuscle || 'other exercises');
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push({ exercise, matchedAlias });
    }
    clearFilters.hidden = !state.area && !state.equipment;
    summary.textContent = filtered.length ? `${filtered.length} exercise${filtered.length === 1 ? '' : 's'}` : 'No matching exercises.';
    const expandMatches = filtered.length <= 40 && !!(query || state.area || state.equipment);
    const orderedGroups = [...groups].sort(([a, aEntries], [b, bEntries]) =>
      (query ? aEntries[0].rank - bEntries[0].rank : 0) || a.localeCompare(b));
    results.replaceChildren(...orderedGroups.map(([group, entries]) => {
      const section = document.createElement('details');
      section.className = 'app-picker-group';
      section.open = expandMatches || groups.size === 1 || !!state.expanded?.has(group);
      const title = document.createElement('summary');
      title.className = 'tm-li app-picker-summary';
      title.innerHTML = `<span class="tm-li-title tm-grow"></span><span class="tm-li-sub app-picker-count"></span>${ICONS.chevron}`;
      title.querySelector('.tm-li-title').textContent = group;
      title.querySelector('.app-picker-count').textContent = String(entries.length);
      const renderRows = () => {
        if (section.querySelector('ul')) return;
        const list = document.createElement('ul');
        list.className = 'app-picker-rows';
        for (const { exercise, matchedAlias } of entries) {
          const row = document.createElement('li');
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'tm-li tm-li-link';
          const name = document.createElement('span');
          name.className = 'tm-li-title';
          name.textContent = exercise.name;
          button.append(name);
          const detail = [matchedAlias, exercise.equipment && label(exercise.equipment)].filter(Boolean).join(' · ');
          if (detail) {
            const note = document.createElement('span');
            note.className = 'tm-li-sub';
            note.textContent = detail;
            button.append(note);
          }
          button.onclick = () => add(exercise);
          row.append(button);
          list.append(row);
        }
        section.append(list);
      };
      section.append(title);
      if (section.open) renderRows();
      section.addEventListener('toggle', () => {
        if (!section.isConnected) return;
        if (section.open) renderRows();
        if (expandMatches || groups.size === 1) return;
        state.expanded ||= new Set();
        if (section.open) state.expanded.add(group); else state.expanded.delete(group);
      });
      return section;
    }));
    const matchesExactly = exercise => names(exercise).some(name => normalize(name) === query);
    exact = !!query && catalog.some(matchesExactly);
    const showCreate = !!query && !exact;
    if (showCreate && !create) {
      [create] = setFooter(page, [{ label: '', kind: 'primary', onClick: createExercise }]);
    }
    page.footer.hidden = !showCreate;
    if (showCreate) create.textContent = `Create “${state.query.trim()}”`;
    if (exact && !filtered.some(({ exercise }) => matchesExactly(exercise))) {
      summary.textContent += ' An exercise with this name or alias is hidden by your filters.';
    }
  }

  async function createExercise() {
    if (exact || !state.query?.trim()) return failResult();
    const name = state.query.trim();
    error.replaceChildren();
    try {
      const exercise = await memberRequest('exercises/custom', { method: 'POST', body: { name } });
      if (!page.isClosed()) add(exercise);
      return okResult();
    } catch (failure) {
      if (!page.isClosed()) statusMessage(error, failure.message);
      return failResult();
    }
  }

  const resetFilters = () => {
    state.area = area.value = '';
    state.equipment = equipment.value = '';
    paint();
    area.focus();
  };
  clearFilters.onclick = resetFilters;
  area.onchange = () => { state.area = area.value; paint(); };
  equipment.onchange = () => { state.equipment = equipment.value; paint(); };
  const populate = (select, field, value) => {
    const values = [...new Set(catalog.map(item => item[field]).filter(Boolean))].sort();
    select.replaceChildren(new Option('All', ''), ...values.map(item => new Option(label(item), item)));
    select.value = value || '';
  };
  async function load() {
    loadingState(error, 'Loading exercises', 4);
    try {
      const data = await memberRequest('exercises', { signal: controller.signal });
      if (controller.signal.aborted) return;
      catalog = data.exercises;
      populate(area, 'primaryMuscle', state.area);
      populate(equipment, 'equipment', state.equipment);
      error.replaceChildren();
      loaded = true;
      paint();
      page.body.scrollTop = state.scrollTop || 0;
      if (document.activeElement === control.input) control.paint();
    } catch (failure) {
      if (!controller.signal.aborted) statusMessage(error, failure.message, load);
    }
  }
  load();
}
