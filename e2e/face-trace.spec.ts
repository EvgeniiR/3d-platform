import { fipiFaceTrace } from '../src/app/faceTrace.testSupport';
import { expect, test } from './fixtures';
import { inspectorAction, openDocumentState, openObjectCatalog, waitForScene, waitForStoredWork } from './helpers';

test('the F2 plane and face build one bounded segment by name with one undo', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openDocumentState(page, fipiFaceTrace());
  await openObjectCatalog(page);

  const faces = page.locator('[data-catalog-group="faces"]');
  const facesToggle = faces.locator('.catalog-group__toggle');
  if ((await facesToggle.getAttribute('aria-expanded')) !== 'true') await facesToggle.click();
  await faces.getByRole('button', { name: /ADS/ }).click();
  await (await inspectorAction(page, 'Построить пересечение этой грани с плоскостью…')).click();
  const operation = page.getByRole('region', { name: 'Пересечение грани и плоскости' });
  await operation.getByRole('button', { name: 'Выбрать по имени' }).click();
  await operation.getByRole('button', { name: /α/ }).click();
  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector).toHaveAttribute('data-inspects', 'segment');
  await inspector.getByRole('button', { name: 'Показать размеры', exact: true }).click();
  const length = inspector.getByTestId('measure-row');
  await expect(length.locator('dt')).toHaveText('Длина');
  const value = length.locator('dd');
  await expect(value).toHaveText('3');
  await expect(value).toBeInViewport({ ratio: 1 });
  await expect(inspector.getByRole('button', { name: 'Скрыть размеры', exact: true })).toBeInViewport({ ratio: 1 });
  await openObjectCatalog(page);
  await expect(page.getByTestId('section-row')).toHaveCount(0);
  await expect(page.getByTestId('segment-row')).toHaveCount(1);
  await expect(page.getByTestId('point-row')).toHaveCount(5);

  await page.getByRole('group', { name: 'История изменений' }).getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(page.getByTestId('segment-row')).toHaveCount(0);
  await expect(page.getByTestId('point-row')).toHaveCount(3);

  const planes = page.locator('[data-catalog-group="planes"]');
  const planesToggle = planes.locator('.catalog-group__toggle');
  if ((await planesToggle.getAttribute('aria-expanded')) !== 'true') await planesToggle.click();
  await planes.getByTestId('plane-row').click();
  await (await inspectorAction(page, 'Построить пересечение этой плоскости с гранью…')).click();
  await operation.getByRole('button', { name: 'Выбрать по имени' }).click();
  await operation.getByRole('button', { name: /ADS/ }).click();
  await expect(inspector).toHaveAttribute('data-inspects', 'segment');
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openObjectCatalog(page);
  await expect(page.getByTestId('section-row')).toHaveCount(0);
  await expect(page.getByTestId('segment-row')).toHaveCount(1);
  await expect(page.getByTestId('point-row')).toHaveCount(5);
});
