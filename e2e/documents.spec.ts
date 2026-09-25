import { expect, test } from './fixtures';
import {
  clickScene,
  closeDisplayMenu,
  displaySwitch,
  faceSpot,
  openFigureEditor,
  openObjectCatalog,
  waitForSavedDraft,
  waitForScene,
  waitForStoredWork,
  openTaskFields
} from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await expect(page.locator('.save-status__detail')).toHaveText('на устройстве');
});

async function saveCurrent(page: import('@playwright/test').Page, title?: string): Promise<void> {
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Сохранить сцену' });
  await expect(dialog).toBeVisible();
  if (title !== undefined) await dialog.getByLabel('Название сцены').fill(title);
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
}

async function embeddedLink(page: import('@playwright/test').Page, title: string): Promise<string> {
  await page.getByLabel('Название задачи').fill(title);
  await page.getByRole('button', { name: 'Поделиться' }).click();
  const dialog = page.getByRole('dialog', { name: 'Поделиться сценой' });
  await dialog.getByRole('button', { name: 'Создать ссылку' }).click();
  const url = await dialog.locator('input[readonly]').inputValue();
  await dialog.getByRole('button', { name: 'Готово' }).click();
  return url;
}

async function createHiddenPoint(page: import('@playwright/test').Page): Promise<string> {
  await page.locator('.toolrail').getByRole('button', { name: 'Поставить точку' }).click();
  await clickScene(page, await faceSpot(page));
  await openObjectCatalog(page);
  const row = page.getByTestId('point-row');
  await expect(row).toHaveCount(1);
  const name = ((await row.locator('strong').textContent()) ?? '').trim();
  await page.getByTestId('visibility-toggle').first().click();
  await expect(row).toContainText('не на чертеже');
  return name;
}

async function expectHiddenPoint(page: import('@playwright/test').Page, name: string): Promise<void> {
  await openObjectCatalog(page);
  const row = page.getByTestId('point-row').filter({ hasText: name });
  await expect(row).toContainText('не на чертеже');
  await expect(page.locator('.viewport-labels .scene-label__name').filter({ hasText: new RegExp(`^${name}$`) }))
    .toHaveCount(0);
}

test('именованная сцена создаётся, обновляется и переживает reload', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Урок о кубе');
  await saveCurrent(page);
  await expect(page.locator('.toast')).toContainText('Сцена сохранена');

  await page.getByLabel('Название задачи').fill('Урок о кубе — обновлён');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // Запись асинхронна: перезагружаться можно, только когда правка уже в черновике,
  // который эта перезагрузка и прочитает.
  await waitForSavedDraft(page, 'Урок о кубе — обновлён');
  await page.reload();
  await waitForScene(page);
  await expect(page.getByLabel('Название задачи')).toHaveValue('Урок о кубе — обновлён');
});

test('the local undo stack survives a reload beside the current draft', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByRole('textbox', { name: 'Имя вершины A', exact: true }).fill('P');
  await waitForSavedDraft(page, '"name":"P"');
  await waitForStoredWork(page);

  await page.reload();
  await waitForScene(page);
  await openFigureEditor(page);
  await expect(page.getByRole('textbox', { name: 'Имя вершины P', exact: true })).toHaveValue('P');

  await page.keyboard.press('Control+Z');
  await expect(page.getByRole('textbox', { name: 'Имя вершины A', exact: true })).toHaveValue('A');
});

test('Ctrl/Cmd+S повторяет главное сохранение без модального шага для именованной задачи', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Горячая клавиша');
  await page.keyboard.press('Control+S');
  const firstSave = page.getByRole('dialog', { name: 'Сохранить сцену' });
  await expect(firstSave).toBeVisible();
  await firstSave.getByRole('button', { name: 'Сохранить' }).click();
  // Первое сохранение должно договорить: правка поверх ещё идущей записи оставляет
  // строку состояния той же самой, и «черновик» ниже проверял бы не то.
  await expect(page.locator('.save-status__line')).toHaveText('Сохранено в библиотеке');

  await page.getByLabel('Название задачи').fill('Горячая клавиша — правка');
  await expect(page.locator('.save-status__line')).toHaveText('Изменения в черновике');
  await page.keyboard.press('Control+S');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.save-status__line')).toHaveText('Сохранено в библиотеке');
  await waitForSavedDraft(page, 'Горячая клавиша — правка');
  await page.reload();
  await waitForScene(page);
  await expect(page.getByLabel('Название задачи')).toHaveValue('Горячая клавиша — правка');
});

