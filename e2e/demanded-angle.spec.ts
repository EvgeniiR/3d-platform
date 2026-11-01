import {
  openWalkthroughActions,
  chooseWalkthroughAction,
  nextFrames,
  openDocumentState,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
} from './helpers';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { createInitialState, reducer } from '../src/app/store';
import { sceneFromTemplate } from '../src/model/sceneTemplate';

const texSelector = 'annotation[encoding="application/x-tex"]';
const exactAnswer = '\\operatorname{arctg}\\left(\\dfrac{1}{2}\\right)';
test.use({ viewport: { width: 1920, height: 1080 } });

function lesson() {
  const built = sceneFromTemplate('cube', { a: '4' });
  if (!built.ok) throw Error(built.error);
  const scene = {
    ...built.scene,
    title: 'Authored parallel carrier and demanded projection',
    points: [
      ...built.scene.points,
      { id: 'M', name: 'M', role: 'aux' as const, def: { kind: 'midpoint' as const, a: 'A', b: 'A1' } },
      { id: 'N', name: 'N', role: 'aux' as const, def: { kind: 'midpoint' as const, a: 'B', b: 'B1' } },
      { id: 'K', name: 'K', role: 'aux' as const, def: { kind: 'midpoint' as const, a: 'B', b: 'C' } },
    ],
  };
  const state = reducer(
    { ...createInitialState(), scene, templateId: 'cube', templateParams: scene.template!.params },
    { type: 'set-task-kind', kind: 'angle-line-plane' },
  );
  return { ...state, solutionMethod: 'synthetic' as const, slots: { ...state.slots, line: ['M', 'N'], plane: ['K', 'D', 'D1'] } };
}

async function press(button: Locator): Promise<void> {
  await expect(button).toBeEnabled({ timeout: 90_000 });
  if (test.info().project.name === 'board') await button.tap();
  else await button.click();
}

async function focusStep(page: Page, number: number): Promise<void> {
  const button = walkthroughCard(page).locator('.steps > li').nth(number - 1).locator('button.step');
  await press(button);
  await expect(button).toHaveAttribute('aria-current', 'step');
}

/** Read every displayed argument in order, including the construction's first appearance on the drawing. */
async function inspectProof(page: Page, locale: 'ru' | 'en'): Promise<void> {
  const card = walkthroughCard(page);
  await press(card.getByRole('button', { name: locale === 'ru' ? 'Показать все шаги' : 'Show all steps', exact: true }));
  const count = await card.locator('.steps > li').count();
  expect(count).toBeGreaterThan(0);
  let introduced = false;
  const proof: string[] = [];
  for (let index = 1; index <= count; index++) {
    await focusStep(page, index);
    await nextFrames(page);
    const active = card.getByTestId('walkthrough-step');
    await expect(active.locator('.step__note')).not.toHaveText('');
    await expect(active.locator('.katex-error')).toHaveCount(0);
    const formulas = await active.locator(texSelector).allTextContents();
    proof.push(...formulas);
    const definition = formulas.some((line) => line.replace(/\s/g, '') === 'F\\inDK');
    if (definition) {
      introduced = true;
      await expect(active.locator('.step__note')).toContainText(locale === 'ru' ? /перпендикуляр/ : /perpendicular/i);
      const foot = page.locator('.scene-label:not(.scene-label--origin)').filter({ hasText: /^F$/ });
      await nextFrames(page);
      await expect(foot).toHaveCount(1);
      await expect(foot).toBeVisible();
      await page.screenshot({ path: test.info().outputPath(`demanded-foot-${locale}.png`), fullPage: true });
    }
    if ((await page.locator('.scene-label:not(.scene-label--origin)').filter({ hasText: /^F$/ }).count()) > 0)
      expect(introduced, 'the drawing names the perpendicular foot only after its construction is introduced').toBe(true);
    if (formulas.some((line) => /\bF\b/.test(line))) expect(introduced, 'the perpendicular foot is introduced before use').toBe(true);
    const overflow = await active
      .locator('.katex-display')
      .evaluateAll((elements) => elements.filter((element) => element.scrollWidth > element.clientWidth + 2).length);
    expect(overflow).toBe(0);
  }
  expect(introduced).toBe(true);
  expect(proof.some((line) => line.includes('MN\\parallel DC'))).toBe(true);
  expect(proof.some((line) => line.includes('CF\\perp (KDD_{1})'))).toBe(true);
  expect(proof.some((line) => line.includes(exactAnswer))).toBe(true);
}

