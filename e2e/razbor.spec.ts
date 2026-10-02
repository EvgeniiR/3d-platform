import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { chooseMethod, nextFrames, openTaskFields, pointLabelAnchors, waitForScene, expectOpenedTask } from './helpers';

/**
 * “Walkthrough” (F): the third presentation layout. The drawing keeps the left of the workspace,
 * the right side shows only the step in focus, large, and the controls stand under it. It
 * keeps no state of its own: the step is the reveal the panel has, the answer is `hideAnswer`.
 */

const card = (page: Page): Locator => page.getByTestId('razbor');
const tab = (page: Page, name: string): Locator => page.locator('.workspace__tabs').getByRole('button', { name, exact: true });
const next = (page: Page): Locator => card(page).getByRole('button', { name: /^(Показать первый шаг|Следующий шаг|Показать вычисление)/ });
const back = (page: Page): Locator => card(page).getByRole('button', { name: /Шаг назад/ });

async function solveAngleLines(page: Page): Promise<void> {
  await openTaskFields(page);
  const first = page.getByLabel('Добавить точку: Первая прямая');
  await first.selectOption({ label: 'A' });
  await first.selectOption({ label: 'B' });
  const second = page.getByLabel('Добавить точку: Вторая прямая');
  await second.selectOption({ label: 'A' });
  await second.selectOption({ label: 'C' });
  await page.getByRole('button', { name: 'Решить' }).click();
}

async function present(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Режим показа' }).click();
  await expect(page.getByRole('button', { name: 'Завершить показ' })).toBeVisible();
  await nextFrames(page);
}

async function enter(page: Page): Promise<void> {
  await tab(page, 'Разбор').click();
  await expect(card(page)).toBeVisible();
  await nextFrames(page, 6);
}

async function openLibraryTask(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await library.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await library.getByRole('button', { name: 'Все задачи' }).click();
  await library.getByLabel('Поиск по задачнику', { exact: true }).fill(title);
  await library.locator('.library-item').filter({ has: page.getByText(title, { exact: true }) }).click();
  await library.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expectOpenedTask(page, title);
  await page.waitForSelector('.viewport canvas');
  await nextFrames(page);
}

/** A task drawer that is a toggle on a narrow window and always open on a wide one. */
async function openTaskPanel(page: Page): Promise<void> {
  const toggle = page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true });
  if (await toggle.isVisible() && (await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('the tab enters “Walkthrough” with both drawers put away, and leaves it by the tab, the other tabs and the end of the show', async ({ page }) => {
  await solveAngleLines(page);
  await present(page);
  await expect(card(page)).toHaveCount(0);

  await enter(page);
  await expect(tab(page, 'Разбор')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.column--left')).not.toBeInViewport();
  await expect(page.locator('.column--right')).not.toBeInViewport();
  // The step is already on the right: neither the strip's remote nor the caption over the drawing.
  await expect(page.locator('.step-remote')).toHaveCount(0);
  await expect(page.getByTestId('step-caption')).toHaveCount(0);
  // The drawing keeps about three fifths of the workspace.
  const workspace = (await page.locator('.workspace').boundingBox())!;
  const centre = (await page.locator('.column--center').boundingBox())!;
  expect(centre.width / workspace.width).toBeGreaterThan(0.5);
  expect(centre.width / workspace.width).toBeLessThan(0.7);

  // The same tab leaves it, and the ordinary presentation (the strip's remote) is back.
  await tab(page, 'Разбор').click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.locator('.step-remote')).toBeVisible();

  // The other tabs leave it too, and open what they name.
  await enter(page);
  await tab(page, 'Задача и решение').click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.locator('.column--right')).toBeInViewport();
  await enter(page);
  await tab(page, 'Построение').click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.locator('.column--left')).toBeInViewport();

  // The end of the show ends it with the show: the next show opens in the ordinary layout.
  await enter(page);
  await page.getByRole('button', { name: 'Завершить показ' }).click();
  await expect(card(page)).toHaveCount(0);
  await present(page);
  await expect(card(page)).toHaveCount(0);
  await expect(page.locator('.workspace--razbor')).toHaveCount(0);
});

