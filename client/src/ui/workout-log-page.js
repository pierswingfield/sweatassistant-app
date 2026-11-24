import { COPY } from '../copy.js';
import { getGymShortName } from '../gym-context.js';
import { escapeHtml } from './cards.js';
import { openClassHistory, historyClassCard, historyDate, hydrateHistoryInstructors } from './class-history-page.js';
import { featurePage, memberRequest, statusMessage, widgetLink } from './member-features.js';
import { switchHtml } from './teams-ui.js';

const esc = escapeHtml;
const efforts = ['Easy', 'Light', 'Moderate', 'Challenging', 'Very challenging', 'Hard'];
const weightText = (weight, unit) => weight == null ? '—' : `${weight} ${unit}`;
const effortText = (value) => `${value} · ${efforts[value]}`;
const numberValue = (input) => input.value === '' ? null : Number(input.value);
const historyButton = (entry) => widgetLink(entry.name, () => openExerciseHistory(entry));

export function openWorkoutLog() {
  const page = featurePage('Workout log');
  const classes = widgetLink('Choose a class', () => openClassHistory({ pickClass: true, onSaved: load }));
  const recent = document.createElement('div');
  page.body.append(classes, recent);
  const load = async () => {
    statusMessage(recent, 'Loading workouts…');
    try {
      const { workouts } = await memberRequest('workouts');
      if (page.isClosed()) return;
      const exercises = new Map();
      const list = document.createElement('ul');
      list.className = 'tm-list dibs-history-list';
      workouts.forEach(workout => {
        workout.exercises.forEach(entry => exercises.set(entry.id, entry));
        const row = document.createElement('li');
        row.className = 'tm-li dibs-history-row';
        row.innerHTML = historyClassCard(workout);
        row.append(widgetLink('Edit log', () => openWorkoutEditor(workout, load)));
        list.append(row);
      });
      recent.innerHTML = '<h2 class="tm-group-title">Recent workouts</h2>';
      if (!workouts.length) {
        const empty = document.createElement('p');
        empty.className = 'tm-muted tm-sm';
        empty.textContent = COPY.memberFeatures.noWorkouts;
        recent.append(empty);
        return;
      }
      const links = document.createElement('div');
      links.className = 'dibs-action-list';
      links.append(...[...exercises.values()].sort((a,b) => a.name.localeCompare(b.name)).map(historyButton));
      recent.append(list, Object.assign(document.createElement('h2'), { className: 'tm-group-title', textContent: 'Exercise history' }), links);
      hydrateHistoryInstructors(list);
    } catch (error) {
      if (!page.isClosed()) statusMessage(recent, error.message, load);
    }
  };
  load();
}

function openExercisePicker(onAdd) {
  let timer;
  let pending;
  const page = featurePage('Add exercise', () => { clearTimeout(timer); pending?.abort(); });
  page.body.innerHTML = `<div class="dibs-fields"><label>Search exercises<input type="search" maxlength="100"></label></div>
    <div data-results></div><div data-custom></div>`;
  const input = page.body.querySelector('input');
  const results = page.body.querySelector('[data-results]');
  const custom = page.body.querySelector('[data-custom]');
  async function search() {
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    const q = input.value.trim();
    statusMessage(results, 'Searching exercises…');
    custom.replaceChildren();
    try {
      const { exercises } = await memberRequest('exercises', { query: { q }, signal: controller.signal });
      if (controller.signal.aborted) return;
      const byMuscle = new Map();
      const ordered = [...exercises].sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of ordered) {
        const muscle = entry.custom ? 'Your exercises' : entry.primaryMuscle || 'Other exercises';
        if (!byMuscle.has(muscle)) byMuscle.set(muscle, []);
        byMuscle.get(muscle).push(entry);
      }
      results.replaceChildren(...[...byMuscle].sort(([a], [b]) => a.localeCompare(b)).map(([muscle, entries]) => {
        const category = document.createElement('section');
        const title = document.createElement('h2');
        title.className = 'tm-group-title';
        title.textContent = muscle.charAt(0).toUpperCase() + muscle.slice(1);
        category.className = 'dibs-exercise-category';
        category.append(title, ...entries.map(entry => widgetLink(entry.name, () => { onAdd(entry); page.close(); })));
        return category;
      }));
      if (!exercises.length) statusMessage(results, 'No matching exercises.');
      if (q && !exercises.some(e => [e.name, ...(e.aliases || [])].some(name => name.toLowerCase() === q.toLowerCase().replace(/\s+/g, ' ')))) {
        const add = widgetLink(`Create “${q}”`, async () => {
          add.disabled = true;
          try {
            const entry = await memberRequest('exercises/custom', { method: 'POST', body: { name: q } });
            if (!page.isClosed()) { onAdd(entry); page.close(); }
          } catch (error) {
            if (!page.isClosed()) statusMessage(custom, error.message, search);
          }
        });
        custom.append(add);
      }
    } catch (error) {
      if (!controller.signal.aborted) statusMessage(results, error.message, search);
    }
  }
  input.oninput = () => {
    clearTimeout(timer);
    pending?.abort();
    custom.replaceChildren();
    statusMessage(results, 'Searching exercises…');
    timer = setTimeout(search, 250);
  };
  search();
}

