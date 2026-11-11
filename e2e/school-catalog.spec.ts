import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { expectMethod, libraryButton, libraryDialog, openWalkthrough, openWorkPanel, stepRows, stepsText, waitForScene } from './helpers';

async function openSchoolBook(page: Page) {
  await libraryButton(page).click();
  const dialog = libraryDialog(page);
  await dialog.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await dialog.getByRole('button', { name: 'Готовые задачи', exact: true }).click();
  return dialog;
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('a teacher finds an advanced volume exercise and opens that method with the answer hidden', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const dialog = await openSchoolBook(page);
  await dialog.getByLabel('Тип задачи', { exact: true }).selectOption('distance-point-plane');
  await dialog.getByLabel('Фигура в задачнике', { exact: true }).selectOption('box');
  await dialog.getByRole('button', { name: 'Ещё фильтры', exact: true }).click();
  await dialog.getByLabel('Способ решения в задачнике', { exact: true }).selectOption('volume');
  await dialog.getByLabel('Уровень в задачнике', { exact: true }).selectOption('exam');
  await expect(dialog.locator('.library-item')).toHaveCount(1);
  await expect(dialog.locator('.library-item')).toContainText('Прямоугольный параллелепипед: плоскость через концы трёх рёбер');
  await dialog.locator('.library-item').click();
  const preview = dialog.getByRole('complementary', { name: 'Просмотр задачи' });
  await expect(preview).toContainText('Метод объёмов');
  await expect(preview).not.toContainText('√26');
  await expect(preview.getByRole('button', { name: 'Открыть копию', exact: true })).toBeInViewport({ ratio: 1 });
  await preview.getByRole('button', { name: 'Открыть копию', exact: true }).click();
  const replace = page.getByRole('dialog', { name: 'Открыть другую задачу?' });
  if (await replace.isVisible()) await replace.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expectMethod(page, 'volume');
  await openWalkthrough(page);
  await expect(page.getByRole('button', { name: 'Показать ответ', exact: true })).toBeVisible();
  await expect(page.locator('.answer__value')).toHaveCount(0);
});

test('combined filters survive a closed catalogue and reset together after an empty result', async ({ page }) => {
  let dialog = await openSchoolBook(page);
  await dialog.getByLabel('Фигура в задачнике', { exact: true }).selectOption('octahedron');
  await dialog.getByRole('button', { name: 'Ещё фильтры', exact: true }).click();
  await dialog.getByLabel('Способ решения в задачнике', { exact: true }).selectOption('volume');
  await expect(dialog.locator('.library-item')).toHaveCount(0);
  await expect(dialog.getByText('Готовых задач по этому запросу нет. Измените запрос или фильтры.')).toBeVisible();
  await dialog.getByRole('button', { name: 'К чертежу', exact: true }).click();
  dialog = await openSchoolBook(page);
  await expect(dialog.getByLabel('Фигура в задачнике', { exact: true })).toHaveValue('octahedron');
  await expect(dialog.getByRole('button', { name: 'Ещё фильтры · 1', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await expect(dialog.locator('.tasks-active-filters')).toContainText('Метод объёмов');
  await dialog.getByRole('button', { name: 'Ещё фильтры · 1', exact: true }).click();
  await expect(dialog.getByLabel('Способ решения в задачнике', { exact: true })).toHaveValue('volume');
  await dialog.getByRole('button', { name: 'Сбросить отбор', exact: true }).click();
  await expect(dialog.getByLabel('Фигура в задачнике', { exact: true })).toHaveValue('');
  await expect(dialog.getByLabel('Способ решения в задачнике', { exact: true })).toHaveValue('');
  await expect(dialog.locator('.library-item')).toHaveCount(24);
});

/**
 * Picking an exercise is the taskbook's whole purpose, so the list has to answer the
 * gesture a teacher already makes — scrolling — rather than a button between every screen
 * and a half of results.
 */
test('the ready-made list keeps growing as the teacher scrolls to its end', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const dialog = await openSchoolBook(page);
  const cards = dialog.locator('.library-item');
  await expect(cards).toHaveCount(24);
  // Several complete cards remain readable before scrolling.
  const list = dialog.locator('.tasks-browser__list');
  const box = await list.boundingBox();
  const visible = await cards.evaluateAll(
    (elements, bounds) =>
      elements.filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.top >= bounds.y - 1 && rect.bottom <= bounds.y + bounds.height + 1;
      }).length,
    box!,
  );
  expect(visible, 'ready-made tasks legible without scrolling').toBeGreaterThanOrEqual(4);
  await expect(dialog.getByRole('button', { name: /Показать ещё/ })).toHaveCount(0);

  // How much one reveal adds is the page size, and how many reveals one scroll chains is
  // the machine's business. The property is the one a teacher relies on: reaching the end
  // always brings more exercises, until the whole collection is there.
  const total = Number((await dialog.locator('.tasks-count').innerText()).replace(/\D+/gu, ''));
  expect(total).toBeGreaterThan(48);
  for (let reach = 0; reach < 12; reach += 1) {
    const before = await cards.count();
    if (before >= total) break;
    await list.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await expect.poll(() => cards.count(), { message: `scrolling past ${before} exercises reveals more` }).toBeGreaterThan(before);
  }
  await expect(cards).toHaveCount(total);
  await expect(dialog.locator('.tasks-more')).toHaveCount(0);
});

