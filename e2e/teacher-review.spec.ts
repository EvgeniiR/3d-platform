import { expect, test } from './fixtures';
import { nextFrames, openFigureEditor, useCoarsePointer, waitForScene, waitForStoredWork } from './helpers';

test.use({ hasTouch: true });

for (const template of ['cylinder', 'cone', 'sphere'] as const) {
  test(`a teacher-created ${template} task states its subject and givens once before reveal`, async ({ page }) => {
    await page.goto('/'); await waitForScene(page);
    await openFigureEditor(page);
    await page.getByLabel('Заготовка фигуры').selectOption(template);
    await page.getByLabel('Что найти', { exact: true }).selectOption('solid-volume');
    await page.getByRole('button', { name: 'Решить', exact: true }).click();
    const text = (await page.locator('.task-summary').textContent())!;
    const noun = template === 'cylinder' ? 'цилиндр' : template === 'cone' ? 'конус' : 'шар';
    expect(text.split(noun).length - 1).toBe(1);
    if (template !== 'sphere') expect(text).toContain('высота равна 5');
    await expect(page.locator('.answer__value')).toHaveCount(0);
    await waitForStoredWork(page); await page.reload();
    await page.waitForSelector('.viewport canvas');
    await page.getByRole('button', { name: 'Режим показа', exact: true }).tap();
    await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true }).tap();
    await expect(page.locator('.task-summary')).toHaveText(text);
    await expect(page.locator('.answer__value')).toHaveCount(0);
    await expect(page.locator('.step')).toHaveCount(0);
  });
}

test('presentation allows read-only catalogue navigation and deliberate object measurements', async ({ page }) => {
  await useCoarsePointer(page);
  await page.goto('/'); await waitForScene(page);
  await page.getByRole('button', { name: 'Режим показа', exact: true }).tap();
  await page.locator('.workspace__tabs').getByRole('button', { name: 'Построение', exact: true }).tap();
  await page.getByRole('button', { name: 'Все объекты', exact: true }).tap();
  const catalog = page.locator('[data-figure-route="catalog"]');
  await expect(catalog).toBeVisible();
  await expect(catalog.getByRole('button', { name: '+ Добавить объект', exact: true })).toHaveCount(0);
  await expect(catalog.getByTestId('visibility-toggle')).toHaveCount(0);
  for (const group of ['vertices', 'edges', 'faces']) {
    const section = catalog.locator(`[data-catalog-group="${group}"]`);
    await section.locator('.catalog-group__toggle').tap();
    await section.locator('.object-row').first().tap();
    const inspector = page.locator('.object-inspector[data-read-only="true"]');
    await expect(inspector).toBeVisible();
    await expect(inspector.locator('input, select, textarea')).toHaveCount(0);
    // Nothing that starts a construction: the group of actions over several objects is
    // not there at all, and neither is any single button that would build or ask.
    await expect(inspector.locator('[data-action-group="several"]')).toHaveCount(0);
    await expect(inspector.getByRole('button', { name: /^(Построить|Найти|Провести) / })).toHaveCount(0);
    await expect(inspector.locator('.measure-list')).toHaveCount(0);
    await inspector.getByRole('button', { name: 'Показать размеры', exact: true }).tap();
    await expect(inspector.getByRole('button', { name: 'Скрыть размеры', exact: true })).toBeVisible();
    await inspector.getByRole('button', { name: 'К списку объектов', exact: true }).tap();
    await expect(catalog).toBeVisible();
  }
  await expect(page.getByRole('button', { name: 'Завершить показ', exact: true })).toBeVisible();
});

for (const profile of [{ width: 1920, height: 1080, coarse: false }, { width: 1280, height: 800, coarse: false }, { width: 900, height: 700, coarse: true }, { width: 390, height: 844, coarse: true }]) {
  test(`expanded task data uses the available width and keeps primary controls operable at ${profile.width}`, async ({ page }) => {
    await page.setViewportSize(profile);
    if (profile.coarse) await useCoarsePointer(page);
    await page.goto('/'); await waitForScene(page);
    if (profile.width === 900) {
      expect((await page.locator('.topbar').boundingBox())!.height).toBeLessThan(180);
      await page.getByRole('button', { name: 'Действия' }).tap();
      await expect(page.getByRole('button', { name: 'Сохранить', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Справка', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Действия' }).tap();
    }
    if (profile.width === 1920) {
      const objects = await page.getByRole('button', { name: 'Все объекты', exact: true }).boundingBox();
      expect(objects!.height).toBeGreaterThanOrEqual(40);
    }
    if (profile.width <= 1400) await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true }).click();
    await page.getByRole('button', { name: 'Показать поля', exact: true }).click();
    const section = page.locator('[data-practice-target="task-data"]');
    // The explanation of the block is read on request; opened, it spans the block.
    await section.getByRole('button', { name: 'Пояснение: Данные задачи', exact: true }).click();
    const block = await section.boundingBox();
    const explanation = await section.locator('.task-data-hint').boundingBox();
    expect(explanation!.width).toBeGreaterThan(block!.width * 0.95);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    for (const control of await page.locator('.task-panel button, .task-panel select, .task-panel summary').all()) {
      if (!await control.isVisible()) continue;
      const bounds = await control.boundingBox();
      // The small "?" of a heading is drawn at the icon size and takes its press zone from
      // `.hit-target`: its zone, not its drawing, is what a finger meets.
      const zone = await control.evaluate((element) => {
        const after = getComputedStyle(element, '::after');
        return element.classList.contains('hit-target') && after.content !== 'none'
          ? { width: Number.parseFloat(after.width) || 0, height: Number.parseFloat(after.height) || 0 }
          : { width: 0, height: 0 };
      });
      const label = await control.innerText() || (await control.getAttribute('aria-label')) || '';
      expect(Math.max(bounds!.height, zone.height), label).toBeGreaterThanOrEqual(40);
      expect(Math.max(bounds!.width, zone.width), label).toBeGreaterThanOrEqual(40);
    }
    await page.getByRole('button', { name: 'Скрыть поля', exact: true }).click();
    await page.getByLabel('Метод решения', { exact: true }).scrollIntoViewIfNeeded();
    await expect(page.getByLabel('Метод решения', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Решить', exact: true }).scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'Решить', exact: true })).toBeVisible();
    await nextFrames(page);
  });
}
