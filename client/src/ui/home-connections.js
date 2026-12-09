import { nav } from '../nav-controller.js';
import { renderGymBanner, expiredGyms } from './gym-banner.js';

// The Home slot of the one banner (gym-banner.js): no provider request, rendered bare at the top of Home.
export const homeConnectionsWidget = {
  id: 'connections', order: 10, title: 'Gym connections',
  isVisible: (ctx) => expiredGyms(ctx.allGyms).length > 0,
  load: (ctx) => expiredGyms(ctx.allGyms),
  render(el, expired, ctx) {
    const gyms = ctx?.allGyms || [];
    el.closest('.home-widget')?.classList.add('home-widget--banner');
    const button = renderGymBanner(el, expired, {
      onReconnectOne: async (gym) => {
        const { openLinkGymModal } = await import('./settings.js');
        openLinkGymModal(gym.gym_id, gyms.find((item) => item.gym_id === gym.gym_id));
      },
      onReconnectMany: () => (window.switchTab ? window.switchTab('settings', { section: 'gyms' }) : null),
    });
    const reconnect = new URLSearchParams(location.search).get('reconnect');
    if (button && expired.length === 1 && expired[0].gym_id === reconnect) {
      const url = new URL(location.href);
      url.searchParams.delete('reconnect');
      nav.replaceUrl(url.pathname + url.search + url.hash);
      queueMicrotask(() => button.click());
    }
  },
};
