import { describe, it, expect } from 'vitest';
import { compactLocationsLabel, compactInstructorsLabel, instructorTileHtml } from './filter-rail.js';

const locs = [{ id: 1, gymId: 'a' }, { id: 2, gymId: 'a' }, { id: 3, gymId: 'b' }];

describe('compactLocationsLabel', () => {
  it('pluralises picked locations', () => {
    expect(compactLocationsLabel({ gyms: ['a'], locations: ['1'] }, locs)).toBe('1 Location');
    expect(compactLocationsLabel({ gyms: ['a'], locations: ['1', '2'] }, locs)).toBe('2 Locations');
  });
  it('counts every location of the picked gyms when only gyms are chosen', () => {
    expect(compactLocationsLabel({ gyms: ['a'], locations: [] }, locs)).toBe('2 Locations');
    expect(compactLocationsLabel({ gyms: ['b'], locations: [] }, locs)).toBe('1 Location');
  });
  it('is empty when nothing is known, so the chip does not collapse', () => {
    expect(compactLocationsLabel({ gyms: ['z'], locations: [] }, locs)).toBe('');
    expect(compactLocationsLabel({ gyms: [], locations: [] }, [])).toBe('');
  });
});

describe('compactInstructorsLabel (U6-15)', () => {
  it('renders grand total count label with pluralisation', () => {
    expect(compactInstructorsLabel({ instructors: ['a:1', 'b:2'] }, ['a', 'b']))
      .toBe('<b class="fr-num">2</b><span class="fr-thin">Instructors</span>');
  });

  it('renders grand total count with plus when any gym has no filter', () => {
    expect(compactInstructorsLabel({ instructors: ['a:1', 'a:2'] }, ['a', 'b']))
      .toBe('<b class="fr-num">2+</b><span class="fr-thin">Instructors</span>');
  });

  it('renders singular Instructor for 1 instructor without unfiltered gyms', () => {
    expect(compactInstructorsLabel({ instructors: ['a:1'] }, ['a']))
      .toBe('<b class="fr-num">1</b><span class="fr-thin">Instructor</span>');
  });
});

import { renderFilterRail, gymStackZ } from './filter-rail.js';

describe('renderFilterRail gym quick selection', () => {
  it('does not render fr-gymquick when only one gym is linked', () => {
    document.body.innerHTML = '<div id="app-timetable-filters-container"></div>';
    renderFilterRail({
      state: { gyms: [], locations: [], instructors: [], eventTypes: [], times: [] },
      gyms: [{ id: 'psycle-london', name: 'Psycle' }],
      locations: [],
      instructors: [],
      eventTypes: [],
      times: [],
      setGymQuick: () => {},
    });
    expect(document.querySelector('.fr-gymquick')).toBeNull();
  });

  it('renders fr-gymquick when multiple gyms are linked, including only linked gyms', () => {
    document.body.innerHTML = '<div id="app-timetable-filters-container"></div>';
    renderFilterRail({
      state: { gyms: [], locations: [], instructors: [], eventTypes: [], times: [] },
      gyms: [{ id: 'psycle-london', name: 'Psycle' }, { id: 'jab', name: 'JAB' }],
      locations: [],
      instructors: [],
      eventTypes: [],
      times: [],
      setGymQuick: () => {},
    });
    const quick = document.querySelector('.fr-gymquick');
    expect(quick).not.toBeNull();
    const btns = quick.querySelectorAll('.fr-gymquick-btn');
    expect(btns.length).toBe(2);
    expect(btns[0].getAttribute('data-fr-gymquick')).toBe('psycle-london');
    expect(btns[1].getAttribute('data-fr-gymquick')).toBe('jab');
  });
});

describe('gym stack z-order', () => {
  it('z-index strictly decreases left to right for any gym count', () => {
    for (const n of [2, 3, 4, 5, 8]) {
      const z = Array.from({ length: n }, (_, i) => gymStackZ(n, i));
      expect(z[n - 1]).toBe(1);
      for (let i = 1; i < n; i++) expect(z[i]).toBeLessThan(z[i - 1]);
    }
  });
  it('renders four logos with descending inline z-index', () => {
    document.body.innerHTML = '<div id="app-timetable-filters-container"></div>';
    renderFilterRail({
      state: { gyms: [], locations: [], instructors: [], eventTypes: [], times: [] },
      gyms: ['a', 'b', 'c', 'd'].map(id => ({ id, name: id })),
      locations: [], instructors: [], eventTypes: [], times: [], setGymQuick: () => {},
    });
    const z = [...document.querySelectorAll('.fr-gymquick-btn')].map(b => +b.style.zIndex);
    expect(z).toEqual([4, 3, 2, 1]);
  });
});

describe('instructorTileHtml (several gyms saying "all")', () => {
  const count = (h, re) => (h.match(re) || []).length;
  it('stacks every all-gym logo once, followed by a single lowercase "all"', () => {
    const h = instructorTileHtml([{ gymId: 'a', count: 0 }, { gymId: 'b', count: 0 }, { gymId: 'c', count: 3 }]);
    expect(count(h, /fr-stack-item/g)).toBe(2);
    expect(count(h, /fr-all/g)).toBe(1);
    expect(h).toContain('>all<');
    expect(h).not.toContain('All');
    expect(h).toContain('<b class="fr-num">3</b>');
  });
  it('keeps a lone all-gym as logo + lowercase "all"', () => {
    const h = instructorTileHtml([{ gymId: 'a', count: 2 }, { gymId: 'b', count: 0 }]);
    expect(count(h, /fr-stack-item/g)).toBe(1);
    expect(h).toContain('>all<');
  });
});
