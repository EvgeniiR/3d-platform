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
  openWorkPanel,
  openWalkthrough,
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
    await expect(walkthroughEntry(page)).toBeDisabled();
    await expect(page.locator('.task-panel')).toContainText('Проверяем доступные способы…');
    await expect(page.locator('.center-status')).not.toContainText('Выберите доступный метод');
    await expect(walkthroughCard(page)).toHaveCount(0);
    await expect(page.locator('.answer__value, .scene-label--cue')).toHaveCount(0);

    // Visible camera controls still work while delivery of an actual computed proof is pending.
    const beforeView = await pointLabelAnchors(page);
    await chooseCameraView(page, 'сверху');
    await expect.poll(() => pointLabelAnchors(page)).not.toEqual(beforeView);
    await expect(walkthroughEntry(page)).toBeDisabled();
    await expect(page.locator('.task-panel')).toContainText('Проверяем доступные способы…');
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
    await expect(walkthroughEntry(page)).toBeDisabled();

    // The first A has the same task key as the final A: only the generation can reject it.
    await page.evaluate((key) => (window as unknown as WorkerWindow).solverWorkerMessages.release(key), oldId);
    await page.evaluate((id) => (window as unknown as WorkerWindow).solverWorkerMessages.release(id), middleId);
    await nextFrames(page);
    await expect(walkthroughCard(page)).toHaveCount(0);
    await expect(page.locator('.answer__value, .scene-label--cue')).toHaveCount(0);
    await expect(walkthroughEntry(page)).toBeDisabled();
    await expect(page.locator('.task-panel')).toContainText('Проверяем доступные способы…');

    // Discovery must complete for this generation; releasing a proof alone cannot accept an opening intent.
    await expect
      .poll(() =>
        page.evaluate(
          (id) =>
            (window as unknown as WorkerWindow).solverWorkerMessages.messages.some(
              (message) => message.id === id && message.type === 'methods',
            ),
          currentId,
        ),
      )
      .toBe(true);
    await page.evaluate((id) => (window as unknown as WorkerWindow).solverWorkerMessages.release(id), currentId);
    await expect(walkthroughEntry(page)).toBeEnabled();
    await expect(walkthroughCard(page)).toHaveCount(0);
    await expect(page.locator('.answer__value, .scene-label--cue')).toHaveCount(0);
    await walkthroughEntry(page).click();
    const card = walkthroughCard(page);
    await expect(card).toHaveCount(1);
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

    // A replacement terminates synchronous work; late deliveries still carry the old generation.
    const transport = await page.evaluate(() => {
      const { urls, commands, terminated, messages } = (window as unknown as WorkerWindow).solverWorkerMessages;
      return { urls, commands, terminated, messages: messages.map(({ id, worker }) => ({ id, worker })) };
    });
    expect(transport.urls.length).toBeGreaterThan(0);
    expect(transport.urls.every((url) => /\/assets\/solverWorker-[^/]+\.js$/.test(url))).toBe(true);
    const generations = [oldId, middleId, currentId].map((id) => transport.commands.find((command) => command.id === id)!);
    for (const generation of generations)
      expect(transport.messages.some(({ id, worker }) => id === generation.id && worker === generation.worker)).toBe(true);
    for (const generation of generations.slice(0, 2)) expect(transport.terminated).toContain(generation.worker);
    expect(new Set(generations.map(({ worker }) => worker)).size).toBe(3);
    expect(transport.terminated).not.toContain(generations[2].worker);
    await waitForStoredWork(page);
    await page.reload();
    await waitForScene(page);
    await expectOpenedTask(page, currentTitle);
    // The walkthrough returns as the lesson left it — steps shown, answer shown — once the proof is checked again.
    await expect(walkthroughCard(page)).toBeVisible({ timeout: 60_000 });
    await expect(walkthroughCard(page).locator('.solution__question')).toContainText('AB₁');
    await expect(walkthroughCard(page).locator('.answer__value')).toBeVisible();
    await expect(walkthroughCard(page).locator('.steps > li').first()).toBeVisible();

    // The English runtime owner must install its locale before importing static method metadata.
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
      .toEqual(['Geometric', 'Trace method', 'Volume method', 'Coordinate method']);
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
  const source = LIBRARY.find(({ id }) => id === 'school-tetrahedron-skew-distance')!;
  const loaded = loadLibraryTask(source);
  if (!loaded.ok) throw new Error(loaded.error);
  const otherwiseSuggested = suggestAuxName(loaded.loaded.scene);
  await controlWorkerMessages(page);
  await page.goto('/?lang=ru');
  await waitForScene(page);
  await openLibraryTaskWithMethod(page, source.title, 'synthetic');
  await openWalkthrough(page);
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
  await openWorkPanel(page, 'solution');
  await expect(card).toBeVisible();
  await expect(card).toContainText('Добавлено: точка');
  await expect(card.getByText('Не удалось подготовить решение. Попробуйте ещё раз.', { exact: true })).toBeVisible();
  const retry = card.getByRole('button', { name: 'Повторить', exact: true });
  await expect(retry).toBeVisible();
  await expect(retry).toBeEnabled();
  await retry.click();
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
  const terminated = await page.evaluate(() => (window as unknown as WorkerWindow).solverWorkerMessages.terminated);
  expect(terminated).toContain(command.worker);
  await page.screenshot({ path: testInfo.outputPath('retry-retained-proof-labels.png') });
});
