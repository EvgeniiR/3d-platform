import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { dragDiagramHandle, expectDiagramCaptionsToFit, press } from './presentationHelpers';

const PLAY = { timeout: 30_000 };

function classroom(page: Page, check = 'Check') {
  const title = page.locator('.present__title');
  const next = page.locator('button.present__button--next');
  const annotations = page.locator('.present__diagram-annotations');
  const row = (id: string) => page.locator(`[data-row="${id}"] .present__diagram-reading`);
  const go = async (part: string, step: string) => {
    await press(page.getByRole('button', { name: part, exact: true }));
    await expect(title).toHaveAttribute('data-step', step, PLAY);
    await expect(title).toHaveAttribute('data-entry', 'true');
    await expect(page.locator('.present__answer')).toBeEmpty();
  };
  const holding = async (step: string) => {
    await expect(title).toHaveAttribute('data-step', step, PLAY);
    await expect(title).toHaveAttribute('data-holding', 'true', PLAY);
    await expect(next).toHaveText(check);
    await expectDiagramCaptionsToFit(page);
  };
  const rest = async (step: string) => {
    await expect(title).toHaveAttribute('data-step', step, PLAY);
    await expect(title).toHaveAttribute('data-rest', 'true', PLAY);
    await expectDiagramCaptionsToFit(page);
  };
  return { next, annotations, row, go, holding, rest };
}

test('moves the same cutting plane through four section shapes and isolates the birth of the fifth side', async ({ page }) => {
  test.setTimeout(Math.max(test.info().timeout, 75_000));
  await page.goto('/?lang=en&low=1#presentation=sections');
  const { next, annotations, row, go, holding, rest } = classroom(page);
  await expect(row('given')).toHaveText('P, Q and R are edge midpoints');
  await go('Number of sides', 'tilt');
  await press(next);
  await holding('tilt');
  await press(next);
  await rest('tilt');

  await press(next);
  await rest('sweep');
  const examples = page.getByRole('group', { name: 'Example cube sections' });
  for (const sides of [6, 4, 5, 3]) {
    const option = examples.getByRole('button', { name: `${sides} sides`, exact: true });
    expect((await option.boundingBox())!.height).toBeGreaterThanOrEqual(40);
    await press(option);
    await expect(option).toHaveAttribute('aria-pressed', 'true');
    await expect(row('sides')).toHaveText(String(sides));
  }
  await dragDiagramHandle(page, page.locator('.present__diagram-handle'), -85, -72);
  await expect(row('sides')).not.toHaveText('3');

  await press(next);
  await holding('vertex-event');
  await expect(row('faceContact')).toHaveText('No common points');
  await expect(row('sides')).toHaveText('4');
  await expect(annotations.getByText('D', { exact: true })).toHaveCount(2);
  const positions = page.getByRole('group', { name: 'Position of the plane' });
  await expect(positions).toBeHidden();

  await press(next);
  await expect(row('faceContact')).toHaveText('Point D', PLAY);
  await holding('vertex-event');
  await expect(annotations.getByText('D', { exact: true })).toHaveCount(3);
  await expect(row('sides')).toHaveText('4');

  await press(next);
  await rest('vertex-event');
  await expect(row('faceContact')).toHaveText('Fifth side');
  await expect(row('sides')).toHaveText('5');
  for (const [label, intersection, sides, explanation] of [
    ['Before vertex D', 'No common points', '4', 'line misses'],
    ['At vertex D', 'Point D', '4', 'only at D'],
    ['Past vertex D', 'Fifth side', '5', 'fifth side'],
  ]) {
    await press(positions.getByRole('button', { name: label, exact: true }));
    await expect(row('faceContact')).toHaveText(intersection);
    await expect(row('sides')).toHaveText(sides);
    await expect(page.locator('.present__title .present__answer')).toContainText(explanation);
  }

  await press(next);
  await holding('maximum');
  await expect(row('cubeCounts')).toBeHidden();
  await press(next);
  await rest('maximum');
  await expect(row('cubeCounts')).toHaveText('3, 4, 5, 6');
  for (const sides of [3, 4, 5, 6]) await expect(annotations.getByText(`${sides} sides`, { exact: true })).toBeVisible();
  await press(examples.getByRole('button', { name: '3 sides', exact: true }));
  await expect(row('sides')).toHaveText('3');
  await expect(next).toBeHidden();
  await expect(page.getByRole('link', { name: 'Open the example in the workspace', exact: true })).toBeVisible();
});

test('starts the trace construction independently and reveals the same external point in both views', async ({ page }) => {
  await page.goto('/?lang=en&low=1#presentation=sections');
  const { next, annotations, row, go, holding, rest } = classroom(page);
  await go('Constructing by traces', 'projection');
  await expect(annotations.getByText('In the projection plane', { exact: true })).toBeVisible();

  await press(next);
  await holding('projection');
  await expect(annotations.getByText('Q₀', { exact: true })).toHaveCount(0);
  await press(next);
  await expect(annotations.getByText('Q₀', { exact: true })).toHaveCount(2, PLAY);
  await holding('projection');
  await expect(annotations.getByText('X', { exact: true })).toHaveCount(0);
  await press(next);
  await rest('projection');
  await expect(annotations.getByText('X', { exact: true })).toHaveCount(2);
  await expect(row('point')).toHaveText('QR ∩ Q₀R₀');
});

for (const { lang, part, group, check } of [
  { lang: 'ru', part: 'Правильный шестиугольник', group: 'Из центра O', check: 'Проверить' },
  { lang: 'en', part: 'The regular hexagon', group: 'From centre O', check: 'Check' },
]) {
  test(`fits the ${lang} midpoint explanation for both radii`, async ({ page }) => {
    test.setTimeout(Math.max(test.info().timeout, 60_000));
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`/?lang=${lang}&low=1#presentation=sections`);
    const { next, row, go, holding, rest } = classroom(page, check);
    await go(part, 'midpoints');
    for (const step of ['midpoints', 'midplane', 'side', 'radius']) {
      await press(next);
      await holding(step);
      await press(next);
      await rest(step);
    }
    const choices = page.getByRole('group', { name: group });
    for (const [label, equality] of [
      ['OU', 'OU = DA₁/2'],
      ['OP', 'OP = BA₁/2'],
    ]) {
      const option = choices.getByRole('button', { name: label, exact: true });
      await press(option);
      await expect(option).toHaveAttribute('aria-pressed', 'true');
      await expect(row('length')).toHaveText(equality);
      await expect(page.locator('.present__answer')).toHaveCSS('opacity', '1');
      await expectDiagramCaptionsToFit(page);
    }
  });
}
