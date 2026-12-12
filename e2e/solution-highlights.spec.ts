import type { Locator } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  chooseWalkthroughAction,
  dragScene,
  expectSameAnchors,
  openTaskbookTask,
  openWalkthrough,
  pointLabelAnchors,
  steadyReading,
  touchDrag,
  waitForScene,
} from './helpers';

test('a reference previews exactly one object and can stay selected while the teacher turns the cube', async ({ page }, testInfo) => {
  const tap = testInfo.project.name === 'board';
  const press = (target: Locator) => (tap ? target.tap() : target.click());
  await page.goto('/');
  await waitForScene(page);
  await openTaskbookTask(page, 'Куб: расстояние от A до плоскости BDC₁', { exact: true });
  const card = await openWalkthrough(page, { tap });
  const next = card.getByRole('button', { name: /^(Показать первый шаг|Следующий шаг)/ });
  const clear = card.getByRole('button', { name: 'Снять подсветку', exact: true });
  const highlighted = card.locator('[data-highlighted]');
  const height = page.locator('.scene-label--cue').filter({ hasText: /CC₁\s*=\s*4/ });
  await press(next);
  const tetra = card.locator('.step__title [data-solution-ref]').filter({ hasText: 'C₁ABD' });
  const lines = card.locator('.walkthrough__lines .formula');
  const volume = lines.nth(1).locator('[data-solution-ref]').first();
  const area = lines.first().locator('[data-solution-ref]').first();
  await expect(tetra).toBeVisible();
  await expect(volume).toBeVisible();
  await expect(height).toBeVisible();
  const anchors = () => pointLabelAnchors(page);
  const before = await steadyReading(page, anchors);
  expect(before.length).toBeGreaterThan(0);
  await expect(clear).toHaveCount(0);
  await expect(card.getByRole('button', { name: 'Подсветить', exact: true })).toHaveCount(0);
  if (!tap) {
    await tetra.hover();
    await expect(height).toBeHidden();
    await expect(volume).toHaveAttribute('data-highlighted', '');
    await expect(clear).toHaveCount(0);
    await card.locator('.walkthrough__heading').hover();
    await expect(highlighted).toHaveCount(0);
    await expect(height).toBeVisible();
  }
  await press(volume);
  await expect(clear).toBeVisible();
  await expect(tetra).toHaveAttribute('data-highlighted', '');
  await expect(height).toBeHidden();
  expectSameAnchors(await anchors(), before, 'pinning the volume keeps the camera');
  if (tap) {
    const box = (await page.locator('.viewport canvas').first().boundingBox())!;
    await touchDrag(page, { x: box.x + box.width * 0.2, y: box.y + box.height * 0.35 }, 80, 40);
  } else {
    await area.hover();
    await expect(tetra).not.toHaveAttribute('data-highlighted', '');
    await expect(area).toHaveAttribute('data-highlighted', '');
    await dragScene(page, [0.2, 0.35], [0.35, 0.45]);
  }
  const turned = await steadyReading(page, anchors, 'the camera settled after rotating the cube');
  expect(turned.some((p, i) => Math.hypot(p.x - before[i].x, p.y - before[i].y) > 10)).toBe(true);
  await expect(tetra).toHaveAttribute('data-highlighted', '');
  await press(clear);
  await expect(clear).toHaveCount(0);
  await expect(height).toBeVisible();
  await expect(highlighted).toHaveCount(0);
  expectSameAnchors(await anchors(), turned, 'clearing the highlight keeps the hand-turned camera');

  await press(tetra);
  await expect(clear).toBeVisible();
  await press(next);
  await expect(clear).toHaveCount(0);
  const plane = card.locator('.step.is-active .step__title [data-solution-ref]').last();
  await expect(plane).toHaveText('BDC₁');
  await press(plane);
  await expect(plane).toHaveAttribute('data-highlighted', '');
  await expect(lines.nth(1).locator('[data-solution-ref]').first()).not.toHaveAttribute('data-highlighted', '');
  await chooseWalkthroughAction(page, 'Свернуть', { tap, exact: true });
  await press(page.getByRole('button', { name: 'Развернуть разбор', exact: true }));
  await expect(card).toBeVisible();
  await expect(clear).toHaveCount(0);
  await expect(highlighted).toHaveCount(0);

  if (!tap) {
    const scroll = card.locator('.walkthrough__scroll');
    await scroll.focus();
    await page.keyboard.press('ArrowRight');
    await expect(highlighted.first()).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(clear).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(clear).toHaveCount(0);
    await expect(highlighted).toHaveCount(0);
    await expect(card).toBeVisible();
  }
});

test('showing all steps lets the teacher inspect either vector in the open heading and its length separately', async ({
  page,
}, testInfo) => {
  const tap = testInfo.project.name === 'board';
  const press = (target: Locator) => (tap ? target.tap() : target.click());
  await page.goto('/');
  await waitForScene(page);
  await openTaskbookTask(page, 'Тетраэдр: отрезок между двумя медианами параллельно CM', { exact: true });
  const card = await openWalkthrough(page, { tap });
  await press(card.getByRole('button', { name: 'Показать все шаги', exact: true }));
  const heading = card.locator('.step.is-current .step__title [data-solution-ref]');
  await expect(heading).toHaveText(['PQ', 'CM']);
  const formulas = card.locator('.walkthrough__lines .formula');
  const clear = card.getByRole('button', { name: 'Снять подсветку', exact: true });
  const description = card.locator('.sr-only[aria-live="polite"]');
  for (const name of ['PQ', 'CM']) {
    const vector = formulas.first().locator('[data-solution-ref]').filter({ hasText: name });
    const length = formulas.nth(1).locator('[data-solution-ref]').filter({ hasText: name });
    await press(heading.filter({ hasText: name }));
    await expect(clear).toBeVisible();
    await expect(description).toHaveText(`Вектор ${name}`);
    await expect(vector).toHaveAttribute('data-highlighted', '');
    await expect(length).not.toHaveAttribute('data-highlighted', '');
    if (!tap) {
      await length.hover();
      await expect(description).toHaveText(`Отрезок ${name}`);
    }
    await press(length);
    await expect(description).toHaveText(`Отрезок ${name}`);
    await expect(length).toHaveAttribute('data-highlighted', '');
    await expect(vector).not.toHaveAttribute('data-highlighted', '');
    await press(clear);
    await expect(card.locator('[data-highlighted]')).toHaveCount(0);
  }
});
