import { describe, expect, it } from 'vitest';
import { resourceClosureProblemView, type ResourceClosureProblem } from './resourceClosure';
import {
  compileResourceClosureDecision,
  resourceClosureDecisionView,
  decodeResourceClosureAssignment,
  serializeResourceClosureDecision,
  parseResourceClosureDimacsResult,
  type ResourceClosureDecision,
  type ResourceClosureSatModel,
} from './resourceClosureEncoding';
import {
  resourceInstance as rule,
  resourceProblem,
  admittedResourceProblem,
  naiveResourceHeights,
  resourceSubsets,
  tinyResourceProblems,
  fixedCnfAssignment,
  sharedResourceControls,
} from './resourceClosureFixture.testSupport';

function compiled(problem: ResourceClosureProblem, cost: number, generation = 0): ResourceClosureDecision {
  const result = compileResourceClosureDecision(problem, { maximumCost: cost, generation });
  if (result.status !== 'compiled') throw Error(result.reason);
  return result.decision;
}
function fixedModel(decision: ResourceClosureDecision, resources: readonly string[]): ResourceClosureSatModel | null {
  const view = resourceClosureDecisionView(decision),
    paid = new Set(resources);
  const values = fixedCnfAssignment(
    view.cnf,
    view.payments.map(({ resource, literal }) => (paid.has(resource) ? literal : -literal)),
  );
  return values && { binding: view.binding, values };
}

