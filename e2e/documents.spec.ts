import {
  chooseDrawingTool,
  openStatementEditor,
  openWorkPanel,
  addPointByCoords,
  clickScene,
  closeDisplayMenu,
  displaySwitch,
  exitWalkthrough,
  faceSpot,
  libraryButton,
  libraryDialog,
  moreItem,
  openFigureEditor,
  openObjectCatalog,
  openTaskFields,
  fillTaskField,
  openWalkthrough,
  pointDefs,
  waitForSavedDraft,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
} from './helpers';
import { readFile } from 'node:fs/promises';
import { expect, test } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await expect(page.locator('.save-status__detail')).toHaveText('на устройстве');
});

async function saveCurrent(page: import('@playwright/test').Page, title?: string): Promise<void> {
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Сохранить задачу' });
  await expect(dialog).toBeVisible();
  if (title !== undefined) await dialog.getByLabel('Название задачи').fill(title);
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  // The dialog's name field and the title in the top bar carry the same label, so the next
  // step reaches the title only once the dialog is gone.
  await expect(dialog).toBeHidden();
}

async function embeddedLink(page: import('@playwright/test').Page, title: string): Promise<string> {
  await page.getByLabel('Название задачи').fill(title);
  await page.getByRole('button', { name: 'Поделиться' }).click();
  const dialog = page.getByRole('dialog', { name: 'Поделиться задачей' });
  await dialog.getByRole('button', { name: 'Создать ссылку' }).click();
  const url = await dialog.locator('input[readonly]').inputValue();
  await dialog.getByRole('button', { name: 'Готово' }).click();
  return url;
}

async function createHiddenPoint(page: import('@playwright/test').Page): Promise<string> {
  await chooseDrawingTool(page, 'Поставить точку');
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
  await expect(page.locator('.viewport-labels .scene-label__name').filter({ hasText: new RegExp(`^${name}$`) })).toHaveCount(0);
}

test('a named scene is created, updated and survives a reload', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Урок о кубе');
  await saveCurrent(page);
  await expect(page.locator('.toast')).toContainText('Задача сохранена');
  const originalId = await page.locator('.save-status').getAttribute('data-document');
  await openFigureEditor(page);
  await page.getByLabel('Длина ребра', { exact: true }).fill('7');
  await expect(page.getByLabel('x вершины B', { exact: true })).toHaveValue('7');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.save-status__line')).toHaveText('Сохранено в библиотеке');
  await page.reload();
  await waitForScene(page);
  await expect(page.getByLabel('Название задачи')).toHaveValue('Урок о кубе');
  await expect(page.locator('.save-status')).toHaveAttribute('data-document', originalId!);
  await openFigureEditor(page);
  await expect(page.getByLabel('Длина ребра', { exact: true })).toHaveValue('7');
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

test('an immediate reload keeps the last edit and its undo history', async ({ page }) => {
  const title = page.getByLabel('Название задачи');
  await waitForStoredWork(page);
  await expect(title).toHaveValue('');
  page.on('dialog', (dialog) => void dialog.accept());
  await title.fill('После правки');
  await page.reload();
  await expect(title).toHaveValue('После правки');
  await page.keyboard.press('Control+z');
  await expect(title).toHaveValue('');
});

test('concurrent tabs preserve the displaced draft in Recent replacements', async ({ page, context }) => {
  const title = page.getByLabel('Название задачи');
  await title.fill('Общая подготовка');
  await waitForStoredWork(page);
  const other = await context.newPage();
  await other.goto('/');
  const otherTitle = other.getByLabel('Название задачи');
  await expect(otherTitle).toHaveValue('Общая подготовка');
  await title.fill('Урок для 10А');
  await waitForStoredWork(page);
  await otherTitle.fill('Урок для 10Б');
  await waitForStoredWork(other);
  await libraryButton(other).click();
  const library = libraryDialog(other);
  await library.getByRole('tab', { name: 'Мои задачи', exact: true }).click();
  await library.getByRole('tab', { name: /Недавние замены/ }).click();
  await expect(library.getByRole('tabpanel', { name: /Недавние замены/ })).toContainText('Урок для 10А');
  await expect(title).toHaveValue('Урок для 10А');
  await other.reload();
  await expect(otherTitle).toHaveValue('Урок для 10Б');
});

test('Ctrl/Cmd+S saves a retitled lesson as a working copy and keeps the original', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Горячая клавиша');
  await page.keyboard.press('Control+S');
  const firstSave = page.getByRole('dialog', { name: 'Сохранить задачу' });
  await expect(firstSave).toBeVisible();
  await firstSave.getByRole('button', { name: 'Сохранить' }).click();
  // The first save must finish: an edit on top of a write still in progress leaves
  // the status row the same, and «черновик» below would check the wrong thing.
  await expect(page.locator('.save-status__line')).toHaveText('Сохранено в библиотеке');
  const originalId = await page.locator('.save-status').getAttribute('data-document');

  await page.getByLabel('Название задачи').fill('Горячая клавиша — правка');
  await expect(page.locator('.save-status__line')).toHaveText('Изменения в черновике');
  await expect(page.locator('.topbar').getByRole('button', { name: 'Сохранить копию', exact: true }).first()).toBeVisible();
  await page.keyboard.press('Control+S');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.save-status')).not.toHaveAttribute('data-document', originalId!);
  await expect(page.locator('.save-status__line')).toHaveText('Сохранено в библиотеке');
  await waitForSavedDraft(page, 'Горячая клавиша — правка');
  await page.reload();
  await waitForScene(page);
  await expect(page.getByLabel('Название задачи')).toHaveValue('Горячая клавиша — правка');
  await libraryButton(page).click();
  const titles = libraryDialog(page).locator('.scene-card strong');
  await expect(titles).toHaveCount(2);
  expect((await titles.allTextContents()).sort()).toEqual(['Горячая клавиша', 'Горячая клавиша — правка']);
});

