import {
  chooseDrawingTool,
  canvas,
  findPointSpot,
  libraryButton,
  libraryDialog,
  nextFrames,
  openFigureEditor,
  touchDrag,
  touchFinger,
  vertexInputs,
  waitForSavedDraft,
  waitForScene,
} from './helpers';
import { type Page, type TestInfo } from '@playwright/test';
import { expect, test } from './fixtures';

test.use({ hasTouch: true });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

function notesRail(page: Page) {
  return page.getByRole('navigation', { name: 'Инструменты пометок', exact: true });
}

function noteUndo(page: Page) {
  return notesRail(page).getByRole('button', { name: 'Отменить', exact: true });
}

async function press(page: Page, info: TestInfo, name: string): Promise<void> {
  const button = page.getByRole('button', { name, exact: true });
  if (info.project.name === 'board') await button.tap();
  else await button.click();
}

async function tapAt(
  page: Page,
  info: TestInfo,
  box: { x: number; y: number; width: number; height: number },
  x: number,
  y: number,
): Promise<void> {
  if (info.project.name === 'board') await page.touchscreen.tap(box.x + x, box.y + y);
  else await page.mouse.click(box.x + x, box.y + y);
}

async function openNotes(page: Page, info: TestInfo): Promise<void> {
  await press(page, info, 'Рисовать поверх');
  await expect(page.locator('.scene-ink--editing')).toBeVisible();
  await expect(notesRail(page)).toBeVisible();
  await nextFrames(page);
}

async function closeNotes(page: Page, info: TestInfo): Promise<void> {
  await press(page, info, 'К фигуре');
  await expect(page.locator('.scene-ink--editing')).toHaveCount(0);
  await expect(page.locator('.scene-ink--passive')).toBeVisible();
}

async function stageBox(page: Page) {
  const box = await page.locator('.scene-ink__stage').boundingBox();
  if (!box) throw new Error('Live notes stage is missing');
  return box;
}

async function stroke(page: Page, info: TestInfo, y = 0.48, dx = 0.38, dy = 0): Promise<void> {
  const box = await stageBox(page);
  const from = { x: box.x + box.width * 0.3, y: box.y + box.height * y };
  if (info.project.name === 'board') await touchDrag(page, from, box.width * dx, box.height * dy, 12);
  else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + box.width * dx, from.y + box.height * dy, { steps: 12 });
    await page.mouse.up();
  }
  await nextFrames(page);
}

async function chooseCamera(page: Page, info: TestInfo, value: 'iso' | 'top' | 'front' | 'side'): Promise<void> {
  const label = value === 'iso' ? 'изометрия' : value === 'top' ? 'сверху' : value === 'front' ? 'спереди' : 'сбоку';
  // The camera views are in the «Вид» list of the drawing's header.
  await press(page, info, 'Вид');
  await press(page, info, label);
  await page.keyboard.press('Escape');
  await nextFrames(page, 4);
}

async function sceneLabelPosition(page: Page): Promise<{ x: number; y: number }> {
  const label = page.locator('.viewport .scene-label__name').first();
  await expect(label).toBeVisible();
  const box = await label.boundingBox();
  if (!box) throw new Error('Scene label has no bounds');
  return { x: box.x, y: box.y };
}

