import { displayName, plainName, escapeName } from '../src/math/format';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import {
  chooseCameraView,
  chooseMethod,
  nextFrames,
  openObjectCatalog,
  openTaskbookTask,
  openWalkthrough,
  touchDrag,
  useCoarsePointer,
  waitForScene,
} from './helpers';
import { LABEL_SCALE_STEPS } from '../src/scene/view';
// Label offsets are searched in rings of 28…80 px, times the drawing size, and a label moved
// past the first ring gets a leader back to its marker (`labelLayer.ts`). The lesson here is at
// the normal size, which is itself larger than 1, so the bounds scale with it.
const step = LABEL_SCALE_STEPS.normal.factor,
  reach = 80 * step + 1,
  leaderFrom = 28 * step;
const evidence = '.runs/walkthrough/2026-09-13-school-kernel5';
async function openTask(page: Page, title: string) {
  await openTaskbookTask(page, title, { figure: title.startsWith('Цилиндр') ? 'round' : 'tetrahedron' });
}
async function labels(page: Page) {
  return page.locator('.viewport-labels .scene-label').evaluateAll((elements) =>
    elements
      .filter((element) => {
        const e = element as HTMLElement;
        return (
          !e.classList.contains('scene-label--axis') && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 0
        );
      })
      .map((element) => {
        const e = element as HTMLElement,
          b = e.getBoundingClientRect();
        return {
          name: e.textContent ?? '',
          x: b.x,
          y: b.y,
          w: b.width,
          h: b.height,
          offset: e.style.translate,
          leader: e.classList.contains('scene-label--displaced'),
        };
      }),
  );
}
async function clearLabels(page: Page) {
  await expect
    .poll(async () => {
      const all = await labels(page);
      return all.flatMap((a, i) =>
        all
          .slice(i + 1)
          .filter((b) => a.x < b.x + b.w + 5 && a.x + a.w + 5 > b.x && a.y < b.y + b.h + 5 && a.y + a.h + 5 > b.y)
          .map((b) => `${a.name}/${b.name}`),
      );
    })
    .toEqual([]);
}
async function orbit(page: Page, dx: number, dy: number, touch = false) {
  if (touch) await touchDrag(page, { x: 960, y: 550 }, dx, dy, 4);
  else {
    await page.mouse.move(960, 550);
    await page.mouse.down();
    await page.mouse.move(960 + dx, 550 + dy, { steps: 4 });
    await page.mouse.up();
  }
  await nextFrames(page, 4);
}
/** Where the label sits before the screen-space offset that keeps it clear of its neighbours. */
const anchorOf = (row: { x: number; y: number; w: number; h: number; offset: string }) => {
  const [dx, dy] = row.offset.split(' ').map(parseFloat);
  return [row.x + row.w / 2 - (dx || 0), row.y + row.h / 2 - (dy || 0)];
};
const anchorMoved = async (page: Page, from: number[]) => {
  const now = await labels(page);
  const found = now.find((row) => row.name === 'M');
  if (!found) return 0;
  const to = anchorOf(found);
  return Math.hypot(from[0] - to[0], from[1] - to[1]);
};
for (const profile of ['desktop', 'touch-board'] as const)
  test.describe(profile, () => {
    test.use({
      viewport: { width: 1920, height: 1080 },
      hasTouch: profile === 'touch-board',
      deviceScaleFactor: profile === 'touch-board' ? 2 : 1,
    });
    for (const [direction, view] of [
      ['top', 'сверху'],
      ['bottom', 'снизу'],
    ] as const) {
      test(`height and centre labels remain separate, anchored and stable around the ${direction} view`, async ({ page }) => {
        test.setTimeout(90000);
        if (profile === 'touch-board') await useCoarsePointer(page);
        await page.goto('/');
        await waitForScene(page);
        await openTask(page, 'Цилиндр: объём по радиусу и высоте');
        await openObjectCatalog(page);
        await page.getByTestId('body-row').click();
        const inspector = page.locator('.column--left .object-inspector');
        await inspector.getByRole('button', { name: /^Провести ось/ }).click();
        await inspector.getByRole('button', { name: 'Построить осевое сечение', exact: true }).click();
        await openWalkthrough(page);
        await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
        await page.locator('.step').last().click();
        await expect(page.locator('.scene-label--cue').filter({ hasText: /^h$/ })).toBeVisible();
        const rows = [];
        for (const dx of [-35, 0, 35])
          for (const dy of [-40, 0, 40]) {
            await chooseCameraView(page, view);
            await nextFrames(page, 4);
            if (dx || dy) await orbit(page, dx, dy, profile === 'touch-board');
            await clearLabels(page);
            const before = await labels(page);
            for (const label of before) {
              const [x, y] = label.offset.split(' ').map(parseFloat);
              expect(Math.hypot(x || 0, y || 0)).toBeLessThanOrEqual(reach);
              if (Math.hypot(x || 0, y || 0) > leaderFrom) expect(label.leader).toBe(true);
            }
            const first = anchorOf(before.find((row) => row.name === 'M')!);
            await orbit(page, 12, 12, profile === 'touch-board');
            await clearLabels(page);
            // The orbit is damped — the turn arrives over the frames after the finger has gone,
            // and how many of them fit into the reading is a property of the machine, not of the
            // product. So the anchor's move is waited for rather than sampled once: a camera that
            // does not answer the nudge at all still fails, at the end of the budget.
            await expect.poll(() => anchorMoved(page, first), { message: 'the nudge moved the anchor of M' }).toBeGreaterThan(0.25);
            const after = await labels(page);
            const changed = before.filter((a) => after.find((b) => b.name === a.name)?.offset !== a.offset).length;
            expect(changed).toBeLessThanOrEqual(2);
            rows.push({ view, dx, dy, before, after });
          }
        for (const view of ['спереди', 'сбоку', 'изометрия']) {
          await chooseCameraView(page, view);
          await nextFrames(page, 4);
          await clearLabels(page);
        }
        await chooseCameraView(page, view);
        await nextFrames(page, 4);
        await orbit(page, 35, 40, profile === 'touch-board');
        await clearLabels(page);
        mkdirSync(evidence, { recursive: true });
        writeFileSync(`${evidence}/${profile}-${direction}-label-camera-sweep.json`, JSON.stringify(rows, null, 2));
        await page.waitForSelector('.viewport canvas');
        await page.screenshot({ path: `${evidence}/${profile}-${direction}-cylinder-near-axial-hidden-answer.png` });
        await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
        await clearLabels(page);
        await page.screenshot({ path: `${evidence}/${profile}-${direction}-cylinder-near-axial-answer.png` });
        await page.getByRole('button', { name: 'Свернуть шаги', exact: true }).click();
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      });
    }
    test('tetrahedron proofs show the face median and the base centre with readable formulas and step cues', async ({ page }) => {
      if (profile === 'touch-board') await useCoarsePointer(page);
      await page.goto('/');
      await waitForScene(page);
      for (const [title, role, label] of [
        ['Тетраэдр: медиана грани и её сторона', 'median', 'median-height'],
        ['Тетраэдр: высота правильного тетраэдра', 'centre', 'base-centre'],
      ]) {
        await openTask(page, title);
        await chooseMethod(page, 'synthetic');
        await openWalkthrough(page);
        await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
        const rows = page.getByTestId('walkthrough').locator('.steps > li');
        let selected = -1;
        let centreTex = '';
        let centreName = '';
        let centreIntroducedAt = -1;
        let heightAt = -1;
        const cueLabelsByStep: string[][] = [];
        for (let index = 0; index < (await rows.count()); index++) {
          await rows.nth(index).locator('button.step').click();
          await nextFrames(page);
          const active = page.getByTestId('walkthrough-step');
          cueLabelsByStep.push(await page.locator('.scene-label--cue').allTextContents());
          const formulas = await active.locator('annotation[encoding="application/x-tex"]').allTextContents();
          const math = formulas.join(' ');
          await expect(active.locator('.katex-error')).toHaveCount(0);
          const centre = formulas.map((line) => line.match(/^([A-Z](?:_\{\d+\})?)\\text\{ — центр \}ABC$/)).find(Boolean);
          if (centre) {
            centreIntroducedAt = index;
            const rawName = plainName(centre[1].replace(/_\{(\d+)\}/g, '$1'));
            centreTex = escapeName(rawName);
            centreName = displayName(rawName);
            await expect(page.locator('.scene-label--cue').filter({ hasText: new RegExp(`^${centreName}$`) })).toBeVisible();
          }
          if (role === 'median' && formulas.includes('\\angle BAM=\\dfrac{60^\\circ}{2}=30^\\circ')) {
            selected = index;
            await expect(page.locator('.scene-label[data-point-label="M"]')).toBeVisible();
            await expect(page.locator('.scene-label--cue').filter({ hasText: /^∠BAM$/ })).toBeVisible();
            await expect(
              page
                .locator('.scene-label--cue')
                .filter({ hasText: /^AM(?: =.*)?$/ })
                .first(),
            ).toBeVisible();
          }
          if (role === 'centre' && centreTex && math.includes(`D${centreTex}\\perp (ABC)`)) heightAt = index;
          if (role === 'centre' && centreTex && math.includes(`D${centreTex}\\perp A${centreTex}`)) {
            selected = index;
            expect(heightAt, 'the height stands on the base before it is measured').toBeGreaterThanOrEqual(0);
            expect(math).toContain('36-12=24');
            expect(math).toContain('2\\sqrt{6}');
            for (const label of [centreName, `D${centreName}`])
              await expect(
                page
                  .locator('.scene-label--cue')
                  .filter({ hasText: new RegExp(`^${label}(?: =.*)?$`) })
                  .first(),
              ).toBeVisible();
          }
        }
        if (role === 'centre') {
          expect(centreIntroducedAt).toBeGreaterThanOrEqual(0);
          for (const earlier of cueLabelsByStep.slice(0, centreIntroducedAt)) expect(earlier).not.toContain(centreName);
        }
        expect(selected).toBeGreaterThanOrEqual(0);
        const step = rows.nth(selected);
        await step.locator('button.step').click();
        await expect(page.locator('.katex-error')).toHaveCount(0);
        await expect
          .poll(() =>
            page
              .locator('.walkthrough__lines .formula--block')
              .evaluateAll((nodes) => nodes.every((node) => node.scrollWidth <= node.clientWidth + 1)),
          )
          .toBe(true);
        await expect(page.locator('.answer__value')).toHaveCount(0);
        await clearLabels(page);
        await page.waitForSelector('.viewport canvas');
        await nextFrames(page);
        mkdirSync(evidence, { recursive: true });
        await page.screenshot({ path: `${evidence}/${profile}-tetrahedron-${label}.png` });
        await page.getByRole('button', { name: 'Свернуть шаги', exact: true }).click();
        await expect(page.locator('.scene-label--cue')).toHaveCount(0);
      }
    });
  });
