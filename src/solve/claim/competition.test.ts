import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { radEq } from '../../math/rad';
import { compete, type CompetitionPlan, type CompetitionRequest } from './competition';
import { application, candidate, fixtureAuthority, GOAL, graphRule, q, R, ref, source, world, X } from './core.testSupport';
import { auxiliaryId, factKey, freezeSnapshot } from './identity';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { PILOT_PROOF_CONTEXT } from './policy';
import { buildRenderPlan, buildSchoolRenderPlan } from './render';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';
import { isSchoolContinuationPlan, schoolPlanRootBlock } from './schoolRenderPlan';
import type { RenderPlan } from './types';
import { replay, searchLimits } from './replay';
import { search } from './search';
import type { Claim, GoalProofPolicy, ProofContext, RenderPolicy, RuleBinding, RuleRegistry, SearchResult, SearchStats } from './types';

// Search is deliberately cached: these tests exercise competition and real public replay, not enumeration.
vi.mock('./search', () => ({ search: vi.fn() }));
const searchMock = vi.mocked(search);
const direct: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
const intermediate: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
const indirect: RuleBinding = { kind: 'distance.zero', point: 'D', plane: 'base' };
const whole: RenderPolicy = { id: 'whole', split: (block) => [block.applications.map((app) => app.id)] };
const split: RenderPolicy = { id: 'split', split: (block) => block.applications.map((app) => [app.id]) };
const accept = { id: 'fixture-method', accept: () => true };
const goal = (claim: Claim) => factKey(claim) === factKey(GOAL);
const stats = (overrides: Partial<SearchStats> = {}): SearchStats => ({
  proposals: 0,
  combinations: 0,
  expansions: 0,
  goals: 0,
  applications: 0,
  facts: 0,
  discarded: 0,
  caps: [],
  pruned: [],
  ...overrides,
});
const missed = (overrides: Partial<SearchStats> = {}): SearchResult => ({
  status: 'not-found',
  reason: 'closure-exhausted',
  store: {},
  stats: stats(overrides),
});
function fixture(directCost = 3, indirectCost = 2, policy = whole, context: ProofContext = PILOT_PROOF_CONTEXT) {
  const snapshot = world();
  const rules: RuleRegistry = [
    source(),
    graphRule(direct, [R], [GOAL], directCost),
    graphRule(intermediate, [R], [X], indirectCost),
    graphRule(indirect, [X], [GOAL]),
  ];
  const admitted = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
  const step = application(snapshot, intermediate, [ref(admitted)], [X]);
  const make = (id: string, long: boolean) => {
    const root = application(snapshot, long ? indirect : direct, [ref(long ? step : admitted)], [GOAL]);
    const payload = candidate(long ? [admitted, step, root] : [admitted, root]);
    const checked = replay(snapshot, payload.candidate, payload.store, rules, {}, fixtureAuthority, { context, goalPolicy: accept });
    if (!checked.ok) throw new Error(checked.error);
    const found: Extract<SearchResult, { status: 'proved' }> = {
      ...payload,
      status: 'proved',
      proof: checked.proof,
      renderPlan: buildRenderPlan(snapshot, checked.proof, rules, { policy }),
      stats: stats({ applications: checked.proof.applications.length, facts: checked.proof.applications.length, goals: 1 }),
      search: 'exhausted',
    };
    const plan: CompetitionPlan = { id, snapshot, rules, goal, goalPolicy: accept };
    return { plan, found };
  };
  const a = make('geometry', false),
    b = make('volume', true);
  // Distinct focused proposer arrays identify each independent cached attempt.
  b.plan = { ...b.plan, rules: [...rules] };
  const request: CompetitionRequest<ReturnType<typeof q>> = {
    plans: [a.plan, b.plan],
    context,
    authority: fixtureAuthority,
    registry: rules,
    renderPolicy: policy,
    readValue: (_plan, claim) => (goal(claim) && claim.kind === 'distance-sq' ? claim.value : null),
    equalValues: radEq,
  };
  searchMock.mockImplementation(({ rules: focused }) => (focused === a.plan.rules ? a.found : b.found));
  return { a, b, rules, request };
}

beforeEach(() => {
  searchMock.mockReset();
});

