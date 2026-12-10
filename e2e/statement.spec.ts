import {
  closeDrawingTools,
  chooseDrawingTool,
  expectDrawingToolState,
  drawingTools,
  fillTaskField,
  openTaskFields,
  openStatementEditor,
  canvas,
  clickScene,
  findPointSpot,
  openFigureEditor,
  SPOT,
  waitForSavedDraft,
  waitForScene,
  waitForStoredWork,
  methodLine,
  openMethodChoice,
  openWalkthrough,
  walkthroughCard,
  walkthroughEntry,
  exitWalkthrough,
} from './helpers';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

async function fillStatementField(page: Page, index: number, names: readonly string[]): Promise<void> {
  await openTaskFields(page);
  const label = await page.locator('.question-field .slot__label').nth(index).innerText();
  await fillTaskField(page, label, names);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openTaskFields(page);
  await expect(page.locator('.save-status__detail')).toHaveText('на устройстве');
});

test('visible control labels are their accessible names', async ({ page }) => {
  await expect((await drawingTools(page)).getByRole('button', { name: 'Поставить точку', exact: true })).toHaveText('Поставить точку');
  await expect(page.getByRole('combobox', { name: 'Что найти', exact: true })).toBeVisible();
  const mismatches = await (await drawingTools(page)).locator('button').evaluateAll((buttons) =>
    buttons.flatMap((button) => {
      const visible = button.textContent?.trim() ?? '';
      const accessible = button.getAttribute('aria-label') ?? '';
      return accessible.toLocaleLowerCase('ru-RU').includes(visible.toLocaleLowerCase('ru-RU')) ? [] : [{ visible, accessible }];
    }),
  );
  expect(mismatches).toEqual([]);
  await closeDrawingTools(page);
});

test("the live objects of the starting template follow the figure's parameters", async ({ page }) => {
  await expect(page.getByRole('button', { name: 'Объект условия, параметр: Длина ребра: 4' })).toBeVisible();
  await openFigureEditor(page, false);
  await page.getByLabel('Длина ребра', { exact: true }).fill('5');
  await openTaskFields(page);
  await expect(page.getByRole('button', { name: 'Объект условия, параметр: Длина ребра: 5' })).toBeVisible();

  await openStatementEditor(page);
  const heights = await page
    .locator('.statement-token button')
    .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().height));
  expect(heights.length).toBeGreaterThan(0);
  expect(heights.every((height) => height >= 40)).toBe(true);

  const undersized = await page
    .locator(
      '.task-panel button:visible, .task-panel select:visible, .task-panel textarea:visible, .task-panel [contenteditable="true"]:visible',
    )
    .evaluateAll((controls) =>
      controls.flatMap((control) => {
        const height = control.getBoundingClientRect().height;
        return height < 40 ? [{ label: control.getAttribute('aria-label') ?? control.textContent?.trim(), height }] : [];
      }),
    );
  expect(undersized).toEqual([]);
});

