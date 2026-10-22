import type { Locator } from '@playwright/test';
import { test, expect } from './fixtures';
import {
  libraryButton,
  libraryDialog,
  nextFrames,
  useCoarsePointer,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
  walkthroughEntry,
} from './helpers';

const title = 'Пирамида: вид сечения через K и L параллельно SC';
for (const board of [false, true]) {
  test.describe(board ? 'qualitative school proof on the board' : 'qualitative school proof on the desktop', () => {
    test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: board ? 2 : 1, hasTouch: board });
    test('opens a public school proof, presents its exclusions and restores the task', async ({ page }, info) => {
      test.setTimeout(Math.max(info.timeout, 180_000));
      const activate = async (control: Locator) => {
        if (board) await control.tap();
        else await control.click();
      };
      if (board) await useCoarsePointer(page);
      await page.goto('/');
      await waitForScene(page, false);
      const welcome = page.getByRole('dialog', { name: 'Знакомство с площадкой', exact: true });
      if (await welcome.isVisible()) await activate(welcome.getByRole('button', { name: 'Пропустить', exact: true }));
      await activate(libraryButton(page));
      const library = libraryDialog(page);
      await activate(library.getByRole('tab', { name: 'Задачник', exact: true }));
      await activate(library.getByRole('button', { name: 'Все задачи' }));
      await library.getByLabel('Фигура в задачнике', { exact: true }).selectOption('triangular-pyramid');
      await library.getByLabel('Тип задачи', { exact: true }).selectOption('section-kind');
      await activate(library.locator('.library-item').filter({ hasText: title }).first());
      await activate(
        library.getByRole('complementary', { name: 'Просмотр задачи' }).getByRole('button', { name: 'Открыть задачу', exact: true }),
      );
      const replace = page.getByRole('dialog', { name: 'Открыть другую задачу?' });
      if (await replace.isVisible()) await activate(replace.getByRole('button', { name: 'Открыть задачу', exact: true }));
      await expect(library).not.toBeVisible();
      const group = page.getByRole('group', { name: 'Метод решения', exact: true });
      const change = page.getByRole('button', { name: /^Сменить/ });
      if (!(await group.isVisible())) await activate(change);
      const radio = group.locator('input[type="radio"][value="synthetic"]');
      if (!(await radio.isChecked())) await activate(radio);
      else await activate(change);
      await activate(walkthroughEntry(page));
      const card = walkthroughCard(page);
      await expect(card).toBeVisible();
      await activate(card.getByRole('button', { name: 'Показать все шаги', exact: true }));
      const rows = card.locator('.steps > li');
      await expect(rows).toHaveCount(30);
      const comparison = rows.filter({ has: page.locator('.step__title').filter({ hasText: 'Сравнение сторон' }) }).first();
      await activate(comparison.locator('button.step'));
      await expect(comparison.locator('.katex')).not.toHaveCount(0);
      await nextFrames(page);
      await page.screenshot({ path: info.outputPath('qualitative-comparison.png') });
      await activate(rows.last().locator('button.step'));
      await activate(card.getByRole('button', { name: 'Показать ответ', exact: true }));
      await expect(card).toContainText('трапеция');
      await page.screenshot({ path: info.outputPath('complete-classification.png') });
      await activate(card.getByRole('button', { name: 'Свернуть', exact: true }));
      const remote = page.locator('.step-remote');
      await expect(remote).toBeVisible();
      await activate(remote.getByRole('button', { name: 'Развернуть разбор', exact: true }));
      await expect(card).toBeVisible();
      await activate(card.getByRole('button', { name: 'Вернуться к задаче', exact: true }));
      await waitForStoredWork(page);
      await page.reload();
      await waitForScene(page, true, ['S', 'A', 'B', 'C', 'K', 'L']);
      await expect(walkthroughCard(page)).toHaveCount(0);
      await expect(walkthroughEntry(page)).toBeVisible();
      await activate(walkthroughEntry(page));
      await expect(walkthroughCard(page)).toBeVisible();
      await page.screenshot({ path: info.outputPath('after-reload.png') });
    });
  });
}
