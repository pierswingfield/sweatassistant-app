import { escapeHtml as esc } from '../escape-html.js';

export const weightText = (weight, unit) => weight == null ? '—' : `${weight} ${unit}`;
const DAY = 86400000;
const KG_PER_LB = 0.45359237;
const formatWeight = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const axisDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

function weightInUnit(entry, unit) {
  if (entry.unit === unit) return entry.weight;
  const kg = entry.weightKg ?? entry.weight * (entry.unit === 'lb' ? KG_PER_LB : 1);
  return kg / (unit === 'lb' ? KG_PER_LB : 1);
}

export function weightSummaryHtml(entry, unit) {
  if (!entry) return '—';
  const original = esc(weightText(entry.weight, entry.unit));
  if (entry.unit === unit) return original;
  const normalized = esc(weightText(formatWeight.format(weightInUnit(entry, unit)), unit));
  return `<span title="${original}"><span aria-hidden="true">≈ ${normalized}</span><span class="u-visually-hidden">About ${normalized}, recorded as ${original}</span></span>`;
}

export function exerciseWeightChart(entries, unit = 'kg', { days = 90, asOf = new Date().toISOString() } = {}) {
  const end = Date.parse(asOf);
  const start = end - days * DAY;
  const range = `${axisDate.format(start)} – ${axisDate.format(end)}`;
  const points = entries.flatMap(entry => {
    const time = Date.parse(entry.startAt);
    if (entry.weight == null || !(time >= start && time <= end)) return [];
    return [{ ...entry, time, value: weightInUnit(entry, unit) }];
  }).sort((a, b) => a.time - b.time);
  if (!points.length) return `<p class="tm-muted tm-sm">No weights recorded in the last ${days} days (${esc(range)}).</p>`;

  const max = Math.max(1, ...points.map(p => p.value));
  const power = 10 ** Math.floor(Math.log10(max / 3));
  const step = ([1, 2, 5, 10].find(n => n * power >= max / 3) ?? 10) * power;
  const top = step * 3;
  const x = time => 48 + (time - start) / (end - start) * 257;
  const y = value => 114 - value / top * 96;
  const labels = [0, 1, 2, 3].map(i => `<path d="M48 ${y(i * step)}H305"/><text x="42" y="${y(i * step) + 4}" text-anchor="end">${formatWeight.format(i * step)}</text>`).join('');
  return `<svg class="dibs-chart" aria-hidden="true" viewBox="0 0 320 142">
    <g class="dibs-chart-axes">${labels}<path d="M48 18V114"/>
    <text x="42" y="10" text-anchor="end">${esc(unit)}</text>
    <text x="48" y="134">${esc(axisDate.format(start))}</text>
    <text x="177" y="134" text-anchor="middle">${esc(axisDate.format((start + end) / 2))}</text>
    <text x="305" y="134" text-anchor="end">${esc(axisDate.format(end))}</text></g>
    ${points.length > 1 ? `<polyline points="${points.map(p => `${x(p.time)},${y(p.value)}`).join(' ')}" fill="none" stroke="currentColor" stroke-width="2"/>` : ''}
    ${points.map(p => `<circle cx="${x(p.time)}" cy="${y(p.value)}" r="3.25" fill="currentColor"/>`).join('')}
  </svg>
  <div class="u-visually-hidden"><p>Weight in ${esc(unit)} over ${days} days, ${esc(range)}.</p>
    <ul>${points.map(p => {
      const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: p.timeZone }).format(p.time);
      return `<li>${esc(date)}: ${esc(weightText(p.weight, p.unit))}${p.unit !== unit ? ` (about ${formatWeight.format(p.value)} ${esc(unit)})` : ''}</li>`;
    }).join('')}</ul>
  </div>`;
}