test('a teacher inserts a point into continuous text, and a rename and a reload update the token', async ({ page }) => {
  await openStatementEditor(page);
  const editor = page.getByRole('textbox', { name: 'Условие, связанное с фигурой' });
  await openStatementEditor(page);
  await editor.fill('Дана точка .');
  await editor.evaluate((element) => {
    const text = element.querySelector('[data-text-id]')?.firstChild;
    if (!text) throw new Error('text node not found');
    const selection = window.getSelection();
    const range = document.createRange();
    range.setStart(text, 11);
    range.collapse(true);
    selection?.removeAllRanges();
    selection?.addRange(range);
    element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });
  await openStatementEditor(page);
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByLabel('Поиск объекта для условия').fill('Точка A');
  await page.locator('.statement-picker__group').getByRole('option', { name: 'Точка A', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Объект условия, точка: A', exact: true })).toBeVisible();

  await openFigureEditor(page);
  await page.getByRole('textbox', { name: 'Имя вершины A', exact: true }).fill('P');
  await openTaskFields(page);
  await expect(page.getByRole('button', { name: 'Объект условия, точка: P', exact: true })).toHaveText('P');
  // The reload will read the draft, so the rename must be in it. The status
  // row will not do for this: it speaks of the version already written, and an
  // edit that has not reached the write it catches with the words “Only on the device”.
  await waitForSavedDraft(page, '"name":"P"');
  await waitForStoredWork(page);

  await page.reload();
  await waitForScene(page);
  await openTaskFields(page);
  await expect(page.getByRole('button', { name: 'Объект условия, точка: P', exact: true }).locator('.statement-token__label')).toHaveText(
    'P',
  );

  await openFigureEditor(page);
  await page.getByRole('button', { name: 'Удалить вершину P' }).click();
  const removal = page.getByRole('dialog');
  if (await removal.isVisible()) await removal.getByRole('button', { name: /Удалить/ }).click();
  await openTaskFields(page);
  await expect(
    page.getByRole('button', { name: /Объект условия, точка: удалённая точка — недоступен/ }).locator('.statement-token__label'),
  ).toHaveText('удалённая точка');
  await expect(page.getByText('В условии есть недоступные объекты')).toBeVisible();
});

test('search offers only genuine faces of the scene', async ({ page }) => {
  await openStatementEditor(page);
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByLabel('Поиск объекта для условия').fill('Грань');
  const group = page.locator('.statement-picker__group').filter({ has: page.getByRole('heading', { name: 'Грани' }) });
  await expect(group.getByRole('option')).toHaveCount(6);
  const labels = await group.getByRole('option').allTextContents();
  expect(labels.some((label) => label.includes('ABCA₁'))).toBe(false);
});

test('changing the mode and the edited task type is confirmed and cancelled', async ({ page }) => {
  await openStatementEditor(page);
  await page.locator('.statement-text-options summary').click();
  await page.getByRole('button', { name: 'Обычный текст', exact: true }).click();
  const flattenDialog = page.getByRole('dialog', { name: 'Сделать условие обычным текстом?' });
  await expect(flattenDialog).toBeVisible();
  await expect(flattenDialog.getByRole('button', { name: 'Оставить как есть' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(flattenDialog.getByRole('button', { name: 'Заменить связанный текст' })).toBeFocused();
  await page.getByRole('button', { name: 'Заменить связанный текст' }).click();
  await expect(page.getByLabel('Обычный текст условия')).toBeVisible();

  // The history strip in the top bar and the line under the drawing both carry «Отменить»; either takes it back.
  await page.locator('.topbar__history').getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Условие, связанное с фигурой' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Условие, связанное с фигурой' }).fill('Авторское условие');

  await openTaskFields(page);
  await page.getByLabel('Что найти').selectOption({ label: 'Расстояние от точки до плоскости' });
  await expect(page.getByRole('dialog', { name: 'Изменить тип задачи?' })).toBeVisible();
  await page.getByRole('button', { name: 'Заменить условие и данные' }).click();
  await openTaskFields(page);
  await expect(page.getByLabel('Что найти')).toHaveValue('distance-point-plane');
  await expect(page.getByRole('button', { name: /Объект условия, данные задачи: (первая прямая|точка|плоскость)/ }).first()).toBeVisible();

  await expect(methodLine(page)).toBeVisible();
  await expect(await openMethodChoice(page)).toContainText('Метод объёмов');
});

test('an object can be inserted by picking it directly on the figure', async ({ page }) => {
  await openStatementEditor(page);
  const editor = page.getByRole('textbox', { name: 'Условие, связанное с фигурой' });
  await editor.click();
  await openStatementEditor(page);
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByRole('button', { name: 'Выбрать на фигуре' }).click();
  await expect(page.locator('.capture-bar')).toContainText('Выберите точку, линию, грань или тело на любом чертеже');

  await clickScene(page, SPOT.topFace);
  await expect(page.locator('.statement-token--face')).toBeVisible();
});

test('the solution starts closed and leaves with the walkthrough when the data change', async ({ page }) => {
  await fillStatementField(page, 0, ['A', 'B']);
  await fillStatementField(page, 1, ['A', 'C']);
  await openWalkthrough(page);

  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(walkthroughCard(page).locator('.walkthrough__counter')).toHaveText(/^Шагов: \d+$/);
  await expect(page.locator('.step')).toHaveCount(0);
  await page.getByRole('button', { name: 'Показать первый шаг' }).click();
  await expect(page.locator('.step')).toHaveCount(1);
  const firstStep = page.locator('.step').first();
  await page.getByRole('button', { name: 'Итоговый чертёж' }).click();
  await firstStep.focus();
  await page.keyboard.press('Space');
  await expect(firstStep).toHaveAttribute('aria-pressed', 'true');

  await exitWalkthrough(page);
  await openTaskFields(page);
  const firstLine = page.locator('.question-field[data-slot-key="l1"]');
  await firstLine.getByRole('button', { name: 'Изменить поле «Первая прямая»', exact: true }).click();
  await firstLine.getByRole('button', { name: 'Очистить поле «Первая прямая»', exact: true }).click();
  await expect(walkthroughEntry(page)).toBeDisabled();
  await expect(page.locator('.solution__question')).toHaveCount(0);
});

test('multiline text, plain-text paste and Cyrillic survive a reload', async ({ page }) => {
  await openStatementEditor(page);
  const editor = page.getByRole('textbox', { name: 'Условие, связанное с фигурой' });
  await editor.click();
  await page.keyboard.press('Control+A');
  await editor.type('Первая строка');
  await expect.poll(() => editor.evaluate((element) => (element as HTMLElement).innerText)).toBe('Первая строка');
  await editor.press('Enter');
  await editor.type('Вторая строка');
  await expect.poll(() => editor.evaluate((element) => (element as HTMLElement).innerText)).toBe('Первая строка\nВторая строка');
  await editor.press('Shift+Enter');
  await editor.type('Третья строка');
  await expect
    .poll(() => editor.evaluate((element) => (element as HTMLElement).innerText))
    .toBe('Первая строка\nВторая строка\nТретья строка');
  await editor.evaluate((element) => {
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(element);
    range.collapse(false);
    selection?.removeAllRanges();
    selection?.addRange(range);
    const transfer = new DataTransfer();
    transfer.setData('text/plain', '\nЧетвёртая строка\nПятая строка');
    element.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }));
  });
  await expect.poll(() => editor.evaluate((element) => (element as HTMLElement).innerText)).toContain('Пятая строка');
  await editor.evaluate((element) => {
    element.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    const composed = document.createTextNode(' — ёж');
    const active = window.getSelection()?.getRangeAt(0);
    active?.insertNode(composed);
    element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertCompositionText', data: ' — ёж', isComposing: true }));
    element.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: ' — ёж' }));
  });

  const expected = 'Первая строка\nВторая строка\nТретья строка\nЧетвёртая строка\nПятая строка — ёж';
  await expect.poll(() => editor.evaluate((element) => (element as HTMLElement).innerText)).toBe(expected);
  await waitForSavedDraft(page, 'Пятая строка — ёж');
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openTaskFields(page);
  await openStatementEditor(page);
  await expect.poll(() => editor.evaluate((element) => (element as HTMLElement).innerText)).toBe(expected);
});

