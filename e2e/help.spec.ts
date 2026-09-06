import { expect, test } from './fixtures';
import { waitForScene } from './helpers';

/**
 * Built-in help, read the way a teacher reads it.
 *
 * The dialog used to lay all seven topics out as one scroll — some forty thousand
 * characters — while the chips above it merely scrolled to a heading. What is checked here
 * is the observable property, not the markup: exactly one topic is on screen, a press on a
 * chip replaces it, and the whole strip is reachable without a mouse.
 */
const TOPICS: readonly { title: string; marker: string }[] = [
  { title: 'Начало работы', marker: 'Постройте фигуру' },
  { title: 'Точки и отрезки', marker: 'Добавьте точки построением' },
  { title: 'Развёртка и проекция', marker: 'Разверните фигуру на плоскость' },
  { title: 'Набросок', marker: 'Нарисуйте условный чертёж' },
  { title: 'Оформление', marker: 'Сделайте из фигуры чертёж' },
  { title: 'История и задача', marker: 'Отменяйте смело' },
  { title: 'Сохранение', marker: 'Читайте статус текущей задачи' },
];

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await page.getByRole('button', { name: 'Справка' }).click();
  await expect(page.getByRole('dialog', { name: 'Как работать с площадкой' })).toBeVisible();
});

function help(page: import('@playwright/test').Page) {
  return page.getByRole('dialog', { name: 'Как работать с площадкой' });
}

test('a chip press swaps the visible topic instead of scrolling past the other six', async ({ page }) => {
  const dialog = help(page);
  const panel = dialog.getByRole('tabpanel');
  await expect(panel).toHaveCount(1);

  for (const topic of TOPICS) {
    await dialog.getByRole('tab', { name: topic.title, exact: true }).click();
    await expect(panel).toHaveCount(1);
    await expect(panel).toContainText(topic.marker);
    for (const other of TOPICS) {
      if (other === topic) continue;
      await expect(panel).not.toContainText(other.marker);
    }
    // Which topic is open is visible on its own, without a hover: exactly one chip is
    // marked, and it is the one whose panel is on screen.
    await expect(dialog.getByRole('tab', { selected: true })).toHaveCount(1);
    await expect(dialog.getByRole('tab', { selected: true })).toHaveText(topic.title);
  }
});

test('the topic strip is reachable with the keyboard alone', async ({ page }) => {
  const dialog = help(page);
  const panel = dialog.getByRole('tabpanel');
  await dialog.getByRole('tab', { name: TOPICS[0].title, exact: true }).focus();

  await page.keyboard.press('ArrowRight');
  await expect(panel).toContainText(TOPICS[1].marker);
  // Focus travels with the selection; without that the next arrow would go nowhere.
  await expect(dialog.getByRole('tab', { name: TOPICS[1].title, exact: true })).toBeFocused();

  await page.keyboard.press('End');
  const last = TOPICS[TOPICS.length - 1];
  await expect(panel).toContainText(last.marker);
  await expect(dialog.getByRole('tab', { name: last.title, exact: true })).toBeFocused();

  await page.keyboard.press('Home');
  await expect(panel).toContainText(TOPICS[0].marker);

  // The arrow keys belong to the strip, not to the dialog: Escape still closes it.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('help topic chips stay finger-sized', async ({ page }) => {
  const heights = await help(page).getByRole('tab')
    .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
  expect(heights).toHaveLength(TOPICS.length);
  expect(heights.every((height) => height >= 40)).toBe(true);
});
