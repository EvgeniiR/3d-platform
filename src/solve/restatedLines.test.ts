import { describe, expect, it } from 'vitest';
import { withDistinctTitles, withoutRestatedLines } from './restatedLines';

describe('the lines and titles of a proof printed once', () => {
  it('drops a premise a later step restates and keeps the last line of a step that only restates', () => {
    const steps = [{ lines: ['a', 'b'] }, { lines: ['b', 'c'] }, { lines: ['a', 'c'] }];
    expect(withoutRestatedLines(steps).map((step) => step.lines)).toEqual([['a', 'b'], ['c'], ['a', 'c']]);
    expect(withoutRestatedLines([{ lines: ['x'] }, { lines: ['x'] }]).map((step) => step.lines)).toEqual([['x'], ['x']]);
  });
  it('retains a restored angle or scalar definition after an intervening rebinding', () => {
    for (const [first, second] of [
      [String.raw`\theta=\angle ABC`, String.raw`\theta=\angle DEF`],
      ['U=16+9=25', 'U=4+9=13'],
    ]) {
      const steps = [{ lines: [first, 'AB=5'] }, { lines: [second, 'CD=4'] }, { lines: [first, 'EF=3'] }];
      expect(withoutRestatedLines(steps).map((step) => step.lines)).toEqual(steps.map((step) => step.lines));
    }
  });
  it('numbers the second and later step under one title without taking another step title', () => {
    const titles = withDistinctTitles([{ title: 'T' }, { title: 'T' }, { title: 'T (2)' }, { title: 'T' }]).map((step) => step.title);
    expect(titles).toEqual(['T', 'T (3)', 'T (2)', 'T (4)']);
    expect(new Set(titles).size).toBe(titles.length);
  });
});
