import { expect, test } from './fixtures';
import { libraryButton, libraryDialog, moreItem, waitForScene } from './helpers';

for (const switchDocument of [false, true]) {
  test(`late named save preserves a newer library dialog and workspace (switch document: ${switchDocument})`, async ({ page }) => {
    await page.goto('/');
    await waitForScene(page);
    await page.getByLabel('Название задачи').fill('Original lesson');
    await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Сохранить задачу', exact: true })
      .getByRole('button', { name: 'Сохранить', exact: true })
      .click();
    await expect(page.locator('.save-status__line')).toHaveText('Сохранено в библиотеке');
    await page.getByLabel('Название задачи').fill('Saved while elsewhere');
    // Delay delivery of one real committed save, without holding its IndexedDB locks.
    await page.evaluate(() => {
      const descriptor = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'oncomplete')!;
      let armed = true;
      Object.defineProperty(IDBTransaction.prototype, 'oncomplete', {
        ...descriptor,
        set(callback: ((event: Event) => void) | null) {
          const transaction = this as IDBTransaction;
          if (armed && transaction.mode === 'readwrite' && transaction.objectStoreNames.contains('scenes') && callback) {
            armed = false;
            descriptor.set!.call(transaction, (event: Event) => {
              (window as unknown as { releaseSave?: () => void }).releaseSave = () => callback.call(transaction, event);
            });
          } else descriptor.set!.call(transaction, callback);
        },
      });
    });
    await page.keyboard.press('Control+s');
    await expect.poll(() => page.evaluate(() => typeof (window as unknown as { releaseSave?: () => void }).releaseSave)).toBe('function');
    if (switchDocument) {
      await moreItem(page, 'Новая задача');
      const confirmation = page.getByRole('button', { name: 'Начать новую задачу', exact: true });
      if (await confirmation.isVisible()) await confirmation.click();
      await expect(page.getByLabel('Название задачи')).toHaveValue('');
      await page.getByLabel('Название задачи').fill('New workspace');
    }
    await libraryButton(page).click();
    const library = libraryDialog(page);
    await library.getByRole('tab', { name: 'Мои задачи', exact: true }).click();
    // Editing the saved title forks a copy. The original remains available throughout.
    await expect(library.locator('.scene-card').filter({ hasText: 'Original lesson' })).toHaveCount(1);
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          // Observe the library snapshot started by the released save acknowledgement.
          const original = IDBObjectStore.prototype.getAll;
          IDBObjectStore.prototype.getAll = function (...args) {
            const request = original.apply(this, args);
            if (this.name === 'scenes' && this.transaction.mode === 'readonly') {
              IDBObjectStore.prototype.getAll = original;
              this.transaction.addEventListener('complete', () => requestAnimationFrame(() => requestAnimationFrame(() => resolve())), {
                once: true,
              });
            }
            return request;
          };
          (window as unknown as { releaseSave: () => void }).releaseSave();
        }),
    );
    await expect(library.locator('.scene-card').filter({ hasText: 'Saved while elsewhere' })).toHaveCount(1);
    await expect(library).toBeVisible();
    await library.getByRole('button', { name: 'К чертежу', exact: true }).click();
    await expect(page.getByLabel('Название задачи')).toHaveValue(switchDocument ? 'New workspace' : 'Saved while elsewhere');
    if (switchDocument) {
      await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Сохранить задачу', exact: true })).toBeVisible();
    }
  });
}
