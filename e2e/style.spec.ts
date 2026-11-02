import {
  chooseDrawingTool,
  clickScene,
  closeDisplayMenu,
  copyShareLink,
  displaySwitch,
  openObjectCatalog,
  openFigureEditor,
  pointDefs,
  SPOT,
  waitForScene,
  openTaskFields,
  fillTaskField,
  openViewMenu,
  openAppearance,
  openWalkthrough,
} from './helpers';
import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * Line styling. Checked on the net: in SVG the colour and weight are visible right
 * in the markup, while in the WebGL scene they cannot be read from a browser test — the visibility-rule
 * unit tests answer for it.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openFigureEditor(page);
});

test('a global warning stays on top of an open window', async ({ page }) => {
  // We check the genuine quota-warning from the repository contract. A URL with a corrupted
  // link now rightly opens a separate fail-closed link flow, not this banner.
  await page.addInitScript(() => {
    Object.defineProperty(navigator.storage, 'estimate', {
      configurable: true,
      value: async () => ({ usage: 81, quota: 100 }),
    });
  });
  await page.reload();
  await waitForScene(page);

  const warning = page.locator('.storage-warning');
  await expect(warning).toBeVisible();
  await page.getByRole('button', { name: 'Справка' }).click();
  await expect(page.getByRole('dialog', { name: 'Как работать с площадкой' })).toBeVisible();

  const warningIsOnTop = await warning.evaluate((node) => {
    const bounds = node.getBoundingClientRect();
    const topmost = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
    return topmost === node || node.contains(topmost);
  });
  expect(warningIsOnTop).toBe(true);
});

/**
 * Where a drawn line ends — its two ends as SVG recorded them.
 *
 * The pair is ordered by the coordinates themselves, not by which end was recorded first:
 * the arrowhead is put at end `b`, and a line that became a vector may well reach the drawing with
 * its ends in another order. The question here is not that, but whether the line reached
 * the vertex.
 */
async function lineEnds(line: Locator): Promise<string[]> {
  const at = await Promise.all(['x1', 'y1', 'x2', 'y2'].map((name) => line.getAttribute(name)));
  return [`${at[0]},${at[1]}`, `${at[2]},${at[3]}`].sort();
}

/** The back button is labelled by the place it leads to, so it is taken by its position in the header. */
function backFromInspector(page: Page) {
  return page.locator('.column--left .context-panel__head .btn').first();
}

/** Draws a face diagonal and opens its unified inspector from the object catalogue. */
async function drawAndOpenStyle(page: Page): Promise<void> {
  await chooseDrawingTool(page, 'Строить отрезки');
  await clickScene(page, SPOT.faceFree);
  await clickScene(page, SPOT.faceFreeOther);
  await expect(page.getByTestId('segment-inspector')).toHaveCount(0);

  await openObjectCatalog(page);
  // The last row in the «Линии» group is the segment just drawn.
  await page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row').last().click();
  await expect(page.getByTestId('segment-inspector')).toHaveCount(1);
  await openAppearance(page.locator('.column--left'));
}

