import { weightText } from './exercise-weight-chart.js';
import { exerciseStatsCardHtml } from './exercise-stats-card.js';
import { escapeHtml, gymSquareChip } from './cards.js';
import { mountWorkoutStats } from './workout-stats.js';
import { homeCardMarkup } from './home-card.js';
import { COPY } from '../copy.js';
import { getGymShortName } from '../gym-context.js';
import { openClassHistory, pastClassItem, pastClassName, pastClassRowHtml, pastClassWhen, historyDate } from './class-history-page.js';
import { emptyState, featurePage, loadingState, memberRequest, statusMessage } from './member-features.js';
import { ICONS, mascotHtml, setFooter, switchHtml } from './teams-ui.js';
import { failResult, okResult, cancelResult } from './async-button.js';
import { openExercisePicker } from './exercise-picker.js';

const esc = escapeHtml;
// 0 is a legacy "Easy" rating that can still be stored; the scale offers 1-5.
const efforts = ['Easy', 'Light', 'Moderate', 'Hard', 'Very hard', 'Max'];
const effortText = (value) => `${value} · ${efforts[value]}`;
const numberValue = (input) => input.value === '' ? null : Number(input.value);
const REMOVE_ICON = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
// WN-25: Workout log is an app page (/workout-log, panel #app-panel-workout-log) with the bottom nav
// showing, not an overlay. Each call repaints the page; an earlier paint's late responses are dropped.
let workoutLogPaint = 0;
export function renderWorkoutLog(host = document.getElementById('app-workout-log-root')) {
  if (!host) return;
  const paint = ++workoutLogPaint;
  const isStale = () => paint !== workoutLogPaint || !host.isConnected;
  host.replaceChildren();
  host.classList.add('dibs-workout-landing');
  const action = document.createElement('button');
  action.type = 'button';
  action.className = 'app-btn app-btn--primary app-btn--block app-workout-log-action';
  action.textContent = COPY.memberFeatures.chooseClass;
  const recent = document.createElement('section');
  recent.className = 'home-widget app-feature-section';
  const stats = document.createElement('section');
  stats.className = 'home-widget app-feature-section dibs-workout-stats';
  recent.innerHTML = homeCardMarkup(COPY.memberFeatures.recentWorkouts, '<div data-recent></div>');
  host.append(action, stats, recent);
  mountWorkoutStats(stats, openExerciseHistory)();
  const content = recent.querySelector('[data-recent]');
  const load = async () => {
    if (isStale()) return;
    loadingState(content, 'Loading workouts');
    try {
      const { workouts } = await memberRequest('workouts');
      if (isStale()) return;
      if (!workouts.length) {
        // One call to action on the page ("Choose a class" above); the empty state is the mascot and a sentence.
        emptyState(content, COPY.memberFeatures.noWorkouts);
        return;
      }
      const list = document.createElement('ul');
      list.className = 'tm-list app-past-list';
      for (const workout of workouts) {
        list.append(pastClassItem(workout, { label: 'Edit log', onOpen: () => openWorkoutEditor(workout, load) }));
      }
      content.replaceChildren(list);
    } catch (error) {
      if (!isStale()) statusMessage(content, error.message, load);
    }
  };
  function chooseClass() { openClassHistory({ pickClass: true, onSaved: load }); }
  action.addEventListener('click', chooseClass);
  load();
}

