import { expect, it } from 'vitest';
import { immutable } from './identity';
import { extractInference, extractionStats, type InferenceEdge, type InferenceGraph, type ExtractionOptions } from './inferenceExtraction';

function graph(records: readonly Omit<InferenceEdge, 'id'>[]): InferenceGraph {
  const edges = immutable(records.map((record, id) => ({ ...record, id })));
  return {
    namespace: immutable({}),
    edges,
    producers: (fact) =>
      edges.flatMap((edge) => edge.outputs.flatMap((output, slot) => (output === fact ? [{ inference: edge.id, output: slot }] : []))),
  };
}
function extract(input: InferenceGraph, root: number, language?: ExtractionOptions['language']) {
  const stats = extractionStats();
  let work = 0;
  const proofs = [...extractInference(input, [root], { language, queueLimit: 256, depth: 8, spend: () => ++work <= 1024, stats })].filter(
    Boolean,
  );
  return { proofs, stats, work };
}

it('retains a valid full repeated cooutput bundle in the acyclic search profile only', () => {
  const input = graph([
    { premises: [], outputs: [0, 1], estimate: 0 },
    { premises: [0], outputs: [1, 2], estimate: 1 },
  ]);
  expect(extract(input, 2).proofs).toEqual([]);
  const result = extract(input, 2, 'acyclic-simple-inference-v1');
  expect(result.proofs).toHaveLength(1);
  expect(result.proofs[0]!.node.edge.outputs).toEqual([1, 2]);
  expect(result.proofs[0]!.node.premises[0].node.edge.outputs).toEqual([0, 1]);
  expect(result.stats.exhausted).toBe(true);
});

it('terminates nonnegative ordering through zero-cost cycles while retaining independent producers and repeated ports', () => {
  const input = graph([
    { premises: [], outputs: [0], estimate: 0 },
    { premises: [0], outputs: [1], estimate: 0 },
    { premises: [1], outputs: [0], estimate: 0 },
    { premises: [], outputs: [0], estimate: 1 },
    { premises: [1, 1], outputs: [2], estimate: 1 },
  ]);
  const result = extract(input, 2, 'acyclic-simple-inference-v1');
  expect(result.work).toBeLessThan(1024);
  expect(result.stats.exhausted).toBe(true);
  expect(result.proofs.length).toBeGreaterThan(1);
  expect(result.proofs.every((support) => support!.node.premises.length === 2)).toBe(true);
  expect(result.proofs.some((support) => support!.node.premises[0].node !== support!.node.premises[1].node)).toBe(true);
});
