import { describe, expect, it } from 'vitest';
import { exerciseMatchRank } from './exercise-search.mjs';

describe('exercise search', () => {
  it('finds misspellings and transpositions without changing the name', () => {
    expect(exerciseMatchRank('Pallof Press', 'paloff')).toBe(3);
    expect(exerciseMatchRank('Kneeling Pallof Press', 'kneeling paloff press')).toBe(3);
    expect(exerciseMatchRank('Dumbbell Wood Chop', 'dumbell wodd chop')).toBe(3);
    expect(exerciseMatchRank('Barbell Bench Press', 'barbel bnech press')).toBe(3);
  });

  it('keeps exact and literal matches ahead of typo matches', () => {
    expect(exerciseMatchRank('Pallof Press', 'pallof press')).toBe(0);
    expect(exerciseMatchRank('Pallof Press', 'pallof')).toBe(1);
    expect(exerciseMatchRank('Kneeling Pallof Press', 'pallof')).toBe(2);
    expect(exerciseMatchRank('Dumbbell Squat', 'pallof')).toBe(Infinity);
  });
});