/**
 * An empty shelf is not a greeting. A teacher who has saved nothing has nothing to meet on
 * “My problems”, while the ready-made library sits behind a tab that says nothing about
 * itself — so the dialog opens on whichever tab actually holds something.
 */
test('Tasks separates Saved scenes and Task book with top-level tabs', async ({ page }) => {
  await libraryButton(page).click();
  const dialog = libraryDialog(page);
  await expect(dialog.getByRole('tab', { name: 'Задачник' })).toHaveAttribute('aria-selected', 'true');
  await expect(dialog.locator('.library-item').first()).toBeVisible();
  await expect(dialog.getByText(/^Сейчас на доске/)).toHaveCount(0);

  await dialog.getByRole('tab', { name: 'Мои задачи' }).click();
  await expect(dialog.getByRole('tab', { name: 'Мои задачи' })).toHaveAttribute('aria-selected', 'true');
  await expect(dialog.getByText(/^Сейчас на доске/)).toBeVisible();
  await expect(dialog.locator('.library-item')).toHaveCount(0);
});

test('Tasks opens Saved scenes when personal work exists', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Урок про призму');
  await saveCurrent(page);

  await libraryButton(page).click();
  const dialog = libraryDialog(page);
  await expect(dialog.getByRole('tab', { name: 'Мои задачи' })).toHaveAttribute('aria-selected', 'true');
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

  await libraryButton(page).click();
  const library = libraryDialog(page);
  await expect(library.getByRole('tab', { name: 'Задачник', exact: true })).toHaveAttribute('aria-selected', 'true');
  await library.locator('.library-item').first().click();
  await library.getByRole('button', { name: 'Открыть копию', exact: true }).click();
  await expect(library).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Открыть другую задачу?' })).toHaveCount(0);
  await expect(page.getByLabel('Название задачи')).toHaveValue('');
  await expect(page.getByLabel('Название задачи')).not.toHaveAttribute('placeholder', '');

  // Nothing was put aside, because there was nothing to put aside.
  await libraryButton(page).click();
  await library.getByRole('tab', { name: 'Мои задачи', exact: true }).click();
  await expect(library.getByRole('tab', { name: 'Недавние замены · 0', exact: true })).toBeVisible();
});

test('Save a copy creates a new documentId and does not delete the original scene', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Оригинал');
  await saveCurrent(page);
  await libraryButton(page).click();
  await libraryDialog(page).getByRole('button', { name: 'Сохранить копию…', exact: true }).click();
  const saveCopy = page.getByRole('dialog', { name: 'Сохранить копию' });
  await expect(saveCopy.getByLabel('Название задачи')).toHaveValue('Оригинал (2)');
  await saveCopy.getByRole('button', { name: 'Сохранить копию' }).click();

  await libraryButton(page).click();
  await expect(page.locator('.scene-card')).toHaveCount(2);
});