/**
 * An empty shelf is not a greeting. A teacher who has saved nothing has nothing to meet on
 * «Сохранённые сцены», while the ready-made library sits behind a tab that says nothing about
 * itself — so the dialog opens on whichever tab actually holds something.
 */
test('Tasks separates Saved scenes and Task book with top-level tabs', async ({ page }) => {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Библиотека' });
  await expect(dialog.getByRole('tab', { name: 'Задачник' })).toHaveAttribute('aria-selected', 'true');
  await expect(dialog.locator('.library-item').first()).toBeVisible();
  await expect(dialog.getByText(/^Сейчас на доске/)).toHaveCount(0);

  await dialog.getByRole('tab', { name: 'Сохранённые сцены' }).click();
  await expect(dialog.getByRole('tab', { name: 'Сохранённые сцены' })).toHaveAttribute('aria-selected', 'true');
  await expect(dialog.getByText(/^Сейчас на доске/)).toBeVisible();
  await expect(dialog.locator('.library-item')).toHaveCount(0);
});

test('Tasks opens Saved scenes when personal work exists', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Урок про призму');
  await saveCurrent(page);

  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Библиотека' });
  await expect(dialog.getByRole('tab', { name: 'Сохранённые сцены' })).toHaveAttribute('aria-selected', 'true');
  await expect(dialog.getByText(/^Сейчас на доске/)).toBeVisible();
  await expect(dialog.locator('.scene-card').filter({ hasText: 'Урок про призму' })).toHaveCount(1);
});

/*
 * A look is not work. The drawing on show is saved with the lesson, so switching it moves
 * the revision on — and that alone used to turn a fresh board into «work»: Save lit up over
 * nothing, the Library opened on an empty shelf, and a task taken from it asked to replace
 * a lesson nobody had written. The reload in the middle is the same board seen again.
 */
test('a fresh board that has only been looked at stays a fresh board, across a reload', async ({ page }) => {
  const save = page.locator('.topbar').getByRole('button', { name: 'Сохранить', exact: true });
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net')).toBeVisible();
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net')).toBeVisible();
  await waitForStoredWork(page);
  await expect(save).not.toHaveClass(/btn--primary/);

  await page.reload();
  await waitForScene(page);
  // The look itself is kept with the board: it comes back on the net.
  await expect(page.getByTestId('net')).toBeVisible();
  await expect(save).not.toHaveClass(/btn--primary/);

  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await expect(library.getByRole('tab', { name: 'Задачник', exact: true })).toHaveAttribute('aria-selected', 'true');
  await library.locator('.library-item').first().click();
  await library.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expect(library).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Открыть другую сцену?' })).toHaveCount(0);
  await expect(page.getByLabel('Название задачи')).not.toHaveValue('');

  // Nothing was put aside, because there was nothing to put aside.
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await expect(library.getByRole('tab', { name: 'Восстановление · 0', exact: true })).toBeVisible();
});

test('Сохранить копию создаёт новый documentId и не удаляет исходную сцену', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Оригинал');
  await saveCurrent(page);
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await page.getByRole('button', { name: 'Сохранить копию' }).first().click();
  const saveCopy = page.getByRole('dialog', { name: 'Сохранить копию' });
  await expect(saveCopy.getByLabel('Название сцены')).toHaveValue('Оригинал (2)');
  await saveCopy.getByRole('button', { name: 'Сохранить копию' }).click();

  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await expect(page.locator('.scene-card')).toHaveCount(2);
});

test('совпадающее имя предупреждает и перезаписывается только явно', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Первая сцена');
  await saveCurrent(page);
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await page.getByRole('button', { name: 'Сохранить копию' }).first().click();
  const copyDialog = page.getByRole('dialog', { name: 'Сохранить копию' });
  await copyDialog.getByLabel('Название сцены').fill('Вторая сцена');
  await copyDialog.getByRole('button', { name: 'Сохранить копию' }).click();
  // Wait for the copy to become current before checking a title conflict; otherwise
  // Save would still update the original scene.
  await expect(page.getByLabel('Название задачи')).toHaveValue('Вторая сцена');

  await page.getByLabel('Название задачи').fill('  первая СЦЕНА  ');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  const saveDialog = page.getByRole('dialog', { name: 'Сохранить сцену' });
  await expect(saveDialog).toContainText('уже существует');
  await expect(saveDialog.getByRole('button', { name: 'Перезаписать сцену' })).toBeVisible();
  await saveDialog.getByRole('button', { name: 'Перезаписать сцену' }).click();

  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await expect(page.locator('.scene-card')).toHaveCount(1);
  await expect(page.locator('.scene-card strong')).toHaveText('первая СЦЕНА');
});

