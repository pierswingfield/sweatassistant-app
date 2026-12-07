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

it('renders stickers as same-origin images with alt text, and keeps an unknown stored id visible', async () => {
  const host = document.createElement('section');
  document.body.append(host);
  const expiresAt = new Date(Date.now() + 3600_000).toISOString();
  memberRequest.mockResolvedValueOnce({ pokes: [
    { id: 'a', teamId: 't', sticker: 'big-pump', sender: { name: 'Ana' }, expiresAt },
    { id: 'b', teamId: 't', sticker: 'retired-id', sender: { name: 'Ben' }, expiresAt },
  ], used: false });
  mountTeamPokes(host, { teamId: 't' });
  await vi.waitFor(() => expect(host.querySelectorAll('.dibs-sticker-tray .dibs-sticker')).toHaveLength(2));
  const pickerImages = [...host.querySelectorAll('.dibs-sticker-grid img')];
  expect(pickerImages).toHaveLength(6);
  for (const img of pickerImages) {
    expect(img.getAttribute('src')).toMatch(/^\/stickers\/[a-z]+\.svg$/);
    expect(img.alt).not.toBe('');
  }
  expect(host.querySelector('.dibs-sticker-grid svg')).toBeNull();
  const [known, unknown] = host.querySelectorAll('.dibs-sticker-tray .dibs-sticker');
  expect(known.getAttribute('aria-label')).toBe('Big pump! from Ana');
  expect(unknown.getAttribute('aria-label')).toBe('Poke! from Ben');
  expect(unknown.querySelector('img').getAttribute('src')).toBe('/stickers/droplet.svg');
});

it('confirms a send with the green tick for 2 seconds, then hides the button outright', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const host = document.createElement('section');
    document.body.append(host);
    const nextAvailableAt = new Date(Date.now() + 3600_000).toISOString();
    const poke = { id: 'p', teamId: 't', sticker: 'good-luck', sender: { name: 'Me' }, expiresAt: nextAvailableAt };
    memberRequest.mockResolvedValueOnce({ pokes: [], used: false }).mockResolvedValueOnce({ poke, nextAvailableAt });
    mountTeamPokes(host, { teamId: 't' });
    const trigger = host.querySelector('[data-poke]');
    await vi.waitFor(() => expect(trigger.disabled).toBe(false));
    expect(trigger.classList.contains('is-sent')).toBe(false);
    trigger.click();
    host.querySelector('[data-sticker="good-luck"]').click();
    await vi.waitFor(() => expect(trigger.classList.contains('is-sent')).toBe(true));
    expect(trigger.hidden).toBe(false);
    expect(trigger.disabled).toBe(true);
    expect(trigger.querySelector('path').getAttribute('d')).toBe('m5 13 4 4L19 7');
    vi.advanceTimersByTime(1500);
    expect(trigger.hidden).toBe(false);
    vi.advanceTimersByTime(700);
    expect(trigger.hidden).toBe(true);
    expect(trigger.classList.contains('is-sent')).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

it('a reload after today\'s send never shows the tick: the button is simply hidden', async () => {
  const host = document.createElement('section');
  document.body.append(host);
  memberRequest.mockResolvedValueOnce({ pokes: [], used: true, nextAvailableAt: new Date(Date.now() + 3600_000).toISOString() });
  mountTeamPokes(host, { teamId: 't' });
  const trigger = host.querySelector('[data-poke]');
  await vi.waitFor(() => expect(trigger.hidden).toBe(true));
  expect(trigger.classList.contains('is-sent')).toBe(false);
});
