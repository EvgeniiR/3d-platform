import { describe, expect, it } from 'vitest';
import { applicationId, factKey, freezeSnapshot, immutable } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Application, Claim, EvidenceRef, PointRecord, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { parseExact } from '../../math/parse';
import { distanceParallelLine, distanceEqualTransfer, projectionFootPlane, distanceFromFoot } from './projection';

const n = parseExact;
function fixture(t = '1/2', height = '4') {
  const fixed = (x: string, y: string, z: string): PointRecord => ({
    origin: 'given',
    definition: { kind: 'fixed', position: { x: n(x), y: n(y), z: n(z) } },
  });
  return freezeSnapshot({
    points: {
      A: fixed('0', '0', '0'),
      B: fixed('6', '0', '0'),
      D: fixed('0', '3', '0'),
      P: fixed('0', '0', height),
      Q: fixed('6', '0', height),
      X: fixed('0', '0', '0'),
      M: { origin: 'given', definition: { kind: 'division', a: 'P', b: 'Q', t: n(t) } },
    },
    planes: { base: { triple: ['A', 'B', 'D'] } },
    sources: {},
    reservedNames: [],
  });
}
function checked(rule: RuleSpec, snapshot: ProofSnapshot, binding: RuleBinding, premises: readonly Claim[]) {
  const output = rule.check(snapshot, binding, premises);
  expect(output).not.toBeNull();
  output!.outputs.forEach((claim) => expect(holds(snapshot, claim)).toBe(true));
  premises.forEach((_claim, index) =>
    expect(
      rule.check(
        snapshot,
        binding,
        premises.filter((_entry, at) => at !== index),
      ),
      `missing ${index}`,
    ).toBeNull(),
  );
  return output!.outputs;
}
const parallelBinding: RuleBinding = {
  kind: 'distance.parallel-line',
  point: 'P',
  other: 'M',
  line: ['P', 'Q'],
  carrier: ['A', 'B'],
  plane: 'base',
};
const parallelPremises: Claim[] = [
  { kind: 'on-line', point: 'P', line: ['P', 'Q'] },
  { kind: 'on-line', point: 'M', line: ['P', 'Q'] },
  { kind: 'parallel-directions', first: ['A', 'B'], second: ['Q', 'P'] },
  { kind: 'line-in-plane', line: ['B', 'A'], plane: 'base' },
];

