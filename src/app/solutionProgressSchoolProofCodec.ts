/**
 * Closed structural grammar of saved generic school-proof exploration intent. Claims and bindings are plain
 * bounded JSON; whether a decoded choice names a real rule or a witness of the current question is decided
 * only by the fresh provider that replays it, never here.
 */
import { parseArgumentIntent } from '../solve/argumentSelection/codec';
import { ARGUMENT_PROFILE } from '../solve/argumentSelection/types';
import { stableKey } from '../solve/claim/identity';
import { isRecord } from './persistValidation';
import {
  SOLUTION_PROGRESS_LIMITS as LIMITS,
  type StoredSchoolProofExplorationChoice,
  type StoredSchoolProofExplorationProgress,
} from './solutionProgressTypes';

/** Deepest claim or binding is a handful of levels (a cycle list inside a list of parts inside a field). */
const MAXIMUM_DEPTH = 6;
const MAXIMUM_ARRAY = 256;
const LEGACY_MAXIMUM_STRING = 256;
// Only geometric reference positions can hold long canonical construction namespaces.
const AUXILIARY_KINDS = new Set([
  'parallel-plane-intersection',
  'line-intersection',
  'parallel-intersection',
  'translation',
  'foot-plane',
  'midpoint',
  'foot-line',
  'division',
]);
const REFERENCE_FIELDS = new Set([
  'point',
  'foot',
  'vertex',
  'at',
  'a',
  'b',
  'c',
  'd',
  'apex',
  'centre',
  'midpoint',
  'through',
  'firstFoot',
  'secondFoot',
  'plane',
  'planes',
  'base',
  'first',
  'second',
  'third',
  'line',
  'edge',
  'segment',
  'cycle',
  'triangle',
  'triangles',
  'tetra',
  'vertices',
  'bottom',
  'top',
  'normal',
  'direction',
  'carrier',
  'reference',
  'projected',
  'parts',
  'points',
  'face',
  'corners',
  'from',
  'to',
  'along',
]);
const MAXIMUM_KEYS = 24;
const KEY = /^[A-Za-z][A-Za-z0-9]{0,31}$/;
const KIND = /^[a-z][a-z0-9-]{0,63}$/;
const RULE = /^[a-z][A-Za-z0-9.-]{0,95}$/;
const ownKeys = (value: Record<string, unknown>, keys: readonly string[]): boolean => Object.keys(value).every((key) => keys.includes(key));

export type SchoolProofProgressDecodeResult =
  { status: 'ready'; progress: StoredSchoolProofExplorationProgress } | { status: 'refused'; reason: 'invalid' | 'capacity' };

