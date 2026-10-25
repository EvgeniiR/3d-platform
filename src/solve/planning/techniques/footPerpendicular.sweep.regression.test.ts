import { describe, expect, it } from 'vitest';
import { sweep, tally } from './techniqueSweep.testSupport';

/**
 * The foot class of the grid (a plane through the foot of a perpendicular to the other plane, a point of one plane against the
 * other): the geometric answer is the coordinate answer wherever the geometric method answers, and the refusals and the
 * proofs above the class estimate stay within what the technique reaches today.
 */
describe('the foot-perpendicular technique over the grid', () => {
  it('answers like the coordinate method and stays within the measured refusals and estimate overruns', { timeout: 600000 }, () => {
    const result = tally(sweep({ kinds: ['angle-planes', 'dihedral-edge'], classes: ['foot'], stride: 3 }));
    expect(result.disagree).toEqual([]);
    expect(result.total).toBeGreaterThan(50);
    expect(result.refused, 'refused').toBeLessThanOrEqual(RESULT.refused);
    expect(result.over, 'above the estimate').toBeLessThanOrEqual(RESULT.over);
  });
});

const RESULT = { refused: 18, over: 20 };
