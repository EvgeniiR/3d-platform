/**
 * Work that a solver module keeps between solves (resident ordinary-family sessions) is history: the
 * result of a solve then depends on which solves ran before it in the same process. A product
 * session keeps it on purpose; a test file must not inherit it from the file that ran before it in the
 * same worker, so the test setup discards it through this registry before every file.
 */
const resets: (() => void)[] = [];

export function onRetainedStateReset(reset: () => void): void {
  resets.push(reset);
}

export function resetRetainedSolverState(): void {
  for (const reset of resets) reset();
}