for (const overwrite of [false, true]) {
  test(`a new lesson with an occupied name can ${overwrite ? 'explicitly replace that lesson' : 'use a free name'}`, async ({ page }) => {
    await page.getByLabel('Название задачи').fill('Первая сцена');
    await saveCurrent(page);
    await expect(page.locator('.save-status__line')).toHaveText('Сохранено в библиотеке');
    const originalId = await page.locator('.save-status').getAttribute('data-document');
    await moreItem(page, 'Новая задача');
    const confirm = page.getByRole('button', { name: 'Начать новую задачу', exact: true });
    if (await confirm.isVisible()) await confirm.click();
    await expect(page.locator('.save-status')).not.toHaveAttribute('data-document', originalId!);
    await page.getByLabel('Название задачи').fill('  первая СЦЕНА  ');
    await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Сохранить задачу' });
    await expect(dialog).toContainText('уже существует');
    if (overwrite) {
      await dialog.getByRole('button', { name: 'Перезаписать задачу', exact: true }).click();
    } else {
      await dialog.getByLabel('Название задачи').fill('Другая сцена');
      await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
    }
    await expect(dialog).toBeHidden();
    await libraryButton(page).click();
    const titles = libraryDialog(page).locator('.scene-card strong');
    const expected = overwrite ? ['первая СЦЕНА'] : ['Другая сцена', 'Первая сцена'];
    await expect(titles).toHaveCount(expected.length);
    expect((await titles.allTextContents()).sort()).toEqual(expected);
  });
}

test('deletion replaces the scenes window with a visible confirmation and returns the list', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Удаляемая сцена');
  await saveCurrent(page);
  await libraryButton(page).click();
  await page.locator('.scene-card').getByRole('button', { name: 'Действия', exact: true }).click();
  await page.locator('.scene-card').getByRole('button', { name: 'Удалить', exact: true }).click();

  await expect(page.getByRole('dialog')).toHaveCount(1);
  const deletion = page.getByRole('dialog', { name: 'Удалить задачу?' });
  await expect(deletion).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(libraryDialog(page)).toBeVisible();

  await page.locator('.scene-card').getByRole('button', { name: 'Действия', exact: true }).click();
  await page.locator('.scene-card').getByRole('button', { name: 'Удалить', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await deletion.getByRole('button', { name: 'Отмена' }).click();
  await expect(libraryDialog(page)).toBeVisible();

  await page.locator('.scene-card').getByRole('button', { name: 'Действия', exact: true }).click();
  await page.locator('.scene-card').getByRole('button', { name: 'Удалить', exact: true }).click();
  await page.getByRole('dialog', { name: 'Удалить задачу?' }).getByRole('button', { name: 'Удалить задачу' }).click();
  await expect(libraryDialog(page)).toBeVisible();
  await expect(page.locator('.scene-card')).toHaveCount(0);
});

test('the autosaved draft is restored without overwriting a named scene', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Сохранённая версия');
  await saveCurrent(page);
  await page.getByLabel('Название задачи').fill('Изменения в черновике');
  // The status row speaks of the safety of the version already written, and an edit
  // that has not yet reached the write it catches with the words «Только на устройстве» — that is,
  // reloading by it is too early. Wait for the draft itself, which this reload will read.
  await waitForSavedDraft(page, 'Изменения в черновике');
  await expect(page.locator('.save-status__detail')).toHaveText('на устройстве');
  await page.reload();
  await waitForScene(page);
  await expect(page.getByLabel('Название задачи')).toHaveValue('Изменения в черновике');
  await expect(page.locator('.save-status__detail')).toHaveText('на устройстве');

  await libraryButton(page).click();
  await expect(page.locator('.current-work')).toContainText('Изменения в черновике');
  await expect(page.locator('.scene-card strong')).toHaveText('Сохранённая версия');
});

test('opening an older exported lesson as a copy preserves the updated original', async ({ page }) => {
  await saveCurrent(page, 'Куб');
  const originalId = await page.locator('.save-status').getAttribute('data-document');
  await moreItem(page, 'Сохранить в файл…');
  const file = page.waitForEvent('download');
  await page.getByRole('dialog', { name: 'Экспорт файлом' }).getByRole('button', { name: 'Текущая задача' }).click();
  const path = await (await file).path();
  if (!path) throw new Error('The exported lesson has no local file path');

  await openFigureEditor(page);
  const edge = page.getByLabel('Длина ребра', { exact: true });
  await edge.fill('9');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.locator('.save-status__line')).toHaveText('Сохранено в библиотеке');
  const chooser = page.waitForEvent('filechooser');
  await moreItem(page, 'Открыть файл…');
  await (await chooser).setFiles(path);
  const collision = page.getByRole('dialog', { name: 'Открыть задачу из файла' });
  await collision.getByRole('button', { name: 'Открыть копию' }).click();
  await page.getByRole('dialog', { name: 'Открыть другую задачу?' }).getByRole('button', { name: 'Открыть задачу' }).click();
  await expect(page.locator('.save-status')).not.toHaveAttribute('data-document', originalId!);
  await openFigureEditor(page);
  await expect(edge).toHaveValue('4');
  await saveCurrent(page, 'Куб из файла');
  await libraryButton(page).click();
  const cards = libraryDialog(page).locator('.scene-card');
  await expect(cards).toHaveCount(2);
  await cards
    .filter({ has: page.getByText('Куб', { exact: true }) })
    .getByRole('button', { name: 'Открыть', exact: true })
    .click();
  await page.getByRole('dialog', { name: 'Открыть другую задачу?' }).getByRole('button', { name: 'Открыть задачу' }).click();
  await expect(page.locator('.save-status')).toHaveAttribute('data-document', originalId!);
  await openFigureEditor(page);
  await expect(edge).toHaveValue('9');
});

