import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { openFigureEditor, openObjectCatalog, useCoarsePointer, waitForScene } from './helpers';

const TOPICS = [
  { title: 'Первый урок', marker: 'Выберите фигуру' },
  { title: 'Как вводить значения', marker: 'Попробуйте запись' },
  { title: 'Построить и изменить', marker: 'Постройте середину ребра' },
  { title: 'Задать и решить задачу', marker: 'Заполните данные' },
  { title: 'Чертёж и набросок', marker: 'Оставить на чертеже главное' },
  { title: 'Сохранить и показать', marker: 'Сохраните урок под именем' },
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

test('keyboard navigation, reference detours, and dismissal keep focus in the intended layer', async ({ page }) => {
  const dialog = help(page);
  await dialog.getByRole('tab', { name: 'Первый урок', exact: true }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(dialog.getByRole('tab', { name: 'Как вводить значения', exact: true })).toBeFocused();
  await page.keyboard.press('End');
  await expect(dialog.getByRole('tabpanel')).toContainText('Интерактивная доска');
  await page.keyboard.press('Home');
  await dialog.getByRole('button', { name: 'Как вводить корни', exact: false }).click();
  await expect(dialog.getByRole('tabpanel')).toBeFocused();
  await dialog.getByRole('button', { name: 'Вернуться к шагу 1', exact: false }).click();
  await expect(dialog.getByRole('tabpanel')).toBeFocused();
  await expect(dialog).toContainText('Шаг 1 из 5');
  await dialog.getByRole('button', { name: 'Шаг 5: Сохраните и покажите', exact: true }).click();
  await dialog.getByRole('button', { name: 'Как перенести урок на другой компьютер', exact: false }).click();
  await dialog.getByRole('button', { name: 'Вернуться к шагу 5', exact: false }).click();
  await expect(dialog).toContainText('Шаг 5 из 5');
  await expect(dialog.getByRole('tabpanel')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Справка', exact: true })).toBeFocused();
});

test('five illustrated steps preserve the board and manual media controls explain the result', async ({ page }) => {
  const dialog = help(page);
  await page.evaluate(() => history.replaceState(null, '', '#help-preserves-this-fragment'));
  const hash = await page.evaluate(() => location.hash);
  for (let step = 1; step <= 5; step += 1) {
    await expect(dialog).toContainText(`Шаг ${step} из 5`);
    await expect.poll(() => dialog.locator('img').evaluateAll((images) => images.every((image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0))).toBe(true);
    if (step === 2 || step === 4) {
      await dialog.getByRole('button', { name: 'На чертеже', exact: true }).click();
      await expect(dialog.locator('figure img').first()).toHaveAttribute('alt', /Куб/);
    }
    if (step < 5) await dialog.getByRole('button', { name: 'Далее →', exact: true }).click();
  }
  await dialog.getByRole('button', { name: 'К работе', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => location.hash)).toBe(hash);
  await expect(page.getByRole('button', { name: 'Отменить', exact: true })).toBeDisabled();
  await expect(page.locator('.answer__value')).toHaveCount(0);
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
  for (const [expression, tex] of [['2*sqrt(3)', '2\\sqrt{3}'], ['корень(3)', '\\sqrt{3}'], ['5/2', '\\dfrac{5}{2}']] as const) {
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
  for (const [expression, tex] of [['abs(-3)', '3'], ['ctg(45)', '1'], ['3^2', '9']] as const) {
    await help(page).getByRole('button', { name: `Попробовать ${expression}`, exact: true }).click();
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
  await help(page).getByText('Другие поля', { exact: true }).click();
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
      const sizes = await dialog.locator('button:visible, input:visible, summary:visible').evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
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
  const smallText = await help(page).locator('.help-small, .help-lead, .help-article > p').evaluateAll((items) => items.map((item) => Number.parseFloat(getComputedStyle(item).fontSize)));
  expect(smallText.every((size) => size >= 14)).toBe(true);
});

});

test('reference detour teaches a real root size and resumes the same lesson step', async ({ page }) => {
  await help(page).getByRole('button', { name: 'Закрыть', exact: true }).click();
  await openFigureEditor(page);
  const size = page.getByRole('textbox', { name: 'Длина ребра', exact: true });
  await size.fill('6');
  await page.getByRole('button', { name: 'Справка', exact: true }).click();
  await help(page).getByRole('button', { name: /Как вводить корни/ }).click();
  await help(page).getByRole('button', { name: 'Попробовать 2*sqrt(3)', exact: true }).click();
  await help(page).getByRole('button', { name: 'Скопировать запись', exact: true }).click();
  const expression = await help(page).getByRole('textbox', { name: 'Наберите с клавиатуры' }).inputValue();
  await help(page).getByRole('button', { name: 'Закрыть', exact: true }).click();
  await expect(size).toHaveValue('6');
  await size.fill(expression);
  await expect(size).toHaveValue('2*sqrt(3)');
  await size.press('Control+a');
  await size.pressSequentially('5');
  await expect(size).toHaveValue('5');
  await size.press('Control+z');
  await expect(size).toHaveValue('2*sqrt(3)');
  await expect(page.locator('.column--left .callout--error')).toHaveCount(0);
  await page.getByRole('button', { name: 'Справка', exact: true }).click();
  await expect(help(page).getByRole('tab', { selected: true })).toHaveAccessibleName('Как вводить значения');
  await help(page).getByRole('button', { name: /Вернуться к шагу 1/ }).click();
  await help(page).getByRole('button', { name: 'Попробовать с подсказкой' }).click();
  const hint = page.getByRole('region', { name: 'Подсказка первого урока' });
  await expect(hint).toBeFocused();
  await expect(size).toHaveValue('2*sqrt(3)');
  await expect(page.locator('[data-figure-route]').first()).toHaveAttribute('data-figure-route', 'editor');
  // Undo belongs to the scene again when the help has handed control back to work.
  await hint.getByRole('button', { name: 'Далее →' }).click();
  await page.keyboard.press('Control+z');
  await expect(page.getByRole('button', { name: 'Вернуть', exact: true })).toBeEnabled();
  await hint.getByRole('button', { name: 'Открыть справку' }).click();
  await expect(help(page)).toContainText('Шаг 2 из 5');
  await help(page).getByRole('button', { name: 'Закрыть', exact: true }).click();
  await expect(hint.getByRole('button', { name: 'Открыть справку' })).toBeFocused();
  await page.getByRole('button', { name: 'Справка', exact: true }).click();
  await help(page).getByRole('button', { name: 'Закрыть', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Справка', exact: true })).toBeFocused();
});

test('topics preserve their own disclosures and scroll across closing without leaking into other topics', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const dialog = help(page);
  await dialog.getByRole('tab', { name: 'Как вводить значения', exact: true }).click();
  await dialog.getByText('Другие поля', { exact: true }).click();
  const article = dialog.getByRole('tabpanel');
  await article.evaluate((element) => { element.scrollTop = 600; });
  await expect.poll(() => article.evaluate((element) => element.scrollTop)).toBeGreaterThan(100);
  const scroll = await article.evaluate((element) => element.scrollTop);
  await dialog.getByRole('tab', { name: 'Построить и изменить', exact: true }).click();
  for (const summary of await dialog.locator('summary').all()) await summary.click();
  await dialog.getByRole('tab', { name: 'Задать и решить задачу', exact: true }).click();
  await expect(dialog.locator('details[open]')).toHaveCount(0);
  await dialog.getByRole('tab', { name: 'Как вводить значения', exact: true }).click();
  await expect(dialog.locator('details[open]')).toContainText(['Другие поля']);
  await expect.poll(() => article.evaluate((element) => element.scrollTop)).toBe(scroll);
  await dialog.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await page.getByRole('button', { name: 'Справка', exact: true }).click();
  await expect.poll(() => article.evaluate((element) => element.scrollTop)).toBe(scroll);
  await expect(dialog.locator('details[open]')).toContainText(['Другие поля']);
  await page.reload();
  await waitForScene(page);
  await page.getByRole('button', { name: 'Справка', exact: true }).click();
  await expect(dialog).toContainText('Шаг 1 из 5');
  await dialog.getByRole('tab', { name: 'Как вводить значения', exact: true }).click();
  await expect(dialog.locator('details[open]')).toHaveCount(0);
});

test('a laptop teacher fills the real task chooser while the current instruction stays visible', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await help(page).getByRole('button', { name: 'Шаг 2: Постройте середину', exact: true }).click();
  await help(page).getByRole('button', { name: 'Попробовать с подсказкой' }).click();
  const hint = page.getByRole('region', { name: 'Подсказка первого урока' });
  await expect(page.getByRole('button', { name: 'Отменить', exact: true })).toBeDisabled();
  const height = (await hint.boundingBox())!.height;
  await openObjectCatalog(page);
  await page.getByRole('textbox', { name: 'Поиск объекта сцены' }).fill('AB');
  await page.locator('[data-catalog-group="edges"] .object-row').filter({ has: page.getByText('AB', { exact: true }) }).click();
  await page.getByRole('button', { name: 'Добавить середину', exact: true }).click();
  await hint.getByRole('button', { name: 'Далее →' }).click();
  expect((await hint.boundingBox())!.height).toBe(height);
  const taskTab = page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true });
  if (await taskTab.isVisible() && await taskTab.getAttribute('aria-expanded') !== 'true') await taskTab.click();
  await page.getByLabel('Что найти', { exact: true }).selectOption({ label: 'Расстояние от точки до прямой' });
  await page.getByRole('button', { name: 'Показать поля', exact: true }).click();
  for (const [label, point] of [['Добавить точку: Точка', 'M'], ['Добавить точку: Прямая', 'C'], ['Добавить точку: Прямая', 'C1']] as const) {
    const field = page.getByLabel(label, { exact: true });
    await field.scrollIntoViewIfNeeded();
    const bounds = (await field.boundingBox())!;
    const hintBounds = (await hint.boundingBox())!;
    expect(bounds.y).toBeGreaterThanOrEqual(hintBounds.y + hintBounds.height);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(768);
    await expect(hint).toContainText('В поле «Прямая» выберите');
    await field.selectOption(point);
  }
  await expect(page.locator('.slot__count')).toHaveText(['1/1', '2/2']);
  await hint.getByRole('button', { name: 'Далее →' }).click();
  expect((await hint.boundingBox())!.height).toBe(height);
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Показать первый шаг', exact: true })).toBeVisible();
  await hint.getByRole('button', { name: 'Далее →' }).click();
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  const save = page.getByRole('dialog', { name: 'Сохранить сцену', exact: true });
  await save.getByRole('textbox', { name: 'Название сцены', exact: true }).fill('Первый урок с подсказкой');
  await save.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(save).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Показать первый шаг', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Режим показа', exact: true }).click();
  await page.getByRole('button', { name: 'Задача и решение', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Показать первый шаг', exact: true })).toBeVisible();
  await expect(hint).toHaveCount(0);
  await page.getByRole('button', { name: 'Завершить показ', exact: true }).click();
  await expect(hint).toContainText('шаг 5 из 5');
  await page.reload();
  await waitForScene(page);
  await expect(hint).toHaveCount(0);
});
