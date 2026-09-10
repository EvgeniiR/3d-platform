import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { waitForScene } from './helpers';

async function openAccount(page: Page): Promise<ReturnType<Page['getByRole']>> {
  const trigger = page.getByRole('button', { name: /^(Войти|Аккаунт)$/ });
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

/**
 * Вход идёт через настоящую кнопку Account UI. Личность выбирает тест: настоящий вход —
 * редирект к внешнему провайдеру, которого в прогоне нет, поэтому `__cloudE2eIdentity`
 * играет роль аккаунта, выбранного в окне согласия. В интерфейсе она не видна: площадка
 * не хранит о вошедшем ничего, кроме провайдера (D-064), — поэтому кнопка аккаунта
 * подписана одинаково для всех, а различает личности проверка содержимого библиотеки.
 */
async function signIn(page: Page, identity: string, watchTitleFrames = false): Promise<string[]> {
  await page.evaluate((chosen) => {
    (window as typeof window & { __cloudE2eIdentity?: string }).__cloudE2eIdentity = chosen;
  }, identity);
  const dialog = await openAccount(page);
  const submit = dialog.getByRole('button', { name: 'Через Google', exact: true });
  if (watchTitleFrames) {
    await submit.evaluate((button) => {
      const state = window as typeof window & {
        __cloudTitleFrames?: string[];
        __cloudTitleFramesStop?: boolean;
      };
      state.__cloudTitleFrames = [];
      state.__cloudTitleFramesStop = false;
      button.addEventListener('click', () => {
        // Запускаемся из capture click до fake Auth callback. Значение старой
        // signed-out/device сессии допустимо; account draft прошлого uid — нет.
        const sample = () => {
          if (state.__cloudTitleFramesStop) return;
          const input = document.querySelector<HTMLInputElement>('input[aria-label="Название задачи"]');
          if (input) state.__cloudTitleFrames?.push(input.value);
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }, { once: true, capture: true });
    });
  }
  await submit.click();
  await expect(page.getByRole('button', { name: 'Аккаунт', exact: true })).toBeVisible();
  await waitForScene(page);
  if (!watchTitleFrames) return [];
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
  return page.evaluate(() => {
    const state = window as typeof window & {
      __cloudTitleFrames?: string[];
      __cloudTitleFramesStop?: boolean;
    };
    state.__cloudTitleFramesStop = true;
    return state.__cloudTitleFrames ?? [];
  });
}

async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Аккаунт', exact: true }).click();
  await page.getByRole('dialog', { name: 'Аккаунт' }).getByRole('button', { name: 'Выйти' }).click();
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeVisible();
  await waitForScene(page);
}

async function saveNamed(page: Page, title: string): Promise<void> {
  await page.getByLabel('Название задачи').fill(title);
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Сохранить сцену' });
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Сцена сохранена');
}

async function confirmDocumentReplacement(page: Page): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'Открыть другую сцену?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Открыть сцену' }).click();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeVisible();
});

test('signed-out и signed-in состояния проходят через настоящий Account UI', async ({ page }) => {
  const signedOut = await openAccount(page);
  await expect(signedOut).toContainText('Без входа библиотека принадлежит этому устройству');
  await signedOut.getByRole('button', { name: 'Закрыть' }).click();

  await signIn(page, 'teacher@example.test');
  await page.getByRole('button', { name: 'Аккаунт', exact: true }).click();
  const account = page.getByRole('dialog', { name: 'Аккаунт' });
  await expect(account).toContainText('Все очереди отправлены');
  await account.getByRole('button', { name: 'Закрыть' }).click();
  await expect(page.locator('.save-status')).toContainText('Сохранено в облаке');
});

