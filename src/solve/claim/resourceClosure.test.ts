import { describe, expect, it } from 'vitest';
import {
  validateResourceClosureProblem,
  resourceClosureProblemView,
  createResourceClosureOracle,
  checkResourceClosureWitness,
  resourceClosureWitnessView,
  RESOURCE_CLOSURE_FINALIZE_WORK,
  RESOURCE_CLOSURE_RAW_PROFILE,
  RESOURCE_CLOSURE_SHARED_PROFILE,
  RESOURCE_CLOSURE_SHARED_METRIC,
  type ResourceClosureProblemInput,
  type ResourceClosureProblem,
} from './resourceClosure';
import {
  resourceInstance as rule,
  resourceProblem,
  admittedResourceProblem,
  completedResourceClosure,
  naiveResourceHeights,
  resourceSubsets,
  tinyResourceProblems,
  sharedResourceControls,
  sharedResourceProblem,
  sharedResourceInstance,
} from './resourceClosureFixture.testSupport';

describe('exact bounded resource closure', () => {
  it('matches a separate simultaneous-layer oracle for the entire two-fact finite envelope', () => {
    let cases = 0;
    for (const input of tinyResourceProblems()) {
      const problem = admittedResourceProblem(input);
      for (const resources of resourceSubsets(input)) {
        const expected = naiveResourceHeights(input, resources);
        const result = completedResourceClosure(problem, resources, cases % 2 ? 1 : 7);
        expect(['feasible', 'infeasible']).toContain(result.status);
        if (result.status !== 'feasible' && result.status !== 'infeasible') throw Error(result.reason);
        expect(result.heights).toEqual(expected);
        expect(result.status === 'feasible').toBe(input.roots.every((root) => expected[[...input.atoms].sort().indexOf(root)] > 0));
        if (result.status === 'feasible') {
          expect(result.witness.authority).toBe('plain-p0-only');
          expect(checkResourceClosureWitness(problem, result.witness.wire).status).toBe('feasible');
        }
      }
      cases++;
    }
    expect(cases).toBe(1092);
  });

  it('keeps repeated roles, duplicate raw slots and full multioutput descriptors', () => {
    const input = resourceProblem([rule('Given', [], ['a', 'a', 'b'], true), rule('G', ['a', 'a', 'b'], ['g'])], ['g'], 2);
    const problem = admittedResourceProblem(input),
      result = completedResourceClosure(problem, ['work:G'], 1);
    expect(result.status).toBe('feasible');
    if (result.status !== 'feasible') throw Error('Expected fixture proof');
    expect(result.witness.height).toBe(2);
    expect(result.witness.wire.nodes[0].activeOutputs).toEqual([0, 2]);
    expect(result.witness.wire.nodes[1].premises).toEqual([
      { node: 0, output: 0 },
      { node: 0, output: 0 },
      { node: 0, output: 2 },
    ]);
    expect(resourceClosureProblemView(problem).instances.find((instance) => instance.id === 'Given')!.outputs).toEqual(['a', 'a', 'b']);
  });

  it('distinguishes affordable payment from actual used work and trims padding', () => {
    const problem = admittedResourceProblem(resourceProblem([rule('A', [], ['a']), rule('Unused', [], ['z'])], ['a']));
    const result = completedResourceClosure(problem, ['work:A', 'work:Unused']);
    expect(result.status).toBe('feasible');
    if (result.status !== 'feasible') throw Error('Expected proof');
    expect(result.witness.cost).toBe(1);
    expect(result.witness.usedResources).toEqual(['work:A']);
    expect(result.witness.wire.availableResources).toEqual(['work:A', 'work:Unused']);
    expect(result.witness.wire.nodes.map((node) => node.instance)).toEqual(['A']);
  });

  it('owns all data and binds source, declarations, coverage, roles, bundles and roots', () => {
    const input = resourceProblem([rule('A', [], ['a'])], ['a']);
    const admitted = admittedResourceProblem(input),
      identity = admitted.identity;
    (input.instances[0].outputs as string[])[0] = 'changed';
    (input.weights as Record<string, number>)['work:A'] = 99;
    expect(completedResourceClosure(admitted, ['work:A']).status).toBe('feasible');
    expect(admitted.identity).toBe(identity);
    const clean = resourceProblem([rule('A', [], ['a'])], ['a']);
    for (const changed of [
      { ...clean, context: { ...clean.context, source: 'other' } },
      { ...clean, context: { ...clean.context, declarations: '["other-plane"]' } },
      { ...clean, context: { ...clean.context, generationCoverage: 'complete' as const } },
      { ...clean, roots: [] },
      { ...clean, depth: 2 },
      { ...clean, instances: [rule('A', [], ['a', 'a'])] },
    ])
      expect(admittedResourceProblem(changed).identity).not.toBe(identity);
    expect(admittedResourceProblem({ ...clean, label: 'another display label' }).identity).toBe(identity);
    const foreign = { ...admitted } as ResourceClosureProblem;
    expect(createResourceClosureOracle(foreign, ['work:A']).status).toBe('unsupported');
    expect(Object.isFrozen(resourceClosureProblemView(admitted).instances[0].outputs)).toBe(true);
  });

  it('retains unproduced declared atoms as unreachable and handles empty roots and depth zero', () => {
    const input = resourceProblem([rule('G', ['missing'], ['g'])], ['g']);
    expect(completedResourceClosure(admittedResourceProblem(input), ['work:G']).status).toBe('infeasible');
    const free = resourceProblem([rule('Given', [], ['s'], true)], ['s'], 0);
    expect(completedResourceClosure(admittedResourceProblem(free), []).status).toBe('infeasible');
    const empty = resourceProblem([], [], 0);
    const result = completedResourceClosure(admittedResourceProblem(empty), []);
    expect(result.status).toBe('feasible');
    if (result.status === 'feasible') expect([result.witness.cost, result.witness.height]).toEqual([0, 0]);
  });

  it('refuses generalized profile shortcuts rather than changing their mathematics', () => {
    const base = resourceProblem([rule('A', [], ['a']), rule('B', ['a'], ['b'])], ['b']);
    const mutate = (changes: Partial<ResourceClosureProblemInput>) =>
      validateResourceClosureProblem({ ...base, ...changes } as ResourceClosureProblemInput);
    expect(mutate({ goalContract: 'method-qualified' as never }).status).toBe('unsupported');
    expect(mutate({ weights: { 'work:A': 2, 'work:B': 1 } }).status).toBe('unsupported');
    expect(mutate({ instances: [{ ...base.instances[0], core: ['work:B'] }, base.instances[1]] }).status).toBe('unsupported');
    expect(mutate({ instances: [rule('Given', [], ['a'], true), { ...rule('Free', ['a'], ['b']), core: [] }], weights: {} }).status).toBe(
      'unsupported',
    );
    expect(mutate({ instances: [{ ...base.instances[0], ports: [['work:A']] }, base.instances[1]] }).status).toBe('unsupported');
    expect(mutate({ instances: [{ ...base.instances[0], introduces: ['P'] }, base.instances[1]] }).status).toBe('unsupported');
    expect(mutate({ instances: [{ ...base.instances[0], rule: 'source.admit' }, base.instances[1]] }).status).toBe('unsupported');
    expect(mutate({ atoms: ['a'] }).status).toBe('unsupported');
    expect(mutate({ occurrenceLimit: 1 }).status).toBe('unsupported');
  });

  it('keeps the explicit shared profile separate and checks every required core resource', () => {
    for (const fixture of sharedResourceControls())
      for (let depth = 0; depth <= 4; depth++) {
        const input = { ...fixture, depth },
          problem = admittedResourceProblem(input),
          atoms = [...input.atoms].sort();
        expect(problem.profile).toBe(RESOURCE_CLOSURE_SHARED_PROFILE);
        expect(problem.metric).toBe(RESOURCE_CLOSURE_SHARED_METRIC);
        for (const resources of resourceSubsets(input)) {
          const expected = naiveResourceHeights(input, resources),
            result = completedResourceClosure(problem, resources, 1);
          expect(['feasible', 'infeasible']).toContain(result.status);
          if (result.status !== 'feasible' && result.status !== 'infeasible') throw Error(result.reason);
          expect(result.heights).toEqual(expected);
          expect(result.status === 'feasible').toBe(input.roots.every((root) => expected[atoms.indexOf(root)] > 0));
          if (result.status === 'feasible') expect(checkResourceClosureWitness(problem, result.witness.wire).status).toBe('feasible');
        }
      }
    const input = sharedResourceProblem([sharedResourceInstance('Both', [], 'g', ['r', 's'])], ['g']);
    const result = completedResourceClosure(admittedResourceProblem(input), ['r', 's']);
    if (result.status !== 'feasible') throw Error('Expected conjunction proof');
    expect(result.witness.usedResources).toEqual(['r', 's']);
    expect(result.witness.cost).toBe(2);
    const raw = resourceProblem([rule('A', [], ['a'])], ['a']);
    expect(admittedResourceProblem(raw).identity).toBe(admittedResourceProblem({ ...raw, profile: RESOURCE_CLOSURE_RAW_PROFILE }).identity);
    expect(validateResourceClosureProblem({ ...input, profile: RESOURCE_CLOSURE_RAW_PROFILE } as never).status).toBe('unsupported');
    expect(validateResourceClosureProblem({ ...raw, profile: RESOURCE_CLOSURE_SHARED_PROFILE } as never).status).toBe('unsupported');
  });

  it('rejects malformed shared transitions and preserves distinct full typed instances', () => {
    const input = sharedResourceProblem([sharedResourceInstance('A', [], 'g', ['r'])], ['g']);
    for (const instance of [
      { ...input.instances[0], core: ['r', 'r'] },
      { ...input.instances[0], core: ['foreign'] },
      { ...input.instances[0], outputs: ['g', 'g'], ports: [[], []] },
      { ...input.instances[0], ports: [['r']] },
    ])
      expect(validateResourceClosureProblem({ ...input, instances: [instance] }).status).toBe('unsupported');
    expect(validateResourceClosureProblem({ ...input, weights: { r: 2 } }).status).toBe('unsupported');
    const qualified = sharedResourceControls()[0],
      result = completedResourceClosure(admittedResourceProblem(qualified), ['d', 'e']);
    if (result.status !== 'feasible') throw Error('Expected full typed chain');
    expect(result.witness.height).toBe(4);
    expect(result.witness.cost).toBe(2);
    expect(result.witness.wire.nodes.filter((node) => node.instance.startsWith('e:'))).toHaveLength(2);
    const explanation = sharedResourceProblem(
      [sharedResourceInstance('Given', [], 's'), { ...sharedResourceInstance('ExplainedSource', ['s'], 'g'), rule: 'source.admit' }],
      ['g'],
    );
    expect(completedResourceClosure(admittedResourceProblem(explanation), []).status).toBe('feasible');
    const observationalSource = sharedResourceProblem(
      [{ ...sharedResourceInstance('PricedTransition', [], 'g', ['r']), rule: 'source.admit' }],
      ['g'],
    );
    const priced = admittedResourceProblem(observationalSource);
    expect(completedResourceClosure(priced, []).status).toBe('infeasible');
    expect(completedResourceClosure(priced, ['r']).status).toBe('feasible');
  });

  it('does not turn cancellation, cutoff or a partial layer into infeasibility', () => {
    const problem = admittedResourceProblem(resourceProblem([rule('Given', [], ['s'], true), rule('G', ['s'], ['g'])], ['g']));
    expect(createResourceClosureOracle(problem, ['work:G'], { limits: { bytes: 0 } }).status).toBe('inconclusive');
    const cancelled = createResourceClosureOracle(problem, ['work:G'], { checkpoint: () => false });
    expect(cancelled.status).toBe('inconclusive');
    const limited = createResourceClosureOracle(problem, ['work:G'], { limits: { work: 3 } });
    expect(limited.status).toBe('running');
    if (limited.status === 'running') expect(limited.oracle.advance().status).toBe('inconclusive');
    const created = createResourceClosureOracle(problem, ['work:G'], { finalizeWork: 0 });
    expect(created.status).toBe('running');
    if (created.status === 'running') {
      let result = created.oracle.advance(1);
      expect(result.status).toBe('running');
      expect('heights' in result).toBe(false);
      while (result.status === 'running') result = created.oracle.advance(1);
      expect(result.status).toBe('inconclusive');
      expect(result.stats.finalizeWork).toBeLessThanOrEqual(RESOURCE_CLOSURE_FINALIZE_WORK);
    }
  });

  it('rejects wrong slots, disconnected nodes and foreign checked witness handles', () => {
    const input = resourceProblem([rule('A', [], ['a', 'b']), rule('G', ['a'], ['g'])], ['g']);
    const problem = admittedResourceProblem(input),
      result = completedResourceClosure(problem, ['work:A', 'work:G']);
    if (result.status !== 'feasible') throw Error('Expected proof');
    const wire = result.witness.wire;
    const wrong = {
      ...wire,
      nodes: wire.nodes.map((node, index) => (index === 1 ? { ...node, premises: [{ node: 0, output: 1 }] } : node)),
    };
    expect(checkResourceClosureWitness(problem, wrong).status).toBe('unsupported');
    expect(() => resourceClosureWitnessView(admittedResourceProblem(input), result.witness)).toThrow('Foreign');
    expect(checkResourceClosureWitness(problem, { ...wire, problemIdentity: 'foreign' }).status).toBe('unsupported');
  });
});
