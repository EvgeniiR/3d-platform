import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { createInitialState, reducer } from '../src/app/store';
import { sceneFromTemplate } from '../src/model/sceneTemplate';
import { chooseMethod, nextFrames, openDocumentState, openWalkthrough, waitForScene, waitForStoredWork, walkthroughCard } from './helpers';

const texSelector = 'annotation[encoding="application/x-tex"]';
test.use({ viewport: { width: 1920, height: 1080 } });

const sources = [
  { mode: 'lateral-edge', params: { lateralEdge: 'sqrt(34)' }, source: /\\left\((?:S[A-D]|[A-D]S)\\right\)\^2.*=34-/ },
  { mode: 'apothem', params: { apothem: '5' }, source: /^\\ell\^\{2\}=25$/ },
] as const;

function pyramidLesson(source: (typeof sources)[number]) {
  const built = sceneFromTemplate('pyramid', { n: '4', a: '6', heightMode: source.mode, ...source.params });
  if (!built.ok) throw Error(built.error);
  const scene = {
    ...built.scene,
    title: `Pyramid defined by its ${source.mode}`,
    points: [...built.scene.points, { id: 'O', name: 'O', role: 'aux' as const, def: { kind: 'midpoint' as const, a: 'A', b: 'C' } }],
  };
  let state = { ...createInitialState(), scene, templateId: 'pyramid', templateParams: scene.template!.params };
  state = reducer(state, { type: 'set-task-kind', kind: 'distance-point-plane' });
  return { ...state, slots: { ...state.slots, point: ['O'], plane: ['S', 'A', 'B'] } };
}

async function press(target: Locator) {
  if (test.info().project.name === 'board') await target.tap();
  else await target.click();
}

/**
 * Reads the whole proof. A fresh walkthrough starts with its answer hidden and the steps folded; a
 * restored one (`restored`) comes back as the teacher left it, steps shown and answer shown.
 */
async function inspectProof(page: Page, source: RegExp, restored = false) {
  const card = walkthroughCard(page);
  if (!restored) {
    await expect(card.locator('.answer__hidden')).toBeVisible();
    await expect(card.locator('.answer__value')).toHaveCount(0);
    await press(card.getByRole('button', { name: 'Показать все шаги', exact: true }));
  }
  const rows = card.locator('.steps > li');
  const count = await rows.count();
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThanOrEqual(9);
  const formulas: string[] = [];
  const notes: string[] = [];
  for (let index = 0; index < count; index++) {
    await press(rows.nth(index).locator('button.step'));
    const active = card.getByTestId('walkthrough-step');
    await expect(active.locator('.step__note')).not.toHaveText('');
    await expect(active.locator('.katex-error')).toHaveCount(0);
    expect(
      await active
        .locator('.katex-display')
        .evaluateAll((elements) => elements.filter((element) => element.scrollWidth > element.clientWidth + 2).length),
    ).toBe(0);
    formulas.push(...(await active.locator(texSelector).allTextContents()).map((line) => line.replace(/\s/g, '')));
    notes.push((await active.locator('.step__note').textContent())!);
  }
  const stated = formulas.findIndex((line) => source.test(line));
  // Read the same height identity when its segment is parenthesized and its root follows inline.
  const heightIdentities = formulas.map((line) => line.replace(/^\\left\((OS|SO)\\right\)/, '$1').replace(/,\\quad(?:OS|SO)=4$/, ''));
  const derived = heightIdentities.findIndex((line) => /^(?:OS|SO)\^\{?2\}?=.*=16$/.test(line));
  // The given enters the height identity as its squared value (the lateral edge in the subtraction itself, the apothem as ℓ² just before it).
  expect(stated).toBeGreaterThanOrEqual(0);
  expect(derived).toBeGreaterThanOrEqual(stated);
  expect(heightIdentities.slice(stated, derived + 1).join('\n')).toMatch(/(?:OS|SO)\^\{?2\}?=.*-/);
  expect(notes.join('\n')).toMatch(/Пифагор/);
  expect(formulas.findIndex((line) => line.includes('\\dfrac{12}{5}'))).toBeGreaterThan(derived);
  expect(notes.join('\n')).not.toContain('Длина высоты задана');
  if (!restored) {
    await expect(card.locator('.answer__value')).toHaveCount(0);
    await press(card.getByRole('button', { name: 'Показать ответ', exact: true }));
  }
  await expect(card.getByTestId('answer-refusal')).toHaveCount(0);
  expect((await card.locator(`.answer__value ${texSelector}`).textContent())!.replace(/\s/g, '')).toContain('\\dfrac{12}{5}');
}

