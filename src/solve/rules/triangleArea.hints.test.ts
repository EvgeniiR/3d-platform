import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { v3int } from '../../math/vec3';
import { compare, factKey, freezeSnapshot, stableKey } from '../claim/identity';
import type { Claim, ProofSnapshot, RuleBinding, RuleSpec, RuleView, Triple } from '../claim/types';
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
  const bindings: Extract<RuleBinding, { kind: 'area.right-triangle' }>[] = [first, second].map((triangle) => ({
    kind: 'area.right-triangle',
    triangle,
    rightVertex: triangle[0],
  }));
  return { snapshot, groups, bindings, facts: groups.flat() };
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

describe('original triangle area selectors', () => {
  it('discovers a proved polygon fan without retained planes or requested triangle bindings', () => {
    const f = fixture();
    const claims: Claim[] = [...f.facts, { kind: 'convex-polygon', cycle: first }];
    const proposals = propose(areaRightTriangle, f.snapshot, claims).proposals;
    expect(proposals).toHaveLength(1);
    expect(proposals[0].binding).toEqual(f.bindings[0]);
    const view: RuleView = { snapshot: f.snapshot, facts: claims.map((claim) => ({ key: factKey(claim), claim })), spend: () => true };
    expect([...areaRightTriangle.boundDiscovery!.propose(view, f.bindings[0])]).toEqual(proposals);
    const missing = claims.filter((claim) => factKey(claim) !== factKey(f.groups[0][1]));
    expect(propose(areaRightTriangle, f.snapshot, missing).proposals).toEqual([]);
  });

  it('selects PBQ and DU0V0 from explicit original bindings without planes or missing premises', () => {
    const f = fixture();
    expect(f.snapshot.planes).toEqual({});
    expect(propose(areaRightTriangle, f.snapshot, f.facts).proposals).toEqual([]);
    const ordered = [...f.bindings].sort((a, b) => compare(stableKey(a), stableKey(b)));
    const select = (claims: readonly Claim[]) =>
      ordered.flatMap((binding) => [
        ...areaRightTriangle.boundDiscovery!.propose(
          {
            snapshot: f.snapshot,
            facts: claims.map((claim) => ({ key: factKey(claim), claim })),
            requestedTriangles: [first, second],
            spend: () => true,
          },
          binding,
        ),
      ]);
    const found = select(f.facts);
    expect(found.map((proposal) => proposal.binding)).toEqual(ordered);
    expect(areaRightTriangle.boundDiscovery!.version).toBe(1);
    for (const { binding } of found) {
      const i = f.bindings.findIndex((entry) => stableKey(entry) === stableKey(binding)),
        premises = f.groups[i];
      expect(areaRightTriangle.check(f.snapshot, binding, premises)?.outputs).toEqual([
        { kind: 'triangle-area-sq', triangle: i ? second : first, value: q(i ? '900' : '36') },
      ]);
      for (let missing = 0; missing < premises.length; missing++) {
        expect(
          areaRightTriangle.check(
            f.snapshot,
            binding,
            premises.filter((_, index) => index !== missing),
          ),
        ).toBeNull();
        const claims = f.facts.filter((claim) => factKey(claim) !== factKey(premises[missing]));
        expect(select(claims).map((proposal) => proposal.binding)).toEqual([f.bindings[1 - i]]);
      }
    }
  });

  it('keeps retained plane order and exact no-hint charges, then deduplicates identical ordered hints', () => {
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
    expect(baseline.proposals.map((proposal) => proposal.binding)).toEqual(f.bindings);
    expect(baseline.spent).toBe(10 + f.facts.length); // Plane enumeration and the paid polygon-fact scan.
    expect(propose(areaRightTriangle, snapshot, f.facts, [])).toEqual(baseline);
    const duplicate = propose(areaRightTriangle, snapshot, f.facts, [first, first, second]);
    expect(duplicate.proposals).toEqual(baseline.proposals);
    expect(duplicate.spent).toBe(23 + f.facts.length); // Two retained-order keys and three charged duplicate hint lookups.
    const onePlane = freezeSnapshot({ ...f.snapshot, planes: { original: { triple: first } } });
    expect(propose(areaRightTriangle, onePlane, f.facts, [second]).proposals.map((proposal) => proposal.binding)).toEqual(f.bindings);
  });

  it('retains explicitly ordered bound alternatives even when a plane names the same geometric triangle', () => {
    const f = fixture(),
      reverse: Triple = ['Q', 'B', 'P'];
    const snapshot = freezeSnapshot({ ...f.snapshot, planes: { retained: { triple: first } } });
    const reversed: RuleBinding = { kind: 'area.right-triangle', triangle: reverse, rightVertex: 'P' };
    const found = [f.bindings[0], reversed].flatMap((binding) => [
      ...areaRightTriangle.boundDiscovery!.propose(
        {
          snapshot,
          facts: f.facts.map((claim) => ({ key: factKey(claim), claim })),
          requestedTriangles: [first, reverse, reverse],
          spend: () => true,
        },
        binding,
      ),
    ]);
    expect(found.map((proposal) => proposal.binding)).toEqual([f.bindings[0], reversed]);
    expect(found[0].premises).toEqual(f.groups[0].map(factKey));
    expect(found[1].premises).toEqual([f.groups[0][0], f.groups[0][2], f.groups[0][1]].map(factKey));
    for (const proposal of found) {
      const premises = proposal.premises.map((key) => f.facts.find((claim) => factKey(claim) === key)!);
      expect(areaRightTriangle.check(snapshot, proposal.binding, premises)).not.toBeNull();
    }
  });

  it('keeps each explicit triangle goal with its original theorem and rejects cross-rule bindings', () => {
    const f = fixture();
    const bindings: RuleBinding[] = [
      f.bindings[0],
      { kind: 'area.base-altitude', triangle: second, vertex: 'D', foot: 'U0' },
      { kind: 'area.equilateral', triangle: first },
      { kind: 'area.heron', triangle: second },
      { kind: 'area.edge-scale', fixed: 'P', a: 'B', b: 'Q', point: 'D' },
    ];
    const rules = [areaRightTriangle, areaBaseAltitude, areaEquilateral, areaHeron, areaEdgeScale];
    for (let at = 0; at < 4; at++) {
      expect(rules[at].theorem!.outputs!(bindings[at])).toEqual([{ kind: 'triangle-area-sq', triangle: at % 2 ? second : first }]);
      for (let other = 0; other < rules.length; other++)
        if (other !== at) {
          expect(rules[at].theorem!.outputs!(bindings[other])).toBeUndefined();
          expect(rules[at].check(f.snapshot, bindings[other], f.facts)).toBeNull();
        }
    }
    expect(bindings[4].kind).toBe('area.edge-scale');
    expect(areaEdgeScale.check(f.snapshot, bindings[4], f.facts)).toBeNull();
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
    let boundSpent = 0;
    expect([
      ...areaRightTriangle.boundDiscovery!.propose(
        {
          snapshot: f.snapshot,
          facts: f.facts.map((claim) => ({ key: factKey(claim), claim })),
          requestedTriangles: [first],
          spend: () => ++boundSpent <= 0,
        },
        f.bindings[0],
      ),
    ]).toEqual([]);
    expect(boundSpent).toBe(1);
    expect(propose(areaRightTriangle, f.snapshot, f.facts, [['P', 'P', 'B']]).proposals).toEqual([]);
  });
});