function exerciseFields(entry) {
  const hint = entry.hint || {};
  const hintAttr = (value) => value == null ? '' : `placeholder="${esc(value)}"`;
  const field = (label, input, detail = false) => `<label class="tm-field"${detail ? ' data-detail' : ''}><span class="tm-field-label">${label}</span>${input}</label>`;
  const number = (name, min, value, placeholder, step = '') => `<input class="tm-input app-exercise-input" type="number" inputmode="decimal" min="${min}" max="${name === 'weight' ? 10000 : 1000}" ${step} name="${name}" value="${esc(value ?? '')}" ${hintAttr(placeholder)}>`;
  return `<section class="tm-card app-exercise" aria-label="${esc(entry.name)}">
    <div class="app-exercise-head">
      <h3 class="tm-li-title app-exercise-name">${esc(entry.name)}</h3>
      <button type="button" class="app-btn app-btn--ghost app-btn--sm app-exercise-history" data-history hidden>History${ICONS.chevron}</button>
      <button class="app-btn app-btn--ghost app-exercise-remove" type="button" data-remove aria-label="Remove ${esc(entry.name)}">${REMOVE_ICON}</button>
    </div>
    <div class="app-exercise-fields">
      ${field('Weight', number('weight', 0, entry.weight, hint.weight, 'step="any"'))}
      <div class="tm-field app-exercise-unit"><span class="tm-field-label" aria-hidden="true">Unit</span>
        <span class="tm-seg app-unit-seg" role="group" aria-label="Unit for ${esc(entry.name)}">
          <button type="button" data-unit="kg">kg</button><button type="button" data-unit="lb">lb</button>
        </span><input type="hidden" name="unit"></div>
      ${field('Sets', number('sets', 1, entry.sets, hint.sets), true)}
      ${field('Reps', number('reps', 1, entry.reps, hint.reps), true)}
    </div>
    <input type="hidden" name="effort" value="${esc(entry.effort ?? '')}">
    <div class="app-effort">
      <div class="app-effort-caption"><span class="tm-field-label" id="${esc(`effort-${entry.id}`)}">Effort</span>
        <output data-effort-description></output>
        <button type="button" class="app-effort-clear" data-clear-effort>Clear</button></div>
      <span class="tm-seg tm-seg-strong tm-seg-full app-effort-seg" role="group" aria-labelledby="${esc(`effort-${entry.id}`)}">
        <span class="tm-seg-thumb" aria-hidden="true"></span>
        ${[1, 2, 3, 4, 5].map(i => `<button type="button" data-effort="${i}" aria-label="${i} of 5, ${efforts[i]}">${i}</button>`).join('')}
      </span>
    </div>
    ${entry.hint ? `<p class="tm-muted tm-sm app-exercise-hint">Previous: ${[hint.weight == null ? '' : weightText(hint.weight, hint.unit), hint.effort == null ? '' : effortText(hint.effort), hint.sets == null ? '' : `${hint.sets} sets`, hint.reps == null ? '' : `${hint.reps} reps`].filter(Boolean).map(esc).join(' · ') || 'No recorded values'}</p>` : ''}
  </section>`;
}

function mountUnit(fields, unit) {
  const input = fields.querySelector('[name=unit]');
  const buttons = [...fields.querySelectorAll('[data-unit]')];
  const paint = () => buttons.forEach(button => {
    const on = button.dataset.unit === input.value;
    button.classList.toggle('is-on', on);
    button.setAttribute('aria-pressed', String(on));
  });
  buttons.forEach(button => { button.onclick = () => { input.value = button.dataset.unit; paint(); }; });
  input.value = unit === 'lb' ? 'lb' : 'kg';
  paint();
}

function mountEffort(fields, effort) {
  const scale = fields.querySelector('.app-effort-seg');
  const buttons = [...scale.querySelectorAll('[data-effort]')];
  const descriptor = fields.querySelector('[data-effort-description]');
  const clear = fields.querySelector('[data-clear-effort]');
  const paint = () => {
    const value = effort.value;
    scale.dataset.effortValue = value;
    if (Number(value) >= 1) scale.style.setProperty('--effort-index', Number(value) - 1);
    descriptor.textContent = value === '0' ? 'Saved effort 0 · Easy' : value ? effortText(Number(value)) : 'Not rated';
    buttons.forEach(button => {
      const on = button.dataset.effort === value;
      button.classList.toggle('is-on', on);
      button.setAttribute('aria-pressed', String(on));
    });
    clear.hidden = !value;
  };
  buttons.forEach(button => { button.onclick = () => { effort.value = button.dataset.effort; paint(); }; });
  clear.onclick = () => { effort.value = ''; paint(); buttons[0].focus(); };
  paint();
}

