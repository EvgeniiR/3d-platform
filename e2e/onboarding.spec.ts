import {
  chooseDrawingTool,
  chooseWalkthroughAction,
  drawingTools,
  openTaskFields,
  canvas,
  chooseTaughtValue,
  libraryDialog,
  nextFrames,
  openMoreViewSettings,
  touchDrag,
  useCoarsePointer,
  viewMenuButton,
  waitForSavedDraft,
  waitForScene,
  waitForStoredWork,
} from './helpers';
import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { buildSection, expectCardFits, targetPoint } from './practiceRoute';
import { mkdirSync, writeFileSync } from 'node:fs';

const guide = (page: Page) => page.getByRole('region', { name: 'Практическое знакомство' });
const click = (page: Page, name: string, touch = false) =>
  touch ? page.getByRole('button', { name, exact: true }).tap() : page.getByRole('button', { name, exact: true }).click();
async function start(page: Page, url = '/') {
  await page.goto(url);
  await waitForScene(page, false);
  await click(page, 'Начать знакомство');
  await expect(guide(page)).toBeVisible();
}
async function chooseFigure(page: Page, touch = false) {
  await expectCardFits(page);
  await click(page, 'Изменить фигуру', touch);
  await expectCardFits(page);
  await chooseTaughtValue(page, 'Заготовка фигуры', 'box');
  await expect(guide(page)).toHaveAttribute('data-phase', '1');
}
async function drawDiagonal(page: Page, touch = false) {
  await chooseFigure(page, touch);
  await expectCardFits(page);
  await chooseDrawingTool(page, /^Построить отрезок/, { tap: touch });
  await targetPoint(page, touch, 'p:A');
  await expect(page.locator('.practice-callout')).toContainText('Первый конец отмечен');
  await targetPoint(page, touch, 'p:B1');
  await expect(guide(page)).toHaveAttribute('data-phase', '2');
}
const library = (page: Page) => libraryDialog(page);
/** The closing chapter: the collection, one exercise of the teacher's choosing, the board. */
async function openLibraryTask(page: Page, touch = false): Promise<{ title: string; kind: string }> {
  await expectLibraryInHeader(page, touch);
  await click(page, 'Библиотека', touch);
  await expect(library(page).locator('.practice-window-note')).toContainText('Нажмите любую карточку');
  const card = library(page).locator('.tasks-results .library-item').first();
  const title = (await card.locator('.library-item__title').innerText()).trim();
  const kind = (await card.locator('.tasks-eyebrow').innerText()).split('·')[0].trim();
  if (touch) await card.tap();
  else await card.click();
  await expect(library(page).locator('.practice-window-note')).toContainText('Нажмите «Открыть копию»');
  // One cue at a time: the marked cards give way to the ring on the action.
  await expect(library(page).locator('.tasks-browser__list')).not.toHaveClass(/practice-region/);
  await click(page, 'Открыть копию', touch);
  await expect(guide(page)).toHaveAttribute('data-phase', '19');
  return { title, kind };
}
/** The last chapter: the exercise from the taskbook is solved in its own column. */
async function solveTask(page: Page, touch = false) {
  await expectCardFits(page);
  await click(page, 'Разбор решения', touch);
  await expect(guide(page)).toHaveAttribute('data-phase', '20');
  await expectCardFits(page);
  await click(page, 'Показать первый шаг', touch);
  await expect(guide(page)).toHaveAttribute('data-phase', '21');
  await expectCardFits(page);
  await click(page, 'Показать ответ', touch);
  await expect(guide(page)).toHaveAttribute('data-phase', 'complete');
  // The lesson ends inside the walkthrough: it stays open and the answer stays on view.
  await expect(page.getByTestId('walkthrough')).toBeVisible();
  await expect(page.getByTestId('walkthrough-answer').locator('.answer__value')).toBeVisible();
  await expectCardFits(page);
}
async function finishViews(page: Page, touch = false) {
  // The figure lays itself out and folds back inside the section chapters: the net shown as a movement.
  await buildSection(page, touch);
  await expect(guide(page)).toHaveAttribute('data-phase', '10');
  await expectCardFits(page);
  await click(page, 'Развёртка', touch);
  await expect(guide(page)).toHaveAttribute('data-phase', '11');
  await expectCardFits(page);
  await click(page, 'Проекция', touch);
  await expectCardFits(page);
  await chooseTaughtValue(page, 'Относительно чего строить чертёж', 'v:A');
  await expect(guide(page)).toHaveAttribute('data-phase', '13');
  // The same list again, now for the face: the drawing flattens into it.
  await expectCardFits(page);
  await chooseTaughtValue(page, 'Относительно чего строить чертёж', 'f:A,A1,B1,B');
  await expect(guide(page)).toHaveAttribute('data-phase', '14');
  await expectCardFits(page);
  await click(page, 'Фигура', touch);
  await click(page, 'Вид', touch);
  await click(page, 'Каркас', touch);
  await expect(guide(page)).toHaveAttribute('data-phase', '16');
  if (touch) {
    await click(page, 'Вид', touch);
    await expect(page.locator('.display-settings')).toHaveCount(0);
    await click(page, 'Вид', touch);
  }
  await click(page, 'По умолчанию', touch);
  await expect(guide(page)).toHaveAttribute('data-phase', '17');
  await expectCardFits(page);
}
async function finishPractice(page: Page, touch = false): Promise<{ title: string; kind: string }> {
  await finishViews(page, touch);
  const chosen = await openLibraryTask(page, touch);
  await solveTask(page, touch);
  await expect(page.locator('.scene-readout__name')).toHaveCount(0);
  return chosen;
}
for (const width of [1280, 1920])
  test(`guided appearance keeps keyboard focus on the enabled command at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1080 });
    await start(page);
    await drawDiagonal(page);
    await buildSection(page);
    await click(page, 'Развёртка');
    await click(page, 'Проекция');
    const basis = page.getByLabel('Относительно чего строить чертёж');
    await basis.selectOption('v:A');
    await basis.selectOption('f:A,A1,B1,B');
    await click(page, 'Фигура');
    await expect(guide(page)).toHaveAttribute('data-phase', '15');
    const trigger = viewMenuButton(page);
    const menu = page.locator('.popover__panel');
    const wireframe = menu.locator('[data-practice-target="wireframe"]');
    const normal = menu.locator('[data-practice-target="normal"]');
    // Reach the opener through native Tab from the just-used Figure tab.
    for (let count = 0; count < 30 && !(await trigger.evaluate((node) => node === document.activeElement)); count++)
      await page.keyboard.press('Tab');
    await expect(trigger).toBeFocused();
    await page.keyboard.press('Tab');
    const successor = await page.locator(':focus').elementHandle();
    await page.keyboard.press('Shift+Tab');
    await expect(trigger).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(normal).toHaveAttribute('inert', '');
    await expect(wireframe).toBeFocused();
    const evidence = '.runs/walkthrough/2026-09-13-school-methods-ui/popover-focus-recovery';
    mkdirSync(evidence, { recursive: true });
    await page.waitForSelector('.viewport canvas');
    await nextFrames(page);
    await page.screenshot({ path: `${evidence}/guide-${width}-wireframe-focused.png` });
    await page.keyboard.press('Shift+Tab');
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
    await page.keyboard.press('Space');
    await expect(wireframe).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(menu).toBeHidden();
    expect(await page.evaluate((node) => node === document.activeElement, successor)).toBe(true);
    await page.keyboard.press('Shift+Tab');
    await expect(trigger).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(wireframe).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(guide(page)).toHaveAttribute('data-phase', '16');
    await expect(wireframe).toHaveAttribute('inert', '');
    await expect(normal).toBeFocused();
    await nextFrames(page);
    await page.screenshot({ path: `${evidence}/guide-${width}-normal-focused.png` });
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
    await page.keyboard.press('Space');
    await expect(normal).toBeFocused();
    // An intentional move to Help must win over the panel's pending focus repair.
    await click(page, 'Справка');
    await expect(menu).toBeHidden();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    for (let count = 0; count < 30 && !(await trigger.evaluate((node) => node === document.activeElement)); count++)
      await page.keyboard.press('Tab');
    await expect(trigger).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(normal).toBeFocused();
    await page.keyboard.press('Space');
    await expect(guide(page)).toHaveAttribute('data-phase', '17');
    // The finished chapter takes its own opener with it, so the keyboard moves to the next one.
    await expect(menu).toBeHidden();
    await expect(page.locator('.practice-topbar [data-practice-target="library"]')).toBeFocused();
    await nextFrames(page);
    await page.screenshot({ path: `${evidence}/guide-${width}-appearance-done.png` });
    writeFileSync(
      `${evidence}/guide-${width}.json`,
      JSON.stringify(
        {
          profile: await page.evaluate(() => ({
            width: innerWidth,
            height: innerHeight,
            dpr: devicePixelRatio,
            coarse: matchMedia('(pointer: coarse)').matches,
            noHover: matchMedia('(hover: none)').matches,
            touchPoints: navigator.maxTouchPoints,
          })),
          nativeEntryAndExit: true,
          initialGatedFocus: 'Каркас',
          advancedGatedFocus: 'По умолчанию',
          helpFocusRetained: true,
          chapterEndTriggerFocus: true,
        },
        null,
        2,
      ),
    );
  });
for (const width of [1280, 1920]) {
  test(`interface practice carries the chosen exercise and observed views at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1080 });
    await start(page);
    const height = (await guide(page).boundingBox())!.height;
    await drawDiagonal(page);
    const chosen = await finishPractice(page);
    expect(height).toBeLessThan(width <= 1400 ? 180 : 1100);
    await click(page, 'Открыть задачу в рабочей области');
    await expect(page.getByRole('button', { name: 'Сохранить', exact: true })).toBeVisible();
    await waitForStoredWork(page);
    await page.reload();
    await waitForScene(page, false);
    await expect(guide(page)).toHaveCount(0);
    await expect(page.locator('.practice-target,.practice-unavailable,.practice-point-target')).toHaveCount(0);
    await expect(page.locator('.column--right')).toHaveCount(1);
    await expect(page.getByLabel('Название задачи')).toHaveAttribute('placeholder', chosen.title);
    await openTaskFields(page);
    await expect(page.getByLabel('Что найти').locator('option:checked')).toHaveText(chosen.kind);
    await click(page, 'Вид');
    await openMoreViewSettings(page);
    await expect(page.getByRole('button', { name: 'По умолчанию', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Чистый чертёж', exact: true })).toHaveAttribute('aria-pressed', 'false');
    for (const name of ['Названия вершин', 'Невидимые линии — штриховые', 'Заливка поверхностей', 'Оси', 'Сетка']) {
      await expect(page.getByRole('checkbox', { name, exact: true })).toBeChecked();
    }
    await expect(page.getByRole('checkbox', { name: 'Координаты', exact: true })).not.toBeChecked();
  });
}
test('ordinary work and history survive restricted practice, help, resume, restart and reload', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await page.getByLabel('Название задачи').fill('Retained teacher lesson');
  await click(page, 'Справка');
  await click(page, 'Начать знакомство');
  await drawDiagonal(page);
  for (const key of ['Control+z', 'Control+s', 'Delete', 'F10', '2']) await page.keyboard.press(key);
  await expect(guide(page)).toHaveAttribute('data-phase', '2');
  await click(page, 'Справка');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Escape');
  await expect(guide(page)).toHaveAttribute('data-phase', '2');
  await click(page, 'Справка');
  const help = page.getByRole('dialog', { name: 'Как работать с площадкой' });
  await help.getByRole('button', { name: 'Выйти из обучения', exact: true }).click();
  await expect(page.getByLabel('Название задачи')).toHaveValue('Retained teacher lesson');
  await expect(page.getByRole('button', { name: 'Отменить', exact: true })).toBeEnabled();
  await click(page, 'Справка');
  await click(page, 'Продолжить знакомство');
  await expect(guide(page)).toHaveAttribute('data-phase', '2');
  await guide(page).getByRole('button', { name: 'Начать заново' }).click();
  const confirm = page.getByRole('dialog');
  await expect(confirm).not.toContainText('вернёт всё обратно');
  await confirm.getByRole('button', { name: 'Выйти из обучения', exact: true }).click();
  await expect(page.getByLabel('Название задачи')).toHaveValue('Retained teacher lesson');
  await click(page, 'Справка');
  await click(page, 'Продолжить знакомство');
  await expect(guide(page)).toHaveAttribute('data-phase', '2');
  await guide(page).getByRole('button', { name: 'Начать заново' }).click();
  await confirm.getByRole('button', { name: 'Начать заново' }).click();
  await expect(guide(page)).toHaveAttribute('data-phase', '0');
  expect(await page.locator('.viewport canvas').count()).toBe(1);
  await page.reload();
  await waitForScene(page, false);
  await expect(page.getByLabel('Название задачи')).toHaveValue('Retained teacher lesson');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
test('the coach replaces unrelated task controls and keeps the actual drawing action reachable', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await start(page);
  await chooseFigure(page);
  await expect(page.locator('.column--right')).toHaveCount(0);
  await expect(page.getByText('Формула и метод', { exact: true })).toHaveCount(0);
  const pointTool = (await drawingTools(page)).locator('.tool[aria-label^="Поставить точку"]');
  await expect(pointTool).toHaveAttribute('inert', '');
  await chooseDrawingTool(page, /^Построить отрезок/);
  await targetPoint(page);
  await expect(page.locator('.practice-callout')).toContainText('Первый конец отмечен');
  await click(page, 'Справка');
  await expect(page.getByRole('dialog', { name: 'Как работать с площадкой' })).toBeVisible();
});
async function expectLibraryInHeader(page: Page, coarse: boolean) {
  const header = page.locator('.practice-topbar');
  const button = header.getByRole('button', { name: 'Библиотека', exact: true });
  await expect(button.locator('.button-icon')).toBeVisible();
  const bounds = (await button.boundingBox())!;
  const bar = (await header.boundingBox())!;
  const instructions = (await guide(page).boundingBox())!;
  expect(bounds.height).toBeGreaterThanOrEqual(coarse ? 48 : 40);
  expect(bounds.y).toBeGreaterThanOrEqual(bar.y);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(bar.y + bar.height);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(instructions.y);
}
for (const { width, height, coarse } of [
  { width: 1920, height: 1080, coarse: false },
  { width: 1920, height: 1080, coarse: true },
  { width: 1024, height: 768, coarse: true },
  { width: 1280, height: 1080, coarse: true },
  { width: 1366, height: 768, coarse: true },
  { width: 768, height: 900, coarse: true },
  { width: 600, height: 850, coarse: false },
])
  test.describe(`practice header ${width}×${height}, coarse=${coarse}`, () => {
    test.use({ hasTouch: coarse });
    test('the header identifies training and offers a direct exit above the instructions', async ({ page }) => {
      if (coarse) await useCoarsePointer(page);
      await page.setViewportSize({ width, height });
      await page.goto('/');
      await waitForScene(page, false);
      await click(page, 'Начать знакомство', coarse);
      await expect(guide(page)).toBeVisible();
      await expectLibraryInHeader(page, coarse);
      await expectCardFits(page);
      const header = page.locator('.practice-topbar');
      await expect(header).toContainText('Режим обучения');
      const exit = header.getByRole('button', { name: 'Выйти из обучения', exact: true });
      await expect(exit).toBeInViewport({ ratio: 1 });
      expect((await exit.boundingBox())!.height).toBeGreaterThanOrEqual(coarse ? 48 : 40);
      if (coarse) await exit.tap();
      else await exit.click();
      await expect(guide(page)).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Сохранить', exact: true })).toBeVisible();
    });
  });
