import { expect, test } from './fixtures';
import { openDocumentState, openWorkPanel, waitForScene } from './helpers';
import { createInitialState, reducer } from '../src/app/store';
import { LIBRARY } from '../src/tasks/library';
import { decimalCommaTex } from '../src/ui/atoms';
import type { ClassVariantsCommand, ClassVariantsResponse } from '../src/app/classVariantsProtocol';

interface ProbeJob {
  count: number;
  terminated: boolean;
  nativeFinished: boolean;
  deliveredFinished: boolean;
  frames: number;
  checkpointAnswers: (string | null)[];
}
type ProbeWindow = Window & { variantWorkerProbe: { jobs: ProbeJob[]; replayTerminated(): void } };

/** Delivery controls retain actual native results; they never replace the mathematics. */
test('native variant work keeps controls responsive, stops with checked cards and isolates close/reopen', async ({ page }, info) => {
  test.setTimeout(Math.max(info.timeout, 120_000));
  await page.addInitScript(() => {
    const NativeWorker = window.Worker;
    const jobs: ProbeJob[] = [];
    const queued: { job: ProbeJob; deliver(): void }[] = [];
    (window as unknown as ProbeWindow).variantWorkerProbe = {
      jobs,
      replayTerminated() {
        for (const message of queued) if (message.job.terminated) message.deliver();
      },
    };
    const frame = () => {
      for (const job of jobs) if (job.count === 30 && !job.deliveredFinished && !job.terminated) job.frames++;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    window.Worker = class extends NativeWorker {
      private listener: Worker['onmessage'] = null;
      private job: ProbeJob | null = null;
      private gated = false;
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        if (!/classVariantsWorker/.test(String(url))) return;
        this.job = { count: 0, terminated: false, nativeFinished: false, deliveredFinished: false, frames: 0, checkpointAnswers: [] };
        jobs.push(this.job);
        this.addEventListener('message', (event: MessageEvent<ClassVariantsResponse>) => {
          const listener = this.listener,
            job = this.job!;
          if (!listener) return;
          const response = event.data;
          if (response.type === 'result') job.nativeFinished = true;
          const deliver = () => {
            if (response.type === 'result') job.deliveredFinished = true;
            listener.call(this, event);
          };
          queued.push({ job, deliver });
          if (this.gated) return;
          if (job.count === 30 && response.type === 'progress' && response.progress.accepted >= 2) {
            if (!response.variants || response.variants.length !== response.presented.length)
              throw Error('Missing checked presentation checkpoint');
            job.checkpointAnswers = response.presented.map(({ answer }) => answer?.answerTex ?? null);
            this.gated = true;
          }
          deliver();
        });
      }
      override postMessage(command: unknown) {
        if (this.job) {
          const request = command as ClassVariantsCommand;
          this.job.count = request.operation.kind === 'generate' ? request.operation.count : -1;
        }
        super.postMessage(command);
      }
      override terminate() {
        if (this.job) this.job.terminated = true;
        super.terminate();
      }
      override get onmessage(): Worker['onmessage'] {
        return this.job ? this.listener : super.onmessage;
      }
      override set onmessage(value: Worker['onmessage']) {
        if (this.job) this.listener = value;
        else super.onmessage = value;
      }
    };
  });
  await page.goto('/');
  await waitForScene(page);
  const task = LIBRARY.find((entry) => entry.id === 'school-box-vertex-base-line')!;
  const state = reducer(reducer(createInitialState(), { type: 'load-library-task', task }), {
    type: 'set-solution-method',
    method: 'synthetic',
  });
  await openDocumentState(page, state);
  const open = async () => {
    await openWorkPanel(page, 'problem');
    await page.getByRole('button', { name: 'Варианты задачи', exact: true }).click();
  };
  const dialog = page.getByRole('dialog', { name: 'Варианты задачи', exact: true });
  const close = () => dialog.locator('.class-variants__footer').getByRole('button', { name: 'Закрыть', exact: true }).click();
  const cards = dialog.locator('.class-variant');
  const answers = async () => {
    // Card rows keep their positions while answer buttons change from Show to Hide.
    // Scope every reveal to that stable row's following detail row rather than a
    // shrinking dialog-wide list of buttons with the Show label.
    for (let index = 0; index < (await cards.count()); index++) {
      const row = cards.nth(index);
      const details = row.getByRole('button', { name: /Условие и чертёж/ });
      if ((await details.getAttribute('aria-expanded')) === 'false') await details.click();
      const detail = row.locator('xpath=following-sibling::tr[1]');
      const reveal = detail.getByRole('button', { name: 'Показать ответ и замечания', exact: true });
      if (await reveal.count()) await reveal.click();
      await expect(detail.getByRole('button', { name: 'Скрыть ответ и замечания', exact: true })).toHaveAttribute('aria-expanded', 'true');
    }
    return dialog.locator('.class-variant__answer annotation[encoding="application/x-tex"]').allTextContents();
  };
  await open();
  await dialog.getByLabel('Вариантов', { exact: true }).fill('30');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as ProbeWindow).variantWorkerProbe.jobs.some((job) => job.count === 30)))
    .toBe(true);
  await expect(dialog.getByLabel('Вариантов', { exact: true })).toHaveValue('30');
  await expect(dialog.locator('.class-variants__footer').getByRole('button', { name: 'Закрыть', exact: true })).toBeEnabled();
  await expect(dialog.getByRole('button', { name: 'Остановить и взять найденные', exact: true })).toBeVisible({ timeout: 60_000 });
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as ProbeWindow).variantWorkerProbe.jobs.filter((job) => job.count === 30).at(-1)!.frames),
    )
    .toBeGreaterThanOrEqual(2);
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as unknown as ProbeWindow).variantWorkerProbe.jobs.filter((job) => job.count === 30).at(-1)!.checkpointAnswers.length,
      ),
    )
    .toBeGreaterThanOrEqual(2);
  const before = await page.evaluate(() =>
    (window as unknown as ProbeWindow).variantWorkerProbe.jobs.filter((job) => job.count === 30).at(-1)!,
  );
  expect(before.frames).toBeGreaterThanOrEqual(2);
  expect(before.deliveredFinished).toBe(false);
  const checkpointDisplay = before.checkpointAnswers.map((tex) =>
    tex === null ? null : decimalCommaTex(tex.split(/\s*\\approx\s*/)[0].replace(/\\dfrac/g, '\\tfrac'), 'ru'),
  );
  await info.attach('variant-worker-checkpoint', { body: JSON.stringify(before), contentType: 'application/json' });
  await dialog.getByRole('button', { name: 'Остановить и взять найденные', exact: true }).click();
  await expect(cards).toHaveCount(before.checkpointAnswers.length);
  expect(await answers()).toEqual(checkpointDisplay);
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as ProbeWindow).variantWorkerProbe.jobs.filter((job) => job.count === 30).at(-1)!.terminated),
    )
    .toBe(true);
  await page.evaluate(() => (window as unknown as ProbeWindow).variantWorkerProbe.replayTerminated());
  expect(await answers()).toEqual(checkpointDisplay);
  await close();
  await expect(page.locator('.print-root')).toHaveCount(0);

  await open();
  await expect(cards).toHaveCount(4, { timeout: 60_000 });
  const first = await answers();
  expect(first).toHaveLength(4);
  await dialog.getByLabel('Вариантов', { exact: true }).fill('30');
  await expect
    .poll(() => page.evaluate(() => (window as unknown as ProbeWindow).variantWorkerProbe.jobs.filter((job) => job.count === 30).length))
    .toBe(2);
  await close();
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as ProbeWindow).variantWorkerProbe.jobs.filter((job) => job.count === 30).at(-1)!.terminated),
    )
    .toBe(true);
  await open();
  await expect(cards).toHaveCount(4, { timeout: 60_000 });
  await page.evaluate(() => (window as unknown as ProbeWindow).variantWorkerProbe.replayTerminated());
  expect(await answers()).toEqual(first);
  await expect(dialog.getByRole('progressbar')).toHaveCount(0);
  await close();
  await expect(page.locator('.print-root')).toHaveCount(0);
});
