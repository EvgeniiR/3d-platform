/** Independent tiny-graph enumeration; products stream instead of allocating Cartesian powers. */
import type { InferenceEdge, InferenceGraph, InferenceSupportRef } from './inferenceExtraction';

export interface InferenceOracleLimits {
  readonly templates: number;
  /** Candidate edge inspections, including unsuccessful producers. */
  readonly visits: number;
  /** Premise-iterator advances and completed tuples, including failed choices. */
  readonly products: number;
  readonly emissions: number;
  /** All support nodes allocated during the run, not only retained roots. */
  readonly nodes: number;
  /** Cumulative structural allocation weight; excludes borrowed input and VM overhead. */
  readonly bytes: number;
  readonly depth: number;
  readonly arity: number;
}
export type InferenceOracleLimit = keyof InferenceOracleLimits;
export interface InferenceOracleStats {
  readonly visits: number;
  readonly products: number;
  readonly emissions: number;
  readonly nodes: number;
  readonly bytes: number;
}
export type InferenceOracleCompletion = {
  readonly limits: InferenceOracleLimits;
  readonly stats: InferenceOracleStats;
} & ({ readonly status: 'complete' } | { readonly status: 'inconclusive'; readonly limit: InferenceOracleLimit });
export type InferenceOracleResult = InferenceOracleCompletion & { readonly proofs: InferenceSupportRef[] };

const DEFAULT_LIMITS: InferenceOracleLimits = Object.freeze({
  templates: 24,
  visits: 200_000,
  products: 200_000,
  emissions: 4096,
  nodes: 65_536,
  bytes: 8 * 1024 * 1024,
  depth: 24,
  arity: 64,
});
// Fixed conservative content charges, not a claim about a JavaScript engine's object layout.
const ARRAY_BYTES = 24;
const SLOT_BYTES = 8;
const NODE_BYTES = 48;
const REFERENCE_BYTES = 16;
const SET_BYTES = 32;
const SET_ENTRY_BYTES = 16;
const ITERATOR_BYTES = 64;
const EMPTY_FACTS: ReadonlySet<number> = new Set();
const EMPTY_PREMISES: readonly InferenceSupportRef[] = Object.freeze([]);

class LimitReached {
  constructor(readonly limit: InferenceOracleLimit) {}
}
function oracleLimits(overrides: Partial<InferenceOracleLimits>): InferenceOracleLimits {
  const limits = { ...DEFAULT_LIMITS, ...overrides };
  for (const value of Object.values(limits)) if (!Number.isSafeInteger(value) || value < 0) throw Error('Invalid oracle limit');
  // Overrides may tighten the tiny envelope, never turn the test helper into an unrestricted solver.
  for (const key of Object.keys(DEFAULT_LIMITS) as InferenceOracleLimit[])
    if (limits[key] > DEFAULT_LIMITS[key]) throw Error('Oracle limit exceeds the tiny envelope');
  return Object.freeze(limits);
}

/**
 * Drain the iterator to obtain its typed completion. A yielded prefix or an early consumer stop
 * never establishes exhaustion. The graph is borrowed read-only, and its producer index is not used.
 * All variable-sized search allocations are reserved before construction. Byte accounting is
 * cumulative, so retaining every emitted root is bounded too; it is not a VM heap measurement.
 */
