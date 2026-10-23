import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  chooseMethod,
  exitWalkthrough,
  expectOpenedTask,
  libraryButton,
  libraryDialog,
  nextFrames,
  openTaskFields,
  openViewMenu,
  openWalkthrough,
  pointLabelAnchors,
  waitForScene,
  walkthroughCard,
} from './helpers';

/**
 * The solution walkthrough (D-099): the drawing keeps the left of the workspace, the right side
 * shows the statement and the steps on a card, and nothing in it is read-only. The card keeps no
 * state of its own: the step is the reveal the store has, the answer is `hideAnswer`.
 */

const card = walkthroughCard;
const next = (page: Page): Locator => card(page).getByRole('button', { name: /^(Показать первый шаг|Следующий шаг|Показать вычисление)/ });
const back = (page: Page): Locator => card(page).getByRole('button', { name: /Шаг назад/ });
const counter = (page: Page): Locator => card(page).locator('.walkthrough__counter');

async function fillAngleLines(page: Page): Promise<void> {
  await openTaskFields(page);
  const first = page.getByLabel('Добавить точку: Первая прямая');
  await first.selectOption({ label: 'A' });
  await first.selectOption({ label: 'B' });
  const second = page.getByLabel('Добавить точку: Вторая прямая');
  await second.selectOption({ label: 'A' });
  await second.selectOption({ label: 'C' });
}

