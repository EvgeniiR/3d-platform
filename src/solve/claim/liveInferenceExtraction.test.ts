import { expect, it } from 'vitest';
import { immutable } from './identity';
import type { InferenceEdge, InferenceGraph, InferenceSupportRef } from './inferenceExtraction';
import { createLiveInferenceExtraction } from './liveInferenceExtraction';

function growing(records: readonly Omit<InferenceEdge, 'id'>[] = []) {
  let edges: readonly InferenceEdge[] = immutable(records.map((record, id) => ({ ...record, id })));
  const graph: InferenceGraph = {
    namespace: immutable({}),
    get edges() {
      return edges;
    },
    producers: (fact) =>
      edges.flatMap((edge) => edge.outputs.flatMap((output, slot) => (output === fact ? [{ inference: edge.id, output: slot }] : []))),
  };
  return {
    graph,
    append(record: Omit<InferenceEdge, 'id'>) {
      edges = immutable([...edges, { ...record, id: edges.length }]);
    },
    replace(next: readonly InferenceEdge[]) {
      edges = immutable(next);
    },
  };
}
const leaf = (output: number): Omit<InferenceEdge, 'id'> => ({ premises: [], outputs: [output], estimate: 0 });
function drain(cursor: ReturnType<typeof createLiveInferenceExtraction>, supply = 1) {
  const answers: InferenceSupportRef[] = [];
  for (let count = 0; count < 10000; count++) {
    const next = cursor.advance(supply);
    if (next.support) answers.push(next.support);
    if (next.status !== 'running') return { answers, ...next };
  }
  throw Error('Extraction did not settle');
}

it('wakes an exhausted demanded consumer after a late independent producer without rebuilding its earlier query or support', () => {
  const source = growing([{ premises: [0], outputs: [1], estimate: 1 }]);
  const cursor = createLiveInferenceExtraction(source.graph, () => [1], { depth: 8 });
  const before = drain(cursor);
  expect(before.status).toBe('waiting');
  expect(before.answers).toEqual([]);
  const queries = before.stats.queries;
  source.append(leaf(0));
  cursor.notifyGrowth();
  const first = drain(cursor);
  expect(first.status).toBe('waiting');
  expect(first.answers).toHaveLength(1);
  expect(first.stats.queries).toBe(queries);
  const priorSupport = first.answers[0].node.premises[0].node;
  source.append({ premises: [], outputs: [0], estimate: 2 });
  cursor.notifyGrowth();
  const second = drain(cursor);
  expect(second.answers).toHaveLength(1);
  expect(second.answers[0].node.premises[0].node).not.toBe(priorSupport);
  expect(second.stats.queries).toBe(queries);
  cursor.close();
  expect(drain(cursor).status).toBe('exhausted');
});

it('retains full repeated cooutputs and distinct independent producers in each repeated ordered role', () => {
  const source = growing([leaf(0), leaf(0), { premises: [0, 0], outputs: [0, 1], estimate: 1 }]);
  const cursor = createLiveInferenceExtraction(source.graph, () => [1], { depth: 8 });
  cursor.close();
  const result = drain(cursor);
  expect(result.status).toBe('exhausted');
  expect(result.answers).toHaveLength(4);
  for (const support of result.answers) {
    expect(support.node.edge.outputs).toEqual([0, 1]);
    expect(support.node.premises).toHaveLength(2);
  }
  expect(result.answers.filter((support) => support.node.premises[0].node !== support.node.premises[1].node)).toHaveLength(2);
});

it('keeps progress across slices and discovers future roots using the same append-only graph', () => {
  function run(supply: number) {
    const source = growing([leaf(0), { premises: [0], outputs: [1], estimate: 0 }, { premises: [1], outputs: [0], estimate: 0 }]);
    const roots = [1];
    const cursor = createLiveInferenceExtraction(source.graph, () => roots, { depth: 8 });
    const first = drain(cursor, supply);
    roots.push(2);
    source.append({ premises: [1, 1], outputs: [2], estimate: 1 });
    cursor.notifyGrowth();
    cursor.close();
    const next = drain(cursor, supply);
    return { first, next };
  }
  const small = run(1),
    large = run(64);
  expect(small.first.answers).toEqual(large.first.answers);
  expect(small.next.answers).toEqual(large.next.answers);
  expect(small.next.stats).toEqual(large.next.stats);
  expect(small.next.status).toBe('exhausted');
  expect(small.next.stats.cycles).toBeGreaterThan(0);
  expect(small.next.stats.work).toBeLessThan(10000);
});