test('верхний durable status не смешивается с глобальной очередью Account', async ({ page, context }) => {
  await signIn(page, 'status@example.test');
  await saveNamed(page, 'Первая синхронизированная');
  await expect(page.locator('.save-status')).toContainText('Сохранено в облаке');

  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const sourceCard = page.getByRole('dialog', { name: 'Библиотека' }).locator('.scene-card').filter({ hasText: 'Первая синхронизированная' });
  await sourceCard.getByRole('button', { name: 'Действия', exact: true }).click();
  await sourceCard.getByRole('button', { name: 'Сохранить копию' }).click();
  const copy = page.getByRole('dialog', { name: 'Сохранить копию' });
  await copy.getByLabel('Название сцены').fill('Текущая синхронизированная');
  await copy.getByRole('button', { name: 'Сохранить копию' }).click();
  await expect(page.locator('.save-status')).toContainText('Сохранено в облаке');
  await page.getByRole('button', { name: 'Аккаунт', exact: true }).click();
  const syncedAccount = page.getByRole('dialog', { name: 'Аккаунт' });
  await syncedAccount.getByRole('button', { name: 'Синхронизировать сейчас' }).click();
  await expect(syncedAccount.locator('.account__status')).toContainText('Все очереди отправлены');
  await syncedAccount.getByRole('button', { name: 'Закрыть' }).click();

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const tasks = page.getByRole('dialog', { name: 'Библиотека' });
  await tasks.locator('.scene-card').filter({ hasText: 'Первая синхронизированная' })
    .getByRole('button', { name: 'Открыть' }).click();
  await confirmDocumentReplacement(page);
  await page.getByLabel('Название задачи').fill('Первая — офлайн-правка');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.locator('.save-status')).toContainText('Сохранено на устройстве — ждёт сеть');

  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  await page.getByRole('dialog', { name: 'Библиотека' }).locator('.scene-card')
    .filter({ hasText: 'Текущая синхронизированная' }).getByRole('button', { name: 'Открыть' }).click();
  await confirmDocumentReplacement(page);
  await expect(page.locator('.save-status')).toContainText('Сохранено в облаке');

  await page.getByRole('button', { name: 'Аккаунт', exact: true }).click();
  const account = page.getByRole('dialog', { name: 'Аккаунт' });
  await expect(account.locator('.account__status')).toContainText('Нет сети — отправим позже');
  // Глобальная ошибка другой задачи не меняет верхнюю подпись открытой ревизии.
  await expect(page.locator('.save-status')).toContainText('Сохранено в облаке');
});

test('IndexedDB сохраняет общий sync-предок при локальном обновлении именованной сцены', async ({ page }) => {
  const identity = 'indexeddb-integrity@example.test';
  const uid = `cloud-e2e:${identity}`;
  await signIn(page, identity);
  await saveNamed(page, 'Синхронизированная ревизия');
  await expect(page.locator('.save-status')).toContainText('Сохранено в облаке');

  const initial = await page.evaluate((accountId) => {
    const inspect = (window as typeof window & {
      __inspectCloudE2eAccount?: (uid: string) => {
        scenes: Map<string, { documentId: string; revision: number; title: string }>;
      };
    }).__inspectCloudE2eAccount;
    if (!inspect) throw new Error('Cloud E2E inspector is unavailable');
    return [...inspect(accountId).scenes.values()];
  }, uid);
  expect(initial).toHaveLength(1);

  await page.getByLabel('Название задачи').fill('Локальная следующая ревизия');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Сцена сохранена');
  await expect(page.locator('.save-status')).toContainText('Сохранено в облаке');

  const readUpdated = () => page.evaluate((accountId) => {
    const inspect = (window as typeof window & {
      __inspectCloudE2eAccount?: (uid: string) => {
        scenes: Map<string, { documentId: string; revision: number; title: string }>;
      };
    }).__inspectCloudE2eAccount;
    if (!inspect) throw new Error('Cloud E2E inspector is unavailable');
    return [...inspect(accountId).scenes.values()];
  }, uid);
  // The current draft can already be synced while the named-scene write is still pending.
  // Wait for the named cloud record itself, preserving the identity and revision assertions.
  await expect.poll(readUpdated).toMatchObject([{
    documentId: initial[0].documentId,
    title: 'Локальная следующая ревизия',
  }]);
  const updated = await readUpdated();
  expect(updated).toHaveLength(1);
  expect(updated[0].revision).toBeGreaterThan(initial[0].revision);

  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const accountCards = page.getByRole('dialog', { name: 'Библиотека' })
    .locator('.scenes-section:not(.device-library) > .scene-cards > .scene-card');
  await expect(accountCards).toHaveCount(1);
  await expect(accountCards).toContainText('Локальная следующая ревизия');
});

