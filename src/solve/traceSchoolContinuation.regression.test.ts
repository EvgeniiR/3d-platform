/** Public dispatch must select complete school continuations, retaining coordinate methods and saved boundaries. */
import { describe, expect, it } from 'vitest';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { solve } from './solvers';
describe('public trace continuation acceptance', () => {
  it.each(['supplement1-tetrahedron-plane-dm-parallel-an', 'supplement1-box-plane-cm-b1d', 'cube-section-hexagon'])(
    'finishes %s through the school proof',
    (id) => {
      const task = LIBRARY.find((t) => t.id === id)!,
        loaded = loadLibraryTask(task);
      if (!loaded.ok) throw Error(loaded.error);
      const input = {
        ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: task.kind, slots: loaded.loaded.slots }),
        method: 'traces' as const,
      };
      const result = solve(task.kind, input);
      expect(result.ok).toBe(true);
      if (!result.ok) throw Error(result.error);
      expect(result.solution.argument).toBe('school');
      expect(result.diagnostics?.kind).toBe('semantic-proof');
      expect(result.solution.steps.length).toBeLessThanOrEqual(id === 'cube-section-hexagon' ? 17 : 5);
      expect(result.search?.outcome).toBe('proved');
    },
  );
});
