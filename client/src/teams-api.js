// T-1 Teams client API (PLAN-teams.md §7.4). Thin wrappers over apiFetch. Errors carry the
// server's `code` and `status`.
//
// Caching (WN-13, decision D4): the Team list and Team page reads are kept on the device in the
// per-user IndexedDB cache (cache.js) so a visit paints at once and then refreshes. This reverses
// the earlier "never cache, each payload is a privacy projection" rule; the owner accepted that
// trade-off. Every visit still fetches fresh, any Teams write drops the cached entries, and logout
// clears the whole cache (clearApiCache) while keys carry the per-user prefix.
//
// Invite tokens are secrets (§2 principle 4): nothing here logs a URL or a token.

import { apiFetch } from './api.js';
import { readCached, setCached, invalidateApiCache } from './cache.js';

export class TeamsApiError extends Error {
  constructor(message, { status = 0, code = '' } = {}) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const TEAMS_CACHE_PREFIX = '/api/teams';
const TEAMS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // we always revalidate; this only bounds how long a stale copy can sit on the device
let writeEpoch = 0; // bumped by every Teams write so an older in-flight read cannot re-cache pre-write data

async function call(path, { method = 'GET', body } = {}) {
  const res = await apiFetch(path, {
    method,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  let data = null;
  try { data = await res.json(); } catch (_) { data = null; }
  if (!res.ok) {
    throw new TeamsApiError((data && data.message) || `Something went wrong loading your Team. Try again.`, { status: res.status, code: (data && data.code) || '' });
  }
  if (method !== 'GET') {
    writeEpoch += 1;
    await invalidateApiCache(TEAMS_CACHE_PREFIX).catch(() => {});
  }
  return data || {};
}

/** Fresh read, written through to the device cache. */
async function cachedGet(path) {
  const epoch = writeEpoch;
  const data = await call(path);
  setCached(path, data, TEAMS_TTL_MS, { shouldWrite: () => epoch === writeEpoch }).catch(() => {});
  return data;
}

/** The last cached copy of a read (any age), or null. Never touches the network. */
async function peek(path) {
  try {
    const hit = await readCached(path);
    return hit ? hit.data : null;
  } catch (_) {
    return null;
  }
}

const id = (v) => encodeURIComponent(String(v));
const deviceTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (_) { return 'UTC'; } };

export const teamsApi = {
  // T-2: the device zone decides "today" for the list's summaries.
  list: () => cachedGet(`/api/teams?tz=${id(deviceTz())}`),
  peekList: () => peek(`/api/teams?tz=${id(deviceTz())}`),
  // T-5: every Team's teammates per timetable class, one call per timetable load.
  timetable: () => call('/api/teams/timetable'),
  today: (teamId) => cachedGet(`/api/teams/${id(teamId)}/today?tz=${id(deviceTz())}`),
  peekToday: (teamId) => peek(`/api/teams/${id(teamId)}/today?tz=${id(deviceTz())}`),
  create: ({ name, emoji, share }) => call('/api/teams', { method: 'POST', body: { name, emoji: emoji || null, share } }),
  get: (teamId) => call(`/api/teams/${id(teamId)}`),
  update: (teamId, patch) => call(`/api/teams/${id(teamId)}`, { method: 'PATCH', body: patch }),
  remove: (teamId) => call(`/api/teams/${id(teamId)}`, { method: 'DELETE' }),

  getInvite: (teamId) => call(`/api/teams/${id(teamId)}/invite`),
  rotateInvite: (teamId) => call(`/api/teams/${id(teamId)}/invite/rotate`, { method: 'POST' }),
  setInviteEnabled: (teamId, enabled) => call(`/api/teams/${id(teamId)}/invite`, { method: 'PUT', body: { enabled } }),

  previewInvite: (token) => call(`/api/teams/invite/${id(token)}`),
  requestJoin: (token, share) => call(`/api/teams/invite/${id(token)}/request`, { method: 'POST', body: { share } }),
  withdrawRequest: (token) => call(`/api/teams/invite/${id(token)}/request`, { method: 'DELETE' }),

  listRequests: (teamId) => call(`/api/teams/${id(teamId)}/requests`),
  decideRequest: (teamId, requestId, decision) => call(`/api/teams/${id(teamId)}/requests/${id(requestId)}`, { method: 'POST', body: { decision } }),

  updateMe: (teamId, patch) => call(`/api/teams/${id(teamId)}/me`, { method: 'PUT', body: patch }),
  setPinned: (teamId, pinned) => call(`/api/teams/${id(teamId)}/pin`, { method: 'PUT', body: { pinned } }),
  leave: (teamId) => call(`/api/teams/${id(teamId)}/me`, { method: 'DELETE' }),

  setCaptain: (teamId, memberRef, captain) => call(`/api/teams/${id(teamId)}/members/${id(memberRef)}`, { method: 'PUT', body: { captain } }),
  removeMember: (teamId, memberRef, block = false) => call(`/api/teams/${id(teamId)}/members/${id(memberRef)}`, { method: 'DELETE', body: { block } }),

  privacy: () => call('/api/privacy/sharing'),
};