test('the archive is exported and an incompatible JSON is explained', async ({ page }) => {
  await saveCurrent(page);
  await libraryButton(page).click();
  await page.getByRole('button', { name: 'Скачать архив', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Все мои задачи' }).click();
  expect((await download).suggestedFilename()).toContain('задачи');

  await libraryButton(page).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Открыть файл' }).click();
  await (await chooser).setFiles({ name: 'old.json', mimeType: 'application/json', buffer: Buffer.from('{"version":1}') });
  // The file is not opened, and it says exactly what is wrong with it.
  await expect(page.locator('.toast')).toContainText('Файл не открыт');
  await expect(page.locator('.toast')).toContainText('format');
});

test('the archive protects the latest displayed work when its draft write is unavailable', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Saved archive lesson');
  await saveCurrent(page);
  await waitForSavedDraft(page, 'Saved archive lesson');
  await page.evaluate(() => {
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (stores, mode, options) {
      const names = typeof stores === 'string' ? [stores] : [...stores];
      if (mode === 'readwrite' && names.includes('draft')) throw new DOMException('The draft write is unavailable', 'QuotaExceededError');
      return transaction.call(this, stores, mode, options);
    };
  });
  await openFigureEditor(page);
  await page.getByLabel('Длина ребра', { exact: true }).fill('9');
  await expect(page.getByLabel('x вершины B', { exact: true })).toHaveValue('9');
  await page.getByLabel('Название задачи').fill('Latest work in memory');
  await expect(page.locator('.save-status__detail')).toHaveText('не записано на устройстве');
  await libraryButton(page).click();
  await page.getByRole('button', { name: 'Скачать архив', exact: true }).click();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('dialog', { name: 'Экспорт файлом' }).getByRole('button', { name: 'Все мои задачи' }).click();
  const download = await downloaded;
  const path = await download.path();
  if (!path) throw new Error('The archive has no local file path');
  const archive = JSON.parse(await readFile(path, 'utf8')) as {
    draft: { revision: number; payload: { scene: { title: string; template: { params: { a: string } } } } };
    scenes: { revision: number; payload: { scene: { title: string; template: { params: { a: string } } } } }[];
  };
  expect(archive.draft.payload.scene.title).toBe('Latest work in memory');
  expect(archive.draft.payload.scene.template.params.a).toBe('9');
  expect(archive.scenes).toHaveLength(1);
  expect(archive.scenes[0].payload.scene.title).toBe('Saved archive lesson');
  expect(archive.scenes[0].payload.scene.template.params.a).toBe('4');
  expect(archive.draft.revision).toBeGreaterThan(archive.scenes[0].revision);
});

test('the primary actions of the tasks window are no smaller than 40 px', async ({ page }) => {
  await libraryButton(page).click();
  const buttons = libraryDialog(page).locator('button:not(.modal__close)');
  const heights = await buttons.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
  expect(heights.every((height) => height >= 40)).toBe(true);
});

test('the offline build honestly chooses data in the address and disables online', async ({ page }) => {
  await page.getByRole('button', { name: 'Поделиться' }).click();
  const dialog = page.getByRole('dialog', { name: 'Поделиться задачей' });
  await expect(dialog.getByRole('button', { name: 'Онлайн' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Данные в адресе' })).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog).toContainText('в этой сборке нет облака; нужна веб-версия с входом в аккаунт');
  await expect(dialog).toContainText('Адрес не содержит приложение');
  await expect(dialog).not.toContainText('работает без сети');

  const choices = dialog.getByRole('group', { name: 'Как передать задачу' }).locator('button');
  const heights = await choices.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height));
  expect(heights.every((height) => height >= 40)).toBe(true);
});

test('an address that is too long is not offered for copying and suggests a file export', async ({ page }) => {
  await openStatementEditor(page);
  await page.locator('.statement-text-options summary').click();
  await page.getByRole('button', { name: 'Обычный текст' }).click();
  await page
    .getByRole('dialog', { name: 'Сделать условие обычным текстом?' })
    .getByRole('button', { name: 'Заменить связанный текст' })
    .click();
  await page.getByLabel('Обычный текст условия').fill('Длинное условие '.repeat(700));

  await page.getByRole('button', { name: 'Поделиться' }).click();
  const dialog = page.getByRole('dialog', { name: 'Поделиться задачей' });
  await dialog.getByRole('button', { name: 'Создать ссылку' }).click();

  await expect(dialog).toContainText('Адрес получился слишком длинным');
  await expect(dialog).toContainText('предел — 8000');
  await expect(dialog.locator('input[readonly]')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Копировать' })).toHaveCount(0);

  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Экспортировать файл' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.json$/);
});

test('an IndexedDB failure stays visible and suggests an export', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      configurable: true,
      value: {
        open: () => {
          throw new DOMException('blocked', 'InvalidStateError');
        },
      },
    });
  });
  await page.reload();
  await waitForScene(page);
  await expect(page.locator('.topbar__issue')).toContainText('Автосохранение недоступно');
  await expect(page.getByRole('button', { name: 'Экспортировать' })).toBeVisible();
});