test('a step offering a list marks the one option it accepts and clears the mark afterwards', async ({ page }) => {
  await start(page);
  const template = page.getByLabel('Заготовка фигуры');
  await click(page, 'Изменить фигуру');
  await expect(page.locator('select[aria-label="Заготовка фигуры"]')).toHaveCount(1);
  await expect(page.locator('.taught-select')).toHaveCount(0);
  await expect(template.locator('option[data-practice-wanted]')).toHaveText('Прямоугольный параллелепипед');
  await expect(template.locator('option[data-practice-wanted]')).toHaveCSS('font-weight', '700');
  expect(await template.locator('option[data-practice-wanted]').evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(
    'rgba(0, 0, 0, 0)',
  );
  await template.selectOption('box');
  await expect(page.locator('option[data-practice-wanted]')).toHaveCount(0);
  await chooseDrawingTool(page, /^Построить отрезок/);
  await targetPoint(page);
  await targetPoint(page);
  await buildSection(page);
  await click(page, 'Развёртка');
  await click(page, 'Проекция');
  const base = page.getByLabel('Относительно чего строить чертёж');
  await expect(base.locator('option[data-practice-wanted]')).toHaveText('A');
  const options = await base.evaluate((element: HTMLSelectElement) =>
    [...element.options].map((option) => ({
      text: option.text,
      wanted: option.dataset.practiceWanted === 'true',
      enabled: !option.disabled,
      chosen: option.value === element.value,
    })),
  );
  expect(options.filter((option) => option.wanted).map((option) => option.text)).toEqual(['A']);
  // Only the taught choice and the current one answer; the marked one is not merely enabled.
  expect(options.filter((option) => option.enabled && !option.wanted && !option.chosen)).toEqual([]);
  expect(options.filter((option) => !option.enabled).length).toBeGreaterThan(0);
  await base.selectOption('v:A');
  await expect(guide(page)).toHaveAttribute('data-phase', '13');
  // The same field carries the next step: now the face the flat drawing is built from.
  await expect(base.locator('option[data-practice-wanted]')).toHaveText('AA₁B₁B');
  await base.selectOption('f:A,A1,B1,B');
  await expect(guide(page)).toHaveAttribute('data-phase', '14');
  await expect(page.locator('option[data-practice-wanted]')).toHaveCount(0);
});
test('the taskbook chapter opens ready exercises and keeps its detours closed', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await start(page);
  const opener = page.locator('.practice-topbar [data-practice-target="library"]');
  await expect(opener).toHaveAttribute('inert', '');
  await drawDiagonal(page);
  await finishViews(page);
  await expect(opener).not.toHaveAttribute('inert', '');
  await expect(opener).toHaveClass(/practice-target/);
  await click(page, 'Библиотека');
  // Choosing has no single next control, so the cards to choose from carry the mark.
  await expect(library(page).locator('.tasks-browser__list')).toHaveClass(/practice-region/);
  // The window owns the step while it is open; the card behind it does not repeat it.
  await expect(page.locator('.practice-callout')).toHaveCount(0);
  await expect(page.locator('.practice-window-note')).toHaveCount(1);
  await expect(library(page).locator('.tasks-tabs > button[aria-selected="true"]')).toHaveText('Задачник');
  await expect(library(page).locator('.tasks-source button[aria-pressed="true"]')).toContainText('Готовые задачи');
  await expect(library(page).locator('.tasks-tabs > button[aria-selected="true"]')).not.toHaveAttribute('inert', '');
  for (const away of [
    '.tasks-tabs > button[aria-selected="false"]',
    '.tasks-source button[aria-pressed="false"]',
    '.tasks-footer button',
  ]) {
    const closed = library(page).locator(away);
    expect(await closed.count()).toBeGreaterThan(0);
    for (const control of await closed.all()) await expect(control).toHaveAttribute('inert', '');
  }
  const exit = library(page).getByRole('button', { name: 'Выйти из обучения', exact: true });
  await exit.click();
  await expect(guide(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Сохранить', exact: true })).toBeVisible();
  await click(page, 'Справка');
  await click(page, 'Продолжить знакомство');
  await expect(library(page)).toBeVisible();
  await expect(exit).toBeFocused();
  // Closing the collection without a choice returns the chapter to its own opening action.
  await library(page).getByRole('button', { name: 'К чертежу', exact: true }).click();
  await expect(page.locator('.practice-callout')).toHaveAttribute('data-subaction', '18:library:');
  await expect(page.locator('.practice-callout')).toContainText('Нажмите «Библиотека»');
  await expect(opener).toHaveClass(/practice-target/);
  const chosen = await openLibraryTask(page);
  await expect(page.locator('.practice-region')).toHaveCount(0);
  // The closing chapter is pressed inside «Задача», so the column comes back for
  // it — and keeps it afterwards, with the walkthrough still open over the solved exercise.
  await expect(page.locator('.column--right')).toHaveCount(1);
  await solveTask(page);
  await expect(page.locator('.column--right')).toHaveCount(1);
  await click(page, 'Открыть задачу в рабочей области');
  await expect(page.getByLabel('Название задачи')).toHaveAttribute('placeholder', chosen.title);
  await openTaskFields(page);
  await expect(page.getByLabel('Что найти').locator('option:checked')).toHaveText(chosen.kind);
});
test('a teacher with work of their own can take the chosen exercise through the ordinary question', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await waitForScene(page);
  await page.getByLabel('Название задачи').fill('Урок до знакомства');
  await waitForSavedDraft(page, 'Урок до знакомства');
  await click(page, 'Справка');
  await click(page, 'Начать знакомство');
  await drawDiagonal(page);
  const chosen = await finishPractice(page);
  await expect(guide(page)).toContainText('осталась на месте');
  // Stepping back from the question keeps both the teacher's work and the finished lesson,
  // so the exercise they chose is not lost with the answer they did not give.
  await click(page, 'Взять эту задачу в работу');
  await page
    .getByRole('dialog', { name: 'Открыть другую задачу?' })
    .getByRole('button', { name: 'Оставить текущую работу', exact: true })
    .click();
  await expect(page.getByLabel('Название задачи')).toHaveValue('Урок до знакомства');
  await click(page, 'Справка');
  await click(page, 'Продолжить знакомство');
  await expect(guide(page)).toHaveAttribute('data-phase', 'complete');
  await click(page, 'Взять эту задачу в работу');
  await page.getByRole('dialog', { name: 'Открыть другую задачу?' }).getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expect(page.getByLabel('Название задачи')).toHaveAttribute('placeholder', chosen.title);
  await openTaskFields(page);
  await expect(page.getByLabel('Что найти').locator('option:checked')).toHaveText(chosen.kind);
  // The replaced lesson waits where the platform's own dialog promised it would.
  await click(page, 'Библиотека');
  const library = libraryDialog(page);
  await library.getByRole('tab', { name: 'Мои задачи', exact: true }).click();
  await library.getByRole('tab', { name: /^Недавние замены/ }).click();
  await expect(library.locator('.scenes-section')).toContainText('Урок до знакомства');
});
test('completion action keeps every word inside its compact button', async ({ page }) => {
  await start(page);
  await drawDiagonal(page);
  await finishPractice(page);
  const action = page.getByRole('button', { name: 'Открыть задачу в рабочей области', exact: true });
  for (const width of [768, 900, 1024, 1280, 1399, 1920]) {
    await page.setViewportSize({ width, height: width <= 1024 ? 768 : 1080 });
    await nextFrames(page, 2);
    await expect(action).toBeVisible();
    const bounds = await action.evaluate((el) => {
      const button = el.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      return {
        button: { left: button.left, right: button.right, top: button.top, bottom: button.bottom },
        text: [...range.getClientRects()].map((r) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom })),
      };
    });
    expect(bounds.button.left).toBeGreaterThanOrEqual(0);
    expect(bounds.button.right).toBeLessThanOrEqual(width);
    for (const rect of bounds.text) {
      expect(rect.left).toBeGreaterThanOrEqual(bounds.button.left);
      expect(rect.right).toBeLessThanOrEqual(bounds.button.right);
      expect(rect.top).toBeGreaterThanOrEqual(bounds.button.top);
      expect(rect.bottom).toBeLessThanOrEqual(bounds.button.bottom);
    }
  }
  await action.click();
  await expect(guide(page)).toHaveCount(0);
});
test('blocked draft storage keeps ordinary work distinct', async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
  });
  await start(page);
  await drawDiagonal(page);
  await expect(page.locator('.practice-storage')).toContainText('Перезагрузка может удалить изменения');
  await click(page, 'Выйти из обучения');
  await expect(page.locator('.column--left')).toContainText('Пока ничего не построено');
});
test('undismissed meaningful restored work and incoming copies suppress automatic welcome', async ({ page, browser }) => {
  await page.goto('/');
  await waitForScene(page);
  await page.getByLabel('Название задачи').fill('Meaningful recovered work');
  await waitForStoredWork(page);
  await page.evaluate(() => localStorage.removeItem('stereometry.help-welcome.dismissed'));
  await page.reload();
  await waitForScene(page, false);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByLabel('Название задачи')).toHaveValue('Meaningful recovered work');
  await click(page, 'Поделиться');
  await click(page, 'Создать ссылку');
  const link = await page.getByRole('dialog').locator('input[readonly]').inputValue();
  const context = await browser.newContext();
  const incoming = await context.newPage();
  await incoming.goto(link);
  await waitForScene(incoming, false);
  await expect(incoming.getByRole('dialog', { name: 'Знакомство с площадкой' })).toHaveCount(0);
  expect(await incoming.evaluate(() => localStorage.getItem('stereometry.help-welcome.dismissed'))).toBeNull();
  await context.close();
});
test.describe('coarse touch interface practice', () => {
  test.use({ hasTouch: true });
  test.describe('portrait phone', () => {
    test.use({ isMobile: true });

    for (const viewport of [
      { width: 360, height: 800 },
      { width: 390, height: 844 },
      { width: 412, height: 839 },
      { width: 600, height: 900 },
    ]) {
      test(`both diagonal endpoints remain tappable at ${viewport.width} × ${viewport.height}`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await start(page);
        await chooseFigure(page, true);
        await chooseDrawingTool(page, /^Построить отрезок/, { tap: true });
        const view = canvas(page);
        const frame = (await view.boundingBox())!;
        const cancel = page.getByRole('button', { name: 'Отменить отрезок', exact: true });
        const instruction = guide(page).locator('.practice-callout');

        await targetPoint(page, true, 'p:A');
        await expect(instruction).toHaveAttribute('data-subaction', '1:endpoint:A');
        await expect(cancel).toBeInViewport({ ratio: 1 });
        const cancelBox = (await cancel.boundingBox())!;
        expect(cancelBox.y).toBeGreaterThanOrEqual(frame.y + frame.height);
        expect(cancelBox.height).toBeGreaterThanOrEqual(48);
        expect(await view.boundingBox()).toEqual(frame);
        await cancel.tap();
        await expect(instruction).toHaveAttribute('data-subaction', '1:endpoint:');

        await targetPoint(page, true, 'p:A');
        await targetPoint(page, true, 'p:B1');
        await expect(guide(page)).toHaveAttribute('data-phase', '2');
        await expect(cancel).toHaveCount(0);
      });
    }

    test('a phone can complete the introduction with only touch', async ({ page }) => {
      await page.setViewportSize({ width: 412, height: 839 });
      await start(page);
      await drawDiagonal(page, true);
      await finishPractice(page, true);
    });

    test('every canvas target can be chosen by name on a phone', async ({ page }) => {
      await page.setViewportSize({ width: 412, height: 839 });
      await start(page);
      await chooseFigure(page, true);
      const tool = (name: RegExp) => chooseDrawingTool(page, name, { tap: true });
      const nameObject = async (name: string) => {
        const button = guide(page).getByRole('button', { name: `Выбрать ${name} по имени`, exact: true });
        await expect(button).toBeInViewport({ ratio: 1 });
        await expectCardFits(page);
        await button.tap();
      };

      await tool(/^Построить отрезок/);
      await nameObject('A');
      await nameObject('B₁');
      await tool(/^Выбрать/);
      await nameObject('BB₁');
      await click(page, 'Добавить середину', true);
      await tool(/^Построить отрезок/);
      await nameObject('A');
      await nameObject('M');
      await tool(/^Разложить фигуру на плоскость/);
      await tool(/^Сложить фигуру обратно/);
      await tool(/^Выбрать/);
      await nameObject('AM');
      await click(page, 'Построить точку пересечения с другой прямой…', true);
      await nameObject('A₁B₁');
      await tool(/^Построить отрезок/);
      await nameObject('D₁');
      await nameObject('N');
      await tool(/^Выбрать/);
      await nameObject('AM');
      await click(page, 'Построить сечение через эту прямую и точку…', true);
      await nameObject('D₁');
      await expect(guide(page)).toHaveAttribute('data-phase', '10');
      await expect(page.locator('.capture-bar')).toHaveCount(0);
    });
  });

  /**
   * The narrowest screen the guidance is drawn for, walked from the first press to the
   * last. The card's height there is fixed by its row and its text is not, so a sentence
   * one line too long is simply cut in half — and the half that goes is usually the one
   * that says what to press. Every step measures its own card on the way through
   * (`expectCardFits`), because the layout spec measures one step of one chapter and two
   * clipped cards lived through that for a whole feature.
   */
  test('every card of the lesson fits on the narrowest screen', async ({ page }) => {
    await useCoarsePointer(page);
    await page.setViewportSize({ width: 768, height: 900 });
    await start(page);
    await drawDiagonal(page, true);
    await finishPractice(page, true);
  });
  test('all scene, view and list choices are made by touch alone', async ({ page }) => {
    await useCoarsePointer(page);
    await page.setViewportSize({ width: 1024, height: 768 });
    await start(page);
    await drawDiagonal(page, true);
    await finishPractice(page, true);
    const heights = await guide(page)
      .locator('button:visible')
      .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
    expect(heights.every((height) => height >= 48)).toBe(true);
    // The lesson's own list belongs to the step that teaches a value; no step, no list.
    await expect(page.locator('.taught-select')).toHaveCount(0);
  });
  test('named object choices keep the section lesson on its actual construction steps', async ({ page }) => {
    await useCoarsePointer(page);
    await page.setViewportSize({ width: 1024, height: 768 });
    await start(page);
    await drawDiagonal(page, true);
    // Exercise the explicit alternative even when a verified ring is available.
    // Endpoints and the second line of the intersection still use native ring-centre taps.
    await buildSection(page, true, 'name');
    await expect(guide(page)).toHaveAttribute('data-phase', '10');
    await expect(page.locator('.capture-bar')).toHaveCount(0);
  });
  /**
   * The defect this replaces: a system-drawn list carries neither the colour of an option
   * nor a legible refusal, so on a tablet the taught value was unmarked and the values the
   * step declines looked exactly like it. The properties are checked over every row of the
   * list rather than over the one row the mark is expected on.
   */
  test('the field draws its own list, marks the taught value and lets nothing else answer', async ({ page }) => {
    await useCoarsePointer(page);
    await page.setViewportSize({ width: 1024, height: 768 });
    await start(page);
    await click(page, 'Изменить фигуру', true);
    await expect(page.locator('select[aria-label="Заготовка фигуры"]')).toHaveCount(0);
    await page.getByLabel('Заготовка фигуры').tap();
    const rows = page.locator('.taught-select__option');
    const taught = page.locator('.taught-select__option[data-practice-choice="taught"]');
    // The lesson takes no value away: the templates it refuses are still in the list.
    const labels = await rows.evaluateAll((items) => items.map((item) => item.textContent?.trim() ?? ''));
    for (const title of ['Куб', 'Правильный тетраэдр', 'Правильная пирамида', 'Цилиндр'])
      expect(labels.some((label) => label.startsWith(title))).toBe(true);
    await expect(taught).toContainText('Прямоугольный параллелепипед');
    await expect(taught).toHaveCSS('font-weight', '700');
    const marked = await taught.evaluate((el) => getComputedStyle(el).backgroundColor);
    const plain = await rows.last().evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(marked).not.toBe(plain);
    const list = await rows.evaluateAll((items) =>
      items.map((item) => ({
        role: item.dataset.practiceChoice ?? null,
        inert: item.hasAttribute('inert'),
        opacity: Number(getComputedStyle(item).opacity),
        height: item.getBoundingClientRect().height,
      })),
    );
    expect(list.every((row) => row.height >= 44)).toBe(true);
    // What a teacher can reach is what the step answers; the rest are visibly withheld.
    expect(
      list
        .filter((row) => !row.inert)
        .map((row) => row.role)
        .sort(),
    ).toEqual(['current', 'taught']);
    expect(list.filter((row) => row.inert).every((row) => row.role === null && row.opacity < 0.6)).toBe(true);
    await taught.tap();
    await expect(guide(page)).toHaveAttribute('data-phase', '1');
  });
  test('the drawing basis is chosen in the same list, which keeps its groups and steps aside afterwards', async ({ page }) => {
    await useCoarsePointer(page);
    await page.setViewportSize({ width: 1024, height: 768 });
    await start(page);
    await drawDiagonal(page, true);
    await buildSection(page, true);
    await click(page, 'Развёртка', true);
    await click(page, 'Проекция', true);
    await page.getByLabel('Относительно чего строить чертёж').tap();
    await expect(page.locator('.taught-select__group[aria-label="Вершины"]')).toHaveCount(1);
    const taught = page.locator('.taught-select__option[data-practice-choice="taught"]');
    await expect(taught).toHaveText(/^A/);
    const answering = await page
      .locator('.taught-select__option:not([inert])')
      .evaluateAll((items) => items.map((item) => item.dataset.practiceChoice ?? null));
    expect(answering).toContain('taught');
    expect(answering.every((role) => role !== null)).toBe(true);
    await taught.tap();
    await expect(guide(page)).toHaveAttribute('data-phase', '13');
    // The same field answers twice: the next step teaches the face, and the list marks it.
    await page.getByLabel('Относительно чего строить чертёж').tap();
    await expect(page.locator('.taught-select__group[aria-label="Грани"]')).toHaveCount(1);
    await expect(taught).toHaveText('AA₁B₁B');
    await taught.tap();
    await expect(guide(page)).toHaveAttribute('data-phase', '14');
    // The chapter is over: the field is the ordinary one again, with the browser's own list.
    await expect(page.locator('select[aria-label="Относительно чего строить чертёж"]')).toHaveCount(1);
    await expect(page.locator('.taught-select')).toHaveCount(0);
  });
  test('wrong taps and hover make no construction promise; camera drags work before and after a pending endpoint', async ({ page }) => {
    await useCoarsePointer(page);
    await start(page);
    await chooseFigure(page, true);
    await chooseDrawingTool(page, /^Построить отрезок/, { tap: true });
    const view = canvas(page);
    const box = (await view.boundingBox())!;
    for (const pending of [false, true]) {
      if (pending) await targetPoint(page, true);
      for (const spot of [
        [0.5, 0.5],
        [0.65, 0.7],
      ]) {
        await page.mouse.move(box.x + box.width * spot[0], box.y + box.height * spot[1]);
        await nextFrames(page, 2);
        await expect(page.locator('.scene-label--preview')).toHaveCount(0);
        await page.touchscreen.tap(box.x + box.width * spot[0], box.y + box.height * spot[1]);
        await expect(guide(page)).toHaveAttribute('data-phase', '1');
      }
      for (const source of ['vertex', 'face'])
        for (const [dx, dy] of [
          [45, 20],
          [-35, 30],
          [0, -35],
        ]) {
          const marker = (await page.locator('.practice-point-target').boundingBox())!;
          const from =
            source === 'vertex'
              ? { x: marker.x + marker.width / 2, y: marker.y + marker.height / 2 }
              : { x: box.x + box.width * 0.55, y: box.y + box.height * 0.55 };
          const before = await page.locator('[data-point-label="C"]').boundingBox();
          await touchDrag(page, from, dx, dy);
          await nextFrames(page, 3);
          const after = await page.locator('[data-point-label="C"]').boundingBox();
          expect(Math.abs(after!.x - before!.x) + Math.abs(after!.y - before!.y)).toBeGreaterThan(1);
          await expect(guide(page)).toHaveAttribute('data-phase', '1');
        }
      if (pending) await click(page, 'Отменить отрезок', true);
    }
    await targetPoint(page, true);
    await targetPoint(page, true);
    await expect(guide(page)).toHaveAttribute('data-phase', '2');
  });
});

