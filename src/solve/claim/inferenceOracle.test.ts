import { describe, expect, it } from 'vitest';
import type { InferenceEdge, InferenceGraph, InferenceSupportRef } from './inferenceExtraction';
import {
  collectInferenceOracle,
  enumerateInferenceOracle,
  exhaustiveInference,
  InferenceOracleLimitError,
  type InferenceOracleLimits,
  type InferenceOracleResult,
} from './inferenceOracle.testSupport';

function graph(edges: readonly InferenceEdge[], namespace = {}): InferenceGraph {
  return {
    namespace,
    edges,
    // The oracle must enumerate independently from the production producer index.
    producers: () => {
      throw Error('Oracle must not consult the producer index');
    },
  };
}
const edge = (id: number, premises: number[], outputs: number[]): InferenceEdge => ({ id, premises, outputs, estimate: 0 });
const shape = (ref: InferenceSupportRef): unknown => [ref.node.inference, ref.output, ref.node.premises.map(shape)];
function bounded(result: InferenceOracleResult) {
  for (const key of ['visits', 'products', 'emissions', 'nodes', 'bytes'] as const)
    expect(result.stats[key], key).toBeLessThanOrEqual(result.limits[key]);
  expect(result.proofs).toHaveLength(result.stats.emissions);
}

// Two independent leaves followed by five binary products have 2^(2^5) ordered trees.
function doubling(): InferenceGraph {
  const edges = [edge(0, [], [0]), edge(1, [], [0])];
  for (let level = 1; level <= 5; level++) edges.push(edge(level + 1, [level - 1, level - 1], [level]));
  return graph(edges);
}

