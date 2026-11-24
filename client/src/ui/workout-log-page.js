import { COPY } from '../copy.js';
import { getGymShortName } from '../gym-context.js';
import { escapeHtml } from './cards.js';
import { openClassHistory, historyClassCard, renderLoggedClassCard, historyDate, hydrateHistoryInstructors } from './class-history-page.js';
import { featurePage, memberRequest, statusMessage, widgetLink } from './member-features.js';
import { setFooter, switchHtml, teamCardHeading } from './teams-ui.js';
import { failResult, okResult, cancelResult } from './async-button.js';
import { openExercisePicker } from './exercise-picker.js';

const esc = escapeHtml;
const efforts = ['Easy', 'Light', 'Moderate', 'Challenging', 'Very challenging', 'Hard'];
const weightText = (weight, unit) => weight == null ? '—' : `${weight} ${unit}`;
const effortText = (value) => `${value} · ${efforts[value]}`;
const numberValue = (input) => input.value === '' ? null : Number(input.value);
export function openWorkoutLog() {
  const page = featurePage('Workout log');
  page.body.classList.add('dibs-workout-landing');
  const recent = document.createElement('section');
  recent.className = 'tm-card';
  const history = document.createElement('section');
  history.className = 'tm-card';
  history.hidden = true;
  recent.innerHTML = `${teamCardHeading('Recent workouts')}<div data-recent></div>`;
  history.innerHTML = `${teamCardHeading('Exercise history')}<div class="dibs-action-list"></div>`;
  page.body.append(recent, history);
  const content = recent.querySelector('[data-recent]');
  const load = async () => {
    statusMessage(content, 'Loading workouts…');
    try {
      const { workouts } = await memberRequest('workouts');
      if (page.isClosed()) return;
      if (!workouts.length) {
        history.hidden = true;
        statusMessage(content, COPY.memberFeatures.noWorkouts);
        return;
      }
      const exercises = new Map();
      const list = document.createElement('ul');
      list.className = 'dibs-class-list';
      for (const workout of workouts) {
        workout.exercises.forEach(entry => exercises.set(entry.id, entry));
        const row = document.createElement('li');
        row.append(renderLoggedClassCard(workout, { label: 'Edit log', run: () => openWorkoutEditor(workout, load) }));
        list.append(row);
      }
      const links = [...exercises.values()].sort((a, b) => a.name.localeCompare(b.name))
        .map(entry => widgetLink(entry.name, () => openExerciseHistory(entry)));
      history.querySelector('.dibs-action-list').replaceChildren(...links);
      history.hidden = !links.length;
      content.replaceChildren(list);
      hydrateHistoryInstructors(list);
    } catch (error) {
      if (!page.isClosed()) statusMessage(content, error.message, load);
    }
  };
  setFooter(page, [{ label: 'Choose a class', kind: 'primary', onClick: () => {
    openClassHistory({ pickClass: true, onSaved: load });
    return cancelResult();
  } }]);
  load();
}

function exerciseFields(entry) {
  const hint = entry.hint || {};
  const hintAttr = (value) => value == null ? '' : `placeholder="${esc(value)}"`;
  return `<section class="tm-card dibs-exercise" aria-label="${esc(entry.name)}">
    ${teamCardHeading(entry.name)}
    <button class="tm-btn tm-btn-ghost dibs-icon-button" type="button" data-remove aria-label="Remove ${esc(entry.name)}">
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
    </button>
    <div class="dibs-fields dibs-exercise-controls">
      <label>Weight<input type="number" min="0" max="10000" step="any" name="weight" value="${esc(entry.weight ?? '')}" ${hintAttr(hint.weight)}></label>
      <label>Unit<select name="unit"><option value="kg">kg</option><option value="lb">lb</option></select></label>
      <label data-detail>Sets<input type="number" min="1" max="1000" name="sets" value="${esc(entry.sets ?? '')}" ${hintAttr(hint.sets)}></label>
      <label data-detail>Reps<input type="number" min="1" max="1000" name="reps" value="${esc(entry.reps ?? '')}" ${hintAttr(hint.reps)}></label>
    </div>
    <input type="hidden" name="effort" value="${esc(entry.effort ?? '')}">
    <div class="dibs-effort-control">
      <div class="dibs-effort-caption"><span>Effort</span><output data-effort-description></output></div>
      <div class="dibs-effort-scale" role="group" aria-label="Effort">
        <span class="dibs-effort-thumb" aria-hidden="true"></span>
        ${efforts.slice(1).map((_, index) => {
          const value = index + 1;
          return `<button class="effort-${value}" data-effort="${value}" type="button" aria-label="${effortText(value)}" title="${effortText(value)}" aria-pressed="${entry.effort === value}">${value}</button>`;
        }).join('')}
      </div>
    </div>
    ${entry.hint ? `<p class="tm-muted tm-sm">Previous: ${[hint.weight == null ? '' : weightText(hint.weight, hint.unit), hint.effort == null ? '' : effortText(hint.effort), hint.sets == null ? '' : `${hint.sets} sets`, hint.reps == null ? '' : `${hint.reps} reps`].filter(Boolean).map(esc).join(' · ') || 'No recorded values'}</p>` : ''}
    <div class="dibs-action-list" data-actions></div>
  </section>`;
}

