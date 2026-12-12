import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { openFigureEditor, useCoarsePointer, waitForScene } from './helpers';

const TOPICS = [
  { title: 'Первый чертёж', marker: 'Первый чертёж для урока' },
  { title: 'Как вводить значения', marker: 'Попробуйте запись' },
  { title: 'Построить и изменить', marker: 'Постройте середину ребра' },
  { title: 'Задать и решить задачу', marker: 'Заполните данные' },
  { title: 'Чертёж и набросок', marker: 'Оставить на чертеже главное' },
  { title: 'Сохранить и разобрать', marker: 'Сохраните задачу под именем' },
  { title: 'Если не получается', marker: 'Интерактивная доска' },
];
const help = (page: Page) => page.getByRole('dialog', { name: 'Как работать с площадкой' });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await page.getByRole('button', { name: 'Справка', exact: true }).click();
  await expect(help(page)).toBeVisible();
});

test('topics replace one another and every workflow has a direct route', async ({ page }) => {
  for (const topic of TOPICS) {
    await help(page).getByRole('tab', { name: topic.title, exact: true }).click();
    await expect(help(page).getByRole('tabpanel')).toHaveCount(1);
    await expect(help(page).getByRole('tabpanel')).toContainText(topic.marker);
    await expect(help(page).getByRole('tab', { selected: true })).toHaveAccessibleName(topic.title);
  }
});

test('keyboard expressions produce exact values and errors without affecting the real size', async ({ page }) => {
  await help(page).getByRole('button', { name: 'Закрыть', exact: true }).click();
  await openFigureEditor(page);
  await page.getByRole('textbox', { name: 'Длина ребра', exact: true }).fill('6');
  await page.getByRole('button', { name: 'Справка', exact: true }).click();
  await help(page).getByRole('tab', { name: 'Как вводить значения', exact: true }).click();
  const input = help(page).getByRole('textbox', { name: 'Наберите с клавиатуры' });
  const result = help(page).locator('#help-practice-result');
  await expect(result).toContainText('Точное значение');
  for (const [expression, tex] of [
    ['2*sqrt(3)', '2\\sqrt{3}'],
    ['корень(3)', '\\sqrt{3}'],
    ['5/2', '\\dfrac{5}{2}'],
  ] as const) {
    await input.fill(expression);
    await expect(result.locator('annotation')).toHaveText(tex);
  }
  for (const title of ['Квадратный корень', 'Модуль', 'Дроби', 'Действия и скобки', 'Степень', 'Тригонометрия']) {
    await expect(help(page).getByRole('heading', { name: title, exact: true })).toBeVisible();
  }
  for (const expression of ['sin(30)', 'cos(60)', 'tg(45)', 'ctg(45)']) {
    await expect(help(page).getByRole('button', { name: `Попробовать ${expression}`, exact: true })).toBeVisible();
  }
  await expect(help(page)).toContainText('tan');
  await expect(help(page)).toContainText('cot');
  await expect(help(page)).toContainText('кратный 15');
  // A lower-card example returns the shared result into view, including on a laptop.
  await page.setViewportSize({ width: 1366, height: 768 });
  for (const [expression, tex] of [
    ['abs(-3)', '3'],
    ['ctg(45)', '1'],
    ['3^2', '9'],
  ] as const) {
    await help(page)
      .getByRole('button', { name: `Попробовать ${expression}`, exact: true })
      .click();
    await expect(input).toHaveValue(expression);
    await expect(input).toBeFocused();
    await expect(result.locator('annotation')).toHaveText(tex);
    await expect(result).toBeInViewport();
  }
  await input.fill('2*sqrt(');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(result).toContainText('Проверьте запись');
  await help(page).getByRole('button', { name: 'Попробовать 2*sqrt(3)', exact: true }).click();
  await expect(input).toHaveValue('2*sqrt(3)');
  await expect(input).toHaveAttribute('aria-invalid', 'false');
  await page.keyboard.press('Control+z');
  await expect(page.getByRole('textbox', { name: 'Длина ребра', exact: true })).toHaveValue('6');
  await expect(page.getByRole('button', { name: 'Отменить', exact: true })).toBeEnabled();
  await page.keyboard.press('Control+Shift+z');
  await expect(page.getByRole('button', { name: 'Вернуть', exact: true })).toBeDisabled();
  await help(page).getByText('Координаты, имена точек, отношения и углы', { exact: true }).click();
  await expect(help(page)).toContainText('Угол точки на круглом теле');
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }));
  await help(page).getByRole('button', { name: 'Скопировать запись', exact: true }).click();
  await expect(help(page)).toContainText('Запись выделена');
  await expect(input).toBeFocused();
  await help(page).getByRole('button', { name: 'Вернуться к работе', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Длина ребра', exact: true })).toHaveValue('6');
  await page.getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Отменить', exact: true })).toBeDisabled();
});