test('the picker is driven by the keyboard and leaves no hidden pick on the scene', async ({ page }) => {
  await openStatementEditor(page);
  const editor = page.getByRole('textbox', { name: 'Условие, связанное с фигурой' });
  await editor.click();
  await openStatementEditor(page);
  await editor.press('@');
  const search = page.getByRole('combobox', { name: 'Поиск объекта для условия' });
  await search.fill('Точка A');
  await search.press('Enter');
  await expect(page.getByRole('button', { name: 'Объект условия, точка: A', exact: true })).toBeVisible();

  await openStatementEditor(page);
  await editor.press('@');
  await expect(search).toBeFocused();
  await search.press('Escape');
  await expect(search).toHaveCount(0);
  await expect(editor).toBeFocused();

  await openStatementEditor(page);
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  const scenePick = page.getByRole('button', { name: 'Выбрать на фигуре' });
  await scenePick.click();
  await expect(page.locator('.capture-bar')).toContainText('Вставка в условие');
  await page.getByRole('button', { name: 'Остановить выбор', exact: true }).click();
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await expect(scenePick).toBeFocused();
  await expect(search).toBeVisible();

  await scenePick.click();
  await expect(page.getByRole('button', { name: 'Остановить выбор', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Остановить выбор', exact: true })).toHaveCount(0);
  await expect(scenePick).toBeFocused();
  await expect(search).toBeVisible();

  await page.getByRole('button', { name: 'Закрыть выбор' }).click();
  await expect(search).toHaveCount(0);
  await expect(editor).toBeFocused();
});

test('prepared data is deactivated and cleared only explicitly', async ({ page }) => {
  await fillStatementField(page, 0, ['A', 'B']);
  await fillStatementField(page, 1, ['C', 'D']);
  const operands = page.locator('.statement-token--taskField .statement-token__value');
  const before = await operands.allTextContents();
  await clickScene(page, SPOT.topFace);
  expect(await operands.allTextContents()).toEqual(before);
  const firstLine = page.locator('.question-field[data-slot-key="l1"]');
  await firstLine.getByRole('button', { name: 'Изменить поле «Первая прямая»', exact: true }).click();
  await firstLine.getByRole('button', { name: 'Очистить поле «Первая прямая»', exact: true }).click();
  await expect(operands.first()).toHaveText('первая прямая');
  await page.locator('.topbar__history').getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(operands.first()).toHaveText('AB');
});

/**
 * The statement and the task data are two views of one state: a placeholder in the text is the same
 * field as a row in “Problem data”, and it works through the same actions.
 */
test('a statement placeholder switches picking on the drawing on and offers only what fits', async ({ page }) => {
  await chooseDrawingTool(page, 'Двигать точки');
  const vertexA = await findPointSpot(page, 'A');
  await chooseDrawingTool(page, 'Выбор объектов');

  const operand = page.locator('.statement-token--taskField .statement-token__value').first();
  await page
    .getByRole('button', { name: /Объект условия, данные задачи: (первая прямая|точка|плоскость)/ })
    .first()
    .click();

  // The drawing awaits an object at once — there is no separate button to press for it.
  await expect(page.locator('.capture-bar')).toContainText('Первая прямая');
  const field = page.locator('.question-field[data-slot-key="l1"]');
  const list = field.locator('.question-operand-picker');
  await expect(list).toBeVisible();
  await expect(list.getByRole('button', { name: 'Точка A', exact: true })).toBeVisible();
  await expect(list.getByRole('button', { name: /^Прямая / }).first()).toBeVisible();
  await expect(list.getByRole('button', { name: /^Грань / })).toHaveCount(0);

  // A click on the drawing and a choice from the list fill one and the same field.
  await clickScene(page, vertexA);
  await expect(operand).toHaveText('первая прямая');
  // Read the exact operand text independently of its visible removal action.
  await expect
    .poll(() =>
      field.locator('.chip').evaluateAll((chips) =>
        chips.map((chip) => {
          const value = chip.cloneNode(true) as HTMLElement;
          value.querySelector('.chip__remove')?.remove();
          return value.textContent?.trim() ?? '';
        }),
      ),
    )
    .toEqual(['A']);
  await expect(field.locator('.chip__remove')).toHaveAttribute('aria-label', 'Убрать точку A из поля «Первая прямая»');
  await expect(field.locator('.slot__count')).toHaveText('1/2');
  await expect(page.locator('.statement-token--taskField').first()).toBeVisible();

  // The list stays open until the field is filled, and puts the object into the same field.
  await list.getByRole('button', { name: 'Точка B', exact: true }).click();
  await expect(operand).toHaveText('AB');
  await expect(list).toHaveCount(0);
  await expect(page.locator('.capture-bar')).toContainText('Вторая прямая');
  await expect(page.getByRole('searchbox', { name: 'Поиск объекта для поля «Вторая прямая»' })).toBeFocused();
  // The field stayed a field: the list put the object into the data, and did not replace the placeholder.
  await expect(page.locator('.statement-token--taskField')).toHaveCount(2);
});

test('Escape cancels a field picker before the next drawing click', async ({ page }) => {
  await chooseDrawingTool(page, 'Двигать точки');
  const vertexA = await findPointSpot(page, 'A');
  await chooseDrawingTool(page, 'Выбор объектов');
  const operand = page.locator('.statement-token--taskField .statement-token__value').first();
  await operand.click();
  await expect(page.locator('.capture-bar')).toContainText('Первая прямая');
  await page.getByRole('searchbox', { name: 'Поиск объекта для поля «Первая прямая»' }).press('Escape');
  await expect(page.locator('.question-operand-picker')).toHaveCount(0);
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  await clickScene(page, vertexA);
  await expect(operand).toHaveText('первая прямая');
  await operand.click();
  await expect(page.locator('.question-field[data-slot-key="l1"] .slot__count')).toHaveText('0/2');
});

test("a placeholder's cross first erases the selection and removes the mention only from an empty field", async ({ page }) => {
  await fillStatementField(page, 0, ['A', 'B']);
  const operand = page.locator('.statement-token--taskField .statement-token__value').first();
  await expect(operand).toHaveText('AB');
  // The cross at the field's place in the statement text — not at the data row: they follow one rule.
  const editor = page.locator('.statement-editor');
  await openStatementEditor(page);
  await editor.getByRole('button', { name: 'Очистить поле «Первая прямая»' }).click();
  await expect(operand).toHaveText('первая прямая');
  await expect(page.getByRole('button', { name: /Объект условия, данные задачи: (первая прямая|точка|плоскость)/ }).first()).toBeVisible();

  await openStatementEditor(page);
  await editor.getByRole('button', { name: 'Убрать «первая прямая» из текста условия' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Не называть это поле в условии?' });
  await expect(dialog).toContainText('останется в данных задачи');
  await dialog.getByRole('button', { name: 'Убрать из текста' }).click();

  const slot = page.locator('.slot').filter({ has: page.getByText('Первая прямая', { exact: true }) });
  await expect(slot).toContainText('Условие не называет это поле');
  await slot.getByRole('button', { name: 'Вернуть в условие' }).click();
  await expect(page.locator('.question-field')).toHaveCount(2);
  await expect(page.locator('.slot__unnamed')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Объект условия, данные задачи: (первая прямая|точка|плоскость)/ }).first()).toBeVisible();
});

test('the linked statement precedes canonical fields and both retain the same values after reload', async ({ page }) => {
  const fields = page.locator('.question-field');
  await expect(fields).toHaveCount(2);
  await expect(fields.first()).toContainText('Первая прямая');
  await expect(fields.nth(1)).toContainText('Вторая прямая');
  const question = (await page.locator('.question-section').boundingBox())!;
  const statement = (await page.locator('.statement-mode').boundingBox())!;
  expect(statement.y + statement.height).toBeLessThanOrEqual(question.y);
  await fillTaskField(page, 'Первая прямая', ['A', 'B']);
  await fields.first().getByRole('button', { name: 'Изменить поле «Первая прямая»', exact: true }).click();
  await expect(fields.first().locator('.chip').first()).toBeVisible();
  await expect(fields.first().locator('.chip')).toHaveCount(2);
  await expect(fields.first().locator('.chip__remove').first()).toHaveAttribute('aria-label', 'Убрать точку A из поля «Первая прямая»');
  await expect(fields.first().locator('.chip__remove').nth(1)).toHaveAttribute('aria-label', 'Убрать точку B из поля «Первая прямая»');
  const operand = page.locator('.statement-token--taskField .statement-token__value').first();
  await expect(operand).toHaveText('AB');
  await expect(page.locator('.capture-bar')).toContainText('Вторая прямая');
  await waitForSavedDraft(page, '"l1":["A","B"]');
  await page.reload();
  await waitForScene(page);
  await openTaskFields(page);
  await expect(fields).toHaveCount(2);
  await fields.first().getByRole('button', { name: 'Изменить поле «Первая прямая»', exact: true }).click();
  await expect(fields.first().locator('.chip').first()).toBeVisible();
  await expect(fields.first().locator('.chip')).toHaveCount(2);
  await expect(fields.first().locator('.chip__remove').first()).toHaveAttribute('aria-label', 'Убрать точку A из поля «Первая прямая»');
  await expect(fields.first().locator('.chip__remove').nth(1)).toHaveAttribute('aria-label', 'Убрать точку B из поля «Первая прямая»');
  await expect(operand).toHaveText('AB');
  await expect(page.locator('.capture-bar')).toHaveCount(0);
});

test('the data block never folds where it is the only surface', async ({ page }) => {
  // The statement block mentions the task data too, so the block is taken by its own
  // heading rather than by the words it contains.
  const data = page.locator('.question-section');

  // A linked statement with one field unnamed: the divergence is visible only here.
  const editor = page.locator('.statement-editor');
  await openStatementEditor(page);
  await editor.getByRole('button', { name: 'Убрать «первая прямая» из текста условия' }).first().click();
  await page.getByRole('dialog', { name: 'Не называть это поле в условии?' }).getByRole('button', { name: 'Убрать из текста' }).click();

  await expect(page.locator('.slot').first()).toBeVisible();
  await expect(page.locator('.slot').filter({ hasText: 'Условие не называет это поле' })).toHaveCount(1);
  await expect(data.locator('.question-field')).toHaveCount(2);
  await expect(data.getByRole('button', { name: 'Показать поля' })).toHaveCount(0);

  // Plain text has no places for fields at all, so the block stays the only surface.
  await openStatementEditor(page);
  await page.locator('.statement-text-options summary').click();
  await page.getByRole('button', { name: 'Обычный текст', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Сделать условие обычным текстом?' })
    .getByRole('button', { name: 'Заменить связанный текст' })
    .click();
  await expect(page.locator('.slot').first()).toBeVisible();
  await expect(data.locator('.question-field')).toHaveCount(2);
  await expect(data.getByRole('button', { name: 'Показать поля' })).toHaveCount(0);
  await expect(data.getByRole('button', { name: 'Очистить данные' })).toBeVisible();
});

test('references are picked from the net and the projection', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await openStatementEditor(page);
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByRole('button', { name: 'Выбрать на фигуре' }).click();
  await page.getByTestId('net-point').first().click({ force: true });
  await expect(page.locator('.statement-token--point')).toBeVisible();

  await openStatementEditor(page);
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByRole('button', { name: 'Выбрать на фигуре' }).click();
  await page.locator('.net-cut').first().click({ force: true });
  await expect(page.locator('.statement-token--line')).toBeVisible();

  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await openStatementEditor(page);
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByRole('button', { name: 'Выбрать на фигуре' }).click();
  await page.getByTestId('projection-face').first().click({ force: true });
  await expect(page.locator('.statement-token--face')).toBeVisible();
});

test('statement selection preserves an unfinished segment as an independent transaction', async ({ page }) => {
  const pointLabels = page.locator('.viewport-labels .scene-label__name');
  const initialPointCount = await pointLabels.count();
  await chooseDrawingTool(page, 'Строить отрезки');
  await clickScene(page, SPOT.topFace);
  await expect(page.getByText(/Отрезок начат в/)).toBeVisible();
  await expect(pointLabels).toHaveCount(initialPointCount + 1);

  await openStatementEditor(page);
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByRole('button', { name: 'Выбрать на фигуре' }).click();
  await clickScene(page, SPOT.rightFace);
  await expect(page.locator('.statement-token--face')).toBeVisible();
  await expect(page.getByText(/Отрезок начат в/)).toBeVisible();
  await expect(pointLabels).toHaveCount(initialPointCount + 1);
  await expect((await drawingTools(page)).getByRole('button', { name: 'Строить отрезки' })).toHaveAttribute('aria-pressed', 'true');
  await closeDrawingTools(page);

  // The same pending endpoint remains usable after the statement picker closes.
  await clickScene(page, SPOT.faceFreeOther);
  await expect(page.getByText(/Отрезок начат в/)).toHaveCount(0);
  await expect(pointLabels).toHaveCount(initialPointCount + 2);

  // The completed line and the statement insertion are adjacent, independent history
  // steps. Neither Undo nor Redo exposes the private, line-owned first endpoint alone.
  await page.locator('.topbar__history').getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(page.locator('.statement-token--face')).toBeVisible();
  await expect(pointLabels).toHaveCount(initialPointCount);
  await page.locator('.topbar__history').getByRole('button', { name: 'Отменить', exact: true }).click();
  await expect(page.locator('.statement-token--face')).toHaveCount(0);
  await expect(pointLabels).toHaveCount(initialPointCount);

  await page.locator('.topbar__history').getByRole('button', { name: 'Вернуть', exact: true }).click();
  await expect(page.locator('.statement-token--face')).toBeVisible();
  await expect(pointLabels).toHaveCount(initialPointCount);
  await page.locator('.topbar__history').getByRole('button', { name: 'Вернуть', exact: true }).click();
  await expect(pointLabels).toHaveCount(initialPointCount + 2);
});

test('statement selection suspends a sketch line through Escape, Undo and completion', async ({ page }) => {
  await page.getByRole('button', { name: 'Набросок', exact: true }).click();
  const sketch = page.getByTestId('sketch');
  const stage = await sketch.boundingBox();
  if (!stage) throw new Error('The sketch is not drawn');
  const first = { x: stage.x + stage.width * 0.35, y: stage.y + stage.height * 0.45 };
  const second = { x: stage.x + stage.width * 0.65, y: stage.y + stage.height * 0.45 };
  const points = sketch.getByTestId('sketch-point');
  const lines = sketch.getByTestId('sketch-line');
  const pointTokens = page.locator('.statement-token--point');
  const undo = page.locator('.topbar__history').getByRole('button', { name: 'Отменить', exact: true });
  const redo = page.locator('.topbar__history').getByRole('button', { name: 'Вернуть', exact: true });

  await chooseDrawingTool(page, 'Линия / ломаная');
  await page.mouse.click(first.x, first.y);
  await expect(points).toHaveCount(1);
  await expect(page.locator('.center-status')).toContainText('Укажите следующую точку');

  // Escape first leaves the line alone and exits only canvas reference capture. Its
  // trigger regains focus; the second Escape then cancels the still-private line.
  await openStatementEditor(page);
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  const scenePick = page.getByRole('button', { name: 'Выбрать на фигуре' });
  await scenePick.click();
  await expect(page.getByRole('button', { name: 'Остановить выбор', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(scenePick).toBeFocused();
  await expect(points).toHaveCount(1);
  await expect(page.locator('.center-status')).toContainText('Укажите следующую точку');
  await page.keyboard.press('Escape');
  await expect(points).toHaveCount(0);
  await expect(lines).toHaveCount(0);
  await page.getByRole('button', { name: 'Закрыть выбор' }).click();
  await expectDrawingToolState(page, 'Линия / ломаная', true);

  // A list insertion is public immediately, while Undo first consumes only the private
  // endpoint. A second Undo travels the statement history.
  await page.mouse.click(first.x, first.y);
  await openStatementEditor(page);
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  const search = page.getByRole('combobox', { name: 'Поиск объекта для условия' });
  await search.fill('Точка A');
  await page.getByRole('option', { name: 'Точка A', exact: true }).click();
  await expect(pointTokens).toHaveCount(1);
  await expect(points).toHaveCount(1);
  await undo.click();
  await expect(points).toHaveCount(0);
  await expect(pointTokens).toHaveCount(1);
  await expectDrawingToolState(page, 'Линия / ломаная', true);
  await undo.click();
  await expect(pointTokens).toHaveCount(0);
  await redo.click();
  await expect(pointTokens).toHaveCount(1);

  // Completing a second suspended line leaves its new statement token as the preceding
  // Undo step; Redo restores the line without ever exposing one orphan endpoint.
  await page.mouse.click(first.x, first.y);
  await openStatementEditor(page);
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByRole('combobox', { name: 'Поиск объекта для условия' }).fill('Точка B');
  await page.getByRole('option', { name: 'Точка B', exact: true }).click();
  await expect(pointTokens).toHaveCount(2);
  await page.mouse.click(second.x, second.y);
  await page.getByRole('button', { name: 'Завершить ломаную' }).click();
  await expect(lines).toHaveCount(1);
  await expect(points).toHaveCount(2);
  await expect(page.locator('.center-status')).not.toContainText('Укажите следующую точку');

  await undo.click();
  await expect(lines).toHaveCount(0);
  await expect(points).toHaveCount(0);
  await expect(pointTokens).toHaveCount(2);
  await undo.click();
  await expect(pointTokens).toHaveCount(1);
  await redo.click();
  await expect(pointTokens).toHaveCount(2);
  await redo.click();
  await expect(lines).toHaveCount(1);
  await expect(points).toHaveCount(2);
});

/**
 * One click on one edge, one name.
 *
 * The ends of a line reach the reducer in the order the ray met them, and the statement
 * used to spell that order out: the object menu over the very same edge said “Edge AB”
 * while the token in the sentence read «BA». The check goes through the drawing rather
 * than through the lists of “Problem data”, because that is where the two orders part.
 */
test('a line is called the same by the object menu and by the statement', async ({ page }) => {
  await chooseDrawingTool(page, 'Двигать точки');
  const a = await findPointSpot(page, 'A');
  const b = await findPointSpot(page, 'B');
  // A third of the way along AB and a touch inside the face: the ray has to meet the edge
  // itself rather than a vertex at either end of it.
  const spot: [number, number] = [a[0] + (b[0] - a[0]) * 0.35, a[1] + (b[1] - a[1]) * 0.35 - 0.012];

  await chooseDrawingTool(page, 'Выбор объектов');
  const bounds = await canvas(page).boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  await page.mouse.click(bounds.x + bounds.width * spot[0], bounds.y + bounds.height * spot[1], { button: 'right' });
  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await expect(menu.locator('.scene-context-menu__title')).toHaveText(/^Ребро /);
  const named = (await menu.locator('.scene-context-menu__title').innerText()).replace('Ребро ', '').trim();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  // Keep the field's capture active while naming the edge; Escape cancels the capture.
  await page.locator('.statement-token--taskField').first().getByRole('button').first().click();
  await expect(page.locator('.capture-bar')).toContainText('Первая прямая');
  await clickScene(page, spot);

  await expect(page.locator('.statement-token--taskField .statement-token__value').first()).toHaveText(named);
  // And the sentence a teacher reads out loud says the same name in place.
  await expect(page.getByRole('textbox', { name: 'Условие, связанное с фигурой' })).toContainText(`прямыми ${named}`);
});

test('the condition opens readable and wording changes remain after finishing and reloading', async ({ page }) => {
  const surface = page.locator('.statement-editor__surface');
  await expect(surface).toHaveAttribute('contenteditable', 'false');
  await expect(page.getByRole('button', { name: 'Вставить объект' })).toHaveCount(0);
  await expect(surface.locator('.statement-token__remove')).toHaveCount(0);
  await openStatementEditor(page);
  await expect(surface).toBeFocused();
  await surface.fill('Teacher-authored condition.');
  await page.getByRole('button', { name: 'Завершить редактирование', exact: true }).click();
  await expect(surface).toHaveAttribute('contenteditable', 'false');
  await expect(surface).toHaveText('Teacher-authored condition.');
  await waitForSavedDraft(page, 'Teacher-authored condition.');
  await page.reload();
  await waitForScene(page);
  await expect(surface).toHaveText('Teacher-authored condition.');
  await expect(surface).toHaveAttribute('contenteditable', 'false');
});
