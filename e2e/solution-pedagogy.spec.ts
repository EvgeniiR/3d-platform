import {
  chooseWalkthroughAction,
  openWorkPanel,
  chooseMethod,
  libraryButton,
  libraryDialog,
  nextFrames,
  stepsText,
  useCoarsePointer,
  waitForScene,
  waitForStoredWork,
  walkthroughEntry,
} from './helpers';
import type { Locator, Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { expect, test } from './fixtures';

async function press(target: Locator, touch: boolean): Promise<void> {
  if (touch) await target.tap();
  else await target.click();
}

/**
 * The formulas that run past their block, over every step in turn: only the step in focus is
 * written out on the card, so each row is pressed and its formulas are measured.
 */
async function overflowOfEveryStep(page: Page, touch: boolean): Promise<(string | null | undefined)[]> {
  const rows = page.locator('.walkthrough .steps > li > button.step');
  const overflow: (string | null | undefined)[] = [];
  for (let at = 0; at < (await rows.count()); at += 1) {
    await press(rows.nth(at).locator('.step__number'), touch);
    overflow.push(
      ...(await page
        .locator('.walkthrough__lines .formula--block')
        .evaluateAll((nodes) =>
          nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.querySelector('annotation')?.textContent),
        )),
    );
  }
  return overflow;
}

async function openTask(page: Page, title: string, touch: boolean): Promise<void> {
  await press(libraryButton(page), touch);
  const library = libraryDialog(page);
  await press(library.getByRole('tab', { name: 'Задачник', exact: true }), touch);
  await press(library.getByRole('button', { name: 'Готовые задачи', exact: true }), touch);
  const task = library.locator('.library-item').filter({ hasText: title });
  while ((await task.count()) === 0) {
    const before = await library.locator('.library-item').count();
    await expect(library.locator('.tasks-more')).toBeVisible();
    await library.locator('.tasks-sentinel').scrollIntoViewIfNeeded();
    await expect.poll(() => library.locator('.library-item').count()).toBeGreaterThan(before);
  }
  await press(task, touch);
  await press(library.getByRole('button', { name: 'Открыть копию', exact: true }), touch);
  const confirm = page.getByRole('dialog', { name: 'Открыть другую задачу?', exact: true });
  await expect.poll(async () => (await confirm.isVisible()) || !(await library.isVisible())).toBe(true);
  if (await confirm.isVisible()) await press(confirm.getByRole('button', { name: 'Открыть задачу', exact: true }), touch);
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveAttribute('placeholder', title);
  await openWorkPanel(page, 'problem');
  await page.waitForSelector('.viewport canvas');
}

