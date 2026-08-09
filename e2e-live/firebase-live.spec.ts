import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { waitForScene } from '../e2e/helpers';
import {
  LIVE_FIREBASE_APP_ID,
  LIVE_FIREBASE_PROJECT_ID,
  loadLiveFirebaseEnvironment,
} from '../scripts/live-firebase-env';

const live = loadLiveFirebaseEnvironment();
const EXPECTED_APP_CHECK_PATH = `/projects/${LIVE_FIREBASE_PROJECT_ID}/apps/${LIVE_FIREBASE_APP_ID}:exchangeRecaptchaEnterpriseToken`;

interface FirebaseObservation {
  authSdkRequest: boolean;
  firestoreRequest: boolean;
  recaptchaEnterpriseRequest: boolean;
  appCheckProjectMatched: boolean;
  appCheckExchangeSucceeded: boolean;
}

interface LivePage {
  page: Page;
  observation: FirebaseObservation;
}

type LiveAccount = LiveFirebaseAccount;
interface LiveFirebaseAccount {
  email: string;
  password: string;
}

function observeFirebase(page: Page): FirebaseObservation {
  const observation: FirebaseObservation = {
    authSdkRequest: false,
    firestoreRequest: false,
    recaptchaEnterpriseRequest: false,
    appCheckProjectMatched: false,
    appCheckExchangeSucceeded: false,
  };
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.hostname === 'identitytoolkit.googleapis.com') observation.authSdkRequest = true;
    if (url.hostname === 'firestore.googleapis.com') observation.firestoreRequest = true;
    if (url.hostname === 'www.google.com' && url.pathname === '/recaptcha/enterprise.js') {
      observation.recaptchaEnterpriseRequest = true;
    }
    if (url.hostname === 'content-firebaseappcheck.googleapis.com'
      && decodeURIComponent(url.pathname).includes(EXPECTED_APP_CHECK_PATH)) {
      observation.appCheckProjectMatched = true;
    }
  });
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.hostname === 'content-firebaseappcheck.googleapis.com'
      && decodeURIComponent(url.pathname).includes(EXPECTED_APP_CHECK_PATH)
      && response.ok()) {
      observation.appCheckExchangeSucceeded = true;
    }
  });
  return observation;
}

async function openLivePage(context: BrowserContext, url = '/'): Promise<LivePage> {
  const page = await context.newPage();
  const observation = observeFirebase(page);
  const response = await page.goto(url, { waitUntil: 'domcontentloaded' });
  expect(response, 'Firebase Hosting did not return a document response').not.toBeNull();
  expect(response?.ok(), 'Firebase Hosting returned a non-success status').toBe(true);
  expect(new URL(page.url()).origin).toBe(live.baseURL);
  await waitForScene(page);
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeVisible();
  const debugToken = await page.evaluate(() => (
    globalThis as typeof globalThis & { FIREBASE_APPCHECK_DEBUG_TOKEN?: unknown }
  ).FIREBASE_APPCHECK_DEBUG_TOKEN);
  expect(debugToken, 'Production smoke must not use an App Check debug token').toBeUndefined();
  return { page, observation };
}

async function signIn(page: Page, account: LiveAccount): Promise<void> {
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Вход в аккаунт' });
  await dialog.getByLabel('Почта').fill(account.email);
  await dialog.getByLabel('Пароль').fill(account.password);
  await dialog.getByRole('button', { name: 'Войти', exact: true }).click();
  const accountButton = page.getByTitle('Аккаунт и синхронизация');
  await expect(accountButton, 'Firebase Auth did not establish a signed-in session').toBeVisible();
  await accountButton.click();
  const accountDialog = page.getByRole('dialog', { name: 'Аккаунт' });
  await expect(
    accountDialog.getByRole('button', { name: 'Синхронизировать сейчас' }),
    'Live account must exist and have a verified email',
  ).toBeVisible();
  await accountDialog.getByRole('button', { name: 'Закрыть' }).click();
  await waitForScene(page);
}

async function syncNow(page: Page): Promise<void> {
  await page.getByTitle('Аккаунт и синхронизация').click();
  const dialog = page.getByRole('dialog', { name: 'Аккаунт' });
  await dialog.getByRole('button', { name: 'Синхронизировать сейчас' }).click();
  await expect(dialog.locator('.account__status')).toContainText('Все очереди отправлены');
  await dialog.getByRole('button', { name: 'Закрыть' }).click();
}

