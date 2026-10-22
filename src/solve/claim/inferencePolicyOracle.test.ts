import { describe, expect, it } from 'vitest';
import { radEq } from '../../math/rad';
import { compete, ordinaryRenderPlan, type CompetitionPlan } from './competition';
import { fixtureAuthority as authority, GOAL, graphRule, R, source, world, X, Y, q } from './core.testSupport';
import { factKey, freezeSnapshot, stableKey } from './identity';
import { createInferenceWorkspace } from './inferenceWorkspace';
import { finitePolicyOracle, FiniteOracleInterruption } from './inferencePolicyOracle.testSupport';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { finalizePresentation, presentationGaps } from './presentationFinalize';
import { buildSchoolRenderPlan, renderProof } from './render';
import { teachingObjective } from './teachingObjective';
import { isSchoolContinuationPlan } from './schoolRenderPlan';
import type { SchoolContinuationPolicy } from './schoolRenderPlanTypes';
import type { Claim, CompleteProofObjective, ReplayedProof, RenderPolicy, RuleBinding, RuleSpec } from './types';

const a: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
const b: RuleBinding = { kind: 'distance.zero', point: 'D', plane: 'base' };
const u: RuleBinding = { kind: 'incidence.affine', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } };
const rootRule = (proof: ReplayedProof) => proof.applications.find((app) => app.id === proof.root.app)!.rule;
const goal = (claim: Claim) => factKey(claim) === factKey(GOAL);
const renderPolicy = {
  id: 'oracle-whole',
  split: (block: { applications: readonly { id: string }[] }) => [block.applications.map((app) => app.id)],
};

type Mode = 'complete' | 'gapped' | 'rejected';
function fixture(modes: Partial<Record<RuleBinding['kind'], Mode>> = {}, reverse = false, renderRejected = false) {
  const snapshot = freezeSnapshot({
    ...world(),
    points: Object.fromEntries(Object.entries(world().points).map(([id, point]) => [id, { ...point, name: id }])),
  });
  const rules = [source(), graphRule(a, [R], [GOAL], 6), graphRule(b, [R], [GOAL], 2), graphRule(u, [R], [GOAL], 98)];
  if (reverse) rules.reverse();
  const workspace = createInferenceWorkspace(snapshot, context, rules, authority);
  workspace.intern({ kind: 'source.admit', source: 'edge' }, []);
  for (const binding of reverse ? [u, b, a] : [a, b, u]) workspace.intern(binding, [workspace.fact(factKey(R))!]);
  const selectedPolicy: RenderPolicy = renderRejected
    ? {
        id: 'reject-unpriced-render',
        split(block) {
          if (block.applications.some((app) => app.rule === u.kind)) throw Error('Cannot render unpriced witness');
          return [block.applications.map((app) => app.id)];
        },
      }
    : renderPolicy;
  const plan: CompetitionPlan = {
    id: 'finite',
    snapshot,
    rules,
    goal,
    goalPolicy: { id: 'accept', accept: () => true },
    renderPolicy: selectedPolicy,
  };
  const finalize = (current: Pick<CompetitionPlan, 'snapshot'>, proof: ReplayedProof, plan: Parameters<typeof ordinaryRenderPlan>[0]) => {
    const mode = modes[rootRule(proof)] ?? 'complete';
    const rendered = renderProof(
      current.snapshot,
      proof,
      ordinaryRenderPlan(plan),
      () => ({
        title: 'Distance',
        lines: mode === 'gapped' ? ['The distance follows from the data.'] : ['d=1'],
        note: 'A fixed tiny graph isolates certificate and publication bookkeeping.',
        cues: [{ kind: 'point', at: proof.points.D, color: 'result' }],
        uses: ['A', 'B', 'C', 'D'],
      }),
      { A: 'A', B: 'B', C: 'C', D: 'D' },
    );
    return finalizePresentation({ rendered, solution: { steps: mode === 'rejected' ? [] : [...rendered.steps] } }, proof, current.snapshot);
  };
  const oracle = (
    objective?: () => CompleteProofObjective,
    extra: { evaluations?: number; inferenceLimits?: { emissions: number } } = {},
  ) =>
    finitePolicyOracle({
      workspace,
      fact: workspace.fact(factKey(GOAL))!,
      plan,
      authority,
      objective,
      finalize,
      gaps: presentationGaps,
      ...extra,
    });
  const production = (objective?: () => CompleteProofObjective) =>
    compete({
      plans: [plan],
      context,
      authority,
      registry: rules,
      renderPolicy,
      completeObjective: objective?.(),
      finalize,
      gaps: presentationGaps,
      readValue: (_plan, claim) => (claim.kind === 'distance-sq' && goal(claim) ? claim.value : null),
      equalValues: radEq,
    });
  return { workspace, plan, oracle, production, finalize };
}
const teaching = (partial = false): CompleteProofObjective => {
  const rated = new Map<string, boolean>();
  return {
    id: 'finite-teaching',
    incomplete: 'control-pool',
    rank: (_plan, proof) => {
      const measured = !(partial && rootRule(proof) === u.kind);
      rated.set(stableKey(proof.root), measured);
      return { cost: rootRule(proof) === a.kind ? 1 : rootRule(proof) === b.kind ? 3 : 99, signature: rootRule(proof), measured };
    },
    measurement: () => ({
      rated: rated.size,
      measured: [...rated.values()].filter(Boolean).length,
      unmeasured: [...rated.values()].filter((value) => !value).length,
      rejected: 0,
      unknown: [],
    }),
  };
};

