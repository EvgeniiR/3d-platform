import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { waitForScene } from './helpers';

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