it('reports residency and cumulative work exhaustion without resetting an interrupted frontier', () => {
  for (const limits of [{ queries: 0 }, { arms: 0 }, { answers: 0 }, { batches: 0 }, { bytes: 0 }, { work: 1 }]) {
    const source = growing([leaf(0), { premises: [0], outputs: [1], estimate: 0 }]);
    const cursor = createLiveInferenceExtraction(source.graph, () => [1], { depth: 8, limits });
    const ended = drain(cursor);
    expect(ended.status).toBe('resource');
    expect(ended.stats.caps.length).toBeGreaterThan(0);
    expect(cursor.advance(1024)).toEqual({ status: 'resource', stats: ended.stats });
  }
});

it('rejects substituted graph prefixes and growth after domain closure', () => {
  const source = growing([leaf(0)]);
  const cursor = createLiveInferenceExtraction(source.graph, () => [0], { depth: 8 });
  source.replace([{ ...leaf(1), id: 0 }]);
  expect(() => cursor.notifyGrowth()).toThrow('prefix changed');
  const other = growing([leaf(0)]);
  const closed = createLiveInferenceExtraction(other.graph, () => [0], { depth: 8 });
  closed.close();
  other.append(leaf(1));
  expect(() => closed.notifyGrowth()).toThrow('cannot grow');
});

