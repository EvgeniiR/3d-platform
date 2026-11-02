import { mkdirSync, writeFileSync } from 'node:fs';
import type { Locator } from '@playwright/test';
import { test, expect } from './fixtures';
import { createInitialState, reducer, toDocumentState } from '../src/app/store';
import { addPoint } from '../src/model/sceneObjects';
import { SYMBOL_SCALE } from '../src/math/dimension';
import {
  chooseMethod,
  forEachStep,
  libraryButton,
  libraryDialog,
  nextFrames,
  openStep,
  openWalkthrough,
  openWorkPanel,
  stepRows,
  useCoarsePointer,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
} from './helpers';

const cases = [
  { id: 'point-contact', kind: 'section', plane: ['A', 'X', 'Y'], step: 'Касание в вершине', scaled: false },
  { id: 'named-p-contact', kind: 'section', plane: ['P', 'Q', 'R'], step: 'Касание в вершине', scaled: false },
  { id: 'edge-contact', kind: 'section', plane: ['A', 'A1', 'X'], step: 'Касание по ребру', scaled: false },
  { id: 'scaled-equation', kind: 'plane-equation', plane: ['B', 'C1', 'D'], step: 'Свободный член', scaled: true },
  // The coordinate argument writes the cutting plane as f(x, y, z) = d with the chosen normal; the geometric ones write none.
  {
    id: 'scaled-cutting-plane',
    kind: 'section',
    plane: ['B', 'C1', 'D'],
    step: 'Уравнение секущей плоскости',
    scaled: true,
    method: 'coordinate',
    equation: '\\alpha: f(x,y,z)=d=-\\dfrac{3}{2}',
  },
  { id: 'scaled-distance-plane', kind: 'distance-point-plane', plane: ['B', 'C1', 'D'], step: 'Уравнение плоскости', scaled: true },
] as const;
const directory = '.runs/walkthrough/2026-09-13-math-contact-scale';

