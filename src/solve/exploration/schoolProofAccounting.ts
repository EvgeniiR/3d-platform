/**
 * The exploration's own accounting of what it retains. The browser cannot report memory reliably and an overrun
 * can end the whole tab, so a search stops by these counts, long before any real limit.
 */

/** Nodes the estimate visits at most; beyond it the value counts as the ceiling's worth of one object. */
const NODE_BUDGET = 2_000_000;
const OBJECT_OVERHEAD = 32;

/**
 * An approximate retained size in bytes of plain data: strings by length, numbers as doubles, containers by their
 * entries. Shared objects count once. It overestimates structure slightly and ignores engine-specific layout.
 */
export function approximateBytes(value: unknown, seen: Set<object> = new Set()): number {
  let bytes = 0,
    nodes = 0;
  const stack: unknown[] = [value];
  while (stack.length && nodes++ < NODE_BUDGET) {
    const item = stack.pop();
    switch (typeof item) {
      case 'string':
        bytes += 2 * item.length + 8;
        break;
      case 'number':
        bytes += 8;
        break;
      case 'bigint':
        bytes += 16 + Math.ceil(item.toString(2).length / 8);
        break;
      case 'boolean':
        bytes += 4;
        break;
      case 'object': {
        if (item === null || seen.has(item)) break;
        seen.add(item);
        bytes += OBJECT_OVERHEAD;
        if (item instanceof Map) {
          for (const [key, entry] of item) stack.push(key, entry);
        } else if (item instanceof Set) {
          for (const entry of item) stack.push(entry);
        } else if (Array.isArray(item)) {
          bytes += 8 * item.length;
          for (const entry of item) stack.push(entry);
        } else
          for (const [key, entry] of Object.entries(item)) {
            bytes += 2 * key.length + 8;
            stack.push(entry);
          }
        break;
      }
    }
  }
  return bytes;
}

/**
 * Hard ceilings of one exploration's retention, held by the session that retains the proofs and by the search that
 * feeds it. They sit far below what a worker survives; reaching one ends the search, never the session.
 */
export const RETENTION_CEILINGS = Object.freeze({
  witnesses: 48,
  macros: 2500,
  bytes: 32 * 1024 * 1024,
});
