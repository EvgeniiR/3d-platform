import { describe, expect, it } from 'vitest';
import { application, candidate, fixtureAuthority, GOAL, graphRule, R, ref, source, world, X, Y } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import type { ProofContext, RuleBinding } from '../claim/types';
import type { SemanticProofDiagnostics } from '../types';
import { inspectProofDiagnostics, serializeProofDiagnostics, type SerializedProofDiagnostics } from './proofDiagnostics';

function checkedGraph(method: ProofContext['method'] = 'synthetic') {
  const snapshot = world();
  const context: ProofContext = { chapter: 'perpendicularity', method, allowBeyondSyllabus: false };
  const leftBinding: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
  const rightBinding: RuleBinding = { kind: 'distance.zero', point: 'A', plane: 'base' };
  const rootBinding: RuleBinding = { kind: 'metric.right-triangle-altitude', at: 'A', a: 'B', b: 'C', foot: 'A' };
  const seed = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
  const left = application(snapshot, leftBinding, [ref(seed)], [X]);
  const right = application(snapshot, rightBinding, [ref(seed)], [Y]);
  const root = application(snapshot, rootBinding, [ref(left), ref(right)], [GOAL]);
  const apps = [seed, left, right, root];
  const graph = candidate(apps);
  const rules = [
    source(),
    { ...graphRule(leftBinding, [R], [X], 2), chapter: 'volumes' as const },
    graphRule(rightBinding, [R], [Y]),
    graphRule(rootBinding, [X, Y], [GOAL], 4),
  ];
  const replayed = replay(snapshot, graph.candidate, graph.store, rules, undefined, fixtureAuthority, { context });
  if (!replayed.ok) throw new Error(replayed.error);
  const steps = [
    { id: 'premises', dependsOn: [] },
    { id: 'alternative', dependsOn: ['premises'] },
    { id: 'distance', dependsOn: ['premises', 'alternative'] },
  ];
  const diagnostics: SemanticProofDiagnostics = {
    kind: 'semantic-proof',
    proof: replayed.proof,
    blocks: { premises: [seed.id, left.id], alternative: [right.id], distance: [root.id] },
  };
  return { diagnostics, steps, data: serializeProofDiagnostics(diagnostics, steps, method) };
}

const clone = (data: SerializedProofDiagnostics): SerializedProofDiagnostics => JSON.parse(JSON.stringify(data));
const assess = (data: unknown, steps: Parameters<typeof inspectProofDiagnostics>[1] = checkedGraph().steps) =>
  inspectProofDiagnostics(data, steps, 'synthetic');

