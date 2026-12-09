import { expect, it } from 'vitest';
import { observePhase, observeSolve, observeProofEvent } from './observation';
import { resetRetainedSolverState } from './claim/retainedState';

it('reports inclusive and exclusive spans with explicit unavailable phases and cleans up after errors', () => {
  let time = 0;
  const { observation } = observeSolve(
    () =>
      observePhase('search', () => {
        time += 2;
        observePhase('search', () => {
          time += 3;
        });
        time += 5;
      }),
    () => time,
  );
  expect(observation.phases.search).toEqual({ status: 'measured', measurement: { calls: 2, inclusiveMs: 13, exclusiveMs: 10 } });
  expect(observation.phases.solve).toEqual({ status: 'measured', measurement: { calls: 1, inclusiveMs: 10, exclusiveMs: 0 } });
  expect(observation.phases.preparation.status).toBe('unavailable');
  expect(observation.proofLatency.status).toBe('unavailable');
  expect(() =>
    observeSolve(() => {
      throw Error('fixture');
    }),
  ).toThrow('fixture');
  expect(observeSolve(() => 7).value).toBe(7);
  expect(() => observeSolve(() => observeSolve(() => 0))).toThrow('Nested');
  expect(observeSolve(() => 8).value).toBe(8);
});

it('public observation does not enter memoized results or change public solutions and diagnostic counters', async () => {
  const { findLibraryTask, loadLibraryTask } = await import('../tasks/library');
  const { taskSolveInput } = await import('../tasks/taskSolveInput');
  const { solve } = await import('./solvers');
  const task = findLibraryTask('cube-face-diagonals')!;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  const { scene, slots, statement } = loaded.loaded;
  const input = taskSolveInput({
    scene,
    slots,
    scale: { kind: 'plain' },
    taskKind: task.kind,
    statement: { mode: 'scene', edited: false, nodes: statement },
  });
  if (!input) throw Error('Missing fixture input');
  const plain = solve(task.kind, { ...input, method: 'synthetic' });
  // A clone misses the input memo but can use the same retained source agenda.
  resetRetainedSolverState();
  const fresh = { ...structuredClone(input), method: 'synthetic' as const };
  const captured = observeSolve(() => solve(task.kind, fresh));
  expect(captured.value).toEqual({
    ...plain,
    search: { ...plain.search, lifecycle: { ...plain.search?.lifecycle, id: expect.any(String) } },
  });
  expect(captured.observation.phases.search.status).toBe('measured');
  expect(captured.observation.phases['agenda-scheduling'].status).toBe('measured');
  expect(captured.observation.phases['theorem-proposal'].status).toBe('measured');
  expect(captured.observation.phases['premise-combinations'].status).toBe('measured');
  expect(captured.observation.phases['inference-admission'].status).toBe('measured');
  expect(captured.observation.phases['rule-check'].status).toBe('measured');
  expect(captured.observation.phases['proof-extraction'].status).toBe('measured');
  expect(captured.observation.phases['candidate-store'].status).toBe('measured');
  expect(captured.observation.phases['candidate-verification'].status).toBe('measured');
  expect(captured.observation.phases.presentation.status).toBe('measured');
  expect(captured.observation.proofEvents['first-checked-goal'].status).toBe('measured');
  expect(solve(task.kind, fresh)).toEqual(captured.value);
  const memo = observeSolve(() => solve(task.kind, fresh));
  expect(memo.value).toEqual(captured.value);
  expect(memo.observation.phases.search.status).toBe('unavailable');
  expect(captured.value).not.toHaveProperty('observation');
});

it('distinguishes internal checked, actual finalized and final selected proof events without implying delivery', () => {
  let time = 10;
  const captured = observeSolve(
    () => {
      time = 12;
      observeProofEvent('first-checked-goal');
      time = 14;
      observeProofEvent('first-checked-goal');
      time = 18;
      observePhase('final-formatting', () => {
        time = 20;
      });
      observeProofEvent('first-finalized-proof');
      time = 25;
      observeProofEvent('final-selected-proof');
    },
    () => time,
  );
  expect(captured.observation.proofEvents).toEqual({
    'first-checked-goal': { status: 'measured', elapsedMs: 2 },
    'first-finalized-proof': { status: 'measured', elapsedMs: 10 },
    'final-selected-proof': { status: 'measured', elapsedMs: 15 },
  });
  expect(captured.observation.proofLatency.status).toBe('unavailable');
  expect(observeSolve(() => 0).observation.proofEvents['first-finalized-proof'].status).toBe('unavailable');
});

it.each([true, false])('keeps selected milestones distinct from later alternative proofs (selected success: %s)', (selectedSucceeds) => {
  let time = 0;
  const { observation } = observeSolve(
    () => {
      observePhase('selected-method', () => {
        if (selectedSucceeds) {
          time = 2;
          observeProofEvent('first-checked-goal');
          time = 3;
          observeProofEvent('first-finalized-proof');
          time = 4;
          observeProofEvent('final-selected-proof');
        }
        // Refusal wording can discover alternatives before the selected call returns.
        observePhase('alternative-methods', () => {
          time = 10;
          observeProofEvent('first-checked-goal');
          time = 12;
          observeProofEvent('first-finalized-proof');
          time = 15;
          observeProofEvent('final-selected-proof');
        });
      });
    },
    () => time,
  );
  expect(observation.proofEvents['final-selected-proof']).toEqual(
    selectedSucceeds ? { status: 'measured', elapsedMs: 4 } : { status: 'unavailable', reason: expect.any(String) },
  );
  expect(observation.proofEventsByScope['alternative-methods']['final-selected-proof']).toEqual({ status: 'measured', elapsedMs: 15 });
});
