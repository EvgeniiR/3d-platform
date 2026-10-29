/** Slice accounting for a source-bound search; silence never certifies exhaustion. */
import { RETENTION_CEILINGS } from './schoolProofAccounting';
import type { SchoolProofRetention } from './schoolProofSearchTypes';

export interface WaveOutcome<T> {
  readonly found: readonly T[];
  readonly newChoices: number;
  readonly improvedWitnesses?: number;
  readonly macros: number;
  readonly bytes: number;
  /** Only the producer can distinguish a finished domain from a resource or generator restriction. */
  readonly end?: SearchEnd;
}
export type SearchEnd = 'exhausted' | 'ceiling' | 'generator-limit';
export interface SearchProgress {
  readonly wave: number;
  /** Diagnostic only; consecutive slices without discoveries never stop research. */
  readonly quiet: number;
  readonly retention: SchoolProofRetention;
}
export interface SearchRun<T> {
  readonly ceilings?: SchoolProofRetention;
  wave(wave: number): WaveOutcome<T>;
  stream(found: readonly T[], progress: SearchProgress): boolean | void;
}
export function atCeiling(retention: SchoolProofRetention, capacity: number | SchoolProofRetention = RETENTION_CEILINGS): boolean {
  const ceilings = typeof capacity === 'number' ? { ...RETENTION_CEILINGS, witnesses: capacity } : capacity;
  return retention.witnesses >= ceilings.witnesses || retention.macros >= ceilings.macros || retention.bytes >= ceilings.bytes;
}
/** Runs a single allowance and preserves the producer's pending frontier for the next call. */
export function runSearchSlice<T>(
  source: SearchRun<T>,
  from: SearchProgress,
): { readonly end?: SearchEnd; readonly progress: SearchProgress } | 'abandoned' {
  if (atCeiling(from.retention, source.ceilings)) return { end: 'ceiling', progress: from };
  const outcome = source.wave(from.wave);
  const progress = {
    wave: from.wave + 1,
    quiet: outcome.newChoices > 0 || (outcome.improvedWitnesses ?? 0) > 0 ? 0 : from.quiet + 1,
    retention: {
      witnesses: from.retention.witnesses + outcome.found.length,
      macros: from.retention.macros + outcome.macros,
      bytes: from.retention.bytes + outcome.bytes,
    },
  };
  if (source.stream(outcome.found, progress) === false) return 'abandoned';
  return {
    progress,
    ...(outcome.end ? { end: outcome.end } : atCeiling(progress.retention, source.ceilings) ? { end: 'ceiling' as const } : {}),
  };
}
/** Synchronous harness adapter. Production workers yield to their event loop between slices. */
export function runWaves<T>(
  source: SearchRun<T>,
  from: SearchProgress,
): { readonly end: SearchEnd; readonly progress: SearchProgress } | 'abandoned' {
  for (;;) {
    const next = runSearchSlice(source, from);
    if (next === 'abandoned') return next;
    if (next.end) return { end: next.end, progress: next.progress };
    from = next.progress;
  }
}
