import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { nativeProgressState } from '../src/app/solutionProgress.native.testSupport';
import { chooseWalkthroughAction, openDocumentState, openWorkPanel, readDraft, waitForScene, waitForStoredWork } from './helpers';

const card = (page: Page) => page.getByTestId('exploration');
/** The steps written down so far, in order. */
const steps = (page: Page) => card(page).locator('.exploration__steps > li');
const walkthrough = (page: Page) => page.getByTestId('walkthrough');
interface NativeCommandObservation {
  worker: number;
  type: string;
  sequence: number;
  selected: boolean;
  active: boolean;
}
declare global {
  interface Window {
    nativeExplorerCommands: NativeCommandObservation[];
  }
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const NativeWorker = Worker;
    let serial = 0;
    const observations: NativeCommandObservation[] = [];
    Object.assign(window, { nativeExplorerCommands: observations });
    // Observe the real asset and untouched messages; all source and proof authority stays in its worker.
    window.Worker = class extends NativeWorker {
      readonly ordinal = ++serial;
      postMessage(
        message: { type?: string; sequence?: number; restore?: { selected?: unknown; active?: unknown } },
        options?: Transferable[] | StructuredSerializeOptions,
      ) {
        if (message?.type === 'native-create' || message?.type === 'native-action')
          observations.push({
            worker: this.ordinal,
            type: message.type,
            sequence: message.sequence!,
            selected: Boolean(message.restore?.selected),
            active: Boolean(message.restore?.active),
          });
        Reflect.apply(NativeWorker.prototype.postMessage, this, options === undefined ? [message] : [message, options]);
      }
    };
  });
});
async function originalWorkerCommands(page: Page): Promise<NativeCommandObservation[]> {
  const commands = await page.evaluate(() => window.nativeExplorerCommands);
  expect(commands.filter((command) => command.type === 'native-create')).toHaveLength(1);
  expect(new Set(commands.map((command) => command.worker)).size).toBe(1);
  expect(commands.map((command) => command.sequence)).toEqual([...commands.map((command) => command.sequence)].sort((a, b) => a - b));
  return commands;
}
async function press(button: Locator): Promise<void> {
  await expect(button).toBeEnabled({ timeout: 35_000 });
  await button.click();
}
async function prepare(page: Page): Promise<void> {
  await page.goto('/?lang=en');
  await waitForScene(page);
  await openDocumentState(page, nativeProgressState(), 'en');
}
async function openExplorer(page: Page): Promise<void> {
  await openWorkPanel(page, 'problem');
  await press(page.getByRole('button', { name: 'Explore the solution', exact: true }));
  // The section-area family offers the rectangle formula, the triangle areas and a polygon partition.
  await expect.poll(() => card(page).locator('.exploration__way').count(), { timeout: 35_000 }).toBeGreaterThanOrEqual(2);
}
/** Opens the first way when none is open, then presses its button. */
async function advance(page: Page): Promise<void> {
  const panel = card(page).locator('.exploration__move');
  if ((await panel.locator('.btn--primary').count()) === 0) await press(panel.locator('.exploration__way-head').first());
  await press(panel.locator('.btn--primary').first());
  await expect(panel).toHaveAttribute('aria-busy', 'false', { timeout: 35_000 });
}
async function performFirst(page: Page, method: 'rectangle' | 'fan'): Promise<void> {
  await press(
    card(page)
      .locator('.exploration__way-head')
      .filter({
        hasText: method === 'rectangle' ? 'section area using the rectangle area formula' : 'section area using triangle areas',
      }),
  );
  await press(card(page).locator('.exploration__move .btn--primary'));
  await expect(card(page).locator('.exploration__move')).toHaveAttribute('aria-busy', 'false', { timeout: 35_000 });
  await expect(steps(page)).toHaveCount(0);
  for (let turn = 0; turn < 32 && (await steps(page).count()) === 0; turn++) await advance(page);
  await expect(steps(page)).toHaveCount(1);
  await expect(card(page).locator('.exploration__step.is-latest .katex-mathml annotation')).not.toHaveCount(0);
}
async function complete(page: Page): Promise<void> {
  await press(card(page).getByRole('button', { name: 'Finish the solution', exact: true }));
  await press(page.getByRole('dialog').getByRole('button', { name: 'Complete this path', exact: true }));
  await expect(card(page).locator('.exploration__end')).toBeVisible({ timeout: 35_000 });
  await press(card(page).getByRole('button', { name: "Use as the lesson's solution", exact: true }));
}
async function startOver(page: Page): Promise<void> {
  await press(card(page).getByRole('button', { name: 'Start over', exact: true }));
  await press(page.getByRole('dialog').getByRole('button', { name: 'Start over', exact: true }));
}
async function reveal(page: Page): Promise<void> {
  await expect(walkthrough(page)).toBeVisible();
  await press(walkthrough(page).getByRole('button', { name: 'Show first step', exact: true }));
  await press(walkthrough(page).getByRole('button', { name: 'Show answer', exact: true }));
}

test.use({ viewport: { width: 1920, height: 1080 } });