const PLUS_ICON = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const chipsHtml = (entries, group) => `<ul class="dibs-suggest-chips">${entries.map((entry, i) => `<li><button type="button" class="dibs-suggest-chip" data-group="${group}" data-index="${i}"
  aria-label="${esc(`Add ${entry.name}`)}">${PLUS_ICON}<span>${esc(entry.name)}</span></button></li>`).join('')}</ul>`;
/** One suggestion card for the class type: the member's own most-chosen exercises (server-ranked)
 * then "Popular in" (anonymous, other members) as one-tap chips, plus "Repeat last" for the latest
 * same-type workout. Chips for exercises already
 * in this workout are hidden, and so is any group (or the card) left empty. */
function mountSuggestions(host, suggestion, { className, timeZone, isAdded, add }) {
  const { source } = suggestion;
  const kind = suggestion.label || className;
  const groups = [
    { key: 'own', title: kind ? `Your most logged · ${kind}` : 'Your most logged', entries: suggestion.exercises || [] },
    // Anonymous: the server only lists exercises 3+ other members logged, with no counts or names.
    { key: 'popular', title: kind ? `Popular in ${kind}` : 'Popular in this class', entries: suggestion.popular || [] },
  ].filter(group => group.entries.length);
  const when = source?.startAt ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone }).format(new Date(source.startAt)) : '';
  host.innerHTML = `<section class="tm-card dibs-suggestions" aria-label="Suggested exercises">
    <div class="tm-card-head"><h3 class="tm-card-title">Suggested exercises</h3>
      ${source?.exercises?.length ? `<button type="button" class="app-btn app-btn--ghost app-btn--sm dibs-repeat-last" data-repeat-last aria-label="${esc(`Repeat your last workout${when ? ` from ${when}` : ''}: ${source.exercises.map(e => e.name).join(', ')}`)}">Repeat last</button>` : ''}</div>
    ${groups.map(group => `<div class="dibs-suggest-group" data-group-box="${group.key}"><h4 class="dibs-suggest-label">${esc(group.title)}</h4>${chipsHtml(group.entries, group.key)}</div>`).join('')}
  </section>`;
  const entryOf = chip => groups.find(group => group.key === chip.dataset.group).entries[Number(chip.dataset.index)];
  const chips = [...host.querySelectorAll('.dibs-suggest-chip')];
  const repeat = host.querySelector('[data-repeat-last]');
  const refresh = () => {
    chips.forEach(chip => { chip.parentElement.hidden = isAdded(entryOf(chip).id); });
    host.querySelectorAll('[data-group-box]').forEach(box => { box.hidden = !box.querySelector('li:not([hidden])'); });
    if (repeat) repeat.hidden = source.exercises.every(entry => isAdded(entry.id));
    host.hidden = !chips.some(chip => !chip.parentElement.hidden) && (!repeat || repeat.hidden);
  };
  chips.forEach(chip => { chip.onclick = () => {
    add(entryOf(chip), { focus: false });
    chips.find(other => !other.parentElement.hidden)?.focus();
  }; });
  if (repeat) repeat.onclick = () => source.exercises.forEach(entry => add(entry, { focus: false }));
  refresh();
  return refresh;
}

