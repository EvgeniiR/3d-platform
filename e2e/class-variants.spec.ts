import { openWorkPanel } from './helpers';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import {
  drawerSettled,
  openStatementEditor,
  openTaskbookPreview,
  openTaskbookTask,
  waitForScene,
  waitForStoredWork,
  openWalkthrough,
  walkthroughEntry,
  exitWalkthrough,
} from './helpers';

/**
 * «Варианты задачи» (problem variants): from the button in the task panel to the sheets the printer gets.
 *
 * The engine decides which tasks have variants and has its own tests; this spec follows one task whose
 * variants are plentiful (a regular pyramid with two lengths) through the dialog, one task that falls short
 * of thirty variants, and checks the print layout by emulating the printer's media rather than by opening
 * the browser's dialog.
 */

const PYRAMID = 'Правильная четырёхугольная пирамида: объём';
const SHORT_OF_THIRTY = 'Куб: расстояние от A до плоскости BDC₁';
const CUBE_ANGLE = 'Куб: угол между AC₁ и BD';

/** Thirty variants are thirty proof searches by the method of the document (about half a second each, cold): the wait names its own budget. */
const SEARCH_OF_THIRTY = 90_000;

const variantsButton = (page: Page) => page.getByRole('button', { name: 'Варианты задачи', exact: true });
const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'Варианты задачи', exact: true });
const countField = (page: Page) => dialogOf(page).getByLabel('Вариантов', { exact: true });
const printedCards = (page: Page) => page.locator('.print-root .class-card');
const printedNumbers = (page: Page) =>
  printedCards(page).evaluateAll((nodes) => nodes.map((node) => Number(node.getAttribute('data-variant'))));
const statements = async (page: Page) => {
  const dialog = dialogOf(page);
  for (const button of await dialog.getByRole('button', { name: /Условие и чертёж варианта/ }).all()) {
    if ((await button.getAttribute('aria-expanded')) === 'false') await button.click();
  }
  return dialog.locator('.class-variant__detail .class-card__statement').allTextContents();
};
async function configurePrinting(page: Page) {
  const configure = dialogOf(page).getByRole('button', { name: 'Настроить печать', exact: true });
  if (await configure.count()) await configure.click();
}
async function backToVariants(page: Page) {
  await dialogOf(page).getByRole('button', { name: 'Назад к вариантам', exact: true }).click();
}
async function printAndReturn(page: Page) {
  await configurePrinting(page);
  await dialogOf(page).getByRole('button', { name: 'Печать', exact: true }).click();
  await backToVariants(page);
}

test.beforeEach(async ({ page }) => {
  // The browser's print dialog is not under test (and a headless one has no window): count the calls instead.
  await page.addInitScript(() => {
    Reflect.set(window, '__prints', 0);
    window.print = () => {
      Reflect.set(window, '__prints', Number(Reflect.get(window, '__prints')) + 1);
    };
  });
  await page.goto('/');
  await waitForScene(page);
});

async function openDialog(page: Page) {
  await variantsButton(page).click();
  await expect(dialogOf(page)).toBeVisible();
  // These print/recovery scenarios deliberately request the teacher's answer key.
  await configurePrinting(page);
  await dialogOf(page).getByRole('button', { name: 'Карточки и ответы', exact: true }).click();
  await backToVariants(page);
  return dialogOf(page);
}