test('next and back walk the steps the panel counts, and back is the exact inverse of next', async ({ page }) => {
  await solveAngleLines(page);
  await present(page);
  await enter(page);

  await expect(back(page)).toBeDisabled();
  await expect(card(page).getByRole('status')).toHaveText(/^Шагов: \d+$/);
  const total = Number(((await card(page).getByRole('status').textContent()) ?? '').replace(/\D/g, ''));
  expect(total).toBeGreaterThan(2);

  await next(page).click();
  await expect(card(page).getByRole('status')).toHaveText(`Шаг 1 из ${total}`);
  const first = await card(page).locator('.razbor__title').textContent();
  await next(page).click();
  await expect(card(page).getByRole('status')).toHaveText(`Шаг 2 из ${total}`);
  const second = await card(page).locator('.razbor__title').textContent();
  expect(second).not.toBe(first);
  await expect(back(page)).toBeEnabled();

  await back(page).click();
  await expect(card(page).getByRole('status')).toHaveText(`Шаг 1 из ${total}`);
  await expect(card(page).locator('.razbor__title')).toHaveText(first ?? '');
  await back(page).click();
  await expect(card(page).getByRole('status')).toHaveText(`Шагов: ${total}`);
  await expect(back(page)).toBeDisabled();

  // The indicator counts the open steps and is not a control.
  await next(page).click();
  await next(page).click();
  const dots = card(page).locator('.razbor__dot');
  await expect(dots).toHaveCount(total);
  await expect(card(page).locator('.razbor__dot.is-open')).toHaveCount(2);
  expect(await card(page).locator('.razbor__dots').evaluate((element) => getComputedStyle(element).pointerEvents)).toBe('none');
  await expect(card(page).locator('.razbor__dots button, .razbor__dots [tabindex]')).toHaveCount(0);

  // Every step to the end: the button becomes a quiet statement, never another action.
  for (let step = 2; step < total; step += 1) await next(page).click();
  await expect(card(page).getByRole('button', { name: 'Все шаги показаны' })).toBeDisabled();

  // The drawer reads the very same reveal.
  await tab(page, 'Задача и решение').click();
  await expect(page.locator('.column--right .steps-controls__counter')).toHaveText(`шаг ${total} из ${total}`);
});

test('the answer is shown and hidden from the bottom bar and is not in the card by default', async ({ page }) => {
  await solveAngleLines(page);
  await present(page);
  await enter(page);
  await expect(page.getByTestId('razbor-answer')).toHaveCount(0);
  await card(page).getByRole('button', { name: 'Показать ответ', exact: true }).click();
  await expect(page.getByTestId('razbor-answer')).toBeVisible();
  // Under the step, so a long step never pushes it away.
  const answer = (await page.getByTestId('razbor-answer').boundingBox())!;
  const bar = (await card(page).locator('.razbor__bar').boundingBox())!;
  expect(answer.y + answer.height).toBeLessThanOrEqual(bar.y + 0.5);
  await card(page).getByRole('button', { name: 'Скрыть ответ', exact: true }).click();
  await expect(page.getByTestId('razbor-answer')).toHaveCount(0);
});

test('every control of the card is at least 40 px, and the step is written large', async ({ page }) => {
  await openLibraryTask(page, 'Параллелепипед: диагональ BD₁ и плоскость A₁DC₁');
  await openTaskPanel(page);
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await present(page);
  await enter(page);
  for (let press = 0; press < 3; press += 1) await next(page).click();
  await card(page).getByRole('button', { name: 'Показать ответ', exact: true }).click();

  const buttons = await card(page).getByRole('button').all();
  expect(buttons.length).toBeGreaterThanOrEqual(4);
  for (const button of buttons) {
    const box = (await button.boundingBox())!;
    expect(box.height, await button.textContent() ?? '').toBeGreaterThanOrEqual(39.5);
    expect(box.width, await button.textContent() ?? '').toBeGreaterThanOrEqual(39.5);
  }
  const title = await card(page).locator('.razbor__title').evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  expect(title).toBeGreaterThanOrEqual(24);
  const formula = await card(page).locator('.razbor__lines .katex').first().evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  expect(formula).toBeGreaterThanOrEqual(27);
});

test('the size follows “Labels → Size”', async ({ page }) => {
  await solveAngleLines(page);
  await present(page);
  await enter(page);
  await next(page).click();
  const size = () => card(page).locator('.razbor__title').evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  const normal = await size();
  await page.getByRole('button', { name: /^Оформление/ }).click();
  await page.locator('.popover__panel').getByRole('button', { name: 'крупно', exact: true }).click();
  await expect.poll(size).toBeGreaterThan(normal * 1.3);
});

