import {
  addPointByCoords,
  chooseDrawingTool,
  closeDisplayMenu,
  dragScene,
  displaySwitch,
  findPointSpot,
  nextFrames,
  openFigureEditor,
  openViewMenu,
  readDraft,
  waitForScene,
} from './helpers';
import { expect, test } from './fixtures';

/**
 * A figure of tens, hundreds and thousands of units is as comfortable as one of four: the grid, the marks on the axes and
 * the snap step follow its size, the line and label counts stay bounded, and the cell is named. The arithmetic is swept in
 * `geometry/gridScale.test.ts`; what only a browser shows — the drawn counts, the caption, the hint beside a switch and a drag
 * on a large figure — is checked here.
 */

/** The cell a figure of this edge has: the stop of the ladder of about a dozen cells across its diagonal. */
const CELLS: [string, string][] = [
  ['4', '1'],
  ['50', '10'],
  ['1000', '200'],
  ['25000', '5000'],
];

async function setEdge(page: import('@playwright/test').Page, edge: string): Promise<void> {
  await openFigureEditor(page, false);
  await page.getByLabel('Длина ребра', { exact: true }).fill(edge);
  await nextFrames(page, 4);
}

async function switchOn(page: import('@playwright/test').Page, label: string): Promise<void> {
  const toggle = await displaySwitch(page, label);
  if (!(await toggle.locator('input').isChecked())) await toggle.click();
  await closeDisplayMenu(page);
  await nextFrames(page, 3);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('the grid names its cell, and the labels on the axes stay few, at every size of a cube', async ({ page }) => {
  await switchOn(page, 'Сетка');
  await switchOn(page, 'Оси');
  await switchOn(page, 'Числа на осях');
  for (const [edge, cell] of CELLS) {
    await setEdge(page, edge);
    await expect(page.getByTestId('grid-cell')).toHaveAttribute('data-cell', cell);
    // The marks follow the cell, so a cube of 25000 writes as few numbers as a cube of 4.
    await expect
      .poll(() => page.locator('.viewport-labels .scene-label--tick').count(), { message: `tick numbers at ${edge}` })
      .toBeLessThanOrEqual(45);
  }
});

test('the unit vectors wait for a unit that is readable on the screen, and the menu says so', async ({ page }) => {
  await switchOn(page, 'Оси');
  await switchOn(page, 'Координатные векторы i, j, k');
  const hint = page.getByTestId('unit-vectors-short');
  await setEdge(page, '4');
  await expect(page.locator('.viewport-labels [data-unit-vector]').first()).toBeVisible();
  await openViewMenu(page);
  await expect(hint).toHaveCount(0);
  await closeDisplayMenu(page);

  await setEdge(page, '200');
  await expect(page.locator('.viewport-labels [data-unit-vector]')).toHaveCount(0);
  await openViewMenu(page);
  await expect(hint).toBeVisible();
});

test('a whole number of any size is written exactly, not as an approximation', async ({ page }) => {
  await switchOn(page, 'Координаты');
  await setEdge(page, '25000');
  const labels = await page.locator('.viewport-labels .scene-label').allTextContents();
  expect(labels.join(' ')).toContain('B(25000; 0; 0)');
  expect(labels.join(' ')).not.toContain('≈');
});

test('a free point dragged on a large figure lands on round numbers, not on whole units no pixel can hit', async ({ page }) => {
  await setEdge(page, '1000');
  await addPointByCoords(page, '300', '300', '1200');
  await chooseDrawingTool(page, 'Двигать точки');
  const spot = await findPointSpot(page, 'M');
  await dragScene(page, spot, [spot[0] + 0.06, spot[1] - 0.08]);
  await expect
    .poll(
      async () => {
        const xy =
          (await readDraft(page))
            .match(/"kind":"coords","x":"(-?[\d./]+)","y":"(-?[\d./]+)","z":"1200"/)
            ?.slice(1, 3)
            .map(Number) ?? [];
        return xy.length === 2 && xy.every((value) => value % 100 === 0) && (xy[0] !== 300 || xy[1] !== 300);
      },
      { message: 'the dragged point written to the draft on a multiple of 100' },
    )
    .toBe(true);
});