describe('bounded immutable plan competition', () => {
  it.each([0, 3])('rejects %i plans before search with honest empty statistics', (count) => {
    const { request, a } = fixture();
    const result = compete({ ...request, plans: Array.from({ length: count }, (_, i) => ({ ...a.plan, id: String(i) })) });
    expect(result).toEqual({ status: 'invalid-input', reason: 'plans', attempts: [], stats: stats() });
    expect(searchMock).not.toHaveBeenCalled();
  });

  it('rejects duplicate or empty IDs, invalid budgets and altered focused cost/check metadata', () => {
    const { request, a, b, rules } = fixture();
    const requests = [
      { ...request, plans: [a.plan, { ...b.plan, id: a.plan.id }] },
      { ...request, plans: [{ ...a.plan, id: ' ' }] },
      { ...request, limits: { facts: -1 } },
      ...[{ cost: 0 }, { chapter: 'volumes' as const }, { check: () => null }].map((change) => ({
        ...request,
        plans: [{ ...a.plan, rules: rules.map((rule, index) => (index === 1 ? { ...rule, ...change } : rule)) }],
      })),
    ];
    for (const input of requests)
      expect(compete(input)).toEqual({ status: 'invalid-input', reason: 'plans', attempts: [], stats: stats() });
    expect(searchMock).not.toHaveBeenCalled();
  });

  it('divides exactly six additive quotas by stable plan ID without redistribution or retries', () => {
    const { request } = fixture();
    searchMock.mockReturnValue(missed());
    const limits = searchLimits({
      facts: 7,
      applications: 9,
      proposals: 11,
      combinations: 13,
      expansions: 15,
      goals: 17,
      depth: 5,
      auxiliaries: 2,
      alternatives: 4,
      replayOperations: 101,
    });
    const result = compete({ ...request, plans: [...request.plans].reverse(), limits });
    expect(result.status).toBe('not-found');
    expect(searchMock).toHaveBeenCalledTimes(2);
    expect(result.attempts.map((attempt) => attempt.id)).toEqual(['geometry', 'volume']);
    expect(result.attempts.map((attempt) => attempt.allocatedLimits)).toEqual([
      { ...limits, facts: 4, applications: 5, proposals: 6, combinations: 7, expansions: 8, goals: 9 },
      { ...limits, facts: 3, applications: 4, proposals: 5, combinations: 6, expansions: 7, goals: 8 },
    ]);
    for (const [call] of searchMock.mock.calls) {
      expect(call.context).toEqual(request.context);
      expect(Object.isFrozen(call.context)).toBe(true);
      expect(call.renderPolicy).toBe(request.renderPolicy);
      expect(call.authority).toBe(request.authority);
    }
  });

  it('bounds per-plan corner inventories without changing additive quotas or granting four auxiliaries', () => {
    const { request } = fixture();
    searchMock.mockReturnValue(missed());
    const plans = request.plans.map((plan, index) => ({
      ...plan,
      snapshot: freezeSnapshot({
        ...plan.snapshot,
        section: {
          kind: 'section' as const,
          plane: 'base',
          goalCorners: Array.from({ length: index + 1 }, (_, i) => ({ point: `corner-${i}`, edge: ['A', 'B'] as const })),
        },
      }),
    }));
    for (const cap of [undefined, 0, 1, 99]) {
      const limits = cap === undefined ? {} : { goalCorners: cap };
      const result = compete({ ...request, plans, limits });
      expect(result.status).toBe('not-found');
      expect(result.attempts.map((a) => a.allocatedLimits.goalCorners)).toEqual([Math.min(cap ?? 0, 1), Math.min(cap ?? 0, 2)]);
      expect(result.attempts.every((a) => a.allocatedLimits.auxiliaries === 3)).toBe(true);
      expect(result.attempts.reduce((sum, a) => sum + a.allocatedLimits.proposals, 0)).toBe(searchLimits().proposals);
    }
    for (const auxiliaries of [0, 1, 2, 3, 4, 99]) {
      const result = compete({ ...request, plans, limits: { auxiliaries } });
      expect(result.status).toBe('not-found');
      expect(result.attempts.map((a) => a.allocatedLimits.auxiliaries)).toEqual([Math.min(auxiliaries, 3), Math.min(auxiliaries, 3)]);
      for (const key of ['facts', 'applications', 'proposals', 'combinations', 'expansions', 'goals'] as const)
        expect(result.attempts.reduce((sum, a) => sum + a.allocatedLimits[key], 0)).toBe(searchLimits()[key]);
      expect(searchMock.mock.calls.slice(-2).map(([request]) => request.limits?.auxiliaries)).toEqual([
        Math.min(auxiliaries, 3),
        Math.min(auxiliaries, 3),
      ]);
    }
    searchMock.mockClear();
    expect(compete({ ...request, plans: [{ ...plans[0], auxiliaryAllowance: 4 }] })).toMatchObject({
      status: 'invalid-input',
      attempts: [],
    });
    expect(searchMock).not.toHaveBeenCalled();
  });

  it('raises a plan proposal budget to its own allowance, never below the equal share, unless the request sets the cap', () => {
    const { request } = fixture();
    searchMock.mockReturnValue(missed());
    const base = searchLimits();
    const sized = request.plans.map((plan, index) => ({ ...plan, proposalAllowance: [100, base.proposals][index] }));
    const result = compete({ ...request, plans: sized });
    expect(result.attempts.map((a) => [a.id, a.allocatedLimits.proposals])).toEqual([
      ['geometry', base.proposals / 2],
      ['volume', base.proposals],
    ]);
    // The other additive quotas keep their equal split.
    expect(result.attempts.map((a) => a.allocatedLimits.combinations)).toEqual([base.combinations / 2, base.combinations / 2]);
    const explicit = compete({ ...request, plans: sized, limits: { proposals: 20 } });
    expect(explicit.attempts.map((a) => a.allocatedLimits.proposals)).toEqual([10, 10]);
    searchMock.mockClear();
    for (const proposalAllowance of [-1, 1.5, 1_000_001, Number.NaN])
      expect(compete({ ...request, plans: [{ ...sized[0], proposalAllowance }] })).toMatchObject({
        status: 'invalid-input',
        reason: 'plans',
      });
    expect(searchMock).not.toHaveBeenCalled();
  });

  it('keeps zero caps at zero and gives a sole plan the full original limits', () => {
    const { request, a } = fixture();
    searchMock.mockReturnValue(missed());
    const limits = searchLimits({ facts: 0, applications: 0, proposals: 0, combinations: 0, expansions: 0, goals: 0 });
    const result = compete({ ...request, plans: [a.plan], limits });
    expect(result.attempts[0].allocatedLimits).toEqual(limits);
    expect(searchMock).toHaveBeenCalledTimes(1);
  });

  it('grants only the opted-in plan four auxiliaries without changing the other nine quotas', () => {
    const { request, a, b } = fixture();
    const limits = {
      facts: 13,
      applications: 15,
      proposals: 17,
      combinations: 19,
      expansions: 21,
      goals: 23,
      depth: 7,
      alternatives: 2,
      replayOperations: 1001,
    };
    const baseline = compete({ ...request, limits });
    const opted = compete({ ...request, plans: [a.plan, { ...b.plan, auxiliaryAllowance: 4 }], limits });
    expect(opted.status).toBe('proved');
    expect(opted.attempts.map((attempt) => attempt.allocatedLimits)).toEqual(
      baseline.attempts.map((attempt) => ({ ...attempt.allocatedLimits, auxiliaries: attempt.id === b.plan.id ? 4 : 3 })),
    );
    expect(searchMock.mock.calls.slice(2).map(([call]) => call.limits)).toEqual(opted.attempts.map((attempt) => attempt.allocatedLimits));
    expect(searchMock).toHaveBeenCalledTimes(4);
  });

  it('rejects every allowance except four or undefined before search, even with an explicit cap', () => {
    const { request, a } = fixture();
    for (const auxiliaryAllowance of [null, 0, 3, 5, '4']) {
      const plan = { ...a.plan, auxiliaryAllowance } as unknown as CompetitionPlan;
      expect(compete({ ...request, plans: [plan], limits: { auxiliaries: 4 } })).toEqual({
        status: 'invalid-input',
        reason: 'plans',
        attempts: [],
        stats: stats(),
      });
    }
    expect(searchMock).not.toHaveBeenCalled();
  });

  it('replays a cached four-introduction winner with its allocation and still enforces explicit zero/three caps', () => {
    const base = world();
    const definitions = [
      ['A', 'B'],
      ['A', 'C'],
      ['A', 'D'],
      ['B', 'C'],
    ].map(([a, b]) => ({ kind: 'midpoint' as const, a, b }));
    const snapshot = freezeSnapshot({
      ...base,
      points: {
        ...base.points,
        ...Object.fromEntries(definitions.map((definition) => [auxiliaryId(definition), { origin: 'auxiliary' as const, definition }])),
      },
    });
    const introduced = definitions.map((definition) => {
      const point = auxiliaryId(definition);
      return application(
        snapshot,
        { kind: 'construction.midpoint', point, a: definition.a, b: definition.b },
        [],
        [{ kind: 'division', point, a: definition.a, b: definition.b, t: q('1/2') }],
        [point],
      );
    });
    const rules: RuleRegistry = [
      constructionMidpoint,
      graphRule(
        direct,
        introduced.flatMap((app) => app.outputs),
        [GOAL],
      ),
    ];
    const root = application(
      snapshot,
      direct,
      introduced.map((app) => ref(app)),
      [GOAL],
    );
    const payload = candidate([...introduced, root]);
    const checked = replay(snapshot, payload.candidate, payload.store, rules, { auxiliaries: 4 }, fixtureAuthority, {
      context: PILOT_PROOF_CONTEXT,
      goalPolicy: accept,
    });
    if (!checked.ok) throw new Error(checked.error);
    const found: Extract<SearchResult, { status: 'proved' }> = {
      ...payload,
      status: 'proved',
      proof: checked.proof,
      renderPlan: buildRenderPlan(snapshot, checked.proof, rules, { policy: whole }),
      stats: stats({ applications: 5, facts: 5, goals: 1 }),
      search: 'exhausted',
    };
    searchMock.mockReturnValue(found);
    const plan: CompetitionPlan = {
      id: 'point-plane.generic-projection',
      snapshot,
      rules,
      goal,
      goalPolicy: accept,
      auxiliaryAllowance: 4,
    };
    const request: CompetitionRequest<number> = {
      plans: [plan],
      registry: rules,
      context: PILOT_PROOF_CONTEXT,
      authority: fixtureAuthority,
      renderPolicy: whole,
      readValue: (_plan, claim) => (goal(claim) ? 1 : null),
      equalValues: Object.is,
    };
    for (const limits of [undefined, {}, { auxiliaries: undefined }]) {
      const result = compete({ ...request, limits });
      expect(result.status).toBe('proved');
      expect(result.attempts[0].allocatedLimits.auxiliaries).toBe(4);
      if (result.status === 'proved') {
        expect(result.proof).not.toBe(found.proof);
        expect(result.proof.applications.flatMap((app) => app.introduces)).toHaveLength(4);
      }
    }
    for (const auxiliaries of [0, 3]) {
      const result = compete({ ...request, limits: { auxiliaries } });
      expect(result).toMatchObject({ status: 'invalid-input', reason: 'replay' });
      expect(result.attempts[0].allocatedLimits.auxiliaries).toBe(auxiliaries);
      expect(searchMock.mock.calls.at(-1)![0].limits?.auxiliaries).toBe(auxiliaries);
    }
    const ordinary = compete({ ...request, plans: [{ ...plan, auxiliaryAllowance: undefined }] });
    expect(ordinary).toMatchObject({ status: 'invalid-input', reason: 'replay' });
    expect(ordinary.attempts[0].allocatedLimits.auxiliaries).toBe(3);
  });

  it('chooses lower pedagogical cost even when its actual refined presentation is longer', () => {
    const { request, a, b } = fixture(3, 2, split);
    const result = compete(request);
    expect(a.found.renderPlan.blocks).toHaveLength(2);
    expect(b.found.renderPlan.blocks).toHaveLength(3);
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') return;
    expect(result.planId).toBe('volume');
    expect(result.proof.cost).toBe(2);
    expect(result.renderPlan).toBe(b.found.renderPlan);
    expect(result.store).toBe(b.found.store);
    expect(result.proof).not.toBe(b.found.proof);
    expect(result.proof).toEqual(b.found.proof);
    expect(result.proof.context.method).toBe('synthetic');
    expect(result.attempts.map((attempt) => attempt.found.store)).toEqual([a.found.store, b.found.store]);
    expect(result.stats.applications).toBe(5);
  });

  it('uses the actual refined block count only after equal pedagogical costs', () => {
    const { request, a } = fixture(2, 2, split);
    const result = compete(request);
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') return;
    expect(result.planId).toBe('geometry');
    expect(result.renderPlan).toBe(a.found.renderPlan);
  });

  it('uses structural proof signature before plan IDs or caller order, then stable IDs for identical proofs', () => {
    const { request, a, b } = fixture(2, 2);
    const first = compete(request);
    const second = compete({
      ...request,
      plans: [
        { ...b.plan, id: 'a' },
        { ...a.plan, id: 'z' },
      ],
    });
    expect(first.status).toBe('proved');
    expect(second.status).toBe('proved');
    if (first.status !== 'proved' || second.status !== 'proved') return;
    expect(second.candidate).toEqual(first.candidate);
    searchMock.mockReturnValue(a.found);
    const tied = compete({
      ...request,
      plans: [
        { ...a.plan, id: 'z' },
        { ...a.plan, id: 'a' },
      ],
    });
    expect(tied.status === 'proved' && tied.planId).toBe('a');
  });

  it('requires exact agreement, including the sign of an angle value', () => {
    const { request } = fixture();
    const result = compete({
      ...request,
      readValue: (plan) => ({ cosSquared: q('1/4'), cosSign: plan.id === 'geometry' ? 1 : -1 }),
      equalValues: (a, b) => a.cosSign === b.cosSign && radEq(a.cosSquared, b.cosSquared),
    });
    expect(result.status).toBe('invalid-input');
    expect('reason' in result && result.reason).toBe('inconsistent-plans');
    expect(result.attempts).toHaveLength(2);
    expect(result.stats.applications).toBe(5);
  });

  it('accepts zero as an exact generic value, but rejects a reader that declines the target', () => {
    const { request } = fixture();
    expect(compete({ ...request, readValue: () => 0, equalValues: Object.is }).status).toBe('proved');
    const declined = compete({ ...request, readValue: () => null });
    expect('reason' in declined && declined.reason).toBe('inconsistent-plans');
  });

  it('preserves bounded/pruned attempts even when another plan proves the goal', () => {
    const { request, a, b } = fixture();
    searchMock.mockImplementation(({ rules }) =>
      rules === a.plan.rules
        ? missed({ caps: ['proposals', 'facts', 'facts'], pruned: ['incompatible-producers'], discarded: 4, proposals: 3 })
        : b.found,
    );
    const result = compete(request);
    expect(result.status === 'proved' && result.search).toBe('bounded');
    expect(result.stats.caps).toEqual(['facts', 'proposals']);
    expect(result.stats.pruned).toEqual(['incompatible-producers']);
    expect(result.stats.discarded).toBe(4);
    expect(result.stats.proposals).toBe(3);
    expect(searchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    [{}, 'closure-exhausted'],
    [{ pruned: ['incompatible-producers'] }, 'pruned'],
    [{ caps: ['proposals'], pruned: ['incompatible-producers'] }, 'budget'],
  ] as const)('reports exhausted search honestly with %o', (diagnostics, reason) => {
    const { request } = fixture();
    searchMock.mockReturnValue(missed(diagnostics));
    const result = compete(request);
    expect(result).toMatchObject({ status: 'not-found', reason });
    expect(result.attempts).toHaveLength(2);
    expect(searchMock).toHaveBeenCalledTimes(2);
  });

  it('rechecks source authority and theorem premises even for a cached winning proof', () => {
    const { request, a, rules } = fixture();
    const checkedRule = rules.find((rule) => rule.id === direct.kind)!;
    const check = vi.fn(checkedRule.check);
    const registry = rules.map((rule) => (rule === checkedRule ? { ...rule, check } : rule));
    const plan = { ...a.plan, rules: registry };
    const authority = { validate: vi.fn(fixtureAuthority.validate) };
    searchMock.mockReturnValue(a.found);
    expect(compete({ ...request, plans: [plan], registry, authority }).status).toBe('proved');
    expect(check).toHaveBeenCalledTimes(1);
    expect(authority.validate).toHaveBeenCalledTimes(1);
    check.mockReturnValue(null);
    const rejected = compete({ ...request, plans: [plan], registry, authority });
    expect('reason' in rejected && rejected.reason).toBe('replay');
    expect(searchMock).toHaveBeenCalledTimes(2); // One call per invocation; no fallback after rejected replay.
    const sourceRejected = compete({ ...request, plans: [a.plan], authority: { validate: () => false } });
    expect('reason' in sourceRejected && sourceRejected.reason).toBe('replay');
  });

  it('rechecks the unchanged public volume context and plan policy at the final boundary', () => {
    const context: ProofContext = { ...PILOT_PROOF_CONTEXT, method: 'volume' };
    const { request, a } = fixture(3, 2, whole, context);
    const policy = {
      id: 'volume-audit',
      accept: vi.fn<GoalProofPolicy['accept']>((_snapshot, proof) => proof.context.method === 'volume'),
    };
    searchMock.mockReturnValue(a.found);
    const input = { ...request, plans: [{ ...a.plan, goalPolicy: policy }] };
    expect(compete(input).status).toBe('proved');
    expect(searchMock.mock.calls[0][0].context).toEqual(context);
    expect(searchMock.mock.calls[0][0].goalPolicy).toBe(policy);
    expect(policy.accept).toHaveBeenCalledTimes(1);
    policy.accept.mockReturnValue(false);
    const rejected = compete(input);
    expect('reason' in rejected && rejected.reason).toBe('replay');
  });

  it('rechecks target identity and exact value after independent replay', () => {
    const { request, a } = fixture();
    searchMock.mockReturnValue(a.found);
    const goalCheck = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);
    const changedTarget = compete({ ...request, plans: [{ ...a.plan, goal: goalCheck }] });
    expect('reason' in changedTarget && changedTarget.reason).toBe('replay');
    const readValue = vi.fn().mockReturnValueOnce(q('1')).mockReturnValue(q('2'));
    const changedValue = compete({ ...request, plans: [a.plan], readValue });
    expect('reason' in changedValue && changedValue.reason).toBe('replay');
  });
});

