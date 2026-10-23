import type { ResourceClosureCnfSnapshot } from './resourceClosureEncoding';
import {
  RESOURCE_CLOSURE_METRIC,
  RESOURCE_CLOSURE_SHARED_METRIC,
  RESOURCE_CLOSURE_SHARED_PROFILE,
  validateResourceClosureProblem,
  createResourceClosureOracle,
  type ResourceClosureInstance,
  type ResourceClosureProblemInput,
  type ResourceClosureProblem,
  type ResourceClosureRawInput,
  type ResourceClosureSharedInput,
} from './resourceClosure';

export function resourceInstance(
  id: string,
  hypotheses: readonly string[],
  outputs: readonly string[],
  source = false,
): ResourceClosureInstance {
  return {
    id,
    rule: source ? 'source.admit' : `fixture.${id}`,
    revision: 1,
    binding: '{}',
    metadata: '{}',
    hypotheses,
    outputs,
    core: source ? [] : [`work:${id}`],
    ports: outputs.map(() => []),
    introduces: [],
  };
}
export function resourceProblem(
  instances: readonly ResourceClosureInstance[],
  roots: readonly string[],
  depth = 3,
): ResourceClosureRawInput {
  return {
    label: 'finite fixture',
    metric: RESOURCE_CLOSURE_METRIC,
    goalContract: 'unqualified-raw-roots',
    context: { source: 'fixture-source', proof: '{}', declarations: '[]', generationCoverage: 'prefix' },
    atoms: [...new Set([...roots, ...instances.flatMap((instance) => [...instance.hypotheses, ...instance.outputs])])].sort(),
    instances,
    roots,
    weights: Object.fromEntries(instances.flatMap((instance) => instance.core.map((id) => [id, 1]))),
    depth,
    occurrenceLimit: instances.length,
  };
}
export function sharedResourceProblem(
  instances: readonly ResourceClosureInstance[],
  roots: readonly string[],
  depth = 3,
  padding: readonly string[] = [],
): ResourceClosureSharedInput {
  const input = resourceProblem(instances, roots, depth);
  return {
    ...input,
    profile: RESOURCE_CLOSURE_SHARED_PROFILE,
    metric: RESOURCE_CLOSURE_SHARED_METRIC,
    goalContract: 'finite-typed-roots',
    weights: { ...input.weights, ...Object.fromEntries(padding.map((id) => [id, 1])) },
  };
}
export function sharedResourceInstance(
  id: string,
  hypotheses: readonly string[],
  output: string,
  core: readonly string[] = [],
): ResourceClosureInstance {
  return { ...resourceInstance(id, hypotheses, [output]), core };
}
export function sharedResourceControls(): readonly ResourceClosureSharedInput[] {
  const rule = sharedResourceInstance;
  return [
    // The two e transitions are distinct full typed instances sharing the same raw work.
    sharedResourceProblem(
      [
        rule('Source', [], 's:{}'),
        rule('e:{}', ['s:{}'], 'f:{M}', ['e']),
        rule('d:{M}', ['f:{M}'], 's:{M,N}', ['d']),
        rule('e:{M,N}', ['s:{M,N}'], 'f:{M,N}', ['e']),
      ],
      ['f:{M,N}'],
      4,
    ),
    sharedResourceProblem([rule('Source', [], 's'), rule('Free1', ['s'], 'f'), rule('Free2', ['f'], 'g')], ['g']),
    sharedResourceProblem([rule('Both', [], 'g', ['r', 's'])], ['g']),
    sharedResourceProblem([rule('Left', [], 'a', ['r']), rule('Right', [], 'b', ['r']), rule('Join', ['a', 'b'], 'g')], ['g']),
    sharedResourceProblem([rule('Loop', ['g'], 'g', ['r'])], ['g']),
    sharedResourceProblem([rule('Prefix', [], 'p', ['s']), rule('Goal', [], 'g', ['r'])], ['g', 'p']),
    sharedResourceProblem([rule('Source', [], 's'), rule('Repeated', ['s', 's'], 'g', ['r'])], ['g']),
    sharedResourceProblem([rule('Goal', [], 'g', ['r'])], ['g'], 2, ['unused']),
  ];
}
export function admittedResourceProblem(input: ResourceClosureProblemInput): ResourceClosureProblem {
  const admitted = validateResourceClosureProblem(input);
  if (admitted.status !== 'validated') throw Error(`Fixture admission failed: ${admitted.reason}`);
  return admitted.problem;
}
export function completedResourceClosure(problem: ResourceClosureProblem, resources: readonly string[], dispatch = 2048) {
  const created = createResourceClosureOracle(problem, resources);
  if (created.status !== 'running') throw Error(created.reason);
  let result = created.oracle.advance(dispatch),
    turns = 0;
  while (result.status === 'running') {
    if (++turns > 20_000) throw Error('Fixture continuation did not terminate');
    result = created.oracle.advance(dispatch);
  }
  return result;
}
/** Independent copied-set semantics, with no production indexes/counters or witness code. */
export function naiveResourceHeights(input: ResourceClosureProblemInput, resources: readonly string[]): readonly number[] {
  const paid = new Set(resources),
    known = new Map<string, number>();
  for (let height = 1; height <= input.depth; height++) {
    const before = new Set(known.keys()),
      additions = new Set<string>();
    for (const instance of input.instances)
      if (instance.core.every((atom) => paid.has(atom)) && instance.hypotheses.every((atom) => before.has(atom)))
        for (const atom of instance.outputs) if (!known.has(atom)) additions.add(atom);
    for (const atom of additions) known.set(atom, height);
    if (!additions.size) break;
  }
  return [...input.atoms].sort().map((atom) => known.get(atom) ?? 0);
}
export function resourceSubsets(input: ResourceClosureProblemInput): readonly (readonly string[])[] {
  const resources = Object.keys(input.weights).sort();
  if (resources.length > 8) throw Error('The independent fixture oracle is deliberately tiny');
  return Array.from({ length: 2 ** resources.length }, (_, mask) => resources.filter((_, index) => mask & (1 << index)));
}
export function* tinyResourceProblems(): Generator<ResourceClosureProblemInput> {
  const hypotheses = [[], ['a'], ['b']] as const,
    outputs = [['a'], ['b'], ['a', 'b']] as const;
  const shapes = hypotheses.flatMap((premises) => outputs.map((conclusions) => ({ premises, conclusions })));
  for (let count = 0; count <= 2; count++) {
    const combinations =
      count === 0
        ? [[]]
        : count === 1
          ? shapes.map((shape) => [shape])
          : shapes.flatMap((first) => shapes.map((second) => [first, second]));
    for (const selected of combinations)
      for (const roots of [['a'], ['b'], ['a', 'b']])
        for (let depth = 0; depth <= 3; depth++)
          yield resourceProblem(
            selected.map(({ premises, conclusions }, index) => resourceInstance(`E${index}`, premises, conclusions)),
            roots,
            depth,
          );
  }
}
/** Fixed payment inputs determine every acyclic Tseitin value by ordinary unit propagation. */
export function fixedCnfAssignment(cnf: ResourceClosureCnfSnapshot, fixed: readonly number[]): readonly number[] | null {
  const values = new Int8Array(cnf.variables + 1);
  const assign = (literal: number) => {
    const variable = Math.abs(literal),
      value = literal > 0 ? 1 : -1;
    if (values[variable] && values[variable] !== value) return false;
    values[variable] = value;
    return true;
  };
  for (const literal of fixed) if (!assign(literal)) return null;
  let changed = true;
  while (changed) {
    changed = false;
    for (const row of cnf.clauses) {
      let satisfied = false,
        unknown = 0,
        last = 0;
      for (const literal of row) {
        const value = values[Math.abs(literal)];
        if (value === (literal > 0 ? 1 : -1)) {
          satisfied = true;
          break;
        }
        if (!value) {
          unknown++;
          last = literal;
        }
      }
      if (satisfied) continue;
      if (!unknown) return null;
      if (unknown === 1) {
        if (!assign(last)) return null;
        changed = true;
      }
    }
  }
  if (
    Array.from(values)
      .slice(1)
      .some((value) => !value)
  )
    throw Error('Fixed payments did not determine every Tseitin variable');
  return Object.freeze(Array.from({ length: cnf.variables }, (_, index) => (values[index + 1] === 1 ? index + 1 : -index - 1)));
}