test('удаление заменяет окно сцен видимым подтверждением и возвращает список', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Удаляемая сцена');
  await saveCurrent(page);
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await page.locator('.scene-card').getByRole('button', { name: 'Действия', exact: true }).click();
  await page.locator('.scene-card').getByRole('button', { name: 'Удалить', exact: true }).click();

  await expect(page.getByRole('dialog')).toHaveCount(1);
  const deletion = page.getByRole('dialog', { name: 'Удалить сцену?' });
  await expect(deletion).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Библиотека' })).toBeVisible();

  await page.locator('.scene-card').getByRole('button', { name: 'Действия', exact: true }).click();
  await page.locator('.scene-card').getByRole('button', { name: 'Удалить', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await deletion.getByRole('button', { name: 'Отмена' }).click();
  await expect(page.getByRole('dialog', { name: 'Библиотека' })).toBeVisible();

  await page.locator('.scene-card').getByRole('button', { name: 'Действия', exact: true }).click();
  await page.locator('.scene-card').getByRole('button', { name: 'Удалить', exact: true }).click();
  await page.getByRole('dialog', { name: 'Удалить сцену?' }).getByRole('button', { name: 'Удалить сцену' }).click();
  await expect(page.getByRole('dialog', { name: 'Библиотека' })).toBeVisible();
  await expect(page.locator('.scene-card')).toHaveCount(0);
});

test('авточерновик восстанавливается, не перезаписывая именованную сцену', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Сохранённая версия');
  await saveCurrent(page);
  await page.getByLabel('Название задачи').fill('Изменения в черновике');
  // Строка состояния говорит о сохранности той версии, которую уже записали, и правку,
  // ещё не дошедшую до записи, она застаёт словами «Только на устройстве» — то есть
  // перезагружаться по ней рано. Ждём сам черновик, который эта перезагрузка прочитает.
  await waitForSavedDraft(page, 'Изменения в черновике');
  await expect(page.locator('.save-status__detail')).toHaveText('на устройстве');
  await page.reload();
  await waitForScene(page);
  await expect(page.getByLabel('Название задачи')).toHaveValue('Изменения в черновике');
  await expect(page.locator('.save-status__detail')).toHaveText('на устройстве');

  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await expect(page.locator('.current-work')).toContainText('Изменения в черновике');
  await expect(page.locator('.scene-card strong')).toHaveText('Сохранённая версия');
});

