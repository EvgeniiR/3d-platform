/** One search-local append index; captures never share mutable buckets with later generations. */
import { factShape } from './factShape';
import { compare, factKey, immutable, stableKey } from './identity';
import type { FactEntry, FactRevision, ProposalWorkPhase } from './types';

type Spend = (phase?: ProposalWorkPhase) => boolean;
const EMPTY: readonly FactEntry[] = Object.freeze([]);
/** Index of the first entry whose key sorts after `key`: buckets stay key-ordered, so no capture re-sorts. */
function insertionPoint(bucket: readonly FactEntry[], key: string): number {
  let low = 0,
    high = bucket.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (compare(bucket[middle].key, key) <= 0) low = middle + 1;
    else high = middle;
  }
  return low;
}
/** k-way merge of key-ordered, pairwise disjoint buckets: one charge per published entry. */
function merged(lists: readonly (readonly FactEntry[])[], spend: Spend): readonly FactEntry[] | null {
  if (!lists.length) return EMPTY;
  if (lists.length === 1) {
    for (let i = 0; i < lists[0].length; i++) if (!spend('selection')) return null;
    return lists[0];
  }
  const heads = lists.map(() => 0);
  const heap = lists.flatMap((list, index) => (list.length ? [index] : []));
  const less = (first: number, second: number) => compare(lists[first][heads[first]].key, lists[second][heads[second]].key) < 0;
  const siftDown = (start: number) => {
    const bucket = heap[start];
    let at = start;
    while (2 * at + 1 < heap.length) {
      let child = 2 * at + 1;
      if (child + 1 < heap.length && less(heap[child + 1], heap[child])) child++;
      if (!less(heap[child], bucket)) break;
      heap[at] = heap[child];
      at = child;
    }
    heap[at] = bucket;
  };
  // One head per nonempty bucket: O(k) heapification, then O(log k) comparisons per entry.
  // Capture registration and each emitted entry retain their existing budget charges.
  for (let at = Math.floor(heap.length / 2) - 1; at >= 0; at--) siftDown(at);
  const result: FactEntry[] = [];
  while (heap.length) {
    if (!spend('selection')) return null;
    const bucket = heap[0];
    result.push(lists[bucket][heads[bucket]++]);
    if (heads[bucket] === lists[bucket].length) {
      const last = heap.pop()!;
      if (heap.length) heap[0] = last;
    }
    if (heap.length) siftDown(0);
  }
  return Object.freeze(result);
}