export function enumerateInferenceOracle(
  graph: InferenceGraph,
  fact: number,
  overrides: Partial<InferenceOracleLimits> = {},
): Generator<InferenceSupportRef, InferenceOracleCompletion, void> {
  const limits = oracleLimits(overrides);
  const stats = { visits: 0, products: 0, emissions: 0, nodes: 0, bytes: 0 };
  const check = (key: keyof InferenceOracleStats, amount = 1): void => {
    if (amount > limits[key] - stats[key]) throw new LimitReached(key);
  };
  const reserve = (key: keyof InferenceOracleStats, amount = 1): void => {
    check(key, amount);
    stats[key] += amount;
  };
  const finish = (limit?: InferenceOracleLimit): InferenceOracleCompletion =>
    limit === undefined
      ? { status: 'complete', limits, stats: { ...stats } }
      : { status: 'inconclusive', limit, limits, stats: { ...stats } };

  function* emit(
    edge: InferenceEdge,
    output: number,
    premises: readonly InferenceSupportRef[],
    root: boolean,
  ): Generator<InferenceSupportRef, void, void> {
    reserve('products');
    // Check the whole allocation before charging it: a byte failure emits and allocates no node.
    const bytes = NODE_BYTES + REFERENCE_BYTES + ARRAY_BYTES + SLOT_BYTES * premises.length + (root ? SLOT_BYTES : 0);
    if (root) check('emissions');
    check('nodes');
    check('bytes', bytes);
    if (root) stats.emissions++;
    stats.nodes++;
    // A retained-root slot is reserved even if a streaming consumer does not keep that root.
    stats.bytes += bytes;
    const owned = Object.freeze(Array.from(premises));
    yield Object.freeze({
      node: Object.freeze({ namespace: graph.namespace, edge, inference: edge.id, premises: owned }),
      output,
    });
  }

  function* prove(wanted: number, forbidden: ReadonlySet<number>, depth: number): Generator<InferenceSupportRef, void, void> {
    if (depth > limits.depth) throw new LimitReached('depth');
    for (const edge of graph.edges) {
      reserve('visits');
      if (edge.premises.length > limits.arity || edge.outputs.length > limits.arity) throw new LimitReached('arity');
      const output = edge.outputs.indexOf(wanted);
      // Every co-output enters ancestry: a sibling output may not bootstrap an ancestor fact.
      if (output < 0 || edge.outputs.some((conclusion) => forbidden.has(conclusion))) continue;
      if (!edge.premises.length) {
        yield* emit(edge, output, EMPTY_PREMISES, depth === 1);
        continue;
      }
      reserve('bytes', SET_BYTES + SET_ENTRY_BYTES * (forbidden.size + edge.outputs.length));
      const active = new Set(forbidden);
      for (const conclusion of edge.outputs) active.add(conclusion);
      reserve('bytes', 2 * ARRAY_BYTES + 2 * SLOT_BYTES * edge.premises.length);
      const premises: InferenceSupportRef[] = new Array(edge.premises.length);
      const choices: (Generator<InferenceSupportRef, void, void> | undefined)[] = new Array(edge.premises.length);
      let slot = 0;
      try {
        // Iterative product traversal bounds stack depth by theorem ancestry, not premise arity.
        while (slot >= 0) {
          if (slot === edge.premises.length) {
            yield* emit(edge, output, premises, depth === 1);
            slot--;
            continue;
          }
          let iterator = choices[slot];
          if (!iterator) {
            reserve('bytes', ITERATOR_BYTES);
            iterator = prove(edge.premises[slot], active, depth + 1);
            choices[slot] = iterator;
          }
          reserve('products');
          const next = iterator.next();
          if (next.done) {
            choices[slot] = undefined;
            slot--;
          } else {
            premises[slot] = next.value;
            slot++;
          }
        }
      } finally {
        for (const iterator of choices) iterator?.return(undefined);
      }
    }
  }

  function* run(): Generator<InferenceSupportRef, InferenceOracleCompletion, void> {
    try {
      if (graph.edges.length > limits.templates) throw new LimitReached('templates');
      yield* prove(fact, EMPTY_FACTS, 1);
      return finish();
    } catch (error) {
      if (error instanceof LimitReached) return finish(error.limit);
      throw error;
    }
  }
  return run();
}

/** Collect only the bounded stream; the result must be inspected before claiming an oracle answer. */
export function collectInferenceOracle(
  graph: InferenceGraph,
  fact: number,
  limits: Partial<InferenceOracleLimits> = {},
): InferenceOracleResult {
  const iterator = enumerateInferenceOracle(graph, fact, limits);
  const proofs: InferenceSupportRef[] = [];
  for (;;) {
    const next = iterator.next();
    if (next.done) return { ...next.value, proofs };
    proofs.push(next.value);
  }
}

export class InferenceOracleLimitError extends Error {
  constructor(readonly result: Extract<InferenceOracleResult, { status: 'inconclusive' }>) {
    super(result.limit === 'templates' ? 'Oracle graph is not tiny' : `Oracle finite-instance limit: ${result.limit}`);
    this.name = 'InferenceOracleLimitError';
  }
}

/** Compatibility for existing tiny fixtures: an inconclusive prefix is never returned as exhaustive. */
export function exhaustiveInference(
  graph: InferenceGraph,
  fact: number,
  limits: Partial<InferenceOracleLimits> = {},
): InferenceSupportRef[] {
  const result = collectInferenceOracle(graph, fact, limits);
  if (result.status === 'inconclusive') throw new InferenceOracleLimitError(result);
  return result.proofs;
}