test('reopens a freshly checked native selection and an independent active path, then continues the same teacher flow', async ({
  page,
}) => {
  test.setTimeout(Math.max(test.info().timeout, 180_000));
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await prepare(page);
  await openExplorer(page);
  await performFirst(page, 'rectangle');
  await complete(page);
  await reveal(page);
  await expect(walkthrough(page).getByTestId('walkthrough-answer').locator('.katex-mathml annotation')).toHaveText(/^S\s*=\s*25$/);
  await chooseWalkthroughAction(page, 'Return to exploration', { exact: true });
  await startOver(page);
  await expect(steps(page)).toHaveCount(0);
  await performFirst(page, 'fan');
  const prefix = await card(page).locator('.exploration__steps').textContent();
  const prefixSteps = await steps(page).count();
  await press(card(page).getByRole('button', { name: 'Back to the problem', exact: true }));
  await openWorkPanel(page, 'problem');
  await press(page.getByRole('button', { name: 'Solution walkthrough', exact: true }));
  await expect(walkthrough(page).getByRole('button', { name: 'Hide answer', exact: true })).toBeVisible();
  await waitForStoredWork(page);
  const saved = JSON.parse(await readDraft(page)).find((row: { key: string }) => row.key === 'current').value.payload;
  expect(saved.solutionProgress.walkthrough.selection.kind).toBe('exploration');
  expect(saved.solutionProgress.exploration.profile).toBe('native-section-area-exploration-v1');
  expect(saved.solutionProgress.walkthrough.selection.exploration.history[0].action).toMatchObject({
    kind: 'section-area-method',
    method: 'rectangle',
  });
  expect(saved.solutionProgress.exploration.history[0].action).toMatchObject({ kind: 'section-area-method', method: 'fan' });
  await originalWorkerCommands(page);
  await page.reload();
  await waitForScene(page, false, ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1']);
  await expect(walkthrough(page).getByRole('button', { name: 'Hide answer', exact: true })).toBeVisible({ timeout: 35_000 });
  await expect(walkthrough(page).locator('.step.is-current')).toHaveCount(1);
  await expect(walkthrough(page).getByTestId('walkthrough-answer').locator('.katex-mathml annotation')).toHaveText(/^S\s*=\s*25$/);
  await chooseWalkthroughAction(page, 'Return to exploration', { exact: true });
  await expect(steps(page)).toHaveCount(prefixSteps, { timeout: 35_000 });
  await expect(card(page).locator('.exploration__steps')).toHaveText(prefix!);
  await page.screenshot({ path: test.info().outputPath('native-restored-independent-prefix.png') });
  await complete(page);
  await expect(walkthrough(page).getByRole('button', { name: 'Show answer', exact: true })).toBeVisible();
  await press(walkthrough(page).getByRole('button', { name: 'Show answer', exact: true }));
  await expect(walkthrough(page).getByTestId('walkthrough-answer').locator('.katex-mathml annotation')).toHaveText(/^S\s*=\s*25$/);
  await expect(walkthrough(page).locator('.katex-error')).toHaveCount(0);
  const restoredCommands = await originalWorkerCommands(page);
  expect(restoredCommands[0]).toMatchObject({ type: 'native-create', selected: true, active: true });
  expect(errors).toEqual([]);
});

test('cold recovery checks an ordinary selected walkthrough and native prefix before keeping the saved exploration surface open', async ({
  page,
}) => {
  test.setTimeout(Math.max(test.info().timeout, 150_000));
  await prepare(page);
  await openWorkPanel(page, 'problem');
  await press(page.getByRole('button', { name: 'Solution walkthrough', exact: true }));
  await reveal(page);
  await chooseWalkthroughAction(page, 'Back to the problem', { exact: true });
  await openExplorer(page);
  await performFirst(page, 'rectangle');
  const prefix = await card(page).locator('.exploration__steps').textContent();
  const prefixSteps = await steps(page).count();
  await waitForStoredWork(page);
  const saved = JSON.parse(await readDraft(page)).find((row: { key: string }) => row.key === 'current').value.payload;
  expect(saved.solutionProgress.walkthrough.selection.kind).toBe('ordinary');
  expect(saved.solutionProgress.surface).toBe('exploration');
  await page.reload();
  await waitForScene(page, false, ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1']);
  await expect(card(page)).toBeVisible({ timeout: 35_000 });
  await expect(steps(page)).toHaveCount(prefixSteps, { timeout: 35_000 });
  await expect(card(page).locator('.exploration__steps')).toHaveText(prefix!);
  await expect(card(page).locator('.exploration__pending')).toHaveCount(0);
  await press(card(page).getByRole('button', { name: 'Back to the problem', exact: true }));
  await openWorkPanel(page, 'problem');
  await press(page.getByRole('button', { name: 'Solution walkthrough', exact: true }));
  await expect(walkthrough(page).getByRole('button', { name: 'Hide answer', exact: true })).toBeVisible();
  await expect(walkthrough(page).locator('.step.is-current')).toHaveCount(1);
  await page.screenshot({ path: test.info().outputPath('native-prefix-ordinary-walkthrough-recovery.png') });
  const commands = await originalWorkerCommands(page);
  expect(commands[0]).toMatchObject({ type: 'native-create', selected: false, active: true });
});
