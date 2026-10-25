import { describe, expect, it } from 'vitest';
import { sweep, tally } from './techniqueSweep.testSupport';

/**
 * The parallel-intersection class of the grid (two planes meeting in one point of the figure, with parallel sides of equal
 * slant): the geometric answer is the coordinate answer wherever the geometric method answers, and the refusals and the proofs
 * above the class estimate stay within what the technique reaches today.
 */
describe('the opposite-faces technique over the grid', () => {
  it('answers like the coordinate method and stays within the measured refusals and estimate overruns', { timeout: 600000 }, () => {
    const result = tally(sweep({ kinds: ['angle-planes'], classes: ['parallel-intersection'] }));
    expect(result.disagree).toEqual([]);
    expect(result.total).toBeGreaterThan(5);
    expect(result.refused, 'refused').toBeLessThanOrEqual(RESULT.refused);
    expect(result.over, 'above the estimate').toBeLessThanOrEqual(RESULT.over);
  });
});

const RESULT = { refused: 29, over: 4 };
