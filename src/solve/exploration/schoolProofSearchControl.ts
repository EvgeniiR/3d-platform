/**
 * The control of a search that goes on while resources allow: waves of growing budgets, each streaming what it found,
 * until further waves stop adding method choices, the exploration's own memory accounting reaches its ceiling or the
 * waves reach their last, still finite, budget. No wall-clock deadline ends a search; the teacher or the surface does.
 */
import { RETENTION_CEILINGS } from './schoolProofAccounting';
import type { SchoolProofRetention } from './schoolProofSearchTypes';

/** Consecutive waves that add no method choice before the search counts as exhausted. */
export const QUIET_WAVES = 2;
/** The last wave: its budget is `2 ** LAST_WAVE` times the ordinary one. */
export const LAST_WAVE = 6;

export interface WaveOutcome<T> {
  readonly found: readonly T[];
  readonly newChoices: number;
  readonly macros: number;
  readonly bytes: number;
}
export type SearchEnd =
  /** `QUIET_WAVES` consecutive waves added no method choice. */
  | 'quiet'
  /** The accounting reached a ceiling. */
  | 'ceiling'
  /** The last wave ran. */
  | 'waves';
export interface SearchProgress {
  /** The next wave to run. */
  readonly wave: number;
  /** Consecutive waves so far that added no method choice. */
  readonly quiet: number;
  readonly retention: SchoolProofRetention;
}
export interface SearchRun<T> {
  /** Runs one wave; it may take as long as it needs and cannot be interrupted, only abandoned with its worker. */
  wave(wave: number): WaveOutcome<T>;
  /** Receives what a finished wave found, possibly nothing, immediately; returning false abandons the run. */
  stream(found: readonly T[], progress: SearchProgress): boolean | void;
}

/** Whether what the exploration retains has reached a ceiling of its accounting. */
export function atCeiling(retention: SchoolProofRetention, witnessCapacity: number = RETENTION_CEILINGS.witnesses): boolean {
  return (
    retention.witnesses >= witnessCapacity || retention.macros >= RETENTION_CEILINGS.macros || retention.bytes >= RETENTION_CEILINGS.bytes
  );
}

/**
 * Runs waves from `from` until a stop rule holds. Retention starts from what the session reports and grows with what
 * each wave streams; the session applies the same ceilings when it adopts, so the search never outruns it.
 */
export function runWaves<T>(
  source: SearchRun<T>,
  from: SearchProgress,
): { readonly end: SearchEnd; readonly progress: SearchProgress } | 'abandoned' {
  let progress = from;
  for (;;) {
    if (atCeiling(progress.retention)) return { end: 'ceiling', progress };
    const outcome = source.wave(progress.wave);
    const retention = {
      witnesses: progress.retention.witnesses + outcome.found.length,
      macros: progress.retention.macros + outcome.macros,
      bytes: progress.retention.bytes + outcome.bytes,
    };
    const quiet = outcome.newChoices > 0 ? 0 : progress.quiet + 1;
    progress = { wave: progress.wave + 1, quiet, retention };
    if (source.stream(outcome.found, progress) === false) return 'abandoned';
    if (quiet >= QUIET_WAVES) return { end: 'quiet', progress };
    if (progress.wave > LAST_WAVE) return { end: 'waves', progress };
  }
}
