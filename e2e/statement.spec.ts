import { expect, test } from './fixtures';
import { clickScene, SPOT, waitForSavedDraft, waitForScene } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await expect(page.locator('.save-status')).toContainText('Только на устройстве');
});

test('живые объекты стартового шаблона следуют за параметрами фигуры', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'Объект условия, параметр: 4' })).toBeVisible();
  await page.getByLabel('Длина ребра', { exact: true }).fill('5');
  await expect(page.getByRole('button', { name: 'Объект условия, параметр: 5' })).toBeVisible();

  const heights = await page.locator('.statement-token button').evaluateAll((buttons) =>
    buttons.map((button) => button.getBoundingClientRect().height),
  );
  expect(heights.length).toBeGreaterThan(0);
  expect(heights.every((height) => height >= 40)).toBe(true);

  const undersized = await page.locator(
    '.task-panel button:visible, .task-panel select:visible, .task-panel textarea:visible, .task-panel [contenteditable="true"]:visible',
  ).evaluateAll((controls) => controls.flatMap((control) => {
    const height = control.getBoundingClientRect().height;
    return height < 40 ? [{ label: control.getAttribute('aria-label') ?? control.textContent?.trim(), height }] : [];
  }));
  expect(undersized).toEqual([]);
});

test('учитель вставляет точку в цельный текст, а переименование и reload обновляют токен', async ({ page }) => {
  const editor = page.getByRole('textbox', { name: 'Условие, связанное с фигурой' });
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
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByLabel('Поиск объекта для условия').fill('Точка A');
  await page.locator('.statement-picker__group').getByRole('option', { name: 'Точка A', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Объект условия, точка: A', exact: true })).toBeVisible();

  await page.getByRole('textbox', { name: 'Имя вершины A', exact: true }).fill('P');
  await expect(page.getByRole('button', { name: 'Объект условия, точка: P', exact: true })).toHaveText('P');
  // Перезагрузка прочитает черновик, поэтому переименование должно быть в нём. Строка
  // состояния для этого не годится: она говорит о версии, которая уже записана, и
  // правку, до записи не дошедшую, застаёт словами «Только на устройстве».
  await waitForSavedDraft(page, '"name":"P"');
  await expect(page.locator('.save-status')).toContainText('Только на устройстве');

  await page.reload();
  await waitForScene(page);
  await expect(page.getByRole('button', { name: 'Объект условия, точка: P', exact: true })).toHaveText('P');

  await page.getByRole('button', { name: 'Удалить вершину P' }).click();
  await expect(page.getByRole('button', { name: /Объект условия, точка: удалённая точка — недоступен/ })).toHaveText('удалённая точка');
  await expect(page.getByText('В условии есть недоступные объекты')).toBeVisible();
});

test('поиск предлагает только настоящие грани сцены', async ({ page }) => {
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByLabel('Поиск объекта для условия').fill('Грань');
  const group = page.locator('.statement-picker__group').filter({ has: page.getByRole('heading', { name: 'Грани' }) });
  await expect(group.getByRole('option')).toHaveCount(6);
  const labels = await group.getByRole('option').allTextContents();
  expect(labels.some((label) => label.includes('ABCA1'))).toBe(false);
});

test('смена режима и отредактированного типа задачи подтверждается и отменяется', async ({ page }) => {
  await page.getByRole('button', { name: 'Обычный текст', exact: true }).click();
  const flattenDialog = page.getByRole('dialog', { name: 'Сделать условие обычным текстом?' });
  await expect(flattenDialog).toBeVisible();
  await expect(flattenDialog.getByRole('button', { name: 'Оставить как есть' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(flattenDialog.getByRole('button', { name: 'Заменить связанный текст' })).toBeFocused();
  await page.getByRole('button', { name: 'Заменить связанный текст' }).click();
  await expect(page.getByLabel('Обычный текст условия')).toBeVisible();

  await page.getByRole('button', { name: /Отменить/ }).click();
  await expect(page.getByRole('textbox', { name: 'Условие, связанное с фигурой' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Условие, связанное с фигурой' }).fill('Авторское условие');

  await page.getByLabel('Тип задачи').selectOption({ label: 'Расстояние от точки до плоскости' });
  await expect(page.getByRole('dialog', { name: 'Изменить тип задачи?' })).toBeVisible();
  await page.getByRole('button', { name: 'Создать новый шаблон' }).click();
  await expect(page.getByLabel('Тип задачи')).toHaveValue('distance-point-plane');
  await expect(page.getByRole('button', { name: /Объект условия, данные задачи: объект не выбран/ }).first()).toBeVisible();

  await page.getByText('Формула и метод').click();
  await expect(page.locator('.task-formula')).toBeVisible();
});

test('объект можно вставить непосредственным выбором на фигуре', async ({ page }) => {
  const editor = page.getByRole('textbox', { name: 'Условие, связанное с фигурой' });
  await editor.click();
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByRole('button', { name: 'Выбрать на фигуре' }).click();
  await expect(page.getByText('Выберите на чертеже точку, ребро, отрезок или грань для вставки')).toBeVisible();

  await clickScene(page, SPOT.topFace);
  await expect(page.locator('.statement-token--face')).toBeVisible();
});

test('решение стартует закрытым и становится устаревшим после изменения данных', async ({ page }) => {
  const first = page.getByLabel('Добавить точку: Первая прямая');
  await first.selectOption({ label: 'A' });
  await first.selectOption({ label: 'B' });
  const second = page.getByLabel('Добавить точку: Вторая прямая');
  await second.selectOption({ label: 'A' });
  await second.selectOption({ label: 'C' });
  await page.getByRole('button', { name: 'Решить' }).click();

  await expect(page.getByText('скрыт', { exact: true })).toBeVisible();
  await expect(page.getByText(/шаг 0 из/)).toBeVisible();
  await expect(page.locator('.step')).toHaveCount(0);
  await page.getByRole('button', { name: 'Показать первый шаг' }).click();
  await expect(page.locator('.step')).toHaveCount(1);
  const firstStep = page.locator('.step').first();
  await page.getByRole('button', { name: 'Итоговый чертёж' }).click();
  await firstStep.focus();
  await page.keyboard.press('Space');
  await expect(firstStep).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Изменить' }).click();
  await page.locator('.task-panel').getByRole('button', { name: /Убрать точку .* из поля/ }).first().click();
  await expect(page.getByText('Задача изменилась — решите заново.')).toBeVisible();
  await expect(page.locator('.solution__question')).toHaveCount(0);
});

test('многострочный текст, plain-text paste и кириллица переживают reload', async ({ page }) => {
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
  await expect.poll(() => editor.evaluate((element) => (element as HTMLElement).innerText)).toBe('Первая строка\nВторая строка\nТретья строка');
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
  await expect(page.locator('.save-status')).toContainText('Только на устройстве');
  await page.reload();
  await waitForScene(page);
  await expect.poll(() => editor.evaluate((element) => (element as HTMLElement).innerText)).toBe(expected);
});

test('picker управляется клавиатурой и не оставляет скрытый выбор на сцене', async ({ page }) => {
  const editor = page.getByRole('textbox', { name: 'Условие, связанное с фигурой' });
  await editor.click();
  await editor.press('@');
  const search = page.getByRole('combobox', { name: 'Поиск объекта для условия' });
  await search.fill('Точка A');
  await search.press('Enter');
  await expect(page.getByRole('button', { name: 'Объект условия, точка: A', exact: true })).toBeVisible();

  await editor.press('@');
  await expect(search).toBeFocused();
  await search.press('Escape');
  await expect(search).toHaveCount(0);
  await expect(editor).toBeFocused();

  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByRole('button', { name: 'Выбрать на фигуре' }).click();
  await expect(page.getByText(/Выберите на чертеже.*для вставки/)).toBeVisible();
  await page.getByRole('button', { name: 'Закрыть выбор' }).click();
  await expect(page.getByText(/Выберите на чертеже.*для вставки/)).toHaveCount(0);
});

test('готовые данные деактивируются и выбираются заново только явно', async ({ page }) => {
  const first = page.getByLabel('Добавить точку: Первая прямая');
  await first.selectOption({ label: 'A' });
  await first.selectOption({ label: 'B' });
  const second = page.getByLabel('Добавить точку: Вторая прямая');
  await second.selectOption({ label: 'C' });
  await second.selectOption({ label: 'D' });

  const chips = page.locator('.task-panel .slot .chip');
  const before = await chips.allTextContents();
  await clickScene(page, SPOT.topFace);
  expect(await chips.allTextContents()).toEqual(before);

  const firstSlot = page.locator('.slot').filter({ has: page.getByText('Первая прямая', { exact: true }) });
  await firstSlot.getByRole('button', { name: /Выбрать заново/ }).click();
  await expect(firstSlot.locator('.chip')).toHaveCount(0);
  await page.getByRole('button', { name: /Отменить/ }).click();
  await expect(firstSlot.locator('.chip')).toHaveCount(2);
});

test('ссылки выбираются из развёртки и проекции', async ({ page }) => {
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByRole('button', { name: 'Выбрать на фигуре' }).click();
  await page.getByTestId('net-point').first().click({ force: true });
  await expect(page.locator('.statement-token--point')).toBeVisible();

  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByRole('button', { name: 'Выбрать на фигуре' }).click();
  await page.locator('.net-cut').first().click({ force: true });
  await expect(page.locator('.statement-token--line')).toBeVisible();

  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByRole('button', { name: 'Выбрать на фигуре' }).click();
  await page.getByTestId('projection-face').first().click({ force: true });
  await expect(page.locator('.statement-token--face')).toBeVisible();
});

test('выбор для условия не отменяет начатый отрезок', async ({ page }) => {
  await page.getByRole('button', { name: 'Строить отрезки' }).click();
  await clickScene(page, SPOT.topFace);
  await expect(page.getByText(/Начало — точка/)).toBeVisible();

  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByRole('button', { name: 'Выбрать на фигуре' }).click();
  await clickScene(page, SPOT.rightFace);
  await expect(page.locator('.statement-token--face')).toBeVisible();
  await expect(page.getByText(/Начало — точка/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Строить отрезки' })).toHaveClass(/is-active/);
});
