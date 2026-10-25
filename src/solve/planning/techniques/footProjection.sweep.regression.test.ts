import { describe, expect, it } from 'vitest';
import { sweep, tally } from './techniqueSweep.testSupport';

/**
 * The foot and carrier-foot classes of the grid (a point of the line, or of a parallel of it, whose foot on the plane is a
 * known point): the geometric answer is the coordinate answer wherever the geometric method answers, and the refusals and the
 * proofs above the class estimate stay within what the technique reaches today.
 */
describe('the foot-projection technique over the grid', () => {
  it('answers like the coordinate method and stays within the measured refusals and estimate overruns', { timeout: 600000 }, () => {
    const result = tally(sweep({ kinds: ['angle-line-plane'], classes: ['foot', 'carrier-foot'], stride: 1 }));
    expect(result.disagree).toEqual([]);
    expect(result.total).toBeGreaterThan(30);
    expect(result.refused, 'refused').toBeLessThanOrEqual(RESULT.refused);
    expect(result.over, 'above the estimate').toBeLessThanOrEqual(RESULT.over);
  });
});

const RESULT = { refused: 23, over: 38 };
