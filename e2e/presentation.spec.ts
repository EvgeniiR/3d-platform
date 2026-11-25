import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import english from '../src/i18n/en.json' with { type: 'json' };
import { loadPresentation } from '../src/present/catalog';
import { compile, type State } from '../src/present/engine/timeline';
import type { Branch, Step } from '../src/present/engine/topic';
import { TITLE as sectionTitle } from '../src/present/topics/sections/story';
import { discAt, project, stageRect, viewOf } from '../src/present/topics/projection/model';
import { BASE, BRANCHES, HOME, STEPS, WORKSPACE } from '../src/present/topics/projection/story';
import { expect, test } from './fixtures';
import { dragDiagramHandle, expectDiagramCaptionsToFit, handOf, loadedScripts, press, type Hand } from './presentationHelpers';
import { libraryButton, libraryDialog, nextFrames, waitForSavedDraft, waitForScene } from './helpers';

/**
 * A presentation is an address of the page, not a part of the workspace: it loads neither the
 * application nor the account, and the two are never on screen together. What is checked here is
 * behaviour, driven by real clicks, taps and drags: that a frame is drawn at all, the words and the
 * table around it, the hand on the sun. That the world stands still and the words are true are
 * properties of pure functions, proved beside them under `src/present/`.
 */

/** The tier is pinned: a slow run must not change the picture under a test. */
const ROUTE = '/?low=0#presentation=projection';
const catalog: Record<string, string> = english;
const FIRST_QUESTION = 'Чему на этом рисунке можно верить?';
const FIRST_ANSWER = 'Все шесть граней куба — квадраты. На этом чертеже квадратами выглядят только две.';
/** Long enough for a step to play by itself on a loaded machine. */
const WHOLE_STEP = { timeout: 30_000 };

function shell(page: Page, word: (source: string) => string = (source) => source) {
  return {
    state: page.locator('.present__title'),
    question: page.locator('.present__question'),
    answer: page.locator('.present__answer'),
    // One element under every word: «Дальше»; «Пропустить» while a step plays; «Проверить» at a hold; «Вперёд» during Back.
    next: page.locator('button.present__button--next'),
    back: page.getByRole('button', { name: word('Назад'), exact: true }),
    leave: page.getByRole('link', { name: word('Выйти из показа'), exact: true }),
    workspace: page.getByRole('link', { name: word('Открыть пример в рабочей области'), exact: true }),
  };
}

async function expectAtRest(page: Page, step: string): Promise<void> {
  const { state } = shell(page);
  await expect(state).toHaveAttribute('data-step', step, WHOLE_STEP);
  await expect(state).toHaveAttribute('data-rest', 'true', WHOLE_STEP);
}

async function expectFirstFrame(page: Page): Promise<void> {
  const { question, answer, next, back } = shell(page);
  await expectAtRest(page, 'open');
  await expect(question).toHaveText(FIRST_QUESTION);
  await expect(answer).toHaveText(FIRST_ANSWER);
  await expect(next).toBeVisible();
  await expect(back).toBeHidden();
}

/** Plays the next step and finishes it with a second press. */
async function expectHolding(page: Page, step: string): Promise<void> {
  const { state } = shell(page);
  await expect(state).toHaveAttribute('data-step', step, WHOLE_STEP);
  await expect(state).toHaveAttribute('data-holding', 'true', WHOLE_STEP);
}

async function finishNext(page: Page, step: string, next: Locator, atHold?: () => Promise<void>): Promise<void> {
  await press(next);
  await expect(shell(page).state).toHaveAttribute('data-step', step);
  // A step that waits for the class takes a press more: it comes to the hold by itself, and the press plays the demonstration.
  if (STEPS.find((item) => item.id === step)?.actions.some((action) => action.kind === 'hold')) {
    await expectHolding(page, step);
    await atHold?.();
    await press(next);
    await expect(shell(page).state).toHaveAttribute('data-holding', 'false');
  }
  await press(next);
  await expectAtRest(page, step);
}

async function finishSectionOpening(page: Page): Promise<void> {
  const { state, next } = shell(page);
  await expect(state).toHaveAttribute('data-step', 'open');
  await expect(state).toHaveAttribute('data-entry', 'true');
  await press(next);
  await expectAtRest(page, 'open');
}

const HOLD_WORDS = 'Как вы думаете?';
/** What Next says: at a rest, while a step plays, at a hold, during Back. */
const NEXT_WORDS = ['Дальше', 'Пропустить', 'Проверить', 'Вперёд'];

/** How far the fill of Next has come, from 0 to 1; null when the button shows none. */
async function fillOf(next: Locator): Promise<number | null> {
  return next.evaluate((button) => {
    if (!button.classList.contains('present__button--playing')) return null;
    const fill = button.querySelector<HTMLElement>('.present__next-fill')!;
    return fill.getBoundingClientRect().width / button.getBoundingClientRect().width;
  });
}

/** Where the buttons of the band stand, a hidden one keeping its place; the branches come and go in a place of their own. */
async function controlsOf(page: Page): Promise<number[][]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('.present__nav > button.present__button')].map((button) => {
      const { left, right } = button.getBoundingClientRect();
      return [Math.round(left), Math.round(right)];
    }),
  );
}

function lastAnswer(step: (typeof STEPS)[number]): string {
  const said = step.actions.flatMap((action) => (action.kind === 'say' && action.text !== null ? [action.text] : []));
  return said[said.length - 1];
}

/** Nothing of the words is cut off by the band they stand on. */
async function expectWordsFit(page: Page): Promise<void> {
  const overflow = await page.locator('.present__title').evaluate((title) => ({
    wide: title.scrollWidth - title.clientWidth,
    tall: title.scrollHeight - title.clientHeight,
  }));
  expect(overflow).toEqual({ wide: 0, tall: 0 });
}

/** What the page says went wrong, for a test that ends by asking for none of it. */
function failuresOf(page: Page): string[] {
  const failures: string[] = [];
  page.on('pageerror', (error) => failures.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') failures.push(message.text());
  });
  return failures;
}

/** The picture between the bands: what the scene shows, with no button or word of the shell in it. */
async function stagePicture(page: Page): Promise<Buffer> {
  const { width, height } = page.viewportSize()!;
  const { x, y, w, h } = stageRect(width, height);
  return page.screenshot({ clip: { x, y, width: w, height: h } });
}

/** The resting state of a step, from the same timelines the page plays. */
function restOf(id: string): State {
  let state = BASE;
  for (const step of STEPS) {
    state = compile(step.actions, state).end;
    if (step.id === id) return state;
  }
  throw new Error(`No step ${id}`);
}

/** Where the disc stands for a sun at the rest of a step, by the same projection the frame uses. */
function sunPixel(page: Page, step: string, u: number, v: number): { x: number; y: number } {
  const { width, height } = page.viewportSize()!;
  const rect = stageRect(width, height);
  const state: State = { ...restOf(step), u, v };
  const [x, y] = project(discAt(state), viewOf(state, rect), rect);
  return { x, y };
}

/** Takes the disc by what shows of it: it may stand partly behind the table. The result is the offset of the hand from its centre. */
async function takeSun(page: Page, hand: Hand, at: { x: number; y: number }): Promise<number> {
  const { width, height } = page.viewportSize()!;
  const { x, w } = stageRect(width, height);
  const reach = Math.min(at.x, x + w - 8);
  await hand.down(reach, at.y);
  return reach - at.x;
}