describe('point-plane projection and distance transport', () => {
  it('independently replays the exact equality and measurement producers', () => {
    const { id: _id, ...input } = fixture();
    const snapshot = freezeSnapshot({
      ...input,
      sources: {
        equality: {
          claim: { kind: 'equal-plane-distances', first: 'P', second: 'M', plane: 'base' },
          origin: { kind: 'carrier', plane: 'base' },
        },
        measurement: {
          claim: { kind: 'distance-sq', point: 'M', plane: 'base', value: n('16') },
          origin: { kind: 'carrier', plane: 'base' },
        },
      },
    });
    // This authority admits only this closed unit fixture, never a production Scene.
    const authority = { validate: (candidate: ProofSnapshot) => candidate.id === snapshot.id };
    const sourceRule: RuleSpec = {
      id: 'source.admit',
      revision: 1,
      family: 'definition',
      chapter: 'foundations',
      cost: 0,
      print: 'inline',
      *propose() {},
      check(candidate, binding, premises) {
        if (!authority.validate(candidate) || binding.kind !== 'source.admit' || premises.length) return null;
        const source = candidate.sources[binding.source];
        return source && holds(candidate, source.claim) ? { outputs: [source.claim], introduces: [] } : null;
      },
    };
    const application = (rule: RuleSpec, binding: RuleBinding, premises: readonly EvidenceRef[], claims: readonly Claim[]): Application => {
      const checked = rule.check(snapshot, binding, claims);
      expect(checked).not.toBeNull();
      const data = { snapshot: snapshot.id, rule: rule.id, revision: 1 as const, binding, premises, ...checked! };
      return immutable({ ...data, id: applicationId(data) });
    };
    const equality = application(sourceRule, { kind: 'source.admit', source: 'equality' }, [], []);
    const measurement = application(sourceRule, { kind: 'source.admit', source: 'measurement' }, [], []);
    const evidence = (app: Application): EvidenceRef => ({ app: app.id, output: 0, fact: factKey(app.outputs[0]) });
    const root = application(
      distanceEqualTransfer,
      { kind: 'distance.equal-transfer', point: 'P', other: 'M', plane: 'base' },
      [evidence(equality), evidence(measurement)],
      [equality.outputs[0], measurement.outputs[0]],
    );
    const candidate = { root: evidence(root), applications: [root.id, equality.id, measurement.id] };
    const store = Object.fromEntries([root, equality, measurement].map((app) => [app.id, app]));
    const rules = [sourceRule, distanceEqualTransfer];
    const options = {
      context: { chapter: 'perpendicularity' as const, method: 'synthetic' as const, allowBeyondSyllabus: false as const },
    };
    const checked = replay(snapshot, candidate, store, rules, undefined, authority, options);
    expect(checked.ok).toBe(true);
    if (checked.ok) {
      expect(checked.proof.applications.map((app) => app.id).sort()).toEqual([root.id, equality.id, measurement.id].sort());
      expect(checked.proof.applications.find((app) => app.id === root.id)!.premises).toEqual([evidence(equality), evidence(measurement)]);
      expect(checked.proof.cost).toBe(1);
    }
    for (const missing of [equality, measurement]) {
      const incomplete = { ...store };
      delete incomplete[missing.id];
      expect(replay(snapshot, candidate, incomplete, rules, undefined, authority, options).ok).toBe(false);
    }
  });
  it('transports equal distances at endpoints and outside the segment without a side assumption', () => {
    for (const t of ['-7/2', '-1', '0', '1/3', '1', '2', 'sqrt(2)'])
      for (const height of ['4', '-4', 'sqrt(3)']) {
        const snapshot = fixture(t, height);
        const [equality] = checked(distanceParallelLine, snapshot, parallelBinding, parallelPremises);
        expect(equality).toEqual({ kind: 'equal-plane-distances', first: 'P', second: 'M', plane: 'base' });
        const value = n(height === 'sqrt(3)' ? '3' : '16');
        checked(distanceEqualTransfer, snapshot, { kind: 'distance.equal-transfer', point: 'P', other: 'M', plane: 'base' }, [
          equality,
          { kind: 'distance-sq', point: 'M', plane: 'base', value },
        ]);
        checked(distanceEqualTransfer, snapshot, { kind: 'distance.equal-transfer', point: 'M', other: 'P', plane: 'base' }, [
          equality,
          { kind: 'distance-sq', point: 'P', plane: 'base', value },
        ]);
      }
  });
  it('admits a line contained in the plane and derives only equal distances', () => {
    const snapshot = fixture('1/2', '0');
    const [equality] = checked(distanceParallelLine, snapshot, parallelBinding, parallelPremises);
    expect(equality.kind).toBe('equal-plane-distances');
    expect(
      checked(distanceEqualTransfer, snapshot, { kind: 'distance.equal-transfer', point: 'P', other: 'M', plane: 'base' }, [
        equality,
        { kind: 'distance-sq', point: 'M', plane: 'base', value: n('0') },
      ]),
    ).toEqual([{ kind: 'distance-sq', point: 'P', plane: 'base', value: n('0') }]);
  });
  it('uses directed translations as parallel evidence without dropping incidence premises', () => {
    const snapshot = fixture();
    checked(distanceParallelLine, snapshot, parallelBinding, [
      ...parallelPremises.slice(0, 2),
      { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['P', 'Q'] },
      parallelPremises[3],
    ]);
    expect(holds(snapshot, { kind: 'equal-plane-distances', first: 'P', second: 'Q', plane: 'base' })).toBe(true);
    expect(distanceParallelLine.check(snapshot, { ...parallelBinding, other: 'Q' }, parallelPremises)).toBeNull();
  });
  it('requires a proved foot and supporting length rather than a coordinate foot', () => {
    const snapshot = fixture();
    const binding: RuleBinding = { kind: 'projection.foot-plane', point: 'P', plane: 'base', foot: 'A' };
    expect([
      ...projectionFootPlane.backward!({
        snapshot,
        goal: { kind: 'foot-plane', point: 'P', plane: 'base', foot: 'A' },
        points: Object.keys(snapshot.points),
        spend: () => true,
      }),
    ]).toEqual([
      {
        binding,
        premises: [
          { kind: 'in-plane', point: 'A', plane: 'base' },
          { kind: 'line-perp-plane', line: ['A', 'P'], plane: 'base' },
        ],
        conditions: [],
      },
    ]);
    const [foot] = checked(projectionFootPlane, snapshot, binding, [
      { kind: 'in-plane', point: 'A', plane: 'base' },
      { kind: 'line-perp-plane', line: ['A', 'P'], plane: 'base' },
    ]);
    const metric: Claim = { kind: 'length-sq', segment: ['A', 'P'], value: n('16') };
    checked(distanceFromFoot, snapshot, { ...binding, kind: 'distance.from-foot' }, [foot, metric]);
    expect(holds(snapshot, foot)).toBe(true);
    expect(projectionFootPlane.check(snapshot, binding, [])).toBeNull();
    for (const value of ['0', '-16', '17'])
      expect(
        distanceFromFoot.check(snapshot, { ...binding, kind: 'distance.from-foot' }, [foot, { ...metric, value: n(value) }]),
      ).toBeNull();
  });
  it('keeps coincident point names and registered plane identities distinct', () => {
    const snapshot = fixture();
    const perpendicular: Claim = { kind: 'line-perp-plane', line: ['P', 'X'], plane: 'base' };
    const binding: RuleBinding = { kind: 'projection.foot-plane', point: 'P', foot: 'X', plane: 'base' };
    expect(holds(snapshot, { kind: 'foot-plane', point: 'P', foot: 'X', plane: 'base' })).toBe(true);
    expect(projectionFootPlane.check(snapshot, binding, [{ kind: 'in-plane', point: 'A', plane: 'base' }, perpendicular])).toBeNull();
    expect(checked(projectionFootPlane, snapshot, binding, [{ kind: 'in-plane', point: 'X', plane: 'base' }, perpendicular])).toEqual([
      { kind: 'foot-plane', point: 'P', foot: 'X', plane: 'base' },
    ]);
    const { id: _id, ...input } = snapshot;
    const alias = freezeSnapshot({ ...input, planes: { ...snapshot.planes, alias: snapshot.planes.base } });
    const equality: Claim = { kind: 'equal-plane-distances', first: 'P', second: 'M', plane: 'base' };
    expect(
      distanceEqualTransfer.check(alias, { kind: 'distance.equal-transfer', point: 'P', other: 'M', plane: 'base' }, [
        equality,
        { kind: 'distance-sq', point: 'M', plane: 'alias', value: n('16') },
      ]),
    ).toBeNull();
  });
  it('does not depend on the order of a plane defining triple', () => {
    const { id: _id, ...input } = fixture();
    for (const triple of [
      ['A', 'B', 'D'],
      ['A', 'D', 'B'],
      ['B', 'A', 'D'],
      ['B', 'D', 'A'],
      ['D', 'A', 'B'],
      ['D', 'B', 'A'],
    ] as const) {
      const snapshot = freezeSnapshot({ ...input, planes: { base: { triple } } });
      checked(distanceParallelLine, snapshot, parallelBinding, parallelPremises);
      checked(projectionFootPlane, snapshot, { kind: 'projection.foot-plane', point: 'P', foot: 'A', plane: 'base' }, [
        { kind: 'in-plane', point: 'A', plane: 'base' },
        { kind: 'line-perp-plane', line: ['P', 'A'], plane: 'base' },
      ]);
    }
  });
  it('rejects malformed or degenerate carriers and a distance supplied for another point', () => {
    const snapshot = fixture();
    expect(distanceParallelLine.check(snapshot, { ...parallelBinding, carrier: ['A', 'X'] }, parallelPremises)).toBeNull();
    expect(distanceParallelLine.check(snapshot, { ...parallelBinding, plane: 'missing' }, parallelPremises)).toBeNull();
    const { id: _id, ...input } = snapshot;
    const bad = freezeSnapshot({ ...input, planes: { base: { triple: ['A', 'X', 'B'] } } });
    expect(distanceParallelLine.check(bad, parallelBinding, parallelPremises)).toBeNull();
    expect(
      projectionFootPlane.check(snapshot, { kind: 'projection.foot-plane', point: 'A', foot: 'X', plane: 'base' }, [
        { kind: 'in-plane', point: 'X', plane: 'base' },
        { kind: 'line-perp-plane', line: ['A', 'X'], plane: 'base' },
      ]),
    ).toBeNull();
    expect(
      distanceEqualTransfer.check(snapshot, { kind: 'distance.equal-transfer', point: 'P', other: 'M', plane: 'base' }, [
        { kind: 'equal-plane-distances', first: 'P', second: 'M', plane: 'base' },
        { kind: 'distance-sq', point: 'Q', plane: 'base', value: n('16') },
      ]),
    ).toBeNull();
  });
  it('charges fact indexing and joins, and retains each concrete premise key', () => {
    const snapshot = fixture();
    const facts: Claim[] = [
      ...parallelPremises,
      { kind: 'equal-plane-distances', first: 'P', second: 'M', plane: 'base' },
      { kind: 'distance-sq', point: 'M', plane: 'base', value: n('16') },
      { kind: 'in-plane', point: 'A', plane: 'base' },
      { kind: 'line-perp-plane', line: ['A', 'P'], plane: 'base' },
      { kind: 'foot-plane', point: 'P', foot: 'A', plane: 'base' },
      { kind: 'length-sq', segment: ['P', 'A'], value: n('16') },
    ];
    for (const rule of [distanceParallelLine, distanceEqualTransfer, projectionFootPlane, distanceFromFoot]) {
      let charges = 0;
      const entries = facts.map((claim) => ({ key: factKey(claim), claim }));
      const proposals = [
        ...rule.propose({
          snapshot,
          facts: entries,
          spend: () => {
            charges++;
            return true;
          },
        }),
      ];
      expect(proposals.length).toBeGreaterThan(0);
      expect(charges).toBeGreaterThan(facts.length);
      proposals.forEach((proposal) =>
        expect(
          rule.check(
            snapshot,
            proposal.binding,
            proposal.premises.map((key) => entries.find((entry) => entry.key === key)!.claim),
          ),
        ).not.toBeNull(),
      );
      for (const cap of [0, 1, facts.length]) {
        let used = 0;
        expect([...rule.propose({ snapshot, facts: entries, spend: () => ++used <= cap })]).toEqual([]);
        expect(used).toBe(cap + 1);
      }
    }
  });
});

