/** Finite declarative proof requests. A graph records alternatives, never established facts. */
import { factShape } from '../claim/factShape';
import { compare, hasSnapshotIdentity, immutable, stableKey } from '../claim/identity';
import { proofContext, ruleAllowed } from '../claim/policy';
import { bindingPoints } from '../claim/replay';
import { claimPoints, definitionParents } from '../claim/truth';
import type {
  BackwardObligation,
  BackwardView,
  Chapter,
  Claim,
  ClaimPattern,
  ProofContext,
  ProofSnapshot,
  RuleId,
  RuleRegistry,
} from '../claim/types';
import type { RuleDemand } from './demandTypes';

export interface GoalGraphPublisher {
  readonly id: string;
  readonly goalPolicy: string;
  readonly presentation: string;
  readonly requiredChapters: readonly Chapter[];
}
export interface GoalGraphDomain {
  readonly id: string;
  readonly points: readonly string[];
  readonly ruleIds: readonly RuleId[];
  /** Expansion radius from the roots, not a certificate-depth or runtime limit. */
  readonly expansionDepth: number;
}
export interface GoalGraphLimits {
  readonly work: number;
  readonly goals: number;
  readonly alternatives: number;
}
export interface GoalGraphNode {
  /** Scoped by the graph namespace; the same spelling in another context is not shared evidence. */
  readonly id: string;
  readonly goal: ClaimPattern;
  readonly alternatives: readonly string[];
  readonly depth: number;
}
export interface GoalGraphAlternative {
  readonly id: string;
  readonly target: string;
  readonly binding: BackwardObligation['binding'];
  /** Ordered AND-premises; repeated roles remain repeated. */
  readonly premises: readonly string[];
  readonly conditions: BackwardObligation['conditions'];
}
export interface FiniteGoalGraph {
  readonly manifest: 'finite-goal-graph-v1';
  /** Context compatibility only; different query programs may share this namespace. */
  readonly namespace: string;
  /** Exact emitted program data; checker function compatibility remains with the registry. */
  readonly program: string;
  readonly snapshot: string;
  readonly context: ProofContext;
  readonly publisher: GoalGraphPublisher;
  readonly constructors: ProofSnapshot['constructors'] | null;
  readonly domain: GoalGraphDomain;
  readonly roots: readonly string[];
  readonly nodes: readonly GoalGraphNode[];
  readonly alternatives: readonly GoalGraphAlternative[];
  /** Fixed construction/source programs have checker-owned outputs, including co-outputs. */
  readonly seeds: readonly RuleDemand[];
  readonly enumeration: 'complete' | 'bounded';
  readonly caps: readonly (keyof GoalGraphLimits)[];
  readonly limits: GoalGraphLimits;
  readonly stats: { readonly examined: number; readonly premiseLinks: number; readonly expanded: number };
  /** These requests have no producer here; none is a mathematical refusal. */
  readonly unresolved: readonly string[];
  readonly depthBoundary: readonly string[];
}
export interface CompiledGoalGraph {
  readonly graph: FiniteGoalGraph;
  readonly snapshot: ProofSnapshot;
  readonly registry: RuleRegistry;
}

/** A scheduling hint only: checker-owned cooutputs can establish goals absent from declared target paths. */
export function goalGraphInitialReadiness(graph: FiniteGoalGraph) {
  let examined = 0,
    capHit = false;
  const spend = () => (examined < graph.limits.work ? (++examined, true) : ((capHit = true), false));
  if (graph.seeds.length) return { deferred: false, examined, capHit };
  const waiting = new Map<string, number>(),
    subscribers = new Map<string, string[]>();
  const targets = new Map<string, string>(),
    ready = new Set<string>(),
    queue: string[] = [];
  const publish = (target: string) => {
    if (!ready.has(target)) {
      ready.add(target);
      queue.push(target);
    }
  };
  for (const alternative of graph.alternatives) {
    if (!spend()) break;
    targets.set(alternative.id, alternative.target);
    const premises = [...new Set(alternative.premises)];
    waiting.set(alternative.id, premises.length);
    if (!premises.length) publish(alternative.target);
    for (const premise of premises) {
      if (!spend()) break;
      const entries = subscribers.get(premise) ?? [];
      entries.push(alternative.id);
      subscribers.set(premise, entries);
    }
    if (capHit) break;
  }
  for (let at = 0; at < queue.length && !capHit; at++)
    for (const alternative of subscribers.get(queue[at]) ?? []) {
      if (!spend()) break;
      const count = waiting.get(alternative)! - 1;
      waiting.set(alternative, count);
      if (!count) publish(targets.get(alternative)!);
    }
  return { deferred: !capHit && graph.roots.some((root) => !ready.has(root)), examined, capHit };
}
export interface GoalGraphRequest {
  readonly snapshot: ProofSnapshot;
  readonly context: ProofContext;
  readonly publisher: GoalGraphPublisher;
  readonly registry: RuleRegistry;
  readonly domain: GoalGraphDomain;
  readonly roots: readonly ClaimPattern[];
  readonly seeds?: readonly RuleDemand[];
  /** Topology productions supplement the registry's own inverse metadata. */
  readonly expand?: (view: BackwardView) => Iterable<BackwardObligation>;
  readonly limits?: Partial<GoalGraphLimits>;
}