it('reads owned growth without copying a public snapshot and rejects a substituted getter before invoking it', async () => {
  const { createInferenceWorkspace } = await import('./inferenceWorkspace');
  const { world, source: sourceRule, graphRule, fixtureAuthority, R, X } = await import('./core.testSupport');
  const { PILOT_PROOF_CONTEXT: context } = await import('./policy');
  const rules = [sourceRule(), graphRule({ kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' }, [R], [X])];
  const workspace = createInferenceWorkspace(world(), context, rules, fixtureAuthority);
  const first = workspace.intern({ kind: 'source.admit', source: 'edge' }, [])!;
  const roots = [first.edge.outputs[0]];
  const cursor = createLiveInferenceExtraction(workspace, () => roots, { depth: 8 });
  expect(drain(cursor).answers).toHaveLength(1);
  const next = workspace.intern({ kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' }, first.edge.outputs)!;
  roots.push(next.edge.outputs[0]);
  cursor.notifyGrowth();
  expect(drain(cursor).answers).toHaveLength(1);
  expect(cursor.diagnostics().stats.prefixChecks).toBe(0);
  expect(cursor.diagnostics().stats.growthEdges).toBe(2);
  const edges = workspace.edges;
  let snapshotReads = 0;
  Object.defineProperty(workspace, 'edges', {
    configurable: true,
    get: () => {
      snapshotReads++;
      return edges;
    },
  });
  expect(() => cursor.notifyGrowth()).toThrow('owner changed');
  expect(snapshotReads).toBe(0);
});

it('reopens an exhausted live domain for a late checked producer without replacing its existing query or support', () => {
  const source = growing([leaf(0), { premises: [0], outputs: [1], estimate: 1 }]);
  const cursor = createLiveInferenceExtraction(source.graph, () => [1], { depth: 8 });
  cursor.close();
  const original = drain(cursor);
  expect(original.status).toBe('exhausted');
  expect(original.answers).toHaveLength(1);
  const priorSupport = original.answers[0].node.premises[0].node;
  const reopened = cursor.reopen();
  expect(reopened.status).toBe('waiting');
  expect(reopened.stats).toEqual(original.stats);
  source.append({ premises: [], outputs: [0], estimate: 2 });
  cursor.notifyGrowth();
  const subsequent = drain(cursor);
  expect(subsequent.status).toBe('waiting');
  expect(subsequent.answers).toHaveLength(1);
  expect(subsequent.stats.queries).toBe(original.stats.queries);
  expect(subsequent.stats.rootAdmissions).toBe(original.stats.rootAdmissions);
  expect(subsequent.stats.growthEdges).toBe(original.stats.growthEdges + 1);
  expect(subsequent.stats.producerVisits).toBe(original.stats.producerVisits + 1);
  expect(subsequent.answers[0].node.premises[0].node).not.toBe(priorSupport);
  expect(original.answers[0].node.premises[0].node).toBe(priorSupport);
  cursor.close();
  expect(drain(cursor).status).toBe('exhausted');
});

it('reopens after a producer grows the graph and still rejects a changed retained prefix', () => {
  const source = growing([leaf(0)]);
  const roots = [0];
  const cursor = createLiveInferenceExtraction(source.graph, () => roots, { depth: 8 });
  cursor.close();
  const prior = drain(cursor);
  source.append({ premises: [0], outputs: [1], estimate: 1 });
  roots.push(1);
  expect(() => cursor.reopen()).not.toThrow();
  expect(drain(cursor).answers).toHaveLength(1);
  expect(cursor.diagnostics().stats.work).toBeGreaterThan(prior.stats.work);
  cursor.close();
  drain(cursor);
  source.replace(source.graph.edges.map((edge, i) => (i ? edge : { ...edge, estimate: 99 })));
  expect(() => cursor.reopen()).toThrow('prefix changed');
});

it('never resets a resource boundary when a live domain is explicitly reopened', () => {
  for (const limits of [{ answers: 0 }, { work: 1 }]) {
    const source = growing([leaf(0)]);
    const cursor = createLiveInferenceExtraction(source.graph, () => [0], { depth: 8, limits });
    cursor.close();
    const stopped = drain(cursor);
    expect(stopped.status).toBe('resource');
    const reopened = cursor.reopen();
    expect(reopened.status).toBe('resource');
    expect(reopened.stats.work).toBe(stopped.stats.work);
    expect(reopened.stats.caps).toEqual(stopped.stats.caps);
    expect(cursor.advance(1024)).toEqual(reopened);
  }
});

const supportShape = (support: InferenceSupportRef): unknown => [
  support.node.edge.id,
  support.output,
  support.node.premises.map(supportShape),
];

it('continues every interrupted work boundary with the same producer scans, ordered products and cumulative counters as one pass', () => {
  const records = [
    leaf(0),
    leaf(0),
    leaf(2),
    { premises: [0, 0], outputs: [1, 4], estimate: 1 },
    { premises: [1, 2], outputs: [3], estimate: 2 },
    { premises: [4], outputs: [3], estimate: 3 },
  ];
  const make = (work: number) => {
    const source = growing(records),
      cursor = createLiveInferenceExtraction(source.graph, () => [3, 1], { depth: 8, limits: { work } });
    cursor.close();
    return cursor;
  };
  const reference = drain(make(100000));
  expect(reference.status).toBe('exhausted');
  expect(reference.answers).toHaveLength(12);
  for (let work = 0; work <= reference.stats.work; work++) {
    const cursor = make(work),
      first = drain(cursor),
      before = first.stats;
    expect(before.work).toBeLessThanOrEqual(work);
    const widened = cursor.widenWork(100000);
    expect(widened.stats.work).toBe(before.work);
    expect(widened.stats.queries).toBe(before.queries);
    expect(widened.stats.arms).toBe(before.arms);
    expect(widened.stats.answers).toBe(before.answers);
    const continued = drain(cursor);
    expect(continued.status, `work=${work}`).toBe('exhausted');
    expect([...first.answers, ...continued.answers].map(supportShape), `work=${work}`).toEqual(reference.answers.map(supportShape));
    expect(continued.stats, `work=${work}`).toEqual(reference.stats);
  }
});

it('retains a partially checked external graph prefix when widening work after new checked alternatives arrive', () => {
  const source = growing([leaf(0), { premises: [0], outputs: [1], estimate: 1 }]),
    cursor = createLiveInferenceExtraction(source.graph, () => [1], { depth: 8 });
  const first = drain(cursor);
  expect(first.answers).toHaveLength(1);
  // A second owner starts with precisely enough allowance to stop inside the old-prefix check.
  const limitedSource = growing([leaf(0), { premises: [0], outputs: [1], estimate: 1 }]),
    limited = createLiveInferenceExtraction(limitedSource.graph, () => [1], { depth: 8, limits: { work: first.stats.work + 1 } });
  expect(drain(limited).answers).toHaveLength(1);
  const appended = { premises: [], outputs: [0], estimate: 2 };
  source.append(appended);
  limitedSource.append(appended);
  cursor.notifyGrowth();
  limited.notifyGrowth();
  const stopped = limited.diagnostics();
  expect(stopped.status).toBe('resource');
  expect(stopped.stats.prefixChecks).toBe(1);
  limited.widenWork(100000);
  const continued = drain(limited),
    reference = drain(cursor);
  expect(continued.answers.map(supportShape)).toEqual(reference.answers.map(supportShape));
  expect(continued.stats).toEqual(reference.stats);
  expect(continued.stats.prefixChecks).toBe(2);
  expect(continued.stats.queries).toBe(first.stats.queries);
});

it('widens only the work allowance and retains an independent residency refusal', () => {
  const source = growing([leaf(0)]),
    cursor = createLiveInferenceExtraction(source.graph, () => [0], { depth: 8, limits: { answers: 0 } });
  const stopped = drain(cursor);
  expect(stopped.stats.caps).toContain('answers');
  const widened = cursor.widenWork(100000);
  expect(widened.status).toBe('resource');
  expect(widened.stats).toEqual(stopped.stats);
  expect(cursor.advance(1000)).toEqual(widened);
  for (const value of [-1, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])
    expect(() => cursor.widenWork(value)).toThrow('Invalid live extraction work');
});

it('reads an ordinary derivation back as one support per fact, before any alternative is searched', () => {
  // A ladder of diamonds: fact 2k+2 rests on two facts that both rest on 2k, so the unfolded proof tree doubles at each rung.
  const rungs = 12;
  const records: Omit<InferenceEdge, 'id'>[] = [leaf(0)];
  for (let rung = 0; rung < rungs; rung++) {
    const base = 3 * rung;
    for (const [at, output] of [base + 1, base + 2].entries()) {
      records.push({ premises: [base], outputs: [output], estimate: at });
    }
    records.push({ premises: [base + 1, base + 2], outputs: [base + 3], estimate: 1 });
  }
  const source = growing(records);
  const root = 3 * rungs;
  const cursor = createLiveInferenceExtraction(source.graph, () => [root], { depth: 64 });
  cursor.notifyGrowth();
  let first = cursor.advance(1);
  while (!first.support && first.status === 'running') first = cursor.advance(1);
  expect(first.support?.node.edge.outputs).toEqual([root]);
  expect(first.stats.tupleVisits).toBe(0);
  // Ordinary checked records receive the same shared traceback as imported certificates.
  expect(first.stats.queries).toBeLessThan(4 * rungs);
});

it('keeps distinct construction footprints when a first witness cannot share an auxiliary with another role', () => {
  const source = growing([
    { ...leaf(0), introduces: ['X'] },
    { ...leaf(0), introduces: ['Y'] },
    { premises: [0, 0], outputs: [1], estimate: 1 },
  ]);
  const cursor = createLiveInferenceExtraction(source.graph, () => [1], {
    depth: 8,
    alternatives: { footprints: 3, supports: 1 },
  });
  cursor.close();
  const result = drain(cursor);
  const footprints = result.answers.map((support) =>
    [...new Set(support.node.premises.flatMap(({ node }) => node.edge.introduces ?? []))].sort().join(','),
  );
  expect(footprints).toContain('X');
  expect(footprints).toContain('Y');
  expect(footprints).toContain('X,Y');
  expect(result.status).toBe('resource');
  expect(result.stats.caps).toContain('alternative-retention');
  expect(result.stats.alternativesExcluded).toBeGreaterThan(0);
});

it('retains locally more expensive supports whose shared full bundle reduces complete proof work', () => {
  const source = growing([
    { ...leaf(0), estimate: 2 },
    { ...leaf(1), estimate: 2 },
    { premises: [], outputs: [0, 1], estimate: 3 },
    { premises: [0, 1], outputs: [2], estimate: 0 },
  ]);
  const cursor = createLiveInferenceExtraction(source.graph, () => [2], {
    depth: 8,
    alternatives: { footprints: 1, supports: 4 },
  });
  cursor.close();
  const result = drain(cursor);
  const shared = result.answers.find((support) => support.node.premises.every(({ node }) => node.edge.id === 2));
  expect(shared).toBeDefined();
  expect(shared!.node.premises[0].node).toBe(shared!.node.premises[1].node);
  expect(shared!.node.premises.map(({ output }) => output)).toEqual([0, 1]);
  expect(shared!.node.premises[0].node.edge.outputs).toEqual([0, 1]);
  expect(result.answers).toHaveLength(4);
});

it('shares fact-depth queries through a diamond graph without copying every ancestor path', () => {
  const records: Omit<InferenceEdge, 'id'>[] = [leaf(0)];
  const rungs = 8;
  for (let rung = 0; rung < rungs; rung++) {
    const base = 3 * rung;
    records.push({ premises: [base], outputs: [base + 1], estimate: 0 });
    records.push({ premises: [base], outputs: [base + 2], estimate: 0 });
    records.push({ premises: [base + 1, base + 2], outputs: [base + 3], estimate: 0 });
  }
  const source = growing(records);
  const cursor = createLiveInferenceExtraction(source.graph, () => [3 * rungs], { depth: 32 });
  cursor.close();
  const result = drain(cursor);
  expect(result.status).toBe('exhausted');
  expect(result.answers).toHaveLength(1);
  expect(result.stats.queries).toBe(records.length);
  expect(result.stats.tupleVisits).toBeLessThan(records.length * 2);
});

it('reuses a later sibling full cooutput instead of retaining an independent calculation', () => {
  const source = growing([
    leaf(0),
    { premises: [0], outputs: [1], estimate: 4 },
    { premises: [0], outputs: [2, 1], estimate: 1 },
    { premises: [1, 2, 1], outputs: [3], estimate: 1 },
  ]);
  const cursor = createLiveInferenceExtraction(source.graph, () => [3], { depth: 8 });
  const first = cursor.advance(1000).support!;
  expect(first).toBeDefined();
  expect(first.node.premises.map((ref) => ref.output)).toEqual([1, 0, 1]);
  expect(first.node.premises[0].node).toBe(first.node.premises[1].node);
  expect(first.node.premises[0].node).toBe(first.node.premises[2].node);
  expect(first.node.premises[0].node.inference).toBe(2);
  expect(first.node.premises[0].node.edge.outputs).toEqual([2, 1]);
});

it('qualifies the root producer before retention without restricting the same fact inside its proof', () => {
  const source = growing([
    leaf(0),
    { premises: [0], outputs: [1], estimate: 0 },
    { premises: [1], outputs: [2], estimate: 0 },
    { premises: [2], outputs: [1], estimate: 1 },
  ]);
  const cursor = createLiveInferenceExtraction(source.graph, () => [1], {
    depth: 8,
    rootInference: (edge) => edge.id === 3,
    alternatives: { footprints: 1, supports: 1 },
  });
  cursor.close();
  const result = drain(cursor);
  expect(result.answers.length).toBeGreaterThan(0);
  expect(result.answers.every((ref) => ref.node.inference === 3)).toBe(true);
  expect(result.answers[0].node.premises[0].node.premises[0].node.inference).toBe(1);
});
