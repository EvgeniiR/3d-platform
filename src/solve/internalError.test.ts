import { afterEach, describe, expect, it, vi } from 'vitest';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { sampled } from '../test/tier';
import { templateScene } from '../test/scenes';
import * as pointPlaneSolve from './pointPlane/solve';
import { KIND_METHODS } from './methodSupport';
import { solve } from './solvers';

afterEach(() => vi.restoreAllMocks());

describe('the entry of the solvers', () => {
  it('turns an exception of a solver into an honest refusal with its own reason code', () => {
    vi.spyOn(pointPlaneSolve, 'solvePreparedPointPlane').mockImplementation(() => {
      throw new Error('injected defect');
    });
    const scene = templateScene('pyramid', { n: '4', a: '6', h: '4', origin: 'center' });
    const input = assembleSolveInput({ scene, slots: { point: ['S'], plane: ['A', 'B', 'C'] }, taskKind: 'distance-point-plane' });
    const outcome = solve('distance-point-plane', { ...input, method: 'synthetic' });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.reason).toBe('internal-error');
    expect(outcome.detail).toBe('injected defect');
    expect(outcome.error).not.toContain('injected');
  });

  // The boundary hides a defect from the page, so the book must show it: no task of it, by any method, gets the code.
  it('gives no task of the book, by any method, an internal error', () => {
    const failures: string[] = [];
    for (const task of sampled(LIBRARY, 4)) {
      const { input } = libraryInput(task);
      for (const method of KIND_METHODS[task.kind]) {
        const outcome = solve(task.kind, { ...input, method, scale: null });
        if (!outcome.ok && outcome.reason === 'internal-error') failures.push(`${task.id} / ${method}: ${outcome.detail}`);
      }
    }
    expect(failures).toEqual([]);
  }, 300_000);
});