async function openLibraryTask(page: Page, title: string): Promise<void> {
  await libraryButton(page).click();
  const library = libraryDialog(page);
  await library.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await library.getByRole('button', { name: 'Все задачи' }).click();
  await library.getByLabel('Поиск по задачнику', { exact: true }).fill(title);
  await library
    .locator('.library-item')
    .filter({ has: page.getByText(title, { exact: true }) })
    .click();
  await library.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expectOpenedTask(page, title);
  await page.waitForSelector('.viewport canvas');
  await nextFrames(page);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('the entry puts the construction column to its stub and the card in place of the problem, and the way back restores both', async ({
  page,
}) => {
  await fillAngleLines(page);
  await expect(page.locator('.column--left')).toBeInViewport();
  await expect(page.locator('.column--right')).toBeInViewport();
  await expect(card(page)).toHaveCount(0);

  await openWalkthrough(page);
  await expect(page.locator('.column--left')).not.toBeInViewport();
  await expect(page.locator('.column-stub--left')).toBeVisible();
  await expect(page.locator('.column--right')).not.toBeInViewport();
  await expect(page.locator('.column-stub--right')).not.toBeVisible();
  // The whole workspace stays: the top bar, the rail and the drawing's header.
  await expect(page.locator('.topbar')).toBeVisible();
  await expect(page.locator('.toolrail').getByRole('button')).not.toHaveCount(0);
  // The step is on the card: neither the strip's remote nor the caption over the drawing.
  await expect(page.locator('.step-remote')).toHaveCount(0);
  await expect(page.getByTestId('step-caption')).toHaveCount(0);
  // The drawing keeps about three fifths of the workspace.
  const workspace = (await page.locator('.workspace').boundingBox())!;
  const centre = (await page.locator('.column--center').boundingBox())!;
  expect(centre.width / workspace.width).toBeGreaterThan(0.5);
  expect(centre.width / workspace.width).toBeLessThan(0.7);
  await expect(page.locator('.center-status')).toContainText('Разбор решения: шаг 0 из');

  await exitWalkthrough(page);
  await expect(page.locator('.column--left')).toBeInViewport();
  await expect(page.locator('.column--right')).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Разбор решения', exact: true })).toBeEnabled();
  await expect(page.getByLabel('Что найти')).toHaveValue('angle-lines');
});

test('the way back puts the construction column as it stood before the walkthrough', async ({ page }) => {
  await fillAngleLines(page);
  await page.getByRole('button', { name: 'Скрыть колонку «Построение»' }).click();
  await expect(page.locator('.column--left')).not.toBeInViewport();
  await openWalkthrough(page);
  await exitWalkthrough(page);
  await expect(page.locator('.column--left')).not.toBeInViewport();
  await expect(page.locator('.column--right')).toBeInViewport();
});

test('next and back walk the steps the card counts, and back is the exact inverse of next', async ({ page }) => {
  await fillAngleLines(page);
  await openWalkthrough(page);

  await expect(back(page)).toBeDisabled();
  await expect(counter(page)).toHaveText(/^Шагов: \d+$/);
  const total = Number(((await counter(page).textContent()) ?? '').replace(/\D/g, ''));
  expect(total).toBeGreaterThan(2);

  await next(page).click();
  await expect(counter(page)).toHaveText(`Шаг 1 из ${total}`);
  const first = await card(page).locator('.step.is-current .step__title').textContent();
  await next(page).click();
  await expect(counter(page)).toHaveText(`Шаг 2 из ${total}`);
  const second = await card(page).locator('.step.is-current .step__title').textContent();
  expect(second).not.toBe(first);
  await expect(back(page)).toBeEnabled();
  // Both open steps are rows; the one in focus is written out below its row.
  await expect(card(page).locator('.steps > li')).toHaveCount(2);
  await expect(card(page).getByTestId('walkthrough-step')).toHaveCount(1);

  await back(page).click();
  await expect(counter(page)).toHaveText(`Шаг 1 из ${total}`);
  await expect(card(page).locator('.step.is-current .step__title')).toHaveText(first ?? '');
  await back(page).click();
  await expect(counter(page)).toHaveText(`Шагов: ${total}`);
  await expect(back(page)).toBeDisabled();

  // The indicator counts the open steps and is not a control.
  await next(page).click();
  await next(page).click();
  const dots = card(page).locator('.walkthrough__dot');
  await expect(dots).toHaveCount(total);
  await expect(card(page).locator('.walkthrough__dot.is-open')).toHaveCount(2);
  expect(
    await card(page)
      .locator('.walkthrough__dots')
      .evaluate((element) => getComputedStyle(element).pointerEvents),
  ).toBe('none');
  await expect(card(page).locator('.walkthrough__dots button, .walkthrough__dots [tabindex]')).toHaveCount(0);

  // Every step to the end: the button becomes a quiet statement, never another action.
  for (let step = 2; step < total; step += 1) await next(page).click();
  await expect(card(page).getByRole('button', { name: 'Все шаги показаны' })).toBeDisabled();
});

test('a row of the list puts its step in focus without moving the reveal', async ({ page }) => {
  await fillAngleLines(page);
  await openWalkthrough(page);
  for (let press = 0; press < 3; press += 1) await next(page).click();
  const rows = card(page).locator('.steps > li button.step');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(2)).toHaveAttribute('aria-current', 'step');
  await rows.nth(0).click();
  await expect(rows.nth(0)).toHaveAttribute('aria-current', 'step');
  await expect(rows.nth(0)).toHaveAttribute('aria-pressed', 'true');
  await expect(rows.nth(2)).not.toHaveAttribute('aria-current', 'step');
  // The reveal itself did not move: three steps are still open.
  await expect(counter(page)).toHaveText(/^Шаг 1 из/);
  await expect(card(page).locator('.walkthrough__dot.is-open')).toHaveCount(3);
});

test('the answer is shown and hidden from the card and is not there by default', async ({ page }) => {
  await fillAngleLines(page);
  await openWalkthrough(page);
  await expect(card(page).locator('.answer__hidden')).toBeVisible();
  await expect(card(page).locator('.answer__value')).toHaveCount(0);
  await card(page).getByRole('button', { name: 'Показать ответ', exact: true }).click();
  await expect(card(page).locator('.answer__value')).toBeVisible();
  // The answer stands under the scrolling part of the card; the controls stay under it.
  const answer = (await card(page).locator('.answer').boundingBox())!;
  const nav = (await card(page).locator('.walkthrough__nav').boundingBox())!;
  expect(answer.y + answer.height).toBeLessThanOrEqual(nav.y + 0.5);
  await card(page).getByRole('button', { name: 'Скрыть ответ', exact: true }).click();
  await expect(card(page).locator('.answer__hidden')).toBeVisible();
});

