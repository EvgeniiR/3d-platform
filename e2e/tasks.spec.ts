import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { accountRow, expectAuth, libraryButton, libraryDialog, waitForScene } from './helpers';
import { envelopeDocument } from '../src/app/document';
import { createInitialState, reducer, toDocumentState } from '../src/app/store';

const builtinTitle = 'Куб: угол между AC₁ и BD';
const tasks = (page: Page) => libraryDialog(page);
const preview = (page: Page) => tasks(page).getByRole('complementary', { name: 'Просмотр задачи' });

async function openTasks(page: Page, section: 'Мои задачи' | 'Задачник' | 'Мои публикации' = 'Задачник') {
  await libraryButton(page).click();
  await tasks(page).getByRole('tab', { name: section, exact: true }).click();
  return tasks(page);
}

async function signIn(page: Page, identity: string) {
  await page.evaluate((chosen) => {
    (window as typeof window & { __cloudE2eIdentity?: string }).__cloudE2eIdentity = chosen;
  }, identity);
  await (await accountRow(page)).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Через Google', exact: true }).click();
  await expectAuth(page, 'signed-in');
  await waitForScene(page);
}

async function signOut(page: Page) {
  await (await accountRow(page)).click();
  await page.getByRole('dialog', { name: 'Аккаунт', exact: true }).getByRole('button', { name: 'Выйти', exact: true }).click();
  await expectAuth(page, 'signed-out');
  await waitForScene(page);
}

async function delayNextDraftAcknowledgment(page: Page) {
  // Delay only the browser's acknowledgment of a committed draft transaction. The
  // write itself stays real IndexedDB; this models slow completion without a sleep.
  await page.evaluate(() => {
    const descriptor = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'oncomplete');
    if (!descriptor?.set) throw new Error('IndexedDB transaction handler is not configurable');
    let armed = true;
    Object.defineProperty(IDBTransaction.prototype, 'oncomplete', {
      ...descriptor,
      set(this: IDBTransaction, callback: ((this: IDBTransaction, event: Event) => unknown) | null) {
        descriptor.set!.call(this, function (this: IDBTransaction, event: Event) {
          if (armed && this.mode === 'readwrite' && this.objectStoreNames.contains('draft')) {
            armed = false;
            (window as typeof window & { __releaseDraft?: () => void }).__releaseDraft = () => {
              Object.defineProperty(IDBTransaction.prototype, 'oncomplete', descriptor);
              callback?.call(this, event);
            };
          } else callback?.call(this, event);
        });
      },
    });
  });
}

async function setProfile(page: Page, name: string) {
  await (await accountRow(page)).click();
  const account = page.getByRole('dialog', { name: 'Аккаунт', exact: true });
  await account.getByLabel('Имя или псевдоним').fill(name);
  await account.getByRole('button', { name: 'Сохранить публичное имя' }).click();
  await expect(account.getByText('Публичное имя сохранено.', { exact: true })).toBeVisible();
  await account.getByRole('button', { name: 'Закрыть', exact: true }).click();
}

async function publish(page: Page, title: string) {
  await page.getByLabel('Название задачи', { exact: true }).fill('Private working title');
  await openTasks(page, 'Мои публикации');
  await tasks(page).getByRole('button', { name: 'Опубликовать текущую задачу' }).click();
  const dialog = page.getByRole('dialog', { name: 'Опубликовать в задачнике', exact: true });
  await dialog.getByLabel('Название в задачнике').fill(title);
  await dialog.getByLabel('Условие или описание').fill('Постройте сечение куба плоскостью через три точки.');
  await dialog.getByRole('button', { name: 'Проверить и опубликовать' }).click();
  await dialog.getByRole('button', { name: 'Подтвердить публикацию' }).click();
  const url = await dialog.getByLabel('Адрес задачи', { exact: true }).inputValue();
  await dialog.getByRole('button', { name: 'К моим публикациям' }).click();
  await expect(tasks(page).getByRole('tab', { name: 'Мои публикации', exact: true })).toHaveAttribute('aria-selected', 'true');
  return url;
}