for (const lang of ['ru', 'en'] as const) {
  test(`pencil and marker grow visibly before pointer release in ${lang}`, async ({ page }, info) => {
    await page.goto(`/?lang=${lang}`);
    await waitForScene(page);
    await press(page, info, lang === 'en' ? 'Draw over' : 'Рисовать поверх');
    await expect(page.locator('.scene-ink--editing')).toBeVisible();
    const rail = page.locator('.scene-notes-rail');
    const undo = rail.getByRole('button', { name: lang === 'en' ? 'Undo' : 'Отменить', exact: true });
    const finger = info.project.name === 'board' ? await touchFinger(page) : null;
    for (const tool of ['pencil', 'marker'] as const) {
      await press(page, info, tool === 'pencil' ? (lang === 'en' ? 'Pencil' : 'Карандаш') : lang === 'en' ? 'Highlighter' : 'Маркер');
      const box = await stageBox(page);
      const from = { x: box.x + box.width * 0.3, y: box.y + box.height * 0.4 };
      const middle = { x: box.x + box.width * 0.5, y: from.y + 15 };
      const end = { x: box.x + box.width * 0.65, y: from.y + 35 };
      if (finger) {
        await finger.down(from);
        await finger.moveTo(middle);
      } else {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(middle.x, middle.y, { steps: 8 });
      }
      const path = page.locator(`[data-ink-kind="${tool}"] path`);
      await expect(path).toBeVisible();
      const before = await path.getAttribute('d');
      await expect(undo).toBeDisabled();
      if (finger) await finger.moveTo(end);
      else await page.mouse.move(end.x, end.y, { steps: 8 });
      await expect.poll(() => path.getAttribute('d')).not.toBe(before);
      await expect.poll(async () => (await path.boundingBox())?.width ?? 0).toBeGreaterThan(box.width * 0.3);
      if (finger) await finger.up();
      else await page.mouse.up();
      await expect(page.locator(`[data-ink-kind="${tool}"]`)).toHaveCount(1);
      await expect(undo).toBeEnabled();
      if (finger) await undo.tap();
      else await undo.click();
      await expect(page.locator('[data-ink-kind]')).toHaveCount(0);
    }
  });
}

test('live notes stay screen-fixed while camera and geometry change', async ({ page }, info) => {
  await openNotes(page, info);
  await stroke(page, info);
  const path = page.locator('[data-ink-kind="pencil"] path');
  const d = await path.getAttribute('d');
  const noteBefore = await path.boundingBox();
  if (!noteBefore) throw new Error('Pencil note has no screen bounds');
  await closeNotes(page, info);

  const beforeCamera = await sceneLabelPosition(page);
  let afterTop: { x: number; y: number } | null = null;
  for (const preset of ['iso', 'top', 'front', 'side'] as const) {
    await chooseCamera(page, info, preset);
    const noteAtPreset = await path.boundingBox();
    if (!noteAtPreset) throw new Error(`Note disappeared in ${preset} view`);
    expect(noteAtPreset.x).toBeCloseTo(noteBefore.x, 0);
    expect(noteAtPreset.y).toBeCloseTo(noteBefore.y, 0);
    expect(noteAtPreset.width).toBeCloseTo(noteBefore.width, 0);
    expect(noteAtPreset.height).toBeCloseTo(noteBefore.height, 0);
    if (preset === 'top') afterTop = await sceneLabelPosition(page);
  }
  if (!afterTop) throw new Error('Top camera view was not visited');
  expect(Math.hypot(afterTop.x - beforeCamera.x, afterTop.y - beforeCamera.y)).toBeGreaterThan(2);

  const view = await canvas(page).boundingBox();
  if (!view) throw new Error('Scene canvas is missing');
  await page.mouse.move(view.x + view.width / 2, view.y + view.height / 2);
  await page.mouse.wheel(0, -600);
  await nextFrames(page, 5);
  const afterZoom = await sceneLabelPosition(page);
  expect(Math.hypot(afterZoom.x - afterTop.x, afterZoom.y - afterTop.y)).toBeGreaterThan(1);
  const orbitFrom = { x: view.x + view.width * 0.5, y: view.y + view.height * 0.5 };
  if (info.project.name === 'board') await touchDrag(page, orbitFrom, 110, 24, 12);
  else {
    await page.mouse.move(orbitFrom.x, orbitFrom.y);
    await page.mouse.down();
    await page.mouse.move(orbitFrom.x + 110, orbitFrom.y + 24, { steps: 12 });
    await page.mouse.up();
  }
  await nextFrames(page, 5);
  const afterOrbit = await sceneLabelPosition(page);
  expect(Math.hypot(afterOrbit.x - afterZoom.x, afterOrbit.y - afterZoom.y)).toBeGreaterThan(1);
  const noteAfter = await path.boundingBox();
  if (!noteAfter) throw new Error('Passive pencil note has no screen bounds');
  expect(noteAfter.x).toBeCloseTo(noteBefore.x, 0);
  expect(noteAfter.y).toBeCloseTo(noteBefore.y, 0);
  expect(noteAfter.width).toBeCloseTo(noteBefore.width, 0);
  expect(noteAfter.height).toBeCloseTo(noteBefore.height, 0);
  await expect(path).toHaveAttribute('d', d!);
  await expect(page.locator('.scene-ink--passive')).toBeVisible();
});

