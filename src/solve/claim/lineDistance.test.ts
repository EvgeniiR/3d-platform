import { describe, expect, it } from 'vitest';
import { radDiv, radMul, radSquare } from '../../math/rad';
import { v3, v3int, vAdd, vScale } from '../../math/vec3';
import { application, candidate, fixtureAuthority, graphRule, q, R, ref, source, world } from './core.testSupport';
import { factKey, freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { replay } from './replay';
import { claimPoints, holds } from './truth';
import type { Claim, LineRef, RuleBinding } from './types';

type PairDistance = Extract<Claim, { kind: 'distance-between-lines-sq' }>;
const distance = (first: LineRef, second: LineRef, value = q('1/2')): PairDistance => ({
  kind: 'distance-between-lines-sq',
  first,
  second,
  value,
});
function variants(first: LineRef, second: LineRef): PairDistance[] {
  const claims: PairDistance[] = [];
  for (const a of [first, [first[1], first[0]] as const])
    for (const b of [second, [second[1], second[0]] as const]) claims.push(distance(a, b), distance(b, a));
  return claims;
}

describe('line-pair distance core contract', () => {
  it('canonicalizes endpoint and line exchange without merging values or semantic point identities', () => {
    const claims = variants(['A', 'B'], ['C', 'D']);
    expect(new Set(claims.map(factKey)).size).toBe(1);
    const claim = claims[0];
    expect(factKey({ ...claim, value: q('2') })).not.toBe(factKey(claim));
    expect(factKey({ ...claim, first: ['alias-of-A', 'B'] })).not.toBe(factKey(claim));
    expect(claimPoints(world(), claim)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('certifies skew, parallel, intersecting and coincident supporting lines over exact scales and all orientations', () => {
    for (const height of ['0', '1/2', 'sqrt(3)', '4']) {
      for (const scale of ['1/2', 'sqrt(2)', '3']) {
        const h = q(height),
          s = q(scale),
          origin = v3int(7, -3, 2);
        const position = (x: string, y: string, z: string) => vAdd(origin, vScale(v3(q(x), q(y), q(z)), s));
        const points = {
          A: position('0', '0', '0'),
          B: position('1', '1', '0'),
          C: position('0', '0', height),
          E: position('0', '0', height),
          F: position('1', '1', height),
          G: position('2', '2', '0'),
          H: position('3', '3', '0'),
          I: vAdd(position('0', '0', height), vScale(v3int(0, 1, 1), s)),
          J: position('0', '1', '0'),
        };
        const snapshot = freezeSnapshot({
          points: Object.fromEntries(
            Object.entries(points).map(([id, position]) => [
              id,
              { origin: 'given' as const, definition: { kind: 'fixed' as const, position } },
            ]),
          ),
          planes: {},
          sources: {},
          reservedNames: [],
        });
        const squared = radSquare(radMul(h, s));
        for (const [first, second, value] of [
          [['A', 'B'], ['C', 'I'], radDiv(squared, q('3'))!],
          [['A', 'B'], ['E', 'F'], squared],
          [['A', 'B'], ['G', 'H'], q('0')],
          [['A', 'B'], ['A', 'J'], q('0')],
        ] as const)
          for (const claim of variants(first, second)) expect(holds(snapshot, { ...claim, value })).toBe(true);
      }
    }
  });

  it('rejects false, negative, missing and degenerate line data including coincident endpoints with distinct IDs', () => {
    const base = world();
    const snapshot = freezeSnapshot({ ...base, points: { ...base.points, alias: base.points.A } });
    const claim = distance(['A', 'B'], ['C', 'D']);
    expect(holds(snapshot, claim)).toBe(true);
    for (const bad of [
      { ...claim, value: q('-1/2') },
      { ...claim, value: q('1') },
      { ...claim, first: ['A', 'A'] },
      { ...claim, second: ['alias', 'A'] },
      { ...claim, first: ['missing', 'B'] },
      { ...claim, second: ['C'] },
      { ...claim, first: ['A', 'B', 'C'] },
    ])
      expect(holds(snapshot, bad as Claim)).toBe(false);
  });

  it('traverses every binding witness and semantic plane dependency before injected rule checks', () => {
    const base = world();
    const snapshot = freezeSnapshot({
      ...base,
      points: { ...base.points, M: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'C', b: 'D' } } },
      planes: { ...base.planes, hidden: { definition: { form: 'parallel-line', points: ['A', 'B'], line: ['C', 'M'] } } },
    });
    // These are isolated bookkeeping checks, not implementations of the geometric theorems.
    const bindings: RuleBinding[] = [
      { kind: 'distance.lines-common-perpendicular', first: ['A', 'B'], second: ['C', 'D'], p: 'A', q: 'C' },
      { kind: 'distance.lines-parallel', first: ['A', 'B'], second: ['C', 'D'], point: 'C' },
      { kind: 'distance.lines-coplanar', first: ['A', 'B'], second: ['C', 'D'], plane: 'base' },
      { kind: 'distance.lines-plane', first: ['A', 'B'], second: ['C', 'D'], plane: 'base', carrier: ['A', 'C'], point: 'D' },
      { kind: 'distance.lines-volume', first: ['A', 'B'], second: ['C', 'D'] },
    ];
    const check = (binding: RuleBinding, output: Claim = R) => {
      const app = application(snapshot, binding, [], [output]),
        graph = candidate([app]);
      return replay(snapshot, graph.candidate, graph.store, [graphRule(binding, [], [output])], {}, fixtureAuthority, {
        context: PILOT_PROOF_CONTEXT,
      });
    };
    for (const binding of bindings) {
      expect(check(binding).ok).toBe(true);
      for (const [key, value] of Object.entries(binding)) {
        if (key === 'kind') continue;
        const replacements = Array.isArray(value)
          ? value.map((_, i) => value.map((point, j) => (i === j ? 'M' : point)))
          : [key === 'plane' ? 'hidden' : 'M'];
        for (const replacement of replacements)
          expect(check({ ...binding, [key]: replacement } as RuleBinding)).toMatchObject({
            ok: false,
            error: 'Point absent from premise ancestry',
          });
      }
    }
    expect(check(bindings[4], distance(['A', 'M'], ['C', 'D']))).toMatchObject({ ok: false, error: 'Point absent from premise ancestry' });
  });

  it('requires logical premises despite numeric truth and independently rejects a false conclusion', () => {
    const snapshot = world(),
      claim = distance(['A', 'B'], ['C', 'D']);
    const binding: RuleBinding = { kind: 'distance.lines-volume', first: claim.first, second: claim.second };
    const seed = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
    for (const supplied of [false, true]) {
      const root = application(snapshot, binding, supplied ? [ref(seed)] : [], [claim]);
      const graph = candidate(supplied ? [seed, root] : [root]);
      expect(
        replay(snapshot, graph.candidate, graph.store, [source(), graphRule(binding, [R], [claim])], {}, fixtureAuthority, {
          context: PILOT_PROOF_CONTEXT,
        }).ok,
      ).toBe(supplied);
    }
    const falseClaim = { ...claim, value: q('2') };
    const root = application(snapshot, binding, [ref(seed)], [falseClaim]),
      graph = candidate([seed, root]);
    expect(
      replay(snapshot, graph.candidate, graph.store, [source(), graphRule(binding, [R], [falseClaim])], {}, fixtureAuthority, {
        context: PILOT_PROOF_CONTEXT,
      }),
    ).toMatchObject({ ok: false, error: 'False or undefined conclusion' });
  });
});