export function openWorkoutEditor(source, onSaved) {
  const page = featurePage(source.id ? 'Edit workout' : 'Log workout');
  page.body.classList.add('dibs-workout-editor');
  async function load() {
    loadingState(page.body, 'Loading workout', 3);
    try {
      const { workout, suggestion } = source.id
        ? await Promise.all([
          memberRequest(`workouts/${encodeURIComponent(source.id)}`),
          // Suggestions are optional: a failure must not block editing the log.
          memberRequest(`workouts/${encodeURIComponent(source.id)}/suggestions`, { quiet: true }).then(r => r.suggestion, () => null),
        ]).then(([workout, suggestion]) => ({ workout, suggestion }))
        : await memberRequest('workouts/class', { query: { gymId: source.gymId, bookingId: source.bookingId } });
      if (page.isClosed()) return;
      page.setTitle(workout ? 'Edit workout' : 'Log workout');
      const named = { ...workout, ...source };
      page.body.innerHTML = `<form class="dibs-workout-form">
        <div class="tm-list app-workout-class"><div class="tm-li app-past-class">${pastClassRowHtml(named, { heading: true })}</div>
        <div class="tm-sw-row"><span class="tm-grow tm-t">Log sets and reps</span>
        ${switchHtml('detailed', !!workout?.detailed, 'Log sets and reps')}</div></div>
        <div data-suggestion hidden></div><div class="app-exercise-empty" data-empty hidden>${mascotHtml({ size: 56 })}<p class="tm-muted">Add the exercises you did in this class.</p></div><div class="dibs-logged-exercises" data-exercises></div><div data-error></div>
        <button type="button" class="app-btn app-btn--secondary app-btn--block" data-add>Add exercise</button>
        <button type="submit" hidden tabindex="-1">Save workout</button></form>`;
      const form = page.body.querySelector('form');
      const detailed = form.querySelector('[data-share-key="detailed"]');
      const exercises = form.querySelector('[data-exercises]');
      const suggestionArea = form.querySelector('[data-suggestion]');
      const added = new Map();
      const pickerState = {};
      let saving = false;
      const [save] = setFooter(page, [{ label: 'Save workout', kind: 'primary', onClick: submit }]);
      // A disabled Save says what is missing in a 12px line above it; the label stays "Save workout".
      const saveHint = document.createElement('p');
      saveHint.className = 'app-footer-hint';
      saveHint.id = 'app-workout-save-hint';
      saveHint.textContent = COPY.memberFeatures.saveNeedsExercise;
      page.footer.prepend(saveHint);
      let refreshSuggestions = () => {};
      const refreshSave = () => {
        save.disabled = saving || (!workout && !added.size);
        const missing = !workout && !added.size;
        saveHint.hidden = !missing;
        if (missing) save.setAttribute('aria-describedby', saveHint.id); else save.removeAttribute('aria-describedby');
        refreshSuggestions();
        form.querySelector('[data-empty]').hidden = added.size > 0 || !suggestionArea.hidden;
      };
      const toggleDetailed = () => exercises.querySelectorAll('[data-detail]').forEach(detail => {
        detail.hidden = !detailed.checked;
        detail.querySelectorAll('input').forEach(input => { input.disabled = !detailed.checked; });
      });
      const add = (entry, { focus = true } = {}) => {
        if (added.has(entry.id)) { if (focus) added.get(entry.id).querySelector('input').focus(); return; }
        const template = document.createElement('template');
        template.innerHTML = exerciseFields(entry);
        const fields = template.content.firstElementChild;
        mountUnit(fields, entry.unit);
        const effort = fields.querySelector('[name=effort]');
        mountEffort(fields, effort);
        fields.querySelector('[data-remove]').onclick = () => {
          added.delete(entry.id);
          fields.remove();
          refreshSave();
          form.querySelector('[data-add]').focus();
        };
        if (workout?.exercises.some(e => e.id === entry.id)) {
          const history = fields.querySelector('[data-history]');
          history.hidden = false;
          history.setAttribute('aria-label', `${entry.name} history`);
          history.onclick = () => openExerciseHistory(entry);
        }
        added.set(entry.id, fields);
        exercises.append(fields);
        refreshSave();
        toggleDetailed();
      };
      (workout?.exercises || []).forEach(entry => add(entry));
      if (suggestion?.exercises?.length || suggestion?.popular?.length) {
        refreshSuggestions = mountSuggestions(suggestionArea, suggestion, {
          className: suggestion.label ? '' : pastClassName(named), timeZone: named.timeZone,
          isAdded: id => added.has(id), add,
        });
      }
      refreshSave();
      detailed.onchange = toggleDetailed;
      form.querySelector('[data-add]').onclick = () => openExercisePicker(entry => add(entry), pickerState);
      form.onsubmit = event => { event.preventDefault(); save.click(); };
      async function submit() {
        if (saving || (!workout && !added.size) || !form.reportValidity()) return cancelResult();
        saving = true;
        form.inert = true;
        refreshSave();
        form.querySelector('[data-error]').replaceChildren();
        const identity = workout ? { id: workout.id } : { gymId: source.gymId, bookingId: source.bookingId };
        const payload = Array.from(added, ([id, fields]) => ({
          id, unit: fields.querySelector('[name=unit]').value,
          ...Object.fromEntries(['weight', 'effort', 'sets', 'reps'].map(name => {
            const input = fields.querySelector(`[name=${name}]`);
            return [name, input.disabled ? null : numberValue(input)];
          })),
        }));
        try {
          const saved = await memberRequest('workouts', { method: 'POST', body: { ...identity, detailed: detailed.checked, exercises: payload } });
          if (!page.isClosed()) { onSaved?.(saved); page.close(); }
          return okResult();
        } catch (error) {
          if (!page.isClosed()) {
            const message = form.querySelector('[data-error]');
            statusMessage(message, error.message);
            message.scrollIntoView({ block: 'nearest' });
          }
          return failResult();
        } finally {
          saving = false;
          form.inert = false;
          refreshSave();
        }
      }
    } catch (error) {
      if (!page.isClosed()) statusMessage(page.body, error.message, load);
    }
  }
  load();
}

