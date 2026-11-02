import {
  chooseWalkthroughAction,
  canvas,
  chooseMethod,
  clickScene,
  nextFrames,
  openTaskbookTask,
  openWalkthrough,
  pointCentres,
  pointLabelAnchors,
  steadyReading,
  waitForScene,
} from './helpers';
import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * What stands over the drawing, and what the frame does for it.
 *
 *  - the opening frame fits the figure and the steps near it, so one far construction does
 *    not shrink the figure for the whole solution; a far step widens an automatic frame when
 *    it is revealed, and never a frame the teacher moved;
 *  - the step caption of the folded walkthrough does not cover a vertex: the automatic frame reserves
 *    the band it stands in;
 *  - the request for the next object of an action over several objects stands in the strip
 *    under the drawing, not over it, and its buttons stay full-size targets;
 *  - the statement names the two lines of an angle in the order they were picked.
 */

async function openTask(page: Page, title: string): Promise<void> {
  await openTaskbookTask(page, title);
  const toggle = page.getByRole('button', { name: 'Задача', exact: true });
  if (await toggle.isVisible()) await toggle.click();
}

/** The box round the four vertices of the solid on screen, as shares of the canvas. */
async function figureShare(page: Page, names: readonly string[]): Promise<{ width: number; height: number }> {
  const box = (await canvas(page).boundingBox())!;
  const places = (await pointLabelAnchors(page)).filter(({ id }) => names.includes(id));
  const xs = places.map(({ x }) => x),
    ys = places.map(({ y }) => y);
  return { width: (Math.max(...xs) - Math.min(...xs)) / box.width, height: (Math.max(...ys) - Math.min(...ys)) / box.height };
}

test.describe('the frame of a far construction', () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  // The trace argument carries two sections through the figure; its eighth step draws the point X far outside it.
  const FAR = 'Тетраэдр: сечения через AM и BN';
  const FAR_STEP = 8;
  const STEPS = 12;
  const nextStep = (page: Page) => page.getByRole('button', { name: 'Следующий шаг', exact: true }).click();
  /** Reveals the steps one by one up to the n-th, which is the one in focus. */
  async function revealUpTo(page: Page, n: number): Promise<void> {
    for (let at = 1; at < n; at += 1) await nextStep(page);
    await expect(page.locator('.walkthrough__counter')).toHaveText(`Шаг ${n} из ${STEPS}`);
  }

  test('opens on the figure, widens when a far step is revealed, and never over a view the teacher chose', async ({ page }) => {
    await page.goto('/');
    await waitForScene(page);
    await openTask(page, FAR);
    await chooseMethod(page, 'traces');
    await openWalkthrough(page);
    // The far construction of the eighth step is not in the opening frame: the figure stays large.
    const opening = await steadyReading(page, () => figureShare(page, ['A', 'B', 'C', 'D']));
    expect(opening.height).toBeGreaterThan(0.3);

    await page.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
    const first = await steadyReading(page, () => figureShare(page, ['A', 'B', 'C', 'D']));
    expect(first.height).toBeCloseTo(opening.height, 2);

    // The steps near the figure leave the frame as it was.
    await revealUpTo(page, FAR_STEP - 1);
    const near = await steadyReading(page, () => figureShare(page, ['A', 'B', 'C', 'D']));
    expect(near.height).toBeCloseTo(opening.height, 2);

    // Revealing the far step widens the frame, and every cue label stays inside the canvas.
    await nextStep(page);
    await expect
      .poll(async () => (await steadyReading(page, () => figureShare(page, ['A', 'B', 'C', 'D']))).height, {
        message: 'the frame widened for the far step',
      })
      .toBeLessThan(opening.height * 0.8);
    // Centred on the figure and the far point together, not on the figure: the far construction
    // costs room on its own side only, and the figure keeps about a third of the canvas.
    expect((await figureShare(page, ['A', 'B', 'C', 'D'])).height).toBeGreaterThan(0.28);
    const box = (await canvas(page).boundingBox())!;
    const cueLabels = page.locator('.scene-label--cue');
    for (const label of await cueLabels.all()) {
      const at = (await label.boundingBox())!;
      expect(at.x).toBeGreaterThanOrEqual(box.x - 1);
      expect(at.y).toBeGreaterThanOrEqual(box.y - 1);
      expect(at.y + at.height).toBeLessThanOrEqual(box.y + box.height + 1);
    }
  });

  test('a frame the teacher moved is not widened by a far step', async ({ page }) => {
    await page.goto('/');
    await waitForScene(page);
    await openTask(page, FAR);
    await chooseMethod(page, 'traces');
    await openWalkthrough(page);
    await page.getByRole('button', { name: 'Показать первый шаг', exact: true }).click();
    const box = (await canvas(page).boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.8);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.34, box.y + box.height * 0.82, { steps: 6 });
    await page.mouse.up();
    const turned = await steadyReading(page, () => figureShare(page, ['A', 'B', 'C', 'D']));
    await revealUpTo(page, FAR_STEP - 1);
    await nextStep(page);
    await expect(page.locator('.walkthrough__counter')).toHaveText(`Шаг ${FAR_STEP} из ${STEPS}`);
    // Orbit damping settles by thousandths of a pixel; a widened frame would move it by a third.
    const after = await steadyReading(page, () => figureShare(page, ['A', 'B', 'C', 'D']));
    expect(after.height).toBeCloseTo(turned.height, 3);
    expect(after.width).toBeCloseTo(turned.width, 3);
  });
});

