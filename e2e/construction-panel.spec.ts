import { ON_FACE_FREE, SHOWN_NAME_PATTERN, faceSpot, previewAt, sceneSwitch } from './helpers';
import {
  expectDrawingToolState,
  openConstructionForm,
  clickScene,
  inspectorAction,
  openFigureEditor,
  openFigureRoute,
  openObjectCatalog,
  pointCentres,
  useCoarsePointer,
  waitForScene,
  waitForSavedDraft,
} from './helpers';
import { expect, test } from './fixtures';
import type { Locator, Page } from '@playwright/test';

async function inPanelViewport(page: Page, button: Locator, minimum: number): Promise<void> {
  const bounds = (await page.locator('.column--left .column__scroll').boundingBox())!;
  expect((await page.locator('.topbar').boundingBox())!.y).toBeGreaterThanOrEqual(0);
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
        for (const [kind, submit] of [
          ['point', 'Добавить точку'],
          ['circle', 'Построить окружность'],
          ['section', 'Построить сечение'],
          ['body', 'Построить тело'],
          ['point', 'Добавить точку'],
        ] as const) {
          await openConstructionForm(page, kind);
          const button = panel.getByRole('button', { name: submit, exact: true }).filter({ visible: true });
          await expect(panel.locator('.btn--primary:visible')).toHaveCount(1);
          await expect(button).toBeDisabled();
          // Long operands keep their own submit in the panel scroll.
          if (kind === 'section' || kind === 'body') await button.scrollIntoViewIfNeeded();
          await inPanelViewport(page, button, touch ? 48 : 40);
        }
        await openConstructionForm(page, 'segment');
        const endpoints = panel.getByRole('button', { name: 'Выбрать концы на чертеже', exact: true });
        await expect(endpoints).toBeEnabled();
        await inPanelViewport(page, endpoints, touch ? 48 : 40);
        await openConstructionForm(page, 'point');
        await page.getByLabel('Первая точка', { exact: true }).selectOption({ label: 'A' });
        await page.getByLabel('Вторая точка', { exact: true }).selectOption({ label: 'B' });
        const submit = panel.getByRole('button', { name: 'Добавить точку', exact: true });
        await expect(submit).toBeEnabled();
        await inPanelViewport(page, submit, touch ? 48 : 40);
        await press(submit);
        await expect(submit).toBeDisabled();
        await press(page.locator('.column--left').getByRole('button', { name: 'Обзор фигуры', exact: true }));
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
  await openConstructionForm(page, 'segment');
  await page.getByRole('button', { name: 'Выбрать концы на чертеже', exact: true }).click();
  await expect(page.locator('[data-figure-route="overview"]')).toBeVisible();
  await expectDrawingToolState(page, 'Строить отрезки', true);
  for (const point of endpoints) await clickScene(page, point);
  await expect(page.locator('[data-catalog-group="drawn"] .object-row')).toHaveCount(1);
  await openConstructionForm(page, 'point');
  await page.getByRole('button', { name: 'Поставить точку на поверхности', exact: true }).click();
  await expect(page.locator('[data-figure-route="overview"]')).toBeVisible();
  const characteristic = sceneSwitch(page, 'К характерным точкам');
  if (await characteristic.locator('input').isChecked()) await characteristic.click();
  await expect(characteristic.locator('input')).not.toBeChecked();
  const onFace = await faceSpot(page);
  // The ghost omits the face name; the committed definition below spells it out.
  const freeFacePreview = new RegExp(String.raw`^-?\d+\.\d+ по ${SHOWN_NAME_PATTERN}, -?\d+\.\d+ по ${SHOWN_NAME_PATTERN}$`);
  expect(await previewAt(page, onFace)).toMatch(freeFacePreview);
  await clickScene(page, onFace);
  const addedPoint = page.locator('[data-catalog-group="aux"] .object-row');
  await expect(addedPoint).toHaveCount(1);
  await expect(addedPoint).toBeVisible();
  await expect(addedPoint.getByTestId('point-def')).toHaveText(ON_FACE_FREE);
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
    'Плоскости',
    'Отметки на чертеже',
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
