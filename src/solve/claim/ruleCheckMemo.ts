/** Bounded request-local reuse of pure hypothesis checks; never a substitute for public replay. */
import { observePhase } from '../observation';
import { immutable, stableKey } from './identity';
import { proofContext } from './policy';
import type { Claim, ProofContext, ProofSnapshot, RuleBinding, RuleRegistry, RuleResult, RuleSpec } from './types';

export interface RuleCheckMemo {
  check(
    snapshot: ProofSnapshot,
    context: ProofContext,
    rule: RuleSpec,
    binding: RuleBinding,
    premises: readonly Claim[],
  ): RuleResult | null;
  /** Retained bytes are UTF-16 serialized content weight, not attributed JavaScript heap. */
  statistics(): { hits: number; misses: number; evictions: number; retained: number; retainedBytes: number };
}

/** The scope seals method/curriculum and registered checks. Complete snapshot content keys sources and definitions. */
export function createRuleCheckMemo(registry: RuleRegistry, context: ProofContext, capacity = 256, byteLimit = 1_048_576): RuleCheckMemo {
  if (!Number.isSafeInteger(capacity) || capacity < 0 || !Number.isSafeInteger(byteLimit) || byteLimit < 0)
    throw Error('Invalid rule-check cache bound');
  const registered = new Map(registry.map((rule) => [rule.id, { ...rule }]));
  const contextKey = stableKey(proofContext(context));
  const snapshots = new Map<string, { id: number; bytes: number }>();
  const entries = new Map<string, { value: RuleResult | null; bytes: number }>();
  let sequence = 0,
    snapshotBytes = 0,
    entryBytes = 0,
    hits = 0,
    misses = 0,
    evictions = 0;
  return {
    check(snapshot, currentContext, rule, binding, premises) {
      const original = registered.get(rule.id);
      const compatible =
        original?.check === rule.check &&
        original.revision === rule.revision &&
        original.cost === rule.cost &&
        original.chapter === rule.chapter &&
        original.family === rule.family &&
        original.print === rule.print &&
        stableKey(currentContext) === contextKey;
      const snapshotKey = stableKey(snapshot),
        bytes = snapshotKey.length * 2;
      let namespace = snapshots.get(snapshotKey);
      if (compatible && capacity && bytes <= byteLimit / 2 && !namespace) {
        while (snapshots.size >= 8 || snapshotBytes + bytes > byteLimit / 2) {
          const oldest = snapshots.keys().next().value!;
          snapshotBytes -= snapshots.get(oldest)!.bytes;
          snapshots.delete(oldest);
          evictions++;
        }
        namespace = { id: sequence++, bytes };
        snapshots.set(snapshotKey, namespace);
        snapshotBytes += bytes;
      }
      const key = compatible && namespace ? stableKey([namespace.id, rule.id, rule.revision, binding, premises]) : undefined;
      const known = key === undefined ? undefined : entries.get(key);
      if (known) {
        hits++;
        entries.delete(key!);
        entries.set(key!, known);
        return known.value;
      }
      misses++;
      const value = immutable(observePhase('rule-check', () => rule.check(snapshot, binding, premises)));
      const weight = key === undefined ? 0 : (key.length + stableKey(value).length) * 2;
      if (key !== undefined && capacity && weight <= byteLimit / 2) {
        while (entries.size >= capacity || entryBytes + weight > byteLimit / 2) {
          const oldest = entries.keys().next().value!;
          entryBytes -= entries.get(oldest)!.bytes;
          entries.delete(oldest);
          evictions++;
        }
        entries.set(key, { value, bytes: weight });
        entryBytes += weight;
      }
      return value;
    },
    statistics: () => ({ hits, misses, evictions, retained: entries.size, retainedBytes: snapshotBytes + entryBytes }),
  };
}
