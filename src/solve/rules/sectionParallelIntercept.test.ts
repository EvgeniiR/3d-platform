import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radSub, RAD_ONE } from '../../math/rad';
import { fixed } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, RuleBinding } from '../claim/types';
import { sectionParallelIntercept } from './sectionParallelIntercept';

describe('parallelogram intercept theorem', () => {
  it('derives signed shares from parallelism, with each premise indispensable', () => {
    for (const width of [2, 7])
      for (const shear of [-3, 0, 4])
        for (const t of ['-2/3', '1/4', '1/2', '3/4', '5/3'])
          for (const reverse of [false, true]) {
            const share = q(t),
              snapshot = freezeSnapshot({
                points: {
                  A: fixed(0, 0, 0),
                  B: fixed(width, 0, 0),
                  P: fixed(shear, 0, 5),
                  Q: fixed(width + shear, 0, 5),
                  H: {
                    origin: 'given',
                    definition: {
                      kind: 'division',
                      a: reverse ? 'P' : 'A',
                      b: reverse ? 'A' : 'P',
                      t: reverse ? radSub(RAD_ONE, share) : share,
                    },
                  },
                  M: { origin: 'given', definition: { kind: 'division', a: 'B', b: 'Q', t: share } },
                },
                planes: {},
                sources: {},
                reservedNames: [],
              }),
              binding: RuleBinding = { kind: 'section.parallel-intercept', a: 'A', b: 'B', p: 'P', q: 'Q', h: 'H', m: 'M' },
              premises: Claim[] = [
                { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['P', 'Q'] },
                { kind: 'not-parallel-directions', first: ['A', 'B'], second: ['A', 'P'] },
                {
                  kind: 'division',
                  point: 'H',
                  a: reverse ? 'P' : 'A',
                  b: reverse ? 'A' : 'P',
                  t: reverse ? radSub(RAD_ONE, share) : share,
                },
                { kind: 'on-line', point: 'M', line: ['B', 'Q'] },
                { kind: 'parallel-directions', first: ['H', 'M'], second: ['A', 'B'] },
              ];
            const checked = sectionParallelIntercept.check(snapshot, binding, premises);
            expect(checked).not.toBeNull();
            expect(checked!.outputs[0]).toEqual({ kind: 'division', point: 'M', a: 'B', b: 'Q', t: share });
            checked!.outputs.forEach((output) => expect(holds(snapshot, output)).toBe(true));
            for (let at = 0; at < premises.length; at++)
              expect(
                sectionParallelIntercept.check(
                  snapshot,
                  binding,
                  premises.filter((_, i) => i !== at),
                ),
              ).toBeNull();
            expect(sectionParallelIntercept.check(snapshot, binding, [...premises, premises[0]])).toBeNull();
          }
  });
});
