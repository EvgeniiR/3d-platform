import { openTaskFields } from './helpers';
import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures';
import { createInitialState, reducer, toDocumentState } from '../src/app/store';
import { addPoint } from '../src/model/sceneObjects';
import { LIBRARY } from '../src/tasks/library';
import {
  chooseMethod,
  libraryButton,
  libraryDialog,
  nextFrames,
  openFigureEditor,
  openObjectCatalog,
  openWalkthrough,
  stepRows,
  useCoarsePointer,
  waitForScene,
  waitForStoredWork,
} from './helpers';

for (const profile of ['desktop', 'touch'] as const) {
  test.describe(`${profile} coordinate-derived body dimensions`, () => {
    test.use({ viewport: { width: 1920, height: 1080 }, hasTouch: profile === 'touch', deviceScaleFactor: profile === 'touch' ? 2 : 1 });
    for (const body of ['cylinder', 'cone'] as const) {
      test(`a moved ${body} axis has an explicit readable height derivation`, async ({ page }) => {
        if (profile === 'touch') await useCoarsePointer(page);
        await page.goto('/');
        await waitForScene(page);
        await openFigureEditor(page);
        await page.getByLabel('Заготовка фигуры').selectOption(body);
        await openTaskFields(page);
        await page.getByLabel('Что найти', { exact: true }).selectOption('solid-volume');
        await openObjectCatalog(page);
        const name = body === 'cylinder' ? 'O₁' : 'S';
        await page
          .locator('.object-row')
          .filter({ has: page.getByText(name, { exact: true }) })
          .click();
        await page.getByLabel(`x точки ${name}`, { exact: true }).fill(profile === 'touch' ? '-3' : '3');
        await page.getByLabel(`z точки ${name}`, { exact: true }).fill('4');
        await chooseMethod(page, 'coordinate');
        await openWalkthrough(page);
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
        await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
        const height = stepRows(page, 'Высота по координатам');
        await height.locator('button.step').click();
        await expect(height.locator('button.step')).toHaveAttribute('aria-pressed', 'true');
        await expect(height).toContainText('Квадрат расстояния');
        await expect(height).toContainText('h=5');
        await expect(page.locator('.answer__value')).toHaveCount(0);
        const overflow = await height
          .locator('.katex-display')
          .evaluateAll((elements) =>
            elements.filter((element) => element.scrollWidth > element.clientWidth + 2).map((element) => element.textContent),
          );
        expect(overflow).toEqual([]);
        const directory = '.runs/walkthrough/2026-09-13-round-dimensions';
        mkdirSync(directory, { recursive: true });
        await page.waitForSelector('.viewport canvas');
        await nextFrames(page);
        await page.screenshot({ path: `${directory}/${profile}-${body}-height.png` });
        await height.screenshot({ path: `${directory}/${profile}-${body}-height-detail.png` });
        await page.getByRole('button', { name: 'Свернуть шаги', exact: true }).click();
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      });
    }
  });
}

test.describe('selected round-body dimensions', () => {
  test.use({ viewport: { width: 1920, height: 1080 }, hasTouch: true });

  for (const kind of ['cone', 'cylinder'] as const) {
    test(`${kind} preserves its diameter and alternate height givens through reload and proof`, async ({ page }) => {
      if (kind === 'cylinder') await useCoarsePointer(page);
      await page.goto('/');
      await waitForScene(page);
      await openFigureEditor(page);
      await page.getByLabel('Заготовка фигуры').selectOption(kind);
      await page.getByLabel('Радиус основания', { exact: true }).fill('3');
      await page.getByLabel('Высота', { exact: true }).fill(kind === 'cone' ? '4' : '8');
      await page.getByLabel('Основание задано', { exact: true }).selectOption('diameter');
      await expect(page.getByLabel('Диаметр основания', { exact: true })).toHaveValue('6');
      const alternate = kind === 'cone' ? 'slant' : 'axial-diagonal';
      const label = kind === 'cone' ? 'Образующая' : 'Диагональ осевого сечения';
      await page.getByLabel('Высота определяется', { exact: true }).selectOption(alternate);
      await expect(page.getByLabel(label, { exact: true })).toHaveValue(kind === 'cone' ? '5' : '10');
      await expect(page.getByLabel('Высота', { exact: true })).toHaveCount(0);
      await expect(page.getByLabel('Радиус основания', { exact: true })).toHaveCount(0);
      await openTaskFields(page);
      await page.getByLabel('Что найти', { exact: true }).selectOption('solid-volume');
      await waitForStoredWork(page);
      await page.reload();
      await expect(page.locator('.viewport canvas')).toBeVisible();
      await openFigureEditor(page);
      await expect(page.getByLabel('Основание задано', { exact: true })).toHaveValue('diameter');
      await expect(page.getByLabel('Высота определяется', { exact: true })).toHaveValue(alternate);
      await chooseMethod(page, 'coordinate');
      const card = await openWalkthrough(page);
      await expect(card.locator('.statement--linked-view')).toContainText(
        kind === 'cone' ? 'диаметром основания 6' : 'Диаметр основания равен 6',
      );
      await expect(card.locator('.statement--linked-view')).toContainText(
        kind === 'cone' ? 'Образующая равна 5' : 'Диагональ осевого сечения равна 10',
      );
      await expect(card.locator('.statement--linked-view')).not.toContainText('высота равна');
      await expect(card.locator('.statement--linked-view')).not.toContainText('системе координат');
      await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
      const radius = stepRows(page, 'Радиус по диаметру');
      await radius.locator('button.step').click();
      await expect(radius).toContainText('D=6');
      const height = stepRows(page, 'Высота по заданным размерам');
      await height.locator('button.step').click();
      await expect(height).toContainText(kind === 'cone' ? 'h=4' : 'h=8');
      await expect(height).toContainText('по теореме Пифагора');
      await expect(page.locator('.answer__value')).toHaveCount(0);
    });
  }
});

