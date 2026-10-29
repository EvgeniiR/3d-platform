import { describe, expect, it } from 'vitest';
import { createInferenceWorkspace } from './inferenceWorkspace';
import { createSearchJob } from './search';
import { createRecoveryCapturePool, createRecoveryQueueBudget } from './inferenceSearch';
import { factKey } from './identity';
import { PILOT_PROOF_CONTEXT as context } from './policy';
import { fixtureAuthority as authority, GOAL, graphRule, R, source, world, X } from './core.testSupport';
import { replay } from './replay';
import { extractInference, extractionStats, type InferenceGraph } from './inferenceExtraction';
import type { Claim, RuleBinding, SearchRequest, SearchResult } from './types';
import type { SchoolRenderPlan } from './schoolRenderPlanTypes';

function fixture() {
  const bindings: RuleBinding[] = [
    { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' },
    { kind: 'square.centre', square: ['A', 'B', 'C', 'D'], centre: 'A' },
    { kind: 'incidence.affine', point: 'A', carrier: { kind: 'line', line: ['A', 'C'] } },
    { kind: 'metric.right-triangle-altitude', at: 'A', a: 'B', b: 'D', foot: 'A' },
    { kind: 'incidence.line-in-plane', line: ['A', 'B'], plane: 'base' },
  ];
  const rules = [
    source(),
    ...bindings.map((binding, index) => graphRule(binding, [R], [X], 5 - index)),
    graphRule({ kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' }, [X], [GOAL]),
  ];
  const snapshot = world();
  const goal = (claim: Claim) => factKey(claim) === factKey(GOAL);
  const request: SearchRequest = {
    snapshot,
    rules,
    context,
    authority,
    goal,
    workspace: createInferenceWorkspace(snapshot, context, rules, authority),
    prolongedWork: true,
    retainGoals: true,
    limits: { goals: 1, alternatives: 2 },
  };
  return { request, rules };
}
function drain(request: SearchRequest) {
  const checkpoints: SearchResult<SchoolRenderPlan>[] = [];
  const job = createSearchJob({ ...request, onCheckpoint: (result) => checkpoints.push(result) });
  let result: SearchResult<SchoolRenderPlan> | undefined;
  let slices = 0;
  while (!(result = job.resume(1)) && slices++ < 10_000) {
    if (checkpoints.length) expect(job.current?.()).toBe(checkpoints.at(-1));
  }
  if (!result) throw Error('Unfinished test graph');
  return { result, checkpoints };
}

describe('prolonged checked extraction streams', () => {
  it('passes the quick examined-goal quota and retains both complete and control objective minima', () => {
    const { request, rules } = fixture();
    const { result, checkpoints } = drain({
      ...request,
      planId: 'test',
      completeObjective: { id: 'whole-proof-reversed', rank: (_plan, proof) => ({ cost: 10 - proof.cost, signature: `${proof.cost}` }) },
    });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error('No proof');
    expect(result.stats.goals).toBe(5);
    expect(result.stats.caps).not.toContain('goals');
    expect(checkpoints.length).toBeGreaterThan(1);
    expect(checkpoints[0].stats.goals).toBeLessThan(result.stats.goals);
    expect(result.proof.cost).toBe(5);
    expect(new Set(result.completedGoals?.map(({ proof }) => proof.cost))).toEqual(new Set([1, 5]));
    for (const goal of result.completedGoals ?? [])
      expect(replay(request.snapshot, goal.candidate, goal.store!, rules, {}, authority, { context }).ok).toBe(true);
  });

  it('streams a costlier new theorem path before releasing its inferior proof payload', () => {
    const { request, rules } = fixture();
    const { result, checkpoints } = drain(request);
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error('No proof');
    expect(result.proof.cost).toBe(1);
    expect(result.completedGoals?.map(({ proof }) => proof.cost)).toEqual([1]);
    const offeredCosts = new Set(
      checkpoints.flatMap((checkpoint) =>
        checkpoint.status === 'proved' ? (checkpoint.completedGoals?.map(({ proof }) => proof.cost) ?? []) : [],
      ),
    );
    expect(offeredCosts).toEqual(new Set([1, 2, 3, 4, 5]));
    const expensive = checkpoints.find(
      (checkpoint) => checkpoint.status === 'proved' && checkpoint.completedGoals?.some(({ proof }) => proof.cost === 5),
    );
    if (expensive?.status !== 'proved') throw Error('Costlier method was never streamed');
    const firstBest = checkpoints.findIndex((checkpoint) => checkpoint.status === 'proved' && checkpoint.proof.cost === 1);
    expect(firstBest).toBeGreaterThanOrEqual(0);
    expect(checkpoints.indexOf(expensive)).toBeGreaterThan(firstBest);
    const method = expensive.completedGoals!.find(({ proof }) => proof.cost === 5)!;
    expect(method.proof.applications.some(({ rule }) => rule === 'metric.pythagoras')).toBe(true);
    expect(result.proof.applications.some(({ rule }) => rule === 'metric.pythagoras')).toBe(false);
    expect(replay(request.snapshot, method.candidate, method.store!, rules, {}, authority, { context }).ok).toBe(true);
    expect(checkpoints.every((checkpoint) => checkpoint.status !== 'proved' || (checkpoint.completedGoals?.length ?? 0) <= 2)).toBe(true);
  });

  it('checks family publication before releasing a mathematical rival', () => {
    const { request } = fixture();
    const { result, checkpoints } = drain({
      ...request,
      planId: 'test',
      completeObjective: { id: 'whole-proof-reversed', rank: (_plan, proof) => ({ cost: 10 - proof.cost, signature: `${proof.cost}` }) },
      publicationClass: ({ proof }) => (proof.cost === 5 ? 'rejected' : 'complete'),
    });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error('No proof');
    expect(result.proof.cost).toBe(4);
    expect(
      checkpoints.every(
        (checkpoint) => checkpoint.status !== 'proved' || !checkpoint.completedGoals?.some(({ proof }) => proof.cost === 5),
      ),
    ).toBe(true);
    expect(new Set(result.completedGoals?.map(({ proof }) => proof.cost))).toEqual(new Set([1, 4]));
  });

  it('retains the historical unmeasured observation after releasing a dominated concrete proof', () => {
    const { request } = fixture();
    let unmeasured = 0;
    const { result } = drain({
      ...request,
      planId: 'test',
      completeObjective: {
        id: 'control-fallback',
        incomplete: 'control-pool',
        rank(_plan, proof) {
          if (proof.cost === 3) unmeasured++;
          return { cost: 10 - proof.cost, signature: `${proof.cost}`, measured: proof.cost !== 3 };
        },
        measurement: () => ({
          rated: 5,
          measured: 5 - unmeasured,
          unmeasured,
          rejected: 0,
          unknown: unmeasured ? ['fixture.unpriced'] : [],
        }),
      },
    });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error('No proof');
    expect(result.proof.cost).toBe(1);
    expect(result.completedGoals?.some(({ proof }) => proof.cost === 3)).toBe(false);
    expect(result.objectiveObservation).toEqual({ unmeasured: true, unknown: ['fixture.unpriced'] });
  });
  it('freezes with exact equal-quality alternatives and a checked streamed incumbent at a real retention boundary', () => {
    const { request, rules } = fixture();
    const equalRules = rules.map((rule) => ({ ...rule, cost: rule.id === 'source.admit' || rule.id === 'distance.perpendicular' ? 0 : 1 }));
    let pauses = 0;
    const job = createSearchJob({
      ...request,
      rules: equalRules,
      workspace: createInferenceWorkspace(request.snapshot, context, equalRules, authority),
      onResidentCapacity: () => pauses++,
    });
    for (let step = 0; !pauses && step < 1000; step++) job.resume(1);
    expect(pauses).toBe(1);
    const current = job.current?.();
    expect(current?.status).toBe('proved');
    if (current?.status !== 'proved') throw Error('No streamed incumbent');
    expect(current.completedGoals).toHaveLength(3);
    expect(new Set(current.completedGoals?.map(({ proof }) => proof.root.app)).size).toBe(3);
    expect(current.stats.discarded).toBe(0);
    const before = current.stats.goals;
    for (let slice = 0; slice < 10; slice++) expect(job.resume(1)).toBeUndefined();
    expect(job.current?.()?.stats.goals).toBe(before);
    for (const goal of current.completedGoals ?? [])
      expect(replay(request.snapshot, goal.candidate, goal.store!, equalRules, {}, authority, { context }).ok).toBe(true);
  });

  it('keeps queued extraction states at a capacity pause instead of evicting their paths', () => {
    const edges = [0, 1, 2, 3].map((id) => ({ id, premises: [], outputs: [0], estimate: 1 }));
    const graph: InferenceGraph = { namespace: {}, edges, producers: () => edges.map(({ id }) => ({ inference: id, output: 0 })) };
    const stats = extractionStats();
    let pauses = 0;
    const cursor = extractInference(graph, [0], { queueLimit: 1, depth: 4, stats, spend: () => true, onCapacity: () => pauses++ });
    for (let slice = 0; !pauses && slice < 100; slice++) cursor.next();
    expect(pauses).toBe(1);
    expect(stats.dropped).toBe(0);
    expect(stats.exhausted).toBe(false);
    expect(stats.peakQueue).toBe(2);
    const states = stats.states;
    for (let slice = 0; slice < 10; slice++) expect(cursor.next().done).toBe(false);
    expect(stats.states).toBe(states);
  });
  it('shares recovery graph revisions and refuses aggregate capture overflow before copying another graph', () => {
    const edges = [{ id: 0, premises: [] as number[], outputs: [0], estimate: 1 }];
    const facts = [0];
    const source = {
      namespace: {},
      edges,
      facts,
      producers: (fact: number) => edges.flatMap((edge) => (edge.outputs.includes(fact) ? [{ inference: edge.id, output: 0 }] : [])),
    };
    const captures = createRecoveryCapturePool(source, 7);
    const first = captures.acquire()!,
      sameRevision = captures.acquire()!;
    expect(first.graph).toBe(sameRevision.graph);
    expect(captures.cells).toBe(3);
    edges.push({ id: 1, premises: [0], outputs: [1], estimate: 1 });
    facts.push(1);
    expect(captures.acquire()).toBeUndefined();
    expect(captures.cells).toBe(3);
    expect(first.graph.edges).toHaveLength(1);
    expect(first.graph.producers(1)).toEqual([]);
    first.release();
    expect(captures.cells).toBe(3);
    sameRevision.release();
    expect(captures.cells).toBe(0);
    const renewed = captures.acquire()!;
    expect(renewed.graph.edges).toHaveLength(2);
    expect(captures.cells).toBe(6);
    expect(captures.peak).toBeLessThanOrEqual(captures.limit);
    renewed.release();
    renewed.release();
    expect(captures.cells).toBe(0);
  });
  it('retries a blocked serialized queue reservation after a peer releases residency, without losing paths', () => {
    const edges = [0, 1].map((id) => ({ id, premises: [], outputs: [0], estimate: 1 }));
    const graph: InferenceGraph = { namespace: {}, edges, producers: () => edges.map(({ id }) => ({ inference: id, output: 0 })) };
    const shared = createRecoveryQueueBudget(23);
    expect(shared.reserve(1)).toBe(true);
    let blocked = false;
    const stats = extractionStats();
    const cursor = extractInference(graph, [0], {
      queueLimit: 23,
      depth: 4,
      stats,
      spend: () => true,
      queueBudget: {
        reserve(cells) {
          const accepted = shared.reserve(cells);
          blocked = !accepted;
          return accepted;
        },
        release: shared.release,
      },
    });
    for (let step = 0; !blocked && step < 100; step++) cursor.next();
    expect(blocked).toBe(true);
    expect(shared.cells).toBe(17);
    expect(stats.dropped).toBe(0);
    shared.release(1);
    const roots: number[] = [];
    for (let step = 0; step < 100; step++) {
      const next = cursor.next();
      if (next.done) break;
      if (next.value) roots.push(next.value.node.inference);
    }
    expect(new Set(roots)).toEqual(new Set([0, 1]));
    expect(stats.exhausted).toBe(true);
    expect(shared.cells).toBe(0);
    expect(shared.peak).toBeLessThanOrEqual(shared.limit);
  });
  it('pauses at the retained union application capacity while keeping the pending equal proof and incumbent', () => {
    const { request, rules } = fixture();
    const equalRules = rules.map((rule) => ({ ...rule, cost: rule.id === 'source.admit' || rule.id === 'distance.perpendicular' ? 0 : 1 }));
    let pauses = 0;
    const job = createSearchJob({
      ...request,
      rules: equalRules,
      limits: { applications: 8, alternatives: 10 },
      workspace: createInferenceWorkspace(request.snapshot, context, equalRules, authority),
      onResidentCapacity: () => pauses++,
    });
    for (let slice = 0; !pauses && slice < 2000; slice++) job.resume(1);
    expect(pauses).toBe(1);
    const current = job.current?.();
    if (current?.status !== 'proved') throw Error('No checked incumbent before payload pause');
    expect(current.completedGoals).toHaveLength(3);
    expect(Object.keys(current.store)).toHaveLength(7);
    expect(current.stats.goals).toBe(4);
    expect(current.stats.discarded).toBe(0);
    for (let slice = 0; slice < 10; slice++) expect(job.resume(1)).toBeUndefined();
    expect(job.current?.()?.stats.goals).toBe(4);
    expect(replay(request.snapshot, current.candidate, current.store, equalRules, {}, authority, { context }).ok).toBe(true);
  });
});
