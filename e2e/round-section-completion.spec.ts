import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures';
import { createInitialState, reducer, toDocumentState } from '../src/app/store';
import { addPoint } from '../src/model/scene';
import { LIBRARY } from '../src/tasks/library';
import { nextFrames, useCoarsePointer, waitForScene } from './helpers';

const examples = [
  { name: 'cone-similarity', body: 'cone', r: '3', axial: false, z: '2', step: 'Радиус сечения из подобия' },
  { name: 'cone-similarity-radical', body: 'cone', r: '1+sqrt(2)', axial: false, z: '2', step: 'Радиус сечения из подобия' },
  { name: 'cylinder-rectangle-radical', body: 'cylinder', r: '1+sqrt(2)', axial: true, z: '0', step: 'Площадь сечения' },
  { name: 'sphere-pythagoras', body: 'sphere', r: '5', axial: false, z: '1', step: 'Радиус сечения по теореме Пифагора' },
  { name: 'cylinder-rectangle', body: 'cylinder', r: '3', axial: true, z: '0', step: 'Площадь сечения' },
  { name: 'cone-triangle', body: 'cone', r: '3', axial: true, z: '0', step: 'Площадь сечения' },
  { name: 'cylinder-minimal-givens', body: 'cylinder', r: '2', axial: false, z: '0', step: 'Плоскость, параллельная основаниям' },
] as const;

for (const profile of ['desktop', 'touch'] as const) {
  test.describe(`${profile} complete round section explanations`, () => {
    test.use({ viewport: { width: 1920, height: 1080 }, hasTouch: profile === 'touch', deviceScaleFactor: profile === 'touch' ? 2 : 1 });
    for (const example of examples) test(example.name, async ({ page }) => {
      if (profile === 'touch') await useCoarsePointer(page);
      let state = reducer(createInitialState(), { type: 'set-template', id: example.body });
      state = reducer(state, { type: 'set-template-param', key: 'r', value: example.r });
      if (example.body !== 'sphere') state = reducer(state, { type: 'set-template-param', key: 'h', value: '6' });
      state = reducer(state, { type: 'set-task-kind', kind: 'section' });
      if (example.name === 'cylinder-minimal-givens') {
        state = reducer(state, { type: 'load-library-task', task: LIBRARY.find(task => task.id === 'cylinder-transverse-section')! });
        const scene = addPoint(state.scene, { name: 'T', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '10' } }).scene;
        state = { ...state, scene: { ...scene, points: scene.points.map(point => point.id === 'O1' ? { ...point, def: { kind: 'midpoint', a: 'O', b: 'T' } } : point) } };
      } else {
        const coordinates = example.axial ? [['0', '0', '0'], ['1', '0', '0'], ['0', '0', '1']] : [['0', '0', example.z], ['1', '0', example.z], ['0', '1', example.z]];
        let scene = state.scene;
        for (const [index, [x, y, z]] of coordinates.entries()) scene = addPoint(scene, { name: ['P', 'Q', 'R'][index], role: 'aux', def: { kind: 'coords', x, y, z } }).scene;
        state = { ...state, scene, slots: { ...state.slots, plane: ['P', 'Q', 'R'] } };
      }
      await page.goto('/'); await waitForScene(page);
      await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
      const modal = page.getByRole('dialog', { name: 'Библиотека', exact: true });
      const chooser = page.waitForEvent('filechooser');
      await modal.getByRole('button', { name: 'Открыть файл', exact: true }).click();
      await (await chooser).setFiles({ name: `${example.name}.json`, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(toDocumentState(state))) });
      await expect(modal).toBeHidden();
      if (example.name === 'cylinder-minimal-givens') await expect(page.getByText(/Автоматическое условие не задаёт/)).toHaveCount(0);
      await page.getByRole('button', { name: 'Решить', exact: true }).click();
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      await expect(page.locator('.answer__value')).toHaveCount(0);
      await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
      const directory = 'walkthrough/2026-09-13-round-section-completion'; mkdirSync(directory, { recursive: true });
      if (example.axial) {
        const construction = page.locator('.step').filter({ has: page.locator('.step__title', { hasText: 'Осевое сечение' }) });
        await construction.click();
        await expect(construction).toHaveAttribute('aria-pressed', 'true');
        await expect(construction).toContainText('диаметр основания');
        await construction.screenshot({ path: `${directory}/${profile}-${example.name}-construction-detail.png` });
      }
      const step = page.locator('.step').filter({ has: page.locator('.step__title', { hasText: example.step }) });
      await step.click(); await expect(step).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('.answer__value')).toHaveCount(0);
      expect(await page.locator('.step .katex-display').evaluateAll(elements => elements.filter(element => element.scrollWidth > element.clientWidth + 2).map(element => element.textContent))).toEqual([]);
      await page.waitForSelector('.viewport canvas'); await nextFrames(page);
      await page.screenshot({ path: `${directory}/${profile}-${example.name}.png` });
      await step.screenshot({ path: `${directory}/${profile}-${example.name}-detail.png` });
      await page.getByRole('button', { name: 'Свернуть шаги', exact: true }).click();
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      await page.reload(); await page.waitForSelector('.viewport canvas');
      await expect(page.getByRole('button', { name: 'Решить', exact: true })).toBeVisible();
      await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      await expect(page.locator('.answer__value')).toHaveCount(0);
    });
  });
}
