import { describe, expect, it } from 'vitest';
import { fixed, graphRule, q, world } from '../claim/core.testSupport';
import { factShape } from '../claim/factShape';
import { factKey, freezeSnapshot, stableKey } from '../claim/identity';
import type { BackwardObligation, Claim, ClaimPattern, RuleRegistry, RuleView } from '../claim/types';
import { areaEquilateral, areaHeron, areaRightTriangle } from '../rules/triangleArea';
import { metricPythagoras } from '../rules/pilotMetric';
import { sourceAdmit } from '../rules/pilotSources';
import { compileGoalGraph, createGoalGraphJob, type GoalGraphRequest } from './goalGraph';
import { goalGraphRules } from './goalGraphRules';

const snapshot = world();
const triangle: ClaimPattern = { kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'] };
const length = (a: string, b: string): ClaimPattern => ({ kind: 'length-sq', segment: [a, b] });
const request = (registry: RuleRegistry = [areaRightTriangle, areaEquilateral, areaHeron, metricPythagoras]): GoalGraphRequest => ({
  snapshot,
  context: { method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false },
  publisher: { id: 'test-owner', goalPolicy: 'test-goal', presentation: 'test-presentation', requiredChapters: [] },
  registry,
  domain: { id: 'three-point-test', points: ['A', 'B', 'C'], ruleIds: registry.map((r) => r.id), expansionDepth: 1 },
  roots: [triangle],
  limits: { work: 1024, goals: 128, alternatives: 256 },
});

describe('finite goal graph', () => {
  it('interns shared subgoals while retaining ordered AND roles and deferred guards', () => {
    const compiled = compileGoalGraph(request());
    const { graph } = compiled;
    expect(graph.enumeration).toBe('complete');
    expect(graph.alternatives.filter((a) => a.target === graph.roots[0])).toHaveLength(5);
    const equal = graph.alternatives.find((a) => a.binding.kind === 'area.equilateral')!;
    expect(equal.conditions).toEqual(['positive-lengths', 'equal-lengths']);
    const nodes = new Map(graph.nodes.map((n) => [n.id, n.goal]));
    const right = graph.alternatives.find((a) => a.binding.kind === 'area.right-triangle' && a.binding.rightVertex === 'A')!;
    expect(right.premises.map((id) => nodes.get(id)?.kind)).toEqual(['orthogonal-directions', 'length-sq', 'length-sq']);
    const ab = graph.nodes.find((n) => stableKey(n.goal) === stableKey(length('A', 'B')))!;
    expect(graph.alternatives.filter((a) => a.premises.includes(ab.id)).length).toBeGreaterThan(1);
    expect(new Set(graph.nodes.map((n) => n.id)).size).toBe(graph.nodes.length);
    expect(Object.isFrozen(graph)).toBe(true);
    expect(Object.isFrozen(equal.conditions)).toBe(true);
  });

  it('retains recursive references without assuming they establish a fact', () => {
    const rule = {
      ...graphRule({ kind: 'metric.equal-segment', first: ['A', 'B'], second: ['A', 'C'] }, [], []),
      backwardKinds: ['length-sq'] as const,
      *backward(view: Parameters<NonNullable<RuleRegistry[number]['backward']>>[0]): Iterable<BackwardObligation> {
        if (view.goal.kind !== 'length-sq' || !view.spend()) return;
        const other = view.goal.segment.includes('B') ? length('A', 'C') : length('A', 'B');
        yield { binding: { kind: 'metric.equal-segment', first: ['A', 'B'], second: ['A', 'C'] }, premises: [other], conditions: [] };
      },
    };
    const compiled = compileGoalGraph({
      ...request([rule]),
      roots: [length('A', 'B')],
      domain: { ...request([rule]).domain, expansionDepth: 8 },
    });
    expect(compiled.graph.enumeration).toBe('complete');
    expect(compiled.graph.nodes).toHaveLength(2);
    expect(compiled.graph.alternatives).toHaveLength(2);
    const [first, second] = compiled.graph.alternatives;
    expect(first.premises).toContain(second.target);
    expect(second.premises).toContain(first.target);
    expect([...goalGraphRules(compiled)[0].propose({ snapshot, facts: [], spend: () => true })]).toEqual([]);
  });

  it('bounds allocation before committing alternatives and distinguishes the grammar radius from interruptions', () => {
    for (const work of [0, 1, 8, 64])
      for (const goals of [0, 1, 4])
        for (const alternatives of [0, 1, 4]) {
          const graph = compileGoalGraph({ ...request(), limits: { work, goals, alternatives } }).graph;
          expect(graph.stats.examined).toBeLessThanOrEqual(work);
          expect(graph.nodes.length).toBeLessThanOrEqual(goals);
          expect(graph.alternatives.length).toBeLessThanOrEqual(alternatives);
          const ids = new Set(graph.nodes.map((n) => n.id));
          expect(graph.alternatives.every((a) => ids.has(a.target) && a.premises.every((id) => ids.has(id)))).toBe(true);
          expect(graph.enumeration).toBe('bounded');
        }
    const graph = compileGoalGraph({ ...request(), domain: { ...request().domain, expansionDepth: 0 } }).graph;
    expect(graph.enumeration).toBe('complete');
    expect(graph.depthBoundary).toEqual(graph.roots);
    expect(graph.unresolved).toEqual(graph.roots);
    const duplicates = compileGoalGraph({ ...request(), roots: Array.from({ length: 100 }, () => triangle), limits: { work: 5 } }).graph;
    expect(duplicates.roots).toHaveLength(1);
    expect(duplicates.stats.examined).toBe(5);
    expect(duplicates.enumeration).toBe('bounded');
  });

  it('separates source, publisher and complete-program identity and owns mutable input data', () => {
    const base = request();
    const first = compileGoalGraph(base);
    const otherGoal = compileGoalGraph({ ...base, roots: [length('A', 'B')] });
    expect(otherGoal.graph.namespace).toBe(first.graph.namespace);
    expect(otherGoal.graph.program).not.toBe(first.graph.program);
    expect(compileGoalGraph({ ...base, publisher: { ...base.publisher, goalPolicy: 'another-goal' } }).graph.namespace).not.toBe(
      first.graph.namespace,
    );
    const moved = freezeSnapshot({ ...snapshot, points: { ...snapshot.points, A: fixed(2, 0, 0) } });
    expect(compileGoalGraph({ ...base, snapshot: moved }).graph.namespace).not.toBe(first.graph.namespace);
    const mutable = { ...structuredClone(snapshot), points: { ...structuredClone(snapshot.points) } };
    const owned = compileGoalGraph({ ...base, snapshot: mutable });
    mutable.points.A = fixed(99, 0, 0);
    expect(owned.snapshot.points.A).toEqual(snapshot.points.A);
    const boundDiscovery = { ...areaHeron.boundDiscovery! };
    const registered = { ...areaHeron, boundDiscovery };
    const captured = compileGoalGraph(request([registered]));
    const proposer = boundDiscovery.propose;
    boundDiscovery.propose = function* () {};
    expect(captured.registry[0].boundDiscovery?.propose).toBe(proposer);
    expect(Object.isFrozen(captured.registry[0].boundDiscovery)).toBe(true);
    expect(() => goalGraphRules({ ...first, snapshot: moved })).toThrow('another snapshot');
  });

  it('indexes every same-shape source once and keeps original source order under a cap', () => {
    const edge = snapshot.sources.edge;
    const indexed = freezeSnapshot({
      ...snapshot,
      sources: {
        zebra: edge,
        alpha: { ...edge, claim: { kind: 'length-sq', segment: ['A', 'C'], value: q('1') } },
        beta: edge,
        omega: edge,
      },
    });
    const base = {
      ...request([sourceAdmit]),
      snapshot: indexed,
      roots: [length('A', 'B'), length('A', 'C')],
      domain: { ...request([sourceAdmit]).domain, expansionDepth: 0 },
    };
    const complete = compileGoalGraph(base).graph;
    expect(complete.enumeration).toBe('complete');
    expect(complete.alternatives.map((a) => a.binding.kind === 'source.admit' && a.binding.source).sort()).toEqual([
      'alpha',
      'beta',
      'omega',
      'zebra',
    ]);
    // Two roots, four source records, two goal lookups and four matching entries.
    expect(complete.stats.examined).toBe(12);
    const bounded = compileGoalGraph({ ...base, roots: [length('A', 'B')], limits: { work: 8 } }).graph;
    expect(bounded.enumeration).toBe('bounded');
    expect(bounded.stats.examined).toBe(8);
    expect(bounded.alternatives.map((a) => a.binding.kind === 'source.admit' && a.binding.source).sort()).toEqual(['beta', 'zebra']);
    expect(compileGoalGraph({ ...base, limits: { work: 2 } }).graph.alternatives).toEqual([]);
  });

  it('rejects foreign point definitions and theorem identities rather than widening the domain', () => {
    expect(() => compileGoalGraph({ ...request(), roots: [length('A', 'D')] })).toThrow('point domain');
    const numericClaim: Claim = { kind: 'length-sq', segment: ['A', 'B'], value: q('99') };
    expect(() => compileGoalGraph({ ...request(), roots: [numericClaim] })).toThrow('value-free metric patterns');
    const divided = freezeSnapshot({
      ...snapshot,
      points: { ...snapshot.points, K: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'D' } } },
    });
    expect(() =>
      compileGoalGraph({ ...request(), snapshot: divided, domain: { ...request().domain, points: ['A', 'B', 'C', 'K'] } }),
    ).toThrow('definition-closed');
    const wrong = {
      ...areaRightTriangle,
      *backward(): Iterable<BackwardObligation> {
        yield { binding: { kind: 'area.heron', triangle: ['A', 'B', 'C'] }, premises: [], conditions: [] };
      },
    };
    expect(() => compileGoalGraph(request([wrong, areaHeron]))).toThrow('theorem identity');
  });
});

