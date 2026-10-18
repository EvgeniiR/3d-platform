/**
 * Explicit unsupported task/method pairs, including coverage lost when an engine is retired.
 * The ratchet accepts support loss only for named cases with a reason; answer checks remain independent.
 */
import { caseKey, type BenchmarkBaseline } from './scorer';

const REFUSAL_TAGS = ['honest-method', 'off-scope', 'engine-retired'] as const;
type RefusalTag = (typeof REFUSAL_TAGS)[number];

export interface DeclaredRefusal {
  readonly task: string;
  readonly method: string;
  readonly tag: RefusalTag;
  readonly reason: string;
}

/** Validate the committed list before the ratchet trusts it. */
export function parseRefusals(value: unknown): readonly DeclaredRefusal[] {
  if (
    !value ||
    typeof value !== 'object' ||
    !('schemaVersion' in value) ||
    value.schemaVersion !== 1 ||
    !('refusals' in value) ||
    !Array.isArray(value.refusals)
  )
    throw new Error('Invalid benchmark refusals schema');
  const seen = new Set<string>();
  for (const entry of value.refusals) {
    if (
      !entry ||
      typeof entry !== 'object' ||
      typeof entry.task !== 'string' ||
      typeof entry.method !== 'string' ||
      !REFUSAL_TAGS.includes(entry.tag) ||
      typeof entry.reason !== 'string' ||
      !entry.reason.trim()
    )
      throw new Error('Invalid benchmark refusal');
    const key = caseKey(entry);
    if (seen.has(key)) throw new Error(`Duplicate benchmark refusal ${key}`);
    seen.add(key);
  }
  return value.refusals as readonly DeclaredRefusal[];
}

/**
 * Writing a baseline keeps the solved record of a pair whose engine was retired and that still
 * refuses: the loss stays measurable and declared instead of being baked into the new baseline.
 */
export function retainRetiredLosses(
  next: BenchmarkBaseline,
  previous: BenchmarkBaseline,
  declared: readonly DeclaredRefusal[],
): BenchmarkBaseline {
  const retired = new Set(declared.filter((entry) => entry.tag === 'engine-retired').map(caseKey));
  const earlier = new Map(previous.records.map((record) => [caseKey(record), record]));
  return {
    ...next,
    records: next.records.map((record) => {
      const key = caseKey(record);
      const solved = earlier.get(key);
      return record.status === 'refused' && retired.has(key) && solved?.status === 'ok' ? solved : record;
    }),
  };
}
