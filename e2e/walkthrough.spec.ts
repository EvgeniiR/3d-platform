import { defaultPanelWidth } from '../src/app/panelWidth';
import {
  openWalkthroughActions,
  chooseWalkthroughAction,
  chooseDrawingTool,
  clickScene,
  pointCentres,
  expectDrawingToolState,
  openWorkPanel,
  chooseMethod,
  exitWalkthrough,
  expectOpenedTask,
  libraryButton,
  libraryDialog,
  nextFrames,
  openTaskFields,
  fillTaskField,
  openViewMenu,
  openWalkthrough,
  pointLabelAnchors,
  waitForScene,
  walkthroughCard,
} from './helpers';
import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * The solution walkthrough (D-099): the drawing keeps the left of the workspace, the right side
 * shows the statement and the steps on a card, and nothing in it is read-only. The card keeps no
 * state of its own: the step is the reveal the store has, the answer is `hideAnswer`.
 */

const card = walkthroughCard;
const next = (page: Page): Locator => card(page).getByRole('button', { name: /^(Показать первый шаг|Следующий шаг|Показать вычисление)/ });
const back = (page: Page): Locator => card(page).getByRole('button', { name: /Шаг назад/ });
const counter = (page: Page): Locator => card(page).locator('.walkthrough__counter');

/** The geometric solution has two steps. Use the longer coordinate argument for navigation. */
async function openLongerWalkthrough(page: Page): Promise<void> {
  await openLibraryTask(page, 'Куб: M — середина CC₁, угол между AM и BB₁');
  await chooseMethod(page, 'coordinate');
  await openWalkthrough(page);
}

async function fillAngleLines(page: Page): Promise<void> {
  await openTaskFields(page);
  await fillTaskField(page, 'Первая прямая', ['A', 'C']);
  await fillTaskField(page, 'Вторая прямая', ['B', 'D1']);
}

