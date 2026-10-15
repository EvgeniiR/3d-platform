import { mkdirSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { createInitialState, reducer, toDocumentState, type AppState } from '../src/app/store';
import { LIBRARY } from '../src/tasks/library';
import {
  chooseCameraView,
  exitWalkthrough,
  libraryButton,
  libraryDialog,
  nextFrames,
  openWalkthrough,
  showAllSteps,
  steadyReading,
  touchDrag,
  useCoarsePointer,
  viewMenuButton,
  waitForScene,
} from './helpers';

const evidence = '.runs/walkthrough/2026-09-13-school-methods-ui/footer-closure';
async function capture(page: Page, name: string) {
  mkdirSync(evidence, { recursive: true });
  await page.waitForSelector('.viewport canvas');
  await nextFrames(page);
  const profile = await page.evaluate(() => ({
    viewport: { width: innerWidth, height: innerHeight },
    coarsePointer: matchMedia('(pointer: coarse)').matches,
    noHover: matchMedia('(hover: none)').matches,
    maxTouchPoints: navigator.maxTouchPoints,
    devicePixelRatio,
  }));
  writeFileSync(`${evidence}/${name}.profile.json`, JSON.stringify(profile, null, 2));
  await page.screenshot({ path: `${evidence}/${name}.png` });
}
async function importLesson(page: Page, state: AppState) {
  await libraryButton(page).click();
  const modal = libraryDialog(page);
  const chooser = page.waitForEvent('filechooser');
  await modal.getByRole('button', { name: 'Открыть файл', exact: true }).click();
  await (
    await chooser
  ).setFiles({ name: 'lesson.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(toDocumentState(state))) });
  await expect(modal).toBeHidden();
  await page.waitForSelector('.viewport canvas');
}
async function taskPanel(page: Page, open: boolean) {
  const workspace = page.locator('.workspace');
  const isOpen = (await workspace.getAttribute('class'))!.includes('workspace--panel-right');
  if (isOpen === open) return;
  const ribbon = page.locator('.workspace__tabs');
  if (await ribbon.isVisible()) await ribbon.getByRole('button', { name: 'Задача', exact: true }).click();
  else if (open) await page.locator('.column-stub--right').click();
  else await page.getByRole('button', { name: 'Скрыть колонку «Задача»', exact: true }).click();
  await expect(workspace).toHaveClass(open ? /workspace--panel-right/ : /workspace--right-closed/);
  if (open)
    await expect
      .poll(async () => {
        const box = (await page.locator('.column--right').boundingBox())!;
        return box.x + box.width;
      })
      .toBeLessThanOrEqual((await page.viewportSize())!.width);
  await nextFrames(page);
}
async function closeConstruction(page: Page) {
  if (!(await page.locator('.workspace').getAttribute('class'))!.includes('workspace--panel-left')) return;
  const ribbon = page.locator('.workspace__tabs');
  if (await ribbon.isVisible()) await ribbon.getByRole('button', { name: 'Построение', exact: true }).click();
  else await page.getByRole('button', { name: 'Скрыть колонку «Построение»', exact: true }).click();
  await nextFrames(page);
}
async function scenePosition(page: Page) {
  return page.evaluate(() => {
    const box = document.querySelector('.viewport canvas')!.getBoundingClientRect();
    return {
      canvas: { x: box.x, y: box.y, width: box.width, height: box.height },
      points: [...document.querySelectorAll<HTMLElement>('[data-point-label]')].map((node) => [
        node.dataset.pointLabel,
        node.style.transform,
      ]),
    };
  });
}
async function footerClear(page: Page, side: 'left' | 'right') {
  const drawer = page.locator(`.column--${side}`);
  const footer = page.locator('.center-status');
  const edge = (await footer.boundingBox())!.y;
  await expect
    .poll(async () => {
      const box = (await drawer.boundingBox())!;
      return box.y + box.height;
    })
    .toBeLessThanOrEqual(edge + 1);
  // The strip as a whole, not its text: a narrow centre hands the row to the step remote.
  expect(
    await footer.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + 10, box.y + Math.min(10, box.height / 2));
      return hit !== null && node.contains(hit);
    }),
  ).toBe(true);
}