for (const profile of [
  { name: 'desktop', touch: false, dpr: 1 },
  { name: 'board', touch: true, dpr: 2 },
])
  test.describe(`complete explanations on ${profile.name}`, () => {
    test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: profile.dpr, hasTouch: profile.touch });

    test('reads derived coordinates, a geometric section and two-pyramid volume without losing the drawing', async ({ page }, testInfo) => {
      test.setTimeout(180_000);
      const consoleMessages: string[] = [],
        pageErrors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error' || message.type() === 'warning') consoleMessages.push(`${message.type()}: ${message.text()}`);
      });
      page.on('pageerror', (error) => pageErrors.push(error.stack ?? error.message));
      if (profile.touch) await useCoarsePointer(page);
      await page.goto('/');
      await waitForScene(page, false);
      const welcome = page.getByRole('dialog', { name: 'Знакомство с площадкой' });
      if (await welcome.isVisible()) await press(welcome.getByRole('button', { name: 'Сразу к работе', exact: true }), profile.touch);
      for (const [id, title, method, checkpoint] of [
        ['midpoint', 'Куб: M — середина CC₁, угол между AM и BB₁', 'coordinate', 'Точка M'],
        ['section-coordinates', 'Куб: сечение через середины рёбер', 'coordinate', 'Пересечения с рёбрами'],
        ['prism-section', 'Шестиугольная призма: сечение через A₁B₁ и ED', 'traces', 'Площадь сечения'],
        ['octahedron', 'Октаэдр: объём двух пирамид', 'synthetic', 'объём многогранника ABCDSS₁'],
      ]) {
        await openTask(page, title, profile.touch);
        // A task answered by body formulas alone has no choice to open; every other one has the line.
        if (await page.getByRole('button', { name: /^Метод решения:/ }).isVisible()) await chooseMethod(page, method);
        else expect(method).toBe('coordinate');
        await press(walkthroughEntry(page), profile.touch);
        await press(page.getByRole('button', { name: 'Показать все шаги', exact: true }), profile.touch);
        await expect(page.locator('.step').first()).toBeVisible();
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        await expect(page.locator('.katex-error')).toHaveCount(0);
        expect(await overflowOfEveryStep(page, profile.touch), title).toEqual([]);
        // Only the focused step writes its text out, so the whole solution is read step by step.
        const written = await stepsText(page);
        if (id === 'midpoint') expect(written).toContain('середин');
        if (id === 'section-coordinates') expect(written).toContain('ребр');
        if (id === 'prism-section') {
          expect(written).not.toContain('Коллинеарные лучи A₁E и A₁E');
          expect(written).not.toContain('поэтому сечение — параллелограмм');
        }
        if (id === 'octahedron') expect(written).toContain('пирамид');
        await press(
          page
            .locator('.step')
            .filter({ has: page.locator('.step__title', { hasText: checkpoint }) })
            .first(),
          profile.touch,
        );
        await nextFrames(page);
        if (id === 'octahedron') await expect(page.locator('.scene-label--origin')).toBeHidden();
        await page.screenshot({ path: testInfo.outputPath(`${id}.png`) });
      }

      await waitForStoredWork(page);
      await page.reload();
      await page.waitForSelector('.viewport canvas');
      await expect(page.locator('.viewport-labels .scene-label__name')).toHaveCount(6);
      await expect(page.getByLabel('Название задачи', { exact: true })).toHaveAttribute('placeholder', 'Октаэдр: объём двух пирамид');
      // The walkthrough returns with every step shown, as the lesson left it, once the proof is checked again.
      await expect(page.getByTestId('walkthrough')).toBeVisible({ timeout: 60_000 });
      await expect(page.getByRole('button', { name: 'Все шаги показаны', exact: true })).toBeVisible();
      await press(page.locator('.step').filter({ hasText: 'объём многогранника ABCDSS₁' }), profile.touch);

      await expect(page.getByTestId('walkthrough')).toBeVisible();
      await expect(page.locator('.scene-label--origin')).toBeHidden();
      await nextFrames(page);
      await page.screenshot({ path: testInfo.outputPath('review.png') });
      await chooseWalkthroughAction(page, 'Вернуться к задаче', { exact: true, tap: profile.touch });
      await writeFile(testInfo.outputPath('page-diagnostics.json'), JSON.stringify({ consoleMessages, pageErrors }, null, 2));
      expect(pageErrors).toEqual([]);
    });

    test('reads trace definitions and compact coordinate derivations across figures', async ({ page }, testInfo) => {
      test.setTimeout(180_000);
      const pageErrors: string[] = [],
        consoleMessages: string[] = [];
      page.on('pageerror', (error) => pageErrors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error' || message.type() === 'warning')
          consoleMessages.push(`${message.type()}: ${message.text()} ${message.location().url}`);
      });
      if (profile.touch) await useCoarsePointer(page);
      await page.goto('/');
      await waitForScene(page, false);
      const welcome = page.getByRole('dialog', { name: 'Знакомство с площадкой' });
      if (await welcome.isVisible()) await press(welcome.getByRole('button', { name: 'Сразу к работе', exact: true }), profile.touch);
      for (const [id, title, method, checkpoint] of [
        ['trace-definition', 'Куб: площадь сечения через D₁ параллельно плоскости CEK', 'traces', 'M — середина отрезка BA₁'],
        ['section-side-pairs', 'Куб: вид сечения через середины трёх рёбер', 'coordinate', 'Стороны '],
        ['prism-coordinates', 'Двенадцатиугольная призма: площадь полной поверхности', 'coordinate', 'Координаты вершин основания'],
        ['cone-coordinates', 'Конус: сечение через середины образующих', 'coordinate', 'Радиус сечения из гомотетии'],
        ['sphere-coordinates', 'Шар: сечение на широте 30°', 'coordinate', 'Радиус сечения по широте'],
      ]) {
        await openTask(page, title, profile.touch);
        // A task answered by body formulas alone has no choice to open; every other one has the line.
        if (await page.getByRole('button', { name: /^Метод решения:/ }).isVisible()) await chooseMethod(page, method);
        else expect(method).toBe('coordinate');
        await press(walkthroughEntry(page), profile.touch);
        await press(page.getByRole('button', { name: 'Показать все шаги', exact: true }), profile.touch);
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        await expect(page.locator('.katex-error')).toHaveCount(0);
        expect(await overflowOfEveryStep(page, profile.touch), title).toEqual([]);
        const chosen = page
          .locator('.step')
          .filter({ has: page.locator('.step__title', { hasText: checkpoint }) })
          .first();
        await expect(chosen).toBeVisible();
        await press(chosen.locator('.step__number'), profile.touch);
        if (id === 'trace-definition') {
          // The line through M parallel to KE fixes the direction before its two intersections.
          await expect(page.locator('.walkthrough__lines')).toContainText('D_{1}M\\parallel KE');
          const headings = await page.locator('.step__title').allTextContents();
          expect(headings.findIndex((text) => text.includes(checkpoint))).toBeGreaterThanOrEqual(0);
          const intersections = headings.findIndex((text) => text.includes('Пересечения следа с двумя рёбрами'));
          expect(headings.findIndex((text) => text.includes(checkpoint))).toBeLessThan(intersections);
          await press(page.locator('.steps button.step .step__number').nth(intersections), profile.touch);
          const relation = page.locator('.walkthrough__lines .formula').first();
          await expect(relation.locator('annotation')).toContainText('P_{1}P_{2}\\parallel D_{1}P_{3}');
          const names = await relation.locator('[data-solution-ref]').allTextContents();
          expect(names.map((name) => name.replace(/\u200b/g, ''))).toEqual(expect.arrayContaining(['P1P2', 'D1P3']));
          await press(chosen.locator('.step__number'), profile.touch);
        }
        if (id === 'section-side-pairs') await expect(page.locator('.walkthrough__lines .formula--block')).toHaveCount(4);
        await nextFrames(page);
        await page.screenshot({ path: testInfo.outputPath(`${id}.png`) });
      }
      await waitForStoredWork(page);
      await page.reload();
      await page.waitForSelector('.viewport canvas');
      await expect(page.getByLabel('Название задачи', { exact: true })).toHaveAttribute('placeholder', 'Шар: сечение на широте 30°');
      // The walkthrough returns with every step shown, as the lesson left it, once the proof is checked again.
      await expect(page.getByTestId('walkthrough')).toBeVisible({ timeout: 60_000 });
      await expect(page.getByRole('button', { name: 'Все шаги показаны', exact: true })).toBeVisible();
      await press(
        page
          .locator('.step')
          .filter({ has: page.locator('.step__title', { hasText: 'Радиус сечения по широте' }) })
          .first()
          .locator('.step__number'),
        profile.touch,
      );
      await expect(page.getByTestId('walkthrough')).toBeVisible();
      await nextFrames(page);
      await page.screenshot({ path: testInfo.outputPath('round-review.png') });
      await chooseWalkthroughAction(page, 'Вернуться к задаче', { exact: true, tap: profile.touch });
      await writeFile(testInfo.outputPath('page-diagnostics.json'), JSON.stringify({ consoleMessages, pageErrors }, null, 2));
      expect(pageErrors).toEqual([]);
    });
  });
