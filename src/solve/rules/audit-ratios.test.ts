/** Finite-discovery audit fixtures: exhaustive small slices and independent literal-list replay. */
import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { application, candidate, fixed, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim, LineRef, RuleBinding, RuleProposal, RuleSpec, RuleView, Triple } from '../claim/types';
import * as R from './sectionRatios';
import * as S from './sectionShapes';
import { projectionDivision } from './projectionDivision';

const div = (point: string, a: string, b: string, t: string): Claim => ({ kind: 'division', point, a, b, t: q(t) });
const scale = (first: LineRef, second: LineRef, k: string): Claim => ({ kind: 'directed-scale', first, second, scale: q(k) });
const equal = (first: LineRef, second: LineRef): Claim => ({ kind: 'equal-directed-segments', first, second });
const par = (first: LineRef, second: LineRef): Claim => ({ kind: 'parallel-directions', first, second });
const nc = (triangle: Triple): Claim => ({ kind: 'noncollinear', triangle });
const on = (point: string, line: LineRef): Claim => ({ kind: 'on-line', point, line });
const length = (segment: LineRef, value: string): Claim => ({ kind: 'length-sq', segment, value: q(value) });
const cycle = ['O', 'A', 'C', 'B'] as const;
const shape = (property: 'parallelogram' | 'rectangle' | 'rhombus'): Claim => ({ kind: 'shape', cycle, property });
const convex: Claim = { kind: 'convex-polygon', cycle };
const triangle: Claim = { kind: 'parallel-triangles', first: ['O', 'X', 'Y'], second: ['O', 'A', 'B'], scale: q('1/3') };
const base = freezeSnapshot({
  points: {
    O: fixed(0, 0, 0),
    A: fixed(6, 0, 0),
    B: fixed(0, 6, 0),
    C: fixed(6, 6, 0),
    X: fixed(2, 0, 0),
    Y: fixed(0, 2, 0),
    Z: fixed(0, 3, 0),
    H: fixed(3, 0, 0),
    M: fixed(3, 3, 0),
    T: fixed(1, 1, 0),
    J: fixed(2, 6, 0),
    AP: fixed(0, 0, 2),
    BP: fixed(6, 0, 5),
    P: fixed(2, 0, 3),
  },
  planes: { base: { triple: ['O', 'A', 'B'] }, invalid: { triple: ['O', 'O', 'A'] } },
  sources: {},
  reservedNames: [],
});
interface Fixture {
  rule: RuleSpec;
  binding: RuleBinding;
  premises: readonly Claim[];
  alternatives?: readonly Claim[];
}
const fixtures: readonly Fixture[] = [
  {
    rule: R.sectionTriangleScale,
    binding: {
      kind: 'section.triangle-scale',
      first: ['O', 'X', 'Y'],
      second: ['O', 'A', 'B'],
      knownFirst: ['O', 'X'],
      knownSecond: ['O', 'A'],
    },
    premises: [nc(['O', 'A', 'B']), scale(['O', 'X'], ['O', 'A'], '1/3'), par(['O', 'Y'], ['O', 'B']), par(['X', 'Y'], ['A', 'B'])],
    alternatives: [par(['O', 'X'], ['O', 'A']), scale(['O', 'A'], ['O', 'X'], '3'), scale(['O', 'Y'], ['O', 'B'], '1/3')],
  },
  {
    rule: R.sectionThales,
    binding: { kind: 'section.thales', apex: 'O', first: ['A', 'B'], second: ['X', 'Y'] },
    premises: [nc(['O', 'A', 'B']), on('X', ['O', 'A']), on('Y', ['O', 'B']), par(['X', 'Y'], ['A', 'B']), div('X', 'O', 'A', '1/3')],
  },
  {
    rule: R.sectionThalesConverse,
    binding: { kind: 'section.thales-converse', apex: 'O', first: ['A', 'B'], second: ['X', 'Y'] },
    premises: [nc(['O', 'A', 'B']), div('X', 'O', 'A', '1/3'), div('Y', 'O', 'B', '1/3')],
  },
  {
    rule: R.sectionThalesNonparallel,
    binding: { kind: 'section.thales-nonparallel', apex: 'O', first: ['A', 'B'], second: ['X', 'Z'] },
    premises: [nc(['O', 'A', 'B']), div('X', 'O', 'A', '1/3'), div('Z', 'O', 'B', '1/2')],
  },
  {
    rule: R.sectionMidlineMedian,
    binding: { kind: 'section.midline-median', apex: 'O', outer: ['A', 'B'], inner: ['X', 'Y'], outerPoint: 'M', innerPoint: 'T' },
    premises: [triangle, div('M', 'A', 'B', '1/2'), div('T', 'X', 'Y', '1/2')],
  },
  {
    rule: R.sectionDivisionScale,
    binding: { kind: 'section.division-scale', division: { point: 'X', a: 'O', b: 'A' } },
    premises: [div('X', 'O', 'A', '1/3')],
  },
  {
    rule: R.sectionScaleAsDivision,
    binding: { kind: 'section.scale-as-division', point: 'X', a: 'O', b: 'A' },
    premises: [scale(['O', 'X'], ['O', 'A'], '1/3')],
    alternatives: [scale(['A', 'O'], ['O', 'X'], '-3')],
  },
  {
    rule: R.sectionScaleCompose,
    binding: { kind: 'section.scale-compose', first: ['O', 'X'], via: ['O', 'A'], second: ['B', 'C'] },
    premises: [scale(['O', 'X'], ['O', 'A'], '1/3'), equal(['O', 'A'], ['B', 'C'])],
    alternatives: [scale(['O', 'A'], ['O', 'X'], '3'), scale(['C', 'B'], ['O', 'A'], '-1')],
  },
  {
    rule: R.sectionDivisionSolve,
    binding: {
      kind: 'section.division-solve',
      equations: [
        { point: 'X', a: 'O', b: 'A' },
        { point: 'H', a: 'X', b: 'A' },
      ],
      target: { point: 'H', a: 'O', b: 'A' },
    },
    premises: [div('X', 'O', 'A', '1/3'), div('H', 'X', 'A', '1/4')],
  },
  {
    rule: R.sectionParallelDivisionTransfer,
    binding: { kind: 'section.parallel-division-transfer', a: 'O', b: 'A', p: 'B', q: 'C', h: 'X', m: 'J' },
    premises: [equal(['O', 'A'], ['B', 'C']), div('X', 'O', 'A', '1/3'), div('J', 'B', 'C', '1/3')],
  },
  {
    rule: R.sectionScaleLength,
    binding: { kind: 'section.scale-length', first: ['O', 'X'], second: ['O', 'A'] },
    premises: [scale(['O', 'X'], ['O', 'A'], '1/3'), length(['O', 'A'], '36')],
    alternatives: [scale(['X', 'O'], ['O', 'A'], '-1/3'), scale(['O', 'A'], ['O', 'X'], '3')],
  },
  {
    rule: S.sectionParallelogram,
    binding: { kind: 'section.parallelogram', cycle },
    premises: [equal(['O', 'A'], ['B', 'C'])],
    alternatives: [
      scale(['O', 'A'], ['B', 'C'], '1'),
      scale(['C', 'B'], ['A', 'O'], '1'),
      convex,
      par(['O', 'A'], ['C', 'B']),
      par(['A', 'C'], ['B', 'O']),
    ],
  },
  {
    rule: S.sectionEqualLength,
    binding: { kind: 'section.equal-length', first: ['O', 'A'], second: ['B', 'C'] },
    premises: [equal(['O', 'A'], ['B', 'C'])],
    alternatives: [length(['O', 'A'], '36'), length(['B', 'C'], '36')],
  },
  {
    rule: S.sectionDiagonalMidpoints,
    binding: { kind: 'section.diagonal-midpoints', cycle, point: 'M' },
    premises: [shape('parallelogram'), div('M', 'O', 'C', '1/2')],
    alternatives: [
      shape('rectangle'),
      shape('rhombus'),
      { kind: 'square', cycle },
      div('M', 'A', 'B', '1/2'),
      on('M', ['O', 'C']),
      on('M', ['A', 'B']),
    ],
  },
  {
    rule: projectionDivision,
    binding: { kind: 'projection.division', point: 'P', a: 'AP', b: 'BP', foot: 'X', firstFoot: 'O', secondFoot: 'A', plane: 'base' },
    premises: [
      div('P', 'AP', 'BP', '1/3'),
      { kind: 'foot-plane', point: 'AP', foot: 'O', plane: 'base' },
      { kind: 'foot-plane', point: 'BP', foot: 'A', plane: 'base' },
      { kind: 'foot-plane', point: 'P', foot: 'X', plane: 'base' },
    ],
  },
];
const entries = (claims: readonly Claim[]) => [
  ...new Map(claims.map((claim) => [factKey(claim), { key: factKey(claim), claim }])).values(),
];
const proposalKey = (proposal: RuleProposal) => stableKey(proposal.premises);
function bound(f: Fixture, claims: readonly Claim[], snapshot = base, spend: RuleView['spend'] = () => true) {
  return [...f.rule.boundDiscovery!.propose({ snapshot, facts: entries(claims), spend }, f.binding)];
}
function inputs(proposal: RuleProposal, claims: readonly Claim[]) {
  const actual = new Map(entries(claims).map((entry) => [entry.key, entry.claim]));
  return proposal.premises.map((key) => actual.get(key)!);
}
function* subsets<T>(items: readonly T[]): Iterable<readonly T[]> {
  for (let mask = 0; mask < 2 ** items.length; mask++) yield items.filter((_, at) => (mask & (1 << at)) !== 0);
}
/** Test-only source authority; production source eligibility is exercised separately below. */
function replayList(f: Fixture, premises: readonly Claim[], authority = true, removeParent = false) {
  const snapshot = freezeSnapshot({
    ...base,
    sources: Object.fromEntries(
      premises.map((claim, i) => [String(i), { claim, origin: { kind: 'template' as const, clause: 'isolated-bound-discovery-fixture' } }]),
    ),
  });
  const source: RuleSpec = {
    id: 'source.admit',
    revision: 1,
    cost: 0,
    family: 'definition',
    chapter: 'foundations',
    print: 'inline',
    *propose() {},
    check(s, b, p) {
      const claim = b.kind === 'source.admit' ? s.sources[b.source]?.claim : undefined;
      return claim && !p.length && holds(s, claim) ? { outputs: [claim], introduces: [] } : null;
    },
  };
  const sources = premises.map((claim, i) => application(snapshot, { kind: 'source.admit', source: String(i) }, [], [claim]));
  const checked = f.rule.check(snapshot, f.binding, premises)!;
  const root = application(
    snapshot,
    f.binding,
    sources.map((app) => ref(app)),
    checked.outputs,
    checked.introduces,
  );
  const submitted = candidate([...sources, root]);
  if (removeParent) delete (submitted.store as Record<string, unknown>)[sources[0].id];
  return replay(
    snapshot,
    submitted.candidate,
    submitted.store,
    [source, f.rule],
    {},
    { validate: () => authority },
    { context: { method: 'synthetic', chapter: f.rule.chapter, allowBeyondSyllabus: false } },
  );
}

