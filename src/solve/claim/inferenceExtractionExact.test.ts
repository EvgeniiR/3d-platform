import { describe, expect, it } from 'vitest';
import {
  createExactExtractionCursor,
  EXACT_EXTRACTION_LIMITS,
  type ExactExtractionCursor,
  type ExactExtractionLimits,
  type InferenceGraph,
  type InferenceSupportRef,
} from './inferenceExtraction';
import { immutable, stableKey } from './identity';
import { collectInferenceOracle } from './inferenceOracle.testSupport';
import { nativeTetrahedronAlternatives, nativeBoxAlternatives } from './episodeNativeAlternatives.testSupport';

const graph = (rows: readonly (readonly [readonly number[], readonly number[]])[]): InferenceGraph => ({
  namespace: immutable({}),
  edges: immutable(rows.map(([premises, outputs], id) => ({ id, premises, outputs, estimate: 0 }))),
  producers() {
    throw Error('Exact extraction captures its own index');
  },
});
const key = (ref: InferenceSupportRef): string => stableKey([ref.node.inference, ref.output, ref.node.premises.map(key)]);
function drain(cursor: ExactExtractionCursor, supply = 64) {
  const supports: InferenceSupportRef[] = [];
  for (let i = 0; i < 500_000; i++) {
    const next = cursor.advance(supply);
    if (next.support) supports.push(next.support);
    if (next.completion.status !== 'running') return { supports, completion: next.completion };
  }
  throw Error('Test cursor did not terminate');
}
function parity(input: InferenceGraph, fact: number, depth = 24, supply = 64) {
  const oracle = collectInferenceOracle(input, fact, { depth });
  expect(oracle.status).toBe('complete');
  const actual = drain(createExactExtractionCursor({ graph: input, roots: [{ fact }], depth }), supply);
  expect(actual.completion.status).toBe(oracle.proofs.length ? 'complete' : 'exhausted');
  expect(new Set(actual.supports.map(key))).toEqual(new Set(oracle.proofs.map(key)));
  return actual;
}