function openExerciseHistory(entry) {
  const page = featurePage(entry.name);
  async function load() {
    loadingState(page.body, 'Loading exercise history', 2);
    try {
      const data = await memberRequest(`workouts/exercises/${encodeURIComponent(entry.id)}`);
      if (page.isClosed()) return;
      const { entries, latestWeight, heaviestByUnit, classCount, trend } = data;
      const unit = latestWeight?.unit;
      const heaviestUnit = unit && heaviestByUnit[unit] != null ? unit : Object.keys(heaviestByUnit)[0];
      const heaviest = heaviestUnit ? { weight: heaviestByUnit[heaviestUnit], unit: heaviestUnit } : null;
      const delta = trend ? `<p class="tm-stat-delta is-up">+${esc(weightText(Number(trend.increase.toFixed(2)), trend.unit))} versus ${esc(historyDate({ startAt: trend.baselineAt }))}</p>` : '';
      const card = exerciseStatsCardHtml({
        title: 'Weight', latest: latestWeight, heaviest, unit, trend: delta,
        count: classCount, countLabel: classCount === 1 ? 'Class' : 'Classes', points: entries,
      });
      const rows = entries.map(e => {
        const when = pastClassWhen(e);
        const detail = [e.detailed && (e.sets != null || e.reps != null) ? `${e.sets ?? '—'} × ${e.reps ?? '—'}` : '',
          e.effort == null ? '' : `<span class="dibs-effort effort-${Number(e.effort)}">${esc(effortText(e.effort))}</span>`].filter(Boolean);
        return `<li class="tm-li app-entry-row"><span class="tm-workout-gym">${gymSquareChip(e.gymId)}</span>
          <span class="tm-grow tm-min0"><span class="tm-li-title">${esc(when.day)}</span><span class="tm-li-sub">${esc(when.time)} · ${esc(getGymShortName(e.gymId))}</span></span>
          <span class="app-entry-data"><b>${esc(weightText(e.weight, e.unit))}</b>${detail.length ? `<span class="tm-li-sub">${detail.map(d => d.startsWith('<') ? d : esc(d)).join(' · ')}</span>` : ''}</span></li>`;
      }).join('');
      page.body.innerHTML = card;
      const history = document.createElement('section');
      history.className = 'home-widget app-feature-section';
      history.innerHTML = homeCardMarkup('History', entries.length ? `<ul class="tm-list app-past-list">${rows}</ul>` : '');
      page.body.append(history);
      if (!entries.length) emptyState(history.querySelector('[data-widget-body]'), 'No exercise history yet.');
    } catch (error) {
      if (!page.isClosed()) statusMessage(page.body, error.message, load);
    }
  }
  load();
}
