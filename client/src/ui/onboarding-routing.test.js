import { describe, expect, it, vi } from 'vitest';
import { coldBootDestination, enableAutoUpgradeForGyms, gymsWithAutoUpgradeOn, getPostLoginDestination, shouldAnimateGymLogos } from './onboarding-routing.js';

describe('post-login onboarding destination', () => {
  it('keeps the full flow when no gyms are connected', () => {
    expect(getPostLoginDestination({ linkedGymCount: 0 })).toBe('full');
  });

  it('opens optional setup when any required feature is missing', () => {
    expect(getPostLoginDestination({ linkedGymCount: 2, hasPreferredSpotMap: true, calendarEnabled: true })).toBe('optional');
    expect(getPostLoginDestination({ linkedGymCount: 1, calendarEnabled: true, notificationsEnabled: true })).toBe('optional');
    expect(getPostLoginDestination({ linkedGymCount: 1, hasPreferredSpotMap: true, notificationsEnabled: true })).toBe('optional');
  });

  it('skips onboarding when every required feature is set up', () => {
    expect(getPostLoginDestination({ linkedGymCount: 1, hasPreferredSpotMap: true, calendarEnabled: true, notificationsEnabled: true })).toBe('home');
  });
});

describe('enableAutoUpgradeForGyms', () => {
  const catalogue = [
    { id: 'alpha', capabilities: { autoUpgrade: true } },
    { id: 'beta', capabilities: { autoUpgrade: false } },
    { id: 'gamma' },
  ];

  it('enables each unique connected, configured, eligible gym with explicit gym scope', async () => {
    const update = vi.fn().mockResolvedValue({});
    const result = await enableAutoUpgradeForGyms(
      [{ gym_id: 'alpha' }, { gym_id: 'alpha' }, { gym_id: 'beta' }, { gym_id: 'gamma' }, { gym_id: 'unknown' }],
      catalogue,
      update,
    );
    expect(update.mock.calls).toEqual([
      [{ autoUpgradeEnabled: true }, 'alpha'],
      [{ autoUpgradeEnabled: true }, 'gamma'],
    ]);
    expect(result).toEqual({ enabledGymIds: ['alpha', 'gamma'], failedGymIds: [] });
  });

  it('safely does nothing when there are no eligible gyms and reports partial failures', async () => {
    const update = vi.fn().mockRejectedValue(new Error('offline'));
    expect(await enableAutoUpgradeForGyms([{ gym_id: 'beta' }], catalogue, update))
      .toEqual({ enabledGymIds: [], failedGymIds: [] });
    expect(update).not.toHaveBeenCalled();
    expect(await enableAutoUpgradeForGyms([{ gym_id: 'alpha' }], catalogue, update))
      .toEqual({ enabledGymIds: [], failedGymIds: ['alpha'] });
  });
});

describe('gym logo strip mode', () => {
  it('is static for 3 or fewer gyms and a marquee for more', () => {
    expect([0, 1, 2, 3].map(shouldAnimateGymLogos)).toEqual([false, false, true, true]);
    expect([4, 5, 12].map(shouldAnimateGymLogos)).toEqual([true, true, true]);
  });
});

describe('cold-boot destination', () => {
  it('does not bring the optional setup back once the account dismissed it', () => {
    expect(coldBootDestination('optional', true)).toBe('home');
  });
  it('still shows the optional setup to an account that has not dismissed it', () => {
    expect(coldBootDestination('optional', false)).toBe('optional');
  });
  it('never suppresses the full flow or changes home', () => {
    expect(coldBootDestination('full', true)).toBe('full');
    expect(coldBootDestination('home', true)).toBe('home');
    expect(coldBootDestination(null, true)).toBe(null);
  });
});

describe('T-1 onboarding Auto-Upgrade card: tickbox or "already on" note (PLAN-teams §5.8)', () => {
  const catalogue = [
    { id: 'psycle', name: 'Psycle', capabilities: { autoUpgrade: true } },
    { id: 'jab', name: 'JAB', capabilities: { autoUpgrade: true } },
    { id: 'noupgrade', name: 'No', capabilities: { autoUpgrade: false } },
  ];
  const links = [{ gym_id: 'psycle' }, { gym_id: 'jab' }, { gym_id: 'noupgrade' }];

  it('counts a gym only when its own settings explicitly turn Auto-Upgrade on', () => {
    expect(gymsWithAutoUpgradeOn(links, catalogue, { psycle: { autoUpgradeEnabled: true }, jab: {} })).toEqual(['psycle']);
  });

  it('an unset (default) or false value keeps the tickbox: nothing counts', () => {
    expect(gymsWithAutoUpgradeOn(links, catalogue, { psycle: {}, jab: { autoUpgradeEnabled: false } })).toEqual([]);
    expect(gymsWithAutoUpgradeOn(links, catalogue, {})).toEqual([]);
    expect(gymsWithAutoUpgradeOn([], catalogue, { psycle: { autoUpgradeEnabled: true } })).toEqual([]);
  });

  it('ignores gyms without the capability and unlinked gyms, and de-duplicates', () => {
    expect(gymsWithAutoUpgradeOn([...links, { gymId: 'psycle' }], catalogue, {
      psycle: { autoUpgradeEnabled: true }, jab: { autoUpgradeEnabled: true }, noupgrade: { autoUpgradeEnabled: true }, other: { autoUpgradeEnabled: true },
    })).toEqual(['psycle', 'jab']);
  });

  it('a failed settings read (null) does not count', () => {
    expect(gymsWithAutoUpgradeOn(links, catalogue, { psycle: null, jab: { autoUpgradeEnabled: true } })).toEqual(['jab']);
  });
});
