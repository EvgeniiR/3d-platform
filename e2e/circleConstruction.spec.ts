import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { chooseCameraView, dragScene, findPointSpot, nextFrames, openCircleForm, openObjectCatalog, pointDefs, sceneSwitch, waitForScene, waitForStoredWork } from './helpers';

async function buildCircle(page: Page, kind: 'face-incircle' | 'face-circumcircle'): Promise<void> {
  await openCircleForm(page);
  await page.getByLabel('Вид окружности').selectOption(kind);
  await page.getByLabel('Грань для окружности').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Построить окружность' }).click();
  await openObjectCatalog(page);
}

async function inspectCircle(page: Page): Promise<Locator> {
  await openObjectCatalog(page);
  await page.getByTestId('circle-row').click();
  return page.locator('.object-inspector');
}

/** Read the rendered contour, including the ellipse's own transform. */
async function contourAt(circle: Locator, degrees: number): Promise<{ x: number; y: number }> {
  return circle.evaluate((element, angle) => {
    const curve = element as SVGGraphicsElement;
    const matrix = curve.getScreenCTM();
    if (!matrix) throw new Error('The circle has no screen transform');
    const attr = (name: string) => Number(curve.getAttribute(name));
    const rx = curve.hasAttribute('r') ? attr('r') : attr('rx');
    const ry = curve.hasAttribute('r') ? attr('r') : attr('ry');
    const radians = angle * Math.PI / 180;
    const point = new DOMPoint(attr('cx') + rx * Math.cos(radians), attr('cy') + ry * Math.sin(radians)).matrixTransform(matrix);
    return { x: point.x, y: point.y };
  }, degrees);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('incircle contact points and radii are exact constructions with one-step undo and durable recovery', async ({ page }) => {
  await buildCircle(page, 'face-incircle');
  const inspector = await inspectCircle(page);
  for (const name of ['Построить точки касания', 'Провести радиусы к точкам касания', 'Пересечение с прямой']) {
    const control = inspector.getByRole('button', { name, exact: true });
    const bounds = await control.boundingBox();
    expect(bounds?.height).toBeGreaterThanOrEqual(40);
    expect(bounds?.width).toBeGreaterThanOrEqual(40);
  }
  await inspector.getByRole('button', { name: 'Провести радиусы к точкам касания', exact: true }).click();
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(5);
  await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(4);

  await inspectCircle(page);
  await expect(inspector.getByRole('button', { name: 'Построить точки касания', exact: true })).toBeDisabled();
  await expect(inspector.getByRole('button', { name: 'Провести радиусы к точкам касания', exact: true })).toBeDisabled();
  await page.getByRole('group', { name: 'История изменений' }).getByRole('button', { name: 'Отменить', exact: true }).click();
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(1);
  await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(0);
  await page.getByRole('button', { name: 'Вернуть', exact: true }).click();
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(5);
  await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(4);
  await expect(page.locator('.coords__error')).toHaveCount(0);
});

for (const [tab, circleId] of [['Развёртка', 'net-circle'], ['Проекция', 'projection-circle']] as const) {
  test(`a circumcircle accepts points outside its square face throughout the contour on ${tab}`, async ({ page }) => {
    test.setTimeout(Math.max(test.info().timeout, 60_000));
    await buildCircle(page, 'face-circumcircle');
    await page.getByRole('button', { name: tab, exact: true }).click();
    await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
    const circle = page.getByTestId(circleId);
    await expect(circle).toHaveCount(1);

    // These twelve positions miss the original square vertices, and all lie outside
    // its face. Every probe starts with the same scene so old points cannot mask a miss.
    for (let degrees = 0; degrees < 360; degrees += 30) {
      const at = await contourAt(circle, degrees);
      await page.mouse.click(at.x, at.y);
      await nextFrames(page);
      await expect(pointDefs(page), `contour at ${degrees} degrees`).toHaveCount(2);
      await expect(pointDefs(page).last(), `circle relation at ${degrees} degrees`).toContainText('окружности');
      await page.getByRole('group', { name: 'История изменений' }).getByRole('button', { name: 'Отменить', exact: true }).click();
      await expect(pointDefs(page)).toHaveCount(1);
    }
  });

  test(`a chord uses new circle endpoints and survives reload on ${tab}`, async ({ page }) => {
    await buildCircle(page, 'face-circumcircle');
    await page.getByRole('button', { name: tab, exact: true }).click();
    await page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' }).click();
    const circle = page.getByTestId(circleId);
    for (const degrees of [0, 120]) {
      const at = await contourAt(circle, degrees);
      await page.mouse.click(at.x, at.y);
      await nextFrames(page);
    }
    await expect(pointDefs(page)).toHaveCount(3);
    await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(1);
    await expect(pointDefs(page).nth(1)).toContainText('окружности');
    await expect(pointDefs(page).nth(2)).toContainText('окружности');
    await waitForStoredWork(page);
    await page.reload();
    await waitForScene(page);
    await openObjectCatalog(page);
    await expect(pointDefs(page)).toHaveCount(3);
    await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(1);
    await expect(page.getByTestId(circleId)).toHaveCount(1);
    await expect(page.locator('.coords__error')).toHaveCount(0);
  });
}

test('hidden circles stop accepting contour clicks and deleting a circle names its dependent chord', async ({ page }) => {
  await buildCircle(page, 'face-circumcircle');
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  const circle = page.getByTestId('projection-circle');
  await page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' }).click();
  for (const degrees of [0, 120]) {
    const at = await contourAt(circle, degrees);
    await page.mouse.click(at.x, at.y);
    await nextFrames(page);
  }
  await expect(pointDefs(page)).toHaveCount(3);
  const untouched = await contourAt(circle, 270);
  const projection = page.locator('.proj-svg');
  const drawingPoint = await projection.evaluate((element, point) => {
    const svg = element as SVGSVGElement;
    const at = new DOMPoint(point.x, point.y).matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: at.x, y: at.y };
  }, untouched);
  const inspector = await inspectCircle(page);
  await inspector.getByRole('button', { name: /^Скрыть/ }).click();
  await expect(circle).toHaveCount(0);
  await openObjectCatalog(page);
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  const hiddenAt = await projection.evaluate((element, point) => {
    const svg = element as SVGSVGElement;
    const at = new DOMPoint(point.x, point.y).matrixTransform(svg.getScreenCTM()!);
    return { x: at.x, y: at.y };
  }, drawingPoint);
  await page.mouse.click(hiddenAt.x, hiddenAt.y);
  await nextFrames(page);
  // Preserve the drawing coordinate across the automatic frame change when the circle
  // disappears. This location stays outside the face; visible endpoints remain pickable.
  await expect(pointDefs(page)).toHaveCount(3);

  await inspectCircle(page);
  await inspector.getByRole('button', { name: 'Показать окружность', exact: true }).click();
  await expect(circle).toHaveCount(1);
  await inspector.getByRole('button', { name: 'Удалить окружность', exact: true }).click();
  const confirmation = page.getByRole('dialog');
  await expect(confirmation).toBeVisible();
  await expect(confirmation).toContainText(/точк/);
  await expect(confirmation).toContainText(/отрез/);
  await confirmation.getByRole('button', { name: /Удалить/, exact: false }).click();
  await openObjectCatalog(page);
  await expect(page.getByTestId('circle-row')).toHaveCount(0);
  await expect(pointDefs(page)).toHaveCount(1);
  await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(0);
  await page.getByRole('group', { name: 'История изменений' }).getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(page.getByTestId('circle-row')).toHaveCount(1);
  await expect(pointDefs(page)).toHaveCount(3);
  await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(1);
});