for (const profile of ['desktop', 'touch'] as const) {
  test.describe(`${profile} section dimension provenance`, () => {
    test.use({ viewport: { width: 1920, height: 1080 }, hasTouch: profile === 'touch', deviceScaleFactor: profile === 'touch' ? 2 : 1 });
    for (const dependent of [false, true]) {
      test(`a transverse cylinder section explains its ${dependent ? 'dependent limitation' : 'authored endpoint radius'}`, async ({
        page,
      }) => {
        if (profile === 'touch') await useCoarsePointer(page);
        const task = LIBRARY.find((candidate) => candidate.id === 'cylinder-transverse-section')!;
        let state = reducer(createInitialState(), { type: 'load-library-task', task });
        let scene = addPoint(state.scene, { name: 'I', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } }).scene;
        scene = addPoint(scene, { name: 'J', role: 'aux', def: { kind: 'coords', x: '0', y: '6', z: '8' } }).scene;
        scene = addPoint(scene, { name: 'T', role: 'aux', def: { kind: 'midpoint', a: 'I', b: 'J' } }).scene;
        scene = {
          ...scene,
          bodies: scene.bodies.map((body) => ({ ...body, radius: { kind: 'to-point', from: 'I', to: dependent ? 'T' : 'J' } })),
        };
        state = { ...state, scene };
        await page.goto('/');
        await waitForScene(page);
        await libraryButton(page).click();
        const modal = libraryDialog(page);
        const chooser = page.waitForEvent('filechooser');
        await modal.getByRole('button', { name: 'Открыть файл', exact: true }).click();
        await (
          await chooser
        ).setFiles({ name: 'section.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(toDocumentState(state))) });
        await expect(modal).toBeHidden();
        const overview = page.getByRole('region', { name: 'Цилиндр', exact: true });
        await expect(overview).toContainText(dependent ? 'радиуса IT' : 'радиуса IJ');
        await expect(overview).not.toContainText('радиус основания 2');
        await expect(overview).toContainText('высота равна 5');
        await chooseMethod(page, 'coordinate');
        await openWalkthrough(page);
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
        await expect(page.locator('.answer__value')).toHaveCount(0);
        if (dependent)
          await expect(
            page.locator('.callout').filter({ hasText: 'Вычисление радиуса по построенным точкам здесь не расписано' }),
          ).toBeVisible();
        await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
        const proof = stepRows(page, dependent ? 'Сечение — круг' : 'Радиус по координатам');
        await proof.locator('button.step').click();
        if (dependent) await expect(proof.locator('annotation[encoding="application/x-tex"]')).toHaveText('R=O_{2}M=r=5');
        else await expect(proof).toContainText('r=10');
        await expect(proof.locator('button.step')).toHaveAttribute('aria-pressed', 'true');
        expect(
          await proof
            .locator('.katex-display')
            .evaluateAll((elements) => elements.some((element) => element.scrollWidth > element.clientWidth + 2)),
        ).toBe(false);
        const directory = '.runs/walkthrough/2026-09-13-round-section-dimensions';
        mkdirSync(directory, { recursive: true });
        await page.waitForSelector('.viewport canvas');
        await nextFrames(page);
        const name = `${profile}-${dependent ? 'dependent' : 'endpoints'}`;
        await page.screenshot({ path: `${directory}/${name}.png` });
        await proof.screenshot({ path: `${directory}/${name}-detail.png` });
        await page.getByRole('button', { name: 'Свернуть шаги', exact: true }).click();
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      });
    }
  });
}
