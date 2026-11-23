import { COPY } from '../copy.js';
import { DateTime } from 'luxon';
import { getGymShortName } from '../gym-context.js';
import { escapeHtml, gymSquareChip } from './cards.js';
import { featurePage, memberRequest, statusMessage } from './member-features.js';

const statuses = {
  attended: 'Attended', unconfirmed: 'Attendance unconfirmed', cancelled: 'Cancelled',
  'late-cancel': 'Late cancellation', 'no-show': 'No-show', 'class-cancelled': 'Class cancelled',
};
const historyKey = row => JSON.stringify([row.gymId, row.eventId ? `e:${row.eventId}` : `b:${row.bookingId}`]);
const eligible = (row) => ['attended', 'unconfirmed'].includes(row.status);
const option = (value, label) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;
const coverageCopy = {
  pending: 'History is syncing', failed: 'History refresh failed', stale: 'History may be out of date', disabled: 'Gym unavailable',
};

export function historyDate({ startAt, timeZone }) {
  const date = DateTime.fromISO(startAt, { setZone: true });
  return (timeZone ? date.setZone(timeZone) : date).toFormat("ccc d LLL yyyy '·' HH:mm");
}

export function openClassHistory({ pickClass = false, onSaved } = {}) {
  let pending;
  const page = featurePage(pickClass ? 'Choose a class' : 'Class history', () => pending?.abort());
  page.body.innerHTML = `<div class="dibs-fields">
    <label>Gym<select data-gym>${option('', 'All gyms')}</select></label>
    ${pickClass ? '' : `<label>Status<select data-status>${option('', 'All statuses')}${Object.entries(statuses).map(([id, label]) => option(id, label)).join('')}</select></label>`}
    </div><div data-coverage></div><ul class="tm-list dibs-history-list"></ul><div data-loading></div>`;
  const gym = page.body.querySelector('[data-gym]');
  const status = page.body.querySelector('[data-status]');
  const list = page.body.querySelector('ul');
  const loading = page.body.querySelector('[data-loading]');
  const coverage = page.body.querySelector('[data-coverage]');
  let cursor = null;
  let logged = new Set();
  const edit = async (row, button) => {
    button.disabled = true;
    try {
      const { openWorkoutEditor } = await import('./workout-log-page.js');
      if (!page.isClosed()) openWorkoutEditor(row, saved => {
        logged.add(historyKey(row));
        if (!pickClass) button.textContent = COPY.memberFeatures.editLog;
        onSaved?.(saved);
      });
    } catch (error) {
      if (!page.isClosed()) statusMessage(loading, error.message, () => edit(row, button));
    } finally { button.disabled = false; }
  };

  const load = async (append = false) => {
    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    if (!append) { cursor = null; list.replaceChildren(); }
    statusMessage(loading, 'Loading classes…');
    try {
      const [data, workouts] = await Promise.all([
        memberRequest('history/all', { query: { cursor, gymId: gym.value, status: status?.value }, signal: controller.signal }),
        append ? null : memberRequest('workouts', { signal: controller.signal }).catch(() => null),
      ]);
      if (controller.signal.aborted || page.isClosed()) return;
      if (workouts) logged = new Set(workouts.workouts.map(w => JSON.stringify([w.gymId, w.classKey])));
      const selected = gym.value;
      gym.innerHTML = option('', 'All gyms') + data.coverage.map(({ gymId }) => option(gymId, getGymShortName(gymId))).join('');
      gym.value = selected;
      coverage.replaceChildren(...data.coverage.filter(g => !selected || selected === g.gymId).flatMap(g => {
        const message = g.reconnect ? 'Reconnect to refresh history' : coverageCopy[g.state] || (g.limited ? 'Partial history' : '');
        if (!message) return [];
        const line = document.createElement('p');
        line.className = 'tm-muted tm-sm';
        line.textContent = `${getGymShortName(g.gymId)} · ${message}`;
        return [line];
      }));
      data.history.filter(row => !pickClass || eligible(row)).forEach(row => {
        const li = document.createElement('li');
        li.className = 'tm-li dibs-history-row';
        li.innerHTML = `<span>${gymSquareChip(row.gymId)}</span><div class="tm-grow tm-min0">
          <span class="tm-li-title">${escapeHtml(row.name)}</span>
          <span class="tm-li-sub">${[getGymShortName(row.gymId), row.locationName, row.instructorName].filter(Boolean).map(escapeHtml).join(' · ')}</span>
          <span class="tm-li-sub">${escapeHtml(historyDate(row))}</span>
          <span class="tm-li-sub">${escapeHtml(statuses[row.status])}</span></div>`;
        if (eligible(row)) {
          const button = document.createElement('button');
          button.className = 'tm-btn tm-btn-pill';
          button.type = 'button';
          button.textContent = pickClass ? 'Choose' : logged.has(historyKey(row)) ? 'Edit log' : 'Log';
          button.onclick = () => edit(row, button);
          li.append(button);
        }
        list.append(li);
      });
      cursor = data.nextCursor;
      loading.replaceChildren();
      if (!list.children.length) statusMessage(loading, cursor ? 'Keep looking in older classes.' : 'No classes match these filters.');
      if (cursor) {
        const older = document.createElement('button');
        older.className = 'tm-btn';
        older.type = 'button';
        older.textContent = COPY.memberFeatures.loadOlderClasses;
        older.onclick = () => load(true);
        loading.append(older);
      }
    } catch (error) {
      if (!controller.signal.aborted && !page.isClosed()) statusMessage(loading, error.message, () => load(append));
    }
  };
  gym.onchange = () => load();
  if (status) status.onchange = () => load();
  load();
  return page;
}
