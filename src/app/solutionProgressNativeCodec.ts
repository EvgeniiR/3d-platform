/** Closed native intent grammar; a parsed description is never proof or source authority. */
import type {
  NativeSectionAction,
  NativeSectionGeometricWitness,
  NativeSectionGoal,
  NativeSectionSchoolTheorem,
} from '../solve/sections/nativeSectionExplorationVocabulary';
import { isRecord } from './persistValidation';
import {
  SOLUTION_PROGRESS_LIMITS as LIMITS,
  type StoredNativeExplorationChoice,
  type StoredNativeExplorationProgress,
} from './solutionProgressTypes';

const THEOREMS: Readonly<Record<NativeSectionSchoolTheorem, true>> = {
  'given-edge-length': true,
  'box-relations': true,
  'defining-plane-membership': true,
  'line-through-two-points': true,
  'noncollinear-from-plane': true,
  pythagoras: true,
  'pythagoras-leg': true,
  'congruent-right-triangles': true,
  'equal-segment-length': true,
  'normal-to-plane-direction': true,
  'native-face-separation': true,
  'plane-defining-points': true,
  'native-face-membership': true,
  'contained-direction': true,
  'parallel-membership': true,
  parallelogram: true,
  rectangle: true,
  'section-boundary': true,
  'right-triangle-area': true,
  'heron-area': true,
  'polygon-partition': true,
  'polygon-area-fan': true,
  'polygon-area-partition': true,
  'rectangle-area': true,
  'section-area-transfer': true,
};
const ownKeys = (value: Record<string, unknown>, keys: readonly string[]) => Object.keys(value).every((key) => keys.includes(key));
type Refs<N extends number> = N extends 2 ? [string, string] : N extends 3 ? [string, string, string] : [string, string, string, string];

export type NativeProgressDecodeResult =
  { status: 'ready'; progress: StoredNativeExplorationProgress } | { status: 'refused'; reason: 'invalid' | 'capacity' };

