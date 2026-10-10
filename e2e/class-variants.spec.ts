import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { waitForScene, waitForStoredWork } from './helpers';

/**
 * «Variants for the class»: from the button in the task panel to the sheets the printer gets.
 *
 * The engine decides which tasks have variants and has its own tests; this spec follows one task whose
 * variants are known to cover a whole class (a regular pyramid with two lengths) through the dialog, and
 * checks the print layout by emulating the printer's media rather than by opening the browser's dialog.
 */

const PYRAMID = 'Правильная четырёхугольная пирамида: объём';
const CUBE_ANGLE = 'Куб: угол между AC₁ и BD';

async function openFromTaskbook(page: Page, title: string) {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await dialog.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await dialog.getByRole('button', { name: 'Все задачи' }).click();
  await dialog.locator('.library-item', { hasText: title }).first().click();
  const preview = dialog.getByRole('complementary', { name: 'Просмотр задачи' });
  await expect(preview).toContainText(title);
  return { dialog, preview };
}

async function openTask(page: Page, title: string) {
  const { dialog, preview } = await openFromTaskbook(page, title);
  await preview.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  const replace = page.getByRole('dialog', { name: 'Открыть другую сцену?' });
  if (await replace.isVisible()) await replace.getByRole('button', { name: 'Открыть', exact: true }).click();
  await expect(dialog).not.toBeVisible();
}

const variantsButton = (page: Page) => page.getByRole('button', { name: 'Варианты для класса', exact: true });

test.beforeEach(async ({ page }) => {
  // The browser's print dialog is not under test (and a headless one has no window): count the calls instead.
  await page.addInitScript(() => {
    Reflect.set(window, '__prints', 0);
    window.print = () => { Reflect.set(window, '__prints', Number(Reflect.get(window, '__prints')) + 1); };
  });
  await page.goto('/');
  await waitForScene(page);
});