async function openLibraryTask(page: Page, title: string): Promise<void> {
  await libraryButton(page).click();
  const library = libraryDialog(page);
  await library.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await library.getByRole('button', { name: 'Готовые задачи', exact: true }).click();
  await library.getByLabel('Поиск по задачнику', { exact: true }).fill(title);
  await library
    .locator('.library-item')
    .filter({ has: page.getByText(title, { exact: true }) })
    .click();
  await library.getByRole('complementary', { name: 'Просмотр задачи' }).getByRole('button', { name: 'Открыть копию', exact: true }).click();
  await expectOpenedTask(page, title);
  await page.waitForSelector('.viewport canvas');
  await nextFrames(page);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('entry opens Solution in the retained panel and exit returns to the canonical problem', async ({ page }) => {
  await fillAngleLines(page);
  await expect(page.locator('.column--left')).toBeHidden();
  await expect(page.locator('.column--right')).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await openWalkthrough(page);
  await expect(page.getByRole('tab', { name: 'Решение', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.column--left')).toBeHidden();
  await expect(page.locator('.column--right')).toBeHidden();
  for (const surface of ['.topbar', '.toolrail', '.center-tabs']) await expect(page.locator(surface)).toBeVisible();
  await expect(page.locator('.step-remote')).toHaveCount(0);
  await expect(page.getByTestId('step-caption')).toHaveCount(0);
  const workspace = (await page.locator('.workspace').boundingBox())!;
  const centre = (await page.locator('.column--center').boundingBox())!;
  const reading = (await page.locator('.work-panel').boundingBox())!;
  // The reading default of the window (`panelWidth.ts`): the text budget plus the one resize strip on a wide screen.
  expect(reading.width).toBe(defaultPanelWidth('solutionWide', page.viewportSize()!.width));
  expect(centre.width / workspace.width).toBeGreaterThan(0.5);
  await expect(page.locator('.center-status')).toContainText('Разбор решения: шаг 0 из');
  await exitWalkthrough(page);
  await expect(page.getByRole('tab', { name: 'Задача', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Решение', exact: true })).toHaveCount(0);
  await expect(page.locator('.column--right')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Разбор решения', exact: true })).toBeEnabled();
  await expect(page.getByLabel('Что найти')).toHaveValue('angle-lines');
});

test('Construction retains its route while Solution is opened and closed', async ({ page }) => {
  await fillAngleLines(page);
  await openWorkPanel(page, 'construction');
  const before = await page.locator('.column--left [data-figure-route]:visible').getAttribute('data-figure-route');
  await openWalkthrough(page);
  await exitWalkthrough(page);
  await expect(page.locator('.column--left')).toBeHidden();
  await openWorkPanel(page, 'construction');
  await expect(page.locator('.column--left [data-figure-route]:visible')).toHaveAttribute('data-figure-route', before!);
});

test('next and back walk the steps the card counts, and back is the exact inverse of next', async ({ page }) => {
  await openLongerWalkthrough(page);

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
  await openLongerWalkthrough(page);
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
  await openLibraryTask(page, 'Прямоугольный параллелепипед: диагональ BD₁ и плоскость A₁DC₁');
  // The geometric argument does not divide this diagonal; the coordinate one is the entry's method.
  await chooseMethod(page, 'coordinate');
  await openWalkthrough(page);
  for (let press = 0; press < 3; press += 1) await next(page).click();
  await card(page).getByRole('button', { name: 'Показать ответ', exact: true }).click();

  const actions = await openWalkthroughActions(page);
  const buttons = await card(page).locator('.walkthrough__head, .walkthrough__nav').or(actions).getByRole('button').all();
  expect(buttons.length).toBeGreaterThanOrEqual(6);
  for (const button of buttons) {
    const box = (await button.boundingBox())!;
    expect(box.height, (await button.textContent()) ?? '').toBeGreaterThanOrEqual(39.5);
    expect(box.width, (await button.textContent()) ?? '').toBeGreaterThanOrEqual(39.5);
  }
  await page.keyboard.press('Escape');
  await expect(card(page).locator('.walkthrough__head .popover__button')).toBeFocused();
  const title = await card(page)
    .locator('.step.is-current .step__title')
    .evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  expect(title).toBeGreaterThanOrEqual(24);
  // The card rewrites the markup of its formulas shortly after the answer is shown; a size read from the node that
  // is replaced meanwhile is empty, so the read is retried until it lands on the node that stays.
  await expect
    .poll(() =>
      card(page)
        .locator('.walkthrough__lines .katex')
        .first()
        .evaluate((element) => parseFloat(getComputedStyle(element).fontSize))
        .catch(() => Number.NaN),
    )
    .toBeGreaterThanOrEqual(27);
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
  await expect(card(page).locator('.method-line')).toContainText('Геометрический');

  await chooseMethod(page, 'coordinate');
  await expect(card(page).locator('.method-line')).toContainText('Координатно-векторный');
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

test('Construction retains the current step and the drawing tool keys during an explanation', async ({ page }) => {
  await fillAngleLines(page);
  await openWalkthrough(page);
  await expect(page.locator('.column--left')).not.toBeInViewport();
  await openWorkPanel(page, 'construction');
  await expect(page.locator('.column--left')).toBeInViewport();
  await expect(card(page)).toBeHidden();
  await expect(page.locator('.work-panel__step-context')).toBeVisible();
  await expect(page.locator('.step-remote')).toBeVisible();
  // The tool keys work as outside the walkthrough.
  await page.locator('.viewport canvas').focus();
  await page.keyboard.press('2');
  await expectDrawingToolState(page, /^Поставить точку/, true);
  await page.keyboard.press('1');
  await expectDrawingToolState(page, /^Выбрать/, true);
});

test('folding the card leaves the remote and the caption, and the card comes back at the same step', async ({ page }) => {
  await fillAngleLines(page);
  await openWalkthrough(page);
  await next(page).click();
  await next(page).click();
  await chooseWalkthroughAction(page, 'Свернуть', { exact: true });
  await expect(card(page)).toBeHidden();
  const remote = page.locator('.step-remote');
  await expect(remote).toBeVisible();
  await expect(remote.getByText(/^шаг 2 из \d+$/)).toBeVisible();
  await expect(page.getByTestId('step-caption')).toContainText(/^2\/\d+/);
  // The drawing takes the whole width again.
  const workspace = (await page.locator('.workspace').boundingBox())!;
  const centre = (await page.locator('.column--center').boundingBox())!;
  // The panel stays open on Construction with the step context, so the drawing keeps the other two thirds.
  expect(centre.width / workspace.width).toBeGreaterThan(0.6);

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
    await openWorkPanel(page, 'problem');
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
    expect(narrow.width).toBeLessThan(wide.width);
    expect((await page.locator('.work-panel').boundingBox())!.width).toBeGreaterThanOrEqual(520);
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
    expect((await canvasBox()).width).toBeGreaterThan(narrow.width);
    expect((await canvasBox()).width).toBeCloseTo(wide.width, 0);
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
  const entry = page.getByRole('button', { name: 'Разбор решения', exact: true });
  await expect(entry).toBeEnabled();
  await entry.focus();
  await page.keyboard.press('Enter');
  await expect(card(page)).toBeVisible();
  await expect(list).toHaveCount(0);
  await openViewMenu(page);
  await exitWalkthrough(page);
  await expect(list).toHaveCount(0);
});

test('ordinary selection and an auxiliary construction retain Solution, camera and deliberate disclosure', async ({ page }) => {
  await fillAngleLines(page);
  await openWalkthrough(page);
  await next(page).click();
  await card(page).getByRole('button', { name: 'Показать ответ', exact: true }).click();
  const reading = await card(page).boundingBox();
  const drawing = await page.locator('.viewport canvas').boundingBox();
  const count = await counter(page).textContent();
  const answer = await card(page).locator('.answer__value').textContent();
  const anchors = await pointLabelAnchors(page);
  const a = anchors.find((point) => point.id === 'A')!;
  const c1 = anchors.find((point) => point.id === 'C1')!;
  expect(a).toBeDefined();
  expect(c1).toBeDefined();
  await page.mouse.click(drawing!.x + a.x, drawing!.y + a.y);
  await expect(page.getByRole('tab', { name: 'Решение', exact: true })).toHaveAttribute('aria-selected', 'true');
  expect(await card(page).boundingBox()).toEqual(reading);
  expect(await page.locator('.viewport canvas').boundingBox()).toEqual(drawing);
  await expect(counter(page)).toHaveText(count!);
  await expect(card(page).locator('.answer__value')).toHaveText(answer!);
  // The vertices are pressed where the scene places them, not at their labels, which stand beside them.
  const spots = await pointCentres(page, ['A', 'C1']);
  await chooseDrawingTool(page, 'Построить отрезок — строить отрезки', { exact: true });
  for (const spot of spots) await clickScene(page, spot);
  await expect(page.getByRole('tab', { name: 'Решение', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(counter(page)).toHaveText(count!);
  await expect(card(page).locator('.answer__value')).toHaveText(answer!);
  expect(await page.locator('.viewport canvas').boundingBox()).toEqual(drawing);
  await expect(card(page).getByTestId('lesson-changes')).toContainText('AC₁');
  await openWorkPanel(page, 'construction');
  await expect(page.locator('.work-panel__step-context')).toContainText('Шаг 1 из');
  await expect(page.locator('.step-remote')).toBeVisible();
  await expect(page.getByTestId('strip-answer')).toHaveCount(0);
  await page.locator('.work-panel__step-context').getByRole('button', { name: 'Открыть решение', exact: true }).click();
  await expect(counter(page)).toHaveText(count!);
  await expect(card(page).locator('.answer__value')).toHaveText(answer!);
  await page.locator('.topbar__history').getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(card(page).getByTestId('lesson-changes')).toHaveCount(0);
  await expect(counter(page)).toHaveText(count!);
});
