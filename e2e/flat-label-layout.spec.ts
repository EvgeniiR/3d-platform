import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  closeDisplayMenu,
  flatSwitch,
  focusStep,
  nextFrames,
  openFigureEditor,
  openObjectCatalog,
  openPointForm,
  openTaskbookTask,
  openViewMenu,
  openWalkthrough,
  sceneSwitch,
  showAllSteps,
  waitForScene,
  walkthroughCard,
} from './helpers';

/** Inspect painted SVG glyph bounds, including the halo, rather than repeating the layout estimate. */
async function collisions(drawing: Locator): Promise<string[]> {
  return drawing.locator('text:not(.net-preview text):not(.proj-preview text)').evaluateAll((elements) => {
    const boxes = elements.map((element) => {
      const text = element as SVGTextElement;
      const glyph = text.getBBox();
      const matrix = text.getScreenCTM();
      if (!matrix) throw new Error('Text has no screen transform');
      const halo = Number.parseFloat(getComputedStyle(text).strokeWidth) / 2;
      const from = new DOMPoint(glyph.x - halo, glyph.y - halo).matrixTransform(matrix);
      const to = new DOMPoint(glyph.x + glyph.width + halo, glyph.y + glyph.height + halo).matrixTransform(matrix);
      return { name: text.textContent, left: from.x, top: from.y, right: to.x, bottom: to.y };
    });
    return boxes.flatMap((box, index) =>
      boxes
        .slice(index + 1)
        .flatMap((other) =>
          box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top
            ? [`${box.name} overlaps ${other.name}`]
            : [],
        ),
    );
  });
}

async function clearAcrossLayouts(page: Page, drawing: Locator): Promise<void> {
  for (const viewport of [
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(viewport);
    for (const split of [false, true]) {
      const alongside = sceneSwitch(page, 'фигура рядом');
      if ((await alongside.locator('input').isChecked()) !== split) await alongside.click();
      for (const size of ['обычный', 'крупнее', 'крупно']) {
        const menu = await openViewMenu(page);
        await menu.getByRole('button', { name: size, exact: true }).click();
        await closeDisplayMenu(page);
        await drawing.locator('..').getByRole('button', { name: 'вписать', exact: true }).click();
        await nextFrames(page, 3);
        const state = `${viewport.width}-${split ? 'split' : 'solo'}-${size}`;
        // Keep the fitting states even when their glyph assertion passes, for the visual review.
        await page.screenshot({ path: test.info().outputPath(`${test.info().attachments.length}-${state}.png`) }).then(async (body) => {
          await test.info().attach(state, { body, contentType: 'image/png' });
        });
        await expect.poll(() => collisions(drawing), { message: state }).toEqual([]);
      }
    }
  }
}

test.use({ deviceScaleFactor: 2 });

test.beforeEach(async ({ page }) => {
  test.setTimeout(Math.max(test.info().timeout, 180_000));
  await page.goto('/');
  await waitForScene(page);
});

test('a tall square pyramid keeps its apex names and exact net lengths separate', async ({ page }) => {
  await openFigureEditor(page, false);
  await page.getByLabel('Заготовка фигуры').selectOption('pyramid');
  await page.getByLabel('Сторона основания', { exact: true }).fill('2');
  await page.getByLabel('Высота', { exact: true }).fill('4');
  await openPointForm(page);
  await page.getByLabel('Способ задания точки').selectOption('face-center');
  // The semantic face option, not its position in a hull traversal.
  const face = page.getByLabel('Грань для центра');
  const baseValue = await face
    .locator('option')
    .evaluateAll(
      (elements) =>
        elements
          .filter((element): element is HTMLOptionElement => element instanceof HTMLOptionElement)
          .find((option) => option.value.split('|').sort().join() === 'A,B,C,D')?.value,
    );
  expect(baseValue).toBeTruthy();
  await face.selectOption(baseValue!);
  await page.getByRole('button', { name: 'Добавить точку', exact: true }).click();
  await openPointForm(page);
  await page.getByLabel('Способ задания точки').selectOption('midpoint');
  await page.getByLabel('Первая точка', { exact: true }).selectOption('A');
  await page.getByLabel('Вторая точка', { exact: true }).selectOption('B');
  await page.getByRole('button', { name: 'Добавить точку', exact: true }).click();
  await openObjectCatalog(page);
  for (const point of ['M', 'N']) {
    await openObjectCatalog(page);
    await page
      .getByTestId('point-row')
      .filter({ hasText: new RegExp(`^${point}`) })
      .click();
    await page.getByRole('button', { name: 'Начать отрезок отсюда', exact: true }).click();
    // The visible coordinate endpoint form reuses the existing apex S at (0, 0, 4).
    // Face-centre M is dependent and deliberately has no move-tool hit target.
    await page.getByLabel('Координата x второго конца отрезка', { exact: true }).fill('0');
    await page.getByLabel('Координата y второго конца отрезка', { exact: true }).fill('0');
    await page.getByLabel('Координата z второго конца отрезка', { exact: true }).fill('4');
    await page.locator('.segment-end').getByRole('button', { name: 'провести', exact: true }).click();
  }
  await openObjectCatalog(page);
  await expect(page.getByTestId('point-row')).toHaveCount(2);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  const lengths = page.getByTestId('net-drawn-length');
  await expect(lengths).toHaveCount(1);
  await expect(lengths).toHaveText('√17');
  await clearAcrossLayouts(page, page.getByTestId('net'));
  // Seam copies never multiply the exact measurement.
  await expect(lengths).toHaveCount(1);
});

test('skew face diagonal solution cues remain clear of projection lengths through every displayed step', async ({ page }) => {
  await openTaskbookTask(page, 'Куб: угол между AB₁ и BC₁', { exact: true });
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  const drawing = page.getByTestId('projection');
  const lengths = flatSwitch(page, 'длины', '.proj-panel');
  if (!(await lengths.locator('input').isChecked())) await lengths.click();
  await showAllSteps(page);
  const count = await walkthroughCard(page).locator('.steps > li').count();
  expect(count).toBeGreaterThan(0);
  for (let step = 1; step <= count; step += 1) {
    await focusStep(page, step);
    await expect(page.getByTestId('projection-cue-label').first()).toBeVisible();
    await clearAcrossLayouts(page, drawing);
  }
});
