import {
  chooseDrawingTool,
  openConstructionForm,
  inspectorAction,
  libraryButton,
  clickScene,
  nextFrames,
  openFigureRoute,
  openObjectCatalog,
  openTaskFields,
  taskFieldLabel,
  pointCentres,
  waitForScene,
  waitForStoredWork,
  openWalkthrough,
} from './helpers';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * The plane field of “Plane section” holding a plane given by parallelism (D-097).
 *
 * The plane enters the field from a section — a click on its fill while the field waits —
 * and is shown whole: one chip and one statement token, «(K, L ∥ BB₁)», never three or four
 * letters joined. Hovering the token lights the cut when the drawing holds it, and the
 * through points and the direction line when it does not.
 */

const FIELD = 'Секущая плоскость';
const PLANE = '(K, L ∥ BB₁)';

/** A cube, the section through K and L parallel to BB₁, and the four corners of that cut named. */
function lesson(withSection: boolean, filled: boolean) {
  return {
    format: 'stereometry-document',
    version: 19,
    scene: {
      template: { id: 'cube', params: { a: '4' } },
      extraPoints: [
        { name: 'K', def: { kind: 'midpoint', a: 'A', b: 'B' } },
        { name: 'L', def: { kind: 'midpoint', a: 'B', b: 'C' } },
        { name: 'M', def: { kind: 'midpoint', a: 'A1', b: 'B1' } },
        { name: 'N', def: { kind: 'midpoint', a: 'B1', b: 'C1' } },
      ],
      sections: withSection ? [{ plane: ['K', 'L', 'B', 'B1'], form: 'parallel-line' }] : [],
    },
    taskKind: 'section',
    slots: filled ? { plane: { refs: ['K', 'L', 'B', 'B1'], form: 'parallel-line' } } : {},
    statement: 'Дан {figure} с ребром {param:a}. Постройте сечение плоскостью {field:plane} и найдите его площадь.',
  };
}

async function openLesson(page: Page, document: object): Promise<void> {
  await libraryButton(page).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Открыть файл' }).click();
  await (
    await chooser
  ).setFiles({
    name: 'lesson.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(document)),
  });
  const replacement = page.getByRole('dialog', { name: 'Открыть другую задачу?', exact: true });
  if (await replacement.isVisible()) await replacement.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await openTaskFields(page);
  await expect(page.locator('.statement-token--taskField').first()).toBeVisible();
}

const chips = (page: Page) => page.locator('.slot').filter({ hasText: FIELD }).locator('.chip');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('a click on the section fill puts its plane into the waiting field as one chip and one token', async ({ page }) => {
  await openLesson(page, lesson(true, false));
  await expect(chips(page)).toHaveCount(0);

  // The cut is the quadrilateral K, L, N, M. K and L are derived points and cannot be probed
  // under the cursor, so a spot inside the cut is written in the cube's vertices: K + u·KL +
  // v·KM with u = 1/4, v = 0.68. Two cube edges cross the cut on screen — BB₁ and the far
  // edge DC — and, as thin targets, would win a press on them; this spot is clear of both.
  const weights: Record<string, number> = { A: 0.035, B: 0.5, C: 0.125, A1: 0.34 };
  const names = Object.keys(weights);
  const spots = await pointCentres(page, names);
  const centre = [0, 1].map((axis) => spots.reduce((sum, spot, index) => sum + spot[axis] * weights[names[index]], 0));
  await page
    .locator('.slot')
    .filter({ hasText: FIELD })
    .getByRole('button', { name: /Выбрать на чертеже/ })
    .click();
  const box = (await page.locator('.viewport canvas').boundingBox())!;
  await page.mouse.click(box.x + box.width * centre[0], box.y + box.height * centre[1]);
  await nextFrames(page);

  await expect(chips(page)).toHaveCount(1);
  await expect(chips(page)).toContainText(PLANE);
  await expect(page.locator('.statement-token--taskField').first()).toContainText(PLANE);
  await expect(page.locator('.slot').filter({ hasText: FIELD }).locator('.slot__count')).toHaveCount(0);

  // Explicit editing exposes the completed plane's chip without starting capture.
  const planeField = page.locator('.question-field').filter({ has: page.getByText(FIELD, { exact: true }) });
  await planeField.getByRole('button', { name: `Изменить поле «${FIELD}»`, exact: true }).click();
  await expect(page.locator('.capture-bar')).toHaveCount(0);
  // «×» on the chip takes the whole plane out.
  await chips(page)
    .getByRole('button', { name: /Убрать плоскость/ })
    .click();
  await expect(chips(page)).toHaveCount(0);
});

test('hovering the token lights the cut when the drawing holds it', async ({ page }) => {
  await openLesson(page, lesson(true, true));
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(page.getByTestId('projection')).toBeVisible();
  await page.locator('.statement-token--taskField').first().hover();
  await expect(page.getByTestId('projection-cue-polygon')).toHaveCount(1);
});

test('without the cut the token lights the direction line instead of a polygon over the letters', async ({ page }) => {
  await openLesson(page, lesson(false, true));
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(page.getByTestId('projection')).toBeVisible();
  await page.locator('.statement-token--taskField').first().hover();
  await expect(page.getByTestId('projection-cue-segment')).toHaveCount(1);
  await expect(page.getByTestId('projection-cue-polygon')).toHaveCount(0);
});

test('the chip survives a reload', async ({ page }) => {
  await openLesson(page, lesson(true, true));
  await expect(chips(page)).toContainText(PLANE);
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openTaskFields(page);
  await expect(chips(page)).toHaveCount(1);
  await expect(chips(page)).toContainText(PLANE);
  await expect(page.locator('.statement-token--taskField').first()).toContainText(PLANE);
});

