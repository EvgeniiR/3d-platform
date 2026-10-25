import { describe, expect, it } from 'vitest';
import { sweep, tally } from './techniqueSweep.testSupport';

/**
 * Lines that are perpendicular by a plane (one lies in a plane the other is normal to): the angle between them is 90 degrees by
 * both methods, and the proof of perpendicularity answers wherever the geometric method answers. The refusals and the proofs
 * above the class estimate stay within what the technique reaches today.
 */
describe('the perpendicular-plane technique over the grid', () => {
  it('reads the angle between lines like the coordinate method', { timeout: 600000 }, () => {
    const result = tally(sweep({ kinds: ['angle-lines'], classes: ['perpendicular-plane'], stride: 1 }));
    expect(result.disagree).toEqual([]);
    expect(result.total).toBeGreaterThan(10);
    expect(result.refused, 'refused').toBeLessThanOrEqual(ANGLE.refused);
    expect(result.over, 'above the estimate').toBeLessThanOrEqual(ANGLE.over);
  });

  it('proves the perpendicularity of directions', { timeout: 600000 }, () => {
    const result = tally(sweep({ kinds: ['prove-lines-perpendicular'], classes: ['perpendicular-plane', 'common-point'], stride: 1 }));
    expect(result.disagree).toEqual([]);
    expect(result.total).toBeGreaterThan(10);
    expect(result.refused, 'refused').toBeLessThanOrEqual(PROVE.refused);
    expect(result.over, 'above the estimate').toBeLessThanOrEqual(PROVE.over);
  });
});

const ANGLE = { refused: 0, over: 21 };
const PROVE = { refused: 36, over: 8 };
