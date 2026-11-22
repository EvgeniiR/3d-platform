import { selectedArgumentLesson } from './selectedArgument';
import {
  nextFrames,
  openDocumentState,
  openWalkthrough,
  openWorkPanel,
  readDraft,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
} from './helpers';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { createInitialState, reducer } from '../src/app/store';
import { addPoint } from '../src/model/sceneObjects';
import { sceneFromTemplate } from '../src/model/sceneTemplate';
import { parseDocument } from '../src/app/persist';

const texSelector = 'annotation[encoding="application/x-tex"]';
const fixtures = [
  {
    id: 'pyramid-lateral-symmetry',
    template: 'pyramid',
    parameters: { n: '4', a: '6', h: '4', origin: 'center' },
    first: ['S', 'A', 'B'],
    second: ['S', 'B', 'D'],
    // cos² = 8/25, so tan² = 17/8 and tan = sqrt(34)/4.
    answer: '\\operatorname{arctg}\\left(\\dfrac{\\sqrt{34}}{4}\\right)',
    cosine: '\\dfrac{2\\sqrt{2}}{5}',
  },
  {
    id: 'cube-crossed-diagonal-planes',
    template: 'cube',
    parameters: { a: '6' },
    first: ['A', 'B', 'C1'],
    second: ['A', 'B1', 'D'],
    // The acute angle has cos² = 1/4.
    answer: '60^\\circ',
    cosine: '\\dfrac{1}{2}',
  },
] as const;
test.use({ viewport: { width: 1920, height: 1080 } });

function lesson(fixture: (typeof fixtures)[number]) {
  const built = sceneFromTemplate(fixture.template, fixture.parameters);
  if (!built.ok) throw Error(built.error);
  const scene = { ...built.scene, title: fixture.id };
  const state = reducer(
    { ...createInitialState(), scene, templateId: fixture.template, templateParams: scene.template!.params },
    { type: 'set-task-kind', kind: 'angle-planes' },
  );
  return {
    ...state,
    solutionMethod: 'synthetic' as const,
    slots: { ...state.slots, plane1: [...fixture.first], plane2: [...fixture.second] },
  };
}

function parallelLesson() {
  const built = sceneFromTemplate('cube', { a: '6' });
  if (!built.ok) throw Error(built.error);
  const scene = { ...built.scene, title: 'A line parallel to a plane' };
  const state = reducer(
    { ...createInitialState(), scene, templateId: 'cube', templateParams: scene.template!.params },
    { type: 'set-task-kind', kind: 'prove-line-plane-parallel' },
  );
  return { ...state, solutionMethod: 'synthetic' as const, slots: { ...state.slots, line: ['A', 'A1'], plane: ['D', 'D1', 'C1'] } };
}

for (const locale of ['ru', 'en'] as const)
  test(`a checked qualitative implication presents its premises and conclusion and reloads in ${locale}`, async ({ page }) => {
    await page.goto(`/?lang=${locale}`);
    await waitForScene(page);
    await openDocumentState(page, parallelLesson(), locale);
    await openWorkPanel(page, 'problem');
    await press(page.getByRole('button', { name: locale === 'ru' ? 'Разбор решения' : 'Solution walkthrough', exact: true }));
    const card = walkthroughCard(page);
    await expect(card.getByTestId('answer-refusal')).toHaveCount(0);
    await press(card.getByRole('button', { name: locale === 'ru' ? 'Показать все шаги' : 'Show all steps', exact: true }));
    const count = await card.locator('.steps > li').count();
    const mathematics: string[] = [];
    for (let index = 0; index < count; index++) {
      await focusStep(page, index);
      const active = card.getByTestId('walkthrough-step');
      await expect(active.locator('.katex-error')).toHaveCount(0);
      const note = await active.locator('.step__note').innerText();
      expect(note.length).toBeGreaterThan(0);
      expect(note.length).toBeLessThanOrEqual(340);
      if (locale === 'en') expect(note).not.toMatch(/[А-Яа-яЁё]/);
      mathematics.push(...(await active.locator(texSelector).allTextContents()));
      expect(
        await active.locator('.katex-display').evaluateAll((rows) => rows.filter((row) => row.scrollWidth > row.clientWidth + 2).length),
      ).toBe(0);
    }
    expect(mathematics.some((row) => row.includes('\\subset'))).toBe(true);
    expect(mathematics.some((row) => row.includes('\\notin'))).toBe(true);
    expect(mathematics.some((row) => row.includes('\\parallel'))).toBe(true);
    await press(card.getByRole('button', { name: locale === 'ru' ? 'Показать ответ' : 'Show answer', exact: true }));
    const answer = card.locator(`.answer__value ${texSelector}`);
    await expect(answer).toContainText('\\parallel');
    const expectedAnswer = await answer.textContent(),
      titles = await card.locator('.step__title').allTextContents();
    await waitForStoredWork(page);
    await page.screenshot({ path: test.info().outputPath(`qualitative-parallel-${locale}.png`), fullPage: true });
    await page.reload();
    await waitForScene(page, false);
    await expect(card).toBeVisible();
    await expect(card.locator('.step__title')).toHaveText(titles);
    await expect(answer).toHaveText(expectedAnswer!);
  });

