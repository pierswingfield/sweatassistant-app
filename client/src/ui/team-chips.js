// T-5 timetable Team chips (PLAN-teams.md §5.3, mock-up 08-timetable-teammates).
//
// A row for a class teammates are booked into carries one chip: the first Team's
// teammates as an overlapping avatar stack (the filter rail's gym-logo stack: 26 px
// circles at an 8 px pitch, leftmost on top, no masking ring) then the Team name, and
// "+1" when more Teams have someone there. Tapping the chip expands the row's detail:
// one line per Team with the teammates' names, and a teammate's spot ("Ana · Bike 14") only
// when the server attached it: D13 (ii), the viewer is in that same class (team-projection.js).
//
// The server decides everything (GET /api/teams/timetable runs the Team projection once
// for all the viewer's Teams); nothing here filters what it sent. The index is keyed
// gym-qualified (`gymId:eventId`, WP-G) and fetched ONCE per timetable load, never per row.
// Every Team or member string is escaped before it reaches innerHTML.

import { COPY, formatCopyText } from '../copy.js';
import { escapeHtml } from './cards.js';
import { avatarColourIndex, initials } from './teams-model.js';

const T = COPY.teams;
const fmt = (template, values) => formatCopyText(template, values);
export const CHIP_STACK_MAX = 3;
export const CHIP_TTL_MS = 2 * 60 * 1000;

const KEY_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}:.{1,128}$/;
const isStr = (v) => typeof v === 'string' && v.length > 0;

/** Pure: the server payload -> Map(`gymId:eventId` -> teams[]). Malformed entries are dropped. */
export function buildChipIndex(payload) {
  const out = new Map();
  const classes = payload && Array.isArray(payload.classes) ? payload.classes : [];
  for (const c of classes) {
    if (!c || !isStr(c.key) || !KEY_RE.test(c.key) || !Array.isArray(c.teams)) continue;
    const teams = c.teams
      .filter((t) => t && isStr(t.teamId) && isStr(t.name) && Array.isArray(t.members) && t.members.length)
      .map((t) => ({
        teamId: t.teamId,
        name: t.name,
        emoji: isStr(t.emoji) ? t.emoji : null,
        pinned: t.pinned === true,
        members: t.members.filter((m) => m && isStr(m.name)).map((m) => ({
          name: m.name, colourIndex: m.colourIndex, ...(isStr(m.spot) ? { spot: m.spot } : {}),
        })),
      }))
      .filter((t) => t.members.length);
    if (teams.length) out.set(c.key, teams);
  }
  return out;
}

export const chipKey = (event) => (event && event.gymId && event.id != null ? `${event.gymId}:${event.id}` : '');

/** "Ana", "Ana and Sam", "Ana, Sam and Tom", "Ana, Sam and 2 more". */
export function namesText(names, max = 3) {
  const list = (names || []).filter(Boolean);
  if (list.length <= 1) return list[0] || '';
  if (list.length <= max) return `${list.slice(0, -1).join(', ')} ${T.ttAnd} ${list[list.length - 1]}`;
  return `${list.slice(0, max - 1).join(', ')} ${T.ttAnd} ${fmt(T.ttMore, { count: list.length - (max - 1) })}`;
}

const teamLabel = (t) => (t.emoji ? `${t.emoji} ${t.name}` : t.name);

/**
 * Pure: what one row's chip shows. Teams arrive ordered by pin, then name (server).
 * @returns {null | { label, more, avatars: {initials, colour}[], aria, ariaOpen, detail: {team, names}[], members, others }}
 */
