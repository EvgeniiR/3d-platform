import { expect, it } from 'vitest';
import { observeRankedPools } from '../observation';
import type { CompetitionPool } from './competition';
import { radEq, type Rad } from '../../math/rad';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import type { CompetitionAttempt, CompetitionPlan, CompetitionRequest } from './competition';
import { finalizeCompetition, type CompetitionFinalState } from './competitionPolicy';
import { factKey } from './identity';
import { primitiveSchoolProofFixture, PRIMITIVE_SCHOOL_RULES } from './primitiveSchoolProof.testSupport';
import { buildRenderPlan } from './render';
import { replayOrdinaryAcyclicProgram, searchLimits } from './replay';
import type { RenderPlan, SearchStats } from './types';

function fixture() {
  const { request: original } = primitiveSchoolProofFixture({ mode: 'scalar' });
  const { snapshot, candidate, store, context } = original;
  const limits = searchLimits();
  const goalPolicy = {
    id: 'exact-original-target',
    accept: (_snapshot: unknown, proof: { root: { fact: string } }) => proof.root.fact === candidate.root.fact,
  };
  const registry = PRIMITIVE_SCHOOL_RULES;
  const checked = replayOrdinaryAcyclicProgram(snapshot, candidate, store, registry, limits, FIGURE_AUTHORITY, { context, goalPolicy });
  if (!checked.ok) throw Error(checked.error);
  const proof = checked.proof;
  const plan: CompetitionPlan = { id: 'one', snapshot, rules: registry, goal: (claim) => factKey(claim) === proof.root.fact, goalPolicy };
  const renderPlan = buildRenderPlan(snapshot, proof, registry);
  const stats: SearchStats = {
    proposals: 0,
    combinations: 0,
    expansions: 0,
    goals: 1,
    applications: proof.applications.length,
    facts: proof.applications.reduce((sum, app) => sum + app.outputs.length, 0),
    discarded: 0,
    caps: [],
    pruned: [],
  };
  const attempt: CompetitionAttempt = {
    id: plan.id,
    allocatedLimits: limits,
    found: { status: 'proved', candidate, store, proof, renderPlan, stats, search: 'exhausted' },
  };
  const request: CompetitionRequest<Rad> = {
    plans: [plan],
    context,
    authority: FIGURE_AUTHORITY,
    registry,
    renderPolicy: { id: 'checked-applications', split: (block) => block.applications.map((app) => [app.id]) },
    readValue: (_plan, claim) => (claim.kind === 'length-sq' ? claim.value : null),
    equalValues: radEq,
    finalize: (selected) => ({ gaps: selected.id === 'incomplete' ? ['An explanatory sentence is missing'] : [] }),
    gaps: (value) => (value as { gaps: string[] }).gaps,
  };
  const state: CompetitionFinalState<RenderPlan> = {
    plans: [plan],
    context,
    attempts: [attempt],
    candidates: { available: 1, attempted: 1, completed: 1, capHit: false },
  };
  return { request, state, attempt, plan };
}

it('publishes the complete original-rule proof after fresh replay', () => {
  const f = fixture();
  const selected = finalizeCompetition(f.request, f.state);
  expect(selected.status).toBe('proved');
  if (selected.status !== 'proved') throw Error(selected.status);
  expect(selected.proof.applications).toEqual(f.attempt.found.status === 'proved' ? f.attempt.found.proof.applications : []);
  expect(selected.selection?.finalization?.published).toBeUndefined();
});

it('cannot replace original replay with a structural final checker', () => {
  const f = fixture();
  const extraState = { ...f.state, finalCheck: () => ({ ok: true, proof: {} }) };
  expect(finalizeCompetition({ ...f.request, authority: { validate: () => false } }, extraState)).toMatchObject({
    status: 'invalid-input',
    reason: 'replay',
  });
});