test('a delayed named save acknowledges only ordinary work while its detached renderer is suspended', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await page.getByLabel('Название задачи').fill('Lesson before practice');
  await waitForSavedDraft(page, 'Lesson before practice');
  const position = await page.locator('.scene-label__name').filter({ hasText: /^A$/ }).boundingBox();
  await page.evaluate(() => {
    const original = document.querySelector('canvas');
    const check = window as unknown as { ordinaryFrames: number; releaseSave?: () => void };
    check.ordinaryFrames = 0;
    const clear = WebGL2RenderingContext.prototype.clear;
    WebGL2RenderingContext.prototype.clear = function (mask) {
      if (this.canvas === original) check.ordinaryFrames++;
      return clear.call(this, mask);
    };
    const descriptor = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'oncomplete')!;
    let delayed = false;
    Object.defineProperty(IDBTransaction.prototype, 'oncomplete', {
      ...descriptor,
      set(callback: (event: Event) => void) {
        const transaction = this as IDBTransaction;
        if (!delayed && transaction.mode === 'readwrite' && transaction.objectStoreNames.contains('scenes')) {
          delayed = true;
          descriptor.set!.call(this, (event: Event) => {
            check.releaseSave = () => callback.call(transaction, event);
          });
        } else descriptor.set!.call(this, callback);
      },
    });
  });
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  const save = page.getByRole('dialog', { name: 'Сохранить задачу', exact: true });
  await save.getByRole('textbox', { name: 'Название задачи' }).fill('Named lesson acknowledged later');
  await save.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect.poll(() => page.evaluate(() => Boolean((window as unknown as { releaseSave?: () => void }).releaseSave))).toBe(true);
  await save.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await page.getByRole('button', { name: 'Справка', exact: true }).click();
  await page.getByRole('button', { name: 'Начать знакомство', exact: true }).click();
  await drawDiagonal(page);
  const frames = await page.evaluate(() => (window as unknown as { ordinaryFrames: number }).ordinaryFrames);
  await nextFrames(page, 8);
  expect(await page.evaluate(() => (window as unknown as { ordinaryFrames: number }).ordinaryFrames)).toBe(frames);
  await page.evaluate(() => (window as unknown as { releaseSave: () => void }).releaseSave());
  await nextFrames(page, 3);
  await expect(page.locator('.practice-callout')).toContainText('Диагональ AB₁ проведена');
  await page.getByRole('button', { name: 'Выйти из обучения', exact: true }).click();
  await expect(page.getByLabel('Название задачи')).toHaveValue('Named lesson acknowledged later');
  await expect(page.locator('.viewport-labels')).not.toContainText('M');
  await expect(page.getByRole('button', { name: 'Отменить', exact: true })).toBeEnabled();
  await nextFrames(page, 3);
  const returned = await page.locator('.scene-label__name').filter({ hasText: /^A$/ }).boundingBox();
  expect(Math.abs(returned!.x - position!.x)).toBeLessThan(1);
  expect(Math.abs(returned!.y - position!.y)).toBeLessThan(1);
});