describe('independent bounded inference oracle', () => {
  it('enumerates every ordered premise combination without consulting extraction indexes', () => {
    const input = graph([edge(0, [], [0]), edge(1, [], [0]), edge(2, [0, 0], [1])]);
    const result = collectInferenceOracle(input, 1);
    expect(result.status).toBe('complete');
    expect(result.proofs.map((ref) => ref.node.premises.map((premise) => premise.node.inference))).toEqual([
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ]);
    bounded(result);
    expect(exhaustiveInference(input, 1).map(shape)).toEqual(result.proofs.map(shape));
  });

  it('streams a tiny prefix of a seven-template graph with more than four billion trees', () => {
    const input = doubling();
    expect(input.edges).toHaveLength(7);
    expect(2 ** (2 ** 5)).toBe(4_294_967_296);
    const result = collectInferenceOracle(input, 5, { emissions: 4 });
    expect(result.status).toBe('inconclusive');
    if (result.status !== 'inconclusive') throw Error('Expected a bounded prefix');
    expect(result.limit).toBe('emissions');
    expect(result.proofs).toHaveLength(4);
    expect(result.stats.nodes).toBeLessThan(1000);
    expect(result.stats.products).toBeLessThan(2000);
    expect(result.stats.bytes).toBeLessThan(200_000);
    bounded(result);
  });

  it.each(['visits', 'products', 'emissions', 'nodes', 'bytes'] as const)(
    'checks the %s cap before an unbounded product can allocate',
    (limit) => {
      const result = collectInferenceOracle(doubling(), 5, { [limit]: 0 });
      expect(result.status).toBe('inconclusive');
      if (result.status !== 'inconclusive') throw Error('Expected a resource limit');
      expect(result.limit).toBe(limit);
      bounded(result);
    },
  );

  it.each(['visits', 'products', 'emissions', 'nodes', 'bytes'] as const)(
    'retains exactly one root before the positive %s boundary stops the next one',
    (limit) => {
      const first = graph([edge(0, [], [0])]);
      const one = collectInferenceOracle(first, 0);
      const result = collectInferenceOracle(graph([...first.edges, edge(1, [], [0])]), 0, {
        [limit]: limit === 'bytes' ? one.stats.bytes : 1,
      });
      expect(result.status).toBe('inconclusive');
      if (result.status !== 'inconclusive') throw Error('Expected a resource boundary');
      expect(result.limit).toBe(limit);
      expect(result.proofs).toHaveLength(1);
      expect(result.stats.nodes).toBe(1);
      bounded(result);
    },
  );

  it('does not count a node or emission when its allocation cannot be reserved', () => {
    const result = collectInferenceOracle(graph([edge(0, [], [0])]), 0, { bytes: 0 });
    expect(result.status).toBe('inconclusive');
    expect(result.stats).toEqual({ visits: 1, products: 1, emissions: 0, nodes: 0, bytes: 0 });
  });

  it.each([
    ['templates', graph([edge(0, [], [0])]), { templates: 0 }],
    ['depth', graph([edge(0, [], [0]), edge(1, [0], [1])]), { depth: 1 }],
    ['arity', graph([edge(0, [], [0, 1])]), { arity: 1 }],
  ] as const)('reports the structural %s limit as inconclusive', (limit, input, limits) => {
    const result = collectInferenceOracle(input, limit === 'depth' ? 1 : 0, limits);
    expect(result.status).toBe('inconclusive');
    if (result.status !== 'inconclusive') throw Error('Expected a structural limit');
    expect(result.limit).toBe(limit);
    bounded(result);
  });

  it('requires draining the stream for exhaustion and rejects partial compatibility answers', () => {
    const input = graph([edge(0, [], [0]), edge(1, [], [0])]);
    const iterator = enumerateInferenceOracle(input, 0, { emissions: 1 });
    expect(iterator.next().done).toBe(false);
    const completion = iterator.next();
    expect(completion.done).toBe(true);
    expect(completion.value).toMatchObject({ status: 'inconclusive', limit: 'emissions' });
    expect(() => exhaustiveInference(input, 0, { emissions: 1 })).toThrow(InferenceOracleLimitError);
    try {
      exhaustiveInference(input, 0, { emissions: 1 });
    } catch (error) {
      expect(error).toBeInstanceOf(InferenceOracleLimitError);
      expect((error as InferenceOracleLimitError).result.proofs).toHaveLength(1);
    }
  });

  it('retains co-output slots and concrete template identity in one common namespace', () => {
    const input = graph([edge(0, [], [0, 1]), edge(1, [0, 1], [2])]);
    const result = collectInferenceOracle(input, 2);
    expect(result.status).toBe('complete');
    expect(result.proofs).toHaveLength(1);
    const root = result.proofs[0];
    expect(root.node.premises.map((premise) => premise.output)).toEqual([0, 1]);
    for (const ref of [root, ...root.node.premises]) {
      expect(ref.node.namespace).toBe(input.namespace);
      expect(ref.node.edge).toBe(input.edges[ref.node.inference]);
    }
  });

  it('preserves equal-numbered divergent templates instead of equating their identities', () => {
    const left = graph([edge(0, [], [0])]),
      right = graph([edge(0, [], [0])]);
    const a = exhaustiveInference(left, 0)[0],
      b = exhaustiveInference(right, 0)[0];
    expect(a.node.inference).toBe(b.node.inference);
    expect(a.node.edge).not.toBe(b.node.edge);
    expect(a.node.namespace).not.toBe(b.node.namespace);
  });

  it('rejects unsupported and co-output ancestry cycles while retaining independent base proofs', () => {
    const cycle = [edge(0, [1], [0]), edge(1, [0], [1])];
    expect(exhaustiveInference(graph(cycle), 0)).toEqual([]);
    const supported = collectInferenceOracle(graph([...cycle, edge(2, [], [1])]), 0);
    expect(supported.status).toBe('complete');
    expect(supported.proofs.map(shape)).toEqual([[0, 0, [[2, 0, []]]]]);
    // The first edge also emits the ancestor fact 2, so it cannot establish premise 0.
    const coOutputCycle = graph([edge(0, [0], [2]), edge(1, [], [0, 2])]);
    expect(exhaustiveInference(coOutputCycle, 2).map(shape)).toEqual([[1, 1, []]]);
  });

  it('distinguishes complete absence from resource exhaustion and validates caller caps', () => {
    const result = collectInferenceOracle(graph([]), 99);
    expect(result).toMatchObject({ status: 'complete', proofs: [] });
    for (const invalid of [-1, Number.NaN, Number.POSITIVE_INFINITY, 0.5, Number.MAX_SAFE_INTEGER + 1])
      expect(() => collectInferenceOracle(graph([]), 0, { products: invalid })).toThrow('Invalid oracle limit');
    for (const limits of [
      { templates: 25 },
      { depth: 25 },
      { arity: 65 },
      { visits: 200_001 },
      { products: 200_001 },
      { emissions: 4097 },
      { nodes: 65_537 },
      { bytes: 8 * 1024 * 1024 + 1 },
    ] satisfies Partial<InferenceOracleLimits>[])
      expect(() => collectInferenceOracle(graph([]), 0, limits)).toThrow('Oracle limit exceeds the tiny envelope');
  });
});