test('the unified inspector manages geometry, the vector and deletion', async ({ page }) => {
  await drawAndOpenStyle(page);
  const inspector = page.getByTestId('segment-inspector');
  // The object's name lives in the column route's header: the inspector has no header of its own any more.
  // The noun in the name follows the object, not the order in which it was created:
  // right now it is an ordinary construction, and it is named a segment.
  const name = page.locator('.context-panel__head strong');
  await expect(name).toHaveText(/^Отрезок /);

  // All controls are fit for mouse, touch and the interactive board.
  for (const button of await inspector.getByRole('button').all()) {
    const box = await button.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(40);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(40);
  }

  // Extension is an action, not styling: one press with a visible result,
  // and the label says what the next one will do. It is just as available under the right button.
  await openAppearance(inspector);
  await inspector.getByRole('button', { name: 'Продолжить прямую' }).click();
  await expect(inspector.getByRole('button', { name: 'Убрать продолжение' })).toHaveAttribute('aria-pressed', 'true');
  // A line extended past its ends is a straight line, and the header names it a straight line.
  await expect(name).toHaveText(/^Прямая /);

  // A line's origin is not editable styling.
  await expect(inspector.getByRole('button', { name: 'Ребро', exact: true })).toHaveCount(0);
  await expect(inspector.getByRole('button', { name: 'Построение', exact: true })).toHaveCount(0);

  const arrow = inspector.getByRole('button', { name: /^Вектор .+ → .+$/ });
  const reverse = inspector.getByRole('button', { name: /^Обратить вектор:/ });
  await arrow.click();
  await expect(inspector.getByRole('button', { name: 'Продолжить прямую' })).toHaveAttribute('aria-pressed', 'false');
  // The arrow removes the extension and changes the word itself: this is already a vector.
  await expect(name).toHaveText(/^Вектор /);

  /*
   * Reversal swaps the ends where the direction lives — at an arrow — and with
   * them the name. The unoriented words «отрезок» and «прямая» keep the name: a line through A and C
   * is called AC whichever end one starts from. The word «вектор» is oriented, and a vector
   * from C to A is CA: to name it canonically would be to assert something untrue about it.
   * The letters are taken from the page and not written here, so that what is checked is the agreement of
   * the toggle, the reversal and the header, and not what the cube happened to be named this time.
   */
  const [from, to] = ((await arrow.textContent()) ?? '')
    .replace('Вектор ', '')
    .split('→')
    .map((end) => end.trim());
  expect(from).not.toBe('');
  await expect(name).toHaveText(`Вектор ${from}${to}`);
  await reverse.click();
  await expect(arrow).toHaveText(`Вектор ${to} → ${from}`);
  await expect(reverse).toHaveText(`Обратить вектор: ${from} → ${to}`);
  // A reversed arrow is a different vector, and it is named differently.
  await expect(name).toHaveText(`Вектор ${to}${from}`);

  // An extended straight line removes the vector again: a straight line has no end arrow.
  await inspector.getByRole('button', { name: 'Продолжить прямую' }).click();
  await expect(name).toHaveText(/^Прямая /);

  await backFromInspector(page).click();
  // The line's marks are visible in the catalogue row, and the points created for it — as their own group.
  await expect(page.getByTestId('segment-row').filter({ hasText: 'прямая' })).toHaveCount(1);
  await expect(pointDefs(page)).toHaveCount(2);

  await page.getByTestId('segment-row').filter({ hasText: 'прямая' }).click();
  // What is selected gets deleted, and the label calls it by the same word as the list row.
  await inspector.getByRole('button', { name: 'Удалить прямую' }).click();
  // The selection disappears together with the object and returns the column to where it came from.
  await expect(inspector).toHaveCount(0);
  await expect(page.locator('[data-catalog-group="drawn"]')).toHaveCount(0);
  await expect(pointDefs(page)).toHaveCount(0);
});

test('“remove the constructed ones” deletes segments together with the points created for them', async ({ page }) => {
  await drawAndOpenStyle(page);
  await backFromInspector(page).click();
  await expect(pointDefs(page)).toHaveCount(2);

  await page.getByRole('button', { name: 'убрать построенные' }).click();
  await expect(page.locator('[data-catalog-group="drawn"]')).toHaveCount(0);
  await expect(pointDefs(page)).toHaveCount(0);
});

/**
 * A line's width as the viewer sees it: in the drawing's own steps, not in the attribute.
 *
 * The widths of both flat drawings are CSS rules, and a presentation attribute loses to any
 * of them — checking the attribute would confirm the markup rather than the picture, which
 * is exactly how a bold line once stopped being bold without failing a single test.
 */
async function drawnWidth(line: import('@playwright/test').Locator): Promise<number> {
  return line.evaluate((element) => {
    const svg = (element as SVGElement).ownerSVGElement ?? element;
    const scale = Number.parseFloat(getComputedStyle(svg).getPropertyValue('--flat-line')) || 1;
    return Number.parseFloat(getComputedStyle(element).strokeWidth) / scale;
  });
}

