import {
  chooseWalkthroughAction,
  inspectorAction,
  libraryButton,
  openObjectCatalog,
  openTaskFields,
  openTaskField,
  taskFieldLabel,
  openWalkthrough,
  waitForScene,
  waitForStoredWork,
} from './helpers';
import { expect, test } from './fixtures';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION } from '../src/app/document';

/** Public authoring route only: both exact halves, one undo, reload and ordinary measurement tasks. */
test('a transverse section constructs both solid parts together and exposes their volumes and ratio', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  const lesson = {
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    scene: { template: { id: 'cube', params: { a: '4' } }, sections: [{ plane: ['B', 'D', 'A1'], shift: '1/6' }] },
    taskKind: 'section',
    slots: {},
    solutionMethod: 'coordinate',
  };
  await libraryButton(page).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Открыть файл', exact: true }).click();
  await (await chooser).setFiles({ name: 'cut-parts.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(lesson)) });
  const replacement = page.getByRole('dialog', { name: 'Открыть другую задачу?', exact: true });
  if (await replacement.isVisible()) await replacement.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await openObjectCatalog(page);
  await page.getByTestId('section-row').click();
  const build = await inspectorAction(page, 'Построить два многогранника по разные стороны от плоскости');
  await expect(build).toBeEnabled();
  expect((await build.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await build.click();
  await expect(page.locator('.column--left .object-inspector')).toHaveAttribute('data-inspects', 'polyhedron');
  await openObjectCatalog(page);
  await expect(page.getByTestId('polyhedron-row')).toHaveCount(2);
  await expect(page.getByTestId('point-row')).toHaveCount(6);
  await page.getByLabel('История изменений').getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(page.getByTestId('polyhedron-row')).toHaveCount(0);
  await expect(page.getByTestId('point-row')).toHaveCount(0);
  await page.getByLabel('История изменений').getByRole('button', { name: 'Вернуть', exact: true }).click();
  await expect(page.getByTestId('polyhedron-row')).toHaveCount(2);
  await expect(page.getByTestId('point-row')).toHaveCount(6);
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openObjectCatalog(page);
  await expect(page.getByTestId('polyhedron-row')).toHaveCount(2);

  // The central section divides a cube of volume 64 into two solids of volume 32.
  for (let index = 0; index < 2; index += 1) {
    await openObjectCatalog(page);
    await page.getByTestId('polyhedron-row').nth(index).click();
    await (await inspectorAction(page, 'Найти объём этого многогранника')).click();
    const confirm = page.getByRole('button', { name: 'Заменить условие и данные', exact: true });
    if (await confirm.isVisible()) await confirm.click();
    await openWalkthrough(page);
    await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
    await expect(page.locator('.answer__value annotation')).toHaveText(/^V = 32/);
    await chooseWalkthroughAction(page, 'Вернуться к задаче', { exact: true });
  }
  await openTaskFields(page);
  await page.getByLabel('Что найти', { exact: true }).selectOption('volume-ratio');
  // The volume task holds a filled body field, so changing the kind asks before it replaces the data.
  await page
    .getByRole('dialog', { name: 'Изменить тип задачи?' })
    .getByRole('button', { name: 'Заменить условие и данные', exact: true })
    .click();
  await openTaskFields(page);
  const numerator = await openTaskField(page, 'Тело в числителе');
  const choices = numerator
    .getByRole('combobox')
    .locator('option')
    .filter({ hasText: /многогранник/i });
  const names = (await choices.allTextContents()).filter((name) => !name.includes('фигуры'));
  expect(names).toHaveLength(2);
  await numerator.getByRole('combobox').selectOption({ label: names[0] });
  const denominator = await openTaskField(page, 'Тело в знаменателе');
  await denominator.getByRole('combobox').selectOption({ label: names[1] });
  await openTaskFields(page);
  const firstDesignation = names[0].trim().split(' ').at(-1)!;
  await expect(taskFieldLabel(page, 'Тело в числителе')).toHaveText(new RegExp(` ${firstDesignation}$`));
  await openTaskFields(page);
  const secondDesignation = names[1].trim().split(' ').at(-1)!;
  await expect(taskFieldLabel(page, 'Тело в знаменателе')).toHaveText(new RegExp(` ${secondDesignation}$`));
  await expect(page.locator('.task-statement .statement-editor__surface')).toContainText(
    new RegExp(`Найдите отношение объёма [^.]+${firstDesignation} к объёму [^.]+${secondDesignation}[.]`),
  );
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  await expect(page.locator('.answer__value annotation')).toHaveText(/=1$/);
});
