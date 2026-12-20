import { COPY } from '../copy.js';
import { DateTime } from 'luxon';
import { getGymShortName } from '../gym-context.js';
import { cleanClassName, escapeHtml, gymSquareChip } from './cards.js';
import { emptyState, featurePage, loadingState, memberRequest, statusMessage } from './member-features.js';
import { ICONS } from './teams-ui.js';

const statuses = {
  attended: 'Attended', unconfirmed: 'Attendance unconfirmed', cancelled: 'Cancelled',
  'late-cancel': 'Late cancellation', 'no-show': 'No-show', 'class-cancelled': 'Class cancelled',
};
const historyKey = row => JSON.stringify([row.gymId, row.eventId ? `e:${row.eventId}` : `b:${row.bookingId}`]);
const eligible = (row) => ['attended', 'unconfirmed'].includes(row.status);
const option = (value, label) => `<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`;
const coverageCopy = {
  pending: 'History is syncing', failed: "Couldn't refresh your history. Try again.", stale: 'History may be out of date', disabled: 'Gym unavailable',
};
// States that need the member to do something get a warning glyph; a sync in progress stays a plain grey line.
const needsAttention = new Set(['failed', 'stale', 'disabled']);
const statusTone = { attended: 'ok', unconfirmed: 'warn', 'late-cancel': 'warn', 'no-show': 'warn' };
const svgIcon = body => `<svg class="app-past-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const WARN_ICON = svgIcon('<path d="M12 3 2.5 20h19z"/><path d="M12 10v4"/><path d="M12 17.5v.01"/>');
const OK_ICON = svgIcon('<path d="m5 12.5 5 5 9-10"/>');
const DOT_ICON = svgIcon('<circle cx="12" cy="12" r="3"/>');

export function historyDate({ startAt, timeZone }) {
  const date = DateTime.fromISO(startAt, { setZone: true });
  return (timeZone ? date.setZone(timeZone) : date).toFormat("ccc d LLL yyyy '·' HH:mm");
}

const yearOf = date => date.toFormat('yyyy');

/** Day and time of a past class in the CLASS's zone (AGENTS.md: never a bare Date). */
export function pastClassWhen({ startAt, timeZone }) {
  const raw = DateTime.fromISO(startAt, { setZone: true });
  const date = timeZone ? raw.setZone(timeZone) : raw;
  const now = timeZone ? DateTime.now().setZone(timeZone) : DateTime.now();
  return {
    day: date.toFormat(yearOf(date) === yearOf(now) ? 'ccc d LLL' : 'd LLL yy'),
    time: date.toFormat('HH:mm'),
    iso: startAt,
  };
}

/** The class name every workout surface shows: discipline prefix dropped, shouting calmed. */
export const pastClassName = row => cleanClassName(row.className || row.name || '', row.discipline) || row.className || row.name || 'Class';

/**
 * One compact past-class row (the Teams week-row anatomy): gym chip, day/time column,
 * cleaned class name over instructor and detail, then an optional trailing slot.
 * Used by Class history, Choose a class, Recently logged workouts and the workout editor header.
 */
export function pastClassRowHtml(row, { status = false, trailing = '', heading = false } = {}) {
  const when = pastClassWhen(row);
  // The status is its own line (an icon and its own colour) so the instructor and studio line is never what gets cut off.
  const sub = [row.instructorName, row.locationName].filter(Boolean).join(' · ');
  const tone = statusTone[row.status] || 'plain';
  const statusLine = status && statuses[row.status]
    ? `<span class="app-past-status is-${tone}">${tone === 'ok' ? OK_ICON : tone === 'warn' ? WARN_ICON : DOT_ICON}<span>${escapeHtml(statuses[row.status])}</span></span>` : '';
  const tag = heading ? 'h2' : 'span';
  return `<span class="tm-workout-gym">${gymSquareChip(row.gymId)}</span>
    <time class="tm-workout-time app-past-when" datetime="${escapeHtml(when.iso)}"><span>${escapeHtml(when.time)}</span><small>${escapeHtml(when.day)}</small></time>
    <span class="tm-grow tm-min0 app-past-text"><${tag} class="tm-li-title app-past-name">${escapeHtml(pastClassName(row))}</${tag}>${sub ? `<span class="tm-li-sub app-past-sub">${escapeHtml(sub)}</span>` : ''}${statusLine}</span>${trailing}`;
}

/** A list item holding one past-class row. `onOpen` makes the whole row a link with a chevron. */
export function pastClassItem(row, { status = false, onOpen, label, action, logged = false } = {}) {
  const li = document.createElement('li');
  if (onOpen) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tm-li tm-li-link app-past-class';
    button.setAttribute('aria-label', `${label ? `${label}: ` : ''}${pastClassName(row)}, ${historyDate(row)}${logged ? ', logged' : ''}`);
    const badge = logged ? `<span class="app-logged-badge" title="Logged" aria-hidden="true">${ICONS.check}</span>` : '';
    button.innerHTML = pastClassRowHtml(row, { status, trailing: badge + ICONS.chevron });
    button.onclick = () => onOpen(button);
    li.append(button);
    return li;
  }
  li.className = 'tm-li app-past-class';
  li.innerHTML = pastClassRowHtml(row, { status });
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'app-btn app-btn--ghost app-btn--sm app-past-action';
    button.textContent = action.label;
    button.setAttribute('aria-label', `${action.label}: ${pastClassName(row)}, ${historyDate(row)}`);
    button.onclick = () => action.run(button);
    li.append(button);
  }
  return li;
}

export function openClassHistory({ pickClass = false, onSaved } = {}) {
  let pending;
  const page = featurePage(pickClass ? 'Choose a class' : 'Class history', () => pending?.abort());
  const statusOptions = Object.entries(statuses)
    .filter(([id]) => !pickClass || eligible({ status: id }))
    .map(([id, label]) => option(id, label)).join('');
  page.body.innerHTML = `<h2 class="app-page-title">${escapeHtml(pickClass ? 'Choose a class' : 'Class history')}</h2><div class="app-filter-fields">
    <label class="tm-field"><span class="tm-field-label">Gym</span><select class="tm-input" data-gym>${option('', 'All gyms')}</select></label>
    <label class="tm-field"><span class="tm-field-label">Status</span><select class="tm-input" data-status>${option('', pickClass ? 'All eligible' : 'All statuses')}${statusOptions}</select></label>
    </div><div data-coverage></div><ul class="tm-list app-past-list" hidden></ul><div data-loading></div>`;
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
        else if (!button.querySelector('.app-logged-badge')) button.lastElementChild.insertAdjacentHTML('beforebegin', `<span class="app-logged-badge" title="Logged" aria-hidden="true">${ICONS.check}</span>`);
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
    if (!append) { cursor = null; list.replaceChildren(); list.hidden = true; }
    loadingState(loading, 'Loading classes', append ? 1 : 4);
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
        const message = g.reconnect
          ? `${coverageCopy.stale}. ${COPY.memberFeatures.reconnectToRefresh}`
          : coverageCopy[g.state] || (g.limited ? 'Partial history' : '');
        if (!message) return [];
        const attention = g.reconnect || needsAttention.has(g.state);
        const line = document.createElement('p');
        line.className = `app-coverage-line${attention ? ' is-warn' : ''}`;
        if (attention) line.insertAdjacentHTML('afterbegin', WARN_ICON);
        const text = document.createElement('span');
        text.textContent = `${getGymShortName(g.gymId)} · ${message}`;
        line.append(text);
        return [line];
      }));
      data.history.filter(row => !pickClass || eligible(row)).forEach(row => {
        const isLogged = logged.has(historyKey(row));
        if (pickClass) {
          // Choosing is the page's one job, so the whole row is the affordance: no primary pill per row.
          list.append(pastClassItem(row, { status: true, logged: isLogged, label: isLogged ? COPY.memberFeatures.editLog : 'Log', onOpen: button => edit(row, button) }));
          return;
        }
        list.append(pastClassItem(row, {
          status: true,
          action: eligible(row) ? { label: isLogged ? COPY.memberFeatures.editLog : 'Log', run: button => edit(row, button) } : null,
        }));
      });
      list.hidden = !list.children.length;
      cursor = data.nextCursor;
      loading.replaceChildren();
      if (!list.children.length) {
        const attendedOnly = pickClass && status.value === 'attended';
        emptyState(loading, attendedOnly
          ? COPY.memberFeatures.noConfirmedAttendance
          : cursor ? 'Keep looking in older classes.' : 'No classes match these filters.',
        attendedOnly ? { label: COPY.memberFeatures.showUnconfirmedAttendance, onClick: () => { status.value = 'unconfirmed'; load(); } } : null);
      }
      if (cursor) {
        const older = document.createElement('button');
        older.className = 'app-btn app-btn--secondary';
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
