import { expect, it } from 'vitest';
import { radEq } from '../../math/rad';
import { application, fixtureAuthority, graphRule, GOAL, q, R, ref, source, world, X, Y } from './core.testSupport';
import { compete, type CompetitionEngine, type CompetitionPlan } from './competition';
import { withCompetitionScope } from './competitionScope';
import { prepareCheckedContinuation } from './checkedFragmentWorkspace';
import type { CheckedFragmentData } from './checkedFragments';
import type { FiniteCompetitionManifest } from './finiteCompetition';
import { createInferenceWorkspace } from './inferenceWorkspace';
import { factKey } from './identity';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import type { Claim, RuleBinding, SearchLimits } from './types';

function fixture() {
  const snapshot = world();
  const binding: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
  const terminal: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
  const producer = {
    ...graphRule(binding, [R], [X]),
    *propose() {
      /* The continuation cannot rediscover this producer. */
    },
  };
  const consumer = graphRule(terminal, [X], [GOAL]);
  const rules = [source(), producer, consumer];
  const given = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
  const step = application(snapshot, binding, [ref(given)], [X]);
  const data: CheckedFragmentData = { snapshot, context, applications: [given, step], outputs: [ref(step)], required: [ref(step)] };
  const goal = (claim: Claim) => factKey(claim) === factKey(GOAL);
  const plan = (id: string, continuation: readonly CheckedFragmentData[] = [data]): CompetitionPlan => ({
    id,
    snapshot,
    rules: [consumer],
    continuation,
    goal,
    goalPolicy: { id: 'goal', accept: () => true },
  });
  const run = (
    plans: readonly CompetitionPlan[],
    limits: Partial<SearchLimits> = {},
    candidateBudget = plans.length,
    engine?: CompetitionEngine,
    finite?: FiniteCompetitionManifest,
  ) =>
    compete({
      plans,
      context,
      registry: rules,
      authority: fixtureAuthority,
      renderPolicy: { id: 'whole', split: (block) => [block.applications.map((app) => app.id)] },
      readValue: (_plan, claim) => (goal(claim) ? q('1') : null),
      equalValues: radEq,
      candidateBudget,
      limits,
      ...(engine ? { engine } : {}),
      ...(finite ? { finite } : {}),
    });
  return { snapshot, rules, given, step, data, plan, run };
}

it('continues from a freshly checked producer unavailable to discovery and retains its original ancestry', () => {
  const f = fixture(),
    result = f.run([f.plan('continuation')]);
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.proof.applications.map((app) => app.id)).toEqual(expect.arrayContaining([f.given.id, f.step.id]));
  expect(result.attempts[0].execution?.continuation?.preparation.operations).toBeGreaterThan(0);
  expect(
    result.proof.applications.some((app) => app.rule === 'source.admit' && app.outputs.some((claim) => factKey(claim) === factKey(X))),
  ).toBe(false);
});

it('charges a rejected fragment and still searches its valid rival', () => {
  const f = fixture();
  const forged = application(f.snapshot, f.step.binding, f.step.premises, [Y]);
  const invalid: CheckedFragmentData = { ...f.data, applications: [f.given, forged], outputs: [ref(forged)], required: [] };
  const prepared = prepareCheckedContinuation({ snapshot: f.snapshot, context, rules: f.rules, authority: fixtureAuthority }, [f.data]);
  if (!prepared.ok) throw Error(prepared.error);
  const result = f.run([f.plan('a-invalid', [invalid]), f.plan('b-valid')]);
  expect(result.status).toBe('proved');
  expect(result.candidates?.continuationRefusals).toMatchObject([{ plan: 'a-invalid', kind: 'invalid' }]);
  expect(result.candidates?.continuationPreparation?.used.operations).toBeGreaterThan(prepared.stats.operations);
});