for (const profile of ['desktop', 'touch'] as const)
  test.describe(`${profile} exact contact and normalized equations`, () => {
    test.use({ viewport: { width: 1920, height: 1080 }, hasTouch: profile === 'touch', deviceScaleFactor: profile === 'touch' ? 2 : 1 });
    for (const example of cases)
      test(example.id, async ({ page }) => {
        const activate = (locator: Locator) => (profile === 'touch' ? locator.tap() : locator.click());
        if (profile === 'touch') await useCoarsePointer(page);
        let state = reducer(createInitialState(), { type: 'set-template', id: 'cube' });
        state = reducer(state, {
          type: 'set-template-param',
          key: 'a',
          value: example.scaled ? '3/2' : example.id === 'named-p-contact' ? '2' : '4',
        });
        state = reducer(state, { type: 'set-task-kind', kind: example.kind });
        if (example.scaled) state = reducer(state, { type: 'set-scale', scale: SYMBOL_SCALE });
        let scene = state.scene;
        if (!example.scaled && example.id !== 'named-p-contact')
          for (const [name, y, z] of [
            ['X', '-1', '0'],
            ['Y', '0', '-1'],
          ]) {
            scene = addPoint(scene, { name, role: 'aux', def: { kind: 'coords', x: '1', y, z } }).scene;
          }
        if (example.id === 'named-p-contact')
          for (const [name, x, y, z] of [
            ['P', '2', '2', '2'],
            ['Q', '3', '1', '2'],
            ['R', '3', '2', '1'],
          ]) {
            scene = addPoint(scene, { name, role: 'aux', def: { kind: 'coords', x, y, z } }).scene;
          }
        state = {
          ...state,
          scene,
          slots: { ...state.slots, plane: [...example.plane], ...(example.kind === 'distance-point-plane' ? { point: ['A'] } : {}) },
        };
        await page.goto('/');
        await waitForScene(page);
        await activate(libraryButton(page));
        const modal = libraryDialog(page);
        const chooser = page.waitForEvent('filechooser');
        await activate(modal.getByRole('button', { name: 'Открыть файл', exact: true }));
        await (
          await chooser
        ).setFiles({
          name: `${example.id}.json`,
          mimeType: 'application/json',
          buffer: Buffer.from(JSON.stringify(toDocumentState(state))),
        });
        await expect(modal).toBeHidden();
        await chooseMethod(page, 'method' in example ? example.method : 'coordinate');
        await openWalkthrough(page, { tap: profile === 'touch' });
        await expect(page.locator('.answer__value')).toHaveCount(0);
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
        await expect(page.locator('.step__title').filter({ hasText: example.step })).toHaveCount(0);
        await activate(page.getByRole('button', { name: 'Показать все шаги', exact: true }));
        const step = stepRows(page, example.step).first();
        await step.scrollIntoViewIfNeeded();
        await activate(step.locator('button.step'));
        await expect(step.locator('button.step')).toHaveAttribute('aria-pressed', 'true');
        if (example.scaled) {
          await expect(
            step
              .locator('annotation[encoding="application/x-tex"]')
              .filter({ hasText: 'equation' in example ? example.equation : '2X+2Y-2Z-3 = 0' }),
          ).toHaveCount(1);
        } else {
          await expect(step).toContainText('полупространстве');
          await expect(await openStep(page, 'Площадь пересечения')).toContainText('нулевую площадь');
          await activate(step.locator('button.step'));
        }
        await page.evaluate(() => document.fonts.ready);
        // Every step is read in turn: only the focused one writes its formulas out.
        const proofs: string[] = [];
        const overflowing: (string | null)[] = [];
        await forEachStep(page, async (row) => {
          proofs.push((await row.textContent()) ?? '');
          overflowing.push(
            ...(await row
              .locator('.katex-display')
              .evaluateAll((elements) =>
                elements.filter((element) => element.scrollWidth > element.clientWidth + 2).map((element) => element.textContent),
              )),
          );
        });
        expect(overflowing).toEqual([]);
        if (!example.scaled) {
          const proofText = proofs.join(' ');
          expect(proofText).not.toContain('2-угольник');
          expect(proofText).not.toContain('разбивается на треугольники');
        }
        await activate(step.locator('button.step'));
        const runtime = await page.evaluate(() => ({
          width: innerWidth,
          height: innerHeight,
          dpr: devicePixelRatio,
          coarse: matchMedia('(pointer: coarse)').matches,
          hover: matchMedia('(hover: hover)').matches,
          maxTouchPoints: navigator.maxTouchPoints,
        }));
        expect(runtime.coarse).toBe(profile === 'touch');
        expect(runtime.hover).toBe(profile !== 'touch');
        mkdirSync(directory, { recursive: true });
        writeFileSync(`${directory}/${profile}-${example.id}-profile.json`, JSON.stringify(runtime, null, 2));
        writeFileSync(`${directory}/${profile}-${example.id}-lesson.json`, JSON.stringify(toDocumentState(state), null, 2));
        await page.waitForSelector('.viewport canvas');
        await nextFrames(page);
        await page.screenshot({ path: `${directory}/${profile}-${example.id}.png` });
        await step.screenshot({ path: `${directory}/${profile}-${example.id}-detail.png` });
        await activate(page.getByRole('button', { name: 'Свернуть шаги', exact: true }));
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
        await expect(page.locator('.step__title').filter({ hasText: example.step })).toHaveCount(0);
        await expect(page.locator('.answer__value')).toHaveCount(0);
        await waitForStoredWork(page);
        await page.reload();
        await page.waitForSelector('.viewport canvas');
        // The folded walkthrough is what was saved: it returns with no step shown and the answer hidden, once the
        // proof is checked again.
        await expect(walkthroughCard(page)).toBeAttached({ timeout: 60_000 });
        await openWorkPanel(page, 'solution');
        await expect(walkthroughCard(page)).toBeVisible({ timeout: 60_000 });
        await expect(walkthroughCard(page).locator('.steps > li')).toHaveCount(0);
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
        await expect(page.locator('.answer__value')).toHaveCount(0);
      });
  });
