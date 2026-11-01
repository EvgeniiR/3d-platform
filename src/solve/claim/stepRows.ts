/**
 * The bound on the rows of one step, in one place: the renderer splits a step that would pass it, and every test that
 * checks it calls `physicalRows`, so none keeps a count of its own.
 */
export const STEP_ROW_LIMIT = 9;

/** The rows the board shows for the lines of a step: a line is one row, and each `\\` inside it (a wrapped or aligned formula) starts another. */
export function physicalRows(lines: readonly string[]): number {
  return lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0);
}
