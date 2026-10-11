import { expect, test } from './fixtures';
import { nextFrames, openFigureEditor, openTaskFields, waitForScene } from './helpers';
import type { Page } from '@playwright/test';

async function task(page: Page, kind: string) {
  await page.getByLabel('Что найти', { exact: true }).selectOption(kind);
  const dialog = page.getByRole('dialog', { name: 'Изменить тип задачи?' });
  if (await dialog.isVisible()) await dialog.getByRole('button', { name: 'Заменить условие и данные' }).click();
}

const token = (page: Page) => page.locator('.statement-token--taskField').getByRole('button').first();

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openFigureEditor(page);
});

test('a body field highlights all box faces on the projection and net, and clears on leaving', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('box');
  for (const kind of ['solid-surface-area', 'solid-volume', 'polyhedron-kind']) {
    await task(page, kind);
    await page.getByRole('button', { name: 'Проекция', exact: true }).click();
    await token(page).hover();
    const polygons = page.getByTestId('projection-cue-polygon');
    await expect(polygons).toHaveCount(6);
    // Each contour is one actual quadrilateral face, never an eight-vertex body contour.
    for (const polygon of await polygons.all()) {
      expect((await polygon.getAttribute('points'))?.trim().split(/\s+/)).toHaveLength(4);
      await expect(polygon).not.toHaveAttribute('fill', 'none');
    }
    await page.mouse.move(20, 20);
    await expect(polygons).toHaveCount(0);

    await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
    await token(page).hover();
    await expect(page.locator('[data-testid="net-face"][data-focused="true"]')).toHaveCount(6);
    await page.mouse.move(20, 20);
    await expect(page.locator('[data-testid="net-face"][data-focused="true"]')).toHaveCount(0);

    // Keyboard focus is the same semantic highlight as hover.
    await token(page).focus();
    await expect(page.locator('[data-testid="net-face"][data-focused="true"]')).toHaveCount(6);
    await page.getByRole('button', { name: 'Фигура', exact: true }).click();
    await nextFrames(page);
  }
});

test('a tetrahedron field highlights its four triangular faces, independently of vertex order', async ({ page }) => {
  await task(page, 'tetrahedron-volume');
  await openTaskFields(page);
  const add = page.getByLabel('Добавить точку: Вершины тетраэдра');
  for (const name of ['C₁', 'A', 'D', 'B']) await add.selectOption({ label: name });
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await token(page).hover();
  const polygons = page.getByTestId('projection-cue-polygon');
  await expect(polygons).toHaveCount(4);
  for (const polygon of await polygons.all()) {
    expect((await polygon.getAttribute('points'))?.trim().split(/\s+/)).toHaveLength(3);
  }
});

test('a round-body field focuses its surface without drawing an extra axis cue', async ({ page }) => {
  await page.getByLabel('Заготовка фигуры').selectOption('cylinder');
  await task(page, 'solid-surface-area');
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await token(page).hover();
  await expect(page.getByTestId('projection-body')).toHaveAttribute('data-focused', 'true');
  await expect(page.getByTestId('projection-cue-segment')).toHaveCount(0);
  await expect(page.getByTestId('projection-cue-polygon')).toHaveCount(0);
  await page.mouse.move(20, 20);
  await expect(page.getByTestId('projection-body')).toHaveAttribute('data-focused', 'false');
});

test('a constructed polyhedron has the same four faces through its task field and its own statement reference', async ({ page }) => {
  const id = 'polyhedron-A+B+C1+D';
  const document = {
    format: 'stereometry-document', version: 20,
    scene: { template: { id: 'cube', params: { a: '4' } }, polyhedra: [{ refs: ['C1', 'A', 'D', 'B'] }] },
    taskKind: 'solid-surface-area', slots: { body: [id] },
    statement: {
      mode: 'scene', edited: true,
      nodes: [
        { id: 't1', kind: 'text', text: 'Find the surface area of ' },
        { id: 'r1', kind: 'reference', reference: { kind: 'taskField', key: 'body' } },
        { id: 't2', kind: 'text', text: '. The same polyhedron: ' },
        { id: 'r2', kind: 'reference', reference: { kind: 'polyhedron', polyhedronId: id } },
        { id: 't3', kind: 'text', text: '.' },
      ],
    },
  };
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Открыть файл' }).click();
  await (await chooser).setFiles({ name: 'polyhedron.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(document)) });
  const replacement = page.getByRole('dialog', { name: 'Открыть другую задачу?', exact: true });
  if (await replacement.isVisible()) await replacement.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  const polygons = page.getByTestId('projection-cue-polygon');
  await token(page).hover();
  await expect(polygons).toHaveCount(4);
  const contours = await polygons.evaluateAll((elements) => elements.map((element) => element.getAttribute('points')));
  await page.mouse.move(20, 20);
  await expect(polygons).toHaveCount(0);
  await page.locator('.statement-token--polyhedron').getByRole('button').first().hover();
  await expect(polygons).toHaveCount(4);
  expect(await polygons.evaluateAll((elements) => elements.map((element) => element.getAttribute('points')))).toEqual(contours);
});
