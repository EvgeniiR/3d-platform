import { setImmediate } from 'node:timers';
import { expect, it } from 'vitest';
import { yieldSweep } from './sweep';

it('returns to the event loop before the sweep continues', async () => {
  let taskRan = false;
  setImmediate(() => {
    taskRan = true;
  });
  await yieldSweep();
  expect(taskRan).toBe(true);
});