test('a teacher gets a card for each student and prints only the cards and the answer key', async ({ page }) => {
  await openTask(page, PYRAMID);
  await expect(variantsButton(page)).toBeVisible();
  const box = await variantsButton(page).boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);

  await variantsButton(page).click();
  const dialog = page.getByRole('dialog', { name: 'Варианты для класса', exact: true });
  await expect(dialog.getByText('Найдено вариантов: 30. Каждому ученику достанется свой.')).toBeVisible();
  await expect(dialog.getByRole('progressbar')).toHaveCount(0);

  // Thirty seats, thirty different variants in the order the search accepted them.
  const cards = page.locator('.print-root .class-card');
  await expect(cards).toHaveCount(30);
  const numbers = await cards.evaluateAll((nodes) => nodes.map((node) => Number(node.getAttribute('data-variant'))));
  expect(numbers).toEqual(Array.from({ length: 30 }, (_, seat) => seat + 1));
  // The preview in the dialog holds the same cards.
  await expect(dialog.locator('.class-variants__preview .class-card')).toHaveCount(30);
  await expect(dialog.locator('.class-card').first()).toContainText('Вариант 1');
  await expect(dialog.locator('.class-card__figure').first()).toBeVisible();
  const print = dialog.getByRole('button', { name: 'Печать', exact: true });
  await expect(print).toBeEnabled();
  expect((await print.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(40);

  // The sheets are not on the screen, whatever the dialog shows.
  await expect(page.locator('.print-root')).toBeHidden();

  // A smaller class asks for a new search and fewer cards.
  await dialog.getByLabel('Учеников в классе', { exact: true }).fill('12');
  await expect(cards).toHaveCount(12);
  await dialog.getByLabel('Учеников в классе', { exact: true }).fill('30');
  await expect(cards).toHaveCount(30);

  await dialog.getByRole('button', { name: '4 карточки', exact: true }).click();
  await expect(page.locator('.print-root .class-sheet--4')).toHaveCount(8);

  // On paper: the application is gone, the cards and the answer key remain.
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.print-root')).toBeVisible();
  await expect(page.locator('.app')).toBeHidden();
  await expect(dialog).toBeHidden();
  await expect(cards.first()).toBeVisible();
  await expect(cards.last()).toBeVisible();
  await expect(page.locator('.print-root .class-answers')).toBeVisible();
  await expect(page.locator('.print-root .class-answers tbody tr')).toHaveCount(30);
  await expect(page.locator('.print-root .class-answers .formula').first()).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  await expect(dialog).toBeVisible();
});

test('closing the dialog takes the sheets off the page', async ({ page }) => {
  await openTask(page, PYRAMID);
  await variantsButton(page).click();
  const dialog = page.getByRole('dialog', { name: 'Варианты для класса', exact: true });
  await expect(page.locator('.print-root .class-card')).toHaveCount(30);
  await dialog.locator('.class-variants__footer').getByRole('button', { name: 'Закрыть', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.print-root')).toHaveCount(0);
});

test('the button is offered for a task with variants and not in presentation mode', async ({ page }) => {
  await openTask(page, PYRAMID);
  await expect(variantsButton(page)).toBeVisible();
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Показать ответ', exact: true })).toBeVisible();
  await expect(variantsButton(page)).toBeVisible();
  await page.getByRole('button', { name: 'Режим показа', exact: true }).click();
  // The prepared solution is on the stage (the answer button stands in the panel and in the step row), the authoring button is not.
  await expect(page.getByRole('button', { name: 'Показать ответ', exact: true }).first()).toBeVisible();
  await expect(variantsButton(page)).toHaveCount(0);
});

test('a task whose answer does not depend on the size has no button', async ({ page }) => {
  await openTask(page, CUBE_ANGLE);
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveAttribute('placeholder', CUBE_ANGLE);
  await expect(page.getByRole('button', { name: 'Решить', exact: true })).toBeVisible();
  await expect(variantsButton(page)).toHaveCount(0);
});

test('the task book no longer offers other numbers', async ({ page }) => {
  const { preview } = await openFromTaskbook(page, PYRAMID);
  await expect(preview.getByRole('button', { name: 'Открыть задачу', exact: true })).toBeVisible();
  await expect(preview.getByText('Другие числа')).toHaveCount(0);
});

const dialogOf = (page: Page) => page.getByRole('dialog', { name: 'Варианты для класса', exact: true });
const statements = (page: Page) => dialogOf(page).locator('.class-variant .class-card__statement').allTextContents();

async function openDialog(page: Page) {
  await variantsButton(page).click();
  return dialogOf(page);
}

test('a printed set is stored with the task: after a reload the dialog shows the same variants without searching', async ({ page }) => {
  await openTask(page, PYRAMID);
  const dialog = await openDialog(page);
  await expect(dialog.locator('.class-variant')).toHaveCount(30);
  const before = await statements(page);
  await dialog.getByRole('button', { name: 'Печать', exact: true }).click();
  expect(await page.evaluate(() => Reflect.get(window, '__prints'))).toBe(1);
  await dialog.locator('.class-variants__footer').getByRole('button', { name: 'Закрыть', exact: true }).click();
  await waitForStoredWork(page);

  await page.reload();
  // The reopened draft is the pyramid, not the starting cube `waitForScene` waits for.
  await page.waitForSelector('.viewport canvas');
  await expect(variantsButton(page)).toBeVisible();
  const reopened = await openDialog(page);
  await expect(reopened.locator('.class-variant')).toHaveCount(30);
  // A stored set is checked, not searched for: the search's progress bar never appears.
  expect(await reopened.getByRole('progressbar').count()).toBe(0);
  expect(await statements(page)).toEqual(before);
  await expect(page.locator('.print-root .class-card')).toHaveCount(30);
  await expect(reopened.getByRole('button', { name: 'Печать', exact: true })).toBeEnabled();
});

test('replacing a variant is an edit of the document: the undo on the board brings the variant back', async ({ page }) => {
  await openTask(page, PYRAMID);
  let dialog = await openDialog(page);
  await expect(dialog.locator('.class-variant')).toHaveCount(30);
  // Printing stores the set; the replacement after it is the step the undo takes back.
  await dialog.getByRole('button', { name: 'Печать', exact: true }).click();
  const before = await statements(page);
  await dialog.getByRole('button', { name: 'Заменить вариант 2', exact: true }).click();
  await expect.poll(async () => (await statements(page))[1]).not.toBe(before[1]);
  const replaced = await statements(page);
  expect(replaced.filter((_, at) => at !== 1)).toEqual(before.filter((_, at) => at !== 1));
  await dialog.locator('.class-variants__footer').getByRole('button', { name: 'Закрыть', exact: true }).click();

  await page.getByLabel('История изменений').getByRole('button', { name: 'Отменить' }).click();
  dialog = await openDialog(page);
  await expect(dialog.locator('.class-variant')).toHaveCount(30);
  expect(await statements(page)).toEqual(before);
});

test('a teacher adds a variant of their own; numbers already in the set are refused', async ({ page }) => {
  await openTask(page, PYRAMID);
  const dialog = await openDialog(page);
  await expect(dialog.locator('.class-variant')).toHaveCount(30);
  await dialog.getByRole('button', { name: 'Добавить свой вариант', exact: true }).click();
  const form = dialog.getByRole('form', { name: 'Свой вариант' });
  const fields = form.getByRole('textbox');
  const count = await fields.count();
  expect(count).toBeGreaterThan(0);
  expect((await form.getByRole('button', { name: 'Проверить и добавить', exact: true }).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(40);

  // The task's own numbers are prefilled, and they are not a variant.
  await form.getByRole('button', { name: 'Проверить и добавить', exact: true }).click();
  await expect(form).toContainText('Вариант с такими размерами уже есть');
  await expect(dialog.locator('.class-variant')).toHaveCount(30);

  // Seven times the original numbers: far outside what the search tries, so it is added with a warning.
  for (let index = 0; index < count; index += 1) {
    await fields.nth(index).fill(String(Number(await fields.nth(index).inputValue()) * 7));
  }
  await form.getByRole('button', { name: 'Проверить и добавить', exact: true }).click();
  await expect(dialog.locator('.class-variant')).toHaveCount(31);
  await expect(dialog.locator('.class-variant').last()).toContainText('свой');
  await expect(dialog).toContainText('Свой вариант добавлен. Обратите внимание:');
  await expect(dialog.getByRole('button', { name: 'Печать', exact: true })).toBeEnabled();
});

test('«Только ответы» prints the answer key alone, and one card per variant prints each variant once', async ({ page }) => {
  await openTask(page, PYRAMID);
  const dialog = await openDialog(page);
  await expect(dialog.locator('.class-variant')).toHaveCount(30);
  await dialog.getByRole('button', { name: 'Только ответы', exact: true }).click();
  await expect(page.locator('.print-root .class-card')).toHaveCount(0);

  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.print-root')).toBeVisible();
  await expect(page.locator('.print-root .class-answers')).toBeVisible();
  await expect(page.locator('.print-root .class-answers tbody tr')).toHaveCount(30);
  await expect(page.locator('.print-root .class-card')).toHaveCount(0);
  await expect(page.locator('.app')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  await dialog.getByRole('button', { name: 'Карточки и ответы', exact: true }).click();
  await dialog.getByRole('button', { name: 'По одной на вариант', exact: true }).click();
  await dialog.getByRole('button', { name: '4 карточки', exact: true }).click();
  await dialog.getByLabel('Учеников в классе', { exact: true }).fill('12');
  await expect(page.locator('.print-root .class-card')).toHaveCount(30);
  await expect(page.locator('.print-root .class-sheet--4')).toHaveCount(8);
  await expect(dialog.getByRole('button', { name: /Добрать до/ })).toHaveCount(0);
});
