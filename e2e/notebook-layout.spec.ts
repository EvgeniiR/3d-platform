import {
  closeDrawingTools,
  drawingTools,
  openWorkPanel,
  drawerSettled,
  libraryButton,
  libraryDialog,
  nextFrames,
  openMoreViewSettings,
  openViewMenu,
  waitForScene,
} from './helpers';
import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * The board on a 1366×768 notebook: every control has to be reachable without a scroll the
 * teacher cannot see coming. Each check here is a place where a long list met a short
 * screen — a menu cut at its lower edge, a collection showing two cards, tabs and drawings
 * hidden under a drawer, a tool rail running past the window.
 */

async function start(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  await waitForScene(page);
  await nextFrames(page);
}

test('“View” opens whole: every setting is in view and nothing scrolls', async ({ page }) => {
  await start(page);
  const panel = await openViewMenu(page);
  await openMoreViewSettings(page);
  const box = (await panel.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(768);
  const [scrollHeight, clientHeight] = await panel.evaluate((element) => [element.scrollHeight, element.clientHeight]);
  expect(scrollHeight).toBeLessThanOrEqual(clientHeight + 1);
  // Every drawing switch stands inside the panel, not under its edge.
  const last = (await panel.locator('label.switch:visible').last().boundingBox())!;
  expect(last.y + last.height).toBeLessThanOrEqual(box.y + box.height);
  expect(last.height).toBeGreaterThanOrEqual(40);
});

test('the taskbook shows at least three cards whole, each with a 40 px favorites star', async ({ page }) => {
  await start(page);
  await libraryButton(page).click();
  const library = libraryDialog(page);
  await library.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await library.getByRole('button', { name: 'Готовые задачи', exact: true }).click();
  const list = library.locator('.tasks-browser__list');
  await expect(list).toBeVisible();
  const frame = (await list.boundingBox())!;
  const cards = await library.locator('.tasks-publication-card').evaluateAll((items) =>
    items.map((item) => {
      const box = item.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom };
    }),
  );
  const whole = cards.filter((card) => card.top >= frame.y - 1 && card.bottom <= frame.y + frame.height + 1);
  expect(whole.length).toBeGreaterThanOrEqual(3);
  for (const mark of await library.getByRole('button', { name: /^(Добавить в избранное|Убрать из избранного): / }).all()) {
    if (!(await mark.isVisible())) continue;
    expect((await mark.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  }
});

test('the adjacent Construction panel leaves every drawing tab reachable', async ({ page }) => {
  await start(page);
  await openWorkPanel(page, 'construction');
  const drawer = page.locator('.work-panel');
  await drawerSettled(drawer);
  const edge = (await drawer.boundingBox())!;
  for (const name of ['Фигура', 'Развёртка', 'Проекция', 'Набросок']) {
    const tab = page.getByRole('button', { name, exact: true });
    const box = (await tab.boundingBox())!;
    expect(box.x + box.width, `the «${name}» tab stays beside the right work panel`).toBeLessThanOrEqual(edge.x + 1);
    // Hit-tested: the tab itself, not the drawer, answers at its centre.
    const answers = await tab.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const at = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return at !== null && element.contains(at);
    });
    expect(answers, `«${name}» is under the drawer`).toBe(true);
  }
});

test('switching authoring tabs preserves paired drawings and the available drawing area', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net')).toBeVisible();
  const before = await page.getByTestId('net').boundingBox();
  const scene = await page.locator('.scene-panel').boundingBox();
  await openWorkPanel(page, 'problem');
  await drawerSettled(page.locator('.work-panel'));
  expect(await page.getByTestId('net').boundingBox()).toEqual(before);
  expect(await page.locator('.scene-panel').boundingBox()).toEqual(scene);
  const panel = (await page.locator('.work-panel').boundingBox())!;
  expect(before!.x + before!.width).toBeLessThanOrEqual(panel.x + 1);
  expect(scene!.x + scene!.width).toBeLessThanOrEqual(panel.x + 1);
  await openWorkPanel(page, 'construction');
  expect(await page.getByTestId('net').boundingBox()).toEqual(before);
  await expect(page.locator('.scene-panel')).toBeVisible();
});

test('the sketch rail keeps every labeled tool individually reachable', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Набросок', exact: true }).click();
  const rail = page.locator('.toolrail');
  await expect(rail).toBeVisible();
  const controls = await drawingTools(page);
  const drawing = page.getByTestId('sketch');
  const drawingBox = await drawing.boundingBox();
  const drawingFrame = await drawing.getAttribute('viewBox');
  const pageScroll = await page.evaluate(() => [scrollX, scrollY]);
  const minimumTarget = await page.evaluate(() => (matchMedia('(pointer: coarse)').matches ? 48 : 40));
  const modes = controls.locator('.tool:not([aria-label="Разложить фигуру на плоскость"]):not([aria-label="Сложить фигуру обратно"])');
  await expect(modes).toHaveCount(9);
  expect(await modes.evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')))).toEqual([
    'Обзор — двигать лист',
    'Выбрать — выбор объектов наброска',
    'Поставить точку наброска',
    'Линия / ломаная — последовательно соединять точки наброска',
    'Карандаш — рисовать от руки',
    'Окружность — нарисовать окружность или эллипс',
    'Пометка угла — отметить угол дугой',
    'Облако плоскости — нарисовать условную плоскость',
    'Надпись — поставить произвольный текст',
  ]);
  const withFigure = await page.locator('.scene-panel').isVisible();
  const fold = controls.getByRole('button', { name: /^(Разложить фигуру на плоскость|Сложить фигуру обратно)$/ });
  await expect(fold).toHaveCount(withFigure ? 1 : 0);
  await expect(controls.locator('.tool')).toHaveCount(withFigure ? 10 : 9);
  if (withFigure) {
    await expect(fold).toBeEnabled();
    await expect(fold).toHaveAccessibleName('Разложить фигуру на плоскость');
    await expect(fold).toHaveAttribute('aria-pressed', 'false');
  }
  for (const tool of await controls.locator('.tool').all()) {
    await tool.scrollIntoViewIfNeeded();
    const box = (await tool.boundingBox())!;
    // The persistent rail scrolls independently; a disclosure uses its own receiving area.
    const frame = (await ((await page.locator('.toolrail-menu').isVisible()) ? controls : rail).boundingBox())!;
    await expect(tool.locator('.tool__label')).not.toHaveText('');
    await expect(tool).toBeInViewport({ ratio: 1 });
    expect(box.y).toBeGreaterThanOrEqual(frame.y - 1);
    expect(box.y + box.height).toBeLessThanOrEqual(frame.y + frame.height + 1);
    expect(box.x).toBeGreaterThanOrEqual(frame.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width + 1);
    expect(box.height).toBeGreaterThanOrEqual(minimumTarget);
    expect(box.width).toBeGreaterThanOrEqual(minimumTarget);
    expect(
      await tool.evaluate((element) => {
        const at = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2));
      }),
      'the tool itself receives a press at its centre',
    ).toBe(true);
    expect(await page.evaluate(() => [scrollX, scrollY]), 'scrolling tools never scrolls the page').toEqual(pageScroll);
    expect(await drawing.boundingBox(), 'scrolling tools never displaces the drawing').toEqual(drawingBox);
    await expect(drawing, 'scrolling tools never pans or zooms the drawing').toHaveAttribute('viewBox', drawingFrame!);
  }
  await closeDrawingTools(page);
});