test('opens on its first frame in a page of its own, and again after a reload @smoke', async ({ page }) => {
  const api: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) api.push(request.url());
  });
  await page.goto(ROUTE);
  await expectFirstFrame(page);
  await expect(page).toHaveTitle('Как пространство ложится на плоскость');

  const view = page.locator('.present__view');
  await expect(view).toBeVisible();
  await expect.poll(() => view.evaluate((canvas: HTMLCanvasElement) => canvas.width)).toBeGreaterThanOrEqual(1680);

  const parts = page.locator('.present__part');
  await expect(parts).toHaveText(['Откуда берётся чертёж', 'Что он искажает, а что сохраняет', 'Как им пользоваться']);
  await expect(parts.first().getByRole('button')).toHaveAttribute('aria-current', 'step');

  await expect(page.locator('.present__condition')).toHaveText('При параллельной проекции');
  await expect(page.locator('.present__column-title')).toHaveText(['Может меняться', 'Сохраняется']);
  await expect(page.locator('.present__row')).toHaveCount(8);
  for (const name of await page.locator('.present__row-name').all()) await expect(name).toHaveCSS('opacity', '0');

  for (const button of await page.locator('.present__button:visible').all()) {
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  }

  await expect(page.locator('.viewport')).toHaveCount(0);
  const scripts = await loadedScripts(page);
  expect(scripts.some((path) => path.includes('/present-'))).toBe(true);
  expect(scripts.filter((path) => path.includes('/present-topic-'))).toHaveLength(1);
  expect(scripts.some((path) => path.includes('/present-topic-projection-'))).toBe(true);
  expect(scripts.filter((path) => /\/(App|useAuth|CrashScreen|AnalyticsPage|katex|solve[\w-]*)-/.test(path))).toEqual([]);
  expect(api).toEqual([]);

  const { next } = shell(page);
  await finishNext(page, 'shadow', next);
  await page.reload();
  await expectFirstFrame(page);
});

test('all projection headings open their question directly and Back returns to that entry', async ({ page }) => {
  await page.goto(ROUTE);
  await expectFirstFrame(page);
  const nav = page.getByRole('navigation', { name: 'Части презентации' });
  const { state, question, answer, next, back } = shell(page);
  const jump = async (label: string, step: string, text: string) => {
    const heading = nav.getByRole('button', { name: label, exact: true });
    await press(heading);
    await expect(heading).toHaveAttribute('aria-current', 'step');
    await expect(state).toHaveAttribute('data-step', step);
    await expect(state).toHaveAttribute('data-entry', 'true');
    await expect(question).toHaveText(text);
    await expect(answer).toBeEmpty();
    await expect(back).toBeHidden();
  };
  await jump('Как им пользоваться', 'trap', 'На листе прямые пересекаются. А на самом деле?');
  await expect(page.locator('[data-row="cross"] .present__row-name')).toHaveCSS('opacity', '0');
  await expect(page.locator('[data-row="ratio"] .present__row-name')).toHaveCSS('opacity', '1');
  await press(next);
  await expectHolding(page, 'trap');
  await expect(question).toHaveText('На листе прямые пересекаются. А на самом деле?');
  await expect(answer).toHaveText(HOLD_WORDS);
  await press(back);
  await expect(state).toHaveAttribute('data-entry', 'true');
  await expect(answer).toBeEmpty();

  await jump('Что он искажает, а что сохраняет', 'len', 'Тень ребра такой же длины, как ребро?');
  await expect(page.locator('[data-row="len"] .present__row-name')).toHaveCSS('opacity', '0');
  await press(next);
  await press(next);
  await expectAtRest(page, 'len');
  await expect(page.locator('[data-row="len"] .present__row-name')).toHaveCSS('opacity', '1');

  await jump('Откуда берётся чертёж', 'open', FIRST_QUESTION);
  await press(next);
  await expectAtRest(page, 'open');
  await expect(answer).toHaveText(FIRST_ANSWER);
  await finishNext(page, 'shadow', next);
});

test('the application does not load a presentation', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  expect((await loadedScripts(page)).filter((path) => path.includes('/present-'))).toEqual([]);
  const fonts = await page.evaluate(() => performance.getEntriesByType('resource').filter((entry) => entry.name.includes('Noto')).length);
  expect(fonts).toBe(0);
});

