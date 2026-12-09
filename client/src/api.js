import { connectionEpoch, connectionStates, isGymAvailable, isAvailableLink, updateConnectionStates, noteUnavailable } from './gym-availability.js';
import { debugLog } from './main.js';
import { getDefaultGymId } from './gym-context.js';
import { createLayoutCache, MAX_AGE_MS as LAYOUT_MAX_AGE_MS } from './layout-cache.js';
import { readCached, setCached, getCachedSWR, clearApiCache, setCacheKeyPrefix, invalidateApiCache, getOfflineSnapshot, setOfflineSnapshot, deleteOfflineSnapshot, deleteOfflineSnapshotsByPrefix } from './cache.js';
import { classifyAuthFailure } from './auth-failure.js';
import { COPY, formatCopyText } from './copy.js';
import { SESSION_EXPIRED_CODE } from './error-mapper.js';
import { createProgressiveMerge } from './ui/progressive-merge.js';
import { beginGymLoad as _beginGymLoad, endGymLoad as _endGymLoad } from './ui/gym-load-state.js';
import { noteGymResponse, setGymProblem, syncLinkProblems } from './ui/gym-problem-state.js';
import { assertMutationNetworkAvailable, isOfflineForMutation } from './network-write-guard.js';
import { validateSelfBookingRequest } from './ui/booking-entitlement.js';

// API Abstraction layer for communicating with the the app server

// U1-15: every successful booking mutation is announced so booking-state.js can
// update the shared booked/waitlisted cache at once, whichever tab made it.
function announceBookingMutation(detail) {
  try { window.dispatchEvent(new CustomEvent('app-bookings-mutated', { detail })); } catch (_) {}
}

let localToken = localStorage.getItem('appLocalToken') || null;
const offlineSnapshotMeta = new Map();
let lastLoadedGymIds = new Set(); // Track which gyms loaded successfully in getBookings/getWaitlists

function publishOfflineSnapshot(name, snapshot) {
  offlineSnapshotMeta.set(name, snapshot.savedAt);
  try { window.dispatchEvent(new CustomEvent('app-offline-snapshot', { detail: { name, savedAt: snapshot.savedAt } })); } catch (_) {}
  return snapshot.data;
}

// Per-gym rows for the merged bookings/waitlists lists. A gym whose fetch failed
// is "unknown", so its last known rows stand in and the merged snapshot is never
// persisted with that gym dropped.
async function loadGymRows(kind, gymId, fetchRows) {
  try {
    const rows = await fetchRows();
    if (!isGymAvailable(gymId)) throw new Error('Log in to this gym again.');
    setOfflineSnapshot(`${kind}:${gymId}`, rows);
    return { data: rows, gymId, loaded: true, complete: true };
  } catch (err) {
    if (isOfflineForMutation()) throw err;
    return gymFailureResult(kind, gymId);
  }
}
async function gymFailureResult(kind, gymId) {
  if (!isGymAvailable(gymId)) return { data: [], gymId, loaded: false, complete: true };
  const snap = await getOfflineSnapshot(`${kind}:${gymId}`);
  return { data: Array.isArray(snap?.data) ? snap.data : [], gymId, loaded: false, complete: !!snap };
}

async function withOfflineSnapshot(name, readLive, { persist = () => true } = {}) {
  const startedEpoch = connectionEpoch();
  // A 401/403 must never revive old private data. Only the app's explicit
  // offline state permits a snapshot fallback.
  const fromSnapshot = async () => {
    const snapshot = await getOfflineSnapshot(name);
    if (snapshot) return publishOfflineSnapshot(name, snapshot);
    return null;
  };
  if (isOfflineForMutation()) {
    const data = await fromSnapshot();
    if (data !== null) return data;
  }
  try {
    const data = await readLive();
    offlineSnapshotMeta.delete(name);
    if (startedEpoch !== connectionEpoch() && name !== 'my-gyms') throw new Error('Your gym connection changed. Try again.');
    if (persist(data)) setOfflineSnapshot(name, data);
    return data;
  } catch (err) {
    // A thrown fetch (TypeError) is a transport failure, not an auth answer, so the
    // last good snapshot is safe even before the offline probe has latched the flag.
    if (isOfflineForMutation() || err instanceof TypeError) {
      const data = await fromSnapshot();
      if (data !== null) return data;
    }
    throw err;
  }
}

function withGymLoadState(gymIds, run, enabled = true) {
  const ids = enabled ? [...new Set((Array.isArray(gymIds) ? gymIds : [gymIds]).filter(Boolean).map(String))] : [];
  ids.forEach(_beginGymLoad);
  return Promise.resolve()
    .then(run)
    .finally(() => ids.forEach(_endGymLoad));
}

async function getCachedGymResponse(path, gymId, {
  ttlMs = 300000, loading = false, query = {}, errorMessage = COPY.errors.request,
} = {}) {
  const keyParams = new URLSearchParams({ ...query, ...(gymId ? { gymId: String(gymId) } : {}) });
  const key = `${path}${keyParams.size ? `?${keyParams}` : ''}`;
  const result = await getCachedSWR(key, {
    ttlMs,
    fetcher: (url, options) => withGymLoadState(gymId, async () => {
      const requestParams = new URLSearchParams(query);
      const requestUrl = `${path}${requestParams.size ? `?${requestParams}` : ''}`;
      const res = await apiFetch(requestUrl, { ...options, gymId });
      if (!res.ok) throw new Error(errorMessage);
      return res;
    }, loading),
  });
  return result.data;
}

export function getOfflineSnapshotSavedAt(name) {
  return offlineSnapshotMeta.get(name) || null;
}

// Active gym context (WP-C1). Persisted per-account so the normalized API can
// tell the server which linked gym a request is scoped to (via the `x-gym-id`
// header).
//
// THERE IS NO AMBIENT ACTIVE GYM ON THE CLIENT. The app presents one unified
// view — every list shows every linked gym at once, and every per-gym call
// passes `options.gymId` explicitly. A sticky "current gym" only ever existed to
// serve a switcher, and a switcher is exactly what a unified view removes.
//
// Any request that needs a specific gym says so at the call site; anything else
// lets the server resolve (db.resolveActiveGymId), which still exists because
// background cron has no request context. Do not reintroduce module-level gym
// state here: it reintroduces "which gym am I looking at?", the question this
// design exists to make unaskable.
//
// One legacy key is cleared on load: `appActiveGymId` was written by the old
// switcher and would otherwise keep stamping x-gym-id on every request forever.
try { localStorage.removeItem('appActiveGymId'); } catch (_) {}

export function setToken(token) {
  localToken = token;
  if (token) {
    localStorage.setItem('appLocalToken', token);
  } else {
    localStorage.removeItem('appLocalToken');
  }
}

export function getToken() {
  return localToken;
}

export function isLoggedIn() {
  return !!localToken;
}

  // Cache staleness tracking — last cached GET response was stale