test('a teacher asks for variants and prints a card for each, then the answer key', async ({ page }) => {
  await openTaskbookTask(page, PYRAMID);
  await expect(variantsButton(page)).toBeVisible();
  await expect(variantsButton(page)).toBeEnabled();
  // Variants have their own preparation control, outside the primary solution row.
  const variants = page.locator('.task-variants');
  await expect(variants.getByRole('button', { name: 'Варианты задачи', exact: true })).toBeVisible();
  await expect(variants.locator('.hint')).toHaveCount(0);
  await expect.poll(async () => (await variantsButton(page).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(40);
  const panelBox = (await page.locator('.task-panel').boundingBox())!;
  const buttonBox = (await variantsButton(page).boundingBox())!;
  expect(buttonBox.x).toBeGreaterThanOrEqual(panelBox.x);
  expect(buttonBox.x + buttonBox.width).toBeLessThanOrEqual(panelBox.x + panelBox.width + 1);

  const dialog = await openDialog(page);
  await expect(countField(page)).toHaveValue('4');
  await expect(dialog.getByText('Подобрано вариантов: 4.')).toBeVisible();
  await expect(dialog.getByRole('progressbar')).toHaveCount(0);
  // Nothing in the dialog speaks of a class or of students, and there is no choice of how many cards.
  await expect(dialog).not.toContainText(/класс|ученик|парт/i);
  await expect(dialog.getByRole('button', { name: 'Карточек' })).toHaveCount(0);

  const cards = printedCards(page);
  await expect(cards).toHaveCount(4);
  expect(await printedNumbers(page)).toEqual([1, 2, 3, 4]);
  await expect(dialog.locator('.class-variants__preview .class-card')).toHaveCount(0);
  await statements(page);
  await expect(dialog.locator('.class-variants__preview .class-card')).toHaveCount(4);
  await expect(dialog.locator('.class-card').first()).toContainText('Вариант 1');
  await expect(dialog.locator('.class-card__figure').first()).toBeVisible();
  const print = dialog.getByRole('button', { name: 'Настроить печать', exact: true });
  await expect(print).toBeEnabled();
  expect((await print.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(40);

  // The sheets are not on the screen, whatever the dialog shows.
  await expect(page.locator('.print-root')).toBeHidden();

  // Invalid requested counts cannot print the previous set, including through browser printing.
  await countField(page).fill('0');
  await expect(countField(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(countField(page)).toHaveAccessibleDescription(/Число от.*Исправьте число вариантов перед печатью/s);
  await expect(print).toBeDisabled();
  await expect(page.locator('.print-root')).toHaveCount(0);
  await countField(page).fill('4');
  await expect(print).toBeEnabled();
  await expect(cards).toHaveCount(4);

  // Another number asks for a new search and as many cards.
  await countField(page).fill('12');
  await expect(cards).toHaveCount(12);
  await countField(page).fill('4');
  await expect(cards).toHaveCount(4);

  await configurePrinting(page);
  // The line for the name goes with its switch, in the preview and in the print root alike.
  await expect(page.locator('.print-root .class-card__name')).toHaveCount(4);
  await dialog.locator('label.switch', { hasText: 'Строка для фамилии' }).click();
  await expect(page.locator('.print-root .class-card__name')).toHaveCount(0);
  await expect(page.locator('.print-root .class-card__number')).toHaveCount(4);
  await dialog.locator('label.switch', { hasText: 'Строка для фамилии' }).click();
  await expect(page.locator('.print-root .class-card__name')).toHaveCount(4);

  await dialog.getByRole('button', { name: '4 карточки', exact: true }).click();
  await expect(page.locator('.print-root .class-sheet--4')).toHaveCount(1);

  // On paper: the application is gone, the cards and the answer key remain.
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.print-root')).toBeVisible();
  await expect(page.locator('.app')).toBeHidden();
  await expect(dialog).toBeHidden();
  await expect(cards.first()).toBeVisible();
  await expect(cards.last()).toBeVisible();
  await expect(page.locator('.print-root .class-answers')).toBeVisible();
  await expect(page.locator('.print-root .class-answers tbody tr')).toHaveCount(4);
  await expect(page.locator('.print-root .class-answers .formula').first()).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  await expect(dialog).toBeVisible();
});

test('closing the dialog takes the sheets off the page', async ({ page }) => {
  await openTaskbookTask(page, PYRAMID);
  const dialog = await openDialog(page);
  await expect(printedCards(page)).toHaveCount(4);
  await dialog.locator('.class-variants__footer').getByRole('button', { name: 'Закрыть', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.print-root')).toHaveCount(0);
});

test('the button is offered for a task with variants, in the problem column and nowhere in the walkthrough', async ({ page }) => {
  await openTaskbookTask(page, PYRAMID);
  await expect(variantsButton(page)).toBeVisible();
  const card = await openWalkthrough(page);
  await expect(card.getByRole('button', { name: 'Показать ответ', exact: true })).toBeVisible();
  // The card poses no dialog: the button belongs to the column it is hidden with.
  await expect(variantsButton(page)).toBeHidden();
  await exitWalkthrough(page);
  await expect(variantsButton(page)).toBeVisible();
});

test('in the task drawer of a narrow window the variants control fits inside the panel', async ({ page }) => {
  await openTaskbookTask(page, PYRAMID);
  await page.setViewportSize({ width: 900, height: 900 });
  await openWorkPanel(page, 'problem');
  await drawerSettled(page.locator('.column--right'));
  await variantsButton(page).scrollIntoViewIfNeeded();
  await expect(variantsButton(page)).toBeInViewport();
  const panel = (await page.locator('.task-panel').boundingBox())!;
  const box = (await variantsButton(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(panel.x);
  expect(box.x + box.width).toBeLessThanOrEqual(panel.x + panel.width + 1);
  expect(box.height).toBeGreaterThanOrEqual(40);
});

test('a task whose answer does not depend on the size offers no variants control', async ({ page }) => {
  await openTaskbookTask(page, CUBE_ANGLE);
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveAttribute('placeholder', CUBE_ANGLE);
  await expect(walkthroughEntry(page)).toBeVisible();
  await expect(variantsButton(page)).toHaveCount(0);
  await expect(page.locator('.task-variants .hint')).toHaveCount(0);
  await expect(dialogOf(page)).toHaveCount(0);
});

test('a complete task needing a linked condition retains a visible variants refusal', async ({ page }) => {
  await openTaskbookTask(page, PYRAMID);
  await expect(variantsButton(page)).toBeEnabled();
  await openStatementEditor(page);
  await page.locator('.statement-text-options summary').click();
  await page.getByRole('button', { name: 'Обычный текст', exact: true }).click();
  const flatten = page.getByRole('button', { name: 'Заменить связанный текст', exact: true });
  if (await flatten.isVisible()) await flatten.click();
  await expect(walkthroughEntry(page)).toBeEnabled();
  await expect(variantsButton(page)).toBeVisible();
  await expect(variantsButton(page)).toBeDisabled();
  await expect(page.locator('.task-variants .hint')).toHaveText(
    'Условие набрано текстом: числа в нём не связаны с чертежом, и заменить их на другие нельзя.',
  );
  await expect(dialogOf(page)).toHaveCount(0);
});

test('the task book no longer offers other numbers', async ({ page }) => {
  const { preview } = await openTaskbookPreview(page, PYRAMID);
  await expect(preview.getByRole('button', { name: 'Открыть копию', exact: true })).toBeVisible();
  await expect(preview.getByText('Другие числа')).toHaveCount(0);
});

test('a printed set is stored with the task: after a reload the dialog shows the same variants without searching', async ({ page }) => {
  await openTaskbookTask(page, PYRAMID);
  const dialog = await openDialog(page);
  await expect(dialog.locator('.class-variant')).toHaveCount(4);
  const before = await statements(page);
  await printAndReturn(page);
  expect(await page.evaluate(() => Reflect.get(window, '__prints'))).toBe(1);
  await dialog.locator('.class-variants__footer').getByRole('button', { name: 'Закрыть', exact: true }).click();
  await waitForStoredWork(page);

  await page.reload();
  // The reopened draft is the pyramid, not the starting cube `waitForScene` waits for.
  await page.waitForSelector('.viewport canvas');
  await openWorkPanel(page, 'problem');
  await expect(variantsButton(page)).toBeVisible();
  const reopened = await openDialog(page);
  await expect(reopened.locator('.class-variant')).toHaveCount(4);
  // A stored set is checked, not searched for: the search's progress bar never appears.
  expect(await reopened.getByRole('progressbar').count()).toBe(0);
  expect(await statements(page)).toEqual(before);
  await expect(printedCards(page)).toHaveCount(4);
  await expect(reopened.getByRole('button', { name: 'Настроить печать', exact: true })).toBeEnabled();
  // The one way to search again is a stale set's: a set of the task as it is has no such button.
  await expect(reopened.getByRole('button', { name: /Подобрать/ })).toHaveCount(0);
});

test('replacing a variant is an edit of the document: the undo on the board brings the variant back', async ({ page }) => {
  await openTaskbookTask(page, PYRAMID);
  let dialog = await openDialog(page);
  await expect(dialog.locator('.class-variant')).toHaveCount(4);
  // Printing stores the set; the replacement after it is the step the undo takes back. The stored set is
  // checked again against the task before the list returns, so the list is read once it has.
  const before = await statements(page);
  await printAndReturn(page);
  await expect(dialog.locator('.class-variant')).toHaveCount(4);
  expect(await statements(page)).toEqual(before);
  await dialog.getByRole('button', { name: 'Заменить вариант 2', exact: true }).click();
  await expect.poll(async () => (await statements(page))[1]).not.toBe(before[1]);
  const replaced = await statements(page);
  expect(replaced.filter((_, at) => at !== 1)).toEqual(before.filter((_, at) => at !== 1));
  await expect(countField(page)).toHaveValue('4');
  await dialog.locator('.class-variants__footer').getByRole('button', { name: 'Закрыть', exact: true }).click();

  await page.getByLabel('История изменений').getByRole('button', { name: 'Отменить' }).click();
  dialog = await openDialog(page);
  await expect(dialog.locator('.class-variant')).toHaveCount(4);
  expect(await statements(page)).toEqual(before);
});

test('a teacher adds a variant of their own: the number follows the list, and the variant is printed and in the key', async ({ page }) => {
  await openTaskbookTask(page, PYRAMID);
  const dialog = await openDialog(page);
  await countField(page).fill('30');
  await expect(dialog.locator('.class-variant')).toHaveCount(30, { timeout: SEARCH_OF_THIRTY });
  await expect(dialog.getByText('Подобрано вариантов: 30.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Добавить свой вариант', exact: true }).click();
  const form = dialog.getByRole('form', { name: 'Свой вариант' });
  const fields = form.getByRole('textbox');
  const count = await fields.count();
  expect(count).toBeGreaterThan(0);
  expect((await form.getByRole('button', { name: 'Проверить и добавить', exact: true }).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(
    40,
  );

  // The task's own numbers are prefilled, and they are not a variant.
  await form.getByRole('button', { name: 'Проверить и добавить', exact: true }).click();
  await expect(form).toContainText('Вариант с такими размерами уже есть');
  await expect(dialog.locator('.class-variant')).toHaveCount(30);

  // Seven times the original numbers: far outside what the search tries, so it is added with warnings.
  for (let index = 0; index < count; index += 1) {
    await fields.nth(index).fill(String(Number(await fields.nth(index).inputValue()) * 7));
  }
  await form.getByRole('button', { name: 'Проверить и добавить', exact: true }).click();
  const added = dialog.locator('.class-variant').nth(30);
  await expect(dialog.locator('.class-variant')).toHaveCount(31);
  await expect(added).toContainText('свой');

  // The number in the field follows the list, so the 31st variant is not a spare one.
  await expect(countField(page)).toHaveValue('31');
  await expect(printedCards(page)).toHaveCount(31);
  expect((await printedNumbers(page)).at(-1)).toBe(31);
  await expect(page.locator('.print-root .class-answers tbody tr')).toHaveCount(31);
  await expect(dialog.getByRole('button', { name: 'Настроить печать', exact: true })).toBeEnabled();

  // The remarks stand on the variant's card and name the numbers; the top of the dialog only says where to look.
  await added.getByRole('button', { name: /Условие и чертёж/ }).click();
  await dialog.getByRole('button', { name: 'Показать ответ и замечания', exact: true }).last().click();
  const cautions = added.locator('xpath=following-sibling::tr[1]').locator('.class-variant__cautions');
  await expect(cautions).toContainText('Замечания к варианту 31');
  await expect(cautions).toContainText('в исходной задаче');
  await added.focus();
  await expect(added).toBeFocused();
  const status = dialog.getByRole('button', { name: 'Вариант 31 добавлен — есть замечания', exact: true });
  await expect(status).toBeVisible();
  await expect(dialog).not.toContainText('Размеры выходят за пределы');
  await dialog.locator('.class-variant').first().focus();
  await status.click();
  await expect(added).toBeFocused();
  await expect(added).toBeInViewport();
});

test('prints only the answer key, or only the cards, with one card for each variant', async ({ page }) => {
  await openTaskbookTask(page, PYRAMID);
  const dialog = await openDialog(page);
  await expect(dialog.locator('.class-variant')).toHaveCount(4);
  await configurePrinting(page);
  await dialog.getByRole('button', { name: 'Только ответы', exact: true }).click();
  await expect(printedCards(page)).toHaveCount(0);

  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.print-root')).toBeVisible();
  await expect(page.locator('.print-root .class-answers')).toBeVisible();
  await expect(page.locator('.print-root .class-answers tbody tr')).toHaveCount(4);
  await expect(printedCards(page)).toHaveCount(0);
  await expect(page.locator('.app')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  await dialog.getByRole('button', { name: 'Только карточки', exact: true }).click();
  await expect(page.locator('.print-root .class-answers')).toHaveCount(0);
  await expect(printedCards(page)).toHaveCount(4);
  await dialog.getByRole('button', { name: 'Карточки и ответы', exact: true }).click();
  await dialog.getByRole('button', { name: '4 карточки', exact: true }).click();
  await backToVariants(page);
  await countField(page).fill('12');
  await expect(printedCards(page)).toHaveCount(12);
  await expect(page.locator('.print-root .class-sheet--4')).toHaveCount(3);
  await expect(dialog.getByRole('button', { name: /Добрать до/ })).toHaveCount(0);
});

test('when fewer variants exist than asked for, the gap is filled by repeating the found ones, with their own numbers', async ({
  page,
}) => {
  await openTaskbookTask(page, SHORT_OF_THIRTY);
  const dialog = await openDialog(page);
  await countField(page).fill('30');
  const outcome = dialog.getByText(/Найдено \d+ из 30\./);
  await expect(outcome).toBeVisible({ timeout: SEARCH_OF_THIRTY });
  const found = Number(/Найдено (\d+) из 30/.exec(await outcome.innerText())![1]);
  expect(found).toBeGreaterThanOrEqual(2);
  expect(found).toBeLessThan(30);
  await expect(dialog.locator('.class-variant')).toHaveCount(found);
  // One row of actions under the outcome, and nothing else to fill the gap with.
  const row = dialog.locator('.class-variants__toolbar').getByRole('button');
  await expect(row).toHaveText([`Повторить найденные (ещё ${30 - found})`, 'Добавить свой вариант', 'Повторить поиск']);
  for (const name of await row.allInnerTexts()) expect(name).not.toBe('');
  expect((await row.first().boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(40);
  await expect(printedCards(page)).toHaveCount(found);

  await row.first().click();
  await expect(printedCards(page)).toHaveCount(30);
  expect(await printedNumbers(page)).toEqual(Array.from({ length: 30 }, (_, card) => (card % found) + 1));
  await expect(dialog).toContainText(`Повторяющихся карточек: ${30 - found}.`);
  // The key keeps one row for each variant, so a repeated card finds its answer there by its number.
  await expect(page.locator('.print-root .class-answers tbody tr')).toHaveCount(found);

  // An own variant takes one of the places: the number stays, one repeat less.
  await dialog.getByRole('button', { name: 'Добавить свой вариант', exact: true }).click();
  const form = dialog.getByRole('form', { name: 'Свой вариант' });
  const fields = form.getByRole('textbox');
  for (let index = 0; index < (await fields.count()); index += 1) {
    await fields.nth(index).fill(String(Number(await fields.nth(index).inputValue()) + 0.5));
  }
  await form.getByRole('button', { name: 'Проверить и добавить', exact: true }).click();
  await expect(dialog.locator('.class-variant')).toHaveCount(found + 1);
  await expect(countField(page)).toHaveValue('30');
  await expect(printedCards(page)).toHaveCount(30);
  await expect(page.locator('.print-root .class-answers tbody tr')).toHaveCount(found + 1);
});

test('a stored set raises the number by continuing the search and lowers it by taking the last variants out', async ({ page }) => {
  await openTaskbookTask(page, PYRAMID);
  const dialog = await openDialog(page);
  await expect(dialog.locator('.class-variant')).toHaveCount(4);
  const first = await statements(page);
  await printAndReturn(page);
  // The stored set is checked again against the task before the list returns: it is the same four variants.
  await expect(dialog.locator('.class-variant')).toHaveCount(4);
  expect(await statements(page)).toEqual(first);

  await countField(page).fill('7');
  await expect(dialog.locator('.class-variant')).toHaveCount(7);
  await expect(dialog.getByRole('progressbar')).toHaveCount(0);
  expect((await statements(page)).slice(0, 4)).toEqual(first);
  await expect(printedCards(page)).toHaveCount(7);

  await countField(page).fill('5');
  await expect(dialog.locator('.class-variant')).toHaveCount(5);
  await expect(printedCards(page)).toHaveCount(5);
  await dialog.getByRole('button', { name: 'Отменить последнее изменение набора', exact: true }).click();
  await expect(dialog.locator('.class-variant')).toHaveCount(7);
  await expect(countField(page)).toHaveValue('7');
});

test('collects parameters before printing, reveals answers deliberately and preserves choices through Back', async ({ page }) => {
  await openTaskbookTask(page, PYRAMID);
  await variantsButton(page).click();
  const dialog = dialogOf(page);
  await expect(dialog.locator('.class-variant')).toHaveCount(4);
  await expect(dialog.locator('.class-variant__answer')).toHaveCount(0);
  await expect(dialog.locator('.class-variants__preview .class-card')).toHaveCount(0);
  await expect(dialog.getByRole('checkbox')).toHaveCount(0);
  await expect(page.locator('.print-root .class-answers')).toHaveCount(0);
  const values = await dialog.locator('.class-variant td:not(:last-child)').allTextContents();
  await dialog.getByRole('button', { name: 'Условие и чертёж варианта 2', exact: true }).click();
  await expect(dialog.locator('.class-variant__detail .class-card')).toHaveCount(1);
  await expect(dialog.locator('.class-variant__answer')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Показать ответ и замечания', exact: true }).click();
  await expect(dialog.locator('.class-variant__answer')).toHaveCount(1);
  await configurePrinting(page);
  const preview = dialog.getByRole('region', { name: 'Предварительный просмотр листов A4', exact: true });
  await expect(preview.locator('.class-sheet--2')).toHaveCount(2);
  await expect(preview.locator('.class-answers')).toHaveCount(0);
  await expect
    .poll(async () => {
      const paper = await preview.locator('.class-sheet').first().boundingBox();
      return paper ? paper.height / paper.width : 0;
    })
    .toBeCloseTo(297 / 210, 2);
  await dialog.getByRole('button', { name: '4 карточки', exact: true }).click();
  await dialog.getByRole('button', { name: 'Карточки и ответы', exact: true }).click();
  const decimals = dialog.getByRole('checkbox', { name: 'Добавить приближённые значения к точным ответам', exact: true });
  const surname = dialog.getByRole('checkbox', { name: 'Строка для фамилии', exact: true });
  await expect(decimals).not.toBeChecked();
  await dialog.locator('label.switch').filter({ hasText: 'Добавить приближённые значения к точным ответам' }).click();
  await expect(decimals).toBeChecked();
  await expect(surname).toBeChecked();
  await dialog.locator('label.switch').filter({ hasText: 'Строка для фамилии' }).click();
  await expect(surname).not.toBeChecked();
  await expect(preview.locator('.class-sheet--4')).toHaveCount(1);
  await expect(preview.locator('.class-answers tbody tr')).toHaveCount(4);
  await expect(preview.locator('.class-card__name')).toHaveCount(0);
  await backToVariants(page);
  expect(await dialog.locator('.class-variant td:not(:last-child)').allTextContents()).toEqual(values);
  await expect(dialog.locator('.class-variant__answer')).toHaveCount(1);
  await expect(dialog.locator('.class-variant__detail .class-card')).toHaveCount(1);
  await configurePrinting(page);
  await expect(dialog.getByRole('checkbox', { name: 'Добавить приближённые значения к точным ответам', exact: true })).toBeChecked();
  await expect(dialog.getByRole('checkbox', { name: 'Строка для фамилии', exact: true })).not.toBeChecked();
  await expect(preview.locator('.class-sheet--4')).toHaveCount(1);
});