describe('shared exact resource reachability encoding', () => {
  it('is equisatisfiable with independent depth closure for every tiny payment and cost bound', () => {
    let problems = 0,
      valuations = 0;
    for (const input of tinyResourceProblems()) {
      const problem = admittedResourceProblem(input),
        atoms = [...input.atoms].sort();
      for (let maximum = 0; maximum <= Object.keys(input.weights).length + 1; maximum++) {
        const decision = compiled(problem, maximum),
          view = resourceClosureDecisionView(decision);
        expect(view.binding.effectiveDepth).toBe(Math.min(input.depth, maximum + 1));
        for (const resources of resourceSubsets(input)) {
          const heights = naiveResourceHeights(input, resources);
          const expected = resources.length <= maximum && input.roots.every((root) => heights[atoms.indexOf(root)] > 0);
          const model = fixedModel(decision, resources);
          expect(model !== null).toBe(expected);
          if (model) {
            const checked = decodeResourceClosureAssignment(decision, model);
            expect(checked.status).toBe('feasible');
            if (checked.status !== 'feasible') throw Error(checked.reason);
            expect(checked.witness.cost).toBeLessThanOrEqual(maximum);
            expect(checked.witness.height).toBeLessThanOrEqual(input.depth);
          }
          valuations++;
        }
      }
      problems++;
    }
    expect(problems).toBe(1092);
    expect(valuations).toBeGreaterThan(10_000);
  });

  it('enforces both directions, empty-premise height one and the exact height boundary', () => {
    const self = admittedResourceProblem(resourceProblem([rule('Loop', ['f'], ['f'])], ['f'], 3));
    expect(fixedModel(compiled(self, 1), ['work:Loop'])).toBeNull();
    const input = resourceProblem(
      [rule('Source', [], ['s'], true), rule('Chain1', ['s'], ['f']), rule('Chain2', ['f'], ['g']), rule('Direct', ['s'], ['g'])],
      ['g'],
      2,
    );
    const problem = admittedResourceProblem(input);
    expect(fixedModel(compiled(problem, 2), ['work:Chain1', 'work:Chain2'])).toBeNull();
    const direct = fixedModel(compiled(problem, 1), ['work:Direct']);
    expect(direct).not.toBeNull();
    const deeper = admittedResourceProblem({ ...input, depth: 3 });
    expect(fixedModel(compiled(deeper, 2), ['work:Chain1', 'work:Chain2'])).not.toBeNull();
    const free = admittedResourceProblem(resourceProblem([rule('Given', [], ['f'], true)], ['f'], 1));
    expect(fixedModel(compiled(free, 0), [])).not.toBeNull();
    const zero = admittedResourceProblem(resourceProblem([rule('Given', [], ['f'], true)], ['f'], 0));
    expect(fixedModel(compiled(zero, 0), [])).toBeNull();
  });

  it('uses original full depth for shared resources, free chains and performed-prefix roots', () => {
    for (const fixture of sharedResourceControls())
      for (let depth = 0; depth <= 4; depth++) {
        const input = { ...fixture, depth },
          problem = admittedResourceProblem(input),
          atoms = [...input.atoms].sort();
        for (let maximum = 0; maximum <= Object.keys(input.weights).length + 1; maximum++) {
          const decision = compiled(problem, maximum),
            view = resourceClosureDecisionView(decision);
          expect(view.binding.effectiveDepth).toBe(depth);
          expect(view.binding.profile).toBe(input.profile);
          expect(view.binding.metric).toBe(input.metric);
          for (const resources of resourceSubsets(input)) {
            const expected = naiveResourceHeights(input, resources),
              model = fixedModel(decision, resources);
            expect(model !== null).toBe(resources.length <= maximum && input.roots.every((root) => expected[atoms.indexOf(root)] > 0));
            if (model) {
              const result = decodeResourceClosureAssignment(decision, model);
              if (result.status !== 'feasible') throw Error(result.reason);
              expect(result.witness.cost).toBeLessThanOrEqual(maximum);
              expect(result.witness.height).toBeLessThanOrEqual(depth);
            }
          }
        }
      }
    const repeated = sharedResourceControls()[0],
      deep = compiled(admittedResourceProblem(repeated), 2),
      shallow = compiled(admittedResourceProblem({ ...repeated, depth: 3 }), 2);
    expect(fixedModel(deep, ['d', 'e'])).not.toBeNull();
    expect(fixedModel(shallow, ['d', 'e'])).toBeNull();
    const free = sharedResourceControls()[1];
    expect(fixedModel(compiled(admittedResourceProblem(free), 0), [])).not.toBeNull();
    expect(fixedModel(compiled(admittedResourceProblem({ ...free, depth: 2 }), 0), [])).toBeNull();
  });

  it('counts unowned affordable padding in PB while the checked used union excludes it', () => {
    const input = sharedResourceControls().at(-1)!,
      problem = admittedResourceProblem(input),
      decision = compiled(problem, 2),
      model = fixedModel(decision, ['r', 'unused']);
    if (!model) throw Error('Expected padded shared model');
    const result = decodeResourceClosureAssignment(decision, model);
    if (result.status !== 'feasible') throw Error(result.reason);
    expect(result.witness.cost).toBe(1);
    expect(result.witness.usedResources).toEqual(['r']);
    expect(result.witness.wire.availableResources).toEqual(['r', 'unused']);
    expect(fixedModel(compiled(problem, 1), ['r', 'unused'])).toBeNull();
    expect(admittedResourceProblem({ ...input, weights: { r: 1 } }).identity).not.toBe(problem.identity);
  });

  it('shares one bundle gate and preserves exact raw output and ordered role slots', () => {
    const input = resourceProblem([rule('P', [], ['AB=2', 'BA=2', 'AB=2']), rule('G', ['AB=2', 'AB=2'], ['g'])], ['g'], 2);
    const problem = admittedResourceProblem(input),
      decision = compiled(problem, 2);
    const model = fixedModel(decision, ['work:P', 'work:G']);
    if (!model) throw Error('Expected fixed model');
    const decoded = decodeResourceClosureAssignment(decision, model);
    if (decoded.status !== 'feasible') throw Error(decoded.reason);
    const p = decoded.witness.wire.nodes.findIndex((node) => node.instance === 'P');
    const g = decoded.witness.wire.nodes.find((node) => node.instance === 'G')!;
    expect(g.premises).toEqual([
      { node: p, output: 0 },
      { node: p, output: 0 },
    ]);
    expect(resourceClosureProblemView(problem).instances.find((node) => node.id === 'P')!.outputs).toHaveLength(3);
  });

  it('uses actual connected resource union as the checked upper bound', () => {
    const problem = admittedResourceProblem(resourceProblem([rule('A', [], ['a']), rule('Unused', [], ['z'])], ['a']));
    const decision = compiled(problem, 2),
      model = fixedModel(decision, ['work:A', 'work:Unused']);
    if (!model) throw Error('Expected fixed model');
    const result = decodeResourceClosureAssignment(decision, model);
    if (result.status !== 'feasible') throw Error(result.reason);
    expect(result.witness.wire.availableResources).toHaveLength(2);
    expect(result.witness.cost).toBe(1);
    expect(result.witness.usedResources).toEqual(['work:A']);
    expect(result.stats.work).toBeGreaterThan(result.stats.verifiedLiterals);
    expect(result.stats.closure!.finalizeWork).toBeGreaterThan(0);
  });

  it('rejects foreign decisions, cloned/stale bindings, partial models and false clauses', () => {
    const problem = admittedResourceProblem(resourceProblem([rule('A', [], ['a'])], ['a']));
    const decision = compiled(problem, 1, 4),
      model = fixedModel(decision, ['work:A']);
    if (!model) throw Error('Expected model');
    expect(() => resourceClosureDecisionView({} as ResourceClosureDecision)).toThrow('Foreign');
    expect(decodeResourceClosureAssignment(compiled(problem, 1, 5), model).status).toBe('unsupported');
    expect(decodeResourceClosureAssignment(decision, { ...model, binding: { ...model.binding } }).status).toBe('unsupported');
    expect(decodeResourceClosureAssignment(decision, { ...model, values: model.values.slice(1) }).status).toBe('unsupported');
    const falseTruth = model.values.map((value) => (value === 1 ? -1 : value));
    expect(decodeResourceClosureAssignment(decision, { ...model, values: falseTruth }).status).toBe('unsupported');
    const duplicate = [...model.values];
    duplicate[1] = duplicate[0];
    expect(decodeResourceClosureAssignment(decision, { ...model, values: duplicate }).status).toBe('unsupported');
    expect(Object.isFrozen(resourceClosureDecisionView(decision).cnf.clauses)).toBe(true);
    expect(Object.isFrozen(resourceClosureDecisionView(decision).cnf.clauses[0])).toBe(true);
  });

  it('reports compile/model/closure cutoffs as inconclusive without a lower-bound claim', () => {
    const problem = admittedResourceProblem(resourceProblem([rule('A', [], ['a'])], ['a']));
    expect(compileResourceClosureDecision(problem, { maximumCost: 1, generation: 0 }, { limits: { variables: 1 } }).status).toBe(
      'inconclusive',
    );
    expect(compileResourceClosureDecision(problem, { maximumCost: 1, generation: 0 }, { work: 0 }).status).toBe('inconclusive');
    expect(compileResourceClosureDecision(problem, { maximumCost: 1, generation: 0 }, { checkpoint: () => false }).status).toBe(
      'inconclusive',
    );
    const decision = compiled(problem, 1),
      model = fixedModel(decision, ['work:A']);
    if (!model) throw Error('Expected model');
    for (const options of [{ work: 0 }, { bytes: 0 }, { closureLimits: { work: 0 } }, { finalizeWork: 0 }, { checkpoint: () => false }]) {
      const result = decodeResourceClosureAssignment(decision, model, options);
      expect(result.status).toBe('inconclusive');
      expect('lowerBound' in result).toBe(false);
    }
    const complete = decodeResourceClosureAssignment(decision, model);
    if (complete.status !== 'feasible') throw Error(complete.reason);
    const limited = decodeResourceClosureAssignment(decision, model, { work: complete.stats.work - 1 });
    expect(limited.status).toBe('inconclusive');
    expect(limited.stats.work).toBeLessThanOrEqual(complete.stats.work - 1);
  });

  it('keeps strict engineering SAT parsing and unverified UNSAT separate from proof receipts', () => {
    const problem = admittedResourceProblem(resourceProblem([rule('A', [], ['a'])], ['a']));
    const decision = compiled(problem, 1),
      model = fixedModel(decision, ['work:A']);
    if (!model) throw Error('Expected model');
    const output = `s SATISFIABLE\nv ${model.values.join(' ')} 0\n`;
    expect(parseResourceClosureDimacsResult(decision, output, 10).status).toBe('sat');
    expect(parseResourceClosureDimacsResult(decision, output, 0).status).toBe('inconclusive');
    expect(parseResourceClosureDimacsResult(decision, 's SATISFIABLE\nv 1 0\n', 10).status).toBe('inconclusive');
    const unsat = parseResourceClosureDimacsResult(decision, 's UNSATISFIABLE\n', 20);
    expect(unsat.status).toBe('backend-unsat');
    expect('lowerBound' in unsat).toBe(false);
    expect(parseResourceClosureDimacsResult(decision, 's UNKNOWN\n', 0).status).toBe('inconclusive');
    const first = serializeResourceClosureDecision(decision),
      second = serializeResourceClosureDecision(decision);
    expect(first).toBe(second);
    expect(first.status).toBe('serialized');
    if (first.status === 'serialized') expect(first.dimacs).toMatch(/^p cnf /);
  });
});
