import { expect, test } from '@playwright/test';
import { displaySwitch, waitForScene } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await expect(page.locator('.save-status')).toContainText('Черновик сохранён');
});

async function saveCurrent(page: import('@playwright/test').Page, title?: string): Promise<void> {
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Сохранить сцену' });
  await expect(dialog).toBeVisible();
  if (title !== undefined) await dialog.getByLabel('Название сцены').fill(title);
  await dialog.getByRole('button', { name: 'Сохранить сцену' }).click();
}

test('именованная сцена создаётся, обновляется и переживает reload', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Урок о кубе');
  await saveCurrent(page);
  await expect(page.locator('.toast')).toContainText('Сцена сохранена');

  await page.getByLabel('Название задачи').fill('Урок о кубе — обновлён');
  await expect(page.locator('.save-status')).toContainText('Есть несохранённые изменения');
  await saveCurrent(page);
  await page.reload();
  await waitForScene(page);
  await expect(page.getByLabel('Название задачи')).toHaveValue('Урок о кубе — обновлён');
});

test('Сохранить копию создаёт новый documentId и не удаляет исходную сцену', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Оригинал');
  await saveCurrent(page);
  await page.getByRole('button', { name: 'Сцены' }).click();
  await page.getByRole('button', { name: 'Сохранить копию' }).first().click();
  const saveCopy = page.getByRole('dialog', { name: 'Сохранить копию' });
  await expect(saveCopy.getByLabel('Название сцены')).toHaveValue('Оригинал (2)');
  await saveCopy.getByRole('button', { name: 'Сохранить копию' }).click();

  await page.getByRole('button', { name: 'Сцены' }).click();
  await expect(page.locator('.scene-card')).toHaveCount(2);
});

test('совпадающее имя предупреждает и перезаписывается только явно', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Первая сцена');
  await saveCurrent(page);
  await page.getByRole('button', { name: 'Сцены' }).click();
  await page.getByRole('button', { name: 'Сохранить копию' }).first().click();
  const copyDialog = page.getByRole('dialog', { name: 'Сохранить копию' });
  await copyDialog.getByLabel('Название сцены').fill('Вторая сцена');
  await copyDialog.getByRole('button', { name: 'Сохранить копию' }).click();

  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  const saveDialog = page.getByRole('dialog', { name: 'Сохранить сцену' });
  await saveDialog.getByLabel('Название сцены').fill('  первая СЦЕНА  ');
  await expect(saveDialog).toContainText('уже существует');
  await expect(saveDialog.getByRole('button', { name: 'Перезаписать сцену' })).toBeVisible();
  await saveDialog.getByRole('button', { name: 'Перезаписать сцену' }).click();

  await page.getByRole('button', { name: 'Сцены' }).click();
  await expect(page.locator('.scene-card')).toHaveCount(1);
  await expect(page.locator('.scene-card strong')).toHaveText('первая СЦЕНА');
});

test('удаление заменяет окно сцен видимым подтверждением и возвращает список', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Удаляемая сцена');
  await saveCurrent(page);
  await page.getByRole('button', { name: 'Сцены' }).click();
  await page.locator('.scene-card').getByRole('button', { name: 'Удалить' }).click();

  await expect(page.getByRole('dialog')).toHaveCount(1);
  const deletion = page.getByRole('dialog', { name: 'Удалить сцену?' });
  await expect(deletion).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Сцены' })).toBeVisible();

  await page.locator('.scene-card').getByRole('button', { name: 'Удалить' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await deletion.getByRole('button', { name: 'Отмена' }).click();
  await expect(page.getByRole('dialog', { name: 'Сцены' })).toBeVisible();

  await page.locator('.scene-card').getByRole('button', { name: 'Удалить' }).click();
  await page.getByRole('dialog', { name: 'Удалить сцену?' }).getByRole('button', { name: 'Удалить сцену' }).click();
  await expect(page.getByRole('dialog', { name: 'Сцены' })).toBeVisible();
  await expect(page.locator('.scene-card')).toHaveCount(0);
});

test('авточерновик восстанавливается, не перезаписывая именованную сцену', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Сохранённая версия');
  await saveCurrent(page);
  await page.getByLabel('Название задачи').fill('Изменения в черновике');
  await expect(page.locator('.save-status')).toContainText('Есть несохранённые изменения');
  await page.reload();
  await waitForScene(page);
  await expect(page.getByLabel('Название задачи')).toHaveValue('Изменения в черновике');
  await expect(page.locator('.save-status')).toContainText('Есть несохранённые изменения');

  await page.getByRole('button', { name: 'Сцены' }).click();
  await expect(page.locator('.current-work')).toContainText('Изменения в черновике');
  await expect(page.locator('.scene-card strong')).toHaveText('Сохранённая версия');
});

