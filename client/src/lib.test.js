// Client-side booking-window tests (WP-D10).
//
// Why this file exists: every client change in the multi-gym work so far has been
// verified only by `vite build` succeeding, which catches syntax errors and
// nothing else. That is how a real bug got in and stayed in — `getClassReleaseTime(q || startAt)`
// referencing a `q` that wasn't in scope, a ReferenceError on every countdown
// tick, through a passing build.
//
// The rules under test are the ones where being wrong is INVISIBLE: the app
// renders, the countdown ticks, and it counts to the wrong instant. Those are
// exactly the bugs a build can't catch and a human won't notice until a Monday.

import { describe, it, expect, vi } from 'vitest';
import { DateTime } from 'luxon';
import {
  getClassReleaseTime,
  isReleaseOpen,
  soonestFutureRelease,
  formatCountdown,
  isFullWithoutWaitlist,
  formatFullDate,
  passesLocationFilter,
} from './lib.js';
import { setLinkedGyms } from './gym-context.js';

const LDN = 'Europe/London';

describe('getClassReleaseTime — which world a class lives in', () => {
  it('uses a server-stamped releaseAt verbatim, whatever weekday it lands on', () => {
    // A rolling-continuous gym (JAB) opens each class a fixed span before it, so
    // releases fall on every weekday. Recomputing a Monday here would be the
    // exact cross-gym bug this whole phase removes.
    const ev = { start_at: '2026-09-15T13:30:00+01:00', releaseAt: '2026-09-01T13:30:00+01:00' };
    const at = getClassReleaseTime(ev);
    expect(at.toUTC().toISO()).toBe('2026-09-01T12:30:00.000Z');
    expect(at.setZone(LDN).weekday).toBe(2); // Tuesday, not Monday
  });

  it('accepts the snake_case release on an auto-book queue row', () => {
    // Normalized events carry `releaseAt`; DB rows carry `release_at`. Both reach
    // this function, and silently ignoring one would fall through to Psycle's
    // weekly model for a gym that has none.
    const row = { start_at: '2026-09-15T13:30:00+01:00', release_at: '2026-09-01T13:30:00+01:00' };
    expect(getClassReleaseTime(row).toUTC().toISO()).toBe('2026-09-01T12:30:00.000Z');
  });

  it('two classes on the same day can open at different times', () => {
    const a = getClassReleaseTime({ releaseAt: '2026-09-01T13:30:00+01:00' });
    const b = getClassReleaseTime({ releaseAt: '2026-09-01T14:00:00+01:00' });
    expect(b.toMillis() - a.toMillis()).toBe(30 * 60 * 1000);
  });

  it('resolves NO release (null) when the server stamped none, never a computed instant', () => {
    // Even for a gym known as rolling-weekly: the client holds no policy.
    setLinkedGyms([{ gym_id: 'any-weekly-gym', capabilities: { bookingWindow: 'rolling-weekly' } }]);
    expect(getClassReleaseTime({ start_at: '2026-09-15T19:30:00', gymId: 'any-weekly-gym' })).toBeNull();
    expect(getClassReleaseTime({ startAt: '2026-09-15T19:30:00+01:00', releaseAt: null })).toBeNull();
    expect(getClassReleaseTime('2026-09-15T19:30:00')).toBeNull();
    setLinkedGyms([]);
  });

  it('never throws on a missing or malformed input', () => {
    // Called on every countdown tick, so a throw here freezes the whole UI.
    expect(() => getClassReleaseTime(null)).not.toThrow();
    expect(() => getClassReleaseTime({})).not.toThrow();
    expect(() => getClassReleaseTime({ releaseAt: 'not-a-date', start_at: '2026-09-15T19:30:00' })).not.toThrow();
  });
});

