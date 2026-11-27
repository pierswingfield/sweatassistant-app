import { escapeHtml as esc } from '../escape-html.js';
import { exerciseWeightChart, weightText } from './exercise-weight-chart.js';
import { chartCard } from './stats-charts.js';

const KG_PER_LB = 0.45359237;
const figure = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

function inUnit(reading, unit) {
  if (reading.unit === unit) return reading.weight;
  const kg = reading.weightKg ?? reading.weight * (reading.unit === 'lb' ? KG_PER_LB : 1);
  return kg / (unit === 'lb' ? KG_PER_LB : 1);
}

/** A hero weight: the number large, the unit small; a converted figure is marked ≈ with the original for SR. */
function weightFigure(reading, unit) {
  if (!reading) return '<span class="tm-stat-big">—</span>';
  const shown = unit || reading.unit;
  const converted = reading.unit !== shown;
  const value = figure.format(inUnit(reading, shown));
  const original = weightText(reading.weight, reading.unit);
  return `<span class="tm-stat-big" title="${esc(original)}"><span aria-hidden="true">${converted ? '≈' : ''}${esc(value)}<small>${esc(shown)}</small></span><span class="u-visually-hidden">${converted ? `About ${esc(value)} ${esc(shown)}, recorded as ${esc(original)}` : esc(original)}</span></span>`;
}

/**
 * The ONE exercise stats card (focus pages and Exercise history): a chartCard holding three
 * .tm-stat-tiles (latest, heaviest, count) above the 90-day weight chart.
 */
export function exerciseStatsCardHtml({ title, latest, heaviest, count, countLabel, points, unit, asOf, trend = '' }) {
  const tiles = `<div class="tm-stat-tiles app-exercise-tiles">
    <div class="tm-stat-tile">${weightFigure(latest, unit)}<span class="tm-stat-label">Latest</span></div>
    <div class="tm-stat-tile">${weightFigure(heaviest, unit)}<span class="tm-stat-label">Heaviest</span></div>
    <div class="tm-stat-tile"><span class="tm-stat-big">${esc(count)}</span><span class="tm-stat-label">${esc(countLabel)}</span></div>
  </div>${trend}`;
  const html = chartCard(title, '', tiles + exerciseWeightChart(points, unit, asOf ? { asOf } : {}), `${title}, weight history`, { interactive: true, period: 'Last 90 days' });
  return html.replace('class="tm-chart"', 'class="tm-chart app-exercise-stats"');
}