export function openWorkoutEditor(source, onSaved) {
  const page = featurePage(source.id ? 'Edit workout' : 'Log workout');
  page.body.classList.add('dibs-workout-editor');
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
        <form class="dibs-workout-form">
        <div class="tm-card"><div class="tm-sw-row"><span class="tm-grow">Log sets and reps</span>
        ${switchHtml('detailed', !!workout?.detailed, 'Log sets and reps')}</div></div>
        <div class="dibs-action-list" data-suggestion></div><div class="dibs-logged-exercises" data-exercises></div><div data-error></div>
        <button type="button" class="tm-btn tm-btn-block" data-add>Add exercise</button>
        <button type="submit" hidden tabindex="-1">Save workout</button></form>`;
      hydrateHistoryInstructors(page.body);
      const form = page.body.querySelector('form');
      const detailed = form.querySelector('[data-share-key="detailed"]');
      const exercises = form.querySelector('[data-exercises]');
      const suggestionArea = form.querySelector('[data-suggestion]');
      const added = new Map();
      const pickerState = {};
      let saving = false;
      const [save] = setFooter(page, [{ label: 'Save workout', kind: 'primary', onClick: submit }]);
      const refreshSave = () => { save.disabled = saving || (!workout && !added.size); };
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
        const scale = fields.querySelector('.dibs-effort-scale');
        const descriptor = fields.querySelector('[data-effort-description]');
        const paintEffort = () => {
          const value = effort.value;
          scale.dataset.effortValue = value;
          if (Number(value) > 0) scale.style.setProperty('--effort-position', Number(value) - 1);
          for (const button of effortButtons) button.setAttribute('aria-pressed', String(button.dataset.effort === value));
          descriptor.textContent = value === '0' ? 'Saved effort 0 · Easy' : value ? effortText(Number(value)) : '';
        };
        for (const button of effortButtons) button.onclick = () => {
          effort.value = effort.value === button.dataset.effort ? '' : button.dataset.effort;
          paintEffort();
        };
        paintEffort();
        fields.querySelector('[data-remove]').onclick = () => {
          added.delete(entry.id);
          fields.remove();
          refreshSave();
          form.querySelector('[data-add]').focus();
        };
        if (workout?.exercises.some(e => e.id === entry.id)) {
          const history = widgetLink('Exercise history', () => openExerciseHistory(entry));
          fields.querySelector('[data-actions]').prepend(history);
        }
        added.set(entry.id, fields);
        exercises.append(fields);
        refreshSave();
        toggleDetailed();
      };
      (workout?.exercises || []).forEach(add);
      refreshSave();
      if (suggestion?.exercises.length) suggestionArea.append(
        widgetLink('Use my previous exercises', () => { suggestion.exercises.forEach(add); suggestionArea.replaceChildren(); form.querySelector('[data-add]').focus(); }),
        widgetLink('Start from scratch', () => { suggestionArea.replaceChildren(); form.querySelector('[data-add]').focus(); })
      );
      detailed.onchange = toggleDetailed;
      form.querySelector('[data-add]').onclick = () => openExercisePicker(add, pickerState);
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