for (const camera of ['default', 'top', 'oblique'] as const) test(`dragging a circle point in 3D keeps exact membership and each gesture is undoable (${camera})`, async ({ page }) => {
  test.setTimeout(Math.max(test.info().timeout, 60_000));
  await buildCircle(page, 'face-circumcircle');
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  const at = await contourAt(page.getByTestId('projection-circle'), 0);
  await page.mouse.click(at.x, at.y);
  await expect(pointDefs(page)).toHaveCount(2);
  const name = (await page.getByTestId('point-row').last().locator('strong').textContent())!;
  await page.getByRole('group', { name: 'Какой чертёж показывать' }).getByRole('button', { name: 'Фигура', exact: true }).click();
  await page.locator('.toolrail').getByRole('button', { name: /^Выбрать —/ }).click();
  if (camera === 'top') await chooseCameraView(page, 'сверху');
  if (camera === 'oblique') await dragScene(page, [.5, .3], [.63, .37]);
  await page.getByTestId('point-row').last().click();
  const coordinates = page.getByTestId('measure-row');
  const original = await coordinates.allTextContents();
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  await sceneSwitch(page, 'К характерным точкам').click();
  let changedDirections = 0;
  // Sweep actual directions and camera views. Returning to the same exact position
  // can retain a different collision-avoiding label placement after the drag.
  // A radial screen drag may leave the point unchanged, so require several real moves.
  for (const [dx, dy] of [[.12, 0], [0, .12], [-.12, 0], [0, -.12], [.09, .09], [-.09, .09], [-.09, -.09], [.09, -.09]]) {
    const start = await findPointSpot(page, name, { preferInterior: true });
    await dragScene(page, start, [start[0] + dx, start[1] + dy]);
    await expect(page.locator('.definition-card').first()).toContainText('окружности');
    await expect(page.locator('.object-inspector').getByRole('button', { name: /^Провести радиус/ })).toBeEnabled();
    if (JSON.stringify(await coordinates.allTextContents()) === JSON.stringify(original)) continue;
    changedDirections++;
    await page.getByRole('group', { name: 'История изменений' }).getByRole('button', { name: 'Отменить', exact: true }).click();
    await expect.poll(() => coordinates.allTextContents()).toEqual(original);
  }
  expect(changedDirections).toBeGreaterThanOrEqual(4);
});

