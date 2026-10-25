import { describe, expect, it } from 'vitest';
import { sweepCases, sweepRow } from './gridSweep.testSupport';

/** The class whose argument is the altitude of a right triangle with the right angle at the point: `distance.point-line` serves it. */
const CLASSES = ['right-vertex'];

describe('distance.point-line on the grid figures', () => {
  it('answers like the coordinate method on every figure and both dimension sets, within the class estimate', () => {
    const rows = sweepCases('distance-point-line', CLASSES, 60).map(sweepRow);
    expect(rows.length).toBeGreaterThan(10);
    for (const row of rows) {
      expect(row.steps, row.id).not.toBeNull();
      expect(row.answer, row.id).toBe(row.coordinate);
      expect(row.steps, row.id).toBeLessThanOrEqual((row.estimate ?? 3) + 1);
    }
  }, 600_000);
});
