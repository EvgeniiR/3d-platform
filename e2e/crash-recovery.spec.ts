import { type Download, type Locator, type Page } from '@playwright/test';
import { parseDocument } from '../src/app/persist';
import { expect, test } from './fixtures';
import { libraryDialog, readDraft, waitForSavedDraft, waitForScene, waitForStoredWork } from './helpers';

/**
 * A render that throws must leave the teacher a way back, not a blank page.
 *
 * The teacher meets this standing at the board in front of a class, so the whole way out
 * is checked, not only that a screen appears: what it says about the work is true, the
 * file it hands over is a document, a reload brings back the last work that was shown and
 * never the state that failed, a failure that comes back after the reload points to a
 * clean board, and the clean board puts the work where the notice says it is.
 */

const MARKER = 'СБОЙ-ОТРИСОВКИ';
const FAILURE = 'Проверочный сбой отрисовки';

/**
 * A real render failure, without a hook in the product.
 *
 * Two browser functions the board's render reaches with the lesson title, each refusing a
 * title that carries the marker once armed — the marker leaves every other call in the
 * page alone. Both fire during React's render phase, not in an event handler or an effect,
 * which is exactly the failure a boundary exists for; and both keep firing while armed,
 * because React retries a failed render once and a one-shot failure would slip past.
 *
 * - `edit`: `String.prototype.trim`. The top bar is rendered with
 *   `sceneDisplayTitle(scene)` as the title field's placeholder, which trims the typed
 *   title on every render of the board — so typing the marker fails the very next render.
 * - `open`: the `value` setter of `HTMLInputElement`. React fills a newly created input
 *   while rendering it, so a draft carrying the marker fails the board as it opens.
 *   `trim` cannot serve here: the document parser trims the title while reading the
 *   draft, and that failure would land in storage handling rather than in a render.
 *
 * The arming lives in the tab's session storage, so it survives the reloads under test.
 */
type CrashMode = 'edit' | 'open';

async function installRenderCrash(page: Page): Promise<void> {
  await page.addInitScript(
    ({ marker, failure }) => {
      let mode: string | null = null;
      try {
        mode = sessionStorage.getItem('e2e:render-crash');
      } catch {
        /* stays disarmed */
      }
      Object.defineProperty(window, '__armRenderCrash', {
        value: (next: string) => {
          mode = next;
          sessionStorage.setItem('e2e:render-crash', next);
        },
      });
      const trim = String.prototype.trim;
      String.prototype.trim = function patchedTrim(this: string): string {
        const text = trim.call(this);
        if (mode === 'edit' && text.includes(marker)) throw new Error(failure);
        return text;
      };
      const value = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!;
      Object.defineProperty(HTMLInputElement.prototype, 'value', {
        ...value,
        set(this: HTMLInputElement, next: string) {
          if (mode === 'open' && String(next).includes(marker)) throw new Error(failure);
          value.set!.call(this, next);
        },
      });
    },
    { marker: MARKER, failure: FAILURE },
  );
}

async function armRenderCrash(page: Page, mode: CrashMode = 'edit'): Promise<void> {
  await page.evaluate((next) => (window as unknown as { __armRenderCrash(mode: string): void }).__armRenderCrash(next), mode);
}

function crashScreen(page: Page): Locator {
  return page.getByRole('main', { name: 'Площадка столкнулась с ошибкой' });
}

function titleField(page: Page): Locator {
  return page.getByLabel('Название задачи', { exact: true });
}

async function downloadedJson(download: Download): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

/** The recovery shelf as stored, read from the database rather than from the page. */
async function readRecovery(page: Page): Promise<string> {
  return await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const opening = indexedDB.open('stereometry-documents-scoped');
        opening.onerror = () => resolve('');
        opening.onsuccess = () => {
          const db = opening.result;
          const rows = db.transaction('recovery', 'readonly').objectStore('recovery').getAll();
          rows.onerror = () => resolve('');
          rows.onsuccess = () => {
            const value = JSON.stringify(rows.result);
            db.close();
            resolve(value);
          };
        };
      }),
  );
}

/** Open the board, give the work a title and wait until the draft holds exactly it. */
async function storedLesson(page: Page, title: string): Promise<void> {
  await installRenderCrash(page);
  await page.goto('/');
  await waitForScene(page);
  await titleField(page).fill(title);
  await waitForSavedDraft(page, title);
  await waitForStoredWork(page);
}

