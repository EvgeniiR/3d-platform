import { expect, test } from './fixtures';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION } from '../src/app/document';
import { libraryButton, openObjectCatalog, useCoarsePointer, waitForScene } from './helpers';

for (const coarse of [false, true])
  test.describe(coarse ? 'touch inspector' : 'mouse inspector', () => {
    test.use({ viewport: { width: 1366, height: 768 }, hasTouch: coarse });

    test('the compact section inspector offers construction before optional plane translation', async ({ page }) => {
      if (coarse) await useCoarsePointer(page);
      await page.goto('/');
      await waitForScene(page);
      const lesson = {
        format: DOCUMENT_FORMAT,
        version: DOCUMENT_VERSION,
        scene: {
          template: { id: 'pyramid', params: { n: '4', a: '6', h: '6' } },
          extraPoints: [{ name: 'M', def: { kind: 'midpoint', a: 'S', b: 'A' } }],
          sections: [{ plane: ['M', 'A', 'B', 'C', 'D'], form: 'parallel-plane' }],
        },
        taskKind: 'section',
        slots: {},
      };
      await libraryButton(page).click();
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: 'Открыть файл', exact: true }).click();
      await (
        await chooser
      ).setFiles({ name: 'section-lesson.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(lesson)) });
      await page.waitForSelector('.viewport canvas');
      await openObjectCatalog(page);
      await page.getByTestId('section-row').click();
      const inspector = page.locator('.column--left .object-inspector');
      const disclosure = inspector.getByRole('button', { name: 'Параллельный перенос', exact: true });
      await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
      await expect(inspector.getByRole('slider')).toHaveCount(0);
      const build = inspector.getByRole('button', { name: 'Построить вершины и стороны', exact: true });
      const box = (await build.boundingBox())!;
      const scroll = (await page.locator('.column--left .column__scroll').boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(coarse ? 48 : 40);
      expect(box.y).toBeGreaterThanOrEqual(scroll.y);
      // The primary construction remains fully visible with room below it on the first screen.
      expect(await page.locator('.column--left .column__scroll').evaluate((element) => element.scrollTop)).toBe(0);
      expect(box.y + box.height).toBeLessThanOrEqual(scroll.y + scroll.height - 12);
      expect(
        await build.evaluate((button) => {
          const box = button.getBoundingClientRect();
          return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest('button') === button;
        }),
      ).toBe(true);
      await disclosure.click();
      const slider = inspector.getByRole('slider', { name: 'Параллельный перенос' });
      await expect(slider).toBeVisible();
      await slider.press('ArrowRight');
      const moved = await slider.inputValue();
      await disclosure.click();
      await expect(inspector.getByTestId('section-shift-distance')).toBeVisible();
      await expect(inspector.getByRole('button', { name: 'Вернуть плоскость на место' })).toBeEnabled();
      await disclosure.click();
      await expect(slider).toHaveValue(moved);
    });
  });