test('архив экспортируется и несовместимый JSON объясняется', async ({ page }) => {
  await saveCurrent(page);
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await page.getByRole('button', { name: 'Скачать архив', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Все пользовательские сцены' }).click();
  expect((await download).suggestedFilename()).toContain('сцены');

  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Открыть файл' }).click();
  await (await chooser).setFiles({ name: 'old.json', mimeType: 'application/json', buffer: Buffer.from('{"version":1}') });
  // Файл не открыт, и сказано, что именно с ним не так.
  await expect(page.locator('.toast')).toContainText('Файл не открыт');
  await expect(page.locator('.toast')).toContainText('format');
});

test('основные действия окна задач не мельче 40 px', async ({ page }) => {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const buttons = page.getByRole('dialog', { name: 'Библиотека' }).locator('button:not(.modal__close)');
  const heights = await buttons.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
  expect(heights.every((height) => height >= 40)).toBe(true);
});

test('офлайн-сборка честно выбирает данные в адресе и отключает онлайн', async ({ page }) => {
  await page.getByRole('button', { name: 'Поделиться' }).click();
  const dialog = page.getByRole('dialog', { name: 'Поделиться сценой' });
  await expect(dialog.getByRole('button', { name: 'Онлайн' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Данные в адресе' })).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog).toContainText('в этой сборке нет облака; нужна веб-версия с входом в аккаунт');
  await expect(dialog).toContainText('Адрес не содержит приложение');
  await expect(dialog).not.toContainText('работает без сети');

  const choices = dialog.getByRole('group', { name: 'Как передать задачу' }).locator('button');
  const heights = await choices.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
  expect(heights.every((height) => height >= 40)).toBe(true);
});

test('слишком длинный адрес не выдаётся для копирования и предлагает экспорт файла', async ({ page }) => {
  await page.getByRole('button', { name: 'Обычный текст' }).click();
  await page.getByRole('dialog', { name: 'Сделать условие обычным текстом?' })
    .getByRole('button', { name: 'Заменить связанный текст' }).click();
  await page.getByLabel('Обычный текст условия').fill('Длинное условие '.repeat(700));

  await page.getByRole('button', { name: 'Поделиться' }).click();
  const dialog = page.getByRole('dialog', { name: 'Поделиться сценой' });
  await dialog.getByRole('button', { name: 'Создать ссылку' }).click();

  await expect(dialog).toContainText('Адрес получился слишком длинным');
  await expect(dialog).toContainText('при пределе 8000');
  await expect(dialog.locator('input[readonly]')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Копировать' })).toHaveCount(0);

  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Экспортировать файл' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.json$/);
});

test('отказ IndexedDB виден постоянно и предлагает экспорт', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      configurable: true,
      value: { open: () => { throw new DOMException('blocked', 'InvalidStateError'); } },
    });
  });
  await page.reload();
  await waitForScene(page);
  await expect(page.locator('.topbar__issue')).toContainText('Автосохранение недоступно');
  await expect(page.getByRole('button', { name: 'Экспортировать' })).toBeVisible();
});

test('подготовленное оформление переживает ссылку, а новый ответ остаётся скрытым', async ({ page, browser }) => {
  // Готовим урок: выносной чертёж без фигуры рядом, часть выключателей переключена.
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  // Выключатели показа лежат в створке над сценой — переключаем, пока она на экране.
  await (await displaySwitch(page, 'координаты')).click();
  await (await displaySwitch(page, 'сетка')).click();
  // The open «Оформление» list reaches over the drawing's header, where «фигура рядом»
  // lives: close it first, as a teacher would before pressing past it.
  await closeDisplayMenu(page);
  await page.locator('label.switch').filter({ hasText: 'фигура рядом' }).click();

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  // Без аккаунта «Поделиться» кладёт сцену прямо в адрес — это и проверяем.
  await page.getByRole('button', { name: 'Поделиться' }).click();
  await page.getByRole('button', { name: 'Создать ссылку' }).click();
  await page.getByRole('button', { name: 'Копировать' }).click();
  const url = await page.evaluate(() => navigator.clipboard.readText());

  // Чистый контекст: другой компьютер перед уроком.
  const recipientContext = await browser.newContext();
  const recipient = await recipientContext.newPage();
  await recipient.goto(url);

  // Ждать канвас нельзя: фигура рядом выключена — ровно то, что и проверяем.
  await expect(recipient.getByTestId('projection')).toBeVisible();
  await expect(recipient.locator('.column--left .overview-card__summary').first()).toContainText('вершины: 8');
  await expect(recipient.locator('.viewport canvas')).toHaveCount(0);

  // Вернём фигуру рядом — выключатели сцены должны быть в том же положении.
  await recipient.locator('label.switch').filter({ hasText: 'фигура рядом' }).click();
  await expect((await displaySwitch(recipient, 'координаты')).locator('input')).toBeChecked();
  await expect((await displaySwitch(recipient, 'сетка')).locator('input')).not.toBeChecked();

  // Видимость ответа в документ не входит: любой новый расчёт безопасно начинает
  // со скрытого результата.
  // The rows of task data are folded while the statement names every field.
  await openTaskFields(recipient);
  const first = recipient.getByLabel('Добавить точку: Первая прямая');
  await first.selectOption({ label: 'A' });
  await first.selectOption({ label: 'B' });
  const second = recipient.getByLabel('Добавить точку: Вторая прямая');
  await second.selectOption({ label: 'A' });
  await second.selectOption({ label: 'C' });
  await recipient.getByRole('button', { name: 'Решить' }).click();
  await expect(recipient.getByText('скрыт', { exact: true })).toBeVisible();
  await expect(recipient.locator('.answer__value')).toHaveCount(0);
  await recipientContext.close();
});

test('hidden construction survives an embedded link and an exported file', async ({ page, browser }) => {
  const name = await createHiddenPoint(page);

  const url = await embeddedLink(page, 'Hidden construction handoff');
  const linkContext = await browser.newContext();
  const linkRecipient = await linkContext.newPage();
  await linkRecipient.goto(url);
  await waitForScene(linkRecipient);
  await expectHiddenPoint(linkRecipient, name);
  await linkContext.close();

  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await page.getByRole('button', { name: 'Скачать архив', exact: true }).click();
  const exportDialog = page.getByRole('dialog', { name: 'Экспорт файлом' });
  const downloadEvent = page.waitForEvent('download');
  await exportDialog.getByRole('button', { name: 'Текущая сцена' }).click();
  const download = await downloadEvent;
  const filePath = await download.path();
  if (!filePath) throw new Error('The exported scene has no local file path');

  const fileContext = await browser.newContext();
  const fileRecipient = await fileContext.newPage();
  await fileRecipient.goto('/');
  await waitForScene(fileRecipient);
  await fileRecipient.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const chooserEvent = fileRecipient.waitForEvent('filechooser');
  await fileRecipient.getByRole('button', { name: 'Открыть файл' }).click();
  await (await chooserEvent).setFiles(filePath);
  await expectHiddenPoint(fileRecipient, name);
  await fileContext.close();
});

test('повторный расчёт снова скрывает ранее открытый ответ', async ({ page }) => {
  // The rows of task data are folded while the statement names every field.
  await openTaskFields(page);
  const first = page.getByLabel('Добавить точку: Первая прямая');
  await first.selectOption({ label: 'A' });
  await first.selectOption({ label: 'B' });
  const second = page.getByLabel('Добавить точку: Вторая прямая');
  await second.selectOption({ label: 'A' });
  await second.selectOption({ label: 'C' });
  await page.getByRole('button', { name: 'Решить' }).click();
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.locator('.answer__value')).toBeVisible();

  await page.locator('.column--right').getByRole('button', { name: 'Изменить' }).click();
  await page.getByRole('button', { name: 'Решить' }).click();
  await expect(page.getByText('скрыт', { exact: true })).toBeVisible();
  await expect(page.locator('.answer__value')).toHaveCount(0);
});