test('архив экспортируется и несовместимый JSON объясняется', async ({ page }) => {
  await saveCurrent(page);
  await page.getByRole('button', { name: 'Сцены' }).click();
  await page.getByRole('button', { name: 'Экспорт', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Все пользовательские сцены' }).click();
  expect((await download).suggestedFilename()).toContain('сцены');

  await page.getByRole('button', { name: 'Сцены' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Импорт' }).click();
  await (await chooser).setFiles({ name: 'old.json', mimeType: 'application/json', buffer: Buffer.from('{"version":1}') });
  // Файл не открыт, и сказано, что именно с ним не так.
  await expect(page.locator('.toast')).toContainText('Файл не открыт');
  await expect(page.locator('.toast')).toContainText('format');
});

test('основные действия окна Сцены не мельче 40 px', async ({ page }) => {
  await page.getByRole('button', { name: 'Сцены' }).click();
  const buttons = page.getByRole('dialog', { name: 'Сцены' }).locator('button:not(.modal__close)');
  const heights = await buttons.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
  expect(heights.every((height) => height >= 40)).toBe(true);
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
  await expect(page.locator('.save-status')).toContainText('Автосохранение недоступно');
  await expect(page.getByRole('button', { name: 'Экспортировать' })).toBeVisible();
});

test('подготовленный показ переживает ссылку', async ({ page }) => {
  // Готовим урок: выносной чертёж без фигуры рядом, часть выключателей переключена,
  // ответ приготовлен скрытым ещё до «Решить».
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  // Выключатели показа лежат в створке над сценой — переключаем, пока она на экране.
  await (await displaySwitch(page, 'координаты')).click();
  await (await displaySwitch(page, 'сетка')).click();
  await page.locator('label.switch').filter({ hasText: 'фигура рядом' }).click();
  await expect(page.locator('label.switch').filter({ hasText: 'скрыть ответ' }).locator('input')).toBeChecked();

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  // Без аккаунта «Поделиться» кладёт сцену прямо в адрес — это и проверяем.
  await page.getByRole('button', { name: 'Поделиться' }).click();
  await page.getByRole('button', { name: 'Создать ссылку' }).click();
  await page.getByRole('button', { name: 'Копировать' }).click();
  const url = await page.evaluate(() => navigator.clipboard.readText());

  // Чистый контекст: другой компьютер перед уроком.
  await page.evaluate(() => indexedDB.deleteDatabase('stereometry-documents'));
  await page.goto(url);
  await page.getByRole('button', { name: 'Открыть сцену' }).click();

  // Ждать канвас нельзя: фигура рядом выключена — ровно то, что и проверяем.
  await expect(page.getByTestId('projection')).toBeVisible();
  await expect(page.locator('.coords tbody tr')).toHaveCount(8);
  await expect(page.locator('.viewport canvas')).toHaveCount(0);

  // Вернём фигуру рядом — выключатели сцены должны быть в том же положении.
  await page.locator('label.switch').filter({ hasText: 'фигура рядом' }).click();
  await expect((await displaySwitch(page, 'координаты')).locator('input')).toBeChecked();
  await expect((await displaySwitch(page, 'сетка')).locator('input')).not.toBeChecked();

  // Ответ был приготовлен скрытым — и после решения он ни разу не показан.
  const first = page.getByLabel('Добавить точку: Первая прямая');
  await first.selectOption({ label: 'A' });
  await first.selectOption({ label: 'B' });
  const second = page.getByLabel('Добавить точку: Вторая прямая');
  await second.selectOption({ label: 'A' });
  await second.selectOption({ label: 'C' });
  await page.getByRole('button', { name: 'Решить' }).click();
  await expect(page.getByText('скрыт', { exact: true })).toBeVisible();
  await expect(page.locator('.answer__value')).toHaveCount(0);
});

test('ответ можно приготовить открытым, и «Решить» это не отменяет', async ({ page }) => {
  await page.locator('label.switch').filter({ hasText: 'скрыть ответ' }).click();
  const first = page.getByLabel('Добавить точку: Первая прямая');
  await first.selectOption({ label: 'A' });
  await first.selectOption({ label: 'B' });
  const second = page.getByLabel('Добавить точку: Вторая прямая');
  await second.selectOption({ label: 'A' });
  await second.selectOption({ label: 'C' });
  await page.getByRole('button', { name: 'Решить' }).click();

  await expect(page.locator('.answer__value')).toBeVisible();
});

test('ссылка может скрыть ответ у получателя', async ({ page }) => {
  // Учитель разбирает задачу с открытым ответом…
  await page.locator('label.switch').filter({ hasText: 'скрыть ответ' }).click();
  await expect(page.locator('label.switch').filter({ hasText: 'скрыть ответ' }).locator('input')).not.toBeChecked();

  // …а классу отдаёт ту же задачу со скрытым.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Поделиться' }).click();
  const hide = page.getByRole('dialog', { name: 'Поделиться сценой' }).locator('label.switch');
  await expect(hide.locator('input')).not.toBeChecked();
  await hide.click();
  await page.getByRole('button', { name: 'Создать ссылку' }).click();
  await page.getByRole('button', { name: 'Копировать' }).click();
  const url = await page.evaluate(() => navigator.clipboard.readText());

  await page.evaluate(() => indexedDB.deleteDatabase('stereometry-documents'));
  await page.goto(url);
  await page.getByRole('button', { name: 'Открыть сцену' }).click();
  await waitForScene(page);

  const first = page.getByLabel('Добавить точку: Первая прямая');
  await first.selectOption({ label: 'A' });
  await first.selectOption({ label: 'B' });
  const second = page.getByLabel('Добавить точку: Вторая прямая');
  await second.selectOption({ label: 'A' });
  await second.selectOption({ label: 'C' });
  await page.getByRole('button', { name: 'Решить' }).click();
  await expect(page.getByText('скрыт', { exact: true })).toBeVisible();
});

test('состояние сохранения различает черновик и именованную сцену', async ({ page }) => {
  // Проверяем именно видимую подпись: короткая лежит рядом в разметке и скрыта вёрсткой.
  const status = page.locator('.save-status__line .save-status__full').first();
  await expect(status).toHaveText('Черновик сохранён');

  await saveCurrent(page, 'Именованная');
  await expect(status).toHaveText('Сцена сохранена');

  await page.getByLabel('Название задачи').fill('Именованная — правка');
  await expect(status).toHaveText('Есть несохранённые изменения');

  // Облака в офлайн-сборке нет — и вторая строка про него не появляется.
  await expect(page.locator('.save-status__cloud')).toHaveCount(0);
});