test("a segment's colour and weight reach the net", async ({ page }) => {
  await drawAndOpenStyle(page);
  await page.getByRole('button', { name: /^Цвет красный/ }).click();
  await page.getByRole('button', { name: 'Сделать отрезок жирным' }).click();

  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  // Clear the selection: a selected line is drawn in the drawing's own colour and width,
  // while the question here is its ordinary look — the one the class sees.
  await page.keyboard.press('Escape');
  const line = page.locator('.net-drawn').first();
  await expect(line).toHaveAttribute('stroke', '#e11d48');
  expect(await drawnWidth(line)).toBeCloseTo(4.5, 5);

  // And on the second flat drawing — by the same rule and at the same width.
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await page.getByLabel('Относительно чего строить чертёж').selectOption({ label: 'A' });
  const drawn = page.locator('.proj-drawn').first();
  await expect(drawn).toHaveAttribute('stroke', '#e11d48');
  expect(await drawnWidth(drawn)).toBeCloseTo(4.5, 5);
});

test('a vector draws an arrowhead at its end', async ({ page }) => {
  await drawAndOpenStyle(page);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('flat-arrow')).toHaveCount(0);

  await page.locator('.center-tabs').getByRole('button', { name: 'Фигура', exact: true }).click();
  await page.getByRole('button', { name: /^Вектор .+ → .+$/ }).click();

  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('flat-arrow').first()).toBeVisible();
});

/**
 * An arrow on an edge does not shorten the edge.
 *
 * On a drawn vector the line stops short of the end, freeing room for the tip. For an edge the
 * end is a vertex where other edges meet, and the same concession would leave a hole
 * in the wireframe: the edge is drawn whole, and the tip is put right at the vertex. Checked on
 * the detached drawing — there the line's ends are recorded in the markup, not in pixels.
 */
test('a vector along an edge is drawn at full length and does not break the wireframe', async ({ page }) => {
  await openObjectCatalog(page);
  const edges = page.locator('[data-catalog-group="edges"]');
  await edges.locator('.catalog-group__toggle').click();
  await edges.locator('.object-row').filter({ hasText: 'AA₁' }).first().click();
  await expect(page.locator('.context-panel__head strong')).toHaveText('Ребро AA₁');
  await openAppearance(page.locator('.column--left'));

  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  // A view from a vertex: along the cube diagonal no edge is seen end-on,
  // and the selected AA₁ has a length of its own on the drawing.
  await page.getByLabel('Относительно чего строить чертёж').selectOption({ label: 'A' });

  const drawn = page.locator('[data-testid="projection-edge"][data-selected="true"]');
  await expect(drawn).toHaveCount(1);
  await expect(drawn.getByTestId('flat-arrow')).toHaveCount(0);
  const before = await lineEnds(drawn.locator('line'));

  await page.getByRole('button', { name: /^Вектор .+ → .+$/ }).click();
  // The arrow appeared, and the line's ends did not move by a single drawing unit.
  await expect(drawn.getByTestId('flat-arrow')).toHaveCount(1);
  expect(await lineEnds(drawn.locator('line'))).toEqual(before);
  // The edge is named what it became, and the vector can be reversed by the same action as for a line.
  await expect(page.locator('.context-panel__head strong')).toHaveText(/^Вектор /);
  await expect(page.getByRole('button', { name: /^Обратить вектор:/ })).toBeVisible();
});

test('styling is the same on the net and on the detached drawing', async ({ page }) => {
  await drawAndOpenStyle(page);
  await page.getByRole('button', { name: /^Цвет зелёный/ }).click();

  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.locator('.net-drawn').first()).toHaveAttribute('stroke', '#059669');

  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  // Look from a vertex: viewing the base, a lateral face is seen end-on,
  // and a segment lying on it degenerates into a point — there would be nothing to show.
  await page.getByLabel('Относительно чего строить чертёж').selectOption({ label: 'A' });
  await expect(page.locator('.proj-drawn').first()).toHaveAttribute('stroke', '#059669');
});