describe('certified finite-demand signed ratio and shape discovery', () => {
  it.each(fixtures.map((f) => [f.rule.id, f] as const))(
    '%s preserves every old accepted literal list in every small local slice',
    (_id, f) => {
      expect(f.rule.boundDiscovery?.version).toBe(1);
      const universe = entries([...f.premises, ...(f.alternatives ?? []), length(['O', 'B'], '36')]).map((entry) => entry.claim);
      universe.forEach((claim) => expect(holds(base, claim), factKey(claim)).toBe(true));
      const replayed = new Set<string>();
      let oldAccepted = 0;
      // Every possible old full union, in both witness orders; each accepted list is also probed in every containing local slice.
      for (const selected of subsets(universe)) {
        const local = bound(f, selected);
        const actual = new Set(local.map(proposalKey));
        for (const proposal of local) {
          const p = inputs(proposal, selected);
          expect(f.rule.check(base, f.binding, p), proposalKey(proposal)).not.toBeNull();
          if (!replayed.has(proposalKey(proposal))) {
            expect(replayList(f, p).ok, proposalKey(proposal)).toBe(true);
            replayed.add(proposalKey(proposal));
          }
        }
        for (const order of [selected, [...selected].reverse()]) {
          const old = [...f.rule.propose({ snapshot: base, facts: entries(order), spend: () => true })].filter(
            (p) => stableKey(p.binding) === stableKey(f.binding) && f.rule.check(base, p.binding, inputs(p, order)),
          );
          for (const proposal of old) {
            oldAccepted++;
            expect(actual.has(proposalKey(proposal)), proposalKey(proposal)).toBe(true);
            // Restrict the old union to exactly its selected witnesses, then add every subset of the unused local facts.
            const premiseKeys = new Set(proposal.premises);
            const remaining = selected.filter((claim) => !premiseKeys.has(factKey(claim)));
            for (const extras of subsets(remaining)) {
              const restricted = bound(f, [...inputs(proposal, order), ...extras]);
              expect(restricted.some((p) => proposalKey(p) === proposalKey(proposal))).toBe(true);
            }
          }
        }
      }
      expect(oldAccepted).toBeGreaterThan(0);
      expect(replayed.size).toBeGreaterThan(0);
    },
  );

  it.each(fixtures.map((f) => [f.rule.id, f] as const))(
    '%s requires every critical actual premise and still checks false evidence independently',
    (_id, f) => {
      expect(bound(f, f.premises)).not.toHaveLength(0);
      for (let at = 0; at < f.premises.length; at++) {
        const missing = f.premises.filter((_, i) => i !== at);
        expect(bound(f, missing), `missing ${at}`).toEqual([]);
        expect(f.rule.check(base, f.binding, missing)).toBeNull();
      }
      const falseSnapshot = freezeSnapshot({
        ...base,
        points: { ...base.points, X: fixed(9, 7, 5), M: fixed(4, 4, 3), O: fixed(8, 3, 2) },
      });
      expect(f.rule.check(falseSnapshot, f.binding, f.premises)).toBeNull();
      expect(bound({ ...f, binding: { kind: 'source.admit', source: 'figure' } }, f.premises)).toEqual([]);
    },
  );

  it.each(fixtures.map((f) => [f.rule.id, f] as const))(
    '%s stops exactly at every paid boundary without touching another fact',
    (_id, f) => {
      const claims = [...f.premises, ...(f.alternatives ?? [])];
      let completeWork = 0;
      const complete = bound(f, claims, base, () => {
        completeWork++;
        return true;
      });
      expect(complete.length).toBeGreaterThan(0);
      for (let cap = 0; cap < completeWork; cap++) {
        let calls = 0,
          interrupted = false;
        const facts = entries(claims).map((entry) => ({
          key: entry.key,
          get claim() {
            if (interrupted) throw Error('Fact access after exhausted spend');
            return entry.claim;
          },
        }));
        const partial = [
          ...f.rule.boundDiscovery!.propose(
            {
              snapshot: base,
              facts,
              spend: () => {
                calls++;
                if (calls > cap) interrupted = true;
                return !interrupted;
              },
            },
            f.binding,
          ),
        ];
        expect(calls).toBe(cap + 1);
        expect(partial).toEqual(complete.slice(0, partial.length));
      }
    },
  );

  it('retains explicit fallback for nested shape classification selectors', () => {
    expect(S.sectionShape.boundDiscovery).toBeUndefined();
    expect(S.sectionKindGoal.boundDiscovery).toBeUndefined();
  });

  it('keeps independent source authority and premise ancestry mandatory', () => {
    const f = fixtures[0];
    expect(replayList(f, f.premises, false).ok).toBe(false);
    expect(replayList(f, f.premises, true, true).ok).toBe(false);
  });
});