it('adapts only the declared ordered premise lists while preserving raw checks and co-outputs', () => {
  const a: Claim = { ...length('A', 'B'), value: q('1') } as Claim;
  const b: Claim = { ...length('A', 'C'), value: q('1') } as Claim;
  const c: Claim = { ...length('A', 'D'), value: q('1') } as Claim;
  const binding = { kind: 'metric.equal-segment', first: ['A', 'B'], second: ['B', 'C'] } as const;
  const outputs: Claim[] = [{ ...length('B', 'C'), value: q('2') } as Claim, c];
  const original = graphRule(binding, [a, b], outputs, 7);
  const rule = {
    ...original,
    boundDiscovery: {
      version: 1 as const,
      propose(view: RuleView) {
        return original.propose(view);
      },
    },
  };
  const make = (includeActual: boolean) =>
    compileGoalGraph({
      ...request([rule]),
      roots: [length('B', 'C')],
      domain: { ...request([rule]).domain, points: ['A', 'B', 'C', 'D'], expansionDepth: 1 },
      *expand(view) {
        if (view.goal.kind !== 'length-sq' || !view.goal.segment.includes('B') || !view.goal.segment.includes('C')) return;
        yield { binding, premises: [length('A', 'B'), length('A', 'D')], conditions: [] };
        yield {
          binding,
          premises: includeActual ? [length('A', 'B'), length('A', 'C')] : [length('A', 'C'), length('A', 'D')],
          conditions: [],
        };
      },
    });
  const view = { snapshot, facts: [a, b, c].map((claim) => ({ key: factKey(claim), claim })), spend: () => true };
  expect([...goalGraphRules(make(false))[0].propose(view)]).toEqual([]);
  const adapted = goalGraphRules(make(true))[0];
  expect([...adapted.propose(view)]).toHaveLength(1);
  expect(adapted.check).toBe(rule.check);
  expect(adapted.cost).toBe(7);
  expect(adapted.check(snapshot, binding, [a, b])?.outputs).toEqual(outputs);
  if (adapted.discovery?.kind !== 'finite-demands') throw Error('Expected finite bound alternatives');
  expect(adapted.discovery.demands.map((demand) => stableKey(demand.shapes)).sort()).toEqual(
    [
      [factShape(a), factShape(c)],
      [factShape(a), factShape(b)],
    ]
      .map((shapes) => stableKey(shapes.sort()))
      .sort(),
  );
  if (!adapted.discovery?.propose) throw Error('Expected a discovery descriptor');
  expect([...adapted.discovery.propose(view, binding)]).toHaveLength(1);
  expect(factShape(outputs[1])).not.toBe(factShape(outputs[0]));
});

