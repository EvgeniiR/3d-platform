import { describe, expect, it } from 'vitest';
import { sweep, tally } from './techniqueSweep.testSupport';

/**
 * The carrier class of the grid (a parallel to one line through a point of the other, both ends in the hull): the geometric
 * answer is the coordinate answer wherever the geometric method answers, and the refusals and the proofs above the class
 * estimate stay within what the technique reaches today.
 */
describe('the parallel-carrier technique over the grid', () => {
  it('answers like the coordinate method and stays within the measured refusals and estimate overruns', { timeout: 600000 }, () => {
    const rows = sweep({ kinds: ['angle-lines'], classes: ['carrier'], stride: 2 });
    const result = tally(rows);
    expect(result.disagree).toEqual([]);
    expect(result.total).toBeGreaterThan(20);
    expect(result.refused, 'refused').toBeLessThanOrEqual(RESULT.refused);
    const overruns = rows.filter((row) => row.steps !== null && row.estimate !== null && row.steps > row.estimate);
    expect(result.over, `above the estimate: ${JSON.stringify(overruns)}`).toBeLessThanOrEqual(RESULT.over);
  });
});

const RESULT = { refused: 3, over: 40 };
