import { expect, test } from './fixtures';
import { dragDiagramHandle, expectDiagramCaptionsToFit, press } from './presentationHelpers';

test('prism bounds support the first cubic result and the short route ends with an exact transfer', async ({ page }) => {
  const board = test.info().project.name === 'board';
  const wording = (ru: string, en: string) => (board ? en : ru);
  await page.goto(`/?lang=${board ? 'en' : 'ru'}&low=1#presentation=volume`);
  const root = page.locator('.present');
  const title = root.locator('.present__title');
  const next = root.locator('button.present__button--next');
  const answer = title.locator('.present__answer');
  const choice = (id: string) => root.locator(`button[data-choice="${id}"]`);
  const row = (id: string) => root.locator(`[data-row="${id}"]`);
  const reading = (id: string) => row(id).locator('.present__diagram-reading');
  const start = async (id: string, waiting = false) => {
    await press(next);
    await expect(title).toHaveAttribute('data-step', id);
    await expect(title).toHaveAttribute(waiting ? 'data-holding' : 'data-rest', 'true');
  };
  const check = async () => {
    await expect(next).toHaveText(wording('Проверить', 'Check'));
    await press(next);
  };
  const rest = () => expect(title).toHaveAttribute('data-rest', 'true');

  await expect(title).toHaveAttribute('data-entry', 'true');
  await start('opening-cut');
  await start('half-height', true);
  await check();
  await rest();
  await start('four-squares', true);
  await check();
  await rest();
  await start('split-volumes', true);
  await expect(reading('area')).toHaveText('1/4');
  await expect(row('upper')).toBeHidden();
  await expect(row('lower')).toBeHidden();
  await check();
  await rest();
  await expect(reading('upper')).toHaveText('1/8');
  await expect(reading('lower')).toHaveText('7/8');
  await dragDiagramHandle(page, root.locator('.present__diagram-handle'), 0, 72);
  await expect(reading('upper')).not.toHaveText('1/8');
  await start('bound-layer', true);
  await expect(choice('inner-stack')).toHaveAttribute('aria-pressed', 'true');
  await press(choice('outer-stack'));
  await expect(choice('outer-stack')).toHaveAttribute('aria-pressed', 'true');
  await check();
  await expect(answer).toHaveText(
    wording(
      'У обеих призм одна высота. Как по двум квадратам справа найти разность объёмов этих призм?',
      'Both prisms have the same height. How can the two squares on the right help us find the difference between their volumes?',
    ),
  );
  await expect(row('volumeGap')).toBeHidden();
  await expect(root.getByText(/^ΔS =/)).toHaveCount(0);
  await expectDiagramCaptionsToFit(page);
  await check();
  await rest();
  await expect(reading('volumeGap')).toHaveText('Sh/3');
  await expect(root.getByText('ΔS = 4S/9 − S/9 = 3S/9', { exact: true })).toBeVisible();
  await press(choice('focus-band-0'));
  await expect(answer).toContainText(wording('верхнее сечение — точка', 'upper section is a point'));
  await expect(root.getByText('ΔS = S/9 − 0 = S/9', { exact: true })).toBeVisible();
  await press(choice('layers-12'));
  await expect(root.getByText('ΔS = S/144 − 0 = S/144', { exact: true })).toBeVisible();
  await expect(answer).toContainText('Sh/12');
  await start('similar-volumes', true);
  await expect(row('volumeLaw')).toBeHidden();
  await expect(choice('three-quarter-height')).toBeHidden();
  await check();
  await rest();
  await expect(reading('volumeLaw')).toHaveText('k³ = 1/8');
  const ratio = choice('three-quarter-height');
  expect((await ratio.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await press(ratio);
  await expect(ratio).toHaveAttribute('aria-pressed', 'true');
  await expect(reading('area')).toHaveText('9/16');
  await expect(reading('volumeLaw')).toHaveText('k³ = 27/64');
  await expectDiagramCaptionsToFit(page);

  await press(root.getByRole('button', { name: wording('Почему работают стопки призм?', 'Why do the prism stacks work?') }));
  await expect(title).toHaveAttribute('data-holding', 'true');
  await expect(row('volumeGap')).toBeHidden();
  await press(choice('inner-stack'));
  await expect(choice('inner-stack')).toHaveAttribute('aria-pressed', 'true');
  await check();
  await expect(reading('volumeGap')).toHaveText('Sh/3');
  await expect(choice('inner-stack')).toHaveAttribute('aria-pressed', 'true');
  await press(choice('layers-12'));
  await expect(choice('layers-12')).toHaveAttribute('aria-pressed', 'true');
  await expect(reading('volumeGap')).toHaveText('Sh/12');
  const bottomBand = choice('focus-band-2');
  await expect(bottomBand).toBeVisible();
  expect((await bottomBand.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  const picture = () => root.locator('canvas').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  const middle = await picture();
  await press(bottomBand);
  await expect(bottomBand).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(picture).not.toBe(middle);
  await expect(reading('volumeGap')).toHaveText('Sh/12');
  await expectDiagramCaptionsToFit(page);
  await press(root.getByRole('button', { name: wording('Вернуться', 'Return'), exact: true }));
  await rest();
  await expect(ratio).toHaveAttribute('aria-pressed', 'true');
  await expect(reading('volumeLaw')).toHaveText('k³ = 27/64');

  await start('half-proof', true);
  await check();
  await rest();
  await expect(reading('upper')).toHaveText('1/2');
  await start('quarter-cut', true);
  await expect(row('baseHeight')).toBeHidden();
  await expect(row('upper')).toBeHidden();
  await check();
  await rest();
  await expect(reading('baseHeight')).toHaveText('1 − ∛(1/4)');
  await expect(reading('upper')).toHaveText('1/4');
  await expect(reading('lower')).toHaveText('3/4');
  await expect(next).toBeHidden();
  await expect(root.locator('.present__exit')).toBeVisible();
  await expectDiagramCaptionsToFit(page);

  await press(root.getByRole('button', { name: wording('Пирамида и призма', 'A pyramid inside a prism'), exact: true }));
  await expect(title).toHaveAttribute('data-step', 'whole-prism');
  await expect(title).toHaveAttribute('data-entry', 'true');
  await expect(answer).toBeEmpty();
  await expect(row('onePart')).toBeHidden();
  await expect(row('upper')).toBeHidden();
  await start('whole-prism', true);
  await expect(row('whole')).toBeHidden();
  await check();
  await rest();
  await expect(reading('whole')).toHaveText('Sh');
});
