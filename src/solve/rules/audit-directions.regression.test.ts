import { describe, expect, it } from 'vitest';
import { application, candidate, fixed, q, ref } from '../claim/core.testSupport';
import { factShape } from '../claim/factShape';
import { factKey, freezeSnapshot, stableKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim, ProofSnapshot, RuleBinding, RuleProposal, RuleSpec } from '../claim/types';
import { angleRightRatio, parallelOnLine } from './angleMetric';
import { perpendicularPlanes, perpendicularPlaneSection, perpendicularThree } from './angleProjection';
import { angleLinearDihedral, anglePlanes } from './linearAngle';
import { parallelPerpendicularTransfer } from './parallelTransport';
import { positionDivisionOutside, positionNativeOutside } from './positions';
import { projectionFootPlane } from './projection';
import { createFigureSnapshot } from './figureSources';
import { templateScene } from '../../test/scenes';

const on = (point: string, line: readonly [string, string]): Claim => ({ kind: 'on-line', point, line });
const inside = (point: string, plane: string): Claim => ({ kind: 'in-plane', point, plane });
const right = (first: readonly [string, string], second: readonly [string, string]): Claim => ({
  kind: 'orthogonal-directions',
  first,
  second,
});
const zeroAngle = { cosSquared: q('0'), cosSign: 0 } as const;
const measured: Claim = { kind: 'angle', target: { kind: 'rays', at: 'A', first: 'B', second: 'C' }, value: zeroAngle };
const orthogonal = right(['A', 'B'], ['A', 'C']);
const sides: Claim[] = [
  { kind: 'length-sq', segment: ['A', 'B'], value: q('9') },
  { kind: 'length-sq', segment: ['A', 'C'], value: q('16') },
  { kind: 'length-sq', segment: ['B', 'C'], value: q('25') },
];
const snapshot = freezeSnapshot({
  points: {
    A: fixed(0, 0, 0),
    B: fixed(3, 0, 0),
    C: fixed(0, 4, 0),
    D: fixed(0, 0, 2),
    E: fixed(3, 0, 2),
    F: fixed(0, 4, 2),
    M: fixed(0, 0, 1),
    X: fixed(0, 0, 0),
  },
  planes: { base: { triple: ['A', 'B', 'C'] }, side: { triple: ['A', 'B', 'D'] }, cross: { triple: ['A', 'C', 'D'] } },
  sources: {},
  reservedNames: [],
});
interface Case {
  rule: RuleSpec;
  binding: RuleBinding;
  facts: readonly Claim[];
}
const cases: Case[] = [
  { rule: angleRightRatio, binding: { kind: 'angle.right-ratio', at: 'B', a: 'A', b: 'C', right: 'A' }, facts: [orthogonal, ...sides] },
  {
    rule: parallelOnLine,
    binding: { kind: 'parallel.on-line', first: ['A', 'M'], second: ['A', 'D'] },
    facts: [on('A', ['A', 'D']), on('M', ['A', 'D'])],
  },
  {
    rule: perpendicularPlanes,
    binding: { kind: 'perpendicular.planes', first: 'side', second: 'base', line: ['A', 'D'] },
    facts: [
      { kind: 'line-in-plane', line: ['A', 'D'], plane: 'side' },
      { kind: 'line-perp-plane', line: ['A', 'D'], plane: 'base' },
    ],
  },
  {
    rule: perpendicularThree,
    binding: { kind: 'perpendicular.three', point: 'F', projection: 'C', foot: 'A', plane: 'base', line: ['A', 'B'] },
    facts: [
      { kind: 'foot-plane', point: 'F', foot: 'C', plane: 'base' },
      inside('C', 'base'),
      { kind: 'line-in-plane', line: ['A', 'B'], plane: 'base' },
      { kind: 'foot-line', point: 'C', foot: 'A', line: ['A', 'B'] },
    ],
  },
  {
    rule: angleLinearDihedral,
    binding: { kind: 'angle.linear-dihedral', edge: ['A', 'D'], first: 'B', second: 'F', firstFoot: 'A', secondFoot: 'D', translated: 'C' },
    facts: [
      on('A', ['A', 'D']),
      right(['A', 'B'], ['A', 'D']),
      on('D', ['A', 'D']),
      right(['D', 'F'], ['A', 'D']),
      { kind: 'equal-directed-segments', first: ['A', 'C'], second: ['D', 'F'] },
      measured,
    ],
  },
  {
    rule: anglePlanes,
    binding: { kind: 'angle.planes', first: 'side', second: 'cross', edge: ['A', 'D'], firstSide: 'B', secondSide: 'F' },
    facts: [
      inside('A', 'side'),
      inside('D', 'side'),
      inside('A', 'cross'),
      inside('D', 'cross'),
      inside('B', 'side'),
      inside('F', 'cross'),
      { kind: 'angle', target: { kind: 'dihedral', edge: ['A', 'D'], first: 'B', second: 'F' }, value: zeroAngle },
    ],
  },
  {
    rule: parallelPerpendicularTransfer,
    binding: { kind: 'parallel.perpendicular-transfer', first: ['A', 'B'], second: ['D', 'E'], normal: ['A', 'C'] },
    facts: [
      { kind: 'parallel-directions', first: ['A', 'B'], second: ['D', 'E'] },
      orthogonal,
      { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['D', 'E'] },
    ],
  },
  {
    rule: positionDivisionOutside,
    binding: { kind: 'position.division-outside', point: 'M', a: 'A', b: 'D', plane: 'base' },
    facts: [
      { kind: 'division', point: 'M', a: 'A', b: 'D', t: q('1/2') },
      inside('A', 'base'),
      { kind: 'not-in-plane', point: 'D', plane: 'base' },
    ],
  },
  {
    rule: projectionFootPlane,
    binding: { kind: 'projection.foot-plane', point: 'D', foot: 'A', plane: 'base' },
    facts: [inside('A', 'base'), { kind: 'line-perp-plane', line: ['A', 'D'], plane: 'base' }],
  },
  {
    rule: perpendicularPlaneSection,
    binding: { kind: 'perpendicular.plane-section', first: 'side', second: 'base', edge: ['A', 'B'], line: ['A', 'D'], at: 'A' },
    facts: [
      { kind: 'planes-perpendicular', first: 'side', second: 'base' },
      { kind: 'line-in-plane', line: ['A', 'B'], plane: 'side' },
      { kind: 'line-in-plane', line: ['A', 'B'], plane: 'base' },
      { kind: 'line-in-plane', line: ['A', 'D'], plane: 'side' },
      right(['A', 'D'], ['A', 'B']),
      on('A', ['A', 'B']),
      on('A', ['A', 'D']),
      inside('A', 'side'),
    ],
  },
];
function entries(claims: readonly Claim[]) {
  return [...new Map(claims.map((claim) => [factKey(claim), { claim, key: factKey(claim) }])).values()];
}
function collect(c: Case, claims = c.facts, cap = Infinity, world = snapshot) {
  let paid = 0,
    failures = 0;
  const proposals = [
    ...c.rule.boundDiscovery!.propose(
      {
        snapshot: world,
        facts: entries(claims),
        spend() {
          if (paid >= cap) {
            failures++;
            return false;
          }
          paid++;
          return true;
        },
      },
      c.binding,
    ),
  ];
  return { proposals, paid, failures };
}
function old(c: Case, claims: readonly Claim[], world = snapshot) {
  return [...c.rule.propose({ snapshot: world, facts: entries(claims), spend: () => true })].filter(
    (p) => stableKey(p.binding) === stableKey(c.binding),
  );
}
function actual(proposal: RuleProposal, facts: readonly Claim[]) {
  const byKey = new Map(facts.map((claim) => [factKey(claim), claim]));
  return proposal.premises.map((key) => byKey.get(key)!);
}
function replayList(c: Case, premises: readonly Claim[]) {
  const sourceClaims = entries(premises).map((entry) => entry.claim);
  const { id: _id, ...input } = snapshot;
  const world = freezeSnapshot({
    ...input,
    sources: Object.fromEntries(
      sourceClaims.map((claim, i) => [String(i), { claim, origin: { kind: 'carrier' as const, plane: 'base' } }]),
    ),
  });
  // This authority admits exactly the handcrafted fixture, never a product document.
  const authority = { validate: (s: ProofSnapshot) => s.id === world.id };
  const source: RuleSpec = {
    id: 'source.admit',
    revision: 1,
    family: 'definition',
    chapter: 'foundations',
    cost: 0,
    print: 'inline',
    *propose() {},
    check(s, b, p) {
      if (!authority.validate(s) || b.kind !== 'source.admit' || p.length) return null;
      const claim = s.sources[b.source]?.claim;
      return claim && holds(s, claim) ? { outputs: [claim], introduces: [] } : null;
    },
  };
  const sources = sourceClaims.map((claim, i) => application(world, { kind: 'source.admit', source: String(i) }, [], [claim]));
  const references = new Map(sources.map((app) => [factKey(app.outputs[0]), ref(app)]));
  const checked = c.rule.check(world, c.binding, premises)!;
  const app = application(
    world,
    c.binding,
    premises.map((claim) => references.get(factKey(claim))!),
    checked.outputs,
  );
  const graph = candidate([...sources, app]);
  expect(
    replay(world, graph.candidate, graph.store, [source, c.rule], undefined, authority, {
      context: { chapter: 'polyhedra', method: 'synthetic', allowBeyondSyllabus: false },
    }).ok,
  ).toBe(true);
}

