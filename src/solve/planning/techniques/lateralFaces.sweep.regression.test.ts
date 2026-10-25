import { describe, expect, it } from 'vitest';
import { sweep, tally } from './techniqueSweep.testSupport';

/**
 * The common-foot class of the grid and its neighbour (two planes through an edge, a point of each at equal distances from its
 * ends): the geometric answer is the coordinate answer wherever the geometric method answers, and the refusals
 * and the proofs above the class estimate stay within what the technique reaches today.
 */
describe('the lateral-faces technique over the grid', () => {
  it('answers like the coordinate method and stays within the measured refusals and estimate overruns', { timeout: 600000 }, () => {
    const result = tally(sweep({ kinds: ['angle-planes', 'dihedral-edge'], classes: ['common-foot'], stride: 2 }));
    expect(result.disagree).toEqual([]);
    expect(result.total).toBeGreaterThan(20);
    expect(result.refused, 'refused').toBeLessThanOrEqual(RESULT.refused);
    expect(result.over, 'above the estimate').toBeLessThanOrEqual(RESULT.over);
  });
});

const RESULT = { refused: 38, over: 24 };
