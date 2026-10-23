/** Bounded document decoding. Imported choice descriptions grant no mathematical authority. */
import { parseArgumentIntent } from '../solve/argumentSelection/codec';
import { tr } from '../i18n/messages';
import type { ApqMathAction, ApqQuantity } from '../solve/exploration/apqProjection';
import { isRecord, Issues } from './persistValidation';
import { decodeNativeExplorationProgress } from './solutionProgressNativeCodec';
import {
  SOLUTION_PROGRESS_LIMITS as LIMITS,
  SOLUTION_PROGRESS_VERSION,
  type StoredExplorationChoice,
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

function quantity(value: unknown, points: ReadonlySet<string>): ApqQuantity | undefined {
  if (!isRecord(value)) return undefined;
  const refs =
    value.kind === 'triangle-area' ? ids(value.triangle, 3) : value.kind === 'segment-length' ? ids(value.segment, 2) : undefined;
  if (!refs || !refs.every((ref) => points.has(ref))) return undefined;
  if (value.kind === 'triangle-area' && ownKeys(value, ['kind', 'triangle']))
    return { kind: value.kind, triangle: refs as [string, string, string] };
  if (value.kind === 'segment-length' && ownKeys(value, ['kind', 'segment']))
    return { kind: value.kind, segment: refs as [string, string] };
  return undefined;
}

function action(value: unknown, points: ReadonlySet<string>): ApqMathAction | undefined {
  if (!isRecord(value)) return undefined;
  const point = (key: string): string | undefined => (id(value[key]) && points.has(value[key]) ? value[key] : undefined);
  const triple = (key: string): [string, string, string] | undefined => {
    const refs = ids(value[key], 3);
    return refs?.every((ref) => points.has(ref)) ? (refs as [string, string, string]) : undefined;
  };
  const line = (): [string, string] | undefined => {
    const refs = ids(value.segment, 2);
    return refs?.every((ref) => points.has(ref)) ? (refs as [string, string]) : undefined;
  };
  switch (value.kind) {
    case 'equilateral-area':
    case 'heron-area': {
      const triangle = triple('triangle');
      return triangle && ownKeys(value, ['kind', 'triangle']) ? { kind: value.kind, triangle } : undefined;
    }
    case 'common-height-area': {
      const triangle = triple('triangle'),
        parent = triple('parent'),
        fixed = point('fixed'),
        at = point('point'),
        a = point('a'),
        b = point('b');
      return triangle &&
        parent &&
        fixed &&
        at &&
        a &&
        b &&
        a !== b &&
        ownKeys(value, ['kind', 'triangle', 'parent', 'fixed', 'point', 'a', 'b'])
        ? { kind: value.kind, triangle, parent, fixed, point: at, a, b }
        : undefined;
    }
    case 'division-length': {
      const segment = line(),
        at = point('point'),
        a = point('a'),
        b = point('b');
      return segment && at && a && b && a !== b && ownKeys(value, ['kind', 'segment', 'point', 'a', 'b'])
        ? { kind: value.kind, segment, point: at, a, b }
        : undefined;
    }
    case 'cosine-length': {
      const segment = line(),
        at = point('point'),
        vertex = point('vertex'),
        a = point('a'),
        b = point('b');
      return segment && at && vertex && a && b && a !== b && ownKeys(value, ['kind', 'segment', 'point', 'vertex', 'a', 'b'])
        ? { kind: value.kind, segment, point: at, vertex, a, b }
        : undefined;
    }
    default:
      return undefined;
  }
}

interface IntentFailure {
  reason?: 'invalid' | 'capacity' | 'unsupported';
}
function exploration(value: unknown, points: ReadonlySet<string>, failure: IntentFailure): StoredAnyExplorationProgress | undefined {
  if (!isRecord(value) || !ownKeys(value, ['version', 'profile', 'actions', 'method', 'history', 'activeGoal'])) return undefined;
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
  if (value.profile !== 'regular-tetrahedron-area-subdivision-v1' || value.actions !== 'apq-school-macros-v1') {
    failure.reason = 'unsupported';
    return undefined;
  }
  if (!Array.isArray(value.history) || value.history.length > LIMITS.history) return undefined;
  const history: StoredExplorationChoice[] = [];
  for (const raw of value.history) {
    if (
      !isRecord(raw) ||
      !ownKeys(raw, ['kind', 'target', 'action', 'automatic']) ||
      (raw.kind !== 'choose-method' && raw.kind !== 'perform') ||
      typeof raw.automatic !== 'boolean'
    )
      return undefined;
    const target = quantity(raw.target, points),
      applied = action(raw.action, points);
    if (!target || !applied) return undefined;
    history.push({ kind: raw.kind, target, action: applied, automatic: raw.automatic });
  }
  const activeGoal = value.activeGoal === undefined ? undefined : quantity(value.activeGoal, points);
  if (value.activeGoal !== undefined && !activeGoal) return undefined;
  return {
    version: value.version,
    profile: value.profile,
    actions: value.actions,
    method: value.method,
    history,
    ...(activeGoal ? { activeGoal } : {}),
  };
}

function walkthrough(value: unknown, points: ReadonlySet<string>, failure: IntentFailure): StoredWalkthroughProgress | undefined {
  if (
    !isRecord(value) ||
    !ownKeys(value, ['selection', 'proof', 'stepIds', 'revealed', 'stage', 'activeStepId', 'stepPlaneId', 'hideAnswer', 'view'])
  )
    return undefined;
  if (!isRecord(value.selection)) return undefined;
  let selection: StoredSolutionSelection;
  if (value.selection.kind === 'ordinary' && ownKeys(value.selection, ['kind'])) selection = { kind: 'ordinary' };
  else if (value.selection.kind === 'exploration' && ownKeys(value.selection, ['kind', 'exploration'])) {
    const selected = exploration(value.selection.exploration, points, failure);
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
  return visit(progress);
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
  const walked = value.walkthrough === undefined ? undefined : walkthrough(value.walkthrough, intentPoints, failure);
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

/** New selected arguments cannot be repaired away and autosaved over a promised choice. */
function requiresSelectionRecovery(value: unknown): boolean {
  if (!isRecord(value) || !isRecord(value.walkthrough)) return false;
  const selected = value.walkthrough.selection;
  return isRecord(selected) && selected.kind !== 'ordinary' && selected.kind !== 'exploration';
}

/** Legacy optional progress remains repairable; argument-bearing corruption uses document recovery. */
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
