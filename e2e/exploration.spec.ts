import {
  openWorkPanel,
  chooseWalkthroughAction,
  nextFrames,
  openDocumentState,
  useCoarsePointer,
  waitForScene,
  waitForStoredWork,
} from './helpers';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { templateScene } from '../src/test/scenes';
import { nativeProgressState } from '../src/app/solutionProgress.native.testSupport';
import { progressTask } from '../src/app/solutionProgress.testSupport';

const card = (page: Page) => page.getByTestId('exploration');
/** The steps written down so far, in order. */
const steps = (page: Page) => card(page).locator('.exploration__steps > li');
let diagnostics: string[] = [];
test.beforeEach(async ({ page }) => {
  diagnostics = [];
  page.on('pageerror', (error) => diagnostics.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') diagnostics.push(`${message.type()}: ${message.text()}`);
  });
});
test.afterEach(async ({ page }, info) => {
  const profile = await page
    .evaluate(() => ({
      viewport: { width: innerWidth, height: innerHeight },
      deviceScaleFactor: devicePixelRatio,
      coarse: matchMedia('(pointer: coarse)').matches,
      hover: matchMedia('(hover: hover)').matches,
      zoom: visualViewport?.scale,
      userAgent: navigator.userAgent,
    }))
    .catch(() => null);
  await info.attach('browser-diagnostics', { body: JSON.stringify({ profile, diagnostics }, null, 2), contentType: 'application/json' });
  expect(diagnostics.filter((line) => line.startsWith('error:') || line.startsWith('pageerror:'))).toEqual([]);
});

async function press(button: Locator, touch = false): Promise<void> {
  await expect(button).toBeEnabled({ timeout: 60_000 });
  if (touch) await button.tap();
  else await button.click();
}
async function prepare(page: Page, locale: 'ru' | 'en' = 'ru', touch = false): Promise<void> {
  await page.goto(`/?lang=${locale}`);
  await waitForScene(page);
  await openDocumentState(page, progressTask(), locale);
  await openWorkPanel(page, 'problem');
  await press(page.getByRole('button', { name: locale === 'ru' ? 'Исследовать решение' : 'Explore the solution', exact: true }), touch);
  await expect(card(page).locator('.exploration__move .btn--primary, .exploration__way-head').first()).toBeVisible({ timeout: 60_000 });
}
/** One decision of the class: open the first way when none is open, then press its button. */
async function advance(page: Page, touch = false): Promise<void> {
  const panel = card(page).locator('.exploration__move');
  if ((await panel.locator('.btn--primary').count()) === 0) await press(panel.locator('.exploration__way-head').first(), touch);
  await press(panel.locator('.btn--primary').first(), touch);
  await nextFrames(page);
}
/** Follows the first way of each goal until the given number of steps is written down. */
async function performUntil(page: Page, count: number, touch = false): Promise<number> {
  for (let step = 0; step < 60 && (await steps(page).count()) < count; step += 1) await advance(page, touch);
  await expect(steps(page).first()).toBeVisible({ timeout: 60_000 });
  await expect(card(page).locator('.exploration__step.is-latest .katex-mathml annotation').first()).toBeAttached();
  return steps(page).count();
}
/** Steps back until the path is empty again. */
async function stepBackToRoot(page: Page, locale: 'ru' | 'en' = 'ru'): Promise<void> {
  const back = card(page).getByRole('button', { name: locale === 'ru' ? '‹ Шаг назад' : '‹ Step back', exact: true });
  for (let turn = 0; turn < 120; turn += 1) {
    // A reply may remove the last back button after its disabled pending state.
    await expect.poll(async () => (await back.count()) === 0 || (await back.isEnabled()), { timeout: 60_000 }).toBe(true);
    if ((await back.count()) === 0) break;
    await press(back);
    await expect(card(page).locator('.exploration__move')).toHaveAttribute('aria-busy', 'false', { timeout: 60_000 });
  }
  await expect(back).toHaveCount(0);
}

