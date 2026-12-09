import { expect, it } from 'vitest';
import { LIBRARY, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';

it('continues the default midpoint trace as a complete school argument', () => {
  const task = LIBRARY.find((entry) => entry.id === 'cube-section-hexagon')!;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  const source = assembleSolveInput({ scene: loaded.loaded.scene, taskKind: task.kind, slots: loaded.loaded.slots });
  for (const method of ['synthetic', 'traces'] as const) {
    const result = solve(task.kind, { ...source, method });
    expect(result.ok).toBe(true);
    if (!result.ok) throw Error(result.error);
    expect(result.solution.argument).toBe('school');
    expect(result.solution.answerTex).toContain('12\\sqrt{3}');
    expect(result.diagnostics?.kind).toBe('semantic-proof');
    if (result.diagnostics?.kind !== 'semantic-proof') throw Error('Checked school proof required');
    expect(result.diagnostics.derivation).toBeDefined();
    expect(result.diagnostics.derivation?.gaps).toEqual([]);
    expect(result.solution.steps.length).toBeLessThan(19);
    if (method === 'traces') {
      expect(result.diagnostics.proof.applications.some(({ rule }) => rule === 'area.regular-hexagon')).toBe(true);
      expect(result.diagnostics.proof.quality?.cost).toBeLessThanOrEqual(54);
      expect(result.solution.steps).toHaveLength(6);
    }
  }
});
