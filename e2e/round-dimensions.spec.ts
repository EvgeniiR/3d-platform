import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures';
import { createInitialState, reducer, toDocumentState } from '../src/app/store';
import { addPoint } from '../src/model/scene';
import { LIBRARY } from '../src/tasks/library';
import { nextFrames, openFigureEditor, openObjectCatalog, useCoarsePointer, waitForScene } from './helpers';

for (const profile of ['desktop', 'touch'] as const) {
  test.describe(`${profile} coordinate-derived body dimensions`, () => {
    test.use({ viewport: { width: 1920, height: 1080 }, hasTouch: profile === 'touch', deviceScaleFactor: profile === 'touch' ? 2 : 1 });
    for (const body of ['cylinder', 'cone'] as const) {
      test(`a moved ${body} axis has an explicit readable height derivation`, async ({ page }) => {
        if (profile === 'touch') await useCoarsePointer(page);
        await page.goto('/'); await waitForScene(page);
        await openFigureEditor(page);
        await page.getByLabel('Шаблон многогранника').selectOption(body);
        await page.getByLabel('Что найти', { exact: true }).selectOption('solid-volume');
        await openObjectCatalog(page);
        const name = body === 'cylinder' ? 'O₁' : 'S';
        await page.locator('.object-row').filter({ has: page.getByText(name, { exact: true }) }).click();
        await page.getByLabel(`x точки ${name}`, { exact: true }).fill(profile === 'touch' ? '-3' : '3');
        await page.getByLabel(`z точки ${name}`, { exact: true }).fill('4');
        await page.getByRole('button', { name: 'Решить', exact: true }).click();
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
        await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
        const height = page.locator('.step').filter({ has: page.locator('.step__title', { hasText: 'Высота по координатам' }) });
        await expect(height).toContainText('Квадрат расстояния');
        await expect(height).toContainText('h=5');
        await height.click();
        await expect(height).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('.answer__value')).toHaveCount(0);
        await expect(page.locator('.task-summary')).toContainText(`${name}(${profile === 'touch' ? '-3' : '3'}; 0; 4)`);
        await expect(page.locator('.task-summary')).not.toContainText('высота равна');
        const overflow = await height.locator('.katex-display').evaluateAll(elements => elements.filter(element => element.scrollWidth > element.clientWidth + 2).map(element => element.textContent));
        expect(overflow).toEqual([]);
        const directory = 'walkthrough/2026-09-13-round-dimensions';
        mkdirSync(directory, { recursive: true });
        await page.waitForSelector('.viewport canvas'); await nextFrames(page);
        await page.screenshot({ path: `${directory}/${profile}-${body}-height.png` });
        await height.screenshot({ path: `${directory}/${profile}-${body}-height-detail.png` });
        await page.getByRole('button', { name: 'Свернуть шаги', exact: true }).click();
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      });
    }
  });
}


for (const profile of ['desktop', 'touch'] as const) {
  test.describe(`${profile} section dimension provenance`, () => {
    test.use({ viewport: { width: 1920, height: 1080 }, hasTouch: profile === 'touch', deviceScaleFactor: profile === 'touch' ? 2 : 1 });
    for (const dependent of [false, true]) {
      test(`a transverse cylinder section explains its ${dependent ? 'dependent limitation' : 'authored endpoint radius'}`, async ({ page }) => {
        if (profile === 'touch') await useCoarsePointer(page);
        const task = LIBRARY.find(candidate => candidate.id === 'cylinder-transverse-section')!;
        let state = reducer(createInitialState(), { type: 'load-library-task', task });
        let scene = addPoint(state.scene, { name: 'I', role: 'aux', def: { kind: 'coords', x: '0', y: '0', z: '0' } }).scene;
        scene = addPoint(scene, { name: 'J', role: 'aux', def: { kind: 'coords', x: '0', y: '6', z: '8' } }).scene;
        scene = addPoint(scene, { name: 'T', role: 'aux', def: { kind: 'midpoint', a: 'I', b: 'J' } }).scene;
        scene = { ...scene, bodies: scene.bodies.map(body => ({ ...body, radius: { kind: 'to-point', from: 'I', to: dependent ? 'T' : 'J' } })) };
        state = { ...state, scene };
        await page.goto('/'); await waitForScene(page);
        await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
        const modal = page.getByRole('dialog', { name: 'Библиотека', exact: true });
        const chooser = page.waitForEvent('filechooser');
        await modal.getByRole('button', { name: 'Открыть файл', exact: true }).click();
        await (await chooser).setFiles({ name: 'section.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(toDocumentState(state))) });
        await expect(modal).toBeHidden();
        const overview = page.locator('.overview-card').filter({ has: page.locator('#figure-overview-heading') });
        await expect(overview).toContainText(dependent ? 'радиуса IT' : 'радиуса IJ');
        await expect(overview).not.toContainText('радиус основания 2');
        await expect(overview).toContainText('высота равна 5');
        await page.getByRole('button', { name: 'Решить', exact: true }).click();
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
        await expect(page.locator('.answer__value')).toHaveCount(0);
        if (dependent) await expect(page.locator('.callout').filter({ hasText: 'Вычисление радиуса из зависимого построения здесь не расписано' })).toBeVisible();
        else await expect(page.locator('.task-summary')).toContainText('J(0; 6; 8)');
        await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
        const proof = page.locator('.step').filter({ has: page.locator('.step__title', { hasText: dependent ? 'Сечение — круг' : 'Радиус по координатам' }) });
        await expect(proof).toContainText(dependent ? 'R=r=5' : 'r=10');
        await proof.click();
        await expect(proof).toHaveAttribute('aria-pressed', 'true');
        expect(await proof.locator('.katex-display').evaluateAll(elements => elements.some(element => element.scrollWidth > element.clientWidth + 2))).toBe(false);
        const directory = 'walkthrough/2026-09-13-round-section-dimensions';
        mkdirSync(directory, { recursive: true });
        await page.waitForSelector('.viewport canvas'); await nextFrames(page);
        const name = `${profile}-${dependent ? 'dependent' : 'endpoints'}`;
        await page.screenshot({ path: `${directory}/${name}.png` });
        await proof.screenshot({ path: `${directory}/${name}-detail.png` });
        await page.getByRole('button', { name: 'Свернуть шаги', exact: true }).click();
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      });
    }
  });
}
