/** A general pyramid has no prism extrusion to replay: its sections still solve in both construction methods. */
import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { solve } from '../solvers';

describe('sections of a general pyramid', () => {
  it.each(['supplement1-parallelogram-pyramid-abk', 'supplement1-tetrahedron-mnk'])('%s is solved by synthetic and traces', (id) => {
    const task = LIBRARY.find((entry) => entry.id === id)!;
    for (const method of ['synthetic', 'traces'] as const) {
      const outcome = solve(task.kind, { ...libraryInput(task).input, method });
      expect(outcome.ok, `${method}: ${outcome.ok ? '' : outcome.error}`).toBe(true);
    }
  });
});