async function press(button: Locator): Promise<void> {
  await expect(button).toBeEnabled({ timeout: 90_000 });
  if (test.info().project.name === 'board') await button.tap();
  else await button.click();
}

async function focusStep(page: Page, index: number): Promise<void> {
  const button = walkthroughCard(page).locator('.steps > li').nth(index).locator('button.step');
  await press(button);
  await expect(button).toHaveAttribute('aria-current', 'step');
  await expect(walkthroughCard(page).getByTestId('walkthrough-step')).toHaveAttribute('data-step-stage', 'full');
  await nextFrames(page);
}

test('a teacher can present the direction between opposite face centres and reveal the zero angle', async ({ page }, info) => {
  const cube = sceneFromTemplate('cube', { a: '6' });
  if (!cube.ok) throw Error(cube.error);
  let scene = addPoint(cube.scene, { name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B1' } }).scene;
  scene = addPoint(scene, { name: 'N', role: 'aux', def: { kind: 'midpoint', a: 'C', b: 'D1' } }).scene;
  const state = reducer(
    { ...createInitialState(), scene, templateId: 'cube', templateParams: scene.template!.params },
    {
      type: 'set-task-kind',
      kind: 'angle-line-plane',
    },
  );
  await page.goto('/?lang=ru');
  await waitForScene(page);
  await openDocumentState(page, {
    ...state,
    solutionMethod: 'synthetic',
    slots: { ...state.slots, line: ['M', 'N'], plane: ['A', 'B', 'C'] },
  });
  const card = await openWalkthrough(page, { tap: info.project.name === 'board' });
  await press(card.getByRole('button', { name: 'Показать все шаги', exact: true }));
  const count = await card.locator('.steps > li').count();
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThanOrEqual(2);
  const step = card.getByTestId('walkthrough-step');
  const notes: string[] = [],
    formulas: string[] = [];
  for (let index = 0; index < count; index++) {
    await focusStep(page, index);
    notes.push(await step.locator('.step__note').innerText());
    formulas.push(...(await step.locator(texSelector).allTextContents()));
    await expect(step.locator('.katex-error')).toHaveCount(0);
  }
  expect(notes.join(' ')).toMatch(/Диагонали параллелограмма .*середина .*Перенос из .*середину [MN]/);
  expect(notes[count - 1]).toContain('0°');
  expect(formulas.join(' ')).toContain('\\parallel');
  expect(formulas.some((formula) => formula.startsWith('\\varphi=\\angle(') && formula.endsWith('=0^\\circ'))).toBe(true);
  expect(formulas.join(' ')).not.toMatch(/\\(?:sin|cos|tan)/);
  await press(card.getByRole('button', { name: 'Показать ответ', exact: true }));
  const answer = card.locator(`.answer__value ${texSelector}`);
  await expect(answer).toContainText('0^\\circ');
  await step.locator('.step__note').scrollIntoViewIfNeeded();
  await info.attach('face-centres-walkthrough', { body: await page.screenshot(), contentType: 'image/png' });
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page, false);
  await expect(answer).toContainText('0^\\circ');
  await expect(card.locator('button.step[aria-current="step"]')).toHaveCount(1);
  await expect(step.locator('.step__note')).toContainText('0°');
});

async function savedArgumentIntent(page: Page) {
  const rows = JSON.parse(await readDraft(page)) as { key: string; value: { payload: unknown } }[];
  const saved = rows.find((row) => row.key === 'current');
  if (!saved) return undefined;
  const parsed = parseDocument(saved.value.payload);
  if (!parsed.ok) return undefined;
  const progress = parsed.document.solutionProgress,
    selection = progress?.walkthrough?.selection;
  return selection?.kind === 'argument' ? JSON.stringify(selection) : undefined;
}

async function inspectProof(page: Page, fixture: (typeof fixtures)[number], locale: 'ru' | 'en'): Promise<void> {
  const card = walkthroughCard(page);
  await press(card.getByRole('button', { name: locale === 'ru' ? 'Показать все шаги' : 'Show all steps', exact: true }));
  const count = await card.locator('.steps > li').count();
  expect(count).toBeGreaterThan(0);
  let centre = -1,
    foot = -1;
  const proof: string[] = [];
  for (let index = 0; index < count; index++) {
    await focusStep(page, index);
    const active = card.getByTestId('walkthrough-step');
    const note = active.locator('.step__note');
    await expect(note).not.toHaveText('');
    if (locale === 'en') await expect(note).not.toContainText(/[А-Яа-яЁё]/);
    await expect(active.locator('.katex-error')).toHaveCount(0);
    const formulas = await active.locator(texSelector).allTextContents();
    expect(formulas.length).toBeGreaterThan(0);
    proof.push(...formulas);
    if (centre < 0 && /середин|midpoint/i.test(await note.innerText()) && formulas.some((line) => /O/.test(line))) {
      centre = index;
      const label = page.locator('.scene-label:not(.scene-label--origin)').filter({ hasText: /^O$/ });
      await expect(label).toHaveCount(1);
      await expect(label).toBeVisible();
    }
    // The note introduces the foot, and a formula may read it only in a later step.
    if (foot < 0 && (formulas.some((line) => line.includes('H')) || /(?:Пусть|Let) H /.test(await note.innerText()))) {
      foot = index;
      expect(centre, 'the midpoint is introduced before its dependent perpendicular foot').toBeGreaterThanOrEqual(0);
      expect(centre).toBeLessThan(foot);
      await expect(note).toContainText(locale === 'ru' ? /перпендикуляр/ : /perpendicular/i);
      const label = page.locator('.scene-label:not(.scene-label--origin)').filter({ hasText: /^H$/ });
      await expect(label).toHaveCount(1);
      await expect(label).toBeVisible();
      await page.screenshot({ path: test.info().outputPath(`${fixture.id}-foot-${locale}.png`), fullPage: true });
    }
    for (const [name, introduced] of [
      ['O', centre],
      ['H', foot],
    ] as const) {
      if (formulas.some((line) => line.includes(name)))
        expect(introduced, `${name} is introduced before it occurs in a displayed formula`).toBeGreaterThanOrEqual(0);
      if (
        (await page
          .locator('.scene-label:not(.scene-label--origin)')
          .filter({ hasText: new RegExp(`^${name}$`) })
          .count()) > 0
      )
        expect(introduced, `${name} appears on the drawing only after its construction is introduced`).toBeGreaterThanOrEqual(0);
    }
    const overflow = await active
      .locator('.katex-display')
      .evaluateAll((elements) => elements.filter((element) => element.scrollWidth > element.clientWidth + 2).length);
    expect(overflow).toBe(0);
  }
  expect(centre).toBeGreaterThanOrEqual(0);
  expect(foot).toBeGreaterThan(centre);
  expect(proof.some((line) => line.includes('H') && line.includes('\\perp'))).toBe(true);
  expect(proof.some((line) => line.includes(fixture.cosine))).toBe(true);
  expect(proof.some((line) => line.includes(fixture.answer))).toBe(true);
}

for (const fixture of fixtures)
  for (const locale of ['ru', 'en'] as const)
    test(`incremental ${fixture.id} introduces dependent points, imports its checked whole argument and reloads in ${locale}`, async ({
      page,
    }) => {
      test.setTimeout(Math.max(test.info().timeout, 240_000));
      await page.goto(`/?lang=${locale}`);
      await waitForScene(page);
      await openDocumentState(page, lesson(fixture), locale);
      await openWorkPanel(page, 'problem');
      await press(page.getByRole('button', { name: locale === 'ru' ? 'Разбор решения' : 'Solution walkthrough', exact: true }));
      const card = walkthroughCard(page);
      await expect(card).toBeVisible({ timeout: 90_000 });
      await expect(card.locator('.answer__hidden')).toBeVisible();
      await expect(card.getByTestId('answer-refusal')).toHaveCount(0);
      for (const name of ['O', 'H'])
        await expect(page.locator('.scene-label:not(.scene-label--origin)').filter({ hasText: new RegExp(`^${name}$`) })).toHaveCount(0);
      await inspectProof(page, fixture, locale);
      await press(card.getByRole('button', { name: locale === 'ru' ? 'Показать ответ' : 'Show answer', exact: true }));
      const answer = card.locator(`.answer__value ${texSelector}`);
      await expect(answer).toContainText(fixture.answer);
      const exactAnswer = (await answer.textContent())!;
      const titles = await card.locator('.step__title').allTextContents();
      await waitForStoredWork(page);
      await page.screenshot({ path: test.info().outputPath(`${fixture.id}-final-${locale}.png`), fullPage: true });

      await page.reload();
      await waitForScene(
        page,
        false,
        fixture.template === 'pyramid' ? ['S', 'A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'],
      );
      await expect(card).toBeVisible({ timeout: 90_000 });
      await expect(card.getByTestId('answer-refusal')).toHaveCount(0);
      await expect(card.locator('.step__title')).toHaveText(titles);
      await expect(card.locator('.step.is-current')).toHaveCount(1);
      await expect(card.getByRole('button', { name: locale === 'ru' ? 'Скрыть ответ' : 'Hide answer', exact: true })).toBeVisible();
      await expect(answer).toHaveText(exactAnswer);
      await expect(card.locator('.katex-error')).toHaveCount(0);

      await openDocumentState(page, selectedArgumentLesson(lesson(fixture), locale), locale);
      await expect(card).toBeVisible({ timeout: 90_000 });
      await expect(card.locator('.answer__hidden')).toBeVisible();
      await press(card.getByRole('button', { name: locale === 'ru' ? 'Показать все шаги' : 'Show all steps', exact: true }));
      await focusStep(page, 0);
      await press(card.getByRole('button', { name: locale === 'ru' ? 'Показать ответ' : 'Show answer', exact: true }));
      await expect(answer).toContainText(fixture.answer);
      const selectedTitles = await card.locator('.step__title').allTextContents();
      const selectedAnswer = (await answer.textContent())!;
      await waitForStoredWork(page);
      await expect(page.getByText(/Прогресс этого решения слишком велик|This solution's progress is too large/)).toHaveCount(0);
      await expect.poll(() => savedArgumentIntent(page)).toBeDefined();
      const selectedIntent = await savedArgumentIntent(page);
      await page.screenshot({ path: test.info().outputPath(`${fixture.id}-selected-${locale}.png`), fullPage: true });
      await page.reload();
      await waitForScene(
        page,
        false,
        fixture.template === 'pyramid' ? ['S', 'A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'],
      );
      await expect(card).toBeVisible({ timeout: 90_000 });
      await expect(card.locator('.step__title')).toHaveText(selectedTitles);
      await expect(answer).toHaveText(selectedAnswer);
      await expect(card.getByTestId('answer-refusal')).toHaveCount(0);
      await expect(card.locator('.katex-error')).toHaveCount(0);
      await expect(page.getByText(/Прогресс этого решения слишком велик|This solution's progress is too large/)).toHaveCount(0);
      expect(await savedArgumentIntent(page)).toEqual(selectedIntent);
    });
