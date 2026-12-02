/** Same-carrier target roles consume actual checked shares, including late exterior and endpoint facts. */
import { expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radMul, radSquare, radSub } from '../../math/rad';
import { v3 } from '../../math/vec3';
import { factKey, freezeSnapshot } from '../claim/identity';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim, PointRecord, ProofSnapshot, RuleSpec } from '../claim/types';
import { metricDivisionPair } from './divisionPair';

const context = { chapter: 'planimetry', method: 'synthetic', allowBeyondSyllabus: false } as const;
const source: RuleSpec = {
  id: 'source.admit',
  revision: 1,
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  print: 'inline',
  *propose(view) {
    for (const source of Object.keys(view.snapshot.sources).sort()) {
      if (!view.spend()) return;
      yield { binding: { kind: 'source.admit', source }, premises: [] };
    }
  },
  check(snapshot, binding, premises) {
    if (binding.kind !== 'source.admit' || premises.length) return null;
    const entry = snapshot.sources[binding.source];
    return entry && holds(snapshot, entry.claim) ? { outputs: [entry.claim], introduces: [] } : null;
  },
};
function fixture(t = '-1/2', u = '3/2', scale = '2', endpoint = false) {
  const fixed = (x: string): PointRecord => ({ origin: 'given', definition: { kind: 'fixed', position: v3(q(x), q('0'), q('0')) } });
  const first = endpoint ? 'A' : 'E',
    second = 'F';
  const premises: Claim[] = [
    endpoint ? { kind: 'on-line', point: 'A', line: ['B', 'A'] } : { kind: 'division', point: 'E', a: 'A', b: 'B', t: q(t) },
    { kind: 'division', point: 'F', a: 'B', b: 'A', t: radSub(q('1'), q(u)) },
    { kind: 'length-sq', segment: ['B', 'A'], value: radSquare(q(scale)) },
  ];
  const snapshot = freezeSnapshot({
    points: {
      A: fixed('0'),
      B: fixed(scale),
      E: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'B', t: q(t) } },
      F: { origin: 'given', definition: { kind: 'division', a: 'B', b: 'A', t: radSub(q('1'), q(u)) } },
    },
    planes: {},
    reservedNames: [],
    sources: Object.fromEntries(
      premises.map((claim, at) => [String(at), { claim, origin: { kind: 'template' as const, clause: 'test-stated-premise' } }]),
    ),
  });
  const authority = { validate: (actual: ProofSnapshot) => actual.id === snapshot.id };
  const expected: Claim = {
    kind: 'length-sq',
    segment: [first, second],
    value: radSquare(radMul(radSub(q(endpoint ? '0' : t), q(u)), q(scale))),
  };
  return { snapshot, authority, premises, expected, goal: { kind: 'length-sq' as const, segment: [first, second] as const } };
}

it.each([
  ['-1/2', '3/2', '2', false],
  ['-1/2', '3/2', '2', true],
  ['-1/2', '3/2', 'sqrt(2)/3', false],
  ['1/3', '2/3', '3/2', false],
  ['2', '-1', '1/2', false],
] as const)('closes the ordinary original pair at shares %s/%s and scale %s (native endpoint %s)', (t, u, scale, endpoint) => {
  const f = fixture(t, u, scale, endpoint),
    rules = [source, metricDivisionPair];
  const result = solveOrdinaryFixture({
    snapshot: f.snapshot,
    authority: f.authority,
    context,
    rules,
    root: f.goal,
    goal: (claim) => factKey(claim) === factKey(f.expected),
  });
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.reason);
  expect(result.proof.cost).toBe(1);
  const pair = result.proof.applications.find((application) => application.rule === 'metric.division-pair')!;
  const archive = new Map(result.proof.applications.map((application) => [application.id, application]));
  expect(pair.premises.map((port) => archive.get(port.app)!.outputs[port.output])).toEqual(f.premises);
  expect(pair.outputs).toEqual([f.expected]);
  expect(replayOrdinaryAcyclicProgram(result.snapshot, result.candidate, result.store, rules, undefined, f.authority, { context }).ok).toBe(
    true,
  );
  const original = f.premises;
  for (let at = 0; at < original.length; at++)
    expect(
      metricDivisionPair.check(
        result.snapshot,
        pair.binding,
        original.filter((_claim, index) => index !== at),
      ),
    ).toBeNull();
  for (const application of result.proof.applications.filter((application) => application.rule === 'source.admit'))
    expect(
      replayOrdinaryAcyclicProgram(
        result.snapshot,
        { ...result.candidate, applications: result.candidate.applications.filter((id) => id !== application.id) },
        result.store,
        rules,
        undefined,
        f.authority,
        { context },
      ).ok,
    ).toBe(false);
});

it('proposes only the two actual located ports and an open base length, subscribing to both original location kinds', () => {
  for (const endpoint of [false, true]) {
    const f = fixture('-1/2', '3/2', '2', endpoint),
      reads: string[] = [];
    const rows = (facts: Claim[], budget = Infinity) => {
      let spent = 0;
      const obligations = [
        ...metricDivisionPair.backward!({
          snapshot: f.snapshot,
          goal: f.goal,
          points: Object.keys(f.snapshot.points),
          factsOfKind: (kind) => {
            reads.push(kind);
            return facts.filter((claim) => claim.kind === kind);
          },
          spend: () => ++spent <= budget,
        }),
      ];
      expect(spent).toBeLessThanOrEqual(budget + 1);
      return obligations;
    };
    const found = rows(f.premises.slice(0, 2));
    expect(found).toHaveLength(1);
    expect(found[0].premises).toEqual([...f.premises.slice(0, 2), { kind: 'length-sq', segment: ['A', 'B'] }]);
    expect(rows([])).toEqual([]);
    expect(rows([f.premises[0]])).toEqual([]);
    expect(rows([f.premises[1]])).toEqual([]);
    for (const budget of [0, 1, 3, 6]) rows(f.premises, budget);
    expect(new Set(reads)).toEqual(new Set(['division', 'on-line']));
    expect(metricDivisionPair.theorem?.backwardFacts).toEqual(['division', 'on-line']);
  }
});
