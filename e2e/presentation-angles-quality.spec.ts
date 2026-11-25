import { expect, test } from './fixtures';
import { dragDiagramHandle, expectDiagramCaptionsToFit, press } from './presentationHelpers';

const SETTLED = { timeout: 30_000 };

test('angle profiles preserve a dragged height and the rectangular transfer waits for Check', async ({ page }) => {
  await page.goto('/?lang=en&low=0#presentation=angles');
  const state = page.locator('.present__title');
  const next = page.locator('button.present__button--next');
  const look = (step: string, when: 'holding' | 'rest') =>
    expect(state)
      .toHaveAttribute(`data-${when}`, 'true', SETTLED)
      .then(() => expect(state).toHaveAttribute('data-step', step));
  const reading = (id: string) => page.locator(`[data-row="${id}"] .present__diagram-reading`);
  const choice = (id: string) => page.locator(`button[data-choice="${id}"]`);
  const handle = page.locator('.present__diagram-handle');
  const labels = page.locator('.present__diagram-annotations');

  await press(page.getByRole('button', { name: 'Pyramid faces', exact: true }));
  await expect(state).toHaveAttribute('data-step', 'pyramid-edge');
  await expect(reading('edgeBase')).toBeHidden();
  await press(next);
  await look('pyramid-edge', 'holding');
  await press(next);
  await look('pyramid-edge', 'rest');
  await press(next);
  await look('pyramid-face', 'holding');
  await expect(labels.getByText('M', { exact: true })).toBeVisible();
  await expect(reading('faceBase')).toBeHidden();
  await expect(handle).toHaveCount(0);
  await press(choice('face-rays-section'));
  await expect(choice('face-rays-section')).toHaveAttribute('aria-pressed', 'true');
  await press(choice('face-rays-hinge'));
  await expect(choice('face-rays-section')).toHaveAttribute('aria-pressed', 'false');
  await expect(choice('face-rays-hinge')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('ray MB lies along AB', { exact: false })).toBeHidden();
  await expect(next).toHaveText('Check');
  await press(next);
  await look('pyramid-face', 'rest');
  await expect(choice('face-rays-hinge')).toHaveCount(0);
  await expect(page.getByText('ray MB lies along AB', { exact: false })).toBeVisible();
  await expect(reading('faceBase')).toHaveText('45°');
  await dragDiagramHandle(page, handle, 0, -95);
  await expect(reading('faceBase')).not.toHaveText('45°');
  const changedAngle = await reading('faceBase').innerText();
  await expect(choice('profile-face')).toBeVisible();
  const bounds = (await choice('profile-face').boundingBox())!;
  expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(40);
  await press(choice('profile-face'));
  await expect(choice('profile-face')).toHaveAttribute('aria-pressed', 'true');
  await expect(reading('edgeBase')).toBeHidden();
  await expect(reading('faceBase')).toHaveText(changedAngle);
  await press(choice('profile-both'));
  await expect(reading('faceBase')).toHaveText(changedAngle);
  await expect(reading('edgeBase')).toBeVisible();
  await expectDiagramCaptionsToFit(page);

  await press(next);
  await look('rectangular-pyramid', 'holding');
  await press(choice('predict-bc'));
  await expect(choice('predict-bc')).toHaveAttribute('aria-pressed', 'true');
  await expect(reading('faceBase')).toBeHidden();
  await expect(reading('adjacentBase')).toBeHidden();
  await expect(handle).toHaveCount(0);
  await expect(next).toHaveText('Check');
  await press(next);
  await look('rectangular-pyramid', 'rest');
  await expect(labels.getByText('∠SMO > ∠SNO', { exact: true })).toBeVisible();
  await press(choice('base-square'));
  await expect(page.locator('.present__title .present__answer')).toContainText('equal inclinations');
  await expect(labels.getByText('∠SMO = ∠SNO', { exact: true })).toBeVisible();
  await expect(reading('faceBase')).toHaveText(await reading('adjacentBase').innerText());
  await press(choice('base-narrow'));
  await expect(labels.getByText('∠SMO < ∠SNO', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open the example in the workspace' })).toBeVisible();
});