describe('isReleaseOpen / soonestFutureRelease', () => {
  const NOW = Date.parse('2026-09-10T12:00:00Z');
  const past = { releaseAt: '2026-09-10T11:00:00Z' };
  const future = { releaseAt: '2026-09-11T11:00:00Z' };
  const later = { release_at: '2026-09-18T11:00:00Z' };

  it('is open only for a past release', () => {
    expect(isReleaseOpen(past, NOW)).toBe(true);
    expect(isReleaseOpen(future, NOW)).toBe(false);
  });

  it('treats a missing release as NOT open (unknown, never "open now")', () => {
    expect(isReleaseOpen({}, NOW)).toBe(false);
    expect(isReleaseOpen({ releaseAt: null }, NOW)).toBe(false);
    expect(isReleaseOpen(null, NOW)).toBe(false);
  });

  it('an always-bookable class is open without a release', () => {
    expect(isReleaseOpen({ alwaysBookable: true }, NOW)).toBe(true);
  });

  it('soonestFutureRelease picks the nearest future instant and skips past and unknown', () => {
    expect(soonestFutureRelease([later, {}, past, future], NOW).toUTC().toISO()).toBe('2026-09-11T11:00:00.000Z');
    expect(soonestFutureRelease([past, {}], NOW)).toBeNull();
    expect(soonestFutureRelease([], NOW)).toBeNull();
    expect(soonestFutureRelease(null, NOW)).toBeNull();
  });
});

describe('formatCountdown', () => {
  it('renders hours:minutes:seconds, and days past 24h', () => {
    expect(formatCountdown(0)).toBe('00:00:00');
    expect(formatCountdown(-1)).toBe('00:00:00');
    expect(formatCountdown(65 * 1000)).toBe('00:01:05');
    expect(formatCountdown(26 * 3600 * 1000)).toBe('1d 2h');
  });
});

describe('noSept', async () => {
  const { noSept } = await import('./lib');
  it('renders September as Sep', () => {
    expect(noSept('Tue 15 Sept')).toBe('Tue 15 Sep');
    expect(noSept('15 Sept 2026')).toBe('15 Sep 2026');
  });
  it('leaves other strings alone', () => {
    expect(noSept('Tue 15 Oct')).toBe('Tue 15 Oct');
    expect(noSept('September')).toBe('September');
  });
});

describe('isFullWithoutWaitlist', () => {
  it('is true only when full and the waitlist is explicitly unavailable', () => {
    expect(isFullWithoutWaitlist({ isFull: true, waitlistAvailable: false })).toBe(true);
    expect(isFullWithoutWaitlist({ isFull: true, waitlistAvailable: true })).toBe(false);
    expect(isFullWithoutWaitlist({ isFull: true })).toBe(false);
    expect(isFullWithoutWaitlist({ isFull: false, waitlistAvailable: false })).toBe(false);
    expect(isFullWithoutWaitlist(null)).toBe(false);
  });
});

