import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radMul, radSquare, radSub } from '../../math/rad';
import { v3 } from '../../math/vec3';
import { fixed } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, Cycle } from '../claim/types';
import { interiorFanTriangles, sectionAreaInteriorFan } from './interiorFanArea';

function fixture(share: string, scale = 1, reverse = false) {
  const t = q(share),
    side = q(String(4 * scale)),
    full = q(String(16 * scale * scale)),
    half = q(String(8 * scale * scale)),
    cycle = ['A', 'B', 'C', 'D'];
  const snapshot = freezeSnapshot({
    points: {
      A: fixed(0, 0, 0),
      B: fixed(4 * scale, 0, 0),
      C: fixed(4 * scale, 4 * scale, 0),
      D: fixed(0, 4 * scale, 0),
      O: { origin: 'given', definition: { kind: 'fixed', position: v3(radMul(side, t), radMul(side, t), q('0')) } },
    },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const binding = { kind: 'section.area-interior-fan', cycle, centre: 'O', diagonal: ['A', 'C'] } as const;
  const inputs: Claim[] = [
    { kind: 'convex-polygon', cycle: ['D', 'C', 'B', 'A'] },
    { kind: 'division', point: 'O', a: reverse ? 'C' : 'A', b: reverse ? 'A' : 'C', t: reverse ? radSub(RAD_ONE, t) : t },
    ...interiorFanTriangles(cycle, 'O').map((triangle, at): Claim => ({
      kind: 'triangle-area-sq',
      triangle,
      value: radSquare(radMul(half, at === 0 || at === 3 ? t : radSub(RAD_ONE, t))),
    })),
  ];
  return { snapshot, binding, inputs, value: radSquare(full) };
}

describe('area of a convex polygon from an interior fan', () => {
  it('checks every sector over a strict diagonal interval, both endpoint orientations and positive scales', () => {
    for (const scale of [1, 2, 7])
      for (let numerator = 1; numerator < 12; numerator++)
        for (const reverse of [false, true]) {
          const f = fixture(`${numerator}/12`, scale, reverse);
          f.inputs.forEach((claim) => expect(holds(f.snapshot, claim), factKey(claim)).toBe(true));
          expect(sectionAreaInteriorFan.check(f.snapshot, f.binding, f.inputs)).toEqual({
            outputs: [{ kind: 'polygon-area-sq', cycle: f.binding.cycle, value: f.value }],
            introduces: [],
          });
        }
  });

  it('requires convexity, strict diagonal membership and exactly every consecutive sector', () => {
    const f = fixture('1/2');
    for (let at = 0; at < f.inputs.length; at++)
      expect(
        sectionAreaInteriorFan.check(
          f.snapshot,
          f.binding,
          f.inputs.filter((_, i) => i !== at),
        ),
      ).toBeNull();
    expect(sectionAreaInteriorFan.check(f.snapshot, f.binding, [...f.inputs, f.inputs[2]])).toBeNull();
    expect(sectionAreaInteriorFan.check(f.snapshot, f.binding, [...f.inputs.slice(0, -1), f.inputs[2]])).toBeNull();
    for (const diagonal of [
      ['A', 'B'],
      ['D', 'A'],
      ['A', 'A'],
      ['A', 'Z'],
    ] as const)
      expect(sectionAreaInteriorFan.check(f.snapshot, { ...f.binding, diagonal }, f.inputs)).toBeNull();
    for (const share of ['-2', '0', '1', '2']) {
      const outside = fixture(share);
      expect(sectionAreaInteriorFan.check(outside.snapshot, outside.binding, outside.inputs)).toBeNull();
    }
    for (const cycle of [
      ['A', 'C', 'B', 'D'],
      ['A', 'B', 'C', 'A'],
      ['A', 'B', 'C'],
    ] satisfies Cycle[])
      expect(
        sectionAreaInteriorFan.check(f.snapshot, { ...f.binding, cycle }, [{ kind: 'convex-polygon', cycle }, ...f.inputs.slice(1)]),
      ).toBeNull();
    const collinear = freezeSnapshot({ ...f.snapshot, points: { ...f.snapshot.points, D: fixed(2, 2, 0) } });
    expect(sectionAreaInteriorFan.check(collinear, f.binding, f.inputs)).toBeNull();
    expect(sectionAreaInteriorFan.check(f.snapshot, { ...f.binding, centre: 'A' }, f.inputs)).toBeNull();
  });

  it('keeps discovery finite and paid without accepting a caller supplied sector list', () => {
    const f = fixture('1/2'),
      facts = f.inputs.map((claim) => ({ key: factKey(claim), claim }));
    let work = 0;
    const view = { snapshot: f.snapshot, facts, spend: () => ++work < 1000 };
    expect([...sectionAreaInteriorFan.propose(view)]).toEqual([]);
    expect([...sectionAreaInteriorFan.propose({ ...view, requestedBindings: [f.binding] })]).toHaveLength(1);
    expect(work).toBeGreaterThan(facts.length);
    expect([...sectionAreaInteriorFan.propose({ ...view, requestedBindings: [f.binding], spend: () => false })]).toEqual([]);
  });
});
