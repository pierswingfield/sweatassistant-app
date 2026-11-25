import { afterEach, expect, it, vi } from 'vitest';
import { showToast } from '../main.js';
import { memberRequest } from './member-features.js';
import { mountTeamPokes } from './team-pokes.js';
import { createToastStack } from './toast-stack.js';

vi.mock('../main.js', () => ({ showToast: vi.fn() }));
vi.mock('./member-features.js', () => ({ memberRequest: vi.fn() }));
vi.mock('./teams-ui.js', () => ({ attendeeAvatarHtml: () => '' }));

afterEach(() => {
  window.dispatchEvent(new Event('app-logout-triggered'));
  document.body.replaceChildren();
  vi.resetAllMocks();
});

it('clears only the poke error on retry, then posts with the original request key', async () => {
  const host = document.createElement('section');
  const container = document.createElement('div');
  document.body.append(host, container);
  const stack = createToastStack(container, { reducedMotion: () => true });
  showToast.mockImplementation(message => {
    const toast = document.createElement('div');
    toast.textContent = message;
    return stack.show(toast, { duration: 0 });
  });
  const unrelated = showToast('Independent error');
  const nextAvailableAt = new Date(Date.now() + 3600_000).toISOString();
  const poke = {
    id: 'poke', teamId: 'test', sticker: 'good-luck',
    sender: { name: 'Solo member' }, expiresAt: nextAvailableAt,
  };
  memberRequest.mockResolvedValueOnce({ pokes: [], used: false })
    .mockRejectedValueOnce(Object.assign(new Error('Temporary failure'), { status: 503 }))
    .mockResolvedValueOnce({ poke, nextAvailableAt });

  mountTeamPokes(host, { teamId: 'test' });
  const trigger = host.querySelector('[data-poke]');
  await vi.waitFor(() => expect(trigger.disabled).toBe(false));
  trigger.click();
  const sticker = host.querySelector('[data-sticker="good-luck"]');
  sticker.click();
  await vi.waitFor(() => expect(showToast).toHaveBeenCalledTimes(2));
  const retryError = showToast.mock.results[1].value;
  expect(retryError.el.textContent).toMatch(/retry/);

  sticker.click();
  expect(retryError.leaving).toBe(true);
  expect(unrelated.leaving).toBe(false);
  await vi.waitFor(() => expect(host.querySelector('.dibs-sticker-tray [data-sticker-art="good-luck"]')).not.toBeNull());
  expect(memberRequest.mock.calls[2][1].body.requestKey).toBe(memberRequest.mock.calls[1][1].body.requestKey);
  expect(trigger.disabled).toBe(true);
  expect(unrelated.leaving).toBe(false);
});