function exerciseFields(entry) {
  const hint = entry.hint || {};
  const hintAttr = (value) => value == null ? '' : `placeholder="${esc(value)}"`;
  return `<fieldset class="dibs-exercise">
    <legend>${esc(entry.name)}</legend>
    <div class="dibs-fields dibs-exercise-controls">
      <label>Weight<input type="number" min="0" max="10000" step="any" name="weight" value="${esc(entry.weight ?? '')}" ${hintAttr(hint.weight)}></label>
      <label>Unit<select name="unit"><option value="kg">kg</option><option value="lb">lb</option></select></label>
      <label data-detail>Sets<input type="number" min="1" max="1000" name="sets" value="${esc(entry.sets ?? '')}" ${hintAttr(hint.sets)}></label>
      <label data-detail>Reps<input type="number" min="1" max="1000" name="reps" value="${esc(entry.reps ?? '')}" ${hintAttr(hint.reps)}></label>
      <button class="tm-btn dibs-icon-button" type="button" data-remove aria-label="Remove ${esc(entry.name)}">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
      </button>
    </div>
    <input type="hidden" name="effort" value="${esc(entry.effort ?? '')}">
    <div class="dibs-effort-control">
      <span>Effort</span>
      <div class="dibs-effort-scale" role="group" aria-label="Effort">
        ${efforts.slice(1).map((_, index) => {
          const value = index + 1;
          return `<button class="effort-${value}" data-effort="${value}" type="button" aria-label="${effortText(value)}" title="${effortText(value)}" aria-pressed="${entry.effort === value}">${value}</button>`;
        }).join('')}
      </div>
      ${entry.effort === 0 ? '<small class="tm-muted" data-legacy-effort>Saved effort: 0</small>' : ''}
    </div>
    ${entry.hint ? `<p class="tm-muted tm-sm">Previous: ${[hint.weight == null ? '' : weightText(hint.weight, hint.unit), hint.effort == null ? '' : effortText(hint.effort), hint.sets == null ? '' : `${hint.sets} sets`, hint.reps == null ? '' : `${hint.reps} reps`].filter(Boolean).map(esc).join(' · ') || 'No recorded values'}</p>` : ''}
    <div class="dibs-action-list" data-actions></div>
  </fieldset>`;
}

export function openWorkoutEditor(source, onSaved) {
  const page = featurePage(source.id ? 'Edit workout' : 'Log workout');
  async function load() {
    statusMessage(page.body, 'Loading workout…');
    try {
      const { workout, suggestion } = source.id
        ? { workout: await memberRequest(`workouts/${encodeURIComponent(source.id)}`) }
        : await memberRequest('workouts/class', { query: { gymId: source.gymId, bookingId: source.bookingId } });
      if (page.isClosed()) return;
      page.setTitle(workout ? 'Edit workout' : 'Log workout');
      const named = { ...workout, ...source };
      page.body.innerHTML = `<div class="dibs-workout-class">${historyClassCard(named, { header: true })}</div>
        <form><div class="tm-sw-row"><span class="tm-grow">Log sets and reps</span>
        ${switchHtml('detailed', !!workout?.detailed, 'Log sets and reps')}</div>
        <div data-suggestion></div><div data-exercises></div><div data-error></div>
        <div class="dibs-action-list"><button type="button" class="tm-btn" data-add>Add exercise</button>
        <button type="submit" class="tm-btn tm-btn-primary">Save workout</button></div></form>`;
      hydrateHistoryInstructors(page.body);
      const form = page.body.querySelector('form');
      const detailed = form.querySelector('[data-share-key="detailed"]');
      const exercises = form.querySelector('[data-exercises]');
      const suggestionArea = form.querySelector('[data-suggestion]');
      const added = new Map();
      const save = form.querySelector('[type=submit]');
      const toggleDetailed = () => exercises.querySelectorAll('[data-detail]').forEach(detail => {
        detail.hidden = !detailed.checked;
        detail.querySelectorAll('input').forEach(input => { input.disabled = !detailed.checked; });
      });
      const add = entry => {
        if (added.has(entry.id)) { added.get(entry.id).querySelector('input').focus(); return; }
        const template = document.createElement('template');
        template.innerHTML = exerciseFields(entry);
        const fields = template.content.firstElementChild;
        fields.querySelector('[name=unit]').value = entry.unit || 'kg';
        const effort = fields.querySelector('[name=effort]');
        const effortButtons = [...fields.querySelectorAll('[data-effort]')];
        for (const button of effortButtons) button.onclick = () => {
          effort.value = effort.value === button.dataset.effort ? '' : button.dataset.effort;
          for (const item of effortButtons) item.setAttribute('aria-pressed', String(item.dataset.effort === effort.value));
          fields.querySelector('[data-legacy-effort]')?.remove();
        };
        fields.querySelector('[data-remove]').onclick = () => {
          added.delete(entry.id);
          fields.remove();
          save.disabled = !workout && !added.size;
          form.querySelector('[data-add]').focus();
        };
        if (workout?.exercises.some(e => e.id === entry.id)) {
          const history = widgetLink('Exercise history', () => openExerciseHistory(entry));
          fields.querySelector('[data-actions]').prepend(history);
        }
        added.set(entry.id, fields);
        exercises.append(fields);
        save.disabled = false;
        toggleDetailed();
      };
      (workout?.exercises || []).forEach(add);
      save.disabled = !workout && !added.size;
      if (suggestion?.exercises.length) suggestionArea.append(
        widgetLink('Use my previous exercises', () => { suggestion.exercises.forEach(add); suggestionArea.replaceChildren(); form.querySelector('[data-add]').focus(); }),
        widgetLink('Start from scratch', () => { suggestionArea.replaceChildren(); form.querySelector('[data-add]').focus(); })
      );
      detailed.onchange = toggleDetailed;
      form.querySelector('[data-add]').onclick = () => openExercisePicker(add);
      form.onsubmit = async event => {
        event.preventDefault();
        if (save.disabled) return;
        save.disabled = true;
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
        } catch (error) {
          if (!page.isClosed()) statusMessage(form.querySelector('[data-error]'), error.message);
          save.disabled = !workout && !added.size;
        }
      };
    } catch (error) {
      if (!page.isClosed()) statusMessage(page.body, error.message, load);
    }
  }
  load();
}

