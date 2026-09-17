import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { closeDisplayMenu, nextFrames, waitForScene, waitForStoredWork } from './helpers';

/**
 * «Не видно с последней парты» — одна причина, поэтому и настройка одна: ступень
 * увеличивает весь читаемый чертёж. Здесь проверяется то, что ломается первым:
 * подписи действительно растут ступенями, и на самой крупной они по-прежнему
 * расходятся, а не садятся друг на друга и на свои точки.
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

/** Подписи вершин: размер шрифта и место на экране, как их видит класс. */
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

/** Пары подписей, налезающие друг на друга: на любой ступени их быть не должно. */
function collisions(labels: LabelBox[]): string[] {
  return labels.flatMap((one, index) => labels.slice(index + 1)
    .filter((other) => one.x < other.x + other.width
      && one.x + one.width > other.x
      && one.y < other.y + other.height
      && one.y + one.height > other.y)
    .map((other) => `${one.name}/${other.name}`));
}

test('размер чертежа растёт ступенями, и на самой крупной подписи всё ещё расходятся', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);

  const sizes: number[] = [];
  for (const step of ['обычный', 'крупнее', 'крупно']) {
    await chooseSize(page, step);
    await expect.poll(async () => (await vertexLabels(page)).length).toBeGreaterThanOrEqual(8);
    // Подписи расходятся сами, но не мгновенно: раскладка идёт в кадрах отрисовки.
    await expect.poll(async () => collisions(await vertexLabels(page))).toEqual([]);
    const labels = await vertexLabels(page);
    const fonts = new Set(labels.map((label) => label.font));
    expect(fonts.size, `на ступени «${step}» подписи одного размера`).toBe(1);
    sizes.push([...fonts][0]);
  }

  expect(sizes[1]).toBeGreaterThan(sizes[0]);
  expect(sizes[2]).toBeGreaterThan(sizes[1]);
  // Верхняя ступень — примерно вдвое: именно этого просит последний ряд.
  expect(sizes[2] / sizes[0]).toBeGreaterThan(1.6);
});

test('выбранный размер чертежа переживает перезагрузку', async ({ page }) => {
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
