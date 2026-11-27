import { getGymShortName } from '../gym-context.js';
import { cleanClassName, escapeHtml as esc, gymSquareChip } from './cards.js';
import { exerciseStatsCardHtml } from './exercise-stats-card.js';
import { weightText } from './exercise-weight-chart.js';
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

const KG_PER_LB = 0.45359237;
const kgOf = point => point.weightKg ?? point.weight * (point.unit === 'lb' ? KG_PER_LB : 1);

/** This calendar month's best weight per exercise, most-trained first (device month, like personal stats). */
export function topLiftsThisMonth(exercises, now = new Date()) {
  const month = `${now.getFullYear()}-${now.getMonth()}`;
  const inMonth = point => { const d = new Date(point.startAt); return `${d.getFullYear()}-${d.getMonth()}` === month; };
  return exercises.flatMap(entry => {
    const points = (entry.points || []).filter(p => p.weight != null && inMonth(p));
    if (!points.length) return [];
    const best = points.reduce((a, b) => (kgOf(b) > kgOf(a) ? b : a));
    return [{ name: entry.name, weight: best.weight, unit: best.unit, sessions: points.length }];
  }).sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name));
}

function focusSlides(host, classFocus, openExercise) {
  const shown = classFocus.filter(focus => focus.loggedCount > 0);
  if (!shown.length) return;
  const section = document.createElement('section');
  section.className = 'home-widget app-feature-section';
  section.innerHTML = homeCardMarkup('By class type');
  const body = section.querySelector('[data-widget-body]');
  const slides = shown.map(focus => {
    // The gym-configured focus label ("Chest, back & arms") is short enough for a compact card;
    // the full class name stays the focus page's title.
    const title = focus.label || focusTitle(focus);
    const count = `${focus.loggedCount} ${focus.loggedCount === 1 ? 'workout' : 'workouts'}`;
    return chartCard(title, '', `<span class="app-focus-tags">${gymSquareChip(focus.gymId)}</span>`, title, {
      action: `${title}, ${getGymShortName(focus.gymId)}, ${count}. Exercise stats`,
      actionIcon: ICONS.chevron,
    });
  });
  appendStatsCarousel(body, slides, 'By class type');
  // Several compact cards per swipe (2 + a peek on a phone), so the dots add nothing.
  body.querySelector('.tm-stats-carousel')?.classList.add('app-focus-carousel');
  body.querySelector('.tm-stats-dots')?.classList.add('app-focus-dots');
  body.querySelectorAll('.tm-chart-action').forEach((button, i) => {
    const sub = document.createElement('span');
    sub.className = 'tm-li-sub app-focus-count';
    sub.textContent = `${shown[i].loggedCount} ${shown[i].loggedCount === 1 ? 'workout' : 'workouts'}`;
    button.querySelector('.tm-chart-title').after(sub);
    button.onclick = () => openFocus(shown[i], openExercise);
  });
  host.append(section);
}

/** Workout log landing: one compact "Top lifts this month" row that opens All exercises. */
export function mountWorkoutStats(host, openExercise) {
  host.innerHTML = homeCardMarkup('Stats');
  host.querySelector('[data-widget-action]').append(homeViewLink('All exercises', () => openAllExercises(openExercise)));
  const body = host.querySelector('[data-widget-body]');
  async function load() {
    loadingState(body, 'Loading stats', 1);
    try {
      const { exercises } = await memberRequest('workouts/exercise-stats');
      if (!host.isConnected) return;
      const top = topLiftsThisMonth(exercises);
      const summary = top.slice(0, 2).map(lift => `${lift.name} ${weightText(lift.weight, lift.unit)}`).join(' · ')
        || (exercises.length ? 'No weights logged this month' : 'Log a class to see your lifts');
      const list = document.createElement('div');
      list.className = 'tm-list';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tm-li tm-li-link app-top-lifts';
      button.innerHTML = `<span class="tm-grow tm-min0"><span class="tm-li-title">Top lifts this month</span><span class="tm-li-sub">${esc(summary)}</span></span>${ICONS.chevron}`;
      button.setAttribute('aria-label', `Top lifts this month: ${summary}. Open All exercises`);
      button.onclick = () => openAllExercises(openExercise);
      list.append(button);
      body.replaceChildren(list);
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
      const { exercises, classFocus } = await memberRequest('workouts/exercise-stats');
      if (page.isClosed()) return;
      page.body.replaceChildren();
      if (!exercises.length) { emptyState(page.body, 'No logged exercises yet.'); return; }
      focusSlides(page.body, classFocus, openExercise);
      const groups = Map.groupBy(exercises, entry => bodyParts[entry.primaryMuscle] || 'Other');
      const names = [...groups.keys()].filter(name => name !== 'Other').sort();
      if (groups.has('Other')) names.push('Other');
      for (const name of names) {
        const section = document.createElement('section');
        section.className = 'home-widget app-feature-section';
        section.innerHTML = homeCardMarkup(name, '<ul class="tm-list app-past-list"></ul>');
        const list = section.querySelector('ul');
        for (const entry of groups.get(name).sort((a, b) => a.name.localeCompare(b.name))) {
          const row = document.createElement('li');
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'tm-li tm-li-link';
          const count = `${entry.workoutCount} ${entry.workoutCount === 1 ? 'workout' : 'workouts'}`;
          button.innerHTML = `<span class="tm-grow tm-min0"><span class="tm-li-title">${esc(entry.name)}</span><span class="tm-li-sub">${esc(count)}</span></span>${ICONS.chevron}`;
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
        const unit = entry.latestWeight?.unit;
        const host = document.createElement('div');
        host.innerHTML = exerciseStatsCardHtml({
          title: entry.name, latest: entry.latestWeight, heaviest: entry.heaviestWeight, unit,
          count: entry.workoutCount, countLabel: entry.workoutCount === 1 ? 'Workout' : 'Workouts',
          points: entry.points, asOf: data.asOf,
        });
        const card = host.firstElementChild;
        const title = card.querySelector('.tm-chart-title');
        title.classList.add('app-exercise-stats-head');
        const link = homeViewLink('History', () => openExercise(entry));
        link.setAttribute('aria-label', `${entry.name} history`);
        title.append(link);
        page.body.append(card);
      }
    } catch (error) {
      if (!page.isClosed()) statusMessage(page.body, error.message, load);
    }
  }
  load();
}
