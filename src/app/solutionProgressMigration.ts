/** Forward migration only: old research actions never become executable restore requests. */
import { isRecord } from './persistValidation';

export function migrateRetiredResearchProgress(value: unknown): { progress: unknown; discarded: boolean } {
  if (!isRecord(value)) return { progress: value, discarded: false };
  const { exploration: active, ...progress } = value;
  const walked = isRecord(progress.walkthrough) ? progress.walkthrough : undefined;
  const selected = walked && isRecord(walked.selection) ? walked.selection : undefined;
  let discarded = active !== undefined || progress.surface === 'exploration';
  if (selected?.kind === 'exploration') {
    const legacy = selected.exploration;
    let argument: unknown;
    if (
      isRecord(legacy) &&
      legacy.profile === 'checked-school-proof-v1' &&
      (legacy.actions === 'school-proof-steps-v1' || legacy.actions === 'school-proof-moves-v2')
    ) {
      argument = legacy.argument;
      if (
        argument === undefined &&
        legacy.argumentFromActive === true &&
        isRecord(active) &&
        active.version === legacy.version &&
        active.profile === legacy.profile &&
        active.actions === legacy.actions &&
        active.method === legacy.method
      )
        argument = active.argument;
    }
    if (argument !== undefined) progress.walkthrough = { ...walked, selection: { kind: 'argument', argument } };
    else {
      delete progress.walkthrough;
      discarded = true;
    }
  }
  if (progress.surface === 'exploration' || !progress.walkthrough) progress.surface = null;
  return { progress: progress.walkthrough ? progress : undefined, discarded };
}