it('rejects omitted original evidence even when a formatter accepts the retained proof', () => {
  const f = fixture();
  if (f.attempt.found.status !== 'proved') throw Error('Missing checked fixture');
  const store = { ...f.attempt.found.store };
  delete store[f.attempt.found.proof.applications[0].id];
  const attempt = { ...f.attempt, found: { ...f.attempt.found, store } };
  expect(finalizeCompetition(f.request, { ...f.state, attempts: [attempt] })).toMatchObject({ status: 'invalid-input', reason: 'replay' });
});

it('prefers a complete explanation over a lower-ranked explanatory omission', () => {
  const f = fixture();
  const incomplete = { ...f.plan, id: 'incomplete' },
    complete = { ...f.plan, id: 'complete' };
  const plans = [incomplete, complete];
  const attempts = plans.map((plan) => ({ ...f.attempt, id: plan.id }));
  const result = finalizeCompetition(
    { ...f.request, plans },
    {
      ...f.state,
      plans,
      attempts,
      completeObjective: {
        id: 'ordered-complete-proofs',
        rank: (plan) => ({ cost: plan.id === 'incomplete' ? 0 : 1, signature: plan.id }),
      },
    },
  );
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.planId).toBe('complete');
  expect(result.selection?.finalization?.incomplete).toEqual([{ plan: 'incomplete', gaps: ['An explanatory sentence is missing'] }]);
});

it('discloses an explanatory omission when no complete explanation is retained', () => {
  const f = fixture(),
    plan = { ...f.plan, id: 'incomplete' },
    plans = [plan];
  const result = finalizeCompetition({ ...f.request, plans }, { ...f.state, plans, attempts: [{ ...f.attempt, id: plan.id }] });
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.selection?.finalization?.published).toEqual({ plan: 'incomplete', gaps: ['An explanatory sentence is missing'] });
});

it('rechecks the full original output bundle including an unconsumed cooutput', () => {
  const f = fixture();
  if (f.attempt.found.status !== 'proved') throw Error('Missing checked fixture');
  const producer = f.attempt.found.proof.applications.find((app) => app.outputs.length > 1)!;
  expect(producer).toBeDefined();
  const store = { ...f.attempt.found.store, [producer.id]: { ...producer, outputs: producer.outputs.slice(0, -1) } };
  const attempt = { ...f.attempt, found: { ...f.attempt.found, store } };
  expect(finalizeCompetition(f.request, { ...f.state, attempts: [attempt] })).toMatchObject({ status: 'invalid-input', reason: 'replay' });
});

it('rejects a retained pool whose exact requested values disagree', () => {
  const f = fixture(),
    plans = [f.plan, { ...f.plan, id: 'other' }];
  const result = finalizeCompetition(
    { ...f.request, plans, equalValues: () => false },
    { ...f.state, plans, attempts: plans.map((plan) => ({ ...f.attempt, id: plan.id })) },
  );
  expect(result).toMatchObject({ status: 'invalid-input', reason: 'inconsistent-plans' });
});

it('reports the actual ranked teacher pool without changing the selected proof or retaining an observer', () => {
  const f = fixture(),
    pools: CompetitionPool[] = [];
  const control = finalizeCompetition(f.request, f.state);
  const observed = observeRankedPools(
    (pool) => pools.push(pool),
    () => finalizeCompetition(f.request, f.state),
  );
  expect(observed).toEqual(control);
  expect(pools).toHaveLength(1);
  expect(pools[0].candidates[0].rank?.cost).toBe(observed.status === 'proved' ? observed.selection?.score : undefined);
  finalizeCompetition(f.request, f.state);
  expect(pools).toHaveLength(1);
});

it('retains the control-pool effect of an unpriced candidate whose publisher rejects it', () => {
  const f = fixture();
  const plans = ['0-unpriced', '1-base', '2-teaching'].map((id) => ({ ...f.plan, id }));
  const attempts = plans.map((plan) => ({ ...f.attempt, id: plan.id }));
  const result = finalizeCompetition(
    {
      ...f.request,
      plans,
      finalize: (plan) => {
        if (plan.id === '0-unpriced') throw Error('Cannot publish this original witness');
        return { gaps: [] };
      },
    },
    {
      ...f.state,
      plans,
      attempts,
      completeObjective: {
        id: 'partially-measured-original-proofs',
        incomplete: 'control-pool',
        rank: (plan) => ({ cost: plan.id === '2-teaching' ? 1 : 3, signature: plan.id, measured: plan.id !== '0-unpriced' }),
      },
    },
  );
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.planId).toBe('1-base');
  expect(result.selection?.measurement?.ranking).toBe('control-fallback');
  expect(result.selection?.measurement?.unmeasured).toBe(1);
  expect(result.selection?.rejected).toMatchObject([{ plan: '0-unpriced', error: expect.stringContaining('Cannot publish') }]);
});

