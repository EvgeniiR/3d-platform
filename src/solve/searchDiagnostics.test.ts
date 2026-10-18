import { describe, expect, it } from 'vitest';
import { searchLimits } from './claim/replay';
import { searchDiagnostics } from './searchDiagnostics';
import type { SearchStats } from './claim/types';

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
