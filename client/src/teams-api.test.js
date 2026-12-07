import { beforeEach, expect, it, vi } from 'vitest';

const store = new Map();
vi.mock('./api.js', () => ({ apiFetch: vi.fn() }));
vi.mock('./cache.js', () => ({
  readCached: vi.fn(async (k) => (store.has(k) ? { data: store.get(k), stale: true } : null)),
  setCached: vi.fn(async (k, d, _ttl, { shouldWrite } = {}) => { if (!shouldWrite || shouldWrite()) store.set(k, d); return true; }),
  invalidateApiCache: vi.fn(async (prefix) => { for (const k of [...store.keys()]) if (k.startsWith(prefix)) store.delete(k); }),
}));

import { apiFetch } from './api.js';
import { invalidateApiCache } from './cache.js';
import { teamsApi } from './teams-api.js';

const ok = (body) => ({ ok: true, status: 200, json: async () => body });

beforeEach(() => { store.clear(); vi.clearAllMocks(); });

it('writes list reads through to the device cache and peeks them back', async () => {
  apiFetch.mockResolvedValueOnce(ok({ teams: [{ id: 't1' }] }));
  expect(await teamsApi.peekList()).toBeNull();
  await teamsApi.list();
  await new Promise((r) => setTimeout(r, 0));
  expect(await teamsApi.peekList()).toEqual({ teams: [{ id: 't1' }] });
});

it('drops cached Teams entries after any write', async () => {
  apiFetch.mockResolvedValueOnce(ok({ teams: [] }));
  await teamsApi.list();
  await new Promise((r) => setTimeout(r, 0));
  apiFetch.mockResolvedValueOnce(ok({}));
  await teamsApi.leave('t1');
  expect(invalidateApiCache).toHaveBeenCalledWith('/api/teams');
  expect(await teamsApi.peekList()).toBeNull();
});

it('does not re-cache a read that was in flight when a write landed', async () => {
  let release;
  apiFetch.mockImplementationOnce(() => new Promise((r) => { release = () => r(ok({ teams: [{ id: 'old' }] })); }));
  const pending = teamsApi.list();
  apiFetch.mockResolvedValueOnce(ok({}));
  await teamsApi.setPinned('t1', true);
  release();
  await pending;
  await new Promise((r) => setTimeout(r, 0));
  expect(await teamsApi.peekList()).toBeNull();
});