test('notes remain visible through geometry edits and the passive overlay is click-through', async ({ page }, info) => {
  await openNotes(page, info);
  await stroke(page, info);
  const path = page.locator('[data-ink-kind="pencil"] path');
  const d = await path.getAttribute('d');
  await closeNotes(page, info);

  await openFigureEditor(page);
  await chooseDrawingTool(page, 'Двигать точки');
  const before = await vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value));
  const spot = await findPointSpot(page, 'A');
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('Scene canvas is missing');
  const from = { x: box.x + box.width * spot[0], y: box.y + box.height * spot[1] };
  if (info.project.name === 'board') await touchDrag(page, from, 35, -28, 10);
  else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 35, from.y - 28, { steps: 10 });
    await page.mouse.up();
  }
  await nextFrames(page, 3);
  const after = await vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value));
  expect(after).not.toEqual(before);
  await expect(page.locator('.scene-ink--passive')).toBeVisible();
  await expect(path).toHaveAttribute('d', d!);
});

test('touch and mouse return, hide, and show notes without a trailing reopen', async ({ page }, info) => {
  await openNotes(page, info);
  await stroke(page, info);
  await closeNotes(page, info);
  await expect(page.getByRole('button', { name: 'Скрыть пометки', exact: true })).toBeVisible();
  await press(page, info, 'Скрыть пометки');
  await expect(page.locator('.scene-ink')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Показать пометки', exact: true })).toBeVisible();
  await press(page, info, 'Показать пометки');
  await expect(page.locator('[data-ink-kind="pencil"]')).toHaveCount(1);
  await expect(page.locator('.scene-ink--passive')).toBeVisible();
  await expect(page.locator('.scene-ink--passive .scene-ink__stage')).toHaveCSS('pointer-events', 'none');
  expect(await page.locator('.scene-ink--passive button').evaluateAll((nodes) => nodes.map((node) => node.tabIndex))).toEqual([]);

  await openNotes(page, info);
  await expect(noteUndo(page)).toBeEnabled();
});

test('notes history is separate, clear is one reversible action, and eraser sweep is one undo', async ({ page }, info) => {
  await openFigureEditor(page);
  await chooseDrawingTool(page, 'Двигать точки');
  const documentBefore = await vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value));
  const documentSpot = await findPointSpot(page, 'A');
  const documentCanvas = await canvas(page).boundingBox();
  if (!documentCanvas) throw new Error('Scene canvas is missing');
  const documentFrom = {
    x: documentCanvas.x + documentCanvas.width * documentSpot[0],
    y: documentCanvas.y + documentCanvas.height * documentSpot[1],
  };
  if (info.project.name === 'board') await touchDrag(page, documentFrom, 28, -22, 10);
  else {
    await page.mouse.move(documentFrom.x, documentFrom.y);
    await page.mouse.down();
    await page.mouse.move(documentFrom.x + 28, documentFrom.y - 22, { steps: 10 });
    await page.mouse.up();
  }
  await nextFrames(page, 3);
  const documentAfter = await vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value));
  expect(documentAfter).not.toEqual(documentBefore);

  await openNotes(page, info);
  await stroke(page, info, 0.4);
  await press(page, info, 'Маркер');
  await stroke(page, info, 0.6);
  await expect(page.locator('[data-ink-kind="marker"]')).toHaveAttribute('opacity', '0.34');
  await page.keyboard.press('Control+z');
  await expect(page.locator('[data-ink-kind="marker"]')).toHaveCount(0);
  await expect(page.locator('[data-ink-kind="pencil"]')).toHaveCount(1);
  await page.keyboard.press('Control+Shift+z');
  await expect(page.locator('[data-ink-kind="marker"]')).toHaveCount(1);

  await press(page, info, 'Удалить');
  const box = await stageBox(page);
  const from = { x: box.x + box.width * 0.5, y: box.y + box.height * 0.25 };
  if (info.project.name === 'board') await touchDrag(page, from, 0, box.height * 0.55, 1);
  else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, from.y + box.height * 0.55, { steps: 2 });
    await page.mouse.up();
  }
  await expect(page.locator('[data-ink-kind]')).toHaveCount(0);
  await noteUndo(page).click();
  await expect(page.locator('[data-ink-kind]')).toHaveCount(2);

  // Notes undo never touches the ordinary document history.
  expect(await vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value))).toEqual(documentAfter);
  await notesRail(page).getByRole('button', { name: 'Очистить', exact: true }).click();
  await expect(page.locator('[data-ink-kind]')).toHaveCount(0);
  await noteUndo(page).click();
  await expect(page.locator('[data-ink-kind="pencil"]')).toHaveCount(1);
  await expect(page.locator('[data-ink-kind="marker"]')).toHaveCount(1);
  await closeNotes(page, info);
  await page.locator('.topbar__history').getByRole('button', { name: 'Отменить', exact: true }).click();
  expect(await vertexInputs(page).evaluateAll((nodes) => nodes.map((node) => (node as HTMLInputElement).value))).toEqual(documentBefore);
  await expect(page.locator('[data-ink-kind]')).toHaveCount(2);
});

