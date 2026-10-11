import { expect, test } from './fixtures';
import { createInitialState, reducer } from '../src/app/store';
import { LIBRARY } from '../src/tasks/library';
import { exitWalkthrough, openDocumentState, openWalkthrough, showAllSteps, showAnswer, waitForScene, walkthroughEntry } from './helpers';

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
    await openDocumentState(page, reducer(createInitialState(), { type: 'load-library-task', task }));
    if (await walkthroughEntry(page).isDisabled()) continue;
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
