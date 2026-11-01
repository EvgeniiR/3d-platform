import {
  chooseWalkthroughAction,
  nextFrames,
  openTaskbookTask,
  openWalkthrough,
  sceneSwitch,
  waitForScene,
} from './helpers';
import { type Locator } from '@playwright/test';
import { expect, test } from './fixtures';

/** The ink, including grouped vertex labels, must stay above the actual caption in either pane layout. */
async function clearOfCaption(drawing: Locator): Promise<boolean> {
  return drawing.evaluate((element) => {
    const svg = element as SVGSVGElement;
    const caption = svg.closest('.workspace')?.querySelector('.step-caption');
    const matrix = svg.getScreenCTM();
    if (!caption || !matrix) return false;
    const cover = caption.getBoundingClientRect();
    const stage = svg.getBoundingClientRect();
    if (cover.right <= stage.left || cover.left >= stage.right || cover.top >= stage.bottom || cover.bottom <= stage.top) return true;
    const decoration = svg.querySelectorAll<SVGElement>('[data-ink="none"]');
    for (const node of decoration) node.style.display = 'none';
    const ink = svg.getBBox();
    for (const node of decoration) node.style.removeProperty('display');
    const bottom = new DOMPoint(ink.x, ink.y + ink.height).matrixTransform(matrix).y;
    return bottom <= cover.top - 10;
  });
}

for (const [tab, id, panel] of [
  ['Проекция', 'projection', '.proj-panel'],
  ['Развёртка', 'net', '.net-panel'],
] as const) {
  test(`${tab}: folding, wrapping and removing the caption preserve a clear fitted drawing and a manual frame`, async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/');
    await waitForScene(page);
    await openTaskbookTask(page, 'Куб: угол между AB₁ и BC₁');
    await page.getByRole('button', { name: tab, exact: true }).click();
    const drawing = page.getByTestId(id);
    const surface = page.locator(panel);
    const fit = surface.getByRole('button', { name: 'вписать', exact: true });
    await expect(drawing).toBeVisible();
    const card = await openWalkthrough(page);
    const next = card.getByRole('button', { name: /^(Показать первый шаг|Следующий шаг|Показать вычисление)/ });
    await next.click();
    await next.click();
    const total = Number((await card.locator('.walkthrough__counter').innerText()).match(/\d+/g)!.at(-1));
    expect(total).toBeGreaterThanOrEqual(3);
    await chooseWalkthroughAction(page, 'Свернуть', { exact: true });
    await page.locator('.step-remote__next').click();
    await expect(page.getByTestId('step-caption')).toContainText(new RegExp(`^3/${total}\\b`));
    await expect.poll(() => clearOfCaption(drawing)).toBe(true);

    for (const paired of [true, false]) {
      const toggle = page.getByRole('checkbox', { name: 'фигура рядом', exact: true });
      if ((await toggle.isChecked()) !== paired) await sceneSwitch(page, 'фигура рядом').click();
      await fit.click();
      await expect.poll(() => clearOfCaption(drawing)).toBe(true);
      const frame = await drawing.getAttribute('viewBox');
      await fit.click();
      await expect(drawing).toHaveAttribute('viewBox', frame!);
    }

    // Change only caption wrapping, without changing the SVG's size or lesson state.
    // Font and available text width vary on classroom computers; the reservation follows its real box.
    const shortHeight = (await page.getByTestId('step-caption').boundingBox())!.height;
    const wrapping = await page.addStyleTag({ content: '.step-caption { max-width: 240px; }' });
    await expect.poll(async () => (await page.getByTestId('step-caption').boundingBox())!.height).toBeGreaterThan(shortHeight);
    await expect.poll(() => clearOfCaption(drawing)).toBe(true);
    await surface.getByRole('button', { name: /Приблизить (чертёж|развёртку)/ }).click();
    const manual = await drawing.getAttribute('viewBox');
    await wrapping.evaluate((node) => node.parentNode?.removeChild(node));
    await nextFrames(page);
    await expect(drawing).toHaveAttribute('viewBox', manual!);
    await fit.click();
    await expect.poll(() => clearOfCaption(drawing)).toBe(true);
    // Exercise every remaining cue, including proof steps introduced by explicit premises.
    const seen = new Set([3]);
    for (let advance = 0; advance < total * 3 && (await page.locator('.step-remote__next').count()) > 0; advance += 1) {
      await page.locator('.step-remote__next').click();
      const caption = page.getByTestId('step-caption');
      await expect(caption).toContainText(new RegExp(`^\\d+/${total}\\b`));
      seen.add(Number((await caption.locator('.step-caption__number').innerText()).split('/')[0]));
      await expect.poll(() => clearOfCaption(drawing)).toBe(true);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual(Array.from({ length: total - 2 }, (_, index) => index + 3));
    await expect(page.locator('.step-remote__next')).toHaveCount(0);
    await page.getByRole('button', { name: 'Развернуть разбор', exact: true }).click();
    await expect(page.getByTestId('step-caption')).toHaveCount(0);
    await fit.click();
    const uncovered = await drawing.getAttribute('viewBox');
    await fit.click();
    await expect(drawing).toHaveAttribute('viewBox', uncovered!);
  });
}
