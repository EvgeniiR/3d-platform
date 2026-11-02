/** Routine guards establish nondegeneracy only; generated definitions retain their existence witnesses. */
import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { freezeSnapshot } from '../claim/identity';
import type { PointRecord } from '../claim/types';
import { definitionWitnesses } from '../definitions/declarations';
import { incidenceNoncollinear } from './sectionIncidence';

const fixed = (x: string, y: string): PointRecord => ({
  origin: 'given',
  definition: {
    kind: 'fixed',
    position: { x: q(x), y: q(y), z: q('0') },
  },
});

describe('routine noncollinearity guard', () => {
  it('checks a range of configurations including the collinear boundary exactly', () => {
    for (const x of ['0', '1/3', '1', '2'])
      for (const y of ['-1', '0', '1/7', '2']) {
        const snapshot = freezeSnapshot({
          points: { A: fixed('0', '0'), B: fixed('1', '0'), C: fixed(x, y) },
          planes: {},
          sources: {},
          reservedNames: [],
        });
        const result = incidenceNoncollinear.check(snapshot, { kind: 'incidence.noncollinear', triangle: ['A', 'B', 'C'] }, []);
        expect(result !== null, `${x}, ${y}`).toBe(y !== '0');
        expect(incidenceNoncollinear.check(snapshot, { kind: 'incidence.noncollinear', triangle: ['A', 'B', 'missing'] }, [])).toBeNull();
      }
  });
  it('requires a generated point to exist through its declared construction', () => {
    const definition = { kind: 'midpoint' as const, a: 'A', b: 'C' };
    const snapshot = freezeSnapshot({
      points: { A: fixed('0', '0'), B: fixed('1', '0'), C: fixed('0', '2'), M: { origin: 'auxiliary', definition } },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    const binding = { kind: 'incidence.noncollinear' as const, triangle: ['A', 'B', 'M'] as const };
    expect(incidenceNoncollinear.check(snapshot, binding, [])).toBeNull();
    expect(incidenceNoncollinear.check(snapshot, binding, definitionWitnesses('M', definition))?.outputs).toEqual([
      { kind: 'noncollinear', triangle: ['A', 'B', 'M'] },
    ]);
  });
});
