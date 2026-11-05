import { selectedArgumentLesson } from './selectedArgument';
import {
  methodChange,
  nextFrames,
  openDocumentState,
  openWorkPanel,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
} from './helpers';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { createInitialState, reducer } from '../src/app/store';
import { sceneFromTemplate } from '../src/model/sceneTemplate';
import { buildSolveInput } from '../src/app/solveInput';
import { solve } from '../src/solve/solvers';
import { appLocale, setAppLocale } from '../src/i18n/locale';
import { displayName, escapeName } from '../src/math/format';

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
  const button = walkthroughCard(page)
    .locator('.steps > li')
    .nth(number - 1)
    .locator('button.step');
  await press(button);
  await expect(button).toHaveAttribute('aria-current', 'step');
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Read the demanded construction from the fresh checked public fixture, independently of its allocated letter. */
function demandedFoot(locale: 'ru' | 'en') {
  const previousLocale = appLocale();
  const result = (() => {
    try {
      setAppLocale(locale);
      return solve('angle-line-plane', { ...buildSolveInput(lesson()), method: 'synthetic' });
    } finally {
      setAppLocale(previousLocale);
    }
  })();
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('The demanded fixture needs checked public evidence');
  const diagnostics = result.diagnostics;
  const app = diagnostics.proof.applications.find(
    (entry) =>
      entry.binding.kind === 'construction.foot-line' && entry.binding.point === 'C' && [...entry.binding.line].sort().join() === 'D,K',
  );
  if (!app || app.binding.kind !== 'construction.foot-line') throw Error('Missing demanded C-to-DK foot');
  const id = app.binding.foot,
    rawName = diagnostics.names?.[id];
  if (!rawName) throw Error('The demanded foot has no allocated display name');
  const name = displayName(rawName);
  expect(app.introduces).toContain(id);
  expect(app.outputs).toContainEqual({ kind: 'on-line', point: id, line: app.binding.line });
  expect(app.outputs).toContainEqual({ kind: 'orthogonal-directions', first: ['C', id], second: app.binding.line });
  const owner = result.solution.steps.findIndex((step) => diagnostics.blocks[step.id]?.includes(app.id));
  expect(owner).toBeGreaterThanOrEqual(0);
  const text = result.solution.steps[owner];
  expect(text.cues.some((cue) => cue.kind === 'point' && cue.label === name)).toBe(true);
  return { id, name, tex: escapeName(rawName), owner, title: text.title };
}

/** Read every displayed argument in order, including the construction's first appearance on the drawing. */
async function inspectProof(page: Page, locale: 'ru' | 'en', foot: ReturnType<typeof demandedFoot>): Promise<void> {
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
    const definition = index - 1 === foot.owner;
    if (definition) {
      introduced = true;
      await expect(active.locator('.step__note')).toContainText(locale === 'ru' ? /перпендикуляр/ : /perpendicular/i);
      await expect(
        card
          .locator('.steps > li')
          .nth(index - 1)
          .locator('.step__title'),
      ).toHaveText(foot.title);
      const clause =
        locale === 'ru'
          ? `Пусть ${foot.name} — основание перпендикуляра, опущенного из точки C на прямую DK.`
          : `Let ${foot.name} be the foot of the perpendicular from the point C to the line DK.`;
      await expect(active.locator('.step__note')).toContainText(new RegExp(escaped(clause)));
      const namedFoot = page.locator('.scene-label:not(.scene-label--origin)').filter({ hasText: new RegExp(`^${escaped(foot.name)}$`) });
      await nextFrames(page);
      await expect(namedFoot).toHaveCount(1);
      await expect(namedFoot).toBeVisible();
      // A segment the step measures carries its length in the same letter.
      for (const label of ['C' + foot.name, 'DK'])
        await expect(page.locator('.scene-label--cue').filter({ hasText: new RegExp(`^${escaped(label)}(?: = .+)?$`) })).toBeVisible();
      await page.screenshot({ path: test.info().outputPath(`demanded-foot-${locale}.png`), fullPage: true });
    }
    if (
      (await page
        .locator('.scene-label:not(.scene-label--origin)')
        .filter({ hasText: new RegExp(`^${escaped(foot.name)}$`) })
        .count()) > 0
    )
      expect(introduced, 'the drawing names the perpendicular foot only after its construction is introduced').toBe(true);
    if (formulas.some((line) => line.includes(foot.tex))) expect(introduced, 'the perpendicular foot is introduced before use').toBe(true);
    const overflow = await active
      .locator('.katex-display')
      .evaluateAll((elements) => elements.filter((element) => element.scrollWidth > element.clientWidth + 2).length);
    expect(overflow).toBe(0);
  }
  expect(introduced).toBe(true);
  expect(proof.some((line) => /(?:MN\\parallel DC|\\overrightarrow\{MN\}\\parallel\s*\\overrightarrow\{(?:CD|DC)\})/.test(line))).toBe(true);
  expect(proof.some((line) => line.replace(/\s|[()]/g, '').includes(`C${foot.tex}\\perpKDD_{1}`))).toBe(true);
  expect(proof.some((line) => line.includes(exactAnswer))).toBe(true);
}

