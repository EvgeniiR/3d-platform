/** Retained export name for callers; the identity belongs to semantic evidence, independently of discovery. */
export const INCREMENTAL_ANGLE_PLAN = 'ordinary.angle.acyclic-v1';
let enabled = true;

/** Engineering-only controlled comparison; the saved question never selects an implementation. */
export function withIncrementalAngles<T>(value: boolean, run: () => T): T {
  const previous = enabled;
  enabled = value;
  try {
    return run();
  } finally {
    enabled = previous;
  }
}