it('discovers an early checked OR producer and its later rival without waiting for an unrelated lane', async () => {
  const { squareCentre } = await import('../rules/pilotSquarePyramid');
  const { createProofAgenda } = await import('../claim/agenda');
  const cycle = ['A', 'B', 'C', 'D'] as const;
  const local = freezeSnapshot({
    points: { A: fixed(0, 0, 0), B: fixed(2, 0, 0), C: fixed(2, 2, 0), D: fixed(0, 2, 0), O: fixed(1, 1, 0) },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const square: Claim = { kind: 'square', cycle };
  const early: Claim = { kind: 'division', point: 'O', a: 'A', b: 'C', t: q('1/2') };
  const late: Claim = { kind: 'division', point: 'O', a: 'B', b: 'D', t: q('1/2') };
  const binding = { kind: 'square.centre', square: cycle, centre: 'O' } as const;
  const root: ClaimPattern = { kind: 'centre', point: 'O', square: cycle };
  const declaredRule = {
    ...squareCentre,
    boundDiscovery: undefined,
    *propose(): Iterable<import('../claim/types').RuleProposal> {
      throw Error('A declared graph must not invoke theorem enumeration');
    },
  };
  const compiled = compileGoalGraph({
    ...request([declaredRule]),
    snapshot: local,
    roots: [root],
    domain: { ...request([declaredRule]).domain, points: ['A', 'B', 'C', 'D', 'O'], expansionDepth: 1 },
    *expand(view) {
      if (view.goal.kind !== 'centre') return;
      for (const division of [early, late]) yield { binding, premises: [square, division], conditions: [] };
    },
  });
  const accepted: Claim[][] = [];
  const facts = new Map<string, Claim>();
  let spent = 0,
    stopped = false;
  const busy = {
    ...squareCentre,
    id: 'area.heron' as const,
    discovery: { kind: 'finite-demands' as const, demands: [], *propose() {} },
    *deferredDiscovery(view: RuleView) {
      while (view.spend()) {
        /* Charge unrelated work until the original quota. */
      }
    },
  };
  const agenda = createProofAgenda<string>({
    rules: [...goalGraphRules(compiled, { gated: true, boundRequests: true }), busy],
    view: (spend, shapes) => ({
      snapshot: local,
      spend,
      facts: [...facts].filter(([, claim]) => !shapes || shapes.includes(factShape(claim))).map(([key, claim]) => ({ key, claim })),
    }),
    frontier: (key) => ({ revision: facts.has(key) ? 1 : 0, alternatives: facts.has(key) ? [key] : [] }),
    identity: (key) => key,
    spend() {
      if (spent++ < 256) return true;
      stopped = true;
      return false;
    },
    stopped: () => stopped,
    valid: () => true,
    admit(proposal) {
      const premises = proposal.premises.map((key) => facts.get(key)!);
      const result = squareCentre.check(local, proposal.binding, premises);
      expect(result?.outputs).toEqual([root]);
      accepted.push(premises);
      if (accepted.length === 1) publish(late);
    },
  });
  function publish(claim: Claim) {
    const key = factKey(claim);
    facts.set(key, claim);
    agenda.notify([claim], [key]);
  }
  publish(square);
  publish(early);
  agenda.run();
  expect(accepted).toEqual([
    [square, early],
    [square, late],
  ]);
  expect(stopped).toBe(true);
});

it('resumes the same grounding past a quick work cap and matches the finite theorem alternatives', () => {
  const bounded = compileGoalGraph({ ...request(), limits: { ...request().limits, work: 1 } });
  expect(bounded.graph.enumeration).toBe('bounded');
  const job = createGoalGraphJob({ ...request(), limits: { ...request().limits, work: 1 } });
  let completed;
  let last = 0;
  for (let slices = 0; slices < 1024 && !completed; slices++) {
    completed = job.resume(1);
    expect(job.examined).toBeGreaterThanOrEqual(last);
    last = job.examined;
  }
  expect(completed).toBeDefined();
  expect(completed!.graph.enumeration).toBe('complete');
  const root = completed!.graph.roots[0];
  const methods = completed!.graph.alternatives
    .filter((alternative) => alternative.target === root)
    .map(({ binding }) => (binding.kind === 'area.right-triangle' ? `${binding.kind}:${binding.rightVertex}` : binding.kind))
    .sort();
  expect(methods).toEqual(['area.equilateral', 'area.heron', 'area.right-triangle:A', 'area.right-triangle:B', 'area.right-triangle:C']);
  const ordinary = compileGoalGraph(request());
  expect(completed!.graph.alternatives).toEqual(ordinary.graph.alternatives);
  expect(completed!.graph.nodes).toEqual(ordinary.graph.nodes);
});

it('retains a paused grounding cursor at the resident row ceiling', () => {
  const job = createGoalGraphJob({ ...request(), limits: { ...request().limits, alternatives: 1 } });
  for (let at = 0; at < 1024 && !job.resourcePause.length; at++) expect(job.resume(1)).toBeUndefined();
  expect(job.resourcePause).toEqual(['alternatives']);
  const used = job.examined;
  expect(job.resume(1)).toBeUndefined();
  expect(job.examined).toBe(used);
});

it('owns the declaration and registry before the first grounding slice', () => {
  const original = { ...request(), roots: [structuredClone(triangle)] };
  const job = createGoalGraphJob(original);
  original.roots.length = 0;
  (original.registry as RuleRegistry[number][]).length = 0;
  let completed;
  for (let at = 0; at < 1024 && !completed; at++) completed = job.resume(1);
  expect(completed?.graph.roots).toHaveLength(1);
  expect(completed?.registry).toHaveLength(4);
  expect(completed?.graph.enumeration).toBe('complete');
});