test('text notes can be created, edited, dragged, erased, and cancelled at the edges', async ({ page }, info) => {
  await openNotes(page, info);
  const stage = page.locator('.scene-ink__stage');
  const box = await stageBox(page);
  for (const [x, y] of [
    [52, 52],
    [box.width - 52, 52],
    [52, box.height - 52],
    [box.width - 52, box.height - 52],
  ]) {
    await press(page, info, 'Текст');
    // The permanent camera/action strip owns the very edge of the viewport. Start in
    // the clear center, then drag toward each margin to test clamping at all four sides.
    await tapAt(page, info, box, box.width / 2, box.height / 2);
    const input = page.getByLabel('Текст пометки', { exact: true });
    await expect(input).toBeVisible();
    await input.fill('AB = CD');
    await press(page, info, 'Готово');
    const note = page.locator('.scene-ink__text').last();
    await expect(note).toHaveText('AB = CD');
    const bounds = await note.boundingBox();
    if (!bounds) throw new Error('Text note is missing');
    const surface = await stage.boundingBox();
    if (!surface) throw new Error('Notes stage is missing');
    expect(bounds.x).toBeGreaterThanOrEqual(surface.x - 1);
    expect(bounds.y).toBeGreaterThanOrEqual(surface.y - 1);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(surface.x + surface.width + 1);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(surface.y + surface.height + 1);
    await note.click();
    await page.getByLabel('Текст пометки', { exact: true }).fill('AB = 2CD');
    await press(page, info, 'Готово');
    await expect(note).toHaveText('AB = 2CD');
    const moved = await note.boundingBox();
    if (!moved) throw new Error('Edited text note is missing');
    const dx = x < box.width / 2 ? -70 : 70;
    const dy = y < box.height / 2 ? -45 : 45;
    if (info.project.name === 'board') await touchDrag(page, { x: moved.x + 18, y: moved.y + 18 }, dx, dy, 10);
    else {
      await page.mouse.move(moved.x + 18, moved.y + 18);
      await page.mouse.down();
      await page.mouse.move(moved.x + 18 + dx, moved.y + 18 + dy, { steps: 10 });
      await page.mouse.up();
    }
    if (x < box.width / 2) {
      await expect.poll(async () => (await note.boundingBox())?.x ?? 0).toBeLessThan(moved.x - 10);
    } else {
      await expect.poll(async () => (await note.boundingBox())?.x ?? 0).toBeGreaterThan(moved.x + 30);
    }
    await press(page, info, 'Удалить');
    const erased = await note.boundingBox();
    if (!erased) throw new Error('Text note vanished before erase');
    await tapAt(page, info, surface, erased.x - surface.x + erased.width / 2, erased.y - surface.y + erased.height / 2);
    await expect(note).toHaveCount(0);
    await noteUndo(page).click();
    await expect(page.locator('.scene-ink__text')).toHaveText('AB = 2CD');
    await notesRail(page).getByRole('button', { name: 'Очистить', exact: true }).click();
  }

  await press(page, info, 'Текст');
  await tapAt(page, info, box, 180, 220);
  await page.getByLabel('Текст пометки', { exact: true }).fill('cancelled');
  await page.keyboard.press('Escape');
  await expect(page.locator('.scene-ink__editor')).toHaveCount(0);
  await expect(page.locator('.scene-ink__text')).toHaveCount(0);
});

