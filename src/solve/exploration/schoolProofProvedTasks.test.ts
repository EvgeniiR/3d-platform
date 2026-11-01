import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { solve } from '../solvers';
import { answerKey } from '../types';
import { createSolutionExploration } from './index';
import { expectOk, libraryRequest, walkToCompletion } from './schoolProofExploration.testSupport';

/**
 * Tasks the solver proves and the step-by-step exploration must open: each failed to open for one cause of its own,
 * namely a stored argument that could not be printed again as the solve printed it (the task library is the census: every
 * other task the solver proves was already admitted).
 */
const CAUSES: readonly (readonly [cause: string, tasks: readonly string[]])[] = [
  ['an angle reading of a dihedral angle that the teaching policy cannot group', ['cube-dihedral-abc1', 'school-pyramid4-base-dihedral']],
  ['a plane named inside a grouped fragment the teaching policy cannot group', ['school-prism3-face-diagonal-inclination']],
  ['a tetrahedron volume whose vertices the rule prints in another order than the question', ['school-box-corner-tetrahedron']],
  [
    'a section whose independent steps and drawing printed in an order that followed snapshot-bound ids',
    [
      'school-pyramid4-parallel-midsection',
      'supplement1-prism-klm',
      'school-tetrahedron-midpoint-square-section',
      'school-pyramid12-axial-section',
      'supplement1-prism-kind-parallel-bcc1',
    ],
  ],
];

describe('the exploration opens every task of a cause once refused for printing', () => {
  it.each(CAUSES.flatMap(([cause, tasks]) => tasks.map((task) => [task, cause] as const)))(
    'walks %s (%s) to the published answer',
    (taskId) => {
      const task = LIBRARY.find((entry) => entry.id === taskId)!;
      const ordinary = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
      expect(ordinary.ok).toBe(true);
      if (!ordinary.ok) return;
      const admitted = createSolutionExploration(libraryRequest(taskId));
      expect(admitted.status).toBe('ready');
      if (admitted.status !== 'ready') return;
      const { session } = admitted;
      let view = expectOk(session.view());
      for (let i = 0; i < 8 && view.status === 'pending'; i++) view = expectOk(session.advance(1));
      expect(view.status).toBe('ready');
      const completion = expectOk(session.complete(walkToCompletion(session, view).state));
      expect(answerKey(completion.solution)).toBe(answerKey(ordinary.solution));
    },
    180_000,
  );
});