describe('direction lane certified finite-demand discovery', () => {
  for (const c of cases) {
    it(`${c.rule.id}: preserves old ordered lists on every small fact subset and replays every distinct selection`, () => {
      const unrelated = on('B', ['A', 'B']);
      const union = [...c.facts, unrelated];
      const shapes = new Set(c.facts.map(factShape));
      const replayed = new Set<string>();
      let acceptedOld = 0;
      for (let mask = 0; mask < 2 ** union.length; mask++) {
        const full = union.filter((_, i) => (mask & (1 << i)) !== 0);
        const local = full.filter((claim) => shapes.has(factShape(claim)));
        for (const ordered of [full, [...full].reverse()]) {
          const proposals = collect(c, local).proposals;
          const lists = new Set(proposals.map((p) => stableKey(p.premises)));
          for (const p of old(c, ordered)) {
            if (!c.rule.check(snapshot, p.binding, actual(p, full))) continue;
            if (!p.premises.every((key) => local.some((claim) => factKey(claim) === key))) continue;
            acceptedOld++;
            expect(lists.has(stableKey(p.premises))).toBe(true);
          }
          for (const p of proposals) {
            const premises = actual(p, local);
            expect(c.rule.check(snapshot, p.binding, premises)).not.toBeNull();
            const key = stableKey(p.premises);
            if (!replayed.has(key)) {
              replayList(c, premises);
              replayed.add(key);
            }
          }
        }
      }
      expect(acceptedOld).toBeGreaterThan(0);
      expect(replayed.size).toBeGreaterThan(0);
    });
    it(`${c.rule.id}: removes every critical actual premise and stops exactly at every budget boundary`, () => {
      const complete = collect(c);
      expect(complete.proposals.length).toBeGreaterThan(0);
      for (const p of complete.proposals) {
        for (const key of new Set(p.premises)) {
          const reduced = c.facts.filter((claim) => factKey(claim) !== key);
          expect(collect(c, reduced).proposals).not.toContainEqual(p);
          expect(
            c.rule.check(
              snapshot,
              c.binding,
              actual(p, c.facts).filter((claim) => factKey(claim) !== key),
            ),
          ).toBeNull();
        }
      }
      for (let cap = 0; cap <= complete.paid; cap++) {
        const limited = collect(c, c.facts, cap);
        expect(limited.paid).toBe(cap);
        expect(limited.failures).toBe(cap < complete.paid ? 1 : 0);
        expect(limited.proposals).toEqual(complete.proposals.slice(0, limited.proposals.length));
      }
      const { id: _id, ...input } = snapshot;
      const collapsed = freezeSnapshot({
        ...input,
        points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, fixed(0, 0, 0)])),
      });
      expect(collect(c, c.facts, Infinity, collapsed).proposals).toEqual([]);
    });
  }

  it('keeps the right-triangle side pairs that are not the two legs of an arctg answer, and both compatible direction witnesses', () => {
    // The angle at B of the 3-4-5 triangle is written arctg(4/3): its two legs are read by `angle.right-tangent`.
    expect(collect(cases[0]).proposals.map((p) => p.premises)).toEqual(
      [
        [orthogonal, sides[0], sides[2]],
        [orthogonal, sides[1], sides[2]],
      ].map((list) => list.map(factKey)),
    );
    expect(collect(cases[6]).proposals).toHaveLength(2);
    expect(new Set(old(cases[6], cases[6].facts).map((p) => stableKey(p.premises))).size).toBe(1);
  });

  it('retains the authored division witness in either orientation and rejects endpoint exclusions', () => {
    const c = cases[7];
    for (const [a, b, t] of [
      ['A', 'D', '1/2'],
      ['D', 'A', '1/2'],
    ] as const) {
      const division: Claim = { kind: 'division', point: 'M', a, b, t: q(t) };
      const facts = [division, ...c.facts.slice(1)];
      const p = collect(c, facts).proposals[0];
      expect(p.premises[0]).toBe(factKey(division));
      expect(c.rule.check(snapshot, c.binding, actual(p, facts))).not.toBeNull();
    }
    for (const [a, b, t] of [
      ['A', 'D', '0'],
      ['D', 'A', '1'],
    ] as const)
      expect(collect(c, [{ kind: 'division', point: 'M', a, b, t: q(t) }, ...c.facts.slice(1)]).proposals).toEqual([]);
  });

  it('preserves the same-foot list, edge reversal, and distinct-plane and side guards', () => {
    const c = cases[4];
    if (c.binding.kind !== 'angle.linear-dihedral') throw Error('Expected dihedral');
    const same: Case = {
      ...c,
      binding: { ...c.binding, second: 'C', secondFoot: 'A', translated: 'C' },
      facts: [on('A', ['A', 'D']), right(['A', 'B'], ['A', 'D']), right(['A', 'C'], ['A', 'D']), measured],
    };
    const p = collect(same).proposals[0];
    expect(p.premises).toHaveLength(5);
    expect(same.rule.check(snapshot, same.binding, actual(p, same.facts))).not.toBeNull();
    replayList(same, actual(p, same.facts));
    const reversed: Case = { ...c, binding: { ...c.binding, edge: ['D', 'A'] } };
    const reverse = collect(reversed).proposals[0];
    expect(reversed.rule.check(snapshot, reversed.binding, actual(reverse, reversed.facts))).not.toBeNull();
    replayList(reversed, actual(reverse, reversed.facts));
    const planes = cases[5];
    if (planes.binding.kind !== 'angle.planes') throw Error('Expected planes');
    expect(collect({ ...planes, binding: { ...planes.binding, second: 'side' } }).proposals).toEqual([]);
    expect(collect({ ...planes, binding: { ...planes.binding, firstSide: 'M' } }).proposals).toEqual([]);
    const perpendicular = cases[2];
    if (perpendicular.binding.kind !== 'perpendicular.planes') throw Error('Expected perpendicular planes');
    expect(collect({ ...perpendicular, binding: { ...perpendicular.binding, second: 'side' } }).proposals).toEqual([]);
  });

  it('does not treat numeric truth or a false typed premise as established proof', () => {
    for (const c of cases) expect(collect(c, []).proposals).toEqual([]);
    const c = cases[0];
    const falseMetric: Claim = { kind: 'length-sq', segment: ['A', 'B'], value: q('8') };
    const facts = [orthogonal, falseMetric, ...sides.slice(1)];
    const proposals = collect(c, facts).proposals;
    const affected = proposals.filter((p) => p.premises.includes(factKey(falseMetric)));
    // The pair of the two legs is read by `angle.right-tangent`, so the rule proposes the other pairs only.
    expect(affected).toHaveLength(1);
    for (const p of affected) expect(c.rule.check(snapshot, p.binding, actual(p, facts))).toBeNull();
  });

  it('retains fallback for unmetered source admission and preserves the plane-section membership guard', () => {
    expect(positionNativeOutside.boundDiscovery).toBeUndefined();
    const section = cases[9];
    const membership = inside('A', 'side');
    const reduced = section.facts.filter((claim) => factKey(claim) !== factKey(membership));
    expect(collect(section).proposals).toHaveLength(1);
    expect(collect(section).proposals[0].premises).not.toContain(factKey(membership));
    expect(collect(section, reduced).proposals).toEqual([]);
    expect(old(section, reduced)).toEqual([]);
    const scene = templateScene('cube', { a: '2' });
    const world = createFigureSnapshot(scene, [], { base: { triple: ['A', 'B', 'C'] } }, {})!;
    const binding: RuleBinding = { kind: 'position.native-outside', point: 'A1', plane: 'base', face: ['A', 'B', 'C', 'D'] };
    expect(positionNativeOutside.check(world, binding, [])).not.toBeNull();
    const { id: _id, ...input } = world;
    expect(positionNativeOutside.check(freezeSnapshot({ ...input, admission: undefined }), binding, [])).toBeNull();
    expect(positionNativeOutside.check(world, { ...binding, point: 'A' }, [])).toBeNull();
    expect(positionNativeOutside.check(world, { ...binding, face: ['A', 'B', 'C'] }, [])).toBeNull();
  });
});
