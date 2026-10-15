import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { canvas, chooseCameraView, nextFrames, openFigureEditor, pointLabelAnchors, steadyReading, waitForScene } from './helpers';

/**
 * The hidden outline of a round solid, drawn after the camera has moved.
 *
 * A fat line whose number of pieces grows after its first draw was cut to the first count
 * (three.js keeps the first instance count of a geometry): the hidden base circle of a
 * cylinder, half of it hidden in the isometric view, came out as half a circle when the view
 * turned to look along the axis. The picture can only be judged from its pixels, so the
 * screenshot is read back and the dashed circle is counted on either side of the axis.
 */

/** Dark teal pixels of the outline, counted on the left and the right of `centre` inside a ring. */
async function ringInk(page: Page, centre: { x: number; y: number }): Promise<{ left: number; right: number; radius: number }> {
  const png = await page.screenshot();
  return page.evaluate(
    async ({ data, cx, cy }) => {
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(data)], { type: 'image/png' }));
      const surface = document.createElement('canvas');
      surface.width = bitmap.width;
      surface.height = bitmap.height;
      const context = surface.getContext('2d')!;
      context.drawImage(bitmap, 0, 0);
      const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
      const ink = (x: number, y: number): boolean => {
        const i = (Math.round(y) * bitmap.width + Math.round(x)) * 4;
        return pixels[i] < 70 && pixels[i + 1] > 90 && pixels[i + 2] > 110;
      };
      // The top circle is the outer solid ring: its radius is the farthest ink along the centre row.
      let radius = 0;
      for (let x = 0; x < 400; x += 1) if (ink(cx + x, cy)) radius = x;
      let left = 0,
        right = 0;
      for (let y = cy - radius; y <= cy + radius; y += 1)
        for (let x = cx - radius; x <= cx + radius; x += 1) {
          const distance = Math.hypot(x - cx, y - cy);
          if (distance < radius * 0.5 || distance > radius * 0.85) continue;
          if (ink(x, y)) {
            if (x < cx) left += 1;
            else right += 1;
          }
        }
      return { left, right, radius };
    },
    { data: [...png], cx: Math.round(centre.x), cy: Math.round(centre.y) },
  );
}

test.use({ viewport: { width: 1680, height: 1000 } });

test('the hidden base circle of a cylinder is drawn whole in the views along its axis', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('cylinder');
  await expect(canvas(page)).toBeVisible();
  for (const view of ['изометрия', 'сверху', 'изометрия', 'снизу', 'сверху']) {
    await chooseCameraView(page, view);
    await nextFrames(page, 20);
    const anchors = await steadyReading(page, async () => (await pointLabelAnchors(page)).filter(({ id }) => id === 'O'));
    const box = (await canvas(page).boundingBox())!;
    const ink = await ringInk(page, { x: box.x + anchors[0].x, y: box.y + anchors[0].y });
    if (view === 'изометрия') continue;
    expect(ink.radius, view).toBeGreaterThan(30);
    // A whole dashed circle is the same on both sides of the axis, up to the axes drawn over it.
    const total = ink.left + ink.right;
    expect(total, `${view}: the circle is drawn`).toBeGreaterThan(40);
    expect(Math.abs(ink.left - ink.right) / total, `${view}: ${ink.left} on the left, ${ink.right} on the right`).toBeLessThan(0.3);
  }
});