describe('exact concrete extraction cursor', () => {
  it.each([1, 2, 7, 64])('preserves complete repeated-instance sets under supply %s', (supply) => {
    const input = graph([
      [[], [0]],
      [[], [0]],
      [[0], [1]],
      [[1], [2]],
      [[1], [3]],
      [[2, 3], [4]],
    ]);
    const result = parity(input, 4, 24, supply);
    expect(result.supports).toHaveLength(4);
    for (const ref of result.supports) expect(ref.node.namespace).toBe(input.namespace);
  });
  it('preserves repeated roles, shared cooutputs and nonzero root slots', () => {
    const input = graph([
      [[], [0, 1]],
      [
        [0, 1, 0],
        [2, 3],
      ],
    ]);
    const result = parity(input, 3);
    expect(result.supports[0].output).toBe(1);
    expect(result.supports[0].node.premises.map((ref) => ref.output)).toEqual([0, 1, 0]);
    expect(result.supports[0].node.premises[0].node).toBe(result.supports[0].node.premises[1].node);
    const selected = drain(
      createExactExtractionCursor({ graph: input, roots: [{ fact: 3, producers: [{ inference: 1, output: 1 }] }], depth: 24 }),
    );
    expect(selected.supports.map(key)).toEqual(result.supports.map(key));
  });
  it('keeps all cooutput ancestry and explicit depth exclusions consumer-local', () => {
    parity(
      graph([
        [[1], [0]],
        [[0], [1]],
      ]),
      0,
    );
    parity(
      graph([
        [[1], [0]],
        [[0], [1]],
        [[], [1]],
      ]),
      0,
    );
    parity(
      graph([
        [[0], [2]],
        [[], [0, 2]],
      ]),
      2,
    );
    const input = graph([
      [[], [0]],
      [[0], [1]],
      [[0, 1], [2]],
    ]);
    const short = drain(createExactExtractionCursor({ graph: input, roots: [{ fact: 2 }], depth: 2 }));
    expect(short.completion.status).toBe('exhausted');
    expect(collectInferenceOracle(input, 2, { depth: 2 }).status).toBe('inconclusive');
    expect(short.completion.stats.depthExcluded).toBeGreaterThan(0);
    expect(short.supports).toHaveLength(0);
    expect(parity(input, 2, 3).supports).toHaveLength(1);
  });
  it('matches every original native tetrahedron alternative beyond R1 occurrence12', () => {
    const native = nativeTetrahedronAlternatives();
    const result = parity(native.workspace, native.manifest.rootFact);
    expect(result.supports).toHaveLength(2);
    const certificates = result.supports.map((ref) => native.workspace.materialize(ref));
    expect(certificates.map(({ candidate }) => candidate.applications.length)).toEqual([16, 16]);
    expect(new Set(certificates.map(({ candidate }) => candidate.root.app))).toEqual(
      new Set([
        native.workspace.materialize(native.canonical).candidate.root.app,
        native.workspace.materialize(native.alternative).candidate.root.app,
      ]),
    );
  });
  it.each(Object.keys(EXACT_EXTRACTION_LIMITS) as (keyof ExactExtractionLimits)[])(
    'stops explicitly before zero %s allocation/work',
    (limit) => {
      const result = drain(
        createExactExtractionCursor(
          {
            graph: graph([
              [[], [0]],
              [[], [0]],
            ]),
            roots: [{ fact: 0 }],
            depth: 24,
          },
          { [limit]: 0 },
        ),
      );
      expect(result.completion.status).toBe('inconclusive');
      if (result.completion.status !== 'inconclusive') throw Error('Expected cap');
      expect(result.completion.reason).toBe(limit);
      expect(result.completion.stats[limit]).toBe(0);
    },
  );
  it('retains one emitted root at the positive boundary and never reports a prefix complete', () => {
    const input = graph([
      [[], [0]],
      [[], [0]],
    ]);
    const result = drain(createExactExtractionCursor({ graph: input, roots: [{ fact: 0 }], depth: 24 }, { emissions: 1 }));
    expect(result.supports).toHaveLength(1);
    expect(result.completion.status).toBe('inconclusive');
    expect(result.completion.stats.emissions).toBe(1);
  });
  it.each(['work', 'choices', 'states', 'records', 'bytes'] as const)('retains the first root at the positive %s boundary', (limit) => {
    const input = graph([
      [[], [0]],
      [[0], [1]],
      [[0], [1]],
    ]);
    const first = createExactExtractionCursor({ graph: input, roots: [{ fact: 1 }], depth: 24 });
    let value = first.advance(1);
    while (!value.support) value = first.advance(1);
    const bound = value.completion.stats[limit];
    first.cancel();
    const actual = drain(createExactExtractionCursor({ graph: input, roots: [{ fact: 1 }], depth: 24 }, { [limit]: bound }));
    expect(actual.supports).toHaveLength(1);
    expect(actual.completion.status).toBe('inconclusive');
    if (actual.completion.status !== 'inconclusive') throw Error('Expected positive boundary');
    expect(actual.completion.reason).toBe(limit);
    expect(actual.completion.stats[limit]).toBeLessThanOrEqual(bound);
  });
  it('bounds repeated-premise doubling before expanding its occurrence tree', () => {
    const rows: [number[], number[]][] = [
      [[], [0]],
      [[], [0]],
    ];
    for (let i = 1; i <= 5; i++) rows.push([[i - 1, i - 1], [i]]);
    const result = drain(createExactExtractionCursor({ graph: graph(rows), roots: [{ fact: 5 }], depth: 24 }, { emissions: 4 }));
    expect(result.supports).toHaveLength(4);
    expect(result.completion.status).toBe('inconclusive');
    expect(result.completion.stats.bytes).toBeLessThan(100_000);
  });
  it('keeps early stop pending and cancellation inconclusive', () => {
    const cursor = createExactExtractionCursor({ graph: graph([[[], [0]]]), roots: [{ fact: 0 }], depth: 24 });
    cursor.advance(1);
    expect(cursor.completion().status).toBe('running');
    expect(cursor.cancel().status).toBe('inconclusive');
    expect(cursor.advance().completion.status).toBe('inconclusive');
  });
  it('rejects changed graph views, foreign mutable templates and unsupported arity without a no-proof result', () => {
    const input = graph([[[], [0]]]);
    const cursor = createExactExtractionCursor({ graph: input, roots: [{ fact: 0 }], depth: 24 });
    (input as { edges: typeof input.edges }).edges = immutable([...input.edges]);
    expect(cursor.completion().status).toBe('unsupported');
    expect(cursor.advance().completion.status).toBe('unsupported');
    const mutable = { ...graph([[[], [0]]]), edges: Object.freeze([{ id: 0, premises: [], outputs: [0], estimate: 0 }]) };
    expect(drain(createExactExtractionCursor({ graph: mutable, roots: [{ fact: 0 }], depth: 24 })).completion.status).toBe('unsupported');
    const box = nativeBoxAlternatives();
    expect(
      drain(createExactExtractionCursor({ graph: box.workspace, roots: [{ fact: box.manifest.rootFact }], depth: 24 })).completion.status,
    ).toBe('unsupported');
    expect(collectInferenceOracle(box.workspace, box.manifest.rootFact).status).toBe('inconclusive');
  });
  it('rejects malformed root selectors and repeated semantic output slots', () => {
    expect(
      drain(
        createExactExtractionCursor({
          graph: graph([[[], [0]]]),
          roots: [{ fact: 0, producers: [{ inference: 0, output: 1 }] }],
          depth: 24,
        }),
      ).completion.status,
    ).toBe('unsupported');
    expect(drain(createExactExtractionCursor({ graph: graph([[[], [0, 0]]]), roots: [{ fact: 0 }], depth: 24 })).completion.status).toBe(
      'unsupported',
    );
    for (const value of [-1, 0.5, Infinity, EXACT_EXTRACTION_LIMITS.work + 1])
      expect(() => createExactExtractionCursor({ graph: graph([]), roots: [], depth: 24 }, { work: value })).toThrow(
        'Invalid exact extraction limit',
      );
  });
});
