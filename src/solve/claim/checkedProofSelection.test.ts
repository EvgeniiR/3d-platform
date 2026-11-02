import { expect, it } from 'vitest';
import { radEq } from '../../math/rad';
import { pointPlaneMethodPolicy } from '../pointPlane/pointPlaneMethodPolicy';
import { application, candidate, fixtureAuthority, GOAL, graphRule, q, R, ref, SHARED, source, world, X, Y } from './core.testSupport';
import type { CompetitionAttempt, CompetitionPlan } from './competition';
import { finalizeCompetition } from './competitionPolicy';
import { applicationShape, auxiliaryId, factKey, freezeSnapshot, stableKey } from './identity';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { proofSemanticSignature } from './proofQuality';
import { buildRenderPlan } from './render';
import { replayOrdinaryAcyclicProgram, searchLimits } from './replay';
import type { Application, Claim, ProofSnapshot, ReplayedProof, RuleBinding, RuleRegistry, RuleSpec } from './types';

const x: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
const y: RuleBinding = { kind: 'metric.right-triangle-altitude', at: 'A', a: 'B', b: 'D', foot: 'A' };
const finish: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
const goalPolicy = {
  id: 'exact-requested-distance',
  accept: (_snapshot: ProofSnapshot, proof: ReplayedProof) => proof.root.fact === factKey(GOAL),
};
function check(snapshot: ProofSnapshot, applications: readonly Application[], rules: RuleRegistry): ReplayedProof {
  const wire = candidate([...applications]);
  const checked = replayOrdinaryAcyclicProgram(snapshot, wire.candidate, wire.store, rules, {}, fixtureAuthority, { context, goalPolicy });
  if (!checked.ok) throw Error(checked.error);
  return checked.proof;
}
function select(snapshot: ProofSnapshot, rules: RuleRegistry, proofs: readonly ReplayedProof[]) {
  const plan: CompetitionPlan = {
    id: 'retained-original-pool',
    snapshot,
    rules,
    goal: (claim) => factKey(claim) === factKey(GOAL),
    goalPolicy,
  };
  const attempts: CompetitionAttempt[] = proofs.map((proof) => ({
    id: plan.id,
    allocatedLimits: searchLimits(),
    found: {
      status: 'proved',
      candidate: { root: proof.root, applications: proof.applications.map((app) => app.id) },
      store: Object.fromEntries(proof.applications.map((app) => [app.id, app])),
      proof,
      renderPlan: buildRenderPlan(snapshot, proof, rules),
      search: 'bounded',
      stats: {
        proposals: 0,
        combinations: 0,
        expansions: 0,
        goals: 1,
        applications: proof.applications.length,
        facts: proof.applications.reduce((sum, app) => sum + app.outputs.length, 0),
        discarded: 0,
        caps: [],
        pruned: [],
      },
    },
  }));
  const result = finalizeCompetition(
    {
      plans: [plan],
      context,
      authority: fixtureAuthority,
      registry: rules,
      renderPolicy: { id: 'original-applications', split: (block) => block.applications.map((app) => [app.id]) },
      readValue: (_plan, claim) => (claim.kind === 'distance-sq' ? claim.value : null),
      equalValues: radEq,
    },
    {
      plans: [plan],
      context,
      attempts,
      candidates: {
        available: proofs.length,
        attempted: proofs.length,
        completed: proofs.length,
        capHit: true,
        },
    },
  );
  if (result.status !== 'proved') throw Error(result.status);
  return result;
}

it('ranks equal-quality original premise wirings independently of pool order and unused opaque definitions', () => {
  const base = world(),
    { id: _id, ...data } = base;
  const extra = { kind: 'midpoint' as const, a: 'A', b: 'D' };
  const snapshots = [
    base,
    freezeSnapshot({
      ...data,
      points: {
        ...Object.fromEntries(Object.entries(base.points).reverse()),
        [auxiliaryId(extra)]: { origin: 'auxiliary', definition: extra },
      },
      reservedNames: ['unused-name'],
    }),
  ];
  let selected: string | undefined;
  for (const snapshot of snapshots) {
    const root: RuleSpec = {
      ...graphRule(finish, [X, Y], [GOAL]),
      check(_snapshot, binding, premises) {
        return stableKey(binding) === stableKey(finish) && stableKey(premises.map(factKey).sort()) === stableKey([X, Y].map(factKey).sort())
          ? { outputs: [GOAL], introduces: [] }
          : null;
      },
    };
    const rules = [source(), graphRule(x, [R], [X]), graphRule(y, [R], [Y]), root];
    const seed = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]),
      one = application(snapshot, x, [ref(seed)], [X]),
      two = application(snapshot, y, [ref(seed)], [Y]);
    const roots = [
      [ref(one), ref(two)],
      [ref(two), ref(one)],
    ].map((premises) => application(snapshot, finish, premises, [GOAL]));
    expect(applicationShape(roots[0])).toBe(applicationShape(roots[1]));
    const proofs = roots.map((root) => check(snapshot, [seed, one, two, root], rules));
    expect(proofSemanticSignature(proofs[0])).not.toBe(proofSemanticSignature(proofs[1]));
    for (const order of [proofs, [...proofs].reverse()]) {
      const result = select(snapshot, [...rules].reverse(), order);
      const signature = proofSemanticSignature(result.proof);
      selected ??= signature;
      expect(signature).toBe(selected);
      expect(result.search).toBe('bounded');
    }
  }
});