for (const width of [320, 600, 768, 1024, 1280, 1920, 2560]) {
  test(`help uses available width with reachable controls at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1080 });
    const dialog = help(page);
    if (width >= 1280) expect((await dialog.boundingBox())!.width).toBeGreaterThan(1000);
    for (const topic of TOPICS) {
      const topicsToggle = dialog.getByRole('button', { name: /^Разделы справки/ });
      if (await topicsToggle.isVisible()) await topicsToggle.click();
      await dialog.getByRole('tab', { name: topic.title, exact: true }).click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const sizes = await dialog
        .locator('button:visible, input:visible, summary:visible')
        .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
      expect(sizes.every((height) => height >= 40)).toBe(true);
      await expect(dialog.getByRole('button', { name: 'Закрыть', exact: true })).toBeVisible();
    }
  });
}

test.describe('board help', () => {
  test.use({ hasTouch: true });
  test('coarse pointer keeps instructional text and examples usable without hover', async ({ page }) => {
    await useCoarsePointer(page);
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    await help(page).getByRole('tab', { name: 'Как вводить значения', exact: true }).click();
    await help(page).getByRole('button', { name: 'Попробовать корень(3)', exact: true }).click();
    await expect(help(page).getByRole('textbox', { name: 'Наберите с клавиатуры' })).toHaveValue('корень(3)');
    const smallText = await help(page)
      .locator('.help-small, .help-lead, .help-article > p')
      .evaluateAll((items) => items.map((item) => Number.parseFloat(getComputedStyle(item).fontSize)));
    expect(smallText.every((size) => size >= 14)).toBe(true);
  });
});

test('topics preserve their own disclosures and scroll across closing without leaking into other topics', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const dialog = help(page);
  await dialog.getByRole('tab', { name: 'Как вводить значения', exact: true }).click();
  await dialog.getByText('Координаты, имена точек, отношения и углы', { exact: true }).click();
  const article = dialog.getByRole('tabpanel');
  await article.evaluate((element) => {
    element.scrollTop = 600;
  });
  await expect.poll(() => article.evaluate((element) => element.scrollTop)).toBeGreaterThan(100);
  const scroll = await article.evaluate((element) => element.scrollTop);
  await dialog.getByRole('tab', { name: 'Построить и изменить', exact: true }).click();
  for (const summary of await dialog.locator('summary').all()) await summary.click();
  await dialog.getByRole('tab', { name: 'Задать и решить задачу', exact: true }).click();
  await expect(dialog.locator('details[open]')).toHaveCount(0);
  await dialog.getByRole('tab', { name: 'Как вводить значения', exact: true }).click();
  await expect(dialog.locator('details[open]')).toContainText(['Координаты, имена точек, отношения и углы']);
  await expect.poll(() => article.evaluate((element) => element.scrollTop)).toBe(scroll);
  await dialog.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await page.getByRole('button', { name: 'Справка', exact: true }).click();
  await expect.poll(() => article.evaluate((element) => element.scrollTop)).toBe(scroll);
  await expect(dialog.locator('details[open]')).toContainText(['Координаты, имена точек, отношения и углы']);
  await page.reload();
  await waitForScene(page);
  await page.getByRole('button', { name: 'Справка', exact: true }).click();
  await expect(dialog).toContainText('Первый чертёж для урока');
  await dialog.getByRole('tab', { name: 'Как вводить значения', exact: true }).click();
  await expect(dialog.locator('details[open]')).toHaveCount(0);
});

/*
 * What the web version collects is disclosed where a teacher looks up saving and sharing,
 * as a reference entry of its own — not under «Начать знакомство», where the first thing
 * read after the invitation to the tour was a paragraph about statistics.
 */
test('the data notice is a reference entry of saving and showing, not part of the invitation', async ({ page }) => {
  const dialog = help(page);
  await expect(dialog.getByRole('tabpanel')).toContainText('Первый чертёж для урока');
  await expect(dialog.getByRole('tabpanel')).not.toContainText('уникальных браузеров');

  await dialog.getByRole('tab', { name: 'Сохранить и разобрать', exact: true }).click();
  const entry = dialog.locator('details').filter({ has: page.locator('summary', { hasText: 'Какие данные собирает площадка' }) });
  await expect(entry).toHaveCount(1);
  await expect(entry).not.toHaveAttribute('open', '');
  await entry.locator('summary').click();
  await expect(entry).toContainText('уникальных браузеров');
  await expect(entry).toContainText('открытие готовых задач, задач учителей и задач по ссылке');
  await expect(entry).toContainText('ручное сохранение задачи, показ своего решения и открытие окна «Варианты задачи»');
  await expect(entry).toContainText('не передаются тексты и идентификаторы задач, ссылки или данные аккаунта');
  await expect(entry).toContainText('до 90 дней');
  await expect(entry).toContainText('переход в рабочую область');
  await expect(entry).toContainText('Офлайн-версия статистику не отправляет.');
  // It follows the entry about files, links and the account, whose cloud it is about.
  const titles = await dialog.locator('details > summary').allTextContents();
  expect(titles.indexOf('Какие данные собирает площадка')).toBe(titles.indexOf('Файл, ссылка или аккаунт') + 1);
});

test('teacher routes open the matching reference and return to the introduction without changing work', async ({ page }) => {
  for (const title of ['Построить и изменить', 'Задать и решить задачу', 'Сохранить и разобрать']) {
    await help(page).getByRole('button', { name: title, exact: true }).click();
    await expect(help(page).getByRole('tab', { selected: true })).toHaveAccessibleName(title);
    await help(page).getByRole('button', { name: '← Вернуться к знакомству', exact: true }).click();
    await expect(help(page).getByRole('tab', { selected: true })).toHaveAccessibleName('Первый чертёж');
  }
  await help(page).getByRole('button', { name: 'Закрыть', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Отменить', exact: true })).toBeDisabled();
  await expect(page.locator('.capture-bar')).toHaveCount(0);
});
