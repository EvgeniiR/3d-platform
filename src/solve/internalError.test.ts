import { afterEach, describe, expect, it, vi } from 'vitest';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { templateScene } from '../test/scenes';
import * as pointPlaneSolve from './pointPlane/solve';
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
});