it('prefers less actual helper geometry at equal theorem cost without using printed block count', () => {
  const snapshot = world();
  const shared: RuleBinding = { kind: 'square.centre', square: ['A', 'B', 'C', 'D'], centre: 'A' },
    fromX: RuleBinding = { kind: 'incidence.affine', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } },
    fromY: RuleBinding = { kind: 'incidence.line-in-plane', line: ['A', 'B'], plane: 'base' };
  const rules = [
    source(),
    graphRule(x, [R], [X], 3, 'step'),
    graphRule(y, [R], [Y], 3, 'step'),
    graphRule(shared, [R], [SHARED], 6, 'step'),
    graphRule(fromX, [SHARED], [X]),
    graphRule(fromY, [SHARED], [Y]),
    graphRule(finish, [X, Y], [GOAL]),
  ];
  const seed = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]),
    directX = application(snapshot, x, [ref(seed)], [X]),
    directY = application(snapshot, y, [ref(seed)], [Y]),
    lemma = application(snapshot, shared, [ref(seed)], [SHARED]),
    sharedX = application(snapshot, fromX, [ref(lemma)], [X]),
    sharedY = application(snapshot, fromY, [ref(lemma)], [Y]);
  const direct = check(snapshot, [seed, directX, directY, application(snapshot, finish, [ref(directX), ref(directY)], [GOAL])], rules);
  const reused = check(
    snapshot,
    [seed, lemma, sharedX, sharedY, application(snapshot, finish, [ref(sharedX), ref(sharedY)], [GOAL])],
    rules,
  );
  expect(direct.quality!.theoremCost).toBe(reused.quality!.theoremCost);
  expect(buildRenderPlan(snapshot, direct, rules).blocks.length).toBeGreaterThan(buildRenderPlan(snapshot, reused, rules).blocks.length);
  expect(direct.quality!.auxiliaryLines).toBeLessThan(reused.quality!.auxiliaryLines);
  for (const proofs of [
    [direct, reused],
    [reused, direct],
  ])
    expect(select(snapshot, rules, proofs).proof.root).toEqual(direct.root);
});

it('audits the actually consumed volume producer despite a reachable independent same-key sibling', () => {
  const snapshot = freezeSnapshot({ ...world(), planes: { ...world().planes, lateral: { triple: ['A', 'C', 'D'] } } });
  const volume: Claim = { kind: 'tetra-volume-sq', tetra: ['A', 'B', 'C', 'D'], value: q('1/36') },
    area: Claim = { kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'], value: q('1/4') };
  const independent: RuleBinding = {
      kind: 'volume.base-height',
      tetra: ['A', 'B', 'C', 'D'],
      apex: 'B',
      base: ['A', 'C', 'D'],
      basePlane: 'lateral',
      foot: 'A',
    },
    dependent: RuleBinding = { ...independent, apex: 'D', base: ['A', 'B', 'C'], basePlane: 'base' };
  // Registered fixture rules isolate the real method policy's producer audit, not the volume theorem's hypotheses.
  const volumes: RuleSpec = {
    ...graphRule(independent, [], [volume, R, area], 2),
    check(_snapshot, binding, premises) {
      if (premises.length) return null;
      return stableKey(binding) === stableKey(independent)
        ? { outputs: [volume, R, area], introduces: [] }
        : stableKey(binding) === stableKey(dependent)
          ? { outputs: [volume, X], introduces: [] }
          : null;
    },
  };
  const root: RuleBinding = { kind: 'distance.from-volume', point: 'D', plane: 'base', base: ['A', 'B', 'C'] };
  const rules = [volumes, graphRule(root, [volume, R, X, area], [GOAL], 1)];
  const one = application(snapshot, independent, [], [volume, R, area]),
    two = application(snapshot, dependent, [], [volume, X]);
  const method = { ...context, method: 'volume' as const },
    goalPolicy = pointPlaneMethodPolicy(snapshot, { point: 'D', plane: 'base' }, 'volume');
  for (const producer of [one, two]) {
    const terminal = application(snapshot, root, [ref(producer), ref(one, 1), ref(two, 1), ref(one, 2)], [GOAL]);
    const wire = candidate([one, two, terminal]);
    const checked = replayOrdinaryAcyclicProgram(snapshot, wire.candidate, wire.store, rules, {}, fixtureAuthority, {
      context: method,
      goalPolicy,
    });
    expect(checked.ok).toBe(producer === one);
    if (checked.ok) expect(checked.proof.cost).toBe(5);
  }
});
