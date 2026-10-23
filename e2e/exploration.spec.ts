import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { progressTask } from '../src/app/solutionProgress.testSupport';
import { nextFrames, openDocumentState, useCoarsePointer, waitForScene, waitForStoredWork } from './helpers';

const card = (page: Page) => page.getByTestId('exploration');
const known = (page: Page) => card(page).locator('.exploration__known li');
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
  await press(page.getByRole('button', { name: locale === 'ru' ? 'Исследовать решение' : 'Explore the solution', exact: true }), touch);
  await expect(card(page).locator('.exploration__choice')).toHaveCount(2, { timeout: 60_000 });
}
async function apply(page: Page, touch = false): Promise<void> {
  await press(card(page).locator('.exploration__footer > .btn--primary'), touch);
}
async function ratioHost(page: Page, heron = false, touch = false): Promise<void> {
  await press(
    card(page)
      .locator('.exploration__choice')
      .filter({ hasText: /Отношение площадей APQ|Area ratio of APQ/ }),
    touch,
  );
  await apply(page, touch); // Commit the root goal; no area is proved.
  await expect(known(page)).toHaveCount(0);
  await apply(page, touch); // Commit the ABQ area obligation.
  await expect(known(page)).toHaveCount(0);
  const local = card(page)
    .locator('.exploration__choice')
    .filter({ hasText: heron ? /Герона|Heron/ : /равностороннего|Equilateral/ });
  await press(local, touch);
  await apply(page, touch); // Choose the theorem for ABC.
  await expect(known(page)).toHaveCount(0);
  await expect(card(page).locator('.exploration__active-proof')).toHaveCount(0);
  await apply(page, touch); // Perform the checked area calculation.
  await expect(known(page)).toHaveCount(1);
  await expect(card(page).locator('.exploration__active-proof .katex-mathml annotation')).not.toHaveCount(0);
}

test.use({ viewport: { width: 1920, height: 1080 } });

test('local revision preserves the enclosing strategy, completion stays separate, and the chosen argument survives reload', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await prepare(page);
  await ratioHost(page);
  await apply(page); // ABQ, after its host area is known.
  await expect(known(page)).toHaveCount(2);
  const local = card(page).locator('.exploration__event').filter({ hasText: 'Формула площади равностороннего треугольника ABC' });
  await press(local.getByRole('button', { name: 'Пересмотреть этот выбор', exact: true }));
  await expect(known(page)).toHaveCount(0);
  await expect(card(page).locator('.exploration__event')).toHaveCount(2);
  await expect(card(page).locator('.exploration__history')).toContainText('Отношение площадей APQ');
  await press(card(page).locator('.exploration__choice').filter({ hasText: 'Формула Герона для треугольника ABC' }));
  await apply(page);
  await apply(page);
  await expect(known(page)).toHaveCount(1);
  await press(card(page).getByRole('button', { name: 'Завершить этот путь', exact: true }));
  await press(page.getByRole('dialog').getByRole('button', { name: 'Завершить этот путь', exact: true }));
  await expect(card(page).getByText('Выбранное решение готово к разбору', { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(known(page)).toHaveCount(1); // Completion cannot rewrite the explored prefix.
  await press(card(page).getByRole('button', { name: 'Открыть выбранный разбор', exact: true }));
  const walkthrough = page.getByTestId('walkthrough');
  await expect(walkthrough).toBeVisible();
  await expect(walkthrough.locator('.step.is-current')).toHaveCount(0);
  await expect(walkthrough.getByRole('button', { name: 'Показать ответ', exact: true })).toBeVisible();
  await press(walkthrough.getByRole('button', { name: 'Вернуться к исследованию', exact: true }));
  await expect(known(page)).toHaveCount(1);
  await press(card(page).getByRole('button', { name: 'Продолжить исследование с этого шага', exact: true }));
  await apply(page); // Resume exactly at ABC and establish ABQ without losing ABC.
  await expect(known(page)).toHaveCount(2);
  const ratioExplanation = (await card(page).locator('.exploration__active-proof .katex-mathml annotation').allTextContents()).join(' ');
  // The checked raw output writes BAQ, the same unoriented triangle as the goal ABQ.
  for (const object of ['BAQ', 'ABC', 'AQ', 'AC']) expect(ratioExplanation).toContain(object);
  await press(card(page).getByRole('button', { name: 'Завершить этот путь', exact: true }));
  await press(page.getByRole('dialog').getByRole('button', { name: 'Завершить этот путь', exact: true }));
  await press(card(page).getByRole('button', { name: 'Открыть выбранный разбор', exact: true }));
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
  await press(walkthrough.getByRole('button', { name: 'Вернуться к исследованию', exact: true }));
  await expect(known(page)).toHaveCount(2, { timeout: 60_000 });
  await expect(card(page).locator('.exploration__history')).toContainText('Формула Герона для треугольника ABC');
  await press(card(page).getByRole('button', { name: 'Изменить подход', exact: true }));
  await expect(known(page)).toHaveCount(0);
  await expect(card(page).locator('.exploration__choice')).toHaveCount(2);
  await press(card(page).getByRole('button', { name: 'Вернуться к задаче', exact: true }));
  await expect(page.locator('.exploration-entry')).toBeFocused();
  await press(page.locator('.exploration-entry'));
  await expect(known(page)).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('revised-root.png') });
});

