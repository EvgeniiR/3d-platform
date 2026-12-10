import { expect, test } from './fixtures';
import {
  fillTaskField,
  openStatementEditor,
  openTaskFields,
  openWalkthrough,
  openWorkPanel,
  waitForSavedDraft,
  waitForScene,
} from './helpers';

test('a teacher adds a proof part before the question and the walkthrough addresses the calculated part after reload', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openTaskFields(page);
  await page.getByRole('combobox', { name: 'Что найти', exact: true }).selectOption('segment-length');
  await fillTaskField(page, 'Отрезок', ['A', 'B']);
  await openStatementEditor(page);
  await page.getByText('Подпункты', { exact: true }).click();
  await page.getByRole('button', { name: 'Добавить текстовый пункт', exact: true }).click();
  const prompt = 'Докажите, что диагонали грани ABCD равны.';
  await page.getByRole('textbox', { name: 'Текст пункта а)', exact: true }).fill(prompt);
  await page.getByRole('button', { name: 'Завершить редактирование', exact: true }).click();
  const statement = page.getByRole('textbox', { name: 'Условие, связанное с фигурой', exact: true });
  await expect(statement).toContainText(`а) ${prompt}`);
  await expect(statement).toContainText('б) Найдите длину отрезка AB.');
  await waitForSavedDraft(page, prompt);

  const solution = await openWalkthrough(page);
  await expect(solution.getByText('Решение пункта б)', { exact: true })).toBeVisible();
  await expect(solution.getByTestId('walkthrough-answer')).toContainText('Ответ к пункту б)');
  await page.reload();
  await waitForScene(page);
  await openWorkPanel(page, 'problem');
  await expect(statement).toContainText(`а) ${prompt}`);
  const reopened = await openWalkthrough(page);
  await expect(reopened.getByText('Решение пункта б)', { exact: true })).toBeVisible();
});
