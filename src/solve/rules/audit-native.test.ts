import { describe, expect, it } from 'vitest';
import { application, candidate, fixed, q, ref } from '../claim/core.testSupport';
import { auxiliaryId, factKey, freezeSnapshot, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { sectionDiagonalMidpoints } from './sectionShapes';
import { holds } from '../claim/truth';
import type { Claim, PointRecord, ProofSnapshot, RuleBinding, RuleProposal, RuleSpec, Square } from '../claim/types';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { definitionBox, definitionPrism } from './definitionBoxPrism';
import { definitionRegularBase, pyramidHeightDirection } from './definitionRegular';
import { sourceAdmit } from './pilotSources';
import { constructionMidpoint, pyramidStatedHeight, squareCentre, squareMidpointRadius } from './pilotSquarePyramid';
import {
  constructionFootLine,
  distanceAffineScale,
  distanceShareScale,
  distancePerpendicular,
  distanceZero,
  metricPythagoras,
  metricPythagorasLeg,
  metricRightTriangleAltitude,
} from './pilotMetric';
import { line, orthogonal } from './pilotIncidence';

const square: Square = ['A', 'B', 'C', 'D'];
const div = (point: string, a: string, b: string, t = '1/2'): Claim => ({ kind: 'division', point, a, b, t: q(t) });
const len = (a: string, b: string, value: string): Claim => ({ kind: 'length-sq', segment: line(a, b), value: q(value) });
const squareFact: Claim = { kind: 'square', cycle: square };
const centreFact: Claim = { kind: 'centre', point: 'O', square };
const inPlane = (point: string): Claim => ({ kind: 'in-plane', point, plane: 'base' });
const unrelated: Claim = { kind: 'on-line', point: 'M', line: ['A', 'B'] };
const midpointDefinition = { kind: 'midpoint', a: 'A', b: 'B' } as const;
const midpoint = auxiliaryId(midpointDefinition);
const footDefinition = { kind: 'foot-line', point: 'S', line: ['A', 'B'] } as const;
const foot = auxiliaryId(footDefinition);

function world(extra: Record<string, PointRecord> = {}): ProofSnapshot {
  return freezeSnapshot({
    points: {
      A: fixed(0, 0, 0),
      B: fixed(6, 0, 0),
      C: fixed(6, 6, 0),
      D: fixed(0, 6, 0),
      O: fixed(3, 3, 0),
      M: fixed(3, 0, 0),
      S: fixed(3, 3, 4),
      P: { origin: 'given', definition: { kind: 'division', a: 'O', b: 'S', t: q('1/2') } },
      [midpoint]: { origin: 'auxiliary', definition: midpointDefinition },
      [foot]: { origin: 'auxiliary', definition: footDefinition },
      ...extra,
    },
    planes: { base: { triple: ['A', 'B', 'C'] } },
    sources: {},
    reservedNames: [],
  });
}
function collect(rule: RuleSpec, binding: RuleBinding, snapshot: ProofSnapshot, facts: readonly Claim[], bound = true, cap = 100000) {
  let paid = 0,
    attempts = 0,
    failed = false;
  const view = {
    snapshot,
    facts: facts.map((claim) => ({ key: factKey(claim), claim })),
    spend() {
      attempts++;
      if (paid === cap) {
        failed = true;
        return false;
      }
      paid++;
      return true;
    },
  };
  const proposals = [...(bound ? rule.boundDiscovery!.propose(view, binding) : rule.propose(view))].filter(
    (proposal) => stableKey(proposal.binding) === stableKey(binding),
  );
  return { proposals, paid, attempts, failed };
}
const ordered = (proposal: RuleProposal) => stableKey(proposal.premises);
const premises = (proposal: RuleProposal, facts: readonly Claim[]) =>
  proposal.premises.map((key) => facts.find((claim) => factKey(claim) === key)!);

/** Explicit fixture authority supplies true givens; the rule under audit is always unchanged. */
function checkedReplay(rule: RuleSpec, binding: RuleBinding, snapshot: ProofSnapshot, selected: readonly Claim[]) {
  const result = rule.check(snapshot, binding, selected);
  expect(result, rule.id).not.toBeNull();
  const sources = Object.fromEntries(
    selected.map((claim, i) => [String(i), { claim, origin: { kind: 'template' as const, clause: 'fixture' } }]),
  );
  const { id: _id, ...input } = snapshot;
  const actual = freezeSnapshot({ ...input, sources });
  const fixtureSource: RuleSpec = {
    ...sourceAdmit,
    boundDiscovery: undefined,
    check(s, b, p) {
      return b.kind === 'source.admit' && !p.length && s.sources[b.source]
        ? { outputs: [s.sources[b.source].claim], introduces: [] }
        : null;
    },
  };
  const parents = selected.map((claim, i) => application(actual, { kind: 'source.admit', source: String(i) }, [], [claim]));
  const root = application(
    actual,
    binding,
    parents.map((app) => ref(app)),
    result!.outputs,
    result!.introduces,
  );
  const proof = candidate([...parents, root]);
  const replayed = replay(
    actual,
    proof.candidate,
    proof.store,
    [fixtureSource, rule],
    undefined,
    { validate: (s) => s.id === actual.id },
    { context: PILOT_PROOF_CONTEXT },
  );
  expect(replayed, `${rule.id}: ${replayed.ok ? 'ok' : replayed.error}`).toMatchObject({ ok: true });
}

interface Fixture {
  rule: RuleSpec;
  binding: RuleBinding;
  facts: Claim[];
  snapshot?: ProofSnapshot;
}
const fixtures: Fixture[] = [
  { rule: constructionMidpoint, binding: { kind: 'construction.midpoint', point: midpoint, a: 'A', b: 'B' }, facts: [] },
  { rule: constructionFootLine, binding: { kind: 'construction.foot-line', point: 'S', line: ['A', 'B'], foot }, facts: [] },
  {
    rule: squareCentre,
    binding: { kind: 'square.centre', square, centre: 'O' },
    facts: [squareFact, div('O', 'A', 'C'), div('O', 'B', 'D')],
  },
  {
    rule: squareMidpointRadius,
    binding: { kind: 'square.midpoint-radius', square, centre: 'O', midpoint: 'M' },
    facts: [squareFact, centreFact, div('M', 'A', 'B'), len('A', 'B', '36')],
  },
  {
    rule: metricPythagoras,
    binding: { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'D' },
    facts: [orthogonal(['A', 'B'], ['A', 'D']), len('A', 'B', '36'), len('A', 'D', '36')],
  },
  {
    rule: metricPythagorasLeg,
    binding: { kind: 'metric.pythagoras-leg', at: 'A', a: 'B', b: 'D' },
    facts: [orthogonal(['A', 'B'], ['A', 'D']), len('A', 'B', '36'), len('B', 'D', '72')],
  },
  {
    rule: metricRightTriangleAltitude,
    binding: { kind: 'metric.right-triangle-altitude', at: 'A', a: 'B', b: 'D', foot: 'O' },
    facts: [
      orthogonal(['A', 'B'], ['A', 'D']),
      len('A', 'B', '36'),
      len('A', 'D', '36'),
      len('B', 'D', '72'),
      { kind: 'foot-line', point: 'A', line: ['B', 'D'], foot: 'O' },
    ],
  },
  {
    rule: distancePerpendicular,
    binding: { kind: 'distance.perpendicular', point: 'S', foot: 'O', plane: 'base' },
    facts: [inPlane('O'), { kind: 'line-perp-plane', line: ['O', 'S'], plane: 'base' }, len('O', 'S', '16')],
  },
  { rule: distanceZero, binding: { kind: 'distance.zero', point: 'O', plane: 'base' }, facts: [inPlane('O')] },
  {
    rule: distanceShareScale,
    binding: { kind: 'distance.share-scale', point: 'P', a: 'O', b: 'S', plane: 'base' },
    facts: [inPlane('O'), div('P', 'O', 'S'), { kind: 'distance-sq', point: 'S', plane: 'base', value: q('16') }],
  },
  {
    rule: distanceAffineScale,
    binding: { kind: 'distance.affine-scale', point: 'P', a: 'O', b: 'S', plane: 'base', inverse: true },
    facts: [inPlane('O'), div('P', 'O', 'S'), { kind: 'distance-sq', point: 'P', plane: 'base', value: q('4') }],
  },
];

describe('native finite-demand discovery certification', () => {
  for (const f of fixtures) {
    it(`${f.rule.id} preserves every accepted full-union ordered list on every local subset`, () => {
      const snapshot = f.snapshot ?? world();
      const union = [...f.facts, unrelated];
      const legacy = collect(f.rule, f.binding, snapshot, union, false).proposals.filter((p) =>
        f.rule.check(snapshot, f.binding, premises(p, union)),
      );
      expect(legacy.length).toBeGreaterThan(0);
      for (let mask = 0; mask < 2 ** union.length; mask++) {
        const local = union.filter((_claim, i) => mask & (1 << i));
        const found = collect(f.rule, f.binding, snapshot, local).proposals;
        const retained = new Set(found.map(ordered));
        for (const p of legacy)
          if (p.premises.every((key) => local.some((claim) => factKey(claim) === key))) expect(retained.has(ordered(p))).toBe(true);
        for (const p of found) checkedReplay(f.rule, f.binding, snapshot, premises(p, local));
      }
      // Every premise in each selected list remains critical on that list itself.
      for (const p of collect(f.rule, f.binding, snapshot, f.facts).proposals) {
        const chosen = premises(p, f.facts);
        for (let i = 0; i < chosen.length; i++) {
          const missing = chosen.filter((_claim, at) => at !== i);
          expect(collect(f.rule, f.binding, snapshot, missing).proposals).toEqual([]);
          expect(f.rule.check(snapshot, f.binding, missing)).toBeNull();
        }
      }
    });
    it(`${f.rule.id} interrupts exactly at every paid boundary`, () => {
      const snapshot = f.snapshot ?? world();
      const complete = collect(f.rule, f.binding, snapshot, f.facts);
      for (let cap = 0; cap <= complete.paid; cap++) {
        const limited = collect(f.rule, f.binding, snapshot, f.facts, true, cap);
        expect(limited.paid).toBe(cap);
        expect(limited.attempts).toBe(cap + (limited.failed ? 1 : 0));
        expect(limited.proposals).toEqual(complete.proposals.slice(0, limited.proposals.length));
        if (cap === complete.paid) expect(limited).toEqual(complete);
        for (const p of limited.proposals) expect(f.rule.check(snapshot, p.binding, premises(p, f.facts))).not.toBeNull();
      }
    });
  }

  it('enumerates both diagonals and all supported square orientations without first-match masking', () => {
    const f = fixtures[2];
    expect(collect(f.rule, f.binding, world(), f.facts).proposals).toHaveLength(2);
    for (let at = 0; at < 4; at++)
      for (const sign of [1, -1]) {
        const cycle = [0, 1, 2, 3].map((i) => square[(at + sign * i + 4) % 4]) as unknown as Square;
        const binding: RuleBinding = { kind: 'square.centre', square: cycle, centre: 'O' };
        for (const facts of [f.facts, [...f.facts].reverse()]) {
          const found = collect(squareCentre, binding, world(), facts).proposals;
          expect(found).toHaveLength(2);
          for (const p of found) checkedReplay(squareCentre, binding, world(), premises(p, facts));
        }
        const edgeMidpoint = `mid-${at}-${sign}`;
        const snapshot = world({ [edgeMidpoint]: { origin: 'given', definition: { kind: 'midpoint', a: cycle[0], b: cycle[1] } } });
        const radius: RuleBinding = { kind: 'square.midpoint-radius', square: cycle, centre: 'O', midpoint: edgeMidpoint };
        const facts = [squareFact, centreFact, div(edgeMidpoint, cycle[1], cycle[0]), len(cycle[0], cycle[1], '36')];
        const found = collect(squareMidpointRadius, radius, snapshot, facts).proposals;
        expect(found).toHaveLength(cycle[0] < cycle[1] ? 1 : 0);
        for (const p of found) checkedReplay(squareMidpointRadius, radius, snapshot, premises(p, facts));
      }
  });

  it('unmasks valid local metrics, enumerates products, and leaves false evidence to unchanged checking', () => {
    for (const f of [fixtures[4], fixtures[5], fixtures[6], fixtures[7], fixtures[9]]) {
      const bad = f.facts.filter((c) => c.kind === 'length-sq' || c.kind === 'distance-sq').map((c) => ({ ...c, value: q('99') }) as Claim);
      const union = [...bad, ...f.facts];
      const found = collect(f.rule, f.binding, world(), union).proposals;
      expect(found.length).toBeGreaterThan(1);
      expect(found.some((p) => !f.rule.check(world(), f.binding, premises(p, union)))).toBe(true);
      for (const old of collect(f.rule, f.binding, world(), union, false).proposals) {
        if (f.rule.check(world(), f.binding, premises(old, union))) expect(found.map(ordered)).toContain(ordered(old));
      }
      const local = collect(f.rule, f.binding, world(), f.facts).proposals;
      expect(local.length).toBeGreaterThan(0);
      for (const p of local) checkedReplay(f.rule, f.binding, world(), premises(p, f.facts));
    }
  });

  it('preserves signed division orientation, inverse restrictions and nonnegative distance metrics', () => {
    for (const t of ['-2', '-1/2', '0', '1/2', '1', '2'])
      for (const inverse of [false, true]) {
        const snapshot = world({ P: { origin: 'given', definition: { kind: 'division', a: 'O', b: 'S', t: q(t) } } });
        for (const reversed of [false, true]) {
          const definition = snapshot.points.P.definition;
          expect(definition.kind).toBe('division');
          const fraction = q(reversed ? { '-2': '3', '-1/2': '3/2', '0': '1', '1/2': '1/2', '1': '0', '2': '-1' }[t]! : t);
          const division: Claim = { kind: 'division', point: 'P', a: reversed ? 'S' : 'O', b: reversed ? 'O' : 'S', t: fraction };
          const squared = { '-2': '64', '-1/2': '4', '0': '0', '1/2': '4', '1': '16', '2': '64' }[t]!;
          const metric: Claim = { kind: 'distance-sq', point: inverse ? 'P' : 'S', plane: 'base', value: q(inverse ? squared : '16') };
          const scale = inverse ? distanceAffineScale : distanceShareScale;
          const binding: RuleBinding = inverse
            ? { kind: 'distance.affine-scale', point: 'P', a: 'O', b: 'S', plane: 'base', inverse: true }
            : { kind: 'distance.share-scale', point: 'P', a: 'O', b: 'S', plane: 'base' };
          const facts = [inPlane('O'), division, metric];
          const found = collect(scale, binding, snapshot, facts).proposals;
          expect(found).toHaveLength(inverse && t === '0' ? 0 : 1);
          for (const p of found) checkedReplay(scale, binding, snapshot, premises(p, facts));
          const negative = [facts[0], facts[1], { ...metric, value: q('-1') }];
          expect(collect(scale, binding, snapshot, negative).proposals).toEqual([]);
        }
      }
  });

  it('retains exact auxiliary definition, origin and geometric rejection guards', () => {
    for (const f of fixtures.slice(0, 2)) {
      const target = f.binding.kind === 'construction.midpoint' ? f.binding.point : foot;
      const original = world();
      for (const record of [
        { ...original.points[target], origin: 'given' as const },
        { origin: 'auxiliary' as const, definition: { kind: 'midpoint' as const, a: 'A', b: 'C' } },
      ])
        expect(collect(f.rule, f.binding, world({ [target]: record }), []).proposals).toEqual([]);
    }
    const collapsed = world({ B: fixed(0, 0, 0) });
    expect(collect(constructionFootLine, fixtures[1].binding, collapsed, []).proposals).toEqual([]);
    const onCarrier = world({ S: fixed(3, 0, 0) });
    expect(collect(constructionFootLine, fixtures[1].binding, onCarrier, []).proposals).toEqual([]);
    for (const f of fixtures.slice(7)) {
      const { id: _id, ...input } = world();
      const badPlane = freezeSnapshot({ ...input, planes: { base: { triple: ['A', 'M', 'B'] } } });
      expect(collect(f.rule, f.binding, badPlane, f.facts).proposals).toEqual([]);
    }
    const notMidpoint = [squareFact, div('O', 'A', 'C', '1/3')];
    expect(collect(squareCentre, fixtures[2].binding, world(), notMidpoint).proposals).toEqual([]);
    for (const f of fixtures.slice(4, 7)) {
      const nonpositive = f.facts.map((claim) => (claim.kind === 'length-sq' ? { ...claim, value: q('0') } : claim));
      expect(collect(f.rule, f.binding, world(), nonpositive).proposals).toEqual([]);
    }
  });

  it('keeps the full-admission height-direction schema explicitly in fallback', () => {
    expect(pyramidHeightDirection.boundDiscovery).toBeUndefined();
  });
});

/** Native zero-premise applications use real source authority and the unchanged rule. */
function nativeReplay(rule: RuleSpec, binding: RuleBinding, snapshot: ProofSnapshot) {
  const checked = rule.check(snapshot, binding, []);
  expect(checked).not.toBeNull();
  const root = application(snapshot, binding, [], checked!.outputs, checked!.introduces);
  const proof = candidate([root]);
  const replayed = replay(snapshot, proof.candidate, proof.store, [rule], undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT });
  expect(replayed, replayed.ok ? rule.id : replayed.error).toMatchObject({ ok: true });
}