test('prepared styling survives a link, and a new answer stays hidden', async ({ page, browser }) => {
  // Prepare a lesson: a detached drawing without the figure beside it, some of the toggles switched.
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  // The display toggles lie in the drawer above the scene — switch them while it is on screen.
  await (await displaySwitch(page, 'координаты')).click();
  const grid = await displaySwitch(page, 'сетка');
  if (await grid.locator('input').isChecked()) await grid.click();
  await expect(grid.locator('input')).not.toBeChecked();
  // The open «Вид» list reaches over the drawing's header, where «фигура рядом»
  // lives: close it first, as a teacher would before pressing past it.
  await closeDisplayMenu(page);
  await page.locator('label.switch').filter({ hasText: 'фигура рядом' }).click();

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  // Without an account «Поделиться» puts the scene right into the address — that is what we check.
  await page.getByRole('button', { name: 'Поделиться' }).click();
  await page.getByRole('button', { name: 'Создать ссылку' }).click();
  await page.getByRole('button', { name: 'Копировать' }).click();
  const url = await page.evaluate(() => navigator.clipboard.readText());

  // A clean context: another computer before the lesson.
  const recipientContext = await browser.newContext();
  const recipient = await recipientContext.newPage();
  await recipient.goto(url);

  // Waiting for the canvas is impossible: the figure beside is off — exactly what we check.
  await expect(recipient.getByTestId('projection')).toBeVisible();
  await openWorkPanel(recipient, 'construction');
  await expect(recipient.locator('.column--left .figure-summary__counts').first()).toContainText('Вершины 8');
  await expect(recipient.locator('.viewport canvas')).toHaveCount(0);

  // Bring the figure beside back — the scene's toggles must be in the same position.
  await recipient.locator('label.switch').filter({ hasText: 'фигура рядом' }).click();
  await expect((await displaySwitch(recipient, 'координаты')).locator('input')).toBeChecked();
  await expect((await displaySwitch(recipient, 'сетка')).locator('input')).not.toBeChecked();

  // The visibility of the answer is not part of the document: any new calculation safely starts
  // with a hidden result.
  // Fill the mathematical fields directly in the linked statement.
  await openTaskFields(recipient);
  await fillTaskField(recipient, 'Первая прямая', ['A', 'B']);
  await fillTaskField(recipient, 'Вторая прямая', ['A', 'C']);
  await openWalkthrough(recipient);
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

  await libraryButton(page).click();
  await page.getByRole('button', { name: 'Скачать архив', exact: true }).click();
  const exportDialog = page.getByRole('dialog', { name: 'Экспорт файлом' });
  const downloadEvent = page.waitForEvent('download');
  await exportDialog.getByRole('button', { name: 'Текущая задача' }).click();
  const download = await downloadEvent;
  const filePath = await download.path();
  if (!filePath) throw new Error('The exported scene has no local file path');

  const fileContext = await browser.newContext();
  const fileRecipient = await fileContext.newPage();
  await fileRecipient.goto('/');
  await waitForScene(fileRecipient);
  await libraryButton(fileRecipient).click();
  const chooserEvent = fileRecipient.waitForEvent('filechooser');
  await fileRecipient.getByRole('button', { name: 'Открыть файл' }).click();
  await (await chooserEvent).setFiles(filePath);
  await expectHiddenPoint(fileRecipient, name);
  await fileContext.close();
});

