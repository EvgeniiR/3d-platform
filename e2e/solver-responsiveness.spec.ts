import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { LIBRARY } from '../src/tasks/library';
import { solutionPointLabels } from '../src/solve/solutionLabels';
import { suggestAuxName } from '../src/model/sceneObjects';
import { loadLibraryTask } from '../src/tasks/library';
import {
  addPointByCoords,
  chooseCameraView,
  chooseMethod,
  openLibraryTaskWithMethod,
  expectOpenedTask,
  languageSelect,
  nextFrames,
  openTaskbookTask,
  pointLabelAnchors,
  showAllSteps,
  showAnswer,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
  walkthroughEntry,
} from './helpers';

import { controlWorkerMessages, type WorkerWindow } from './solver-worker-control';

test.use({ viewport: { width: 1920, height: 1080 } });

async function selectedKeys(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    (window as unknown as WorkerWindow).solverWorkerMessages.messages
      .filter((message) => message.type === 'selected')
      .map((message) => message.key),
  );
}

test(
  'a pending explanation leaves the drawing usable and only the current task can open its walkthrough',
  { tag: '@smoke' },
  async ({ page }, testInfo) => {
    test.setTimeout(Math.max(test.info().timeout, 90_000));
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await controlWorkerMessages(page);
    await page.goto('/?lang=ru');
    await waitForScene(page);
    await page.evaluate(() => ((window as unknown as WorkerWindow).solverWorkerMessages.hold = true));

    await openTaskbookTask(page, 'Куб: угол между AB₁ и BC₁', { exact: true });
    await expect.poll(async () => (await selectedKeys(page)).length).toBeGreaterThan(0);
    const oldKey = (await selectedKeys(page)).at(-1)!;
    const oldId = await page.evaluate(
      () => (window as unknown as WorkerWindow).solverWorkerMessages.messages.find((message) => message.type === 'selected')!.id,
    );
    await walkthroughEntry(page).click();
    await expect(page.locator('.task-panel').getByRole('status').filter({ hasText: 'Подготавливаем решение…' })).toBeVisible();
    await expect(page.locator('.center-status')).not.toContainText('Выберите доступный метод');
    await expect(walkthroughCard(page)).toHaveCount(0);
    await expect(page.locator('.answer__value, .scene-label--cue')).toHaveCount(0);

    // Visible camera controls still work while delivery of an actual computed proof is pending.
    const beforeView = await pointLabelAnchors(page);
    await chooseCameraView(page, 'сверху');
    await expect.poll(() => pointLabelAnchors(page)).not.toEqual(beforeView);
    await expect(page.locator('.task-panel').getByRole('status').filter({ hasText: 'Подготавливаем решение…' })).toBeVisible();
    await expect(page.locator('.center-status')).not.toContainText('Выберите доступный метод');
    await expect(page.locator('.viewport canvas')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('pending-explanation.png') });

    const currentTitle = 'Куб: угол между AB₁ и BC₁';
    await chooseMethod(page, 'coordinate');
    await expect.poll(async () => (await selectedKeys(page)).some((key) => key !== oldKey)).toBe(true);
    const middleId = await page.evaluate(
      () => (window as unknown as WorkerWindow).solverWorkerMessages.messages.filter((message) => message.type === 'selected').at(-1)!.id,
    );
    await chooseMethod(page, 'synthetic');
    await expect
      .poll(() =>
        page.evaluate(
          (id) =>
            (window as unknown as WorkerWindow).solverWorkerMessages.messages.some(
              (message) => message.type === 'selected' && message.id > id,
            ),
          middleId,
        ),
      )
      .toBe(true);
    const currentId = await page.evaluate(
      () => (window as unknown as WorkerWindow).solverWorkerMessages.messages.filter((message) => message.type === 'selected').at(-1)!.id,
    );
    const currentKey = (await selectedKeys(page)).at(-1)!;
    expect(currentKey).toBe(oldKey);
    expect(currentId).toBeGreaterThan(middleId);
    await expect(walkthroughEntry(page)).toBeEnabled();
    await walkthroughEntry(page).click();

    // The first A has the same task key as the final A: only the generation can reject it.
    await page.evaluate((key) => (window as unknown as WorkerWindow).solverWorkerMessages.release(key), oldId);
    await page.evaluate((id) => (window as unknown as WorkerWindow).solverWorkerMessages.release(id), middleId);
    await nextFrames(page);
    await expect(walkthroughCard(page)).toHaveCount(0);
    await expect(page.locator('.answer__value, .scene-label--cue')).toHaveCount(0);
    await expect(page.locator('.task-panel').getByRole('status').filter({ hasText: 'Подготавливаем решение…' })).toBeVisible();

    await page.evaluate((key) => (window as unknown as WorkerWindow).solverWorkerMessages.release(key), currentId);
    const card = walkthroughCard(page);
    await expect(card).toBeVisible();
    await expect(card.locator('.solution__question')).toContainText('AB₁');
    await expect(card.locator('.solution__question')).not.toContainText('BDC₁');
    await expect(card.locator('.answer__value, .steps > li')).toHaveCount(0);
    await expect(page.locator('.scene-label--cue')).toHaveCount(0);
    await showAllSteps(page);
    await showAnswer(page);
    await expect(card.locator('.answer__value')).toBeVisible();
    await expect(card.locator('.answer__value annotation[encoding="application/x-tex"]')).not.toHaveText('');
    await nextFrames(page);
    await page.screenshot({ path: testInfo.outputPath('current-explanation.png') });

    const workerUrls = await page.evaluate(() => (window as unknown as WorkerWindow).solverWorkerMessages.urls);
    expect(workerUrls.length).toBeGreaterThanOrEqual(3);
    const terminated = await page.evaluate(() => (window as unknown as WorkerWindow).solverWorkerMessages.terminated);
    expect(new Set(terminated).size).toBeGreaterThanOrEqual(2);
    expect(workerUrls.every((url) => /\/assets\/solverWorker-[^/]+\.js$/.test(url))).toBe(true);
    await waitForStoredWork(page);
    await page.reload();
    await waitForScene(page);
    await expectOpenedTask(page, currentTitle);
    // The walkthrough returns as the lesson left it — steps shown, answer shown — once the proof is checked again.
    await expect(walkthroughCard(page)).toBeVisible({ timeout: 60_000 });
    await expect(walkthroughCard(page).locator('.solution__question')).toContainText('AB₁');
    await expect(walkthroughCard(page).locator('.answer__value')).toBeVisible();
    await expect(walkthroughCard(page).locator('.steps > li').first()).toBeVisible();

    // A new English worker must install its locale before importing static method metadata.
    await (await languageSelect(page)).selectOption('en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await waitForScene(page);
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window as unknown as WorkerWindow).solverWorkerMessages.messages.find((message) => message.type === 'methods')?.methodLabels,
        ),
      )
      .toEqual(['Geometric', 'Trace method', 'Volume method', 'Coordinate and vector']);
    // The saved disclosure is language-independent: the same step and answer return in English.
    await expect(walkthroughCard(page)).toBeVisible({ timeout: 60_000 });
    await expect(walkthroughCard(page).locator('.solution__question')).toContainText('Angle between');
    await expect(walkthroughCard(page).locator('.answer__value')).toBeVisible();
    await expect(walkthroughCard(page).locator('.steps > li').first()).toBeVisible();
    expect(errors).toEqual([]);
  },
);

