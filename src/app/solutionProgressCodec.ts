/** Bounded document decoding. Imported choice descriptions grant no mathematical authority. */
import { encodeSolutionProgress } from './solutionProgressWire';
import { parseArgumentIntent } from '../solve/argumentSelection/codec';
import { tr } from '../i18n/messages';
import { isRecord, Issues } from './persistValidation';
import { decodeNativeExplorationProgress } from './solutionProgressNativeCodec';
import { decodeSchoolProofExplorationProgress } from './solutionProgressSchoolProofCodec';
import {
  SOLUTION_PROGRESS_LIMITS as LIMITS,
  SOLUTION_PROGRESS_VERSION,
  type StoredAnyExplorationProgress,
  type StoredSolutionProgress,
  type StoredSolutionSource,
  type StoredSolutionSelection,
  type StoredWalkthroughProgress,
} from './solutionProgressTypes';

const SOURCE_KEYS = ['points', 'segments', 'circles', 'polyhedra', 'sections', 'bodies'] as const;
const ownKeys = (value: Record<string, unknown>, keys: readonly string[]): boolean => Object.keys(value).every((key) => keys.includes(key));
const id = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= LIMITS.idLength;
const fingerprint = (value: unknown, prefix: string): value is string =>
  typeof value === 'string' && new RegExp(`^${prefix}:[a-f0-9]{32}$`).test(value);

function ids(value: unknown, size?: number): string[] | undefined {
  if (!Array.isArray(value) || value.length > LIMITS.sourceObjects || (size !== undefined && value.length !== size) || !value.every(id))
    return undefined;
  return new Set(value).size === value.length ? [...value] : undefined;
}

interface IntentFailure {
  reason?: 'invalid' | 'capacity' | 'unsupported';
}
function exploration(value: unknown, points: ReadonlySet<string>, failure: IntentFailure): StoredAnyExplorationProgress | undefined {
  if (!isRecord(value) || !ownKeys(value, ['version', 'profile', 'actions', 'method', 'history', 'activeGoal', 'argument']))
    return undefined;
  if (value.version !== 'guided-solution-exploration-v1' || value.method !== 'synthetic') {
    failure.reason = 'unsupported';
    return undefined;
  }
  if (value.profile === 'native-section-area-exploration-v1' && value.actions === 'native-section-school-actions-v1') {
    const decoded = decodeNativeExplorationProgress(value, points);
    if (decoded.status === 'ready') return decoded.progress;
    failure.reason = decoded.reason;
    return undefined;
  }
  if (
    value.profile === 'checked-school-proof-v1' &&
    (value.actions === 'school-proof-steps-v1' || value.actions === 'school-proof-moves-v2')
  ) {
    const decoded = decodeSchoolProofExplorationProgress(value);
    if (decoded.status === 'ready') return decoded.progress;
    failure.reason = decoded.reason;
    return undefined;
  }
  failure.reason = 'unsupported';
  return undefined;
}

