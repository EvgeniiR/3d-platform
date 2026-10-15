import { expect, test } from './fixtures';
import {
  clickScene,
  inspectorAction,
  openFigureEditor,
  openFigureRoute,
  openObjectCatalog,
  pointCentres,
  SPOT,
  useCoarsePointer,
  waitForScene,
  waitForSavedDraft,
} from './helpers';
import type { Locator, Page } from '@playwright/test';

async function inPanelViewport(page: Page, button: Locator, minimum: number): Promise<void> {
  const bounds = (await page.locator('.column--left .column__scroll').boundingBox())!;
  const box = (await button.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(minimum);
  expect(box.y).toBeGreaterThanOrEqual(bounds.y);
  expect(box.y + box.height).toBeLessThanOrEqual(bounds.y + bounds.height + 1);
  expect(
    await button.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest('button') === element;
    }),
  ).toBe(true);
}

for (const width of [1366, 1920])
  for (const touch of [false, true])
    test.describe(`${width}px ${touch ? 'touch' : 'mouse'}`, () => {
      test.use({ viewport: { width, height: width === 1366 ? 768 : 1080 }, hasTouch: touch });

      test('each add form keeps its own submit visible, and a point is created exactly once', async ({ page }) => {
        if (touch) await useCoarsePointer(page);
        await page.goto('/');
        await waitForScene(page);
        await openFigureRoute(page, 'add');
        const panel = page.locator('.add-object-panel');
        const press = async (button: Locator) => (touch ? button.tap() : button.click());
        for (const [tab, submit] of [
          ['Точка', 'Добавить точку'],
          ['Окружность', 'Построить окружность'],
          ['Сечение', 'Построить сечение'],
          ['Тело', 'Построить тело'],
          ['Точка', 'Добавить точку'],
        ]) {
          await press(panel.getByRole('button', { name: tab, exact: true }));
          const button = panel.getByRole('button', { name: submit, exact: true });
          await expect(panel.locator('.btn--primary')).toHaveCount(1);
          await expect(button).toBeDisabled();
          await inPanelViewport(page, button, touch ? 48 : 40);
        }
        await press(panel.getByRole('button', { name: 'Отрезок', exact: true }));
        const endpoints = panel.getByRole('button', { name: 'Выбрать концы на чертеже', exact: true });
        await expect(endpoints).toBeEnabled();
        await inPanelViewport(page, endpoints, touch ? 48 : 40);
        await press(panel.getByRole('button', { name: 'Точка', exact: true }));
        await page.getByLabel('Первая точка', { exact: true }).selectOption({ label: 'A' });
        await page.getByLabel('Вторая точка', { exact: true }).selectOption({ label: 'B' });
        const submit = panel.getByRole('button', { name: 'Добавить точку', exact: true });
        await expect(submit).toBeEnabled();
        await inPanelViewport(page, submit, touch ? 48 : 40);
        await press(submit);
        await expect(submit).toBeDisabled();
        await press(page.locator('.column--left').getByRole('button', { name: 'К обзору', exact: true }));
        await expect(page.locator('[data-catalog-group="aux"] .object-row')).toHaveCount(1);
        await waitForSavedDraft(page, 'midpoint');
        await page.reload();
        await waitForScene(page);
        await openObjectCatalog(page);
        await expect(page.locator('[data-catalog-group="aux"] .object-row')).toHaveCount(1);
      });
    });

test('adding a segment and a surface point hands off to the drawing tools', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  // Probing point positions changes the active tool; do it before starting the construction.
  const endpoints = await pointCentres(page, ['A', 'B1']);
  await openFigureRoute(page, 'add');
  await page.locator('.add-object-panel').getByRole('button', { name: 'Отрезок', exact: true }).click();
  await page.getByRole('button', { name: 'Выбрать концы на чертеже', exact: true }).click();
  await expect(page.locator('[data-figure-route="overview"]')).toBeVisible();
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' })).toHaveAttribute('aria-pressed', 'true');
  for (const point of endpoints) await clickScene(page, point);
  await expect(page.locator('[data-catalog-group="drawn"] .object-row')).toHaveCount(1);
  await openFigureRoute(page, 'add');
  await page.getByRole('button', { name: 'Поставить точку на поверхности', exact: true }).click();
  await expect(page.locator('[data-figure-route="overview"]')).toBeVisible();
  await clickScene(page, SPOT.rightFace);
  await expect(page.locator('[data-catalog-group="aux"] .object-row')).toHaveCount(1);
  const group = page.locator('[data-catalog-group="drawn"]');
  await group.getByRole('button', { name: 'Линии 1' }).click();
  await expect(group.locator('.object-row')).toHaveCount(0);
  await group.getByRole('button', { name: 'Линии 1' }).click();
  await expect(group.locator('.object-row')).toHaveCount(1);
  await waitForSavedDraft(page, '"kind":"on-face"');
  await page.reload();
  await waitForScene(page);
  await expect(page.locator('[data-catalog-group="drawn"] .object-row')).toHaveCount(1);
  await expect(page.locator('[data-catalog-group="aux"] .object-row')).toHaveCount(1);
});

test('an edge offers a compact set of mathematical groups, and a request remains reachable', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openObjectCatalog(page);
  await page.locator('[data-catalog-group="edges"] .catalog-group__toggle').click();
  await page.locator('[data-catalog-group="edges"] .object-row').first().click();
  const inspector = page.locator('.object-inspector');
  await expect(inspector.locator('.action-list .panel-disclosure > button')).toHaveText([
    'Точки и проекции',
    'Прямые и отрезки',
    'Сечения',
  ]);
  await expect(inspector.getByRole('button', { name: 'Добавить середину', exact: true })).toBeVisible();
  await expect(inspector.locator('[data-action-group="find"]')).toContainText('Найти угол с другой прямой…');
  await expect(inspector.getByRole('button', { name: 'Построить точку пересечения с другой прямой…', exact: true })).toBeHidden();
  await (await inspectorAction(page, 'Построить точку пересечения с другой прямой…')).click();
  await expect(page.locator('.capture-bar')).toContainText('Укажите вторую прямую');
});

test('coordinates are secondary for a template and primary for a manual figure', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openFigureEditor(page, false);
  const toggle = page.getByRole('button', { name: 'Координаты вершин', exact: true });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByLabel('Длина ребра', { exact: true })).toBeVisible();
  await expect(page.locator('.coords')).toBeHidden();
  await toggle.click();
  await expect(page.locator('.coords')).toBeVisible();
  await toggle.click();
  await page.getByLabel('Заготовка фигуры').selectOption('empty');
  // The replacement asks before discarding the initial figure only if anything depends on it.
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: '+ вершина многогранника', exact: true })).toBeVisible();
});
