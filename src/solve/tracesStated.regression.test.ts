/** The trace method on the parallels a figure states: planes through an edge and a point, through two points of a face and one of the parallel face. */
import { sweepSize } from '../test/deep.testSupport';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FIGURES, Outcomes, checkCell, figureLabel, fixture, parallelTriples } from './traces.testSupport';
import { expectTracePublicOutcomes, resetTracePublicOutcomes } from './traces.testSupport';

describe('the trace method with the parallels a figure states', () => {
  beforeAll(resetTracePublicOutcomes);
  const outcomes: Outcomes = { built: 0, noStart: 0, stuck: 0, contact: 0 };
  const refusedOn = new Map<string, number>();

  // Two halves per figure (alternate cells), so that the largest figure is two short tests.
  const HALVES_STATED = 2;
  for (const [id, params] of FIGURES) {
    const label = figureLabel(id, params);
    for (let half = 0; half < HALVES_STATED; half += 1) {
      it(`builds the planes through an edge, and through a face and its parallel face, or refuses truly, on ${label}, half ${half + 1} of ${HALVES_STATED}`, () => {
        const fig = fixture(id, params);
        const before = outcomes.stuck + outcomes.noStart;
        let cell = 0;
        for (const triple of parallelTriples(fig, sweepSize(100, 220)))
          if (cell++ % HALVES_STATED === half) checkCell(fig, label, triple, outcomes);
        refusedOn.set(label, (refusedOn.get(label) ?? 0) + outcomes.stuck + outcomes.noStart - before);
      }, 240000);
    }
  }

  it('builds many planes, and refuses none where the figure states its parallels', () => {
    expect(outcomes.built).toBeGreaterThan(1000);
    // A plane holding an edge, or cutting a face and the face parallel to it, is always
    // reachable where the figure states the parallels — boxes, triangular and square
    // prisms, pyramids with a regular base. The hexagonal prism keeps planes whose trace
    // needs a parallel proved by similarity, and the octahedron states no parallel faces.
    for (const label of [
      'cube(4)',
      'box(3,4,6)',
      'prism(3,6,4)',
      'prism(4,3,5)',
      'pyramid(3,6,4)',
      'pyramid(4,6,4)',
      'pyramid(6,2,4)',
      'tetrahedron(6)',
      'parallelepiped(4,3,60,5,mid-AB)',
      'general-prism(6,4,120,4,centroid)',
      'parallelogram-pyramid(6,4,60,4,center)',
      'general-triangular-pyramid(6,4,90,4,circumcenter)',
    ]) {
      expect(refusedOn.get(label), label).toBe(0);
    }
  });
});

// Exact construction coverage remains separate from admitted metric explanations.
afterAll(() => expectTracePublicOutcomes());
