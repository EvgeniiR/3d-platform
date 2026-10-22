import { describe, expect, it } from 'vitest';
import { searchLimits } from './claim/replay';
import { searchBoundary, searchDiagnostics } from './searchDiagnostics';
import type { AgendaDiagnostics, SearchStats } from './claim/types';

const stats: SearchStats = {
  proposals: 4,
  combinations: 2,
  expansions: 1,
  goals: 1,
  applications: 3,
  facts: 5,
  discarded: 1,
  caps: ['proposals'],
  pruned: ['incompatible-producers'],
};

describe('transient search execution evidence', () => {
  it('retains each actual allocation, active registry, producer policy and bounded result without proof archives', () => {
    const result = {
      status: 'proved',
      search: 'bounded' as const,
      stats,
      planId: 'winner',
      attempts: [
        {
          id: 'winner',
          allocatedLimits: searchLimits({ proposals: 4 }),
          execution: { ruleIds: ['given.length'], producers: 'first' as const },
          found: { status: 'proved', search: 'bounded' as const, stats, store: { notPublic: true } },
        },
      ],
    };
    const summary = searchDiagnostics('fixture', result);
    expect(summary).toMatchObject({ status: 'searched', winner: 'winner', completion: 'bounded', stats });
    if (summary.status !== 'searched') throw Error('Missing search evidence');
    expect(summary.attempts[0]).toEqual({
      id: 'winner',
      allocatedLimits: result.attempts[0].allocatedLimits,
      execution: result.attempts[0].execution,
      outcome: 'proved',
      completion: 'bounded',
      stats,
    });
    expect(summary.attempts[0]).not.toHaveProperty('store');
    expect(summary.attempts[0].stats).not.toBe(stats);
    expect(Object.isFrozen(summary.attempts[0].stats.caps)).toBe(true);
    expect(structuredClone(summary)).toEqual(summary);
  });

  it('distinguishes pre-search refusal, exhausted search and unavailable attempt evidence', () => {
    expect(searchDiagnostics('angle', { status: 'outside-framework', reason: 'source-mode' })).toEqual({
      status: 'not-searched',
      family: 'angle',
      outcome: 'outside-framework',
      reason: 'source-mode',
    });
    expect(searchDiagnostics('fixture', { status: 'invalid-input', reason: 'replay' })).toMatchObject({ status: 'unavailable' });
    for (const status of ['proved', 'not-found', 'render-error'])
      expect(searchDiagnostics('fixture', { status })).toMatchObject({ status: 'unavailable', reason: 'execution-not-retained' });
    const exhausted = { ...stats, caps: [], pruned: [] };
    const result = searchDiagnostics('fixture', {
      status: 'not-found',
      reason: 'closure-exhausted',
      stats: exhausted,
      attempts: [
        { id: 'only', allocatedLimits: searchLimits(), found: { status: 'not-found', reason: 'closure-exhausted', stats: exhausted } },
      ],
    });
    expect(result).toMatchObject({ status: 'searched', reason: 'closure-exhausted', stats: { caps: [] } });
    if (result.status !== 'searched') throw Error('Missing actual exhausted attempt');
    expect(result.attempts[0].execution).toBeNull();
    expect(
      searchDiagnostics('fixture', {
        status: 'proved',
        attempts: [{ id: 'only', allocatedLimits: searchLimits(), found: { status: 'proved', stats } }],
      }),
    ).toMatchObject({ status: 'unavailable', reason: 'aggregate-not-retained' });
    expect(searchDiagnostics('fixture', { status: 'not-found', reason: 'budget', attempts: [], stats })).toMatchObject({
      status: 'unavailable',
      reason: 'attempts-not-retained',
    });
  });

  it('retains bounded generation even when no candidate reaches proof search', () => {
    const generation = [{ id: 'boundary', examined: 8, generated: 0, capHit: true, limits: { states: 8 } }];
    const summary = searchDiagnostics('section', { status: 'outside-framework', reason: 'generation-budget', generation });
    expect(summary).toMatchObject({ status: 'not-searched', reason: 'generation-budget', generation });
    const searched = searchDiagnostics('section', {
      status: 'proved',
      search: 'exhausted',
      stats,
      generation,
      attempts: [{ id: 'only', allocatedLimits: searchLimits(), found: { status: 'proved', stats } }],
    });
    expect(searched).toMatchObject({ status: 'searched', completion: 'bounded', generation });
  });
});

it('retains partial cap, generation, candidate and replay evidence without inventing an executed search', () => {
  const generation = [{ id: 'construction', examined: 8, generated: 2, capHit: true, limits: { states: 8 } }];
  const candidates = { available: 2, attempted: 0, completed: 0, budget: 0, batchSize: 1, capHit: true, unsearchedPlanIds: ['a', 'b'] };
  const summary = searchDiagnostics('fixture', { status: 'invalid-input', reason: 'replay', stats, generation, candidates });
  expect(summary).toMatchObject({
    status: 'unavailable',
    reason: 'attempts-not-retained',
    outcomeReason: 'replay',
    stats,
    generation,
    candidates,
  });
  expect(Object.isFrozen(summary)).toBe(true);
  expect(structuredClone(summary)).toEqual(summary);
});