for (const profile of [
  { id: 'desktop-1920', width: 1920, height: 1080, coarse: false },
  { id: 'coarse-1920', width: 1920, height: 1080, coarse: true },
  { id: 'coarse-900', width: 900, height: 900, coarse: true },
  { id: 'mobile-390', width: 390, height: 844, coarse: true },
]) {
  test.describe(profile.id, () => {
    test.use({ hasTouch: profile.coarse });
    test(`task guidance follows the visible entry with open and collapsed panels on ${profile.id}`, async ({ page }) => {
      await page.setViewportSize(profile);
      if (profile.coarse) await useCoarsePointer(page);
      await page.goto('/');
      await waitForScene(page);
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(profile.coarse);
      expect(await page.evaluate(() => matchMedia('(hover: none)').matches)).toBe(profile.coarse);
      expect(await page.evaluate(() => navigator.maxTouchPoints > 0)).toBe(profile.coarse);
      const lesson = LIBRARY.find((task) => task.id === 'cylinder-transverse-section')!;
      await importLesson(page, reducer(createInitialState(), { type: 'load-library-task', task: lesson }));
      await closeConstruction(page);
      await taskPanel(page, false);
      const footer = page.locator('.center-status__text');
      await expect(footer).toContainText('«Задача» → «Разбор решения»');
      await expect(footer).not.toContainText('правой колонке');
      await capture(page, `${profile.id}-collapsed`);
      await taskPanel(page, true);
      await expect(footer).toContainText(profile.width > 1400 ? '«Разбор решения» в правой колонке' : '«Разбор решения» в панели «Задача»');
      if (profile.width <= 1400) await footerClear(page, 'right');
      await openWalkthrough(page);
      await expect(footer).toContainText('Разбор решения: шаг 0 из');
      await showAllSteps(page);
      const widths = await page
        .locator('.walkthrough__lines .formula--block')
        .evaluateAll((nodes) => nodes.map((node) => ({ client: node.clientWidth, scroll: node.scrollWidth })));
      mkdirSync(evidence, { recursive: true });
      writeFileSync(`${evidence}/${profile.id}-formula-widths.json`, JSON.stringify(widths, null, 2));
      await capture(page, `${profile.id}-open`);
      await exitWalkthrough(page);
      await expect(footer).toContainText('Решение готово — шаги и ответ в «Разборе решения»');
    });
  });
}

