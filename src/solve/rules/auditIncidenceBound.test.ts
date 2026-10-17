import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact as q } from '../../math/parse';
import { application, candidate, fixed, graphRule, ref } from '../claim/core.testSupport';
import { auxiliaryId, factKey, freezeSnapshot, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim, PointRecord, ProofSnapshot, RuleBinding, RuleProposal, RuleSpec, RuleView } from '../claim/types';
import { createFigureSnapshot } from './figureSources';
import { incidenceConvexTriangle, incidenceNoncollinearPlane } from './incidenceSeparation';
import * as section from './sectionIncidence';

const member = (point: string, plane = 'base'): Claim => ({ kind: 'in-plane', point, plane });
const contained = (first: string, second: string, plane = 'base'): Claim => ({ kind: 'line-in-plane', line: [first, second], plane });
const din = (first: string, second: string, plane = 'base'): Claim => ({ kind: 'direction-in-plane', line: [first, second], plane });
const par = (first: readonly [string, string], second: readonly [string, string]): Claim => ({
  kind: 'parallel-directions',
  first,
  second,
});
const np = (first: readonly [string, string], second: readonly [string, string]): Claim => ({
  kind: 'not-parallel-directions',
  first,
  second,
});
const nc = (triangle: readonly [string, string, string]): Claim => ({ kind: 'noncollinear', triangle });
const baseCycle = ['A', 'B', 'C', 'D'] as const;
const abc = ['A', 'B', 'C'] as const;
const lineDef = { kind: 'line-intersection', first: ['A', 'C'], second: ['B', 'D'] } as const;
const midpointDef = { kind: 'midpoint', a: 'A', b: 'B' } as const;
const midpoint = auxiliaryId(midpointDef);
const parallelDef = { kind: 'parallel-intersection', through: midpoint, direction: ['A', 'D'], carrier: ['C', 'D'] } as const;
const linePoint = auxiliaryId(lineDef);
const parallelPoint = auxiliaryId(parallelDef);

function cube(extra: Record<string, PointRecord> = {}): ProofSnapshot {
  const snapshot = createFigureSnapshot(
    templateScene('cube', { a: '2' }),
    [],
    { base: { triple: abc }, top: { triple: ['A1', 'B1', 'C1'] } },
    extra,
  );
  expect(snapshot).not.toBeNull();
  return snapshot!;
}
const snapshot = cube({
  [midpoint]: { origin: 'auxiliary', definition: midpointDef },
  [linePoint]: { origin: 'auxiliary', definition: lineDef },
  [parallelPoint]: { origin: 'auxiliary', definition: parallelDef },
});

