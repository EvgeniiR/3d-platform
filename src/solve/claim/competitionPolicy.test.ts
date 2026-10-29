/** Tiny independently checked graphs exercise policy transport, not native section/source admission. */
import { expect, it } from 'vitest';
import { radEq, type Rad } from '../../math/rad';
import type { CompetitionAttempt, CompetitionPlan, CompetitionRequest } from './competition';
import { finalizeCompetition, selectCheckedCompetition, type CheckedCompetitionFinalState } from './competitionPolicy';
import { application, candidate, fixtureAuthority, GOAL, graphRule, R, ref, source, world } from './core.testSupport';
import { factKey } from './identity';
import {
  createFiniteCandidateRetentionLedger,
  finiteCandidateRetentionLedgerView,
  FINITE_CANDIDATE_RETENTION_LIMITS,
} from './finiteCompetition';
import { retainFiniteCandidate } from './finiteCandidateAccumulator';
import { PILOT_PROOF_CONTEXT } from './policy';
import { replay, replayAncestorProgram, replayAcyclicProgram, searchLimits } from './replay';
import type { GraphRenderPlan } from './renderGraphTypes';
import type { ReplayedProof, RuleBinding, SearchStats } from './types';

interface FixtureGraphPlan extends GraphRenderPlan<{ readonly port: string }> {
  readonly kind: 'checked-policy-fixture';
}
const stats: SearchStats = {
  proposals: 0,
  combinations: 0,
  expansions: 0,
  goals: 1,
  applications: 2,
  facts: 2,
  discarded: 0,
  caps: [],
  pruned: [],
};
function fixture() {
  const snapshot = world(),
    context = PILOT_PROOF_CONTEXT;
  const binding: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
  const registry = [source(), graphRule(binding, [R], [GOAL, R], 4)];
  const seed = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
  const root = application(snapshot, binding, [ref(seed)], [GOAL, R]);
  const wire = candidate([seed, root]);
  const limits = searchLimits();
  const goalPolicy = { id: 'policy-fixture-exact-target', accept: () => true };
  const checked = replayAcyclicProgram(snapshot, wire.candidate, wire.store, registry, limits, fixtureAuthority, { context, goalPolicy });
  if (!checked.ok) throw Error(checked.error);
  const proof = checked.proof;
  const plan: CompetitionPlan = {
    id: 'one-checked-program',
    snapshot,
    rules: registry,
    goal: (claim) => factKey(claim) === factKey(GOAL),
    goalPolicy,
  };
  const renderPlan: FixtureGraphPlan = Object.freeze({
    kind: 'checked-policy-fixture',
    cost: proof.cost,
    blocks: [{ id: 'active-output', applications: [{ port: proof.root.fact }], dependsOn: [] }],
  });
  const found: Extract<CompetitionAttempt<FixtureGraphPlan>['found'], { status: 'proved' }> = {
    status: 'proved',
    ...wire,
    proof,
    renderPlan,
    stats,
    search: 'exhausted',
  };
  const request: CompetitionRequest<Rad, undefined, FixtureGraphPlan> = {
    plans: [plan],
    context,
    authority: fixtureAuthority,
    registry,
    renderPolicy: { id: 'unused-legacy-policy', split: (block) => [block.applications.map((app) => app.id)] },
    readValue: (_plan, claim) => (claim.kind === 'distance-sq' && plan.goal(claim) ? claim.value : null),
    equalValues: radEq,
    finalize: (_plan, _proof, actual) => ({ kind: 'fixture-publication', renderPlan: actual }),
  };
  let current = true,
    rechecks = 0;
  const state: CheckedCompetitionFinalState<FixtureGraphPlan> = {
    plans: [plan],
    context,
    attempts: [{ id: plan.id, allocatedLimits: limits, found }],
    candidates: { available: 1, attempted: 1, completed: 1, batchSize: 1, budget: 1, capHit: false, unsearchedPlanIds: [] },
    completeObjective: { id: 'checked-fixture-resource-count', rank: () => ({ cost: 1, signature: 'checked-used-union' }) },
    finite: {
      stops: new Set(),
      assertUnchanged: () => {
        if (!current) throw Error('Stale source frame');
      },
    },
    finalCheck: ({ plan: selected, found: selectedFound, limits: selectedLimits, context: selectedContext }) => {
      rechecks++;
      if (selected !== plan || selectedFound.proof !== proof || selectedFound.renderPlan !== renderPlan)
        throw Error('Foreign checked fixture event');
      return replayAcyclicProgram(snapshot, selectedFound.candidate, selectedFound.store, registry, selectedLimits, fixtureAuthority, {
        context: selectedContext,
        goalPolicy,
      });
    },
  };
  return {
    found,
    request,
    state,
    wire,
    snapshot,
    registry,
    limits,
    context,
    goalPolicy,
    proof,
    renderPlan,
    rechecks: () => rechecks,
    changeSource: () => {
      current = false;
    },
  };
}

