import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { accountRow, expectAuth, libraryButton, libraryDialog, waitForScene } from './helpers';

async function openAccount(page: Page): Promise<ReturnType<Page['getByRole']>> {
  const trigger = await accountRow(page);
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

/**
 * Sign-in goes through the real Account UI button. The identity is chosen by the test: a real sign-in is
 * a redirect to an external provider, which is absent in the run, so `__cloudE2eIdentity`
 * plays the role of the account chosen in the consent window. It is not visible in the interface: the platform
 * stores nothing about the signed-in user except the provider (D-064) — so the account button is
 * labelled the same for everyone, and identities are told apart by checking the library's contents.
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
      button.addEventListener(
        'click',
        () => {
          // We start from a capture click before the fake Auth callback. The value of an old
          // signed-out/device session is permissible; the account draft of the previous uid is not.
          const sample = () => {
            if (state.__cloudTitleFramesStop) return;
            const input = document.querySelector<HTMLInputElement>('input[aria-label="Название задачи"]');
            if (input) state.__cloudTitleFrames?.push(input.value);
            requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        },
        { once: true, capture: true },
      );
    });
  }
  await submit.click();
  await expectAuth(page, 'signed-in');
  await waitForScene(page);
  if (!watchTitleFrames) return [];
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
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
  await (await accountRow(page)).click();
  await page.getByRole('dialog', { name: 'Аккаунт' }).getByRole('button', { name: 'Выйти' }).click();
  await expectAuth(page, 'signed-out');
  await waitForScene(page);
}

async function saveNamed(page: Page, title: string): Promise<void> {
  await page.getByLabel('Название задачи').fill(title);
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Сохранить задачу' });
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Задача сохранена');
}

async function confirmDocumentReplacement(page: Page): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'Открыть другую задачу?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Открыть задачу' }).click();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await expectAuth(page, 'signed-out');
});

test('signed-out and signed-in states go through the real Account UI', async ({ page }) => {
  const signedOut = await openAccount(page);
  await expect(signedOut).toContainText('Без входа библиотека принадлежит этому устройству');
  await signedOut.getByRole('button', { name: 'Закрыть' }).click();

  await signIn(page, 'teacher@example.test');
  await (await accountRow(page)).click();
  const account = page.getByRole('dialog', { name: 'Аккаунт' });
  await expect(account).toContainText('Всё отправлено');
  await account.getByRole('button', { name: 'Закрыть' }).click();
  await expect(page.locator('.save-status__detail')).toHaveText('в облаке');
});

test('the top durable status is not mixed with the global Account queue', async ({ page, context }) => {
  await signIn(page, 'status@example.test');
  await saveNamed(page, 'Первая синхронизированная');
  await expect(page.locator('.save-status__detail')).toHaveText('в облаке');

  await libraryButton(page).click();
  const sourceCard = page
    .getByRole('dialog', { name: 'Библиотека' })
    .locator('.scene-card')
    .filter({ hasText: 'Первая синхронизированная' });
  await sourceCard.getByRole('button', { name: 'Действия', exact: true }).click();
  await sourceCard.getByRole('button', { name: 'Сохранить копию' }).click();
  const copy = page.getByRole('dialog', { name: 'Сохранить копию' });
  await copy.getByLabel('Название задачи').fill('Текущая синхронизированная');
  await copy.getByRole('button', { name: 'Сохранить копию' }).click();
  await expect(page.locator('.save-status__detail')).toHaveText('в облаке');
  await (await accountRow(page)).click();
  const syncedAccount = page.getByRole('dialog', { name: 'Аккаунт' });
  await syncedAccount.getByRole('button', { name: 'Синхронизировать сейчас' }).click();
  await expect(syncedAccount.locator('.account__status')).toContainText('Всё отправлено');
  await syncedAccount.getByRole('button', { name: 'Закрыть' }).click();

  await context.setOffline(true);
  await libraryButton(page).click();
  const tasks = libraryDialog(page);
  await tasks.locator('.scene-card').filter({ hasText: 'Первая синхронизированная' }).getByRole('button', { name: 'Открыть' }).click();
  await confirmDocumentReplacement(page);
  await page.getByLabel('Название задачи').fill('Первая — офлайн-правка');
  await page.getByRole('button', { name: 'Сохранить копию', exact: true }).click();
  await expect(page.locator('.save-status__detail')).toHaveText('на устройстве · ждёт сеть');

  await libraryButton(page).click();
  await page
    .getByRole('dialog', { name: 'Библиотека' })
    .locator('.scene-card')
    .filter({ hasText: 'Текущая синхронизированная' })
    .getByRole('button', { name: 'Открыть' })
    .click();
  await confirmDocumentReplacement(page);
  await expect(page.locator('.save-status__detail')).toHaveText('в облаке');

  await (await accountRow(page)).click();
  const account = page.getByRole('dialog', { name: 'Аккаунт' });
  await expect(account.locator('.account__status')).toContainText('Нет сети — отправим позже');
  // A global error of another task does not change the top label of the open revision.
  await expect(page.locator('.save-status__detail')).toHaveText('в облаке');
});

test('IndexedDB keeps the shared sync ancestor when a named scene is updated locally', async ({ page }) => {
  const identity = 'indexeddb-integrity@example.test';
  const uid = `cloud-e2e:${identity}`;
  await signIn(page, identity);
  await saveNamed(page, 'Синхронизированная ревизия');
  await expect(page.locator('.save-status__detail')).toHaveText('в облаке');

  const initial = await page.evaluate((accountId) => {
    const inspect = (
      window as typeof window & {
        __inspectCloudE2eAccount?: (uid: string) => {
          scenes: Map<string, { documentId: string; revision: number; title: string }>;
        };
      }
    ).__inspectCloudE2eAccount;
    if (!inspect) throw new Error('Cloud E2E inspector is unavailable');
    return [...inspect(accountId).scenes.values()];
  }, uid);
  expect(initial).toHaveLength(1);

  await libraryButton(page).click();
  const tasks = libraryDialog(page);
  const originalCard = tasks.locator('.scene-card').filter({ hasText: 'Синхронизированная ревизия' });
  await originalCard.getByRole('button', { name: 'Действия', exact: true }).click();
  await originalCard.getByRole('button', { name: 'Переименовать…', exact: true }).click();
  const rename = page.getByRole('dialog', { name: 'Переименовать задачу' });
  await rename.getByLabel('Название задачи').fill('Локальная следующая ревизия');
  await rename.getByRole('button', { name: 'Переименовать', exact: true }).click();
  await expect(rename).toBeHidden();

  const readUpdated = () =>
    page.evaluate((accountId) => {
      const inspect = (
        window as typeof window & {
          __inspectCloudE2eAccount?: (uid: string) => {
            scenes: Map<string, { documentId: string; revision: number; title: string }>;
          };
        }
      ).__inspectCloudE2eAccount;
      if (!inspect) throw new Error('Cloud E2E inspector is unavailable');
      return [...inspect(accountId).scenes.values()];
    }, uid);
  // The current draft can already be synced while the named-scene write is still pending.
  // Wait for the named cloud record itself, preserving the identity and revision assertions.
  await expect.poll(readUpdated).toMatchObject([
    {
      documentId: initial[0].documentId,
      title: 'Локальная следующая ревизия',
    },
  ]);
  const updated = await readUpdated();
  expect(updated).toHaveLength(1);
  expect(updated[0].revision).toBeGreaterThan(initial[0].revision);

  const accountCards = page
    .getByRole('dialog', { name: 'Библиотека' })
    .locator('.scenes-section:not(.device-library) > .scene-cards > .scene-card');
  await expect(accountCards).toHaveCount(1);
  await expect(accountCards).toContainText('Локальная следующая ревизия');
});

test('online-share is chosen by default, and without a network an explicit embedded fallback is shown', async ({ page, context }) => {
  await signIn(page, 'share@example.test');
  await page.getByLabel('Название задачи').fill('Снимок к уроку');
  await expect(page.locator('.save-status__detail')).toHaveText('в облаке');

  await page.getByRole('button', { name: 'Поделиться' }).click();
  let share = page.getByRole('dialog', { name: 'Поделиться задачей' });
  await expect(share.getByRole('button', { name: 'Онлайн' })).toHaveAttribute('aria-pressed', 'true');
  await share.getByRole('button', { name: 'Создать ссылку' }).click();
  // Publication is irreversible, so it goes through a separate confirming step (D-026): the first
  // press only shows exactly how it is irreversible, and does not create links yet.
  await expect(share).toContainText('Ссылка останется рабочей навсегда');
  await expect(share.locator('input[readonly]')).toHaveCount(0);
  await share.getByRole('button', { name: 'Опубликовать навсегда' }).click();
  await expect(share.locator('input[readonly]')).toHaveValue(/#i=/);
  await share.getByRole('button', { name: 'Готово' }).click();

  await (await accountRow(page)).click();
  const account = page.getByRole('dialog', { name: 'Аккаунт' });
  const publication = account.locator('.published-share').filter({ hasText: 'Снимок к уроку' });
  // Publication is irrevocable: the list shows it, but the link cannot be removed (D-026).
  await expect(publication).toBeVisible();
  await account.getByRole('button', { name: 'Закрыть' }).click();

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Поделиться' }).click();
  share = page.getByRole('dialog', { name: 'Поделиться задачей' });
  await expect(share.getByRole('button', { name: 'Онлайн' })).toBeDisabled();
  await expect(share.getByRole('button', { name: 'Данные в адресе' })).toHaveAttribute('aria-pressed', 'true');
  await expect(share).toContainText('Короткая ссылка недоступна: нет сети');
  await share.getByRole('button', { name: 'Создать ссылку' }).click();
  await expect(share.locator('input[readonly]')).toHaveValue(/#s=/);
});

/**
 * The reverse side of hiding a duplicate: a draft is hidden only when a named scene
 * really represents it. An edit on top of saved work must stay
 * visible — otherwise the teacher's unsaved work would silently vanish from «На этом устройстве».
 */
test('an edit on top of a saved one stays a separate device row', async ({ page }) => {
  await saveNamed(page, 'Работа устройства');
  await page.clock.install();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.getByLabel('Название задачи').fill('Работа устройства — правка');
  // The provider preflight must save this edit while the autosave timer is held.
  const account = await openAccount(page);
  await account.getByRole('button', { name: 'Через Google', exact: true }).click();
  await expectAuth(page, 'signed-in');
  await page.clock.resume();
  await waitForScene(page);

  await libraryButton(page).click();
  const tasks = libraryDialog(page);
  await tasks.getByRole('tab', { name: /На устройстве/ }).click();
  const deviceCards = tasks.locator('.device-library .scene-card').filter({ hasText: 'Работа устройства' });
  await expect(deviceCards).toHaveCount(2);
  await expect(deviceCards.filter({ hasText: 'Не сохранена в задачи' })).toHaveCount(1);
});

test('leaving an account immediately after an edit preserves its draft and undo history in that account', async ({ page }) => {
  await signIn(page, 'pending-alice@example.test');
  const originalTitle = await page.getByLabel('Название задачи').inputValue();
  const editedTitle = 'Правка перед выходом';
  await page.clock.install();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.getByLabel('Название задачи').fill(editedTitle);
  // Hold the debounce through the real auth transition, independently of machine speed.
  const account = await openAccount(page);
  await account.getByRole('button', { name: 'Выйти', exact: true }).click();
  await expectAuth(page, 'signed-out');
  await page.clock.resume();
  await waitForScene(page);
  await expect(page.getByLabel('Название задачи')).not.toHaveValue(editedTitle);

  const otherAccountFrames = await signIn(page, 'pending-bob@example.test', true);
  expect(otherAccountFrames).not.toContain(editedTitle);
  await expect(page.getByLabel('Название задачи')).not.toHaveValue(editedTitle);
  await signOut(page);
  await signIn(page, 'pending-alice@example.test');
  await expect(page.getByLabel('Название задачи')).toHaveValue(editedTitle);
  await page.keyboard.press('Control+Z');
  await expect(page.getByLabel('Название задачи')).toHaveValue(originalTitle);
});

test('a uid change switches the namespace without a foreign library or draft; the device copy stays explicit', async ({ page }) => {
  await saveNamed(page, 'Только устройство');
  await signIn(page, 'alice@example.test');

  await expect(page.getByLabel('Название задачи')).not.toHaveValue('Только устройство');
  await libraryButton(page).click();
  let tasks = libraryDialog(page);
  /**
   * We count by section, not "how many cards in total with such a title": a total count
   * would coincide with the state "the copy has not been made yet" and pass only while it manages
   * to poll the page before the redraw. One must wait for exactly what the action does.
   *
   * Saved work stands on the device as **one** row: the draft of the same document
   * is hidden because the named scene fully represents it — otherwise one piece of work
   * would have two indistinguishable cards and two transfer buttons.
   */
  await tasks.getByRole('tab', { name: /На устройстве/ }).click();
  const deviceCards = tasks.locator('.device-library .scene-card').filter({ hasText: 'Только устройство' });
  const accountCopies = tasks
    .locator('.scenes-section:not(.device-library) > .scene-cards > .scene-card')
    .filter({ hasText: 'Только устройство' });
  await expect(deviceCards).toHaveCount(1);
  // Signing in does not transfer the device's work by itself: until an explicit action it is not in the account.
  await tasks
    .getByRole('tablist', { name: 'Моя работа' })
    .getByRole('tab', { name: /Сохранённые/ })
    .click();
  await expect(accountCopies).toHaveCount(0);
  await tasks.getByRole('tab', { name: /На устройстве/ }).click();
  await deviceCards.first().getByRole('button', { name: 'Добавить в аккаунт' }).click();
  await tasks
    .getByRole('tablist', { name: 'Моя работа' })
    .getByRole('tab', { name: /Сохранённые/ })
    .click();
  await expect(accountCopies).toHaveCount(1);
  await tasks.getByRole('tab', { name: /На устройстве/ }).click();
  // The transfer is one-way: the original stays on the device.
  await expect(deviceCards).toHaveCount(1);
  await tasks.getByRole('button', { name: 'К чертежу' }).click();

  await page.getByLabel('Название задачи').fill('Черновик Алисы');
  await expect(page.locator('.save-status__detail')).toHaveText('в облаке');
  await signOut(page);
  const bobFrames = await signIn(page, 'bob@example.test', true);
  expect(bobFrames, 'between the Auth callback and hydration Bob does not render the draft of Alice').not.toContain('Черновик Алисы');
  await expect(page.getByLabel('Название задачи')).not.toHaveValue('Черновик Алисы');
  await saveNamed(page, 'Задача Боба');

  await signOut(page);
  await signIn(page, 'alice@example.test');
  await expect(page.getByLabel('Название задачи')).toHaveValue('Черновик Алисы');
  await libraryButton(page).click();
  tasks = libraryDialog(page);
  const accountCards = tasks.locator('.scenes-section:not(.device-library) > .scene-cards > .scene-card');
  await expect(accountCards).toContainText('Только устройство');
  await expect(accountCards).not.toContainText('Задача Боба');
});

test('a draft changed on another device is offered explicitly and opens through the replace confirmation', async ({ page }) => {
  const identity = 'draft-offer@example.test';
  await signIn(page, identity);
  await page.getByLabel('Название задачи').fill('Работа дома');
  await expect(page.locator('.save-status__detail')).toHaveText('в облаке');

  // The school computer saves its own version of the account draft; this board is not told.
  await page.evaluate((uid) => {
    (
      window as typeof window & {
        __writeCloudE2eDraftFromAnotherDevice?: (uid: string, title: string) => void;
      }
    ).__writeCloudE2eDraftFromAnotherDevice?.(uid, 'Работа в школе');
  }, `cloud-e2e:${identity}`);
  const account = await openAccount(page);
  await account.getByRole('button', { name: 'Синхронизировать сейчас' }).click();
  await account.getByRole('button', { name: 'Закрыть' }).click();

  const notice = page.locator('.storage-warning').filter({ hasText: 'Черновик изменён на другом устройстве' });
  await expect(notice).toBeVisible();
  await expect(notice).toHaveAttribute('role', 'status');
  // The open work stays where it was.
  await expect(page.getByLabel('Название задачи')).toHaveValue('Работа дома');
  // «Скрыть» only hides the notice; the version stays in Recovery.
  await notice.getByRole('button', { name: 'Скрыть' }).click();
  await expect(notice).toHaveCount(0);
  await libraryButton(page).click();
  const library = libraryDialog(page);
  await library.getByRole('tab', { name: 'Мои задачи', exact: true }).click();
  await library.getByRole('tab', { name: /Недавние замены/ }).click();
  await expect(library.locator('.scene-card').filter({ hasText: 'Работа в школе' })).toHaveCount(1);
  await library.getByRole('button', { name: 'К чертежу' }).click();

  // A newer cloud draft is announced again; the notice then points to the newest version.
  await page.evaluate((uid) => {
    (
      window as typeof window & {
        __writeCloudE2eDraftFromAnotherDevice?: (uid: string, title: string) => void;
      }
    ).__writeCloudE2eDraftFromAnotherDevice?.(uid, 'Работа в школе, вторая версия');
  }, `cloud-e2e:${identity}`);
  const again = await openAccount(page);
  await again.getByRole('button', { name: 'Синхронизировать сейчас' }).click();
  await again.getByRole('button', { name: 'Закрыть' }).click();
  await expect(notice).toBeVisible();

  // Opening it goes through the ordinary confirmation: the current work is not dropped silently.
  await notice.getByRole('button', { name: 'Открыть другую версию' }).click();
  await confirmDocumentReplacement(page);
  await expect(page.getByLabel('Название задачи')).toHaveValue('Работа в школе, вторая версия');
  await expect(notice).toHaveCount(0);

  await libraryButton(page).click();
  const recovery = libraryDialog(page);
  await recovery.getByRole('tab', { name: 'Мои задачи', exact: true }).click();
  await recovery.getByRole('tab', { name: /Недавние замены/ }).click();
  await expect(recovery.locator('.scene-card').filter({ hasText: 'Работа дома' })).toHaveCount(1);
});

/**
 * The password forms of the sign-in window.
 *
 * The cloud-e2e build has no server behind `/api/auth/*`, and its auth seam is driven by the
 * provider buttons only, so these tests answer the form requests themselves and check what the
 * window asks for, shows and sends. The server side of the same flows is in
 * `server/routes/auth.test.ts`.
 */
const SIGNED_IN_USER = { uid: 'u1', email: 'anna@example.test', emailVerified: true, hasPassword: true, providers: [] };

/** Answers `/api/auth/<path>` and records the JSON bodies it received. */
async function answerAuth(page: Page, answers: Record<string, { status: number; body?: unknown }>): Promise<Record<string, unknown[]>> {
  const received: Record<string, unknown[]> = {};
  await page.route('**/api/auth/*', async (route) => {
    const path = new URL(route.request().url()).pathname.split('/').pop() ?? '';
    const answer = answers[path];
    if (!answer) return route.fallback();
    (received[path] ??= []).push(route.request().postDataJSON() ?? null);
    return route.fulfill({
      status: answer.status,
      contentType: 'application/json',
      body: answer.body === undefined ? '' : JSON.stringify(answer.body),
    });
  });
  return received;
}

test('the sign-in window offers Sign in and Register as tabs, and an error does not follow the switch', async ({ page }) => {
  await answerAuth(page, { login: { status: 401, body: { error: { code: 'bad-credentials', message: 'Неверный адрес или пароль.' } } } });
  const dialog = await openAccount(page);

  const signInTab = dialog.getByRole('tab', { name: 'Вход' });
  const registerTab = dialog.getByRole('tab', { name: 'Регистрация' });
  await expect(signInTab).toHaveAttribute('aria-selected', 'true');
  await expect(registerTab).toHaveAttribute('aria-selected', 'false');
  for (const tab of [signInTab, registerTab]) {
    expect((await tab.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(40);
  }
  // The providers stay under both tabs.
  await expect(dialog.getByRole('button', { name: 'Через Google' })).toBeVisible();

  await dialog.getByLabel('Почта').fill('anna@example.test');
  await dialog.getByLabel('Пароль').fill('wrong');
  await dialog.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(dialog.getByText('Неверный адрес или пароль.')).toBeVisible();

  await registerTab.click();
  await expect(registerTab).toHaveAttribute('aria-selected', 'true');
  await expect(dialog.getByText('Неверный адрес или пароль.')).toHaveCount(0);
  await expect(dialog.getByLabel('Пароль')).toHaveAttribute('autocomplete', 'new-password');
  await expect(dialog.getByText('Не короче 6 символов')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Через Google' })).toBeVisible();
  // The address typed on one tab is still there on the other.
  await expect(dialog.getByLabel('Почта')).toHaveValue('anna@example.test');
});

test('registration checks the length, sends the form and shows the same letter-sent screen', async ({ page }) => {
  const received = await answerAuth(page, { register: { status: 204 } });
  const dialog = await openAccount(page);
  await dialog.getByRole('tab', { name: 'Регистрация' }).click();

  await dialog.getByLabel('Почта').fill('anna@example.test');
  await dialog.getByLabel('Пароль').fill('12345');
  await dialog.getByRole('button', { name: 'Зарегистрироваться' }).click();
  await expect(dialog.getByText('Пароль должен быть не короче 6 символов.')).toBeVisible();
  expect(received.register ?? []).toHaveLength(0);

  await dialog.getByLabel('Пароль').fill('123456');
  await dialog.getByRole('button', { name: 'Зарегистрироваться' }).click();
  await expect(dialog).toContainText('Письмо ушло на anna@example.test');
  await expect(dialog).toContainText('подтвердить адрес');
  expect(received.register).toEqual([{ email: 'anna@example.test', password: '123456' }]);

  await dialog.getByRole('button', { name: 'Назад ко входу' }).click();
  await expect(dialog.getByRole('tab', { name: 'Вход' })).toHaveAttribute('aria-selected', 'true');
});

test('forgotten password has its own view that keeps the address and asks for no password', async ({ page }) => {
  const received = await answerAuth(page, { 'send-link': { status: 204 } });
  const dialog = await openAccount(page);

  await dialog.getByLabel('Почта').fill('anna@example.test');
  const forgot = dialog.getByRole('button', { name: 'Забыли пароль?' });
  expect((await forgot.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(40);
  await forgot.click();
  await expect(dialog.getByLabel('Почта')).toHaveValue('anna@example.test');
  await expect(dialog.getByLabel('Пароль')).toHaveCount(0);

  await dialog.getByRole('button', { name: 'Прислать ссылку для нового пароля' }).click();
  await expect(dialog).toContainText('Письмо ушло на anna@example.test');
  await expect(dialog).toContainText('задайте новый пароль');
  expect(received['send-link']).toEqual([{ email: 'anna@example.test' }]);

  await dialog.getByRole('button', { name: 'Назад ко входу' }).click();
  await expect(dialog.getByRole('tab', { name: 'Вход' })).toHaveAttribute('aria-selected', 'true');
});

test('the registration link opened in the registering browser confirms the address and leaves the address bar', async ({ page }) => {
  const received = await answerAuth(page, {
    confirm: { status: 204 },
    me: { status: 200, body: SIGNED_IN_USER },
  });
  await page.goto('/?lang=ru#confirm=tok-123');
  await waitForScene(page);

  const dialog = page.getByRole('dialog', { name: 'Подтверждение адреса' });
  await expect(dialog).toContainText('Адрес подтверждён, вы вошли.');
  // Exactly one confirmation, even though development builds run effects twice.
  expect(received.confirm).toEqual([{ token: 'tok-123' }]);
  await dialog.getByRole('button', { name: 'Продолжить' }).click();
  await expect(dialog).toHaveCount(0);
  expect(new URL(page.url()).hash).toBe('');
});

test('the registration link opened in another browser asks for a password instead', async ({ page }) => {
  const received = await answerAuth(page, {
    confirm: { status: 409, body: { error: { code: 'confirm-elsewhere', message: 'Другой браузер.' } } },
    reset: { status: 204 },
    me: { status: 200, body: SIGNED_IN_USER },
  });
  await page.goto('/?lang=ru#confirm=tok-456');
  await waitForScene(page);

  const dialog = page.getByRole('dialog', { name: 'Задайте пароль' });
  await expect(dialog).toContainText('Чтобы завершить регистрацию, задайте пароль.');
  await expect(dialog.getByText('Не короче 6 символов')).toBeVisible();
  await dialog.getByLabel('Пароль').fill('12345');
  await dialog.getByRole('button', { name: 'Сохранить и войти' }).click();
  await expect(dialog.getByText('Пароль должен быть не короче 6 символов.')).toBeVisible();
  expect(received.reset ?? []).toHaveLength(0);

  await dialog.getByLabel('Пароль').fill('123456');
  await dialog.getByRole('button', { name: 'Сохранить и войти' }).click();
  await expect(dialog).toContainText('Пароль сохранён, и вы уже вошли.');
  expect(received.reset).toEqual([{ token: 'tok-456', password: '123456' }]);
});

test('an invalid registration link says so and points to the way forward', async ({ page }) => {
  await answerAuth(page, {
    confirm: {
      status: 400,
      body: { error: { code: 'reset-token', message: 'Ссылка недействительна или устарела. Запросите её заново.' } },
    },
  });
  await page.goto('/?lang=ru#confirm=stale');
  await waitForScene(page);

  const dialog = page.getByRole('dialog', { name: 'Подтверждение адреса' });
  await expect(dialog).toContainText('Ссылка недействительна или устарела.');
  await expect(dialog).toContainText('Забыли пароль?');
  await dialog.getByRole('button', { name: 'Закрыть' }).last().click();
  await expect(dialog).toHaveCount(0);
});
