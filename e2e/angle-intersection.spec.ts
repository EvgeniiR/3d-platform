import { expect, test } from './fixtures';
import { createInitialState, reducer } from '../src/app/store';
import {
  chooseMethod,
  exitWalkthrough,
  focusStep,
  languageSelect,
  nextFrames,
  openDocumentState,
  openWalkthrough,
  showAllSteps,
  showAnswer,
  waitForSavedDraft,
  waitForScene,
} from './helpers';
import english from '../src/i18n/en.json' with { type: 'json' };

const catalog: Record<string, string> = english;
const texSelector = 'annotation[encoding="application/x-tex"]';

test('a proved box-plane intersection precedes its angle and survives method and language changes', async ({ page }) => {
  test.setTimeout(Math.max(test.info().timeout, 120_000));
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let state = reducer(createInitialState(), { type: 'set-template', id: 'box' });
  for (const [key, value] of Object.entries({ a: '3', b: '4', c: '5' })) state = reducer(state, { type: 'set-template-param', key, value });
  state = reducer(state, { type: 'set-task-kind', kind: 'angle-planes' });
  state = {
    ...state,
    scene: { ...state.scene, title: 'Parallel intersection angle' },
    slots: { ...state.slots, plane1: ['A', 'B', 'C'], plane2: ['A1', 'B1', 'D'] },
  };
  await page.goto('/?lang=ru');
  await waitForScene(page);
  // A source lesson is imported through the ordinary file control; solving and reveal use visible controls.
  await openDocumentState(page, state);
  await chooseMethod(page, 'synthetic');
  const card = await openWalkthrough(page, { tap: test.info().project.name === 'board' });
  await expect(card.locator('.answer__hidden')).toBeVisible();
  await expect(card.locator('.answer__value')).toHaveCount(0);
  await showAllSteps(page);
  const count = await card.locator('.steps > li').count();
  expect(count).toBeLessThanOrEqual(5);
  let incidence = -1,
    angle = -1;
  for (let index = 1; index <= count; index++) {
    await focusStep(page, index);
    const active = card.getByTestId('walkthrough-step');
    await expect(active.locator('.step__note')).not.toHaveText('');
    await expect(active.locator('.katex-error')).toHaveCount(0);
    const formulas = await active.locator(texSelector).allTextContents();
    // The step states why the common line DC lies in the plane of the second face (C reaches it along DC ∥ A₁B₁) before the angle is read.
    const note = (await active.locator('.step__note').textContent())!;
    if (note.includes('C ∈ (A₁B₁D) по теореме о прямой, проходящей через точку плоскости параллельно прямой этой плоскости')) {
      incidence = index;
      expect(formulas.some((formula) => /C\\in A_\{1\}B_\{1\}D/.test(formula))).toBe(true);
    }
    if (formulas.some((formula) => formula.includes('\\varphi=\\angle(ABC,A_{1}B_{1}D)')) && angle < 0) angle = index;
    if (formulas.some((formula) => formula.includes('\\cos\\angle ADA_{1}'))) {
      await nextFrames(page);
      await expect(page.locator('.scene-label--cue').filter({ hasText: /(?:∠ADA₁|∠A₁DA)$/ })).toBeVisible();
    }
    const overflow = await active
      .locator('.katex-display')
      .evaluateAll((elements) => elements.filter((element) => element.scrollWidth > element.clientWidth + 2).length);
    expect(overflow).toBe(0);
  }
  expect(incidence).toBeGreaterThan(0);
  expect(incidence).toBeLessThan(angle);
  await showAnswer(page);
  const answer = (await card.locator(`.answer__value ${texSelector}`).textContent())!;
  expect(answer).toContain('\\operatorname{arctg}\\left(\\dfrac{5}{4}\\right)');
  await page.screenshot({ path: test.info().outputPath('box-intersection-final.png'), fullPage: true });
  await chooseMethod(page, 'coordinate');
  await expect(card.locator('.answer__value')).toHaveCount(0);
  await chooseMethod(page, 'synthetic');
  await expect(card.locator('.answer__value')).toHaveCount(0);
  await exitWalkthrough(page);
  await waitForSavedDraft(page, 'Parallel intersection angle');
  await (await languageSelect(page)).selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  const englishCard = await openWalkthrough(page, { tap: test.info().project.name === 'board' });
  await expect(englishCard.locator('.answer__hidden')).toBeVisible();
  await englishCard.getByRole('button', { name: catalog['Показать все шаги'], exact: true }).click();
  await expect(englishCard.locator('.steps > li')).toHaveCount(count);
  for (let index = 1; index <= count; index++) {
    await focusStep(page, index);
    await expect(englishCard.getByTestId('walkthrough-step').locator('.step__note')).not.toContainText(/[А-Яа-яЁё]/);
  }
  await englishCard.getByRole('button', { name: catalog['Показать ответ'], exact: true }).click();
  // The same exact answer; English names the tangent family its own way (tan, arctan).
  await expect(englishCard.locator(`.answer__value ${texSelector}`)).toHaveText(answer.replace('\\operatorname{arctg}', '\\arctan '));
  expect(errors).toEqual([]);
});
