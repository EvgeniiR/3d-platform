/** Lossless version-two intent packaging; normalized commands and mathematical authority stay with their owners. */
import { stableKey } from '../solve/claim/identity';
import type { SchoolProofAction, SchoolProofGoal } from '../solve/exploration/schoolProofLanguage';
import {
  type StoredNativeExplorationProgress,
  type StoredSchoolProofExplorationProgress,
  type StoredSolutionProgress,
  type StoredSolutionSelection,
  type StoredWalkthroughProgress,
} from './solutionProgressTypes';

type WireAction = Omit<SchoolProofAction, 'target'> & { target?: SchoolProofGoal };
type WireChoice = {
  target: SchoolProofGoal;
  action: WireAction;
} & (
  { kind: 'choose-method' | 'perform' | 'replace'; automatic: boolean } | { kind: 'choose-perform'; automatic: readonly [boolean, boolean] }
);
type SchoolProofProgressPayload = Omit<StoredSchoolProofExplorationProgress, 'history'> & { history: WireChoice[] };
type SelectedSchoolProofPayload = SchoolProofProgressPayload & {
  /** Only a selected walkthrough may share an exact prefix of the sibling live intent. */
  historyPrefix?: number;
  /** A selected intent may share only the complete identical sibling argument. */
  argumentFromActive?: true;
};
type ExplorationPayload = StoredNativeExplorationProgress | SchoolProofProgressPayload;
type SelectionPayload =
  | Exclude<StoredSolutionSelection, { kind: 'exploration' }>
  | { kind: 'exploration'; exploration: StoredNativeExplorationProgress | SelectedSchoolProofPayload };
type WalkthroughPayload = Omit<StoredWalkthroughProgress, 'selection'> & { selection: SelectionPayload };
export type SolutionProgressPayload = Omit<StoredSolutionProgress, 'exploration' | 'walkthrough'> & {
  exploration?: ExplorationPayload;
  walkthrough?: WalkthroughPayload;
};

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function explorationPayload(intent: unknown, live?: unknown): unknown {
  if (
    !record(intent) ||
    intent.profile !== 'checked-school-proof-v1' ||
    intent.actions !== 'school-proof-moves-v2' ||
    !Array.isArray(intent.history)
  )
    return intent;
  let prefix = 0;
  if (
    !('historyPrefix' in intent) &&
    record(live) &&
    live.version === intent.version &&
    live.profile === intent.profile &&
    live.actions === intent.actions &&
    live.method === intent.method &&
    Array.isArray(live.history)
  )
    while (
      prefix < intent.history.length &&
      prefix < live.history.length &&
      stableKey(intent.history[prefix]) === stableKey(live.history[prefix])
    )
      prefix++;
  const history: unknown[] = [];
  for (let index = prefix; index < intent.history.length; index++) {
    const entry: unknown = intent.history[index],
      next: unknown = intent.history[index + 1];
    if (!record(entry) || !record(entry.action)) {
      history.push(entry);
      continue;
    }
    const { target: actionTarget, ...selector } = entry.action;
    const action = stableKey(actionTarget) === stableKey(entry.target) ? selector : entry.action;
    const closed = (item: Record<string, unknown>) =>
      Object.keys(item).length === 4 && Object.keys(item).every((key) => ['kind', 'target', 'action', 'automatic'].includes(key));
    if (
      record(next) &&
      closed(entry) &&
      closed(next) &&
      typeof entry.automatic === 'boolean' &&
      typeof next.automatic === 'boolean' &&
      entry.kind === 'choose-method' &&
      next.kind === 'perform' &&
      stableKey(entry.target) === stableKey(next.target) &&
      stableKey(entry.action) === stableKey(next.action)
    ) {
      history.push({ kind: 'choose-perform', target: entry.target, action, automatic: [entry.automatic, next.automatic] });
      index++;
    } else history.push({ ...entry, action });
  }
  const sharedArgument =
    !('argumentFromActive' in intent) &&
    record(live) &&
    live.version === intent.version &&
    live.profile === intent.profile &&
    live.actions === intent.actions &&
    live.method === intent.method &&
    record(intent.argument) &&
    record(live.argument) &&
    stableKey(intent.argument) === stableKey(live.argument);
  const { argument: _argument, ...withoutArgument } = intent;
  return {
    ...(sharedArgument ? withoutArgument : intent),
    history,
    ...(prefix > 0 ? { historyPrefix: prefix } : {}),
    ...(sharedArgument ? { argumentFromActive: true } : {}),
  };
}

/** Encoding is lossless even for unrecognized data; only the decoder can admit it. */
export function encodeSolutionProgress(progress: StoredSolutionProgress): SolutionProgressPayload;
export function encodeSolutionProgress(progress: unknown): unknown;
export function encodeSolutionProgress(progress: unknown): unknown {
  if (!record(progress)) return progress;
  const walkthrough = progress.walkthrough;
  const selection = record(walkthrough) ? walkthrough.selection : undefined;
  return {
    ...progress,
    ...(progress.exploration !== undefined ? { exploration: explorationPayload(progress.exploration) } : {}),
    ...(record(walkthrough)
      ? {
          walkthrough: {
            ...walkthrough,
            ...(record(selection) && selection.kind === 'exploration'
              ? { selection: { ...selection, exploration: explorationPayload(selection.exploration, progress.exploration) } }
              : {}),
          },
        }
      : {}),
  };
}
