import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { drawerSettled, dragScene, nextFrames, pointLabelAnchors, steadyReading, useCoarsePointer } from './helpers';

async function canvasBox(page: Page) {
  return page.locator('.viewport canvas').boundingBox();
}

async function expectHeaderReachable(page: Page) {
  expect(
    await page.locator('.center-tabs button').evaluateAll((buttons) =>
      buttons
        .filter((button) => {
          const box = button.getBoundingClientRect();
          return (
            box.width > 0 &&
            box.height > 0 &&
            document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest('button') !== button
          );
        })
        .map((button) => button.textContent),
    ),
  ).toEqual([]);
}

for (const width of [390, 760, 900, 1366])
  for (const locale of ['ru', 'en'])
    for (const coarse of [false, true]) {
      test.describe(`${width}px, ${locale}, ${coarse ? 'coarse' : 'mouse'}`, () => {
        test.use({ viewport: { width, height: 900 }, hasTouch: coarse });

        test('overlay drawers preserve the canvas and a teacher camera through opening and resizing', async ({ page }) => {
          if (coarse) await useCoarsePointer(page);
          await page.goto(`/?lang=${locale}`);
          await expect(page.locator('.viewport canvas')).toBeVisible();
          await expect(page.locator('.viewport-labels .scene-label__name')).toHaveCount(8);
          const welcome = page.getByRole('dialog', { name: locale === 'ru' ? 'Знакомство с площадкой' : 'Introduction to the platform' });
          if (await welcome.isVisible())
            await welcome.getByRole('button', { name: locale === 'ru' ? 'Пропустить' : 'Skip', exact: true }).click();
          await dragScene(page, [0.15, 0.3], [0.3, 0.4]);
          const before = await steadyReading(page, () => pointLabelAnchors(page));
          const bounds = await canvasBox(page);
          const expectStable = async () => {
            expect(await canvasBox(page)).toEqual(bounds);
            const current = await steadyReading(page, () => pointLabelAnchors(page));
            expect(current.map((point) => point.id)).toEqual(before.map((point) => point.id));
            expect(
              Math.max(...current.map((point, index) => Math.hypot(point.x - before[index].x, point.y - before[index].y))),
            ).toBeLessThan(0.5);
          };

          for (const side of ['figure', 'task']) {
            await page.locator(`.workspace__tabs button[aria-controls="column-${side}"]`).click();
            const drawer = page.locator(side === 'figure' ? '.column--left' : '.column--right');
            await drawerSettled(drawer);
            await expectStable();
            if (width >= 760) {
              const header = (await page.locator('.center-tabs').boundingBox())!;
              expect((await drawer.boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height);
              await expectHeaderReachable(page);
            }
          }

          if (width >= 760) {
            const handle = page.getByTestId('panel-resize');
            const box = (await handle.boundingBox())!;
            const x = box.x + box.width / 2,
              y = box.y + box.height / 2;
            await page.mouse.move(x, y);
            await page.mouse.down();
            await page.mouse.move(x - 200, y, { steps: 8 });
            await nextFrames(page, 4);
            await expectStable();
            await page.mouse.up();
            await expectStable();
            await expectHeaderReachable(page);
          }
        });
      });
    }
