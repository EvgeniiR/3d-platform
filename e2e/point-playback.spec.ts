import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  chooseDrawingTool,
  chooseWalkthroughAction,
  clickScene,
  inspectorAction,
  nextFrames,
  openAppearance,
  openObjectCatalog,
  openWorkPanel,
  pointCentres,
  pointDefs,
  sceneSwitch,
  waitForScene,
} from './helpers';

/**
 * A point played along its line (workspace state): the controls beside the drawing, the exact stops, the document that
 * does not change, a trace, the close that puts the point back, and a construction started mid-playback that ends it.
 * A point on a line is made the way a teacher makes it: the edge is continued and a point is placed on the dashed part.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

const bar = (page: Page): Locator => page.getByTestId('point-playback');
const place = (page: Page): Locator => page.getByTestId('point-playback-place');

/** The point on the continued edge AA₁, selected, with its inspector open; what the catalogue says of its definition. */
async function selectPointOnLine(page: Page): Promise<string> {
  const [a, a1] = await pointCentres(page, ['A', 'A1']);
  await openObjectCatalog(page);
  const edges = page.locator('[data-catalog-group="edges"]');
  await edges.locator('.catalog-group__toggle').click();
  await edges.locator('.object-row').filter({ hasText: 'AA₁' }).first().click();
  await openAppearance(page.locator('.column--left'));
  await page.getByRole('button', { name: 'Продолжить прямую' }).click();

  await chooseDrawingTool(page, 'Поставить точку');
  await sceneSwitch(page, 'К характерным точкам').click();
  await clickScene(page, [a1[0] + (a1[0] - a[0]) * 0.2, a1[1] + (a1[1] - a[1]) * 0.2]);

  await openObjectCatalog(page);
  const row = page.getByTestId('point-row').filter({ has: pointDefs(page).filter({ hasText: 'на прямой' }) });
  await expect(row).toHaveCount(1);
  const definition = await pointDefs(page).filter({ hasText: 'на прямой' }).first().innerText();
  await row.click();
  return definition;
}

/** The catalogue is the document's own account of the point: it reads the stored definition, never the played position. */
async function definitionNow(page: Page): Promise<string> {
  await openObjectCatalog(page);
  return pointDefs(page).filter({ hasText: 'на прямой' }).first().innerText();
}

