import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radMul, radSquare, radSub } from '../../math/rad';
import { v3 } from '../../math/vec3';
import { fixed } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { applicationCost } from '../claim/policy';
import { holds } from '../claim/truth';
import type { Claim } from '../claim/types';
import { areaTriangleHomothety } from './triangleHomothety';

function fixture(share: string, reverse: boolean) {
  const t = q(share),
    second = ['A', 'B', 'C'] as const,
    first = ['P', 'Q', 'R'] as const;
  const snapshot = freezeSnapshot({
    points: {
      O: fixed(0, 0, 3),
      A: fixed(0, 0, 0),
      B: fixed(6, 0, 0),
      C: fixed(0, 6, 0),
      ...Object.fromEntries(
        [
          [0, 0],
          [6, 0],
          [0, 6],
        ].map(([x, y], i) => [
          first[i],
          {
            origin: 'given' as const,
            definition: {
              kind: 'fixed' as const,
              position: v3(radMul(t, q(String(x))), radMul(t, q(String(y))), radMul(q('3'), radSub(RAD_ONE, t))),
            },
          },
        ]),
      ),
    },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const binding = { kind: 'area.triangle-homothety', apex: 'O', first, second } as const;
  const inputs: Claim[] = [
    { kind: 'triangle-area-sq', triangle: ['C', 'A', 'B'], value: q('324') },
    ...first.map((point, at): Claim => ({
      kind: 'division',
      point,
      a: reverse && at % 2 === 0 ? second[at] : 'O',
      b: reverse && at % 2 === 0 ? 'O' : second[at],
      t: reverse && at % 2 === 0 ? radSub(RAD_ONE, t) : t,
    })),
  ];
  return { snapshot, binding, inputs, value: radMul(radSquare(radSquare(t)), q('324')) };
}

describe('triangle area under a proved homothety', () => {
  it('checks signed ratios, endpoint reversal and all three matched divisions across a rational range', () => {
    for (const share of ['-3', '-2', '-1', '-1/2', '-1/7', '1/7', '1/3', '1/2', '2', '7/3'])
      for (const reverse of [false, true]) {
        const f = fixture(share, reverse);
        for (const claim of f.inputs) expect(holds(f.snapshot, claim), factKey(claim)).toBe(true);
        const checked = areaTriangleHomothety.check(f.snapshot, f.binding, f.inputs);
        expect(checked).toEqual({ outputs: [{ kind: 'triangle-area-sq', triangle: f.binding.first, value: f.value }], introduces: [] });
        expect(
          applicationCost(areaTriangleHomothety, checked!, { method: 'synthetic', chapter: 'planimetry', allowBeyondSyllabus: false }),
        ).toBe(1);
        for (let at = 0; at < f.inputs.length; at++)
          expect(
            areaTriangleHomothety.check(
              f.snapshot,
              f.binding,
              f.inputs.filter((_, i) => i !== at),
            ),
          ).toBeNull();
      }
  });

  it('refuses zero or unit ratios, mismatched correspondences, altered ratios and repeated premises', () => {
    for (const share of ['0', '1']) {
      const f = fixture(share, false);
      expect(areaTriangleHomothety.check(f.snapshot, f.binding, f.inputs)).toBeNull();
    }
    const f = fixture('1/2', false);
    expect(areaTriangleHomothety.check(f.snapshot, { ...f.binding, second: ['B', 'A', 'C'] }, f.inputs)).toBeNull();
    expect(
      areaTriangleHomothety.check(
        f.snapshot,
        f.binding,
        f.inputs.map((claim, at) => (at === 2 && claim.kind === 'division' ? { ...claim, t: q('1/3') } : claim)),
      ),
    ).toBeNull();
    expect(areaTriangleHomothety.check(f.snapshot, f.binding, [...f.inputs, f.inputs[1]])).toBeNull();
    expect(areaTriangleHomothety.check(f.snapshot, f.binding, [f.inputs[0], f.inputs[2], f.inputs[1], f.inputs[3]])).toBeNull();
    expect(areaTriangleHomothety.check(f.snapshot, { ...f.binding, apex: 'A' }, f.inputs)).toBeNull();
  });

  it('discovers only explicitly requested bindings and charges their hypothesis lookup work', () => {
    const f = fixture('-1', true),
      facts = f.inputs.map((claim) => ({ claim, key: factKey(claim) }));
    let work = 0;
    const view = { snapshot: f.snapshot, facts, spend: () => ++work < 1000 };
    expect([...areaTriangleHomothety.propose(view)]).toEqual([]);
    expect([...areaTriangleHomothety.propose({ ...view, requestedBindings: [f.binding] })]).toHaveLength(1);
    expect(work).toBeGreaterThan(facts.length);
    expect([...areaTriangleHomothety.propose({ ...view, requestedBindings: [f.binding], spend: () => false })]).toEqual([]);
  });
});