describe('ratio selector exclusions and alternative witnesses', () => {
  it('unmasks a valid local division after an incompatible earlier share', () => {
    const f = fixtures[2];
    const incorrect = div('X', 'O', 'A', '2/3');
    const full = [incorrect, ...f.premises];
    const old = [...f.rule.propose({ snapshot: base, facts: entries(full), spend: () => true })].filter(
      (p) => stableKey(p.binding) === stableKey(f.binding),
    );
    expect(old).toEqual([]);
    const local = bound(f, f.premises);
    expect(local).toHaveLength(1);
    expect(f.rule.check(base, f.binding, inputs(local[0], full))).not.toBeNull();
    // The false share is never substituted for the compatible pair, even in the larger slice.
    expect(bound(f, full)).toEqual(local);
  });

  it('enumerates the complete scale witness product and positive metric alternatives', () => {
    const compose = fixtures[7];
    const all = [...compose.premises, ...compose.alternatives!];
    expect(bound(compose, all)).toHaveLength(4);
    const metric = fixtures[10];
    const badLength = length(['O', 'A'], '0');
    const anotherLength = length(['O', 'A'], '49');
    const selected = bound(metric, [...metric.premises, ...metric.alternatives!, badLength, anotherLength]);
    expect(selected).toHaveLength(6);
    for (const p of selected) {
      expect(p.premises).not.toContain(factKey(badLength));
      const actual = inputs(p, [...metric.premises, ...metric.alternatives!, anotherLength]);
      expect(metric.rule.check(base, metric.binding, actual) !== null).toBe(!p.premises.includes(factKey(anotherLength)));
    }
  });

  it('enumerates every triangle direction kind while retaining shared known-side ordering', () => {
    const f = fixtures[0];
    const pairs = [
      [
        ['O', 'X'],
        ['O', 'A'],
      ],
      [
        ['O', 'Y'],
        ['O', 'B'],
      ],
      [
        ['X', 'Y'],
        ['A', 'B'],
      ],
    ] as const;
    const choices = pairs.map(([a, b]) => [par(a, b), scale(a, b, '1/3')]);
    const actual = [nc(['O', 'A', 'B']), ...choices.flat(), scale(['O', 'A'], ['O', 'X'], '3')];
    const proposals = bound(f, actual);
    expect(proposals.length).toBeGreaterThan(8);
    for (const p of proposals) expect(f.rule.check(base, f.binding, inputs(p, actual))).not.toBeNull();
    for (const a of choices[0])
      for (const b of choices[1])
        for (const c of choices[2]) {
          const witnesses = entries([nc(['O', 'A', 'B']), a, b, c, choices[0][1]]).map((entry) => entry.claim);
          const expected = witnesses.map(factKey);
          expect(proposals.some((p) => stableKey(p.premises) === stableKey(expected))).toBe(true);
        }
  });

  it.each(['-2', '0', '1/3', '1', '3/2'])('retains reversed division shares and endpoint cases at %s', (share) => {
    // Use exact fixed positions for every share; orientation changes the stored premise, never its meaning.
    const positions: Record<string, readonly [number, number]> = {
      '-2': [-12, -12],
      '0': [0, 0],
      '1/3': [2, 2],
      '1': [6, 6],
      '3/2': [9, 9],
    };
    const [x, y] = positions[share];
    const snapshot = freezeSnapshot({ ...base, points: { ...base.points, X: fixed(x, 0, 0), Y: fixed(0, y, 0) } });
    const backward: Record<string, string> = { '-2': '3', '0': '1', '1/3': '2/3', '1': '0', '3/2': '-1/2' };
    for (const f of [fixtures[1], fixtures[2], fixtures[5]]) {
      const premises = f.premises.map((claim): Claim =>
        claim.kind === 'division' ? div(claim.point, claim.b, claim.a, backward[share]) : claim,
      );
      const proposals = bound(f, premises, snapshot);
      if (share === '0' && f.rule !== R.sectionDivisionScale) expect(proposals).toEqual([]);
      else {
        expect(proposals).toHaveLength(1);
        expect(f.rule.check(snapshot, f.binding, inputs(proposals[0], premises))).not.toBeNull();
      }
    }
  });

  it('retains nonparallel, midpoint-owner, carrier and affine-equation exclusions', () => {
    const nonparallel = fixtures[3];
    expect(bound(nonparallel, [nc(['O', 'A', 'B']), div('X', 'O', 'A', '1/3'), div('Z', 'O', 'B', '1/3')])).toEqual([]);
    expect(bound(nonparallel, [nc(['O', 'A', 'B']), div('X', 'O', 'A', '1/3'), div('Z', 'O', 'B', '0')])).toEqual([]);
    const transfer = fixtures[9];
    expect(bound(transfer, [transfer.premises[0], div('X', 'O', 'A', '1/2'), div('J', 'B', 'C', '1/2')])).toEqual([]);
    const collapsed = freezeSnapshot({ ...base, points: { ...base.points, B: base.points.O } });
    expect(bound(transfer, transfer.premises, collapsed)).toEqual([]);
    const sameLineCompose: Fixture = {
      ...fixtures[7],
      binding: { kind: 'section.scale-compose', first: ['O', 'A'], via: ['B', 'C'], second: ['A', 'O'] },
    };
    expect(bound(sameLineCompose, [equal(['O', 'A'], ['B', 'C'])])).toEqual([]);
    const repeatedEquation: Fixture = {
      ...fixtures[8],
      binding: {
        kind: 'section.division-solve',
        equations: [
          { point: 'X', a: 'O', b: 'A' },
          { point: 'X', a: 'A', b: 'O' },
        ],
        target: { point: 'A', a: 'O', b: 'X' },
      },
    };
    expect(bound(repeatedEquation, [div('X', 'O', 'A', '1/3')])).toEqual([]);
    const alreadyKnown: Fixture = {
      ...fixtures[8],
      binding: { kind: 'section.division-solve', equations: [{ point: 'X', a: 'O', b: 'A' }], target: { point: 'X', a: 'A', b: 'O' } },
    };
    expect(bound(alreadyKnown, [div('X', 'O', 'A', '1/3')])).toEqual([]);
    const oneEquation: Fixture = {
      ...fixtures[8],
      binding: { kind: 'section.division-solve', equations: [{ point: 'X', a: 'O', b: 'A' }], target: { point: 'A', a: 'O', b: 'X' } },
    };
    expect(bound(oneEquation, [div('X', 'A', 'O', '2/3')])).toHaveLength(1);
  });

  it('blocks degenerate quadrilaterals and an endpoint masquerading as the diagonal intersection', () => {
    const para = fixtures[11];
    const collapsed = freezeSnapshot({ ...base, points: { ...base.points, B: base.points.A } });
    expect(bound(para, para.premises, collapsed)).toEqual([]);
    expect(bound({ ...para, binding: { kind: 'section.parallelogram', cycle: ['O', 'A', 'O', 'B'] } }, para.premises)).toEqual([]);
    const diagonals = fixtures[13];
    expect(
      bound({ ...diagonals, binding: { kind: 'section.diagonal-midpoints', cycle, point: 'O' } }, [
        shape('parallelogram'),
        on('O', ['O', 'C']),
        on('O', ['A', 'B']),
      ]),
    ).toEqual([]);
    expect(bound(fixtures[12], [length(['O', 'A'], '-1'), length(['B', 'C'], '-1')])).toEqual([]);
  });

  it('retains projection identity membership, noncollapsed carrier, plane and endpoint deduplication', () => {
    const f = fixtures[14];
    const identity: Fixture = {
      ...f,
      binding: { kind: 'projection.division', point: 'X', a: 'O', b: 'A', foot: 'X', firstFoot: 'O', secondFoot: 'A', plane: 'base' },
      premises: [
        div('X', 'O', 'A', '1/3'),
        { kind: 'in-plane', point: 'O', plane: 'base' },
        { kind: 'in-plane', point: 'A', plane: 'base' },
        { kind: 'in-plane', point: 'X', plane: 'base' },
      ],
    };
    const selected = bound(identity, identity.premises);
    expect(selected).toHaveLength(1);
    expect(identity.rule.check(base, identity.binding, inputs(selected[0], identity.premises))).not.toBeNull();
    expect(
      bound(
        identity,
        identity.premises.map((claim): Claim =>
          claim.kind === 'in-plane' ? { kind: 'foot-plane', point: claim.point, foot: claim.point, plane: claim.plane } : claim,
        ),
      ),
    ).toEqual([]);
    const endpoint: Fixture = {
      ...f,
      binding: { kind: 'projection.division', point: 'AP', a: 'AP', b: 'BP', foot: 'O', firstFoot: 'O', secondFoot: 'A', plane: 'base' },
      premises: [div('AP', 'AP', 'BP', '0'), f.premises[1], f.premises[2]],
    };
    const endpointProposals = bound(endpoint, endpoint.premises);
    expect(endpointProposals).toHaveLength(1);
    expect(endpointProposals[0].premises).toHaveLength(3);
    expect(endpoint.rule.check(base, endpoint.binding, inputs(endpointProposals[0], endpoint.premises))).not.toBeNull();
    const collapsed = freezeSnapshot({ ...base, points: { ...base.points, A: base.points.O } });
    expect(bound(f, f.premises, collapsed)).toEqual([]);
    expect(
      bound({ ...f, binding: { ...(f.binding as Extract<RuleBinding, { kind: 'projection.division' }>), plane: 'invalid' } }, f.premises),
    ).toEqual([]);
  });
});
