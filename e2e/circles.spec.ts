import { expect, test } from './fixtures';
import { copyShareLink, openCircleForm, openObjectCatalog, pointDefs, SHOWN_NAME_PATTERN, waitForScene } from './helpers';

/**
 * Окружность грани на всех трёх чертежах.
 *
 * Модульные тесты закрывают саму окружность — существование, центр и радиус. Здесь
 * проверяется то, чего они не видят: что построенная окружность дошла до развёртки и
 * до выносного чертежа, что там она стала эллипсом и что её видимость взялась от
 * грани, на которой она лежит.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

/** Построить окружность выбранного вида на первой подходящей грани. */
async function buildCircle(page: import('@playwright/test').Page, kind: string): Promise<void> {
  await openCircleForm(page);
  await page.getByLabel('Вид окружности').selectOption(kind);
  await page.getByLabel('Грань для окружности').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Построить окружность' }).click();
}

test('вписанная окружность строится вместе со своим центром одним шагом', async ({ page }) => {
  await buildCircle(page, 'face-incircle');

  // Построенное живёт в каталоге объектов, а форма создания — отдельным маршрутом.
  await openObjectCatalog(page);
  await expect(page.getByTestId('circle-def')).toHaveText([new RegExp(`вписанная окружность грани ${SHOWN_NAME_PATTERN}`)]);
  await expect(pointDefs(page)).toHaveText([new RegExp(`^центр вписанной окружности грани ${SHOWN_NAME_PATTERN}$`)]);

  // Один шаг истории на обе вещи: отмена убирает и окружность, и её центр.
  await page.getByRole('button', { name: 'Отменить' }).click();
  await expect(page.getByTestId('circle-def')).toHaveCount(0);
  await expect(pointDefs(page)).toHaveCount(0);
});

test('окружность грани попадает на развёртку', async ({ page }) => {
  await buildCircle(page, 'face-incircle');
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();

  const circle = page.getByTestId('net-circle');
  await expect(circle).toHaveCount(1);
  // Развёртка грани — движение, поэтому радиус остаётся тем же: у куба с ребром 4 это 2.
  expect(Number(await circle.getAttribute('r'))).toBeCloseTo(2, 6);
});

test('на выносном чертеже окружность становится эллипсом и берёт видимость у грани', async ({ page }) => {
  await buildCircle(page, 'face-incircle');
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();

  // Чертёж строится по той же грани, поэтому окружность видна в истинную величину.
  const shown = page.getByTestId('projection-circle');
  await expect(shown).toHaveCount(1);
  const rx = Number(await shown.getAttribute('rx'));
  const ry = Number(await shown.getAttribute('ry'));
  expect(rx).toBeCloseTo(2, 6);
  expect(ry).toBeCloseTo(2, 6);

  // Окружность противоположной грани закрыта телом и приходит пунктиром.
  await page.getByRole('button', { name: 'Фигура', exact: true }).click();
  const facePicker = page.getByLabel('Грань для окружности');
  const opposite = await facePicker.locator('option:not([value=""])').last().getAttribute('value');
  if (!opposite) throw new Error('No second face is available for a circle');
  await facePicker.selectOption(opposite);
  await page.getByRole('button', { name: 'Построить окружность' }).click();
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(page.getByTestId('projection-circle-hidden')).toHaveCount(1);
});

test('окружность переживает ссылку и открывается у получателя', async ({ page }) => {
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
