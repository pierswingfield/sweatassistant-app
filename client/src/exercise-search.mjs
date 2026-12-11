// Shared by the picker and server search. Exact and literal matches always rank
// ahead of approximate matches; display names never change to show a typo.
export function normalizeExerciseSearch(value) {
  return String(value || '').trim().toLocaleLowerCase('en').replace(/\s+/g, ' ');
}

function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let previousPrevious = null;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], previousPrevious[j - 2] + 1);
      }
    }
    previousPrevious = previous;
    previous = row;
  }
  return previous[b.length];
}

export function exerciseMatchRank(value, query) {
  const name = normalizeExerciseSearch(value);
  const q = normalizeExerciseSearch(query);
  if (!q || name === q) return 0;
  if (name.startsWith(q)) return 1;
  if (name.includes(q)) return 2;
  const terms = q.match(/[\p{L}\p{N}]+/gu) || [];
  const words = name.match(/[\p{L}\p{N}]+/gu) || [];
  if (!terms.length) return Infinity;
  const matches = terms.every(term => words.some(word => {
    if (word.startsWith(term)) return true;
    const max = term.length >= 6 ? 2 : term.length >= 3 || (term.length === 2 && terms.length > 1 && word.length >= 3) ? 1 : 0;
    if (!max) return false;
    // Compare to prefixes too, so a typo in a partially typed word still works.
    for (let length = Math.max(1, term.length - max); length <= Math.min(word.length, term.length + max); length++) {
      if (distance(term, word.slice(0, length), max) <= max) return true;
    }
    return false;
  }));
  return matches ? 3 : Infinity;
}