test('the library opens a presentation in its own tab and exiting returns to the library and its document', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  const title = page.getByLabel('Название задачи', { exact: true });
  await title.fill('Урок о призме');
  await waitForSavedDraft(page, 'Урок о призме');
  await press(page.getByRole('button', { name: 'Справка', exact: true }));
  const help = page.getByRole('dialog', { name: 'Как работать с площадкой' });
  await expect(help).toContainText('«Библиотека» → «Презентации»');
  await press(help.getByRole('button', { name: 'Закрыть', exact: true }).first());

  await press(libraryButton(page));
  await press(libraryDialog(page).getByRole('tab', { name: 'Презентации', exact: true }));
  const cards = libraryDialog(page).getByRole('listitem');
  const links = cards.getByRole('link', { name: 'Открыть в новой вкладке', exact: true });
  expect(await links.evaluateAll((items) => items.map((item) => (item as HTMLAnchorElement).hash))).toEqual([
    '#presentation=projection',
    '#presentation=sections',
    '#presentation=sections-by-traces',
    '#presentation=angles',
    '#presentation=distances',
    '#presentation=volume',
    '#presentation=paths',
    '#presentation=coordinates',
  ]);
  const open = cards.filter({ hasText: 'Как пространство ложится на плоскость' }).getByRole('link');
  expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  const address = page.url();
  const [tab] = await Promise.all([page.context().waitForEvent('page'), press(open)]);
  await expect(tab.locator('.present__title')).toHaveAttribute('data-step', 'open');
  expect(new URL(tab.url()).hash).toBe('#presentation=projection');
  expect(page.url()).toBe(address);
  await expect(libraryDialog(page)).toBeVisible();
  const { leave } = shell(tab);
  await expect(leave).toBeVisible();
  expect((await leave.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await tab.reload();
  await expectFirstFrame(tab);
  await Promise.all([tab.waitForEvent('close'), press(leave)]);
  expect(page.url()).toBe(address);
  await expect(libraryDialog(page).getByRole('tabpanel', { name: 'Презентации', exact: true })).toBeVisible();
  const tracesLink = cards.filter({ hasText: 'Как построить сечение методом следов?' }).getByRole('link');
  const [traces] = await Promise.all([page.context().waitForEvent('page'), press(tracesLink)]);
  const entry = shell(traces);
  const expectTracesEntry = async () => {
    await expect(entry.state).toHaveAttribute('data-step', 'projection');
    await expect(entry.state).toHaveAttribute('data-entry', 'true');
    await expect(entry.question).toHaveText('Как построить след плоскости PQR на основании?');
    await expect(entry.back).toBeHidden();
  };
  await expectTracesEntry();
  expect(new URL(traces.url()).hash).toBe('#presentation=sections-by-traces');
  await press(entry.next);
  await expectHolding(traces, 'projection');
  await traces.reload();
  await expectTracesEntry();
  await Promise.all([traces.waitForEvent('close'), press(entry.leave)]);
  await press(libraryDialog(page).getByRole('button', { name: 'К чертежу', exact: true }));
  await expect(title).toHaveValue('Урок о призме');
});

test('exiting a direct presentation during a prediction restores the current workspace', async ({ page, context }) => {
  await page.goto('/');
  await waitForScene(page);
  const title = 'Черновик для урока';
  await page.getByLabel('Название задачи', { exact: true }).fill(title);
  await waitForSavedDraft(page, title);

  const direct = await context.newPage();
  await direct.goto('/?low=1#presentation=sections');
  await expect(direct).toHaveTitle(sectionTitle);
  const { leave, next, workspace } = shell(direct);
  await finishSectionOpening(direct);
  await press(next);
  await expectHolding(direct, 'triangle');
  await expect(leave).toBeInViewport();
  await expect(workspace).toHaveCount(0);
  if (test.info().project.name === 'board') await press(leave);
  else await leave.press('Enter');

  await waitForScene(direct);
  await expect(direct.locator('.present')).toHaveCount(0);
  await expect(direct.getByRole('dialog', { name: 'Открыть задачу из ссылки?' })).toHaveCount(0);
  await expect(direct.getByLabel('Название задачи', { exact: true })).toHaveValue(title);
  await direct.close();
});

test('the last step leads to the workspace, which opens the pyramid', async ({ page }) => {
  test.slow();
  const failures = failuresOf(page);
  await page.goto(ROUTE);
  const { next, leave, workspace } = shell(page);
  await expect(leave).toBeVisible();
  await expect(workspace).toHaveCount(0);
  for (const step of STEPS.slice(1)) await finishNext(page, step.id, next);
  await expect(next).toBeHidden();
  await expect(leave).toBeVisible();
  await expect(workspace).toHaveAttribute('href', WORKSPACE);
  expect((await workspace.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await press(workspace);
  await waitForScene(page, true, ['S', 'A', 'B', 'C']);
  await expect(page.locator('.present')).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Открыть задачу из ссылки?' })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
  expect(failures).toEqual([]);
});

test('work on the board is asked about before the pyramid replaces it, and the way back is said', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await page.getByLabel('Название задачи').fill('Текущая подготовка');
  await waitForSavedDraft(page, 'Текущая подготовка');
  await page.goto(`/${WORKSPACE}`);
  const dialog = page.getByRole('dialog', { name: 'Открыть задачу из ссылки?' });
  await expect(dialog).toContainText('Текущая подготовка');
  await expect(dialog).toContainText('Недавние замены');
  await expect(dialog).not.toContainText('копи');
  await press(dialog.getByRole('button', { name: 'Оставить текущую', exact: true }));
  await expect(page.getByLabel('Название задачи')).toHaveValue('Текущая подготовка');
});

for (const [lang, say] of [
  ['ru', (source: string) => source],
  ['en', (source: string) => (english as Record<string, string>)[source]],
] as const) {
  test(`every answer stands in the band at one size, and the table's heading inside its column: ${lang}`, async ({ page }) => {
    const answers = STEPS.flatMap((step) =>
      step.actions.flatMap((action) =>
        (action.kind === 'say' || action.kind === 'hold') && action.text !== null ? [say(action.text)] : [],
      ),
    );
    const questions = [...STEPS, ...Object.values(BRANCHES)].map((item) => say(item.question));
    for (const [width, height] of [
      [1920, 1080],
      [1366, 768],
      [1280, 720],
      [1024, 768],
      [1280, 1024],
      [1400, 1050],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto(`/?low=0&lang=${lang}#presentation=projection`);
      await expectAtRest(page, 'open');
      await page.evaluate(() => document.fonts.ready);
      const fit = await page.evaluate(
        ({ texts, asked }) => {
          const answer = document.querySelector<HTMLElement>('.present__answer')!;
          const band = document.querySelector('.present__title')!.getBoundingClientRect();
          const sizes = new Set<string>();
          let below = 0;
          for (const text of texts) {
            answer.textContent = text;
            sizes.add(getComputedStyle(answer).fontSize);
            below = Math.max(below, answer.getBoundingClientRect().bottom - band.bottom);
          }
          const title = document.querySelector('.present__title')!;
          const question = document.querySelector<HTMLElement>('.present__question')!;
          let wide = 0;
          for (const text of asked) {
            question.textContent = text;
            wide = Math.max(wide, title.scrollWidth - title.clientWidth);
          }
          const rail = document.querySelector('.present__rail')!;
          const words = document.createRange();
          words.selectNodeContents(document.querySelector('.present__condition')!);
          const edge = rail.getBoundingClientRect().right - parseFloat(getComputedStyle(rail).paddingRight);
          return { sizes: sizes.size, below, wide, beyond: words.getBoundingClientRect().right - edge };
        },
        { texts: answers, asked: questions },
      );
      expect(fit.sizes).toBe(1);
      expect(fit.wide).toBe(0);
      expect(fit.below, `Answer band at ${width} × ${height} in ${lang}`).toBeLessThanOrEqual(0);
      expect(fit.beyond).toBeLessThanOrEqual(0);
    }
  });
}

for (const [language, lang, word] of [
  ['Russian', 'ru', (source: string) => source],
  ['English', 'en', (source: string) => catalog[source]],
] as const) {
  test(`every control, the sun and its name stand inside the screen at every rest, on every shape of screen: ${language}`, async ({
    page,
  }) => {
    test.slow();
    await page.goto(`/?low=1&lang=${lang}#presentation=projection`);
    const { next } = shell(page, word);
    // The module comes by a dynamic import, and the first step below measures at once.
    await expectAtRest(page, STEPS[0].id);
    const shapes = [
      [1024, 768],
      [1400, 1050],
      [1280, 1024],
      [1280, 800],
      [1440, 900],
      [1920, 1200],
      [1280, 720],
      [1366, 768],
      [1920, 1080],
    ] as const;
    // At a hold the button has its longer word: the row of controls has to stand on every screen with it too, and no one of them moves.
    const fitsAtHold = async (id: string) => {
      await expect(next).toHaveText(word('Проверить'));
      for (const [width, height] of shapes) {
        await page.setViewportSize({ width, height });
        await nextFrames(page, 3);
        const buttons = await page.evaluate(() =>
          [...document.querySelectorAll('.present__nav .present__button')]
            .filter((button) => !(button as HTMLElement).hidden)
            .map((button) => {
              const { left, right, top, bottom } = button.getBoundingClientRect();
              return { left, right, top, bottom, full: button.scrollWidth <= button.clientWidth };
            }),
        );
        const where = `${id} at its hold at ${width} x ${height}`;
        // Every word of the button stays inside the width it has anyway: the buttons beside it do not jump at a swap.
        const widths = await next.evaluate((button, words) => {
          const word = button.querySelector('.present__next-word')!;
          const shown = word.textContent;
          const fits = words.map((text) => {
            word.textContent = text;
            return {
              text,
              fits:
                button.getBoundingClientRect().width <= parseFloat(getComputedStyle(button).minWidth) + 0.5 &&
                button.scrollWidth <= button.clientWidth,
            };
          });
          word.textContent = shown;
          return fits;
        }, NEXT_WORDS.map(word));
        expect(widths, where).toEqual(widths.map(({ text }) => ({ text, fits: true })));
        buttons.forEach(({ left, right, top, bottom, full }, index) => {
          expect(left >= 0 && right <= width && top >= 0 && bottom <= height && full, where).toBe(true);
          expect(bottom - top, where).toBeGreaterThanOrEqual(40);
          if (index > 0) expect(left, where).toBeGreaterThanOrEqual(buttons[index - 1].right);
        });
        await expectWordsFit(page);
      }
    };
    for (const step of STEPS) {
      if (step !== STEPS[0]) await finishNext(page, step.id, next, () => fitsAtHold(step.id));
      const state = restOf(step.id);
      for (const [width, height] of shapes) {
        await page.setViewportSize({ width, height });
        await nextFrames(page, 3);
        const where = `${step.id} at ${width} x ${height}`;
        const rect = stageRect(width, height);
        const seen = await page.evaluate(() => {
          const box = (element: Element) => {
            const { left, right, top, bottom } = element.getBoundingClientRect();
            return { left, right, top, bottom };
          };
          return {
            buttons: [...document.querySelectorAll('.present__nav .present__button')]
              .filter((button) => !(button as HTMLElement).hidden)
              .map(box),
            rail: box(document.querySelector('.present__rail')!),
            label: [...document.querySelectorAll('.present__sun-label')].map(box),
          };
        });
        expect(seen.buttons.length, where).toBeGreaterThan(0);
        for (const { left, right, top, bottom } of seen.buttons) {
          expect(left >= 0 && right <= width && top >= 0 && bottom <= height, where).toBe(true);
          expect(bottom - top, where).toBeGreaterThanOrEqual(40);
        }
        // The stage is the same one the camera is fitted to.
        expect(Math.abs(seen.rail.left - rect.w), where).toBeLessThan(1.5);
        // Until the table has come its place is the picture's, for a hand as well.
        const inRail = await page.evaluate(
          ([px, py]) => document.elementFromPoint(px, py)?.className ?? '',
          [seen.rail.left + 40, height / 2],
        );
        expect(inRail.includes('present__view'), where).toBe(state.table === 0);
        if (state.sunVis <= 0.5) continue;
        const [x, y] = project(discAt(state), viewOf(state, rect), rect);
        const radius = 52 * rect.k;
        expect(x - radius >= 0 && x + radius <= rect.w && y + radius <= height, where).toBe(true);
        for (const { left, right } of seen.label) expect(left >= 0 && right <= rect.w, where).toBe(true);
        // What a hand finds there is the picture, not the table.
        const taken = await page.evaluate(({ points }) => points.map(([px, py]) => document.elementFromPoint(px, py)?.className ?? ''), {
          points: [
            [x, y],
            [x + radius * 0.9, y],
            [x - radius * 0.9, y],
            [x, y + radius * 0.9],
          ],
        });
        for (const name of taken) expect(name, where).toContain('present__view');
      }
    }
  });
}

test('Next plays a step by itself and a second press finishes it; Back runs it in reverse', async ({ page }) => {
  await page.goto(ROUTE);
  await expectFirstFrame(page);
  const { state, question, answer, next, back } = shell(page);

  const resting = await controlsOf(page);
  await expect(next).toHaveText('Дальше');
  await expect.poll(() => fillOf(next)).toBeNull();
  await press(next);
  await expect(state).toHaveAttribute('data-step', 'shadow');
  await expect(state).toHaveAttribute('data-rest', 'false');
  await expect(answer).toHaveText('');
  await expect(question).toHaveText('Откуда взялся такой рисунок?');
  // While the step plays the button says what a press does now, and fills on its way to the end, through the moments the picture stands.
  await expect(next).toHaveText('Пропустить');
  await expect(next).toHaveAttribute('aria-disabled', 'false');
  const early = (await fillOf(next))!;
  await expect.poll(() => fillOf(next)).toBeGreaterThan(early + 0.02);
  expect(await controlsOf(page)).toEqual(resting);
  await press(next);
  await expectAtRest(page, 'shadow');
  await expect(answer).toHaveText('Такую тень отбрасывает каркас куба.');
  await expect(next).toHaveText('Дальше');
  expect(await fillOf(next)).toBeNull();

  await press(next);
  await expect(state).toHaveAttribute('data-step', 'lamp');
  await expectAtRest(page, 'lamp');
  await expect(answer).toHaveText(/^Лампа близко/);

  // During Back a press turns the same frame forward, and the button says so.
  await press(back);
  await expect(next).toHaveText('Вперёд');
  expect(await controlsOf(page)).toEqual(resting);
  await expectAtRest(page, 'shadow');
  await expect(next).toHaveText('Дальше');
  await expect(question).toHaveText('Откуда взялся такой рисунок?');
  await expect(answer).toHaveText('Такую тень отбрасывает каркас куба.');

  await press(back);
  await expectFirstFrame(page);
});

test('a frame is drawn, and the steps change it', async ({ page }) => {
  const failures = failuresOf(page);
  await page.goto(ROUTE);
  await expectFirstFrame(page);
  await nextFrames(page);
  const first = await stagePicture(page);
  const { next } = shell(page);
  await finishNext(page, 'shadow', next);
  await nextFrames(page);
  const lit = await stagePicture(page);
  expect(lit.equals(first)).toBe(false);
  // At rest nothing moves: the same picture, frame after frame.
  await nextFrames(page);
  expect((await stagePicture(page)).equals(lit)).toBe(true);
  expect(failures).toEqual([]);
});

test('a discovery lands in its row, with its numbers, and stays there', async ({ page }) => {
  const failures = failuresOf(page);
  await page.goto(ROUTE);
  const { next } = shell(page);
  for (const step of STEPS.slice(1, STEPS.findIndex((item) => item.id === 'len') + 1)) await finishNext(page, step.id, next);
  const row = page.locator('.present__row[data-row="len"]');
  await expect(row.locator('.present__row-name')).toHaveCSS('opacity', '1');
  await expect(row.locator('.present__value').first()).toHaveText('10');
  await expect(row.locator('.present__value--second')).toHaveText(/^≈\s\d+,\d$/);
  await expect(row.locator('.present__slot path').first()).toBeAttached();
  const shadow = await row.locator('.present__value--second').textContent();
  await finishNext(page, 'ang', next);
  await expect(row.locator('.present__value--second')).toHaveText(shadow!);
  await expect(page.locator('.present__row[data-row="ang"] .present__value').first()).toHaveText('90°');
  await expect(page.locator('.present__row[data-row="form"] .present__row-name')).toHaveCSS('opacity', '0');
  expect(failures).toEqual([]);
});

/** `\s`: the shell ties short words with a no-break space, and a pattern, unlike a string, is matched against the text as it stands. */
const SPECIAL_ANGLE = /^При\sтаком\sсолнце/;

test('the sun follows the hand, and the words answer only where it comes to rest', async ({ page }) => {
  test.slow();
  const failures = failuresOf(page);
  await page.goto(ROUTE);
  const { answer, next, state } = shell(page);
  for (const step of STEPS.slice(1, STEPS.findIndex((item) => item.id === 'ang') + 1)) await finishNext(page, step.id, next);
  const general = (await answer.textContent())!;
  const before = await stagePicture(page);
  const start = sunPixel(page, 'ang', HOME[0], HOME[1]);
  const end = sunPixel(page, 'ang', 0.6, -0.1);
  const special = sunPixel(page, 'ang', 0.6, 0);

  const hand = await handOf(page);
  const offset = await takeSun(page, hand, start);
  for (let k = 1; k <= 24; k++) {
    await hand.move(start.x + offset + ((end.x - start.x) * k) / 24, start.y + ((end.y - start.y) * k) / 24);
    expect(await answer.textContent()).toBe(general);
  }
  await nextFrames(page);
  expect((await stagePicture(page)).equals(before)).toBe(false);
  await hand.move(special.x + offset, special.y + 2);
  await hand.up();
  await expect(answer).toHaveText(SPECIAL_ANGLE);

  // A hand that trembles on the disc does not take it off the position it stands on.
  const shaking = await takeSun(page, hand, special);
  for (let k = 0; k < 12; k++) await hand.move(special.x + shaking + (k % 2), special.y);
  await hand.up();
  await expect(answer).toHaveText(SPECIAL_ANGLE);

  // Off the special position the words go back.
  const again = await takeSun(page, hand, special);
  await hand.move(special.x + again + 20, special.y - 60);
  await hand.up();
  await expect(answer).toHaveText(general);

  // The sun left elsewhere goes with the step: the next one plays on.
  await press(next);
  await expect(state).toHaveAttribute('data-step', 'hex');
  await expectHolding(page, 'hex');
  await press(next);
  await press(next);
  await expectAtRest(page, 'hex');
  expect(failures).toEqual([]);
});

test('waits for the class at a hold, with no answer in the frame, and goes on only when pressed', async ({ page }) => {
  test.slow();
  const failures = failuresOf(page);
  await page.goto(ROUTE);
  const { next, back, state, answer, question } = shell(page);
  const hex = STEPS.findIndex((step) => step.id === 'hex');
  for (const step of STEPS.slice(1, hex)) await finishNext(page, step.id, next);
  await press(next);
  await expectHolding(page, 'hex');
  await expect(question).toHaveText(STEPS[hex].question);
  await expect(answer).toHaveText(HOLD_WORDS);
  await expect(next).toHaveText('Проверить');
  await expect(state).toHaveAttribute('data-rest', 'false');
  // The row of the step has not come, and the picture stands.
  await expect(page.locator('[data-row="form"] .present__row-name')).toHaveCSS('opacity', '0');
  await nextFrames(page);
  const waiting = await stagePicture(page);
  await nextFrames(page);
  expect(await stagePicture(page)).toEqual(waiting);
  // Back from a hold is Back from a rest.
  await press(back);
  await expectAtRest(page, STEPS[hex - 1].id);
  await press(next);
  await expectHolding(page, 'hex');
  // The room and the tier change there as at a rest, and the show stays where it is.
  await press(page.getByRole('button', { name: 'Светлый класс', exact: true }));
  await press(page.getByRole('button', { name: 'Простая графика', exact: true }));
  await expect(state).toHaveAttribute('data-tier', 'low');
  await expectHolding(page, 'hex');
  // The word changes on the same element: a focus and a key stay on it.
  await next.evaluate((button) => button.setAttribute('data-same', ''));
  // The keyboard is the same press.
  await page.keyboard.press('ArrowRight');
  await expect(state).toHaveAttribute('data-holding', 'false');
  await expect(next).toHaveText('Пропустить');
  await expect(next).toHaveAttribute('data-same', '');
  // For a second after the release no press skips what the class waited for: not a key, not a finger.
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('ArrowRight');
  if (test.info().project.name === 'board') await next.tap({ force: true });
  else await next.click({ force: true });
  await expect(answer).not.toHaveText(lastAnswer(STEPS[hex]));
  await expect(state).toHaveAttribute('data-rest', 'false');
  await expect(next).toHaveAttribute('aria-disabled', 'false');
  await press(next);
  await expectAtRest(page, 'hex');
  await expect(answer).toHaveText(lastAnswer(STEPS[hex]));
  expect(failures).toEqual([]);
});

test('every branch comes back to the very frame it left', async ({ page }) => {
  test.slow();
  const failures = failuresOf(page);
  await page.goto(ROUTE);
  const { next, question } = shell(page);
  for (const step of STEPS.slice(1)) {
    await finishNext(page, step.id, next);
    for (const id of step.branches ?? []) {
      await nextFrames(page);
      const left = await stagePicture(page);
      await press(page.getByRole('button', { name: BRANCHES[id].label, exact: true }));
      await expect(question).toHaveText(BRANCHES[id].question);
      await press(page.getByRole('button', { name: 'Вернуться', exact: true }));
      await expectAtRest(page, step.id);
      await expect(question).toHaveText(step.question);
      await nextFrames(page);
      expect((await stagePicture(page)).equals(left)).toBe(true);
    }
  }
  expect(failures).toEqual([]);
});

test('the cheap tier opens and plays', async ({ page }) => {
  const failures = failuresOf(page);
  await page.goto('/?low=1#presentation=projection');
  await expectFirstFrame(page);
  const { next } = shell(page);
  await finishNext(page, 'shadow', next);
  await finishNext(page, 'lamp', next);
  expect(failures).toEqual([]);
});

test('a machine that cannot hold the pace takes the cheap tier at the next rest, never in the middle of a step, and for good', async ({
  page,
}) => {
  test.slow();
  await page.addInitScript(() => {
    const frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => window.setTimeout(() => frame(callback), 45);
  });
  await page.goto('/#presentation=projection');
  const { state, next } = shell(page);
  const canvas = page.locator('.present__view');
  await expectAtRest(page, 'open');
  await expect(state).toHaveAttribute('data-tier', 'full');
  await canvas.evaluate((element) => element.setAttribute('data-first', ''));
  await press(next);
  const simple = page.getByRole('button', { name: 'Простая графика', exact: true });
  const full = page.getByRole('button', { name: 'Полная графика', exact: true });
  await expect(full).toBeVisible();

  // Measured and decided, and the picture of this step goes on as it began.
  await expect(state).toHaveAttribute('data-rest', 'false');
  await expect(state).toHaveAttribute('data-tier', 'full');
  await expect(canvas).toHaveAttribute('data-first', '');

  await press(next);
  await expectAtRest(page, 'shadow');
  await expect(state).toHaveAttribute('data-tier', 'low');
  await expect(canvas).not.toHaveAttribute('data-first', '');

  await page.reload();
  await expectAtRest(page, 'open');
  await expect(state).toHaveAttribute('data-tier', 'low');

  // A choice by hand is kept, and nothing measures any more.
  await press(full);
  await expect(state).toHaveAttribute('data-tier', 'full');
  await expect(simple).toBeVisible();
  await page.reload();
  await expectAtRest(page, 'open');
  await press(next);
  await press(next);
  await expectAtRest(page, 'shadow');
  await expect(state).toHaveAttribute('data-tier', 'full');
});

test('a page that cannot draw says so and leads on', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto(ROUTE);
  await expect(page.getByRole('heading', { name: 'Презентация остановилась из-за ошибки' })).toBeVisible();
  await expect(page.locator('.crash')).toHaveCount(0);
  const reload = page.getByRole('button', { name: 'Перезагрузить', exact: true });
  const exit = page.getByRole('link', { name: 'В рабочую область', exact: true });
  for (const action of [reload, exit]) expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  expect((await loadedScripts(page)).filter((path) => /\/(App|useAuth|CrashScreen)-/.test(path))).toEqual([]);
  await press(exit);
  await expect(page.locator('.present')).toHaveCount(0);
});

test('the keyboard follows the same two buttons, and a focused button takes one press as one', async ({ page }) => {
  await page.goto(ROUTE);
  await expectFirstFrame(page);
  const { state, next } = shell(page);

  await next.focus();
  await page.keyboard.press('Space');
  await expect(state).toHaveAttribute('data-step', 'shadow');
  await expect(state).toHaveAttribute('data-rest', 'false');
  await page.keyboard.press('ArrowRight');
  await expectAtRest(page, 'shadow');
  await page.keyboard.press('ArrowLeft');
  await expectFirstFrame(page);

  const part = page.getByRole('button', { name: 'Как им пользоваться', exact: true });
  await part.click();
  await expect(part).toBeFocused();
  await expect(state).toHaveAttribute('data-step', 'trap');
  await expect(state).toHaveAttribute('data-entry', 'true');
  await page.keyboard.press('ArrowRight');
  await expectHolding(page, 'trap');
  await page.keyboard.press('ArrowLeft');
  await expect(state).toHaveAttribute('data-entry', 'true');
  await expect(state).toHaveAttribute('data-step', 'trap');
});

test('a branch opens at the rest of its step and returns exactly there', async ({ page }) => {
  await page.goto(ROUTE);
  const { question, answer, next, back } = shell(page);
  const rays = STEPS.findIndex((step) => step.id === 'rays');
  for (const step of STEPS.slice(1, rays + 1)) await finishNext(page, step.id, next);
  const resting = await answer.textContent();

  const branch = page.getByRole('button', { name: BRANCHES.solid.label, exact: true });
  await press(branch);
  await expect(question).toHaveText(BRANCHES.solid.question);
  await expect(back).toBeHidden();
  await expect(next).toBeHidden();
  await expect(answer).toHaveText('Тень сплошного куба — пятно: рёбер не видно.', WHOLE_STEP);

  await press(page.getByRole('button', { name: 'Вернуться', exact: true }));
  await expectAtRest(page, 'rays');
  await expect(answer).toHaveText(resting!);
  await expect(branch).toBeVisible();
  await expect(next).toBeVisible();
});

test('the room switch keeps the place, and the device remembers it', async ({ page }) => {
  await page.goto(ROUTE);
  await expectFirstFrame(page);
  const root = page.locator('.present');
  await expect(root).toHaveClass(/present--dark/);
  const { next } = shell(page);
  await finishNext(page, 'shadow', next);

  const dark = await stagePicture(page);
  await press(page.getByRole('button', { name: 'Светлый класс', exact: true }));
  await expect(root).toHaveClass(/present--light/);
  await expectAtRest(page, 'shadow');
  await expect(page.locator('.present__view')).toHaveCount(1);
  await nextFrames(page);
  expect((await stagePicture(page)).equals(dark)).toBe(false);

  await page.reload();
  await expectFirstFrame(page);
  await expect(root).toHaveClass(/present--light/);
  await press(page.getByRole('button', { name: 'Тёмный класс', exact: true }));
  await expect(root).toHaveClass(/present--dark/);
});

for (const [language, locale, size] of [
  ['Russian', 'ru-RU', { width: 1680, height: 1000 }],
  ['English', 'en-GB', { width: 1680, height: 1000 }],
  ['Russian on a 4:3 board', 'ru-RU', { width: 1024, height: 768 }],
  ['English on a 4:3 board', 'en-GB', { width: 1024, height: 768 }],
] as const) {
  test.describe(language, () => {
    test.use({ locale, viewport: size });
    const word = (source: string) => (locale === 'en-GB' ? catalog[source] : source);

    test('the whole show can be walked to its end with every sentence in place', async ({ page }) => {
      await page.goto(ROUTE);
      await expect(page.locator('html')).toHaveAttribute('lang', locale.slice(0, 2));
      const root = page.locator('.present');
      const { question, answer, next } = shell(page, word);
      await expectAtRest(page, 'open');
      await expect(page).toHaveTitle(word('Как пространство ложится на плоскость'));
      await expect(question).toHaveText(word(FIRST_QUESTION));
      // Every block of the interface has one place for the whole show.
      const places = () =>
        page.evaluate(() =>
          [...document.querySelectorAll('.present__title, .present__rail, .present__nav, .present__row')].map((block) => {
            const { x, y, width, height } = block.getBoundingClientRect();
            return [x, y, width, height].map(Math.round).join();
          }),
        );
      const placed = await places();
      // `click()` scrolls whatever it needs to, even a root with `overflow: hidden`, which no hand can do.
      const scrolled = () => root.evaluate((element) => [element.scrollLeft, element.scrollTop, scrollX, scrollY]);
      for (const step of STEPS.slice(1)) {
        await finishNext(page, step.id, next);
        await expect(question).toHaveText(word(step.question));
        await expect(answer).toHaveText(word(lastAnswer(step)));
        await expectWordsFit(page);
        expect(await places()).toEqual(placed);
        expect(await scrolled()).toEqual([0, 0, 0, 0]);
        if (locale === 'en-GB') await expect(root).not.toContainText(/[А-Яа-яЁё]/);
      }
      await expect(next).toBeHidden();
      await expect(page.locator('.present__part').last().getByRole('button')).toHaveAttribute('aria-current', 'step');
    });
  });
}

for (const id of ['nothing-here', 'methods', '__proto__', '']) {
  test(`an unknown address «${id}» says so and leads to the workspace`, async ({ page }) => {
    const failures: string[] = [];
    page.on('pageerror', (error) => failures.push(error.message));
    await page.goto(`/#presentation=${id}`);
    await expect(page.getByRole('heading', { name: 'Такой презентации нет' })).toBeVisible();
    await expect(page).toHaveTitle('Такой презентации нет');
    await expect(page.locator('.crash')).toHaveCount(0);

    const exit = page.getByRole('link', { name: 'Открыть рабочую область' });
    expect((await exit.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    await press(exit);
    await waitForScene(page);
    await expect(page.locator('.present')).toHaveCount(0);
    expect(failures).toEqual([]);
  });
}

test('an address changed by hand crosses between the workspace and a presentation by a reload', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);

  await page.evaluate(() => {
    location.hash = '#presentation=projection';
  });
  await expectFirstFrame(page);
  await expect(page.locator('.viewport')).toHaveCount(0);

  await page.evaluate(() => {
    location.hash = '#presentation=nothing-here';
  });
  await expect(page.getByRole('heading', { name: 'Такой презентации нет' })).toBeVisible();

  await page.evaluate(() => {
    location.hash = '';
  });
  await waitForScene(page);
  await expect(page.locator('.present')).toHaveCount(0);
  await nextFrames(page);
});

test.describe('without the network', () => {
  /** The folder this run built and is serving (see `e2e/offline.spec.ts`). */
  const DIST = resolve(process.env.E2E_BUILD_DIR || 'dist');
  const APP_PATH = '/stereometry/';
  const TYPES: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.html': 'text/html' };
  let host: Server;
  let base: string;

  // The layout of production: nothing under `assets/` may be kept by the browser, so that only the worker's store can serve it.
  test.beforeAll(async () => {
    expect(existsSync(resolve(DIST, 'index.html')), 'the production bundle for this browser run').toBe(true);
    host = createServer((request, response) => {
      const { pathname } = new URL(request.url ?? '/', 'http://127.0.0.1');
      const file = pathname.slice(APP_PATH.length) || 'index.html';
      if (!pathname.startsWith(APP_PATH) || !existsSync(resolve(DIST, file))) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, {
        'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
        ...(file.startsWith('assets/') ? { 'Cache-Control': 'no-store' } : {}),
        ...(file === 'sw.js' ? { 'Service-Worker-Allowed': '/' } : {}),
      });
      response.end(readFileSync(resolve(DIST, file)));
    });
    await new Promise<void>((listening) => host.listen(0, '127.0.0.1', listening));
    const address = host.address();
    if (address === null || typeof address === 'string') throw new Error('The host did not start');
    base = `http://127.0.0.1:${address.port}${APP_PATH}`;
  });

  test.afterAll(async () => {
    host.closeAllConnections();
    await new Promise<void>((closed) => host.close(() => closed()));
  });

  test('a presentation opens from the stored page, the first visit having been the presentation itself', async ({ page, context }) => {
    await page.goto(`${base}#presentation=projection`);
    await expectFirstFrame(page);
    // Active, not merely registered: the page and the files are stored by the worker's install step.
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });

    await context.setOffline(true);
    const offline = await context.newPage();
    await offline.goto(`${base}#presentation=projection`);
    await expectFirstFrame(offline);
    await press(shell(offline).next);
    await expect(shell(offline).state).toHaveAttribute('data-step', 'shadow');
    // The worker also stores the diagram and argument of a lesson that has never been opened online.
    await offline.goto(`${base}#presentation=sections`);
    await expect(shell(offline).question).toHaveText(sectionTitle);
    await finishSectionOpening(offline);
    await expect(offline.locator('.present__diagram-annotations').getByText('P', { exact: true })).toBeVisible();
    await press(shell(offline).next);
    await expectHolding(offline, 'triangle');
    await press(shell(offline).next);
    await expectAtRest(offline, 'triangle');
    await expect(shell(offline).answer).not.toBeEmpty();
  });
});

