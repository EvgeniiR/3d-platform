import type { Page } from '@playwright/test';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION } from '../src/app/document';
import { expect, test } from './fixtures';
import { inspectorAction, libraryButton, openFigureEditor, openObjectCatalog, pointDefs, waitForScene, waitForStoredWork } from './helpers';

async function chooseOperand(page: Page, name: RegExp): Promise<void> {
  const operation = page.getByRole('region', { name: 'Пересечение прямой и сферы' });
  await operation.getByRole('button', { name: 'Выбрать по имени', exact: true }).click();
  await operation.getByRole('button', { name }).click();
  await expect(operation).toHaveCount(0);
}

test('a line and a sphere construct selectable points that follow the sphere through resize and reload', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  const lesson = {
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    scene: {
      template: { id: 'sphere', params: { r: '5' } },
      bodies: [{ id: 'body-1', kind: 'sphere', center: 'O', radius: { kind: 'expr', value: '5' } }],
      extraPoints: [
        { name: 'P', role: 'aux', def: { kind: 'coords', x: '-8', y: '0', z: '0' } },
        { name: 'Q', role: 'aux', def: { kind: 'coords', x: '8', y: '0', z: '0' } },
      ],
      segments: [{ a: 'P', b: 'Q' }],
    },
    taskKind: 'segment-length',
    slots: {},
  };
  await libraryButton(page).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Открыть файл', exact: true }).click();
  await (
    await chooser
  ).setFiles({ name: 'sphere-diameter.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(lesson)) });
  const replacement = page.getByRole('dialog', { name: 'Открыть другую задачу?', exact: true });
  if (await replacement.isVisible()) await replacement.getByRole('button', { name: 'Открыть задачу', exact: true }).click();

  await openObjectCatalog(page);
  await page.getByTestId('body-row').click();
  await (await inspectorAction(page, 'Построить точки пересечения с прямой…')).click();
  await chooseOperand(page, /^PQ ·/);

  const hits = pointDefs(page).filter({ hasText: /пересечение прямой PQ со сферой/ });
  await openObjectCatalog(page);
  await expect(hits).toHaveCount(2);
  const history = page.getByRole('group', { name: 'История изменений' });
  await history.getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(hits).toHaveCount(0);
  await history.getByRole('button', { name: 'Вернуть', exact: true }).click();
  await expect(hits).toHaveCount(2);

  await page.getByTestId('segment-row').click();
  await (await inspectorAction(page, 'Построить точки пересечения со сферой…')).click();
  await chooseOperand(page, /^Шар/i);
  await openObjectCatalog(page);
  await expect(hits).toHaveCount(2);

  const firstHit = hits.filter({ hasText: 'первое пересечение' });
  const firstRow = page.getByTestId('point-row').filter({ has: firstHit });
  await firstRow.click();
  const coordinates = page.locator('.object-inspector:visible').getByTestId('measure-row').locator('dd');
  await expect(coordinates).toHaveText(/[-−]5;\s*0;\s*0/);
  await openFigureEditor(page, false);
  await page.getByLabel('Радиус', { exact: true }).fill('3');
  await expect(page.getByLabel('Радиус', { exact: true })).toHaveValue('3');
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page, true, ['O', 'P', 'Q']);
  await openObjectCatalog(page);
  await expect(hits).toHaveCount(2);
  await firstRow.click();
  await expect(coordinates).toHaveText(/[-−]3;\s*0;\s*0/);
});
