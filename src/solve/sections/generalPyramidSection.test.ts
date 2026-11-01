import { describe, expect, it } from 'vitest';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import { solve } from '../solvers';

describe('a section of a pyramid over a parallelogram', () => {
  const task = findLibraryTask('supplement1-parallelogram-pyramid-abk')!;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  const { scene, slots, statement } = loaded.loaded;
  const input = taskSolveInput({
    scene,
    slots,
    scale: { kind: 'plain' },
    taskKind: task.kind,
    statement: { mode: 'scene', edited: false, nodes: statement },
  })!;

  // The extrusion definition names a prism's top face; declaring it for a pyramid made the recipe's own
  // object references fail, which reached the interface as a refused task.
  // The synthetic method refuses this section (coverage gap listed in the producer inventory); the extrusion fix is checked by the traces method.
  it.each(['traces'] as const)('is solved by the %s method', (method) => {
    const outcome = solve(task.kind, { ...input, method });
    expect(outcome.ok, outcome.ok ? '' : `${outcome.reason}: ${outcome.detail}`).toBe(true);
  });
});
