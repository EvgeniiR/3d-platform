import { expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radSub } from '../../math/rad';
import { fixed } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import type { Claim, RuleBinding } from '../claim/types';
import { sectionParallelogramTraceDivision } from './sectionParallelogramTrace';

it('derives a native endpoint trace from signed shares without substituting a coincident auxiliary', () => {
  for (const width of [2, 5])
    for (const shear of [-2, 0, 3])
      for (const reverse of [false, true]) {
        const cycle = ['A', 'B', 'C', 'D'] as const;
        const sourceDivisions: Extract<Claim, { kind: 'division' }>[] = [
          { kind: 'division', point: 'P', a: 'A', b: 'B', t: q('2') },
          { kind: 'division', point: 'Q', a: 'A', b: 'D', t: q('2') },
        ];
        const divisions = sourceDivisions.map((d) => (reverse ? { ...d, a: d.b, b: d.a, t: radSub(RAD_ONE, d.t) } : d));
        const snapshot = freezeSnapshot({
          points: {
            A: fixed(0, 0, 0),
            B: fixed(width, 0, 0),
            C: fixed(width + shear, 3, 0),
            D: fixed(shear, 3, 0),
            ...Object.fromEntries(
              divisions.map((d) => [d.point, { origin: 'given', definition: { kind: 'division', a: d.a, b: d.b, t: d.t } }]),
            ),
            alias: { origin: 'auxiliary', definition: { kind: 'line-intersection', first: ['P', 'Q'], second: ['B', 'C'] } },
          },
          planes: {},
          sources: {},
          reservedNames: [],
        });
        const binding: RuleBinding = {
          kind: 'section.parallelogram-trace-division',
          cycle,
          mode: 'adjacent',
          first: 'P',
          second: 'Q',
          point: 'C',
        };
        const premises: Claim[] = [{ kind: 'convex-polygon', cycle }, { kind: 'shape', cycle, property: 'parallelogram' }, ...divisions];
        expect(sectionParallelogramTraceDivision.check(snapshot, binding, premises)?.outputs).toEqual([
          { kind: 'division', point: 'C', a: 'B', b: 'C', t: RAD_ONE },
          { kind: 'on-line', point: 'C', line: ['P', 'Q'] },
        ]);
        for (let missing = 0; missing < premises.length; missing++)
          expect(
            sectionParallelogramTraceDivision.check(
              snapshot,
              binding,
              premises.filter((_, at) => at !== missing),
            ),
          ).toBeNull();
        expect(sectionParallelogramTraceDivision.check(snapshot, { ...binding, point: 'B' }, premises)).toBeNull();
        expect(sectionParallelogramTraceDivision.check(snapshot, { ...binding, point: 'alias' }, premises)).toBeNull();
      }
});
