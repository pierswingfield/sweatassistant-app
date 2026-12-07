import { describe, it, expect, beforeEach } from 'vitest';
import { buildChipIndex, chipModel, teamChipHtml, namesText, chipKey, wireTeamChip, loadTeamChips, chipsFor, resetTeamChips, CHIP_STACK_MAX } from './team-chips.js';

const payload = {
  classes: [
    { key: 'psycle-london:101', gymId: 'psycle-london', eventId: '101', teams: [
      { teamId: 'teamAAAAAAAAAAAA', name: 'Tuesday Riders', emoji: null, pinned: true, members: [
        { memberRef: 'r1', name: 'Piers W.', colourIndex: 2 }, { memberRef: 'r2', name: 'Cara J', colourIndex: 5 }] },
      { teamId: 'teamBBBBBBBBBBBB', name: 'Flat 4B', emoji: '🏠', pinned: false, members: [{ memberRef: 'r3', name: 'Lena', colourIndex: 1 }] },
    ] },
    { key: 'jab-boxing:7', gymId: 'jab-boxing', eventId: '7', teams: [] },
    { key: 'bad key', teams: [{ teamId: 'x', name: 'y', members: [{ name: 'z' }] }] },
  ],
};

describe('timetable Team chips (T-5, §5.3)', () => {
  it('indexes by gym-qualified key and drops malformed or empty entries', () => {
    const idx = buildChipIndex(payload);
    expect([...idx.keys()]).toEqual(['psycle-london:101']);
    expect(chipKey({ gymId: 'psycle-london', id: 101 })).toBe('psycle-london:101');
    expect(chipKey({ id: 101 })).toBe('');
    expect(buildChipIndex(null).size).toBe(0);
  });

  it('first Team (server order: pin, then name) + "+1"; initials stack; detail per Team', () => {
    const m = chipModel(buildChipIndex(payload).get('psycle-london:101'));
    expect(m.label).toBe('Tuesday Riders');
    expect(m.more).toBe(1);
    expect(m.avatars).toEqual([{ initials: 'PW', colour: 2 }, { initials: 'CJ', colour: 5 }]);
    expect(m.detail).toEqual([{ team: 'Tuesday Riders', names: 'Piers W. and Cara J' }, { team: '🏠 Flat 4B', names: 'Lena' }]);
    expect(m.aria).toContain('and 1 more Teams');
    expect(chipModel([])).toBeNull();
  });

  it('caps the avatar stack', () => {
    const members = Array.from({ length: 6 }, (_, i) => ({ name: `M${i} X`, colourIndex: i }));
    expect(chipModel([{ teamId: 't', name: 'Big', members }]).avatars).toHaveLength(CHIP_STACK_MAX);
  });

  it('names lists', () => {
    expect(namesText(['Ana'])).toBe('Ana');
    expect(namesText(['Ana', 'Sam'])).toBe('Ana and Sam');
    expect(namesText(['Ana', 'Sam', 'Tom'])).toBe('Ana, Sam and Tom');
    expect(namesText(['Ana', 'Sam', 'Tom', 'Lee'])).toBe('Ana, Sam and 2 more');
  });

  it('escapes every Team and member string, spots included', () => {
    const html = teamChipHtml([{ teamId: 't', name: '<img src=x onerror=1>', members: [{ name: '"><script>x</script>', colourIndex: 0, spot: '<b>14' }] }]);
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<b>14');
    expect(html).toContain('&lt;img');
    expect(teamChipHtml(null)).toBe('');
  });

  it('D13 (ii): a spot the server attached shows in the expanded detail only, never on the chip face', () => {
    const idx = buildChipIndex({ classes: [{ key: 'g:1', teams: [{ teamId: 't', name: 'Riders', members: [
      { memberRef: 'a', name: 'Ana', colourIndex: 1, spot: 'Bike 14' }, { memberRef: 'b', name: 'Sam', colourIndex: 2 }, { memberRef: 'c', name: 'Tom', colourIndex: 3, spot: 7 }] }] }] });
    const m = chipModel(idx.get('g:1'));
    expect(m.detail[0].names).toBe('Ana · Bike 14, Sam and Tom'); // a non-string spot is dropped
    expect(m.aria).not.toContain('Bike 14');
    const html = teamChipHtml(idx.get('g:1'));
    const face = html.split('tt-team-detail')[0];
    expect(face).not.toContain('Bike 14');
    expect(html).toContain('>Bike 14<'); // beside Ana's row
  });

  it('expansion survives a re-render (rebuilt rows) and tap-to-collapse still works', () => {
    resetTeamChips();
    const teams = [{ teamId: 't1', name: 'Riders', members: [{ name: 'Ana', colourIndex: 1 }] }];
    const mount = () => { const d = document.createElement('div'); d.innerHTML = teamChipHtml(teams, 'g:1'); wireTeamChip(d); return d; };
    let row = mount();
    row.querySelector('[data-tt-team-chip]').click();
    expect(row.querySelector('.tt-team-detail').hidden).toBe(false);
    row = mount(); // a later gym's data arrives: the list is rebuilt
    expect(row.querySelector('[data-tt-team-chip]').getAttribute('aria-expanded')).toBe('true');
    expect(row.querySelector('.tt-team-detail').hidden).toBe(false);
    row.querySelector('[data-tt-team-chip]').click(); // collapse
    expect(mount().querySelector('.tt-team-detail').hidden).toBe(true);
  });

  it('WP4: one chip, the first Team name once when expanded, the same avatar nodes move into the rows', () => {
    resetTeamChips();
    const teams = buildChipIndex(payload).get('psycle-london:101');
    const d = document.createElement('div'); d.innerHTML = teamChipHtml(teams, 'g:9'); wireTeamChip(d);
    const btn = d.querySelector('[data-tt-team-chip]');
    const before = [...d.querySelectorAll('.tt-av')];
    expect(before).toHaveLength(2);
    expect(d.querySelectorAll('.tt-team-badge')).toHaveLength(1);
    btn.click();
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect([...d.querySelectorAll('.tt-av')]).toEqual(before); // same nodes, no duplicate stack
    expect(before.every((n) => n.parentElement.hasAttribute('data-tt-slot'))).toBe(true);
    expect(d.querySelector('.tt-stack').children).toHaveLength(0);
    expect((d.textContent.match(/Tuesday Riders/g) || [])).toHaveLength(1); // team name once
    expect(d.querySelectorAll('.tt-member')).toHaveLength(2);
    expect(d.querySelectorAll('.tt-team-sub')).toHaveLength(1); // second Team as a sub-row
    expect(btn.getAttribute('aria-label')).not.toContain('Piers'); // names read once, from the rows
    btn.click(); // collapse: the nodes return to the stack
    expect(d.querySelector('.tt-stack').children).toHaveLength(2);
    expect([...d.querySelectorAll('.tt-av')]).toEqual(before);
    expect(btn.getAttribute('aria-label')).toContain('Piers');
  });

  it('WP4: re-rendered expanded chip puts the avatars straight into the rows', () => {
    resetTeamChips();
    const teams = buildChipIndex(payload).get('psycle-london:101');
    const mount = () => { const d = document.createElement('div'); d.innerHTML = teamChipHtml(teams, 'g:9'); wireTeamChip(d); return d; };
    mount().querySelector('[data-tt-team-chip]').click();
    const row = mount();
    expect(row.querySelectorAll('.tt-av')).toHaveLength(2);
    expect(row.querySelectorAll('[data-tt-slot] .tt-av')).toHaveLength(2);
    expect(row.querySelector('.tt-stack').children).toHaveLength(0);
  });

  describe('per-load index', () => {
    beforeEach(() => resetTeamChips());
    it('fetches once within the TTL and reports changes', async () => {
      let calls = 0;
      const fetcher = async () => { calls++; return payload; };
      expect(await loadTeamChips(fetcher)).toBe(true);
      expect(await loadTeamChips(fetcher)).toBe(false);
      expect(calls).toBe(1);
      expect(chipsFor({ gymId: 'psycle-london', id: '101' })).toHaveLength(2);
      expect(await loadTeamChips(fetcher, { force: true })).toBe(false); // same content
      expect(calls).toBe(2);
    });
    it('a failed fetch keeps the last index', async () => {
      await loadTeamChips(async () => payload);
      expect(await loadTeamChips(async () => { throw new Error('x'); }, { force: true })).toBe(false);
      expect(chipsFor({ gymId: 'psycle-london', id: 101 })).toBeTruthy();
    });
    it('a fetch started before a reset never lands after it (T-5 review)', async () => {
      let release;
      const slow = loadTeamChips(() => new Promise((r) => { release = r; }));
      await Promise.resolve();
      resetTeamChips(); // gym-set change or sign-out while the old request is in flight
      release(payload);
      expect(await slow).toBe(false);
      expect(chipsFor({ gymId: 'psycle-london', id: '101' })).toBeNull();
    });
    it('a sign-out clears the index (the next account must not see these teammates)', async () => {
      await loadTeamChips(async () => payload);
      expect(chipsFor({ gymId: 'psycle-london', id: '101' })).toBeTruthy();
      window.dispatchEvent(new CustomEvent('app-logout-triggered'));
      expect(chipsFor({ gymId: 'psycle-london', id: '101' })).toBeNull();
    });
  });
});