export function decodeNativeExplorationProgress(value: unknown, points: ReadonlySet<string>): NativeProgressDecodeResult {
  // This lower bound is charged while copying only recognized fields. It bounds allocations
  // before the shared exact UTF-8 budget visits the complete validated progress record.
  let remaining = LIMITS.bytes;
  let capacity = false;
  const spend = (units: number): boolean => {
    remaining -= units;
    if (remaining < 0) capacity = true;
    return remaining >= 0;
  };
  const refuse = (): NativeProgressDecodeResult => ({ status: 'refused', reason: capacity ? 'capacity' : 'invalid' });
  const point = (raw: unknown): string | undefined => {
    if (typeof raw !== 'string' || !raw.length) return undefined;
    if (raw.length > LIMITS.idLength || !spend(raw.length)) {
      capacity = true;
      return undefined;
    }
    return points.has(raw) ? raw : undefined;
  };
  function refs<N extends number>(raw: unknown, size: N): Refs<N> | undefined;
  function refs(raw: unknown): string[] | undefined;
  function refs(raw: unknown, size?: number): string[] | undefined {
    if (!Array.isArray(raw) || (size !== undefined ? raw.length !== size : raw.length < 3)) return undefined;
    if (raw.length > LIMITS.sourceObjects || !spend(raw.length + 1)) {
      capacity = true;
      return undefined;
    }
    const result: string[] = [];
    for (const item of raw) {
      const ref = point(item);
      if (!ref) return undefined;
      result.push(ref);
    }
    return new Set(result).size === result.length ? result : undefined;
  }
  function list<T>(raw: unknown, parse: (item: unknown) => T | undefined): T[] | undefined {
    if (!Array.isArray(raw)) return undefined;
    if (raw.length > LIMITS.sourceObjects || !spend(raw.length + 1)) {
      capacity = true;
      return undefined;
    }
    const result: T[] = [];
    for (const item of raw) {
      const parsed = parse(item);
      if (parsed === undefined) return undefined;
      result.push(parsed);
    }
    return result;
  }
  const cycles = (raw: unknown) => list(raw, (item) => refs(item));
  function goal(raw: unknown): NativeSectionGoal | undefined {
    if (!isRecord(raw) || !spend(1)) return undefined;
    switch (raw.kind) {
      case 'segment-length': {
        const segment = refs(raw.segment, 2);
        return segment && ownKeys(raw, ['kind', 'segment']) ? { kind: raw.kind, segment } : undefined;
      }
      case 'triangle-area':
      case 'noncollinear': {
        const triangle = refs(raw.triangle, 3);
        return triangle && ownKeys(raw, ['kind', 'triangle']) ? { kind: raw.kind, triangle } : undefined;
      }
      case 'polygon-area':
      case 'convex-polygon': {
        const cycle = refs(raw.cycle);
        return cycle && ownKeys(raw, ['kind', 'cycle']) ? { kind: raw.kind, cycle } : undefined;
      }
      case 'section-area':
      case 'section-boundary': {
        const plane = refs(raw.plane, 3),
          cycle = refs(raw.cycle);
        return plane && cycle && ownKeys(raw, ['kind', 'plane', 'cycle']) ? { kind: raw.kind, plane, cycle } : undefined;
      }
      case 'point-in-plane':
      case 'point-not-in-plane': {
        const at = point(raw.point),
          plane = refs(raw.plane, 3);
        return at && plane && ownKeys(raw, ['kind', 'point', 'plane']) ? { kind: raw.kind, point: at, plane } : undefined;
      }
      case 'line-in-plane':
      case 'direction-in-plane':
      case 'line-perpendicular-plane': {
        const line = refs(raw.line, 2),
          plane = refs(raw.plane, 3);
        return line && plane && ownKeys(raw, ['kind', 'line', 'plane']) ? { kind: raw.kind, line, plane } : undefined;
      }
      case 'parallel-directions':
      case 'orthogonal-directions':
      case 'equal-directed-segments':
      case 'equal-length': {
        const first = refs(raw.first, 2),
          second = refs(raw.second, 2);
        return first && second && ownKeys(raw, ['kind', 'first', 'second']) ? { kind: raw.kind, first, second } : undefined;
      }
      case 'polygon-shape': {
        const cycle = refs(raw.cycle),
          property = raw.property;
        return cycle && (property === 'rectangle' || property === 'parallelogram') && ownKeys(raw, ['kind', 'cycle', 'property'])
          ? { kind: raw.kind, cycle, property }
          : undefined;
      }
      case 'polygon-partition': {
        const cycle = refs(raw.cycle),
          parts = cycles(raw.parts);
        return cycle && parts && ownKeys(raw, ['kind', 'cycle', 'parts']) ? { kind: raw.kind, cycle, parts } : undefined;
      }
      default:
        return undefined;
    }
  }
  function witness(raw: unknown): NativeSectionGeometricWitness | undefined {
    if (!isRecord(raw) || !spend(1)) return undefined;
    switch (raw.kind) {
      case 'point': {
        const at = point(raw.point);
        return at && ownKeys(raw, ['kind', 'point']) ? { kind: raw.kind, point: at } : undefined;
      }
      case 'line': {
        const line = refs(raw.line, 2);
        return line && ownKeys(raw, ['kind', 'line']) ? { kind: raw.kind, line } : undefined;
      }
      case 'plane': {
        const plane = refs(raw.plane, 3);
        return plane && ownKeys(raw, ['kind', 'plane']) ? { kind: raw.kind, plane } : undefined;
      }
      case 'triangle': {
        const triangle = refs(raw.triangle, 3);
        return triangle && ownKeys(raw, ['kind', 'triangle']) ? { kind: raw.kind, triangle } : undefined;
      }
      case 'polygon': {
        const cycle = refs(raw.cycle);
        return cycle && ownKeys(raw, ['kind', 'cycle']) ? { kind: raw.kind, cycle } : undefined;
      }
      case 'box': {
        const bottom = refs(raw.bottom, 4),
          top = refs(raw.top, 4);
        return bottom && top && ownKeys(raw, ['kind', 'bottom', 'top']) ? { kind: raw.kind, bottom, top } : undefined;
      }
      case 'edge-placement': {
        const at = point(raw.point),
          edge = refs(raw.edge, 2);
        return at && edge && ownKeys(raw, ['kind', 'point', 'edge']) ? { kind: raw.kind, point: at, edge } : undefined;
      }
      case 'fan': {
        const cycle = refs(raw.cycle),
          triangles = list(raw.triangles, (item) => refs(item, 3));
        return cycle && triangles && ownKeys(raw, ['kind', 'cycle', 'triangles']) ? { kind: raw.kind, cycle, triangles } : undefined;
      }
      case 'partition': {
        const cycle = refs(raw.cycle),
          parts = cycles(raw.parts);
        return cycle && parts && ownKeys(raw, ['kind', 'cycle', 'parts']) ? { kind: raw.kind, cycle, parts } : undefined;
      }
      default:
        return undefined;
    }
  }
  function action(raw: unknown): NativeSectionAction | undefined {
    if (!isRecord(raw) || !spend(1)) return undefined;
    const target = goal(raw.target),
      requires = list(raw.requires, goal),
      witnesses = list(raw.witnesses, witness);
    if (!target || !requires || !witnesses) return undefined;
    if (
      raw.kind === 'school-theorem' &&
      typeof raw.theorem === 'string' &&
      Object.hasOwn(THEOREMS, raw.theorem) &&
      ownKeys(raw, ['kind', 'theorem', 'target', 'requires', 'witnesses'])
    )
      return { kind: raw.kind, theorem: raw.theorem as NativeSectionSchoolTheorem, target, requires, witnesses };
    if (
      raw.kind === 'section-area-method' &&
      target.kind === 'section-area' &&
      (raw.method === 'rectangle' || raw.method === 'fan' || raw.method === 'partition') &&
      ownKeys(raw, ['kind', 'method', 'target', 'requires', 'witnesses'])
    )
      return { kind: raw.kind, method: raw.method, target, requires, witnesses };
    return undefined;
  }
  if (
    !isRecord(value) ||
    !ownKeys(value, ['version', 'profile', 'actions', 'method', 'history', 'activeGoal']) ||
    value.version !== 'guided-solution-exploration-v1' ||
    value.profile !== 'native-section-area-exploration-v1' ||
    value.actions !== 'native-section-school-actions-v1' ||
    value.method !== 'synthetic' ||
    !Array.isArray(value.history)
  )
    return refuse();
  if (value.history.length > LIMITS.history) return { status: 'refused', reason: 'capacity' };
  const history: StoredNativeExplorationChoice[] = [];
  for (const raw of value.history) {
    if (
      !isRecord(raw) ||
      !ownKeys(raw, ['kind', 'target', 'action', 'automatic']) ||
      (raw.kind !== 'choose-method' && raw.kind !== 'perform') ||
      typeof raw.automatic !== 'boolean'
    )
      return refuse();
    const target = goal(raw.target),
      applied = action(raw.action);
    if (!target || !applied || JSON.stringify(target) !== JSON.stringify(applied.target)) return refuse();
    history.push({ kind: raw.kind, target, action: applied, automatic: raw.automatic });
  }
  const activeGoal = value.activeGoal === undefined ? undefined : goal(value.activeGoal);
  if (value.activeGoal !== undefined && !activeGoal) return refuse();
  return {
    status: 'ready',
    progress: {
      version: value.version,
      profile: value.profile,
      actions: value.actions,
      method: value.method,
      history,
      ...(activeGoal ? { activeGoal } : {}),
    },
  };
}
