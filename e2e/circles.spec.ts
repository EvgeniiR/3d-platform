import { expect, test } from './fixtures';
import {
  copyShareLink,
  nextFrames,
  openCircleForm,
  openObjectCatalog,
  pointDefs,
  SHOWN_NAME_PATTERN,
  waitForSavedDraft,
  waitForScene,
} from './helpers';

/**
 * A face's circle on all three drawings.
 *
 * Unit tests cover the circle itself — existence, centre and radius. Here is
 * checked what they do not see: that the built circle reached the net and
 * the detached drawing, that it became an ellipse there, and that its visibility came from
 * the face it lies on.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

/** Build a circle of the chosen kind on the first suitable face. */
async function buildCircle(page: import('@playwright/test').Page, kind: string): Promise<void> {
  await openCircleForm(page);
  await page.getByLabel('Вид окружности').selectOption(kind);
  await page.getByLabel('Грань для окружности').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Построить окружность' }).click();
}

test('an inscribed circle is built together with its centre in one step', async ({ page }) => {
  await buildCircle(page, 'face-incircle');

  // What was built lives in the object catalogue, and the creation form is a separate route.
  await openObjectCatalog(page);
  await expect(page.getByTestId('circle-def')).toHaveText([new RegExp(`вписанная окружность грани ${SHOWN_NAME_PATTERN}`)]);
  await expect(pointDefs(page)).toHaveText([new RegExp(`^центр вписанной окружности грани ${SHOWN_NAME_PATTERN}$`)]);

  // One history step for both things: undo removes both the circle and its centre.
  await page.getByRole('button', { name: 'Отменить' }).click();
  await expect(page.getByTestId('circle-def')).toHaveCount(0);
  await expect(pointDefs(page)).toHaveCount(0);
});

test("a face's circle appears on the net", async ({ page }) => {
  await buildCircle(page, 'face-incircle');
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();

  const circle = page.getByTestId('net-circle');
  await expect(circle).toHaveCount(1);
  // A face's net is a motion, so the radius stays the same: for a cube with edge 4 it is 2.
  expect(Number(await circle.getAttribute('r'))).toBeCloseTo(2, 6);
});

test('on the detached drawing the circle becomes an ellipse and takes its visibility from the face', async ({ page }) => {
  await buildCircle(page, 'face-incircle');
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();

  // The drawing is built on the same face, so the circle is seen in true size.
  const shown = page.getByTestId('projection-circle');
  await expect(shown).toHaveCount(1);
  const rx = Number(await shown.getAttribute('rx'));
  const ry = Number(await shown.getAttribute('ry'));
  expect(rx).toBeCloseTo(2, 6);
  expect(ry).toBeCloseTo(2, 6);

  // The circle of the opposite face is covered by the solid and arrives dashed.
  await page.getByRole('button', { name: 'Фигура', exact: true }).click();
  const facePicker = page.getByLabel('Грань для окружности');
  const opposite = await facePicker.locator('option:not([value=""])').last().getAttribute('value');
  if (!opposite) throw new Error('No second face is available for a circle');
  await facePicker.selectOption(opposite);
  await page.getByRole('button', { name: 'Построить окружность' }).click();
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(page.getByTestId('projection-circle-hidden')).toHaveCount(1);
});

test('a circle survives a link and opens for the recipient', async ({ page }) => {
  await buildCircle(page, 'face-circumcircle');
  await openObjectCatalog(page);
  const before = await page.getByTestId('circle-def').allTextContents();
  expect(before).toHaveLength(1);

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const url = await copyShareLink(page);
  await page.goto(url);

  const dialog = page.getByRole('dialog', { name: 'Открыть задачу из ссылки?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Открыть', exact: true }).click();
  await waitForScene(page);

  await openObjectCatalog(page);
  await expect(page.getByTestId('circle-def')).toHaveText(before);
  await expect(page.locator('.coords__error')).toHaveCount(0);
});

test('a hidden face circle can be inspected after reload without a renderer error', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await buildCircle(page, 'face-incircle');
  await openObjectCatalog(page);
  const row = page.locator('.object-row-line').filter({ has: page.getByTestId('circle-def') });
  await row.getByTestId('visibility-toggle').click();
  await expect(row).toContainText('не на чертеже');
  await waitForSavedDraft(page, '"hidden":true');
  await page.reload();
  await waitForScene(page);
  await openObjectCatalog(page);
  await expect(row).toContainText('не на чертеже');
  // Catalogue focus previews an object even when its saved hiding flag removes its render record.
  const circleButton = row.locator('.object-row');
  await circleButton.focus();
  await nextFrames(page);
  await circleButton.click();
  await nextFrames(page);
  await openObjectCatalog(page);
  await row.getByTestId('visibility-toggle').click();
  await expect(row).not.toContainText('не на чертеже');
  await nextFrames(page);
  expect(errors).toEqual([]);
});
