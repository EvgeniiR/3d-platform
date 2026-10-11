import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { nextFrames, pointLabelAnchors, steadyReading, waitForScene, waitForStoredWork, expectOpenedTask } from './helpers';

/**
 * The route of a school solution (stage 7, R2): §8, example 4, the diagonal BD₁ against the plane
 * A₁DC₁. The default argument goes through a diagonal section; the textbook's own is a parallel
 * projection. The choice lives inside the one-line method disclosure, as a native list.
 */
const TASK = 'Параллелепипед: диагональ BD₁ и плоскость A₁DC₁';
const PROJECTION = /^параллельным проектированием на грань AA₁D₁D вдоль A₁C₁$/;

async function openTask(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const library = page.getByRole('dialog', { name: 'Библиотека', exact: true });
  await library.getByRole('tab', { name: 'Задачник', exact: true }).click();
  await library.getByRole('button', { name: 'Все задачи' }).click();
  await library.getByLabel('Поиск по задачнику', { exact: true }).fill(TASK);
  await library.locator('.library-item').filter({ hasText: TASK }).click();
  await library.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await expectOpenedTask(page, TASK);
  await page.waitForSelector('.viewport canvas');
  await nextFrames(page);
  await openPanel(page);
}

/** The task drawer is a toggle on a narrow window and always open on a wide one. */
async function openPanel(page: Page): Promise<void> {
  const toggle = page.getByRole('button', { name: 'Задача и решение', exact: true });
  if (await toggle.isVisible()) await toggle.click();
  await expect(page.getByLabel('Название задачи', { exact: true })).toBeVisible();
}

const routeList = (page: Page) => page.getByLabel('Ход решения', { exact: true });

async function solveAndOpenChoice(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await page.getByRole('button', { name: /^Сменить/ }).click();
  await expect(routeList(page)).toBeVisible();
}

async function chooseProjection(page: Page): Promise<void> {
  const option = routeList(page).locator('option').filter({ hasText: PROJECTION });
  await routeList(page).selectOption({ label: (await option.textContent())! });
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openTask(page);
});

test('the route list sits inside the method disclosure, names the default and is a full-size target', async ({ page }) => {
  // Before “Solve” there are no routes to choose between.
  await expect(routeList(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  // The line says the method and the route; the list is folded away with the rest of the choice.
  await expect(page.locator('.method-line')).toContainText('через диагональное сечение ABC₁D₁');
  await expect(routeList(page)).toHaveCount(0);
  await page.getByRole('button', { name: /^Сменить/ }).click();
  await expect(routeList(page)).toBeVisible();
  expect((await routeList(page).boundingBox())!.height).toBeGreaterThanOrEqual(40);
  const labels = await routeList(page).locator('option').allTextContents();
  expect(labels.length).toBeGreaterThanOrEqual(2);
  expect(labels[0]).toMatch(/ — по умолчанию$/);
  expect(labels.slice(1).some((label) => label.endsWith('по умолчанию'))).toBe(false);
  // What a route changes is read on request, from the "?" beside the method.
  await expect(page.locator('.method-body')).not.toContainText('Ответ тот же; меняются вспомогательные построения.');
  await page.locator('.method-body').getByRole('button', { name: 'Пояснение: Метод решения', exact: true }).click();
  await expect(page.locator('.method-body')).toContainText('Ответ тот же; меняются вспомогательные построения.');
  // The comparison of methods does not list routes.
  await expect(page.locator('.solution-method__options')).not.toContainText('проектированием');
});

test('switching to the projection route shows its steps and the same answer, and resets the reveal', async ({ page }) => {
  await solveAndOpenChoice(page);
  await page.getByRole('button', { name: 'Готово', exact: true }).click();
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  const answer = await page.locator('.answer__value').textContent();
  const first = await page.locator('.step__title').allTextContents();

  await page.getByRole('button', { name: /^Сменить/ }).click();
  await chooseProjection(page);
  // The steps are hidden again, as after a method change.
  await expect(page.locator('.step')).toHaveCount(0);
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(page.locator('.method-line')).toContainText('параллельным проектированием');
  await page.getByRole('button', { name: 'Готово', exact: true }).click();
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  const titles = await page.locator('.step__title').allTextContents();
  expect(titles[0]).toBe('Проектируем на грань AA₁D₁D вдоль A₁C₁');
  expect(titles).not.toEqual(first);
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  expect(await page.locator('.answer__value').textContent()).toBe(answer);
});

test('the chosen route survives a reload; the default is stored as no choice', async ({ page }) => {
  await solveAndOpenChoice(page);
  await chooseProjection(page);
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openPanel(page);
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await expect(page.locator('.method-line')).toContainText('параллельным проектированием на грань AA₁D₁D');
  await page.getByRole('button', { name: /^Сменить/ }).click();
  await expect(routeList(page).locator('option:checked')).toHaveText(PROJECTION);
  // Back to the default: the line follows the cheapest route again.
  await routeList(page).selectOption({ index: 0 });
  await expect(page.locator('.method-line')).toContainText('через диагональное сечение ABC₁D₁');
});

test('a stored route that no longer fits says so quietly beside the list and shows the default', async ({ page }) => {
  await solveAndOpenChoice(page);
  await chooseProjection(page);
  await waitForStoredWork(page);
  // A code over existing points that is no route of this task, as an edit of the data leaves behind.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const opening = indexedDB.open('stereometry-documents-scoped');
      opening.onsuccess = () => resolve(opening.result);
      opening.onerror = () => reject(opening.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('draft', 'readwrite');
      const store = tx.objectStore('draft');
      const rows = store.getAll();
      rows.onsuccess = () => {
        for (const row of rows.result as { value: { payload: Record<string, unknown> } }[]) {
          row.value.payload.solutionRoute = { kind: 'plane', points: ['A', 'B', 'C', 'D'] };
          store.put(row);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  await waitForScene(page);
  await openPanel(page);
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await page.getByRole('button', { name: /^Сменить/ }).click();
  await expect(page.locator('.route-choice__fallback')).toBeVisible();
  await expect(routeList(page).locator('option:checked')).toHaveText(/ — по умолчанию$/);
  // It is a note beside the list, never a callout in front of the class.
  await expect(page.locator('.callout').filter({ hasText: 'не подходит' })).toHaveCount(0);
  expect((await routeList(page).boundingBox())!.height).toBeGreaterThanOrEqual(40);
});

test('a route that draws beyond the figure widens the frame, so the dashed copy is not cut by the canvas', async ({ page }) => {
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  const span = async () => {
    const places = Object.fromEntries((await pointLabelAnchors(page)).map(({ id, x, y }) => [id, [x, y]]));
    return Math.hypot(places.A[0] - places.B[0], places.A[1] - places.B[1]);
  };
  const before = await steadyReading(page, span);
  await page.getByRole('button', { name: /^Сменить/ }).click();
  await chooseProjection(page);
  await page.getByRole('button', { name: 'Готово', exact: true }).click();
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  // The second step attaches “a congruent parallelepiped” by an edge: the figure now stands
  // smaller in the frame, to leave room for the copy.
  await expect.poll(() => steadyReading(page, span), { message: 'the frame widened for the copy' }).toBeLessThan(before * 0.8);
});