test('every control of the card is at least 40 px, and the step is written large', async ({ page }) => {
  await openLibraryTask(page, 'Параллелепипед: диагональ BD₁ и плоскость A₁DC₁');
  // The geometric argument does not divide this diagonal; the coordinate one is the entry's method.
  await chooseMethod(page, 'coordinate');
  await openWalkthrough(page);
  for (let press = 0; press < 3; press += 1) await next(page).click();
  await card(page).getByRole('button', { name: 'Показать ответ', exact: true }).click();

  const buttons = await card(page).locator('.walkthrough__head, .walkthrough__nav').getByRole('button').all();
  expect(buttons.length).toBeGreaterThanOrEqual(6);
  for (const button of buttons) {
    const box = (await button.boundingBox())!;
    expect(box.height, (await button.textContent()) ?? '').toBeGreaterThanOrEqual(39.5);
    expect(box.width, (await button.textContent()) ?? '').toBeGreaterThanOrEqual(39.5);
  }
  const title = await card(page)
    .locator('.step.is-current .step__title')
    .evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  expect(title).toBeGreaterThanOrEqual(24);
  const formula = await card(page)
    .locator('.walkthrough__lines .katex')
    .first()
    .evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  expect(formula).toBeGreaterThanOrEqual(27);
});

test('the size follows “View → Size”', async ({ page }) => {
  await fillAngleLines(page);
  await openWalkthrough(page);
  await next(page).click();
  const size = () =>
    card(page)
      .locator('.step.is-current .step__title')
      .evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  const normal = await size();
  const panel = await openViewMenu(page);
  await panel.getByRole('button', { name: 'крупно', exact: true }).click();
  await expect.poll(size).toBeGreaterThan(normal * 1.3);
});

test('a change of the method hides the answer and the steps, and the method line is on the card', async ({ page }) => {
  await fillAngleLines(page);
  await openWalkthrough(page);
  for (let press = 0; press < 2; press += 1) await next(page).click();
  await card(page).getByRole('button', { name: 'Показать ответ', exact: true }).click();
  await expect(card(page).locator('.answer__value')).toBeVisible();
  await expect(card(page).locator('.method-line')).toContainText('Координатно-векторный');

  await chooseMethod(page, 'synthetic');
  await expect(card(page).locator('.method-line')).toContainText('Геометрический');
  // Computed again, hidden: no step is open and the answer is not shown.
  await expect(card(page).locator('.steps')).toHaveCount(0);
  await expect(card(page).locator('.answer__hidden')).toBeVisible();
  await expect(counter(page)).toHaveText(/^Шагов: \d+$/);
});

test('leaving the walkthrough leaves no active area where the card stood', async ({ page }) => {
  await fillAngleLines(page);
  await openWalkthrough(page);
  await next(page).click();
  const box = (await card(page).boundingBox())!;
  await exitWalkthrough(page);
  await nextFrames(page, 4);
  // Over the whole former card the press now lands on the problem column, never on a leftover.
  const hits = await page.evaluate(({ x, y, width, height }) => {
    const out: string[] = [];
    for (const fx of [0.1, 0.5, 0.9]) {
      for (const fy of [0.1, 0.5, 0.9]) {
        const hit = document.elementFromPoint(x + width * fx, y + height * fy);
        out.push(hit?.closest('.walkthrough') ? hit.className.toString() : 'ok');
      }
    }
    return out;
  }, box);
  expect(hits.every((hit) => hit === 'ok')).toBe(true);
});

