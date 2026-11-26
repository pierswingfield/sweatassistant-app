import { getGymPresentation, getGymShortName } from '../gym-context.js';
import { cleanClassName, disciplineTag, escapeHtml as esc, gymLogoPlate } from './cards.js';
import { exerciseWeightChart, weightSummaryHtml } from './exercise-weight-chart.js';
import { homeCardMarkup, homeViewLink } from './home-card.js';
import { featurePage, memberRequest, statusMessage } from './member-features.js';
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
    statusMessage(body, 'Loading stats…');
    try {
      const { classFocus } = await memberRequest('workouts/exercise-stats');
      if (!host.isConnected) return;
      const gyms = Map.groupBy(classFocus, focus => focus.gymId);
      body.replaceChildren();
      if (!gyms.size) statusMessage(body, 'No confirmed strength classes in the last 90 days.');
      for (const [gymId, focuses] of gyms) {
        const gym = document.createElement('section');
        gym.className = 'home-widget dibs-workout-gym';
        const gymName = getGymShortName(gymId);
        gym.innerHTML = homeCardMarkup(gymName);
        if (getGymPresentation(gymId)) gym.querySelector('.home-widget-title').innerHTML = gymLogoPlate(gymId);
        const slides = focuses.map(focus => {
          const title = focusTitle(focus);
          return chartCard(title, '', disciplineTag(focus.discipline || 'Strength'), title, {
            action: `${title}, ${gymName} exercise stats`,
            actionIcon: ICONS.chevron,
          });
        });
        const railHost = gym.querySelector('[data-widget-body]');
        body.append(gym);
        appendStatsCarousel(railHost, slides, gymName);
        railHost.querySelectorAll('.tm-chart-action').forEach((button, i) => {
          button.onclick = () => openFocus(focuses[i], openExercise);
        });
      }
    } catch (error) {
      if (host.isConnected) statusMessage(body, error.message, load);
    }
  }
  return load;
}

function openAllExercises(openExercise) {
  const page = featurePage('All exercises');
  async function load() {
    statusMessage(page.body, 'Loading exercises…');
    try {
      const { exercises } = await memberRequest('workouts/exercise-stats');
      if (page.isClosed()) return;
      page.body.replaceChildren();
      if (!exercises.length) statusMessage(page.body, 'No logged exercises yet.');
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
    statusMessage(page.body, 'Loading exercise stats…');
    try {
      const data = await memberRequest('workouts/exercise-stats', { query: { gymId: focus.gymId, focus: focus.key } });
      if (page.isClosed()) return;
      page.body.replaceChildren();
      if (!data.exercises.length) statusMessage(page.body, 'No exercises logged for these classes in the last 90 days.');
      for (const entry of data.exercises) {
        const card = document.createElement('section');
        card.className = 'home-widget dibs-workout-gym dibs-workout-exercise-stat';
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
