import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { v3int } from '../../math/vec3';
import { compare, factKey, freezeSnapshot, stableKey } from '../claim/identity';
import type { Claim, ProofSnapshot, RuleBinding, RuleSpec, RuleView, Triple } from '../claim/types';
import { graphRule } from '../claim/core.testSupport';
import { focusRules } from '../planning/focus';
import type { RuleDemand } from '../planning/demandTypes';
import { areaBaseAltitude, areaEquilateral, areaHeron, areaRightTriangle, areaEdgeScale } from './triangleArea';

const first: Triple = ['P', 'B', 'Q'],
  second: Triple = ['D', 'U0', 'V0'];
function fixture() {
  const positions = { P: v3int(0, 0, 0), B: v3int(3, 0, 0), Q: v3int(0, 4, 0), D: v3int(0, 0, 1), U0: v3int(5, 0, 1), V0: v3int(0, 12, 1) };
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      Object.entries(positions).map(([id, position]) => [
        id,
        { origin: 'given' as const, definition: { kind: 'fixed' as const, position } },
      ]),
    ),
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const premises = (triangle: Triple, lengths: readonly [string, string]): Claim[] => [
    { kind: 'orthogonal-directions', first: [triangle[0], triangle[1]], second: [triangle[0], triangle[2]] },
    { kind: 'length-sq', segment: [triangle[0], triangle[1]], value: q(lengths[0]) },
    { kind: 'length-sq', segment: [triangle[0], triangle[2]], value: q(lengths[1]) },
  ];
  const groups = [premises(first, ['9', '16']), premises(second, ['25', '144'])];
  const demands: RuleDemand[] = [first, second].map((triangle, i) => ({
    binding: { kind: 'area.right-triangle', triangle, rightVertex: triangle[0] },
    facts: groups[i].map((claim) => (claim.kind === 'length-sq' ? { kind: claim.kind, segment: claim.segment } : claim)),
  }));
  return { snapshot, groups, demands, facts: groups.flat() };
}
function propose(rule: RuleSpec, snapshot: ProofSnapshot, claims: readonly Claim[], requestedTriangles?: readonly Triple[], limit = 10000) {
  let spent = 0;
  const view: RuleView = {
    snapshot,
    facts: claims.map((claim) => ({ key: factKey(claim), claim })),
    requestedTriangles,
    spend: () => ++spent <= limit,
  };
  return { proposals: [...rule.propose(view)], spent };
}

