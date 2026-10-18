import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radSub } from '../../math/rad';
import { fixed } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, RuleBinding } from '../claim/types';
import {
  parallelogramTraceCarriers,
  sectionParallelogramTraceDirection,
  sectionParallelogramTraceDivision,
} from './sectionParallelogramTrace';

describe('source parallelogram trace shares', () => {
  it('derives signed adjacent and opposite intersections throughout an affine face range', () => {
    for (const width of [2, 7])
      for (const shear of [-3, 0, 4])
        for (const height of [3, 5])
          for (const p of ['-2/3', '1/4', '2/3', '5/3'])
            for (const qValue of ['-1/3', '1/5', '3/4', '7/4'])
              for (const reverse of [false, true])
                for (const mode of ['adjacent', 'opposite'] as const) {
                  const binding = {
                    kind: 'section.parallelogram-trace-direction' as const,
                    cycle: ['A', 'B', 'C', 'D'] as const,
                    first: 'P',
                    second: 'Q',
                    mode,
                  };
                  const [u, v, target] = parallelogramTraceCarriers(binding);
                  const shares = [q(p), q(qValue)];
                  const divisions: Extract<Claim, { kind: 'division' }>[] = [u, v].map((edge, i) => ({
                    kind: 'division',
                    point: i ? 'Q' : 'P',
                    a: edge[reverse ? 1 : 0],
                    b: edge[reverse ? 0 : 1],
                    t: reverse ? radSub(RAD_ONE, shares[i]) : shares[i],
                  }));
                  const snapshot = freezeSnapshot({
                    points: {
                      A: fixed(0, 0, 0),
                      B: fixed(width, 0, 0),
                      C: fixed(width + shear, height, 0),
                      D: fixed(shear, height, 0),
                      ...Object.fromEntries(
                        divisions.map((d) => [d.point, { origin: 'given', definition: { kind: 'division', a: d.a, b: d.b, t: d.t } }]),
                      ),
                      X: { origin: 'given', definition: { kind: 'line-intersection', first: ['P', 'Q'], second: target } },
                    },
                    planes: {},
                    sources: {},
                    reservedNames: [],
                  });
                  const premises: Claim[] = [
                    { kind: 'convex-polygon', cycle: binding.cycle },
                    { kind: 'shape', cycle: binding.cycle, property: 'parallelogram' },
                    ...divisions,
                  ];
                  const direction = sectionParallelogramTraceDirection.check(snapshot, binding, premises);
                  expect(direction).not.toBeNull();
                  direction!.outputs.forEach((c) => expect(holds(snapshot, c)).toBe(true));
                  const finalBinding: RuleBinding = { ...binding, kind: 'section.parallelogram-trace-division', point: 'X' };
                  const all: Claim[] = [
                    ...premises,
                    { kind: 'on-line', point: 'X', line: ['P', 'Q'] },
                    { kind: 'on-line', point: 'X', line: target },
                  ];
                  const derived = sectionParallelogramTraceDivision.check(snapshot, finalBinding, all);
                  expect(derived).not.toBeNull();
                  derived!.outputs.forEach((c) => expect(holds(snapshot, c)).toBe(true));
                  for (let at = 0; at < all.length; at++)
                    expect(
                      sectionParallelogramTraceDivision.check(
                        snapshot,
                        finalBinding,
                        all.filter((_, i) => at !== i),
                      ),
                    ).toBeNull();
                  expect(sectionParallelogramTraceDivision.check(snapshot, finalBinding, [...all, all[0]])).toBeNull();
                }
  });
  it('refuses a parallel opposite-side trace instead of inventing an intersection share', () => {
    const snapshot = freezeSnapshot({
      points: {
        A: fixed(0, 0, 0),
        B: fixed(2, 0, 0),
        C: fixed(2, 3, 0),
        D: fixed(0, 3, 0),
        P: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'B', t: q('1/3') } },
        Q: { origin: 'given', definition: { kind: 'division', a: 'D', b: 'C', t: q('1/3') } },
      },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    const binding = {
      kind: 'section.parallelogram-trace-direction' as const,
      cycle: ['A', 'B', 'C', 'D'] as const,
      first: 'P',
      second: 'Q',
      mode: 'opposite' as const,
    };
    expect(
      sectionParallelogramTraceDirection.check(snapshot, binding, [
        { kind: 'convex-polygon', cycle: binding.cycle },
        { kind: 'shape', cycle: binding.cycle, property: 'parallelogram' },
        { kind: 'division', point: 'P', a: 'A', b: 'B', t: q('1/3') },
        { kind: 'division', point: 'Q', a: 'D', b: 'C', t: q('1/3') },
      ]),
    ).toBeNull();
  });
});