it('transports a distinct checked graph plan through the same reducer and its explicit fresh checker', () => {
  const f = fixture();
  // Ordinary mathematical replay accepts the program; finite ancestor membership is a separate question.
  expect(
    replay(f.snapshot, f.wire.candidate, f.wire.store, f.registry, f.limits, fixtureAuthority, {
      context: f.context,
      goalPolicy: f.goalPolicy,
    }).ok,
  ).toBe(true);
  expect(
    replayAncestorProgram(f.snapshot, f.wire.candidate, f.wire.store, f.registry, f.limits, fixtureAuthority, {
      context: f.context,
      goalPolicy: f.goalPolicy,
    }),
  ).toMatchObject({ ok: false, error: 'Conclusion depends on itself' });
  if (false) {
    // @ts-expect-error A non-school render plan requires an explicit checked finalization contract.
    selectCheckedCompetition(f.request, { ...f.state, finalCheck: undefined });
  }
  const result = selectCheckedCompetition(f.request, f.state);
  expect(result.status).toBe('selected');
  expect(result).toMatchObject({ authority: 'owning-adapter-revalidation-required' });
  if (result.status !== 'selected') throw Error(result.status);
  expect(f.rechecks()).toBe(1);
  expect(result.renderPlan).toBe(f.renderPlan);
  expect(result.finalized).toEqual({ kind: 'fixture-publication', renderPlan: f.renderPlan });
  expect(result.selection?.score).toBe(1);
  expect(result.renderPlan.cost).toBe(4);
  expect(result.selection?.objective).toBe('checked-fixture-resource-count');
});

it('revalidates the owner after the explicit checker before returning selection data', () => {
  const f = fixture(),
    original = f.state.finalCheck;
  expect(() =>
    selectCheckedCompetition(f.request, {
      ...f.state,
      finalCheck: (selected) => {
        const result = original(selected);
        f.changeSource();
        return result;
      },
    }),
  ).toThrow('Stale source frame');
});

it('rejects a failed or changed fresh witness without trusting a retained publication', () => {
  const f = fixture();
  expect(
    selectCheckedCompetition(f.request, { ...f.state, finalCheck: () => ({ ok: false, error: 'Original issuer refused' }) }),
  ).toMatchObject({ status: 'invalid-input', reason: 'replay' });
  const changed: ReplayedProof = { ...f.proof, cost: f.proof.cost + 1 };
  expect(selectCheckedCompetition(f.request, { ...f.state, finalCheck: () => ({ ok: true, proof: changed }) })).toMatchObject({
    status: 'invalid-input',
    reason: 'replay',
  });
});

it('never lets an extra structural callback replace the ordinary legacy replay boundary', () => {
  const f = fixture();
  const request: CompetitionRequest<Rad> = { ...f.request, finalize: undefined, observeCandidates: undefined };
  const renderPlan = { cost: f.proof.cost, blocks: [{ id: 'checked-apps', applications: f.proof.applications, dependsOn: [] }] };
  const { completedGoals: _completedGoals, ...legacyFound } = f.found;
  const state = {
    plans: f.state.plans,
    context: f.state.context,
    candidates: f.state.candidates,
    completeObjective: f.state.completeObjective,
    finite: f.state.finite,
    attempts: [{ ...f.state.attempts[0], found: { ...legacyFound, renderPlan } }],
    finalCheck: () => {
      throw Error('Must not replace legacy replay');
    },
  };
  expect(finalizeCompetition(request, state)).toMatchObject({ status: 'invalid-input', reason: 'replay' });
});

it.each(['finalCheck', 'finite', 'completeObjective'] as const)(
  'refuses missing native selection %s before invoking any callbacks',
  (key) => {
    const f = fixture();
    let calls = 0;
    const state: Record<string, unknown> = {
      ...f.state,
      finalCheck: () => {
        calls++;
        return { ok: true, proof: f.proof };
      },
      finite: {
        stops: new Set(),
        assertUnchanged: () => {
          calls++;
        },
      },
      completeObjective: {
        id: 'probe',
        rank: () => {
          calls++;
          return { cost: 1, signature: 'probe' };
        },
      },
    };
    delete state[key];
    expect(() => selectCheckedCompetition(f.request, state as unknown as CheckedCompetitionFinalState<FixtureGraphPlan>)).toThrow(
      'explicit data ports',
    );
    expect(calls).toBe(0);
  },
);

