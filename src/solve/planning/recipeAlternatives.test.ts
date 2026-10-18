import { describe, expect, it } from 'vitest';
import { recipeAlternatives, recipeFamily } from './recipeAlternatives';

describe('finite semantic recipe alternatives', () => {
  it('keeps every distinct meaning, drops duplicates and gives role variants stable IDs', () => {
    const candidates = [{ id: 'school', witness: 'B' }, { id: 'school', witness: 'A' }, { id: 'school', witness: 'B' }, null];
    const forward = recipeAlternatives(candidates),
      backward = recipeAlternatives([...candidates].reverse());
    expect(forward).toEqual(backward);
    expect(forward).toEqual([
      { id: 'school', witness: 'A' },
      { id: 'school:alternative:2', witness: 'B' },
    ]);
    expect(forward.map((recipe) => recipeFamily(recipe.id))).toEqual(['school', 'school']);
    expect(Object.isFrozen(forward)).toBe(true);
  });
});