for (const source of sources) {
  test(`a pyramid defined by its ${source.mode} derives its height in the geometric proof and after reload`, async ({ page }) => {
    test.setTimeout(Math.max(test.info().timeout, 120_000));
    await page.goto('/?lang=ru');
    await waitForScene(page);
    await openDocumentState(page, pyramidLesson(source));
    await chooseMethod(page, 'synthetic');
    await openWalkthrough(page, { tap: test.info().project.name === 'board' });
    await inspectProof(page, source.source);
    await waitForStoredWork(page);
    await page.reload();
    await expect(page.locator('.viewport canvas')).toBeVisible();
    await expect
      .poll(() =>
        page
          .locator('.viewport-labels .scene-label__name')
          .allTextContents()
          .then((names) => names.sort()),
      )
      .toEqual(['A', 'B', 'C', 'D', 'O', 'S']);
    // The walkthrough returns as the teacher left it once its proof is validated afresh, and the
    // restored derivation reads exactly as it did.
    const card = walkthroughCard(page);
    await expect(card).toBeVisible();
    await expect(page.locator('.step-remote, .capture-bar')).toHaveCount(0);
    await expect(card.locator('.steps > li')).not.toHaveCount(0);
    await inspectProof(page, source.source, true);
    await nextFrames(page);
    await page.screenshot({ path: test.info().outputPath(`pyramid-${source.mode}-after-reload.png`), fullPage: true });
  });
}

test('the teacher can show why the distance from the apex to a base side is the slant height', async ({ page }, info) => {
  const built = sceneFromTemplate('pyramid', { n: '4', a: '6', h: '4', origin: 'center' });
  if (!built.ok) throw Error(built.error);
  const state = reducer(
    { ...createInitialState(), scene: built.scene, templateId: 'pyramid', templateParams: built.scene.template!.params },
    { type: 'set-task-kind', kind: 'distance-point-line' },
  );
  await page.goto('/?lang=ru');
  await waitForScene(page);
  await openDocumentState(page, { ...state, slots: { ...state.slots, point: ['S'], line: ['A', 'B'] } });
  const card = await openWalkthrough(page, { tap: info.project.name === 'board' });
  await press(card.getByRole('button', { name: 'Показать все шаги', exact: true }));
  const rows = card.locator('.steps > li');
  await expect(rows).toHaveCount(2);
  await press(rows.locator('button.step').filter({ hasText: /расстояние от точки S до прямой AB/ }));
  const active = card.getByTestId('walkthrough-step');
  const note = active.locator('.step__note');
  await expect(note).toContainText(/медиана (?:SH|HS) перпендикулярна AB/);
  await expect(note).toContainText('прямоугольный');
  const work = (await active.locator(texSelector).allTextContents()).map((line) => line.replace(/\s/g, ''));
  expect(work).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/^(?:SO|OS)=4.*(?:OH|HO)=.*=3$/),
      expect.stringMatching(/^(?:SH|HS)=\\sqrt\{(?:SO|OS)\^2\+(?:OH|HO)\^2\}=\\sqrt\{4\^2\+3\^2\}=5$/),
    ]),
  );
  await expect(active.locator('.katex-error')).toHaveCount(0);
  await info.attach('slant-height', { body: await page.screenshot(), contentType: 'image/png' });
  await press(card.getByRole('button', { name: 'Показать ответ', exact: true }));
  await expect(card.locator(`.answer__value ${texSelector}`)).toHaveText(/=\s*5$/);
});
