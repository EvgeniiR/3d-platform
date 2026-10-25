/**
 * Closed structural grammar of saved generic school-proof exploration intent. Claims and bindings are plain
 * bounded JSON; whether a decoded choice names a real rule or a witness of the current question is decided
 * only by the fresh provider that replays it, never here.
 */
import { isRecord } from './persistValidation';
import {
  SOLUTION_PROGRESS_LIMITS as LIMITS,
  type StoredSchoolProofExplorationChoice,
  type StoredSchoolProofExplorationProgress,
} from './solutionProgressTypes';

/** Deepest claim or binding is a handful of levels (a cycle list inside a list of parts inside a field). */
const MAXIMUM_DEPTH = 6;
const MAXIMUM_ARRAY = 256;
const MAXIMUM_STRING = 256;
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
  const spend = (units: number): boolean => {
    remaining -= units;
    if (remaining < 0) capacity = true;
    return remaining >= 0;
  };
  const refuse = (): SchoolProofProgressDecodeResult => ({ status: 'refused', reason: capacity ? 'capacity' : 'invalid' });

  function data(raw: unknown, depth: number): unknown {
    if (depth > MAXIMUM_DEPTH) return undefined;
    if (typeof raw === 'string') {
      if (raw.length === 0 || raw.length > MAXIMUM_STRING || !spend(raw.length + 2)) return undefined;
      return raw;
    }
    if (typeof raw === 'boolean') return spend(1) ? raw : undefined;
    if (typeof raw === 'number') return Number.isSafeInteger(raw) && raw >= 0 && spend(2) ? raw : undefined;
    if (Array.isArray(raw)) {
      if (raw.length > MAXIMUM_ARRAY || !spend(raw.length + 2)) return undefined;
      const items: unknown[] = [];
      for (const item of raw) {
        const copy = data(item, depth + 1);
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
      const copy = data(raw[key], depth + 1);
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

  function action(raw: unknown): StoredSchoolProofExplorationChoice['action'] | undefined {
    if (!isRecord(raw) || !ownKeys(raw, ['kind', 'rule', 'binding', 'target']) || raw.kind !== 'school-step') return undefined;
    if (typeof raw.rule !== 'string' || !RULE.test(raw.rule) || !isRecord(raw.binding) || raw.binding.kind !== raw.rule) return undefined;
    const binding = data(raw.binding, 1),
      target = goal(raw.target);
    return binding === undefined || !target
      ? undefined
      : ({ kind: 'school-step', rule: raw.rule, binding, target } as StoredSchoolProofExplorationChoice['action']);
  }

  if (!isRecord(value)) return refuse();
  if (!Array.isArray(value.history) || value.history.length > LIMITS.history || !spend(value.history.length + 2)) return refuse();
  const history: StoredSchoolProofExplorationChoice[] = [];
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
    if (!target || !applied) return refuse();
    history.push({ kind: raw.kind, target, action: applied, automatic: raw.automatic });
  }
  const activeGoal = value.activeGoal === undefined ? undefined : goal(value.activeGoal);
  if (value.activeGoal !== undefined && !activeGoal) return refuse();
  return {
    status: 'ready',
    progress: {
      version: 'guided-solution-exploration-v1',
      profile: 'checked-school-proof-v1',
      actions: 'school-proof-steps-v1',
      method: 'synthetic',
      history,
      ...(activeGoal ? { activeGoal } : {}),
    },
  };
}
