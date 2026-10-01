import { mkdirSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { createInitialState, reducer, toDocumentState, type AppState } from '../src/app/store';
import { LIBRARY } from '../src/tasks/library';
import { chooseCameraView, nextFrames, steadyReading, touchDrag, useCoarsePointer, waitForScene } from './helpers';

const evidence = 'walkthrough/2026-09-13-school-methods-ui/footer-closure';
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
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  const chooser = page.waitForEvent('filechooser');
  await modal.getByRole('button', { name: 'Открыть файл', exact: true }).click();
  await (await chooser).setFiles({ name: 'lesson.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(toDocumentState(state))) });
  await expect(modal).toBeHidden();
  await page.waitForSelector('.viewport canvas');
}
async function taskPanel(page: Page, open: boolean) {
  const workspace = page.locator('.workspace');
  const isOpen = (await workspace.getAttribute('class'))!.includes('workspace--panel-right');
  if (isOpen === open) return;
  const ribbon = page.locator('.workspace__tabs');
  if (await ribbon.isVisible()) await ribbon.getByRole('button', { name: 'Задача и решение', exact: true }).click();
  else if (open) await page.locator('.column-stub--right').click();
  else await page.getByRole('button', { name: 'Скрыть колонку «Задача и решение»', exact: true }).click();
  await expect(workspace).toHaveClass(open ? /workspace--panel-right/ : /workspace--right-closed/);
  if (open) await expect.poll(async () => { const box = (await page.locator('.column--right').boundingBox())!; return box.x + box.width; }).toBeLessThanOrEqual((await page.viewportSize())!.width);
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
    return { canvas: { x: box.x, y: box.y, width: box.width, height: box.height }, points: [...document.querySelectorAll<HTMLElement>('[data-point-label]')].map((node) => [node.dataset.pointLabel, node.style.transform]) };
  });
}
async function footerClear(page: Page, side: 'left' | 'right') {
  const drawer = page.locator(`.column--${side}`);
  const footer = page.locator('.center-status');
  const edge = (await footer.boundingBox())!.y;
  await expect.poll(async () => { const box = (await drawer.boundingBox())!; return box.y + box.height; }).toBeLessThanOrEqual(edge + 1);
  // The strip as a whole, not its text: a narrow centre hands the row to the step remote.
  expect(await footer.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + 10, box.y + Math.min(10, box.height / 2));
    return hit !== null && node.contains(hit);
  })).toBe(true);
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
    await page.setViewportSize(profile); if (profile.coarse) await useCoarsePointer(page);
    await page.goto('/'); await waitForScene(page);
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(profile.coarse);
    expect(await page.evaluate(() => matchMedia('(hover: none)').matches)).toBe(profile.coarse);
    expect(await page.evaluate(() => navigator.maxTouchPoints > 0)).toBe(profile.coarse);
    const lesson = LIBRARY.find((task) => task.id === 'cylinder-transverse-section')!;
    await importLesson(page, reducer(createInitialState(), { type: 'load-library-task', task: lesson }));
    await closeConstruction(page); await taskPanel(page, false);
    const footer = page.locator('.center-status__text');
    const entry = profile.width > 1400 ? 'Задача' : 'Задача и решение';
    await expect(footer).toContainText(`«${entry}» → «Решить»`);
    await expect(footer).not.toContainText('правой колонке');
    await capture(page, `${profile.id}-collapsed`);
    await taskPanel(page, true);
    await expect(footer).toContainText(profile.width > 1400 ? '«Решить» в правой колонке' : '«Решить» в панели «Задача и решение»');
    if (profile.width <= 1400) await footerClear(page, 'right');
    await page.getByRole('button', { name: 'Решить', exact: true }).click();
    await expect(footer).toContainText('Задача решена');
    await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
    const widths = await page.locator('.step .formula--block').evaluateAll((nodes) => nodes.map((node) => ({ client: node.clientWidth, scroll: node.scrollWidth })));
    mkdirSync(evidence, { recursive: true });
    writeFileSync(`${evidence}/${profile.id}-formula-widths.json`, JSON.stringify(widths, null, 2));
    await capture(page, `${profile.id}-open`);
    await taskPanel(page, false);
    await expect(footer).toContainText(`«${entry}» → шаги и ответ`);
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
    test('read-only inspector leaves complete guidance visible and keeps the same camera', async ({ page }) => {
      await page.setViewportSize(profile); await useCoarsePointer(page);
      await page.goto('/'); await waitForScene(page);
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches && matchMedia('(hover: none)').matches && navigator.maxTouchPoints > 0)).toBe(true);
      expect(await page.evaluate(() => devicePixelRatio)).toBe(profile.dpr);
      let state = reducer(createInitialState(), { type: 'load-library-task', task: LIBRARY[0] });
      state = { ...state, scene: { ...state.scene,
        points: [...state.scene.points, { id: 'review-M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'B1', b: 'D1' } }],
        segments: [...state.scene.segments, { id: 'review-B1M', a: 'B1', b: 'review-M', kind: 'drawn' }],
      } };
      await importLesson(page, state);
      await page.getByRole('button', { name: 'Режим показа', exact: true }).click();
      // The switch reshapes the centre column, the reshaping refits the camera, and every
      // label moves with it — a chain that outlasts a frame or two. A reading taken inside
      // it is of a camera that never stood there, and every comparison below is against it.
      // An untouched automatic frame follows the drawers; the teacher's chosen view never does,
      // and that is the camera this inspection must leave where it stands.
      await chooseCameraView(page, 'изометрия');
      const before = await steadyReading(page, () => scenePosition(page), 'the camera after the switch to presentation');
      expect(before.points.length).toBeGreaterThanOrEqual(8);
      await page.locator('.workspace__tabs').getByRole('button', { name: 'Построение', exact: true }).tap();
      await page.getByRole('button', { name: 'Все объекты', exact: true }).tap();
      await page.locator('.object-row').filter({ hasText: 'B₁M' }).click();
      const inspector = page.locator('.object-inspector[data-read-only="true"]');
      await expect(inspector).toBeVisible();
      await footerClear(page, 'left');
      expect(await scenePosition(page)).toEqual(before);
      // The solved task's steps are driven from the strip itself while the right drawer is closed.
      await expect(page.locator('.center-status__text')).toContainText('Задача решена');
      await capture(page, `${profile.id}-readonly`);
      await inspector.getByRole('button', { name: 'Показать размеры', exact: true }).tap();
      await expect(inspector).toContainText('2√2');
      await footerClear(page, 'left');
      expect(await scenePosition(page)).toEqual(before);
      await capture(page, `${profile.id}-measurement`);
      const appearance = page.locator('.center-status .popover__button');
      await appearance.tap();
      await expect(appearance).toHaveAttribute('aria-expanded', 'true');
      const menu = page.locator('.popover__panel');
      await menu.getByRole('button', { name: 'По умолчанию', exact: true }).tap();
      if (await menu.evaluate((node) => node.scrollHeight > node.clientHeight)) {
        const area = (await menu.boundingBox())!;
        await touchDrag(page, { x: area.x + area.width / 2, y: area.y + area.height - 20 }, 0, -250);
        await expect.poll(() => menu.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
      }
      await menu.getByText('Сетка', { exact: true }).scrollIntoViewIfNeeded();
      const menuBox = (await menu.boundingBox())!;
      expect(menuBox.y).toBeGreaterThanOrEqual(0);
      expect(menuBox.y + menuBox.height).toBeLessThan((await appearance.boundingBox())!.y);
      if (profile.width <= 900) await capture(page, `${profile.id}-appearance-scrolled`);
      expect(Number(await menu.evaluate((node) => getComputedStyle(node).zIndex))).toBeLessThan(100);
      await appearance.tap();
      await expect(appearance).toHaveAttribute('aria-expanded', 'false');
      expect(await scenePosition(page)).toEqual(before);
      await page.locator('.workspace__tabs').getByRole('button', { name: 'Построение', exact: true }).tap();
      await nextFrames(page);
      expect(await scenePosition(page)).toEqual(before);
    });
  });
}

test.describe('coarse figure warnings', () => {
  test.use({ hasTouch: true });
for (const width of [900, 390]) {
  test(`a unique long figure warning stays accessible below a drawer at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 }); await useCoarsePointer(page);
    await page.goto('/'); await waitForScene(page);
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches && matchMedia('(hover: none)').matches && navigator.maxTouchPoints > 0)).toBe(true);
    let state = createInitialState();
    for (const axis of ['x', 'y', 'z'] as const) state = reducer(state, { type: 'set-point-coord', id: 'A', axis, value: '2' });
    await importLesson(page, state);
    await page.getByRole('button', { name: 'Режим показа', exact: true }).click(); await nextFrames(page);
    await chooseCameraView(page, 'изометрия'); await nextFrames(page);
    const before = await scenePosition(page);
    await page.locator('.workspace__tabs').getByRole('button', { name: 'Построение', exact: true }).click();
    await footerClear(page, 'left');
    await expect(page.locator('.center-status__text')).toContainText('Вершина A лежит внутри выпуклой оболочки');
    expect(await scenePosition(page)).toEqual(before);
    await capture(page, `warning-${width}`);
  });
}
});
