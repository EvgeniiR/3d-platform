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
} from './helpers';
import english from '../src/i18n/en.json' with { type: 'json' };

const catalog: Record<string, string> = english;
const texSelector = 'annotation[encoding="application/x-tex"]';
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** These task names use Latin point letters with ordinary numeric subscripts. */
function displayedRay(tex: string): string {
  return tex
    .replace(/_\{(\d+)\}|_(\d)/g, (_match, braced: string | undefined, single: string | undefined) =>
      [...(braced ?? single!)].map((digit) => '₀₁₂₃₄₅₆₇₈₉'[Number(digit)]).join(''),
    )
    .replace(/\s/g, '');
}

test('angle and distance proofs preserve named rays, method reveal and scale through a language reload', async ({ page }) => {
  test.setTimeout(Math.max(test.info().timeout, 180_000));
  await page.goto('/?lang=ru');
  await waitForScene(page);
  let namedConstructions = 0;
  let distanceAnswer = '';
  for (const example of [
    { title: 'Куб: M — середина CC₁, угол между AM и BB₁', method: 'synthetic', family: 'lines' },
    { title: 'Куб: угол между AA₁ и плоскостью BDC₁', method: 'volume', family: 'line-plane' },
    { title: 'Октаэдр: тупой внутренний двугранный угол', method: 'synthetic', family: 'dihedral' },
    { title: 'Прямоугольный параллелепипед: высота пространственного треугольника', method: 'synthetic', family: 'distance' },
  ]) {
    await openTaskbookTask(page, example.title, { exact: true });
    await chooseMethod(page, example.method);
    const scaled = example.family === 'distance';
    await chooseScale(page, scaled ? 'масштаб a' : 'без единицы');
    const card = await openWalkthrough(page, { tap: test.info().project.name === 'board' });
    await expect(card.locator('.answer__hidden')).toBeVisible();
    await expect(card.locator('.answer__value')).toHaveCount(0);
    await showAllSteps(page);
    const rows = card.locator('.steps > li');
    const count = await rows.count();
    expect(count).toBeGreaterThan(0);
    const titles = await rows.locator('.step__title').allTextContents();
    expect(new Set(titles).size).toBe(titles.length);
    expect(titles.filter((title) => title === 'Нормировка масштаба')).toHaveLength(scaled ? 1 : 0);
    expect(titles.filter((title) => title === 'Возвращаем масштаб')).toHaveLength(scaled ? 1 : 0);
    let namedRays = 0;
    let volumeFormula = false;
    let distanceReading = false;
    let linePlaneReading = false;
    for (let index = 1; index <= count; index++) {
      await focusStep(page, index);
      const active = card.getByTestId('walkthrough-step');
      await expect(active.locator('.step__note')).not.toHaveText('');
      await expect(active.locator('.katex-error')).toHaveCount(0);
      const formulas = await active.locator(texSelector).allTextContents();
      volumeFormula ||= formulas.some((formula) => /V/.test(formula));
      distanceReading ||= formulas.some((formula) => /d\(B,AC_\{?1\}?\)/.test(formula));
      await nextFrames(page);
      const cueLabels = page.locator('.viewport-labels .scene-label--cue');
      for (const formula of formulas) {
        // The row that reads a named angle: its cosine, of the rays themselves and not of two lines.
        const ray = formula.match(/^\\cos(?:\^2)?\\angle ([A-Z][^=(]*)=/)?.[1];
        if (!ray) continue;
        const label = `∠${displayedRay(ray)}`;
        // An obtuse intermediate ray may have an explicit prefix, but keeps these actual endpoints.
        await expect(cueLabels.filter({ hasText: new RegExp(`${escaped(label)}$`) })).toBeVisible();
        namedRays++;
      }
      if (
        example.family === 'line-plane' &&
        formulas.some(
          (formula) =>
            (formula.startsWith('\\cos\\varphi=') && formula.includes('d(C,(BDC_{1}))')) ||
            formula.startsWith('\\sin\\varphi=\\dfrac{d(B_{1},(BDC_{1}))}{BB_{1}}'),
        )
      ) {
        await expect(cueLabels.filter({ hasText: /^BDC₁$/ })).toBeVisible();
        await expect(cueLabels.filter({ hasText: /^AA₁$/ })).toBeVisible();
        linePlaneReading = true;
      }
      const note = await active.locator('.step__note').innerText();
      const construction = note.match(
        /Пусть ([A-Z][₀-₉]*) — |Обозначим ([A-Z][₀-₉]*) середину|Построим ([A-Z][₀-₉]*) (?:на направленной прямой|параллельным переносом)|([A-Z][₀-₉]*) — его основание/,
      );
      if (construction) {
        const name = construction.slice(1).find(Boolean)!;
        await expect(cueLabels.filter({ hasText: new RegExp(`^${escaped(name)}$`) })).toBeVisible();
        namedConstructions++;
      }
    }
    if (example.family === 'lines' || example.family === 'dihedral') expect(namedRays).toBeGreaterThan(0);
    if (example.family === 'line-plane') {
      expect(volumeFormula).toBe(true);
      expect(linePlaneReading).toBe(true);
    }
    if (scaled) expect(distanceReading).toBe(true);
    await expect(card.locator('.answer__value')).toHaveCount(0);
    await showAnswer(page);
    await expect(card.locator('.answer__value')).toBeVisible();
    const answer = (await card.locator(`.answer__value ${texSelector}`).textContent())!;
    if (example.family === 'dihedral') {
      expect(answer).toContain('arccos');
      expect(answer).toContain('-\\dfrac{1}{3}');
    }
    if (scaled) {
      expect(answer).toContain('a');
      expect(answer).not.toMatch(/a\^/);
      distanceAnswer = answer;
    }
    if (example.family === 'lines') {
      const question = await card.locator('.solution__question').textContent();
      for (const method of ['coordinate', 'synthetic']) {
        await chooseMethod(page, method);
        await expect(card.locator('.solution__question')).toHaveText(question!);
        await expect(card.locator('.answer__value')).toHaveCount(0);
        await expect(card.locator('.steps > li')).toHaveCount(0);
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      }
      await showAllSteps(page);
      await showAnswer(page);
      await expect(card.locator(`.answer__value ${texSelector}`)).toHaveText(answer);
    }
    await exitWalkthrough(page);
  }
  expect(namedConstructions).toBeGreaterThan(0);

  await waitForSavedDraft(page, 'school-box-altitude-space-triangle');
  await (await languageSelect(page)).selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.viewport canvas')).toBeVisible();
  // Open panels are not saved (D-016): the reloaded page stands on its first panel.
  const card = await openWalkthrough(page, { tap: test.info().project.name === 'board' });
  // The language switch reloads the saved lesson: the matching disclosure the teacher left (every
  // step and the answer shown) returns once the proof is validated afresh, now in English.
  await expect(card.locator('.answer__value')).toBeVisible();
  await expect(card.locator('.answer__hidden')).toHaveCount(0);
  await expect(card.locator('.steps > li')).not.toHaveCount(0);
  const titles = await card.locator('.step__title').allTextContents();
  expect(titles.filter((title) => title === catalog['Нормировка масштаба'])).toHaveLength(1);
  expect(titles.filter((title) => title === catalog['Возвращаем масштаб'])).toHaveLength(1);
  const note = card.getByTestId('walkthrough-step').locator('.step__note');
  await expect(note).not.toHaveText('');
  await expect(note).not.toContainText(/[А-Яа-яЁё]/);
  // The decimal mark follows the interface language: a comma in Russian, a point in English.
  await expect(card.locator(`.answer__value ${texSelector}`)).toHaveText(distanceAnswer.replaceAll('{,}', '.'));
  await expect(card.getByTestId('answer-refusal')).toHaveCount(0);
});