const classroomLessons = [
  { id: 'sections', step: 'open-cut', drag: [-90, 90], figures: ['P', 'Q', 'R'] },
  { id: 'angles', step: 'oblique-cut', drag: [90, -80], figures: ['S', 'M', 'O'] },
  { id: 'distances', step: 'open', drag: [100, 40], figures: ['A', 'D', 'M'] },
  { id: 'volume', step: 'opening-cut', drag: [10, 75], figures: ['S', 'M', 'N'] },
  { id: 'paths', step: 'fold-back', drag: [100, 0], figures: ['P', 'Q', 'M'] },
  { id: 'coordinates', step: 'try-rulers', drag: [75, 15], figures: ['M', 'A', 'C'] },
] as const;

/** Check the classroom evidence on both sides of the public Check button. */
async function expectMainPrediction(page: Page, topic: string, step: string, revealed: boolean): Promise<void> {
  const labels = page.locator('.present__diagram-annotations');
  if (topic === 'paths' && step === 'five-faces') {
    const five = page.locator('[data-row="five"]');
    if (revealed) await expect(five.locator('.present__diagram-reading')).toHaveText('40');
    else await expect(five).toBeHidden();
  }
  if (topic === 'distances' && (step === 'construct' || step === 'common-perpendicular')) {
    await expect(labels.getByText('b′', { exact: true }).first()).toBeVisible();
    const intersection = labels.getByText('M', { exact: true }).first();
    const top = labels.getByText('N', { exact: true }).first();
    if (revealed || step === 'common-perpendicular') await expect(intersection).toBeVisible();
    else await expect(intersection).toBeHidden();
    if (revealed && step === 'common-perpendicular') await expect(top).toBeVisible();
    else await expect(top).toBeHidden();
  }
  if (topic === 'angles' && step === 'skew-lines') {
    await expect(labels.getByText('45°', { exact: true })).toHaveCount(revealed ? 2 : 0);
  }
  if (topic === 'coordinates' && step === 'restore-frame') {
    const pair = page.locator('[data-row="pair"]');
    const point = page.locator('[data-row="pointC"]');
    await expect(page.locator('[data-row="targetPlane"] .present__diagram-reading')).toHaveText('(ABC′)');
    if (revealed) {
      await expect(labels.getByText('O = M', { exact: true }).first()).toBeVisible();
      await expect(pair.locator('.present__diagram-reading')).toHaveText(/Ox.*AB.*Oy.*MC/u);
      await expect(point).toBeVisible();
    } else {
      await expect(labels.getByText('ABC′', { exact: true })).toBeVisible();
      await expect(page.locator('.present__rail [data-row]:not([hidden])')).toHaveCount(3);
      await expect(labels.getByText(/^(?:[xyzO]|O = M)$/u)).toHaveCount(0);
      await expect(pair).toBeHidden();
      await expect(point).toBeHidden();
    }
  }
}

