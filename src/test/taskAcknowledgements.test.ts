import { setImmediate } from 'node:timers';
import { afterEach, expect, it, vi } from 'vitest';
import { VitestTestRunner } from 'vitest/runners';
import { setFn, type VitestRunner } from 'vitest/suite';
import AcknowledgedTestRunner from './acknowledgedRunner';
import { drainAcknowledgements, installAcknowledgements, TaskAcknowledgements } from './taskAcknowledgements';
import { yieldSweep } from './sweep';

function deferred() {
  let resolve!: () => void, reject!: (error: unknown) => void;
  const promise = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const releases: (() => void)[] = [];
afterEach(() => {
  for (const release of releases.splice(0).reverse()) release();
  vi.restoreAllMocks();
});
function runner(dispatch: NonNullable<VitestRunner['onTaskUpdate']>) {
  // Keep the real public runner methods; cleanup must not clear the enclosing test's snapshots.
  vi.spyOn(VitestTestRunner.prototype, 'onAfterRunFiles').mockImplementation(() => undefined);
  const value = new AcknowledgedTestRunner({} as ConstructorParameters<typeof AcknowledgedTestRunner>[0]);
  value.onTaskUpdate = dispatch;
  value.onBeforeCollect();
  releases.push(() => value.onAfterRunFiles());
  return value;
}
function task(body: () => Promise<void>) {
  const value = {} as Parameters<NonNullable<VitestRunner['runTask']>>[0];
  setFn(value, body);
  return value;
}
it('waits for the actual dispatched promise before executing the collected callback exactly once', async () => {
  const acknowledgement = deferred(),
    body = vi.fn(async () => undefined),
    dispatch = vi.fn(() => acknowledgement.promise);
  const value = runner(dispatch);
  expect(value.onTaskUpdate!([], [])).toBe(acknowledgement.promise);
  const execution = value.runTask(task(body));
  await Promise.resolve();
  expect(body).not.toHaveBeenCalled();
  acknowledgement.resolve();
  await execution;
  expect(dispatch).toHaveBeenCalledTimes(1);
  expect(body).toHaveBeenCalledTimes(1);
});
it('propagates the original reporting rejection and does not execute a test after it', async () => {
  const acknowledgement = deferred(),
    error = Error('reporting refused'),
    body = vi.fn(async () => undefined);
  const value = runner(() => acknowledgement.promise);
  const original = value.onTaskUpdate!([], []);
  const execution = value.runTask(task(body));
  acknowledgement.reject(error);
  await expect(original).rejects.toBe(error);
  await expect(execution).rejects.toBe(error);
  expect(body).not.toHaveBeenCalled();
  await expect(drainAcknowledgements()).rejects.toBe(error);
});
it('drains another acknowledgement dispatched while an earlier one settles', async () => {
  const tracker = new TaskAcknowledgements(),
    first = deferred(),
    second = deferred();
  tracker.track(first.promise);
  void first.promise.then(() => tracker.track(second.promise));
  let done = false;
  const draining = tracker.drain().then(() => {
    done = true;
  });
  first.resolve();
  await Promise.resolve();
  await Promise.resolve();
  expect(done).toBe(false);
  second.resolve();
  await draining;
  expect(done).toBe(true);
});
it('captures delayed dispatch at a sweep boundary, without claiming to flush future reports', async () => {
  const tracker = new TaskAcknowledgements(),
    acknowledgement = deferred(),
    dispatched = deferred();
  releases.push(installAcknowledgements(tracker));
  setImmediate(() => {
    tracker.track(acknowledgement.promise);
    dispatched.resolve();
  });
  let done = false;
  const yielding = yieldSweep().then(() => {
    done = true;
  });
  await dispatched.promise;
  await Promise.resolve();
  expect(done).toBe(false);
  acknowledgement.resolve();
  await yielding;
  expect(done).toBe(true);
});
it('keeps the live worker bridge through resetModules and a freshly imported sweep', async () => {
  const tracker = new TaskAcknowledgements(),
    acknowledgement = deferred(),
    dispatched = deferred();
  releases.push(installAcknowledgements(tracker));
  vi.resetModules();
  const fresh = await import('./sweep');
  setImmediate(() => {
    tracker.track(acknowledgement.promise);
    dispatched.resolve();
  });
  let done = false;
  const yielding = fresh.yieldSweep().then(() => {
    done = true;
  });
  await dispatched.promise;
  await Promise.resolve();
  expect(done).toBe(false);
  acknowledgement.resolve();
  await yielding;
});
it('wraps reporting once across repeated collection and reinstalls its bridge', async () => {
  let receiver: unknown;
  const dispatch = vi.fn(async function (this: unknown) {
      receiver = this;
    }),
    value = runner(dispatch);
  const wrapped = value.onTaskUpdate;
  await value.onTaskUpdate!([], []);
  await drainAcknowledgements();
  value.onAfterRunFiles();
  value.onBeforeCollect();
  await value.onTaskUpdate!([], []);
  await drainAcknowledgements();
  expect(dispatch).toHaveBeenCalledTimes(2);
  expect(receiver).toBe(value);
  expect(value.onTaskUpdate).toBe(wrapped);
});
it('preserves a collected callback rejection after reporting completes', async () => {
  const value = runner(async () => undefined),
    error = Error('callback failed');
  await expect(
    value.runTask(
      task(async () => {
        throw error;
      }),
    ),
  ).rejects.toBe(error);
});