for (const [second, expectedPoints] of [['C', 3], ['B', 2]] as const) {
  test(`a circle and line A${second} build exact intersection points in one undo step`, async ({ page }) => {
    await buildCircle(page, 'face-incircle');
    const inspector = await inspectCircle(page);
    await inspector.getByRole('button', { name: 'Пересечение с прямой', exact: true }).click();
    await page.getByLabel('Первая точка прямой для окружности').selectOption({ label: 'A' });
    await page.getByLabel('Вторая точка прямой для окружности').selectOption({ label: second });
    await page.getByRole('button', { name: 'Построить точки пересечения', exact: true }).click();
    await openObjectCatalog(page);
    await expect(pointDefs(page)).toHaveCount(expectedPoints);
    await expect(pointDefs(page).last()).toContainText(/пересечени/);
    await page.getByRole('group', { name: 'История изменений' }).getByRole('button', { name: 'Отменить', exact: true }).click();
    await expect(pointDefs(page)).toHaveCount(1);
    await page.getByRole('button', { name: 'Вернуть', exact: true }).click();
    await waitForStoredWork(page);
    await page.reload(); await waitForScene(page); await openObjectCatalog(page);
    await expect(pointDefs(page)).toHaveCount(expectedPoints);
    await expect(page.locator('.coords__error')).toHaveCount(0);
  });
}

