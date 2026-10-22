/** Bounded exact sharing of completed supports; saturation changes reuse, never the candidate domain. */
import type { InferenceEdge, InferenceSupport, InferenceSupportRef } from './inferenceExtraction';
import { immutable, isImmutableData } from './identity';

export interface SupportInterningLimits {
  readonly nodes: number;
  readonly premiseLinks: number;
  readonly keyBytes: number;
  readonly roots: number;
}
export const SUPPORT_INTERNING_LIMITS: SupportInterningLimits = Object.freeze({
  nodes: 4096,
  premiseLinks: 32768,
  keyBytes: 1024 * 1024,
  roots: 4096,
});
export interface SupportInterningStats {
  lookups: number;
  premiseVisits: number;
  rootLookups: number;
  hits: number;
  bypasses: number;
  duplicateRoots: number;
  rootBypasses: number;
  /** A retention ceiling is reached; completed supports still pass through uncached. */
  saturated: boolean;
  retainedNodes: number;
  retainedPremiseLinks: number;
  /** UTF-16 content weight of retained keys, excluding JavaScript object/Map overhead. */
  retainedKeyBytes: number;
  retainedRoots: number;
}
export const supportInterningStats = (): SupportInterningStats => ({
  lookups: 0,
  premiseVisits: 0,
  rootLookups: 0,
  hits: 0,
  bypasses: 0,
  duplicateRoots: 0,
  rootBypasses: 0,
  saturated: false,
  retainedNodes: 0,
  retainedPremiseLinks: 0,
  retainedKeyBytes: 0,
  retainedRoots: 0,
});

/**
 * The caller supplies completed children and charges each inspected node/reference and root lookup.
 * Template object identity matters: diverging workspace forks can reuse the same local edge number.
 * Only nodes whose children are retained enter the cache, so its strong dependency closure is bounded too.
 */
export function createSupportInterner(
  namespace: object,
  stats: SupportInterningStats,
  limits: SupportInterningLimits = SUPPORT_INTERNING_LIMITS,
) {
  for (const limit of Object.values(limits)) if (!Number.isSafeInteger(limit) || limit < 0) throw Error('Invalid support cache limit');
  const templates = new Map<InferenceEdge, Map<string, InferenceSupport>>();
  const ids = new WeakMap<InferenceSupport, number>();
  const roots = new WeakMap<InferenceSupport, Set<number>>();
  const ownedNamespace = isImmutableData(namespace);
  const fresh = (edge: InferenceEdge, premises: readonly InferenceSupportRef[], owned: boolean): InferenceSupport =>
    owned
      ? immutable({
          namespace,
          edge,
          inference: edge.id,
          premises: premises.map(({ node, output }) => ({ node, output })),
        })
      : Object.freeze({
          namespace,
          edge,
          inference: edge.id,
          premises: Object.freeze(premises.map((ref) => Object.freeze({ node: ref.node, output: ref.output }))),
        });
  return {
    intern(edge: InferenceEdge, premises: readonly InferenceSupportRef[]): InferenceSupport {
      stats.lookups++;
      if (premises.length !== edge.premises.length) throw Error('Incomplete inference support');
      const parts: string[] = [];
      let keyBytes = 0;
      let cacheable = true;
      let owned = ownedNamespace && isImmutableData(edge);
      for (const ref of premises) {
        stats.premiseVisits++;
        if (ref.node.namespace !== namespace) throw Error('Foreign inference support');
        // Fold ownership into the paid reference visit; immutable() then copies only the new wrapper.
        if (owned && !isImmutableData(ref.node)) owned = false;
        if (!cacheable) continue;
        const id = ids.get(ref.node);
        // Never retain a parent that would hide unaccounted, uncached descendants.
        if (id === undefined) {
          cacheable = false;
          continue;
        }
        const part = `${id}:${ref.output}`;
        keyBytes += 2 * (part.length + (parts.length ? 1 : 0));
        if (keyBytes > limits.keyBytes) {
          stats.saturated = true;
          cacheable = false;
          continue;
        }
        parts.push(part);
      }
      if (!cacheable) {
        stats.bypasses++;
        return fresh(edge, premises, owned);
      }
      const key = parts.join(',');
      const previous = templates.get(edge)?.get(key);
      if (previous) {
        stats.hits++;
        return previous;
      }
      const node = fresh(edge, premises, owned);
      if (
        stats.retainedNodes >= limits.nodes ||
        stats.retainedPremiseLinks + premises.length > limits.premiseLinks ||
        stats.retainedKeyBytes + keyBytes > limits.keyBytes
      ) {
        stats.saturated = true;
        stats.bypasses++;
        return node;
      }
      const entries = templates.get(edge) ?? new Map<string, InferenceSupport>();
      entries.set(key, node);
      templates.set(edge, entries);
      ids.set(node, ++stats.retainedNodes);
      stats.retainedPremiseLinks += premises.length;
      stats.retainedKeyBytes += keyBytes;
      return node;
    },
    /** Returns true only for an exactly identical retained root reference, including its output slot. */
    seenRoot(ref: InferenceSupportRef): boolean {
      stats.rootLookups++;
      const outputs = roots.get(ref.node);
      if (outputs?.has(ref.output)) {
        stats.duplicateRoots++;
        return true;
      }
      if (!ids.has(ref.node)) {
        stats.rootBypasses++;
        return false;
      }
      if (stats.retainedRoots >= limits.roots) {
        stats.saturated = true;
        stats.rootBypasses++;
        return false;
      }
      const retained = outputs ?? new Set<number>();
      retained.add(ref.output);
      roots.set(ref.node, retained);
      stats.retainedRoots++;
      return false;
    },
  };
}