test('ссылка не передаёт раскрытие ответа и не предлагает отдельный переключатель', async ({ page, browser }) => {
  // The rows of task data are folded while the statement names every field.
  await openTaskFields(page);
  const first = page.getByLabel('Добавить точку: Первая прямая');
  await first.selectOption({ label: 'A' });
  await first.selectOption({ label: 'B' });
  const second = page.getByLabel('Добавить точку: Вторая прямая');
  await second.selectOption({ label: 'A' });
  await second.selectOption({ label: 'C' });
  await page.getByRole('button', { name: 'Решить' }).click();
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.locator('.answer__value')).toBeVisible();

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Поделиться' }).click();
  const dialog = page.getByRole('dialog', { name: 'Поделиться сценой' });
  await expect(dialog.getByText('Ответ скрыт у получателя')).toHaveCount(0);
  await page.getByRole('button', { name: 'Создать ссылку' }).click();
  await page.getByRole('button', { name: 'Копировать' }).click();
  const url = await page.evaluate(() => navigator.clipboard.readText());

  const recipientContext = await browser.newContext();
  const recipient = await recipientContext.newPage();
  await recipient.goto(url);
  await waitForScene(recipient);

  await expect(recipient.getByText('Ответ автора')).toHaveCount(0);
  await expect(recipient.locator('.answer__value')).toHaveCount(0);
  await recipient.getByRole('button', { name: 'Решить' }).click();
  await expect(recipient.getByText('скрыт', { exact: true })).toBeVisible();
  await expect(recipient.locator('.answer__value')).toHaveCount(0);
  await recipientContext.close();
});