test('a press on the section in the projection fills the waiting field as well', async ({ page }) => {
  await openLesson(page, lesson(true, false));
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(page.getByTestId('projection')).toBeVisible();
  await page
    .locator('.slot')
    .filter({ hasText: FIELD })
    .getByRole('button', { name: /Выбрать на чертеже/ })
    .click();
  // A press on the middle of the cut's first side; its transparent hit line sits under the
  // drawn stroke, so the press is dispatched at the point rather than at the element.
  await page.getByTestId('projection-section').locator('line').first().click({ force: true });
  await expect(chips(page)).toHaveCount(1);
  await expect(chips(page)).toContainText(PLANE);
});

/*
 * Part 2: building a plane given by parallelism, on the default cube.
 *
 * The section through A and C₁ parallel to the edge BB₁ is the diagonal section AA₁C₁C of
 * the cube: a rectangle a × a√2, so the answer is known without the program.
 */

const middleOf = (one: readonly [number, number], two: readonly [number, number]): [number, number] => [
  (one[0] + two[0]) / 2,
  (one[1] + two[1]) / 2,
];

const objectInspector = (page: Page) => page.locator('.column--left .object-inspector');
const sectionNames = (page: Page) => page.getByTestId('section-def');

test('a section through two points parallel to an edge is built on the drawing and answers its area', async ({ page }) => {
  await openLesson(page, lesson(false, false));
  const [a, c1, b, b1] = await pointCentres(page, ['A', 'C1', 'B', 'B1']);
  await clickScene(page, a);
  await (await inspectorAction(page, 'Построить сечение через эту точку параллельно прямой…')).click();
  await clickScene(page, c1);
  await expect(page.locator('.capture-bar')).toHaveCount(1);
  await clickScene(page, middleOf(b, b1));
  await expect(page.locator('.capture-bar')).toHaveCount(0);

  await expect(objectInspector(page)).toHaveAttribute('data-inspects', 'section');
  await expect(objectInspector(page).locator('.definition-card')).toContainText('Секущая плоскость: через A и C₁ ∥ BB₁');
  await openObjectCatalog(page);
  await expect(sectionNames(page)).toHaveText(['сечение через A и C₁ ∥ BB₁']);

  await page.getByTestId('section-row').click();
  await objectInspector(page).getByRole('button', { name: 'Найти площадь этого сечения' }).click();
  await openTaskFields(page);
  await expect(taskFieldLabel(page, FIELD)).toHaveText('плоскостью, проходящей через A и C₁ параллельно прямой BB₁');
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  // The cube's edge is 4, so the cut a × a√2 has the area 16√2.
  await expect(page.locator('.answer__value')).toContainText('22,6274');
});

test('the form builds the plane through a point parallel to a face', async ({ page }) => {
  const document = lesson(false, false);
  // The centre of the cube: the midsection parallel to the base passes through it.
  (document.scene.extraPoints as object[]).push({ name: 'O', def: { kind: 'midpoint', a: 'A', b: 'C1' } });
  await openLesson(page, document);
  await openFigureRoute(page, 'add');
  await openConstructionForm(page, 'section');
  await page
    .getByLabel('Как задана плоскость', { exact: true })
    .filter({ visible: true })
    .selectOption({ label: 'Через точку ∥ плоскости' });
  await page.getByLabel('Точка секущей плоскости').selectOption({ label: 'A' });
  await page.getByLabel('Параллельна плоскости').selectOption({ label: 'грань ABCD' });
  // A plane through A parallel to the base is the base itself: a contact, refused in words.
  await expect(page.getByTestId('section-refusal')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Построить сечение', exact: true })).toBeDisabled();
  await page.getByLabel('Точка секущей плоскости').selectOption({ label: 'O' });
  await expect(page.getByTestId('section-refusal')).toHaveCount(0);
  await page.getByRole('button', { name: 'Построить сечение', exact: true }).click();
  await openObjectCatalog(page);
  await expect(sectionNames(page)).toHaveText(['сечение через O ∥ (ABCD)']);
});

test('the pair of parallel sections is built in one step, undone in one step, and survives a reload', async ({ page }) => {
  await openLesson(page, lesson(false, false));
  const [a, c, b, c1] = await pointCentres(page, ['A', 'C', 'B', 'C1']);
  // Two skew face diagonals, AC and BC₁: the plane through either, parallel to the other,
  // cuts the cube in a triangle (ACD₁ and BC₁A₁).
  await chooseDrawingTool(page, 'Строить отрезки');
  await clickScene(page, a);
  await clickScene(page, c);
  await clickScene(page, b);
  await clickScene(page, c1);
  await chooseDrawingTool(page, 'Выбор объектов');
  await clickScene(page, middleOf(a, c));
  await (await inspectorAction(page, 'Построить пару параллельных сечений через эту и скрещивающуюся с ней прямую…')).click();
  await clickScene(page, middleOf(b, c1));
  await expect(page.locator('.capture-bar')).toHaveCount(0);

  await openObjectCatalog(page);
  await expect(page.getByTestId('section-row')).toHaveCount(2);
  await expect(sectionNames(page)).toHaveText(['сечение через A и C ∥ BC₁', 'сечение через B и C₁ ∥ AC']);
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openObjectCatalog(page);
  await expect(page.getByTestId('section-row')).toHaveCount(2);

  await page.keyboard.press('Control+z');
  await expect(page.getByTestId('section-row')).toHaveCount(0);
});
