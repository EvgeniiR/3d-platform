import type { Locator, Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { expect, test } from './fixtures';
import { nextFrames, useCoarsePointer, waitForScene, waitForStoredWork } from './helpers';

async function press(target: Locator, touch: boolean): Promise<void> {
  if (touch) await target.tap(); else await target.click();
}

async function openTask(page: Page, title: string, touch: boolean): Promise<void> {
  await press(page.getByRole('button', { name: 'Библиотека', exact: true }), touch);
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await press(library.getByRole('tab', { name: 'Задачник', exact: true }), touch);
  await press(library.getByRole('button', { name: 'Все задачи' }), touch);
  const task = library.locator('.library-item').filter({ hasText: title });
  while (await task.count() === 0) {
    const before = await library.locator('.library-item').count();
    await expect(library.locator('.tasks-more')).toBeVisible();
    await library.locator('.tasks-sentinel').scrollIntoViewIfNeeded();
    await expect.poll(() => library.locator('.library-item').count()).toBeGreaterThan(before);
  }
  await press(task, touch);
  await press(library.getByRole('button', { name: 'Открыть задачу', exact: true }), touch);
  const confirm = page.getByRole('dialog', { name: 'Открыть другую сцену?', exact: true });
  await expect.poll(async () => await confirm.isVisible() || !(await library.isVisible())).toBe(true);
  if (await confirm.isVisible()) await press(confirm.getByRole('button', { name: 'Открыть сцену', exact: true }), touch);
  await expect(page.getByLabel('Название задачи', { exact: true })).toHaveAttribute('placeholder', title);
  const drawer = page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true });
  if (await drawer.isVisible() && await drawer.getAttribute('aria-expanded') !== 'true') await press(drawer, touch);
  await page.waitForSelector('.viewport canvas');
}

