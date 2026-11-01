import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { libraryButton, libraryDialog, waitForSavedDraft, waitForScene, waitForStoredWork } from './helpers';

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
    // Under D-076 the format does not migrate forward: this is a record of a newer platform.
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

/** What lies in the deferred ones, read from storage and not from the page. */
async function shelvedPayloads(page: Page): Promise<unknown[]> {
  return await page.evaluate(
    () =>
      new Promise<unknown[]>((resolve) => {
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
      }),
  );
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  // The first load writes its own draft; planting before that write lands lets it overwrite the plant.
  await waitForStoredWork(page);
  await plantUnreadableDraft(page);
  await page.reload();
  await waitForScene(page);
});

test('an unreadable draft survives autosave and is exported as a file', async ({ page }) => {
  const notice = page.locator('.storage-warning').filter({ hasText: 'более новой версией' });
  await expect(notice).toBeVisible();
  // The promise in the strip is checked verbatim: the former text sent to a section where this
  // record was not and could not be.
  await expect(notice).toContainText('«Библиотеке» → «Мои задачи» → «Файлы для восстановления»');
  expect(await shelvedPayloads(page)).toEqual([plantedDraft()]);

  const download = page.waitForEvent('download');
  await notice.getByRole('button', { name: 'Выгрузить файл' }).click();
  const file = await download;
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  expect(JSON.parse(Buffer.concat(chunks).toString('utf8'))).toEqual(plantedDraft());

  // Work over a clean document goes as usual and lands in the same draft row.
  await page.getByLabel('Название задачи').fill('Новый урок');
  await waitForSavedDraft(page, 'Новый урок');
  await waitForStoredWork(page);
  expect(await shelvedPayloads(page)).toEqual([plantedDraft()]);
});

test("an unreadable draft waits in “Files needing recovery” and leaves only by the teacher's decision", async ({ page }) => {
  await page.getByLabel('Название задачи').fill('Новый урок');
  await waitForSavedDraft(page, 'Новый урок');
  await page.reload();
  await waitForScene(page);
  // On the second load the draft is already readable, there is no strip — and the deferred one has not gone anywhere.
  await expect(page.locator('.storage-warning').filter({ hasText: 'более новой версией' })).toHaveCount(0);

  await libraryButton(page).click();
  const library = libraryDialog(page);
  await library.getByRole('tab', { name: 'Мои задачи', exact: true }).click();
  await library.getByRole('tab', { name: /Файлы для восстановления/ }).click();
  await expect(library.getByRole('tab', { name: 'Файлы для восстановления · 1' })).toBeVisible();
  const card = library.getByRole('tabpanel', { name: /Файлы для восстановления/ }).locator('.scene-card');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Непрочитанный черновик от');
  // Such a record cannot be opened: this version cannot parse it and will not guess.
  await expect(card.getByRole('button', { name: 'Восстановить копию' })).toHaveCount(0);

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
