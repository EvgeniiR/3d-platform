import { setImmediate } from 'node:timers/promises';
import { drainAcknowledgements } from './taskAcknowledgements';

/** Let the worker deliver RPC messages while a synchronous geometry grid is in progress. */
export async function yieldSweep(): Promise<void> {
  await setImmediate();
  await drainAcknowledgements();
}