it('removes objective-ineligible proofs before deciding the control-pool regime', () => {
  const f = fixture();
  const plans = ['0-unpriced', '1-base', '2-teaching'].map((id) => ({ ...f.plan, id }));
  const result = finalizeCompetition(
    { ...f.request, plans },
    {
      ...f.state,
      plans,
      attempts: plans.map((plan) => ({ ...f.attempt, id: plan.id })),
      completeObjective: {
        id: 'eligible-original-proofs',
        incomplete: 'control-pool',
        rank: (plan) =>
          plan.id === '0-unpriced'
            ? { rejected: 'Outside the declared objective domain' }
            : { cost: plan.id === '2-teaching' ? 1 : 3, signature: plan.id, measured: true },
      },
    },
  );
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.planId).toBe('2-teaching');
  expect(result.selection?.measurement?.ranking).toBe('objective');
  expect(result.selection?.ineligible).toBe(1);
  expect(result.selection?.rejected[0].error).toContain('objective eligibility rejected');
});

it('discloses a bounded retained pool while freshly replaying its complete winner', () => {
  const f = fixture();
  const result = finalizeCompetition(f.request, { ...f.state, candidates: { ...f.state.candidates, capHit: true } });
  expect(result).toMatchObject({ status: 'proved', search: 'bounded' });
});

it('reports an exhausted fresh replay allowance without declaring the valid proof mathematically invalid', () => {
  const f = fixture();
  const result = finalizeCompetition(f.request, {
    ...f.state,
    attempts: [{ ...f.attempt, allocatedLimits: { ...f.attempt.allocatedLimits, replayOperations: 0 } }],
  });
  expect(result).toMatchObject({ status: 'not-found', reason: 'budget' });
});

const permutations = <T>(items: readonly T[]): T[][] =>
  items.length <= 1
    ? [[...items]]
    : items.flatMap((head, index) => permutations(items.filter((_, at) => at !== index)).map((tail) => [head, ...tail]));

it.each([false, true])(
  'rates every retained original proof and picks the objective winner in every plan order (formatter=%s)',
  (formatter) => {
    for (const order of permutations(['base', 'teaching', 'other'])) {
      const f = fixture(),
        plans = order.map((id) => ({ ...f.plan, id })),
        rated: string[] = [];
      const result = finalizeCompetition(
        { ...f.request, plans, finalize: formatter ? f.request.finalize : undefined },
        {
          ...f.state,
          plans,
          attempts: plans.map((plan) => ({ ...f.attempt, id: plan.id })),
          completeObjective: {
            id: 'complete-original-pool',
            rank: (plan) => {
              rated.push(plan.id);
              return { cost: plan.id === 'teaching' ? 0 : 1, signature: plan.id };
            },
          },
        },
      );
      expect(result).toMatchObject({ status: 'proved', planId: 'teaching' });
      expect(rated.sort()).toEqual([...order].sort());
    }
  },
);

it('breaks equal complete costs by declared signature in every retained pool order', () => {
  for (const order of permutations(['base', 'teaching', 'other'])) {
    const f = fixture(),
      plans = order.map((id) => ({ ...f.plan, id }));
    const result = finalizeCompetition(
      { ...f.request, plans },
      {
        ...f.state,
        plans,
        attempts: plans.map((plan) => ({ ...f.attempt, id: plan.id })),
        completeObjective: {
          id: 'signature-ties',
          rank: (plan) => ({ cost: 1, signature: plan.id === 'other' ? '0' : plan.id }),
        },
      },
    );
    expect(result).toMatchObject({ status: 'proved', planId: 'other' });
  }
});