async function playDiagramStep(page: Page, topic: string, step: Step, board: boolean): Promise<boolean> {
  const { state, next, question, answer } = shell(page, (source) => localWords(source, board));
  await press(next);
  await expect(state).toHaveAttribute('data-step', step.id);
  await expect(state).toHaveAttribute('data-entry', 'false');
  let asked = step.question;
  let released = false;
  for (const action of step.actions) {
    if (action.kind === 'ask') asked = action.text ?? step.question;
    if (action.kind !== 'hold') continue;
    await expectHolding(page, step.id);
    await expect(question).toHaveText(localWords(asked, board));
    await expect(next).toHaveText(localWords('Проверить', board));
    await expect(answer).toHaveText(localWords(action.text, board));
    if (!action.interactive) await expect(page.locator('.present__diagram-handle, .present__choice')).toHaveCount(0);
    await expectMainPrediction(page, topic, step.id, false);
    await expectDiagramCaptionsToFit(page);
    await press(next);
    await expect(state).toHaveAttribute('data-holding', 'false');
    released = true;
  }
  // Let the demonstration arrive at rest by itself. A Skip pressed as it ends
  // becomes Next and can carry the class into another step.
  await expectAtRest(page, step.id);
  await expectMainPrediction(page, topic, step.id, true);
  return released;
}

