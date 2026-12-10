import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  chooseMethod,
  dragScene,
  nextFrames,
  openTaskbookTask,
  openObjectCatalog,
  openWorkPanel,
  openWalkthrough,
  pointLabelAnchors,
  setParallelProjection,
  showAllSteps,
  steadyReading,
  waitForScene,
  waitForStoredWork,
  walkthroughCard,
} from './helpers';

/**
 * A solution step names where it is best read from, and the step in focus on the walkthrough's
 * card carries two presses — only that one, so a long solution is not doubled by them:
 *
 * “View …” flies the camera round until the step's line is seen end-on — the edge of a
 * dihedral angle becomes one point, its faces two rays;
 *
 * “Draw in true shape” puts the orthographic drawing beside the figure, standing on the
 * step's own plane, with the step's angle, vectors and letters drawn on it.
 *
 * The flight and the step's plane belong to the running lesson: after a reload the drawing
 * stands on the base the lesson saved, and nothing is revealed.
 */

const CUBE = 'Куб: двугранный угол при ребре AB';
const LOOK = 'Взглянуть вдоль ребра AB';
const FLATTEN = 'Вынести на плоскость ∠ при AB';
/** How the base list names the plane of the step: “step 4 · ∠ at AB”. */
const STEP_PLANE = /^шаг \d+ · /;

const taskColumn = walkthroughCard;
const basePicker = (page: Page): Locator => page.getByLabel('Относительно чего строить чертёж', { exact: true });
const chosenBase = (page: Page): Promise<string> =>
  basePicker(page).evaluate((select) => (select as HTMLSelectElement).selectedOptions[0]?.textContent ?? '');

/**
 * Whether the chosen entry of the base list is written whole in the closed list: its text,
 * measured in the list's own font, against the room left of the list's arrow.
 */
const entryFits = (page: Page): Promise<boolean> =>
  basePicker(page).evaluate((select) => {
    const element = select as HTMLSelectElement;
    const style = getComputedStyle(element);
    const context = document.createElement('canvas').getContext('2d');
    if (!context) return false;
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const text = element.selectedOptions[0]?.textContent ?? '';
    const arrow = 20;
    const room = element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - arrow;
    return context.measureText(text).width <= room;
  });

/**
 * Open every step and make the last one active by pressing its row, as a teacher does:
 * «Показать все шаги» shows the final drawing, where no step is active (the last open one is
 * in focus on the card); the press makes its cues the ones drawn.
 */
async function activateLastStep(page: Page, column: Locator): Promise<void> {
  await showAllSteps(page);
  const last = column.locator('.steps > li').last().locator('.step');
  await last.click();
  await expect(last).toHaveAttribute('aria-pressed', 'true');
}