it('refuses an accessor final-check port without executing its getter', () => {
  const f = fixture();
  let calls = 0;
  const state = Object.defineProperty({ ...f.state }, 'finalCheck', {
    get: () => {
      calls++;
      return f.state.finalCheck;
    },
  });
  expect(() => selectCheckedCompetition(f.request, state)).toThrow('explicit data ports');
  expect(calls).toBe(0);
});

it.each(['readValue', 'equalValues'] as const)('revalidates native selection after the final %s callback', (key) => {
  const f = fixture();
  let calls = 0;
  const request =
    key === 'readValue'
      ? {
          ...f.request,
          readValue: (...args: Parameters<typeof f.request.readValue>) => {
            const result = f.request.readValue(...args);
            if (++calls === 2) f.changeSource();
            return result;
          },
        }
      : {
          ...f.request,
          equalValues: (...args: Parameters<typeof f.request.equalValues>) => {
            const result = f.request.equalValues(...args);
            if (++calls === 2) f.changeSource();
            return result;
          },
        };
  expect(() => selectCheckedCompetition(request, f.state)).toThrow('Stale source frame');
});

it('uses one canonical retention ledger across checked producers and refuses raised or accessor limits', () => {
  const f = fixture();
  let guards = 0;
  const state = createFiniteCandidateRetentionLedger(
    () => {
      guards++;
    },
    { retained: 1 },
  );
  expect(guards).toBe(0);
  expect(state.limits).toEqual({ retained: 1, encodedBytes: 16 * 1024 * 1024 });
  expect(FINITE_CANDIDATE_RETENTION_LIMITS).toEqual({ retained: 256, encodedBytes: 16 * 1024 * 1024 });
  expect(Object.isFrozen(FINITE_CANDIDATE_RETENTION_LIMITS)).toBe(true);
  expect(Object.isFrozen(state.limits)).toBe(true);
  const offer = () =>
    retainFiniteCandidate({
      request: f.request,
      plan: f.state.plans[0],
      event: f.found,
      objective: f.state.completeObjective,
      state,
      render: () => f.renderPlan,
    });
  expect(offer().status).toBe('retained');
  const bytes = state.encodedBytes;
  expect(bytes).toBeGreaterThan(0);
  expect(offer()).toEqual({ status: 'stopped', reason: 'retained' });
  expect(state.retained).toBe(1);
  expect(state.encodedBytes).toBe(bytes);
  expect(guards).toBe(4);
  expect(() => createFiniteCandidateRetentionLedger(() => {}, { retained: 257 })).toThrow('retained limit');
  let reads = 0;
  expect(() =>
    createFiniteCandidateRetentionLedger(
      () => {},
      Object.defineProperty({}, 'retained', {
        get: () => {
          reads++;
          return 1;
        },
      }),
    ),
  ).toThrow('getters');
  expect(reads).toBe(0);
});

it('authenticates canonical retention handles and keeps private counters monotone without calling supplied methods', () => {
  let calls = 0;
  const ledger = createFiniteCandidateRetentionLedger(
    () => {
      calls++;
    },
    { retained: 2, encodedBytes: 256 },
  );
  const before = finiteCandidateRetentionLedgerView(ledger)!;
  expect(before).toMatchObject({ retained: 0, encodedBytes: 0, counters: 'cumulative-monotone' });
  ledger.retained++;
  ledger.encodedBytes += 128;
  expect(finiteCandidateRetentionLedgerView(ledger)).toMatchObject({ retained: 1, encodedBytes: 128 });
  expect(before.retained).toBe(0);
  expect(Object.isFrozen(before)).toBe(true);
  expect(() => {
    ledger.retained = 0;
  }).toThrow('monotone');
  expect(() => {
    ledger.encodedBytes = 0;
  }).toThrow('monotone');
  expect(() => Object.defineProperty(ledger, 'retained', { value: 0 })).toThrow();
  expect(() => Object.defineProperty(ledger, 'limits', { value: { retained: 999, encodedBytes: 999 } })).toThrow();
  expect(finiteCandidateRetentionLedgerView({ ...ledger })).toBeUndefined();
  const fake = Object.defineProperty({}, 'retained', {
    get: () => {
      calls++;
      return 0;
    },
  });
  expect(finiteCandidateRetentionLedgerView(fake as typeof ledger)).toBeUndefined();
  expect(
    finiteCandidateRetentionLedgerView(
      new Proxy(ledger, {
        get: () => {
          calls++;
          return 0;
        },
      }),
    ),
  ).toBeUndefined();
  expect(calls).toBe(0);
  expect(finiteCandidateRetentionLedgerView(ledger)).toMatchObject({ retained: 1, encodedBytes: 128 });
});