test.use({ viewport: { width: 1920, height: 1080 } });

async function finishPath(page: Page): Promise<void> {
  await press(card(page).getByRole('button', { name: 'Досказать решение', exact: true }));
  await press(page.getByRole('dialog').getByRole('button', { name: 'Завершить этот путь', exact: true }));
  await expect(card(page).locator('.exploration__end')).toBeVisible({ timeout: 60_000 });
  await expect(card(page).locator('.exploration__end .katex-mathml annotation').first()).toBeAttached({ timeout: 60_000 });
}

test('stepping back, finishing the path separately and reloading keep the chosen argument', async ({ page }) => {
  test.setTimeout(180_000);
  await prepare(page);
  await expect(steps(page)).toHaveCount(0); // Choosing ways proves nothing.
  await performUntil(page, 1);
  await stepBackToRoot(page);
  await expect(steps(page)).toHaveCount(0);
  await expect(card(page).locator('.exploration__move .btn--primary, .exploration__way-head').first()).toBeVisible();
  const proved = await performUntil(page, 1);
  await finishPath(page);
  await expect(steps(page)).toHaveCount(proved); // Completion cannot rewrite the explored prefix.
  await press(card(page).getByRole('button', { name: 'Сделать решением урока', exact: true }));
  const walkthrough = page.getByTestId('walkthrough');
  await expect(walkthrough).toBeVisible();
  await expect(walkthrough.locator('.step.is-current')).toHaveCount(0);
  await expect(walkthrough.getByRole('button', { name: 'Показать ответ', exact: true })).toBeVisible();
  await chooseWalkthroughAction(page, 'Вернуться к исследованию', { exact: true });
  await expect(steps(page)).toHaveCount(proved);
  await press(card(page).getByRole('button', { name: 'Продолжить исследование с этого шага', exact: true }));
  await finishPath(page);
  await press(card(page).getByRole('button', { name: 'Сделать решением урока', exact: true }));
  await press(walkthrough.getByRole('button', { name: 'Показать первый шаг', exact: true }));
  await press(walkthrough.getByRole('button', { name: 'Показать ответ', exact: true }));
  await expect(walkthrough.getByRole('checkbox', { name: 'Следить за ответом', exact: true })).toBeDisabled();
  await waitForStoredWork(page);
  await page.screenshot({ path: test.info().outputPath('selected-walkthrough.png') });
  await page.reload();
  await waitForScene(page, false, ['A', 'B', 'C', 'D', 'P', 'Q']);
  await expect(walkthrough).toBeVisible({ timeout: 60_000 });
  await expect(walkthrough.locator('.step.is-current')).toHaveCount(1);
  await expect(walkthrough.getByRole('button', { name: 'Скрыть ответ', exact: true })).toBeVisible();
  await chooseWalkthroughAction(page, 'Вернуться к исследованию', { exact: true });
  await expect(steps(page).first()).toBeVisible({ timeout: 60_000 });
  await stepBackToRoot(page);
  await expect(steps(page)).toHaveCount(0);
  await press(card(page).getByRole('button', { name: 'Вернуться к задаче', exact: true }));
  // The problem panel was not open when the exploration closed, so focus returns to its tab.
  await expect(page.getByRole('tab', { name: 'Задача', exact: true })).toBeFocused();
  await press(page.locator('.exploration-entry'));
  await expect(steps(page)).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('revised-root.png') });
});