test.describe('the step caption of the folded walkthrough', () => {
  for (const size of [
    { width: 1920, height: 1080 },
    { width: 1366, height: 768 },
  ]) {
    test(`covers no vertex at ${size.width}×${size.height}`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto('/');
      await waitForScene(page);
      await openTask(page, 'Куб: сечение через точки на A₁D₁, D₁C₁ и CD');
      const card = await openWalkthrough(page);
      const total = Number((await card.locator('.walkthrough__counter').innerText()).match(/\d+/g)!.at(-1));
      expect(total).toBeGreaterThan(0);
      await chooseWalkthroughAction(page, 'Свернуть', { exact: true });
      // Retained tab bodies are mounted, hidden and inert while the existing remote owns navigation.
      await expect(card).toBeHidden();
      await expect(page.locator('#work-solution')).toHaveAttribute('inert', '');
      const remote = page.locator('.step-remote');
      await expect(remote).toBeVisible();
      const seen = new Set<number>();
      const assertClear = async (step: number) => {
        await expect(page.getByTestId('step-caption')).toContainText(`${step}/${total}`);
        await nextFrames(page, 20);
        const caption = (await page.getByTestId('step-caption').boundingBox())!;
        const places = await steadyReading(page, async () => {
          const frame = (await canvas(page).boundingBox())!;
          // DOM label transforms are canvas-local; caption bounds are viewport coordinates.
          return (await pointLabelAnchors(page)).map(({ id, x, y }) => ({ id, x: x + frame.x, y: y + frame.y }));
        });
        for (const { id, x, y } of places) {
          const under = x > caption.x && x < caption.x + caption.width && y > caption.y && y < caption.y + caption.height;
          expect(under, `vertex ${id} under the caption at step ${step}`).toBe(false);
        }
        seen.add(step);
      };
      for (let step = 1; step <= total; step += 1) {
        await remote.locator('.step-remote__next').click();
        await assertClear(step);
        const compute = remote.getByRole('button', { name: 'Показать вычисление', exact: true });
        if (await compute.count()) {
          await compute.click();
          await assertClear(step);
        }
      }
      expect([...seen]).toEqual(Array.from({ length: total }, (_, index) => index + 1));
      await expect(remote.locator('.step-remote__next')).toHaveCount(0);
      await expect(remote.locator('.step-remote__done')).toBeVisible();
    });
  }
});

test.describe('the request for the next object', () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test('stands in the strip under the drawing, over no vertex, with full-size buttons', async ({ page }) => {
    await page.goto('/');
    await waitForScene(page);
    const [a, b] = await pointCentres(page, ['A', 'B']);
    await clickScene(page, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
    await page.getByRole('button', { name: 'Найти угол с другой прямой…', exact: true }).click();
    const bar = page.locator('.capture-bar');
    await expect(bar).toBeVisible();
    // It is a part of the strip, below the canvas.
    const strip = (await page.locator('.center-status').boundingBox())!;
    const barBox = (await bar.boundingBox())!;
    const drawing = (await canvas(page).boundingBox())!;
    expect(barBox.y).toBeGreaterThanOrEqual(strip.y - 1);
    expect(barBox.y).toBeGreaterThanOrEqual(drawing.y + drawing.height - 1);
    expect(barBox.y + barBox.height).toBeLessThanOrEqual(strip.y + strip.height + 1);
    for (const button of await bar.getByRole('button').all()) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    }
    // Every vertex label is free to be picked: nothing stands over the drawing.
    expect(await page.evaluate(() => document.querySelectorAll('.center-stage .capture-bar').length)).toBe(0);
  });
});

test('the statement names two lines in the order they were picked', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  const [a, b, b1] = await pointCentres(page, ['A', 'B', 'B1']);
  const middle = (one: readonly [number, number], two: readonly [number, number]): [number, number] => [
    (one[0] + two[0]) / 2,
    (one[1] + two[1]) / 2,
  ];
  // BB₁ first, then AB: the reverse of their alphabetical order.
  await clickScene(page, middle(b, b1));
  await page.keyboard.down('Control');
  await clickScene(page, middle(a, b));
  await page.keyboard.up('Control');
  await page.locator('.column--left [data-inspects="several"]').getByRole('button', { name: 'Найти угол между прямыми' }).click();
  const lines = page.locator('.statement-token--taskField');
  await expect(lines).toHaveCount(2);
  await expect(lines.nth(0)).toHaveText(/^BB₁/);
  await expect(lines.nth(1)).toHaveText(/^AB/);
});

test.describe('a drawer opened by a press on the drawing', () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test('does not move the figure, so a Ctrl-click at the measured place still hits', async ({ page }) => {
    await page.goto('/');
    await waitForScene(page);
    const [a, b, b1] = await pointCentres(page, ['A', 'B', 'B1']);
    const middle = (one: readonly [number, number], two: readonly [number, number]): [number, number] => [
      (one[0] + two[0]) / 2,
      (one[1] + two[1]) / 2,
    ];
    const before = await steadyReading(page, () => figureShare(page, ['A', 'B', 'B1']));
    await clickScene(page, middle(a, b));
    await expect(page.locator('.column--left .object-inspector')).toHaveAttribute('data-inspects', 'edge');
    await nextFrames(page, 20);
    // The column came out over the drawing and the figure stayed where it was.
    const after = await steadyReading(page, () => figureShare(page, ['A', 'B', 'B1']));
    expect(after.width).toBeCloseTo(before.width, 3);
    await page.keyboard.down('Control');
    await clickScene(page, middle(b, b1));
    await page.keyboard.up('Control');
    await expect(page.locator('.column--left [data-inspects="several"]')).toBeVisible();
  });
});