export function createFactIndex() {
  const entries = new Map<string, FactEntry>();
  /** Every entry in key order, kept by binary insertion on append. */
  const ordered: FactEntry[] = [];
  /** How many entries the last successful wildcard capture covered. */
  let captured = 0;
  const keyedSlices = new WeakMap<readonly FactEntry[], ReadonlyMap<string, FactEntry>>();
  const shapedSlices = new WeakMap<readonly FactEntry[], ReadonlyMap<string, readonly FactEntry[]>>();
  const buckets = new Map<string, readonly FactEntry[]>();
  const versions = new Map<string, number>();
  /** Appends per claim kind: a kind slice is current while none of its kinds has changed. */
  const kindVersions = new Map<string, number>();
  const captures = new Map<string, { readonly versions: string; readonly facts: readonly FactEntry[] }>();
  let epoch = 0;
  let revision: FactRevision = immutable({ added: [] });
  return {
    /** Atomic publication: a failed spend leaves entries, buckets, versions and revision unchanged. */
    append(added: readonly FactEntry[], spend: Spend): boolean {
      const staged = new Map<string, FactEntry[]>(),
        fresh: FactEntry[] = [];
      const seen = new Set<string>();
      for (const entry of added) {
        if (!spend('index')) return false;
        if (entry.key !== factKey(entry.claim)) throw new Error('Fact index key mismatch');
        if (entries.has(entry.key) || seen.has(entry.key)) continue;
        seen.add(entry.key);
        const owned = immutable(entry),
          shape = factShape(entry.claim);
        let group = staged.get(shape);
        if (!group) {
          group = [];
          for (const old of buckets.get(shape) ?? []) {
            if (!spend('index')) return false;
            group.push(old);
          }
          staged.set(shape, group);
        }
        group.splice(insertionPoint(group, owned.key), 0, owned);
        fresh.push(owned);
      }
      for (const [shape, group] of staged) {
        buckets.set(shape, Object.freeze(group));
        versions.set(shape, (versions.get(shape) ?? 0) + 1);
      }
      for (const entry of fresh) {
        kindVersions.set(entry.claim.kind, (kindVersions.get(entry.claim.kind) ?? 0) + 1);
        entries.set(entry.key, entry);
        ordered.splice(insertionPoint(ordered, entry.key), 0, entry);
      }
      if (fresh.length) {
        epoch++;
        revision = immutable({ previous: revision, added: fresh });
      }
      return true;
    },
    /**
     * The facts of the given claim kinds in key order. A reader that scans the slice pays for the scan itself, so the
     * capture is charged only for entries that joined the slice since its previous capture (as the all-facts capture is).
     */
    captureKinds(kinds: readonly string[], spend: Spend): readonly FactEntry[] | null {
      if (!spend('selection')) return null;
      const sorted = [...new Set(kinds)].sort(compare),
        key = `kinds:${stableKey(sorted)}`,
        stamp = sorted.map((kind) => kindVersions.get(kind) ?? 0).join(','),
        cached = captures.get(key);
      if (cached?.versions === stamp) return cached.facts;
      const wanted = new Set(sorted),
        facts = Object.freeze(ordered.filter((entry) => wanted.has(entry.claim.kind)));
      for (let i = cached?.facts.length ?? 0; i < facts.length; i++) if (!spend('selection')) return null;
      keyedSlices.set(facts, new Map(facts.map((entry) => [entry.key, entry])));
      captures.set(key, { versions: stamp, facts });
      return facts;
    },
    /** Undefined selects all facts for a conservative raw proposer; [] selects the empty slice. */
    capture(shapes: readonly string[] | undefined, spend: Spend): readonly FactEntry[] | null {
      if (!spend('selection')) return null;
      const key = shapes === undefined ? '*' : stableKey(shapes),
        current: number[] = [],
        groups: (readonly FactEntry[])[] = [];
      const selectedBuckets = new Set<readonly FactEntry[]>();
      if (shapes === undefined) current.push(epoch);
      else
        for (const shape of shapes) {
          if (!spend('selection')) return null;
          current.push(versions.get(shape) ?? 0);
          // Equal shapes name one bucket; every entry lives in exactly one bucket.
          const bucket = buckets.get(shape) ?? EMPTY;
          if (!selectedBuckets.has(bucket)) {
            selectedBuckets.add(bucket);
            groups.push(bucket);
          }
        }
      const stamp = current.join(',');
      const cached = captures.get(key);
      if (cached?.versions === stamp) return cached.facts;
      let facts: readonly FactEntry[] | null;
      if (shapes === undefined) {
        // The copy is amortized against the paid scan of the legacy proposer that reads the slice.
        for (let i = captured; i < ordered.length; i++) if (!spend('selection')) return null;
        facts = Object.freeze(ordered.slice());
        captured = ordered.length;
      } else facts = merged(groups, spend);
      if (!facts) return null;
      if (!keyedSlices.has(facts)) keyedSlices.set(facts, new Map(facts.map((entry) => [entry.key, entry])));
      if (!shapedSlices.has(facts)) {
        // Publication already pays for the slice. Copy only the bucket directory;
        // immutable bucket arrays remain exact even after a later append replaces them.
        const selected = new Map<string, readonly FactEntry[]>();
        for (const shape of shapes ?? buckets.keys()) {
          const bucket = buckets.get(shape);
          if (bucket?.length) selected.set(shape, bucket);
        }
        shapedSlices.set(facts, selected);
      }
      captures.set(key, { versions: stamp, facts });
      return facts;
    },
    /** Key lookup over exactly a slice this index published; its construction was paid by the capture. */
    keyed(facts: readonly FactEntry[]): ReadonlyMap<string, FactEntry> | undefined {
      return keyedSlices.get(facts);
    },
    shaped(facts: readonly FactEntry[]): ReadonlyMap<string, readonly FactEntry[]> | undefined {
      return shapedSlices.get(facts);
    },
    get revision(): FactRevision {
      return revision;
    },
  };
}