async function openBuiltinPreview(page: Page) {
  await openTasks(page);
  await tasks(page).getByRole('button', { name: 'Готовые задачи', exact: true }).click();
  await tasks(page).locator('.library-item').filter({ hasText: builtinTitle }).click();
  await expect(preview(page).getByRole('heading', { name: builtinTitle, exact: true })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('task previews and combined filters preserve the working board', async ({ page }) => {
  await page.getByLabel('Название задачи', { exact: true }).fill('Lesson already on the board');
  const dialog = await openTasks(page);
  await dialog.getByRole('button', { name: 'Готовые задачи', exact: true }).click();
  await dialog.locator('.library-item').filter({ hasText: builtinTitle }).click();
  await expect(preview(page).getByRole('button', { name: 'Открыть копию', exact: true })).toBeVisible();
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue('Lesson already on the board');
  await expect(page.getByRole('dialog', { name: 'Открыть другую задачу?' })).toHaveCount(0);
  await expect(preview(page).locator('.answer__value')).toHaveCount(0);
  const filter = dialog.getByLabel('Тип задачи', { exact: true });
  for (const value of ['section', 'angle-lines', 'distance-point-plane']) {
    await filter.selectOption(value);
    await dialog.getByLabel('Поиск по задачнику', { exact: true }).fill('Куб');
    const cards = dialog.locator('.library-item');
    expect(await cards.count()).toBeGreaterThan(0);
    await expect(cards.first()).toContainText('Куб');
  }
  await dialog.getByLabel('Поиск по задачнику', { exact: true }).fill('No matching lesson anywhere');
  await expect(dialog.getByText('Готовых задач по этому запросу нет.', { exact: false })).toBeVisible();
  await dialog.getByRole('button', { name: 'Сбросить отбор' }).click();
  expect(await dialog.locator('.library-item').count()).toBeGreaterThan(3);
  const ownTab = dialog.getByRole('tab', { name: 'Мои задачи', exact: true });
  await ownTab.focus();
  await ownTab.press('End');
  const presentations = dialog.getByRole('tab', { name: 'Презентации', exact: true });
  await expect(presentations).toBeFocused();
  await presentations.press('ArrowLeft');
  await expect(dialog.getByRole('tab', { name: 'Мои публикации', exact: true })).toBeFocused();
  await dialog.getByRole('button', { name: 'К чертежу', exact: true }).click();
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue('Lesson already on the board');
});

test('imported lessons beyond the first page remain searchable after reload', async ({ page }) => {
  test.setTimeout(90_000);
  const documents = Array.from({ length: 65 }, (_, index) => {
    const document = toDocumentState(
      reducer(createInitialState(), {
        type: 'set-scene-title',
        title: index === 0 ? 'Older lesson unique search' : `Imported lesson ${index}`,
      }),
    );
    return envelopeDocument(document);
  });
  const archive = { format: 'stereometry-archive', version: 1, createdAt: new Date().toISOString(), scenes: documents, draft: null };
  const dialog = await openTasks(page, 'Мои задачи');
  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: 'Открыть файл', exact: true }).click();
  await (await chooser).setFiles({ name: 'lessons.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(archive)) });
  const confirmation = page.getByRole('dialog', { name: 'Импорт архива задач' });
  await expect(confirmation).toContainText('В архиве задач: 65');
  await confirmation.getByRole('button', { name: 'Импортировать архив' }).click();
  await expect(confirmation).toBeHidden();
  await expect(page.locator('.toast')).toContainText('импортировано задач: 65');
  await openTasks(page, 'Мои задачи');
  for (const stage of ['initial', 'reload']) {
    if (stage === 'reload') {
      await tasks(page).getByRole('button', { name: 'К чертежу', exact: true }).click();
      await page.reload();
      await waitForScene(page);
      await openTasks(page, 'Мои задачи');
    }
    await tasks(page).getByLabel('Поиск по сохранённым задачам', { exact: true }).fill('Older lesson unique search');
    const result = tasks(page).locator('.scene-card');
    await expect(result).toHaveCount(1);
    await expect(result).toContainText('Older lesson unique search');
    await expect(result.getByRole('button', { name: 'Открыть', exact: true })).toBeEnabled();
  }
});

test('public profile, publication withdrawal and known-address opening form one lifecycle', async ({ page }) => {
  await signIn(page, 'catalog-author@example.test');
  await setProfile(page, 'Учитель геометрии');
  const url = await publish(page, 'Публичное сечение куба');
  const card = tasks(page).locator('.tasks-publication-card').filter({ hasText: 'Публичное сечение куба' });
  await expect(card).toContainText('Учитель геометрии');
  await card.getByRole('button', { name: 'Убрать из задачника', exact: true }).click();
  await tasks(page).getByRole('button', { name: 'Убрать из общего списка', exact: true }).click();
  await expect(card).toContainText('Снята с публикации');
  await tasks(page).getByRole('tab', { name: 'Задачник', exact: true }).click();
  await tasks(page).getByRole('button', { name: 'Задачи учителей', exact: true }).click();
  await expect(tasks(page).locator('.tasks-publication-card')).toHaveCount(0);
  await tasks(page).getByRole('button', { name: 'К чертежу', exact: true }).click();
  await setProfile(page, 'Новое публичное имя');
  await signOut(page);
  await page.goto(url);
  await waitForScene(page);
  const incoming = page.getByRole('dialog', { name: 'Задача из задачника', exact: true });
  await expect(incoming).toContainText('Новое публичное имя');
  await expect(incoming).toContainText('Снята с публикации');
  await expect(incoming).toContainText('Открытия: 0');
  await incoming.getByRole('button', { name: 'Открыть копию', exact: true }).click();
  const replace = page.getByRole('dialog', { name: 'Открыть другую задачу?' });
  if (await replace.isVisible()) await replace.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue('Публичное сечение куба');
  await page.goto(url);
  await expect(page.getByRole('dialog', { name: 'Задача из задачника', exact: true })).toContainText('Открытия: 1');
  await page
    .getByRole('dialog', { name: 'Задача из задачника', exact: true })
    .getByRole('button', { name: 'Закрыть', exact: true })
    .click();
  await signIn(page, 'catalog-author@example.test');
  await openTasks(page, 'Мои публикации');
  await tasks(page)
    .locator('.tasks-publication-card')
    .filter({ hasText: 'Публичное сечение куба' })
    .getByRole('button', { name: 'Вернуть в задачник', exact: true })
    .click();
  await expect(tasks(page).locator('.tasks-publication-card')).not.toContainText('Снята с публикации');
});

for (const source of ['builtin', 'publication'] as const) {
  test(`a signed-in teacher can vote and manage only their own comments on a ${source} task`, async ({ page }) => {
    await signIn(page, 'comment-author@example.test');
    await setProfile(page, 'Автор комментария');
    if (source === 'publication') {
      await publish(page, 'Обсуждаемая задача');
      await tasks(page).getByRole('button', { name: 'К чертежу', exact: true }).click();
    }
    const openDiscussion = async () => {
      if (source === 'builtin') await openBuiltinPreview(page);
      else {
        await openTasks(page);
        await tasks(page).getByRole('button', { name: 'Задачи учителей', exact: true }).click();
        await tasks(page).locator('.tasks-result').filter({ hasText: 'Обсуждаемая задача' }).click();
        await expect(preview(page).getByRole('heading', { name: 'Обсуждаемая задача', exact: true })).toBeVisible();
      }
      await preview(page).getByRole('button', { name: 'Оценки и обсуждение', exact: true }).click();
    };
    await openDiscussion();
    const discussion = preview(page).getByRole('region', { name: 'Оценки и обсуждение' });
    const like = discussion.getByRole('button', { name: /^Нравится ·/ });
    const dislike = discussion.getByRole('button', { name: /^Не нравится ·/ });
    await expect(like).toBeEnabled();
    await like.click();
    await expect(like).toHaveAttribute('aria-pressed', 'true');
    await expect(like).toHaveText('Нравится · 1');
    await dislike.click();
    await expect(like).toHaveText('Нравится · 0');
    await expect(dislike).toHaveText('Не нравится · 1');
    await dislike.click();
    await expect(dislike).toHaveText('Не нравится · 0');
    await discussion.getByLabel('Ваш комментарий').fill('<b>Можно решить координатным методом.</b>');
    await discussion.getByRole('button', { name: 'Отправить комментарий', exact: true }).click();
    await expect(discussion.locator('.task-comment__text')).toHaveText('<b>Можно решить координатным методом.</b>');
    await expect(discussion.locator('.task-comment__text b')).toHaveCount(0);
    await discussion.getByRole('button', { name: 'Удалить свой комментарий', exact: true }).click();
    await discussion.getByRole('button', { name: 'Удалить комментарий', exact: true }).click();
    await expect(discussion.getByRole('heading', { name: 'Комментарии · 0', exact: true })).toBeVisible();
    await discussion.getByLabel('Ваш комментарий').fill('Комментарий для другого учителя');
    await discussion.getByRole('button', { name: 'Отправить комментарий', exact: true }).click();
    await expect(discussion.locator('.task-comment__text')).toHaveText('Комментарий для другого учителя');
    await tasks(page).getByRole('button', { name: 'К чертежу', exact: true }).click();
    await page.reload();
    await waitForScene(page);
    await signIn(page, 'comment-reader@example.test');
    await openDiscussion();
    await expect(preview(page).locator('.task-comment__text')).toHaveText('Комментарий для другого учителя');
    await expect(preview(page).getByRole('button', { name: 'Удалить свой комментарий', exact: true })).toHaveCount(0);
  });
}

/**
 * A mark made without an account is a note on this device; the account adopts it only when
 * the teacher says so (D-077). The taskbook is where both halves of that meet.
 */
test('a task marked before signing in is offered to the account and then leads its list', async ({ page }) => {
  await signIn(page, 'author@example.test');
  await setProfile(page, 'Автор задач');
  await publish(page, 'Сечение куба для урока');
  await tasks(page).getByRole('button', { name: 'К чертежу', exact: true }).click();
  await signOut(page);

  const dialog = await openTasks(page);
  await dialog.getByRole('button', { name: 'Задачи учителей', exact: true }).click();
  const shared = dialog.locator('.tasks-publication-card').filter({ hasText: 'Сечение куба для урока' });
  await expect(shared).toBeVisible();
  await shared.getByRole('button', { name: /^Добавить в избранное: / }).click();
  await expect(shared.locator('.tasks-result')).toHaveClass(/is-favorite/);
  await dialog.getByRole('button', { name: 'Только избранные', exact: true }).click();
  await expect(dialog.getByText('Отмеченные задачи учителей хранятся в аккаунте.')).toBeVisible();
  await dialog.getByRole('button', { name: 'К чертежу', exact: true }).click();

  await signIn(page, 'teacher@example.test');
  await openTasks(page);
  const offer = tasks(page).locator('.tasks-transfer');
  await expect(offer).toContainText('До входа в аккаунт здесь отмечено задач: 1');
  await offer.getByRole('button', { name: 'Перенести в аккаунт', exact: true }).click();
  await expect(offer).toHaveCount(0);
  await tasks(page).getByRole('button', { name: 'Задачи учителей', exact: true }).click();
  await tasks(page).getByRole('button', { name: 'Только избранные', exact: true }).click();
  await expect(tasks(page).getByText('Избранных задач учителей: 1', { exact: true })).toBeVisible();
  await expect(tasks(page).locator('.tasks-publication-card')).toHaveCount(1);
  await expect(tasks(page).locator('.tasks-result')).toContainText('Сечение куба для урока');
});

test('a delayed accepted open finishes before a newer publication hash is previewed', async ({ page }) => {
  await signIn(page, 'navigation-author@example.test');
  await setProfile(page, 'Автор переходов');
  const first = await publish(page, 'Первая выбранная задача');
  await tasks(page).getByRole('button', { name: 'К чертежу', exact: true }).click();
  const second = await publish(page, 'Следующая задача из ссылки');
  await tasks(page).getByRole('button', { name: 'К чертежу', exact: true }).click();
  await signOut(page);
  await page.goto(first);
  await waitForScene(page);
  const incoming = page.getByRole('dialog', { name: 'Задача из задачника', exact: true });
  await expect(incoming.getByRole('heading', { name: 'Первая выбранная задача', exact: true })).toBeVisible();
  await delayNextDraftAcknowledgment(page);
  await incoming.getByRole('button', { name: 'Открыть копию', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Открываем задачу', exact: true })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => typeof (window as typeof window & { __releaseDraft?: unknown }).__releaseDraft))
    .toBe('function');
  await page.evaluate((url) => {
    location.hash = new URL(url).hash;
  }, second);
  await expect(page.getByRole('dialog', { name: 'Задача из задачника', exact: true })).toHaveCount(0);
  await page.evaluate(() => (window as typeof window & { __releaseDraft?: () => void }).__releaseDraft?.());
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue('Первая выбранная задача');
  await expect(page.getByRole('dialog', { name: 'Задача из задачника', exact: true })).toContainText('Следующая задача из ссылки');
  await expect(page.getByRole('dialog', { name: 'Открыть другую задачу?' })).toHaveCount(0);
  expect(new URL(page.url()).hash).toBe(new URL(second).hash);
});

test('sign-in from a public discussion returns to the same publication', async ({ page }) => {
  await signIn(page, 'signin-author@example.test');
  await setProfile(page, 'Автор для обсуждения');
  const url = await publish(page, 'Задача для входа из обсуждения');
  await tasks(page).getByRole('button', { name: 'К чертежу', exact: true }).click();
  await signOut(page);
  await page.goto(url);
  await waitForScene(page);
  const incoming = page.getByRole('dialog', { name: 'Задача из задачника', exact: true });
  await expect(incoming.getByRole('button', { name: 'Войти', exact: true })).toBeVisible();
  await incoming.getByRole('button', { name: 'Войти', exact: true }).click();
  await page.evaluate(() => {
    (window as typeof window & { __cloudE2eIdentity?: string }).__cloudE2eIdentity = 'signin-reader@example.test';
  });
  await page
    .getByRole('dialog', { name: 'Вход в аккаунт', exact: true })
    .getByRole('button', { name: 'Через Google', exact: true })
    .click();
  await expectAuth(page, 'signed-in');
  await expect(page.getByRole('dialog', { name: 'Задача из задачника', exact: true })).toContainText('Задача для входа из обсуждения');
  await expect(page.getByRole('dialog', { name: 'Задача из задачника', exact: true }).getByLabel('Ваш комментарий')).toBeVisible();
});

test('an accepted legacy share does not erase a newer catalog address', async ({ page }) => {
  await signIn(page, 'share-navigation@example.test');
  await setProfile(page, 'Автор ссылки');
  const next = await publish(page, 'Следующая публичная задача');
  await tasks(page).getByRole('button', { name: 'К чертежу', exact: true }).click();
  await page.getByLabel('Название задачи', { exact: true }).fill('Сцена по прежней ссылке');
  await page.getByRole('button', { name: 'Поделиться', exact: true }).click();
  const sharing = page.getByRole('dialog', { name: 'Поделиться задачей', exact: true });
  await sharing.getByRole('button', { name: 'Создать ссылку', exact: true }).click();
  await sharing.getByRole('button', { name: 'Опубликовать навсегда', exact: true }).click();
  const prior = await sharing.locator('input[readonly]').inputValue();
  await sharing.getByRole('button', { name: 'Готово', exact: true }).click();
  await signOut(page);
  await delayNextDraftAcknowledgment(page);
  await page.goto(prior);
  await expect(page.getByRole('dialog', { name: 'Открываем задачу', exact: true })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => typeof (window as typeof window & { __releaseDraft?: unknown }).__releaseDraft))
    .toBe('function');
  await page.evaluate((url) => {
    location.hash = new URL(url).hash;
  }, next);
  await page.evaluate(() => (window as typeof window & { __releaseDraft?: () => void }).__releaseDraft?.());
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveValue('Сцена по прежней ссылке');
  await expect(page.getByRole('dialog', { name: 'Задача из задачника', exact: true })).toContainText('Следующая публичная задача');
  expect(new URL(page.url()).hash).toBe(new URL(next).hash);
});

test.describe('Tasks on touch and narrow screens', () => {
  test.use({ hasTouch: true });
  test('keeps primary targets and task previews reachable across widths', async ({ page }) => {
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setEmulatedMedia', {
      features: [
        { name: 'pointer', value: 'coarse' },
        { name: 'any-pointer', value: 'coarse' },
        { name: 'hover', value: 'none' },
        { name: 'any-hover', value: 'none' },
      ],
    });
    for (const width of [1920, 1280, 768, 390]) {
      await page.setViewportSize({ width, height: 1080 });
      await libraryButton(page).tap();
      const dialog = tasks(page);
      await dialog.getByRole('tab', { name: 'Задачник', exact: true }).tap();
      await dialog.getByRole('button', { name: 'Готовые задачи', exact: true }).tap();
      await expect
        .poll(() => dialog.evaluate((element) => element.scrollWidth - element.clientWidth), { message: `Dialog overflow at ${width}px` })
        .toBeLessThanOrEqual(1);
      const shortTargets = await dialog.locator('button:visible, input:visible, select:visible').evaluateAll((elements) =>
        elements
          .map((element) => ({
            label: element.getAttribute('aria-label') || element.textContent?.trim(),
            height: element.getBoundingClientRect().height,
          }))
          .filter((item) => item.height < 48),
      );
      expect(shortTargets, `Primary control sizes at ${width}px`).toEqual([]);
      await dialog.locator('.library-item').filter({ hasText: builtinTitle }).tap();
      await expect(preview(page).getByRole('button', { name: 'Открыть копию', exact: true })).toBeInViewport({ ratio: 1 });
      const returnToResults = preview(page).getByRole('button', {
        name: width >= 1300 ? 'Закрыть просмотр' : 'Назад к результатам',
        exact: true,
      });
      await expect(returnToResults).toBeInViewport({ ratio: 1 });
      if (width >= 1300) await expect(dialog.locator('.tasks-browser__list')).toBeVisible();
      else await expect(dialog.locator('.tasks-browser__list')).toBeHidden();
      await expect.poll(() => dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
      await returnToResults.tap();
      await expect(dialog.getByRole('button', { name: 'Открыть файл', exact: true })).toBeVisible();
      await dialog.getByRole('button', { name: 'К чертежу', exact: true }).tap();
      await expect(page.locator('.capture-bar')).toHaveCount(0);
    }
  });
});
