/**
 * The refusals a wave declares. A method that answers a task by restating what the figure gives is made honest by
 * refusing it; the ratchet accepts that loss of support only for the cases named here, each with the reason it is right.
 */
import { caseKey } from './scorer';

export const REFUSAL_TAGS = ['honest-method', 'off-scope'] as const;
export type RefusalTag = (typeof REFUSAL_TAGS)[number];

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
