import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { waitForSavedDraft, waitForScene, waitForStoredWork } from './helpers';

/**
 * A draft this build cannot read must survive the session that found it.
 *
 * The draft is one row and autosave writes over it, so the loss needs no teacher at all:
 * a clean document opens, the timer fires a fraction of a second later, and the work is
 * gone while the notice on screen still promises it is safe. D-076 makes the situation
 * permanent rather than a passing bug — a document written by a newer build is exactly
 * what the teacher meets after a rollback, or on the school machine after working at
 * home. So the whole circle is checked here: planted, announced, exported, still alive
 * after real work, and listed where the notice says it is.
 */

const LESSON = 'Урок про пирамиду';

/** The scene an unreadable draft carries: recognisable in a file, unreadable to the parser. */
function plantedDraft(): Record<string, unknown> {
  return {
    format: 'stereometry-document',
    // По D-076 вперёд формат не мигрирует: это запись более новой площадки.
    version: 999,
    documentId: 'planted-lesson',
    revision: 7,
    scene: { title: LESSON },
    taskKind: 'из-будущего',
    provenance: { source: 'local' },
  };
}

async function plantUnreadableDraft(page: Page): Promise<void> {
  await page.evaluate(async (payload) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const opening = indexedDB.open('stereometry-documents-scoped');
      opening.onsuccess = () => resolve(opening.result);
      opening.onerror = () => reject(opening.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('draft', 'readwrite');
      tx.objectStore('draft').put({
        scope: 'device',
        key: 'current',
        value: {
          envelope: 'stereometry-envelope',
          version: 1,
          documentId: 'planted-lesson',
          revision: 7,
          createdAt: '2026-09-17T08:00:00.000Z',
          updatedAt: '2026-09-17T08:30:00.000Z',
          source: 'local',
          title: '',
          payload,
        },
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, plantedDraft());
}

/** Что лежит в отложенных, прочитанное из хранилища, а не со страницы. */
async function shelvedPayloads(page: Page): Promise<unknown[]> {
  return await page.evaluate(() => new Promise<unknown[]>((resolve) => {
    const opening = indexedDB.open('stereometry-documents-scoped');
    opening.onerror = () => resolve([]);
    opening.onsuccess = () => {
      const db = opening.result;
      const rows = db.transaction('draft', 'readonly').objectStore('draft').getAll();
      rows.onerror = () => resolve([]);
      rows.onsuccess = () => {
        const shelved = (rows.result as { key: string; value: { payload: unknown } }[])
          .filter((row) => row.key.startsWith('unreadable:'))
          .map((row) => row.value.payload);
        db.close();
        resolve(shelved);
      };
    };
  }));
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await plantUnreadableDraft(page);
  await page.reload();
  await waitForScene(page);
});

test('непрочитанный черновик переживает автосохранение и выгружается файлом', async ({ page }) => {
  const notice = page.locator('.storage-warning').filter({ hasText: 'более новой версией' });
  await expect(notice).toBeVisible();
  // Обещание в полосе проверяется дословно: прежний текст отправлял в раздел, где этой
  // записи не было и быть не могло.
  await expect(notice).toContainText('«Библиотеке» → «Восстановление»');
  expect(await shelvedPayloads(page)).toEqual([plantedDraft()]);

  const download = page.waitForEvent('download');
  await notice.getByRole('button', { name: 'Выгрузить файл' }).click();
  const file = await download;
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  expect(JSON.parse(Buffer.concat(chunks).toString('utf8'))).toEqual(plantedDraft());

  // Работа поверх чистого документа идёт как обычно и ложится в ту же строку черновика.
  await page.getByLabel('Название задачи').fill('Новый урок');
  await waitForSavedDraft(page, 'Новый урок');
  await waitForStoredWork(page);
  expect(await shelvedPayloads(page)).toEqual([plantedDraft()]);
});

test('непрочитанный черновик ждёт в «Восстановлении» и уходит только по решению учителя', async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Новый урок');
  await waitForSavedDraft(page, 'Новый урок');
  await page.reload();
  await waitForScene(page);
  // На второй загрузке черновик уже читается, полосы нет — а отложенное никуда не делось.
  await expect(page.locator('.storage-warning').filter({ hasText: 'более новой версией' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека' });
  await library.getByRole('tab', { name: 'Сохранённые сцены', exact: true }).click();
  await library.getByRole('tab', { name: /Восстановление/ }).click();
  await expect(library.getByRole('tab', { name: 'Восстановление · 1' })).toBeVisible();
  const card = library.getByRole('tabpanel', { name: /Восстановление/ }).locator('.scene-card');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Непрочитанный черновик от');
  // Открыть такую запись нельзя: разбирать её эта версия не умеет и гадать не станет.
  await expect(card.getByRole('button', { name: 'Восстановить' })).toHaveCount(0);

  const download = page.waitForEvent('download');
  await card.getByRole('button', { name: 'Выгрузить файл' }).click();
  const file = await download;
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  expect(JSON.parse(Buffer.concat(chunks).toString('utf8'))).toEqual(plantedDraft());

  await card.getByRole('button', { name: 'Действия' }).click();
  await card.getByRole('button', { name: 'Удалить' }).click();
  const confirm = page.getByRole('dialog', { name: 'Удалить черновик?' });
  await expect(confirm).toBeVisible();
  await confirm.getByRole('button', { name: 'Удалить черновик' }).click();

  await expect.poll(() => shelvedPayloads(page)).toEqual([]);
});
