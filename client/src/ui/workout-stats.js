import { getGymShortName } from '../gym-context.js';
import { cleanClassName, disciplineTag, escapeHtml as esc, gymSquareChip } from './cards.js';
import { exerciseWeightChart, weightSummaryHtml } from './exercise-weight-chart.js';
import { homeCardMarkup, homeViewLink } from './home-card.js';
import { emptyState, featurePage, loadingState, memberRequest, statusMessage } from './member-features.js';
import { appendStatsCarousel } from './personal-stats.js';
import { chartCard } from './stats-charts.js';
import { ICONS } from './teams-ui.js';

const bodyParts = {
  abdominals: 'Core', abductors: 'Legs', adductors: 'Legs', biceps: 'Arms', calves: 'Legs',
  chest: 'Chest', forearms: 'Arms', glutes: 'Glutes', hamstrings: 'Legs', lats: 'Back',
  'lower back': 'Back', 'middle back': 'Back', quadriceps: 'Legs', shoulders: 'Shoulders',
  traps: 'Back', triceps: 'Arms', neck: 'Neck',
};

const focusTitle = ({ className, discipline }) => cleanClassName(className, discipline) || className;

export function mountWorkoutStats(host, openExercise) {
  host.innerHTML = homeCardMarkup('Stats');
  host.querySelector('[data-widget-action]').append(homeViewLink('All exercises', () => openAllExercises(openExercise)));
  const body = host.querySelector('[data-widget-body]');
  async function load() {
    loadingState(body, 'Loading stats', 1);
    try {
      const { classFocus } = await memberRequest('workouts/exercise-stats');
      if (!host.isConnected) return;
      body.replaceChildren();
      if (!classFocus.length) { emptyState(body, 'No confirmed strength classes in the last 90 days.'); return; }
      const slides = classFocus.map(focus => {
        const title = focusTitle(focus);
        return chartCard(title, '', `<span class="app-focus-tags">${gymSquareChip(focus.gymId)}${disciplineTag(focus.discipline || 'Strength')}</span>`, title, {
          action: `${title}, ${getGymShortName(focus.gymId)} exercise stats`,
          actionIcon: ICONS.chevron,
        });
      });
      appendStatsCarousel(body, slides, 'Class focus');
      body.querySelectorAll('.tm-chart-action').forEach((button, i) => {
        button.onclick = () => openFocus(classFocus[i], openExercise);
      });
    } catch (error) {
      if (host.isConnected) statusMessage(body, error.message, load);
    }
  }
  return load;
}

function openAllExercises(openExercise) {
  const page = featurePage('All exercises');
  async function load() {
    loadingState(page.body, 'Loading exercises');
    try {
      const { exercises } = await memberRequest('workouts/exercise-stats');
      if (page.isClosed()) return;
      page.body.replaceChildren();
      if (!exercises.length) emptyState(page.body, 'No logged exercises yet.');
      const groups = Map.groupBy(exercises, entry => bodyParts[entry.primaryMuscle] || 'Other');
      const names = [...groups.keys()].filter(name => name !== 'Other').sort();
      if (groups.has('Other')) names.push('Other');
      for (const name of names) {
        const section = document.createElement('section');
        section.className = 'tm-card dibs-exercise-group';
        section.innerHTML = homeCardMarkup(name, '<ul class="tm-list"></ul>');
        const list = section.querySelector('ul');
        for (const entry of groups.get(name).sort((a, b) => a.name.localeCompare(b.name))) {
          const row = document.createElement('li');
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'tm-li tm-li-link';
          button.innerHTML = `<span class="tm-li-title tm-grow">${esc(entry.name)}</span>${ICONS.chevron}`;
          button.onclick = () => openExercise(entry);
          row.append(button);
          list.append(row);
        }
        page.body.append(section);
      }
    } catch (error) {
      if (!page.isClosed()) statusMessage(page.body, error.message, load);
    }
  }
  load();
}

function openFocus(focus, openExercise) {
  const page = featurePage(focusTitle(focus));
  async function load() {
    loadingState(page.body, 'Loading exercise stats', 2);
    try {
      const data = await memberRequest('workouts/exercise-stats', { query: { gymId: focus.gymId, focus: focus.key } });
      if (page.isClosed()) return;
      page.body.replaceChildren();
      if (!data.exercises.length) emptyState(page.body, 'No exercises logged for these classes in the last 90 days.');
      for (const entry of data.exercises) {
        const card = document.createElement('section');
        card.className = 'home-widget tm-card dibs-workout-exercise-stat';
        const unit = entry.latestWeight?.unit;
        const figures = `<dl class="dibs-workout-weight-summary">
          <div><dt>Latest weight</dt><dd>${weightSummaryHtml(entry.latestWeight, unit)}</dd></div>
          <div><dt>Heaviest</dt><dd>${weightSummaryHtml(entry.heaviestWeight, unit)}</dd></div>
          <div><dt>Workouts</dt><dd>${entry.workoutCount}</dd></div>
        </dl>`;
        card.innerHTML = homeCardMarkup(entry.name, chartCard('Weight', '', figures + exerciseWeightChart(entry.points, unit, data), 'Weight history', { interactive: true, period: 'Last 90 days' }));
        card.querySelector('[data-widget-action]').append(homeViewLink('History', () => openExercise(entry)));
        page.body.append(card);
      }
    } catch (error) {
      if (!page.isClosed()) statusMessage(page.body, error.message, load);
    }
  }
  load();
}