async function editDraftAndWaitForCloud(page: Page, title: string): Promise<void> {
  await page.getByLabel('Название задачи').fill(title);
  await expect(page.locator('.save-status')).toContainText('Сохраняем на устройстве');
  await expect(page.locator('.save-status')).toContainText('Сохранено в облаке');
}

async function saveNamed(page: Page, title: string): Promise<void> {
  await expect(page.getByLabel('Название задачи')).toHaveValue(title);
  await page.getByRole('button', { name: 'Добавить в мои задачи', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Добавить в мои задачи' });
  await dialog.getByLabel('Название сцены').fill(title);
  await dialog.getByRole('button', { name: 'Добавить в мои задачи', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Сцена сохранена');
  await syncNow(page);
  await expect(page.locator('.save-status')).toContainText('Сохранено в облаке');
}

async function openTasks(page: Page) {
  await page.getByRole('button', { name: 'Задачи', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Задачи' });
  await expect(dialog).toBeVisible();
  return dialog;
}

function namedCards(dialog: ReturnType<Page['getByRole']>) {
  return dialog.locator('.scenes-section > .scene-cards > .scene-card');
}

async function expectNamedScene(page: Page, title: string): Promise<void> {
  const dialog = await openTasks(page);
  await dialog.getByLabel('Поиск сцен и задач').fill(title);
  await expect(namedCards(dialog).filter({ hasText: title })).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Закрыть' }).click();
}

async function expectNoNamedScene(page: Page, title: string): Promise<void> {
  const dialog = await openTasks(page);
  await dialog.getByLabel('Поиск сцен и задач').fill(title);
  await expect(namedCards(dialog).filter({ hasText: title })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Закрыть' }).click();
}

async function openNamedScene(page: Page, title: string): Promise<void> {
  const dialog = await openTasks(page);
  const card = namedCards(dialog).filter({ hasText: title });
  await expect(card).toHaveCount(1);
  await card.getByRole('button', { name: 'Открыть', exact: true }).click();
  const replacement = page.getByRole('dialog', { name: 'Открыть другую сцену?' });
  if (await replacement.isVisible()) {
    await replacement.getByRole('button', { name: 'Открыть сцену' }).click();
  }
  await expect(page.getByLabel('Название задачи')).toHaveValue(title);
}

async function expectRecovery(page: Page, title: string): Promise<void> {
  const dialog = await openTasks(page);
  const toggle = dialog.getByRole('button', { name: /Недавние замены/ });
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(dialog.locator('.recovery-list .scene-card').filter({ hasText: title })).toBeVisible();
  await dialog.getByRole('button', { name: 'Закрыть' }).click();
}

async function assertRealAppCheck(observation: FirebaseObservation): Promise<void> {
  await expect.poll(() => observation.recaptchaEnterpriseRequest, {
    message: 'Hosted bundle did not initialize reCAPTCHA Enterprise App Check',
  }).toBe(true);
  await expect.poll(() => observation.appCheckProjectMatched, {
    message: `App Check exchange did not target ${LIVE_FIREBASE_PROJECT_ID}/${LIVE_FIREBASE_APP_ID}`,
  }).toBe(true);
  await expect.poll(() => observation.appCheckExchangeSucceeded, {
    message: 'App Check token exchange did not succeed in observe mode',
  }).toBe(true);
}

/**
 * Read-only external gate before Auth or any cloud write. A random, overwhelmingly
 * likely absent public share forces the deployed bundle to perform a real Firestore
 * get and App Check exchange. Only an exchange for the expected project/app grants
 * the rest of the mutation-capable scenario permission to start.
 */
async function verifyReadOnlyProductionTarget(browser: Browser): Promise<void> {
  const context = await browser.newContext();
  try {
    const probeShareId = randomBytes(12).toString('base64url');
    expect(probeShareId).toMatch(/^[A-Za-z0-9_-]{16}$/);
    const probe = await openLivePage(context, `/#i=${probeShareId}`);
    const status = probe.page.getByRole('dialog', { name: 'Открытие задачи из ссылки' });
    await expect(status).toContainText('Ссылка отозвана или такой задачи больше не существует');
    expect(probe.observation.firestoreRequest, 'Read-only target probe did not reach Firestore').toBe(true);
    await assertRealAppCheck(probe.observation);
  } finally {
    await context.close();
  }
}

async function revokeSharesWithPrefix(page: Page, prefix: string): Promise<void> {
  await page.getByTitle('Аккаунт и синхронизация').click();
  const dialog = page.getByRole('dialog', { name: 'Аккаунт' });
  await expect(dialog.getByText('Загружаем публикации…')).toHaveCount(0);
  await expect(dialog.locator('.published-shares__error')).toHaveCount(0);
  for (;;) {
    const publication = dialog.locator('.published-share').filter({ hasText: prefix }).first();
    if (await publication.count() === 0) break;
    await publication.getByRole('button', { name: 'Отключить ссылку' }).click();
    await publication.getByRole('button', { name: 'Подтвердить отключение' }).click();
    await expect(publication).toHaveCount(0);
  }
  await dialog.getByRole('button', { name: 'Закрыть' }).click();
}

async function deleteScenesWithPrefix(page: Page, prefix: string): Promise<void> {
  const dialog = await openTasks(page);
  await dialog.getByLabel('Поиск сцен и задач').fill(prefix);
  for (;;) {
    const card = namedCards(dialog).filter({ hasText: prefix }).first();
    if (await card.count() === 0) break;
    await card.getByRole('button', { name: 'Удалить' }).click();
    const confirmation = page.getByRole('dialog', { name: 'Удалить сцену?' });
    await confirmation.getByRole('button', { name: 'Удалить сцену' }).click();
    await expect(card).toHaveCount(0);
  }
  await dialog.getByRole('button', { name: 'Закрыть' }).click();
  await syncNow(page);
}

async function cleanupAccount(browser: Browser, account: LiveAccount, prefix: string): Promise<void> {
  const context = await browser.newContext();
  try {
    const { page } = await openLivePage(context);
    await signIn(page, account);
    await revokeSharesWithPrefix(page, prefix);
    await deleteScenesWithPrefix(page, prefix);
  } finally {
    await context.close();
  }
}

test('production Firebase: two accounts, two devices, offline conflict and revocable public share', async ({ browser }, testInfo) => {
  const runPrefix = `LIVE-SMOKE-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const titleA = `${runPrefix} account-a`;
  const titleB = `${runPrefix} account-b-private`;
  const titleOffline = `${runPrefix} offline-scene`;
  const conflictBase = `${runPrefix} conflict-base`;
  const conflictLocal = `${runPrefix} conflict-local-a`;
  const conflictRemote = `${runPrefix} conflict-remote-b`;
  const shareTitle = `${runPrefix} public-share`;
  const contexts: BrowserContext[] = [];
  let accountAMutated = false;
  let accountBMutated = false;
  testInfo.annotations.push({ type: 'live-run-prefix', description: runPrefix });

  try {
    // This must remain before sign-in, accountAMutated and every cloud write.
    await verifyReadOnlyProductionTarget(browser);

    const contextA1 = await browser.newContext();
    contexts.push(contextA1);
    const a1 = await openLivePage(contextA1);
    await signIn(a1.page, live.accountA);
    accountAMutated = true;
    await editDraftAndWaitForCloud(a1.page, titleA);
    await saveNamed(a1.page, titleA);

    const contextA2 = await browser.newContext();
    contexts.push(contextA2);
    const a2 = await openLivePage(contextA2);
    await signIn(a2.page, live.accountA);
    await expect(a2.page.getByLabel('Название задачи')).toHaveValue(titleA);
    await expectNamedScene(a2.page, titleA);

    const contextB = await browser.newContext();
    contexts.push(contextB);
    const b = await openLivePage(contextB);
    await signIn(b.page, live.accountB);
    await expectNoNamedScene(b.page, titleA);
    accountBMutated = true;
    await editDraftAndWaitForCloud(b.page, titleB);
    await saveNamed(b.page, titleB);
    // Repeat after a known-successful B sync: a transient failed initial pull
    // must not make the first empty-library assertion pass accidentally.
    await expectNoNamedScene(b.page, titleA);
    await syncNow(a2.page);
    await expectNoNamedScene(a2.page, titleB);

    await contextA1.setOffline(true);
    await a1.page.getByLabel('Название задачи').fill(titleOffline);
    await expect(a1.page.locator('.save-status')).toContainText('Сохраняем на устройстве');
    await a1.page.getByRole('button', { name: 'Сохранить изменения', exact: true }).click();
    await expect(a1.page.locator('.toast')).toContainText('Сцена сохранена');
    await expect(a1.page.locator('.save-status')).toContainText('Сохранено на устройстве — ждёт сеть');
    await contextA1.setOffline(false);
    await syncNow(a1.page);
    await syncNow(a2.page);
    await expectNamedScene(a2.page, titleOffline);
    await openNamedScene(a2.page, titleOffline);

    await editDraftAndWaitForCloud(a1.page, conflictBase);
    await contextA2.close();
    contexts.splice(contexts.indexOf(contextA2), 1);

    const contextA2Conflict = await browser.newContext();
    contexts.push(contextA2Conflict);
    const a2Conflict = await openLivePage(contextA2Conflict);
    await signIn(a2Conflict.page, live.accountA);
    await expect(a2Conflict.page.getByLabel('Название задачи')).toHaveValue(conflictBase);

    await contextA1.setOffline(true);
    await a1.page.getByLabel('Название задачи').fill(conflictLocal);
    await expect(a1.page.locator('.save-status')).toContainText('Сохранено на устройстве — ждёт сеть');
    await editDraftAndWaitForCloud(a2Conflict.page, conflictRemote);
    await contextA1.setOffline(false);
    await syncNow(a1.page);
    await expect(a1.page.getByLabel('Название задачи')).toHaveValue(conflictLocal);
    await expectRecovery(a1.page, conflictRemote);

    await editDraftAndWaitForCloud(a1.page, shareTitle);
    await a1.page.getByRole('button', { name: 'Поделиться' }).click();
    const shareDialog = a1.page.getByRole('dialog', { name: 'Поделиться сценой' });
    await expect(shareDialog.getByRole('button', { name: 'Онлайн' })).toHaveAttribute('aria-pressed', 'true');
    await shareDialog.getByRole('button', { name: 'Создать ссылку' }).click();
    const shareUrl = await shareDialog.locator('input[readonly]').inputValue();
    const parsedShare = new URL(shareUrl);
    expect(parsedShare.origin).toBe(live.baseURL);
    expect(parsedShare.hash).toMatch(/^#i=[A-Za-z0-9_-]+$/);
    await shareDialog.getByRole('button', { name: 'Готово' }).click();

    await a1.page.getByTitle('Аккаунт и синхронизация').click();
    const ownerAccount = a1.page.getByRole('dialog', { name: 'Аккаунт' });
    const publication = ownerAccount.locator('.published-share').filter({ hasText: shareTitle });
    await expect(publication).toBeVisible();
    await ownerAccount.getByRole('button', { name: 'Закрыть' }).click();

    const publicContext = await browser.newContext();
    contexts.push(publicContext);
    const publicCopy = await openLivePage(publicContext, shareUrl);
    await expect(publicCopy.page.getByLabel('Название задачи')).toHaveValue(shareTitle);
    await expect(publicCopy.page).not.toHaveURL(/#i=/);

    await a1.page.getByTitle('Аккаунт и синхронизация').click();
    const revokeAccount = a1.page.getByRole('dialog', { name: 'Аккаунт' });
    const revokePublication = revokeAccount.locator('.published-share').filter({ hasText: shareTitle });
    await revokePublication.getByRole('button', { name: 'Отключить ссылку' }).click();
    await revokePublication.getByRole('button', { name: 'Подтвердить отключение' }).click();
    await expect(revokePublication).toHaveCount(0);

    const revokedContext = await browser.newContext();
    contexts.push(revokedContext);
    const revoked = await openLivePage(revokedContext, shareUrl);
    const status = revoked.page.getByRole('dialog', { name: 'Открытие задачи из ссылки' });
    await expect(status).toContainText('Ссылка отозвана или такой задачи больше не существует');

    expect(a1.observation.authSdkRequest, 'Real Firebase Auth SDK request was not observed').toBe(true);
    expect(a1.observation.firestoreRequest, 'Real Firestore SDK request was not observed').toBe(true);
    await assertRealAppCheck(a1.observation);
    expect(publicCopy.observation.firestoreRequest, 'Anonymous public share get did not reach Firestore').toBe(true);
    await assertRealAppCheck(publicCopy.observation);
  } finally {
    await Promise.allSettled(contexts.map((context) => context.close()));
    // Named scenes and published shares are run-scoped and removed even after a
    // failed assertion. Draft/recovery stay inside the two dedicated smoke users.
    if (accountAMutated) await cleanupAccount(browser, live.accountA, runPrefix);
    if (accountBMutated) await cleanupAccount(browser, live.accountB, runPrefix);
  }
});