const goalId = (goal: ClaimPattern) => `goal:${stableKey(goal)}`;

/** Shared context admission; resumable sessions separately own and charge their declaration. */
export function ownGoalGraphInput(request: Omit<GoalGraphRequest, 'roots' | 'seeds' | 'expand'>) {
  const snapshot = immutable(request.snapshot);
  if (!hasSnapshotIdentity(snapshot)) throw Error('Goal graph requires an identified snapshot');
  const context = proofContext(request.context);
  const limits = { work: 256, goals: 64, alternatives: 256, ...request.limits };
  for (const value of [...Object.values(limits), request.domain.expansionDepth])
    if (!Number.isSafeInteger(value) || value < 0 || value > 1_000_000) throw Error('Invalid goal graph limit');
  if (!request.publisher.id || !request.publisher.goalPolicy || !request.publisher.presentation || !request.domain.id)
    throw Error('Goal graph requires explicit domain and publisher identities');
  const points = [...new Set(request.domain.points)].sort(compare),
    allowedPoints = new Set(points);
  if (
    points.some(
      (point) => !snapshot.points[point] || definitionParents(snapshot.points[point].definition).some((p) => !allowedPoints.has(p)),
    )
  )
    throw Error('Goal graph point domain is not definition-closed');
  const allRules = new Map(request.registry.map((rule) => [rule.id, rule]));
  if (allRules.size !== request.registry.length) throw Error('Duplicate goal graph rule');
  const ruleIds = [...new Set(request.domain.ruleIds)].sort(compare);
  const registry = Object.freeze(
    ruleIds.map((id) => {
      const rule = allRules.get(id);
      if (!rule || !ruleAllowed(rule, context)) throw Error('Goal graph rule is unavailable in this context');
      return Object.freeze({
        ...rule,
        backwardKinds: rule.backwardKinds && immutable(rule.backwardKinds),
        boundDiscovery: rule.boundDiscovery && Object.freeze({ ...rule.boundDiscovery }),
        discovery:
          rule.discovery &&
          Object.freeze(
            rule.discovery.kind === 'finite-demands'
              ? { ...rule.discovery, demands: immutable(rule.discovery.demands) }
              : { ...rule.discovery, shapes: immutable(rule.discovery.shapes) },
          ),
      });
    }),
  );
  const rules = new Map(registry.map((rule) => [rule.id, rule]));
  const domain = immutable({ ...request.domain, points, ruleIds });
  const publisher = immutable(request.publisher);
  const namespace = stableKey({
    snapshot: snapshot.id,
    context,
    publisher,
    domain,
    registry: registry.map((r) => [r.id, r.revision, r.family, r.chapter, r.cost, r.print]),
  });
  const validateGoal = (goal: ClaimPattern) => {
    if (('value' in goal && !['section-kind', 'line-position', 'polyhedron-kind'].includes(goal.kind)) || 'terms' in goal)
      throw Error('Goal graph requests require value-free metric patterns');
    if (claimPoints(snapshot, goal as Claim).some((point) => !allowedPoints.has(point)))
      throw Error('Goal graph request escapes its point domain');
  };
  const validateBinding = (binding: RuleDemand['binding']) => {
    if (!rules.has(binding.kind) || bindingPoints(snapshot, binding).some((point) => !allowedPoints.has(point)))
      throw Error('Goal graph binding escapes its declared domain');
  };
  return {
    snapshot,
    context,
    limits: Object.freeze(limits),
    points: domain.points,
    domain,
    publisher,
    registry,
    rules,
    namespace,
    validateGoal,
    validateBinding,
  };
}