test('styling survives a link to the task', async ({ page }) => {
  await drawAndOpenStyle(page);
  await page.getByRole('button', { name: /^Цвет синий/ }).click();
  await page.getByRole('button', { name: 'Сделать отрезок жирным' }).click();

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const url = await copyShareLink(page);
  expect(url).toContain('#s=');

  await page.goto(url);
  const linkDialog = page.getByRole('dialog', { name: 'Открыть задачу из ссылки?' });
  await expect(linkDialog).toBeVisible();
  await linkDialog.getByRole('button', { name: 'Открыть', exact: true }).click();
  await expect(linkDialog).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
  await waitForScene(page);
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  const line = page.locator('.net-drawn').first();
  await expect(line).toHaveAttribute('stroke', '#2563eb');
  expect(await drawnWidth(line)).toBeCloseTo(4.5, 5);
});

test('“dashed” is on at once and still switches off', async ({ page }) => {
  const toggle = await displaySwitch(page, 'пунктир');
  await expect(toggle).toHaveCount(1);
  await expect(toggle.locator('input')).toBeChecked();

  await toggle.click();
  await expect(toggle.locator('input')).not.toBeChecked();
  // The scene survived the toggle: the visibility recalculation goes in the same frame.
  await expect(page.locator('.viewport canvas')).toBeVisible();

  await toggle.click();
  await expect(toggle.locator('input')).toBeChecked();
});

