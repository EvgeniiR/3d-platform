import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { drawerSettled, dragScene, openWorkPanel, pointLabelAnchors, steadyReading, useCoarsePointer } from './helpers';

async function expectHeaderReachable(page: Page) {
  // Representation tabs retain their labels and scroll horizontally on narrow screens.
  for (const button of await page.locator('.center-tabs button').all()) {
    await button.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        button.evaluate((element) => {
          const box = element.getBoundingClientRect();
          return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest('button') === element;
        }),
      )
      .toBe(true);
  }
  expect(await page.evaluate(() => scrollX)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
}

for (const width of [390, 760, 899, 900, 1199, 1200, 1366])
  for (const locale of ['ru', 'en'])
    for (const coarse of [false, true]) {
      test.describe(`${width}px, ${locale}, ${coarse ? 'coarse' : 'mouse'}`, () => {
        test.use({ viewport: { width, height: 900 }, hasTouch: coarse });
        test('retained authoring tabs preserve canvas and teacher camera; stacked panels leave drawing navigation reachable', async ({
          page,
        }) => {
          if (coarse) await useCoarsePointer(page);
          await page.goto(`/?lang=${locale}`);
          await expect(page.locator('.viewport canvas')).toBeVisible();
          await expect(page.locator('.viewport-labels .scene-label__name')).toHaveCount(8);
          const welcome = page.getByRole('dialog', { name: locale === 'ru' ? 'Знакомство с площадкой' : 'Introduction to the platform' });
          if (await welcome.isVisible())
            await welcome.getByRole('button', { name: locale === 'ru' ? 'Сразу к работе' : 'Go to workspace', exact: true }).click();
          // Establish one layout before moving the camera; tab changes never reshape it.
          await openWorkPanel(page, 'construction');
          await dragScene(page, [0.75, 0.3], [0.85, 0.4]);
          const before = await steadyReading(page, () => pointLabelAnchors(page));
          expect(before).toHaveLength(8);
          const bounds = await page.locator('.viewport canvas').boundingBox();
          const expectStable = async () => {
            expect(await page.locator('.viewport canvas').boundingBox()).toEqual(bounds);
            const current = await steadyReading(page, () => pointLabelAnchors(page));
            expect(current.map((point) => point.id)).toEqual(before.map((point) => point.id));
            expect(
              Math.max(...current.map((point, index) => Math.hypot(point.x - before[index].x, point.y - before[index].y))),
            ).toBeLessThan(0.5);
          };
          for (const tab of ['construction', 'problem', 'construction'] as const) {
            await openWorkPanel(page, tab);
            await drawerSettled(page.locator('.work-panel'));
            await expectStable();
            await expect(page.locator('.workspace')).toHaveClass(width < 900 ? /workspace--work-stacked/ : /workspace--work-open/);
            expect(await page.locator('.workspace').evaluate((node) => node.classList.contains('workspace--work-stacked'))).toBe(
              width < 900,
            );
            const panel = (await page.locator('.work-panel').boundingBox())!;
            if (width < 900) {
              expect(panel.y).toBeGreaterThanOrEqual(bounds!.y + bounds!.height - 1);
              await expect(page.getByRole('separator')).toHaveCount(0);
            } else {
              expect(panel.x).toBeGreaterThanOrEqual(bounds!.x + bounds!.width - 1);
              await expect(page.getByRole('separator')).toBeVisible();
            }
            await expectHeaderReachable(page);
          }
          await expect(page.getByRole('button', { name: /^(Скрыть рабочую панель|Hide work panel)$/ })).toHaveCount(0);
        });
      });
    }
