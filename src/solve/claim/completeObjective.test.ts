import { describe, expect, it } from 'vitest';
import { compete, type CompetitionPlan } from './competition';
import { fixtureAuthority, GOAL, graphRule, R, source, world, X } from './core.testSupport';
import { factKey } from './identity';
import { createInferenceWorkspace } from './inferenceWorkspace';
import { PILOT_PROOF_CONTEXT } from './policy';
import { search } from './search';
import type { Claim, CompleteProofObjective, ReplayedProof, RuleBinding, RuleRegistry, RuleSpec } from './types';

/** Real legacy and compact engines over one finite graph: a direct proof, an indirect one and a third, costly one. */
const direct: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
const intermediate: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
const indirect: RuleBinding = { kind: 'distance.zero', point: 'D', plane: 'base' };
const accept = { id: 'fixture-method', accept: () => true };
const goal = (claim: Claim) => factKey(claim) === factKey(GOAL);
const snapshot = world();
const context = PILOT_PROOF_CONTEXT;
const catalogue: RuleRegistry = [
  source(),
  graphRule(direct, [R], [GOAL], 1),
  graphRule(intermediate, [R], [X], 1),
  graphRule(indirect, [X], [GOAL], 5),
];
const registry = (order: readonly number[] = [0, 1, 2, 3]): RuleRegistry => order.map((index) => catalogue[index]);
const permutations = (items: readonly number[]): number[][] =>
  items.length <= 1
    ? [[...items]]
    : items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));
const rootRule = (proof: ReplayedProof) => proof.applications.find((app) => app.id === proof.root.app)!.rule;
const objective = (preferred: string, calls: string[] = []): CompleteProofObjective => ({
  id: `prefer-${preferred}`,
  rank: (plan, proof) => {
    calls.push(`${plan.id}:${rootRule(proof)}`);
    return { cost: rootRule(proof) === preferred ? 1 : 100, signature: rootRule(proof) };
  },
});
const run = (engine: 'legacy' | 'compact', rules: RuleRegistry, completeObjective?: CompleteProofObjective, alternatives?: number) =>
  search({
    snapshot,
    rules,
    authority: fixtureAuthority,
    context,
    goal,
    completeObjective,
    planId: 'only',
    ...(alternatives ? { limits: { alternatives } } : {}),
    ...(engine === 'compact' ? { workspace: createInferenceWorkspace(snapshot, context, catalogue, fixtureAuthority) } : {}),
  });

describe.each(['legacy', 'compact'] as const)('complete-candidate objective in the %s engine', (engine) => {
  it('is applied to complete rivals and overrides the base order, whatever the rule order', () => {
    for (const order of [
      [0, 1, 2, 3],
      [3, 2, 1, 0],
      [2, 0, 3, 1],
    ]) {
      const rules = registry(order);
      const base = run(engine, rules);
      expect(base.status === 'proved' && rootRule(base.proof)).toBe(direct.kind);
      const preferred = run(engine, rules, objective(indirect.kind));
      expect(preferred.status === 'proved' && rootRule(preferred.proof)).toBe(indirect.kind);
    }
  });
  it('is not bypassed by a retention limit that the base order would fill with its own favourite', () => {
    const result = run(engine, registry(), objective(indirect.kind), 1);
    expect(result.status === 'proved' && rootRule(result.proof)).toBe(indirect.kind);
  });
  it('rejects every candidate it rates ineligible instead of returning a proof', () => {
    const calls: string[] = [];
    const result = run(engine, registry(), {
      id: 'reject-all',
      rank: (_plan, proof) => (calls.push(rootRule(proof)), { rejected: 'test' }),
    });
    expect(calls.sort()).toEqual([direct.kind, indirect.kind]);
    expect(result.status).toBe('not-found');
    if (result.status === 'not-found') expect(result.reason).toBe('presentation');
  });
  it('breaks equal complete costs by signature, independently of discovery order', () => {
    const tied: CompleteProofObjective = { id: 'tie', rank: (_plan, proof) => ({ cost: 1, signature: rootRule(proof) }) };
    const winners = [
      [0, 1, 2, 3],
      [3, 2, 1, 0],
      [1, 3, 0, 2],
    ].map((order) => {
      const result = run(engine, registry(order), tied);
      return result.status === 'proved' ? rootRule(result.proof) : result.status;
    });
    expect(new Set(winners).size).toBe(1);
  });
  it('requires the identity of the plan it ranks for', () => {
    expect(() =>
      search({
        snapshot,
        rules: catalogue,
        authority: fixtureAuthority,
        context,
        goal,
        completeObjective: objective(direct.kind),
        ...(engine === 'compact' ? { workspace: createInferenceWorkspace(snapshot, context, catalogue, fixtureAuthority) } : {}),
      }),
    ).toThrow('identity of its plan');
  });
});

