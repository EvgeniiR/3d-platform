/** Request-owned scheduling of ordinary plan coroutines; never proof authority. */
export interface CompetitionSearchSession {
  advance<T>(key: string, make: () => Generator<T | undefined, T>): T | undefined;
  /** A caller starts one shared work allowance, independent of the number of admitted plans. */
  beginSlice(): void;
  isComplete(key: string): boolean;
  readonly pending: boolean;
  readonly runnable: boolean;
  readonly paused: boolean;
  readonly outcomes: readonly unknown[];
  readonly capacityReached: boolean;
  readonly dispatches: number;
  readonly jobs: number;
  pauseForCapacity(): void;
}

/** Completed jobs release their coroutine; pending jobs rotate fairly without resetting checked work. */
export function createCompetitionSearchSession(dispatchesPerSlice = 32, residentJobs = 64): CompetitionSearchSession {
  if (
    !Number.isSafeInteger(dispatchesPerSlice) ||
    dispatchesPerSlice < 1 ||
    dispatchesPerSlice > 1_000_000 ||
    !Number.isSafeInteger(residentJobs) ||
    residentJobs < 1 ||
    residentJobs > 256
  )
    throw Error('Invalid competition session allowance');
  const entries = new Map<string, { iterator?: Generator<unknown, unknown>; done: boolean; paused?: boolean; current?: unknown }>();
  let dispatches = 0,
    capacityReached = false,
    remaining: number | undefined,
    selected: string | undefined,
    last = '',
    executing: string | undefined;
  return {
    beginSlice() {
      remaining = dispatchesPerSlice;
      const pending = [...entries].filter(([, entry]) => !entry.done && !entry.paused).map(([key]) => key);
      const position = pending.indexOf(last);
      selected = pending.length ? pending[(position + 1) % pending.length] : undefined;
      if (selected) last = selected;
    },
    advance<T>(key: string, make: () => Generator<T | undefined, T>): T | undefined {
      let entry = entries.get(key);
      if (!entry) {
        if (entries.size >= residentJobs) {
          capacityReached = true;
          return undefined;
        }
        entry = { iterator: make(), done: false };
        entries.set(key, entry);
      }
      if (entry.done || entry.paused) return entry.current as T;
      if (remaining !== undefined && selected === undefined) {
        selected = key;
        last = key;
      }
      if (remaining !== undefined && selected !== key) return entry.current as T | undefined;
      const allowance = remaining ?? dispatchesPerSlice;
      for (let i = 0; i < allowance; i++) {
        dispatches++;
        if (remaining !== undefined) remaining--;
        executing = key;
        let next: IteratorResult<unknown, unknown>;
        try {
          next = entry.iterator!.next();
        } finally {
          executing = undefined;
        }
        if (next.done) {
          entry.done = true;
          entry.current = next.value;
          entry.iterator = undefined;
          return next.value as T;
        }
        if (next.value !== undefined && next.value !== entry.current) {
          // Let the ordinary collector observe this checked candidate before its inferior payload is released.
          entry.current = next.value;
          return entry.current as T;
        }
        if (entry.paused) break;
      }
      return entry.current as T | undefined;
    },
    isComplete(key) {
      return entries.get(key)?.done ?? false;
    },
    pauseForCapacity() {
      const entry = entries.get(executing ?? selected ?? '');
      if (entry) entry.paused = true;
      else capacityReached = true;
    },
    get outcomes() {
      return [...entries.values()].filter((entry) => entry.done).map((entry) => entry.current);
    },
    get pending() {
      return [...entries.values()].some((entry) => !entry.done);
    },
    get runnable() {
      return [...entries.values()].some((entry) => !entry.done && !entry.paused);
    },
    get paused() {
      return [...entries.values()].some((entry) => entry.paused);
    },
    get capacityReached() {
      return capacityReached;
    },
    get jobs() {
      return entries.size;
    },
    get dispatches() {
      return dispatches;
    },
  };
}