test('work identity and Save emphasis survive autosave, width changes and named updates', async ({ page }) => {
  const topbar = page.locator('.topbar');
  const check = async (label: string, accented: boolean) => {
    for (const width of [1920, 1280, 601, 600, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(topbar.locator('.save-status__line')).toHaveText(label);
      await expect(topbar.locator('.save-status__line')).toBeVisible();
      await expect(topbar.locator('.save-status__detail')).toHaveText('на устройстве');
      await expect(topbar.locator('.save-status__detail')).toBeVisible();
      if (width <= 600) await topbar.getByRole('button', { name: 'Действия', exact: true }).click();
      const save = topbar.getByRole('button', { name: 'Сохранить', exact: true });
      if (accented) await expect(save).toHaveClass(/btn--primary/);
      else await expect(save).not.toHaveClass(/btn--primary/);
      if (width <= 600) await topbar.getByRole('button', { name: 'Действия', exact: true }).click();
    }
    await page.setViewportSize({ width: 1680, height: 1000 });
  };
  await waitForStoredWork(page);
  await check('Черновик', false);
  await page.getByLabel('Название задачи').fill('Именованная');
  await waitForStoredWork(page);
  await check('Черновик', true);
  await saveCurrent(page, 'Именованная');
  await waitForStoredWork(page);
  await check('Сохранено в библиотеке', false);
  await page.getByLabel('Название задачи').fill('Именованная — правка');
  await waitForStoredWork(page);
  await check('Изменения в черновике', true);
  await page.keyboard.press('Control+s');
  await waitForStoredWork(page);
  await check('Сохранено в библиотеке', false);
});

test('чистая стартовая задача автоматически принимает embedded-копию, потребляет hash и не создаёт recovery', async ({ page, browser }) => {
  const url = await embeddedLink(page, 'Входящая задача');
  const recipientContext = await browser.newContext();
  const recipient = await recipientContext.newPage();

  await recipient.goto(url);
  await waitForScene(recipient);
  await expect(recipient.getByRole('dialog', { name: 'Открыть задачу из ссылки?' })).toHaveCount(0);
  await expect(recipient.getByLabel('Название задачи')).toHaveValue('Входящая задача');
  await expect.poll(() => recipient.evaluate(() => location.hash)).toBe('');

  await recipient.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await expect(recipient.locator('.recovery-list')).toHaveCount(0);
  await recipient.getByRole('button', { name: 'Закрыть' }).click();

  await recipient.reload();
  await waitForScene(recipient);
  await expect(recipient.getByRole('dialog', { name: 'Открыть задачу из ссылки?' })).toHaveCount(0);
  await expect(recipient.getByLabel('Название задачи')).toHaveValue('Входящая задача');
  await recipientContext.close();
});

test('meaningful работа остаётся до решения, подтверждение показывает оба названия и сохраняет recovery', async ({ page }) => {
  const url = await embeddedLink(page, 'Задача из ссылки');
  await page.getByLabel('Название задачи').fill('Текущая подготовка');
  await waitForSavedDraft(page, 'Текущая подготовка');

  await page.goto(url);
  const dialog = page.getByRole('dialog', { name: 'Открыть задачу из ссылки?' });
  await expect(dialog).toContainText('Задача из ссылки');
  await expect(dialog).toContainText('Текущая подготовка');
  await expect(page.getByLabel('Название задачи')).toHaveValue('Текущая подготовка');
  await dialog.getByRole('button', { name: 'Открыть', exact: true }).click();

  await expect(page.getByLabel('Название задачи')).toHaveValue('Задача из ссылки');
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await page.getByRole('tab', { name: /Восстановление/ }).click();
  await expect(page.getByRole('tabpanel', { name: /Восстановление/ })).toContainText('Текущая подготовка');
});

/**
 * The shelf holds five different works, so moving between two lessons cannot bury the rest.
 *
 * Every replacement stamps a fresh time on the draft it puts aside, and the browser store
 * keyed the slot by that time: going back and forth between two scenes filled all five
 * slots with copies of the same two documents, in an identical state, and pushed out the
 * work that really had nowhere else to live.
 */
test('switching between two saved lessons leaves one recovery slot per lesson', async ({ page }) => {
  const library = () => page.getByRole('dialog', { name: 'Библиотека', exact: true });
  const openSaved = async (title: string) => {
    await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
    await library().getByRole('tab', { name: 'Сохранённые сцены', exact: true }).click();
    await library().getByRole('tab', { name: /^Сохранённые · / }).click();
    await library().locator('.scene-card').filter({ hasText: title }).getByRole('button', { name: 'Открыть', exact: true }).click();
    const replace = page.getByRole('dialog', { name: 'Открыть другую сцену?' });
    if (await replace.isVisible()) await replace.getByRole('button', { name: /^Открыть/ }).first().click();
    await expect(page.getByLabel('Название задачи')).toHaveValue(title);
  };

  await page.getByLabel('Название задачи').fill('Первый урок');
  await waitForSavedDraft(page, 'Первый урок');
  await saveCurrent(page, 'Первый урок');
  await waitForStoredWork(page);
  await page.getByRole('button', { name: 'Новая задача', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Начать новую задачу?' });
  if (await confirm.isVisible()) await confirm.getByRole('button', { name: 'Начать новую задачу' }).click();
  // The new task arrives after the old one has been written to the shelf, and until it does
  // the board still holds the previous lesson behind the «Открываем сцену» modal. A name
  // typed into that window goes into the work being replaced and is wiped when the new one
  // lands; the empty name is the board saying the replacement is over.
  await expect(page.getByLabel('Название задачи')).toHaveValue('');
  await page.getByLabel('Название задачи').fill('Второй урок');
  await waitForSavedDraft(page, 'Второй урок');
  await saveCurrent(page, 'Второй урок');
  await waitForStoredWork(page);

  for (const title of ['Первый урок', 'Второй урок', 'Первый урок', 'Второй урок', 'Первый урок']) {
    await openSaved(title);
  }

  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await library().getByRole('tab', { name: 'Сохранённые сцены', exact: true }).click();
  await library().getByRole('tab', { name: /Восстановление/ }).click();
  const shelved = library().getByRole('tabpanel', { name: /Восстановление/ }).locator('.scene-card');
  await expect(shelved).toHaveCount(2);
  await expect(shelved.filter({ hasText: 'Первый урок' })).toHaveCount(1);
  await expect(shelved.filter({ hasText: 'Второй урок' })).toHaveCount(1);
  await expect(library().getByRole('tab', { name: 'Восстановление · 2' })).toBeVisible();
});

test('осознанное «Оставить текущую» сохраняет работу и потребляет hash', async ({ page }) => {
  const url = await embeddedLink(page, 'Ненужная ссылка');
  await page.getByLabel('Название задачи').fill('Оставленная работа');
  await waitForSavedDraft(page, 'Оставленная работа');

  await page.goto(url);
  const dialog = page.getByRole('dialog', { name: 'Открыть задачу из ссылки?' });
  await dialog.getByRole('button', { name: 'Оставить текущую', exact: true }).click();
  await expect(page.getByLabel('Название задачи')).toHaveValue('Оставленная работа');
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
});

test('offline-сборка различает недоступный клиент online-share и даёт убрать hash', async ({ page }) => {
  await page.goto('/#i=AbCdEfGhIjKlMnOp');
  const dialog = page.getByRole('dialog', { name: 'Открытие задачи из ссылки' });
  await expect(dialog).toContainText('Эта сборка площадки не умеет открывать облачные ссылки');
  await expect(dialog).not.toContainText('не существует');
  await dialog.getByRole('button', { name: 'Убрать ссылку из адреса' }).click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
  await waitForScene(page);
});

test('повреждённая embedded-ссылка имеет отдельное состояние и явную очистку адреса', async ({ page }) => {
  await page.goto('/#s=bm90LWpzb24');
  const dialog = page.getByRole('dialog', { name: 'Открытие задачи из ссылки' });
  await expect(dialog).toContainText('повреждены');
  await expect(dialog).not.toContainText('не существует');
  const clear = dialog.getByRole('button', { name: 'Убрать ссылку из адреса' });
  await expect(clear).toBeVisible();
  await clear.click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
});

test('ошибка локального применения clean embedded не теряет снимок и hash', async ({ page }) => {
  const url = await embeddedLink(page, 'Снимок при отказе хранилища');
  const target = new URL(url);
  // Иной search гарантирует полную навигацию, поэтому addInitScript применяется,
  // а переход не сводится браузером к одному hashchange текущей SPA.
  target.searchParams.set('storage-failure', '1');
  const expectedHash = target.hash;
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      configurable: true,
      value: { open: () => { throw new DOMException('blocked', 'InvalidStateError'); } },
    });
  });

  await page.goto(target.toString());
  const dialog = page.getByRole('dialog', { name: 'Открытие задачи из ссылки' });
  await expect(dialog).toContainText('Не удалось сохранить задачу из ссылки на устройстве');
  await expect(dialog).not.toContainText('ошибки сети');
  await expect(dialog.getByRole('button', { name: 'Повторить' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe(expectedHash);

  await dialog.getByRole('button', { name: 'Убрать ссылку из адреса' }).click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
});
