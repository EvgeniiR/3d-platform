import { expect, test } from './fixtures';
import { inspectorAction, libraryButton, openObjectCatalog, waitForScene, waitForStoredWork } from './helpers';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION } from '../src/app/document';

test('constructs a pyramid from a section and its altitude through the named face picker', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  const lesson = {
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    scene: {
      template: { id: 'prism', params: { n: '3', a: '6', h: '3' } },
      extraPoints: [
        { name: 'K', def: { kind: 'ratio', a: 'A', b: 'B', m: '1', n: '2' } },
        { name: 'L', def: { kind: 'ratio', a: 'B1', b: 'C1', m: '1', n: '2' } },
        { name: 'M', def: { kind: 'midpoint', a: 'A1', b: 'C1' } },
      ],
      sections: [{ plane: ['K', 'L', 'A', 'C'], form: 'parallel-line' }],
    },
    taskKind: 'section',
    slots: {},
  };
  await libraryButton(page).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Открыть файл', exact: true }).click();
  await (await chooser).setFiles({ name: 'pyramid-base.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(lesson)) });
  const replacement = page.getByRole('dialog', { name: 'Открыть другую задачу?', exact: true });
  if (await replacement.isVisible()) await replacement.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await openObjectCatalog(page);
  await page.getByTestId('section-row').click();
  const build = await inspectorAction(page, 'Построить пирамиду на этом сечении…');
  expect((await build.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await build.click();

  const pyramidCapture = page.getByRole('region', { name: 'Построить пирамиду', exact: true });
  await pyramidCapture.getByRole('button', { name: 'Выбрать по имени' }).click();
  await pyramidCapture.getByRole('button', { name: /^M ·/ }).click();
  const inspector = page.locator('.column--left .object-inspector:visible');
  await expect(inspector).toHaveAttribute('data-inspects', 'polyhedron');
  await expect(inspector.getByText(/^Выбранное основание:/)).toBeVisible();
  await (await inspectorAction(page, 'Построить высоту к выбранной грани…')).click();
  const baseCapture = page.getByRole('region', { name: 'Построить высоту к грани', exact: true });
  await baseCapture.getByRole('button', { name: 'Выбрать по имени' }).click();
  const quadrilateral = baseCapture.getByRole('button', { name: /^грань [A-Z]{4} многогранника/ });
  expect((await quadrilateral.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await quadrilateral.click();
  await expect(inspector).toHaveAttribute('data-inspects', 'segment');
  await expect(inspector).not.toContainText(/Длина\s*3/);
  await inspector.getByRole('button', { name: 'Показать размеры' }).click();
  await expect(inspector).toContainText('Длина');

  await openObjectCatalog(page);
  await expect(page.getByTestId('polyhedron-row')).toHaveCount(1);
  await expect(page.getByTestId('segment-row')).toHaveCount(1);
  await page.getByLabel('История изменений').getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(page.getByTestId('polyhedron-row')).toHaveCount(1);
  await expect(page.getByTestId('segment-row')).toHaveCount(0);
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openObjectCatalog(page);
  await page.getByTestId('polyhedron-row').click();
  await expect(inspector.getByText(/^Выбранное основание:/)).toBeVisible();
});

test('constructs a pyramid from an auxiliary polygon in the object catalogue', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  const lesson = {
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    scene: { template: { id: 'cube', params: { a: '4' } }, polygons: [{ refs: ['A', 'B', 'C', 'D'], name: 'PQRS' }] },
    taskKind: 'section',
    slots: {},
  };
  await libraryButton(page).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Открыть файл', exact: true }).click();
  await (await chooser).setFiles({ name: 'polygon-base.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(lesson)) });
  const replacement = page.getByRole('dialog', { name: 'Открыть другую задачу?', exact: true });
  if (await replacement.isVisible()) await replacement.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await openObjectCatalog(page);
  await page.getByTestId('polygon-row').click();
  await (await inspectorAction(page, 'Построить пирамиду на этом многоугольнике…')).click();

  const capture = page.getByRole('region', { name: 'Построить пирамиду', exact: true });
  await capture.getByRole('button', { name: 'Выбрать по имени' }).click();
  await capture.getByRole('button', { name: /^A₁ ·/ }).click();
  const inspector = page.locator('.column--left .object-inspector:visible');
  await expect(inspector).toHaveAttribute('data-inspects', 'polyhedron');
  await expect(inspector.getByText(/^Выбранное основание:.*PQRS/)).toBeVisible();
});
