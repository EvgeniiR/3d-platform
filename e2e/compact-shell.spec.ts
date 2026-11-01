import { openWorkPanel } from './helpers';
import { expect, test } from './fixtures';
import { canvas, drawerSettled, nextFrames, openAppearance, openObjectCatalog, openTaskbookTask, waitForScene } from './helpers';

test('desktop commands share one row and panel navigation preserves the drawing', async ({ page }) => {
  for (const width of [1366, 1440, 1680]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await waitForScene(page);
    test.skip(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), 'This row contract covers the mouse desktop header.');
    const topbar = page.locator('.topbar');
    const commandBoxes = await topbar
      .locator('.topbar__navigation, .topbar__document, .topbar__history, .topbar__workspace')
      .evaluateAll((nodes) =>
        nodes.map((node) => {
          const box = node.getBoundingClientRect();
          return { top: box.top, bottom: box.bottom };
        }),
      );
    expect(Math.max(...commandBoxes.map((box) => box.top))).toBeLessThan(Math.min(...commandBoxes.map((box) => box.bottom)));
    for (const name of ['Сохранить', 'Отменить', 'Вернуть', 'Справка'])
      await expect(topbar.getByRole('button', { name, exact: true })).toBeVisible();
    const before = await canvas(page).boundingBox();
    await openWorkPanel(page, 'problem');
    await expect(page.getByRole('tab', { name: 'Задача', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#task-data-slots .question-field')).toHaveCount(2);
    await openWorkPanel(page, 'construction');
    await openWorkPanel(page, 'problem');
    await nextFrames(page);
    expect(await canvas(page).boundingBox()).toEqual(before);
  }
});

test('Construction opens appearance deliberately after the segment definition and mathematical actions', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/');
  await waitForScene(page);
  test.skip(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), 'This regression covers the mouse desktop drawer.');
  await openTaskbookTask(page, 'Куб: угол между AB₁ и BC₁', { exact: true });
  await openObjectCatalog(page);
  const drawer = page.locator('.column--left');
  await drawerSettled(drawer);
  await drawer.locator('[data-catalog-group="drawn"]').getByTestId('segment-row').filter({ hasText: 'AB₁' }).click();
  const inspector = drawer.locator('[data-figure-route="inspector"]');
  await expect(inspector.locator('.context-panel__head strong')).toHaveText('Отрезок AB₁');
  await expect(inspector.locator('.segment-colors')).toBeHidden();
  const appearance = inspector.locator('.object-appearance__toggle');
  await expect(appearance).toHaveAttribute('aria-expanded', 'false');
  await expect(inspector.locator('.object-appearance__summary')).not.toHaveText('');
  expect(
    await inspector.evaluate((element) => {
      const actions = element.querySelector('.segment-inspector__actions');
      const appearance = element.querySelector('.object-appearance');
      return Boolean(actions && appearance && actions.compareDocumentPosition(appearance) & Node.DOCUMENT_POSITION_FOLLOWING);
    }),
  ).toBe(true);
  await openAppearance(inspector);
  await inspector.locator('.segment-colors').scrollIntoViewIfNeeded();
  await expect(inspector.locator('.segment-colors')).toBeVisible();
  await expect(inspector.locator('[data-practice-target="bold"]')).toBeVisible();
  await nextFrames(page);

  // Appearance is secondary; after explicit disclosure its controls stay inside the panel.
  const initial = await inspector.evaluate((element) => {
    const scroll = element.closest('.column__scroll') as HTMLElement;
    const drawer = element.closest('.column--left')!;
    const bounds = scroll.getBoundingClientRect();
    const fade = getComputedStyle(scroll, '::after');
    const fadeHeight = Number.parseFloat(fade.height) || 0;
    const visibleFade = Number.parseFloat(fade.opacity) > 0 ? fadeHeight : 0;
    const viewport = {
      top: bounds.top + scroll.clientTop,
      bottom: Math.min(bounds.top + scroll.clientTop + scroll.clientHeight, innerHeight) - visibleFade,
      left: bounds.left + scroll.clientLeft,
      right: bounds.left + scroll.clientLeft + scroll.clientWidth,
    };
    const boxes = ['.segment-colors', '[data-practice-target="bold"]'].map((selector) => {
      const box = element.querySelector(selector)!.getBoundingClientRect();
      return { selector, top: box.top, bottom: box.bottom, left: box.left, right: box.right };
    });
    return { scrollTop: scroll.scrollTop, viewport, boxes, drawerBottom: drawer.getBoundingClientRect().bottom };
  });
  for (const box of initial.boxes) {
    expect(box.top, `${box.selector} starts inside the drawer`).toBeGreaterThanOrEqual(initial.viewport.top);
    expect(box.bottom, `${box.selector} is fully above the panel fade after disclosure`).toBeLessThanOrEqual(initial.viewport.bottom);
    expect(box.bottom).toBeLessThanOrEqual(initial.drawerBottom);
    expect(box.left).toBeGreaterThanOrEqual(initial.viewport.left);
    expect(box.right).toBeLessThanOrEqual(initial.viewport.right);
  }
  await appearance.click();
  await expect(inspector.locator('.segment-colors')).toBeHidden();
  await expect(appearance).toBeFocused();
});

test('the right work panel and vertical tools preserve drawing height across viewport sizes', async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  for (const width of [760, 900, 1024, 1199, 1200, 1366, 1680, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await openWorkPanel(page, 'construction');
    await nextFrames(page);
    const panel = (await page.locator('.work-panel').boundingBox())!;
    const header = (await page.locator('.center-tabs').boundingBox())!;
    const drawing = (await canvas(page).boundingBox())!;
    const rail = (await page.locator('.drawing-tools').boundingBox())!;
    expect(panel.x + panel.width).toBeCloseTo(width, 0);
    expect(drawing.y).toBeCloseTo(header.y + header.height, 0);
    expect(rail.x + rail.width).toBeCloseTo(drawing.x, 0);
    expect(rail.y).toBeCloseTo(drawing.y, 0);
    expect(drawing.height).toBeGreaterThan(width >= 900 ? 650 : 250);
    if (width >= 900) expect(drawing.x + drawing.width).toBeLessThanOrEqual(panel.x + 1);
    const tools = await page.locator('.toolrail .tool').evaluateAll((nodes) =>
      nodes.map((node) => {
        const box = node.getBoundingClientRect();
        return { x: box.x, y: box.y, width: box.width, height: box.height };
      }),
    );
    for (let i = 1; i < tools.length; i++) {
      expect(tools[i].x).toEqual(tools[0].x);
      expect(tools[i].y).toBeGreaterThanOrEqual(tools[i - 1].y + tools[i - 1].height);
      expect(tools[i].height).toBeGreaterThanOrEqual(40);
    }
    await expect(page.getByRole('button', { name: /^(Скрыть рабочую панель|Показать панель)$/ })).toHaveCount(0);
    await openWorkPanel(page, 'problem');
    await nextFrames(page);
    expect((await canvas(page).boundingBox())!.height).toBeCloseTo(drawing.height, 0);
  }
});