describe('native source and definition demand domains', () => {
  it('preserves all zero-premise native schemas and rejects foreign literal domains', () => {
    for (const kind of ['box', 'prism', 'pyramid', 'tetrahedron']) {
      const snapshot = createFigureSnapshot(templateScene(kind, { n: '4', a: '6', b: '5', c: '4', h: '4' }), [], {}, {})!;
      expect(snapshot).not.toBeNull();
      for (const rule of [sourceAdmit, definitionBox, definitionPrism, definitionRegularBase]) {
        const legacy = [...rule.propose({ snapshot, facts: [], spend: () => true })];
        for (const p of legacy) {
          const bound = collect(rule, p.binding, snapshot, []).proposals;
          expect(bound).toEqual([p]);
          expect(rule.check(snapshot, p.binding, [])).not.toBeNull();
          nativeReplay(rule, p.binding, snapshot);
          const complete = collect(rule, p.binding, snapshot, []);
          for (let cap = 0; cap <= complete.paid; cap++) {
            const limited = collect(rule, p.binding, snapshot, [], true, cap);
            expect(limited.paid).toBe(cap);
            expect(limited.attempts).toBe(cap + (limited.failed ? 1 : 0));
            expect(limited.proposals).toEqual(complete.proposals.slice(0, limited.proposals.length));
          }
        }
      }
      const badSource: RuleBinding = { kind: 'source.admit', source: 'missing' };
      expect(collect(sourceAdmit, badSource, snapshot, []).proposals).toEqual([]);
      expect(collect(sourceAdmit, { kind: 'source.admit', source: 'toString' }, snapshot, []).proposals).toEqual([]);
      expect(collect(definitionBox, { kind: 'definition.box', source: 'other' } as unknown as RuleBinding, snapshot, []).proposals).toEqual(
        [],
      );
      expect(
        collect(definitionPrism, { kind: 'definition.prism', source: 'other' } as unknown as RuleBinding, snapshot, []).proposals,
      ).toEqual([]);
      expect(
        collect(definitionRegularBase, { kind: 'definition.regular-base', source: 'figure', cycle: ['A', 'B', 'S'] }, snapshot, [])
          .proposals,
      ).toEqual([]);
      if (kind !== 'box') expect(collect(definitionBox, { kind: 'definition.box', source: 'figure' }, snapshot, []).proposals).toEqual([]);
      if (kind !== 'prism')
        expect(collect(definitionPrism, { kind: 'definition.prism', source: 'figure' }, snapshot, []).proposals).toEqual([]);
    }
  });

  it('retains seeded regular-base suppression and immutable source authority checks', () => {
    const snapshot = createFigureSnapshot(templateScene('prism', { n: '4', a: '6', h: '4' }), [], {}, {})!;
    const p = [...definitionRegularBase.propose({ snapshot, facts: [], spend: () => true })][0];
    const seeded = new Set(Object.values(snapshot.sources).map((s) => factKey(s.claim)));
    const checked = definitionRegularBase.check(snapshot, p.binding, [])!;
    expect(checked.outputs.every((claim) => !seeded.has(factKey(claim)))).toBe(true);
    const { id: _id, ...input } = snapshot;
    const source = Object.keys(snapshot.sources)[0];
    const tampered = freezeSnapshot({
      ...input,
      sources: { ...snapshot.sources, [source]: { ...snapshot.sources[source], claim: len('A', 'B', '999') } },
    });
    expect(sourceAdmit.check(tampered, { kind: 'source.admit', source }, [])).toBeNull();
    expect(definitionRegularBase.check(tampered, p.binding, [])).toBeNull();
  });

  it('keeps full-admission stated-height selection in fallback with source checks intact', () => {
    expect(pyramidStatedHeight.boundDiscovery).toBeUndefined();
    const scene = templateScene('pyramid', { n: '4', a: '6', h: '4' });
    scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
    const snapshot = createFigureSnapshot(scene, ['O'], { base: { triple: ['A', 'B', 'C'] } }, {})!;
    const binding: RuleBinding = { kind: 'pyramid.stated-height', apex: 'S', centre: 'O', base: 'base' };
    const polygon: Claim = { kind: 'polygon-centre', point: 'O', cycle: square };
    const facts = [centreFact, polygon];
    expect(collect(pyramidStatedHeight, binding, snapshot, facts, false).proposals).toHaveLength(2);
    expect(pyramidStatedHeight.check(snapshot, binding, [centreFact])).not.toBeNull();
    expect(pyramidStatedHeight.check(snapshot, binding, [polygon])).not.toBeNull();
    expect(pyramidStatedHeight.check(snapshot, binding, [])).toBeNull();
    const { id: _id, ...input } = snapshot;
    const tampered = freezeSnapshot({ ...input, sources: {} });
    expect(pyramidStatedHeight.check(tampered, binding, [centreFact])).toBeNull();
    expect(collect(pyramidStatedHeight, binding, tampered, facts, false).proposals).toEqual([]);
  });

  it('keeps auxiliary existence actual, ordered and exhaustive over compatible division witnesses', () => {
    const definition = { kind: 'midpoint', a: 'A', b: 'C' } as const;
    const centre = auxiliaryId(definition);
    const targetDefinition = { kind: 'midpoint', a: centre, b: 'S' } as const;
    const target = auxiliaryId(targetDefinition);
    const dependentFootDefinition = { kind: 'foot-line', point: centre, line: [midpoint, 'C'] } as const;
    const dependentFoot = auxiliaryId(dependentFootDefinition);
    const baseSnapshot = world({
      [centre]: { origin: 'auxiliary', definition },
      [target]: { origin: 'auxiliary', definition: targetDefinition },
      [dependentFoot]: { origin: 'auxiliary', definition: dependentFootDefinition },
    });
    const { id: _id, ...baseInput } = baseSnapshot;
    const snapshot = freezeSnapshot({
      ...baseInput,
      sources: { square: { claim: squareFact, origin: { kind: 'template', clause: 'fixture' } } },
    });
    const binding: RuleBinding = { kind: 'construction.midpoint', point: target, a: centre, b: 'S' };
    const witnesses = [div(centre, 'A', 'C'), div(centre, 'B', 'D')];
    const found = collect(constructionMidpoint, binding, snapshot, witnesses);
    expect(found.proposals.map((p) => p.premises)).toEqual(witnesses.map((w) => [factKey(w)]));
    const legacy = collect(constructionMidpoint, binding, snapshot, witnesses, false).proposals;
    expect(found.proposals.map(ordered)).toContain(ordered(legacy[0]));
    for (const p of found.proposals) {
      expect(constructionMidpoint.check(snapshot, binding, premises(p, witnesses))).not.toBeNull();
      expect(collect(constructionMidpoint, binding, snapshot, []).proposals).toEqual([]);
    }
    const initial = constructionMidpoint.check(snapshot, { kind: 'construction.midpoint', point: centre, a: 'A', b: 'C' }, [])!;
    const owner = application(
      snapshot,
      { kind: 'construction.midpoint', point: centre, a: 'A', b: 'C' },
      [],
      initial.outputs,
      initial.introduces,
    );
    const fixtureSource: RuleSpec = {
      ...sourceAdmit,
      check(s, b, p) {
        return b.kind === 'source.admit' && !p.length && s.sources[b.source]
          ? { outputs: [s.sources[b.source].claim], introduces: [] }
          : null;
      },
    };
    const shape = application(snapshot, { kind: 'source.admit', source: 'square' }, [], [squareFact]);
    const diagonalBinding: RuleBinding = { kind: 'section.diagonal-midpoints', cycle: square, point: centre };
    const diagonalResult = sectionDiagonalMidpoints.check(snapshot, diagonalBinding, [squareFact, witnesses[0]])!;
    const diagonal = application(snapshot, diagonalBinding, [ref(shape), ref(owner)], diagonalResult.outputs);
    for (let i = 0; i < witnesses.length; i++) {
      const checked = constructionMidpoint.check(snapshot, binding, [witnesses[i]])!;
      const root = application(snapshot, binding, [i ? ref(diagonal) : ref(owner)], checked.outputs, checked.introduces);
      const proof = candidate(i ? [shape, owner, diagonal, root] : [owner, root]);
      const replayed = replay(
        snapshot,
        proof.candidate,
        proof.store,
        [fixtureSource, constructionMidpoint, sectionDiagonalMidpoints],
        undefined,
        { validate: () => true },
        { context: PILOT_PROOF_CONTEXT },
      );
      expect(replayed, replayed.ok ? 'ok' : replayed.error).toMatchObject({ ok: true });
    }
    for (let cap = 0; cap <= found.paid; cap++) {
      const limited = collect(constructionMidpoint, binding, snapshot, witnesses, true, cap);
      expect(limited.paid).toBe(cap);
      expect(limited.attempts).toBe(cap + (limited.failed ? 1 : 0));
      expect(limited.proposals).toEqual(found.proposals.slice(0, limited.proposals.length));
    }
    const midpointBinding: RuleBinding = { kind: 'construction.midpoint', point: midpoint, a: 'A', b: 'B' };
    const midpointResult = constructionMidpoint.check(snapshot, midpointBinding, [])!;
    const midpointOwner = application(snapshot, midpointBinding, [], midpointResult.outputs, midpointResult.introduces);
    const footBinding: RuleBinding = { kind: 'construction.foot-line', foot: dependentFoot, point: centre, line: [midpoint, 'C'] };
    const footFacts = [midpointResult.outputs[0], ...witnesses].reverse();
    const footFound = collect(constructionFootLine, footBinding, snapshot, footFacts);
    expect(footFound.proposals).toHaveLength(2);
    const oldFoot = collect(constructionFootLine, footBinding, snapshot, footFacts, false).proposals;
    expect(footFound.proposals.map(ordered)).toContain(ordered(oldFoot[0]));
    for (const p of footFound.proposals) {
      const chosen = premises(p, footFacts);
      expect(chosen[0].kind).toBe('division');
      expect(chosen[1]).toEqual(midpointResult.outputs[0]);
      const diagonalWitness = factKey(chosen[0]) === factKey(witnesses[1]);
      const checked = constructionFootLine.check(snapshot, footBinding, chosen)!;
      expect(checked).not.toBeNull();
      const refs = [diagonalWitness ? ref(diagonal) : ref(owner), ref(midpointOwner)];
      const root = application(snapshot, footBinding, refs, checked.outputs, checked.introduces);
      const proof = candidate(diagonalWitness ? [shape, owner, diagonal, midpointOwner, root] : [owner, midpointOwner, root]);
      const replayed = replay(
        snapshot,
        proof.candidate,
        proof.store,
        [fixtureSource, constructionMidpoint, constructionFootLine, sectionDiagonalMidpoints],
        undefined,
        { validate: () => true },
        { context: PILOT_PROOF_CONTEXT },
      );
      expect(replayed, replayed.ok ? 'ok' : replayed.error).toMatchObject({ ok: true });
      for (let i = 0; i < chosen.length; i++)
        expect(
          collect(
            constructionFootLine,
            footBinding,
            snapshot,
            chosen.filter((_c, at) => at !== i),
          ).proposals,
        ).toEqual([]);
    }
    for (let cap = 0; cap <= footFound.paid; cap++) {
      const limited = collect(constructionFootLine, footBinding, snapshot, footFacts, true, cap);
      expect(limited.paid).toBe(cap);
      expect(limited.attempts).toBe(cap + (limited.failed ? 1 : 0));
      expect(limited.proposals).toEqual(footFound.proposals.slice(0, limited.proposals.length));
    }
    expect(witnesses.every((claim) => holds(snapshot, claim))).toBe(true);
  });
});