it('enumerates exact ordered parallel-distance ports independently of incidence arrival order', () => {
  const snapshot = fixture(),
    line = ['P', 'Q'] as const,
    carrier = ['A', 'B'] as const;
  const facts: Claim[] = [
    { kind: 'on-line', point: 'M', line },
    { kind: 'parallel-directions', first: line, second: carrier },
    { kind: 'line-in-plane', line: carrier, plane: 'base' },
    { kind: 'on-line', point: 'P', line },
    { kind: 'equal-directed-segments', first: line, second: carrier },
  ];
  for (const ordered of [facts, [...facts].reverse()])
    for (const [point, other] of [
      ['P', 'M'],
      ['M', 'P'],
    ]) {
      const binding = { kind: 'distance.parallel-line', point, other, line, carrier, plane: 'base' } as const;
      const proposals = [
        ...distanceParallelLine.boundDiscovery!.propose(
          { snapshot, facts: ordered.map((claim) => ({ claim, key: factKey(claim) })), spend: () => true },
          binding,
        ),
      ];
      expect(proposals).toHaveLength(2);
      for (const proposal of proposals) {
        const premises = proposal.premises.map((key) => facts.find((claim) => factKey(claim) === key)!);
        expect(premises[0]).toEqual({ kind: 'on-line', point, line });
        expect(premises[1]).toEqual({ kind: 'on-line', point: other, line });
        checked(distanceParallelLine, snapshot, binding, premises);
      }
      const missing = ordered.filter((claim) => claim.kind !== 'on-line' || claim.point !== point);
      expect([
        ...distanceParallelLine.boundDiscovery!.propose(
          { snapshot, facts: missing.map((claim) => ({ claim, key: factKey(claim) })), spend: () => true },
          binding,
        ),
      ]).toEqual([]);
    }
});
