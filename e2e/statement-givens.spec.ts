import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';
import { fillTaskField, waitForSavedDraft, waitForScene } from './helpers';

test('a teacher authors, reopens, and restores generated problem givens', async ({ page }, testInfo) => {
  const board = testInfo.project.name === 'board';
  const copy = board
    ? {
        tab: 'Задача',
        editProblem: 'Изменить задачу',
        editGivens: 'Изменить данные условия',
        givens: 'Данные условия',
        apply: 'Применить',
        cancel: 'Отмена',
        automatic: 'Вернуть автоматические данные',
        firstLine: 'Первая прямая',
        secondLine: 'Вторая прямая',
        undo: 'Отменить',
      }
    : {
        tab: 'Problem',
        editProblem: 'Edit problem',
        editGivens: 'Edit givens',
        givens: 'Givens',
        apply: 'Apply',
        cancel: 'Cancel',
        automatic: 'Use automatic givens',
        firstLine: 'First line',
        secondLine: 'Second line',
        undo: 'Undo',
      };
  const press = (control: Locator) => (board ? control.tap() : control.click());
  await page.goto(`/?lang=${board ? 'ru' : 'en'}`);
  await waitForScene(page);
  const problemTab = page.getByRole('tab', { name: copy.tab, exact: true });
  await press(problemTab);
  const panel = page.locator('#work-problem');
  const edit = panel.getByRole('button', { name: copy.editGivens, exact: true });
  const input = panel.getByRole('textbox', { name: copy.givens, exact: true });
  const apply = panel.getByRole('button', { name: copy.apply, exact: true });
  const cancel = panel.getByRole('button', { name: copy.cancel, exact: true });
  const reset = panel.getByRole('button', { name: copy.automatic, exact: true });
  const autoGivens = panel.locator('.statement-token--parameter');
  const questions = panel.locator('.statement-token--taskField .statement-token__label');
  const text = '  In cube ABCDA₁B₁C₁D₁,\nthe edge length is  4.  ';
  const authored = panel.getByText('the edge length is 4.', { exact: false });

  await expect(autoGivens).toBeVisible();
  await press(edit);
  await expect(input).toBeFocused();
  for (const control of [edit, input, apply, cancel]) {
    await expect(control).toBeVisible();
    expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(board ? 48 : 40);
  }
  await input.fill(text);
  await press(edit);
  await expect(input).toBeHidden();
  await expect(autoGivens).toBeVisible();
  await press(edit);
  await expect(input).toHaveValue(text);
  await press(apply);
  await expect(edit).toBeFocused();
  await expect(authored).toBeVisible();
  await expect(autoGivens).toHaveCount(0);

  await fillTaskField(page, copy.firstLine, ['A', 'B']);
  await fillTaskField(page, copy.secondLine, ['C', 'D']);
  await expect(questions).toHaveText(['AB', 'CD']);
  await expect(authored).toBeVisible();
  await waitForSavedDraft(page, `"commonGivens":${JSON.stringify(text)}`);
  await waitForSavedDraft(page, '"l2":["C","D"]');
  await page.reload();
  await waitForScene(page);
  if ((await problemTab.getAttribute('aria-selected')) !== 'true') await press(problemTab);

  await expect(authored).toBeVisible();
  await expect(questions).toHaveText(['AB', 'CD']);
  await expect(edit).toBeHidden();
  await press(panel.getByRole('button', { name: copy.editProblem, exact: true }));
  await press(edit);
  await input.fill('A draft that is cancelled');
  await press(cancel);
  await press(edit);
  await expect(input).toHaveValue(text);
  await input.fill('');
  await press(apply);
  await expect(authored).toHaveCount(0);
  await expect(autoGivens).toHaveCount(0);
  await expect(questions).toHaveText(['AB', 'CD']);

  await press(edit);
  await expect(input).toHaveValue('');
  await press(reset);
  await expect(autoGivens).toBeVisible();
  const undo = page.locator('.topbar__history').getByRole('button', { name: copy.undo, exact: true });
  await press(undo);
  await expect(autoGivens).toHaveCount(0);
  await expect(authored).toHaveCount(0);
  await press(undo);
  await expect(authored).toBeVisible();
  await expect(questions).toHaveText(['AB', 'CD']);
});
