/** A plane given by a parallel face or lines is traced face by face with the intercept and Thales theorems. */
import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { solve } from '../solvers';

const CASES: readonly (readonly [string, string])[] = [
  // The plane is parallel to a lateral face of a prism given by its four corners: the parallelogram intercept crosses each face.
  ['supplement1-prism-parallel-bcc1', 'S = 24'],
  ['supplement1-cube-parallel-aa1c1c', 'S = 8\\sqrt{2}'],
];

describe('sections of a plane given by a parallel face or by parallel lines', () => {
  it.each(CASES)('%s is proved by synthetic and traces with the coordinate answer', (id, answer) => {
    const task = LIBRARY.find((entry) => entry.id === id)!;
    for (const method of ['synthetic', 'traces'] as const) {
      const outcome = solve(task.kind, { ...libraryInput(task).input, method });
      expect(outcome.ok, `${method}: ${outcome.ok ? '' : outcome.error}`).toBe(true);
      if (!outcome.ok) continue;
      expect(outcome.solution.argument).toBe('school');
      expect(outcome.solution.answerTex.startsWith(answer), `${method}: ${outcome.solution.answerTex}`).toBe(true);
    }
  });
});
