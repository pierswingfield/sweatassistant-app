// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../main', () => ({
  cache: {}, userSettings: {}, showToast: vi.fn(), refreshUserData: vi.fn(),
  updateCreditBadge: vi.fn(), gymSetting: vi.fn(),
}));
vi.mock('./timetable', () => ({
  metadata: { instructors: [] }, loadMetadata: vi.fn(), getStudioMapInfo: vi.fn(),
  pickStudioPrefs: vi.fn(), rowGroupsForStudio: vi.fn(), mobileRotationForStudio: vi.fn(),
  frontForStudio: vi.fn(), openGuestBookingModal: vi.fn(),
}));
import { userSettings } from '../main';
import { paintBookingLists } from './bookings.js';

const waitlist = { event: { id: '42', gymId: 'test', startAt: '2030-06-01T12:00:00Z', timeZone: 'UTC', name: 'Ride 45', discipline: 'Ride', studioName: 'Studio One', instructors: [{ name: 'Alex' }] } };

describe('waitlist card rendering', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="app-panel-my-bookings"><div id="app-bookings-list"></div><section id="app-waitlists-section"><div id="app-waitlists-list"></div></section></div>';
    window.matchMedia = () => ({ matches: false, addEventListener() {} });
  });
  it.each(['separate', 'combined'])('renders a waitlist in the %s layout', (view) => {
    userSettings.bookingsView = view;
    paintBookingLists([], [], [waitlist]);
    const container = document.getElementById(view === 'separate' ? 'app-waitlists-list' : 'app-bookings-list');
    const card = container.querySelector('.is-waitlist');
    expect(card).not.toBeNull();
    expect(card.textContent).toContain('Ride 45');
    expect(card.textContent).toContain('Alex');
    expect(card.querySelector('.leave-wl-btn')).not.toBeNull();
  });
});