// Global fetch wrapper with local auth and Cloudflare Zero Trust Access support
export async function apiFetch(endpoint, options = {}) {
  const requestEpoch = connectionEpoch();
  const control = /\/api\/(my-gyms|auth|policies|settings)/.test(endpoint);
  if (options.gymId && !control && !isGymAvailable(options.gymId)) throw new Error('Log in to this gym again.');
  let url = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  assertMutationNetworkAvailable(options.method, COPY.api.offlineMutationBlocked);
  
  const headers = {
    'accept': 'application/json',
    ...options.headers
  };

  if (localToken) {
    headers['authorization'] = `Bearer ${localToken}`;
  }

  // Only ever explicit: see the note at the top of this file.
  const targetGym = options.gymId;
  if (targetGym) {
    headers['x-gym-id'] = targetGym;
    // C2-4: the gym also rides in the URL of a GET. Browsers key their HTTP cache on
    // the URL, and serialise concurrent same-URL requests behind one cache entry, so
    // N gyms asking for /api/timetable were answered one after another (cold 13/23/34 s
    // instead of ~11 s in parallel). The server reads x-gym-id and ignores `gym`.
    const m = String(options.method || 'GET').toUpperCase();
    if ((m === 'GET' || m === 'HEAD') && !/[?&]gym=/.test(url)) {
      url += `${url.includes('?') ? '&' : '?'}gym=${encodeURIComponent(targetGym)}`;
    }
  }

  if (options.body && !(options.body instanceof FormData)) {
    headers['content-type'] = 'application/json';
  }

  const fetchOptions = {
    ...options,
    headers,
    // Same-origin ensures the browser forwards Cloudflare Zero Trust (CF_Authorization) cookies
    credentials: 'same-origin'
  };

  let res;
  try {
    res = await fetch(url, fetchOptions);
  } catch (err) {
    // Safari's generic "Load failed" TypeError also fires for a stale keep-alive
    // socket after the PWA resumes. An idempotent read is safe to retry once on a
    // fresh connection before anyone is told the network is down.
    const method = String(options.method || 'GET').toUpperCase();
    const quiet = !!options.quiet;
    if (err instanceof TypeError && (method === 'GET' || method === 'HEAD') && !options.signal) {
      await new Promise(r => setTimeout(r, 350));
      try {
        res = await fetch(url, fetchOptions);
      } catch (retryErr) {
        if (!quiet) window.dispatchEvent(new CustomEvent('app-network-fail'));
        throw retryErr;
      }
    } else {
      if (!quiet) window.dispatchEvent(new CustomEvent('app-network-fail'));
      throw err;
    }
  }

  window.dispatchEvent(new CustomEvent('app-network-ok'));

  // Header gym dot: a failed/throttled READ for a named gym is a loading problem; a good one clears it.
  if (targetGym && ['GET', 'HEAD'].includes(String(options.method || 'GET').toUpperCase())) noteGymResponse(String(targetGym), res.status);

  // A 403 naming an unlinked gym means this call asked for a gym the account is
  // not linked to — it was unlinked, disabled, or this is a different account on
  // the same browser. With no ambient gym state there is nothing to clear, so
  // just make the cause obvious in the console and let the caller handle it.
  if (res.status === 403 && targetGym) {
    const peek = res.clone();
    try {
      const body = await peek.json();
      if (body && /not linked to gym/i.test(body.message || '')) {
        console.warn(`[API] Gym "${targetGym}" is not linked to this account.`);
      }
    } catch (_) { /* not JSON; leave the 403 to the caller */ }
  }

  if (res.status === 401 && localToken) {
    // C1-2: a 401 here is NOT necessarily the the app session expiring.
    // The server (routes-normalized.js resolveContext / auth.js
    // triggerAutoRelogin) tags a dead GYM session — one linked gym's own
    // login going stale — with `code: 'GYM_SESSION_EXPIRED'` and the gym it
    // belongs to, precisely so this handler doesn't have to guess. An invalid
    // or expired SA JWT is a 403 from authenticateToken, a different code path
    // entirely (see below). Logging the whole account out for one gym's dead
    // session was QA-08: a two-gym user lost their session the moment EITHER
    // gym's credential went stale, even though the other gym and the SA
    // account itself were both fine.
    const decision = classifyAuthFailure(res.status, await peekJson(res), targetGym);
    if (decision.kind === 'gym') {
      console.warn(`[API] Gym "${decision.gymId || 'unknown'}" session expired — needs relogin.`);
      if (decision.gymId) setGymProblem(decision.gymId, 'needs-relogin');
      if (noteUnavailable(decision.gymId)) {
        await clearApiCache();
        window.dispatchEvent(new CustomEvent('app-gym-needs-relogin', { detail: { gymId: decision.gymId } }));
      }
      return res;
    }
    console.warn('[API] Received 401. Session expired. Logging out.');
    setToken(null);
    window.dispatchEvent(new CustomEvent('app-logout-triggered'));
    throw Object.assign(new Error(COPY.api.sessionExpired), { code: SESSION_EXPIRED_CODE });
  }

  if (!control && requestEpoch !== connectionEpoch()) throw new Error('Your gym connection changed. Try again.');
  return res;
}

// Reads the JSON body without consuming the response the caller still needs.
// Swallows a non-JSON or empty body — plenty of error responses have neither.
async function peekJson(res) {
  try {
    return await res.clone().json();
  } catch (_) {
    return null;
  }
}

// Floor plans: cache-first (IndexedDB `api-responses`, per-user prefix + gym + studio),
// background revalidation is quiet so a flaky network never trips the offline banner.
const layoutCache = createLayoutCache({
  read: async (key) => {
    const c = await readCached(key);
    return c ? c.data : null;
  },
  write: (key, entry) => setCached(key, entry, LAYOUT_MAX_AGE_MS),
  fetchLayout: async (studioId, gymId) => {
    debugLog(`GET /api/studios/${studioId}/layout`, 'network');
    const res = await apiFetch(`/api/studios/${encodeURIComponent(studioId)}/layout`, { gymId, quiet: true });
    if (!res.ok) throw new Error("Couldn't load studio map. Try again.");
    const data = await res.json();
    return { slots: data.slots || [], objects: data.objects || [] };
  },
  onChange: (detail) => {
    try { window.dispatchEvent(new CustomEvent('app-layout-updated', { detail })); } catch (_) {}
  },
});