export interface GoalGraphJob {
  /** Completed graphs only; a work slice never freezes a prefix. */
  resume(work?: number): CompiledGoalGraph | undefined;
  /** Graph capacity or a retained producer's acquisition/residency boundary. */
  readonly resourcePause: readonly string[];
  readonly examined: number;
}
/** The ordinary compiler and prolonged grounding share one source scan and obligation frontier. */
export function createGoalGraphJob(request: GoalGraphRequest): GoalGraphJob {
  const state = { examined: 0, resourcePause: [] as ('goals' | 'alternatives')[] };
  const owned = ownGoalGraphInput(request);
  const captured: GoalGraphRequest = {
    ...request,
    snapshot: owned.snapshot,
    context: owned.context,
    registry: owned.registry,
    publisher: owned.publisher,
    domain: owned.domain,
    limits: owned.limits,
    roots: immutable(request.roots),
    ...(request.seeds ? { seeds: immutable(request.seeds) } : {}),
  };
  const iterator = runGoalGraph(captured, state, owned);
  let result: CompiledGoalGraph | undefined;
  return {
    resume(work = 256) {
      if (!Number.isSafeInteger(work) || work < 1) throw Error('Invalid goal graph work slice');
      if (result || state.resourcePause.length) return result;
      const start = state.examined;
      do {
        const next = iterator.next();
        if (next.done) return (result = next.value);
      } while (state.examined - start < work && !state.resourcePause.length);
      return undefined;
    },
    get resourcePause() {
      return state.resourcePause;
    },
    get examined() {
      return state.examined;
    },
  };
}
export function compileGoalGraph(request: GoalGraphRequest): CompiledGoalGraph {
  const iterator = runGoalGraph(request);
  for (;;) {
    const next = iterator.next();
    if (next.done) return next.value;
  }
}
function* runGoalGraph(
  request: GoalGraphRequest,
  execution?: { examined: number; resourcePause: ('goals' | 'alternatives')[] },
  owned?: ReturnType<typeof ownGoalGraphInput>,
): Generator<void, CompiledGoalGraph> {
  const { snapshot, context, limits, points, domain, publisher, registry, rules, namespace, validateGoal, validateBinding } =
    owned ?? ownGoalGraphInput(request);
  type PendingNode = { id: string; goal: ClaimPattern; alternatives: string[]; depth: number };
  const nodes = new Map<string, PendingNode>();
  const alternatives = new Map<string, GoalGraphAlternative>();
  const pending: string[] = [],
    caps = new Set<keyof GoalGraphLimits>();
  let examined = 0,
    expanded = 0;
  const spend = () => {
    if (!execution && examined >= limits.work) {
      caps.add('work');
      return false;
    }
    examined++;
    if (execution) execution.examined = examined;
    return true;
  };
  function* retainCapacity(): Generator<void> {
    if (!execution) return;
    execution.resourcePause = [...caps].filter((cap): cap is 'goals' | 'alternatives' => cap !== 'work');
    while (execution.resourcePause.length) yield;
  }

  const add = (goal: ClaimPattern, depth: number): string | undefined => {
    validateGoal(goal);
    const id = goalId(goal);
    if (nodes.has(id)) return id;
    if (nodes.size >= limits.goals) {
      caps.add('goals');
      return undefined;
    }
    nodes.set(id, { id, goal: immutable(goal), alternatives: [], depth });
    pending.push(id);
    return id;
  };
  const seeds: RuleDemand[] = [];
  const roots: string[] = [];
  const rootIds = new Set<string>();
  for (const goal of request.roots) {
    if (!spend()) break;
    const id = add(goal, 0);
    if (!id) {
      yield* retainCapacity();
      break;
    }
    yield;
    if (!rootIds.has(id)) {
      rootIds.add(id);
      roots.push(id);
    }
  }
  for (const seed of request.seeds ?? []) {
    if (!spend()) break;
    validateBinding(seed.binding);
    if (seed.facts.length > limits.goals) {
      caps.add('goals');
      yield* retainCapacity();
      break;
    }
    seed.facts.forEach(validateGoal);
    if (
      seed.facts.some((goal) => !nodes.has(goalId(goal))) &&
      nodes.size + new Set(seed.facts.filter((g) => !nodes.has(goalId(g))).map(goalId)).size > limits.goals
    ) {
      caps.add('goals');
      yield* retainCapacity();
      break;
    }
    seeds.push(immutable(seed));
    seed.facts.forEach((goal) => add(goal, 0));
    yield;
  }
  const append = (node: PendingNode, obligation: BackwardObligation) => {
    validateBinding(obligation.binding);
    if (obligation.premises.length > limits.goals) {
      caps.add('goals');
      return false;
    }
    obligation.premises.forEach(validateGoal);
    const premises = obligation.premises.map(goalId);
    const id = `alternative:${stableKey([node.id, obligation.binding, premises, obligation.conditions])}`;
    if (alternatives.has(id)) return true;
    if (alternatives.size >= limits.alternatives) {
      caps.add('alternatives');
      return false;
    }
    const missing = new Set(premises.filter((id) => !nodes.has(id)));
    if (nodes.size + missing.size > limits.goals) {
      caps.add('goals');
      return false;
    }
    obligation.premises.forEach((goal) => add(goal, node.depth + 1));
    alternatives.set(id, immutable({ id, target: node.id, binding: obligation.binding, premises, conditions: obligation.conditions }));
    node.alternatives.push(id);
    return true;
  };
  // One paid source scan replaces a full scan for every goal. Buckets retain original
  // source order and every alternative, including distinct givens with the same shape.
  const sourcesByShape = new Map<string, string[]>();
  if (rules.has('source.admit'))
    for (const source in snapshot.sources) {
      if (!Object.hasOwn(snapshot.sources, source)) continue;
      if (!spend()) break;
      const shape = factShape(snapshot.sources[source].claim);
      const entries = sourcesByShape.get(shape);
      if (entries) entries.push(source);
      else sourcesByShape.set(shape, [source]);
      yield;
    }
  for (let at = 0; at < pending.length && !caps.size; at++) {
    const node = nodes.get(pending[at])!;
    if (rules.has('source.admit')) {
      if (!spend()) break;
      for (const source of sourcesByShape.get(factShape(node.goal)) ?? []) {
        if (!spend()) break;
        if (!append(node, { binding: { kind: 'source.admit', source }, premises: [], conditions: [] })) {
          yield* retainCapacity();
          break;
        }
        yield;
      }
    }
    if (caps.size || node.depth >= domain.expansionDepth) continue;
    expanded++;
    const view = { snapshot, goal: node.goal, points, spend };
    const producers = [
      ...(request.expand ? [() => request.expand!(view)] : []),
      ...registry
        .filter((rule) => rule.backward && (!rule.backwardKinds || rule.backwardKinds.includes(node.goal.kind)))
        .map(
          (rule) =>
            function* () {
              for (const obligation of rule.backward!(view)) {
                if (obligation.binding.kind !== rule.id) throw Error('Backward metadata changes goal graph theorem identity');
                yield obligation;
              }
            },
        ),
    ];
    for (const produce of producers) {
      if (!spend()) break;
      for (const obligation of produce()) {
        if (!spend() || !append(node, obligation)) {
          yield* retainCapacity();
          break;
        }
        yield;
      }
      if (caps.size) break;
      yield;
    }
    yield;
  }
  const ordered = [...nodes.values()].sort((a, b) => compare(a.id, b.id));
  const orderedAlternatives = [...alternatives.values()].sort((a, b) => compare(a.id, b.id));
  const program = stableKey([namespace, roots, ordered.map((node) => [node.id, node.depth]), orderedAlternatives, seeds]);
  const graph = immutable({
    manifest: 'finite-goal-graph-v1' as const,
    namespace,
    program,
    snapshot: snapshot.id,
    context,
    publisher,
    constructors: snapshot.constructors ?? null,
    domain,
    roots,
    nodes: ordered.map((node) => ({ ...node, alternatives: node.alternatives.sort(compare) })),
    alternatives: orderedAlternatives,
    seeds,
    enumeration: caps.size ? ('bounded' as const) : ('complete' as const),
    caps: [...caps].sort(compare),
    limits: execution ? { ...limits, work: Math.max(limits.work, examined) } : limits,
    stats: { examined, expanded, premiseLinks: [...alternatives.values()].reduce((n, a) => n + a.premises.length, 0) },
    unresolved: ordered.filter((node) => !node.alternatives.length).map((node) => node.id),
    depthBoundary: ordered.filter((node) => node.depth >= domain.expansionDepth).map((node) => node.id),
  });
  return Object.freeze({ graph, snapshot, registry });
}