test('a failed render shows the crash screen, and a reload brings back the last work shown', async ({ page }) => {
  await storedLesson(page, 'Урок о призме');
  await armRenderCrash(page);
  await titleField(page).fill(`Урок о призме ${MARKER}`);

  const screen = crashScreen(page);
  await expect(screen).toBeVisible();
  await expect(screen.locator('.crash__lead')).toHaveText('Страница перестала отвечать. Перезагрузите её, чтобы продолжить.');
  await expect(screen).toContainText('Работа, которая была на экране, сохранена на этом устройстве.');
  // The failed board is gone entirely: nothing of it is left to be pressed.
  await expect(page.locator('.viewport canvas')).toHaveCount(0);
  await expect(page.locator('main.workspace')).toHaveCount(0);

  await expect(screen.locator('.crash__button')).toHaveText([
    'Перезагрузить страницу',
    'Скачать работу файлом',
    'Начать с чистой доски',
    'Написать разработчику',
  ]);
  await expect(screen.locator('.btn--primary')).toHaveText('Перезагрузить страницу');
  await expect(screen.getByRole('button', { name: 'Перезагрузить страницу' })).toBeFocused();
  await expect(screen).toContainText('«Библиотека» → «Мои задачи» → «Недавние замены»');

  // The letter carries the error and the build, and nothing of the lesson. Where no mail
  // program opens it, the address stands on the screen to be written to by hand.
  await expect(screen.locator('.crash__address')).toHaveText('evgromr1@gmail.com');
  const mail = await screen.getByRole('link', { name: 'Написать разработчику' }).getAttribute('href');
  expect(mail).toMatch(/^mailto:evgromr1@gmail\.com\?subject=/);
  const body = decodeURIComponent(/[?&]body=([^&]*)/.exec(mail!)![1]);
  expect(body).toContain(FAILURE);
  expect(body).toMatch(/Версия площадки: [a-f0-9-]+/);
  expect(body).not.toContain('Урок');

  const details = screen.locator('.crash__details');
  await expect(details.getByText(FAILURE)).toBeHidden();
  await details.getByText('Подробности').click();
  await expect(details.getByText(`Error: ${FAILURE}`)).toBeVisible();

  // The state that failed to render never became the draft.
  const draft = await readDraft(page);
  expect(draft).toContain('Урок о призме');
  expect(draft).not.toContain(MARKER);

  const download = page.waitForEvent('download');
  await screen.getByRole('button', { name: 'Скачать работу файлом' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Урок о призме.json');
  const parsed = parseDocument(await downloadedJson(file));
  expect(parsed.ok).toBe(true);
  expect(parsed.ok && parsed.document.scene.title).toBe('Урок о призме');

  await screen.getByRole('button', { name: 'Перезагрузить страницу' }).click();
  await waitForScene(page);
  await expect(titleField(page)).toHaveValue('Урок о призме');
  await expect(crashScreen(page)).toHaveCount(0);
});

test('work the draft has not caught up with is handed over as a file first', async ({ page }) => {
  await storedLesson(page, 'Урок о конусе');
  // Hold the autosave debounce: the next edit is on screen but not yet written.
  await page.clock.install();
  // The pause time comes from the page's own clock: the test's `new Date()` is already in the
  // page's past when a loaded machine took long to get here, and the clock refuses to rewind.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await titleField(page).fill('Урок о конусе, вторая часть');
  await armRenderCrash(page);
  await titleField(page).fill(`Урок о конусе ${MARKER}`);

  const screen = crashScreen(page);
  // Nothing on the screen may point at a reload before the file is taken.
  await expect(screen.locator('.crash__lead')).toHaveText('Страница перестала отвечать.');
  await expect(screen).toContainText('Последние изменения могли не сохраниться. Сначала скачайте работу файлом.');
  await expect(screen.locator('.crash__button')).toHaveText([
    'Скачать работу файлом',
    'Перезагрузить страницу',
    'Начать с чистой доски',
    'Написать разработчику',
  ]);
  await expect(screen.locator('.btn--primary')).toHaveText('Скачать работу файлом');

  const download = page.waitForEvent('download');
  await screen.getByRole('button', { name: 'Скачать работу файлом' }).click();
  const parsed = parseDocument(await downloadedJson(await download));
  expect(parsed.ok && parsed.document.scene.title).toBe('Урок о конусе, вторая часть');

  // The write that was waiting for the debounce went with the failed board: running the
  // clock past it lands nothing, so the draft keeps the last state it had caught up with.
  await page.clock.runFor(2_000);
  const draft = await readDraft(page);
  expect(draft).toContain('Урок о конусе');
  expect(draft).not.toContain('вторая часть');
  expect(draft).not.toContain(MARKER);

  await page.clock.resume();
  await screen.getByRole('button', { name: 'Перезагрузить страницу' }).click();
  await waitForScene(page);
  await expect(titleField(page)).toHaveValue('Урок о конусе');
});

test('a clean board moves the work into “Recent replacements” and says so once', async ({ page }) => {
  await storedLesson(page, 'Урок о пирамиде');
  await armRenderCrash(page);
  await titleField(page).fill(`Урок о пирамиде ${MARKER}`);
  await crashScreen(page).getByRole('button', { name: 'Начать с чистой доски' }).click();

  await waitForScene(page);
  await expect(titleField(page)).toHaveValue('');
  const notice = page.locator('.storage-warning--note');
  await expect(notice).toContainText('Прежняя работа сохранена в «Библиотека» → «Мои задачи» → «Недавние замены»');
  expect(await readDraft(page)).not.toContain('Урок о пирамиде');

  await notice.getByRole('button', { name: 'Открыть «Недавние замены»' }).click();
  const library = libraryDialog(page);
  await expect(library.getByRole('tab', { name: /Недавние замены/ })).toHaveAttribute('aria-selected', 'true');
  const cards = library.getByRole('tabpanel', { name: /Недавние замены/ }).locator('.scene-card');
  await expect(cards.filter({ hasText: 'Урок о пирамиде' })).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(library).toHaveCount(0);

  // The request was spent on that load: the next one opens the board as it was left.
  await page.reload();
  await waitForScene(page);
  await expect(page.locator('.storage-warning--note')).toHaveCount(0);
  await expect(titleField(page)).toHaveValue('');
});

test('a failure that returns after the reload points to a clean board, which breaks the loop', async ({ page }) => {
  // Work that breaks the board as it opens: the marker is written into the draft while the
  // failure is disarmed, and the next load fails before anything is shown.
  await storedLesson(page, `Урок о шаре ${MARKER}`);
  await armRenderCrash(page, 'open');
  await page.reload();

  const screen = crashScreen(page);
  await expect(screen.locator('.crash__lead')).toHaveText('Страница перестала отвечать. Перезагрузите её, чтобы продолжить.');
  // Nothing of this work was on screen, so there is no file to offer — and no false comfort.
  await expect(screen).toContainText('Работу, сохранённую на этом устройстве раньше, эта ошибка не изменила.');
  await expect(screen.getByRole('button', { name: 'Скачать работу файлом' })).toHaveCount(0);
  await expect(screen.locator('.btn--primary')).toHaveText('Перезагрузить страницу');

  await screen.getByRole('button', { name: 'Перезагрузить страницу' }).click();
  await expect(screen).toContainText('Ошибка повторилась после перезагрузки.');
  // Neither failed load touched the work: it is still the draft, waiting for a decision.
  expect(await readDraft(page)).toContain(`Урок о шаре ${MARKER}`);
  await expect(screen.locator('.crash__button')).toHaveText(['Начать с чистой доски', 'Перезагрузить страницу', 'Написать разработчику']);
  await expect(screen.locator('.btn--primary')).toHaveText('Начать с чистой доски');

  await screen.getByRole('button', { name: 'Начать с чистой доски' }).click();
  await waitForScene(page);
  const notice = page.locator('.storage-warning--note');
  await expect(notice).toBeVisible();
  expect(await readDraft(page)).not.toContain(MARKER);
  expect(await readRecovery(page)).toContain(`Урок о шаре ${MARKER}`);
  // The failure is still armed and the card shows the title as text, not in a field.
  await notice.getByRole('button', { name: 'Открыть «Недавние замены»' }).click();
  const library = libraryDialog(page);
  await expect(
    library
      .getByRole('tabpanel', { name: /Недавние замены/ })
      .locator('.scene-card')
      .filter({ hasText: `Урок о шаре ${MARKER}` }),
  ).toHaveCount(1);
});

test('the crash screen fits a phone and keeps its actions large', async ({ page }) => {
  await storedLesson(page, 'Урок о кубе');
  await armRenderCrash(page);
  await titleField(page).fill(`Урок о кубе ${MARKER}`);
  const screen = crashScreen(page);
  await expect(screen).toBeVisible();

  for (const [width, height] of [
    [1680, 1000],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const crash = document.querySelector('.crash')!;
            return Math.max(
              document.documentElement.scrollWidth - document.documentElement.clientWidth,
              crash.scrollWidth - crash.clientWidth,
            );
          }),
        { message: 'no horizontal scroll' },
      )
      .toBeLessThanOrEqual(0);
    // The address is one unbroken line inside the card.
    const address = (await screen.locator('.crash__address').boundingBox())!;
    const card = (await screen.locator('.crash__card').boundingBox())!;
    expect(address.height).toBeLessThan(30);
    expect(address.x + address.width).toBeLessThanOrEqual(card.x + card.width);
    const targets = [...(await screen.locator('.crash__button').all()), screen.locator('.crash__details summary')];
    for (const target of targets) {
      await target.scrollIntoViewIfNeeded();
      const box = (await target.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(target === targets.at(-1) ? 40 : 48);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
  }
});