test('online-share выбран по умолчанию, а без сети виден явный embedded fallback', async ({ page, context }) => {
  await signIn(page, 'share@example.test');
  await page.getByLabel('Название задачи').fill('Снимок к уроку');
  await expect(page.locator('.save-status')).toContainText('Сохранено в облаке');

  await page.getByRole('button', { name: 'Поделиться' }).click();
  let share = page.getByRole('dialog', { name: 'Поделиться сценой' });
  await expect(share.getByRole('button', { name: 'Онлайн' })).toHaveAttribute('aria-pressed', 'true');
  await share.getByRole('button', { name: 'Создать ссылку' }).click();
  // Публикация необратима, поэтому идёт отдельным подтверждающим шагом (D-026): первое
  // нажатие только показывает, чем именно она необратима, и ссылки ещё не создаёт.
  await expect(share).toContainText('Ссылка останется рабочей навсегда');
  await expect(share.locator('input[readonly]')).toHaveCount(0);
  await share.getByRole('button', { name: 'Опубликовать навсегда' }).click();
  await expect(share.locator('input[readonly]')).toHaveValue(/#i=/);
  await share.getByRole('button', { name: 'Готово' }).click();

  await page.getByRole('button', { name: 'Аккаунт', exact: true }).click();
  const account = page.getByRole('dialog', { name: 'Аккаунт' });
  const publication = account.locator('.published-share').filter({ hasText: 'Снимок к уроку' });
  // Публикация неотзываема: список её показывает, но убрать ссылку нельзя (D-026).
  await expect(publication).toBeVisible();
  await account.getByRole('button', { name: 'Закрыть' }).click();

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Поделиться' }).click();
  share = page.getByRole('dialog', { name: 'Поделиться сценой' });
  await expect(share.getByRole('button', { name: 'Онлайн' })).toBeDisabled();
  await expect(share.getByRole('button', { name: 'Данные в адресе' })).toHaveAttribute('aria-pressed', 'true');
  await expect(share).toContainText('Онлайн недоступен: нет сети');
  await share.getByRole('button', { name: 'Создать ссылку' }).click();
  await expect(share.locator('input[readonly]')).toHaveValue(/#s=/);
});

/**
 * Обратная сторона скрытия дубля: черновик прячется только тогда, когда именованная сцена
 * его действительно представляет. Правка поверх сохранённой работы обязана остаться
 * видимой — иначе несохранённая работа учителя молча исчезла бы из «На этом устройстве».
 */
test('правка поверх сохранённой остаётся отдельной строкой устройства', async ({ page }) => {
  await saveNamed(page, 'Работа устройства');
  await page.getByLabel('Название задачи').fill('Работа устройства — правка');
  await signIn(page, 'carol@example.test');

  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const tasks = page.getByRole('dialog', { name: 'Библиотека' });
  await tasks.getByRole('tab', { name: /На устройстве/ }).click();
  const deviceCards = tasks.locator('.device-library .scene-card').filter({ hasText: 'Работа устройства' });
  await expect(deviceCards).toHaveCount(2);
  await expect(deviceCards.filter({ hasText: 'Не сохранена в задачи' })).toHaveCount(1);
});

test('uid меняет namespace без чужой библиотеки или draft; device copy остаётся явной', async ({ page }) => {
  await saveNamed(page, 'Только устройство');
  await signIn(page, 'alice@example.test');

  await expect(page.getByLabel('Название задачи')).not.toHaveValue('Только устройство');
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  let tasks = page.getByRole('dialog', { name: 'Библиотека' });
  /**
   * Считаем по разделам, а не «сколько всего карточек с таким названием»: суммарный счёт
   * совпадал бы с состоянием «копию ещё не сделали» и проходил, только пока успевает
   * опросить страницу раньше перерисовки. Ждать нужно ровно того, что делает действие.
   *
   * Сохранённая работа стоит на устройстве **одной** строкой: черновик того же документа
   * скрыт, потому что именованная сцена его полностью представляет, — иначе у одной работы
   * было бы две неотличимые карточки и две кнопки переноса.
   */
  await tasks.getByRole('tab', { name: /На устройстве/ }).click();
  const deviceCards = tasks.locator('.device-library .scene-card').filter({ hasText: 'Только устройство' });
  const accountCopies = tasks.locator('.scenes-section:not(.device-library) > .scene-cards > .scene-card')
    .filter({ hasText: 'Только устройство' });
  await expect(deviceCards).toHaveCount(1);
  // Вход не переносит работу устройства сам: до явного действия в аккаунте её нет.
  await tasks.getByRole('tablist', { name: 'Моя работа' }).getByRole('tab', { name: /Сохранённые/ }).click();
  await expect(accountCopies).toHaveCount(0);
  await tasks.getByRole('tab', { name: /На устройстве/ }).click();
  await deviceCards.first().getByRole('button', { name: 'Добавить в аккаунт' }).click();
  await tasks.getByRole('tablist', { name: 'Моя работа' }).getByRole('tab', { name: /Сохранённые/ }).click();
  await expect(accountCopies).toHaveCount(1);
  await tasks.getByRole('tab', { name: /На устройстве/ }).click();
  // Перенос односторонний: исходник остаётся на устройстве.
  await expect(deviceCards).toHaveCount(1);
  await tasks.getByRole('button', { name: 'Закрыть' }).click();

  await page.getByLabel('Название задачи').fill('Черновик Алисы');
  await expect(page.locator('.save-status')).toContainText('Сохранено в облаке');
  await signOut(page);
  const bobFrames = await signIn(page, 'bob@example.test', true);
  expect(bobFrames, 'между Auth callback и гидрацией Bob не рисуется draft Alice')
    .not.toContain('Черновик Алисы');
  await expect(page.getByLabel('Название задачи')).not.toHaveValue('Черновик Алисы');
  await saveNamed(page, 'Задача Боба');

  await signOut(page);
  await signIn(page, 'alice@example.test');
  await expect(page.getByLabel('Название задачи')).toHaveValue('Черновик Алисы');
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  tasks = page.getByRole('dialog', { name: 'Библиотека' });
  const accountCards = tasks.locator('.scenes-section:not(.device-library) > .scene-cards > .scene-card');
  await expect(accountCards).toContainText('Только устройство');
  await expect(accountCards).not.toContainText('Задача Боба');
});