test('leaving “Walkthrough” leaves no active area where the card stood', async ({ page }) => {
  await solveAngleLines(page);
  await present(page);
  await enter(page);
  await next(page).click();
  const box = (await card(page).boundingBox())!;
  await tab(page, 'Разбор').click();
  await expect(card(page)).toHaveCount(0);
  await nextFrames(page, 4);
  // Over the whole former card the press now lands on the drawing, never on a leftover of it.
  const hits = await page.evaluate(({ x, y, width, height }) => {
    const out: string[] = [];
    for (const fx of [0.1, 0.5, 0.9]) {
      for (const fy of [0.1, 0.5, 0.9]) {
        const hit = document.elementFromPoint(x + width * fx, y + height * fy);
        out.push(hit?.closest('.razbor, .column--right, .column--left') ? hit.className.toString() : 'ok');
      }
    }
    return out;
  }, box);
  expect(hits.every((hit) => hit === 'ok')).toBe(true);
  // A step drawer put away stays out of the keyboard's way.
  await expect(page.locator('.column--right')).toHaveAttribute('inert', '');
});

test.describe('a long step', () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test('scrolls inside its card, never the page, and the camera is fitted once and kept by stepping', async ({ page }) => {
    await openLibraryTask(page, 'Куб: сечение через точки на AB, AA₁ и C₁D₁');
    await openTaskPanel(page);
    // The task opens with the geometric argument; the long last step this test needs is the trace method's.
    await chooseMethod(page, 'traces');
    await page.getByRole('button', { name: 'Решить', exact: true }).click();
    await present(page);

    const canvasBox = async () => (await page.locator('.viewport canvas').boundingBox())!;
    const inside = async () => {
      const box = await canvasBox();
      const anchors = await pointLabelAnchors(page);
      expect(anchors.length).toBeGreaterThan(4);
      for (const anchor of anchors) {
        expect(anchor.x, `${anchor.id}.x`).toBeGreaterThan(0);
        expect(anchor.x, `${anchor.id}.x`).toBeLessThan(box.width);
        expect(anchor.y, `${anchor.id}.y`).toBeGreaterThan(0);
        expect(anchor.y, `${anchor.id}.y`).toBeLessThan(box.height);
      }
    };

    const wide = await canvasBox();
    await enter(page);
    const narrow = await canvasBox();
    expect(narrow.width).toBeLessThan(wide.width * 0.8);
    // Fitted for the new canvas on entering: the whole figure stands inside it.
    await inside();

    // Stepping and going back move the drawing's camera by nothing at all.
    const settled = await pointLabelAnchors(page);
    for (let press = 0; press < 3; press += 1) await next(page).click();
    await back(page).click();
    await nextFrames(page, 10);
    const after = await pointLabelAnchors(page);
    for (const point of settled) {
      const moved = after.find((candidate) => candidate.id === point.id)!;
      expect(Math.abs(moved.x - point.x), `${point.id}.x`).toBeLessThan(0.5);
      expect(Math.abs(moved.y - point.y), `${point.id}.y`).toBeLessThan(0.5);
    }

    // The last step of the trace method is the long one: it scrolls inside the card.
    const done = card(page).getByRole('button', { name: 'Все шаги показаны' });
    for (let press = 0; press < 40 && (await done.count()) === 0; press += 1) await next(page).click();
    await expect(card(page).getByRole('status')).toHaveText(/^Шаг (\d+) из \1$/);
    const scroll = card(page).locator('.razbor__scroll');
    const metrics = await scroll.evaluate((element) => ({ scroll: element.scrollHeight, client: element.clientHeight }));
    expect(metrics.scroll).toBeGreaterThan(metrics.client);
    await scroll.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    expect(await scroll.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    // The page itself does not scroll and the controls stay on the screen.
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)).toBe(true);
    for (const button of await card(page).locator('.razbor__bar').getByRole('button').all()) {
      await expect(button).toBeInViewport({ ratio: 1 });
    }

    // Leaving fits it once more for the wide canvas.
    await tab(page, 'Разбор').click();
    await expect(card(page)).toHaveCount(0);
    await nextFrames(page, 6);
    expect((await canvasBox()).width).toBeGreaterThan(narrow.width * 1.2);
    await inside();
  });
});
