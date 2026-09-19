import { expect, test, type Page } from '@playwright/test';
import { nextFrames, touchDrag, useCoarsePointer, waitForScene } from './helpers';

test.use({ hasTouch: true });

async function openInk(page: Page) {
  await page.getByRole('button', { name: 'Рисовать', exact: true }).click();
  const ink = page.getByRole('dialog', { name: 'Рисование', exact: true });
  await expect(ink).toBeVisible();
  await nextFrames(page);
  return ink;
}

async function stroke(page: Page, y = 0.48) {
  const box = await page.locator('.scene-ink__stage').boundingBox();
  if (!box) throw new Error('Drawing frame is missing');
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.68, box.y + box.height * y, { steps: 24 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => { await page.goto('/'); await waitForScene(page); });

test('draws a frozen frame and keeps ink undo separate from the lesson', async ({ page }) => {
  const labels = () => page.locator('.viewport .scene-label__name').evaluateAll((nodes) => nodes.map((node) => {
    const box = node.getBoundingClientRect(); return [node.textContent, box.x, box.y];
  }));
  const before = await labels();
  const ink = await openInk(page);
  await expect(ink.getByRole('button', { name: 'Карандаш', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await stroke(page);
  await expect(ink.locator('[data-ink-kind="pencil"]')).toHaveCount(1);
  await ink.getByRole('button', { name: 'Маркер', exact: true }).click();
  await stroke(page, 0.6);
  await expect(ink.locator('[data-ink-kind="marker"]')).toHaveAttribute('opacity', '0.34');
  await page.keyboard.press('Control+z');
  await expect(ink.locator('[data-ink-kind="marker"]')).toHaveCount(0);
  await ink.getByRole('button', { name: 'Повторить', exact: true }).click();
  await ink.getByRole('button', { name: 'Очистить', exact: true }).click();
  await expect(ink.locator('[data-ink-kind]')).toHaveCount(0);
  await ink.getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(ink.locator('[data-ink-kind]')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(ink).toBeVisible();
  await page.mouse.move(800, 450);
  await page.mouse.wheel(0, 500);
  await ink.getByRole('button', { name: 'Стереть и выйти' }).click();
  await nextFrames(page, 3);
  await expect(page.getByRole('button', { name: 'Рисовать', exact: true })).toBeFocused();
  expect(await labels()).toEqual(before);
  await expect(page.getByRole('button', { name: 'Отменить', exact: true })).toBeDisabled();
  const reopened = await openInk(page);
  await expect(reopened.locator('[data-ink-kind]')).toHaveCount(0);
  await page.reload(); await waitForScene(page);
  await expect(page.locator('.scene-ink')).toHaveCount(0);
});

for (const input of ['mouse', 'touch'] as const) {
  test(`restores the previous presentation mode across drawing sessions with ${input}`, async ({ page }) => {
    if (input === 'touch') await useCoarsePointer(page);
    const press = async (name: string) => {
      const button = page.getByRole('button', { name, exact: true });
      if (input === 'touch') await button.tap();
      else await button.click();
    };
    const app = page.locator('.app');
    for (const alreadyPresenting of [false, true, false]) {
      if (alreadyPresenting) await press('Режим показа');
      for (let session = 0; session < 2; session++) {
        await press('Рисовать');
        await expect(page.getByRole('dialog', { name: 'Рисование', exact: true })).toBeVisible();
        await expect(app).toHaveClass(/app--presentation/);
        await nextFrames(page);
        await press('Стереть и выйти');
        await expect(page.locator('.scene-ink')).toHaveCount(0);
        if (alreadyPresenting) await expect(app).toHaveClass(/app--presentation/);
        else await expect(app).not.toHaveClass(/app--presentation/);
      }
      if (alreadyPresenting) await press('Завершить показ');
    }
    await page.reload();
    await waitForScene(page);
    await expect(app).not.toHaveClass(/app--presentation/);
    await expect(page.locator('.scene-ink')).toHaveCount(0);
  });
}

test('creates, edits, drags and erases text with reversible actions', async ({ page }) => {
  const ink = await openInk(page);
  await ink.getByRole('button', { name: 'Текст', exact: true }).click();
  const stage = ink.locator('.scene-ink__stage');
  await stage.click({ position: { x: 180, y: 240 } });
  await ink.getByLabel('Надпись на рисунке').fill('∠ABC = 30°');
  await ink.getByRole('button', { name: 'Готово', exact: true }).click();
  const text = ink.locator('.scene-ink__text');
  await expect(text).toHaveText('∠ABC = 30°');
  await text.click();
  await ink.getByLabel('Надпись на рисунке').fill('∠ABC = 60°');
  await ink.getByRole('button', { name: 'Готово', exact: true }).click();
  const before = await text.boundingBox();
  if (!before) throw new Error('Text is missing');
  await page.mouse.move(before.x + 20, before.y + 20); await page.mouse.down();
  await page.mouse.move(before.x + 100, before.y + 100, { steps: 12 }); await page.mouse.up();
  await expect.poll(async () => (await text.boundingBox())!.x).toBeGreaterThan(before.x + 60);
  await expect(ink.getByLabel('Надпись на рисунке')).toHaveCount(0);
  await ink.getByRole('button', { name: 'Отменить', exact: true }).click();
  expect((await text.boundingBox())!.x).toBeCloseTo(before.x, 1);
  await ink.getByRole('button', { name: 'Удалить', exact: true }).click();
  await page.mouse.click(before.x + 20, before.y + 20);
  await expect(text).toHaveCount(0);
  await ink.getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(text).toHaveText('∠ABC = 60°');
});

test('keeps the canvas, vertex labels and ink aligned across a grid of window sizes', async ({ page }) => {
  const ink = await openInk(page);
  await stroke(page);
  const alignment = () => ink.evaluate((element) => {
    const stage = element.querySelector('.scene-ink__picture')!;
    const bounds = stage.getBoundingClientRect();
    const label = element.querySelector('.scene-label__name')!.getBoundingClientRect();
    const path = element.querySelector('[data-ink-kind] path')!;
    return { x: (label.x - bounds.x) / bounds.width, y: (label.y - bounds.y) / bounds.height, path: path.getAttribute('d') };
  });
  const before = await alignment();
  for (const width of [1024, 1366, 1920]) for (const height of [768, 1080]) {
    await page.setViewportSize({ width, height }); await nextFrames(page, 3);
    const after = await alignment();
    expect(after.x).toBeCloseTo(before.x, 5); expect(after.y).toBeCloseTo(before.y, 5);
    expect(after.path).toBe(before.path);
    const exit = ink.getByRole('button', { name: 'Стереть и выйти' });
    await expect(exit).toBeInViewport();
    await expect(ink.getByRole('button', { name: 'Карандаш', exact: true })).toBeInViewport();
  }
});

test('supports touch in presentation and erases a fast sweep as one undo step', async ({ page }) => {
  await useCoarsePointer(page);
  await page.getByRole('button', { name: 'Режим показа', exact: true }).tap();
  await page.getByRole('button', { name: 'Рисовать', exact: true }).tap();
  const ink = page.getByRole('dialog', { name: 'Рисование', exact: true });
  await nextFrames(page);
  const box = await ink.locator('.scene-ink__stage').boundingBox();
  if (!box) throw new Error('Drawing frame is missing');
  for (const y of [0.4, 0.55]) await touchDrag(page, { x: box.x + box.width * 0.3, y: box.y + box.height * y }, box.width * 0.4, 0);
  await expect(ink.locator('[data-ink-kind]')).toHaveCount(2);
  await ink.getByRole('button', { name: 'Удалить', exact: true }).tap();
  await touchDrag(page, { x: box.x + box.width * 0.5, y: box.y + box.height * 0.3 }, 0, box.height * 0.35, 1);
  await expect(ink.locator('[data-ink-kind]')).toHaveCount(0);
  await ink.getByRole('button', { name: 'Отменить', exact: true }).tap();
  await expect(ink.locator('[data-ink-kind]')).toHaveCount(2);
  await ink.getByRole('button', { name: 'Стереть и выйти' }).tap();
  await nextFrames(page, 3);
  await expect(ink).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Завершить показ', exact: true })).toBeVisible();
});

test('cancels interrupted gestures and ignores a second pointer', async ({ page }) => {
  const ink = await openInk(page);
  const stage = ink.locator('.scene-ink__stage');
  const box = await stage.boundingBox();
  if (!box) throw new Error('Drawing frame is missing');
  const sample = { pointerId: 51, pointerType: 'touch', isPrimary: true, button: 0, clientX: box.x + 180, clientY: box.y + 240 };
  await stage.dispatchEvent('pointerdown', sample);
  await stage.dispatchEvent('pointermove', { ...sample, clientX: sample.clientX + 150 });
  await stage.dispatchEvent('pointerdown', { ...sample, pointerId: 52, isPrimary: false });
  await stage.dispatchEvent('pointerup', { ...sample, pointerId: 52, isPrimary: false });
  await stage.dispatchEvent('pointercancel', sample);
  await expect(ink.locator('[data-ink-kind]')).toHaveCount(0);
  await expect(ink.getByRole('button', { name: 'Отменить', exact: true })).toBeDisabled();
  await stroke(page);
  await expect(ink.locator('[data-ink-kind]')).toHaveCount(1);
});

test('keeps text inside the drawing surface at each edge, including after longer edits', async ({ page }) => {
  const ink = await openInk(page);
  await ink.getByRole('button', { name: 'Текст', exact: true }).click();
  const stage = ink.locator('.scene-ink__stage');
  const box = (await stage.boundingBox())!;
  for (const x of [0.05, 0.95]) for (const y of [0.25, 0.85]) {
    await stage.click({ position: { x: box.width * x, y: box.height * y } });
    await ink.getByLabel('Надпись на рисунке').fill('30°');
    await ink.getByRole('button', { name: 'Готово', exact: true }).click();
    const note = ink.locator('.scene-ink__text');
    await note.click();
    await ink.getByLabel('Надпись на рисунке').fill('Рассмотрим треугольник ABC.\nУгол при вершине A равен 30°.\nНайдём высоту.');
    await ink.getByRole('button', { name: 'Готово', exact: true }).click();
    const bounds = (await note.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(box.x);
    expect(bounds.y).toBeGreaterThanOrEqual(box.y);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(box.x + box.width);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(box.y + box.height);
    await ink.getByRole('button', { name: 'Очистить', exact: true }).click();
  }
});

test('keeps keyboard commands in drawing after every text editor exit', async ({ page }) => {
  const ink = await openInk(page);
  await ink.getByRole('button', { name: 'Текст', exact: true }).click();
  const stage = ink.locator('.scene-ink__stage');
  const text = ink.locator('.scene-ink__text');
  for (const close of ['save-button', 'save-enter', 'cancel-button', 'cancel-escape'] as const) {
    await stage.click({ position: { x: 180, y: 240 } });
    await ink.getByLabel('Надпись на рисунке').fill('AB = CD');
    if (close === 'save-button') await ink.getByRole('button', { name: 'Готово', exact: true }).click();
    if (close === 'save-enter') await page.keyboard.press('Enter');
    if (close === 'cancel-button') await ink.getByRole('button', { name: 'Отмена', exact: true }).click();
    if (close === 'cancel-escape') await page.keyboard.press('Escape');
    await expect(stage).toBeFocused();
    if (close.startsWith('save')) {
      await page.keyboard.press('Control+z');
      await expect(text).toHaveCount(0);
      await page.keyboard.press('Control+Shift+z');
      await expect(text).toHaveText('AB = CD');
      await ink.getByRole('button', { name: 'Очистить', exact: true }).click();
    }
    await page.keyboard.press('Control+s');
    await expect(page.getByRole('dialog', { name: 'Сохранить сцену' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(ink.getByRole('button', { name: 'Стереть и выйти' })).toBeFocused();
  }
  // Even a browser-level focus loss must not let a workspace shortcut through.
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await page.keyboard.press('Control+s');
  await ink.getByRole('button', { name: 'Стереть и выйти' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

for (const input of ['mouse', 'touch'] as const) {
  test(`draws and edits throughout the margins with ${input}, preserving notes on resize`, async ({ page }) => {
    if (input === 'touch') await useCoarsePointer(page);
    const press = async (name: string) => {
      const button = page.getByRole('button', { name, exact: true });
      if (input === 'touch') await button.tap(); else await button.click();
    };
    const tap = async (x: number, y: number) => {
      if (input === 'touch') await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
    };
    await press('Рисовать');
    const ink = page.getByRole('dialog', { name: 'Рисование', exact: true });
    await expect(ink).toBeVisible();
    await nextFrames(page, 3);
    for (const [width, height] of [[1920, 1080], [1024, 1600], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      await nextFrames(page, 3);
      const surface = (await ink.locator('.scene-ink__surface').boundingBox())!;
      const picture = (await ink.locator('.scene-ink__picture').boundingBox())!;
      const horizontal = picture.x - surface.x > 50;
      const spots = horizontal
        ? [[(surface.x + picture.x) / 2, surface.y + surface.height * 0.4],
          [(picture.x + picture.width + surface.x + surface.width) / 2, surface.y + surface.height * 0.6]]
        : [[surface.x + surface.width * 0.35, (surface.y + picture.y) / 2],
          [surface.x + surface.width * 0.65, (picture.y + picture.height + surface.y + surface.height) / 2]];
      for (const [x, y] of spots) {
        await press('Карандаш');
        if (input === 'touch') await touchDrag(page, { x, y }, 30, 25);
        else {
          await page.mouse.move(x, y); await page.mouse.down();
          await page.mouse.move(x + 30, y + 25, { steps: 6 }); await page.mouse.up();
        }
        await expect(ink.locator('[data-ink-kind]')).toHaveCount(1);
        await press('Отменить');
        await press('Текст');
        await tap(x, y);
        await ink.getByLabel('Надпись на рисунке').fill('AB = CD');
        await press('Готово');
        const note = ink.locator('.scene-ink__text');
        await expect(note).toHaveText('AB = CD');
        await note[input === 'touch' ? 'tap' : 'click']();
        await ink.getByLabel('Надпись на рисунке').fill('AB = 2CD');
        await press('Готово');
        // All authored content remains on screen even when the new aspect ratio
        // would otherwise crop notes outside the captured picture.
        await page.setViewportSize({ width: 1366, height: 768 });
        await nextFrames(page, 3);
        // IntersectionObserver ratios have floating-point rounding at transformed edges.
        await expect(note).toBeInViewport({ ratio: 0.999 });
        const resized = (await note.boundingBox())!;
        const available = (await ink.locator('.scene-ink__surface').boundingBox())!;
        expect(resized.x).toBeGreaterThanOrEqual(available.x - 1);
        expect(resized.y).toBeGreaterThanOrEqual(available.y - 1);
        expect(resized.x + resized.width).toBeLessThanOrEqual(available.x + available.width + 1);
        expect(resized.y + resized.height).toBeLessThanOrEqual(available.y + available.height + 1);
        await press('Удалить');
        await tap(resized.x + resized.width / 2, resized.y + resized.height / 2);
        await expect(note).toHaveCount(0);
        await press('Отменить');
        await expect(note).toHaveText('AB = 2CD');
        await press('Очистить');
        await page.setViewportSize({ width, height });
        await nextFrames(page, 3);
      }
    }
  });
}