it('summarizes exact work and goal counts while distinguishing bounded presentation samples from totals', () => {
  const root = { app: 'fixture', output: 0, fact: 'fixture' };
  const proposalWork = {
    queue: 1,
    index: 0,
    selection: 0,
    domain: 0,
    selector: 0,
    registration: 1,
    reconciliation: 0,
    notification: 1,
    legacy: 1,
  };
  const combinationWork = { queue: 1, frontier: 0, preparation: 0, leaf: 1 };
  const agenda: AgendaDiagnostics = {
    ruleCheckMemo: { hits: 7, misses: 3, evictions: 1, retained: 2, retainedBytes: 128 },
    proposalWork,
    combinationWork,
    rules: [],
    notificationProposalCharges: 1,
    unchangedVectors: 2,
    attemptedHits: 3,
    frontierAdditions: 4,
    frontierEvictions: 5,
    chargedGoals: [
      { root, accepted: true },
      { root, accepted: false },
      { root, accepted: true },
    ],
    renderRejectedCount: 20,
    renderRejected: [{ root, rule: 'fixture', error: 'unprintable' }],
  };
  const observedStats = { ...stats, goals: 3 };
  const result = searchDiagnostics('fixture', {
    status: 'not-found',
    reason: 'presentation',
    stats: observedStats,
    attempts: [
      { id: 'only', allocatedLimits: searchLimits(), found: { status: 'not-found', reason: 'presentation', stats: observedStats, agenda } },
    ],
  });
  if (result.status !== 'searched') throw Error('Missing actual attempt');
  const summary = result.attempts[0].agenda!;
  expect(summary.ruleCheckMemo).toEqual(agenda.ruleCheckMemo);
  expect(summary.proposalWork).toEqual(proposalWork);
  expect(Object.values(summary.proposalWork!).reduce((a, b) => a + b, 0)).toBe(stats.proposals);
  expect(Object.values(summary.combinationWork).reduce((a, b) => a + b, 0)).toBe(stats.combinations);
  expect(summary).toMatchObject({
    notificationProposalCharges: 1,
    unchangedVectors: 2,
    attemptedHits: 3,
    frontierAdditions: 4,
    frontierEvictions: 5,
    goals: { charged: 3, accepted: 2, rejected: 1 },
    presentationRejections: { total: 20, sample: agenda.renderRejected, sampleScope: 'retained-engine-sample' },
  });
  expect(summary).not.toHaveProperty('rules');
  expect(summary).not.toHaveProperty('chargedGoals');
  expect(Object.isFrozen(summary)).toBe(true);
  expect(structuredClone(summary)).toEqual(summary);
});

it('keeps resource stops, unsupported sources and finite search exhaustion distinct from missing premises', () => {
  const diagnostic = (outcome: string, reason: string) => ({ status: 'not-searched' as const, family: 'fixture', outcome, reason });
  expect(searchBoundary(diagnostic('outside-framework', 'source-mode'))).toBe('unsupported-source-definition');
  expect(searchBoundary(diagnostic('outside-framework', 'configuration'))).toBe('unsupported-method-or-construction');
  expect(searchBoundary(diagnostic('not-found', 'generation-budget'))).toBe('resource-stop');
  expect(searchBoundary(diagnostic('not-found', 'budget'))).toBe('resource-stop');
  expect(searchBoundary(diagnostic('not-found', 'presentation'))).toBe('unprintable-proof');
  expect(searchBoundary(diagnostic('not-found', 'closure-exhausted'))).toBe('finite-implemented-search-exhausted');
  expect(searchBoundary(diagnostic('not-found', 'pruned'))).toBe('unknown');
  expect(searchBoundary(diagnostic('proved', 'budget'))).toBeNull();
});

it('preserves invalid source or proof status even when execution also reaches a cap', () => {
  expect(
    searchBoundary({
      status: 'searched',
      family: 'fixture',
      outcome: 'invalid-input',
      reason: 'replay',
      stats,
      attempts: [],
      candidates: { available: 2, attempted: 1, completed: 1, batchSize: 1, budget: 1, capHit: true, unsearchedPlanIds: ['other'] },
    }),
  ).toBe('invalid-input');
});

it('reports exhausted backward planning as a resource stop while retaining the unresolved object request', () => {
  const planning = {
    manifest: 'object-obligations-v1' as const,
    scopeExamined: 1,
    goals: 1,
    alternatives: 0,
    examined: 0,
    capHit: true,
    limits: { work: 256, goals: 64, depth: 2, scope: 1 },
    unresolved: [{ kind: 'length-sq' as const, segment: ['A', 'B'] as const }],
    unresolvedCount: 1,
  };
  const result = searchDiagnostics('fixture', {
    status: 'not-found',
    reason: 'closure-exhausted',
    stats: { ...stats, caps: [] },
    attempts: [
      {
        id: 'bounded',
        allocatedLimits: searchLimits(),
        execution: { ruleIds: ['metric.pythagoras'], producers: 'all' as const, planning },
        found: { status: 'not-found', stats: { ...stats, caps: [] } },
      },
    ],
  });
  expect(searchBoundary(result)).toBe('resource-stop');
  expect('attempts' in result && result.attempts?.[0].execution?.planning?.unresolved).toEqual(planning.unresolved);
});