test('English direct Heron exposes only performed facts and keeps the same session through camera rotation', async ({ page }) => {
  await prepare(page, 'en');
  await press(card(page).locator('.exploration__choice').filter({ hasText: "Heron's formula for triangle APQ" }));
  await apply(page);
  await expect(known(page)).toHaveCount(0);
  for (
    let step = 0;
    step < 16 && !(await card(page).getByRole('button', { name: 'Prepare the chosen walkthrough', exact: true }).count());
    step += 1
  ) {
    const before = await known(page).count();
    await apply(page);
    const count = await known(page).count();
    if (count > before && (count === 3 || count === 4)) {
      const tex = (await card(page).locator('.exploration__active-proof .katex-mathml annotation').allTextContents()).join(' ');
      expect(tex).toContain(count === 3 ? 'BQ' : 'QP');
      if (count === 4) expect(tex).toContain('BQ');
      await page.screenshot({ path: test.info().outputPath(count === 3 ? 'english-bq-step.png' : 'english-pq-step.png') });
    }
  }
  await expect(card(page).getByRole('button', { name: 'Prepare the chosen walkthrough', exact: true })).toBeVisible();
  const count = await known(page).count();
  expect(count).toBeGreaterThanOrEqual(5);
  const history = await card(page).locator('.exploration__history').textContent();
  const canvas = page.locator('.viewport canvas');
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.55, { steps: 8 });
  await page.mouse.up();
  await nextFrames(page);
  await expect(card(page).locator('.exploration__history')).toHaveText(history!);
  await expect(known(page)).toHaveCount(count);
  await expect(card(page).locator('.katex-error')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('english-direct-heron.png') });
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
    await ratioHost(page, false, true);
    const cues = await page.locator('.workspace').getAttribute('data-solution-cues');
    await card(page).getByRole('button', { name: 'Свернуть', exact: true }).tap();
    await expect(card(page)).toBeHidden();
    await expect(page.locator('.exploration-remote')).toBeVisible();
    await expect(page.locator('.workspace')).toHaveAttribute('data-solution-cues', cues!);
    await page.screenshot({ path: test.info().outputPath('board-dark-folded-prefix.png') });
    await page.getByRole('button', { name: 'Развернуть исследование', exact: true }).tap();
    await expect(known(page)).toHaveCount(1);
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
    await expect(known(page)).toHaveCount(1, { timeout: 60_000 });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.screenshot({ path: test.info().outputPath('board-dark-checked-prefix.png') });
  });
});
