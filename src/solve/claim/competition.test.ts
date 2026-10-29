import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { compareTeachingPool, teachingPromotionGate } from '../bench/teachingComparison';
import { TEACHING_WEIGHTS } from './teachingQuality';
import { radEq } from '../../math/rad';
import { compete, type CompetitionPlan, type CompetitionRequest } from './competition';
import { application, candidate, fixtureAuthority, GOAL, graphRule, q, R, ref, source, world, X } from './core.testSupport';
import { auxiliaryId, factKey, freezeSnapshot } from './identity';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { PILOT_PROOF_CONTEXT } from './policy';
import { buildRenderPlan, buildSchoolRenderPlan } from './render';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';
import { isSchoolContinuationPlan, schoolPlanRootBlock } from './schoolRenderPlan';
import type { RenderPlan, ReplayedProof } from './types';
import { replay, searchLimits } from './replay';
import { search } from './search';
import { sectionConstructionSlots, sectionInitialSlots } from './competitionSchedule';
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
  it('excludes a lower-score final-format rejection and retains the printable independently replayed rival', () => {
    const { request } = fixture(0, 8);
    const finalized: string[] = [];
    const result = compete({
      ...request,
      finalize: (plan) => {
        finalized.push(plan.id);
        if (plan.id === 'geometry') throw Error('Teacher label exceeds the unchanged note bound');
        return { printed: plan.id };
      },
    });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.planId).toBe('volume');
    expect(result.finalized).toEqual({ printed: 'volume' });
    expect(result.selection?.rejected).toMatchObject([
      { plan: 'geometry', error: 'Error: Teacher label exceeds the unchanged note bound' },
    ]);
    expect(finalized.sort()).toEqual(['geometry', 'volume']);
  });

  it('prefers a rival without content gaps and records the deferred gapped one in the selection diagnostics', () => {
    const { request } = fixture(0, 8);
    const result = compete({
      ...request,
      finalize: (plan) => ({ printed: plan.id }),
      gaps: (finalized) => ((finalized as { printed: string }).printed === 'geometry' ? ['Operand is not displayed'] : []),
    });
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.planId).toBe('volume');
    expect(result.selection?.finalization?.incomplete).toEqual([{ plan: 'geometry', gaps: ['Operand is not displayed'] }]);
    expect(result.selection?.finalization?.published).toBeUndefined();
  });

  it('publishes the best formatted argument when no rival is complete and shows its gaps in the diagnostics', () => {
    const { request } = fixture(0, 8);
    const result = compete({
      ...request,
      finalize: (plan) => ({ printed: plan.id }),
      gaps: (finalized) => [`Conclusion is not stated in ${(finalized as { printed: string }).printed}`],
    });
    if (result.status !== 'proved') throw Error(result.status);
    const finalization = result.selection?.finalization;
    expect(finalization?.incomplete?.map((entry) => entry.plan)).toContain(result.planId);
    expect(finalization?.published).toEqual({ plan: result.planId, gaps: [`Conclusion is not stated in ${result.planId}`] });
    expect(finalization?.incomplete?.length).toBe(finalization?.attempted);
  });

  it.each([false, true])('finalizes real retained goals of one search and replays its printable rival (reverse=%s)', async (reverse) => {
    const actual = await vi.importActual<typeof import('./search')>('./search');
    const { request, a, b } = fixture(0, 8);
    searchMock.mockImplementation(actual.search);
    const rules = reverse ? [...a.plan.rules].reverse() : a.plan.rules;
    const finalized = vi.fn((_plan: CompetitionPlan, proof: ReplayedProof) => {
      if (proof.root.app === a.found.proof.root.app) throw Error('final formula exceeds presentation bound');
      return { root: proof.root, checked: true };
    });
    const result = compete({ ...request, plans: [{ ...a.plan, rules }], finalize: finalized });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.proof.root).toEqual(b.found.proof.root);
    expect(result.selection?.rejected).toMatchObject([{ plan: a.plan.id, root: a.found.proof.root }]);
    expect(result.selection?.retained).toBeGreaterThanOrEqual(2);
    expect(result.finalized).toEqual({ root: b.found.proof.root, checked: true });
    expect(finalized).toHaveBeenCalledTimes(2);
    expect(result.attempts[0].found).not.toHaveProperty('completedGoals');
    expect(
      replay(result.snapshot, result.candidate, result.store, request.registry, result.attempts[0].allocatedLimits, fixtureAuthority, {
        context: request.context,
        goalPolicy: a.plan.goalPolicy,
      }).ok,
    ).toBe(true);
  });

  it('checks all exact values before filtering an unprintable completed rival', () => {
    const { request } = fixture();
    const finalize = vi.fn((plan: CompetitionPlan) => {
      if (plan.id === 'volume') throw Error('unprintable');
      return {};
    });
    const result = compete({ ...request, readValue: (plan) => q(plan.id === 'geometry' ? '1' : '2'), finalize });
    expect(result.status).toBe('invalid-input');
    expect('reason' in result && result.reason).toBe('inconsistent-plans');
    expect(finalize).not.toHaveBeenCalled();
  });

  it('uses one explicit base mode for the whole retained collection if any arithmetic model is unknown', () => {
    const { request } = fixture();
    const result = compete({ ...request, finalize: (plan) => ({ printed: plan.id }) });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.selection?.mode).toBe('base');
    expect(result.selection?.arithmeticRole).toBe('diagnostic');
    expect(result.selection?.unknownRules.length).toBeGreaterThan(0);
    for (const score of result.selection!.scores) expect(score.score).toBe(score.base);
  });

  it('excludes explicitly forbidden mandatory plan chapters before allocating search work', () => {
    const { request, a, b } = fixture();
    const context = {
      ...PILOT_PROOF_CONTEXT,
      curriculum: {
        provenance: 'explicit' as const,
        chapters: ['foundations', 'planimetry', 'perpendicularity', 'parallelism', 'polyhedra'] as ProofContext['chapter'][],
      },
    };
    const result = compete({ ...request, context, plans: [a.plan, { ...b.plan, requiredChapters: ['volumes'] }] });
    expect(result.status).toBe('proved');
    expect(searchMock).toHaveBeenCalledTimes(1);
    expect(searchMock.mock.calls[0][0].rules).toBe(a.plan.rules);
    expect(searchMock.mock.calls[0][0].context).toEqual(context);
  });

  it('reports every final rejection without accepting an unprintable proof', () => {
    const { request } = fixture();
    const result = compete({
      ...request,
      finalize: () => {
        throw Error('unchanged format bound');
      },
    });
    expect(result.status).toBe('not-found');
    expect(result.finalizationRejected).toHaveLength(2);
    expect(result.finalizationRejected?.every((item) => item.root.app)).toBe(true);
  });

  it.each([0])('rejects %i plans before search with honest empty statistics', (count) => {
    const { request, a } = fixture();
    const result = compete({ ...request, plans: Array.from({ length: count }, (_, i) => ({ ...a.plan, id: String(i) })) });
    expect(result).toEqual({ status: 'invalid-input', reason: 'plans', attempts: [], stats: stats() });
    expect(searchMock).not.toHaveBeenCalled();
  });

  it('admits more than three finite plans and reports an explicit candidate cap', () => {
    const { request, a } = fixture();
    searchMock.mockReturnValue(missed());
    const plans = Array.from({ length: 40 }, (_, i) => ({ ...a.plan, id: `plan-${String(i).padStart(2, '0')}` }));
    const result = compete({ ...request, plans, candidateBudget: 5, limits: { proposals: 100 } });
    expect(result).toMatchObject({
      status: 'not-found',
      reason: 'budget',
      candidates: { available: 40, attempted: 5, budget: 5, capHit: true },
    });
    expect(result.candidates?.unsearchedPlanIds).toEqual(plans.slice(5).map((p) => p.id));
    expect(result.attempts.map((a) => a.allocatedLimits.proposals)).toEqual([34, 33, 33, 50, 50]);
    expect(searchMock).toHaveBeenCalledTimes(5);
  });

  it('schedules technique classes fairly and keeps cap evidence on a replayed winner', () => {
    const { request, a } = fixture();
    searchMock.mockReturnValue(a.found);
    const fans = Array.from({ length: 40 }, (_, i) => ({ ...a.plan, id: `fan-${String(i).padStart(2, '0')}`, searchClass: 'fan' }));
    const projection = { ...a.plan, id: 'projection', searchClass: 'projection' };
    const result = compete({ ...request, plans: [...fans, projection], candidateBudget: 2 });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') return;
    expect(result.attempts.map((a) => a.id)).toEqual(['fan-00', 'projection']);
    expect(result.search).toBe('bounded');
    expect(result.candidates).toMatchObject({
      available: 41,
      attempted: 2,
      capHit: true,
      unsearchedPlanIds: fans.slice(1).map((p) => p.id),
    });
  });

  it('gives meaningful batches the recycled actual work instead of dividing every proof by all candidates', () => {
    const { request, a } = fixture();
    const plans = Array.from({ length: 12 }, (_, i) => ({ ...a.plan, id: `plan-${String(i).padStart(2, '0')}` }));
    searchMock.mockImplementation(({ limits }) =>
      missed({
        facts: Math.min(100, limits?.facts ?? 0),
        applications: Math.min(100, limits?.applications ?? 0),
        combinations: Math.min(100, limits?.combinations ?? 0),
      }),
    );
    const result = compete({ ...request, plans });
    expect(result.attempts.every((a) => a.allocatedLimits.facts === 512 && a.allocatedLimits.applications === 2048)).toBe(true);
    expect(result.attempts.slice(0, 3).map((a) => a.allocatedLimits.combinations)).toEqual([2731, 2731, 2730]);
    expect(result.attempts.slice(3, 6).map((a) => a.allocatedLimits.combinations)).toEqual([2631, 2631, 2630]);
    expect(result.candidates).toMatchObject({ available: 12, attempted: 12, completed: 12, batchSize: 3, capHit: false });
    expect(result.stats.combinations).toBeLessThanOrEqual(searchLimits().combinations);
  });

  it('reserves a first sample for later technique classes before recycling work to sibling fans', () => {
    const { request, a } = fixture();
    const plans = Array.from({ length: 4 }, (_, i) => ({ ...a.plan, id: `technique-${i}`, searchClass: `technique-${i}` }));
    searchMock.mockReturnValue(missed({ facts: 100, applications: 100, combinations: 100 }));
    const result = compete({ ...request, plans });
    expect(result.attempts.map((a) => a.allocatedLimits.combinations)).toEqual([2048, 2048, 2048, 7892]);
    expect(result.attempts.every((a) => a.allocatedLimits.facts === 512)).toBe(true);
    expect(result.candidates).toMatchObject({ attempted: 4, completed: 4, capHit: false });
  });

  it('uses a finite within-family enumeration estimate without overriding fair technique sampling', () => {
    const { request, a } = fixture();
    searchMock.mockReturnValue(missed());
    const plans = [
      { ...a.plan, id: 'a-expensive', searchClass: 'fan', searchPriority: 100 },
      { ...a.plan, id: 'b-simple', searchClass: 'fan', searchPriority: 1 },
      { ...a.plan, id: 'projection', searchClass: 'projection', searchPriority: 1000 },
    ];
    const result = compete({ ...request, plans, candidateBudget: 2 });
    expect(result.attempts.map((attempt) => attempt.id)).toEqual(['b-simple', 'projection']);
    expect(result.candidates?.unsearchedPlanIds).toEqual(['a-expensive']);
    expect(compete({ ...request, plans: [{ ...a.plan, searchPriority: Number.NaN }] })).toMatchObject({
      status: 'invalid-input',
      reason: 'plans',
    });
  });

  it('reserves an opportunity for distinct dependency approaches before equivalent variants', () => {
    const { request, a } = fixture();
    searchMock.mockReturnValue(missed({ proposals: 1, combinations: 1, expansions: 1, goals: 1 }));
    const plans = [
      ...Array.from({ length: 8 }, (_, i) => ({
        ...a.plan,
        id: `variant-${i}`,
        searchClass: 'direct',
        searchApproach: 'median-dependencies',
        searchPriority: 1,
      })),
      { ...a.plan, id: 'structural', searchClass: 'direct', searchApproach: 'midline-and-plane', searchPriority: 2 },
      ...Array.from({ length: 8 }, (_, i) => ({
        ...a.plan,
        id: `fan-${i}`,
        searchClass: 'fan',
        searchApproach: 'fan-dependencies',
        searchPriority: 1,
      })),
    ];
    for (const inventory of [plans, [...plans].reverse()]) {
      const result = compete({
        ...request,
        plans: inventory,
        candidateBudget: 3,
        limits: { proposals: 90, combinations: 90, expansions: 90, goals: 90 },
      });
      expect(result.attempts.map((a) => a.id)).toEqual(['variant-0', 'fan-0', 'structural']);
      expect(result.attempts.map((a) => a.allocatedLimits.proposals)).toEqual([30, 30, 30]);
      expect(result.attempts.every((a) => a.searchApproach && a.searchPriority !== undefined)).toBe(true);
      expect(result.stats.proposals).toBeLessThanOrEqual(90);
      expect(result.candidates?.unsearchedPlanIds).toHaveLength(14);
    }
    expect(compete({ ...request, plans: [{ ...a.plan, searchApproach: ' ' }] })).toMatchObject({
      status: 'invalid-input',
      reason: 'plans',
    });
  });

  it('keeps a useful initial allocation when a technique has many distinct dependency approaches', () => {
    const { request, a } = fixture();
    searchMock.mockImplementation(({ limits }) => missed({ proposals: limits!.proposals, combinations: 1, expansions: 1, goals: 1 }));
    const plans = Array.from({ length: 32 }, (_, i) => ({
      ...a.plan,
      id: `approach-${String(i).padStart(2, '0')}`,
      searchClass: 'direct',
      searchApproach: `geometry-${i}`,
      searchPriority: i,
    }));
    const result = compete({ ...request, plans, limits: { proposals: 90 } });
    expect(result.attempts.map((a) => a.allocatedLimits.proposals)).toEqual([30, 30, 30]);
    expect(new Set(result.attempts.map((a) => a.searchApproach)).size).toBe(3);
    expect(result.stats.proposals).toBe(90);
    expect(result.candidates).toMatchObject({
      available: 32,
      attempted: 3,
      capHit: true,
      unsearchedPlanIds: plans.slice(3).map((p) => p.id),
    });
  });

  it('samples distinct admitted construction snapshots before formula and technique variants without growing the envelope', () => {
    const { request, a } = fixture();
    const construction = (name: string) =>
      freezeSnapshot({ ...a.plan.snapshot, reservedNames: [name], section: { kind: 'section' as const, plane: 'base', goalCorners: [] } });
    const first = construction('first'),
      second = construction('second');
    const plans = [
      ...Array.from({ length: 20 }, (_, i) => ({
        ...a.plan,
        id: `variant-${i}`,
        snapshot: first,
        searchClass: 'fan',
        searchPriority: i,
      })),
      { ...a.plan, id: 'other-construction', snapshot: second, searchClass: 'fan', searchPriority: 100 },
    ];
    searchMock.mockImplementation(({ limits }) =>
      missed({ proposals: limits!.proposals, combinations: limits!.combinations, expansions: limits!.expansions, goals: limits!.goals }),
    );
    for (const inventory of [plans, [...plans].reverse()]) {
      const result = compete({ ...request, plans: inventory, limits: { proposals: 90, combinations: 90, expansions: 90, goals: 90 } });
      expect(result.attempts.slice(0, 2).map((a) => a.id)).toEqual(['variant-0', 'other-construction']);
      expect(result.stats).toMatchObject({ proposals: 90, combinations: 90, expansions: 90, goals: 90 });
      expect(result.candidates?.unsearchedPlanIds).toContain('variant-2');
      expect(result.candidates?.scheduling).toMatchObject({ activeWorkspaceLimit: 1, pendingFamilies: [] });
      const limited = compete({ ...request, plans: inventory, candidateBudget: 1 });
      expect(limited.candidates?.scheduling?.pendingFamilies).toEqual([{ snapshot: second.id, reason: 'candidate-budget' }]);
    }
  });

  it('preserves the first opportunity of each mathematical technique before repeated-lane construction sampling', () => {
    const { request, a } = fixture();
    const first = freezeSnapshot({ ...a.plan.snapshot, section: { kind: 'section', plane: 'base', goalCorners: [] } });
    const second = freezeSnapshot({ ...first, reservedNames: ['second'] });
    const plans = [
      { ...a.plan, id: 'direct', snapshot: first, searchClass: 'direct' },
      { ...a.plan, id: 'fan', snapshot: first, searchClass: 'fan' },
      { ...a.plan, id: 'parallel-bases', snapshot: first, searchClass: 'parallel-bases' },
      { ...a.plan, id: 'fan-other-construction', snapshot: second, searchClass: 'fan' },
    ];
    searchMock.mockImplementation(({ limits }) =>
      missed({ proposals: limits!.proposals, combinations: limits!.combinations, expansions: limits!.expansions, goals: limits!.goals }),
    );
    const result = compete({ ...request, plans });
    expect(result.attempts.map((a) => a.id)).toEqual(['direct', 'fan', 'parallel-bases']);
    expect(result.candidates?.scheduling?.pendingFamilies).toEqual([{ snapshot: second.id, reason: 'resource-budget' }]);
  });

  it('bounds section breadth by actual available technique slots rather than the position of a rare occurrence', () => {
    expect(sectionInitialSlots([])).toBe(0);
    expect(sectionInitialSlots([{ searchClass: 'direct' }])).toBe(1);
    expect(sectionInitialSlots([{ searchClass: 'direct' }, { searchClass: 'direct' }, { searchClass: 'direct' }])).toBe(2);
    expect(sectionInitialSlots([{ searchClass: 'direct' }, { searchClass: 'fan' }])).toBe(2);
    const skewed = ['direct', 'fan', 'direct', 'direct', 'fan'].map((searchClass) => ({ searchClass }));
    expect(sectionInitialSlots(skewed)).toBe(4);
    expect(sectionInitialSlots(skewed.slice(0, 3))).toBe(3);
    const { a } = fixture();
    const sameBoundary = ['fan', 'partition', 'projection', 'strip'].map((searchClass) => ({
      ...a.plan,
      searchClass,
      searchApproach: 'one-boundary',
    }));
    expect(sectionConstructionSlots(sameBoundary)).toBe(4);
  });

  it('broadens only default section allocation while preserving explicit batches, engines and shared caller ceilings', () => {
    const { request, a } = fixture();
    const snapshot = freezeSnapshot({ ...a.plan.snapshot, section: { kind: 'section', plane: 'base', goalCorners: [] } });
    const plans = ['direct', 'fan'].flatMap((searchClass) =>
      Array.from({ length: 4 }, (_, index) => ({ ...a.plan, id: `${searchClass}-${index}`, snapshot, searchClass })),
    );
    const limits = { proposals: 90, combinations: 90, expansions: 90, goals: 90 };
    searchMock.mockImplementation(({ limits }) =>
      missed({ proposals: limits!.proposals, combinations: limits!.combinations, expansions: limits!.expansions, goals: limits!.goals }),
    );
    const sectionRequest = { ...request, plans, limits, teaching: { domain: 'section' as const, weights: null } };
    const broad = compete(sectionRequest);
    expect(broad.attempts.map(({ id }) => id)).toEqual(['direct-0', 'fan-0', 'direct-1', 'fan-1']);
    expect(broad.attempts.map(({ allocatedLimits }) => allocatedLimits.proposals)).toEqual([23, 23, 22, 22]);
    expect(broad.stats).toMatchObject(limits);
    expect(broad.candidates).toMatchObject({ budget: 32, batchSize: 3, attempted: 4 });
    for (const explicit of [{ candidateBatchSize: 3 }, { engine: 'compact' as const }, { engine: 'inference' as const }]) {
      const result = compete({ ...sectionRequest, ...explicit });
      expect(result.attempts.map(({ id }) => id)).toEqual(['direct-0', 'fan-0', 'direct-1']);
      expect(result.stats).toMatchObject(limits);
    }
    // Incidental section data does not change an unrelated adapter's allocation.
    const unrelated = compete({ ...sectionRequest, teaching: { domain: 'distance-point-plane', weights: null } });
    expect(unrelated.attempts).toHaveLength(3);
    expect(compete({ ...request, plans, limits }).attempts).toHaveLength(3);
    const capped = compete({ ...sectionRequest, candidateBudget: 1 });
    expect(capped.attempts).toHaveLength(1);
    expect(capped.attempts[0].allocatedLimits.proposals).toBe(90);
    const small = compete({ ...sectionRequest, plans: [plans[0], plans[4]] });
    expect(small.attempts).toHaveLength(2);
    expect(small.attempts.map(({ allocatedLimits }) => allocatedLimits.proposals)).toEqual([45, 45]);
    const curriculum = compete({
      ...sectionRequest,
      context: { ...request.context, curriculum: { provenance: 'explicit', chapters: ['perpendicularity'] as const } },
      plans: plans.map((plan) => ({
        ...plan,
        requiredChapters: plan.searchClass === 'fan' ? (['volumes'] as const) : (['perpendicularity'] as const),
      })),
    });
    expect(curriculum.attempts.map(({ searchClass }) => searchClass)).toEqual(['direct', 'direct', 'direct']);
    expect(curriculum.candidates?.curriculumExcludedPlanIds).toHaveLength(4);
    expect(curriculum.stats).toMatchObject(limits);
  });

  it('keeps the canonical prefix when a section technique has a late second occurrence', () => {
    const { request, a } = fixture();
    const snapshot = freezeSnapshot({ ...a.plan.snapshot, section: { kind: 'section', plane: 'base', goalCorners: [] } });
    const plans = [
      ...Array.from({ length: 3 }, (_, index) => ({
        ...a.plan,
        id: `direct-${index}`,
        snapshot,
        searchClass: 'direct',
        searchApproach: `approach-${index}`,
      })),
      ...Array.from({ length: 2 }, (_, index) => ({ ...a.plan, id: `fan-${index}`, snapshot, searchClass: 'fan', searchApproach: 'same' })),
    ];
    searchMock.mockImplementation(({ limits }) => missed({ proposals: limits!.proposals, combinations: 1, expansions: 1, goals: 1 }));
    const result = compete({ ...request, plans, teaching: { domain: 'section', weights: null }, limits: { proposals: 80 } });
    expect(result.attempts.map(({ id }) => id)).toEqual(['direct-0', 'fan-0', 'direct-1', 'direct-2']);
    expect(result.attempts.map(({ allocatedLimits }) => allocatedLimits.proposals)).toEqual([20, 20, 20, 20]);
    expect(result.candidates?.unsearchedPlanIds).toEqual(['fan-1']);
    expect(result.stats.proposals).toBe(80);
  });

  it('gives independent section boundaries useful slices before sibling formulas and still reaches a rare projection', () => {
    const { request, a } = fixture();
    const snapshot = freezeSnapshot({ ...a.plan.snapshot, section: { kind: 'section', plane: 'base', goalCorners: [] } });
    const alternate = freezeSnapshot({ ...snapshot, reservedNames: ['independent-boundary'] });
    const plans = [
      ...Array.from({ length: 20 }, (_, index) => ({
        ...a.plan,
        id: `fan-${String(index).padStart(2, '0')}`,
        snapshot,
        searchClass: 'fan',
        searchApproach: 'trace-boundary',
        searchOrigin: 'generated' as const,
        searchPriority: index,
      })),
      {
        ...a.plan,
        id: 'structural',
        snapshot: alternate,
        searchClass: 'fan',
        searchApproach: 'midpoint-boundary',
        searchOrigin: 'declared' as const,
        searchPriority: 100,
      },
      {
        ...a.plan,
        id: 'generated-midpoint-fan',
        snapshot: alternate,
        searchClass: 'fan',
        searchApproach: 'midpoint-boundary',
        searchOrigin: 'generated' as const,
        searchPriority: 1,
      },
      { ...a.plan, id: 'projection', snapshot, searchClass: 'projection', searchApproach: 'trace-boundary', searchPriority: 1 },
    ];
    const limits = { proposals: 120, combinations: 120, expansions: 120, goals: 120 };
    searchMock.mockImplementation(({ limits }) =>
      missed({ proposals: limits!.proposals, combinations: limits!.combinations, expansions: limits!.expansions, goals: limits!.goals }),
    );
    for (const inventory of [plans, [...plans].reverse()]) {
      const result = compete({ ...request, plans: inventory, teaching: { domain: 'section', weights: null }, limits });
      expect(result.attempts.map(({ id }) => id)).toEqual(['fan-00', 'structural', 'projection']);
      expect(result.attempts.map(({ allocatedLimits }) => allocatedLimits.combinations)).toEqual([40, 40, 40]);
      expect(result.stats).toMatchObject(limits);
      expect(result.candidates?.scheduling?.pendingFamilies).toEqual([]);
      // Explicit batch experiments retain the ordinary technique order and the same caller ceilings.
      const explicit = compete({
        ...request,
        plans: inventory,
        teaching: { domain: 'section', weights: null },
        limits,
        candidateBatchSize: 3,
      });
      expect(explicit.attempts.map(({ id }) => id)).toEqual(['fan-00', 'projection', 'generated-midpoint-fan']);
      expect(explicit.stats).toMatchObject(limits);
    }
  });

  it('spends a boundary second slice on an unvisited technique before another generated copy of its original fan', () => {
    const { request, a } = fixture();
    const snapshot = freezeSnapshot({ ...a.plan.snapshot, section: { kind: 'section', plane: 'base', goalCorners: [] } });
    const alternate = freezeSnapshot({ ...snapshot, reservedNames: ['another-boundary'] });
    const plans = ['trace', 'midpoint'].flatMap((boundary) => [
      ...['fan', 'partition', 'projection', 'strip'].map((searchClass, index) => ({
        ...a.plan,
        id: `${boundary}-${searchClass}`,
        snapshot: boundary === 'trace' ? snapshot : alternate,
        searchClass,
        searchApproach: boundary,
        searchOrigin: 'generated' as const,
        searchPriority: index + (boundary === 'midpoint' ? 1 : 0),
      })),
      ...(boundary === 'midpoint'
        ? [
            {
              ...a.plan,
              id: 'original-midpoint-fan',
              snapshot: alternate,
              searchClass: 'fan',
              searchApproach: boundary,
              searchOrigin: 'declared' as const,
              searchPriority: 100,
            },
          ]
        : []),
    ]);
    const limits = { proposals: 120, combinations: 120, expansions: 120, goals: 120 };
    searchMock.mockImplementation(({ limits }) =>
      missed({ proposals: limits!.proposals, combinations: limits!.combinations, expansions: limits!.expansions, goals: limits!.goals }),
    );
    for (const inventory of [plans, [...plans].reverse()]) {
      const result = compete({ ...request, plans: inventory, teaching: { domain: 'section', weights: null }, limits });
      expect(result.attempts.map(({ id }) => id)).toEqual(['trace-fan', 'original-midpoint-fan', 'trace-partition', 'midpoint-projection']);
      expect(result.attempts.map(({ allocatedLimits }) => allocatedLimits.combinations)).toEqual([30, 30, 30, 30]);
      expect(result.stats).toMatchObject(limits);
      expect(result.candidates?.unsearchedPlanIds).toEqual(
        expect.arrayContaining(['midpoint-fan', 'midpoint-partition', 'trace-projection', 'trace-strip', 'midpoint-strip']),
      );
      expect(new Set([...result.attempts.map(({ id }) => id), ...result.candidates!.unsearchedPlanIds])).toEqual(
        new Set(plans.map(({ id }) => id)),
      );
    }
  });

  it('keeps a zero candidate budget observable without searching or rejecting mathematical plans', () => {
    const { request } = fixture();
    const result = compete({ ...request, candidateBudget: 0 });
    expect(result).toMatchObject({
      status: 'not-found',
      reason: 'budget',
      candidates: { available: 2, attempted: 0, budget: 0, capHit: true },
    });
    expect(searchMock).not.toHaveBeenCalled();
    for (const candidateBudget of [-1, 1.5, Number.NaN, 1_000_001])
      expect(compete({ ...request, candidateBudget })).toMatchObject({ status: 'invalid-input', reason: 'plans' });
    for (const candidateBatchSize of [-1, 0, 1.5, Number.NaN, 1_000_001])
      expect(compete({ ...request, candidateBatchSize })).toMatchObject({ status: 'invalid-input', reason: 'plans' });
  });

  it('keeps a winner when screen partition changes both its block count and IDs', () => {
    const { request, a, b } = fixture(2, 2, split);
    const first = compete(request);
    const regrouped = buildRenderPlan(a.plan.snapshot, a.found.proof, request.registry, { policy: whole });
    const regroupedB = buildRenderPlan(b.plan.snapshot, b.found.proof, request.registry, { policy: whole });
    searchMock.mockImplementation(({ rules }) =>
      rules === a.plan.rules ? { ...a.found, renderPlan: regrouped } : { ...b.found, renderPlan: regroupedB },
    );
    const next = compete({ ...request, renderPolicy: whole });
    expect(first.status).toBe('proved');
    expect(next.status).toBe('proved');
    if (first.status !== 'proved' || next.status !== 'proved') return;
    expect(next.planId).toBe(first.planId);
    expect(next.candidate).toEqual(first.candidate);
    expect(next.proof.quality).toEqual(first.proof.quality);
    expect(next.renderPlan.blocks.length).toBeLessThan(first.renderPlan.blocks.length);
  });

  it('preserves three independent rivals under one split request budget', () => {
    const { request, a, b } = fixture();
    const plans = [a.plan, b.plan, { ...a.plan, id: 'area-projection', rules: [...a.plan.rules] }];
    searchMock.mockImplementation(() => missed());
    const limits = { facts: 15, applications: 18, proposals: 21, combinations: 24, expansions: 27, goals: 30 };
    const result = compete({ ...request, plans, limits });
    expect(result.status).toBe('not-found');
    expect(result.attempts.map((attempt) => attempt.id)).toEqual(plans.map((plan) => plan.id).sort());
    expect(searchMock).toHaveBeenCalledTimes(3);
    for (const [key, limit] of Object.entries(limits)) {
      if (key === 'facts' || key === 'applications')
        expect(result.attempts.every((attempt) => attempt.allocatedLimits[key] === limit)).toBe(true);
      else expect(result.attempts.reduce((sum, attempt) => sum + attempt.allocatedLimits[key as keyof typeof limits], 0)).toBe(limit);
    }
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

  it('divides computational work quotas while retaining complete per-plan closure capacities', () => {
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
      { ...limits, proposals: 6, combinations: 7, expansions: 8, goals: 9 },
      { ...limits, proposals: 5, combinations: 6, expansions: 7, goals: 8 },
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
      expect(result.attempts.map((a) => a.allocatedLimits.auxiliaries)).toEqual([auxiliaries, auxiliaries]);
      for (const key of ['proposals', 'combinations', 'expansions', 'goals'] as const)
        expect(result.attempts.reduce((sum, a) => sum + a.allocatedLimits[key], 0)).toBe(searchLimits()[key]);
      expect(searchMock.mock.calls.slice(-2).map(([request]) => request.limits?.auxiliaries)).toEqual([auxiliaries, auxiliaries]);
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

  it('uses mathematical quality and semantic wiring independently of refined block count', () => {
    const { request, a, b } = fixture(2, 2, split);
    const result = compete(request);
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') return;
    expect(result.proof.quality?.cost).toBe(Math.min(a.found.proof.quality!.cost, b.found.proof.quality!.cost));
    expect(result.renderPlan).toBe(result.planId === a.plan.id ? a.found.renderPlan : b.found.renderPlan);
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
  it.each([1, 2])('keeps the same mathematical winner through continuation expansion at legacy cost %i', (directCost) => {
    const { a, b, rules, request } = fixture(directCost, 2);
    const baseline = compete(request);
    if (baseline.status !== 'proved') throw Error('Expected baseline winner');
    searchMock.mockClear();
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
    expect(result.planId).toBe(baseline.planId);
    expect(result.renderPlan).toBe(baseline.planId === a.plan.id ? renderPlan : b.found.renderPlan);
    expect(result.proof.cost).toBe(baseline.proof.cost);
    expect(result.proof.quality).toEqual(baseline.proof.quality);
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

it('formats complete candidates in mathematical order and defers dominated formatting after the first success', () => {
  const { request } = fixture();
  const finalize = vi.fn((plan: CompetitionPlan) => ({ printed: plan.id }));
  const ordinary = compete(request);
  const result = compete({ ...request, finalize });
  expect(ordinary.status).toBe('proved');
  expect(result.status).toBe('proved');
  if (ordinary.status !== 'proved' || result.status !== 'proved') throw Error('Expected checked candidates');
  expect(result.planId).toBe(ordinary.planId);
  expect(result.candidate).toEqual(ordinary.candidate);
  expect(finalize).toHaveBeenCalledTimes(1);
  expect(result.selection?.finalization).toEqual({ attempted: 1, deferred: 1 });
});

it('captures the same bounded concrete pool without changing production ranking or formatting work', () => {
  const { request } = fixture();
  const format = vi.fn((plan: CompetitionPlan) => ({ printed: plan.id }));
  const ordinary = compete({ ...request, finalize: format });
  let captured: import('./competition').CompetitionPool | undefined;
  const observed = compete({
    ...request,
    finalize: format,
    observeCandidates: (pool) => {
      captured = pool;
    },
  });
  expect(observed.status).toBe('proved');
  expect(ordinary.status).toBe('proved');
  if (ordinary.status !== 'proved' || observed.status !== 'proved' || !captured) throw Error('Missing comparison pool');
  expect(observed.planId).toBe(ordinary.planId);
  expect(observed.stats).toEqual(ordinary.stats);
  expect(format).toHaveBeenCalledTimes(2);
  expect(captured.candidates).toHaveLength(2);
  expect(Object.isFrozen(captured.candidates)).toBe(true);
  for (const item of captured.candidates) {
    expect(
      replay(item.plan.snapshot, item.candidate, item.store, captured.registry, item.limits, captured.authority, {
        context: captured.context,
        goalPolicy: item.plan.goalPolicy,
      }).ok,
    ).toBe(true);
    expect(item.finalize).toBeTypeOf('function');
  }
});

it('distinguishes invalid proof, final-format rejection and incomplete teaching feature audit', () => {
  const { request } = fixture();
  let pool: import('./competition').CompetitionPool | undefined;
  compete({
    ...request,
    observeCandidates: (value) => {
      pool = value;
    },
  });
  if (!pool) throw Error('Missing checked pool');
  const valid = { solution: { steps: [{ note: 'An actual mathematical explanation', cues: [{ kind: 'point', point: 'A' }] }] } };
  const records = compareTeachingPool(
    {
      ...pool,
      candidates: [
        { ...pool.candidates[0], finalize: () => valid },
        {
          ...pool.candidates[1],
          finalize: () => {
            throw Error('Formula cannot fit');
          },
        },
        {
          ...pool.candidates[0],
          candidate: { ...pool.candidates[0].candidate, root: { ...pool.candidates[0].candidate.root, fact: 'foreign' } },
          finalize: () => valid,
        },
        {
          ...pool.candidates[0],
          plan: { ...pool.candidates[0].plan, snapshot: { ...pool.candidates[0].plan.snapshot, sources: {} } },
          finalize: () => valid,
        },
      ],
    },
    TEACHING_WEIGHTS,
  );
  expect(records[0].status).toBe('publishable');
  expect(records[1]).toMatchObject({ status: 'format-rejected', reason: expect.stringContaining('cannot fit') });
  expect(records[2].status).toBe('replay-rejected');
  expect(records[3].status).toBe('replay-rejected');
  expect(teachingPromotionGate(records, []).ready).toBe(false);
});

describe('engineering engine routing', () => {
  it('defers an unknown target grammar without pruning its useful checked cooutput', () => {
    const { request, a, rules } = fixture();
    const registry = rules.map((rule) => (rule.id === direct.kind ? graphRule(direct, [R], [X, GOAL]) : rule));
    const admitted = application(a.plan.snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
    const root = application(a.plan.snapshot, direct, [ref(admitted)], [X, GOAL]);
    const payload = candidate([admitted, root]);
    const certificate = { ...payload.candidate, root: ref(root, 1) };
    const checked = replay(a.plan.snapshot, certificate, payload.store, registry, {}, fixtureAuthority, {
      context: request.context,
      goalPolicy: accept,
    });
    if (!checked.ok) throw Error(checked.error);
    const delayed: CompetitionPlan = { ...a.plan, id: 'a-unknown-target', rules: registry, deferInitialSearch: true };
    const plain = { ...a.plan, id: 'z-initial', rules: [...registry] };
    searchMock.mockImplementation((r) =>
      r.rules === registry
        ? {
            status: 'proved',
            candidate: certificate,
            store: payload.store,
            proof: checked.proof,
            renderPlan: buildRenderPlan(r.snapshot, checked.proof, registry, { policy: whole }),
            stats: stats(),
            search: 'exhausted',
          }
        : missed(),
    );
    const result = compete({ ...request, registry, plans: [delayed, plain] });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.planId).toBe(delayed.id);
    expect(searchMock.mock.calls.map(([r]) => r.rules)).toEqual([plain.rules, registry]);
    expect(result.proof.root.output).toBe(1);
    expect(result.proof.applications.at(-1)!.outputs).toEqual([X, GOAL]);
    expect(result.candidates?.scheduling?.deferredInitialPlanIds).toEqual([delayed.id]);
    searchMock.mockClear();
    compete({ ...request, registry, plans: [delayed, plain], candidateBatchSize: 1 });
    expect(searchMock).toHaveBeenCalledTimes(2);
    expect(searchMock.mock.calls[0][0].rules).toBe(registry);
  });

  it('searches the ordinary tranche when every grammar has unknown target support', () => {
    const { request } = fixture();
    const plans = request.plans.map((plan) => ({ ...plan, deferInitialSearch: true as const }));
    expect(compete({ ...request, plans }).status).toBe('proved');
    expect(searchMock).toHaveBeenCalledTimes(2);
    expect(searchMock.mock.calls.every(([r]) => r.limits!.proposals! <= searchLimits().proposals)).toBe(true);
  });

  it('extracts open goal programs through isolated inference workspaces while preserving the explicit compact control', () => {
    const { request } = fixture();
    const plans = request.plans.map((plan) => ({ ...plan, language: 'goal-graph' as const }));
    expect(compete({ ...request, plans }).status).toBe('proved');
    const defaults = searchMock.mock.calls.map(([r]) => r);
    expect(defaults).toHaveLength(2);
    expect(defaults[0].workspace).toBeDefined();
    expect(defaults[0].workspace).not.toBe(defaults[1].workspace);
    expect(defaults.every((r) => r.retainWorkspace === undefined)).toBe(true);
    searchMock.mockClear();
    expect(compete({ ...request, plans, engine: 'compact' }).status).toBe('proved');
    expect(searchMock.mock.calls.every(([r]) => r.workspace === undefined)).toBe(true);
    expect(searchMock.mock.calls.map(([r]) => r.limits)).toEqual(defaults.map((r) => r.limits));
  });

  it('preserves compact nonsection defaults and accepts the explicit compact control', () => {
    const { request } = fixture();
    const ordinary = compete(request);
    expect(searchMock.mock.calls.every(([r]) => r.workspace === undefined)).toBe(true);
    const ordinaryLimits = searchMock.mock.calls.map(([r]) => r.limits);
    searchMock.mockClear();
    const explicit = compete({ ...request, engine: 'compact' });
    expect(explicit).toEqual(ordinary);
    expect(searchMock.mock.calls.map(([r]) => r.limits)).toEqual(ordinaryLimits);
    for (const [r] of searchMock.mock.calls) {
      expect(r.workspace).toBeUndefined();
      expect(r.retainWorkspace).toBeUndefined();
    }
  });

  it('creates a fresh full-registry inference workspace per nonsection plan without donation', () => {
    const { request } = fixture();
    const result = compete({ ...request, engine: 'inference' });
    expect(result.status).toBe('proved');
    expect(searchMock).toHaveBeenCalledTimes(2);
    const requests = searchMock.mock.calls.map(([r]) => r);
    expect(requests[0].workspace).toBeDefined();
    expect(requests[0].workspace).not.toBe(requests[1].workspace);
    for (const r of requests) {
      expect(r.retainWorkspace).toBeUndefined();
      expect(r.workspace!.edges).toHaveLength(0);
      expect(r.workspace!.registry).toEqual(request.registry);
      expect(r.workspace!.matches(r.snapshot, request.context, request.registry, request.authority)).toBe(true);
      expect(r.context).toEqual(request.context);
      expect(r.goalPolicy).toBe(request.plans.find((p) => p.snapshot === r.snapshot && p.rules === r.rules)!.goalPolicy);
    }
  });

  it('rejects unknown runtime engine selectors before search', () => {
    const { request } = fixture();
    expect(compete({ ...request, engine: 'unknown' as 'compact' })).toMatchObject({
      status: 'invalid-input',
      reason: 'plans',
      attempts: [],
    });
    expect(searchMock).not.toHaveBeenCalled();
  });
});

it('keeps default section archive routing while explicit engine runs remain isolated', () => {
  const { request, a, b } = fixture();
  const snapshot = freezeSnapshot({ ...a.plan.snapshot, section: { kind: 'section', plane: 'base', goalCorners: [] } });
  const plans = [a.plan, b.plan].map((p) => ({ ...p, snapshot }));
  searchMock.mockImplementation((r) => {
    if (r.workspace) r.retainWorkspace?.(r.workspace);
    return missed();
  });
  compete({ ...request, plans });
  const defaults = searchMock.mock.calls.map(([r]) => r.workspace);
  expect(defaults[0]).toBeDefined();
  expect(defaults[1]).toBe(defaults[0]);
  searchMock.mockClear();
  compete({ ...request, plans, engine: 'compact' });
  expect(searchMock.mock.calls.every(([r]) => r.workspace === undefined)).toBe(true);
  searchMock.mockClear();
  compete({ ...request, plans, engine: 'inference' });
  expect(searchMock.mock.calls[0][0].workspace).not.toBe(searchMock.mock.calls[1][0].workspace);
  expect(searchMock.mock.calls.every(([r]) => r.retainWorkspace === undefined)).toBe(true);
});
