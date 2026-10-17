import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radAdd, radMul, radSub } from '../../math/rad';
import { v3, type V3 } from '../../math/vec3';
import { factKey, freezeSnapshot } from '../claim/identity';
import { applicationCost } from '../claim/policy';
import { holds } from '../claim/truth';
import type { Claim, RuleBinding } from '../claim/types';
import { fragmentFixture } from '../templates/dihedralRealization.testSupport';
import { projectionDivision } from './projectionDivision';

/** Closed typed-hypothesis fixtures, not production source admissions. */
function fixture(
  share = '1/3',
  options: { rotated?: boolean; reversed?: boolean; identity?: 'a' | 'b' | 'point'; collapsed?: boolean } = {},
) {
  const t = q(share),
    az = options.identity === 'a' ? q('0') : q('2'),
    bz = options.identity === 'b' ? q('0') : q('4'),
    bx = options.collapsed ? q('0') : q('4');
  const points: Record<string, V3> = {
    X: v3(q('0'), q('0'), q('0')),
    Y: v3(q('1'), q('0'), q('0')),
    Z: v3(q('0'), q('1'), q('0')),
    A: v3(q('0'), q('0'), az),
    B: v3(bx, q('0'), bz),
    P: v3(radMul(t, bx), q('0'), radAdd(az, radMul(t, radSub(bz, az)))),
    A0: v3(q('0'), q('0'), q('0')),
    B0: v3(bx, q('0'), q('0')),
    F: v3(radMul(t, bx), q('0'), q('0')),
  };
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      Object.entries(points).map(([id, p]) => [
        id,
        {
          origin: 'given' as const,
          definition: {
            kind: 'fixed' as const,
            position: options.rotated ? v3(radAdd(p.z, q('3')), radSub(p.x, q('2')), radAdd(p.y, q('4'))) : p,
          },
        },
      ]),
    ),
    planes: { base: { triple: ['X', 'Y', 'Z'] }, invalid: { triple: ['X', 'X', 'Z'] } },
    sources: {},
    reservedNames: [],
  });
  const binding = {
    kind: 'projection.division',
    point: 'P',
    a: 'A',
    b: 'B',
    foot: options.identity === 'point' ? 'P' : 'F',
    firstFoot: options.identity === 'a' ? 'A' : 'A0',
    secondFoot: options.identity === 'b' ? 'B' : 'B0',
    plane: 'base',
  } as const;
  const inputs: Claim[] = [
    {
      kind: 'division',
      point: 'P',
      a: options.reversed ? 'B' : 'A',
      b: options.reversed ? 'A' : 'B',
      t: options.reversed ? radSub(RAD_ONE, t) : t,
    },
    ...[
      [binding.a, binding.firstFoot],
      [binding.b, binding.secondFoot],
      [binding.point, binding.foot],
    ].map(([point, foot]): Claim =>
      point === foot ? { kind: 'in-plane', point, plane: 'base' } : { kind: 'foot-plane', point, foot, plane: 'base' },
    ),
  ];
  return { snapshot, binding, inputs, t };
}
function verify(f: ReturnType<typeof fixture>) {
  f.inputs.forEach((c) => expect(holds(f.snapshot, c), factKey(c)).toBe(true));
  const result = projectionDivision.check(f.snapshot, f.binding, f.inputs);
  expect(result).toEqual({
    outputs: [{ kind: 'division', point: f.binding.foot, a: f.binding.firstFoot, b: f.binding.secondFoot, t: f.t }],
    introduces: [],
  });
  expect(
    applicationCost(projectionDivision, result!, { method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false }),
  ).toBe(1);
  for (let i = 0; i < f.inputs.length; i++)
    expect(
      projectionDivision.check(
        f.snapshot,
        f.binding,
        f.inputs.filter((_, j) => i !== j),
      ),
    ).toBeNull();
  expect(projectionDivision.check(f.snapshot, f.binding, [f.inputs[0], f.inputs[2], f.inputs[1], f.inputs[3]])).toBeNull();
  expect(projectionDivision.check(f.snapshot, f.binding, [...f.inputs, { kind: 'in-plane', point: 'X', plane: 'base' }])).toBeNull();
  return result!;
}
describe('division preserved by actual orthogonal projections', () => {
  it.each(['-2', '0', '1', '3/2', 'sqrt(2)'])('preserves the signed share %s with all three correspondences', (share) => {
    verify(fixture(share));
  });
  it('normalizes a reversed retained division and is independent of the coordinate frame', () => {
    const f = fixture('-1/2', { reversed: true, rotated: true });
    verify(f);
    const closed = fragmentFixture(f.snapshot, f.inputs, f.binding, projectionDivision);
    expect(closed.root.premises.map((r) => r.fact)).toEqual(f.inputs.map(factKey));
    expect(closed.root.outputs[0]).toEqual({ kind: 'division', point: 'F', a: 'A0', b: 'B0', t: q('-1/2') });
  });
  it('requires explicit membership for each identity projection role', () => {
    for (const identity of ['a', 'b', 'point'] as const) {
      const f = fixture(identity === 'point' ? '-1' : '1/3', { identity });
      verify(f);
      const at = identity === 'a' ? 1 : identity === 'b' ? 2 : 3,
        original = f.inputs[at];
      expect(original.kind).toBe('in-plane');
      const point = identity === 'a' ? 'A' : identity === 'b' ? 'B' : 'P';
      const changed = [...f.inputs];
      changed[at] = { kind: 'foot-plane', point, foot: point, plane: 'base' };
      expect(projectionDivision.check(f.snapshot, f.binding, changed)).toBeNull();
    }
  });
  it('retains repeated endpoint correspondence once when the division point is an endpoint', () => {
    for (const endpoint of ['a', 'b'] as const) {
      const f = fixture(),
        point = f.binding[endpoint],
        foot = endpoint === 'a' ? 'A0' : 'B0';
      const binding = { ...f.binding, point, foot };
      const inputs: Claim[] = [{ kind: 'division', point, a: 'A', b: 'B', t: q(endpoint === 'a' ? '0' : '1') }, f.inputs[1], f.inputs[2]];
      const result = projectionDivision.check(f.snapshot, binding, inputs);
      expect(result?.outputs).toEqual([{ kind: 'division', point: foot, a: 'A0', b: 'B0', t: q(endpoint === 'a' ? '0' : '1') }]);
      for (let i = 0; i < inputs.length; i++)
        expect(
          projectionDivision.check(
            f.snapshot,
            binding,
            inputs.filter((_, j) => i !== j),
          ),
        ).toBeNull();
    }
  });
  it('rejects collapsed carriers, incorrect shares, missing planes and mismatched feet', () => {
    const f = fixture(),
      collapsed = fixture('1/3', { collapsed: true });
    expect(projectionDivision.check(collapsed.snapshot, collapsed.binding, collapsed.inputs)).toBeNull();
    for (const plane of ['missing', 'invalid']) expect(projectionDivision.check(f.snapshot, { ...f.binding, plane }, f.inputs)).toBeNull();
    const mutations: RuleBinding[] = [
      { ...f.binding, b: 'A' },
      { ...f.binding, secondFoot: 'A0' },
      { ...f.binding, foot: 'B0' },
      { ...f.binding, firstFoot: 'B0', secondFoot: 'A0' },
    ];
    mutations.forEach((b) => expect(projectionDivision.check(f.snapshot, b, f.inputs)).toBeNull());
    expect(
      projectionDivision.check(f.snapshot, f.binding, [
        { kind: 'division', point: 'P', a: 'A', b: 'B', t: q('2/3') },
        ...f.inputs.slice(1),
      ]),
    ).toBeNull();
    const wrong = [...f.inputs];
    wrong[2] = { kind: 'foot-plane', point: 'B', foot: 'B0', plane: 'invalid' };
    expect(projectionDivision.check(f.snapshot, f.binding, wrong)).toBeNull();
  });
  it('charges finite same-plane role joins and retains original oriented evidence keys', () => {
    const f = fixture('1/3', { reversed: true }),
      facts = f.inputs.map((claim) => ({ claim, key: factKey(claim) }));
    let charges = 0;
    const proposed = [
      ...projectionDivision.propose({
        snapshot: f.snapshot,
        facts,
        spend: () => {
          charges++;
          return true;
        },
      }),
    ];
    expect(proposed).toHaveLength(2);
    expect(proposed).toContainEqual({ binding: f.binding, premises: f.inputs.map(factKey) });
    for (const p of proposed) {
      const inputs = p.premises.map((key) => facts.find((f) => f.key === key)!.claim);
      expect(projectionDivision.check(f.snapshot, p.binding, inputs)).not.toBeNull();
    }
    expect(charges).toBeGreaterThan(facts.length);
    let stopped = 0;
    expect([...projectionDivision.propose({ snapshot: f.snapshot, facts, spend: () => ++stopped < 3 })]).toEqual([]);
    expect(stopped).toBe(3);
    expect([...projectionDivision.propose({ snapshot: f.snapshot, facts: facts.slice(0, -1), spend: () => true })]).toEqual([]);
  });
});