for (const profile of [
  { name: 'desktop', touch: false, dpr: 1 },
  { name: 'board', touch: true, dpr: 2 },
]) test.describe(`complete explanations on ${profile.name}`, () => {
  test.use({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: profile.dpr, hasTouch: profile.touch });

  test('reads derived coordinates, a geometric section and two-pyramid volume without losing the drawing', async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    const consoleMessages: string[] = [], pageErrors: string[] = [];
    page.on('console', message => {
      if (message.type() === 'error' || message.type() === 'warning') consoleMessages.push(`${message.type()}: ${message.text()}`);
    });
    page.on('pageerror', error => pageErrors.push(error.stack ?? error.message));
    if (profile.touch) await useCoarsePointer(page);
    await page.goto('/');
    await waitForScene(page, false);
    const welcome = page.getByRole('dialog', { name: 'Знакомство с площадкой' });
    if (await welcome.isVisible()) await press(welcome.getByRole('button', { name: 'Пропустить', exact: true }), profile.touch);
    for (const [id, title, method, checkpoint] of [
      ['midpoint', 'Куб: M — середина CC₁, угол между AM и BB₁', 'coordinate', 'Точка M'],
      ['section-coordinates', 'Куб: сечение через середины рёбер', 'coordinate', 'Пересечение с ребром'],
      ['prism-section', 'Шестиугольная призма: сечение через A₁B₁ и ED', 'synthetic', 'Прямоугольник и два треугольника'],
      ['octahedron', 'Октаэдр: объём двух пирамид', 'synthetic', 'Длина высоты пирамиды'],
    ]) {
      await openTask(page, title, profile.touch);
      const compare = page.getByText('Сравнить методы', { exact: true });
      if (await compare.isVisible()) {
        await press(compare, profile.touch);
        await press(page.locator('.solution-method__options').getByRole('button', {
          name: method === 'synthetic' ? 'Геометрический' : 'Координатно-векторный', exact: true,
        }), profile.touch);
      } else expect(method).toBe('coordinate');
      await press(page.getByRole('button', { name: 'Решить', exact: true }), profile.touch);
      await press(page.getByRole('button', { name: 'Показать все шаги', exact: true }), profile.touch);
      await expect(page.locator('.step').first()).toBeVisible();
      await page.evaluate(async () => { await document.fonts.ready; });
      await expect(page.locator('.katex-error')).toHaveCount(0);
      const overflow = await page.locator('.step .formula--block').evaluateAll(nodes => nodes
        .filter(node => node.scrollWidth > node.clientWidth + 1)
        .map(node => node.querySelector('annotation')?.textContent));
      expect(overflow, title).toEqual([]);
      if (id === 'midpoint') await expect(page.locator('.steps')).toContainText('середин');
      if (id === 'section-coordinates') await expect(page.locator('.steps')).toContainText('ребр');
      if (id === 'prism-section') {
        await expect(page.locator('.steps')).not.toContainText('Коллинеарные лучи A₁E и A₁E');
        await expect(page.locator('.steps')).not.toContainText('поэтому сечение — параллелограмм');
      }
      if (id === 'octahedron') await expect(page.locator('.steps')).toContainText('пирамид');
      await press(page.locator('.step').filter({ has: page.locator('.step__title', { hasText: checkpoint }) }).first(), profile.touch);
      await nextFrames(page);
      if (id === 'octahedron') await expect(page.locator('.scene-label--origin')).toBeHidden();
      await page.screenshot({ path: testInfo.outputPath(`${id}.png`) });
    }

    await waitForStoredWork(page);
    await page.reload();
    await page.waitForSelector('.viewport canvas');
    await expect(page.locator('.viewport-labels .scene-label__name')).toHaveCount(6);
    await expect(page.getByLabel('Название задачи', { exact: true })).toHaveAttribute('placeholder', 'Октаэдр: объём двух пирамид');
    await press(page.getByRole('button', { name: 'Решить', exact: true }), profile.touch);
    await press(page.getByRole('button', { name: 'Показать все шаги', exact: true }), profile.touch);
    await press(page.locator('.step').filter({ hasText: 'Длина высоты пирамиды' }), profile.touch);

    await press(page.getByRole('button', { name: 'Режим показа', exact: true }), profile.touch);
    await press(page.getByRole('button', { name: 'Разбор', exact: true }), profile.touch);
    await expect(page.getByTestId('razbor')).toBeVisible();
    await expect(page.locator('.scene-label--origin')).toBeHidden();
    await nextFrames(page);
    await page.screenshot({ path: testInfo.outputPath('review.png') });
    await press(page.getByRole('button', { name: 'Завершить показ', exact: true }), profile.touch);
    await writeFile(testInfo.outputPath('page-diagnostics.json'), JSON.stringify({ consoleMessages, pageErrors }, null, 2));
    expect(pageErrors).toEqual([]);
  });

  test('reads projection definitions and compact coordinate derivations across figures', async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    const pageErrors: string[] = [], consoleMessages: string[] = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error' || message.type() === 'warning') consoleMessages.push(`${message.type()}: ${message.text()} ${message.location().url}`);
    });
    if (profile.touch) await useCoarsePointer(page);
    await page.goto('/');
    await waitForScene(page, false);
    const welcome = page.getByRole('dialog', { name: 'Знакомство с площадкой' });
    if (await welcome.isVisible()) await press(welcome.getByRole('button', { name: 'Пропустить', exact: true }), profile.touch);
    for (const [id, title, method, checkpoint] of [
      ['projection-definition', 'Куб: плоскость через D₁ параллельно CEK', 'synthetic', 'Пересечение проекции отрезка со следом'],
      ['section-side-pairs', 'Куб: вид сечения через середины трёх рёбер', 'coordinate', 'Стороны '],
      ['prism-coordinates', 'Двенадцатиугольная призма: полная поверхность', 'coordinate', 'Координаты точек'],
      ['cone-coordinates', 'Конус: сечение через середины образующих', 'coordinate', 'Точка M'],
      ['sphere-coordinates', 'Шар: сечение на широте 30°', 'coordinate', 'Точка M'],
    ]) {
      await openTask(page, title, profile.touch);
      const compare = page.getByText('Сравнить методы', { exact: true });
      if (await compare.isVisible()) {
        await press(compare, profile.touch);
        await press(page.locator('.solution-method__options').getByRole('button', {
          name: method === 'synthetic' ? 'Геометрический' : 'Координатно-векторный', exact: true,
        }), profile.touch);
      } else expect(method).toBe('coordinate');
      await press(page.getByRole('button', { name: 'Решить', exact: true }), profile.touch);
      await press(page.getByRole('button', { name: 'Показать все шаги', exact: true }), profile.touch);
      await page.evaluate(async () => { await document.fonts.ready; });
      await expect(page.locator('.katex-error')).toHaveCount(0);
      const overflow = await page.locator('.step .formula--block').evaluateAll(nodes => nodes
        .filter(node => node.scrollWidth > node.clientWidth + 1)
        .map(node => node.querySelector('annotation')?.textContent));
      expect(overflow, title).toEqual([]);
      const chosen = page.locator('.step').filter({ has: page.locator('.step__title', { hasText: checkpoint }) }).first();
      await press(chosen, profile.touch);
      if (id === 'projection-definition') {
        const headings = await page.locator('.step__title').allTextContents();
        expect(headings.findIndex(text => text.includes(checkpoint))).toBeLessThan(headings.findIndex(text => text.includes('Песочные часы')));
      }
      if (id === 'section-side-pairs') await expect(chosen.locator('.formula--block')).toHaveCount(4);
      await nextFrames(page);
      await page.screenshot({ path: testInfo.outputPath(`${id}.png`) });
    }
    await waitForStoredWork(page);
    await page.reload();
    await page.waitForSelector('.viewport canvas');
    await expect(page.getByLabel('Название задачи', { exact: true })).toHaveAttribute('placeholder', 'Шар: сечение на широте 30°');
    await press(page.getByRole('button', { name: 'Решить', exact: true }), profile.touch);
    await press(page.getByRole('button', { name: 'Показать все шаги', exact: true }), profile.touch);
    await press(page.locator('.step').filter({ has: page.locator('.step__title', { hasText: 'Точка M' }) }).first(), profile.touch);
    await press(page.getByRole('button', { name: 'Режим показа', exact: true }), profile.touch);
    await press(page.getByRole('button', { name: 'Разбор', exact: true }), profile.touch);
    await expect(page.getByTestId('razbor')).toBeVisible();
    await nextFrames(page);
    await page.screenshot({ path: testInfo.outputPath('round-review.png') });
    await press(page.getByRole('button', { name: 'Завершить показ', exact: true }), profile.touch);
    await writeFile(testInfo.outputPath('page-diagnostics.json'), JSON.stringify({ consoleMessages, pageErrors }, null, 2));
    expect(pageErrors).toEqual([]);
  });
});
