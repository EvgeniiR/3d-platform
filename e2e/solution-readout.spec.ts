import { openWorkPanel } from './helpers';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import katex from 'katex';
import { test, expect } from './fixtures';
import {
  forEachStep,
  libraryButton,
  libraryDialog,
  nextFrames,
  openStep,
  openWalkthrough,
  stepRows,
  useCoarsePointer,
  waitForScene,
  walkthroughEntry,
} from './helpers';
import { createInitialState, reducer, toDocumentState, type AppState } from '../src/app/store';
import { addPoint } from '../src/model/sceneObjects';
import { LIBRARY } from '../src/tasks/library';
import { solve } from '../src/solve/solvers';
import { libraryInput } from '../src/tasks/libraryCorpus.testSupport';
import type { TaskKind } from '../src/solve/types';
import { FORMULA_FIT_LEAST } from '../src/ui/atoms';

const evidence = '.runs/walkthrough/2026-09-13-school-methods-ui/solution-readout-recovery';
const normalIds = ['cube-planes-angle', 'cube-line-plane', 'cube-distance-point-plane', 'cube-plane-equation', 'cube-section-triangle'];
const normalKinds = ['angle-planes', 'angle-line-plane', 'distance-point-plane', 'plane-equation', 'section'];
// A normal is written \vec{w} (the product) and \vec{n} (the chosen one); the coordinate section proof writes \mathbf m and \mathbf n.
const PRODUCT = /^\\(?:vec\{w|mathbf m)/;
const CHOSEN = /^\\(?:vec\{n|mathbf n)/;
const normalFormulas = LIBRARY.filter(
  (task) => normalKinds.includes(task.kind) && !['cylinder', 'cone', 'sphere'].includes(task.template.id),
).flatMap((task) => {
  const result = solve(task.kind, libraryInput(task).input);
  if (!result.ok) throw new Error(`${task.id}: ${result.error}`);
  return result.solution.steps
    .filter((step) => step.lines.some((line) => PRODUCT.test(line) || CHOSEN.test(line)))
    .flatMap((step) =>
      step.lines.map((tex) => ({
        id: task.id,
        kind: task.kind,
        step: step.title,
        tex,
        html: katex.renderToString(tex, { displayMode: true, throwOnError: true, strict: false }),
      })),
    );
});
async function importState(page: Page, state: AppState, name: string) {
  const title = `Readout: ${name}`;
  state = { ...state, scene: { ...state.scene, title } };
  await libraryButton(page).click();
  const library = libraryDialog(page);
  const chooser = page.waitForEvent('filechooser');
  await library.getByRole('button', { name: 'Открыть файл', exact: true }).click();
  await (
    await chooser
  ).setFiles({ name: `${name}.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(toDocumentState(state))) });
  const confirm = page.getByRole('dialog', { name: 'Открыть другую задачу?', exact: true });
  await expect(library).toBeHidden();
  const currentTitle = page.getByRole('textbox', { name: 'Название задачи', exact: true });
  await expect.poll(async () => (await confirm.isVisible()) || (await currentTitle.inputValue()) === title).toBe(true);
  if (await confirm.isVisible()) await confirm.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(currentTitle).toHaveValue(title);
  await openWorkPanel(page, 'problem');
  await expect(walkthroughEntry(page)).toBeVisible();
}
async function shot(page: Page, name: string) {
  mkdirSync(evidence, { recursive: true });
  await page.waitForSelector('.viewport canvas');
  await nextFrames(page);
  await page.screenshot({ path: `${evidence}/${name}.png` });
}
for (const profile of [
  { id: 'desktop', width: 1920, height: 1080, coarse: false, dpr: 1, content: 600 },
  { id: 'board', width: 1920, height: 1080, coarse: true, dpr: 2, content: 600 },
  { id: 'compact-board', width: 900, height: 900, coarse: true, dpr: 1, content: 280 },
  { id: 'narrow-touch', width: 390, height: 844, coarse: true, dpr: 1, content: 290 },
])
  test.describe(`normal readout ${profile.id}`, () => {
    test.use({ viewport: profile, hasTouch: profile.coarse, deviceScaleFactor: profile.dpr });
    test('computed products, chosen normals and downstream cards fit the actual font-loaded panel', async ({ page }) => {
      test.setTimeout(90_000);
      if (profile.coarse) await useCoarsePointer(page);
      await page.goto('/');
      await waitForScene(page);
      const runtime = await page.evaluate(() => ({
        width: innerWidth,
        height: innerHeight,
        dpr: devicePixelRatio,
        coarse: matchMedia('(pointer: coarse)').matches,
        noHover: matchMedia('(hover: none)').matches,
        touchPoints: navigator.maxTouchPoints,
      }));
      expect(runtime.coarse).toBe(profile.coarse);
      expect(runtime.noHover).toBe(profile.coarse);
      expect(runtime.touchPoints > 0).toBe(profile.coarse);
      expect(runtime.dpr).toBe(profile.dpr);
      const measured: { id: string; width: number; fontSize: string; lines: string[] }[] = [];
      for (const id of normalIds) {
        let state = reducer(createInitialState(), { type: 'load-library-task', task: LIBRARY.find((task) => task.id === id)! });
        state = { ...state, solutionMethod: 'coordinate' };
        await importState(page, state, id);
        await openWalkthrough(page);
        await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
        await page.evaluate(async () => {
          await document.fonts.ready;
        });
        // Only the focused step writes its formulas out, so every step is read in turn.
        let last = -1;
        const overflowing: (string | null)[] = [];
        const scales: number[] = [];
        const wrapped: (string | null)[] = [];
        await forEachStep(page, async (row, index) => {
          if ((await row.locator('annotation').allTextContents()).some((line) => PRODUCT.test(line))) last = index;
          overflowing.push(
            ...(await row
              .locator('.formula--block')
              .evaluateAll((nodes) => nodes.filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.textContent))),
          );
          // The share a line is drawn at to fit its card (`Formula`'s `fit`), 1 when it needs none.
          scales.push(
            ...(await row
              .locator('.formula--block')
              .evaluateAll((nodes) => nodes.map((node) => Number((node as HTMLElement).style.getPropertyValue('--formula-fit') || 1)))),
          );
          wrapped.push(...(await row.locator('.formula--block[data-wrap]').evaluateAll((nodes) => nodes.map((node) => node.textContent))));
        });
        expect(last).toBeGreaterThanOrEqual(0);
        expect(overflowing).toEqual([]);
        expect(Math.min(...scales), 'no line is drawn below the smallest fit share').toBeGreaterThanOrEqual(FORMULA_FIT_LEAST);
        expect(wrapped).toEqual([]);
        const card = stepRows(page).nth(last);
        await card.locator('button.step').click();
        const lines = await card.locator('annotation').allTextContents();
        expect(lines.some((line) => PRODUCT.test(line))).toBe(true);
        expect(lines.some((line) => CHOSEN.test(line) && /\\cdot \\(?:vec\{w|mathbf m)/.test(line))).toBe(true);
        const dimensions = await card
          .locator('.formula--block')
          .first()
          .evaluate((element) => ({ width: element.clientWidth, fontSize: getComputedStyle(element).fontSize }));
        expect(dimensions.width, 'the card leaves the formulas a readable width').toBeGreaterThanOrEqual(profile.content);
        measured.push({ id, ...dimensions, lines });
        if (profile.id === 'desktop' || profile.id === 'narrow-touch' || id === normalIds[0]) {
          mkdirSync(evidence, { recursive: true });
          await card.screenshot({ path: `${evidence}/${profile.id}-${id}-normal.png` });
        }
        if (id === normalIds[0]) {
          if (profile.id === 'desktop') await shot(page, 'desktop-normal-overview');
          const norms = await openStep(page, 'Скалярное произведение и длины');
          await norms.screenshot({ path: `${evidence}/${profile.id}-normal-norms.png` });
        }
      }
      const failures = await page.evaluate(
        async ({ formulas, width, least }) => {
          const host = document.createElement('div');
          host.className = 'formula formula--block';
          host.style.cssText = `position:fixed;left:-10000px;visibility:hidden;width:${width}px`;
          document.body.append(host);
          host.innerHTML = formulas.map((formula) => formula.html).join('');
          void host.offsetHeight;
          await document.fonts.ready;
          const failures: { id: string; kind: string; tex: string; actual: number }[] = [];
          for (const formula of formulas) {
            host.innerHTML = formula.html;
            // A line wider than the card is drawn smaller to fit; it fails only when that needs less than the smallest share.
            const share = (width / host.scrollWidth) * 0.99;
            if (host.scrollWidth > width + 1 && share < least)
              failures.push({ id: formula.id, kind: formula.kind, tex: formula.tex, actual: host.scrollWidth });
          }
          host.remove();
          return failures;
        },
        { formulas: normalFormulas, width: Math.min(...measured.map((row) => row.width)), least: FORMULA_FIT_LEAST },
      );
      writeFileSync(
        `${evidence}/${profile.id}-width.json`,
        JSON.stringify({ runtime, measured, formulas: normalFormulas.length, failures }, null, 2),
      );
      expect(failures).toEqual([]);
    });
  });

function roundState(body: 'cone' | 'cylinder' | 'sphere', axial = false): AppState {
  let state = reducer(createInitialState(), { type: 'set-template', id: body });
  state = reducer(state, { type: 'set-template-param', key: 'r', value: '3' });
  if (body !== 'sphere') state = reducer(state, { type: 'set-template-param', key: 'h', value: '6' });
  state = reducer(state, { type: 'set-task-kind', kind: 'section' });
  // These fixtures deliberately test the round body's own formula argument.
  state = reducer(state, { type: 'set-solution-method', method: 'coordinate' });
  let scene = state.scene;
  const coordinates = axial
    ? [
        ['0', '0', '0'],
        ['1', '0', '0'],
        ['0', '0', '1'],
      ]
    : [
        ['0', '0', '2'],
        ['1', '0', '2'],
        ['0', '1', '2'],
      ];
  for (const [index, [x, y, z]] of coordinates.entries())
    scene = addPoint(scene, { name: ['P', 'Q', 'R'][index], role: 'aux', def: { kind: 'coords', x, y, z } }).scene;
  return { ...state, scene, slots: { ...state.slots, plane: ['P', 'Q', 'R'] } };
}
const disclosureCases: { id: string; state: AppState; conclusion: RegExp }[] = [
  ...(['cone', 'cylinder', 'sphere'] as const).map((body) => ({
    id: `${body}-circle`,
    state: roundState(body),
    conclusion: /круг|основани/,
  })),
  ...(['cone', 'cylinder'] as const).map((body) => ({
    id: `${body}-axial`,
    state: roundState(body, true),
    conclusion: body === 'cone' ? /треугольник/ : /прямоугольник/,
  })),
  {
    id: 'polyhedron-triangle',
    state: {
      ...reducer(createInitialState(), { type: 'load-library-task', task: LIBRARY.find((task) => task.id === 'cube-section-triangle')! }),
      solutionMethod: 'coordinate' as const,
    },
    // The coordinate proof states the section as the intersection of the plane with the solid, a triangle on three vertices.
    conclusion: /\\alpha\\cap\\mathcal B=BDA_\{1\}/,
  },
  ...(
    [
      ['distance-point-plane', { point: ['D'], plane: ['A', 'B', 'C'] }, /расстояние равно нулю/],
      ['distance-skew-lines', { l1: ['A', 'C'], l2: ['B', 'D'] }, /пересекаются/],
      ['triangle-area', { tri: ['A', 'M', 'B'] }, /одной прямой/],
      ['tetrahedron-volume', { tetra: ['A', 'B', 'C', 'D'] }, /одной плоскости/],
    ] as [TaskKind, Record<string, string[]>, RegExp][]
  ).map(([kind, slots, conclusion]) => {
    let state = reducer(createInitialState(), { type: 'set-task-kind', kind });
    if (kind === 'triangle-area')
      state = { ...state, scene: addPoint(state.scene, { name: 'M', role: 'aux', def: { kind: 'coords', x: '2', y: '0', z: '0' } }).scene };
    return { id: kind, state: { ...state, slots, solutionMethod: 'coordinate' as const }, conclusion };
  }),
];
test.describe('solution conclusion disclosure', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });
  for (const example of disclosureCases)
    test(`${example.id} keeps its conclusion behind step disclosure`, async ({ page }) => {
      await page.goto('/');
      await waitForScene(page);
      await importState(page, example.state, example.id);
      if (example.state.scene.bodies.length > 0) {
        await expect(page.getByRole('tab', { name: 'Задача', exact: true })).toHaveAttribute('aria-selected', 'true');
        await expect(page.locator('#work-problem .solution-method__name')).toHaveText('По формулам тела');
      }
      const solution = await openWalkthrough(page);
      if (example.state.scene.bodies.length > 0)
        await expect(page.getByRole('tab', { name: 'Решение', exact: true })).toHaveAttribute('aria-selected', 'true');
      await expect(solution.locator('.answer__value')).toHaveCount(0);
      await expect(solution.locator('.step')).toHaveCount(0);
      await expect(solution.locator('.callout')).toHaveCount(0);
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      if (example.id === 'cone-circle') {
        await solution.scrollIntoViewIfNeeded();
        await shot(page, 'cone-concealed');
      }
      await solution.getByRole('button', { name: 'Показать ответ', exact: true }).click();
      await expect(solution.locator('.answer__value')).toBeVisible();
      await expect(solution.locator('.step')).toHaveCount(0);
      await expect(solution.locator('.callout')).toHaveCount(0);
      await solution.getByRole('button', { name: 'Скрыть ответ', exact: true }).click();
      await solution.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
      let concluded = false;
      await forEachStep(page, async (row) => {
        const notes = await row.locator('.step__note').allTextContents();
        const formulas = await row.locator('annotation').allTextContents();
        if ([...notes, ...formulas].some((text) => example.conclusion.test(text))) concluded = true;
      });
      expect(concluded, 'one of the steps states the conclusion').toBe(true);
      if (example.id === 'cone-circle') {
        const radius = await openStep(page, 'Радиус сечения из подобия');
        await radius.screenshot({ path: `${evidence}/cone-revealed-conclusion.png` });
      }
      await solution.getByRole('button', { name: 'Свернуть шаги', exact: true }).click();
      await expect(solution.locator('.step')).toHaveCount(0);
      await expect(solution.locator('.callout')).toHaveCount(0);
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      if (example.id === 'cone-circle') await shot(page, 'cone-collapsed');
    });
  test('dependent round dimension limitations remain visible before any result is disclosed', async ({ page }) => {
    let state = reducer(createInitialState(), { type: 'set-template', id: 'cylinder' });
    state = reducer(state, { type: 'set-task-kind', kind: 'solid-volume' });
    state = reducer(state, { type: 'set-solution-method', method: 'coordinate' });
    let scene = addPoint(state.scene, { name: 'T', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '10' } }).scene;
    scene = {
      ...scene,
      points: scene.points.map((point) => (point.id === 'O1' ? { ...point, def: { kind: 'midpoint', a: 'O', b: 'T' } } : point)),
    };
    state = { ...state, scene };
    await page.goto('/');
    await waitForScene(page);
    await importState(page, state, 'dependent-height');
    await expect(page.getByRole('tab', { name: 'Задача', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#work-problem .solution-method__name')).toHaveText('По формулам тела');
    const solution = await openWalkthrough(page);
    await expect(page.getByRole('tab', { name: 'Решение', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(solution.locator('.callout')).toContainText('из зависимого построения здесь не расписано');
    await expect(solution.locator('.step')).toHaveCount(0);
    await expect(solution.locator('.answer__value')).toHaveCount(0);
    await solution.scrollIntoViewIfNeeded();
    await shot(page, 'dependent-limit-concealed');
  });
});