test('a changed task hides a previously opened answer again', async ({ page }) => {
  // Fill the mathematical fields directly in the linked statement.
  await openTaskFields(page);
  await fillTaskField(page, 'Первая прямая', ['A', 'B']);
  await fillTaskField(page, 'Вторая прямая', ['A', 'C']);
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.locator('.answer__value')).toBeVisible();

  // Leaving and coming back goes on where the class was: the answer stays open.
  await exitWalkthrough(page);
  await openWalkthrough(page);
  await expect(page.locator('.answer__value')).toBeVisible();

  // Another question starts again, hidden.
  await exitWalkthrough(page);
  await openTaskFields(page);
  const firstLine = page.locator('.question-field[data-slot-key="l1"]');
  await firstLine.getByRole('button', { name: 'Изменить поле «Первая прямая»', exact: true }).click();
  await firstLine.getByRole('button', { name: 'Очистить поле «Первая прямая»', exact: true }).click();
  await fillTaskField(page, 'Первая прямая', ['A', 'C']);
  await openWalkthrough(page);
  await expect(page.getByText('скрыт', { exact: true })).toBeVisible();
  await expect(page.locator('.answer__value')).toHaveCount(0);
});

test('a link hands over the lesson as the author left it and offers no separate toggle for the answer', async ({ page, browser }) => {
  // Fill the mathematical fields directly in the linked statement.
  await openTaskFields(page);
  await fillTaskField(page, 'Первая прямая', ['A', 'B']);
  await fillTaskField(page, 'Вторая прямая', ['A', 'C']);
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.locator('.answer__value')).toBeVisible();

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Поделиться' }).click();
  const dialog = page.getByRole('dialog', { name: 'Поделиться задачей' });
  await expect(dialog.getByText('Ответ скрыт у получателя')).toHaveCount(0);
  await page.getByRole('button', { name: 'Создать ссылку' }).click();
  await page.getByRole('button', { name: 'Копировать' }).click();
  const url = await page.evaluate(() => navigator.clipboard.readText());

  const recipientContext = await browser.newContext();
  const recipient = await recipientContext.newPage();
  await recipient.goto(url);
  await waitForScene(recipient);

  // The link is a copy of the work at this moment, solution progress included (the same document as a
  // file or a cloud save): the recipient's walkthrough opens at the author's step with the answer the
  // author had shown, once the progress is validated afresh. Nothing marks the answer as the author's.
  await expect(recipient.getByText('Ответ автора')).toHaveCount(0);
  await expect(walkthroughCard(recipient)).toBeVisible();
  await expect(recipient.locator('.answer__value')).toBeVisible();
  await expect(recipient.getByRole('button', { name: 'Скрыть ответ' })).toBeVisible();
  await exitWalkthrough(recipient);
  await openWalkthrough(recipient);
  await expect(recipient.locator('.answer__value')).toBeVisible();
  await recipientContext.close();
});