/** How far apart A and B stand on the screen, between the anchors of their labels. */
async function edgeOnScreen(page: Page): Promise<number> {
  const anchors = await pointLabelAnchors(page);
  const a = anchors.find((anchor) => anchor.id === 'A');
  const b = anchors.find((anchor) => anchor.id === 'B');
  if (!a || !b) throw new Error('A and B are not labelled on the scene');
  return Math.hypot(a.x - b.x, a.y - b.y);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

for (const parallel of [false, true]) {
  test(`“View along edge AB” makes the edge a point, “Draw in true shape” draws the linear angle beside the figure — ${parallel ? 'parallel projection' : 'perspective'}`, async ({
    page,
  }) => {
    await openTaskbookTask(page, CUBE);
    // The task opens with its school method; this check reads the coordinate method's own drawing.
    await chooseMethod(page, 'coordinate');
    await setParallelProjection(page, parallel);
    const column = await openWalkthrough(page);
    await activateLastStep(page, column);

    const looks = column.getByRole('button', { name: LOOK, exact: true });
    // One pair of presses, under the step in focus only.
    await expect(looks).toHaveCount(1);
    await expect(column.locator('.walkthrough__views')).toHaveCount(1);
    await expect(column.locator('.steps > li').last().locator('.walkthrough__views')).toHaveCount(1);
    const target = await looks.boundingBox();
    expect(target?.height ?? 0, 'a full-size press').toBeGreaterThanOrEqual(40);

    // From the opening view the edge is a long stroke across the screen.
    expect(await edgeOnScreen(page)).toBeGreaterThan(40);
    await looks.click();
    // The camera flies for a moment, and settles with A and B on one spot of the screen.
    await expect.poll(() => edgeOnScreen(page), { message: 'A and B meet on the screen' }).toBeLessThan(2);
    await nextFrames(page, 10);
    expect(await edgeOnScreen(page), 'the flight has ended there').toBeLessThan(2);
    // The step that was looked along is the one drawn.
    await expect(column.locator('.steps > li').last().locator('.step')).toHaveAttribute('aria-pressed', 'true');

    await column.getByRole('button', { name: FLATTEN, exact: true }).click();
    await expect(page.getByRole('button', { name: 'Проекция', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const drawing = page.getByTestId('projection');
    await expect(drawing).toBeVisible();
    await expect(page.locator('.viewport canvas'), 'the figure stays beside the drawing').toBeVisible();
    await expect.poll(() => chosenBase(page)).toMatch(/^шаг \d+ · ∠ при AB$/);
    // The entry is short enough to be read whole in the list, not cut at its end.
    expect(await entryFits(page), 'the chosen entry fits the list').toBe(true);
    // The step's own drawing on its plane: the angle, the two perpendiculars and their letters.
    // Its lines go under the drawing's own captions, so the exact length on the diagonal is
    // written over the vector drawn along it rather than struck through by it.
    await expect(drawing.locator('[data-testid="projection-cues"] ~ g [data-testid="projection-length"]').first()).toBeAttached();
    await expect(drawing.getByTestId('projection-cue-angle')).toHaveCount(1);
    await expect(drawing.getByTestId('projection-cue-vector')).toHaveCount(2);
    for (const word of ['φ', 'u', 'v']) {
      await expect(drawing.getByTestId('projection-cue-label').filter({ hasText: new RegExp(`^${word}$`) })).toHaveCount(1);
    }

    // A reload shows no saved step until its proof is validated (D-016), then the steps and the
    // step's plane come back; the flight is the running lesson's and does not.
    await waitForStoredWork(page);
    await page.reload();
    await expect(page.getByLabel('Название задачи', { exact: true })).toHaveAttribute('placeholder', CUBE);
    const welcome = page.getByRole('dialog', { name: 'Знакомство с площадкой' });
    if (await welcome.isVisible()) await welcome.getByRole('button', { name: 'Сразу к работе', exact: true }).click();
    await expect(page.getByTestId('projection')).toBeVisible();
    await expect(taskColumn(page).locator('.steps .step')).not.toHaveCount(0);
    await expect.poll(() => chosenBase(page)).toMatch(STEP_PLANE);
    expect(await edgeOnScreen(page), 'the camera is not saved').toBeGreaterThan(40);
  });
}

test('another base chosen in the list returns the drawing to the lesson', async ({ page }) => {
  await openTaskbookTask(page, CUBE);
  // The task opens with its school method; this check reads the coordinate method's own drawing.
  await chooseMethod(page, 'coordinate');
  const column = await openWalkthrough(page);
  await activateLastStep(page, column);
  await column.getByRole('button', { name: FLATTEN, exact: true }).click();
  await expect.poll(() => chosenBase(page)).toMatch(STEP_PLANE);

  await basePicker(page).selectOption({ label: 'A' });
  await expect.poll(() => chosenBase(page)).toBe('A');
  await expect(basePicker(page).locator('option').filter({ hasText: STEP_PLANE })).toHaveCount(0);
  // The step's cues stay on the drawing: it still shows what the active step is about.
  await expect(page.getByTestId('projection').getByTestId('projection-cue-angle')).toHaveCount(1);
});

test('on the card both presses stand under the revealed step in focus and do their work, beside the card', async ({ page }) => {
  await openTaskbookTask(page, CUBE);
  const column = await openWalkthrough(page);
  await activateLastStep(page, column);

  // The card is a column of the grid, not a layer over the drawing: the camera flies to the
  // middle of the canvas, which the card leaves whole.
  const look = column.getByRole('button', { name: LOOK, exact: true });
  await expect(look).toBeVisible();
  const [scene, card] = await Promise.all([page.locator('.viewport canvas').boundingBox(), column.boundingBox()]);
  expect(scene && card, 'the scene and the card are on screen').toBeTruthy();
  expect(scene!.x + scene!.width, 'the card does not lie over the drawing').toBeLessThanOrEqual(card!.x + 1);
  await look.click();
  await expect.poll(() => edgeOnScreen(page), { message: 'A and B meet on the screen' }).toBeLessThan(2);
  const a = (await pointLabelAnchors(page)).find((anchor) => anchor.id === 'A')!;
  expect(Math.abs(a.x - scene!.width / 2), `the edge at ${a.x}, the canvas's middle at ${scene!.width / 2}`).toBeLessThan(16);

  const flatten = column.getByRole('button', { name: FLATTEN, exact: true });
  await expect(flatten).toBeVisible();
  await flatten.click();
  await expect(page.getByTestId('projection')).toBeVisible();
  await expect.poll(() => chosenBase(page)).toMatch(STEP_PLANE);
  expect(await entryFits(page), 'the chosen entry fits the list beside the card').toBe(true);
});

/**
 * The anchors of two readings agree to a tenth of a pixel. The frame loop skips a draw while the
 * orbit's damping moves the camera less than the controls' own epsilon, so the first draw after a
 * hand turn still folds in a remnant of up to about a hundredth of a pixel; a reframing by a step
 * moves the labels by many pixels.
 */
function expectSameAnchors(actual: { id: string; x: number; y: number }[], expected: typeof actual, message: string): void {
  expect(
    actual.map((point) => point.id),
    message,
  ).toEqual(expected.map((point) => point.id));
  actual.forEach((point, index) => {
    expect(Math.abs(point.x - expected[index].x), `${message}: ${point.id}.x`).toBeLessThan(0.1);
    expect(Math.abs(point.y - expected[index].y), `${message}: ${point.id}.y`).toBeLessThan(0.1);
  });
}

for (const parallel of [false, true]) {
  test(`coordinate normal arrows stay readable and step changes respect a hand-turned camera — ${parallel ? 'parallel' : 'perspective'}`, async ({
    page,
  }) => {
    await openTaskbookTask(page, 'Куб: сечение плоскостью BDA₁');
    await chooseMethod(page, 'coordinate');
    await setParallelProjection(page, parallel);
    const column = await openWalkthrough(page);
    await showAllSteps(page);
    const normal = column
      .locator('.steps > li')
      .filter({ has: page.locator('.step__title', { hasText: 'Уравнение секущей плоскости' }) })
      .first()
      .locator('.step');
    await normal.click();
    for (const name of ['u', 'v', 'n']) {
      await expect(page.locator('.viewport-labels .scene-label--cue').filter({ hasText: new RegExp(`^${name}$`) })).toHaveCount(1);
    }
    await dragScene(page, [0.55, 0.55], [0.72, 0.62]);
    const before = await steadyReading(page, () => pointLabelAnchors(page));
    await column.locator('.steps > li').last().locator('.step').click();
    const after = await steadyReading(page, () => pointLabelAnchors(page));
    expectSameAnchors(after, before, 'a teacher orbit owns the camera across solution steps');
    await normal.click();
    const normalAfter = await steadyReading(page, () => pointLabelAnchors(page));
    expectSameAnchors(normalAfter, before, 'returning to the normal step keeps the camera');
    await expect(page.locator('.viewport-labels .scene-label--cue').filter({ hasText: /^n$/ })).toHaveCount(1);
  });
}

test('a detached section offers its focused exact figure and retains an explicit whole projection choice', async ({ page }) => {
  await openTaskbookTask(page, 'Куб: сечение плоскостью BDA₁');
  await chooseMethod(page, 'coordinate');
  const column = await openWalkthrough(page);
  await activateLastStep(page, column);
  const flatten = column.getByRole('button', { name: /^Вынести на плоскость/ });
  await flatten.click();
  const drawing = page.getByTestId('projection');
  const step = page.getByRole('button', { name: 'Фигура шага', exact: true });
  const whole = page.getByRole('button', { name: 'Вся проекция', exact: true });
  await expect(step).toHaveAttribute('aria-pressed', 'true');
  const focusedIds = await drawing
    .locator('[data-point-id]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-point-id')!));
  expect(focusedIds.length).toBeGreaterThan(0);
  expect(focusedIds.length).toBeLessThan(8);
  const lengths = page.locator('.proj-panel').getByRole('checkbox', { name: 'длины', exact: true });
  const lengthSwitch = page.locator('.proj-panel label.switch').filter({ has: page.getByRole('checkbox', { name: 'длины', exact: true }) });
  await expect(lengths).toBeChecked();
  await lengthSwitch.click();
  await expect(lengths).not.toBeChecked();
  await expect(drawing.getByTestId('projection-length')).toHaveCount(0);
  await lengthSwitch.click();
  await expect(lengths).toBeChecked();
  await expect(drawing.getByTestId('projection-length').first()).toBeVisible();
  await lengthSwitch.click();
  await expect(lengths).not.toBeChecked();
  const polygon = drawing.getByTestId('projection-cue-polygon').first();
  const before = await polygon.getAttribute('points');
  await column.locator('.steps > li').first().locator('.step').click();
  // Another active step cannot change the subject of the already chosen plane.
  await expect(polygon).toHaveAttribute('points', before!);
  expect(await drawing.locator('[data-point-id]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-point-id')!))).toEqual(
    focusedIds,
  );
  // The reduced hit model resolves the visible identity, even when another cube vertex
  // projects onto the same place in the whole drawing.
  const marker = drawing.locator(`[data-point-id="${focusedIds[0]}"]`);
  await marker.click({ force: true });
  await expect(marker.locator('..')).toHaveAttribute('data-selected', 'true');
  await whole.click();
  await expect(whole).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => drawing.locator('[data-point-id]').count()).toBeGreaterThan(focusedIds.length);
  await column.locator('.steps > li').last().locator('.step').click();
  await column.getByRole('button', { name: /^Вынести на плоскость/ }).click();
  await expect(whole).toHaveAttribute('aria-pressed', 'true');
  await step.click();
  await expect(step).toHaveAttribute('aria-pressed', 'true');
  expect(await drawing.locator('[data-point-id]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-point-id')!))).toEqual(
    focusedIds,
  );
  expect((await step.boundingBox())!.height).toBeGreaterThanOrEqual(40);
});

