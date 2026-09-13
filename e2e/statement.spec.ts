import { expect, test } from './fixtures';
import {
  canvas,
  clickScene,
  findPointSpot,
  openFigureEditor,
  SPOT,
  waitForSavedDraft,
  waitForScene,
  waitForStoredWork,
  openTaskFields
} from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openFigureEditor(page);
  await expect(page.locator('.save-status__detail')).toHaveText('на устройстве');
});

test('visible control labels are their accessible names', async ({ page }) => {
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Поставить точку', exact: true })).toHaveText('Поставить точку');
  await expect(page.getByRole('combobox', { name: 'Что найти', exact: true })).toBeVisible();
  const mismatches = await page.locator('.toolrail button').evaluateAll((buttons) => buttons.flatMap((button) => {
    const visible = button.textContent?.trim() ?? '';
    const accessible = button.getAttribute('aria-label') ?? '';
    return accessible.toLocaleLowerCase('ru-RU').includes(visible.toLocaleLowerCase('ru-RU'))
      ? []
      : [{ visible, accessible }];
  }));
  expect(mismatches).toEqual([]);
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
  await waitForStoredWork(page);

  await page.reload();
  await waitForScene(page);
  await openFigureEditor(page);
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
  expect(labels.some((label) => label.includes('ABCA₁'))).toBe(false);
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

  await page.getByLabel('Что найти').selectOption({ label: 'Расстояние от точки до плоскости' });
  await expect(page.getByRole('dialog', { name: 'Изменить тип задачи?' })).toBeVisible();
  await page.getByRole('button', { name: 'Создать новый шаблон' }).click();
  await expect(page.getByLabel('Что найти')).toHaveValue('distance-point-plane');
  await expect(page.getByRole('button', { name: /Объект условия, данные задачи: объект не выбран/ }).first()).toBeVisible();

  await expect(page.getByLabel('Метод решения', { exact: true })).toBeVisible();
  await page.getByText('Выбрать и сравнить методы', { exact: true }).click();
  await expect(page.locator('.solution-method__options')).toContainText('Метод объёмов');
});

test('объект можно вставить непосредственным выбором на фигуре', async ({ page }) => {
  const editor = page.getByRole('textbox', { name: 'Условие, связанное с фигурой' });
  await editor.click();
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByRole('button', { name: 'Выбрать на фигуре' }).click();
  await expect(page.getByText('Выберите на чертеже точку, линию, грань или круглое тело для вставки')).toBeVisible();

  await clickScene(page, SPOT.topFace);
  await expect(page.locator('.statement-token--face')).toBeVisible();
});

