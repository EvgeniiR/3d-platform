/**
 * The wall clock of an interactive command. The clock decides when a search hands the worker back, never what the search
 * does: every limit of the search is counted in work, so a solve under a clock publishes what a solve without one publishes.
 * Deterministic callers (tests, the measurement grid and probe) install none. Running out unwinds the solve between two blocks
 * of a search's turns with no result to read, so nothing can take a stopped search for a refusal or remember it; the resident
 * session keeps its frontier and cumulative work, and solving the same input again continues it.
 */
export interface SearchAllowance {
  readonly exhausted: () => boolean;
}

/** Thrown through a solve whose clock ran out. It says only that the answer is not known yet. */
export class SearchSuspended extends Error {
  constructor() {
    super('The search handed the worker back before it finished');
  }
}

let active: SearchAllowance | null = null;

/** Runs `run` under `allowance`, restoring the enclosing one afterwards (allowances do not extend each other). */
export function withSearchAllowance<T>(allowance: SearchAllowance, run: () => T): T {
  const enclosing = active;
  active = enclosing ?? allowance;
  try {
    return run();
  } finally {
    active = enclosing;
  }
}

export function activeSearchAllowance(): SearchAllowance | null {
  return active;
}

/** The point at which a search may be handed back: the state it would continue from is already kept. */
export function yieldToAllowance(): void {
  if (active?.exhausted()) throw new SearchSuspended();
}

export function wallClockAllowance(milliseconds: number, now: () => number = () => performance.now()): SearchAllowance {
  const deadline = now() + milliseconds;
  return { exhausted: () => now() >= deadline };
}