test('interrupted and secondary-pointer gestures do not create notes', async ({ page }, info) => {
  await openNotes(page, info);
  const stage = page.locator('.scene-ink__stage');
  const box = await stageBox(page);
  const sample = { pointerId: 51, pointerType: 'touch', isPrimary: true, button: 0, clientX: box.x + 180, clientY: box.y + 240 };
  await stage.dispatchEvent('pointerdown', sample);
  await stage.dispatchEvent('pointermove', { ...sample, clientX: sample.clientX + 150 });
  await stage.dispatchEvent('pointerdown', { ...sample, pointerId: 52, isPrimary: false });
  await stage.dispatchEvent('pointerup', { ...sample, pointerId: 52, isPrimary: false });
  await stage.dispatchEvent('pointercancel', sample);
  await expect(page.locator('[data-ink-kind]')).toHaveCount(0);
  await expect(noteUndo(page)).toBeDisabled();
  await stroke(page, info);
  await expect(page.locator('[data-ink-kind="pencil"]')).toHaveCount(1);
});

test('notes keep one coordinate frame over a sweep of viewport aspect ratios', async ({ page }, info) => {
  await openNotes(page, info);
  await stroke(page, info);
  const path = page.locator('[data-ink-kind="pencil"] path');
  const before = await path.getAttribute('d');
  for (const [width, height] of [
    [1024, 768],
    [1366, 1080],
    [1920, 720],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    await nextFrames(page, 4);
    await expect(path).toHaveAttribute('d', before!);
    const viewport = await page.locator('.viewport').boundingBox();
    const note = await path.boundingBox();
    if (!viewport || !note) throw new Error('Resized notes are missing');
    expect(note.x).toBeGreaterThanOrEqual(viewport.x - 2);
    expect(note.y).toBeGreaterThanOrEqual(viewport.y - 2);
    expect(note.x + note.width).toBeLessThanOrEqual(viewport.x + viewport.width + 2);
    expect(note.y + note.height).toBeLessThanOrEqual(viewport.y + viewport.height + 2);
    await expect(notesRail(page).getByRole('button', { name: 'Карандаш', exact: true })).toBeInViewport();
  }
});

test('notes survive representation, save-as, and return to the same saved document clears them', async ({ page }, info) => {
  await openNotes(page, info);
  await stroke(page, info);
  await closeNotes(page, info);
  const note = page.locator('[data-ink-kind="pencil"]');
  await expect(note).toHaveCount(1);

  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.locator('.net-panel')).toBeVisible();
  await page.getByRole('button', { name: 'Фигура', exact: true }).click();
  await expect(note).toHaveCount(1);

  await page.getByLabel('Название задачи').fill('Пометки для сохранения');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  const save = page.getByRole('dialog', { name: 'Сохранить задачу' });
  await save.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Задача сохранена');
  await waitForSavedDraft(page, 'Пометки для сохранения');

  await libraryButton(page).click();
  await page.getByRole('button', { name: 'Сохранить копию' }).first().click();
  const copy = page.getByRole('dialog', { name: 'Сохранить копию' });
  await copy.getByLabel('Название задачи').fill('Пометки для сохранения — копия');
  await copy.getByRole('button', { name: 'Сохранить копию' }).click();
  // The dialog's name field and the title in the top bar carry the same label: reach the title once the dialog is gone.
  await expect(copy).toBeHidden();
  await expect(page.getByLabel('Название задачи')).toHaveValue('Пометки для сохранения — копия');
  await expect(note).toHaveCount(1);

  // The current saved row only closes Library. Leave for the original before
  // returning to the copy, so both openings perform real document replacement.
  for (const title of ['Пометки для сохранения', 'Пометки для сохранения — копия']) {
    await libraryButton(page).click();
    const library = libraryDialog(page);
    await library
      .locator('.scene-card')
      .filter({ has: page.getByText(title, { exact: true }) })
      .getByRole('button', { name: 'Открыть', exact: true })
      .click();
    const replace = page.getByRole('dialog', { name: 'Открыть другую задачу?' });
    await expect(replace).toBeVisible();
    await replace.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
    await waitForScene(page);
    await expect(page.getByLabel('Название задачи')).toHaveValue(title);
    await expect(page.locator('.scene-ink')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Рисовать поверх', exact: true })).toBeVisible();
  }
});

test('turning off a paired figure suspends note editing and restores passive notes on return', async ({ page }, info) => {
  await page.getByRole('button', { name: 'Набросок', exact: true }).click();
  const pair = page.locator('label.switch').filter({ hasText: 'фигура рядом' });
  await expect(pair).toBeVisible();
  const toggle = pair.locator('input[type="checkbox"]');
  if (!(await toggle.isChecked())) await pair.click();
  await expect(page.locator('.scene-panel')).toBeVisible();
  await openNotes(page, info);
  await stroke(page, info);
  await expect(page.locator('.scene-ink--editing')).toBeVisible();
  await pair.click();
  await expect(toggle).not.toBeChecked();
  await expect(page.locator('.scene-ink--editing')).toHaveCount(0);
  await page.getByRole('button', { name: 'Фигура', exact: true }).click();
  await expect(page.locator('[data-ink-kind="pencil"]')).toHaveCount(1);
});

test('ordinary controls take ownership, while Escape cancels only the unfinished note gesture', async ({ page }, info) => {
  await openNotes(page, info);
  const stage = page.locator('.scene-ink__stage');
  const box = await stageBox(page);
  const sample = { pointerId: 71, pointerType: 'mouse', isPrimary: true, button: 0, clientX: box.x + 180, clientY: box.y + 240 };
  await stage.dispatchEvent('pointerdown', sample);
  await stage.dispatchEvent('pointermove', { ...sample, clientX: sample.clientX + 100 });
  await page.keyboard.press('Escape');
  await expect(page.locator('.scene-ink--editing')).toBeVisible();
  await expect(page.locator('[data-ink-kind]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('.scene-ink--editing')).toHaveCount(0);
  await expect(page.locator('.scene-ink--passive')).toBeVisible();

  await openNotes(page, info);
  await press(page, info, 'Текст');
  const editorBox = await stageBox(page);
  await tapAt(page, info, editorBox, editorBox.width / 2, editorBox.height / 2);
  const editorInput = page.getByLabel('Текст пометки', { exact: true });
  await expect(editorInput).toBeVisible();
  await editorInput.fill('');
  await press(page, info, 'Библиотека');
  await expect(libraryDialog(page)).toHaveCount(0);
  await expect(page.locator('.scene-ink__editor [role="alert"]')).toContainText('Введите текст');
  await editorInput.fill('AB = CD');
  await press(page, info, 'Библиотека');
  await expect(libraryDialog(page)).toBeVisible();
  await expect(page.locator('.scene-ink--editing')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(libraryDialog(page)).toHaveCount(0);
  await expect(page.locator('.scene-ink__text')).toHaveText('AB = CD');

  await openNotes(page, info);
  await stroke(page, info);
  await press(page, info, 'Библиотека');
  await expect(libraryDialog(page)).toBeVisible();
  await expect(page.locator('.scene-ink--editing')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(libraryDialog(page)).toHaveCount(0);
  await expect(page.locator('[data-ink-kind="pencil"]')).toHaveCount(1);
});

test('reload clears notes and keyboard ownership stays with the editor or notes rail', async ({ page }, info) => {
  await openNotes(page, info);
  await press(page, info, 'Текст');
  const box = await stageBox(page);
  await tapAt(page, info, box, 180, 220);
  await page.getByLabel('Текст пометки', { exact: true }).fill('AB = CD');
  await page.keyboard.press('Control+s');
  const saveDialog = page.getByRole('dialog', { name: 'Сохранить задачу' });
  await expect(saveDialog).toBeVisible();
  await saveDialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(page.locator('.scene-ink__text')).toHaveText('AB = CD');
  await openNotes(page, info);
  await page.keyboard.press('Control+z');
  await expect(page.locator('.scene-ink__text')).toHaveCount(0);
  await page.keyboard.press('Control+Shift+z');
  await expect(page.locator('.scene-ink__text')).toHaveText('AB = CD');
  await closeNotes(page, info);
  await page.reload();
  await waitForScene(page);
  await expect(page.locator('.scene-ink')).toHaveCount(0);
});
