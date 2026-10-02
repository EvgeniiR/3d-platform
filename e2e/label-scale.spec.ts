import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { closeDisplayMenu, nextFrames, waitForScene, waitForStoredWork } from './helpers';

/**
 * «Not visible from the last desk» is one cause, hence there is one setting: the step
 * enlarges the whole readable drawing. What breaks first is checked here:
 * the labels really grow in steps, and at the largest they still
 * spread apart rather than sit on each other and on their points.
 */

interface LabelBox {
  name: string;
  font: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

async function openDisplayMenu(page: Page): Promise<void> {
  const button = page.locator('.center-status').getByRole('button', { name: 'Оформление' });
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
}

async function chooseSize(page: Page, step: string): Promise<void> {
  await openDisplayMenu(page);
  await page.locator('.popover__panel').getByRole('button', { name: step, exact: true }).click();
  await closeDisplayMenu(page);
  await nextFrames(page, 3);
}

/** Vertex labels: font size and place on screen, as the class sees them. */
async function vertexLabels(page: Page): Promise<LabelBox[]> {
  return page.locator('.viewport-labels [data-point-label]').evaluateAll((elements) =>
    elements
      .map((element) => element as HTMLElement)
      .filter((element) => getComputedStyle(element).visibility !== 'hidden')
      .map((element) => {
        const box = element.getBoundingClientRect();
        return {
          name: element.textContent ?? '',
          font: Number.parseFloat(getComputedStyle(element).fontSize),
          x: box.x,
          y: box.y,
          width: box.width,
          height: box.height,
        };
      })
      .filter((label) => label.width > 0),
  );
}

/** Pairs of labels overlapping each other: at any step there must be none. */
function collisions(labels: LabelBox[]): string[] {
  return labels.flatMap((one, index) => labels.slice(index + 1)
    .filter((other) => one.x < other.x + other.width
      && one.x + one.width > other.x
      && one.y < other.y + other.height
      && one.y + one.height > other.y)
    .map((other) => `${one.name}/${other.name}`));
}

test('the drawing size grows in steps, and at the largest the labels still do not collide', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);

  const sizes: number[] = [];
  for (const step of ['обычный', 'крупнее', 'крупно']) {
    await chooseSize(page, step);
    await expect.poll(async () => (await vertexLabels(page)).length).toBeGreaterThanOrEqual(8);
    // The labels spread apart by themselves, but not instantly: the layout goes in render frames.
    await expect.poll(async () => collisions(await vertexLabels(page))).toEqual([]);
    const labels = await vertexLabels(page);
    const fonts = new Set(labels.map((label) => label.font));
    expect(fonts.size, `at step «${step}» the labels are of one size`).toBe(1);
    sizes.push([...fonts][0]);
  }

  expect(sizes[1]).toBeGreaterThan(sizes[0]);
  expect(sizes[2]).toBeGreaterThan(sizes[1]);
  // The top step is about double: that is what the last row asks for.
  expect(sizes[2] / sizes[0]).toBeGreaterThan(1.6);
});

test('the chosen drawing size survives a reload', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await chooseSize(page, 'крупно');
  const enlarged = (await vertexLabels(page))[0].font;
  await waitForStoredWork(page);

  await page.reload();
  await waitForScene(page);
  await expect.poll(async () => (await vertexLabels(page))[0]?.font).toBe(enlarged);

  await openDisplayMenu(page);
  await expect(page.locator('.popover__panel').getByRole('button', { name: 'крупно', exact: true }))
    .toHaveAttribute('aria-pressed', 'true');
});
