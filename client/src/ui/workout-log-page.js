import { exerciseWeightChart, weightText } from './exercise-weight-chart.js';
import { mountWorkoutStats } from './workout-stats.js';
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
const effortText = (value) => `${value} · ${efforts[value]}`;
const numberValue = (input) => input.value === '' ? null : Number(input.value);
export function openWorkoutLog() {
  const page = featurePage('Workout log');
  page.body.classList.add('dibs-workout-landing');
  const recent = document.createElement('section');
  recent.className = 'tm-card';
  const stats = document.createElement('section');
  stats.className = 'home-widget dibs-workout-stats';
  recent.innerHTML = `${teamCardHeading('Recent workouts')}<div data-recent></div>`;
  page.body.append(stats, recent);
  mountWorkoutStats(stats, openExerciseHistory)();
  const content = recent.querySelector('[data-recent]');
  const load = async () => {
    statusMessage(content, 'Loading workouts…');
    try {
      const { workouts } = await memberRequest('workouts');
      if (page.isClosed()) return;
      if (!workouts.length) {
        statusMessage(content, COPY.memberFeatures.noWorkouts);
        return;
      }
      const list = document.createElement('ul');
      list.className = 'dibs-class-list';
      for (const workout of workouts) {
        const row = document.createElement('li');
        row.append(renderLoggedClassCard(workout, { label: 'Edit log', run: () => openWorkoutEditor(workout, load) }));
        list.append(row);
      }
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
      <div class="dibs-effort-scale">
        <span class="dibs-effort-fill" aria-hidden="true"></span>
        <span class="dibs-effort-thumb" aria-hidden="true"></span>
        <div class="dibs-effort-ticks" aria-hidden="true">${efforts.slice(1).map((_, i) => `<span>${i + 1}</span>`).join('')}</div>
        <input type="range" min="1" max="5" step="1" value="${entry.effort || 1}" aria-label="Effort for ${esc(entry.name)}">
      </div>
      <button type="button" data-clear-effort>Clear effort</button>
    </div>
    ${entry.hint ? `<p class="tm-muted tm-sm">Previous: ${[hint.weight == null ? '' : weightText(hint.weight, hint.unit), hint.effort == null ? '' : effortText(hint.effort), hint.sets == null ? '' : `${hint.sets} sets`, hint.reps == null ? '' : `${hint.reps} reps`].filter(Boolean).map(esc).join(' · ') || 'No recorded values'}</p>` : ''}
    <div class="dibs-action-list" data-actions></div>
  </section>`;
}

function mountEffort(fields, effort) {
  const scale = fields.querySelector('.dibs-effort-scale');
  const slider = scale.querySelector('[type=range]');
  const descriptor = fields.querySelector('[data-effort-description]');
  const clear = fields.querySelector('[data-clear-effort]');
  const paint = () => {
    const value = effort.value;
    scale.dataset.effortValue = value;
    scale.style.setProperty('--effort-position', Math.max(0, Number(value) - 1));
    descriptor.textContent = value === '0' ? 'Saved effort 0 · Easy' : value ? effortText(Number(value)) : '';
    slider.setAttribute('aria-valuetext', descriptor.textContent || 'Unrated');
    clear.hidden = !value;
  };
  const select = () => { effort.value = slider.value; paint(); };
  slider.addEventListener('input', select);
  // Use the visible fifths for pointer input while the native range owns keyboard and assistive input.
  let touchStart;
  const selectAt = event => {
    const { left, width } = slider.getBoundingClientRect();
    const position = (event.clientX - left) / width;
    slider.value = Math.max(1, Math.min(5, 1 + Math.floor(position * 5)));
    select();
  };
  slider.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    slider.focus({ preventScroll: true });
    slider.setPointerCapture(event.pointerId);
    touchStart = event.pointerType === 'touch' ? [event.clientX, event.clientY] : null;
    if (!touchStart) selectAt(event);
  });
  slider.addEventListener('pointermove', event => {
    if (!slider.hasPointerCapture(event.pointerId)) return;
    if (touchStart) {
      const dx = Math.abs(event.clientX - touchStart[0]);
      const dy = Math.abs(event.clientY - touchStart[1]);
      if (dx < 4 || dx <= dy) return;
      touchStart = null;
    }
    selectAt(event);
  });
  slider.addEventListener('pointerup', event => {
    if (slider.hasPointerCapture(event.pointerId)) selectAt(event);
  });
  slider.addEventListener('keyup', event => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', 'Enter', ' '].includes(event.key)) select();
  });
  slider.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') event.preventDefault();
  });
  clear.onclick = () => { effort.value = ''; slider.value = '1'; paint(); slider.focus(); };
  paint();
}

function mountPreviousWorkout(host, { source, exercises }, timeZone, apply) {
  const chip = entry => `<li>${esc(entry.name)}</li>`;
  const extra = exercises.slice(3);
  const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone }).format(new Date(source.startAt));
  host.innerHTML = `<section class="tm-card dibs-previous-workout">
    <div class="tm-card-head"><h3 class="tm-card-title">Previous workouts</h3>
      <button type="button" class="tm-btn tm-btn-pill" data-apply-previous aria-label="Add all exercises from the previous workout">Add</button></div>
    <p><strong>${esc(source.className)}</strong> <time datetime="${esc(source.startAt)}">${esc(when)}</time></p>
    <ul class="dibs-previous-chips">${exercises.slice(0, 3).map(chip).join('')}</ul>
    ${extra.length ? `<div class="dibs-previous-expanded" inert><ul class="dibs-previous-chips">${extra.map(chip).join('')}</ul></div>
      <button class="tm-btn tm-btn-ghost" type="button" data-expand-previous aria-expanded="false">Show ${extra.length} more</button>` : ''}
  </section>`;
  host.querySelector('[data-apply-previous]').onclick = apply;
  const expand = host.querySelector('[data-expand-previous]');
  if (expand) expand.onclick = () => {
    const detail = host.querySelector('.dibs-previous-expanded');
    detail.inert = !detail.inert;
    expand.setAttribute('aria-expanded', String(!detail.inert));
    expand.textContent = detail.inert ? `Show ${extra.length} more` : 'Show fewer';
  };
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
        <div data-suggestion hidden></div><div class="dibs-logged-exercises" data-exercises></div><div data-error></div>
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
      const refreshSave = () => {
        save.disabled = saving || (!workout && !added.size);
        suggestionArea.hidden = added.size > 0 || !suggestion?.exercises.length;
      };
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
        mountEffort(fields, effort);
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
      if (suggestion?.exercises.length) {
        mountPreviousWorkout(suggestionArea, suggestion, named.timeZone, () => {
          suggestion.exercises.forEach(add);
          form.querySelector('[data-add]').focus();
        });
      }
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
        ${exerciseWeightChart(entries, latestWeight?.unit)}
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
