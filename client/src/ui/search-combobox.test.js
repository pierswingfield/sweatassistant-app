import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildSearchCombobox } from './search-combobox.js';

afterEach(() => { document.body.replaceChildren(); });

function mount(id) {
  const onPick = vi.fn();
  const onClear = vi.fn();
  const search = buildSearchCombobox({
    id, label: 'Search', placeholder: 'Search', onPick, onClear,
    getSuggestions: (text) => ({
      groups: [{ label: 'Matches', items: [{ value: text, label: text }] }],
    }),
  });
  document.body.append(search.root);
  return { ...search, onPick, onClear };
}

const key = (input, value) => input.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }));
const type = (input, value) => {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('shared search combobox', () => {
  it('keeps matching, keyboard focus, and option IDs scoped to each host', () => {
    const timetable = mount('timetable-search');
    const exercise = mount('exercise-search');
    type(timetable.input, 'ride');
    type(exercise.input, 'curtsey');
    key(exercise.input, 'ArrowDown');
    const id = exercise.input.getAttribute('aria-activedescendant');
    expect(exercise.root.querySelector('[aria-selected="true"]').id).toBe(id);
    expect(timetable.input.hasAttribute('aria-activedescendant')).toBe(false);
    key(exercise.input, 'Enter');
    expect(exercise.onPick).toHaveBeenCalledWith('curtsey');
    expect(timetable.onPick).not.toHaveBeenCalled();
    exercise.root.querySelector('.app-search-x').click();
    expect(exercise.onClear).toHaveBeenCalledOnce();
    expect(exercise.input.value).toBe('');
    expect(timetable.input.value).toBe('ride');
  });

  it('accepts a pointer pick and consumes Escape only while an overlay list is open', () => {
    const { root, input, onPick } = mount('exercise-search');
    const bubble = vi.fn();
    root.addEventListener('keydown', bubble);
    type(input, '<img>');
    const option = root.querySelector('[role=option]');
    expect(option.querySelector('img')).toBeNull();
    option.click();
    expect(onPick).toHaveBeenCalledWith('<img>');
    key(input, 'Escape');
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(bubble).not.toHaveBeenCalled();
    key(input, 'Escape');
    expect(bubble).toHaveBeenCalledOnce();
  });
});