describe.each(['legacy', 'compact'] as const)('retention boundaries of the %s engine', (engine) => {
  // Eight equally priced routes to one goal: only the semantic signature separates them for the base order.
  const FEET = ['A', 'B', 'C', 'D'];
  const ROUTES = FEET.flatMap((point) => ['A', 'B'].map((foot) => ({ point, foot })));
  const routes: RuleSpec = {
    ...graphRule({ kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' }, [R], [GOAL], 1),
    *propose(view) {
      if (!view.spend()) return;
      if (view.facts.some((fact) => fact.key === factKey(R)))
        for (const { point, foot } of ROUTES)
          yield { binding: { kind: 'distance.perpendicular', point, foot, plane: 'base' }, premises: [factKey(R)] };
    },
    check: (_snapshot, actual, inputs) =>
      actual.kind === 'distance.perpendicular' && inputs.length === 1 ? { outputs: [GOAL], introduces: [] } : null,
  };
  const rules: RuleRegistry = [source(), routes];
  const routeOf = (proof: ReplayedProof) => {
    const root = proof.applications.find((app) => app.id === proof.root.app)!;
    return root.binding.kind === 'distance.perpendicular' ? `${root.binding.point}${root.binding.foot}` : '';
  };
  it.each([1, 2, 3])('ranks every extracted route before keeping %i of them', (alternatives) => {
    for (const preferred of ROUTES.map(({ point, foot }) => `${point}${foot}`)) {
      const result = search({
        snapshot,
        rules,
        authority: fixtureAuthority,
        context,
        goal,
        planId: 'only',
        completeObjective: {
          id: 'foot',
          rank: (_plan, proof) => ({ cost: routeOf(proof) === preferred ? 1 : 2, signature: routeOf(proof) }),
        },
        limits: { alternatives },
        ...(engine === 'compact' ? { workspace: createInferenceWorkspace(snapshot, context, rules, fixtureAuthority) } : {}),
      });
      expect(result.status === 'proved' && routeOf(result.proof), `preferred ${preferred}`).toBe(preferred);
    }
  });
});

describe('complete objective in plan competition', () => {
  const plans = (ids: readonly string[]): CompetitionPlan[] =>
    ids.map((id) => ({ id, snapshot, rules: catalogue, goal, goalPolicy: accept }));
  const request = (planIds: readonly string[], completeObjective?: CompleteProofObjective, finalize?: CompetitionPlan['goal']) => ({
    plans: plans(planIds),
    context,
    authority: fixtureAuthority,
    registry: catalogue,
    renderPolicy: { id: 'whole', split: (block: { applications: readonly { id: string }[] }) => [block.applications.map((app) => app.id)] },
    readValue: (_plan: CompetitionPlan, claim: Claim) => (goal(claim) && claim.kind === 'distance-sq' ? claim.value : null),
    equalValues: () => true,
    completeObjective,
    ...(finalize ? { finalize: () => ({}) } : {}),
  });

  it('gives each of several plans that share a snapshot its own identity and picks the objective winner in any order', () => {
    const byPlan: CompleteProofObjective = {
      id: 'plan-specific',
      rank: (plan, proof) => ({
        cost: plan.id === 'second' && rootRule(proof) === indirect.kind ? 1 : 50,
        signature: `${plan.id}:${rootRule(proof)}`,
      }),
    };
    for (const ids of [
      ['first', 'second', 'third'],
      ['third', 'second', 'first'],
      ['second', 'first', 'third'],
    ]) {
      const result = compete(request(ids, byPlan));
      expect(result.status).toBe('proved');
      if (result.status !== 'proved') continue;
      expect(result.planId).toBe('second');
      expect(rootRule(result.proof)).toBe(indirect.kind);
    }
  });
  it('treats an ineligible candidate the same with and without a formatter and reports why', () => {
    const rejectDirect: CompleteProofObjective = {
      id: 'reject-direct',
      rank: (_plan, proof) => (rootRule(proof) === direct.kind ? { rejected: 'test' } : { cost: 1, signature: rootRule(proof) }),
    };
    for (const finalize of [undefined, () => true] as const) {
      const result = compete(request(['only'], rejectDirect, finalize));
      expect(result.status).toBe('proved');
      if (result.status !== 'proved') continue;
      expect(rootRule(result.proof)).toBe(indirect.kind);
      // The search drops the ineligible direct proof and says so; the pool holds only eligible rivals.
      expect(result.attempts[0]?.found.agenda?.renderRejected?.map((item) => item.error)).toEqual([
        'Complete objective eligibility rejected: test',
      ]);
    }
    for (const finalize of [undefined, () => true] as const) {
      const result = compete(request(['only'], { id: 'reject-all', rank: () => ({ rejected: 'test' }) }, finalize));
      expect(result).toMatchObject({ status: 'not-found', reason: 'presentation' });
      if (result.status === 'not-found')
        expect(result.attempts[0]?.found.agenda?.renderRejected?.map((item) => item.error)).toEqual(
          Array(2).fill('Complete objective eligibility rejected: test'),
        );
    }
  });
  it('never selects a candidate the objective withdraws after retention', () => {
    for (const finalize of [undefined, () => true] as const) {
      const seen = new Set<string>();
      // Rates every proof once while it is retained, then withdraws the direct one at selection.
      const withdrawing: CompleteProofObjective = {
        id: 'withdrawing',
        rank: (_plan, proof) => {
          const key = proof.root.app;
          const again = seen.has(key);
          seen.add(key);
          return again && rootRule(proof) === direct.kind
            ? { rejected: 'withdrawn' }
            : { cost: rootRule(proof) === direct.kind ? 1 : 2, signature: rootRule(proof) };
        },
      };
      const result = compete(request(['only'], withdrawing, finalize));
      // Without a formatter the search retains one candidate per plan, so withdrawing it leaves no rival.
      if (!finalize) {
        expect(result).toMatchObject({ status: 'not-found', reason: 'presentation' });
        continue;
      }
      expect(result.status).toBe('proved');
      if (result.status !== 'proved') continue;
      expect(rootRule(result.proof)).toBe(indirect.kind);
      expect(result.selection?.rejected.map((item) => item.error)).toEqual(['Complete objective eligibility rejected: withdrawn']);
      expect(result.selection?.ineligible).toBe(1);
    }
  });
  describe('incomplete measurement policy', () => {
    // The direct proof is the control favourite (cheaper); the objective prices only the indirect one.
    const partial = (incomplete: CompleteProofObjective['incomplete']): CompleteProofObjective => {
      let unmeasured = 0,
        measured = 0;
      const seen = new Set<string>();
      return {
        id: 'partial',
        incomplete,
        measurement: () => ({ rated: measured + unmeasured, measured, unmeasured, rejected: 0, unknown: ['idea:fixture'] }),
        rank: (_plan, proof) => {
          const priced = rootRule(proof) === indirect.kind;
          if (!seen.has(proof.root.app)) {
            seen.add(proof.root.app);
            if (priced) measured++;
            else unmeasured++;
          }
          return priced
            ? { cost: 1, signature: 'priced', measured: true }
            : { cost: 1e9 + 1, signature: 'unpriced', measured: false, unknown: ['idea:fixture'] };
        },
      };
    };
    it('ranks the whole retained pool by the control objective when one candidate is unpriced, and says so', () => {
      // Adapters finalize, so every complete candidate is retained and the control favourite is among them.
      const result = compete(request(['only'], partial('control-pool'), () => true));
      expect(result.status).toBe('proved');
      if (result.status !== 'proved') return;
      expect(rootRule(result.proof)).toBe(direct.kind);
      expect(result.selection).toMatchObject({
        mode: 'base',
        objective: 'checked-dag-quality-v1',
        measurement: { objective: 'partial', policy: 'control-pool', ranking: 'control-fallback', unmeasured: 1, measured: 1 },
      });
    });
    it('keeps priced candidates first under measured-first and reports the tier', () => {
      const result = compete(request(['only'], partial('measured-first'), () => true));
      expect(result.status).toBe('proved');
      if (result.status !== 'proved') return;
      expect(rootRule(result.proof)).toBe(indirect.kind);
      expect(result.selection).toMatchObject({ mode: 'teaching', measurement: { policy: 'measured-first', ranking: 'measured-first' } });
    });
    it('records a plain complete objective as ranking by itself', () => {
      const result = compete(request(['only'], objective(indirect.kind), () => true));
      expect(result.status === 'proved' && result.selection?.measurement).toMatchObject({
        policy: 'complete-ratings',
        ranking: 'objective',
      });
    });
  });
});