it.each([false, true])('refuses an entirely objective-ineligible original pool without publication (formatter=%s)', (formatter) => {
  const f = fixture();
  let publications = 0;
  const result = finalizeCompetition(
    {
      ...f.request,
      finalize: formatter
        ? () => {
            publications++;
            return { gaps: [] };
          }
        : undefined,
    },
    { ...f.state, completeObjective: { id: 'ineligible', rank: () => ({ rejected: 'Outside the declared objective domain' }) } },
  );
  expect(result).toMatchObject({ status: 'not-found', reason: 'presentation' });
  expect(result.finalizationRejected?.[0].error).toContain('objective eligibility rejected');
  expect(publications).toBe(0);
});

it('rechecks objective eligibility instead of retaining a previously rated winner', () => {
  const f = fixture(),
    plans = ['base', 'teaching'].map((id) => ({ ...f.plan, id }));
  let admitted = true;
  const state = {
    ...f.state,
    plans,
    attempts: plans.map((plan) => ({ ...f.attempt, id: plan.id })),
    completeObjective: {
      id: 'current-eligibility',
      rank: (plan: { readonly id: string }) =>
        plan.id === 'teaching' && !admitted
          ? { rejected: 'Withdrawn objective eligibility' }
          : { cost: plan.id === 'teaching' ? 0 : 1, signature: plan.id },
    },
  };
  expect(finalizeCompetition({ ...f.request, plans }, state)).toMatchObject({ status: 'proved', planId: 'teaching' });
  admitted = false;
  expect(finalizeCompetition({ ...f.request, plans }, state)).toMatchObject({ status: 'proved', planId: 'base' });
});

it.each([false, true])('honours the declared ledger of an omitted unpriced rating (ledger=%s)', (ledger) => {
  const f = fixture(),
    plans = ['base', 'teaching'].map((id) => ({ ...f.plan, id }));
  const result = finalizeCompetition(
    { ...f.request, plans },
    {
      ...f.state,
      plans,
      attempts: plans.map((plan) => ({ ...f.attempt, id: plan.id })),
      completeObjective: {
        id: 'retained-measurement',
        incomplete: 'control-pool',
        rank: (plan) => ({ cost: plan.id === 'teaching' ? 0 : 1, signature: plan.id, measured: true }),
        ...(ledger
          ? { measurement: () => ({ rated: 3, measured: 2, unmeasured: 1, rejected: 0, unknown: ['unpriced-original-rule'] }) }
          : {}),
      },
    },
  );
  expect(result).toMatchObject({ status: 'proved', planId: ledger ? 'base' : 'teaching' });
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.selection?.measurement?.ranking).toBe(ledger ? 'control-fallback' : 'objective');
});

it.each(['control-pool', 'measured-first'] as const)('preserves the declared incomplete measurement policy %s', (incomplete) => {
  const f = fixture(),
    plans = ['base', 'teaching'].map((id) => ({ ...f.plan, id }));
  const result = finalizeCompetition(
    { ...f.request, plans },
    {
      ...f.state,
      plans,
      attempts: plans.map((plan) => ({ ...f.attempt, id: plan.id })),
      completeObjective: {
        id: 'partial-original-proof-rating',
        incomplete,
        rank: (plan) => ({ cost: plan.id === 'teaching' ? 1 : 1e9 + 1, signature: plan.id, measured: plan.id === 'teaching' }),
        measurement: () => ({ rated: 2, measured: 1, unmeasured: 1, rejected: 0, unknown: ['unpriced-original-rule'] }),
      },
    },
  );
  expect(result).toMatchObject({ status: 'proved', planId: incomplete === 'control-pool' ? 'base' : 'teaching' });
  if (result.status !== 'proved') throw Error(result.status);
  expect(result.selection?.measurement?.ranking).toBe(incomplete === 'control-pool' ? 'control-fallback' : 'measured-first');
  expect(result.selection?.measurement?.measured).toBe(1);
  expect(result.selection?.measurement?.unmeasured).toBe(1);
});