for (const profile of [
  { id: 'board-1920', width: 1920, height: 1080, dpr: 2 },
  { id: 'board-900', width: 900, height: 900, dpr: 1 },
  { id: 'mobile-390', width: 390, height: 844, dpr: 1 },
]) {
  test.describe(profile.id, () => {
    test.use({ hasTouch: true, deviceScaleFactor: profile.dpr });
    test('an inspector opened during the walkthrough leaves complete guidance visible', async ({ page }) => {
      await page.setViewportSize(profile);
      await useCoarsePointer(page);
      await page.goto('/');
      await waitForScene(page);
      expect(
        await page.evaluate(
          () => matchMedia('(pointer: coarse)').matches && matchMedia('(hover: none)').matches && navigator.maxTouchPoints > 0,
        ),
      ).toBe(true);
      expect(await page.evaluate(() => devicePixelRatio)).toBe(profile.dpr);
      let state = reducer(createInitialState(), { type: 'load-library-task', task: LIBRARY[0] });
      state = {
        ...state,
        scene: {
          ...state.scene,
          points: [...state.scene.points, { id: 'review-M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'B1', b: 'D1' } }],
          segments: [...state.scene.segments, { id: 'review-B1M', a: 'B1', b: 'review-M', kind: 'drawn' }],
        },
      };
      await importLesson(page, state);
      // Where the problem is a drawer, its tab opens it first.
      if (profile.width <= 1400) await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача', exact: true }).tap();
      await page.getByRole('button', { name: 'Разбор решения', exact: true }).tap();
      await expect(page.getByTestId('walkthrough')).toBeVisible();
      // The entry reshapes the centre column, the reshaping refits the camera, and every
      // label moves with it — a chain that outlasts a frame or two. A reading taken inside
      // it is of a camera that never stood there, and every comparison below is against it.
      // An untouched automatic frame follows the drawers; the teacher's chosen view never does,
      // and that is the camera this inspection must leave where it stands. Where the construction
      // column stands in the grid (above 1400 px) opening it reshapes the canvas, so the camera
      // is compared only where the column is a drawer over an unchanged canvas.
      await chooseCameraView(page, 'изометрия');
      const compact = profile.width <= 1400;
      const before = await steadyReading(page, () => scenePosition(page), 'the camera after the entry into the walkthrough');
      expect(before.points.length).toBeGreaterThanOrEqual(8);
      if (compact) await page.locator('.workspace__tabs').getByRole('button', { name: 'Построение', exact: true }).tap();
      else await page.locator('.column-stub--left').tap();
      await page.locator('.object-row').filter({ hasText: 'B₁M' }).click();
      const inspector = page.locator('.object-inspector');
      await expect(inspector).toBeVisible();
      if (compact) await footerClear(page, 'left');
      if (compact) expect(await scenePosition(page)).toEqual(before);
      // Selecting the row selects the segment, and the strip says what can be built from it;
      // the card keeps its own progress.
      await expect(page.locator('.center-status__text')).toContainText('B₁M');
      await expect(page.getByTestId('walkthrough').locator('.walkthrough__counter')).toHaveText(/^Шагов: \d+$/);
      await capture(page, `${profile.id}-inspector`);
      await inspector.getByRole('button', { name: 'Показать размеры', exact: true }).tap();
      await expect(inspector).toContainText('2√2');
      if (compact) await footerClear(page, 'left');
      if (compact) expect(await scenePosition(page)).toEqual(before);
      await capture(page, `${profile.id}-measurement`);
      // On a phone the open drawer covers the whole header, «Вид» with it: close it first.
      if (profile.width <= 760) {
        await page.locator('.workspace__tabs').getByRole('button', { name: 'Построение', exact: true }).tap();
        await expect(page.locator('.column--left')).not.toBeInViewport();
      }
      const appearance = viewMenuButton(page);
      await appearance.tap();
      await expect(appearance).toHaveAttribute('aria-expanded', 'true');
      const menu = page.locator('.popover__panel');
      await menu.getByRole('button', { name: 'По умолчанию', exact: true }).tap();
      if (await menu.evaluate((node) => node.scrollHeight > node.clientHeight)) {
        const area = (await menu.boundingBox())!;
        await touchDrag(page, { x: area.x + area.width / 2, y: area.y + area.height - 20 }, 0, -250);
        await expect.poll(() => menu.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
      }
      await menu.getByText('Названия вершин', { exact: true }).scrollIntoViewIfNeeded();
      const menuBox = (await menu.boundingBox())!;
      expect(menuBox.y).toBeGreaterThanOrEqual(0);
      const opener = (await appearance.boundingBox())!;
      // The list hangs below its button in the drawing's header and stays inside the window.
      expect(menuBox.y).toBeGreaterThanOrEqual(opener.y + opener.height);
      expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(profile.height);
      if (profile.width <= 900) await capture(page, `${profile.id}-appearance-scrolled`);
      expect(Number(await menu.evaluate((node) => getComputedStyle(node).zIndex))).toBeLessThan(100);
      await appearance.tap();
      await expect(appearance).toHaveAttribute('aria-expanded', 'false');
      if (compact) {
        expect(await scenePosition(page)).toEqual(before);
        await page.locator('.workspace__tabs').getByRole('button', { name: 'Построение', exact: true }).tap();
        await nextFrames(page);
        expect(await scenePosition(page)).toEqual(before);
      }
    });
  });
}

test.describe('coarse figure warnings', () => {
  test.use({ hasTouch: true });
  for (const width of [900, 390]) {
    test(`a unique long figure warning stays accessible below a drawer at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await useCoarsePointer(page);
      await page.goto('/');
      await waitForScene(page);
      expect(
        await page.evaluate(
          () => matchMedia('(pointer: coarse)').matches && matchMedia('(hover: none)').matches && navigator.maxTouchPoints > 0,
        ),
      ).toBe(true);
      let state = createInitialState();
      for (const axis of ['x', 'y', 'z'] as const) state = reducer(state, { type: 'set-point-coord', id: 'A', axis, value: '2' });
      await importLesson(page, state);
      await nextFrames(page);
      await chooseCameraView(page, 'изометрия');
      await nextFrames(page);
      const before = await scenePosition(page);
      await page.locator('.workspace__tabs').getByRole('button', { name: 'Построение', exact: true }).click();
      await footerClear(page, 'left');
      await expect(page.locator('.center-status__text')).toContainText('Вершина A лежит внутри выпуклой оболочки');
      expect(await scenePosition(page)).toEqual(before);
      await capture(page, `warning-${width}`);
    });
  }
});