test('work identity and Save emphasis survive autosave, width changes and named updates', async ({ page }) => {
  const topbar = page.locator('.topbar');
  const check = async (label: string, accented: boolean, title: string, command = 'Сохранить') => {
    for (const width of [1920, 1280, 601, 600, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(topbar.getByLabel('Название задачи')).toHaveValue(title);
      await expect(topbar.locator('.save-status__line')).toHaveText(label);
      await expect(topbar.locator('.save-status__line')).toBeVisible();
      await expect(topbar.locator('.save-status__detail')).toHaveText('на устройстве');
      if (width >= 1280) await expect(topbar.locator('.save-status__detail')).toBeVisible();
      else await expect(topbar.locator('.save-status__detail')).toBeHidden();
      const save = topbar.getByRole('button', { name: command, exact: true }).first();
      if (accented) await expect(save).toHaveClass(/btn--primary/);
      else await expect(save).not.toHaveClass(/btn--primary/);
      await expect(save).toBeInViewport({ ratio: 1 });
    }
    await page.setViewportSize({ width: 1680, height: 1000 });
    await expect(topbar.getByLabel('Название задачи')).toHaveValue(title);
  };
  await waitForStoredWork(page);
  await check('Черновик', false, '');
  await page.getByLabel('Название задачи').fill('Именованная');
  await waitForStoredWork(page);
  await check('Черновик', true, 'Именованная');
  await saveCurrent(page, 'Именованная');
  await waitForStoredWork(page);
  await check('Сохранено в библиотеке', false, 'Именованная');
  await page.getByLabel('Название задачи').fill('Именованная — правка');
  await waitForStoredWork(page);
  await check('Изменения в черновике', true, 'Именованная — правка', 'Сохранить копию');
  await page.keyboard.press('Control+s');
  await waitForStoredWork(page);
  await check('Сохранено в библиотеке', false, 'Именованная — правка');
});

test('a clean starting task automatically accepts the embedded copy, consumes the hash and creates no recovery', async ({
  page,
  browser,
}) => {
  const url = await embeddedLink(page, 'Входящая задача');
  const recipientContext = await browser.newContext();
  const recipient = await recipientContext.newPage();

  await recipient.goto(url);
  await waitForScene(recipient);
  await expect(recipient.getByRole('dialog', { name: 'Открыть задачу из ссылки?' })).toHaveCount(0);
  await expect(recipient.getByLabel('Название задачи')).toHaveValue('Входящая задача');
  await expect.poll(() => recipient.evaluate(() => location.hash)).toBe('');

  await libraryButton(recipient).click();
  // The shelf of replaced works is the “Recent replacements” tab of the library; its count is zero.
  await libraryDialog(recipient).getByRole('tab', { name: 'Мои задачи', exact: true }).click();
  await expect(recipient.getByRole('tab', { name: 'Недавние замены · 0', exact: true })).toBeVisible();
  await libraryDialog(recipient).getByRole('button', { name: 'К чертежу' }).click();

  await recipient.reload();
  await waitForScene(recipient);
  await expect(recipient.getByRole('dialog', { name: 'Открыть задачу из ссылки?' })).toHaveCount(0);
  await expect(recipient.getByLabel('Название задачи')).toHaveValue('Входящая задача');
  await recipientContext.close();
});

test('meaningful work stays until the decision, the confirmation shows both names and saves recovery', async ({ page }) => {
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
  await libraryButton(page).click();
  await libraryDialog(page).getByRole('tab', { name: 'Мои задачи', exact: true }).click();
  await page.getByRole('tab', { name: /Недавние замены/ }).click();
  await expect(page.getByRole('tabpanel', { name: /Недавние замены/ })).toContainText('Текущая подготовка');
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
  const library = () => libraryDialog(page);
  const openSaved = async (title: string) => {
    await libraryButton(page).click();
    await library().getByRole('tab', { name: 'Мои задачи', exact: true }).click();
    await library()
      .getByRole('tab', { name: /^Сохранённые · / })
      .click();
    await library().locator('.scene-card').filter({ hasText: title }).getByRole('button', { name: 'Открыть', exact: true }).click();
    const replace = page.getByRole('dialog', { name: 'Открыть другую задачу?' });
    if (await replace.isVisible())
      await replace
        .getByRole('button', { name: /^Открыть/ })
        .first()
        .click();
    await expect(page.getByLabel('Название задачи')).toHaveValue(title);
  };

  await page.getByLabel('Название задачи').fill('Первый урок');
  await waitForSavedDraft(page, 'Первый урок');
  await saveCurrent(page, 'Первый урок');
  await waitForStoredWork(page);
  await moreItem(page, 'Новая задача');
  const confirm = page.getByRole('dialog', { name: 'Начать новую задачу?' });
  if (await confirm.isVisible()) await confirm.getByRole('button', { name: 'Начать новую задачу' }).click();
  // The new task arrives after the old one has been written to the shelf, and until it does
  // the board still holds the previous lesson behind the «Открываем задачу» modal. A name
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

  await libraryButton(page).click();
  await library().getByRole('tab', { name: 'Мои задачи', exact: true }).click();
  await library()
    .getByRole('tab', { name: /Недавние замены/ })
    .click();
  const shelved = library()
    .getByRole('tabpanel', { name: /Недавние замены/ })
    .locator('.scene-card');
  await expect(shelved).toHaveCount(2);
  await expect(shelved.filter({ hasText: 'Первый урок' })).toHaveCount(1);
  await expect(shelved.filter({ hasText: 'Второй урок' })).toHaveCount(1);
  await expect(library().getByRole('tab', { name: 'Недавние замены · 2' })).toBeVisible();
});

test('a deliberate “Keep current work” keeps the work and consumes the hash', async ({ page }) => {
  const url = await embeddedLink(page, 'Ненужная ссылка');
  await page.getByLabel('Название задачи').fill('Оставленная работа');
  await waitForSavedDraft(page, 'Оставленная работа');

  await page.goto(url);
  const dialog = page.getByRole('dialog', { name: 'Открыть задачу из ссылки?' });
  await dialog.getByRole('button', { name: 'Оставить текущую', exact: true }).click();
  await expect(page.getByLabel('Название задачи')).toHaveValue('Оставленная работа');
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
});

test('the offline build tells apart an unavailable online-share client and lets the hash be removed', async ({ page }) => {
  await page.goto('/#i=AbCdEfGhIjKlMnOp');
  const dialog = page.getByRole('dialog', { name: 'Открытие задачи из ссылки' });
  await expect(dialog).toContainText('Эта сборка площадки не умеет открывать облачные ссылки');
  await expect(dialog).not.toContainText('не существует');
  await dialog.getByRole('button', { name: 'Убрать ссылку из адреса' }).click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
  await waitForScene(page);
});

test('a damaged embedded link has a separate state and an explicit address cleanup', async ({ page }) => {
  await page.goto('/#s=bm90LWpzb24');
  const dialog = page.getByRole('dialog', { name: 'Открытие задачи из ссылки' });
  await expect(dialog).toContainText('повреждены');
  await expect(dialog).not.toContainText('не существует');
  const clear = dialog.getByRole('button', { name: 'Убрать ссылку из адреса' });
  await expect(clear).toBeVisible();
  await clear.click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
});

test('a failure of local application of a clean embedded copy loses neither the snapshot nor the hash', async ({ page, browser }) => {
  const url = await embeddedLink(page, 'Снимок при отказе хранилища');
  const target = new URL(url);
  // A different search guarantees a full navigation, so addInitScript applies,
  // and the browser does not reduce the transition to a single hashchange of the current SPA.
  target.searchParams.set('storage-failure', '1');
  const expectedHash = target.hash;
  const recipient = await browser.newPage({ locale: 'ru-RU' });
  await recipient.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      configurable: true,
      value: {
        open: () => {
          throw new DOMException('blocked', 'InvalidStateError');
        },
      },
    });
  });

  await recipient.goto(target.toString());
  const dialog = recipient.getByRole('dialog', { name: 'Открытие задачи из ссылки' });
  await expect(dialog).toContainText('Не удалось сохранить задачу из ссылки на устройстве');
  await expect(dialog).not.toContainText('ошибки сети');
  await expect(dialog.getByRole('button', { name: 'Повторить' })).toBeVisible();
  await expect.poll(() => recipient.evaluate(() => location.hash)).toBe(expectedHash);

  await dialog.getByRole('button', { name: 'Убрать ссылку из адреса' }).click();
  await expect.poll(() => recipient.evaluate(() => location.hash)).toBe('');
  await recipient.close();
});

