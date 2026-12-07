import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api.js', () => ({ api: { getWhatsNew: vi.fn(), dismissWhatsNew: vi.fn() } }));
import { api } from '../api.js';
import {
  homeWhatsNewWidget, whatsNewMarkup, bodyParagraphs, visiblePost, readCachedPost, writeCachedPost,
  readPending, addPending, setExpanded, dismissPost, sendDismiss,
} from './home-whats-new.js';
import { mountWidget } from './widget-registry.js';

const post = { id: 7, title: 'Teams are here', summary: 'Train with friends.', body: 'First para.\n\nSecond para.', publishedAt: '2026-12-07' };
const tick = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('appUserId', 'u1');
  api.getWhatsNew.mockReset();
  api.dismissWhatsNew.mockReset();
});

describe('pure helpers', () => {
  it('splits plain text into paragraphs', () => {
    expect(bodyParagraphs('a\r\n\r\nb\n\n\n c ')).toEqual(['a', 'b', 'c']);
    expect(bodyParagraphs(null)).toEqual([]);
  });
  it('hides a post that was dismissed here', () => {
    expect(visiblePost(post, ['7'])).toBeNull();
    expect(visiblePost(post, [])).toBe(post);
    expect(visiblePost(null, [])).toBeNull();
  });
  it('escapes every server string in the markup', () => {
    const html = whatsNewMarkup({ id: '"><img src=x onerror=alert(1)>', title: '<b>t</b>', summary: '<script>s</script>', body: '<img src=x onerror=1>\n\n"quoted" & more' });
    const host = document.createElement('div');
    host.innerHTML = html;
    expect(host.querySelector('img, script, b')).toBeNull();
    expect(host.textContent).toContain('<b>t</b>');
    expect(host.textContent).toContain('"quoted" & more');
  });
  it('is not expandable when there is no body', () => {
    const host = document.createElement('div');
    host.innerHTML = whatsNewMarkup({ ...post, body: '' });
    expect(host.querySelector('[data-wn-toggle]')).toBeNull();
    expect(host.querySelector('.wn-more')).toBeNull();
  });
  it('setExpanded toggles aria-expanded, inert and the label', () => {
    const host = document.createElement('div');
    host.innerHTML = whatsNewMarkup(post);
    const card = host.querySelector('.wn-card');
    const toggle = card.querySelector('[data-wn-toggle]');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(card.querySelector('[data-wn-panel]').hasAttribute('inert')).toBe(true);
    setExpanded(card, true);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(card.querySelector('[data-wn-panel]').hasAttribute('inert')).toBe(false);
    expect(toggle.textContent).toContain('Show less');
    setExpanded(card, false);
    expect(toggle.textContent).toContain('Read more');
  });
});

describe('widget load', () => {
  it('fetches and caches on the first visit', async () => {
    api.getWhatsNew.mockResolvedValue(post);
    const d = await homeWhatsNewWidget.load();
    expect(d).toEqual({ post, fresh: true });
    expect(readCachedPost()).toEqual(post);
  });
  it('answers from the device copy on a repeat visit and revalidates', async () => {
    writeCachedPost(post);
    api.getWhatsNew.mockResolvedValue(null);
    const changed = vi.fn();
    window.addEventListener('app-whats-new-changed', changed);
    const d = await homeWhatsNewWidget.load();
    expect(d).toEqual({ post, fresh: false });
    await tick();
    expect(readCachedPost()).toBeNull();
    expect(changed).toHaveBeenCalled();
    window.removeEventListener('app-whats-new-changed', changed);
  });
  it('returns null (nothing rendered) when there is no post or the fetch fails', async () => {
    api.getWhatsNew.mockResolvedValue(null);
    expect(await homeWhatsNewWidget.load()).toBeNull();
    localStorage.clear(); localStorage.setItem('appUserId', 'u1');
    api.getWhatsNew.mockRejectedValue(new Error('offline'));
    expect(await homeWhatsNewWidget.load()).toBeNull();
    expect(readCachedPost()).toBeUndefined();
  });
  it('never shows a post whose dismissal is still pending', async () => {
    addPending(7);
    api.getWhatsNew.mockResolvedValue(post);
    api.dismissWhatsNew.mockRejectedValue(new Error('offline'));
    expect(await homeWhatsNewWidget.load()).toBeNull();
  });
});

describe('mounted card', () => {
  const mount = async () => {
    const el = document.createElement('section');
    el.className = 'home-widget';
    document.body.appendChild(el);
    await mountWidget(el, homeWhatsNewWidget, {}, { contextKey: 'k' });
    return el;
  };
  it('renders hidden with no post (no empty card)', async () => {
    api.getWhatsNew.mockResolvedValue(null);
    const el = await mount();
    expect(el.hidden).toBe(true);
    expect(el.querySelector('.wn-card')).toBeNull();
  });
  it('renders collapsed, expands on tap', async () => {
    api.getWhatsNew.mockResolvedValue(post);
    const el = await mount();
    expect(el.hidden).toBe(false);
    expect(el.querySelector('.wn-post-title').textContent).toBe('Teams are here');
    const toggle = el.querySelector('[data-wn-toggle]');
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });
  it('dismiss hides at once, keeps it hidden through a failing server, and retries', async () => {
    api.getWhatsNew.mockResolvedValue(post);
    api.dismissWhatsNew.mockRejectedValue(new Error('offline'));
    const el = await mount();
    el.querySelector('.wn-dismiss').click();
    await tick();
    expect(el.hidden).toBe(true);
    expect(readCachedPost()).toBeNull();
    expect(readPending()).toEqual(['7']);
    api.dismissWhatsNew.mockResolvedValue(true);
    await sendDismiss(7);
    expect(readPending()).toEqual([]);
  });
});

describe('dismissPost', () => {
  it('records pending, clears the cache and calls the server', async () => {
    writeCachedPost(post);
    api.dismissWhatsNew.mockResolvedValue(true);
    dismissPost(7, null);
    await tick();
    expect(api.dismissWhatsNew).toHaveBeenCalledWith(7);
    expect(readCachedPost()).toBeNull();
    expect(readPending()).toEqual([]);
  });
});
