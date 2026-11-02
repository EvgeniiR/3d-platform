import { chooseWalkthroughAction, nextFrames, openTaskbookTask, openWalkthrough, sceneSwitch, waitForScene } from './helpers';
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
    const total = Number((await card.locator('.walkthrough__counter').innerText()).match(/\d+/g)!.at(-1));
    expect(total).toBeGreaterThan(0);
    await chooseWalkthroughAction(page, 'Свернуть', { exact: true });
    await expect(card).toBeHidden();
    const remote = page.locator('.step-remote');
    await expect(remote).toBeVisible();
    const titles: string[] = [];
    const seen = new Set<number>();
    const assertCaption = async (step: number) => {
      const caption = page.getByTestId('step-caption');
      await expect(caption).toContainText(new RegExp(`^${step}/${total}\\b`));
      await expect.poll(() => clearOfCaption(drawing)).toBe(true);
      seen.add(step);
      titles[step - 1] = await caption.locator('.step-caption__title').innerText();
    };
    // Walk the complete live proof, including both disclosure stages when enabled.
    // Shorter checked proofs still exercise every actual caption and drawing cue.
    for (let step = 1; step <= total; step += 1) {
      await remote.locator('.step-remote__next').click();
      await assertCaption(step);
      const compute = remote.getByRole('button', { name: 'Показать вычисление', exact: true });
      if (await compute.count()) {
        await compute.click();
        await assertCaption(step);
      }
    }
    expect([...seen]).toEqual(Array.from({ length: total }, (_, index) => index + 1));
    await expect(remote.locator('.step-remote__next')).toHaveCount(0);
    await expect(remote.locator('.step-remote__done')).toBeVisible();
    await expect(page.locator('.answer__value')).toHaveCount(0);

    // Use the longest actual title for the wrapping check rather than a historical ordinal.
    const longest = titles.reduce((best, title, index) => (title.length > titles[best].length ? index : best), 0);
    await remote.getByRole('button', { name: 'Развернуть разбор', exact: true }).click();
    await expect(card.locator('.steps > li')).toHaveCount(total);
    await card.locator('.steps > li').nth(longest).locator('button.step').click();
    await chooseWalkthroughAction(page, 'Свернуть', { exact: true });
    await assertCaption(longest + 1);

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
    // The complete inventory was checked before changing the fit or the manual frame.
    await expect(remote.locator('.step-remote__next')).toHaveCount(0);
    await page.getByRole('button', { name: 'Развернуть разбор', exact: true }).click();
    await expect(page.getByTestId('step-caption')).toHaveCount(0);
    await fit.click();
    const uncovered = await drawing.getAttribute('viewBox');
    await fit.click();
    await expect(drawing).toHaveAttribute('viewBox', uncovered!);
  });
}