export function chipModel(teams) {
  if (!Array.isArray(teams) || !teams.length) return null;
  const first = teams[0];
  const more = teams.length - 1;
  const avatars = first.members.slice(0, CHIP_STACK_MAX).map((m) => ({ initials: initials(m.name, 2, m.lastInitial), colour: avatarColourIndex(m.colourIndex) }));
  const detail = teams.map((t) => ({ team: teamLabel(t), names: namesText(t.members.map((m) => (m.spot ? `${m.name}${T.spotSep}${m.spot}` : m.name)), 8) }));
  const firstNames = namesText(first.members.map((m) => m.name));
  // The first Team's members, one row each when expanded; the first CHIP_STACK_MAX rows adopt the
  // collapsed stack's avatar nodes. Later Teams are sub-rows carrying their own name.
  const members = first.members.map((m) => ({ name: m.name, spot: m.spot || '', initials: initials(m.name, 2, m.lastInitial), colour: avatarColourIndex(m.colourIndex) }));
  const others = teams.slice(1).map((t) => ({ team: teamLabel(t), names: namesText(t.members.map((m) => (m.spot ? `${m.name}${T.spotSep}${m.spot}` : m.name)), 8) }));
  const aria = more > 0
    ? fmt(T.ttChipAriaMore, { team: teamLabel(first), names: firstNames, count: more })
    : fmt(T.ttChipAria, { team: teamLabel(first), names: firstNames });
  // Expanded, the rows already list the names, so the button reads the Team name once more only.
  const ariaOpen = more > 0 ? fmt(T.ttChipAriaOpenMore, { team: teamLabel(first), count: more }) : teamLabel(first);
  return { label: teamLabel(first), more, avatars, aria, ariaOpen, detail, members, others };
}

// Expansion survives re-renders (each linked gym's data arriving repaints the whole list and
// rebuilds every row): tracked by a stable key, `gymId:eventId:teamId`, never by the DOM node.
const expanded = new Set();
export const expansionKey = (classKey, teams) => (classKey && teams && teams[0] ? `${classKey}:${teams[0].teamId}` : '');
export const isChipExpanded = (key) => !!key && expanded.has(key);
export function setChipExpanded(key, open) { if (key) { if (open) expanded.add(key); else expanded.delete(key); } }

const avHtml = (a, z) => `<span class="tt-av tm-av-c${a.colour}"${z == null ? '' : ` style="z-index:${z}"`}>${escapeHtml(a.initials)}</span>`;

/**
 * Escaped markup for a row's chip (empty string when no teammates). `classKey` = chipKey(event).
 * One chip: the header button (stack + Team name + "+n") and, inside the same pill, the member
 * rows. Expanded, the stack's avatar nodes live in the first rows (wireTeamChip moves them), so
 * the Team name appears once and no second stack is drawn.
 */
export function teamChipHtml(teams, classKey = '') {
  const m = chipModel(teams);
  if (!m) return '';
  const xk = expansionKey(classKey, teams);
  const open = isChipExpanded(xk);
  const stack = open ? '' : m.avatars.map((a, i) => avHtml(a, m.avatars.length - i)).join('');
  const more = m.more > 0 ? `<b class="tt-team-more">${escapeHtml(fmt(T.ttChipMore, { count: m.more }))}</b>` : '';
  const rows = m.members.map((mem, i) => {
    const av = i < m.avatars.length ? (open ? avHtml(m.avatars[i], m.avatars.length - i) : '') : avHtml(mem, null);
    const spot = mem.spot ? `<span class="tt-member-spot">${escapeHtml(mem.spot)}</span>` : '';
    return `<div class="tt-member"><span class="tt-av-slot"${i < m.avatars.length ? ' data-tt-slot' : ''} aria-hidden="true">${av}</span><span class="tt-member-name">${escapeHtml(mem.name)}</span>${spot}</div>`;
  }).join('');
  const others = m.others.map((d) => `<div class="tt-team-sub"><strong>${escapeHtml(d.team)}</strong>: ${escapeHtml(d.names)}</div>`).join('');
  return `<div class="tt-team-line">
    <div class="tt-team-badge${open ? ' is-open' : ''}">
      <button type="button" class="tt-team-toggle" data-tt-team-chip data-tt-team-key="${escapeHtml(xk)}" data-aria-closed="${escapeHtml(m.aria)}" data-aria-open="${escapeHtml(m.ariaOpen)}" aria-expanded="${open ? 'true' : 'false'}" aria-label="${escapeHtml(open ? m.ariaOpen : m.aria)}" title="${escapeHtml(T.ttChipShow)}">
        <span class="tt-stack" aria-hidden="true">${stack}</span><span class="tt-team-name">${escapeHtml(m.label)}</span>${more}
      </button>
      <div class="tt-team-detail"${open ? '' : ' hidden'}>${rows}${others}</div>
    </div>
  </div>`;
}