/** Speed, back-and-forth and the trace stand behind one control, so that the bar is one row while the point moves. */
async function openOptions(page: Page): Promise<void> {
  const toggle = bar(page).getByRole('button', { name: 'Скорость и след', exact: true });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

async function openPlayback(page: Page): Promise<void> {
  await (await inspectorAction(page, 'Пройти по прямой')).click();
  await expect(bar(page)).toBeVisible();
}

test('a point on a line is played by steps and by the clock, the document stays as it is, and closing puts it back', async ({ page }) => {
  const definition = await selectPointOnLine(page);
  await openPlayback(page);

  const start = await place(page).innerText();
  // The place is a ratio of lengths, and says on which side of the end the point stands.
  expect(start).toMatch(/^\S+ : \S+ = \d+ : \d+, точка M лежит за точкой \S+$/);

  // Every control is a press a finger can hit.
  for (const name of ['На шаг назад', 'На шаг вперёд', 'Пуск', 'Скорость и след', 'Закрыть и вернуть точку']) {
    const box = await bar(page).getByRole('button', { name, exact: true }).boundingBox();
    expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(40);
    expect(box?.width ?? 0, name).toBeGreaterThanOrEqual(40);
  }

  await bar(page).getByRole('button', { name: 'На шаг вперёд', exact: true }).click();
  await expect.poll(() => place(page).innerText()).not.toBe(start);

  const stepped = await place(page).innerText();
  await openOptions(page);
  for (const name of ['Туда и обратно', 'Быстро']) {
    const box = await bar(page).getByRole('button', { name, exact: true }).boundingBox();
    expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(40);
  }
  await bar(page).getByRole('button', { name: 'Быстро', exact: true }).click();
  await bar(page).getByRole('button', { name: 'Пуск', exact: true }).click();
  await expect.poll(() => place(page).innerText()).not.toBe(stepped);
  await bar(page).getByRole('button', { name: 'Пауза', exact: true }).click();
  await nextFrames(page, 3);
  const paused = await place(page).innerText();
  await nextFrames(page, 20);
  await expect(place(page)).toHaveText(paused);

  // Nothing was written: the catalogue reads the point's definition as before, while the point is still played.
  expect(await definitionNow(page)).toBe(definition);
  await expect(bar(page)).toBeVisible();

  await bar(page).getByRole('button', { name: 'Закрыть и вернуть точку', exact: true }).click();
  await expect(bar(page)).toHaveCount(0);
  expect(await definitionNow(page)).toBe(definition);
});

test('a trace is offered for the played point, labelled as positions at the steps, and goes with the close', async ({ page }) => {
  await selectPointOnLine(page);
  await openPlayback(page);

  await openOptions(page);
  const trace = bar(page).getByRole('group', { name: 'Оставлять след', exact: true });
  const first = trace.getByRole('button').first();
  expect((await first.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(40);
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  await first.click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(bar(page)).toContainText('между ними кривая не строится');

  await bar(page).getByRole('button', { name: 'На шаг вперёд', exact: true }).click();
  await bar(page).getByRole('button', { name: 'На шаг вперёд', exact: true }).click();
  await nextFrames(page, 2);

  await bar(page).getByRole('button', { name: 'Закрыть и вернуть точку', exact: true }).click();
  await expect(bar(page)).toHaveCount(0);
});

test('a construction started mid-playback ends the playback', async ({ page }) => {
  await selectPointOnLine(page);
  await openPlayback(page);
  await bar(page).getByRole('button', { name: 'На шаг вперёд', exact: true }).click();

  await chooseDrawingTool(page, 'Строить отрезки');
  await expect(bar(page)).toHaveCount(0);
});

test('with reduced motion the bar steps and does not play', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await selectPointOnLine(page);
  await openPlayback(page);

  await expect(bar(page).getByRole('button', { name: 'Пуск', exact: true })).toHaveCount(0);
  const start = await place(page).innerText();
  await bar(page).getByRole('button', { name: 'На шаг вперёд', exact: true }).click();
  await expect.poll(() => place(page).innerText()).not.toBe(start);
});

/**
 * A point put on the edge AB about a third of the way from A, snapped to a school ratio, selected in the catalogue. The
 * ratio it snaps to is the product's to pick (a perspective drawing does not keep thirds), so the test reads it back from
 * the document's own definition, «на ребре AB, p : q от X», and returns that text.
 */
async function selectPointOnEdge(page: Page): Promise<string> {
  const [a, b] = await pointCentres(page, ['A', 'B']);
  await chooseDrawingTool(page, 'Поставить точку');
  await clickScene(page, [a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3]);
  await openObjectCatalog(page);
  const definitions = pointDefs(page).filter({ hasText: /на ребре AB, \d+ : \d+ от [AB]/ });
  await expect(definitions).toHaveCount(1);
  const definition = await definitions.innerText();
  await page.getByTestId('point-row').filter({ has: definitions }).click();
  return definition;
}

/** What the bar says the point stands at for a definition «p : q от X»: its share of the edge from X, in lowest terms. */
function ratioPlace(definition: string): string {
  const [, m, n, from] = /(\d+) : (\d+) от ([AB])/.exec(definition) ?? [];
  const [p, total] = [Number(m), Number(m) + Number(n)];
  const gcd = (x: number, y: number): number => (y === 0 ? x : gcd(y, x % y));
  const divisor = gcd(p, total);
  const other = from === 'A' ? 'B' : 'A';
  return `${from}M : ${from}${other} = ${p / divisor} : ${total / divisor}`;
}

test('a point put on an edge is played over the edge from the end its ratio is counted from, and the document keeps its ratio', async ({
  page,
}) => {
  const definition = await selectPointOnEdge(page);
  await openPlayback(page);

  const start = ratioPlace(definition);
  await expect(place(page)).toContainText(start);
  await bar(page).getByRole('button', { name: 'На шаг вперёд', exact: true }).click();
  await expect.poll(() => place(page).innerText()).not.toContain(start);

  await bar(page).getByRole('button', { name: 'Закрыть и вернуть точку', exact: true }).click();
  await expect(bar(page)).toHaveCount(0);
  await openObjectCatalog(page);
  await expect(pointDefs(page).filter({ hasText: definition })).toHaveCount(1);
});

test('the bar stands clear of the step caption of a teacher walkthrough, a long title and all', async ({ page }) => {
  const definition = await selectPointOnEdge(page);
  await openWorkPanel(page, 'problem');
  await page.getByRole('button', { name: 'Написать решение', exact: true }).click();
  const editor = page.getByTestId('teacher-solution-editor');
  await editor.getByRole('button', { name: 'Добавить шаг', exact: true }).click();
  await page
    .getByLabel('Заголовок шага 1', { exact: true })
    .fill('Проведём диагональ грани и докажем, что сечение — равнобедренная трапеция с основаниями, параллельными ребру куба');
  await editor.getByRole('button', { name: 'Показать моё решение', exact: true }).click();
  await page
    .getByTestId('walkthrough')
    .getByRole('button', { name: /Показать первый шаг/ })
    .click();
  // The caption stands over the drawing once the panel with the steps is folded away.
  await chooseWalkthroughAction(page, 'Свернуть', { exact: true });
  await expect(page.getByTestId('step-caption')).toBeVisible();

  await openObjectCatalog(page);
  await page
    .getByTestId('point-row')
    .filter({ has: pointDefs(page).filter({ hasText: definition }) })
    .click();
  await openPlayback(page);
  await nextFrames(page, 2);

  const [barBox, captionBox] = await Promise.all([bar(page).boundingBox(), page.getByTestId('step-caption').boundingBox()]);
  expect(barBox).not.toBeNull();
  expect(captionBox).not.toBeNull();
  if (!barBox || !captionBox) return;
  expect(barBox.y + barBox.height, 'the bar ends above the caption').toBeLessThanOrEqual(captionBox.y + 0.5);

  // The speed, back-and-forth and trace are behind one control: the bar is one row until it is opened.
  const closed = barBox.height;
  await bar(page).getByRole('button', { name: 'Скорость и след', exact: true }).click();
  expect((await bar(page).boundingBox())?.height ?? 0).toBeGreaterThan(closed);
});

test('point playback records exact distances only at chosen stops', async ({ page }) => {
  const definition = await selectPointOnEdge(page);
  await openPlayback(page);
  await bar(page).getByRole('button', { name: 'Измерения при движении' }).click();
  const samples = bar(page).getByTestId('exploration-samples');
  await samples.getByLabel('Что измерить').selectOption('point:A');
  const sample = samples.getByRole('button', { name: 'Измерить в этом положении' });
  const readings = samples.getByTestId('exploration-reading');
  await expect(readings).toHaveCount(0);
  await sample.click();
  const initialPosition = ratioPlace(definition);
  await expect(readings.getByRole('rowheader')).toHaveText(initialPosition);
  await sample.click();
  await expect(readings).toHaveCount(1);

  await bar(page).getByRole('button', { name: 'На шаг вперёд', exact: true }).click();
  await expect(place(page)).not.toHaveText(initialPosition);
  const nextPosition = await place(page).innerText();
  await expect(readings).toHaveCount(1);
  await sample.click();
  await expect(readings.getByRole('rowheader')).toHaveText([initialPosition, nextPosition]);
  await expect(readings.last().getByRole('cell')).toHaveText(/^\d+(?:\/\d+)?$/);

  // Opening the readings leaves the whole drawing clear, including the measured points.
  await expect
    .poll(async () => {
      const [viewport, playbackBar, a, m] = await Promise.all([
        page.locator('.scene-panel .viewport').boundingBox(),
        bar(page).boundingBox(),
        page.locator('[data-point-label="A"]').boundingBox(),
        page.locator('[data-point-label="M"]').boundingBox(),
      ]);
      return Boolean(
        viewport &&
        playbackBar &&
        a &&
        m &&
        viewport.y + viewport.height <= playbackBar.y + 0.5 &&
        [a, m].every((point) => point.y >= viewport.y && point.y + point.height <= viewport.y + viewport.height),
      );
    })
    .toBe(true);

  await bar(page).getByRole('button', { name: 'Закрыть и вернуть точку' }).click();
  await expect(samples).toHaveCount(0);
  await openObjectCatalog(page);
  await expect(pointDefs(page).filter({ hasText: definition })).toHaveCount(1);
});