export const api = {
  // Auth BFF
  async login(email, password) {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || "Couldn't log in. Check your details and try again.");
    }
    const data = await res.json();
    setToken(data.token);
    return data.user;
  },

  // Create an app account — no gym involved (Decision D4). Returns
  // { user, needsGym } so the caller can route straight to "link a gym".
  async signup(email, password, { teamInviteToken } = {}) {
    // Versions match the policies shipped with this form; a stale client must review again.
    const policies = { termsVersion: '2026-11-09', privacyVersion: '2026-11-09' };
    const res = await apiFetch('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, policyAcceptance: { accepted: true, ...policies }, ...(teamInviteToken ? { teamInviteToken } : {}) })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Couldn't create your account. Try again.");
    setToken(data.token);
    return { user: data.user, needsGym: !!data.needsGym };
  },

  // Confirm an emailed verification link (works signed out: the link is the credential).
  async verifyEmail(token) {
    const res = await apiFetch('/api/auth/verify-email', { method: 'POST', body: JSON.stringify({ token }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || "Couldn't confirm your email. Request a new link and try again.");
    return true;
  },

  // Request an email change. Resolves the same way whether or not the address is free (server rule).
  async requestEmailChange(newEmail, password) {
    const res = await apiFetch('/api/account/email', { method: 'POST', body: JSON.stringify({ newEmail, password }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.message || "Couldn't start the email change. Try again."); e.code = data.code; throw e; }
    return true;
  },

  // Confirm an emailed change link; signs this browser in with the fresh token (older sessions are revoked).
  async confirmEmailChange(token) {
    const res = await apiFetch('/api/auth/confirm-email', { method: 'POST', body: JSON.stringify({ token }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.message || "Couldn't confirm your new email. Request a new link and try again."); e.code = data.code; throw e; }
    setToken(data.token);
    return { user: data.user };
  },

  // "I did not create this account": preview names the address (does not consume); submit needs a Turnstile token.
  async notMePreview(token) {
    const res = await apiFetch('/api/auth/not-me/preview', { method: 'POST', body: JSON.stringify({ token }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.message || 'This link has expired or is invalid. Request a new one.'); e.code = data.code; throw e; }
    return data.email;
  },
  async notMeSubmit(token, turnstileToken) {
    const res = await apiFetch('/api/auth/not-me', { method: 'POST', body: JSON.stringify({ token, turnstileToken }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.message || "Couldn't send your request. Try again."); e.code = data.code; throw e; }
    return true;
  },

  // Pending change-of-address (Settings > Account): { newEmail, expiresAt } | null, and cancel.
  async pendingEmailChange() {
    const res = await apiFetch('/api/account/email/pending');
    if (!res.ok) return null;
    return (await res.json().catch(() => ({}))).pending || null;
  },
  async cancelPendingEmailChange() {
    const res = await apiFetch('/api/account/email/pending', { method: 'DELETE' });
    if (!res.ok) throw new Error("Couldn't cancel the email change. Try again.");
    return true;
  },

  // Ask for a fresh verification email. Resolves { sent, alreadyVerified }.
  async resendVerificationEmail() {
    const res = await apiFetch('/api/account/verify-email/resend', { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || "Couldn't send the email. Try again.");
    return { sent: !!data.sent, alreadyVerified: !!data.alreadyVerified };
  },

  // Ask for a password reset email. Always resolves for any address (the server never says whether it exists).
  async forgotPassword(email) {
    const res = await apiFetch('/api/auth/forgot', { method: 'POST', body: JSON.stringify({ email }) });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.message || "Couldn't send the email. Try again.");
    }
    return true;
  },

  // Finish a reset from an emailed link; signs the member in with the fresh token the server returns.
  async resetPassword(token, password) {
    const res = await apiFetch('/api/auth/reset', { method: 'POST', body: JSON.stringify({ token, password }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.message || "Couldn't reset your password. Request a new link and try again."); e.code = data.code; throw e; }
    setToken(data.token);
    return { user: data.user, gymsReset: data.gymsReset || 0 };
  },

  // Authenticated private setup state; never a cache or part of the install bearer.
  async teamSignupOnboarding(inviteToken, { method = 'GET', step } = {}) {
    const endpoint = inviteToken ? `/api/teams/invite/${encodeURIComponent(inviteToken)}/onboarding` : '/api/teams/onboarding';
    const res = await apiFetch(endpoint, {
      method,
      ...(step ? { body: JSON.stringify({ step }) } : {}),
    });
    if (!res.ok) throw new Error(COPY.onboarding.setupRequestFailed);
    return res.json();
  },

  // Account-recovery client methods were REMOVED 2026-08-31 along with the
  // gym-login-as-recovery-credential mechanism (it re-coupled the account to the
  // gym, defeating Decision D4). Re-add them when a replacement is chosen —
  // see Documentation/Workstreams/C6-accounts-auth.md.

  async getStatus() {
    const res = await apiFetch('/api/auth/status');
    if (!res.ok) throw new Error('Your session has expired. Log in again.');
    return res.json();
  },

  // ---- Capability-gated provider extras -------------------------------------
  // These replaced the raw /api/proxy passthrough (WP-D9). They are features
  // only some platforms have, but the client still knows nothing about any
  // provider's URL shape — it names the FEATURE and the server's adapter owns
  // the path. A gym without the capability answers 501 CAPABILITY_UNSUPPORTED.

  // Purchasable credit packs. `ttlMs` opts into the same SWR cache the old
  // proxyGet had, since the bundle catalogue changes rarely.
  async getBundles({ gymId = null, ttlMs } = {}) {
    debugLog('GET /api/bundles', 'network');
    if (ttlMs) {
      // C3-25: the gym goes in the CACHE KEY (the way getMembership does it). It
      // used to ride only in the x-gym-id header, so a second creditPurchase gym
      // would have been served the first gym's packs from cache.
      const url = gymId ? `/api/bundles?gymId=${encodeURIComponent(gymId)}` : '/api/bundles';
      const result = await getCachedSWR(url, { ttlMs, fetcher: (u, o) => apiFetch(u.split('?')[0], { ...o, gymId }) });
      return result.data;
    }
    const res = await apiFetch('/api/bundles', { gymId });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `Couldn't load credit bundles. Try again.`);
    }
    return res.json();
  },

  // Add or remove a saved-class bookmark. `identifier` is the provider's own
  // bookmark key, round-tripped verbatim — the client never composes it into a
  // path. Returns nothing useful; throws on failure.
  async setBookmark(identifier, on, gymId = null) {
    debugLog(`${on ? 'PUT' : 'DELETE'} /api/bookmarks/${identifier}`, 'network');
    const res = await apiFetch(`/api/bookmarks/${encodeURIComponent(identifier)}`, {
      method: on ? 'PUT' : 'DELETE',
      gymId,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `Couldn't save bookmark. Try again.`);
    }
    // The profile carries the bookmark list, so a stale cached profile would
    // re-render the heart in its old state.
    await invalidateApiCache('/api/profile').catch(() => {});
    return true;
  },

  // F-12 gym-neutral favourites: ONE contract for every gym. The server stores them
  // natively where the gym has bookmarks and locally where it does not; the client never
  // asks which. A favourite is a recurring slot { studioId, dayOfWeek, startTime } read in
  // the class's zone. Cache by explicit gym so Home can restore the same list immediately;
  // setFavourite invalidates this entry before its local optimistic update is announced.
  async getFavourites(gymId = null, { ttlMs = 300000, loading = false } = {}) {
    debugLog('GET /api/favourites', 'network');
    if (ttlMs) {
      return getCachedGymResponse('/api/favourites', gymId, {
        ttlMs, loading, errorMessage: "Couldn't load favourites. Try again.",
      });
    }
    const res = await apiFetch('/api/favourites', { gymId });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `Couldn't load favourites. Try again.`);
    }
    return res.json(); // { gymId, native, favourites: [{ id, studioId, dayOfWeek, startTime, …labels }] }
  },

  // `slot` carries studioId/dayOfWeek/startTime plus optional display labels.
  async setFavourite(slot, on, gymId = null) {
    const id = `${slot.studioId}0000${slot.dayOfWeek}0000${slot.startTime}`;
    debugLog(`${on ? 'PUT' : 'DELETE'} /api/favourites${on ? '' : `/${id}`}`, 'network');
    const res = await apiFetch(on ? '/api/favourites' : `/api/favourites/${encodeURIComponent(id)}`, {
      method: on ? 'PUT' : 'DELETE',
      body: on ? JSON.stringify(slot) : undefined,
      gymId,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `Couldn't update favourite. Try again.`);
    }
    await invalidateApiCache('/api/favourites').catch(() => {});
    return res.json();
  },

  // Profile Explorer's hidden edit mode. No normal flow calls this.
  async updateProfileFields(payload, gymId = null) {
    debugLog('POST /api/profile/update', 'network');
    const res = await apiFetch('/api/profile/update', {
      method: 'POST',
      body: JSON.stringify(payload),
      gymId,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `Couldn't save your profile. Try again.`);
    }
    await invalidateApiCache('/api/profile').catch(() => {});
    return res.json().catch(() => ({}));
  },

  // ---- Normalized gym-agnostic API (WP-C1) ----------------------------------
  // New surface backed by server/routes-normalized.js (provider adapters).
  // Returns NormalizedEvent / NormalizedSlot / NormalizedProfile /
  // NormalizedBookingResult shapes (see server/providers/base.js), independent
  // of the underlying gym platform. The raw /api/proxy passthrough this
  // replaced is gone (WP-D9) — there is no longer any path by which the client
  // can name a provider's own URL.

  // Public gym registry + capability flags (for the Phase 5 gym picker).
  async getGyms() {
    // The catalogue is required before Home can safely render its branded,
    // capability-gated cards. Keep it in the account-prefixed API cache so a
    // returning authenticated member can paint those cards while a stale copy
    // is revalidated in the background. `checkAuth()` has already validated
    // the account token before this method is reached.
    const result = await getCachedSWR('/api/gyms', {
      ttlMs: 300000,
      fetcher: async () => {
        const res = await apiFetch('/api/gyms');
        if (!res.ok) throw new Error("Couldn't load gyms. Try again.");
        return res;
      },
    });
    const gyms = result.data?.gyms || result.data || [];
    setOfflineSnapshot('gym-catalogue', gyms);
    return gyms;
  },

  // The gyms THIS account is linked to, plus which one is currently active.
  // `getGyms()` above is the public catalogue of everything configured; this is
  // the per-account view Settings → Your Gyms renders from.
  async getMyGyms({ refresh = false } = {}) {
    const data = await withOfflineSnapshot('my-gyms', async () => {
      if (refresh) {
        const response = await apiFetch('/api/my-gyms', { cache: 'no-store' });
        if (!response.ok) throw new Error("Couldn't load your gyms. Try again.");
        const fresh = await response.json();
        const changed = updateConnectionStates(fresh.gyms); syncLinkProblems(fresh.gyms);
        if (changed) {
          await clearApiCache();
          window.dispatchEvent(new CustomEvent('app-gym-availability-changed'));
        }
        await setCached('/api/my-gyms', fresh);
        return fresh;
      }
      const result = await getCachedSWR('/api/my-gyms', {
        ttlMs: 300000,
        fetcher: async () => {
          const res = await apiFetch('/api/my-gyms');
          if (!res.ok) throw new Error("Couldn't load your gyms. Try again.");
          const fresh = await res.clone().json();
          syncLinkProblems(fresh.gyms);
          if (updateConnectionStates(fresh.gyms)) {
            await clearApiCache();
            window.dispatchEvent(new CustomEvent('app-gym-availability-changed'));
          }
          return res;
        },
      });
      return result.data;
    });
    // A stale cache cannot undo a server failure already observed in this account.
    const known = connectionStates();
    return { ...data, gyms: (data?.gyms || []).map(g => isGymAvailable(g.gym_id) ? g : { ...g, status: known[g.gym_id].status }) };
  },

  // NOTE: `setActiveGym()` used to live here and is deliberately gone, along
  // with the switcher it served. `POST /api/my-gyms/active` still exists
  // server-side for the persisted default that background cron resolves from —
  // but nothing user-facing chooses a gym any more.

  // Link a new gym, or re-authenticate one whose stored password went stale.
  // Same endpoint for both (see auth.linkGymAccount).
  async linkGym(gymId, email, password, rememberLogin = false) {
    const res = await apiFetch('/api/my-gyms/link', {
      method: 'POST',
      body: JSON.stringify({ gymId, email, password, rememberLogin }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Couldn't connect that gym. Check your login and try again.");
    updateConnectionStates(data.gyms); syncLinkProblems(data.gyms);
    await clearApiCache();
    // `getMyGyms()` is a five-minute SWR read that defines Home's capabilities
    // and the no-gym route. A successful mutation must invalidate it before
    // callers reload their gym context, otherwise a newly linked gym remains
    // invisible until the TTL expires.
    await invalidateApiCache('/api/my-gyms');
    await invalidateApiCache('/api/personal-stats');
    await invalidateApiCache('/api/auto-book');
    await invalidateApiCache('/api/auto-upgrade');
    await Promise.all(['metadata:', 'bookings', 'waitlists', 'studio-preferences'].map(deleteOfflineSnapshotsByPrefix));
    return data;
  },

  async setGymEnabled(gymId, enabled) {
    const res = await apiFetch(`/api/my-gyms/${encodeURIComponent(gymId)}/enabled`, {
      method: 'PATCH', body: JSON.stringify({ enabled }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Couldn't update gym status. Try again.");
    await setOfflineSnapshot('my-gyms', data);
    await invalidateApiCache('/api/my-gyms');
    await invalidateApiCache('/api/personal-stats');
    await invalidateApiCache('/api/auto-book');
    await invalidateApiCache('/api/auto-upgrade');
    await Promise.all(['metadata:', 'bookings', 'waitlists', 'studio-preferences'].map(deleteOfflineSnapshotsByPrefix));
    return data;
  },

  async forgetGymLogin(gymId) {
    const res = await apiFetch(`/api/my-gyms/${encodeURIComponent(gymId)}/saved-login`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Couldn't remove gym login. Try again.");
    await invalidateApiCache('/api/my-gyms');
    await setOfflineSnapshot('my-gyms', data);
    return data;
  },

  async unlinkGym(gymId) {
    const res = await apiFetch(`/api/my-gyms/${encodeURIComponent(gymId)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Couldn't disconnect that gym. Try again.");
    await invalidateApiCache('/api/my-gyms');
    await invalidateApiCache('/api/personal-stats');
    return data.gyms || [];
  },

  // Change the the app account password — independent of any gym's.
  async changeAccountPassword(currentPassword, newPassword) {
    const res = await apiFetch('/api/account/password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Couldn't change your password. Try again.");
    // The server revoked every older token and sent a fresh one for THIS session.
    if (data.token) setToken(data.token);
    return true;
  },

  // Short-lived, single-use ticket for the auto-book EventSource (which cannot send
  // an Authorization header). Replaces putting the long-lived JWT in the URL.
  async getSseTicket() {
    const res = await apiFetch('/api/auth/sse-ticket', { method: 'POST', quiet: true });
    if (!res.ok) throw new Error(COPY.api.liveStatusFailed);
    return (await res.json()).ticket;
  },

  // `ttlMs` opts into the same IndexedDB stale-while-revalidate cache
  // proxyGet(path, {ttlMs}) already uses (getCachedSWR) — needed for
  // timetable.js's migration off proxyGet, which relies on this to avoid a
  // full network round-trip on every tab switch/render.
  async getTimetable(params = {}) {
    const qs = new URLSearchParams();
    if (params.startDate) qs.set('startDate', params.startDate);
    if (params.endDate) qs.set('endDate', params.endDate);
    // `refresh: true` reaches past the SHARED server cache to the provider.
    // Only the explicit refresh control sets it — an automatic refresh on every
    // render would make the cache pointless, which is how it ended up absent.
    if (params.refresh) qs.set('refresh', '1');
    const suffix = qs.toString() ? `?${qs}` : '';

    if (params.gymId) {
      const res = await apiFetch(`/api/timetable${suffix}`, { gymId: params.gymId });
      if (!res.ok) throw new Error("Couldn't load the timetable. Try again.");
      const data = await res.json();
      return (data.events || []).map((ev) => ({ ...ev, gymId: ev.gymId || params.gymId }));
    }

    const myGymsRes = await this.getMyGyms().catch(() => ({ gyms: [] }));
    const linked = (myGymsRes.gyms || []).filter(isAvailableLink);

    if (linked.length === 0) return [];
    if (linked.length <= 1) {
      const endpoint = `/api/timetable${suffix}`;
      debugLog(`GET ${endpoint}`, 'network');
      const res = await apiFetch(endpoint, { gymId: linked[0].gym_id || linked[0].gymId || linked[0].id });
      if (!res.ok) throw new Error("Couldn't load the timetable. Try again.");
      const data = await res.json();
      const gymId = linked[0]?.gym_id || getDefaultGymId();
      const gymName = linked[0]?.gym_name || linked[0]?.name || 'Gym';
      return (data.events || []).map((ev) => ({
        ...ev,
        gymId: ev.gymId || gymId,
        gymName: ev.gymName || gymName,
      }));
    }

    // Parallel multi-gym query across all linked gyms
    const results = await Promise.all(
      linked.map(async (g) => {
        const gymId = g.gym_id || g.gymId || g.id;
        const gName = g.gym_name || g.name || gymId;
        try {
          const res = await apiFetch(`/api/timetable${suffix}`, { gymId });
          if (!res.ok) return [];
          const data = await res.json();
          return (data.events || []).map((ev) => ({
            ...ev,
            gymId: ev.gymId || gymId,
            gymName: ev.gymName || gName,
          }));
        } catch (_) {
          return [];
        }
      })
    );
    const allEvents = results.flat();
    allEvents.sort((a, b) => new Date(a.startAt || a.start_at) - new Date(b.startAt || b.start_at));
    return allEvents;
  },

  // U4-7: same data as getTimetable, but delivered progressively. `onFlush`
  // receives { events, pending, final } per createProgressiveMerge's grace rule
  // (all gyms together if they land inside graceMs, else first-arrivals then
  // each late gym). Gyms in flight are published to the header chips (U4-2).
  // Resolves to the final merged events.
  async getTimetableProgressive(params = {}, { graceMs = 4000, onFlush, silent = false } = {}) {
    const beginGymLoad = silent ? () => {} : _beginGymLoad;
    const endGymLoad = silent ? () => {} : _endGymLoad;
    const qs = new URLSearchParams();
    if (params.startDate) qs.set('startDate', params.startDate);
    if (params.endDate) qs.set('endDate', params.endDate);
    if (params.refresh) qs.set('refresh', '1');
    const suffix = qs.toString() ? `?${qs}` : '';

    const myGymsRes = await this.getMyGyms().catch(() => ({ gyms: [] }));
    const linked = (myGymsRes.gyms || []).filter(isAvailableLink);
    const idOf = (g) => g.gym_id || g.gymId || g.id;
    if (linked.length === 0) { onFlush?.({ events: [], pending: [], final: true, arrivedGyms: [] }); return []; }

    if (linked.length <= 1) {
      const gid = linked[0] ? idOf(linked[0]) : getDefaultGymId();
      beginGymLoad(gid);
      try {
        const events = await this.getTimetable(params);
        onFlush?.({ events, pending: [], final: true, arrivedGyms: [String(gid)] });
        return events;
      } finally { endGymLoad(gid); }
    }

    const merge = createProgressiveMerge({
      gymIds: linked.map(idOf),
      graceMs,
      onFlush: (info) => onFlush?.(info),
    });
    linked.forEach((g) => {
      const gymId = idOf(g);
      const gName = g.gym_name || g.name || gymId;
      beginGymLoad(gymId);
      (async () => {
        try {
          const res = await apiFetch(`/api/timetable${suffix}`, { gymId });
          if (!res.ok) return merge.fail(gymId);
          const data = await res.json();
          merge.arrive(gymId, (data.events || []).map((ev) => ({
            ...ev, gymId: ev.gymId || gymId, gymName: ev.gymName || gName,
          })));
        } catch (_) {
          merge.fail(gymId);
        } finally {
          endGymLoad(gymId);
        }
      })();
    });
    return merge.done;
  },

  // The four timetable filter lists, gym-agnostic (WP-D9). Replaces four raw
  // /api/proxy reads that only worked because they were CodexFit endpoints —
  // MarianaTek has none of them and derives all four from its class list.
  // Returns { locations, studios, instructors, classTypes }.
  async getMetadata(params = {}) {
    // The timetable cache also retains metadata, but this explicit snapshot is
    // needed before the timetable has restored that cache (for example when a
    // filter pane opens during an offline relaunch).
    const snapshotName = `metadata:${params.gymId || 'all'}:${params.startDate || ''}:${params.endDate || ''}`;
    return withOfflineSnapshot(snapshotName, async () => {
    const qs = new URLSearchParams();
    if (params.startDate) qs.set('startDate', params.startDate);
    if (params.endDate) qs.set('endDate', params.endDate);
    // `refresh: true` reaches past the SHARED server cache to the provider.
    // Only the explicit refresh control sets it — an automatic refresh on every
    // render would make the cache pointless, which is how it ended up absent.
    if (params.refresh) qs.set('refresh', '1');
    const suffix = qs.toString() ? `?${qs}` : '';

    if (params.gymId) {
      if (params.ttlMs) {
        const data = await getCachedGymResponse('/api/metadata', params.gymId, {
          ttlMs: params.ttlMs,
          loading: !!params.loading,
          query: { ...(params.startDate ? { startDate: params.startDate } : {}), ...(params.endDate ? { endDate: params.endDate } : {}), ...(params.refresh ? { refresh: '1' } : {}) },
          errorMessage: "Couldn't load timetable details. Try again.",
        });
        const withGym = (items) => (items || []).map(item => ({ ...item, gymId: params.gymId }));
        return {
          locations: withGym(data.locations),
          studios: withGym(data.studios),
          instructors: withGym(data.instructors),
          eventTypes: withGym(data.eventTypes),
        };
      }
      const res = await apiFetch(`/api/metadata${suffix}`, { gymId: params.gymId });
      if (!res.ok) throw new Error("Couldn't load timetable details. Try again.");
      const data = await res.json();
      const withGym = (items) => (items || []).map(item => ({ ...item, gymId: params.gymId }));
      return {
        locations: withGym(data.locations),
        studios: withGym(data.studios),
        instructors: withGym(data.instructors),
        eventTypes: withGym(data.eventTypes),
      };
    }

    const myGymsRes = await this.getMyGyms().catch(() => ({ gyms: [] }));
    const linked = (myGymsRes.gyms || []).filter(isAvailableLink);

    // C3-10: a gym-less the app account (post-signup, or after unlinking
    // the last gym) is a legitimate state, not an error — the server would answer
    // /api/metadata with 409 NO_GYM_LINKED for it. Answering empty here avoids the
    // request entirely rather than surfacing a "failed to load" toast for a state
    // that has nothing to load.
    if (linked.length === 0) {
      return { locations: [], studios: [], instructors: [], eventTypes: [] };
    }

    if (linked.length <= 1) {
      const gymId = linked[0]?.gym_id || getDefaultGymId();
      const data = params.ttlMs
        ? await getCachedGymResponse('/api/metadata', gymId, {
          ttlMs: params.ttlMs, loading: !!params.loading,
          query: { ...(params.startDate ? { startDate: params.startDate } : {}), ...(params.endDate ? { endDate: params.endDate } : {}) },
          errorMessage: "Couldn't load timetable details. Try again.",
        })
        : await (async () => {
          const res = await apiFetch(`/api/metadata${suffix}`, { gymId });
          if (!res.ok) throw new Error("Couldn't load timetable details. Try again.");
          return res.json();
        })();
      const gymName = linked[0]?.gym_name || linked[0]?.name || 'Gym';
      return {
        locations: (data.locations || []).map((l) => ({ ...l, gymId, gymName })),
        studios: (data.studios || []).map((s) => ({ ...s, gymId, gymName })),
        instructors: (data.instructors || []).map((i) => ({ ...i, gymId, gymName })),
        eventTypes: (data.eventTypes || []).map((t) => ({ ...t, gymId, gymName })),
      };
    }

    const results = await Promise.all(
      linked.map(async (g) => {
        const gymId = g.gym_id || g.gymId || g.id;
        const gName = g.gym_name || g.name || gymId;
        try {
          const data = params.ttlMs
            ? await getCachedGymResponse('/api/metadata', gymId, {
              ttlMs: params.ttlMs, loading: !!params.loading,
              query: { ...(params.startDate ? { startDate: params.startDate } : {}), ...(params.endDate ? { endDate: params.endDate } : {}) },
              errorMessage: "Couldn't load timetable details. Try again.",
            })
            : await (async () => {
              const res = await apiFetch(`/api/metadata${suffix}`, { gymId });
              if (!res.ok) return null;
              return res.json();
            })();
          if (!data) return null;
          return { gymId, gymName: gName, ...data };
        } catch (_) {
          return null;
        }
      })
    );

    const locations = [];
    const studios = [];
    const instructors = [];
    const eventTypes = [];

    const locIds = new Set();
    const studioIds = new Set();
    const instrIds = new Set();
    const typeIds = new Set();

    results.filter(Boolean).forEach((meta) => {
      (meta.locations || []).forEach((l) => {
        const key = `${meta.gymId}:${l.id}`;
        if (!locIds.has(key)) { locIds.add(key); locations.push({ ...l, gymId: meta.gymId, gymName: meta.gymName }); }
      });
      (meta.studios || []).forEach((s) => {
        const key = `${meta.gymId}:${s.id}`;
        if (!studioIds.has(key)) { studioIds.add(key); studios.push({ ...s, gymId: meta.gymId, gymName: meta.gymName }); }
      });
      (meta.instructors || []).forEach((i) => {
        const key = `${meta.gymId}:${i.id}`;
        if (!instrIds.has(key)) { instrIds.add(key); instructors.push({ ...i, gymId: meta.gymId, gymName: meta.gymName }); }
      });
      (meta.eventTypes || []).forEach((t) => {
        const key = `${meta.gymId}:${t.id}`;
        if (!typeIds.has(key)) { typeIds.add(key); eventTypes.push({ ...t, gymId: meta.gymId, gymName: meta.gymName }); }
      });
    });

    return { locations, studios, instructors, eventTypes };
    });
  },

  // Returns { event: NormalizedEvent, slots: NormalizedSlot[] } (slots [] for FCFS).
  async getEventDetails(eventId, gymId = null) {
    debugLog(`GET /api/events/${eventId}`, 'network');
    const res = await apiFetch(`/api/events/${encodeURIComponent(eventId)}`, { gymId });
    if (!res.ok) throw new Error("Couldn't load class details. Try again.");
    return res.json();
  },

  async getBookingEntitlement(eventId, gymId = null) {
    const res = await apiFetch(`/api/events/${encodeURIComponent(eventId)}/booking-entitlement`, { gymId });
    if (!res.ok) throw new Error("Couldn't check if you can book this class. Try again.");
    return res.json();
  },

  // Returns NormalizedSlot[] (empty if the studio has no floor map — see
  // GymProvider.fetchStudioLayout doc comment; not an error case).
  // Returns { slots: NormalizedSlot[], objects: NormalizedLayoutObject[] }.
  // Empty `slots` means "no floor map available for this studio", not an error.
  async getStudioLayout(studioId, gymId = null) {
    return layoutCache.get(gymId, studioId);
  },
  // Sync read + seeding for the booking modal (one cache for floor plans).
  peekStudioLayout(studioId, gymId = null) { return layoutCache.peek(gymId, studioId); },
  rememberStudioLayout(studioId, gymId, slots, objects) { return layoutCache.remember(gymId, studioId, slots, objects); },

  // Returns a NormalizedBookingResult { ok, bookingId, slotId, error?, status? }.
  async book(eventId, slotIds = [], gymId = null, { timeoutMs = 20_000, selfBookingLimit, currentSelfBookings = 0 } = {}) {
    if (selfBookingLimit !== undefined) {
      const validation = validateSelfBookingRequest({ slotIds, currentSelfBookings, selfBookingLimit });
      if (!validation.ok) {
        return {
          ok: false,
          status: 400,
          code: validation.code,
          error: validation.code === 'ATTENDEE_LIMIT_EXCEEDED'
            ? formatCopyText(COPY.bookingEditor.selfBookingLimit, { count: validation.limit })
            : COPY.bookingEditor.bookingLimitUnavailable,
        };
      }
    }
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    try {
      const res = await apiFetch('/api/book', {
        method: 'POST',
        body: JSON.stringify({ eventId, slotIds }),
        gymId,
        signal: controller.signal,
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          code: result.code,
          error: result.error || result.message || `Couldn't complete your booking. Try again.`,
        };
      }
      if (result && result.ok) announceBookingMutation({ type: 'book', eventId, gymId });
      return result;
    } catch (err) {
      if (timedOut) {
        return { ok: false, status: 504, code: 'BOOKING_TIMEOUT', error: 'Booking timed out. Check My Bookings before trying again.' };
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  },

  async bookGuest(eventId, slotId, guestEmail, gymId = null) {
    const res = await apiFetch('/api/book-guest', {
      method: 'POST',
      body: JSON.stringify({ eventId, slotId: slotId ?? null, guestEmail }),
      gymId,
    });
    const result = await res.json().catch(() => ({}));
    if (result && result.ok) announceBookingMutation({ type: 'bookGuest', eventId, gymId });
    return result;
  },

  // cancel / joinWaitlist / leaveWaitlist are COMMANDS: they either happen or
  // they don't, so they throw on refusal rather than returning a flag. That
  // matches what every caller was written against (the raw proxy threw), and it
  // means a failed cancel can never render a success toast.
  //
  // `book` deliberately does NOT throw — a decline there carries information the
  // caller needs (which spot, why), so it returns a NormalizedBookingResult.
  async _command(endpoint, body, whatFailed, gymId = null) {
    const res = await apiFetch(endpoint, { method: 'POST', body: JSON.stringify(body), gymId });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      throw new Error(data.message || data.error || formatCopyText(COPY.api.commandFailed, { action: whatFailed }));
    }
    return data;
  },

  async cancel(bookingId, gymId = null) {
    const out = await this._command('/api/cancel', { bookingId }, COPY.api.cancelAction, gymId);
    announceBookingMutation({ type: 'cancel', bookingId, gymId });
    return out;
  },

  // "Remove" on a studio-cancelled booking: hidden server-side, gym never called.
  async dismissCancelledBookings(bookingIds, gymId = null) {
    const out = await this._command('/api/bookings/dismiss-cancelled', { bookingIds }, COPY.api.cancelAction, gymId);
    announceBookingMutation({ type: 'cancel', bookingId: bookingIds[0], gymId });
    return out;
  },

  // Returns { isPenalty, message? } — prefer provider truth over client window math.
  async getCancelPenalty(bookingId, gymId = null) {
    const res = await apiFetch(`/api/cancel-penalty/${encodeURIComponent(bookingId)}`, { gymId });
    if (!res.ok) throw new Error(COPY.api.cancelPenaltyCheckFailed);
    return res.json();
  },

  async joinWaitlist(eventId, gymId = null) {
    const out = await this._command('/api/waitlist/join', { eventId }, COPY.api.joinWaitlistAction, gymId);
    announceBookingMutation({ type: 'joinWaitlist', eventId, gymId });
    return out;
  },

  async leaveWaitlist(eventId, gymId = null) {
    const out = await this._command('/api/waitlist/leave', { eventId }, COPY.api.leaveWaitlistAction, gymId);
    announceBookingMutation({ type: 'leaveWaitlist', eventId, gymId });
    return out;
  },

  async swapSpot(bookingId, currentSlotId, targetSlotId, gymId = null) {
    const res = await apiFetch('/api/swap', {
      method: 'POST',
      body: JSON.stringify({ bookingId, currentSlotId, targetSlotId }),
      gymId,
    });
    const result = await res.json(); // NormalizedBookingResult
    if (result && result.ok) announceBookingMutation({ type: 'swap', bookingId, gymId });
    return result;
  },

  // Returns NormalizedBooking[], .event populated for both providers (fixed
  // 2026-07-03 for CodexFit — see providers/codexfit.js listBookings doc
  // comment — it resolves via the response's embedded `relations` block when
  // not already inline). bookings.js's renderBookings() is the first caller.
  async getBookings({ silent = false, cacheTtlMs = 0, gyms = null, requireComplete = false } = {}) {
    let incomplete = false; // a gym failed with no last-known rows: never persist the merged list
    const load = async () => {
      debugLog('GET /api/bookings', 'network');
      const myGymsRes = gyms ? null : await this.getMyGyms();
      const linked = (gyms || myGymsRes.gyms || []).filter(isAvailableLink);
      const readOne = async (gymId) => {
        const path = '/api/bookings';
        const key = `${path}?gymId=${encodeURIComponent(gymId)}`;
        const fetcher = (url, options) => withGymLoadState(gymId, () => apiFetch(path, { ...options, gymId }), !silent);
        if (cacheTtlMs) return (await getCachedSWR(key, { ttlMs: cacheTtlMs, fetcher })).data;
        const res = await fetcher(path);
        if (!res.ok) throw new Error("Couldn't load your bookings. Try again.");
        return res.json();
      };

      if (linked.length <= 1) {
        const gymId = linked[0]?.gym_id || linked[0]?.gymId || linked[0]?.id || null;
        if (!gymId && (gyms || myGymsRes?.gyms?.length)) { lastLoadedGymIds = new Set(); return []; }
        if (!gymId) {
          const res = await apiFetch('/api/bookings');
          if (!res.ok) throw new Error("Couldn't load your bookings. Try again.");
          const data = await res.json();
          lastLoadedGymIds = new Set();
          return data.bookings || [];
        }
        const data = await readOne(gymId);
        const gymName = linked[0]?.gym_name || linked[0]?.name || 'Gym';
        lastLoadedGymIds = new Set([gymId]); // Single gym always loaded
        return (data.bookings || []).map((b) => ({
          ...b,
          gymId: b.gymId || gymId,
          gymName: b.gymName || gymName,
          event: b.event ? { ...b.event, gymId: b.event.gymId || gymId, gymName: b.event.gymName || gymName } : b.event,
        }));
      }

      const results = await Promise.all(linked.map(async (g) => {
        const gymId = g.gym_id || g.gymId || g.id;
        const gName = g.gym_name || g.name || gymId;
        return loadGymRows('bookings', gymId, async () => {
          const data = await readOne(gymId);
          return (data.bookings || []).map((b) => ({
            ...b,
            gymId: b.gymId || gymId,
            gymName: b.gymName || gName,
            event: b.event ? { ...b.event, gymId: b.event.gymId || gymId, gymName: b.event.gymName || gName } : b.event,
          }));
        });
      }));
      incomplete = results.some(r => !r.complete);
      if (requireComplete && results.some(r => !r.loaded)) throw new Error("Couldn't check all gym bookings. Pull to refresh.");

      lastLoadedGymIds = new Set(results.filter(r => r.loaded).map(r => r.gymId));
      const all = results.flatMap(r => r.data);
      all.sort((a, b) => new Date(a.event?.startAt || a.event?.start_at || a.start_at || 0) - new Date(b.event?.startAt || b.event?.start_at || b.start_at || 0));
      return all;
    };
    return requireComplete ? load() : withOfflineSnapshot('bookings', load, { persist: () => !incomplete });
  },

  // One gym's bookings straight from the provider (`refresh=1`), annotated like getBookings().
  // Used after a booking/guest mutation so the shared cache never keeps a stale copy.
  async getGymBookings(gymId, { refresh = true } = {}) {
    if (refresh) await invalidateApiCache('/api/bookings').catch(() => {});
    const res = await apiFetch(`/api/bookings${refresh ? '?refresh=1' : ''}`, { gymId });
    if (!res.ok) throw new Error("Couldn't load your bookings. Try again.");
    const data = await res.json();
    return (data.bookings || []).map((b) => ({
      ...b,
      gymId: b.gymId || gymId,
      event: b.event ? { ...b.event, gymId: b.event.gymId || gymId } : b.event,
    }));
  },

  async getWaitlists({ silent = false, cacheTtlMs = 0, gyms = null } = {}) {
    const beginGymLoad = silent ? () => {} : _beginGymLoad;
    const endGymLoad = silent ? () => {} : _endGymLoad;
    let incomplete = false;
    return withOfflineSnapshot('waitlists', async () => {
    debugLog('GET /api/waitlists', 'network');
    const myGymsRes = gyms ? null : await this.getMyGyms();
    const linked = (gyms || myGymsRes.gyms || []).filter(isAvailableLink);
    if (!linked.length && (gyms || myGymsRes?.gyms?.length)) return [];
    // Home passes cacheTtlMs so a repaint reuses the SWR row instead of a network call per render.
    const readCachedGym = async (gymId) => {
      const path = '/api/waitlists';
      const fetcher = (url, options) => apiFetch(path, { ...options, gymId });
      return (await getCachedSWR(`${path}?gymId=${encodeURIComponent(gymId)}`, { ttlMs: cacheTtlMs, fetcher })).data;
    };
    if (linked.length <= 1) {
      const gymId = linked[0]?.gym_id || linked[0]?.gymId || linked[0]?.id || getDefaultGymId();
      let data;
      if (cacheTtlMs && linked[0]) data = await readCachedGym(gymId);
      else {
        const res = await apiFetch('/api/waitlists', { gymId });
        if (!res.ok) throw new Error("Couldn't load your waitlists. Try again.");
        data = await res.json();
      }
      const gymName = linked[0]?.gym_name || linked[0]?.name || 'Gym';
      return (data.waitlists || []).map((w) => ({
        ...w,
        gymId: w.gymId || gymId,
        gymName: w.gymName || gymName,
        event: w.event ? { ...w.event, gymId: w.event.gymId || gymId, gymName: w.event.gymName || gymName } : w.event,
      }));
    }

    const results = await Promise.all(
      linked.map(async (g) => {
        const gymId = g.gym_id || g.gymId || g.id;
        const gName = g.gym_name || g.name || gymId;
        return loadGymRows('waitlists', gymId, async () => {
          beginGymLoad(gymId);
          let data;
          try {
            if (cacheTtlMs) data = await readCachedGym(gymId);
            else {
              const res = await apiFetch('/api/waitlists', { gymId });
              if (!res.ok) throw new Error("Couldn't load your waitlists. Try again.");
              data = await res.json();
            }
          } finally { endGymLoad(gymId); }
          return (data.waitlists || []).map((w) => ({
            ...w,
            gymId: w.gymId || gymId,
            gymName: w.gymName || gName,
            event: w.event ? { ...w.event, gymId: w.event.gymId || gymId, gymName: w.event.gymName || gName } : w.event,
          }));
        });
      })
    );
    incomplete = results.some(r => !r.complete);

    const all = results.flatMap(r => r.data);
    all.sort((a, b) => new Date(a.event?.startAt || a.event?.start_at || a.start_at || 0) - new Date(b.event?.startAt || b.event?.start_at || b.start_at || 0));
    return all;
    }, { persist: () => !incomplete });
  },

  // "Can this account book at all" (WP-J) — distinct from credit arithmetic,
  // which answers "can it afford THIS class".
  async getEligibility(gymId = null, { ttlMs = 300000, loading = false } = {}) {
    return withOfflineSnapshot(`eligibility:${gymId || 'default'}`, async () => {
      if (ttlMs) return getCachedGymResponse('/api/eligibility', gymId, { ttlMs, loading, errorMessage: "Couldn't check your booking allowance. Try again." });
      const res = await apiFetch('/api/eligibility', { gymId });
      if (!res.ok) throw new Error("Couldn't check your booking allowance. Try again.");
      return res.json();
    });
  },

  // Eligibility for EVERY linked gym, keyed by gym id. A merged list needs each
  // row's own gym's answer: one gym being ineligible (no credits, lapsed
  // membership) must not disable booking on another gym's classes.
  async getEligibilityByGym({ gyms = null, loading = false } = {}) {
    const myGymsRes = gyms ? null : await this.getMyGyms().catch(() => ({ gyms: [] }));
    const linked = (gyms || myGymsRes.gyms || []).filter(isAvailableLink);
    const entries = await Promise.all(
      linked.map(async (g) => {
        const gymId = g.gym_id || g.gymId || g.id;
        try { return [gymId, await this.getEligibility(gymId, { loading })]; }
        catch (_) { return [gymId, null]; }
      })
    );
    return Object.fromEntries(entries);
  },

  // Membership changes on renewal, not between page views, so it rides the same
  // IndexedDB SWR cache as every other GET. Without a TTL the Credits &
  // Membership tab re-fetched one provider call PER GYM on every visit, which is
  // why it took seconds to show data that had not changed since the last look.
  async getMembership(gymId = null, { ttlMs = 10 * 60 * 1000, loading = false } = {}) {
    const url = gymId ? `/api/membership?gymId=${encodeURIComponent(gymId)}` : '/api/membership';
    // Snapshot keeps the last answer for an offline read; a failure still throws
    // (unknown), it is never turned into null (confirmed none).
    return withOfflineSnapshot(`membership:${gymId || 'default'}`, async () => {
      const result = await getCachedSWR(url, {
        ttlMs,
        fetcher: (u, o) => withGymLoadState(gymId, () => apiFetch(u.split('?')[0], { ...o, gymId }), loading),
      });
      const data = result.data || {};
      return data.membership || null;
    });
  },

  // One normalized membership result per linked gym. A credit-based gym
  // contributes an explicit null; one provider failing is left out so Home can
  // keep failed membership data distinct from a confirmed no-membership answer.
  async getMembershipsByGym({ gyms = null, loading = false } = {}) {
    const myGymsRes = gyms ? null : await this.getMyGyms().catch(() => ({ gyms: [] }));
    const linked = (gyms || myGymsRes.gyms || []).filter(isAvailableLink);
    const entries = await Promise.all(linked.map(async (g) => {
      const gymId = g.gym_id || g.gymId || g.id;
      try {
        return [gymId, await this.getMembership(gymId, { loading })];
      } catch (_) {
        return null;
      }
    }));
    return Object.fromEntries(entries.filter(Boolean));
  },

  async getNormalizedProfile(gymId = null) {
    return withOfflineSnapshot(`profile:${gymId || 'default'}`, async () => {
      const res = await apiFetch('/api/profile', { gymId });
      if (!res.ok) throw new Error("Couldn't load your profile. Try again.");
      return res.json();
    });
  },

  // Normalized, durable class history for one explicitly-scoped gym. The
  // server owns the lazy backfill and stale refresh; the client only asks for
  // the small aggregate a Home widget needs.
  async getPersonalStats(zone, { refresh = false } = {}) {
    const url = `/api/personal-stats?zone=${encodeURIComponent(zone || 'UTC')}`;
    if (refresh) await invalidateApiCache('/api/personal-stats');
    let result = (await getCachedSWR(url, { ttlMs: 300000, fetcher: apiFetch })).data;
    // Refresh an older cached projection once after upgrading to hourly charts.
    if (result?.patterns && !Array.isArray(result.patterns.hours)) {
      await invalidateApiCache('/api/personal-stats');
      result = (await getCachedSWR(url, { ttlMs: 300000, fetcher: apiFetch })).data;
    }
    return result;
  },

  async getHistory(gymId, { days = 30, limit = 1, top = 1, ttlMs = 6 * 60 * 60 * 1000, loading = false } = {}) {
    const query = { days: String(days), limit: String(limit), top: String(top) };
    if (ttlMs) return getCachedGymResponse('/api/history', gymId, { ttlMs, loading, query, errorMessage: "Couldn't load your class history. Try again." });
    const qs = new URLSearchParams(query);
    const res = await apiFetch(`/api/history?${qs}`, { gymId });
    if (!res.ok) throw new Error("Couldn't load your class history. Try again.");
    return res.json();
  },

  // Official provider attendance totals are capability-gated server-side. The
  // caller always names its gym, preserving per-gym provider isolation.
  async getAttendanceTotals(gymId, { ttlMs = 300000, loading = false } = {}) {
    if (ttlMs) return getCachedGymResponse('/api/attendance-totals', gymId, { ttlMs, loading, errorMessage: "Couldn't load your attendance totals. Try again." });
    const res = await apiFetch('/api/attendance-totals', { gymId });
    if (!res.ok) throw new Error("Couldn't load your attendance totals. Try again.");
    return res.json();
  },

  // Cached with a SHORT ttl: a balance changes when you book or a purchase
  // lands, so it must not be as stale as membership — but re-fetching it per
  // gym on every tab visit is what made Credits & Membership take seconds.
  // Booking invalidates it explicitly (see invalidateApiCache callers).
  async getNormalizedCredits(gymId = null, { ttlMs = 60 * 1000, loading = false } = {}) {
    const url = gymId ? `/api/credits?gymId=${encodeURIComponent(gymId)}` : '/api/credits';
    return withOfflineSnapshot(`credits:${gymId || 'default'}`, async () => {
      const result = await getCachedSWR(url, {
        ttlMs,
        fetcher: (u, o) => withGymLoadState(gymId, () => apiFetch(u.split('?')[0], { ...o, gymId }), loading),
      });
      return (result.data && result.data.credits) || [];
    });
  },

  // Per-gym credit inventories, one call per linked gym. `/api/credits` (above)
  // only ever answers for the currently active gym — the header shows one badge
  // per linked gym, so it needs one balance per linked gym, not the active
  // gym's balance repeated under every badge (the bug this method exists to fix).
  // Returns { [gymId]: NormalizedCredit[] }. A gym whose fetch FAILS is left OUT of
  // the map, never given `[]` (U1-13): `[]` means "you hold no credits", and the
  // Auto-Book card read that as "Insufficient Credits" for a member with credit.
  // A missing key is "unknown", which credit-allowance.js answers permissively.
  async getCreditsByGym({ gyms = null, loading = false } = {}) {
    const myGymsRes = gyms ? null : await this.getMyGyms().catch(() => ({ gyms: [] }));
    const linked = (gyms || myGymsRes.gyms || []).filter(isAvailableLink);
    const entries = await Promise.all(
      linked.map(async (g) => {
        const gymId = g.gym_id || g.gymId || g.id;
        try {
          return [gymId, await this.getNormalizedCredits(gymId, { loading })];
        } catch (_) {
          return null;
        }
      })
    );
    return Object.fromEntries(entries.filter(Boolean));
  },

  // U1-12: ask the server (competing-bookings.js, cross-gym) whether booking this
  // class now would clash with anything the member already holds or has queued.
  // Returns the warnings; the client never derives an overlap itself.
  async checkOverlap(subject, gymId = null) {
    const res = await apiFetch('/api/overlap-check', {
      method: 'POST',
      body: JSON.stringify({
        eventId: subject.eventId, startAt: subject.startAt,
        durationMin: subject.durationMin, className: subject.className, gymId,
      }),
      gymId,
    });
    if (!res.ok) throw new Error("Couldn't check for clashing classes. Try again.");
    return (await res.json()).warnings || [];
  },

  // Auto-Book Queue
  async getAutoBookings({ gymIds = [], loading = false } = {}) {
    const result = await getCachedSWR('/api/auto-book', {
      ttlMs: 30000,
      fetcher: (url, options) => withGymLoadState(gymIds, () => apiFetch(url, options), loading),
    });
    return result.data;
  },

  async addAutoBooking(bookingData) {
    const res = await apiFetch('/api/auto-book', {
      method: 'POST',
      body: JSON.stringify(bookingData)
    });
    if (res.ok) invalidateApiCache('/api/auto-book').catch(() => {});
    const body = await res.json().catch(() => ({}));
    // Throw on a refusal (409 duplicate, 429 quota, ...): callers used to announce
    // "Successfully scheduled" over any JSON body, whatever the status (C5-3).
    if (!res.ok) {
      const err = new Error(body.message || `Couldn't schedule Auto-Book. Try again.`);
      // Structured, so a caller can branch on the refusal without parsing prose:
      // 'OVERLAP_CONFIRM_REQUIRED' (nothing was queued; resubmit with
      // `confirmOverlap: true` after showing `warnings`), 'DUPLICATE_AUTO_BOOK'.
      err.status = res.status;
      err.code = body.code || null;
      err.warnings = Array.isArray(body.warnings) ? body.warnings : [];
      throw err;
    }
    return body;
  },

  async updateAutoBooking(id, preferences, studioPreferenceDraft = null) {
    const res = await apiFetch(`/api/auto-book/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ preferences, studioPreferenceDraft })
    });
    if (res.ok) invalidateApiCache('/api/auto-book').catch(() => {});
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(body.message || `Couldn't update Auto-Book. Try again.`);
      err.status = res.status;
      err.code = body.code || null;
      throw err;
    }
    return body;
  },

  async deleteAutoBooking(id) {
    const res = await apiFetch(`/api/auto-book/${id}`, {
      method: 'DELETE'
    });
    if (res.ok) invalidateApiCache('/api/auto-book').catch(() => {});
    return res.json();
  },

  async simulateRelease() {
    const res = await apiFetch('/api/simulate-release', { method: 'POST' });
    return res.json();
  },

  // Auto-Upgrade
  async getAutoUpgrades({ gymIds = [], loading = false } = {}) {
    return withOfflineSnapshot('auto-upgrades', async () => {
      const result = await getCachedSWR('/api/auto-upgrade', {
        ttlMs: 30000,
        fetcher: (url, options) => withGymLoadState(gymIds, () => apiFetch(url, options), loading),
      });
      return result.data;
    });
  },

  async addAutoUpgrade(upgradeData) {
    const res = await apiFetch('/api/auto-upgrade', {
      method: 'POST',
      body: JSON.stringify(upgradeData)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || "Couldn't turn on Auto-Upgrade. Try again.");
    }
    invalidateApiCache('/api/auto-upgrade').catch(() => {});
    return res.json();
  },

  async updateAutoUpgrade(id, preferences, bookingId = null) {
    const res = await apiFetch(`/api/auto-upgrade/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ preferences, bookingId })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || "Couldn't update Auto-Upgrade. Try again.");
    }
    invalidateApiCache('/api/auto-upgrade').catch(() => {});
    return res.json();
  },

  async deleteAutoUpgrade(id, gymId = null) {
    const res = await apiFetch(`/api/auto-upgrade/${id}`, {
      method: 'DELETE',
      gymId,
    });
    if (res.ok) invalidateApiCache('/api/auto-upgrade').catch(() => {});
    return res.json();
  },

  // What's New (WN-1): the newest published, undismissed post for this account, or null.
  async getWhatsNew() {
    const res = await apiFetch('/api/whats-new', { quiet: true });
    if (!res.ok) throw new Error('Failed to load What\'s New');
    const data = await res.json();
    return data && data.announcement ? data.announcement : null;
  },
  async dismissWhatsNew(id) {
    const res = await apiFetch(`/api/whats-new/${encodeURIComponent(id)}/dismiss`, { method: 'POST', quiet: true });
    if (!res.ok && res.status !== 404) throw new Error('Failed to dismiss What\'s New');
    return true;
  },

  // Settings & Preferences
  async getSettings(gymId = null) {
    if (gymId) {
      return withOfflineSnapshot(`settings:${gymId}`, async () => {
        const res = await apiFetch('/api/settings', { gymId });
        if (!res.ok) throw new Error("Couldn't load your settings. Try again.");
        return res.json();
      });
    }
    return withOfflineSnapshot('settings:account', async () => {
      const result = await getCachedSWR('/api/settings', { ttlMs: 300000, fetcher: apiFetch });
      return result.data;
    });
  },

  /**
   * Save ONLY the settings you changed — `{ theme: 'dark' }`, not the whole blob.
   *
   * Settings are stored in two places: account-scoped keys belong to the person,
   * everything else belongs to one gym. Sending the whole blob meant every save
   * rewrote the gym half too, with nothing saying WHICH gym — so a theme change
   * silently wrote settings against whichever gym the server happened to pick.
   *
   * Pass `gymId` whenever the patch touches a gym-scoped key; the server refuses
   * to guess one on a multi-gym account (400).
   */
  async updateSettings(patch, gymId = null) {
    const res = await apiFetch('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
      gymId,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || "Couldn't save your settings. Try again.");
    }
    if (res.ok) invalidateApiCache('/api/settings').catch(() => {});
    return res.json();
  },

  // Spot-map preferences were never fanned out across linked gyms (found
  // 2026-09-02, alongside the metadata-collision bugs) — `/api/studio-
  // preferences` resolves to whichever gym is currently ACTIVE server-side,
  // so a merged multi-gym view reading `prefs[studioId]` for a non-active
  // gym's studio got either nothing or (worse, on an id collision) the
  // active gym's preference for an unrelated studio. Fans out like getBookings/
  // getCreditsByGym. The returned object carries BOTH the bare `studioId` key
  // (back-compat for n=1 / single-gym contexts that don't have a gymId to
  // hand) and a `${gymId}:${studioId}` key — callers with a gymId in scope
  // should prefer the qualified key.
  async getStudioPreferences(gymId = null) {
    if (gymId) {
      return withOfflineSnapshot(`studio-preferences:${gymId}`, async () => {
        const res = await apiFetch('/api/studio-preferences', { gymId });
        if (!res.ok) throw new Error("Couldn't load studio preferences. Try again.");
        const data = await res.json();
        const scoped = {};
        Object.entries(data || {}).forEach(([studioId, prefs]) => {
          scoped[studioId] = prefs;
          scoped[`${gymId}:${studioId}`] = prefs;
        });
        return scoped;
      });
    }
    return withOfflineSnapshot('studio-preferences', async () => {
    const myGymsRes = await this.getMyGyms().catch(() => ({ gyms: [] }));
    const linked = (myGymsRes.gyms || []).filter(isAvailableLink);
    if (!linked.length && myGymsRes.gyms?.length) return {};
    if (linked.length <= 1) {
      const gymId = linked[0]?.gym_id || linked[0]?.id;
      const result = await getCachedSWR(`/api/studio-preferences?gymId=${encodeURIComponent(gymId || '')}`, { ttlMs: 300000, fetcher: () => apiFetch('/api/studio-preferences', { gymId }) });
      return result.data;
    }
    const results = await Promise.all(
      linked.map(async (g) => {
        const gymId = g.gym_id || g.gymId || g.id;
        try {
          const res = await apiFetch('/api/studio-preferences', { gymId });
          if (!res.ok) return null;
          return { gymId, data: await res.json() };
        } catch (err) {
          if (isOfflineForMutation()) throw err;
          return null;
        }
      })
    );
    const merged = {};
    results.filter(Boolean).forEach(({ gymId, data }) => {
      Object.entries(data || {}).forEach(([studioId, prefs]) => {
        merged[studioId] = prefs; // back-compat bare key — last gym processed wins, same as before this fix
        merged[`${gymId}:${studioId}`] = prefs;
      });
    });
    return merged;
    });
  },

  // Auto-Books/Auto-Upgrades that rely on this studio's shared map (gym-scoped).
  async getStudioMapUsage(studioId, gymId = null) {
    const res = await apiFetch(`/api/studio-preferences/${studioId}/usage`, { gymId });
    if (!res.ok) throw new Error("Couldn't check your studio map. Try again.");
    return res.json();
  },

  async updateStudioPreferences(studioId, preferences, gymId = null) {
    const res = await apiFetch(`/api/studio-preferences/${studioId}`, {
      method: 'PUT',
      body: JSON.stringify({ preferences }),
      gymId,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || "Couldn't save studio preferences. Try again.");
    await invalidateApiCache('/api/studio-preferences').catch(() => {});
    await Promise.all([
      deleteOfflineSnapshot('studio-preferences'),
      deleteOfflineSnapshot(`studio-preferences:${gymId || 'default'}`),
    ]);
    try {
      window.dispatchEvent(new CustomEvent('app-studio-preferences-mutated', {
        detail: { gymId, studioId, preferences },
      }));
    } catch (_) { /* non-browser test/runtime */ }
    return data;
  },

  // Backup & Import/Export
  async exportConfig() {
    const res = await apiFetch('/api/config/export');
    return res.json();
  },

  async importConfig(configData) {
    const res = await apiFetch('/api/config/import', {
      method: 'POST',
      body: JSON.stringify(configData)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || `Couldn't import settings. Try again.`);
    invalidateApiCache('').catch(() => {});
    return data;
  },

  // Web Push Notifications
  async getVapidPublicKey() {
    const res = await apiFetch('/api/push/vapid-public-key');
    const data = await res.json();
    return data.publicKey;
  },

  async subscribePush(subscription) {
    const res = await apiFetch('/api/push/subscribe', {
      method: 'POST',
      body: JSON.stringify({ subscription })
    });
    return res.json();
  },

  async unsubscribePush(endpoint) {
    const res = await apiFetch('/api/push/unsubscribe', {
      method: 'POST',
      body: JSON.stringify({ endpoint })
    });
    return res.json();
  },

  async triggerPushTest() {
    const res = await apiFetch('/api/push/test', {
      method: 'POST'
    });
    return res.json();
  },

  // Send a sample of a specific notification type to all devices (debug).
  async triggerPushTestType(type) {
    const res = await apiFetch(`/api/push/test/${encodeURIComponent(type)}`, {
      method: 'POST'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || "Couldn't send test notification. Check permissions and try again.");
    }
    return res.json();
  },

  // Report a successful manual/quick booking so the server can fan out a push to all devices.
  async notifyBookingSuccess(ctx) {
    const res = await apiFetch('/api/notify/booking-success', {
      method: 'POST',
      body: JSON.stringify(ctx)
    });
    return res.json();
  },

  // Push freshly-fetched bookings to the server to keep the reminder cache warm.
  // Only syncs gyms that successfully loaded (lastLoadedGymIds), so a transient
  // fetch failure doesn't wipe that gym's reminder cache (C3-x, 2026-10-06).
  async syncBookings(bookings) {
    // Skip sync if nothing loaded (withOfflineSnapshot returned cached snapshot)
    if (lastLoadedGymIds.size === 0) return { success: true };
    const res = await apiFetch('/api/bookings/sync', {
      method: 'POST',
      body: JSON.stringify({ bookings, gymIds: Array.from(lastLoadedGymIds) })
    });
    return res.json();
  },

  // Calendar feed
  async getCalendarStatus(gymId = null) {
    return withOfflineSnapshot('calendar-status', async () => {
      const res = await apiFetch('/api/calendar/status', { gymId });
      if (!res.ok) throw new Error("Couldn't load calendar settings. Try again.");
      return res.json();
    });
  },
  async enableCalendar(opts = {}, gymId = null) {
    const res = await apiFetch('/api/calendar/enable', {
      method: 'POST',
      body: JSON.stringify(opts),
      gymId,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || "Couldn't turn on calendar feed. Try again.");
    return data;
  },
  async disableCalendar(gymId = null) {
    const res = await apiFetch('/api/calendar/disable', { method: 'POST', gymId });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || "Couldn't turn off calendar feed. Try again.");
    return data;
  },
  async rotateCalendar(gymId = null) {
    const res = await apiFetch('/api/calendar/rotate', { method: 'POST', gymId });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || "Couldn't reset your calendar link. Try again.");
    return data;
  },
  async refreshCalendar(gymId = null) {
    const res = await apiFetch('/api/calendar/refresh', { method: 'POST', gymId });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || "Couldn't refresh calendar feed. Try again.");
    return data;
  },

  // NOTE: `addBundleToCart`/`getCart` (a standalone "add to website cart" /
  // "view cart" pair, distinct from the in-app checkout below) were removed
  // here 2026-09-26 (C2-1) — dead code even before the v1→v2 cart migration:
  // no UI ever called them, `/api/cart/add-bundle/:bundleId` called the now-
  // retired v1 `/cart/add_bundle`, and `GET /api/cart` this hit never existed
  // as a server route at all. The website-cart fallback these implied is
  // handled by the static `creditGymWebsiteUrl` link in credits.js instead.

  // In-app checkout: add bundle (qty times) + fetch saved cards
  async checkoutInit(bundleId, quantity = 1, gymId = null) {
    const res = await apiFetch(`/api/cart/checkout/init/${bundleId}`, {
      method: 'POST',
      body: JSON.stringify({ quantity }),
      gymId,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || "Couldn't start checkout. Try again.");
    }
    return res.json();
  },

  // In-app checkout: set card, place order, await Stripe settlement.
  // Returns { status: 'paid' | 'failed' | 'requires_action', orderId, error }
  async checkoutConfirm(instance, paymentMethodId, gymId = null) {
    const res = await apiFetch('/api/cart/checkout/confirm', {
      method: 'POST',
      body: JSON.stringify({ instance, paymentMethodId }),
      gymId,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Payment could not be completed. Check your card details and try again.');
    }
    return res.json();
  }
};

// Clear API response cache on logout to prevent cross-user data leakage
window.addEventListener('app-logout-triggered', () => {
  setCacheKeyPrefix('');
  clearApiCache().catch(() => {});
});