for (const locale of ['ru', 'en'] as const) {
  test(`authored line-plane angle constructs its foot, adopts a checked argument and reloads in ${locale}`, async ({ page }) => {
    test.setTimeout(Math.max(test.info().timeout, 240_000));
    const labels = {
      walkthrough: locale === 'ru' ? 'Разбор решения' : 'Solution walkthrough',
      back: locale === 'ru' ? 'Вернуться к задаче' : 'Back to the problem',
      explore: locale === 'ru' ? 'Исследовать решение' : 'Explore the solution',
      finish: locale === 'ru' ? 'Досказать решение' : 'Finish the solution',
      confirmFinish: locale === 'ru' ? 'Завершить этот путь' : 'Complete this path',
      adopt: locale === 'ru' ? 'Сделать решением урока' : "Use as the lesson's solution",
      showAnswer: locale === 'ru' ? 'Показать ответ' : 'Show answer',
      hideAnswer: locale === 'ru' ? 'Скрыть ответ' : 'Hide answer',
      backToExploration: locale === 'ru' ? 'Вернуться к исследованию' : 'Return to exploration',
    };
    await page.goto(`/?lang=${locale}`);
    await waitForScene(page);
    await openDocumentState(page, lesson(), locale);

    const method = page.locator('.solution-method').filter({ visible: true });
    await press(method.locator('.method-line button'));
    const synthetic = method.locator('input[type="radio"][value="synthetic"]');
    await expect(synthetic).toBeEnabled({ timeout: 90_000 });
    await expect(synthetic).toBeChecked();
    await expect(method.locator('.method-option:has(input[value="synthetic"]) .method-option__reason')).toHaveCount(0);
    await press(method.locator('.method-line button'));

    await press(page.getByRole('button', { name: labels.walkthrough, exact: true }));
    const card = walkthroughCard(page);
    await expect(card).toBeVisible({ timeout: 90_000 });
    await expect(card.locator('.answer__hidden')).toBeVisible();
    await expect(card.getByTestId('answer-refusal')).toHaveCount(0);
    await expect(page.locator('.scene-label:not(.scene-label--origin)').filter({ hasText: /^F$/ })).toHaveCount(0);
    await inspectProof(page, locale);
    await press(card.getByRole('button', { name: labels.showAnswer, exact: true }));
    await expect(card.locator(`.answer__value ${texSelector}`)).toContainText(exactAnswer);
    await page.screenshot({ path: test.info().outputPath(`authored-angle-${locale}.png`), fullPage: true });

    await chooseWalkthroughAction(page, labels.back, { exact: true, tap: test.info().project.name === 'board' });
    await press(page.getByRole('button', { name: labels.explore, exact: true }));
    const exploration = page.getByTestId('exploration');
    const written = exploration.locator('.exploration__steps > li');
    for (let decision = 0; decision < 20 && (await written.count()) === 0; decision++) {
      const move = exploration.locator('.exploration__move');
      await expect(move).toHaveAttribute('aria-busy', 'false', { timeout: 90_000 });
      if ((await move.locator('.btn--primary').count()) === 0) await press(move.locator('.exploration__way-head').first());
      await press(move.locator('.btn--primary').first());
      await nextFrames(page);
    }
    await expect(written.first()).toBeVisible({ timeout: 90_000 });
    await press(exploration.getByRole('button', { name: labels.finish, exact: true }));
    await press(page.getByRole('dialog').getByRole('button', { name: labels.confirmFinish, exact: true }));
    await expect(exploration.locator('.exploration__end')).toBeVisible({ timeout: 90_000 });
    await press(exploration.getByRole('button', { name: labels.adopt, exact: true }));
    await expect(card).toBeVisible({ timeout: 90_000 });
    await expect(card.locator('.answer__hidden')).toBeVisible();
    await expect((await openWalkthroughActions(page)).getByRole('button', { name: labels.backToExploration, exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await press(card.getByRole('button', { name: locale === 'ru' ? 'Показать все шаги' : 'Show all steps', exact: true }));
    await focusStep(page, 1);
    await press(card.getByRole('button', { name: labels.showAnswer, exact: true }));
    await expect(card.locator(`.answer__value ${texSelector}`)).toContainText(exactAnswer);
    const titles = await card.locator('.step__title').allTextContents();
    expect(titles.length).toBeGreaterThan(0);
    await waitForStoredWork(page);
    await page.screenshot({ path: test.info().outputPath(`selected-angle-${locale}.png`), fullPage: true });

    await page.reload();
    await waitForScene(page, false, ['M', 'N', 'K']);
    await expect(card).toBeVisible({ timeout: 90_000 });
    await expect((await openWalkthroughActions(page)).getByRole('button', { name: labels.backToExploration, exact: true })).toBeVisible({ timeout: 90_000 });
    await page.keyboard.press('Escape');
    await expect(card.locator('.step__title')).toHaveText(titles);
    await expect(card.locator('.step.is-current')).toHaveCount(1);
    await expect(card.getByRole('button', { name: labels.hideAnswer, exact: true })).toBeVisible();
    await expect(card.locator(`.answer__value ${texSelector}`)).toContainText(exactAnswer);
    await expect(card.getByTestId('answer-refusal')).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath(`selected-angle-reloaded-${locale}.png`), fullPage: true });
  });
}