for (const size of [
  { width: 1920, height: 1080 },
  { width: 1280, height: 800 },
  { width: 900, height: 700 },
  { width: 390, height: 844 },
]) {
  test(`school filters stay readable and operable at ${size.width} by ${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    const dialog = await openSchoolBook(page);
    await expect(dialog.getByLabel('Способ решения в задачнике', { exact: true })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Ещё фильтры', exact: true }).click();
    await dialog.getByLabel('Способ решения в задачнике', { exact: true }).selectOption('synthetic');
    await dialog.getByRole('button', { name: 'Ещё фильтры · 1', exact: true }).click();
    await expect(dialog.locator('.tasks-active-filters')).toContainText('Геометрический');
    await dialog.getByRole('button', { name: 'Ещё фильтры · 1', exact: true }).click();
    for (const name of ['Фигура в задачнике', 'Способ решения в задачнике', 'Уровень в задачнике', 'Сборник в задачнике']) {
      const control = dialog.getByLabel(name, { exact: true });
      await expect(control).toBeVisible();
      const box = await control.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(40);
      expect(box?.x).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(size.width);
    }
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    if (size.width <= 700 || size.height <= 700) {
      const surface = dialog.locator('.tasks-workspace > [role="tabpanel"]');
      await expect.poll(() => surface.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
      expect((await dialog.locator('.tasks-browser__list').boundingBox())?.height).toBeGreaterThanOrEqual(260);
    }
    await dialog.locator('.library-item').first().click();
    const preview = dialog.getByRole('complementary', { name: 'Просмотр задачи' });
    if (size.width >= 1300) await expect(dialog.locator('.tasks-browser__list')).toBeVisible();
    else await expect(dialog.locator('.tasks-browser__list')).toBeHidden();
    await expect(preview.locator('.school-task-details')).toContainText('Геометрический');
    const open = preview.getByRole('button', { name: 'Открыть копию', exact: true });
    await expect(open).toBeInViewport({ ratio: 1 });
    const before = await open.boundingBox();
    expect(before?.height).toBeGreaterThanOrEqual(40);
    const content = preview.locator('.school-task-preview');
    expect((await content.boundingBox())?.height).toBeGreaterThan(40);
    await content.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await expect(open).toBeInViewport({ ratio: 1 });
    expect((await open.boundingBox())?.y).toBeCloseTo(before?.y ?? 0, 1);
  });
}

test('the “Supplement 1” collection lists its tasks and opens one on the board', async ({ page }) => {
  const dialog = await openSchoolBook(page);
  await dialog.getByRole('button', { name: 'Ещё фильтры', exact: true }).click();
  const collection = dialog.getByLabel('Сборник в задачнике', { exact: true });
  await expect(collection).toBeVisible();
  await collection.selectOption('supplement-1');
  await expect(dialog.locator('.tasks-count')).toHaveText('Готовых задач: 107');
  const cards = dialog.locator('.library-item');
  // The list grows as it is scrolled to its end; reaching the end brings the whole collection.
  const list = dialog.locator('.tasks-browser__list');
  await expect
    .poll(async () => {
      await list.evaluate((element) => {
        element.scrollTop = element.scrollHeight;
      });
      return cards.count();
    })
    .toBe(107);
  for (let index = 0; index < 107; index += 1) {
    await expect(cards.nth(index).locator('.tasks-collection-chip')).toHaveText('Дополнение 1');
  }
  await dialog.locator('.library-item').filter({ hasText: 'Пирамида: сечение ABK' }).click();
  const preview = dialog.getByRole('complementary', { name: 'Просмотр задачи' });
  await expect(preview).toContainText('Дополнение 1');
  await expect(preview.locator('.catalog-statement')).toContainText('Постройте сечение пирамиды');
  await preview.getByRole('button', { name: 'Открыть копию', exact: true }).click();
  const replace = page.getByRole('dialog', { name: 'Открыть другую задачу?' });
  if (await replace.isVisible()) await replace.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator('.viewport canvas')).toBeVisible();
  await openWorkPanel(page, 'problem');
  await expect(page.locator('.statement-editor__surface')).toContainText('Постройте сечение пирамиды');
});

for (const exercise of [
  { title: 'Цилиндр: объём по радиусу и высоте', height: '5' },
  { title: 'Конус: площадь полной поверхности', height: '4' },
  { title: 'Цилиндр: поперечное сечение', height: '5', construction: 'середины трёх различных образующих' },
]) {
  test(`a complete round-solid condition survives preview and opening: ${exercise.title}`, async ({ page }) => {
    const dialog = await openSchoolBook(page);
    await dialog.getByLabel('Поиск по задачнику', { exact: true }).fill(exercise.title);
    // «Конус: …» also finds «Усечённый конус: …»: take the card whose title is exactly this one.
    const card = dialog
      .locator('.library-item')
      .filter({ has: page.locator('.library-item__title').getByText(exercise.title, { exact: true }) });
    await expect(card).toHaveCount(1);
    await card.click();
    const preview = dialog.getByRole('complementary', { name: 'Просмотр задачи' });
    await expect(preview.locator('.catalog-statement')).toContainText(`высота равна ${exercise.height}`);
    if (exercise.construction) await expect(preview.locator('.catalog-statement')).toContainText(exercise.construction);
    await preview.getByRole('button', { name: 'Открыть копию', exact: true }).click();
    const replace = page.getByRole('dialog', { name: 'Открыть другую задачу?' });
    if (await replace.isVisible()) await replace.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await openWorkPanel(page, 'problem');
    await expect(page.locator('.statement-editor__surface')).toContainText(`высота равна ${exercise.height}`);
    if (exercise.construction) await expect(page.locator('.statement-editor__surface')).toContainText(exercise.construction);
    await expect(page.locator('.answer__value')).toHaveCount(0);
    if (exercise.construction) {
      await openWalkthrough(page);
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
      await expect(page.locator('.step__title')).toHaveText([
        'Одинаковая высота над основанием',
        'Плоскость, параллельная основаниям',
        'Сечение — круг',
        'Площадь сечения',
      ]);
      const written = await stepsText(page);
      expect(written).not.toContain('Координаты точек');
      expect(written).toContain('O₂ — точка пересечения оси цилиндра');
      const parallelStep = stepRows(page, 'Плоскость, параллельная основаниям');
      await parallelStep.locator('button.step').click();
      await expect(parallelStep.locator('button.step')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.scene-label--cue').filter({ hasText: /^α$/ })).toBeVisible();
      await expect(page.locator('.scene-label--cue').filter({ hasText: /^\(MNK\)$/ })).toBeVisible();
      await expect(page.locator('.scene-label--cue').filter({ hasText: 'O₂' })).toHaveCount(0);
      await expect(page.locator('.answer__value')).toHaveCount(0);
      await page.getByRole('button', { name: 'Свернуть шаги', exact: true }).click();
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      await page.reload();
      await expect(page.locator('.viewport canvas')).toBeVisible();
      await openWorkPanel(page, 'problem');
      await expect(page.locator('.statement-editor__surface')).toContainText(exercise.construction);
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      await expect(page.locator('.answer__value')).toHaveCount(0);
    }
  });
}
