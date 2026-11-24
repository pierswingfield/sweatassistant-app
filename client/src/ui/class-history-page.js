import { COPY } from '../copy.js';
import { DateTime } from 'luxon';
import { getGymShortName } from '../gym-context.js';
import { disciplineTag, escapeHtml, gymSquareChip } from './cards.js';
import { renderHomeFavouriteCard } from './home.js';
import { instructorAvatar } from './tooltips.js';
import { loadMetadata } from './timetable.js';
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

export function historyClassCard(row, { header = false, status = false } = {}) {
  const name = escapeHtml(row.className || row.name || 'Class');
  const instructor = row.instructorName;
  const photo = instructor && instructorAvatar(instructor, row.gymId, row.instructorPhoto, { size: 36, lazy: !header });
  const title = header ? `<h2 class="tm-li-title">${name}</h2>` : `<span class="tm-li-title">${name}</span>`;
  return `<div class="dibs-class-card">
    <div class="dibs-class-gym">${gymSquareChip(row.gymId)}</div>
    <div class="dibs-class-detail">
      ${row.discipline ? disciplineTag(row.discipline) : ''}
      ${title}
      <span class="tm-li-sub">${escapeHtml(historyDate(row))}</span>
      ${row.locationName ? `<span class="tm-li-sub">${escapeHtml(row.locationName)}</span>` : ''}
      ${status ? `<span class="dibs-class-status">${escapeHtml(statuses[row.status] || '')}</span>` : ''}
    </div>
    ${instructor ? `<figure class="ab-card-figure dibs-class-instructor">
      <span class="dibs-instructor-avatar" data-gym-id="${escapeHtml(row.gymId)}" aria-hidden="true">${escapeHtml(instructor.trim().slice(0, 1).toUpperCase())}${photo || ''}</span>
      <figcaption>${escapeHtml(instructor)}</figcaption>
    </figure>` : ''}
  </div>`;
}

export function hydrateHistoryInstructors(host) {
  const pendingAvatars = host.querySelectorAll('.dibs-instructor-avatar:not(:has(img)), .dibs-class-list .home-favourite-initial[data-gym-id]');
  if (!pendingAvatars.length) return;
  loadMetadata(false, { quiet: true }).then(() => {
    for (const avatar of pendingAvatars) {
      if (!avatar.isConnected || avatar.querySelector('img')) continue;
      const name = avatar.nextElementSibling?.textContent;
      const native = avatar.classList.contains('home-favourite-initial');
      const photo = instructorAvatar(name, avatar.dataset.gymId, null, native
        ? { size: 128, lazy: true, cls: 'home-favourite-avatar' }
        : { size: 36, lazy: true });
      if (photo) avatar.insertAdjacentHTML(native ? 'afterend' : 'beforeend', photo);
      if (photo && native) avatar.remove();
    }
  });
}

export function renderLoggedClassCard(row, { label, run, showStatus = false }) {
  const event = {
    gymId: row.gymId, name: row.className || row.name, discipline: row.discipline,
    startAt: row.startAt, timeZone: row.timeZone,
    instructors: row.instructorName ? [{ name: row.instructorName, thumbUrl: row.instructorPhoto }] : [],
  };
  const detail = [showStatus ? statuses[row.status] : null, row.locationName].filter(Boolean).join(' · ');
  const dateLabel = historyDate(row);
  const title = `${label}: ${event.name || 'Class'}, ${dateLabel}`;
  const card = renderHomeFavouriteCard(event, () => ({ label, variant: 'success', title, run }), null, {
    dateLabel, status: { kind: 'unknown', label: detail },
  });
  const initial = card.querySelector('.home-favourite-initial');
  if (initial && row.instructorName) initial.dataset.gymId = row.gymId;
  return card;
}

export function openClassHistory({ pickClass = false, onSaved } = {}) {
  let pending;
  const page = featurePage(pickClass ? 'Choose a class' : 'Class history', () => pending?.abort());
  const statusOptions = Object.entries(statuses)
    .filter(([id]) => !pickClass || eligible({ status: id }))
    .map(([id, label]) => option(id, label)).join('');
  page.body.innerHTML = `<div class="dibs-fields dibs-history-filters">
    <label>Gym<select data-gym>${option('', 'All gyms')}</select></label>
    <label>Status<select data-status>${option('', pickClass ? 'All eligible classes' : 'All statuses')}${statusOptions}</select></label>
    </div><div data-coverage></div><ul class="${pickClass ? 'dibs-class-list' : 'tm-list dibs-history-list'}"></ul><div data-loading></div>`;
  const gym = page.body.querySelector('[data-gym]');
  const status = page.body.querySelector('[data-status]');
  if (pickClass) status.value = 'attended';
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
        memberRequest('history/all', { query: { cursor, gymId: gym.value, status: status.value }, signal: controller.signal }),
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
        if (pickClass) {
          li.append(renderLoggedClassCard(row, {
            label: 'Choose', showStatus: true, run: button => edit(row, button),
          }));
          list.append(li);
          return;
        }
        li.className = 'tm-li dibs-history-row';
        li.innerHTML = historyClassCard(row, { status: true });
        if (eligible(row)) {
          const button = document.createElement('button');
          button.className = 'tm-btn tm-btn-pill';
          button.type = 'button';
          button.textContent = logged.has(historyKey(row)) ? 'Edit log' : 'Log';
          button.onclick = () => edit(row, button);
          li.append(button);
        }
        list.append(li);
      });
      hydrateHistoryInstructors(list);
      cursor = data.nextCursor;
      loading.replaceChildren();
      if (!list.children.length) {
        const attendedOnly = pickClass && status.value === 'attended';
        statusMessage(loading, attendedOnly
          ? COPY.memberFeatures.noConfirmedAttendance
          : cursor ? 'Keep looking in older classes.' : 'No classes match these filters.');
        if (attendedOnly) {
          const broaden = document.createElement('button');
          broaden.type = 'button';
          broaden.className = 'tm-btn';
          broaden.textContent = COPY.memberFeatures.showUnconfirmedAttendance;
          broaden.onclick = () => { status.value = 'unconfirmed'; load(); };
          loading.append(broaden);
        }
      }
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
  status.onchange = () => load();
  load();
  return page;
}