function chartFor(entries, unit) {
  const values = entries.filter(e => e.unit === unit && e.weight != null).slice().reverse();
  if (!values.length) return '';
  const max = Math.max(1, ...values.map(e => e.weight));
  const points = values.map((e, index) => [values.length === 1 ? 160 : 12 + index * 296 / (values.length - 1), 104 - 88 * (e.weight / max)]);
  return `<svg class="dibs-chart" viewBox="0 0 320 116" role="img" aria-label="Recorded exercise weights in ${unit}">
    <path d="M12 104h296" stroke="var(--border)" fill="none"/>
    <polyline points="${points.map(point => point.join(',')).join(' ')}" fill="none" stroke="currentColor" stroke-width="2"/>
    ${points.map(([x,y]) => `<circle cx="${x}" cy="${y}" r="3" fill="currentColor"/>`).join('')}</svg>`;
}

function openExerciseHistory(entry) {
  const page = featurePage(entry.name);
  async function load() {
    statusMessage(page.body, 'Loading exercise history…');
    try {
      const data = await memberRequest(`workouts/exercises/${encodeURIComponent(entry.id)}`);
      if (page.isClosed()) return;
      const { entries, latestWeight, heaviestByUnit, classCount, trend } = data;
      const hasDetail = entries.some(e => e.detailed);
      const heaviest = Object.entries(heaviestByUnit);
      page.body.innerHTML = `<div class="tm-stat-tiles dibs-exercise-stats">
        <div class="tm-stat-tile"><span class="tm-stat-label">Latest weight</span><b>${latestWeight ? esc(weightText(latestWeight.weight, latestWeight.unit)) : '—'}</b></div>
        <div class="tm-stat-tile"><span class="tm-stat-label">Heaviest</span><b>${heaviest.map(([unit, weight]) => esc(weightText(weight, unit))).join(' · ') || '—'}</b></div>
        <div class="tm-stat-tile"><span class="tm-stat-label">Classes</span><b>${classCount}</b></div></div>
        ${trend ? `<p class="tm-stat-delta is-up">+${esc(weightText(Number(trend.increase.toFixed(2)), trend.unit))} versus ${esc(historyDate({ startAt: trend.baselineAt }))}</p>` : ''}
        ${heaviest.map(([unit]) => `<h2 class="tm-group-title">Weight (${esc(unit)})</h2>${chartFor(entries, unit)}`).join('')}
        ${entries.length ? `<div class="dibs-table"><table><caption>Exercise history</caption><thead><tr><th scope="col">Class</th><th scope="col">Weight</th><th scope="col">Effort</th>${hasDetail ? '<th scope="col">Sets × reps</th>' : ''}</tr></thead>
          <tbody>${entries.map(e => `<tr><td>${esc(historyDate(e))}<br>${esc(getGymShortName(e.gymId))}</td><td>${esc(weightText(e.weight,e.unit))}</td>
          <td>${e.effort == null ? '—' : `<span class="dibs-effort effort-${e.effort}">${esc(effortText(e.effort))}</span>`}</td>
          ${hasDetail ? `<td>${e.detailed ? esc(`${e.sets ?? '—'} × ${e.reps ?? '—'}`) : '—'}</td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<p class="tm-muted">No exercise history yet.</p>'}`;
    } catch (error) {
      if (!page.isClosed()) statusMessage(page.body, error.message, load);
    }
  }
  load();
}
