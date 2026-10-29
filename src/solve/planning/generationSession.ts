/** Request-owned preparation cursors. Completed declarations carry no theorem authority. */
import { stableKey } from '../claim/identity';

export type GenerationEvent<T> =
  | { readonly kind: 'work'; readonly used: number }
  | { readonly kind: 'plan'; readonly plan: T }
  | { readonly kind: 'resource-pause'; readonly reason: string };
export interface GenerationProgress<T> {
  readonly plans: readonly T[];
  readonly pending: boolean;
  readonly work: number;
  readonly resourcePause?: string;
}
export interface GenerationSession {
  readonly residencyLimits?: { readonly plans: number; readonly bytes: number };
  beginSlice(work?: number): void;
  advance<T>(label: string, sourceKey: string, make: () => Generator<GenerationEvent<T>, void>): GenerationProgress<T>;
  readonly pending: boolean;
  readonly runnable: boolean;
  readonly capacityReached: boolean;
  readonly resourcePause: string | undefined;
  readonly work: number;
}

export const GENERATION_RESIDENCY_LIMITS = Object.freeze({ plans: 64, bytes: 16 * 1024 * 1024 });

/** Work slices yield; plan/byte ceilings pause with the pending declaration still owned by its cursor. */
export function createGenerationSession(
  residentPlans: number = GENERATION_RESIDENCY_LIMITS.plans,
  residentBytes: number = GENERATION_RESIDENCY_LIMITS.bytes,
): GenerationSession {
  if (![residentPlans, residentBytes].every((value) => Number.isSafeInteger(value) && value >= 1))
    throw Error('Invalid generation residency limit');
  type Entry = {
    readonly iterator: Generator<GenerationEvent<unknown>, void>;
    readonly plans: unknown[];
    done: boolean;
    work: number;
    epoch: number;
    pause?: string;
    pending?: GenerationEvent<unknown>;
  };
  const entries = new Map<string, Entry>();
  let refusedPause: string | undefined;
  let remaining = 1024,
    epoch = 0,
    work = 0,
    plans = 0,
    bytes = 0;
  return {
    residencyLimits: Object.freeze({ plans: residentPlans, bytes: residentBytes }),
    beginSlice(allowance = 1024) {
      if (!Number.isSafeInteger(allowance) || allowance < 1) throw Error('Invalid generation work slice');
      remaining = allowance;
      epoch++;
    },
    advance<T>(label: string, sourceKey: string, make: () => Generator<GenerationEvent<T>, void>): GenerationProgress<T> {
      const key = stableKey([label, sourceKey]);
      let entry = entries.get(key);
      if (!entry) {
        if (entries.size >= residentPlans) {
          refusedPause = 'generation-cursors';
          return { plans: [], pending: true, work: 0, resourcePause: refusedPause };
        }
        entry = { iterator: make(), plans: [], done: false, work: 0, epoch: -1 };
        entries.set(key, entry);
      }
      if (entry.epoch !== epoch && !entry.done && !entry.pause) {
        entry.epoch = epoch;
        const start = work;
        while (remaining > 0 && work - start < 128) {
          const next = entry.pending ? { done: false as const, value: entry.pending } : entry.iterator.next();
          if (next.done) {
            entry.done = true;
            break;
          }
          const event = next.value;
          if (event.kind === 'work') {
            if (!Number.isSafeInteger(event.used) || event.used < 1) throw Error('Invalid generation debit');
            work += event.used;
            entry.work += event.used;
            remaining = Math.max(0, remaining - event.used);
          } else if (event.kind === 'resource-pause') {
            entry.pause = event.reason;
            break;
          } else {
            const retained = 2 * stableKey(event.plan).length;
            if (plans >= residentPlans || bytes + retained > residentBytes) {
              entry.pending = event;
              entry.pause = plans >= residentPlans ? 'generation-plans' : 'generation-bytes';
              break;
            }
            entry.plans.push(event.plan);
            plans++;
            bytes += retained;
          }
        }
      }
      return {
        plans: Object.freeze([...entry.plans]) as readonly T[],
        work: entry.work,
        pending: !entry.done,
        ...(entry.pause ? { resourcePause: entry.pause } : {}),
      };
    },
    get pending() {
      return !!refusedPause || [...entries.values()].some((entry) => !entry.done);
    },
    get runnable() {
      return [...entries.values()].some((entry) => !entry.done && !entry.pause);
    },
    get capacityReached() {
      return (
        !!refusedPause || [...entries.values()].some((entry) => entry.pause === 'generation-plans' || entry.pause === 'generation-bytes')
      );
    },
    get resourcePause() {
      return refusedPause ?? [...entries.values()].find((entry) => entry.pause)?.pause;
    },
    get work() {
      return work;
    },
  };
}
