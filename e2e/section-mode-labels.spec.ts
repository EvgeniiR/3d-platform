import { expect, test } from './fixtures';
import { openConstructionForm, waitForScene } from './helpers';

for (const locale of ['ru', 'en'] as const) {
  for (const width of [1920, 1366]) {
    test(`section plane modes stay readable in ${locale} at ${width}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 1080 });
      await page.goto(`/?lang=${locale}`);
      await waitForScene(page);
      await openConstructionForm(page, 'section');
      // The plane form of the same panel is mounted too, hidden, with a field of the same name.
      const select = page
        .getByLabel(locale === 'ru' ? 'Как задана плоскость' : 'How is the plane defined?', { exact: true })
        .filter({ visible: true });
      const labels =
        locale === 'ru'
          ? ['Через три точки', 'Через 2 точки ∥ прямой', 'Через точку ∥ двум прямым', 'Через точку ∥ плоскости']
          : ['Through three points', 'Through 2 points ∥ a line', 'Through a point ∥ two lines', 'Through a point ∥ a plane'];
      await expect(select.locator('option')).toHaveText(labels);
      for (const mode of ['points', 'parallel-line', 'parallel-lines', 'parallel-plane']) {
        await select.selectOption(mode);
        const metrics = await select.evaluate((node: HTMLSelectElement) => {
          const style = getComputedStyle(node);
          const context = document.createElement('canvas').getContext('2d')!;
          context.font = style.font;
          return {
            text: context.measureText(node.selectedOptions[0].text).width,
            // Reserve the native arrow as well as both CSS paddings.
            available: node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 24,
          };
        });
        expect(metrics.text).toBeLessThanOrEqual(metrics.available);
        const box = (await select.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(testInfo.project.name === 'board' ? 48 : 40);
      }
    });
  }
}
