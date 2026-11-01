import { openConstructionForm } from './helpers';
import { expect, test } from './fixtures';
import {
  chooseMethod,
  inspectorAction,
  openFigureRoute,
  openObjectCatalog,
  openWalkthrough,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
} from './helpers';

test('a section area prepared from the drawing resumes its checked steps and answer after reload', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openFigureRoute(page, 'add');
  await openConstructionForm(page, 'section');
  await page.getByLabel('1-я точка секущей плоскости').selectOption('A');
  await page.getByLabel('2-я точка секущей плоскости').selectOption('B');
  await page.getByLabel('3-я точка секущей плоскости').selectOption('C');
  await page.getByRole('button', { name: 'Построить сечение', exact: true }).click();
  await openObjectCatalog(page);
  await page.getByTestId('section-row').click();
  await (await inspectorAction(page, 'Найти площадь этого сечения')).click();
  await chooseMethod(page, 'coordinate');
  const card = await openWalkthrough(page);
  await card.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
  await card.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  await expect(card.locator('.answer__value')).toBeVisible();
  await expect(card.locator('.steps .step')).toHaveCount(1);
  const answer = await card.locator('.answer__value').textContent();
  const firstStep = await card.locator('.steps .step .step__title').textContent();
  await waitForStoredWork(page);

  await page.reload();
  await waitForScene(page);
  const restored = walkthroughCard(page);
  await expect(restored).toBeVisible();
  await expect(restored.locator('.answer__value')).toHaveText(answer!);
  await expect(restored.locator('.steps .step')).toHaveCount(1);
  await expect(restored.locator('.steps .step .step__title')).toHaveText(firstStep!);
  await expect(page.getByTestId('solution-progress-notice')).toHaveCount(0);
});