describe('school continuation competition seam with cached search', () => {
  it.each([1, 2])('keeps cost first and ranks actual continuation blocks at cost %i', (directCost) => {
    const { a, b, rules, request } = fixture(directCost, 2);
    const schoolPresentation: SchoolContinuationPolicy = {
      id: 'cached-test-continuation',
      select: (_snapshot, proof) => ({
        mode: 'canonical',
        expandOwners: [proof.applications.find((app) => app.rule === 'source.admit')!.id],
      }),
    };
    const renderPlan = buildSchoolRenderPlan(a.plan.snapshot, a.found.proof, rules, { schoolPresentation });
    expect(isSchoolContinuationPlan(renderPlan)).toBe(true);
    expect(renderPlan.blocks.length).toBeGreaterThan(b.found.renderPlan.blocks.length);
    const expanded = { ...a.found, renderPlan };
    searchMock.mockImplementation(({ rules: focused }) => (focused === a.plan.rules ? expanded : b.found));
    const result = compete({ ...request, schoolPresentation });
    if (result.status !== 'proved') throw Error('Expected cached winner');
    expectTypeOf(result.renderPlan).toEqualTypeOf<SchoolRenderPlan>();
    expect(result.planId).toBe(directCost < 2 ? a.plan.id : b.plan.id);
    expect(result.renderPlan).toBe(directCost < 2 ? renderPlan : b.found.renderPlan);
    expect(result.proof.cost).toBe(directCost < 2 ? directCost : 2);
    expect(schoolPlanRootBlock(result.renderPlan, result.proof.root)).toBeDefined();
    for (const [sent] of searchMock.mock.calls) expect(sent.schoolPresentation).toBe(schoolPresentation);
  });

  it('preserves legacy result inference and returns the cached plan itself', () => {
    const { a, request } = fixture(1, 2);
    const result = compete(request);
    if (result.status !== 'proved') throw Error('Expected cached winner');
    expectTypeOf(result.renderPlan).toEqualTypeOf<RenderPlan>();
    expect(result.renderPlan).toBe(a.found.renderPlan);
  });
});
