import { setImmediate } from 'node:timers/promises';

/** Let the worker deliver RPC messages while a synchronous geometry grid is in progress. */
export function yieldSweep(): Promise<void> {
  return setImmediate();
}