test('a fast “New problem” blocks the board but never flashes the “Opening the problem” dialog', async ({ page }) => {
  await addPointByCoords(page, '1', '1', '1');
  await expect(pointDefs(page)).toHaveCount(1);

  // A MutationObserver sees what a poll could miss: a dialog that lives for one frame.
  await page.evaluate(() => {
    const seen = { dialog: false, shield: false };
    (window as typeof window & { __opening?: typeof seen }).__opening = seen;
    const look = (): void => {
      if (document.querySelector('[role="dialog"][aria-label="Открываем задачу"]')) seen.dialog = true;
      if (document.querySelector('[data-testid="busy-shield"]')) seen.shield = true;
    };
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true });
  });

  await moreItem(page, 'Новая задача');
  await page.getByRole('dialog', { name: 'Начать новую задачу?' }).getByRole('button', { name: 'Начать новую задачу' }).click();
  await expect(pointDefs(page)).toHaveCount(0);
  await expect(page.getByTestId('busy-shield')).toHaveCount(0);

  const seen = await page.evaluate(() => (window as typeof window & { __opening?: { dialog: boolean; shield: boolean } }).__opening);
  expect(seen?.dialog).toBe(false);
  // The layer that swallows clicks during the save was there, only invisible.
  expect(seen?.shield).toBe(true);
});

test('“New problem” asks about starting a task, not about opening a scene', async ({ page }) => {
  await addPointByCoords(page, '1', '1', '1');
  await expect(pointDefs(page)).toHaveCount(1);

  await moreItem(page, 'Новая задача');
  const dialog = page.getByRole('dialog', { name: 'Начать новую задачу?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Открыть задачу' })).toHaveCount(0);
  // The sentence that makes a destructive action undoable has to survive the new wording.
  await expect(dialog).toContainText('Недавние замены');

  await dialog.getByRole('button', { name: 'Оставить текущую работу' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(pointDefs(page)).toHaveCount(1);

  await moreItem(page, 'Новая задача');
  await page.getByRole('dialog', { name: 'Начать новую задачу?' }).getByRole('button', { name: 'Начать новую задачу' }).click();
  await expect(pointDefs(page)).toHaveCount(0);

  // And the promise the dialog made holds: the replaced work is in “Recent replacements”.
  await libraryButton(page).click();
  const scenes = libraryDialog(page);
  await scenes.getByRole('tab', { name: 'Мои задачи', exact: true }).click();
  await expect(scenes.getByRole('tab', { name: /Недавние замены/ })).toBeVisible();
});

test('opening a saved scene keeps its own question', async ({ page }) => {
  await addPointByCoords(page, '1', '1', '1');
  await page.getByLabel('Название задачи').fill('Сохранённая задача');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await page.getByRole('dialog', { name: 'Сохранить задачу' }).getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Задача сохранена');

  await addPointByCoords(page, '2', '2', '2');
  await libraryButton(page).click();
  const scenes = libraryDialog(page);
  await scenes.locator('.scene-card').filter({ hasText: 'Сохранённая задача' }).getByRole('button', { name: 'Открыть' }).click();

  const dialog = page.getByRole('dialog', { name: 'Открыть другую задачу?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Открыть задачу' })).toBeVisible();
});
