import { describe, expect, it } from 'vitest';
import { solve } from '../solve/solvers';
import { answerKey, type SolutionMethod } from '../solve/types';
import { LIBRARY } from './library';
import { libraryInput } from './libraryCorpus.testSupport';

/**
 * The entries of the main collection that open with a school method although the coordinate method
 * answers them too. The main collection opens with the school method wherever it gives the same result;
 * a section opens with the trace method, which builds the section the way the school does, and the
 * geometric argument is its second method. The row lists the whole `methods` order, opener first.
 */
const ROWS: Record<string, SolutionMethod[]> = {
  'cube-diagonals-perpendicular': ['synthetic', 'coordinate'],
  'cube-face-diagonals': ['synthetic', 'coordinate'],
  'cube-midpoint-angle': ['synthetic', 'coordinate'],
  'cube-line-plane': ['synthetic', 'volume', 'coordinate'],
  'cube-planes-angle': ['synthetic', 'coordinate'],
  'cube-dihedral-abc1': ['synthetic', 'coordinate'],
  'cube-distance-point-plane': ['synthetic', 'volume', 'coordinate'],
  'cube-distance-point-line': ['synthetic', 'coordinate'],
  'cube-distance-skew': ['synthetic', 'volume', 'coordinate'],
  'cube-tetra-volume': ['synthetic', 'coordinate'],
  'cube-section-triangle': ['traces', 'synthetic', 'coordinate'],
  'cube-section-hexagon': ['traces', 'synthetic', 'coordinate'],
  'pyramid-dihedral-base': ['synthetic', 'coordinate'],
  'pyramid-lateral-edge-angle': ['synthetic', 'coordinate'],
  'prism6-diagonals': ['synthetic', 'coordinate'],
  'prism6-distance-plane': ['synthetic', 'volume', 'coordinate'],
  'tetrahedron-dihedral': ['synthetic', 'coordinate'],
  'triangle-area-section': ['synthetic', 'coordinate'],
};

describe('main collection entries that open with a school method', () => {
  it('has a row for every unmarked-collection entry of the original list that advertises a school method, and no other', () => {
    const advertised = LIBRARY.filter(
      (task) =>
        task.collection === undefined &&
        task.sourceFamily === undefined &&
        !task.id.startsWith('school-') &&
        task.id !== 'pyramid4-volume' &&
        task.id !== 'prism6-volume' &&
        task.id !== 'prism6-surface-area' &&
        (task.methods ?? []).some((method) => method !== 'coordinate'),
    )
      .map((task) => task.id)
      .sort();
    expect(Object.keys(ROWS).sort()).toEqual(advertised);
  });

  for (const [id, methods] of Object.entries(ROWS)) {
    it(`${id}: opens with ${methods[0]}`, () => {
      const task = LIBRARY.find((candidate) => candidate.id === id);
      expect(task, id).toBeDefined();
      if (!task) return;
      expect(task.method).toBe(methods[0]);
      expect(task.methods).toEqual(methods);
      const { input } = libraryInput(task);
      const exact = solve(task.kind, { ...input, method: 'coordinate' });
      expect(exact.ok, exact.ok ? '' : exact.error).toBe(true);
      if (!exact.ok) return;
      // Every advertised method answers word for word as the opener, so the answer never depends on the choice.
      for (const method of methods) {
        const result = solve(task.kind, { ...input, method });
        expect(result.ok, `${method}: ${result.ok ? '' : result.error}`).toBe(true);
        if (result.ok) expect(answerKey(result.solution), method).toBe(answerKey(exact.solution));
      }
    });
  }
});
