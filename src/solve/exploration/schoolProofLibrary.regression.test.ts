import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { sweepSize } from '../../test/deep.testSupport';
import { KIND_METHODS } from '../methodSupport';
import { solve } from '../solvers';
import { answerKey } from '../types';
import { createSolutionExploration } from './index';
import { expectOk, libraryRequest, walkToCompletion } from './schoolProofExploration.testSupport';

/** Every `STRIDE`th task of the library by default; `DEEP=1` sweeps all of them. */
const STRIDE = sweepSize(6, 1);
const tasks = LIBRARY.filter((task) => KIND_METHODS[task.kind].includes('synthetic')).filter((_, index) => index % STRIDE === 0);

describe('generic school-proof exploration over the task library', () => {
  const declined: string[] = [];
  // One test per task keeps a slow section task from holding the whole sweep inside a single synchronous call.
  it.each(tasks.map((task) => task.id))(
    'walks %s to the answer of the ordinary solve, or declines it for a stated reason',
    (taskId) => {
      const task = LIBRARY.find((entry) => entry.id === taskId)!;
      const ordinary = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
      if (!ordinary.ok) return;
      const admitted = createSolutionExploration(libraryRequest(task.id));
      if (admitted.status !== 'ready') {
        // The native section entry, a classification that no competition retains, a proof beyond the macro budget.
        expect(['task', 'input']).toContain(admitted.reason);
        declined.push(task.id);
        return;
      }
      const { session } = admitted;
      let view = expectOk(session.view());
      for (let i = 0; i < 8 && view.status === 'pending'; i++) view = expectOk(session.advance(1));
      expect(view.status).toBe('ready');
      expect(view.choices.length).toBeGreaterThanOrEqual(1);
      const completion = expectOk(session.complete(walkToCompletion(session, view).state));
      expect(answerKey(completion.solution)).toBe(answerKey(ordinary.solution));
    },
    180_000,
  );

  it('declines only a small share of the sampled tasks', () => {
    expect(declined.length, declined.join()).toBeLessThanOrEqual(Math.ceil(tasks.length / 8) + 1);
  });
});