describe('finite triangle area proposal hints', () => {
  it('discovers a proved polygon fan without retained planes or requested triangle bindings', () => {
    const f = fixture();
    const claims: Claim[] = [...f.facts, { kind: 'convex-polygon', cycle: first }];
    const proposals = propose(areaRightTriangle, f.snapshot, claims).proposals;
    expect(proposals).toHaveLength(1);
    expect(proposals[0].binding).toEqual(f.demands[0].binding);
    const view: RuleView = { snapshot: f.snapshot, facts: claims.map((claim) => ({ key: factKey(claim), claim })), spend: () => true };
    expect([...areaRightTriangle.boundDiscovery!.propose(view, f.demands[0].binding)]).toEqual(proposals);
    const missing = claims.filter((claim) => factKey(claim) !== factKey(f.groups[0][1]));
    expect(propose(areaRightTriangle, f.snapshot, missing).proposals).toEqual([]);
  });

  it('discovers PBQ and DU0V0 from explicit demands without adding planes or supplying missing premises', () => {
    const f = fixture(),
      [focused] = focusRules(f.snapshot, f.demands, [areaRightTriangle]);
    expect(f.snapshot.planes).toEqual({});
    expect(propose(areaRightTriangle, f.snapshot, f.facts).proposals).toEqual([]);
    const found = propose(focused, f.snapshot, f.facts).proposals;
    // Focused bindings are enumerated in the canonical order of their keys, not in the order demanded.
    const ordered = f.demands.map((demand) => demand.binding).sort((a, b) => compare(stableKey(a), stableKey(b)));
    expect(found.map((proposal) => proposal.binding)).toEqual(ordered);
    for (const field of ['check', 'revision', 'cost', 'family', 'chapter', 'print'] as const)
      expect(focused[field]).toBe(areaRightTriangle[field]);
    for (const { binding } of found) {
      const i = f.demands.findIndex((demand) => stableKey(demand.binding) === stableKey(binding)),
        premises = f.groups[i];
      expect(focused.check(f.snapshot, binding, premises)?.outputs).toEqual([
        { kind: 'triangle-area-sq', triangle: i ? second : first, value: q(i ? '900' : '36') },
      ]);
      for (let missing = 0; missing < premises.length; missing++) {
        const remaining = premises.filter((_, index) => index !== missing);
        expect(focused.check(f.snapshot, binding, remaining)).toBeNull();
        const claims = f.facts.filter((claim) => factKey(claim) !== factKey(premises[missing]));
        expect(propose(focused, f.snapshot, claims).proposals.map((proposal) => proposal.binding)).toEqual([f.demands[1 - i].binding]);
      }
    }
  });

  it('keeps old plane order and exact no-hint charges, then deduplicates identical ordered hints', () => {
    const f = fixture();
    const snapshot = freezeSnapshot({
      ...f.snapshot,
      planes: {
        z: { triple: second },
        a: { triple: first },
        b: { triple: ['Q', 'B', 'P'] },
        relative: { definition: { form: 'parallel-plane', point: 'D', reference: first } },
      },
    });
    const baseline = propose(areaRightTriangle, snapshot, f.facts);
    expect(baseline.proposals.map((proposal) => proposal.binding)).toEqual(f.demands.map((demand) => demand.binding));
    expect(baseline.spent).toBe(10 + f.facts.length); // Plane enumeration and the paid polygon-fact scan.
    expect(propose(areaRightTriangle, snapshot, f.facts, [])).toEqual(baseline);
    const duplicate = propose(areaRightTriangle, snapshot, f.facts, [first, first, second]);
    expect(duplicate.proposals).toEqual(baseline.proposals);
    expect(duplicate.spent).toBe(23 + f.facts.length); // Two retained-order keys and three charged duplicate hint lookups.
    const onePlane = freezeSnapshot({ ...f.snapshot, planes: { original: { triple: first } } });
    expect(propose(areaRightTriangle, onePlane, f.facts, [second]).proposals.map((proposal) => proposal.binding)).toEqual(
      f.demands.map((demand) => demand.binding),
    );
  });

  it('retains explicitly ordered binding alternatives even when a plane already names the same geometric triangle', () => {
    const f = fixture(),
      reverse: Triple = ['Q', 'B', 'P'];
    const snapshot = freezeSnapshot({ ...f.snapshot, planes: { retained: { triple: first } } });
    const reversed: RuleDemand = { ...f.demands[0], binding: { kind: 'area.right-triangle', triangle: reverse, rightVertex: 'P' } };
    const [focused] = focusRules(snapshot, [f.demands[0], reversed, reversed], [areaRightTriangle]);
    const found = propose(focused, snapshot, f.facts).proposals;
    expect(found.map((proposal) => proposal.binding)).toEqual([f.demands[0].binding, reversed.binding]);
    for (const proposal of found) {
      const premises = proposal.premises.map((key) => f.facts.find((claim) => factKey(claim) === key)!);
      expect(focused.check(snapshot, proposal.binding, premises)).not.toBeNull();
    }
  });

  it('extracts hints only from the four explicit triangle bindings for their own focused rules', () => {
    const f = fixture();
    const demands: RuleDemand[] = [
      f.demands[0],
      { binding: { kind: 'area.base-altitude', triangle: second, vertex: 'D', foot: 'U0' }, facts: [] },
      { binding: { kind: 'area.equilateral', triangle: first }, facts: [] },
      { binding: { kind: 'area.heron', triangle: second }, facts: [] },
      { binding: { kind: 'area.edge-scale', fixed: 'P', a: 'B', b: 'Q', point: 'D' }, facts: [] },
      {
        binding: { kind: 'section.noncollinear-area', triangle: ['B', 'Q', 'U0'] },
        facts: [{ kind: 'triangle-area-sq', triangle: ['B', 'Q', 'U0'] }],
      },
    ];
    const seen = new Map<string, readonly Triple[] | undefined>();
    // A rule with a bound discovery is enumerated through it, so observe both entry points.
    const registry: RuleSpec[] = [areaRightTriangle, areaBaseAltitude, areaEquilateral, areaHeron, areaEdgeScale].map((rule) => ({
      ...rule,
      boundDiscovery: rule.boundDiscovery && {
        ...rule.boundDiscovery,
        *propose(view: RuleView, binding: RuleBinding) {
          seen.set(rule.id, view.requestedTriangles);
          yield* rule.boundDiscovery!.propose(view, binding);
        },
      },
      *propose(view: RuleView) {
        seen.set(rule.id, view.requestedTriangles);
        yield* rule.propose(view);
      },
    }));
    for (const rule of focusRules(f.snapshot, demands, [
      ...registry,
      graphRule({ kind: 'section.noncollinear-area', triangle: ['B', 'Q', 'U0'] }, [], []),
    ]))
      propose(rule, f.snapshot, f.facts, [['B', 'Q', 'U0']]);
    expect([...seen.values()]).toEqual([[first], [second], [first], [second], undefined]);
  });

  it('charges each hinted scan, normalization, lookup and emission and stops at the supplied budget', () => {
    const f = fixture();
    expect(propose(areaRightTriangle, f.snapshot, f.facts, [first, second]).spent).toBe(14 + f.facts.length);
    expect(propose(areaRightTriangle, f.snapshot, f.facts, [first, first, second]).spent).toBe(17 + f.facts.length);
    for (let limit = 0; limit <= 14 + f.facts.length; limit++) {
      const found = propose(areaRightTriangle, f.snapshot, f.facts, [first, second], limit);
      expect(found.spent).toBeLessThanOrEqual(limit + 1);
      if (limit < 5) expect(found.proposals).toEqual([]);
    }
    const [focused] = focusRules(f.snapshot, f.demands, [areaRightTriangle]);
    expect(propose(focused, f.snapshot, f.facts, undefined, 0)).toEqual({ proposals: [], spent: 1 });
    expect(propose(areaRightTriangle, f.snapshot, f.facts, [['P', 'P', 'B']]).proposals).toEqual([]);
  });
});
