/**
 * The wall-clock allowance of an interactive command. Deterministic callers (tests, the measurement grid and probe)
 * install none and keep the work-unit allowance of the search; an installed allowance replaces that work ceiling
 * by a clock for the command that installed it. Running out only stops discovery: the resident search keeps its
 * frontier and cumulative work, and a later wider research request continues it.
 */
export interface SearchAllowance {
  readonly exhausted: () => boolean;
}

/** Work ceiling under an allowance: the clock, not this count, normally ends the search. */
export const ALLOWANCE_WORK_CEILING = 600_000;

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

export function wallClockAllowance(milliseconds: number, now: () => number = () => performance.now()): SearchAllowance {
  const deadline = now() + milliseconds;
  return { exhausted: () => now() >= deadline };
}

/**
 * Runs `run` under the enclosing allowance narrowed to at most `milliseconds` more; without an enclosing allowance the
 * deterministic work limits bound `run` and nothing changes.
 */
export function withNarrowedAllowance<T>(milliseconds: number, run: () => T, now: () => number = () => performance.now()): T {
  const enclosing = active;
  if (!enclosing) return run();
  const deadline = now() + milliseconds;
  active = { exhausted: () => enclosing.exhausted() || now() >= deadline };
  try {
    return run();
  } finally {
    active = enclosing;
  }
}
