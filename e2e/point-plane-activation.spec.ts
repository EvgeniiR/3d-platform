import { expect, test } from './fixtures';
import {
  chooseMethod,
  chooseScale,
  exitWalkthrough,
  focusStep,
  languageSelect,
  nextFrames,
  openTaskbookTask,
  openWalkthrough,
  showAllSteps,
  showAnswer,
  waitForSavedDraft,
  waitForScene,
  walkthroughCard,
} from './helpers';
import english from '../src/i18n/en.json' with { type: 'json' };

const catalog: Record<string, string> = english;

// A full-size classroom frame, retaining each project's mouse or coarse touch pointer.
test.use({ viewport: { width: 1920, height: 1080 } });

/** One bounded teacher journey across the supported semantic explanations. */
test('point-plane explanations keep named cues, one scale boundary and deliberate reveal across methods and language', async ({ page }) => {
  test.setTimeout(Math.max(test.info().timeout, 180_000));
  await page.goto('/?lang=ru');
  await waitForScene(page);
  let namedConstructions = 0;
  for (const example of [
    {
      title: 'Четырёхугольная пирамида: вершина основания и дальняя боковая грань',
      method: 'synthetic',
      scaled: true,
      maxProofSteps: 5,
    },
    { title: 'Четырёхугольная пирамида: центр основания и боковая грань', method: 'synthetic', scaled: false, maxProofSteps: 5 },
    { title: 'Треугольная призма: расстояние до наклонной плоскости', method: 'synthetic', scaled: false, maxProofSteps: 7 },
    { title: 'Параллелепипед: плоскость через концы трёх рёбер', method: 'volume', scaled: false, maxProofSteps: 5 },
    {
      title: 'Четырёхугольная пирамида: вершина основания и дальняя боковая грань',
      method: 'volume',
      scaled: true,
      maxProofSteps: 5,
    },
    { title: 'Треугольная пирамида: расстояние до противоположной грани', method: 'volume', scaled: false, maxProofSteps: 4 },
  ]) {
    await openTaskbookTask(page, example.title, { exact: true });
    await chooseMethod(page, example.method);
    await chooseScale(page, example.scaled ? 'масштаб a' : 'без единицы');
    const card = await openWalkthrough(page);
    await expect(card.locator('.answer__hidden')).toBeVisible();
    await expect(card.locator('.answer__value')).toHaveCount(0);
    await showAllSteps(page);
    const rows = card.locator('.steps > li');
    const count = await rows.count();
    expect(count).toBeGreaterThan(0);
    const titles = await rows.locator('.step__title').allTextContents();
    expect(new Set(titles).size).toBe(titles.length);
    expect(titles.filter((title) => title === 'Нормировка масштаба')).toHaveLength(example.scaled ? 1 : 0);
    expect(titles.filter((title) => title === 'Возвращаем масштаб')).toHaveLength(example.scaled ? 1 : 0);
    expect(count - (example.scaled ? 2 : 0)).toBeLessThanOrEqual(example.maxProofSteps);
    if (example.method === 'volume') {
      await focusStep(page, example.scaled ? 2 : 1);
      await expect(card.getByTestId('walkthrough-step').locator('.step__note')).toContainText(
        'Найдём объём независимо от искомого расстояния',
      );
    }
    let volumeFormula = false;
    for (let index = 1; index <= count; index++) {
      await focusStep(page, index);
      const active = card.getByTestId('walkthrough-step');
      await expect(active.locator('.step__note')).not.toHaveText('');
      const formulas = await active.locator('annotation[encoding="application/x-tex"]').allTextContents();
      volumeFormula ||= formulas.some((formula) => /V/.test(formula));
      const note = await active.locator('.step__note').innerText();
      const constructed = note.match(
        /Обозначим ([A-Z][₀-₉]*) середину|Построим ([A-Z][₀-₉]*) — середину|Построим ([A-Z][₀-₉]*) на направленной прямой|основанием ([A-Z][₀-₉]*) на|([A-Z][₀-₉]*) — его основание/,
      );
      if (constructed) {
        const name = constructed.slice(1).find(Boolean)!;
        await expect(page.locator('.viewport-labels .scene-label--cue').filter({ hasText: new RegExp(`^${name}$`) })).toBeVisible();
        namedConstructions++;
      }
      await nextFrames(page);
    }
    if (example.method === 'volume') expect(volumeFormula).toBe(true);
    await showAnswer(page);
    await expect(card.locator('.answer__value')).toBeVisible();
    const answer = await card.locator('.answer__value annotation[encoding="application/x-tex"]').textContent();
    if (example.scaled) {
      expect(answer).toContain('a');
      expect(answer).not.toContain('a^{2}');
    }
    if (example.method === 'volume' && example.title.includes('пирамида')) {
      await focusStep(page, count - (example.scaled ? 1 : 0));
      await nextFrames(page);
      const name = example.title.startsWith('Треугольная') ? 'triangular-pyramid-volume-final' : 'square-pyramid-volume-final';
      const screenshot = test.info().outputPath(`${name}.png`);
      await page.screenshot({ path: screenshot, fullPage: true });
      await test.info().attach(name, { path: screenshot, contentType: 'image/png' });
    }
    await exitWalkthrough(page);
  }
  expect(namedConstructions).toBeGreaterThan(0);

  // The language switch reloads the saved lesson; it also resets deliberate answer reveal.
  await waitForSavedDraft(page, 'school-pyramid3-vertex-face-distance');
  await (await languageSelect(page)).selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.viewport canvas')).toBeVisible();
  await page.getByRole('button', { name: catalog['Разбор решения'], exact: true }).click();
  const card = walkthroughCard(page);
  await expect(card.locator('.answer__hidden')).toBeVisible();
  await card.getByRole('button', { name: catalog['Показать все шаги'], exact: true }).click();
  const rows = card.locator('.steps > li');
  await expect(rows).not.toHaveCount(0);
  expect(await rows.count()).toBeLessThanOrEqual(4);
  await focusStep(page, 1);
  await expect(card.getByTestId('walkthrough-step').locator('.step__note')).toContainText(
    'Find the volume independently of the required distance',
  );
  await expect(card.getByTestId('walkthrough-step').locator('.step__note')).not.toContainText(/[А-Яа-яЁё]/);
  await card.getByRole('button', { name: catalog['Показать ответ'], exact: true }).click();
  await expect(card.locator('.answer__value')).toBeVisible();
  await expect(card.getByTestId('answer-refusal')).toHaveCount(0);
});
