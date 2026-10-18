import { expect, test } from './fixtures';
import { buildSolveInput } from '../src/app/solveInput';
import { createInitialState, reducer, type AppState } from '../src/app/store';
import { solve } from '../src/solve/solvers';
import type { SolutionMethod } from '../src/solve/types';
import { LIBRARY } from '../src/tasks/library';
import { exitWalkthrough, openDocumentState, openWalkthrough, showAllSteps, showAnswer, waitForScene } from './helpers';

const METHODS: SolutionMethod[] = ['synthetic', 'traces', 'volume', 'coordinate'];

/**
 * The task on the board in the method that answers it: the one the entry carries, or the first of the others that
 * does. Whether a method answers is decided by the solver, not read from the button, which is enabled until the
 * worker has said that it does not.
 */
function answered(state: AppState): AppState | null {
  const answers = (method: SolutionMethod) => {
    const next = reducer(state, { type: 'set-solution-method', method });
    return solve(next.taskKind, { ...buildSolveInput(next), method, route: next.solutionRoute }).ok ? next : null;
  };
  return answers(state.solutionMethod) ?? METHODS.map(answers).find(Boolean) ?? null;
}

/**
 * The solution is visible only in the walkthrough (D-099): outside it no step and no answer is
 * drawn in any drawing, and no token of the statement wears an accent; entering again draws
 * the step reached. Swept over one task of every kind the library holds, so that every kind of
 * cue the solvers produce is left and re-entered at least once.
 */
test('a left walkthrough leaves no cue on any drawing and no accent on the statement, and re-entering restores them', async ({ page }) => {
  test.setTimeout(900_000);
  await page.goto('/');
  await waitForScene(page);
  const firstOfKind = new Map<string, (typeof LIBRARY)[number]>();
  for (const task of LIBRARY) if (!firstOfKind.has(task.kind)) firstOfKind.set(task.kind, task);
  const workspace = page.locator('.workspace');
  let withCues = 0;
  for (const [kind, task] of firstOfKind) {
    const state = answered(reducer(createInitialState(), { type: 'load-library-task', task }));
    expect(state, `${kind}: some method answers the first task of the kind`).not.toBeNull();
    await openDocumentState(page, state!);
    await openWalkthrough(page);
    await showAllSteps(page);
    await showAnswer(page);
    const shown = Number(await workspace.getAttribute('data-solution-cues'));
    await exitWalkthrough(page);
    await expect(workspace, `${kind}: no cue outside the walkthrough`).toHaveAttribute('data-solution-cues', '0');
    await expect(page.locator('.scene-label--cue'), `${kind}: no cue label`).toHaveCount(0);
    await expect(page.locator('[class*="statement-token--cue-"]'), `${kind}: no accent on the statement`).toHaveCount(0);
    await expect(page.locator('.answer__value'), `${kind}: no answer`).toHaveCount(0);
    if (shown === 0) continue;
    withCues += 1;
    await openWalkthrough(page);
    await expect(workspace, `${kind}: the step reached is drawn again`).toHaveAttribute('data-solution-cues', String(shown));
    await exitWalkthrough(page);
  }
  expect(withCues, 'the sweep reached cue-bearing tasks').toBeGreaterThan(10);
});
