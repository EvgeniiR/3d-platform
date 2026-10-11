import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { drawerSettled, nextFrames, waitForScene } from './helpers';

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

test('“Appearance” opens whole: every setting is in view and nothing scrolls', async ({ page }) => {
  await start(page);
  await page.locator('.center-status').getByRole('button', { name: 'Оформление' }).click();
  const panel = page.locator('.popover__panel');
  await expect(panel).toBeVisible();
  const box = (await panel.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(768);
  const [scrollHeight, clientHeight] = await panel.evaluate((element) => [element.scrollHeight, element.clientHeight]);
  expect(scrollHeight).toBeLessThanOrEqual(clientHeight + 1);
  // The last group is the theme: it has to stand inside the panel, not under its edge.
  const theme = (await panel.getByRole('button', { name: 'Тёмная' }).boundingBox())!;
  expect(theme.y + theme.height).toBeLessThanOrEqual(box.y + box.height);
  expect(theme.height).toBeGreaterThanOrEqual(40);
});

test('the taskbook shows at least three cards whole, each with a 40 px favorites star', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await library.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await library.getByRole('button', { name: 'Все задачи' }).click();
  const list = library.locator('.tasks-browser__list');
  await expect(list).toBeVisible();
  const frame = (await list.boundingBox())!;
  const cards = await library.locator('.tasks-publication-card').evaluateAll((items) => items.map((item) => {
    const box = item.getBoundingClientRect();
    return { top: box.top, bottom: box.bottom };
  }));
  const whole = cards.filter((card) => card.top >= frame.y - 1 && card.bottom <= frame.y + frame.height + 1);
  expect(whole.length).toBeGreaterThanOrEqual(3);
  for (const mark of await library.getByRole('button', { name: /^(Добавить в избранное|Убрать из избранного): / }).all()) {
    if (!(await mark.isVisible())) continue;
    expect((await mark.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  }
});

test('the construction drawer leaves the drawing tabs in view, to its right', async ({ page }) => {
  await start(page);
  await page.locator('.workspace__tabs').getByRole('button', { name: 'Построение', exact: true }).click();
  const drawer = page.locator('.column--left');
  await drawerSettled(drawer);
  const edge = (await drawer.boundingBox())!;
  for (const name of ['Фигура', 'Развёртка', 'Проекция', 'Набросок']) {
    const tab = page.getByRole('button', { name, exact: true });
    const box = (await tab.boundingBox())!;
    expect(box.x, `the «${name}» tab starts beyond the drawer`).toBeGreaterThanOrEqual(edge.x + edge.width);
    // Hit-tested: the tab itself, not the drawer, answers at its centre.
    const answers = await tab.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const at = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return at !== null && element.contains(at);
    });
    expect(answers, `«${name}» is under the drawer`).toBe(true);
  }
});

test('a flat drawing is not left under the task drawer: the figure beside it yields', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net')).toBeVisible();
  const before = (await page.getByTestId('net').boundingBox())!;
  await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true }).click();
  const drawer = page.locator('.column--right');
  await drawerSettled(drawer);
  const edge = (await drawer.boundingBox())!;
  const net = (await page.getByTestId('net').boundingBox())!;
  // The drawing now has the room the figure took, and what shows of it is left of the drawer.
  expect(net.width).toBeGreaterThan(before.width);
  expect(net.x).toBeLessThan(edge.x - 300);
  await expect(page.locator('.scene-panel')).toBeHidden();

  // Closing the drawer brings the pair back.
  await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true }).click();
  await expect(page.locator('.scene-panel')).toBeVisible();
});

test('the sketch tools all fit the rail, the last one whole', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Набросок', exact: true }).click();
  const rail = page.locator('.toolrail');
  await expect(rail).toBeVisible();
  const frame = (await rail.boundingBox())!;
  const [scrollHeight, clientHeight] = await rail.evaluate((element) => [element.scrollHeight, element.clientHeight]);
  expect(scrollHeight, 'the rail holds its tools without scrolling').toBeLessThanOrEqual(clientHeight + 1);
  for (const tool of await rail.locator('.tool').all()) {
    const box = (await tool.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(frame.y + frame.height + 1);
    expect(box.height).toBeGreaterThanOrEqual(40);
  }
});