// ─── Gym-local time display (formatInZone / dayKeyInZone / zoneSuffix) ───────
import { formatInZone as _fmtZ, dayKeyInZone as _dayZ, zoneSuffix as _sufZ, nowInZone as _nowZ } from './lib';
describe('gym-local time display', () => {
  const NY = 'America/New_York';
  it('shows the gym-local clock time, not the instant in another zone (Aarmy 09:15 not 14:15)', () => {
    expect(_fmtZ('2026-01-12T14:15:00Z', NY, 'Europe/London').time).toBe('09:15');
    expect(_fmtZ('2026-01-12T09:15:00-05:00', NY, 'Europe/London').time).toBe('09:15');
  });
  it('adds a short suffix only when the device zone differs at that instant', () => {
    const away = _fmtZ('2026-01-12T14:15:00Z', NY, 'Europe/London');
    expect(away.suffix).toMatch(/E[SD]?T/);
    expect(away.timeLabel).toBe(`09:15 ${away.suffix}`);
    const same = _fmtZ('2026-07-01T19:30:00+01:00', 'Europe/London', 'Europe/London');
    expect(same.suffix).toBe('');
    expect(same.timeLabel).toBe('19:30');
  });
  it('uses a short specific label for London when viewed from New York', () => {
    const away = _fmtZ('2026-10-21T06:30:00+01:00', 'Europe/London', NY);
    expect(away.suffix).toBe('BST');
    expect(away.suffix).not.toMatch(/United Kingdom Time/i);
    expect(away.timeLabel).toBe(`06:30 ${away.suffix}`);
  });
  it('preserves compact New York zone labels', () => {
    expect(_sufZ('2026-01-12T14:15:00Z', NY, 'Europe/London')).toBe('ET');
  });
  it('compares by offset at the instant, so equal-offset zones show no suffix', () => {
    expect(_sufZ('2026-01-12T14:15:00Z', NY, 'America/Toronto')).toBe('');
  });
  it('DST boundary: London class on the clocks-forward day, New York either side', () => {
    expect(_fmtZ('2026-03-29T19:30:00+01:00', 'Europe/London', 'Europe/London').time).toBe('19:30');
    expect(_fmtZ('2026-03-08T14:15:00Z', NY, 'UTC').time).toBe('10:15');
    expect(_fmtZ('2026-03-07T14:15:00Z', NY, 'UTC').time).toBe('09:15');
  });
  it('dayKeyInZone groups by the gym-local day (late NY class is still that day)', () => {
    expect(_dayZ('2026-01-13T02:30:00Z', NY)).toBe('2026-01-12');
    expect(_dayZ('2026-01-13T02:30:00Z', 'Europe/London')).toBe('2026-01-13');
  });
  it('nowInZone returns a DateTime in that zone', () => {
    expect(_nowZ(NY).zoneName).toBe(NY);
  });
});

describe('zone label for a class in another zone', () => {
  const LDN = 'Europe/London';
  const PARIS = 'Europe/Paris';
  const WINTER = '2026-01-12T13:30:00Z';
  const SUMMER = '2026-07-13T12:30:00Z';
  it('uses a plain abbreviation for a London class seen from Paris, winter and summer', () => {
    expect(_fmtZ(WINTER, LDN, PARIS).timeLabel).toBe('13:30 GMT');
    expect(_fmtZ(SUMMER, LDN, PARIS).timeLabel).toBe('13:30 BST');
  });
  it('falls back to the city code when the browser only offers offsets or long names (iOS "GMT+0")', () => {
    const original = Intl.DateTimeFormat.prototype.formatToParts;
    const spy = vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts').mockImplementation(function parts(d) {
      return original.call(this, d).map((p) => (p.type === 'timeZoneName' ? { ...p, value: 'GMT+0' } : p));
    });
    try {
      expect(_sufZ(WINTER, LDN, PARIS)).toBe('LON');
      expect(_sufZ(WINTER, 'America/New_York', PARIS)).toBe('NY');
    } finally { spy.mockRestore(); }
  });
});

describe('formatFullDate', () => {
  it('formats a calendar date for the timetable heading (no zone drift)', () => {
    expect(formatFullDate('2026-10-02')).toBe('Friday, 2 October 2026');
    expect(formatFullDate('2026-03-29')).toBe('Sunday, 29 March 2026');
  });
});

describe('passesLocationFilter', () => {
  it('shows everything when no location is selected', () => {
    expect(passesLocationFilter([], '48717')).toBe(true);
    expect(passesLocationFilter(undefined, undefined)).toBe(true);
  });
  it('with any selection, only classes at a selected location pass (gyms with none contribute nothing)', () => {
    const selected = ['48751', '1', '15']; // JAB SW1, Psycle Oxford Circus + Victoria
    expect(passesLocationFilter(selected, '48751')).toBe(true);
    expect(passesLocationFilter(selected, 1)).toBe(true);        // raw numeric id vs string pick
    expect(passesLocationFilter(selected, '48717')).toBe(false); // Aarmy NoHo, not selected
    expect(passesLocationFilter(selected, undefined)).toBe(false);
    expect(passesLocationFilter(selected, '')).toBe(false);
  });
});