function walkthrough(
  value: unknown,
  points: ReadonlySet<string>,
  failure: IntentFailure,
  live?: StoredAnyExplorationProgress,
): StoredWalkthroughProgress | undefined {
  if (
    !isRecord(value) ||
    !ownKeys(value, ['selection', 'proof', 'stepIds', 'revealed', 'stage', 'activeStepId', 'stepPlaneId', 'hideAnswer', 'view'])
  )
    return undefined;
  if (!isRecord(value.selection)) return undefined;
  let selection: StoredSolutionSelection;
  if (value.selection.kind === 'ordinary' && ownKeys(value.selection, ['kind'])) selection = { kind: 'ordinary' };
  else if (value.selection.kind === 'exploration' && ownKeys(value.selection, ['kind', 'exploration'])) {
    let raw = value.selection.exploration;
    if (isRecord(raw) && 'argumentFromActive' in raw) {
      const { argumentFromActive, ...intent } = raw;
      if (
        argumentFromActive !== true ||
        'argument' in intent ||
        !live ||
        live.profile !== 'checked-school-proof-v1' ||
        live.actions !== 'school-proof-moves-v2' ||
        !live.argument ||
        raw.version !== live.version ||
        raw.profile !== live.profile ||
        raw.actions !== live.actions ||
        raw.method !== live.method
      )
        return undefined;
      raw = { ...intent, argument: structuredClone(live.argument) };
    }
    let selected: StoredAnyExplorationProgress | undefined;
    if (isRecord(raw) && 'historyPrefix' in raw) {
      const { historyPrefix, ...suffix } = raw;
      if (
        !live ||
        live.profile !== 'checked-school-proof-v1' ||
        live.actions !== 'school-proof-moves-v2' ||
        raw.version !== live.version ||
        raw.profile !== live.profile ||
        raw.actions !== live.actions ||
        raw.method !== live.method ||
        typeof historyPrefix !== 'number' ||
        !Number.isSafeInteger(historyPrefix) ||
        historyPrefix <= 0 ||
        historyPrefix > live.history.length
      )
        return undefined;
      const decoded = exploration(suffix, points, failure);
      if (!decoded || decoded.profile !== 'checked-school-proof-v1') return undefined;
      if (historyPrefix + decoded.history.length > LIMITS.history) {
        failure.reason = 'capacity';
        return undefined;
      }
      selected = { ...decoded, history: [...structuredClone(live.history.slice(0, historyPrefix)), ...decoded.history] };
    } else selected = exploration(raw, points, failure);
    if (!selected) return undefined;
    selection = { kind: 'exploration', exploration: selected };
  } else if (value.selection.kind === 'argument' && ownKeys(value.selection, ['kind', 'argument'])) {
    const decoded = parseArgumentIntent(value.selection.argument);
    if (decoded.status !== 'ready') {
      failure.reason = decoded.status;
      return undefined;
    }
    selection = { kind: 'argument', argument: decoded.intent };
  } else return undefined;
  const stepIds = ids(value.stepIds);
  if (
    !stepIds ||
    stepIds.length > LIMITS.steps ||
    !fingerprint(value.proof, 'sp1') ||
    typeof value.revealed !== 'number' ||
    !Number.isSafeInteger(value.revealed) ||
    value.revealed < 0 ||
    value.revealed > stepIds.length ||
    (value.stage !== 'full' && value.stage !== 'question') ||
    (value.stage === 'question' && value.revealed === 0) ||
    typeof value.hideAnswer !== 'boolean' ||
    (value.view !== 'card' && value.view !== 'collapsed')
  )
    return undefined;
  const visible = stepIds.slice(0, value.revealed);
  if (value.activeStepId !== null && (!id(value.activeStepId) || !visible.includes(value.activeStepId))) return undefined;
  if (value.stepPlaneId !== null && (!id(value.stepPlaneId) || !visible.includes(value.stepPlaneId))) return undefined;
  return {
    selection,
    proof: value.proof,
    stepIds,
    revealed: value.revealed,
    stage: value.stage,
    activeStepId: value.activeStepId,
    stepPlaneId: value.stepPlaneId,
    hideAnswer: value.hideAnswer,
    view: value.view,
  };
}

export type SolutionProgressDecodeResult =
  | { status: 'ready'; progress: StoredSolutionProgress }
  | { status: 'absent' }
  | { status: 'refused'; reason: 'capacity' | 'invalid' | 'unsupported' };

/** Shape-specific allocation guards; the complete validated record still obeys one byte budget. */
function exceedsCaptureLimits(value: Record<string, unknown>): boolean {
  const list = (raw: unknown, count: number): boolean =>
    Array.isArray(raw) && (raw.length > count || raw.some((item) => typeof item === 'string' && item.length > LIMITS.idLength));
  const source = value.source;
  if (isRecord(source) && SOURCE_KEYS.some((key) => list(source[key], LIMITS.sourceObjects))) return true;
  const history = (raw: unknown): boolean => isRecord(raw) && Array.isArray(raw.history) && raw.history.length > LIMITS.history;
  if (history(value.exploration)) return true;
  const walked = value.walkthrough;
  return isRecord(walked) && (list(walked.stepIds, LIMITS.steps) || (isRecord(walked.selection) && history(walked.selection.exploration)));
}

/** Counts only the closed, validated copy, stopping before building an oversized JSON string. */
function withinByteBudget(progress: StoredSolutionProgress): boolean {
  const encoder = new TextEncoder();
  let remaining = LIMITS.bytes;
  const spend = (text: string): boolean => {
    if (text.length > remaining) return false;
    remaining -= encoder.encode(text).length;
    return remaining >= 0;
  };
  const visit = (value: unknown): boolean => {
    if (typeof value === 'string') return value.length <= remaining && spend(JSON.stringify(value));
    if (value === null || typeof value === 'boolean' || typeof value === 'number') return spend(JSON.stringify(value));
    if (Array.isArray(value)) return spend('[') && value.every((item, index) => (index === 0 || spend(',')) && visit(item)) && spend(']');
    if (!isRecord(value) || !spend('{')) return false;
    const entries = Object.entries(value).filter(([, item]) => item !== undefined);
    return entries.every(([key, item], index) => (index === 0 || spend(',')) && visit(key) && spend(':') && visit(item)) && spend('}');
  };
  return visit(encodeSolutionProgress(progress));
}