interface Case {
  rule: RuleSpec;
  binding: RuleBinding;
  facts: Claim[];
  /** A legacy binding that can be independently replayed from given-point premises. */
  replay?: boolean;
}
const cases: Case[] = [
  { rule: section.sectionPlaneDefinition, binding: { kind: 'section.plane-definition', plane: 'base' }, facts: [], replay: true },
  {
    rule: section.sectionNoncollinear,
    binding: { kind: 'section.noncollinear', cycle: baseCycle, triangle: abc },
    facts: [{ kind: 'convex-polygon', cycle: baseCycle }],
    replay: true,
  },
  {
    rule: section.sectionNoncollinearArea,
    binding: { kind: 'section.noncollinear-area', triangle: abc },
    facts: [{ kind: 'triangle-area-sq', triangle: abc, value: q('4') }],
    replay: true,
  },
  {
    rule: section.sectionNoncollinearTransfer,
    binding: { kind: 'section.noncollinear-transfer', triangle: ['A1', 'B1', 'C1'], reference: abc },
    facts: [nc(abc), par(['A1', 'B1'], ['A', 'B']), par(['A1', 'C1'], ['A', 'C'])],
    replay: true,
  },
  {
    rule: section.sectionNonparallel,
    binding: { kind: 'section.nonparallel', first: ['A', 'B'], second: ['A', 'C'], triangle: abc },
    facts: [nc(abc)],
    replay: true,
  },
  {
    rule: section.sectionDirectionContained,
    binding: { kind: 'section.direction-contained', line: ['A', 'B'], plane: 'base' },
    facts: [contained('A', 'B')],
    replay: true,
  },
  {
    rule: section.sectionDirectionTransfer,
    binding: { kind: 'section.direction-transfer', line: ['A1', 'B1'], reference: ['A', 'B'], plane: 'base' },
    facts: [par(['A1', 'B1'], ['A', 'B']), din('A', 'B')],
    replay: true,
  },
  {
    rule: section.sectionPlaneDirectionTransfer,
    binding: { kind: 'section.plane-direction-transfer', line: ['A', 'B'], first: 'base', second: 'top' },
    facts: [{ kind: 'parallel-plane-directions', first: 'base', second: 'top' }, din('A', 'B')],
    replay: true,
  },
  {
    rule: section.sectionNonparallelTransfer,
    binding: {
      kind: 'section.nonparallel-transfer',
      first: ['A1', 'B1'],
      second: ['B1', 'C1'],
      referenceFirst: ['A', 'B'],
      referenceSecond: ['B', 'C'],
    },
    facts: [np(['A', 'B'], ['B', 'C']), par(['A1', 'B1'], ['A', 'B']), par(['B1', 'C1'], ['B', 'C'])],
    replay: true,
  },
  {
    rule: section.constructionLineIntersection,
    binding: { kind: 'construction.line-intersection', point: linePoint, first: lineDef.first, second: lineDef.second, plane: 'base' },
    facts: [contained('A', 'C'), contained('B', 'D'), np(lineDef.first, lineDef.second)],
  },
  {
    rule: section.constructionParallelIntersection,
    binding: {
      kind: 'construction.parallel-intersection',
      point: parallelPoint,
      through: midpoint,
      direction: parallelDef.direction,
      carrier: parallelDef.carrier,
      plane: 'base',
    },
    facts: [member(midpoint), din('A', 'D'), contained('C', 'D'), np(parallelDef.carrier, parallelDef.direction)],
  },
  {
    rule: section.sectionParallelMembership,
    binding: { kind: 'section.parallel-membership', point: 'D', through: 'A', direction: ['B', 'C'], plane: 'base' },
    facts: [member('A'), par(['A', 'D'], ['B', 'C']), din('B', 'C')],
    replay: true,
  },
  {
    rule: incidenceNoncollinearPlane,
    binding: { kind: 'incidence.noncollinear-plane', triangle: ['A', 'B', 'A1'], plane: 'base' },
    facts: [member('A'), member('B'), { kind: 'not-in-plane', point: 'A1', plane: 'base' }],
    replay: true,
  },
  { rule: incidenceConvexTriangle, binding: { kind: 'incidence.convex-triangle', triangle: abc }, facts: [nc(abc)], replay: true },
];

function collect(
  rule: RuleSpec,
  snapshot: ProofSnapshot,
  facts: readonly Claim[],
  binding?: RuleBinding,
  limit = Infinity,
  hints: Pick<RuleView, 'requestedTriangles' | 'requestedBindings'> = {},
) {
  let calls = 0;
  const entries = [...facts].sort((a, b) => factKey(a).localeCompare(factKey(b))).map((claim) => ({ key: factKey(claim), claim }));
  const view: RuleView = { snapshot, facts: entries, ...hints, spend: () => ++calls <= limit };
  const proposals = [...(binding ? rule.boundDiscovery!.propose(view, binding) : rule.propose(view))];
  return { proposals, calls };
}
const sameBinding = (proposal: RuleProposal, binding: RuleBinding) => stableKey(proposal.binding) === stableKey(binding);
const signature = (proposal: RuleProposal) => stableKey([proposal.binding, proposal.premises]);

function replayGiven(caseFile: Case, claims: readonly Claim[]): void {
  const sources = Object.fromEntries(
    claims.map((claim, i) => [`w${i}`, { claim, origin: { kind: 'template' as const, clause: 'test witness' } }]),
  );
  const s = freezeSnapshot({ ...snapshot, sources });
  const seeds = claims.map((claim, i) => application(s, { kind: 'source.admit', source: `w${i}` }, [], [claim]));
  const checked = caseFile.rule.check(s, caseFile.binding, claims);
  expect(checked).not.toBeNull();
  const root = application(
    s,
    caseFile.binding,
    seeds.map((seed) => ref(seed)),
    checked!.outputs,
    checked!.introduces,
  );
  const graph = candidate([...seeds, root]);
  const sourceRule: RuleSpec = {
    ...graphRule({ kind: 'source.admit', source: 'w0' }, [], claims.slice(0, 1)),
    check(_snapshot, binding, premises) {
      const source = binding.kind === 'source.admit' ? s.sources[binding.source] : undefined;
      return source && premises.length === 0 ? { outputs: [source.claim], introduces: [] } : null;
    },
  };
  const registry = [sourceRule, caseFile.rule];
  expect(
    replay(
      s,
      graph.candidate,
      graph.store,
      registry,
      {},
      { validate: () => true },
      {
        context: { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false },
      },
    ).ok,
    caseFile.rule.id,
  ).toBe(true);
}

