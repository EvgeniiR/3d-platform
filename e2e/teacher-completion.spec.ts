import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { createInitialState, reducer, toDocumentState, type AppState } from '../src/app/store';
import { LIBRARY } from '../src/tasks/library';
import {
  canvas,
  findPointSpot,
  libraryButton,
  libraryDialog,
  nextFrames,
  openFigureEditor,
  openObjectCatalog,
  openWalkthrough,
  touchDrag,
  useCoarsePointer,
  waitForScene,
  waitForStoredWork,
} from './helpers';

const evidence = '.runs/walkthrough/2026-09-13-school-methods-ui/iteration-four';
async function capture(page: Page, name: string) {
  mkdirSync(evidence, { recursive: true });
  await page.waitForSelector('.viewport canvas', { state: 'attached' });
  await page.locator('.viewport canvas:visible, .net-svg:visible').first().waitFor({ state: 'visible' });
  await nextFrames(page);
  await page.screenshot({ path: `${evidence}/${name}.png` });
}
async function importLesson(page: Page, state: AppState) {
  await libraryButton(page).click();
  const modal = libraryDialog(page);
  const chooser = page.waitForEvent('filechooser');
  await modal.getByRole('button', { name: 'Открыть файл', exact: true }).click();
  await (
    await chooser
  ).setFiles({ name: 'lesson.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(toDocumentState(state))) });
  await expect(modal).toBeHidden();
  await page.waitForSelector('.viewport canvas', { state: 'attached' });
  await page.locator('.viewport canvas:visible, .net-svg:visible').first().waitFor({ state: 'visible' });
}

test.use({ hasTouch: true, viewport: { width: 1920, height: 1080 } });
for (const template of ['cylinder', 'cone'] as const) {
  test(`a teacher's edited ${template} axis has complete coordinate givens after reload and in the walkthrough`, async ({ page }) => {
    await page.goto('/');
    await waitForScene(page);
    await openFigureEditor(page);
    await page.getByLabel('Заготовка фигуры').selectOption(template);
    await page.getByLabel('Что найти', { exact: true }).selectOption('solid-volume');
    await openObjectCatalog(page);
    const name = template === 'cylinder' ? 'O₁' : 'S';
    await page
      .locator('.object-row')
      .filter({ has: page.getByText(name, { exact: true }) })
      .click();
    await page.getByLabel(`x точки ${name}`, { exact: true }).fill('3');
    await page.getByLabel(`z точки ${name}`, { exact: true }).fill('4');
    const card = await openWalkthrough(page, { tap: true });
    await expect(card.locator('.statement--linked-view')).toContainText(`${name}(3; 0; 4)`);
    await expect(card.locator('.statement--linked-view')).toContainText('O(0; 0; 0)');
    await expect(card.locator('.statement--linked-view')).not.toContainText('высота равна');
    await waitForStoredWork(page);
    await page.reload();
    await page.waitForSelector('.viewport canvas');
    const reopened = await openWalkthrough(page, { tap: true });
    await expect(reopened.locator('.statement--linked-view')).toContainText(`${name}(3; 0; 4)`);
    await expect(page.getByText('Условие нужно дополнить', { exact: true })).toHaveCount(0);
    await expect(page.locator('.answer__value')).toHaveCount(0);
    await expect
      .poll(async () => {
        const box = (await reopened.boundingBox())!;
        return box.x + box.width;
      })
      .toBeLessThanOrEqual(1921);
    await capture(page, `${template}-coordinate-givens`);
    await page.locator('.column-stub--left').tap();
    await expect(page.locator('.figure-overview')).not.toContainText('без вершин');
    if (template === 'cone') await capture(page, 'cone-construction-overview');
  });
}

test('an incomplete generated body condition has a direct editing route', async ({ page }) => {
  let state = reducer(createInitialState(), { type: 'set-template', id: 'cylinder' });
  state = reducer(state, { type: 'set-task-kind', kind: 'solid-volume' });
  state = {
    ...state,
    scene: {
      ...state.scene,
      points: [
        ...state.scene.points.filter((point) => point.id !== 'O1'),
        { id: 'T', name: 'T', role: 'aux', def: { kind: 'coords', x: '6', y: '0', z: '8' } },
        { id: 'O1', name: 'O1', role: 'aux', def: { kind: 'midpoint', a: 'O', b: 'T' } },
      ],
    },
  };
  await page.goto('/');
  await waitForScene(page);
  await importLesson(page, state);
  await expect(page.getByText('Условие нужно дополнить', { exact: true })).toBeVisible();
  await capture(page, 'dependent-axis-warning');
  await page.getByRole('button', { name: 'Дополнить условие', exact: true }).tap();
  const editor = page.getByLabel('Условие, связанное с фигурой', { exact: true });
  await expect(editor).toBeFocused();
  await expect(editor.locator('.statement-token')).not.toHaveCount(0);
  await expect(page.getByText('Условие нужно дополнить', { exact: true })).toBeVisible();
  await editor.press('Control+End');
  await editor.pressSequentially(' OT = 10, O1 — середина OT.');
  await expect(page.getByText('Условие нужно дополнить', { exact: true })).toHaveCount(0);
  await capture(page, 'dependent-axis-editing');
});

test('contextual segment cancellation returns to selection while the toolbar stays persistent', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await page
    .locator('.toolrail')
    .getByRole('button', { name: /^Перенести точку/ })
    .click();
  const spot = await findPointSpot(page, 'A');
  const select = page.locator('.toolrail').getByRole('button', { name: /^Выбрать —/ });
  await select.click();
  const box = (await canvas(page).boundingBox())!;
  await page.mouse.click(box.x + box.width * spot[0], box.y + box.height * spot[1], { button: 'right' });
  await page.getByRole('menuitem', { name: 'Начать отрезок отсюда', exact: true }).click();
  await page.locator('.segment-end').getByRole('button', { name: 'отменить', exact: true }).click();
  await expect(select).toHaveAttribute('aria-pressed', 'true');
  await capture(page, 'context-segment-cancelled');
  await page.getByRole('button', { name: 'Начать отрезок отсюда', exact: true }).click();
  const segmentEnd = page.locator('.segment-end');
  const x = page.getByLabel('Координата x второго конца отрезка');
  await x.fill('1/0');
  await expect(x).toHaveAttribute('aria-invalid', 'true');
  await expect(segmentEnd.getByRole('status')).toContainText('x: Деление на нуль');
  await expect(segmentEnd.getByRole('button', { name: 'провести', exact: true })).toBeDisabled();
  await page.getByLabel('Координата x второго конца отрезка').fill('1');
  await expect(segmentEnd.locator('.segment-end__errors')).toBeEmpty();
  await expect(x).not.toHaveAttribute('aria-invalid');
  await page.getByLabel('Координата y второго конца отрезка').fill('2');
  await page.getByLabel('Координата z второго конца отрезка').fill('3');
  await page.locator('.segment-end').getByRole('button', { name: 'провести', exact: true }).click();
  await expect(select).toHaveAttribute('aria-pressed', 'true');
  const draw = page.locator('.toolrail').getByRole('button', { name: /Построить отрезок/ });
  await draw.click();
  await page.getByRole('button', { name: 'Начать отрезок отсюда', exact: true }).click();
  await page.locator('.segment-end').getByRole('button', { name: 'отменить', exact: true }).click();
  await expect(draw).toHaveAttribute('aria-pressed', 'true');
  await capture(page, 'persistent-segment-cancelled');
});

for (const width of [1280, 900, 390]) {
  test(`compact lesson guidance and net controls remain readable and separate at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    if (width <= 900) await useCoarsePointer(page);
    await page.goto('/');
    await waitForScene(page);
    const task = LIBRARY.find((item) => item.id === 'cube-angle') ?? LIBRARY[0];
    let state = reducer(createInitialState(), { type: 'load-library-task', task });
    state = reducer(state, { type: 'set-presentation', key: 'centerView', value: 'net' });
    await importLesson(page, state);
    await expect(page.locator('.center-status')).toContainText('«Задача» → «Разбор решения»');
    await expect(page.locator('.center-status')).not.toContainText('правой колонке');
    const text = page.locator('.center-status__text');
    expect(await text.evaluate((node) => node.scrollHeight <= node.clientHeight + 1)).toBe(true);
    const controls = page.locator('.net-control-group');
    await expect(controls).toBeVisible();
    // The «Ещё» panel hangs over the workspace: opening it moves nothing under it.
    const resting = await controls.boundingBox();
    if (width <= 900) {
      await page.getByRole('button', { name: 'Ещё', exact: true }).tap();
      await expect(page.locator('.topbar__panel')).toBeVisible();
      expect(await controls.boundingBox()).toEqual(resting);
    }
    const buttons = await controls.locator('button, label').all();
    const boxes = [];
    for (const button of buttons) {
      if (await button.isVisible()) boxes.push((await button.boundingBox())!);
    }
    for (const box of boxes) {
      expect(box.width).toBeGreaterThanOrEqual(40);
      expect(box.height).toBeGreaterThanOrEqual(40);
    }
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i],
          b = boxes[j];
        expect(a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height).toBe(false);
      }
    const controlBox = (await controls.boundingBox())!;
    const footerBox = (await page.locator('.center-status').boundingBox())!;
    expect(controlBox.y + controlBox.height).toBeLessThanOrEqual(footerBox.y);
    await capture(page, `compact-${width}-actions-open`);
    if (width <= 900) await page.getByRole('button', { name: 'Ещё', exact: true }).tap();
    await controls.getByRole('button', { name: 'вписать', exact: true }).click();
    const lengths = controls.getByRole('checkbox', { name: 'длины', exact: true });
    const before = await lengths.isChecked();
    await controls.locator('.switch').click();
    await expect(lengths).toBeChecked({ checked: !before });
    await capture(page, `compact-${width}-actions`);
  });
}

test('a long narrow-screen geometry notice can be read by touch without moving the drawing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await useCoarsePointer(page);
  await page.goto('/');
  await waitForScene(page);
  let state = createInitialState();
  for (const axis of ['x', 'y', 'z'] as const) state = reducer(state, { type: 'set-point-coord', id: 'A', axis, value: '2' });
  await importLesson(page, state);
  const notice = page.locator('.center-status__text');
  await expect(notice).toContainText('A');
  const area = (await notice.boundingBox())!;
  const drawing = await canvas(page).boundingBox();
  expect(await notice.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);
  await capture(page, 'mobile-long-notice-start');
  await touchDrag(page, { x: area.x + area.width / 2, y: area.y + area.height - 10 }, 0, -60);
  await expect.poll(() => notice.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  expect(await canvas(page).boundingBox()).toEqual(drawing);
  await capture(page, 'mobile-long-notice-scrolled');
});