test('the walkthrough leaves the construction at hand: the column opens from its stub and the digits choose tools', async ({ page }) => {
  await fillAngleLines(page);
  await openWalkthrough(page);
  await expect(page.locator('.column--left')).not.toBeInViewport();
  await page.locator('.column-stub--left').click();
  await expect(page.locator('.column--left')).toBeInViewport();
  await expect(card(page)).toBeVisible();
  // The tool keys work as outside the walkthrough.
  await page.locator('.viewport canvas').focus();
  await page.keyboard.press('2');
  await expect(page.locator('.toolrail').getByRole('button', { name: /^Поставить точку/ })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('1');
  await expect(page.locator('.toolrail').getByRole('button', { name: /^Выбрать/ })).toHaveAttribute('aria-pressed', 'true');
});

test('folding the card leaves the remote and the caption, and the card comes back at the same step', async ({ page }) => {
  await fillAngleLines(page);
  await openWalkthrough(page);
  await next(page).click();
  await next(page).click();
  await card(page).getByRole('button', { name: 'Свернуть', exact: true }).click();
  await expect(card(page)).toHaveCount(0);
  const remote = page.locator('.step-remote');
  await expect(remote).toBeVisible();
  await expect(remote.getByText(/^шаг 2 из \d+$/)).toBeVisible();
  await expect(page.getByTestId('step-caption')).toContainText(/^2\/\d+/);
  // The drawing takes the whole width again.
  const workspace = (await page.locator('.workspace').boundingBox())!;
  const centre = (await page.locator('.column--center').boundingBox())!;
  expect(centre.width / workspace.width).toBeGreaterThan(0.7);

  await remote.getByRole('button', { name: 'Развернуть разбор', exact: true }).click();
  await expect(card(page)).toBeVisible();
  await expect(counter(page)).toHaveText(/^Шаг 2 из/);
  await expect(page.locator('.step-remote')).toHaveCount(0);
});

test.describe('a long step', () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test('scrolls inside its card, never the page, and the camera is fitted once and kept by stepping', async ({ page }) => {
    await openLibraryTask(page, 'Куб: сечение через точки на AB, AA₁ и C₁D₁');
    // The problem is a drawer at this width; the long last step this test needs is the coordinate method's.
    await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача', exact: true }).click();
    await chooseMethod(page, 'coordinate');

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
    await openWalkthrough(page);
    const narrow = await canvasBox();
    expect(narrow.width).toBeLessThan(wide.width * 0.8);
    // Fitted for the new canvas on entering: the whole figure stands inside it.
    await inside();

    // Stepping and going back between steps that name no viewpoint move the drawing's camera by nothing at all.
    // The third step draws the cutting plane and is read face on (D-060), which is a flight of its own.
    const settled = await pointLabelAnchors(page);
    for (let press = 0; press < 2; press += 1) await next(page).click();
    await back(page).click();
    await nextFrames(page, 10);
    const after = await pointLabelAnchors(page);
    for (const point of settled) {
      const moved = after.find((candidate) => candidate.id === point.id)!;
      expect(Math.abs(moved.x - point.x), `${point.id}.x`).toBeLessThan(0.5);
      expect(Math.abs(moved.y - point.y), `${point.id}.y`).toBeLessThan(0.5);
    }

    // The last step of the coordinate method is the long one: it scrolls inside the card.
    const done = card(page).getByRole('button', { name: 'Все шаги показаны' });
    for (let press = 0; press < 40 && (await done.count()) === 0; press += 1) await next(page).click();
    await expect(counter(page)).toHaveText(/^Шаг (\d+) из \1$/);
    const scroll = card(page).locator('.walkthrough__scroll');
    const metrics = await scroll.evaluate((element) => ({ scroll: element.scrollHeight, client: element.clientHeight }));
    expect(metrics.scroll).toBeGreaterThan(metrics.client);
    await scroll.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    expect(await scroll.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    // The page itself does not scroll and the controls stay on the screen.
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)).toBe(true);
    for (const button of await card(page).locator('.walkthrough__nav').getByRole('button').all()) {
      await expect(button).toBeInViewport({ ratio: 1 });
    }

    // Leaving fits it once more for the wide canvas.
    await exitWalkthrough(page);
    await nextFrames(page, 6);
    expect((await canvasBox()).width).toBeGreaterThan(narrow.width * 1.2);
    await inside();
  });
});

test('the «Вид» list closes on a press on the drawing and never stays open across the walkthrough', async ({ page }) => {
  await fillAngleLines(page);
  const list = page.locator('.popover__panel');
  // A press on the drawing closes it.
  await openViewMenu(page);
  await expect(list).toBeVisible();
  const box = (await page.locator('.viewport canvas').boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.9);
  await expect(list).toHaveCount(0);
  // Entering with the keyboard, which a press does not close, leaves it shut as well.
  await openViewMenu(page);
  await page.getByRole('button', { name: 'Разбор решения', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(card(page)).toBeVisible();
  await expect(list).toHaveCount(0);
  await openViewMenu(page);
  await exitWalkthrough(page);
  await expect(list).toHaveCount(0);
});
