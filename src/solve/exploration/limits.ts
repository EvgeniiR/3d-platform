/** The exploration limits a request may lower but never raise. Kept apart from the owned-request machinery so the main thread can import it. */
import { EXPLORATION_LIMITS, type ExplorationLimits, type ExplorationRequest } from './types';

export function admittedLimits(request: ExplorationRequest): Readonly<ExplorationLimits> {
  const limits = { ...EXPLORATION_LIMITS };
  for (const [key, value] of Object.entries(request.options?.limits ?? {})) {
    if (!Object.hasOwn(limits, key) || !Number.isSafeInteger(value) || value < 0 || value > limits[key as keyof ExplorationLimits])
      throw Error('Invalid exploration limit');
    if (key === 'states' && value < 1) throw Error('A session requires one root state');
    limits[key as keyof ExplorationLimits] = value;
  }
  return Object.freeze(limits);
}
