import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { v3 } from '../../math/vec3';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factShape } from '../claim/factShape';
import { factKey, freezeSnapshot, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import type { Claim, PointRecord, ProofSnapshot, RuleBinding, RuleProposal, RuleSpec, RuleView, Square, Triple } from '../claim/types';
import { metricDivisionLength, metricFootLineLengths, metricIsoscelesAltitude } from './elementaryMetric';
import { orthogonal } from './pilotIncidence';
import { regularCentre } from './regularMetric';
import {
  sectionAreaCornerCuts,
  sectionAreaFan,
  sectionAreaGoal,
  sectionAreaPerpendicularDiagonals,
  sectionAreaProjection,
  sectionAreaRectangle,
} from './sectionAreas';
import { areaBaseAltitude, areaRightTriangle } from './triangleArea';

const square: Square = ['A', 'B', 'C', 'D'];
const fixed = (x: string, y: string, z = '0'): PointRecord => ({
  origin: 'given',
  definition: { kind: 'fixed', position: v3(q(x), q(y), q(z)) },
});
const length = (a: string, b: string, value: string): Claim => ({ kind: 'length-sq', segment: [a, b], value: q(value) });
const division = (point: string, a: string, b: string, t: string): Claim => ({ kind: 'division', point, a, b, t: q(t) });
const area = (cycle: readonly string[], value: string): Claim => ({ kind: 'polygon-area-sq', cycle, value: q(value) });
const triangleArea = (triangle: Triple, value: string): Claim => ({ kind: 'triangle-area-sq', triangle, value: q(value) });
const convex = (cycle: readonly string[]): Claim => ({ kind: 'convex-polygon', cycle });
const shape: Claim = { kind: 'square', cycle: square };
const rectangle: Claim = { kind: 'shape', cycle: square, property: 'rectangle' };
const regular: Claim = { kind: 'regular-polygon', cycle: square };
const foreign: Claim = length('A', 'D', '16');
const context = { method: 'synthetic', chapter: 'polyhedra', allowBeyondSyllabus: false } as const;

function world(): ProofSnapshot {
  return freezeSnapshot({
    points: {
      A: fixed('0', '0'),
      B: fixed('4', '0'),
      C: fixed('4', '4'),
      D: fixed('0', '4'),
      A1: fixed('0', '0', '4'),
      B1: fixed('4', '0', '4'),
      C1: fixed('4', '4', '4'),
      D1: fixed('0', '4', '4'),
      V: fixed('2', '3'),
      M: fixed('2', '0'),
      O: fixed('2', '2'),
      I: fixed('3', '0'),
      J: fixed('4', '1'),
      K: fixed('1', '4'),
      L: fixed('0', '3'),
    },
    planes: { base: { triple: ['A', 'B', 'C'] }, triangle: { triple: ['V', 'A', 'B'] } },
    figure: { kind: 'box', bottom: square, top: ['A1', 'B1', 'C1', 'D1'], edges: [q('4'), q('4'), q('4')], mode: 'edges' },
    sources: {},
    reservedNames: [],
  });
}
interface Fixture {
  rule: RuleSpec;
  binding: RuleBinding;
  claims: readonly Claim[];
  snapshot?: ProofSnapshot;
  hints?: Pick<RuleView, 'requestedTriangles'>;
}
function unique(claims: readonly Claim[]) {
  return [...new Map(claims.map((claim) => [factKey(claim), claim])).values()];
}
function view(snapshot: ProofSnapshot, claims: readonly Claim[], hints: Fixture['hints'] = {}, spend = () => true): RuleView {
  return {
    snapshot,
    facts: unique(claims)
      .map((claim) => ({ key: factKey(claim), claim }))
      .sort((a, b) => a.key.localeCompare(b.key)),
    ...hints,
    spend,
  };
}
function collect(f: Fixture, claims = f.claims, cap = Infinity) {
  let paid = 0,
    failures = 0;
  const proposals = [
    ...f.rule.boundDiscovery!.propose(
      view(f.snapshot ?? world(), claims, f.hints, () => {
        if (paid === cap) {
          failures++;
          return false;
        }
        paid++;
        return true;
      }),
      f.binding,
    ),
  ];
  return { proposals, paid, failures };
}
function* subsets<T>(items: readonly T[]): Iterable<T[]> {
  for (let mask = 0; mask < 2 ** items.length; mask++) yield items.filter((_, at) => (mask & (2 ** at)) !== 0);
}
const source: RuleSpec = {
  id: 'source.admit',
  revision: 1,
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  print: 'inline',
  *propose() {
    /* Replay-only injected fixture authority. */
  },
  check(snapshot, binding, premises) {
    return binding.kind === 'source.admit' && !premises.length && snapshot.sources[binding.source]
      ? { outputs: [snapshot.sources[binding.source].claim], introduces: [] }
      : null;
  },
};
function checkAndReplay(f: Fixture, proposal: RuleProposal, claims: readonly Claim[]) {
  const byKey = new Map(claims.map((claim) => [factKey(claim), claim]));
  const premises = proposal.premises.map((key) => byKey.get(key)!);
  const snapshot = freezeSnapshot({
    ...(f.snapshot ?? world()),
    sources: Object.fromEntries(
      unique(premises).map((claim, at) => [String(at), { claim, origin: { kind: 'template' as const, clause: 'audit-metric-fixture' } }]),
    ),
  });
  const checked = f.rule.check(snapshot, f.binding, premises);
  expect(checked, `${f.rule.id}: unchanged checker`).not.toBeNull();
  const producers = Object.entries(snapshot.sources).map(([id, entry]) =>
    application(snapshot, { kind: 'source.admit', source: id }, [], [entry.claim]),
  );
  const refs = new Map(producers.map((app) => [factKey(app.outputs[0]), ref(app)]));
  const root = application(
    snapshot,
    f.binding,
    proposal.premises.map((key) => refs.get(key)!),
    checked!.outputs,
    checked!.introduces,
  );
  const proof = candidate([...producers, root]);
  expect(
    replay(
      snapshot,
      proof.candidate,
      proof.store,
      [source, f.rule],
      undefined,
      { validate: (actual) => actual.id === snapshot.id },
      { context },
    ),
    f.rule.id,
  ).toMatchObject({ ok: true });
  for (let at = 0; at < premises.length; at++) {
    expect(
      f.rule.check(
        snapshot,
        f.binding,
        premises.filter((_, i) => i !== at),
      ),
      `${f.rule.id}: missing premise ${at}`,
    ).toBeNull();
    expect(
      replay(
        snapshot,
        { ...proof.candidate, applications: proof.candidate.applications.filter((id) => id !== refs.get(proposal.premises[at])!.app) },
        proof.store,
        [source, f.rule],
        undefined,
        { validate: () => true },
        { context },
      ).ok,
    ).toBe(false);
  }
}
const fixtures: Fixture[] = [
  {
    rule: metricDivisionLength,
    binding: { kind: 'metric.division-length', point: 'M', a: 'A', b: 'B' },
    claims: [division('M', 'A', 'B', '1/2'), length('A', 'B', '16')],
  },
  {
    rule: metricIsoscelesAltitude,
    binding: { kind: 'metric.isosceles-altitude', vertex: 'V', a: 'A', b: 'B', midpoint: 'M' },
    claims: [division('M', 'A', 'B', '1/2'), length('V', 'A', '13'), length('V', 'B', '13'), length('A', 'B', '16')],
  },
  {
    rule: metricFootLineLengths,
    binding: { kind: 'metric.foot-line-lengths', point: 'V', a: 'A', b: 'B', foot: 'M' },
    claims: [
      { kind: 'foot-line', point: 'V', line: ['A', 'B'], foot: 'M' },
      length('A', 'B', '16'),
      length('V', 'A', '13'),
      length('V', 'B', '13'),
    ],
  },
  {
    rule: areaRightTriangle,
    binding: { kind: 'area.right-triangle', triangle: ['A', 'B', 'C'], rightVertex: 'B' },
    claims: [orthogonal(['B', 'A'], ['B', 'C']), length('B', 'A', '16'), length('B', 'C', '16')],
  },
  {
    rule: areaBaseAltitude,
    binding: { kind: 'area.base-altitude', triangle: ['V', 'A', 'B'], vertex: 'V', foot: 'M' },
    claims: [
      { kind: 'on-line', point: 'M', line: ['A', 'B'] },
      orthogonal(['V', 'M'], ['A', 'B']),
      length('A', 'B', '16'),
      length('V', 'M', '9'),
    ],
  },
  {
    rule: regularCentre,
    binding: { kind: 'regular.centre', cycle: square, centre: 'O' },
    claims: [regular, division('O', 'A', 'C', '1/2'), division('O', 'B', 'D', '1/2')],
  },
  {
    rule: sectionAreaRectangle,
    binding: { kind: 'section.area-rectangle', cycle: square },
    claims: [shape, rectangle, length('A', 'B', '16'), length('B', 'C', '16')],
  },
  {
    rule: sectionAreaFan,
    binding: {
      kind: 'section.area-fan',
      cycle: square,
      triangles: [
        ['A', 'B', 'C'],
        ['A', 'C', 'D'],
      ],
    },
    claims: [convex(square), triangleArea(['A', 'B', 'C'], '64'), triangleArea(['A', 'C', 'D'], '64')],
  },
  {
    rule: sectionAreaCornerCuts,
    binding: {
      kind: 'section.area-corner-cuts',
      rectangle: square,
      outline: ['A', 'I', 'J', 'C', 'K', 'L'],
      cuts: [
        { corner: 1, incoming: 'I', outgoing: 'J' },
        { corner: 3, incoming: 'K', outgoing: 'L' },
      ],
    },
    claims: [
      shape,
      area(square, '256'),
      division('I', 'A', 'B', '3/4'),
      division('J', 'B', 'C', '1/4'),
      division('K', 'C', 'D', '3/4'),
      division('L', 'D', 'A', '1/4'),
      triangleArea(['I', 'B', 'J'], '1/4'),
      triangleArea(['K', 'D', 'L'], '1/4'),
    ],
  },
  {
    rule: sectionAreaProjection,
    snapshot: freezeSnapshot({
      ...world(),
      points: { ...world().points, E: fixed('4', '4', '4') },
      planes: { ...world().planes, tilt: { triple: ['A', 'B', 'E'] } },
    }),
    binding: { kind: 'section.area-projection', cycle: ['A', 'B', 'E'], projected: ['A', 'B', 'C'], first: 'tilt', second: 'base' },
    claims: [
      convex(['A', 'B', 'E']),
      convex(['A', 'B', 'C']),
      ...['A', 'B', 'E'].map((point): Claim => ({ kind: 'in-plane', point, plane: 'tilt' })),
      ...['A', 'B', 'C'].map((point): Claim => ({ kind: 'in-plane', point, plane: 'base' })),
      { kind: 'foot-plane', point: 'E', plane: 'base', foot: 'C' },
      area(['A', 'B', 'C'], '64'),
      { kind: 'angle', target: { kind: 'planes', first: 'tilt', second: 'base' }, value: { cosSquared: q('1/2'), cosSign: 1 } },
    ],
  },
  {
    rule: sectionAreaGoal,
    binding: { kind: 'section.area-goal', plane: 'base', cycle: square },
    claims: [{ kind: 'section-boundary', plane: 'base', cycle: square }, area(square, '256')],
  },
  {
    rule: sectionAreaPerpendicularDiagonals,
    binding: { kind: 'section.area-perpendicular-diagonals', cycle: square },
    claims: [convex(square), orthogonal(['A', 'C'], ['B', 'D']), length('A', 'C', '32'), length('B', 'D', '32')],
  },
];

describe('certified finite-demand metric and area discovery', () => {
  for (const f of fixtures) {
    it(`${f.rule.id}: exhaustively retains old full-union lists in the local slice and replays every selected list`, () => {
      expect(f.rule.boundDiscovery?.version).toBe(1);
      const checked = new Set<string>(),
        shapes = new Set(f.claims.map(factShape));
      let oldAccepted = 0;
      for (const union of subsets(unique([...f.claims, foreign]))) {
        const local = union.filter((claim) => shapes.has(factShape(claim)));
        const found = collect(f, local).proposals;
        const signatures = new Set(found.map((proposal) => stableKey(proposal.premises)));
        const localKeys = new Set(local.map(factKey));
        for (const old of f.rule.propose(view(f.snapshot ?? world(), union, f.hints))) {
          if (stableKey(old.binding) !== stableKey(f.binding) || !old.premises.every((key) => localKeys.has(key))) continue;
          const actual = old.premises.map((key) => union.find((claim) => factKey(claim) === key)!);
          if (!f.rule.check(f.snapshot ?? world(), old.binding, actual)) continue;
          oldAccepted++;
          expect(signatures.has(stableKey(old.premises)), f.rule.id).toBe(true);
        }
        for (const proposal of found) {
          const key = stableKey(proposal.premises);
          if (checked.has(key)) continue;
          checked.add(key);
          checkAndReplay(f, proposal, local);
        }
      }
      expect(oldAccepted).toBeGreaterThan(0);
      expect(checked.size).toBeGreaterThan(0);
    });

    it(`${f.rule.id}: interrupts exactly at every paid boundary`, () => {
      const full = collect(f);
      expect(full.proposals.length).toBeGreaterThan(0);
      for (let cap = 0; cap < full.paid; cap++) {
        const limited = collect(f, f.claims, cap);
        expect(limited.paid).toBe(cap);
        expect(limited.failures).toBe(1);
        expect(limited.proposals).toEqual(full.proposals.slice(0, limited.proposals.length));
      }
      expect(collect(f, f.claims, full.paid)).toEqual(full);
    });
  }

  it('unmasks both regular-centre diameter witnesses and both rectangle shape witnesses', () => {
    expect(collect(fixtures[5]).proposals).toHaveLength(2);
    expect(collect(fixtures[6]).proposals).toHaveLength(2);
    const f = fixtures[5],
      later = f.claims[2];
    const local = [regular, later];
    expect(collect(f, local).proposals.map((p) => p.premises)).toContainEqual([factKey(regular), factKey(later)]);
    checkAndReplay(f, collect(f, local).proposals[0], local);
  });

  it('preserves signed divisions and both literal carrier orientations', () => {
    for (const t of ['-1', '0', '1/3', '1', '2'])
      for (const reverse of [false, true]) {
        const snapshot = freezeSnapshot({
          ...world(),
          points: { ...world().points, P: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'B', t: q(t) } } },
        });
        const d = division('P', 'A', 'B', t);
        const reversed: Claim = { kind: 'division', point: 'P', a: 'B', b: 'A', t: q(`1-(${t})`) };
        const f: Fixture = {
          rule: metricDivisionLength,
          binding: { kind: 'metric.division-length', point: 'P', a: reverse ? 'B' : 'A', b: reverse ? 'A' : 'B' },
          snapshot,
          claims: [reverse ? reversed : d, length('A', 'B', '16')],
        };
        const found = collect(f).proposals;
        expect(found).toHaveLength(1);
        checkAndReplay(f, found[0], f.claims);
      }
  });

  it('requires retained or explicitly requested triangles in their literal order', () => {
    const f = fixtures[3],
      snapshot = freezeSnapshot({ ...world(), planes: {} });
    expect(collect({ ...f, snapshot }).proposals).toEqual([]);
    for (const triangle of [
      ['A', 'B', 'C'],
      ['A', 'C', 'B'],
      ['B', 'A', 'C'],
      ['B', 'C', 'A'],
      ['C', 'A', 'B'],
      ['C', 'B', 'A'],
    ] as Triple[]) {
      const requested: Fixture = {
        ...f,
        snapshot,
        hints: { requestedTriangles: [triangle] },
        binding: { kind: 'area.right-triangle', triangle, rightVertex: 'B' },
      };
      expect(collect(requested).proposals).toHaveLength(1);
      checkAndReplay(requested, collect(requested).proposals[0], requested.claims);
    }
    expect(collect({ ...f, binding: { kind: 'area.right-triangle', triangle: ['A', 'B', 'B'], rightVertex: 'B' } }).proposals).toEqual([]);
    expect(
      collect({ ...fixtures[4], binding: { kind: 'area.base-altitude', triangle: ['V', 'A', 'B'], vertex: 'V', foot: 'V' } }).proposals,
    ).toEqual([]);
  });

  it('preserves triangle proposal prefixes at every cap when plane record insertion order reverses', () => {
    const snapshot = world();
    const reversed = freezeSnapshot({ ...snapshot, planes: Object.fromEntries(Object.entries(snapshot.planes).reverse()) });
    expect(Object.keys(reversed.planes)).toEqual(Object.keys(snapshot.planes).reverse());
    for (const f of [fixtures[3], fixtures[4]]) {
      if (f.binding.kind !== 'area.right-triangle' && f.binding.kind !== 'area.base-altitude') throw new Error('Expected triangle');
      const triangle = f.binding.triangle;
      for (const requestedTriangles of [undefined, [['A', 'D', 'C'] as Triple], [triangle]]) {
        const forward: Fixture = { ...f, snapshot, hints: { requestedTriangles } };
        const backward: Fixture = { ...forward, snapshot: reversed };
        const full = collect(forward);
        expect(full.proposals).toHaveLength(1);
        expect(collect(backward)).toEqual(full);
        for (let cap = 0; cap <= full.paid; cap++) {
          const limited = collect(forward, f.claims, cap);
          expect(collect(backward, f.claims, cap)).toEqual(limited);
          expect(limited.paid).toBe(cap);
          expect(limited.failures).toBe(cap < full.paid ? 1 : 0);
          expect(limited.proposals).toEqual(full.proposals.slice(0, limited.proposals.length));
        }
        if (requestedTriangles?.[0] === triangle) {
          const withoutPlanes = { ...forward, snapshot: freezeSnapshot({ ...snapshot, planes: {} }) };
          expect(collect(withoutPlanes)).toEqual(full);
        }
      }
    }
  });

  it('enumerates equilateral median witness orientations without changing ordered replay premises', () => {
    const triangle: Triple = ['A', 'B', 'C'];
    const snapshot = freezeSnapshot({
      points: {
        A: fixed('0', '0'),
        B: fixed('2', '0'),
        C: fixed('1', 'sqrt(3)'),
        M: fixed('3/2', 'sqrt(3)/2'),
        O: fixed('1', 'sqrt(3)/3'),
      },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    for (const reverse of [false, true]) {
      const f: Fixture = {
        rule: regularCentre,
        snapshot,
        binding: { kind: 'regular.centre', cycle: triangle, centre: 'O', medianMidpoint: 'M' },
        claims: [
          { kind: 'regular-polygon', cycle: triangle },
          division('M', reverse ? 'C' : 'B', reverse ? 'B' : 'C', '1/2'),
          division('O', reverse ? 'M' : 'A', reverse ? 'A' : 'M', reverse ? '1/3' : '2/3'),
        ],
      };
      const found = collect(f).proposals;
      expect(found).toHaveLength(1);
      checkAndReplay(f, found[0], f.claims);
      for (let at = 0; at < f.claims.length; at++)
        expect(
          collect(
            f,
            f.claims.filter((_, i) => i !== at),
          ).proposals,
        ).toEqual([]);
    }
    expect(
      collect({ rule: regularCentre, snapshot, binding: { kind: 'regular.centre', cycle: triangle, centre: 'O' }, claims: [] }).proposals,
    ).toEqual([]);
  });

  it('requires every projection membership and foot, retaining the literal polygon order', () => {
    const snapshot = freezeSnapshot({
      ...world(),
      points: { ...world().points, E: fixed('4', '4', '4'), F: fixed('0', '4', '4') },
      planes: { ...world().planes, tilt: { triple: ['A', 'B', 'E'] } },
    });
    const cycle: Square = ['A', 'B', 'E', 'F'];
    const claims: Claim[] = [
      convex(cycle),
      convex(square),
      ...cycle.flatMap((point, at): Claim[] => [
        { kind: 'in-plane', point, plane: 'tilt' },
        { kind: 'in-plane', point: square[at], plane: 'base' },
      ]),
      { kind: 'foot-plane', point: 'E', plane: 'base', foot: 'C' },
      { kind: 'foot-plane', point: 'F', plane: 'base', foot: 'D' },
      area(square, '256'),
      { kind: 'angle', target: { kind: 'planes', first: 'base', second: 'tilt' }, value: { cosSquared: q('1/2'), cosSign: 1 } },
    ];
    const f: Fixture = {
      rule: sectionAreaProjection,
      snapshot,
      binding: { kind: 'section.area-projection', cycle, projected: square, first: 'tilt', second: 'base' },
      claims,
    };
    const found = collect(f).proposals;
    expect(found).toHaveLength(1);
    checkAndReplay(f, found[0], claims);
    expect([...f.rule.propose(view(snapshot, claims))]).toContainEqual(found[0]);
    for (let at = 0; at < claims.length; at++)
      expect(
        collect(
          f,
          claims.filter((_, i) => i !== at),
        ).proposals,
      ).toEqual([]);
    for (const value of ['0', '-1', '2']) {
      const falseAngle: Claim = {
        kind: 'angle',
        target: { kind: 'planes', first: 'base', second: 'tilt' },
        value: { cosSquared: q(value), cosSign: 1 },
      };
      expect(collect(f, [...claims.slice(0, -1), falseAngle]).proposals).toEqual([]);
    }
    expect(
      collect({ ...f, binding: { kind: 'section.area-projection', cycle, projected: ['B', 'A', 'D', 'C'], first: 'tilt', second: 'base' } })
        .proposals,
    ).toEqual([]);
  });

  it('rejects midpoint, cycle, cut and positive-metric exclusions before proposing', () => {
    expect(collect(fixtures[1], [division('M', 'A', 'B', '1/3'), ...fixtures[1].claims.slice(1)]).proposals).toEqual([]);
    expect(
      collect({ ...fixtures[5], binding: { kind: 'regular.centre', cycle: square, centre: 'O', medianMidpoint: 'M' } }).proposals,
    ).toEqual([]);
    expect(collect({ ...fixtures[5], binding: { kind: 'regular.centre', cycle: ['A', 'B', 'C', 'A'], centre: 'O' } }).proposals).toEqual(
      [],
    );
    expect(
      collect({ ...fixtures[8], binding: { kind: 'section.area-corner-cuts', rectangle: square, outline: ['A', 'B', 'C', 'D'], cuts: [] } })
        .proposals,
    ).toEqual([]);
    expect(
      collect(
        fixtures[8],
        fixtures[8].claims.map((claim) => (claim.kind === 'division' && claim.point === 'I' ? division('I', 'A', 'B', '0') : claim)),
      ).proposals,
    ).toEqual([]);
    for (const value of ['0', '-1']) expect(collect(fixtures[0], [fixtures[0].claims[0], length('A', 'B', value)]).proposals).toEqual([]);
    const f = fixtures[0],
      forged = [f.claims[0], length('A', 'B', '17')];
    const proposals = collect(f, forged).proposals;
    expect(proposals).toHaveLength(1); // Actual facts are certified upstream; discovery does not replace replay truth checks.
    expect(f.rule.check(world(), f.binding, forged)).toBeNull();
  });
});