test('a followed typed ratio keeps the selected certified plane bound to the current disclosed proof', async ({ page }) => {
  await openTaskbookTask(page, 'Треугольная призма: точка на четверти бокового ребра');
  const column = await openWalkthrough(page);
  await activateLastStep(page, column);
  await column.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  const answer = column.locator('.answer__value');
  const before = await answer.textContent();
  await column.locator('label.switch').filter({ hasText: 'Следить за ответом' }).click();
  await column.getByRole('button', { name: /^Вынести на плоскость/ }).click();
  await expect.poll(() => chosenBase(page)).toMatch(/^шаг \d+ · ∠\(AM, ABC\)$/);

  await openObjectCatalog(page);
  await page.getByTestId('point-row').filter({ hasText: /^M/ }).first().click();
  await page.getByLabel('Вторая часть отношения для точки M', { exact: true }).fill('1');
  await openWorkPanel(page, 'solution');
  await expect.poll(() => answer.textContent()).not.toBe(before);
  await expect(answer).toBeVisible();
  await expect.poll(() => chosenBase(page)).toMatch(/^шаг \d+ · ∠\(AM, ABC\)$/);
  const selected = await basePicker(page).inputValue();
  const stage = Number((await chosenBase(page)).match(/^шаг (\d+) · /)![1]);
  // The base belongs to this disclosed stage of the CURRENT proof, whether its id survived or changed.
  const current = column.locator('.steps > li').nth(stage - 1);
  await expect(current.locator('.step')).toBeVisible();
  await current.locator('.step').click();
  await current.getByRole('button', { name: /^Вынести на плоскость/ }).click();
  await expect(basePicker(page)).toHaveValue(selected);
  await expect(page.getByTestId('projection')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Фигура шага', exact: true })).toHaveAttribute('aria-pressed', 'true');
});