test('appearance presets switch a coherent set of drawing flags', async ({ page }) => {
  await openViewMenu(page);
  const menu = page.locator('.display-settings');

  const defaultView = menu.getByRole('button', { name: 'По умолчанию' });
  await expect(menu.getByRole('button', { name: 'Чистый чертёж' })).toHaveAttribute('aria-pressed', 'true');
  await expect(menu.getByText('Оси', { exact: true }).locator('..').locator('input')).not.toBeChecked();
  await expect(menu.getByText('Сетка', { exact: true }).locator('..').locator('input')).not.toBeChecked();
  await defaultView.click();
  await expect(defaultView).toHaveAttribute('aria-pressed', 'true');

  await menu.getByRole('button', { name: 'Чистый чертёж' }).click();
  await expect(menu.getByText('Оси', { exact: true }).locator('..').locator('input')).not.toBeChecked();
  await expect(menu.getByText('Сетка', { exact: true }).locator('..').locator('input')).not.toBeChecked();
  await expect(menu.getByText('Названия вершин', { exact: true }).locator('..').locator('input')).toBeChecked();

  await defaultView.click();
  await expect(menu.getByText('Координаты', { exact: true }).locator('..').locator('input')).not.toBeChecked();
  await expect(menu.getByText('Оси', { exact: true }).locator('..').locator('input')).toBeChecked();
  await expect(menu.getByText('Сетка', { exact: true }).locator('..').locator('input')).toBeChecked();

  await menu.getByRole('button', { name: 'Координатный' }).click();
  await expect(menu.getByText('Координаты', { exact: true }).locator('..').locator('input')).toBeChecked();
  await expect(menu.getByText('Оси', { exact: true }).locator('..').locator('input')).toBeChecked();
  await expect(menu.getByText('Сетка', { exact: true }).locator('..').locator('input')).toBeChecked();

  await menu.getByRole('button', { name: 'Каркас', exact: true }).click();
  await expect(menu.getByText('Заливка поверхностей', { exact: true }).locator('..').locator('input')).not.toBeChecked();
  await expect(menu.getByRole('button', { name: 'Каркас', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('the origin does not duplicate a vertex name', async ({ page }) => {
  const origin = page.locator('[data-axis-label="O"]');
  const pointA = page.locator('[data-point-label]').filter({ hasText: /^A$/ }).first();
  await expect(pointA).toBeVisible();
  await expect(origin).toBeHidden();
});

test('secondary text remains readable at classroom distance', async ({ page }) => {
  // Fill in the statement so that the walkthrough, with its hints, is on screen. (Its step counter is
  // accent text, not secondary text, and the theme sweep reads its contrast.)
  // Fill the mathematical fields directly in the linked statement.
  await openTaskFields(page);
  await fillTaskField(page, 'Первая прямая', ['A', 'B']);
  await fillTaskField(page, 'Вторая прямая', ['A', 'C']);
  await expect(page.locator('.center-status')).toContainText('«Разбор решения» в панели «Задача»');
  await expect(page.locator('.center-status .status__mode')).toHaveCount(0);
  await openWalkthrough(page);

  const measured = await page.locator('.save-status, .slot__count, .hint, .status').evaluateAll((nodes) =>
    nodes
      .filter((node) => (node as HTMLElement).offsetParent !== null)
      .map((node) => {
        const style = getComputedStyle(node);
        return { color: style.color, size: Number.parseFloat(style.fontSize), text: node.textContent ?? '' };
      }),
  );

  expect(measured.length).toBeGreaterThan(0);
  for (const item of measured) {
    // #5b6b80 is the secondary token: 5.4:1 on the panel, WCAG AA for ordinary text.
    expect(item.color, item.text).toBe('rgb(91, 107, 128)');
    expect(item.size, item.text).toBeGreaterThanOrEqual(12.5);
  }
});

test('a disabled button differs by colour, not by transparency alone', async ({ page }) => {
  const undo = page.getByRole('button', { name: 'Отменить', exact: true });
  await expect(undo).toBeDisabled();

  const style = await undo.evaluate((node) => {
    const computed = getComputedStyle(node);
    return { color: computed.color, opacity: computed.opacity };
  });
  expect(style.opacity).toBe('1');
  expect(style.color).toBe('rgb(134, 149, 168)');
});

/**
 * Face painting.
 *
 * Checked on the flat drawings for the same reason as line styling: in SVG the colour
 * stands right in the markup. The «Заливка поверхностей» toggle is checked here too —
 * for a face it removes the painting, and that is opposite to the rule for a section, so
 * the difference must be seen through the test's eyes, not only in a comment.
 */
test("a face's fill reaches the net and the detached drawing", async ({ page }) => {
  /** Open the catalogue and pick the first face: the «Грани» group is collapsed by default. */
  const selectFirstFace = async (): Promise<void> => {
    await openObjectCatalog(page);
    const faces = page.locator('[data-catalog-group="faces"]');
    const toggle = faces.locator('.catalog-group__toggle');
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    await faces.locator('.object-row').first().click();
  };
  await selectFirstFace();

  const inspector = page.locator('.column--left .object-inspector');
  await expect(inspector).toHaveAttribute('data-inspects', 'face');
  await openAppearance(inspector);
  await inspector.getByRole('button', { name: /^Цвет красный/ }).click();

  await page.locator('.center-tabs').getByRole('button', { name: 'Развёртка', exact: true }).click();
  const netPainted = page.locator('[data-testid="net-face"][data-painted="true"]');
  await expect(netPainted).toHaveCount(1);
  await expect(netPainted).toHaveAttribute('fill', '#e11d48');

  await page.locator('.center-tabs').getByRole('button', { name: 'Проекция', exact: true }).click();
  const projPainted = page.locator('[data-testid="projection-face"][data-painted="true"]');
  await expect(projPainted).toHaveCount(1);
  await expect(projPainted).toHaveAttribute('fill', '#e11d48');

  // A removed fill takes the face off the drawing, and its colour with it: there is nothing to paint.
  await (await displaySwitch(page, 'Заливка поверхностей')).click();
  await closeDisplayMenu(page);
  await expect(page.getByTestId('projection-face')).toHaveCount(0);

  // «Обычный» returns the faces the shared fill, not a second colour.
  await (await displaySwitch(page, 'Заливка поверхностей')).click();
  await closeDisplayMenu(page);
  await page.locator('.center-tabs').getByRole('button', { name: 'Фигура', exact: true }).click();
  await selectFirstFace();
  await openAppearance(inspector);
  await inspector.getByRole('button', { name: /^Цвет обычный/ }).click();
  await page.locator('.center-tabs').getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(page.locator('[data-testid="projection-face"][data-painted="true"]')).toHaveCount(0);
});