/** The displayed result of a hand choice, including paint, labels and readings. */
async function diagramRest(page: Page) {
  const root = page.locator('.present');
  const ink = await root.locator('canvas').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  return {
    bitmap: createHash('sha256').update(ink).digest('hex'),
    question: await shell(page).question.innerText(),
    answer: await shell(page).answer.innerText(),
    annotations: await root.locator('.present__diagram-annotations').innerText(),
    measurements: await root.locator('.present__rail').innerText(),
    choices: await root
      .locator('.present__choice')
      .evaluateAll((buttons) => buttons.map((button) => [button.textContent, button.getAttribute('aria-pressed')])),
  };
}

const localWords = (source: string, board: boolean) => (board ? catalog[source] : source);

async function expectLastBranchAnswer(page: Page, branch: Branch, board: boolean) {
  const last = branch.actions.flatMap((action) => (action.kind === 'say' && action.text ? [action.text] : [])).at(-1);
  if (!last) throw new Error(`No concluding answer in ${branch.label}`);
  await expect(shell(page).answer).toHaveText(localWords(last, board), WHOLE_STEP);
  await expect(shell(page).answer).toHaveCSS('opacity', '1', WHOLE_STEP);
  await expect(shell(page).next).toBeHidden();
  await expectDiagramCaptionsToFit(page);
}

