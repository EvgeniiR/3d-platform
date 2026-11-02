/** Lossless document boundary; only the strict decoder admits intent or disclosure. */
import type { StoredSolutionProgress } from './solutionProgressTypes';

export type SolutionProgressPayload = StoredSolutionProgress;

/** Unknown fields stay visible to unreadable-document recovery instead of disappearing on save. */
export function encodeSolutionProgress(progress: StoredSolutionProgress): SolutionProgressPayload;
export function encodeSolutionProgress(progress: unknown): unknown;
export function encodeSolutionProgress(progress: unknown): unknown {
  if (typeof progress !== 'object' || progress === null || Array.isArray(progress)) return progress;
  return { ...progress };
}