for (const first of ['face-incircle', 'face-circumcircle'] as const) {
  test(`both square face circles share a durable centre when ${first} is built first`, async ({ page }) => {
    await buildCircle(page, first);
    const originalName = await page.getByTestId('point-row').first().locator('strong').textContent();
    await buildCircle(page, first === 'face-incircle' ? 'face-circumcircle' : 'face-incircle');
    await expect(page.getByTestId('circle-row')).toHaveCount(2);
    await expect(pointDefs(page)).toHaveCount(1);
    await expect(page.getByTestId('point-row').first().locator('strong')).toHaveText(originalName!);
    for (const label of ['вписанная', 'описанная']) {
      await openObjectCatalog(page);
      await page.getByTestId('circle-row').filter({ has: page.getByTestId('circle-def').filter({ hasText: new RegExp(`^${label}`) }) }).click();
      await page.getByRole('button', { name: label === 'вписанная' ? 'Провести радиусы к точкам касания' : 'Провести радиусы к вершинам', exact: true }).click();
    }
    await openObjectCatalog(page);
    await expect(pointDefs(page)).toHaveCount(5);
    await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(8);
    await waitForStoredWork(page); await page.reload(); await waitForScene(page); await openObjectCatalog(page);
    await expect(page.getByTestId('circle-row')).toHaveCount(2);
    await expect(pointDefs(page)).toHaveCount(5);
    await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(8);
    await expect(page.locator('.coords__error')).toHaveCount(0);
  });
}

for (const first of ['contacts', 'intersection'] as const) {
  test(`tangent intersection and contact constructions reuse the same point with ${first} first`, async ({ page }) => {
    await buildCircle(page, 'face-incircle');
    const inspector = await inspectCircle(page);
    if (first === 'contacts') await inspector.getByRole('button', { name: 'Построить точки касания', exact: true }).click();
    await inspector.getByRole('button', { name: 'Пересечение с прямой', exact: true }).click();
    await page.getByLabel('Первая точка прямой для окружности').selectOption({ label: 'A' });
    await page.getByLabel('Вторая точка прямой для окружности').selectOption({ label: 'B' });
    const construct = page.getByRole('button', { name: 'Построить точки пересечения', exact: true });
    if (first === 'intersection') {
      await construct.click();
      await inspector.getByRole('button', { name: 'Построить точки касания', exact: true }).click();
    }
    await expect(construct).toBeDisabled();
    await expect(inspector).toContainText('Все точки пересечения уже отмечены.');
    await inspector.getByRole('button', { name: 'Провести радиусы к точкам касания', exact: true }).click();
    await openObjectCatalog(page);
    await expect(pointDefs(page)).toHaveCount(5);
    await expect(page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row')).toHaveCount(4);
    await waitForStoredWork(page); await page.reload(); await waitForScene(page); await openObjectCatalog(page);
    await expect(pointDefs(page)).toHaveCount(5);
    await expect(page.locator('.coords__error')).toHaveCount(0);
  });
}

test('a circle point offers an antipode and their diameter reuses both endpoints as intersections', async ({ page }) => {
  await buildCircle(page, 'face-circumcircle');
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  const at = await contourAt(page.getByTestId('projection-circle'), 0);
  await page.mouse.click(at.x, at.y);
  await expect(pointDefs(page)).toHaveCount(2);
  await page.getByTestId('point-row').last().click();
  for (const name of [/^Провести радиус/, /^Построить диаметрально противоположную точку/]) {
    const control = page.getByRole('button', { name });
    const bounds = await control.boundingBox();
    expect(bounds?.height).toBeGreaterThanOrEqual(40);
    expect(await control.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  }
  await page.getByRole('button', { name: /^Построить диаметрально противоположную точку/ }).click();
  await openObjectCatalog(page);
  await expect(pointDefs(page)).toHaveCount(3);
  const names = await page.getByTestId('point-row').locator('strong').allTextContents();
  const inspector = await inspectCircle(page);
  await inspector.getByRole('button', { name: 'Пересечение с прямой', exact: true }).click();
  await page.getByLabel('Первая точка прямой для окружности').selectOption({ label: names[1] });
  await page.getByLabel('Вторая точка прямой для окружности').selectOption({ label: names[2] });
  await expect(page.getByRole('button', { name: 'Построить точки пересечения', exact: true })).toBeDisabled();
  await expect(inspector).toContainText('Все точки пересечения уже отмечены.');
});