function sidePath(page: Page, board: boolean, side: Branch) {
  const { state, question, next } = shell(page);
  const root = page.locator('.present');
  const back = root.getByRole('button', { name: board ? 'Return' : 'Вернуться', exact: true });
  const branch = root.locator('.present__branches').getByRole('button', { name: localWords(side.label, board), exact: true });
  const check = async (interactive = false) => {
    await expect(state).toHaveAttribute('data-holding', 'true', WHOLE_STEP);
    await expect(state).toHaveAttribute('data-rest', 'false');
    await expect(question).not.toBeEmpty();
    await expect(question).toHaveCSS('opacity', '1');
    await expect(root.locator('.present__answer--waiting')).not.toBeEmpty();
    await expect(next).toHaveText(board ? 'Check' : 'Проверить');
    await expect(back).toBeVisible();
    if (!interactive) await expect(root.locator('.present__diagram-handle, .present__choice')).toHaveCount(0);
    await expectDiagramCaptionsToFit(page);
  };
  return { root, branch, back, next, check };
}

async function exercisePathProof(page: Page, parent: string, id: string, side: Branch, board: boolean) {
  const { root, branch, back, next, check } = sidePath(page, board, side);
  const labels = root.locator('.present__diagram-annotations');
  if (id === 'count') {
    const before = await diagramRest(page);
    await press(branch);
    await check(true);
    await expect(root.locator('.present__choice')).not.toHaveCount(0);
    await expect(labels).not.toContainText('1600', { useInnerText: true });
    await press(next);
    await expect(labels).toContainText('1600', { useInnerText: true });
    await expectLastBranchAnswer(page, side, board);
    await press(back);
    await expectAtRest(page, parent);
    await expect.poll(() => diagramRest(page)).toEqual(before);
    return;
  }

  // The parent must survive both exits at a height chosen by hand.
  const height = root.locator('[data-row="height"] .present__diagram-reading');
  const before = await height.innerText();
  await dragDiagramHandle(page, root.locator('.present__diagram-handle').first(), 0, -65);
  await expect(height).not.toHaveText(before);
  const held = await diagramRest(page);
  const fractions = [/78\s*[\/⁄]\s*49/, /78\s*[\/⁄]\s*25/];
  await press(branch);
  await check();
  for (const fraction of fractions) await expect(root).not.toContainText(fraction, { useInnerText: true });
  const tier = root.getByRole('button', { name: /^(Simple graphics|Full graphics|Простая графика|Полная графика)$/ });
  for (const wanted of ['low', 'full']) {
    await press(tier);
    await expect(shell(page).state).toHaveAttribute('data-tier', wanted);
    await check();
    for (const fraction of fractions) await expect(root).not.toContainText(fraction, { useInnerText: true });
  }
  // The animated reveal has begun, and the next equation has not yet been offered.
  await press(next);
  await expect(shell(page).state).toHaveAttribute('data-holding', 'false');
  await press(back);
  await expectAtRest(page, parent);
  await expect.poll(() => diagramRest(page)).toEqual(held);

  await press(branch);
  await check();
  // A quick second tap on Check cannot release the second question as well.
  await expect(next).toBeEnabled();
  const hit = (await next.boundingBox())!;
  const x = hit.x + hit.width / 2,
    y = hit.y + hit.height / 2;
  if (board) {
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
  } else await page.mouse.dblclick(x, y);
  await expect(root).toContainText(fractions[0], { useInnerText: true });
  await check();
  await expect(root).not.toContainText(fractions[1], { useInnerText: true });
  await press(next);
  for (const fraction of fractions) await expect(root).toContainText(fraction, { useInnerText: true });
  await expectLastBranchAnswer(page, side, board);
  await press(back);
  await expectAtRest(page, parent);
  await expect.poll(() => diagramRest(page)).toEqual(held);
}

async function exerciseSectionProof(page: Page, parent: string, id: string, side: Branch, board: boolean) {
  const { root, branch, back, next, check } = sidePath(page, board, side);
  const shape = root.locator('[data-row="shape"] .present__diagram-reading');
  const sides = root.locator('[data-row="sides"]');
  const before = await diagramRest(page);
  const neutral = await branch.innerText();
  await press(branch);
  if (id === 'contacts') {
    for (const word of board ? ['Point', 'Segment', 'Square'] : ['Точка', 'Отрезок', 'Квадрат']) {
      await expect(shape).toHaveText(word, WHOLE_STEP);
      await check();
      await press(next);
    }
  } else {
    await check();
    await expect(sides).toBeHidden();
    await expect(shape).not.toBeVisible();
    await press(next);
    await expect(shape).toHaveText(board ? 'Triangle' : 'Треугольник', WHOLE_STEP);
    await expect(sides.locator('.present__diagram-reading')).toHaveText('3');
  }
  await expectLastBranchAnswer(page, side, board);
  await press(back);
  // An animated return may cross earlier hold times, but never re-asks those questions.
  if (side.returnMode !== 'direct') await expect(shell(page).question).toHaveText(neutral);
  await expect(root.locator('.present__answer--waiting')).toHaveCount(0);
  await expectAtRest(page, parent);
  await expect.poll(() => diagramRest(page)).toEqual(before);
}

