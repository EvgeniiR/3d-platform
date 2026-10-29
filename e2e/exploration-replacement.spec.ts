import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { createInitialState, reducer } from '../src/app/store';
import { LIBRARY } from '../src/tasks/library';
import { nextFrames, openDocumentState, readDraft, waitForScene, waitForStoredWork } from './helpers';

const card = (page: Page) => page.getByTestId('exploration');
const proof = (page: Page) => card(page).locator('.exploration__notebook > .exploration__steps');

async function press(button: Locator, touch: boolean): Promise<void> {
  await expect(button).toBeEnabled({ timeout: 60_000 });
  if (touch) await button.tap();
  else await button.click();
}

async function writeStep(page: Page, touch: boolean): Promise<void> {
  const move = card(page).locator('.exploration__move');
  // A worker revision may replace a disabled old primary with collapsed ways.
  // Choose only after the current goal has an actionable control.
  const available = move.locator('.btn--primary:enabled, .exploration__way-head:enabled').first();
  await expect(available).toBeVisible({ timeout: 60_000 });
  if ((await move.locator('.btn--primary:enabled').count()) === 0)
    await press(move.locator('.exploration__way-head:enabled').first(), touch);
  await press(move.locator('.btn--primary').first(), touch);
  await nextFrames(page);
  await expect(available.or(card(page).locator('.exploration__end')).first()).toBeVisible({ timeout: 60_000 });
}

test.use({
  viewport: { width: 1920, height: 1080 },
  deviceScaleFactor: async ({}, use, info) => use(info.project.name === 'board' ? 2 : 1),
});

test('replaces an interior diagonal proof, retains its angle consumer and reopens the replacement after durable reload', async ({
  page,
}, info) => {
  test.setTimeout(Math.max(test.info().timeout, 240_000));
  const touch = info.project.name === 'board';
  await page.goto('/?lang=en');
  await waitForScene(page);
  const task = LIBRARY.find((task) => task.id === 'school-box-diagonal-base')!;
  const state = reducer(reducer(createInitialState(), { type: 'load-library-task', task }), {
    type: 'set-solution-method',
    method: 'synthetic',
  });
  await openDocumentState(page, state, 'en');
  await press(page.getByRole('button', { name: 'Explore the solution', exact: true }), touch);
  // Retain a real searched rival before completing the first argument.
  await press(card(page).getByRole('button', { name: 'Search further', exact: true }), touch);
  await expect(card(page).locator('.exploration__search')).toHaveText(/(?:Extended research… found [1-9]\d*|Search finished:)/, {
    timeout: 90_000,
  });
  const stop = card(page).getByRole('button', { name: 'Stop', exact: true });
  if (await stop.isVisible()) await press(stop, touch);
  for (let turn = 0; turn < 80 && !(await card(page).locator('.exploration__end').isVisible()); turn++) await writeStep(page, touch);
  await expect(card(page).locator('.exploration__end')).toBeVisible({ timeout: 60_000 });
  await expect(proof(page).locator(':scope > li').first()).toBeVisible();
  const rootHistory = await proof(page).locator(':scope > li').last().getAttribute('data-history');
  await press(card(page).getByRole('button', { name: 'Map', exact: true }), touch);
  const diagonal = card(page)
    .locator('.exploration__node-title')
    .filter({ hasText: /^length of (?:BC₁|C₁B)$/ });
  const target = diagonal
    .locator('..')
    .locator('..')
    .locator(':scope > .exploration__node-actions')
    .getByRole('button', { name: 'Replace this proof', exact: true })
    .first();
  await expect(target).toBeVisible({ timeout: 60_000 });
  expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await press(target, touch);
  const choose = card(page).locator('.exploration__way-body').getByRole('button', { name: 'Replace this proof', exact: true });
  const way = card(page).locator('.exploration__way-head:enabled').first();
  // A discovered rival at the root need not replace this particular diagonal argument.
  if (!(await choose.count()) && !(await way.count()))
    await press(card(page).getByRole('button', { name: 'Search further', exact: true }), touch);
  await expect(choose.or(way).first()).toBeVisible({ timeout: 60_000 });
  if (!(await choose.count())) await press(way, touch);
  await expect(card(page).locator('.exploration__move')).toContainText('Completed later steps will be checked again');
  expect((await choose.first().boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await press(choose.first(), touch);
  await expect(card(page).getByText('Proof replaced', { exact: true })).toBeVisible({ timeout: 60_000 });
  await expect(card(page).getByText(/^Previous proofs · 1$/, { exact: true })).toBeVisible();
  await expect(card(page).locator('.katex-error')).toHaveCount(0);
  await expect(proof(page).locator(`:scope > li[data-history="${rootHistory}"]`)).toBeVisible();
  const current = await proof(page).locator(':scope > li .exploration__step-title').allTextContents();
  const previous = await card(page)
    .getByText(/^Previous proofs · 1$/, { exact: true })
    .textContent();
  await waitForStoredWork(page);
  await expect.poll(() => readDraft(page), { timeout: 30_000 }).toContain('"kind":"replace"');
  await expect(card(page).getByRole('button', { name: "Use as the lesson's solution", exact: true })).toBeEnabled({ timeout: 90_000 });
  await page.screenshot({ path: test.info().outputPath('checked-proof-replacement.png') });
  await page.reload();
  await waitForScene(page);
  await expect(card(page)).toBeVisible({ timeout: 90_000 });
  await expect(card(page).getByText('Proof replaced', { exact: true })).toBeVisible({ timeout: 90_000 });
  await expect(proof(page).locator(':scope > li .exploration__step-title')).toHaveText(current);
  await expect(card(page).getByText(previous!, { exact: true })).toBeVisible();
  await expect(card(page).locator('.katex-error')).toHaveCount(0);
  await expect(card(page).getByRole('button', { name: "Use as the lesson's solution", exact: true })).toBeEnabled({ timeout: 90_000 });
  await nextFrames(page);
  await page.screenshot({ path: test.info().outputPath('checked-proof-replacement-restored.png') });
  const display = await page.evaluate(() => ({
    viewport: { width: innerWidth, height: innerHeight },
    scale: devicePixelRatio,
    coarse: matchMedia('(pointer: coarse)').matches,
    hover: matchMedia('(hover: hover)').matches,
    zoom: visualViewport?.scale,
  }));
  await info.attach('display-profile', { body: JSON.stringify(display), contentType: 'application/json' });
});
