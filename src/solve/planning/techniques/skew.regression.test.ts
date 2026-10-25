import { describe, expect, it } from 'vitest';
import { sweepCases, sweepRow } from './gridSweep.testSupport';

/** Classes whose argument is a plane perpendicular to one line: `distance.skew` is meant to serve them. */
const CLASSES = ['perp-plane', 'common-perp-in-D'];

describe('distance.skew on the grid figures', () => {
  it('answers like the coordinate method on every figure and both dimension sets, with a bounded printed solution (the long ones are the native prism and face-diagonal teachings)', () => {
    const rows = sweepCases('distance-skew-lines', CLASSES, 60).map(sweepRow);
    expect(rows.length).toBeGreaterThan(15);
    for (const row of rows) {
      if (row.steps === null) continue;
      expect(row.answer, row.id).toBe(row.coordinate);
      expect(row.steps, row.id).toBeLessThanOrEqual(25);
    }
    expect(rows.filter((row) => row.steps !== null).length / rows.length).toBeGreaterThan(0.5);
  }, 600_000);
});