for (const locale of ['ru', 'en'] as const) {
  test(`authored line-plane angle constructs its foot, imports a checked whole argument and reloads in ${locale}`, async ({ page }) => {
    test.setTimeout(Math.max(test.info().timeout, 240_000));
    const labels = {
      walkthrough: locale === 'ru' ? 'Разбор решения' : 'Solution walkthrough',
      showAnswer: locale === 'ru' ? 'Показать ответ' : 'Show answer',
      hideAnswer: locale === 'ru' ? 'Скрыть ответ' : 'Hide answer',
    };
    await page.goto(`/?lang=${locale}`);
    await waitForScene(page);
    await openDocumentState(page, lesson(), locale);
    await openWorkPanel(page, 'problem');

    const method = page.locator('.solution-method').filter({ visible: true });
    await press(methodChange(page));
    const synthetic = method.locator('input[type="radio"][value="synthetic"]');
    await expect(synthetic).toBeEnabled({ timeout: 90_000 });
    await expect(synthetic).toBeChecked();
    await expect(method.locator('.method-option:has(input[value="synthetic"]) .method-option__reason')).toHaveCount(0);
    await press(methodChange(page));

    await press(page.getByRole('button', { name: labels.walkthrough, exact: true }));
    const card = walkthroughCard(page);
    await expect(card).toBeVisible({ timeout: 90_000 });
    await expect(card.locator('.answer__hidden')).toBeVisible();
    await expect(card.getByTestId('answer-refusal')).toHaveCount(0);
    const foot = demandedFoot(locale);
    await expect(
      page.locator('.scene-label:not(.scene-label--origin)').filter({ hasText: new RegExp(`^${escaped(foot.name)}$`) }),
    ).toHaveCount(0);
    await inspectProof(page, locale, foot);
    await press(card.getByRole('button', { name: labels.showAnswer, exact: true }));
    await expect(card.locator(`.answer__value ${texSelector}`)).toContainText(exactAnswer);
    await page.screenshot({ path: test.info().outputPath(`authored-angle-${locale}.png`), fullPage: true });

    await openDocumentState(page, selectedArgumentLesson(lesson(), locale), locale);
    await expect(card).toBeVisible({ timeout: 90_000 });
    await expect(card.locator('.answer__hidden')).toBeVisible();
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
    await expect(card.locator('.step__title')).toHaveText(titles);
    await expect(card.locator('.step.is-current')).toHaveCount(1);
    await expect(card.getByRole('button', { name: labels.hideAnswer, exact: true })).toBeVisible();
    await expect(card.locator(`.answer__value ${texSelector}`)).toContainText(exactAnswer);
    await expect(card.getByTestId('answer-refusal')).toHaveCount(0);
    await page.screenshot({ path: test.info().outputPath(`selected-angle-reloaded-${locale}.png`), fullPage: true });
  });
}
