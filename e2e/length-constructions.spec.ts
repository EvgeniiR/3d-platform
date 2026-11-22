import { expect, test } from './fixtures';
import { chooseDrawingTool, clickScene, findPointSpot, inspectorAction, openFigureRoute, waitForScene } from './helpers';

test('a ray length starts from the selected point and previews beyond the direction point', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await chooseDrawingTool(page, 'Двигать точки');
  const a = await findPointSpot(page, 'A', { preferInterior: true });
  await chooseDrawingTool(page, 'Выбор объектов');
  await clickScene(page, a);
  await (await inspectorAction(page, 'Отложить длину на луче…')).click();
  await expect(page.getByLabel('Начало луча', { exact: true })).toHaveValue('A');
  await page.getByLabel('Точка направления луча', { exact: true }).selectOption('B');
  await page.getByRole('textbox', { name: 'Длина от начала луча', exact: true }).fill('6');
  await expect(page.getByText('Луч A → B', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Отложить длину на луче', exact: true }).click();
  await expect(page.locator('.object-inspector:visible')).toContainText('на луче AB на расстоянии 6 от A');
});

test('the triangle form shows both mirror positions and constructs the one chosen on the board', async ({ page }, info) => {
  await page.goto('/');
  await waitForScene(page);
  await openFigureRoute(page, 'add');
  await page.locator('[data-add-choice="triangle-by-lengths"]').click();
  const panel = page.locator('.add-object-panel');
  await panel.getByLabel('Первая точка основания', { exact: true }).selectOption('A');
  await panel.getByLabel('Вторая точка основания', { exact: true }).selectOption('B');
  await panel.getByLabel('Плоскость треугольника', { exact: true }).selectOption('xy');
  await panel.getByRole('textbox', { name: 'Расстояние от первой точки', exact: true }).fill('3');
  await panel.getByRole('textbox', { name: 'Расстояние от второй точки', exact: true }).fill('5');
  const previewLabels = page.locator('.viewport-labels .scene-label--cue');
  await expect(previewLabels.filter({ hasText: /^1$/ })).toBeVisible();
  await expect(previewLabels.filter({ hasText: /^2$/ })).toBeVisible();
  const submit = panel.getByRole('button', { name: 'Построить треугольник', exact: true });
  await expect(submit).toBeDisabled();
  const side = panel.getByRole('button', { name: 'Сторона 2', exact: true });
  if (info.project.name === 'board') await side.tap();
  else await side.click();
  await expect(side).toHaveAttribute('aria-pressed', 'true');
  await expect(previewLabels.filter({ hasText: /^2$/ })).toHaveClass(/scene-label--cue-result/);
  await submit.click();
  await expect(previewLabels.filter({ hasText: /^[12]$/ })).toHaveCount(0);
  const notice = panel.locator('.created-object-notice');
  await expect(notice).toContainText('треугольник AB');
  await notice.getByRole('button', { name: 'Открыть свойства', exact: true }).click();
  await expect(page.locator('[data-inspects="polygon"]:visible')).toBeVisible();
});
