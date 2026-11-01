import { openWorkPanel } from './helpers';
import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { chooseMethod, openTaskbookTask, openWalkthrough, waitForScene, waitForStoredWork, walkthroughCard } from './helpers';

/**
 * The route of a solution (stage 7, R2): the section of the cube through C₁ and M parallel to BD₁, argued by
 * traces. The plane is given by a parallel, so the trace is drawn in a diagonal section holding BD₁; the cheapest
 * is BCD₁A₁ (the default), the textbook's own is ABC₁D₁. The trace method lists routes where it continues a
 * construction of its own; a section that a school proof settles with no alternative lists none.
 * The choice lives inside the one-line method disclosure, as a native list.
 */
const TASK = 'Куб: площадь сечения через C₁ и M параллельно BD₁';
const DEFAULT = 'через диагональное сечение BCD₁A₁';
const SECOND = /^следами через диагональное сечение ABC₁D₁$/;

async function openTask(page: Page): Promise<void> {
  await openTaskbookTask(page, TASK);
  await openPanel(page);
  // The geometric argument does not build this section, so the trace method is chosen in the list.
  await chooseMethod(page, 'traces');
}

/** The task drawer is a toggle on a narrow window and always open on a wide one. */
async function openPanel(page: Page): Promise<void> {
  await openWorkPanel(page, 'problem');
  await expect(page.getByLabel('Название задачи', { exact: true })).toBeVisible();
}

const routeList = (page: Page) => page.getByLabel('Ход решения', { exact: true }).filter({ visible: true });

async function solveAndOpenChoice(page: Page): Promise<void> {
  await openWalkthrough(page);
  await page.getByRole('button', { name: /^Метод решения:/ }).click();
  const routes = walkthroughCard(page).locator('.method-other-routes');
  if ((await routes.getAttribute('open')) === null) await routes.locator('summary').click();
  await expect(routeList(page)).toBeVisible();
}

async function chooseSecond(page: Page): Promise<void> {
  const routes = walkthroughCard(page).locator('.method-other-routes');
  if ((await routes.getAttribute('open')) === null) await routes.locator('summary').click();
  await expect(routeList(page)).toBeVisible();
  const option = routeList(page).locator('option').filter({ hasText: SECOND });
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
  await openWalkthrough(page);
  // The line says the method and the route; the list is folded away with the rest of the choice.
  await expect(walkthroughCard(page).locator('.method-line')).toContainText(DEFAULT);
  await expect(routeList(page)).toHaveCount(0);
  await page.getByRole('button', { name: /^Метод решения:/ }).click();
  const routes = walkthroughCard(page).locator('.method-other-routes');
  if ((await routes.getAttribute('open')) === null) await routes.locator('summary').click();
  await expect(routeList(page)).toBeVisible();
  expect((await routeList(page).boundingBox())!.height).toBeGreaterThanOrEqual(40);
  const labels = await routeList(page).locator('option').allTextContents();
  expect(labels.length).toBeGreaterThanOrEqual(2);
  expect(labels[0]).toMatch(/ — по умолчанию$/);
  expect(labels.slice(1).some((label) => label.endsWith('по умолчанию'))).toBe(false);
  // What a route changes stands under its list; the list of methods does not mention routes.
  await expect(page.locator('.method-body:visible')).toContainText('Ответ тот же; меняются вспомогательные построения.');
  await expect(page.locator('.method-options:visible')).not.toContainText('диагональное сечение');
});

test('switching to the other route shows its steps and the same answer, and resets the reveal', async ({ page }) => {
  await solveAndOpenChoice(page);
  await page.getByRole('button', { name: /^Метод решения:/ }).click();
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  const answer = await page.locator('.answer__value').textContent();
  const first = await page.locator('.step__title').allTextContents();

  await page.getByRole('button', { name: /^Метод решения:/ }).click();
  await chooseSecond(page);
  // The steps are hidden again, as after a method change.
  await expect(page.locator('.step')).toHaveCount(0);
  await expect(page.locator('.answer__value')).toHaveCount(0);
  await expect(walkthroughCard(page).locator('.method-line')).toContainText('через диагональное сечение ABC₁D₁');
  await page.getByRole('button', { name: /^Метод решения:/ }).click();
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  const titles = await page.locator('.step__title').allTextContents();
  expect(titles[1]).toBe('След на диагональном сечении ABC₁D₁ параллелен BD₁');
  expect(titles).not.toEqual(first);
  await page.getByRole('button', { name: 'Показать ответ', exact: true }).click();
  expect(await page.locator('.answer__value').textContent()).toBe(answer);
});

test('the chosen route survives a reload; the default is stored as no choice', async ({ page }) => {
  await solveAndOpenChoice(page);
  await chooseSecond(page);
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page);
  await openPanel(page);
  await openWalkthrough(page);
  await expect(walkthroughCard(page).locator('.method-line')).toContainText('через диагональное сечение ABC₁D₁');
  await page.getByRole('button', { name: /^Метод решения:/ }).click();
  const routes = walkthroughCard(page).locator('.method-other-routes');
  if ((await routes.getAttribute('open')) === null) await routes.locator('summary').click();
  await expect(routeList(page).locator('option:checked')).toHaveText(SECOND);
  // Back to the default: the line follows the cheapest route again.
  await routeList(page).selectOption({ index: 0 });
  await expect(walkthroughCard(page).locator('.method-line')).toContainText(DEFAULT);
});

test('a stored route that no longer fits says so quietly beside the list and shows the default', async ({ page }) => {
  await solveAndOpenChoice(page);
  await chooseSecond(page);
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
  await openWalkthrough(page);
  await page.getByRole('button', { name: /^Метод решения:/ }).click();
  await expect(walkthroughCard(page).locator('.route-choice__fallback')).toBeVisible();
  const routes = walkthroughCard(page).locator('.method-other-routes');
  if ((await routes.getAttribute('open')) === null) await routes.locator('summary').click();
  await expect(routeList(page).locator('option:checked')).toHaveText(/ — по умолчанию$/);
  // It is a note beside the list, never a callout in front of the class.
  await expect(page.locator('.callout').filter({ hasText: 'не подходит' })).toHaveCount(0);
  expect((await routeList(page).boundingBox())!.height).toBeGreaterThanOrEqual(40);
});