async function exerciseDiagramBranch(page: Page, step: Step, side: Branch, board: boolean): Promise<void> {
  const { root, branch, back, next, check } = sidePath(page, board, side);
  const before = await diagramRest(page);
  await press(branch);
  await expect(back).toBeVisible();
  await expect(shell(page).question).not.toHaveText(before.question, WHOLE_STEP);
  let asked = side.question;
  for (const action of side.actions) {
    if (action.kind === 'ask') asked = action.text ?? side.question;
    if (action.kind !== 'hold') continue;
    await check(action.interactive);
    await expect(shell(page).question).toHaveText(localWords(asked, board));
    await expect(root.locator('.present__answer--waiting')).toHaveText(localWords(action.text, board));
    await press(next);
    await expect(shell(page).state).toHaveAttribute('data-holding', 'false');
  }
  await expectLastBranchAnswer(page, side, board);
  await press(back);
  await expectAtRest(page, step.id);
  await expect.poll(() => diagramRest(page)).toEqual(before);
}

async function expectDiagramEntry(page: Page, step: Step, button: Locator, board: boolean): Promise<void> {
  const { state, question, answer, next, back, workspace } = shell(page, (source) => localWords(source, board));
  await expect(button).toHaveAttribute('aria-current', 'step');
  await expect(state).toHaveAttribute('data-step', step.id);
  await expect(state).toHaveAttribute('data-entry', 'true');
  await expect(state).toHaveAttribute('data-rest', 'false');
  await expect(state).toHaveAttribute('data-holding', 'false');
  await expect(question).toHaveText(localWords(step.question, board));
  await expect(answer).toBeEmpty();
  await expect(page.locator('.present__diagram-handle, .present__choice, .present__branches button')).toHaveCount(0);
  await expect(back).toBeHidden();
  await expect(workspace).toBeHidden();
  await expect(next).toHaveText(localWords('Дальше', board));
  await expectDiagramCaptionsToFit(page);
}

for (const lesson of classroomLessons) {
  test(`the ${lesson.id} lesson can be taught through its draggable diagram, parts, side paths and workspace`, async ({ page }) => {
    test.setTimeout(Math.max(test.info().timeout, 240_000));
    const topic = (await loadPresentation(lesson.id))?.topic;
    if (!topic) throw new Error(`Missing presentation: ${lesson.id}`);
    const board = test.info().project.name === 'board';
    const language = board ? 'en' : 'ru';
    const word = (source: string) => localWords(source, board);
    const root = page.locator('.present');
    const { leave, next, workspace } = shell(page, word);

    await page.setViewportSize(board ? { width: 1280, height: 960 } : { width: 1680, height: 1000 });
    await page.goto(`/?lang=${language}&low=0#presentation=${lesson.id}`);
    await expect(leave).toBeInViewport();
    const scripts = await loadedScripts(page);
    expect(scripts.filter((path) => path.includes('/present-topic-'))).toHaveLength(1);
    expect(scripts.some((path) => path.includes(`/present-topic-${lesson.id}-`))).toBe(true);

    if (topic.guide) {
      const guide = root.getByRole('button', { name: word('О занятии'), exact: true });
      await expect(guide).toBeInViewport();
      expect((await guide.boundingBox())!.height).toBeGreaterThanOrEqual(40);
      await press(guide);
      await expect(guide).toHaveAttribute('aria-expanded', 'true');
      for (const source of ['Что нужно знать', topic.guide.prerequisites, 'Чему научимся', topic.guide.outcomes]) {
        await expect(root.getByText(word(source), { exact: true })).toBeVisible();
      }
      await press(guide);
      await expect(guide).toHaveAttribute('aria-expanded', 'false');
    }

    const initialTheme = await root.getAttribute('class');
    const switchRoom = root.getByRole('button', { name: /^(?:Светлый класс|Тёмный класс|Lit room|Dark room)$/ });
    await press(switchRoom);
    await expect(root).not.toHaveAttribute('class', initialTheme!);
    const parts = root.getByRole('navigation', { name: word('Части презентации') });
    const partButton = (step: Step) => parts.getByRole('button', { name: word(topic.parts[step.part]), exact: true });
    let triedGrip = false;
    let released = false;
    const visitedBranches = new Set<string>();
    let verifiedReentry = false;
    for (const [index, step] of topic.steps.entries()) {
      const here = step.id;
      if (step.entry) {
        const button = partButton(step);
        await expect(button).toBeInViewport();
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(40);
        if (index > 0) await press(button);
        await expectDiagramEntry(page, step, button, board);

        const earlier = topic.steps.find((candidate) => candidate.entry && candidate.part !== step.part);
        if (index > 0 && earlier && !verifiedReentry) {
          await nextFrames(page, 2);
          const preview = await diagramRest(page);
          await press(partButton(earlier));
          await expectDiagramEntry(page, earlier, partButton(earlier), board);
          await press(button);
          await expectDiagramEntry(page, step, button, board);
          await expect.poll(() => diagramRest(page)).toEqual(preview);
          verifiedReentry = true;
        }
      }

      if (index > 0 || step.entry) {
        released = (await playDiagramStep(page, lesson.id, step, board)) || released;
      } else {
        await expectAtRest(page, here);
      }
      await expectDiagramCaptionsToFit(page);
      if (board) await expect(root).not.toContainText(/[А-Яа-яЁё]/);
      if (here === lesson.step) {
        const handles = root.locator('.present__diagram-handle');
        await expect(handles).toHaveCount(lesson.id === 'distances' ? 2 : 1);
        await expect(root.locator('.present__diagram-instruction')).toBeVisible();
        await dragDiagramHandle(page, handles.first(), lesson.drag[0], lesson.drag[1]);
        if (lesson.id === 'distances') await dragDiagramHandle(page, handles.nth(1), -75, 18);
        triedGrip = true;
      }
      if (lesson.id === 'coordinates' && here === 'try-rulers') {
        const direction = root.locator('[data-row="axisDirection"]');
        await expect(direction.locator('.present__row-name')).toHaveText(word('Направление оси z'));
        await expect(direction.locator('.present__diagram-reading')).toHaveText('z ∥ CC′, CC′ ⟂ (ABC)');
      }
      if (lesson.id === 'coordinates' && here === 'rotate') {
        const grips = root.locator('.present__diagram-handle');
        await expect(grips).toHaveCount(2);
        const point = root.locator('[data-row="pointC"] .present__diagram-reading');
        const original = await point.innerText();
        await dragDiagramHandle(page, grips.first(), 52, 35);
        await expect(point).not.toHaveText(original);
        const vector = root.locator('[data-row="difference"] .present__diagram-reading');
        const parallelFrame = await vector.innerText();
        await dragDiagramHandle(page, grips.nth(1), -48, -55);
        await expect(vector).not.toHaveText(parallelFrame);
      }
      for (const id of step.branches ?? []) {
        const side = topic.branches[id];
        if (lesson.id === 'paths' && (id === 'count' || id === 'thresholds')) {
          await exercisePathProof(page, here, id, side, board);
        } else if (lesson.id === 'sections' && (id === 'contacts' || id === 'corner')) {
          await exerciseSectionProof(page, here, id, side, board);
        } else {
          await exerciseDiagramBranch(page, step, side, board);
        }
        visitedBranches.add(id);
      }
      if (step.end) {
        await expect(next).toBeHidden();
        await expect(workspace).toBeInViewport({ ratio: 1 });
      }
    }
    expect({ triedGrip, released }).toEqual({ triedGrip: true, released: true });
    expect([...visitedBranches].sort()).toEqual(Object.keys(topic.branches).sort());
    if (topic.steps.filter((step) => step.entry).length > 1) expect(verifiedReentry).toBe(true);
    await expect(leave).toBeVisible();
    await expect(workspace).toBeInViewport({ ratio: 1 });
    await expect(workspace).toHaveAttribute('href', /^#s=/);
    await press(workspace);
    await waitForScene(page, true, lesson.figures);
    await expect(root).toHaveCount(0);
  });
}