function expectChargePrefixes(
  rule: RuleSpec,
  s: ProofSnapshot,
  facts: readonly Claim[],
  binding: RuleBinding,
  hints: Pick<RuleView, 'requestedTriangles' | 'requestedBindings'> = {},
): void {
  const complete = collect(rule, s, facts, binding, Infinity, hints);
  for (let limit = 0; limit < complete.calls; limit++) {
    const partial = collect(rule, s, facts, binding, limit, hints);
    expect(partial.calls, `${rule.id}: charge ${limit}`).toBe(limit + 1);
    expect(partial.proposals, `${rule.id}: charge ${limit}`).toEqual(complete.proposals.slice(0, partial.proposals.length));
  }
  expect(collect(rule, s, facts, binding, complete.calls, hints).proposals).toEqual(complete.proposals);
}

function expectFullUnionInclusion(
  rule: RuleSpec,
  s: ProofSnapshot,
  relevant: readonly Claim[],
  binding: RuleBinding,
  unrelated: readonly Claim[] = [],
  replayCase?: Case,
): void {
  const union = [...relevant, ...unrelated];
  union.forEach((claim) => expect(holds(s, claim), `${rule.id}: ${factKey(claim)}`).toBe(true));
  const old = collect(rule, s, union).proposals.filter((proposal) => {
    if (!sameBinding(proposal, binding)) return false;
    const claims = proposal.premises.map((key) => union.find((claim) => factKey(claim) === key)!);
    return claims.every(Boolean) && rule.check(s, binding, claims) !== null;
  });
  expect(old.length, rule.id).toBeGreaterThan(0);
  const foreignKeys = new Set(unrelated.map(factKey));
  old.forEach((proposal) =>
    expect(
      proposal.premises.some((key) => foreignKeys.has(key)),
      rule.id,
    ).toBe(false),
  );
  for (let mask = 0; mask < 1 << relevant.length; mask++) {
    const local = relevant.filter((_, i) => Boolean(mask & (1 << i)));
    const bound = collect(rule, s, local, binding).proposals;
    const signatures = new Set(bound.map(signature));
    for (const proposal of old)
      if (proposal.premises.every((key) => local.some((claim) => factKey(claim) === key)))
        expect(signatures.has(signature(proposal)), `${rule.id}: local mask ${mask}`).toBe(true);
    for (const proposal of bound) {
      const claims = proposal.premises.map((key) => local.find((claim) => factKey(claim) === key)!);
      expect(claims.every(Boolean), rule.id).toBe(true);
      expect(rule.check(s, binding, claims), `${rule.id}: local mask ${mask}`).not.toBeNull();
      if (replayCase) replayGiven(replayCase, claims);
    }
  }
}

