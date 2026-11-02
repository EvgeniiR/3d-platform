import { expect, it } from 'vitest';
import { immutable } from './identity';
import type { InferenceEdge, InferenceGraph } from './inferenceExtraction';
import { createLiveInferenceExtraction } from './liveInferenceExtraction';

function graph(records: readonly Omit<InferenceEdge, 'id'>[]): InferenceGraph {
  const edges = immutable(records.map((record, id) => ({ ...record, id })));
  return {
    namespace: immutable({}),
    edges,
    producers: (fact) =>
      edges.flatMap((edge) => edge.outputs.flatMap((output, slot) => (output === fact ? [{ inference: edge.id, output: slot }] : []))),
  };
}
function extract(input: InferenceGraph, root: number) {
  const cursor = createLiveInferenceExtraction(input, () => [root], { depth: 8, limits: { work: 1024 } });
  cursor.close();
  const proofs = [];
  for (;;) {
    const next = cursor.advance(16);
    if (next.support) proofs.push(next.support);
    if (next.status === 'exhausted') return { proofs, stats: cursor.diagnostics().stats, status: next.status };
    if (next.status === 'resource' || next.status === 'waiting') throw Error(`Closed extraction ${next.status}`);
  }
}

it('retains a valid full repeated cooutput bundle in the ordinary acyclic language', () => {
  const input = graph([
    { premises: [], outputs: [0, 1], estimate: 0 },
    { premises: [0], outputs: [1, 2], estimate: 1 },
  ]);
  const result = extract(input, 2);
  expect(result.proofs).toHaveLength(1);
  expect(result.proofs[0]!.node.edge.outputs).toEqual([1, 2]);
  expect(result.proofs[0]!.node.premises[0].node.edge.outputs).toEqual([0, 1]);
  expect(result.status).toBe('exhausted');
});

it('terminates nonnegative ordering through zero-cost cycles while retaining independent producers and repeated ports', () => {
  const input = graph([
    { premises: [], outputs: [0], estimate: 0 },
    { premises: [0], outputs: [1], estimate: 0 },
    { premises: [1], outputs: [0], estimate: 0 },
    { premises: [], outputs: [0], estimate: 1 },
    { premises: [1, 1], outputs: [2], estimate: 1 },
  ]);
  const result = extract(input, 2);
  expect(result.stats.work).toBeLessThan(1024);
  expect(result.status).toBe('exhausted');
  expect(result.proofs.length).toBeGreaterThan(1);
  expect(result.proofs.every((support) => support!.node.premises.length === 2)).toBe(true);
  expect(result.proofs.some((support) => support!.node.premises[0].node !== support!.node.premises[1].node)).toBe(true);
});