const prefersReducedMotion = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Wire the chip's expand/collapse inside `root` (a row or card). Null-safe. The same avatar
 * nodes move between the stack and the member rows; the move is animated FLIP-style with
 * transform only, and skipped under prefers-reduced-motion.
 */
export function wireTeamChip(root) {
  const btn = root && root.querySelector('[data-tt-team-chip]');
  if (!btn) return;
  const badge = btn.closest('.tt-team-badge');
  const stack = btn.querySelector('.tt-stack');
  const panel = badge && badge.querySelector('.tt-team-detail');
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = btn.getAttribute('aria-expanded') !== 'true';
    const nodes = stack && panel ? [...stack.querySelectorAll('.tt-av'), ...panel.querySelectorAll('[data-tt-slot] .tt-av')] : [];
    const first = nodes.map((n) => n.getBoundingClientRect());
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.setAttribute('aria-label', btn.getAttribute(open ? 'data-aria-open' : 'data-aria-closed') || '');
    if (panel) {
      panel.hidden = !open;
      badge.classList.toggle('is-open', open);
      const slots = [...panel.querySelectorAll('[data-tt-slot]')];
      const count = nodes.length;
      if (open) nodes.forEach((n, i) => { if (slots[i]) slots[i].appendChild(n); });
      else nodes.forEach((n, i) => { n.style.zIndex = String(count - i); stack.appendChild(n); });
      if (!prefersReducedMotion()) {
        nodes.forEach((n, i) => {
          const last = n.getBoundingClientRect();
          const dx = first[i].left - last.left;
          const dy = first[i].top - last.top;
          if (!dx && !dy) return;
          n.style.transition = 'none';
          n.style.transform = `translate(${dx}px, ${dy}px)`;
          void n.offsetWidth; // commit the inverted position before releasing it
          n.style.transition = 'transform 280ms cubic-bezier(.2,.8,.2,1)';
          n.style.transform = '';
          const done = () => { n.style.transition = ''; };
          n.addEventListener('transitionend', done, { once: true });
        });
      }
    }
    setChipExpanded(btn.getAttribute('data-tt-team-key'), open);
  });
}

// ---- the per-load index (one request, cached briefly) ---------------------------------------

let index = new Map();
let loadedAt = 0;
let inflight = null;
let signature = '';
// T-5 review: a reset (gym-set change, sign-out) bumps the generation, so a request
// started before it can never land afterwards and repaint the old account's or old gym
// set's teammates.
let generation = 0;

export function chipsFor(event) { return index.get(chipKey(event)) || null; }
export function resetTeamChips() { expanded.clear(); generation++; index = new Map(); loadedAt = 0; signature = ''; inflight = null; }

// A 401 sign-out shows the login screen without a reload; the next account on this page
// must not see the previous account's teammates for the rest of the TTL.
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('app-logout-triggered', () => resetTeamChips());
}

/**
 * Fetch the index unless it is fresh. Resolves true when its content changed (the caller
 * repaints). Failure keeps the last index: chips are a hint, never a blocker.
 */
export function loadTeamChips(fetchChips, { force = false, now = Date.now() } = {}) {
  if (!force && loadedAt && now - loadedAt < CHIP_TTL_MS) return Promise.resolve(false);
  if (inflight) return inflight;
  const gen = generation;
  const p = Promise.resolve()
    .then(() => fetchChips())
    .then((payload) => {
      if (gen !== generation) return false; // reset while in flight: drop the stale answer
      const next = buildChipIndex(payload);
      const sig = JSON.stringify([...next.entries()]);
      const changed = sig !== signature;
      index = next;
      signature = sig;
      loadedAt = Date.now();
      return changed;
    })
    .catch(() => false)
    .finally(() => { if (inflight === p) inflight = null; });
  inflight = p;
  return p;
}