export function decodeSchoolProofExplorationProgress(value: unknown): SchoolProofProgressDecodeResult {
  // Each visited node spends a share of the whole-record byte allowance before any copy is kept, so
  // an adversarial document is refused while it is being read, not after a large allocation.
  let remaining = LIMITS.bytes;
  let capacity = false;
  const moveLanguage = isRecord(value) && value.actions === 'school-proof-moves-v2';
  const longReference = (raw: string, field: string | undefined): boolean => {
    if (!moveLanguage || !field || !REFERENCE_FIELDS.has(field) || raw.length > LIMITS.idLength) return false;
    const prefix = raw.startsWith('aux:') ? 'aux:' : raw.startsWith('plane:') ? 'plane:' : undefined;
    if (!prefix) return false;
    try {
      // The identity syntax is JSON plus BigInt tokens outside quoted reference strings.
      // Parsing checks its spelling only; it grants no constructor or source authority.
      const encoded = raw
        .slice(prefix.length)
        .replace(/"(?:\\.|[^"\\])*"|i-?\d+/g, (token) =>
          token.startsWith('i') ? JSON.stringify({ __canonicalInteger: token.slice(1) }) : token,
        );
      const payload: unknown = JSON.parse(encoded, (_key, item: unknown) =>
        isRecord(item) && Object.keys(item).length === 1 && typeof item.__canonicalInteger === 'string'
          ? BigInt(item.__canonicalInteger)
          : item,
      );
      if (prefix === 'aux:' && (!isRecord(payload) || typeof payload.kind !== 'string' || !AUXILIARY_KINDS.has(payload.kind))) return false;
      if (
        prefix === 'plane:' &&
        !(Array.isArray(payload) && payload.length === 3 && payload.every((part) => typeof part === 'string')) &&
        (!isRecord(payload) || !['parallel-line', 'parallel-lines', 'parallel-plane'].includes(String(payload.form)))
      )
        return false;
      return stableKey(payload) === raw.slice(prefix.length);
    } catch {
      return false;
    }
  };
  const spend = (units: number): boolean => {
    remaining -= units;
    if (remaining < 0) capacity = true;
    return remaining >= 0;
  };
  const refuse = (): SchoolProofProgressDecodeResult => ({ status: 'refused', reason: capacity ? 'capacity' : 'invalid' });

  function data(raw: unknown, depth: number, field?: string): unknown {
    if (depth > MAXIMUM_DEPTH) return undefined;
    if (typeof raw === 'string') {
      if (raw.length === 0 || (raw.length > LEGACY_MAXIMUM_STRING && !longReference(raw, field)) || !spend(raw.length + 2))
        return undefined;
      return raw;
    }
    if (typeof raw === 'boolean') return spend(1) ? raw : undefined;
    if (typeof raw === 'number') return Number.isSafeInteger(raw) && raw >= 0 && spend(2) ? raw : undefined;
    if (Array.isArray(raw)) {
      if (raw.length > MAXIMUM_ARRAY || !spend(raw.length + 2)) return undefined;
      const items: unknown[] = [];
      for (const item of raw) {
        const copy = data(item, depth + 1, field);
        if (copy === undefined) return undefined;
        items.push(copy);
      }
      return items;
    }
    if (!isRecord(raw)) return undefined;
    const keys = Object.keys(raw);
    if (keys.length === 0 || keys.length > MAXIMUM_KEYS || !spend(keys.length * 4 + 2)) return undefined;
    const record: Record<string, unknown> = {};
    for (const key of keys) {
      if (!KEY.test(key)) return undefined;
      const copy = data(raw[key], depth + 1, key);
      if (copy === undefined) return undefined;
      record[key] = copy;
    }
    return record;
  }

  /** `{ claim }`: a tagged claim whose exact values were removed by the provider. */
  function goal(raw: unknown): StoredSchoolProofExplorationChoice['target'] | undefined {
    if (!isRecord(raw) || !ownKeys(raw, ['claim']) || !isRecord(raw.claim)) return undefined;
    if (typeof raw.claim.kind !== 'string' || !KIND.test(raw.claim.kind)) return undefined;
    const claim = data(raw.claim, 1);
    return claim === undefined ? undefined : ({ claim } as StoredSchoolProofExplorationChoice['target']);
  }

  const actionKind = moveLanguage ? 'school-move' : 'school-step';

  function action(
    raw: unknown,
    selectedTarget: StoredSchoolProofExplorationChoice['target'],
  ): StoredSchoolProofExplorationChoice['action'] | undefined {
    if (!isRecord(raw) || !ownKeys(raw, ['kind', 'rule', 'binding', 'target']) || raw.kind !== actionKind) return undefined;
    if (typeof raw.rule !== 'string' || !RULE.test(raw.rule) || !isRecord(raw.binding) || raw.binding.kind !== raw.rule) return undefined;
    const binding = data(raw.binding, 1),
      target = moveLanguage && raw.target === undefined ? selectedTarget : goal(raw.target);
    return binding === undefined || !target
      ? undefined
      : ({ kind: actionKind, rule: raw.rule, binding, target } as StoredSchoolProofExplorationChoice['action']);
  }

  if (
    !isRecord(value) ||
    !ownKeys(value, ['version', 'profile', 'actions', 'method', 'history', 'activeGoal', 'argument']) ||
    value.version !== 'guided-solution-exploration-v1' ||
    value.profile !== 'checked-school-proof-v1' ||
    value.method !== 'synthetic' ||
    (value.actions !== 'school-proof-steps-v1' && value.actions !== 'school-proof-moves-v2')
  )
    return refuse();
  if (!Array.isArray(value.history) || value.history.length > LIMITS.history || !spend(value.history.length + 2)) return refuse();
  const history: StoredSchoolProofExplorationChoice[] = [];
  for (const raw of value.history) {
    if (
      !isRecord(raw) ||
      !ownKeys(raw, ['kind', 'target', 'action', 'automatic']) ||
      (raw.kind !== 'choose-method' &&
        raw.kind !== 'perform' &&
        (!moveLanguage || (raw.kind !== 'replace' && raw.kind !== 'choose-perform')))
    )
      return refuse();
    const target = goal(raw.target);
    if (!target) return refuse();
    const applied = action(raw.action, target);
    if (!applied) return refuse();
    if (raw.kind === 'choose-perform') {
      if (!Array.isArray(raw.automatic) || raw.automatic.length !== 2 || !raw.automatic.every((flag) => typeof flag === 'boolean'))
        return refuse();
      if (history.length + 2 > LIMITS.history) {
        capacity = true;
        return refuse();
      }
      history.push(
        { kind: 'choose-method', target: structuredClone(target), action: structuredClone(applied), automatic: raw.automatic[0] },
        { kind: 'perform', target: structuredClone(target), action: structuredClone(applied), automatic: raw.automatic[1] },
      );
    } else {
      if (typeof raw.automatic !== 'boolean') return refuse();
      if (history.length + 1 > LIMITS.history) {
        capacity = true;
        return refuse();
      }
      history.push({ kind: raw.kind, target, action: applied, automatic: raw.automatic });
    }
  }
  const argument = value.argument === undefined ? undefined : parseArgumentIntent(value.argument);
  if (argument && argument.status !== 'ready') return refuse();
  if (argument?.status === 'ready' && !spend(argument.bytes)) return refuse();
  if (
    argument?.status === 'ready' &&
    (!moveLanguage || (argument.intent.profile !== ARGUMENT_PROFILE && argument.intent.kind !== 'angle-planes'))
  )
    return refuse();
  const activeGoal = value.activeGoal === undefined ? undefined : goal(value.activeGoal);
  if (value.activeGoal !== undefined && !activeGoal) return refuse();
  return {
    status: 'ready',
    progress: {
      version: 'guided-solution-exploration-v1',
      profile: 'checked-school-proof-v1',
      actions: value.actions,
      method: 'synthetic',
      history,
      ...(activeGoal ? { activeGoal } : {}),
      ...(argument?.status === 'ready' ? { argument: argument.intent } : {}),
    },
  };
}