test('completion reference routes keep the finished example ready for ordinary work', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await start(page);
  await drawDiagonal(page);
  await finishPractice(page);
  await expect(page.locator('.display-settings')).toHaveCount(0);
  await expect(guide(page)).toContainText('В рабочей области задачу можно сохранить кнопкой «Сохранить»');
  for (const [link, topic] of [
    ['Как задать свою задачу →', 'Задать и решить задачу'],
    ['Что ещё строится на фигуре →', 'Построить и изменить'],
    ['Как сохранить и разобрать →', 'Сохранить и разобрать'],
  ]) {
    await guide(page).getByRole('button', { name: 'Что дальше?' }).click();
    await page.getByRole('button', { name: link, exact: true }).click();
    const help = page.getByRole('dialog', { name: 'Как работать с площадкой' });
    await expect(help.getByRole('tab', { selected: true })).toHaveAccessibleName(topic);
    await help.getByRole('button', { name: 'Закрыть', exact: true }).click();
    await expect(guide(page)).toHaveAttribute('data-phase', 'complete');
  }
  await click(page, 'Открыть задачу в рабочей области');
  await expect(page.locator('.practice-target,.practice-unavailable')).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Задача', exact: true })).toBeEnabled();
});

test('the lesson ends inside the solution walkthrough, which stays open with its answer', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await start(page);
  await drawDiagonal(page);
  await finishViews(page);
  await openLibraryTask(page);
  await click(page, 'Разбор решения');
  await click(page, 'Показать первый шаг');
  await expect(guide(page)).toHaveAttribute('data-phase', '21');
  await expect(page.getByRole('button', { name: 'Показать ответ', exact: true })).toHaveClass(/btn--primary/);
  await expect(page.getByRole('button', { name: /^Следующий шаг/ })).not.toHaveClass(/btn--primary/);
  await expect(page.getByTestId('walkthrough-answer').locator('.answer__value')).not.toBeVisible();
  // From the first step on the class goes through the solution in its own order.
  const walkthrough = page.getByTestId('walkthrough');
  await walkthrough.locator('[data-practice-target="solution-step"]').click();
  await expect(guide(page)).toHaveAttribute('data-phase', '21');
  await click(page, 'Показать ответ');
  await expect(guide(page)).toHaveAttribute('data-phase', 'complete');
  await expect(walkthrough).toBeVisible();
  await expect(page.getByTestId('walkthrough-answer').locator('.answer__value')).toBeVisible();
  const strip = guide(page);
  await expect(strip).toContainText('Знакомство завершено');
  await expect(strip.getByRole('button', { name: 'Открыть задачу в рабочей области' })).toBeVisible();
  await expect(strip.getByRole('button', { name: 'Что дальше?' })).toBeVisible();
  await expect(strip.getByRole('button', { name: 'Начать заново' })).toBeVisible();
  // The solution is still free to be read, left and entered again.
  await click(page, '‹ Шаг назад');
  await chooseWalkthroughAction(page, 'Вернуться к задаче', { exact: true });
  await expect(walkthrough).toHaveCount(0);
  await click(page, 'Разбор решения');
  await expect(walkthrough).toBeVisible();
  await expect(guide(page)).toHaveAttribute('data-phase', 'complete');
});