test('решение стартует закрытым и становится устаревшим после изменения данных', async ({ page }) => {
  await openTaskFields(page);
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

  await page.locator('.column--right').getByRole('button', { name: 'Изменить' }).click();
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
  await waitForStoredWork(page);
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
  const scenePick = page.getByRole('button', { name: 'Выбрать на фигуре' });
  await scenePick.click();
  await expect(page.getByText(/Выберите на чертеже.*для вставки/)).toBeVisible();
  await page.getByRole('button', { name: 'Остановить выбор' }).click();
  await expect(page.getByText(/Выберите на чертеже.*для вставки/)).toHaveCount(0);
  await expect(scenePick).toBeFocused();
  await expect(search).toBeVisible();

  await scenePick.click();
  await expect(page.getByRole('button', { name: 'Остановить выбор' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Остановить выбор' })).toHaveCount(0);
  await expect(scenePick).toBeFocused();
  await expect(search).toBeVisible();

  await page.getByRole('button', { name: 'Закрыть выбор' }).click();
  await expect(search).toHaveCount(0);
  await expect(editor).toBeFocused();
});

test('готовые данные деактивируются и очищаются только явно', async ({ page }) => {
  await openTaskFields(page);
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
  await firstSlot.getByRole('button', { name: 'Очистить поле «Первая прямая»' }).click();
  await expect(firstSlot.locator('.chip')).toHaveCount(0);
  await page.getByRole('button', { name: /Отменить/ }).click();
  await expect(firstSlot.locator('.chip')).toHaveCount(2);
});

/**
 * Условие и данные задачи — два вида одного состояния: плейсхолдер в тексте это то же
 * поле, что строка в «Данных задачи», и работает он теми же действиями.
 */
test('плейсхолдер условия включает выбор на чертеже и предлагает только подходящее', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const vertexA = await findPointSpot(page, 'A');
  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();

  const slot = page.locator('.slot').filter({ has: page.getByText('Первая прямая', { exact: true }) });
  await page.getByRole('button', { name: /Объект условия, данные задачи: объект не выбран/ }).first().click();

  // Чертёж ждёт объект сразу — отдельной кнопки для этого нажимать не нужно.
  await expect(page.locator('.capture-bar')).toContainText('Первая прямая');
  const list = page.getByRole('listbox', { name: 'Объекты для поля «Первая прямая»' });
  await expect(list).toBeVisible();
  const groups = await list.locator('.statement-picker__group h4').allTextContents();
  expect(groups).toEqual(['Точки', 'Прямые']);

  // Щелчок по чертежу и выбор из списка наполняют одно и то же поле.
  await clickScene(page, vertexA);
  await expect(slot.locator('.slot__count')).toHaveText('1/2');
  await expect(page.locator('.statement-token--taskField').first()).toBeVisible();

  // Список остаётся открытым, пока поле не заполнено, и подставляет объект в то же поле.
  await list.getByRole('option', { name: 'Точка B', exact: true }).click();
  await expect(slot.locator('.slot__count')).toHaveText('2/2');
  await expect(list).toHaveCount(0);
  // Поле осталось полем: список подставил объект в данные, а не подменил плейсхолдер.
  await expect(page.locator('.statement-token--taskField')).toHaveCount(2);
});

test('крестик плейсхолдера сначала стирает выбранное и только у пустого поля убирает упоминание', async ({ page }) => {
  await openTaskFields(page);
  const first = page.getByLabel('Добавить точку: Первая прямая');
  await first.selectOption({ label: 'A' });
  await first.selectOption({ label: 'B' });
  const slot = page.locator('.slot').filter({ has: page.getByText('Первая прямая', { exact: true }) });
  await expect(slot.locator('.slot__count')).toHaveText('2/2');

  // Крестик у места поля в тексте условия — не у строки данных: правило у них одно.
  const editor = page.locator('.statement-editor');
  await editor.getByRole('button', { name: 'Очистить поле «Первая прямая»' }).click();
  await expect(slot.locator('.slot__count')).toHaveText('0/2');
  await expect(page.getByRole('button', { name: /Объект условия, данные задачи: объект не выбран/ }).first()).toBeVisible();

  await editor.getByRole('button', { name: 'Убрать «объект не выбран» из текста условия' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Не называть это поле в условии?' });
  await expect(dialog).toContainText('останется в данных задачи');
  await dialog.getByRole('button', { name: 'Убрать из текста' }).click();

  await expect(slot).toContainText('Условие не называет это поле');
  await slot.getByRole('button', { name: 'Вернуть в условие' }).click();
  await expect(slot).not.toContainText('Условие не называет это поле');
  await expect(page.getByRole('button', { name: /Объект условия, данные задачи: объект не выбран/ }).first()).toBeVisible();
});

/**
 * D-061. A linked statement that names every task field is itself the surface of those
 * fields: same places, same click, same cross. So the block of task data stays folded —
 * and «Решить» fits on the screen.
 */
test('task data stays folded while the statement names every field', async ({ page }) => {
  // The statement block mentions the task data too, so the block is taken by its own
  // heading rather than by the words it contains.
  const data = page.locator('.task-subsection').filter({ has: page.getByRole('heading', { name: 'Данные задачи' }) });
  await expect(data).toContainText('Все поля задачи стоят в условии');
  await expect(page.locator('.slot').first()).toBeHidden();
  // The main action of the product is visible without scrolling the right column.
  await expect(page.getByRole('button', { name: 'Решить' })).toBeInViewport({ ratio: 1 });
  // «Очистить данные» acts on rows that are not on screen, so it arrives with them.
  await expect(data.getByRole('button', { name: 'Очистить данные' })).toHaveCount(0);

  const open = data.getByRole('button', { name: 'Показать поля' });
  await expect(open).toHaveAttribute('aria-expanded', 'false');
  const target = await open.boundingBox();
  expect(target?.height ?? 0).toBeGreaterThanOrEqual(40);
  await open.click();
  await expect(page.locator('.slot').first()).toBeVisible();
  await expect(data.getByRole('button', { name: 'Очистить данные' })).toBeVisible();

  await data.getByRole('button', { name: 'Скрыть поля' }).click();
  await expect(page.locator('.slot').first()).toBeHidden();

  // Unfolding is state of the screen, not of the document: a reload starts folded again.
  await data.getByRole('button', { name: 'Показать поля' }).click();
  await expect(page.locator('.slot').first()).toBeVisible();
  await page.reload();
  await waitForScene(page);
  await expect(page.locator('.slot').first()).toBeHidden();
});

test('the data block never folds where it is the only surface', async ({ page }) => {
  // The statement block mentions the task data too, so the block is taken by its own
  // heading rather than by the words it contains.
  const data = page.locator('.task-subsection').filter({ has: page.getByRole('heading', { name: 'Данные задачи' }) });

  // A linked statement with one field unnamed: the divergence is visible only here.
  const editor = page.locator('.statement-editor');
  await editor.getByRole('button', { name: 'Убрать «объект не выбран» из текста условия' }).first().click();
  await page.getByRole('dialog', { name: 'Не называть это поле в условии?' })
    .getByRole('button', { name: 'Убрать из текста' }).click();

  await expect(page.locator('.slot').first()).toBeVisible();
  await expect(page.locator('.slot').filter({ hasText: 'Условие не называет это поле' })).toHaveCount(1);
  await expect(data.getByRole('button', { name: 'Показать поля' })).toHaveCount(0);

  // Plain text has no places for fields at all, so the block stays the only surface.
  await page.getByRole('button', { name: 'Обычный текст', exact: true }).click();
  await page.getByRole('dialog', { name: 'Сделать условие обычным текстом?' })
    .getByRole('button', { name: 'Заменить связанный текст' }).click();
  await expect(page.locator('.slot').first()).toBeVisible();
  await expect(data.getByRole('button', { name: 'Показать поля' })).toHaveCount(0);
  await expect(data.getByRole('button', { name: 'Очистить данные' })).toBeVisible();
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

test('statement selection preserves an unfinished segment as an independent transaction', async ({ page }) => {
  const pointLabels = page.locator('.viewport-labels .scene-label__name');
  const initialPointCount = await pointLabels.count();
  await page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' }).click();
  await clickScene(page, SPOT.topFace);
  await expect(page.getByText(/Отрезок начат в/)).toBeVisible();
  await expect(pointLabels).toHaveCount(initialPointCount + 1);

  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByRole('button', { name: 'Выбрать на фигуре' }).click();
  await clickScene(page, SPOT.rightFace);
  await expect(page.locator('.statement-token--face')).toBeVisible();
  await expect(page.getByText(/Отрезок начат в/)).toBeVisible();
  await expect(pointLabels).toHaveCount(initialPointCount + 1);
  await expect(page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' })).toHaveClass(/is-active/);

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
  if (!stage) throw new Error('Набросок не отрисован');
  const first = { x: stage.x + stage.width * 0.35, y: stage.y + stage.height * 0.45 };
  const second = { x: stage.x + stage.width * 0.65, y: stage.y + stage.height * 0.45 };
  const draw = page.locator('.toolrail').getByRole('button', { name: 'Линия / ломаная' });
  const points = sketch.getByTestId('sketch-point');
  const lines = sketch.getByTestId('sketch-line');
  const pointTokens = page.locator('.statement-token--point');
  const undo = page.locator('.topbar__history').getByRole('button', { name: 'Отменить', exact: true });
  const redo = page.locator('.topbar__history').getByRole('button', { name: 'Вернуть', exact: true });

  await draw.click();
  await page.mouse.click(first.x, first.y);
  await expect(points).toHaveCount(1);
  await expect(page.locator('.center-status')).toContainText('Укажите следующую точку');

  // Escape first leaves the line alone and exits only canvas reference capture. Its
  // trigger regains focus; the second Escape then cancels the still-private line.
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  const scenePick = page.getByRole('button', { name: 'Выбрать на фигуре' });
  await scenePick.click();
  await expect(page.getByRole('button', { name: 'Остановить выбор' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(scenePick).toBeFocused();
  await expect(points).toHaveCount(1);
  await expect(page.locator('.center-status')).toContainText('Укажите следующую точку');
  await page.keyboard.press('Escape');
  await expect(points).toHaveCount(0);
  await expect(lines).toHaveCount(0);
  await expect(draw).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Закрыть выбор' }).click();

  // A list insertion is public immediately, while Undo first consumes only the private
  // endpoint. A second Undo travels the statement history.
  await page.mouse.click(first.x, first.y);
  await page.getByRole('button', { name: 'Вставить объект' }).click();
  const search = page.getByRole('combobox', { name: 'Поиск объекта для условия' });
  await search.fill('Точка A');
  await page.getByRole('option', { name: 'Точка A', exact: true }).click();
  await expect(pointTokens).toHaveCount(1);
  await expect(points).toHaveCount(1);
  await undo.click();
  await expect(points).toHaveCount(0);
  await expect(pointTokens).toHaveCount(1);
  await expect(draw).toHaveAttribute('aria-pressed', 'true');
  await undo.click();
  await expect(pointTokens).toHaveCount(0);
  await redo.click();
  await expect(pointTokens).toHaveCount(1);

  // Completing a second suspended line leaves its new statement token as the preceding
  // Undo step; Redo restores the line without ever exposing one orphan endpoint.
  await page.mouse.click(first.x, first.y);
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
 * used to spell that order out: the object menu over the very same edge said «Ребро AB»
 * while the token in the sentence read «BA». The check goes through the drawing rather
 * than through the lists of «Данные задачи», because that is where the two orders part.
 */
test('a line is called the same by the object menu and by the statement', async ({ page }) => {
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const a = await findPointSpot(page, 'A');
  const b = await findPointSpot(page, 'B');
  // A third of the way along AB and a touch inside the face: the ray has to meet the edge
  // itself rather than a vertex at either end of it.
  const spot: [number, number] = [a[0] + (b[0] - a[0]) * 0.35, a[1] + (b[1] - a[1]) * 0.35 - 0.012];

  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  const bounds = await canvas(page).boundingBox();
  if (!bounds) throw new Error('Scene canvas has no bounds');
  await page.mouse.click(bounds.x + bounds.width * spot[0], bounds.y + bounds.height * spot[1], { button: 'right' });
  const menu = page.getByRole('menu', { name: 'Действия с объектом' });
  await expect(menu.locator('.scene-context-menu__title')).toHaveText(/^Ребро /);
  const named = (await menu.locator('.scene-context-menu__title').innerText()).replace('Ребро ', '').trim();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  // The reported gesture: the placeholder of «Первая прямая», then the edge on the drawing.
  await page.locator('.statement-token--taskField').first().getByRole('button').first().click();
  await page.keyboard.press('Escape');
  await clickScene(page, spot);

  await expect(page.locator('.statement-token--taskField .statement-token__value').first()).toHaveText(named);
  // And the sentence a teacher reads out loud says the same name in place.
  await expect(page.getByRole('textbox', { name: 'Условие, связанное с фигурой' }))
    .toContainText(`прямыми ${named}`);
});