describe('bounded incidence discovery', () => {
  for (const caseFile of cases) {
    it(`${caseFile.rule.id} includes accepted ordered legacy lists in every local subset`, () => {
      const { rule, binding } = caseFile;
      expect(rule.boundDiscovery).toBeDefined();
      const facts = [...caseFile.facts].sort((a, b) => factKey(a).localeCompare(factKey(b)));
      facts.forEach((claim) => expect(holds(snapshot, claim), `${rule.id}: ${factKey(claim)}`).toBe(true));
      const old = [
        ...collect(rule, snapshot, facts).proposals,
        ...collect(rule, snapshot, facts, undefined, Infinity, { requestedBindings: [binding] }).proposals,
      ].filter(
        (proposal) =>
          sameBinding(proposal, binding) &&
          rule.check(
            snapshot,
            binding,
            proposal.premises.map((key) => facts.find((claim) => factKey(claim) === key)!),
          ) !== null,
      );
      expect(old.length, rule.id).toBeGreaterThan(0);
      for (let mask = 0; mask < 1 << facts.length; mask++) {
        const local = facts.filter((_, i) => Boolean(mask & (1 << i)));
        const bound = collect(rule, snapshot, local, binding).proposals;
        const signatures = new Set(bound.map(signature));
        for (const proposal of old)
          if (proposal.premises.every((key) => local.some((claim) => factKey(claim) === key)))
            expect(signatures.has(signature(proposal)), `${rule.id}: local mask ${mask}`).toBe(true);
        for (const proposal of bound) {
          const claims = proposal.premises.map((key) => local.find((claim) => factKey(claim) === key)!);
          expect(claims.every(Boolean), rule.id).toBe(true);
          expect(rule.check(snapshot, binding, claims), `${rule.id}: ${stableKey(proposal.premises)}`).not.toBeNull();
          if (caseFile.replay) replayGiven(caseFile, claims);
        }
      }
      for (const key of old[0].premises)
        expect(
          collect(
            rule,
            snapshot,
            facts.filter((claim) => factKey(claim) !== key),
            binding,
          ).proposals.some((proposal) => signature(proposal) === signature(old[0])),
        ).toBe(false);
    });

    it(`${caseFile.rule.id} stops at every charge boundary with a valid proposal prefix`, () => {
      expectChargePrefixes(caseFile.rule, snapshot, caseFile.facts, caseFile.binding);
    });
  }

  it('retains self-plane and both ordered outside-plane orientations', () => {
    const self: RuleBinding = { kind: 'section.plane-direction-transfer', line: ['A', 'B'], first: 'base', second: 'base' };
    const selfFacts: Claim[] = [{ kind: 'parallel-plane-directions', first: 'base', second: 'base' }, din('A', 'B')];
    expect(section.sectionPlaneDirectionTransfer.check(snapshot, self, selfFacts)).not.toBeNull();
    expect(collect(section.sectionPlaneDirectionTransfer, snapshot, selfFacts, self).proposals).toHaveLength(1);
    for (const triangle of [
      ['A', 'B', 'A1'],
      ['B', 'A', 'A1'],
    ] as const) {
      const binding: RuleBinding = { kind: 'incidence.noncollinear-plane', triangle, plane: 'base' };
      expect(
        collect(
          incidenceNoncollinearPlane,
          snapshot,
          [member('A'), member('B'), { kind: 'not-in-plane', point: 'A1', plane: 'base' }],
          binding,
        ).proposals,
      ).toHaveLength(1);
    }
    const unnamed = freezeSnapshot({ ...snapshot, planes: { ...snapshot.planes, '': { triple: abc } } });
    const emptyPlane: RuleBinding = { kind: 'section.plane-definition', plane: '' };
    expect(collect(section.sectionPlaneDefinition, unnamed, [], emptyPlane).proposals).toHaveLength(1);
    expect(section.sectionPlaneDefinition.check(unnamed, emptyPlane, [])).not.toBeNull();
  });

  it('selects positive area evidence across triangle orientations and exact area values', () => {
    for (const [scale, value] of [
      ['2', '4'],
      ['4', '64'],
    ]) {
      const s = createFigureSnapshot(templateScene('cube', { a: scale }), [], { base: { triple: abc } }, {})!;
      for (const triangle of [abc, ['C', 'B', 'A'] as const]) {
        const binding: RuleBinding = { kind: 'section.noncollinear-area', triangle };
        const claim: Claim = { kind: 'triangle-area-sq', triangle, value: q(value) };
        expect(holds(s, claim)).toBe(true);
        expect(collect(section.sectionNoncollinearArea, s, [claim], binding).proposals).toHaveLength(1);
        expect(section.sectionNoncollinearArea.check(s, binding, [claim])).not.toBeNull();
      }
    }
  });

  it('preserves every relation-witness pair and rejects zero scale', () => {
    const binding = cases.find((item) => item.rule === section.sectionNoncollinearTransfer)!.binding;
    const first: Claim[] = [
      par(['A1', 'B1'], ['A', 'B']),
      { kind: 'equal-directed-segments', first: ['B1', 'A1'], second: ['B', 'A'] },
      { kind: 'directed-scale', first: ['B', 'A'], second: ['B1', 'A1'], scale: q('1') },
    ];
    const second: Claim[] = [
      par(['A1', 'C1'], ['A', 'C']),
      { kind: 'equal-directed-segments', first: ['C1', 'A1'], second: ['C', 'A'] },
      { kind: 'directed-scale', first: ['A', 'C'], second: ['A1', 'C1'], scale: q('1') },
    ];
    const facts = [nc(abc), ...first, ...second];
    facts.forEach((claim) => expect(holds(snapshot, claim), factKey(claim)).toBe(true));
    const proposals = collect(section.sectionNoncollinearTransfer, snapshot, facts, binding).proposals;
    for (const a of first)
      for (const b of second) {
        const expected = [factKey(nc(abc)), factKey(a), factKey(b)];
        expect(proposals.some((proposal) => stableKey(proposal.premises) === stableKey(expected))).toBe(true);
      }
    for (const proposal of proposals)
      expect(
        section.sectionNoncollinearTransfer.check(
          snapshot,
          binding,
          proposal.premises.map((key) => facts.find((claim) => factKey(claim) === key)!),
        ),
      ).not.toBeNull();
    const unrelated: Claim[] = [nc(['A', 'B', 'D']), par(['A1', 'D1'], ['A', 'D'])];
    expectFullUnionInclusion(
      section.sectionNoncollinearTransfer,
      snapshot,
      facts,
      binding,
      unrelated,
      cases.find((item) => item.rule === section.sectionNoncollinearTransfer),
    );
    expectChargePrefixes(section.sectionNoncollinearTransfer, snapshot, facts, binding);
    const laterOnly = collect(section.sectionNoncollinearTransfer, snapshot, [nc(abc), first[0], second[0]], binding).proposals;
    const laterPremises = [factKey(nc(abc)), factKey(first[0]), factKey(second[0])];
    expect(laterOnly.map((proposal) => proposal.premises)).toContainEqual(laterPremises);
    expect(
      collect(section.sectionNoncollinearTransfer, snapshot, facts)
        .proposals.filter((proposal) => sameBinding(proposal, binding))
        .map((proposal) => proposal.premises),
    ).not.toContainEqual(laterPremises);
    const zero: Claim = { kind: 'directed-scale', first: ['A1', 'B1'], second: ['A', 'B'], scale: q('0') };
    expect(collect(section.sectionNoncollinearTransfer, snapshot, [nc(abc), zero, second[0]], binding).proposals).toEqual([]);
  });

  it('keeps requested-triangle hints, including an explicit empty request', () => {
    const caseFile = cases.find((item) => item.rule === incidenceNoncollinearPlane)!;
    expect(collect(caseFile.rule, snapshot, caseFile.facts, caseFile.binding, Infinity, { requestedTriangles: [] }).proposals).toEqual([]);
    expect(
      collect(caseFile.rule, snapshot, caseFile.facts, caseFile.binding, Infinity, { requestedTriangles: [['B', 'A', 'A1']] }).proposals,
    ).toHaveLength(1);
    expect(
      collect(caseFile.rule, snapshot, caseFile.facts, caseFile.binding, Infinity, { requestedTriangles: [['A', 'B', 'C']] }).proposals,
    ).toEqual([]);
    const hints = {
      requestedTriangles: [
        ['A', 'B', 'C'],
        ['A', 'C', 'A1'],
        ['A', 'B', 'A1'],
        ['B', 'C', 'A1'],
        ['B', 'A', 'A1'],
      ] as [string, string, string][],
    };
    expect(collect(caseFile.rule, snapshot, caseFile.facts, caseFile.binding, Infinity, hints).proposals).toHaveLength(1);
    expectChargePrefixes(caseFile.rule, snapshot, caseFile.facts, caseFile.binding, hints);
  });

  it('enumerates the product of actual division and foot witnesses for one dependent plane', () => {
    const footDef = { kind: 'foot-line', point: 'A1', line: ['A', 'B'] } as const;
    const foot = auxiliaryId(footDef);
    const s = cube({
      [midpoint]: { origin: 'auxiliary', definition: midpointDef },
      [foot]: { origin: 'auxiliary', definition: footDef },
    });
    const dependent = freezeSnapshot({
      ...s,
      points: { ...s.points, Y: fixed(4, 0, 0) },
      planes: { ...s.planes, dependent: { triple: [foot, midpoint, 'C'] } },
    });
    const binding: RuleBinding = { kind: 'section.plane-definition', plane: 'dependent' };
    const divisions: Claim[] = [
      { kind: 'division', point: midpoint, a: 'A', b: 'B', t: q('1/2') },
      { kind: 'division', point: midpoint, a: 'A', b: 'Y', t: q('1/4') },
    ];
    const feet: Claim[] = [
      { kind: 'foot-line', point: 'A1', line: ['A', 'B'], foot },
      { kind: 'foot-line', point: 'A1', line: ['A', 'D'], foot },
    ];
    const facts = [...divisions, ...feet];
    facts.forEach((claim) => expect(holds(dependent, claim), factKey(claim)).toBe(true));
    const proposals = collect(section.sectionPlaneDefinition, dependent, facts, binding).proposals;
    expect(new Set(proposals.map(signature)).size).toBe(4);
    for (const proposal of proposals)
      expect(
        section.sectionPlaneDefinition.check(
          dependent,
          binding,
          proposal.premises.map((key) => facts.find((claim) => factKey(claim) === key)!),
        ),
      ).not.toBeNull();
    for (let mask = 0; mask < 1 << facts.length; mask++) {
      const local = facts.filter((_, i) => Boolean(mask & (1 << i)));
      const selected = collect(section.sectionPlaneDefinition, dependent, local, binding).proposals;
      expect(selected.length).toBe(
        (local.some((claim) => claim.kind === 'division') ? local.filter((claim) => claim.kind === 'division').length : 0) *
          local.filter((claim) => claim.kind === 'foot-line').length,
      );
    }
    expectFullUnionInclusion(section.sectionPlaneDefinition, dependent, facts, binding);
    expectChargePrefixes(section.sectionPlaneDefinition, dependent, facts, binding);
    const laterOnly = collect(section.sectionPlaneDefinition, dependent, [divisions[1], feet[1]], binding).proposals;
    const laterPremises = [factKey(feet[1]), factKey(divisions[1])];
    expect(laterOnly.map((proposal) => proposal.premises)).toContainEqual(laterPremises);
    expect(
      collect(section.sectionPlaneDefinition, dependent, facts)
        .proposals.filter((proposal) => sameBinding(proposal, binding))
        .map((proposal) => proposal.premises),
    ).not.toContainEqual(laterPremises);
  });

  it('rejects degenerate and false-domain bindings before selection', () => {
    const cycle = cases.find((item) => item.rule === section.sectionNoncollinear)!;
    expect(collect(cycle.rule, snapshot, cycle.facts, { ...cycle.binding, triangle: ['A', 'A', 'B'] } as RuleBinding).proposals).toEqual(
      [],
    );
    const plane = cases.find((item) => item.rule === incidenceNoncollinearPlane)!;
    expect(collect(plane.rule, snapshot, plane.facts, { ...plane.binding, triangle: ['A', 'A', 'A1'] } as RuleBinding).proposals).toEqual(
      [],
    );
    expect(collect(plane.rule, snapshot, plane.facts, { ...plane.binding, plane: 'missing' } as RuleBinding).proposals).toEqual([]);
    const area = cases.find((item) => item.rule === section.sectionNoncollinearArea)!;
    expect(collect(area.rule, snapshot, [{ kind: 'triangle-area-sq', triangle: abc, value: q('0') }], area.binding).proposals).toEqual([]);
    const parallel = cases.find((item) => item.rule === section.sectionNonparallel)!;
    expect(collect(parallel.rule, snapshot, parallel.facts, { ...parallel.binding, first: ['A', 'A'] } as RuleBinding).proposals).toEqual(
      [],
    );
  });

  it('requires the original construction identity and realization', () => {
    for (const caseFile of cases.filter(
      (item) => item.rule === section.constructionLineIntersection || item.rule === section.constructionParallelIntersection,
    )) {
      const { rule, binding, facts } = caseFile;
      expect(collect(rule, snapshot, facts, binding).proposals).toHaveLength(1);
      expect(collect(rule, snapshot, facts, { ...binding, point: 'A' } as RuleBinding).proposals).toEqual([]);
      expect(collect(rule, snapshot, facts, { ...binding, plane: 'missing' } as RuleBinding).proposals).toEqual([]);
      const point = 'point' in binding ? binding.point : '';
      const changed = freezeSnapshot({
        ...snapshot,
        points: { ...snapshot.points, [point]: { ...snapshot.points[point], origin: 'given' as const } },
      });
      expect(collect(rule, changed, facts, binding).proposals).toEqual([]);
      const alteredDefinition = freezeSnapshot({
        ...snapshot,
        points: { ...snapshot.points, [point]: { ...snapshot.points[point], definition: midpointDef } },
      });
      expect(collect(rule, alteredDefinition, facts, binding).proposals).toEqual([]);
      const { D: _missing, ...withoutD } = snapshot.points;
      const unresolved = freezeSnapshot({ ...snapshot, points: withoutD });
      expect(collect(rule, unresolved, facts, binding).proposals).toEqual([]);
    }
  });
});