test('English path exposes only performed facts and keeps the same session through camera rotation', async ({ page }) => {
  test.setTimeout(180_000);
  await prepare(page, 'en');
  await expect(steps(page)).toHaveCount(0);
  for (let step = 0; step < 80 && !(await card(page).locator('.exploration__end').count()); step += 1) await advance(page);
  // A proved root completes by itself and shows its answer.
  await expect(card(page).locator('.exploration__end')).toBeVisible();
  await expect(card(page).getByRole('button', { name: "Use as the lesson's solution", exact: true })).toBeEnabled({ timeout: 60_000 });
  const count = await steps(page).count();
  expect(count).toBeGreaterThanOrEqual(2);
  const history = await card(page).locator('.exploration__steps').textContent();
  const canvas = page.locator('.viewport canvas');
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.55, { steps: 8 });
  await page.mouse.up();
  await nextFrames(page);
  await expect(card(page).locator('.exploration__steps')).toHaveText(history!);
  await expect(steps(page)).toHaveCount(count);
  await expect(card(page).locator('.katex-error')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('english-direct-path.png') });
});

test('a fork is previewed, chosen, stepped back from, revisited on the map and finished with the answer shown', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/?lang=ru');
  await waitForScene(page);
  // The section-area problem offers several ways at its root, so the fork is there without a long search.
  await openDocumentState(page, nativeProgressState(), 'ru');
  await openWorkPanel(page, 'problem');
  await press(page.getByRole('button', { name: 'Исследовать решение', exact: true }));
  const ways = card(page).locator('.exploration__way');
  const continuation = card(page).getByRole('button', { name: 'Искать дальше', exact: true });
  if (await continuation.count()) await press(continuation);
  await expect.poll(() => ways.count(), { timeout: 90_000 }).toBeGreaterThanOrEqual(2);
  await expect(card(page).locator('.exploration__move .btn--primary')).toHaveCount(0);
  const question = (await card(page).locator('.exploration__move h3').textContent())!;
  const before = Number(await page.locator('.workspace').getAttribute('data-solution-cues'));
  await ways.nth(1).locator('.exploration__way-head').click();
  await expect(ways.nth(1).locator('.exploration__way-head')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.workspace')).not.toHaveAttribute('data-solution-cues', String(before));
  for (const target of [ways.locator('.exploration__way-head'), card(page).locator('.segmented__item')])
    for (const control of await target.all()) expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await press(ways.nth(1).locator('.btn--primary'));
  await expect(card(page).locator('.exploration__move h3')).not.toHaveText(question);
  await press(card(page).getByRole('button', { name: '‹ Шаг назад', exact: true }));
  await expect.poll(() => ways.count(), { timeout: 30_000 }).toBeGreaterThanOrEqual(2);
  await ways.nth(0).locator('.exploration__way-head').click();
  await press(ways.nth(0).locator('.btn--primary'));
  await press(card(page).getByRole('button', { name: 'Схема', exact: true }));
  const outline = card(page).locator('.exploration__outline');
  await expect(outline).toBeVisible();
  await expect(outline.locator('.exploration__progress')).toContainText('Доказано 0 из');
  for (const row of await outline.locator('button.exploration__node-row').all())
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await outline.locator('button.exploration__node-row').first().click();
  await press(outline.getByRole('button', { name: 'Другой способ здесь', exact: true }));
  await expect(outline).toHaveCount(0);
  await expect.poll(() => ways.count(), { timeout: 30_000 }).toBeGreaterThanOrEqual(2);
  await performUntil(page, 1);
  await finishPath(page);
  await expect(card(page).getByRole('button', { name: 'Сделать решением урока', exact: true })).toBeEnabled({ timeout: 60_000 });
  const written = await steps(page).count();
  expect(written).toBeGreaterThanOrEqual(2);
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page, false, ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1']);
  await expect(card(page)).toBeVisible({ timeout: 60_000 });
  await expect(steps(page)).toHaveCount(written, { timeout: 90_000 });
  await expect(card(page).getByRole('button', { name: 'Запись', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('a demanded construction becomes a checked lesson argument and survives reload', async ({ page }) => {
  test.setTimeout(Math.max(test.info().timeout, 240_000));
  const state = {
    ...progressTask(),
    scene: templateScene('cube', { a: '6' }),
    templateId: 'cube',
    templateParams: { a: '6' },
    taskKind: 'distance-point-plane' as const,
    slots: { point: ['A'], plane: ['B', 'D', 'A1'] },
  };
  await page.goto('/?lang=ru');
  await waitForScene(page);
  await openDocumentState(page, state);
  await openWorkPanel(page, 'problem');
  await press(page.getByRole('button', { name: 'Исследовать решение', exact: true }));
  await press(card(page).getByRole('button', { name: 'Искать дальше', exact: true }));
  // The search offers the perpendicularity criterion, which demands the midpoint M of AC.
  const normal = card(page).locator('.exploration__way').filter({ hasText: 'по признаку перпендикулярности прямой и плоскости' }).first();
  await expect(normal).toBeVisible({ timeout: 120_000 });
  await press(normal.locator('.exploration__way-head'));
  await press(normal.locator('.btn--primary'));
  await performUntil(page, 1);
  await expect(steps(page).first()).toContainText('M');
  await finishPath(page);
  await press(card(page).getByRole('button', { name: 'Сделать решением урока', exact: true }));
  const walkthrough = page.getByTestId('walkthrough');
  await press(walkthrough.getByRole('button', { name: 'Показать первый шаг', exact: true }));
  await press(walkthrough.getByRole('button', { name: 'Показать ответ', exact: true }));
  await expect(walkthrough.locator('.katex-error')).toHaveCount(0);
  await waitForStoredWork(page);
  await page.screenshot({ path: test.info().outputPath('normal-construction-lesson.png') });
  await page.reload();
  await waitForScene(page, false, ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1']);
  await expect(walkthrough).toBeVisible({ timeout: 90_000 });
  await expect(walkthrough.getByRole('button', { name: 'Скрыть ответ', exact: true })).toBeVisible({ timeout: 90_000 });
  await expect(walkthrough.locator('.step.is-current')).toHaveCount(1);
  await page.screenshot({ path: test.info().outputPath('normal-construction-reloaded.png') });
});

test.describe('classroom board', () => {
  test.use({ hasTouch: true, deviceScaleFactor: 2 });
  test('keeps a dark exploration path usable by touch, with large controls and a checked reload', async ({ page }) => {
    await useCoarsePointer(page);
    await prepare(page, 'ru', true);
    const moreTrigger = page.locator('.topbar').getByRole('button', { name: 'Ещё', exact: true });
    await moreTrigger.tap();
    const more = page.locator('.topbar__panel');
    await more.getByRole('group', { name: 'Тема оформления' }).getByRole('button', { name: 'Тёмная', exact: true }).tap();
    await moreTrigger.tap();
    const proved = await performUntil(page, 1, true);
    const cues = await page.locator('.workspace').getAttribute('data-solution-cues');
    await card(page).getByRole('button', { name: 'Свернуть', exact: true }).tap();
    await expect(card(page)).toBeHidden();
    await expect(page.locator('.exploration-remote')).toBeVisible();
    await expect(page.locator('.workspace')).toHaveAttribute('data-solution-cues', cues!);
    await page.screenshot({ path: test.info().outputPath('board-dark-folded-prefix.png') });
    await page.getByRole('button', { name: 'Развернуть исследование', exact: true }).tap();
    await expect(steps(page)).toHaveCount(proved);
    await expect(page.locator('.workspace')).toHaveAttribute('data-solution-cues', cues!);
    for (const control of await card(page).locator('button:visible, summary:visible').all()) {
      const box = await control.boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(48);
      expect(box!.height).toBeGreaterThanOrEqual(48);
    }
    await waitForStoredWork(page);
    await page.reload();
    await waitForScene(page, false, ['A', 'B', 'C', 'D', 'P', 'Q']);
    await expect(card(page)).toBeVisible({ timeout: 60_000 });
    await expect(steps(page)).toHaveCount(proved, { timeout: 60_000 });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.screenshot({ path: test.info().outputPath('board-dark-checked-prefix.png') });
  });
});
