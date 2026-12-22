import { describe, it, expect, vi, afterEach } from 'vitest';
import { avatarMarkup, avatarInitial } from './avatar.js';

const mount = (html) => { document.body.innerHTML = html; return document.body.firstElementChild; };
const PHOTO = '/api/instructor-photo/g/1';

afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

describe('instructor avatar', () => {
  it('paints the initial straight away with no url, and no img at all', () => {
    for (const url of ['', null, 'javascript:alert(1)']) {
      const el = mount(avatarMarkup({ name: 'nickol', url }));
      expect(el.textContent).toBe('N');
      expect(el.querySelector('img')).toBeNull();
    }
    expect(avatarInitial('  Émilie')).toBe('É');
    expect(avatarInitial('')).toBe('?');
  });

  it('keeps the initial, without alt text, until the photo loads', () => {
    const el = mount(avatarMarkup({ name: 'Nickol', url: 'https://cdn.example/n.jpg' }));
    expect(el.classList.contains('is-loaded')).toBe(false);
    expect(el.querySelector('img').getAttribute('alt')).toBe('');
    el.querySelector('img').dispatchEvent(new Event('load'));
    expect(el.classList.contains('is-loaded')).toBe(true);
    expect(el.textContent).toBe('N');
  });

  it('drops a failed photo and keeps the initial', () => {
    const el = mount(avatarMarkup({ name: 'Nickol', url: 'https://cdn.example/missing.jpg' }));
    el.querySelector('img').dispatchEvent(new Event('error'));
    expect(el.querySelector('img')).toBeNull();
    expect(el.classList.contains('is-loaded')).toBe(false);
    expect(el.textContent).toBe('N');
  });

  it('retries the photo proxy once, still showing the initial, then gives up', () => {
    vi.useFakeTimers();
    const el = mount(avatarMarkup({ name: 'Nickol', url: PHOTO }));
    el.querySelector('img').dispatchEvent(new Event('error'));
    vi.advanceTimersByTime(3500);
    expect(el.querySelector('img').getAttribute('src')).toBe(`${PHOTO}?r=1`);
    el.querySelector('img').dispatchEvent(new Event('error'));
    expect(el.querySelector('img')).toBeNull();
    expect(el.textContent).toBe('N');
  });
});
