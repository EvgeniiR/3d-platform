import { expect, test } from './fixtures';
import { createInitialState, reducer } from '../src/app/store';
import { LIBRARY } from '../src/tasks/library';
import {
  chooseMethod,
  exitWalkthrough,
  openDocumentState,
  openWalkthrough,
  waitForSavedDraft,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
} from './helpers';
import { controlWorkerMessages, type WorkerWindow } from './solver-worker-control';

for (const retainedRoute of [false, true]) {
  test(`the trace choice keeps its name while its ${retainedRoute ? 'saved coordinate' : 'school'} continuation arrives and after reload`, async ({
    page,
  }) => {
    const source = LIBRARY.find(({ id }) => id === 'supplement1-pyramid-mc-parallel-bd')!;
    const loaded = reducer(createInitialState(), { type: 'load-library-task', task: source });
    const state = {
      ...loaded,
      solutionMethod: retainedRoute ? ('traces' as const) : ('coordinate' as const),
      solutionRoute: retainedRoute ? { kind: 'traces' as const, sections: [] } : undefined,
    };
    const expectedArgument = retainedRoute ? 'traces-coordinate' : 'school';
    const continuation = retainedRoute
      ? 'После построения: вычисления по координатам вершин сечения.'
      : 'После построения: школьные теоремы и формулы.';
    // Hold real responses before the first render, including the later reload.
    await controlWorkerMessages(page, true);
    await page.goto('/?lang=ru');
    await waitForScene(page);
    await expect(page.locator('.capture-bar, .answer__value')).toHaveCount(0);
    await openDocumentState(page, state);
    await chooseMethod(page, 'traces');
    const chooser = page.locator('.task-panel .solution-method');
    await expect(chooser.locator('.method-line strong')).toHaveText('Метод следов');
    await expect(chooser.locator('.method-continuation')).toHaveCount(0);

    for (const reload of [false, true]) {
      if (reload) {
        // The status still reads saved until the write: the open walkthrough itself has to reach the draft.
        await waitForSavedDraft(page, '"surface":"walkthrough"');
        await waitForStoredWork(page);
        await page.reload();
        await expect(page.locator('.viewport canvas')).toBeVisible();
        await expect(chooser.locator('.method-line strong')).toHaveText('Метод следов');
        await expect(chooser.locator('.method-continuation')).toHaveCount(0);
        await expect(walkthroughCard(page)).toHaveCount(0);
        await expect(page.locator('.capture-bar, .answer__value, .scene-label--cue')).toHaveCount(0);
      }
      await expect
        .poll(() =>
          page.evaluate(
            () =>
              (window as unknown as WorkerWindow).solverWorkerMessages.messages.filter((message) => message.type === 'selected').at(-1)
                ?.solution?.argument,
          ),
        )
        .toBe(expectedArgument);
      const id = await page.evaluate(
        () => (window as unknown as WorkerWindow).solverWorkerMessages.messages.filter((message) => message.type === 'selected').at(-1)!.id,
      );
      await expect
        .poll(() =>
          page.evaluate(
            (command) =>
              (window as unknown as WorkerWindow).solverWorkerMessages.messages.some(
                (message) => message.id === command && message.type === 'methods',
              ),
            id,
          ),
        )
        .toBe(true);
      await page.evaluate((command) => (window as unknown as WorkerWindow).solverWorkerMessages.release(command), id);
      if (reload) {
        // The walkthrough opened before the reload returns, at its saved step, once the held proof
        // has been validated; its own method line carries the same name and continuation.
        const restored = walkthroughCard(page);
        await expect(restored).toBeVisible();
        await expect(restored.locator('.method-line strong')).toHaveText('Метод следов');
        await expect(restored.locator('.method-continuation')).toHaveText(continuation);
        await expect(restored.locator('.answer__value, .steps > li')).toHaveCount(0);
        await exitWalkthrough(page);
      }
      await expect(chooser.locator('.method-line strong')).toHaveText('Метод следов');
      await expect(chooser.locator('.method-continuation')).toHaveText(continuation);
      await chooser.getByRole('button', { name: /^Метод решения:/ }).click();
      const trace = chooser.locator('input[value="traces"]');
      await expect(trace).toBeChecked();
      await expect(trace.locator('+ span strong')).toHaveText('Метод следов');
      await chooser.getByRole('button', { name: /^Метод решения:/ }).click();
      const card = await openWalkthrough(page);
      await expect(card.locator('.method-line strong')).toHaveText('Метод следов');
      await expect(card.locator('.method-continuation')).toHaveText(continuation);
      await expect(card.locator('.answer__value, .steps > li')).toHaveCount(0);
    }
  });
}
