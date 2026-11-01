/** Document and question identity share the parser's empty declared-field convention. */
import { getTaskSpec, targetDefault, type SlotValue, type TaskKind } from '../solve/types';

export function canonicalTaskSlots(kind: TaskKind, slots: Record<string, SlotValue>): Record<string, SlotValue> {
  return { ...Object.fromEntries(getTaskSpec(kind).slots.map(({ key }) => [key, []])), ...slots };
}

/** Legacy sq1 writers could omit empty default-target fields; no other content is equivalent. */
export function legacyTaskSlotSpellings(kind: TaskKind, slots: Record<string, SlotValue>): Record<string, SlotValue>[] {
  let spellings = [canonicalTaskSlots(kind, slots)];
  for (const spec of getTaskSpec(kind).slots) {
    const value = slots[spec.key];
    if (spec.target === undefined || targetDefault(spec) === null || (value !== undefined && (!Array.isArray(value) || value.length !== 0)))
      continue;
    spellings = spellings.flatMap((spelling) => {
      const omitted = { ...spelling };
      delete omitted[spec.key];
      return [spelling, omitted];
    });
  }
  return spellings;
}
