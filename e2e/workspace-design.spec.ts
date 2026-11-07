import { test, expect } from './fixtures';
import { waitForScene, nextFrames, fillTaskField, openWorkPanel, openWalkthrough, waitForStoredWork, readDraft } from './helpers';

// The approved workspace layout and note controls use the same mouse and touch routes.
test('the Library corner joins the rail and views, and task editing preserves its operands', async ({ page }, info) => {
  await page.goto('/');
  await waitForScene(page);
  for (const width of [1280, 1366, 1680, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await nextFrames(page);
    const bounds = await page
      .locator('.topbar__library, .center-tabs, .drawing-tools, .center-views')
      .evaluateAll((nodes) =>
        Object.fromEntries(
          nodes.map((node) => [
            node.classList.contains('topbar__library')
              ? 'library'
              : node.classList.contains('center-views')
                ? 'center-views'
                : node.className,
            node.getBoundingClientRect().toJSON(),
          ]),
        ),
      );
    expect(bounds.library.right).toBeCloseTo(bounds['center-tabs'].left, 0);
    expect(bounds.library.bottom).toBeCloseTo(bounds['drawing-tools'].top, 0);
    expect(bounds['drawing-tools'].right).toBeCloseTo(bounds['center-views'].left, 0);
    expect(bounds['center-tabs'].bottom).toBeCloseTo(bounds['center-views'].top, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  }
  await expect(page.getByRole('button', { name: /^(Скрыть рабочую панель|Показать панель)$/ })).toHaveCount(0);
  await openWorkPanel(page, 'problem');
  await fillTaskField(page, 'Первая прямая', ['B', 'B1']);
  await fillTaskField(page, 'Вторая прямая', ['C', 'C1']);
  await page.locator('.task-edit-footer').getByRole('button', { name: 'Готово', exact: true }).click();
  await expect(page.locator('#task-data-slots')).toBeHidden();
  await expect(page.locator('.task-statement')).toContainText('BB₁');
  await expect(page.locator('.task-statement')).toContainText('CC₁');
  for (const width of [1280, 1366, 1440, 1680, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await nextFrames(page);
    const endings = page.locator('.task-statement .statement-reference-ending');
    expect(await endings.count()).toBeGreaterThan(0);
    expect(await endings.evaluateAll((nodes) => nodes.every((node) => node.getClientRects().length === 1))).toBe(true);
  }
  await page.screenshot({ path: info.outputPath('task-reading.png') });
  await page.locator('.task-edit').click();
  const field = page.locator('[data-slot-key="l1"]');
  await expect(field.locator('.question-field__value')).toHaveText('BB₁');
  await field.locator('.question-field__edit').click();
  await expect(field.locator('.slot__chips')).toContainText('B₁');
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('task-editing.png') });
});

test('notes have a prominent exit and optional text background without stealing control presses', async ({ page }, info) => {
  await page.goto('/');
  await waitForScene(page);
  const press = async (name: string) => {
    const button = page.getByRole('button', { name, exact: true });
    if (info.project.name === 'board') await button.tap();
    else await button.click();
  };
  await press('Рисовать поверх');
  const exit = page.getByRole('button', { name: 'К фигуре', exact: true });
  await expect(exit).toHaveClass(/btn--primary/);
  await press('Текст');
  const stage = (await page.locator('.scene-ink__stage').boundingBox())!;
  if (info.project.name === 'board') await page.touchscreen.tap(stage.x + stage.width * 0.4, stage.y + 180);
  else await page.mouse.click(stage.x + stage.width * 0.4, stage.y + 180);
  const text = page.getByLabel('Текст пометки', { exact: true });
  await text.fill('∠ABC = 30°');
  const background = page.getByRole('button', { name: 'Фон текста', exact: true });
  await expect(background).toHaveAttribute('aria-pressed', 'false');
  await press('Фон текста');
  await expect(text).toHaveValue('∠ABC = 30°');
  await press('Фон текста');
  await expect(text).toHaveValue('∠ABC = 30°');
  await page.locator('.scene-ink__editor').getByRole('button', { name: 'Готово', exact: true }).click();
  const note = page.locator('.scene-ink__text');
  await expect(note).toHaveText('∠ABC = 30°');
  await expect(note).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await press('Фон текста');
  await expect(note).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.screenshot({ path: info.outputPath('notes-background.png') });
  await press('Карандаш');
  await press('Фон текста');
  await expect(note).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(page.locator('[data-ink-kind="pencil"]')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('notes-transparent.png') });
  await press('К фигуре');
  await expect(page.locator('.scene-ink--editing')).toHaveCount(0);
  await expect(note).toBeVisible();
  await press('Рисовать поверх');
  await expect(background).toHaveAttribute('aria-pressed', 'false');
  await expect(note).toHaveText('∠ABC = 30°');
});

test('a prepared solution restores its validated step and answer after a durable save', async ({ page }, info) => {
  await page.goto('/');
  await waitForScene(page);
  await openWorkPanel(page, 'problem');
  await fillTaskField(page, 'Первая прямая', ['A', 'B']);
  await fillTaskField(page, 'Вторая прямая', ['A', 'C']);
  const card = await openWalkthrough(page, { tap: info.project.name === 'board' });
  const press = async (label: string) => {
    const button = card.getByRole('button', { name: label, exact: true });
    if (info.project.name === 'board') await button.tap();
    else await button.click();
  };
  await press('Показать первый шаг');
  await press('Показать ответ');
  await expect(card.locator('.step')).toHaveCount(1);
  const title = await card.locator('.step.is-current .step__title').innerText();
  const answer = await card.locator('.answer__value annotation[encoding="application/x-tex"]').textContent();
  // Operands alone already existed before disclosure; wait for the disclosure itself on disk.
  await expect.poll(() => readDraft(page)).toContain('"revealed":1');
  await expect.poll(() => readDraft(page)).toContain('"hideAnswer":false');
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  const resumed = page.getByTestId('walkthrough');
  await expect(resumed).toBeVisible({ timeout: 30_000 });
  await expect(resumed.locator('.step')).toHaveCount(1);
  await expect(resumed.locator('.step.is-current .step__title')).toHaveText(title);
  await expect(resumed.locator('.answer__value')).toBeVisible();
  await expect(resumed.locator('.answer__value annotation[encoding="application/x-tex"]')).toHaveText(answer!);
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('restored-disclosure.png') });
});