it('shares one finite preparation wallet across independent rivals instead of granting each another full allowance', () => {
  const f = fixture();
  const prepared = prepareCheckedContinuation({ snapshot: f.snapshot, context, rules: f.rules, authority: fixtureAuthority }, [f.data]);
  if (!prepared.ok) throw Error(prepared.error);
  const budget = prepared.stats.operations + 1;
  const result = f.run([f.plan('a-first', [f.data]), f.plan('b-second', [f.data])], { replayOperations: budget });
  expect(result.status).toBe('proved');
  expect(result.candidates?.continuationRefusals).toMatchObject([{ plan: 'b-second', kind: 'inconclusive' }]);
  expect(result.candidates?.continuationPreparation?.used.operations).toBeLessThanOrEqual(budget);
  expect(result.candidates?.continuationPreparation?.used.bytes).toBeGreaterThan(0);
  expect(result.candidates?.continuationPreparation?.used.bytes).toBeLessThanOrEqual(
    result.candidates!.continuationPreparation!.limits.bytes,
  );
});

it('does not promote an unprepared continuation when a selected technique lane is refused', () => {
  const f = fixture();
  const invalid = { ...f.data, outputs: [{ ...f.data.outputs[0], output: 99 }] };
  const plans = [
    { ...f.plan('A'), searchClass: 'x' },
    { ...f.plan('C'), searchClass: 'x' },
    { ...f.plan('E'), searchClass: 'x' },
    { ...f.plan('B', [invalid]), searchClass: 'y' },
    { ...f.plan('D'), searchClass: 'y' },
  ];
  const result = f.run(plans, {}, 3);
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.attempts.map((attempt) => attempt.id)).toEqual(['A', 'C']);
  expect(result.attempts.every((attempt) => attempt.execution?.continuation)).toBe(true);
  expect(result.candidates?.unsearchedPlanIds).toContain('D');
});

it('refuses unsupported explicit compact continuation rather than changing its engine or dropping its support', () => {
  const f = fixture(),
    result = f.run([f.plan('compact')], {}, 1, 'compact');
  expect(result.status).toBe('not-found');
  expect(result.candidates?.attempted).toBe(0);
  expect(result.candidates?.continuationRefusals).toMatchObject([
    {
      plan: 'compact',
      kind: 'invalid',
      reason: 'Checked fragment discovery requires the ordinary inference continuation path',
    },
  ]);
});

it('keeps the declared finite graph independent of an unsupported continuation worksheet', () => {
  const f = fixture(),
    plan = { ...f.plan('finite'), rules: f.rules };
  const workspace = createInferenceWorkspace(f.snapshot, context, f.rules, fixtureAuthority);
  workspace.intern({ kind: 'source.admit', source: 'edge' }, []);
  workspace.intern(f.step.binding, [workspace.fact(factKey(R))!]);
  workspace.intern({ kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' }, [workspace.fact(factKey(X))!]);
  const finite: FiniteCompetitionManifest = {
    id: 'declared-graph',
    plans: [
      {
        id: plan.id,
        workspace,
        roots: [{ fact: workspace.fact(factKey(GOAL))! }],
        depth: 4,
        graph: 'declared-complete',
        generation: 'complete',
      },
    ],
  };
  const ordinary = f.run([{ ...plan, continuation: undefined }], {}, 1, undefined, finite);
  expect(ordinary.status).toBe('proved');
  const constrained = f.run([plan], {}, 1, undefined, finite);
  expect(constrained.status).toBe('not-found');
  expect(constrained.candidates?.continuationRefusals).toMatchObject([{ plan: 'finite', kind: 'invalid' }]);
  expect(constrained.completion?.verdict).toBe('inconclusive');
});

it('still freshly replays an exact-snapshot complete transfer under an explicit compact experiment', () => {
  const f = fixture(),
    plan = f.plan('compact-replay');
  const found = f.run([plan]);
  if (found.status !== 'proved') throw Error(found.status);
  const injected = withCompetitionScope(
    {
      id: 'complete-transfer',
      inject: () => ({
        plan: plan.id,
        snapshot: found.snapshot,
        candidate: found.candidate,
        store: found.store,
        limits: found.attempts[0].allocatedLimits,
      }),
    },
    () => f.run([{ ...plan, continuation: undefined }], {}, 1, 'compact'),
  );
  expect(injected.status).toBe('proved');
  if (injected.status !== 'proved') throw Error(injected.status);
  expect(injected.proof.root).toEqual(found.proof.root);
});
