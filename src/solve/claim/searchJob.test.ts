import { observeSolve } from '../observation';
import { describe, expect, it, vi } from 'vitest';
import * as arithmetic from './arithmeticWork';
import { fixtureAuthority, graphRule, GOAL, R, SHARED, source, world, X, Y } from './core.testSupport';
import { factKey, stableKey } from './identity';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { createSearchJob, search } from './search';
import type { Claim, SearchRequest, SearchResult } from './types';

const goal = (claim: Claim) => factKey(claim) === factKey(GOAL);
const rules = () => [
  source(),
  graphRule({ kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' }, [R], [X], 3),
  graphRule({ kind: 'square.centre', square: ['A', 'B', 'C', 'D'], centre: 'A' }, [R], [SHARED], 4),
  graphRule({ kind: 'incidence.affine', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } }, [SHARED], [X], 0),
  graphRule({ kind: 'incidence.line-in-plane', line: ['A', 'B'], plane: 'base' }, [SHARED], [Y], 0),
  graphRule({ kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' }, [X, Y], [GOAL], 0),
];
const request = (): SearchRequest => ({ snapshot: world(), rules: rules(), context, authority: fixtureAuthority, goal, retainGoals: true });
function drain(input: SearchRequest, size: number): SearchResult {
  const job = createSearchJob(input);
  let result: SearchResult | undefined,
    slices = 0;
  while (!(result = job.resume(size))) expect(++slices).toBeLessThan(2000);
  expect(job.resume(1)).toBe(result);
  return result;
}

describe('resumable bounded proof jobs', () => {
  it('preserves all producer stages, archives, exact ledgers and completed roots over slice sizes and hard caps', () => {
    for (const producers of ['all', 'first', 'first-then-all'] as const)
      for (const proposals of [0, 17, 120, 12288]) {
        const input = { ...request(), producers, limits: { proposals } };
        const control = search(input);
        for (let size = 1; size <= 12; size++) {
          const resumed = drain(input, size);
          expect(stableKey(resumed), `${producers}/${proposals}/${size}`).toBe(stableKey(control));
        }
      }
  });

  it('keeps one-dispatch slices bounded through producer widening and final completion', () => {
    const job = createSearchJob({ ...request(), producers: 'first-then-all' });
    let result: SearchResult | undefined;
    for (let resumes = 0; !result; resumes++) {
      expect(resumes).toBeLessThan(2000);
      const captured = observeSolve(() => job.resume(1));
      const phase = captured.observation.phases['agenda-scheduling'];
      if (phase.status === 'measured') expect(phase.measurement.calls).toBeLessThanOrEqual(1);
      result = captured.value;
    }
    expect(result.status).toBe('proved');
  });

  it('captures immutable source, limits, context and registry metadata before the first slice', () => {
    const input = request();
    const snapshot = structuredClone(input.snapshot);
    const limits = { proposals: 12288 };
    const registry = rules().map((rule) => ({ ...rule }));
    const mutableContext = { ...context };
    const job = createSearchJob({ ...input, snapshot, limits, context: mutableContext, rules: registry });
    (snapshot.reservedNames as string[]).push('changed');
    limits.proposals = 0;
    registry[1].cost = 999;
    mutableContext.method = 'volume';
    let result: SearchResult | undefined;
    while (!(result = job.resume(1))) {
      /* Preserve the same job. */
    }
    expect(stableKey(result)).toBe(stableKey(search(input)));
  });

  it('rejects invalid slice sizes without spending work or consuming the job', () => {
    const job = createSearchJob(request());
    for (const value of [0, -1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, 1_000_001]) expect(() => job.resume(value)).toThrow('slice');
    expect(job.resume(1)).toBeUndefined();
  });

  it('audits complete goal candidates and final replay, while a goal-free closure performs no optional arithmetic', () => {
    const audit = vi.spyOn(arithmetic, 'checkedArithmeticWork');
    try {
      const none = search({ ...request(), goal: () => false });
      expect(none.status).toBe('not-found');
      expect(audit).not.toHaveBeenCalled();
      const capped = search({ ...request(), limits: { goals: 0 } });
      expect(capped.status).toBe('not-found');
      expect(audit).not.toHaveBeenCalled();
      const solved = drain(request(), 1);
      expect(solved.status).toBe('proved');
      expect(audit).toHaveBeenCalled();
      if (solved.status !== 'proved') throw Error(solved.status);
      for (const completed of solved.completedGoals ?? [])
        expect(completed.proof.quality?.arithmetic.unknown).not.toContain('arithmetic-audit-deferred');
      expect(solved.proof.quality?.arithmetic.unknown).not.toContain('arithmetic-audit-deferred');
      expect(solved.proof.cost).toBe(4);
    } finally {
      audit.mockRestore();
    }
  });
});
