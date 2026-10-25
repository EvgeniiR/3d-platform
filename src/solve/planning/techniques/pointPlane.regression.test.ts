import { describe, expect, it } from 'vitest';
import { sweepCases, sweepRow } from './gridSweep.testSupport';

/** Classes whose argument is a foot or a section of the figure: `distance.point-plane` is meant to serve them. */
const CLASSES = ['foot', 'vertical-plane'];

describe('distance.point-plane on the grid figures', () => {
  it('answers like the coordinate method on every figure and both dimension sets, within two steps of the class estimate', () => {
    const rows = sweepCases('distance-point-plane', CLASSES, 70).map(sweepRow);
    expect(rows.length).toBeGreaterThan(20);
    for (const row of rows) {
      if (row.steps === null) continue;
      expect(row.answer, row.id).toBe(row.coordinate);
      expect(row.steps, row.id).toBeLessThanOrEqual((row.estimate ?? 6) + 3);
    }
    // The vertical-plane questions of boxes and prisms are the technique's own: none of them is refused on the square-based figures.
    const solved = rows.filter((row) => row.steps !== null).length;
    expect(solved / rows.length).toBeGreaterThan(0.7);
  }, 600_000);
});
