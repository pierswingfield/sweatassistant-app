import { describe, it, expect } from 'vitest';
import { homeConnectionsWidget } from './home-connections.js';
import { gymBannerHtml, expiredGyms } from './gym-banner.js';
import { mountWidget } from './widget-registry.js';

const link = (gym_id, status = 'needs_relogin') => ({ gym_id, status, gym_name: `${gym_id} Studio` });

describe('the one gym banner on Home', () => {
  it('is one banner with a single Reconnect action for one expired gym; syncing and healthy gyms add nothing', async () => {
    const ctx = { allGyms: [link('first'), link('healthy', 'active'), link('pending', 'syncing')] };
    const el = document.createElement('section');
    await mountWidget(el, homeConnectionsWidget, ctx);
    expect(el.querySelectorAll('.app-banner')).toHaveLength(1);
    expect(el.querySelector('.app-banner').getAttribute('role')).toBe('status');
    expect(el.querySelector('.app-banner-title').textContent).toBe('Reconnect first Studio');
    expect([...el.querySelectorAll('button')].map(b => [b.dataset.reconnectGym, b.getAttribute('aria-label')])).toEqual([['first', 'Reconnect first Studio']]);
    expect(el.textContent).not.toContain('healthy Studio');
    expect(el.textContent).not.toContain('Syncing');
  });

  it('several expired gyms collapse to one banner, and it clears when they recover', async () => {
    const ctx = { allGyms: [link('first'), link('second')] };
    expect(homeConnectionsWidget.isVisible(ctx)).toBe(true);
    const el = document.createElement('section');
    await mountWidget(el, homeConnectionsWidget, ctx);
    expect(el.querySelectorAll('.app-banner')).toHaveLength(1);
    expect(el.querySelector('.app-banner-title').textContent).toBe('Reconnect 2 gyms');
    expect(homeConnectionsWidget.isVisible({ allGyms: ctx.allGyms.map(gym => ({ ...gym, status: 'active' })) })).toBe(false);
    expect(homeConnectionsWidget.isVisible({ allGyms: [] })).toBe(false);
    expect(gymBannerHtml([])).toBe('');
  });

  it('escapes the gym name in the title and the accessible action', () => {
    const html = gymBannerHtml(expiredGyms([{ ...link('first'), gym_name: 'A <script> & "Studio"' }]));
    const host = document.createElement('div');
    host.innerHTML = html;
    expect(host.querySelector('script')).toBeNull();
    expect(host.querySelector('.app-banner-title').textContent).toBe('Reconnect A <script> & "Studio"');
    expect(host.querySelector('button').getAttribute('aria-label')).toBe('Reconnect A <script> & "Studio"');
  });
});