/** The same closed decoder serves imports and own capture; a decoded record is still only intent. */
export function decodeSolutionProgress(value: unknown, points: ReadonlySet<string>): SolutionProgressDecodeResult {
  if (value === undefined || value === null) return { status: 'absent' };
  const refuse = (reason: 'capacity' | 'invalid' | 'unsupported' = 'invalid'): SolutionProgressDecodeResult => ({
    status: 'refused',
    reason,
  });
  if (!isRecord(value) || !ownKeys(value, ['version', 'basis', 'source', 'surface', 'exploration', 'walkthrough'])) return refuse();
  if (value.version !== SOLUTION_PROGRESS_VERSION) return refuse('unsupported');
  if (
    !fingerprint(value.basis, 'sq1') ||
    !isRecord(value.source) ||
    !ownKeys(value.source, SOURCE_KEYS) ||
    (value.surface !== null && value.surface !== 'exploration' && value.surface !== 'walkthrough')
  )
    return refuse();
  if (exceedsCaptureLimits(value)) return refuse('capacity');
  const source = {} as StoredSolutionSource;
  for (const key of SOURCE_KEYS) {
    const refs = ids(value.source[key]);
    if (!refs) return refuse();
    source[key] = refs;
  }
  const failure: IntentFailure = {};
  // An edit may remove a source point. Well-formed retained choices still refer to the
  // original membership; only fresh providers decide whether they remain applicable.
  const selected = isRecord(value.walkthrough) ? value.walkthrough.selection : undefined;
  const intentPoints = isRecord(selected) && selected.kind === 'argument' ? new Set([...points, ...source.points]) : points;
  const explored = value.exploration === undefined ? undefined : exploration(value.exploration, intentPoints, failure);
  const walked = value.walkthrough === undefined ? undefined : walkthrough(value.walkthrough, intentPoints, failure, explored);
  if (
    (value.exploration !== undefined && !explored) ||
    (value.walkthrough !== undefined && !walked) ||
    (value.surface === 'exploration' && !explored) ||
    (value.surface === 'walkthrough' && !walked) ||
    (!explored && !walked)
  )
    return refuse(failure.reason);
  const progress: StoredSolutionProgress = {
    version: SOLUTION_PROGRESS_VERSION,
    basis: value.basis,
    source,
    surface: value.surface,
    ...(explored ? { exploration: explored } : {}),
    ...(walked ? { walkthrough: walked } : {}),
  };
  if (!withinByteBudget(progress)) return refuse('capacity');
  return { status: 'ready', progress };
}

/** Selected arguments and semantic replacement intent cannot be repaired away and autosaved over a promised choice. */
function requiresSelectionRecovery(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const semanticMoves = (intent: unknown) =>
    isRecord(intent) &&
    intent.profile === 'checked-school-proof-v1' &&
    (intent.actions !== 'school-proof-steps-v1' ||
      (Array.isArray(intent.history) && intent.history.some((event) => isRecord(event) && event.kind === 'replace')));
  if (semanticMoves(value.exploration)) return true;
  const selected = isRecord(value.walkthrough) ? value.walkthrough.selection : undefined;
  return (
    isRecord(selected) &&
    ((selected.kind !== 'ordinary' && selected.kind !== 'exploration') ||
      (selected.kind === 'exploration' && semanticMoves(selected.exploration)))
  );
}

/** Legacy optional progress remains repairable; selected or semantic-move corruption uses document recovery. */
export function parseSolutionProgress(
  value: unknown,
  path: string,
  points: ReadonlySet<string>,
  issues: Issues,
): StoredSolutionProgress | undefined {
  const decoded = decodeSolutionProgress(value, points);
  if (decoded.status === 'ready') return decoded.progress;
  if (decoded.status === 'refused' && requiresSelectionRecovery(value)) {
    issues.error(path, tr('Сохранённый ход решения не удалось прочитать. Сохраните файл для восстановления.'));
    return undefined;
  }
  if (decoded.status === 'refused')
    issues.warn(
      path,
      decoded.reason === 'unsupported'
        ? tr('Версия сохранённого прогресса решения не поддерживается; задача открыта без него.')
        : tr('Сохранённый прогресс решения повреждён; задача открыта без него.'),
    );
  return undefined;
}