describe('serializable checked-DAG provenance', () => {
  it('retains actual replay cost, curriculum context, evidence and rule IDs without raw BigInt proof data', () => {
    const { diagnostics, steps, data } = checkedGraph();
    expect(diagnostics.proof.cost).toBe(7); // Includes the actual later-chapter surcharge.
    const saved = clone(data);
    expect(saved.cost).toBe(diagnostics.proof.cost);
    expect(saved.quality).toEqual(diagnostics.proof.quality);
    expect(assess(saved, steps).quality).toEqual(diagnostics.proof.quality);
    expect(saved.context).toEqual(diagnostics.proof.context);
    expect(saved.root).toEqual(diagnostics.proof.root);
    expect(saved.applications.map((app) => app.outputs)).toEqual(diagnostics.proof.applications.map((app) => app.outputs.map(factKey)));
    expect(saved.blocks).toEqual(diagnostics.blocks);
    expect(saved.structuralIssues).toEqual([]);
    expect(JSON.stringify(data)).not.toMatch(/"(?:points|binding|terms)":/);
    expect(assess(saved, steps)).toMatchObject({
      status: 'measured',
      coreReplay: 'completed',
      verification: 'structural-only',
      cost: 7,
      applicationCount: 4,
      blockCount: 3,
      structuralIssues: [],
      forwardReferences: 0,
      generatedProse: 'unreviewed',
      pedagogy: 'unreviewed',
      usedRuleIds: ['distance.zero', 'metric.pythagoras', 'metric.right-triangle-altitude', 'source.admit'],
    });
    saved.blocks.premises.pop();
    saved.context = { ...saved.context, chapter: 'volumes' };
    expect(diagnostics.blocks.premises).toHaveLength(2);
    expect(diagnostics.proof.context.chapter).toBe('perpendicularity');
  });

  it('accepts the retained application of a later rule revision and rejects a missing or non-positive one', () => {
    const { steps, data } = checkedGraph();
    const revised = clone(data);
    revised.applications[1] = { ...revised.applications[1], revision: 2 };
    expect(assess(revised, steps).structuralIssues).toEqual([]);
    for (const revision of [0, -1, 1.5]) {
      const broken = clone(data);
      broken.applications[1] = { ...broken.applications[1], revision };
      expect(assess(broken, steps).structuralIssues).toEqual([{ code: 'invalid-schema', at: 'semanticProof' }]);
    }
  });

  it('round-trips an actual replayed trace context while retaining strict method and partition checks', () => {
    const { diagnostics, steps, data } = checkedGraph('traces');
    const saved = clone(data);
    expect(saved.context).toEqual(diagnostics.proof.context);
    expect(saved.context.method).toBe('traces');
    expect(saved.structuralIssues).toEqual([]);
    expect(inspectProofDiagnostics(saved, steps, 'traces')).toMatchObject({
      status: 'measured',
      coreReplay: 'completed',
      cost: diagnostics.proof.cost,
      applicationCount: diagnostics.proof.applications.length,
      blockCount: steps.length,
      structuralIssues: [],
    });
    expect(inspectProofDiagnostics(saved, steps, 'synthetic').structuralIssues).toEqual([
      { code: 'context-method-mismatch', at: 'context' },
    ]);
    for (const method of ['coordinate', 'formula', 'invented']) {
      expect(inspectProofDiagnostics({ ...saved, context: { ...saved.context, method } }, steps, 'traces').structuralIssues).toEqual([
        { code: 'invalid-schema', at: 'semanticProof' },
      ]);
    }
    const missing = clone(saved);
    missing.blocks.premises.pop();
    expect(inspectProofDiagnostics(missing, steps, 'traces').structuralIssues).toContainEqual({
      code: 'unassigned-application',
      at: saved.applications[1].id,
    });
    const broken = clone(saved);
    broken.root = { ...broken.root, fact: 'invented-fact' };
    expect(inspectProofDiagnostics(broken, steps, 'traces').structuralIssues).toContainEqual({
      code: 'invalid-output-reference',
      at: 'root',
    });
  });

  it('allows scale wrappers without fabricating application membership', () => {
    const { data, steps } = checkedGraph();
    const wrapped = [{ id: 'normalize' }, ...steps, { id: 'restore', dependsOn: ['distance'] }];
    expect(assess(data, wrapped).status).toBe('measured');
    expect(Object.keys(data.blocks)).toEqual(['premises', 'alternative', 'distance']);
  });

  it('leaves absent legacy evidence unmeasured, including cost and context', () => {
    expect(assess(undefined)).toMatchObject({
      status: 'unmeasured',
      coreReplay: 'unmeasured',
      cost: null,
      context: null,
      usedRuleIds: [],
      applicationCount: 0,
      blockCount: 0,
      structuralIssues: [],
    });
  });

  it.each([null, {}, { kind: 'semantic-proof' }])('rejects malformed injected evidence %j', (data) => {
    expect(assess(data)).toMatchObject({ status: 'invalid', coreReplay: 'invalid-evidence', cost: null });
  });

  it('rejects invalid costs, context and rule summaries rather than manufacturing measured values', () => {
    const { data } = checkedGraph();
    for (const cost of [-1, 0.5, NaN, Infinity, '7', null]) {
      expect(assess({ ...data, cost })).toMatchObject({ status: 'invalid', cost: null });
    }
    for (const context of [
      null,
      {},
      { ...data.context, chapter: ['perpendicularity'] },
      { ...data.context, method: 'volume' },
      { ...data.context, allowBeyondSyllabus: true },
    ]) {
      expect(assess({ ...data, context }).status).toBe('invalid');
    }
    for (const usedRuleIds of [[], [...data.usedRuleIds, data.usedRuleIds[0]], ['invented']])
      expect(assess({ ...data, usedRuleIds }).status).toBe('invalid');
    expect(assess({ ...data, cost: 0 }).cost).toBe(0);
  });

  it('rejects malformed work breakdowns while accepting legacy evidence without a breakdown', () => {
    const { data } = checkedGraph();
    expect(data.quality).toBeDefined();
    expect(assess({ ...data, quality: undefined }).status).toBe('measured');
    for (const quality of [
      null,
      { ...data.quality, computations: -1 },
      { ...data.quality, auxiliaryLines: 0.5 },
      { ...data.quality, drawingComplexity: 999 },
      { ...data.quality, cost: 999 },
    ])
      expect(assess({ ...data, quality }).status).toBe('invalid');
  });

  it('checks exact output references, including the root, across the output-index range', () => {
    const { data } = checkedGraph();
    for (const output of [-1, 0.5, 1, 2, 20, '0']) expect(assess({ ...data, root: { ...data.root, output } }).status).toBe('invalid');
    expect(assess({ ...data, root: { ...data.root, fact: 'incorrect-fact' } }).status).toBe('invalid');
    expect(assess({ ...data, root: { ...data.root, app: 'absent' } }).status).toBe('invalid');
    const broken = clone(data);
    broken.applications[1].premises[0] = { ...broken.applications[1].premises[0], fact: 'incorrect-fact' };
    expect(assess(broken).structuralIssues).toContainEqual({ code: 'invalid-output-reference', at: broken.applications[1].id });
  });

  it('checks all application-order permutations of a shared-producer diamond', () => {
    const { data } = checkedGraph();
    const permutations = <T>(items: T[]): T[][] =>
      items.length
        ? items.flatMap((item, i) => permutations(items.filter((_, index) => index !== i)).map((tail) => [item, ...tail]))
        : [[]];
    let valid = 0;
    for (const applications of permutations(data.applications)) {
      const order = new Map(applications.map((app, index) => [app.id, index]));
      const topological = applications.every((app, index) => app.premises.every((ref) => order.get(ref.app)! < index));
      const report = assess({ ...data, applications });
      expect(report.status).toBe(topological ? 'measured' : 'invalid');
      if (topological) valid++;
      else expect(report.forwardReferences).toBeGreaterThan(0);
    }
    expect(valid).toBe(2);
  });

  it('rejects cycles, unreachable applications, duplicate ownership and stale snapshots', () => {
    const { data } = checkedGraph();
    const cycle = clone(data);
    cycle.applications[0].premises.push({ ...cycle.root });
    expect(assess(cycle).forwardReferences).toBeGreaterThan(0);
    const unreachable = clone(data);
    unreachable.applications.push({ ...unreachable.applications[0], id: 'unused' });
    unreachable.blocks.premises.unshift('unused');
    expect(assess(unreachable).structuralIssues).toContainEqual({ code: 'unreachable-application', at: 'unused' });
    const repeated = clone(data);
    repeated.applications.push(repeated.applications[0]);
    expect(assess(repeated).status).toBe('invalid');
    const introduced = clone(data);
    introduced.applications[0].introduces = ['H'];
    introduced.applications[1].introduces = ['H'];
    expect(assess(introduced).structuralIssues.some((issue) => issue.code === 'duplicate-introduction')).toBe(true);
    const stale = clone(data);
    stale.applications[0].snapshot = 'other-snapshot';
    expect(assess(stale).status).toBe('invalid');
  });

  it('checks malformed block membership and application order without using step titles', () => {
    const { data } = checkedGraph();
    const variants = [
      {},
      { ...data.blocks, unknown: [] },
      { ...data.blocks, premises: ['unknown-app'] },
      { ...data.blocks, premises: [...data.blocks.premises, data.blocks.premises[0]] },
      { ...data.blocks, alternative: [data.blocks.premises[0], ...data.blocks.alternative] },
      { ...data.blocks, premises: [...data.blocks.premises].reverse() },
      { ...data.blocks, distance: [] },
    ];
    for (const blocks of variants) expect(assess({ ...data, blocks }).status).toBe('invalid');
  });

  it('rechecks missing, future, self, duplicate and unjustified printed dependencies', () => {
    const { data, steps } = checkedGraph();
    for (const dependsOn of [[], ['absent'], ['distance'], ['premises', 'premises'], ['premises', 'alternative']]) {
      const changed = steps.map((step) => (step.id === 'alternative' ? { ...step, dependsOn } : step));
      expect(assess(data, changed).status).toBe('invalid');
    }
    expect(assess(data, [steps[1], steps[0], steps[2]]).forwardReferences).toBeGreaterThan(0);
    expect(assess(data, [...steps, steps[0]]).status).toBe('invalid');
    expect(assess(data, steps.slice(1)).status).toBe('invalid');
  });

  it('recomputes structural issues instead of trusting cached claims of validity', () => {
    const { diagnostics, steps } = checkedGraph();
    const malformed = { ...diagnostics, blocks: { ...diagnostics.blocks, distance: ['unknown'] } };
    const serialized = serializeProofDiagnostics(malformed, steps, 'synthetic');
    expect(serialized.structuralIssues.length).toBeGreaterThan(0);
    serialized.structuralIssues = [];
    expect(assess(serialized, steps).status).toBe('invalid');
  });
});