describe('real finite certificate and publication oracle', () => {
  it.each([false, true])('agrees with real competition for base and complete teaching scores (reverse=%s)', (reverse) => {
    const f = fixture({}, reverse);
    for (const objective of [undefined, () => teaching()] as const) {
      const oracle = f.oracle(objective),
        production = f.production(objective);
      expect(oracle.status).toBe('complete');
      expect(production.status).toBe('proved');
      if (oracle.status !== 'complete' || production.status !== 'proved') throw Error('Expected complete tiny pool');
      expect(oracle.evaluated).toBe(3);
      expect(oracle.rejected).toEqual([]);
      expect(oracle.publishable.map((candidate) => [rootRule(candidate.proof), candidate.proof.quality?.cost]).sort()).toEqual(
        [
          [a.kind, 7],
          [b.kind, 2],
          [u.kind, 99],
        ].sort(),
      );
      expect(rootRule(oracle.winner!.proof)).toBe(objective ? a.kind : b.kind);
      expect(oracle.winner!.proof.root).toEqual(production.proof.root);
      for (const candidate of oracle.publishable) {
        expect(candidate.gaps).toEqual([]);
        expect(candidate.finalized.derivation.coverage.checked).toBeGreaterThan(0);
        expect(candidate.proof.cost).toBe(rootRule(candidate.proof) === a.kind ? 6 : rootRule(candidate.proof) === b.kind ? 2 : 98);
      }
    }
  });

  it('also agrees with the production teaching objective over the full finite pool', () => {
    const f = fixture();
    const objective = () => teachingObjective({ context, registry: f.workspace.registry, plans: [f.plan] });
    const oracle = f.oracle(objective),
      production = f.production(objective);
    expect(oracle.status).toBe('complete');
    expect(production.status).toBe('proved');
    if (oracle.status !== 'complete' || production.status !== 'proved') throw Error('Expected a publishable teaching pool');
    expect(oracle.winner!.proof.root).toEqual(production.proof.root);
    expect(oracle.winner!.score).toBe(production.selection!.score);
  });

  it('keeps the control-pool side effect of an unpriced witness whose actual publisher rejects it', () => {
    const f = fixture({ [u.kind]: 'rejected' });
    const oracle = f.oracle(() => teaching(true)),
      production = f.production(() => teaching(true));
    expect(oracle.status).toBe('complete');
    expect(production.status).toBe('proved');
    if (oracle.status !== 'complete' || production.status !== 'proved') throw Error('Expected finite winner');
    expect(oracle.controlFallback).toBe(true);
    expect(oracle.rejected).toMatchObject([{ stage: 'publication', reason: expect.stringContaining('stage') }]);
    expect(rootRule(oracle.winner!.proof)).toBe(b.kind);
    expect(production.proof.root).toEqual(oracle.winner!.proof.root);
    expect(production.selection?.measurement?.ranking).toBe('control-fallback');
  });

  it.each([true, false])('matches the pre-render unpriced ledger effect when the witness cannot render (ledger=%s)', (ledger) => {
    const f = fixture({}, false, true);
    const objective = () => ({ ...teaching(true), ...(ledger ? {} : { measurement: undefined }) });
    const oracle = f.oracle(objective),
      production = f.production(objective);
    expect(oracle.status).toBe('complete');
    expect(production.status).toBe('proved');
    if (oracle.status !== 'complete' || production.status !== 'proved') throw Error('Expected finite printable winner');
    expect(oracle.controlFallback).toBe(ledger);
    expect(oracle.rejected).toMatchObject([{ stage: 'render', reason: expect.stringContaining('Cannot render unpriced') }]);
    expect(rootRule(oracle.winner!.proof)).toBe(ledger ? b.kind : a.kind);
    expect(production.proof.root).toEqual(oracle.winner!.proof.root);
    expect(production.selection?.measurement?.ranking).toBe(ledger ? 'control-fallback' : 'objective');
    if (ledger) expect(production.selection?.measurement?.unmeasured).toBe(1);
  });

  it('uses the actual school continuation planner when the caller selects that presentation', () => {
    const f = fixture();
    const schoolPresentation: SchoolContinuationPolicy = {
      id: 'oracle-source-continuation',
      select: (_snapshot, proof) => ({
        mode: 'canonical',
        expandOwners: [proof.applications.find((app) => app.rule === 'source.admit')!.id],
      }),
    };
    const oracle = finitePolicyOracle({
      workspace: f.workspace,
      fact: f.workspace.fact(factKey(GOAL))!,
      plan: f.plan,
      authority,
      schoolPresentation,
      finalize: (_plan, _proof, renderPlan) => renderPlan,
      gaps: () => [],
    });
    expect(oracle.status).toBe('complete');
    if (oracle.status !== 'complete') throw Error('Expected finite continuation pool');
    expect(oracle.rejected).toEqual([]);
    expect(oracle.publishable.every((candidate) => isSchoolContinuationPlan(candidate.renderPlan))).toBe(true);
    for (const candidate of oracle.publishable) {
      const expected = buildSchoolRenderPlan(f.plan.snapshot, candidate.proof, f.workspace.registry, { schoolPresentation });
      expect(candidate.renderPlan.blocks.map((block) => block.applications.map((app) => app.id))).toEqual(
        expected.blocks.map((block) => block.applications.map((app) => app.id)),
      );
    }
  });

  it('removes objective-ineligible witnesses before deciding the control-pool regime', () => {
    const f = fixture();
    const objective = (): CompleteProofObjective => ({
      id: 'eligibility',
      incomplete: 'control-pool',
      rank: (_plan, proof) =>
        rootRule(proof) === u.kind
          ? { rejected: 'Outside declared objective domain' }
          : { cost: rootRule(proof) === a.kind ? 1 : 3, signature: rootRule(proof) },
    });
    const oracle = f.oracle(objective),
      production = f.production(objective);
    expect(oracle.status).toBe('complete');
    expect(production.status).toBe('proved');
    if (oracle.status !== 'complete' || production.status !== 'proved') throw Error('Expected eligible finite winner');
    expect(oracle.controlFallback).toBe(false);
    expect(oracle.rejected).toMatchObject([{ stage: 'objective' }]);
    expect(rootRule(oracle.winner!.proof)).toBe(a.kind);
    expect(production.proof.root).toEqual(oracle.winner!.proof.root);
  });

  it.each([false, true])('uses actual P03 content gaps before score, with gapped fallback when required (all=%s)', (allGapped) => {
    const f = fixture({ [a.kind]: 'gapped', [b.kind]: allGapped ? 'gapped' : 'complete', [u.kind]: 'rejected' });
    const oracle = f.oracle(() => teaching()),
      production = f.production(() => teaching());
    expect(oracle.status).toBe('complete');
    expect(production.status).toBe('proved');
    if (oracle.status !== 'complete' || production.status !== 'proved') throw Error('Expected finite winner');
    expect(rootRule(oracle.winner!.proof)).toBe(allGapped ? a.kind : b.kind);
    expect(oracle.winner!.proof.root).toEqual(production.proof.root);
    expect(oracle.winner!.gaps.length > 0).toBe(allGapped);
    expect(Boolean(production.selection?.finalization?.published)).toBe(allGapped);
  });

  it('never presents an oracle winner after inference or evaluation truncation', () => {
    const f = fixture();
    for (const [extra, reason] of [
      [{ inferenceLimits: { emissions: 1 } }, 'enumeration'],
      [{ evaluations: 2 }, 'evaluations'],
    ] as const) {
      const result = f.oracle(undefined, extra);
      expect(result.status).toBe('inconclusive');
      expect(result).toMatchObject({ reason });
      expect('winner' in result).toBe(false);
    }
  });

  it('reports a truncated real replay as inconclusive rather than rejecting a valid proof', () => {
    const f = fixture();
    const result = finitePolicyOracle({
      workspace: f.workspace,
      fact: f.workspace.fact(factKey(GOAL))!,
      authority,
      plan: f.plan,
      replayLimits: { replayOperations: 0 },
      finalize: f.finalize,
      gaps: presentationGaps,
    });
    expect(result).toMatchObject({ status: 'inconclusive', reason: 'replay', detail: 'Replay operation budget' });
    expect('winner' in result).toBe(false);
  });

  it('treats the ambiguous given-definition depth error as inconclusive at a restrictive depth', () => {
    const snapshot = freezeSnapshot({
      ...world(),
      points: {
        K: { origin: 'given', definition: { kind: 'midpoint', a: 'L', b: 'A' } },
        L: { origin: 'given', definition: { kind: 'midpoint', a: 'M', b: 'A' } },
        M: { origin: 'given', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
        ...world().points,
      },
    });
    const givenAuthority = { validate: (candidate: typeof snapshot) => stableKey(candidate) === stableKey(snapshot) };
    const workspace = createInferenceWorkspace(snapshot, context, [source()], givenAuthority);
    workspace.intern({ kind: 'source.admit', source: 'edge' }, []);
    const request = {
      workspace,
      fact: workspace.fact(factKey(R))!,
      authority: givenAuthority,
      plan: {
        id: 'given-chain',
        snapshot,
        goal: (claim: Claim) => factKey(claim) === factKey(R),
        goalPolicy: { id: 'accept', accept: () => true },
      },
      finalize: (_plan: unknown, proof: ReplayedProof) => proof,
      gaps: () => [],
    };
    expect(finitePolicyOracle({ ...request, replayLimits: { depth: 1 } })).toMatchObject({
      status: 'inconclusive',
      reason: 'replay',
      detail: 'Circular point definition',
    });
    const complete = finitePolicyOracle({ ...request, replayLimits: { depth: 24 } });
    expect(complete.status).toBe('complete');
    if (complete.status !== 'complete') throw Error('Expected admitted authored chain');
    expect(complete.winner).toBeDefined();
  });

  it.each(['render', 'publication'] as const)('does not treat a typed %s interruption as permanent refusal', (stage) => {
    const f = fixture();
    const interrupt = () => {
      throw new FiniteOracleInterruption('Explicit callback work cap');
    };
    const result = finitePolicyOracle({
      workspace: f.workspace,
      fact: f.workspace.fact(factKey(GOAL))!,
      authority,
      plan: stage === 'render' ? { ...f.plan, renderPolicy: { id: 'interrupted', split: interrupt } } : f.plan,
      finalize: stage === 'publication' ? interrupt : f.finalize,
      gaps: presentationGaps,
    });
    expect(result).toMatchObject({ status: 'inconclusive', reason: 'callback', detail: 'Explicit callback work cap' });
    expect('winner' in result).toBe(false);
  });

  it('rechecks the plan goal and method admission over every materialized proof', () => {
    const f = fixture();
    const result = finitePolicyOracle({
      workspace: f.workspace,
      fact: f.workspace.fact(factKey(GOAL))!,
      authority,
      plan: { ...f.plan, goalPolicy: { id: 'reject-direct', accept: (_snapshot, proof) => rootRule(proof) !== a.kind } },
      finalize: f.finalize,
      gaps: presentationGaps,
    });
    expect(result.status).toBe('complete');
    if (result.status !== 'complete') throw Error('Expected complete finite domain');
    expect(result.rejected).toMatchObject([{ stage: 'replay' }]);
    expect(rootRule(result.winner!.proof)).toBe(b.kind);
    const noGoal = finitePolicyOracle({
      workspace: f.workspace,
      fact: f.workspace.fact(factKey(GOAL))!,
      authority,
      plan: { ...f.plan, goal: () => false },
      finalize: f.finalize,
      gaps: presentationGaps,
    });
    expect(noGoal.status).toBe('complete');
    if (noGoal.status !== 'complete') throw Error('Expected complete finite domain');
    expect(noGoal.rejected.map((rejection) => rejection.stage)).toEqual(['goal', 'goal', 'goal']);
    expect(noGoal.winner).toBeUndefined();
  });

  it('refuses to evaluate a workspace as another construction snapshot', () => {
    const f = fixture();
    const snapshot = freezeSnapshot({ ...f.plan.snapshot, reservedNames: ['different-context'] });
    expect(() =>
      finitePolicyOracle({
        workspace: f.workspace,
        fact: f.workspace.fact(factKey(GOAL))!,
        authority,
        plan: { ...f.plan, snapshot },
        finalize: f.finalize,
        gaps: presentationGaps,
      }),
    ).toThrow('Oracle source mismatch');
  });

  it('separates conflicting construction owners from a valid support using the same owner twice', () => {
    const snapshot = freezeSnapshot({
      ...world(),
      points: { ...world().points, M: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
    });
    const first: RuleBinding = { kind: 'construction.midpoint', point: 'M', a: 'A', b: 'B' };
    const second: RuleBinding = { ...first, a: 'B', b: 'A' };
    const midpoint: Claim = { kind: 'division', point: 'M', a: 'A', b: 'B', t: q('1/2') };
    const construction: RuleSpec = {
      ...graphRule(first, [], [midpoint, X]),
      check(_snapshot, binding, premises) {
        if (premises.length) return null;
        if (stableKey(binding) === stableKey(first)) return { outputs: [midpoint, X], introduces: ['M'] };
        if (stableKey(binding) === stableKey(second)) return { outputs: [midpoint, Y], introduces: ['M'] };
        return null;
      },
    };
    const rules = [construction, graphRule(u, [Y], [X]), graphRule(a, [X, Y], [GOAL])];
    const workspace = createInferenceWorkspace(snapshot, context, rules, authority);
    workspace.intern(first, []);
    workspace.intern(second, []);
    workspace.intern(u, [workspace.fact(factKey(Y))!]);
    workspace.intern(a, [workspace.fact(factKey(X))!, workspace.fact(factKey(Y))!]);
    const result = finitePolicyOracle({
      workspace,
      fact: workspace.fact(factKey(GOAL))!,
      authority,
      plan: { id: 'owners', snapshot, goal, goalPolicy: { id: 'accept', accept: () => true } },
      finalize: (_plan, proof) => proof,
      gaps: () => [],
    });
    expect(result.status).toBe('complete');
    if (result.status !== 'complete') throw Error('Expected complete tiny owner pool');
    expect(result.evaluated).toBe(2);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0].stage).toBe('replay');
    expect(result.winner!.proof.applications.filter((app) => app.introduces.includes('M'))).toHaveLength(1);
  });

  it('retains exact concrete output representations through materialization and independent replay', () => {
    const reversed = { ...X, segment: ['C', 'A'] } as Claim;
    const conclusion: RuleSpec = {
      ...graphRule(a, [X], [GOAL, Y]),
      check(_snapshot, _binding, premises) {
        if (premises.length !== 1 || factKey(premises[0]) !== factKey(X)) return null;
        return {
          outputs: [
            GOAL,
            { ...Y, segment: premises[0].kind === 'length-sq' && premises[0].segment[0] === 'C' ? ['D', 'A'] : ['A', 'D'] } as Claim,
          ],
          introduces: [],
        };
      },
    };
    const x: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
    const rules = [source(), graphRule(x, [R], [reversed]), graphRule(u, [R], [X]), conclusion];
    const workspace = createInferenceWorkspace(world(), context, rules, authority);
    workspace.intern({ kind: 'source.admit', source: 'edge' }, []);
    workspace.intern(x, [workspace.fact(factKey(R))!]);
    workspace.intern(u, [workspace.fact(factKey(R))!]);
    workspace.intern(a, [workspace.fact(factKey(X))!]);
    const result = finitePolicyOracle({
      workspace,
      fact: workspace.fact(factKey(GOAL))!,
      authority,
      plan: { id: 'representations', snapshot: world(), goal, goalPolicy: { id: 'accept', accept: () => true } },
      finalize: (_plan, proof) => proof,
      gaps: () => [],
    });
    expect(result.status).toBe('complete');
    if (result.status !== 'complete') throw Error('Expected complete representation pool');
    expect(result.rejected).toEqual([]);
    expect(
      result.publishable.map(({ proof, store }) => {
        const output = store[proof.root.app].outputs[1];
        return output.kind === 'length-sq' ? output.segment : [];
      }),
    ).toEqual([
      ['A', 'D'],
      ['D', 'A'],
    ]);
  });
});
