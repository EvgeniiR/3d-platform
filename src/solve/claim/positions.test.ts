import { describe, expect, it } from 'vitest';
import { v3int, vAdd, vScale } from '../../math/vec3';
import { focusRules } from '../planning/focus';
import type { ClaimDemand } from '../planning/demandTypes';
import { application, candidate, fixtureAuthority, fixed, graphRule, q, R, ref, source, world } from './core.testSupport';
import { factKey, freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { replay } from './replay';
import { claimPoints, holds, resolvePoint } from './truth';
import type { Claim, LineRef, ProofSnapshot, RuleBinding, RuleSpec } from './types';

type Position = Extract<Claim, { kind: 'line-position' }>;
function orientations(first: LineRef, second: LineRef): readonly (readonly [LineRef, LineRef])[] {
  return [first, [first[1], first[0]] as const].flatMap((a) =>
    [second, [second[1], second[0]] as const].flatMap((b) => [[a, b] as const, [b, a] as const]),
  );
}

/** Oracle-only geometry. No source authority or geometric theorem is implied by these coordinates. */
function geometry(): ProofSnapshot {
  return freezeSnapshot({
    points: {
      A: fixed(0, 0, 0),
      B: fixed(1, 0, 0),
      C: fixed(0, 1, 0),
      D: fixed(0, 0, 1),
      E: fixed(1, 1, 0),
      F: fixed(0, 1, 1),
      G: fixed(2, 0, 0),
      H: fixed(3, 0, 0),
      J: fixed(1, 0, 1),
      alias: fixed(0, 0, 0),
    },
    planes: {
      base: { triple: ['A', 'B', 'C'] },
      alias: { triple: ['C', 'B', 'A'] },
      top: { triple: ['D', 'F', 'J'] },
      side: { triple: ['A', 'B', 'D'] },
      relativeLine: { definition: { form: 'parallel-line', points: ['D', 'J'], line: ['A', 'C'] } },
      relativeLines: {
        definition: {
          form: 'parallel-lines',
          point: 'D',
          lines: [
            ['A', 'B'],
            ['A', 'C'],
          ],
        },
      },
      relativePlane: { definition: { form: 'parallel-plane', point: 'D', reference: ['A', 'B', 'C'] } },
      degenerate: { triple: ['A', 'B', 'G'] },
    },
    sources: {},
    reservedNames: [],
  });
}

describe('P0/P1 strict position core contract', () => {
  it('canonicalizes symmetric carriers while preserving verdicts and semantic witnesses', () => {
    for (const value of ['parallel', 'coincident', 'skew', 'intersecting'] as const) {
      const claims: Position[] = orientations(['A', 'B'], ['C', 'D']).map(([first, second]) =>
        value === 'intersecting'
          ? { kind: 'line-position', first, second, value, point: 'M' }
          : { kind: 'line-position', first, second, value },
      );
      expect(new Set(claims.map(factKey)).size).toBe(1);
      expect(factKey({ ...claims[0], first: ['alias', 'B'] })).not.toBe(factKey(claims[0]));
    }
    const pair = { kind: 'line-position', first: ['A', 'B'], second: ['A', 'C'] } as const;
    expect(new Set(['parallel', 'coincident', 'skew', 'intersecting'].map((value) => factKey({ ...pair, value } as Claim))).size).toBe(4);
    expect(factKey({ ...pair, value: 'intersecting', point: 'A' })).not.toBe(factKey({ ...pair, value: 'intersecting', point: 'alias' }));
    expect(factKey({ kind: 'planes-parallel', first: 'base', second: 'top' })).toBe(
      factKey({ kind: 'planes-parallel', first: 'top', second: 'base' }),
    );
    expect(factKey({ kind: 'line-plane-parallel', line: ['A', 'B'], plane: 'top' })).toBe(
      factKey({ kind: 'line-plane-parallel', line: ['B', 'A'], plane: 'top' }),
    );
    for (const kind of ['in-plane', 'not-in-plane'] as const)
      expect(factKey({ kind, point: 'D', plane: 'base' })).not.toBe(factKey({ kind, point: 'D', plane: 'alias' }));
    expect(factKey({ kind: 'not-in-plane', point: 'D', plane: 'base' })).not.toBe(factKey({ kind: 'in-plane', point: 'D', plane: 'base' }));
  });

  it('distinguishes all four line relations over exact scales, translations and orientations', () => {
    const base = geometry();
    for (const scalar of ['1/3', 'sqrt(2)', '-3']) {
      const snapshot = freezeSnapshot({
        ...base,
        points: Object.fromEntries(
          Object.keys(base.points).map((id) => {
            const p = resolvePoint(base, id)!;
            return [
              id,
              {
                origin: 'given',
                definition: { kind: 'fixed', position: vAdd(v3int(7, -2, 4), vScale({ x: p.z, y: p.x, z: p.y }, q(scalar))) },
              },
            ];
          }),
        ),
      });
      const cases: readonly [LineRef, LineRef, Position['value']][] = [
        [['A', 'B'], ['C', 'E'], 'parallel'],
        [['A', 'B'], ['G', 'H'], 'coincident'],
        [['A', 'B'], ['D', 'F'], 'skew'],
        [['A', 'B'], ['A', 'C'], 'intersecting'],
      ];
      for (const [a, b, expected] of cases)
        for (const [first, second] of orientations(a, b))
          for (const value of ['parallel', 'coincident', 'skew', 'intersecting'] as const) {
            const claim: Position =
              value === 'intersecting'
                ? { kind: 'line-position', first, second, value, point: 'A' }
                : { kind: 'line-position', first, second, value };
            expect(holds(snapshot, claim), `${expected}/${value}`).toBe(value === expected);
          }
      for (const top of ['top', 'relativeLine', 'relativeLines', 'relativePlane']) {
        expect(holds(snapshot, { kind: 'planes-parallel', first: 'base', second: top })).toBe(true);
        expect(holds(snapshot, { kind: 'planes-parallel', first: top, second: 'base' })).toBe(true);
        expect(holds(snapshot, { kind: 'line-plane-parallel', line: ['B', 'A'], plane: top })).toBe(true);
        expect(holds(snapshot, { kind: 'not-in-plane', point: 'A', plane: top })).toBe(true);
      }
    }
  });

  it('rejects containment, coincident plane aliases, wrong witnesses and undefined negative claims', () => {
    const snapshot = geometry();
    const falseClaims: Claim[] = [
      { kind: 'not-in-plane', point: 'A', plane: 'base' },
      { kind: 'not-in-plane', point: 'missing', plane: 'base' },
      { kind: 'not-in-plane', point: 'D', plane: 'missing' },
      { kind: 'not-in-plane', point: 'D', plane: 'degenerate' },
      { kind: 'line-plane-parallel', line: ['A', 'B'], plane: 'base' },
      { kind: 'line-plane-parallel', line: ['A', 'D'], plane: 'base' },
      { kind: 'line-plane-parallel', line: ['D', 'F'], plane: 'missing' },
      { kind: 'planes-parallel', first: 'base', second: 'alias' },
      { kind: 'planes-parallel', first: 'base', second: 'base' },
      { kind: 'planes-parallel', first: 'base', second: 'side' },
      { kind: 'planes-parallel', first: 'base', second: 'degenerate' },
      { kind: 'planes-parallel', first: 'missing', second: 'top' },
      { kind: 'line-position', first: ['A', 'B'], second: ['A', 'C'], value: 'intersecting', point: 'B' },
      { kind: 'line-position', first: ['A', 'B'], second: ['A', 'C'], value: 'intersecting', point: 'missing' },
    ];
    for (const claim of falseClaims) expect(holds(snapshot, claim), claim.kind).toBe(false);
    for (const line of [['A', 'A'], ['A', 'alias'], ['missing', 'B'], ['A'], ['A', 'B', 'C']]) {
      expect(holds(snapshot, { kind: 'line-plane-parallel', line, plane: 'top' } as unknown as Claim)).toBe(false);
      for (const value of ['parallel', 'coincident', 'skew', 'intersecting'])
        for (const [first, second] of [
          [line, ['A', 'B']],
          [['A', 'B'], line],
        ])
          expect(holds(snapshot, { kind: 'line-position', first, second, value, point: 'A' } as unknown as Claim)).toBe(false);
    }
    expect(
      holds(snapshot, { kind: 'line-position', first: ['A', 'B'], second: ['A', 'C'], value: 'intersecting' } as unknown as Claim),
    ).toBe(false);
    expect(holds(snapshot, { kind: 'line-position', first: ['A', 'B'], second: ['C', 'E'], value: 'unknown' } as unknown as Claim)).toBe(
      false,
    );
    // Numeric coincidence can certify the assertion, but must not identify the two witnesses.
    expect(holds(snapshot, { kind: 'line-position', first: ['A', 'B'], second: ['A', 'C'], value: 'intersecting', point: 'alias' })).toBe(
      true,
    );
  });

  it('retains all relative-plane dependencies and the unique intersection witness in claim traversal', () => {
    const snapshot = geometry();
    for (const [plane, dependencies] of [
      ['base', ['A', 'B', 'C']],
      ['relativeLine', ['D', 'J', 'A', 'C']],
      ['relativeLines', ['D', 'A', 'B', 'A', 'C']],
      ['relativePlane', ['D', 'A', 'B', 'C']],
    ] as const) {
      expect(claimPoints(snapshot, { kind: 'not-in-plane', point: 'B', plane })).toEqual(['B', ...dependencies]);
      expect(claimPoints(snapshot, { kind: 'line-plane-parallel', line: ['A', 'B'], plane })).toEqual(['A', 'B', ...dependencies]);
      expect(claimPoints(snapshot, { kind: 'planes-parallel', first: plane, second: 'base' })).toEqual([...dependencies, 'A', 'B', 'C']);
    }
    expect(
      claimPoints(snapshot, { kind: 'line-position', first: ['A', 'B'], second: ['A', 'C'], value: 'intersecting', point: 'alias' }),
    ).toEqual(['A', 'B', 'A', 'C', 'alias']);
  });

  it('checks every field of all nine bindings, including both separation variants, before an injected rule', () => {
    const base = world();
    const snapshot = freezeSnapshot({
      ...base,
      points: { ...base.points, M: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'C', b: 'D' } } },
      planes: { ...base.planes, hidden: { definition: { form: 'parallel-line', points: ['A', 'B'], line: ['C', 'M'] } } },
    });
    const bindings: RuleBinding[] = [
      { kind: 'position.native-outside', point: 'D', plane: 'base', face: ['A', 'B', 'C'] },
      { kind: 'position.division-outside', point: 'D', a: 'A', b: 'B', plane: 'base' },
      { kind: 'position.parallel-lines', first: ['A', 'B'], second: ['C', 'D'], witness: { kind: 'noncollinear', point: 'A' } },
      {
        kind: 'position.parallel-lines',
        first: ['A', 'B'],
        second: ['C', 'D'],
        witness: { kind: 'outside-plane', point: 'A', plane: 'base' },
      },
      { kind: 'position.parallel-line-plane', line: ['A', 'B'], plane: 'base', witness: 'D' },
      {
        kind: 'position.plane-directions',
        first: 'base',
        second: 'base',
        directions: [
          ['A', 'B'],
          ['A', 'C'],
        ],
      },
      { kind: 'position.parallel-planes', first: 'base', second: 'base', witness: 'D' },
      { kind: 'position.intersection', first: ['A', 'B'], second: ['A', 'C'], point: 'A' },
      { kind: 'position.coincident', first: ['A', 'B'], second: ['A', 'B'] },
      { kind: 'position.skew', first: ['A', 'D'], second: ['B', 'C'], plane: 'base', intersection: 'A', outside: 'D' },
    ];
    // This injected theorem deliberately accepts arbitrary bindings: only bookkeeping is under test.
    const check = (binding: RuleBinding, output: Claim = R) => {
      const root = application(snapshot, binding, [], [output]),
        graph = candidate([root]);
      return replay(snapshot, graph.candidate, graph.store, [graphRule(binding, [], [output])], {}, fixtureAuthority, {
        context: PILOT_PROOF_CONTEXT,
      });
    };
    for (const binding of bindings) {
      expect(check(binding).ok, binding.kind).toBe(true);
      function* replaceOne(value: unknown, field = ''): Generator<unknown> {
        if (typeof value === 'string') {
          const planeField =
            field === 'plane' ||
            ((binding.kind === 'position.plane-directions' || binding.kind === 'position.parallel-planes') &&
              ['first', 'second'].includes(field));
          yield planeField ? 'hidden' : 'M';
        } else if (Array.isArray(value)) {
          for (let i = 0; i < value.length; i++)
            for (const replacement of replaceOne(value[i])) yield value.map((entry, j) => (i === j ? replacement : entry));
        } else if (value && typeof value === 'object') {
          for (const [key, entry] of Object.entries(value))
            if (key !== 'kind') for (const replacement of replaceOne(entry, key)) yield { ...value, [key]: replacement };
        }
      }
      for (const mutation of replaceOne(binding))
        expect(check(mutation as RuleBinding), binding.kind).toMatchObject({ ok: false, error: 'Point absent from premise ancestry' });
    }
    for (const output of [
      { kind: 'not-in-plane', point: 'M', plane: 'base' },
      { kind: 'not-in-plane', point: 'D', plane: 'hidden' },
      { kind: 'line-plane-parallel', line: ['A', 'B'], plane: 'hidden' },
      { kind: 'planes-parallel', first: 'base', second: 'hidden' },
      { kind: 'line-position', first: ['A', 'B'], second: ['A', 'C'], value: 'intersecting', point: 'M' },
    ] as const)
      expect(check(bindings[0], output)).toMatchObject({ ok: false, error: 'Point absent from premise ancestry' });
    expect(check({ kind: 'position.native-outside', point: 'D', plane: 'missing', face: ['A', 'B', 'C'] })).toMatchObject({
      ok: false,
      error: 'Unknown plane definition',
    });
  });

  it('requires introduction ancestry even for a coordinate-equal intersection alias and accepts shuffled DAG order', () => {
    const base = world();
    const snapshot = freezeSnapshot({
      ...base,
      points: {
        ...base.points,
        M: { origin: 'auxiliary', definition: { kind: 'division', a: 'A', b: 'B', t: q('0') } },
      },
    });
    const division: Claim = { kind: 'division', point: 'M', a: 'A', b: 'B', t: q('0') };
    const construction: RuleBinding = { kind: 'construction.division', point: 'M', a: 'A', b: 'B', t: q('0') };
    const intro = application(snapshot, construction, [], [division], ['M']);
    const introRule: RuleSpec = { ...graphRule(construction, [], [division]), check: () => ({ outputs: [division], introduces: ['M'] }) };
    const binding: RuleBinding = { kind: 'position.intersection', first: ['A', 'B'], second: ['A', 'C'], point: 'M' };
    const output: Position = { kind: 'line-position', first: binding.first, second: binding.second, value: 'intersecting', point: 'M' };
    const root = application(snapshot, binding, [ref(intro)], [output]);
    const graph = candidate([root, intro], root);
    const rules = [introRule, graphRule(binding, [division], [output])];
    const result = replay(snapshot, graph.candidate, graph.store, rules, {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.proof.applications.map((app) => app.id)).toEqual([intro.id, root.id]);
    expect(
      replay(snapshot, { ...graph.candidate, applications: [intro.id, root.id] }, graph.store, rules, {}, fixtureAuthority, {
        context: PILOT_PROOF_CONTEXT,
      }),
    ).toEqual(result);
    const orphan = application(snapshot, binding, [], [output]),
      missing = candidate([orphan]);
    expect(holds(snapshot, output)).toBe(true);
    expect(
      replay(snapshot, missing.candidate, missing.store, [graphRule(binding, [], [output])], {}, fixtureAuthority, {
        context: PILOT_PROOF_CONTEXT,
      }),
    ).toMatchObject({ ok: false, error: 'Point absent from premise ancestry' });
  });

  it('uses truth only to reject and preserves independent premise and source checks', () => {
    const snapshot = world(),
      output: Claim = { kind: 'not-in-plane', point: 'D', plane: 'base' };
    const binding: RuleBinding = { kind: 'position.native-outside', point: 'D', plane: 'base', face: ['A', 'B', 'C'] };
    const seed = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
    for (const supplied of [false, true]) {
      const root = application(snapshot, binding, supplied ? [ref(seed)] : [], [output]),
        graph = candidate(supplied ? [seed, root] : [root]);
      const rules = [source(), graphRule(binding, [R], [output])];
      expect(replay(snapshot, graph.candidate, graph.store, rules, {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT }).ok).toBe(
        supplied,
      );
      expect(
        replay(snapshot, graph.candidate, graph.store, rules, {}, { validate: () => false }, { context: PILOT_PROOF_CONTEXT }),
      ).toMatchObject({ ok: false, error: 'Unverified given authority' });
    }
    const falseOutput: Claim = { kind: 'not-in-plane', point: 'A', plane: 'base' };
    const root = application(snapshot, binding, [ref(seed)], [falseOutput]),
      graph = candidate([seed, root]);
    expect(
      replay(snapshot, graph.candidate, graph.store, [source(), graphRule(binding, [R], [falseOutput])], {}, fixtureAuthority, {
        context: PILOT_PROOF_CONTEXT,
      }),
    ).toMatchObject({ ok: false, error: 'False or undefined conclusion' });
    expect(
      replay(snapshot, graph.candidate, graph.store, [source()], {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT }),
    ).toMatchObject({ ok: false, error: 'Unknown or mismatched rule' });
  });

  it('preserves categorical verdict and intersection point in focused demands', () => {
    const snapshot = world();
    const binding: RuleBinding = { kind: 'position.intersection', first: ['A', 'B'], second: ['A', 'C'], point: 'A' };
    const wanted: Position = { kind: 'line-position', first: binding.first, second: binding.second, value: 'intersecting', point: 'A' };
    const demand: ClaimDemand = wanted;
    const all: Claim[] = [
      wanted,
      { ...wanted, point: 'alias' },
      { kind: 'line-position', first: binding.first, second: binding.second, value: 'parallel' },
    ];
    let seen: readonly Claim[] = [];
    const rule = {
      ...graphRule(binding, [wanted], [R]),
      *propose(view: Parameters<RuleSpec['propose']>[0]) {
        seen = view.facts.map((entry) => entry.claim);
        if (view.spend()) yield { binding, premises: [factKey(wanted)] };
      },
    };
    const [focused] = focusRules(snapshot, [{ binding, facts: [demand] }], [rule]);
    expect([...focused.propose({ snapshot, facts: all.map((claim) => ({ claim, key: factKey(claim) })), spend: () => true })]).toHaveLength(
      1,
    );
    expect(seen).toEqual([wanted]);
  });
});