test('transport retry preserves the proof letters while the teacher adds a point during the failure', async ({ page }, testInfo) => {
  test.setTimeout(Math.max(test.info().timeout, 120_000));
  const source = LIBRARY.find(({ id }) => id === 'school-pyramid4-far-vertex-face-distance')!;
  const loaded = loadLibraryTask(source);
  if (!loaded.ok) throw new Error(loaded.error);
  const otherwiseSuggested = suggestAuxName(loaded.loaded.scene);
  await controlWorkerMessages(page);
  await page.goto('/?lang=ru');
  await waitForScene(page);
  await openLibraryTaskWithMethod(page, source.title, 'synthetic');
  await walkthroughEntry(page).click();
  const card = walkthroughCard(page);
  await expect(card).toBeVisible();
  await showAllSteps(page);
  await showAnswer(page);
  await expect(card.locator('.answer__value')).toBeVisible();
  const answer = await card.locator('.answer__value annotation[encoding="application/x-tex"]').textContent();
  const proof = await page.evaluate(
    () =>
      (window as unknown as WorkerWindow).solverWorkerMessages.messages.filter((message) => message.type === 'selected').at(-1)!.solution!,
  );
  const reserved = solutionPointLabels(proof);
  // Ensure this is a real collision challenge: without retention the next point takes a proof letter.
  expect(reserved.has(otherwiseSuggested)).toBe(true);
  const labelsBefore = await page.locator('.scene-label--cue').allTextContents();
  const command = await page.evaluate(() => (window as unknown as WorkerWindow).solverWorkerMessages.commands.at(-1)!);
  await page.evaluate(() => (window as unknown as WorkerWindow).solverWorkerMessages.failCurrent());
  await expect(card).toContainText('Не удалось подготовить решение. Попробуйте ещё раз.');
  await expect(page.locator('.answer__value, .scene-label--cue')).toHaveCount(0);
  await addPointByCoords(page, '1/7', '2/7', '3/7');
  const points = page.getByTestId('point-row');
  // Native source vertices are not rows in this list; the only auxiliary object is the lesson addition.
  await expect(points.filter({ hasText: new RegExp(`^${otherwiseSuggested}(?:\\s|$)`) })).toHaveCount(0);
  await expect(card).toContainText('Добавлено: точка');
  await card.getByRole('button', { name: 'Повторить', exact: true }).click();
  await expect(card.locator('.answer__value')).toBeVisible();
  await expect(card.locator('.answer__value annotation[encoding="application/x-tex"]')).toHaveText(answer!);
  await expect(card).not.toContainText('Переименуйте или удалите эту точку');
  await nextFrames(page);
  expect(await page.locator('.scene-label--cue').allTextContents()).toEqual(labelsBefore);
  const commands = await page.evaluate(() => (window as unknown as WorkerWindow).solverWorkerMessages.commands);
  const retried = commands.at(-1)!;
  expect(retried.key).toBe(command.key);
  expect(retried.id).toBeGreaterThan(command.id);
  expect(retried.worker).not.toBe(command.worker);
  await page.screenshot({ path: testInfo.outputPath('retry-retained-proof-labels.png') });
});
