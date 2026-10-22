/** Request-local, charged grounding. Rows are requests; supplied facts only change scheduling. */
import { factShape } from '../claim/factShape';
import { compare, factKey, immutable, stableKey } from '../claim/identity';
import type { BackwardObligation, ClaimPattern, FactEntry } from '../claim/types';
import type { RuleDemand } from './demandTypes';
import {
  ownGoalGraphInput,
  type CompiledGoalGraph,
  type GoalGraphAlternative,
  type GoalGraphLimits,
  type GoalGraphRequest,
} from './goalGraph';
import type { GoalFactory, GoalFactoryCursor } from './goalGraphCursor';

export type GoalGraphSessionRequest = Omit<GoalGraphRequest, 'expand'> & { readonly factories: readonly GoalFactory[] };
export interface AdmittedSupplyDelta {
  readonly symbolicProgram: string;
  /** The graph's context string, never the inference workspace's opaque namespace. */
  readonly graphNamespace: string;
  readonly epoch: number;
  readonly entries: readonly FactEntry[];
}
export type GoalGroundingEvent =
  | { readonly kind: 'seed'; readonly demand: RuleDemand }
  | {
      readonly kind: 'row';
      readonly alternative: GoalGraphAlternative;
      readonly target: ClaimPattern;
      readonly premises: readonly ClaimPattern[];
    }
  | { readonly kind: 'depth'; readonly goal: string; readonly depth: number };
export type GoalGraphTurn =
  | { readonly kind: 'advanced'; readonly revision: number; readonly event?: GoalGroundingEvent }
  | { readonly kind: 'grounding-closed' }
  | { readonly kind: 'grounding-capped'; readonly caps: readonly (keyof GoalGraphLimits)[] };
type WorkPhase =
  | 'declaration'
  | 'seed-premise'
  | 'source-record'
  | 'source-lookup'
  | 'source-match'
  | 'factory'
  | 'obligation-read'
  | 'row'
  | 'goal'
  | 'link'
  | 'depth'
  | 'supply'
  | 'subscriber'
  | 'catch-up';
export interface GoalGroundingDiagnostics {
  readonly accounting: 'goal-grounding-work-v1';
  readonly state: 'running' | 'grounding-closed' | 'grounding-capped' | 'frozen';
  readonly termination?: 'complete' | 'compiler-budget' | 'incomplete-declaration' | 'search-stop';
  readonly declarationComplete: boolean;
  readonly namespace: string;
  readonly symbolicProgram: string;
  /** Request-local version key, not a content digest or cross-session reuse identity. */
  readonly prefixRevision: string;
  readonly revision: number;
  readonly examined: number;
  readonly phases: Readonly<Record<WorkPhase, number>>;
  readonly goals: number;
  readonly alternatives: number;
  readonly premiseLinks: number;
  readonly pending: { readonly normal: number; readonly supplied: number; readonly inputRoots: number; readonly inputSeeds: number };
  readonly suppliedFacts: number;
  readonly caps: readonly (keyof GoalGraphLimits)[];
  readonly selectorCoverage: 'unaudited';
}
export interface GoalGraphSession {
  /** Request-local compatibility token; canonical completed grammar identity belongs to graph.program. */
  readonly symbolicProgram: string;
  advance(): GoalGraphTurn;
  observeSupply(delta: AdmittedSupplyDelta): 'accepted' | 'grounding-capped';
  diagnostics(): GoalGroundingDiagnostics;
  freeze(reason: 'grounding-terminal' | 'search-stop'): CompiledGoalGraph;
}

/** Compiler-origin capability, separate from the serializable declarative graph. */
export interface CompletedGoalGraphOrigin {
  readonly session: GoalGraphSession;
  readonly factories: readonly GoalFactory[];
  readonly roots: readonly ClaimPattern[];
  readonly seeds: readonly RuleDemand[];
}
const completedOrigins = new WeakMap<CompiledGoalGraph, CompletedGoalGraphOrigin>();
/** A caller-made graph or a bounded session has no completed compiler capability. */
export function completedGoalGraphOrigin(compiled: CompiledGoalGraph): CompletedGoalGraphOrigin | undefined {
  return completedOrigins.get(compiled);
}

type Node = {
  readonly kind: 'node';
  readonly id: string;
  readonly goal: ClaimPattern;
  readonly shape: string;
  readonly alternatives: string[];
  depth: number;
  source?: readonly string[];
  sourceAt: number;
  sourceDone: boolean;
  readonly factories: readonly GoalFactory[];
  factoryAt: number;
  cursor?: GoalFactoryCursor;
  pending?: BackwardObligation;
  expanded: boolean;
  supplyAt: number;
};
type Relax = { readonly kind: 'relax'; readonly id: string; readonly depth: number };
type Propagate = { readonly kind: 'propagate'; readonly node: Node; row: number; premise: number };
type Job = Node | Relax | Propagate;
const idOf = (goal: ClaimPattern) => `goal:${stableKey(goal)}`;
let nextSession = 0;

export function createGoalGraphSession(request: GoalGraphSessionRequest): GoalGraphSession {
  const input = ownGoalGraphInput(request);
  const { snapshot, registry, domain, context, limits, publisher, namespace, validateGoal, validateBinding } = input;
  const factories = request.factories.map((factory) =>
    Object.freeze({
      ...factory,
      source: Object.freeze({ ...factory.source }),
      kinds: factory.kinds && immutable(factory.kinds),
      configuration: immutable(factory.configuration),
    }),
  );
  const expected = registry.filter((rule) => rule.backward);
  const seen = new Set<string>();
  let backwardAt = 0,
    topology = false;
  for (const factory of factories) {
    if (!factory.id || !factory.version || seen.has(factory.id)) throw Error('Duplicate or unidentified goal factory');
    seen.add(factory.id);
    if (factory.source.kind === 'topology') {
      if (topology || backwardAt) throw Error('Goal topology factory must occur once before backward factories');
      topology = true;
    } else {
      const original = expected[backwardAt++];
      if (
        !original ||
        factory.source.rule !== original.id ||
        factory.source.callback !== original.backward ||
        stableKey(factory.kinds) !== stableKey(original.backwardKinds)
      )
        throw Error('Goal factory changes backward callback identity or order');
    }
  }
  if (backwardAt !== expected.length) throw Error('Missing goal backward factory');
  const byKind = new Map<ClaimPattern['kind'], readonly GoalFactory[]>();
  const forKind = (kind: ClaimPattern['kind']) => {
    let matching = byKind.get(kind);
    if (!matching) {
      matching = Object.freeze(factories.filter((factory) => !factory.kinds || factory.kinds.includes(kind)));
      byKind.set(kind, matching);
    }
    return matching;
  };
  const phases: Record<WorkPhase, number> = {
    declaration: 0,
    'seed-premise': 0,
    'source-record': 0,
    'source-lookup': 0,
    'source-match': 0,
    factory: 0,
    'obligation-read': 0,
    row: 0,
    goal: 0,
    link: 0,
    depth: 0,
    supply: 0,
    subscriber: 0,
    'catch-up': 0,
  };
  let examined = 0,
    revision = 0,
    expanded = 0,
    premiseLinks = 0;
  let state: GoalGroundingDiagnostics['state'] = 'running';
  let termination: GoalGroundingDiagnostics['termination'];
  const caps = new Set<keyof GoalGraphLimits>();
  const capped = (cap: keyof GoalGraphLimits) => {
    caps.add(cap);
    state = 'grounding-capped';
    termination = 'compiler-budget';
    return false;
  };
  const reserve = (costs: Partial<Record<WorkPhase, number>>): boolean => {
    const total = Object.values(costs).reduce((sum, cost) => sum + cost!, 0);
    if (examined + total > limits.work) return capped('work');
    examined += total;
    for (const [phase, cost] of Object.entries(costs)) phases[phase as WorkPhase] += cost!;
    return true;
  };

  // Capture is bounded ownership admission, not publication. An incomplete declaration
  // has no committed graph or events and retains no unread caller records.
  let ownedRoots: ClaimPattern[] = [],
    ownedSeeds: RuleDemand[] = [];
  for (const goal of request.roots) {
    if (!reserve({ declaration: 1 })) break;
    validateGoal(goal);
    ownedRoots.push(immutable(goal));
  }
  if (state === 'running')
    for (const seed of request.seeds ?? []) {
      if (!reserve({ declaration: 1 })) break;
      validateBinding(seed.binding);
      if (seed.facts.length > limits.goals) {
        capped('goals');
        break;
      }
      if (!reserve({ 'seed-premise': seed.facts.length })) break;
      seed.facts.forEach(validateGoal);
      ownedSeeds.push(immutable(seed));
    }
  const declarationComplete = state === 'running';
  if (!declarationComplete) {
    ownedRoots = [];
    ownedSeeds = [];
    termination = 'incomplete-declaration';
  }
  const symbolicProgram = `goal-session:${++nextSession}:${stableKey({
    namespace,
    declarationComplete,
    roots: ownedRoots,
    seeds: ownedSeeds,
    factories: factories.map((factory) => [
      factory.id,
      factory.version,
      factory.source.kind === 'backward' ? factory.source.rule : 'topology',
      factory.kinds,
      factory.configuration,
    ]),
  })}`;
  const nodes = new Map<string, Node>();
  const alternatives = new Map<string, GoalGraphAlternative>();
  const roots: string[] = [],
    rootIds = new Set<string>(),
    seeds: RuleDemand[] = [];
  const normal = new Map<Job, true>(),
    supplied = new Map<Job, true>();
  const goalsByShape = new Map<string, Set<Node>>();
  const supplyByShape = new Map<string, FactEntry[]>(),
    suppliedFacts = new Set<string>();
  let epoch = -1,
    immediate: Node | undefined,
    allowImmediate = true,
    suppliedTurn = false;
  let stoppedJob: Job | undefined;
  let rootAt = 0,
    seedAt = 0;
  let sourceIndexComplete = !input.rules.has('source.admit');
  const sources = (function* () {
    for (const source in snapshot.sources) if (Object.hasOwn(snapshot.sources, source)) yield source;
  })();
  const sourcesByShape = new Map<string, string[]>();
  const enqueue = (job: Job) => {
    if (normal.has(job) || supplied.has(job)) return;
    (job.kind === 'node' && job.supplyAt > 0 ? supplied : normal).set(job, true);
  };
  const addNode = (goal: ClaimPattern, depth: number): Node => {
    const id = idOf(goal),
      existing = nodes.get(id);
    if (existing) return existing;
    const shape = factShape(goal);
    const node: Node = {
      kind: 'node',
      id,
      goal: immutable(goal),
      shape,
      alternatives: [],
      depth,
      sourceAt: 0,
      sourceDone: !input.rules.has('source.admit'),
      factories: forKind(goal.kind),
      factoryAt: 0,
      expanded: false,
      supplyAt: 0,
    };
    nodes.set(id, node);
    const group = goalsByShape.get(shape) ?? new Set<Node>();
    group.add(node);
    goalsByShape.set(shape, group);
    enqueue(node);
    if (!immediate) immediate = node;
    return node;
  };
  const advanced = (event?: GoalGroundingEvent): GoalGraphTurn =>
    Object.freeze({ kind: 'advanced', revision, ...(event && { event: immutable(event) }) });
  const terminal = (): GoalGraphTurn =>
    state === 'grounding-capped'
      ? Object.freeze({ kind: 'grounding-capped', caps: Object.freeze([...caps].sort(compare)) })
      : Object.freeze({ kind: 'grounding-closed' });
  const capacities = (newGoals: number, row = false) => {
    if (nodes.size + newGoals > limits.goals) return capped('goals');
    if (row && alternatives.size >= limits.alternatives) return capped('alternatives');
    return true;
  };
  const take = (): Job | undefined => {
    if (immediate && !normal.has(immediate)) immediate = undefined;
    let queue = normal;
    if ((suppliedTurn || !normal.size) && supplied.size) {
      queue = supplied;
      suppliedTurn = false;
    } else suppliedTurn = true;
    if (queue === normal && allowImmediate && immediate && queue.has(immediate)) {
      const job = immediate;
      immediate = undefined;
      allowImmediate = false;
      queue.delete(job);
      return job;
    }
    const job = queue.keys().next().value;
    if (job) queue.delete(job);
    if (queue === normal) allowImmediate = true;
    return job;
  };
  const append = (node: Node, obligation: BackwardObligation): GoalGraphTurn => {
    validateBinding(obligation.binding);
    if (obligation.premises.length > limits.goals) {
      capped('goals');
      return terminal();
    }
    obligation.premises.forEach(validateGoal);
    const premises = obligation.premises.map(idOf);
    const id = `alternative:${stableKey([node.id, obligation.binding, premises, obligation.conditions])}`;
    if (alternatives.has(id)) {
      node.pending = undefined;
      enqueue(node);
      return advanced();
    }
    const missing = new Set(premises.filter((key) => !nodes.has(key)));
    if (!capacities(missing.size, true) || !reserve({ row: 1, goal: missing.size, link: premises.length })) return terminal();
    const alternative = immutable({ id, target: node.id, binding: obligation.binding, premises, conditions: obligation.conditions });
    for (const goal of obligation.premises) {
      const child = addNode(goal, node.depth + 1);
      if (child.depth > node.depth + 1) enqueue({ kind: 'relax', id: child.id, depth: node.depth + 1 });
    }
    alternatives.set(id, alternative);
    node.alternatives.push(id);
    node.pending = undefined;
    premiseLinks += premises.length;
    revision++;
    enqueue(node);
    return advanced({ kind: 'row', alternative, target: node.goal, premises: obligation.premises });
  };
  const runNode = (node: Node): GoalGraphTurn => {
    const known = supplyByShape.get(node.shape);
    if (known && node.supplyAt < known.length) {
      if (!reserve({ 'catch-up': 1 })) return terminal();
      // The entry's exact owned representation stays in supplyByShape; readiness
      // changes priority only, after this paid delivery, never theorem truth.
      node.supplyAt++;
      enqueue(node);
      return advanced();
    }
    if (node.pending) return append(node, node.pending);
    if (!node.sourceDone) {
      if (!node.source) {
        if (!reserve({ 'source-lookup': 1 })) return terminal();
        node.source = sourcesByShape.get(node.shape) ?? [];
        enqueue(node);
        return advanced();
      }
      if (node.sourceAt < node.source.length) {
        if (!reserve({ 'source-match': 1 })) return terminal();
        node.pending = immutable({ binding: { kind: 'source.admit', source: node.source[node.sourceAt++] }, premises: [], conditions: [] });
        enqueue(node);
        return advanced();
      }
      node.sourceDone = true;
    }
    if (node.depth >= domain.expansionDepth) return advanced();
    if (!node.expanded) {
      node.expanded = true;
      expanded++;
    }
    const factory = node.factories[node.factoryAt];
    if (!factory) return advanced();
    if (!reserve({ factory: 1 })) return terminal();
    if (!node.cursor) {
      node.cursor = factory.open(Object.freeze({ snapshot, goal: node.goal, points: input.points }), factory.configuration);
    } else {
      const step = node.cursor.step();
      if (step.kind === 'done') {
        node.cursor = undefined;
        node.factoryAt++;
      } else if (step.kind === 'obligation') {
        if (factory.source.kind === 'backward' && step.value.binding.kind !== factory.source.rule)
          throw Error('Backward metadata changes goal graph theorem identity');
        if (step.value.premises.length > limits.goals) {
          capped('goals');
          return terminal();
        }
        if (!reserve({ 'obligation-read': 1 + step.value.premises.length })) return terminal();
        node.pending = immutable(step.value);
      }
    }
    enqueue(node);
    return advanced();
  };

  const session: GoalGraphSession = Object.freeze({
    symbolicProgram,
    advance(): GoalGraphTurn {
      if (state === 'frozen') throw Error('Goal graph session is frozen');
      if (state !== 'running') return terminal();
      if (rootAt < ownedRoots.length) {
        const goal = ownedRoots[rootAt],
          id = idOf(goal),
          missing = nodes.has(id) ? 0 : 1;
        if (!capacities(missing) || !reserve({ goal: missing })) return terminal();
        addNode(goal, 0);
        rootAt++;
        if (!rootIds.has(id)) {
          roots.push(id);
          rootIds.add(id);
          revision++;
        }
        return advanced();
      }
      if (seedAt < ownedSeeds.length) {
        const demand = ownedSeeds[seedAt];
        const missing = new Set(demand.facts.map(idOf).filter((id) => !nodes.has(id)));
        if (!capacities(missing.size) || !reserve({ row: 1, goal: missing.size, link: demand.facts.length })) return terminal();
        for (const goal of demand.facts) addNode(goal, 0);
        seeds.push(demand);
        seedAt++;
        premiseLinks += demand.facts.length;
        revision++;
        return advanced({ kind: 'seed', demand });
      }
      if (!sourceIndexComplete) {
        if (!reserve({ 'source-record': 1 })) return terminal();
        const source = sources.next();
        if (source.done) sourceIndexComplete = true;
        else {
          const shape = factShape(snapshot.sources[source.value].claim),
            entries = sourcesByShape.get(shape) ?? [];
          entries.push(source.value);
          sourcesByShape.set(shape, entries);
        }
        return advanced();
      }
      const job = take();
      if (!job) {
        state = 'grounding-closed';
        termination = 'complete';
        return terminal();
      }
      if (job.kind === 'node') {
        const result = runNode(job);
        if (result.kind === 'grounding-capped') stoppedJob = job;
        return result;
      }
      if (!reserve({ depth: 1 })) {
        stoppedJob = job;
        return terminal();
      }
      if (job.kind === 'relax') {
        const node = nodes.get(job.id)!;
        if (job.depth >= node.depth) return advanced();
        node.depth = job.depth;
        revision++;
        enqueue(node);
        enqueue({ kind: 'propagate', node, row: 0, premise: 0 });
        return advanced({ kind: 'depth', goal: node.id, depth: node.depth });
      }
      const row = alternatives.get(job.node.alternatives[job.row]);
      if (row) {
        const child = row.premises[job.premise];
        if (child) enqueue({ kind: 'relax', id: child, depth: job.node.depth + 1 });
        job.premise++;
        if (job.premise >= row.premises.length) {
          job.row++;
          job.premise = 0;
        }
        enqueue(job);
      }
      return advanced();
    },
    observeSupply(delta: AdmittedSupplyDelta): 'accepted' | 'grounding-capped' {
      if (state !== 'running') throw Error('Goal graph session is not running');
      if (
        delta.symbolicProgram !== symbolicProgram ||
        delta.graphNamespace !== namespace ||
        !Number.isSafeInteger(delta.epoch) ||
        delta.epoch <= epoch
      )
        throw Error('Incompatible goal graph supply');
      for (const entry of delta.entries) {
        if (!reserve({ supply: 1 })) return 'grounding-capped';
        if (entry.key !== factKey(entry.claim)) throw Error('Invalid goal graph supply key');
        if (suppliedFacts.has(entry.key)) continue;
        const shape = factShape(entry.claim);
        const entries = supplyByShape.get(shape) ?? [];
        entries.push(immutable(entry));
        supplyByShape.set(shape, entries);
        suppliedFacts.add(entry.key);
        for (const node of goalsByShape.get(shape) ?? []) {
          while (node.supplyAt < entries.length) {
            if (!reserve(node.supplyAt + 1 === entries.length ? { subscriber: 1 } : { 'catch-up': 1 })) return 'grounding-capped';
            node.supplyAt++;
          }
          if (normal.delete(node)) supplied.set(node, true);
        }
      }
      epoch = delta.epoch;
      return 'accepted';
    },
    diagnostics(): GoalGroundingDiagnostics {
      return immutable({
        accounting: 'goal-grounding-work-v1',
        state,
        termination,
        declarationComplete,
        namespace,
        symbolicProgram,
        prefixRevision: `${symbolicProgram}:revision:${revision}`,
        revision,
        examined,
        phases: { ...phases },
        goals: nodes.size,
        alternatives: alternatives.size,
        premiseLinks,
        pending: {
          normal: normal.size + (stoppedJob ? 1 : 0),
          supplied: supplied.size,
          inputRoots: ownedRoots.length - rootAt,
          inputSeeds: ownedSeeds.length - seedAt,
        },
        suppliedFacts: suppliedFacts.size,
        caps: [...caps].sort(compare),
        selectorCoverage: 'unaudited',
      });
    },
    freeze(reason: 'grounding-terminal' | 'search-stop'): CompiledGoalGraph {
      if (state === 'frozen') throw Error('Goal graph session is frozen');
      if (reason !== 'search-stop' && state === 'running') throw Error('Goal graph grounding is still pending');
      const complete = state === 'grounding-closed';
      if (reason === 'search-stop' && state === 'running') termination = 'search-stop';
      const ordered = [...nodes.values()].sort((a, b) => compare(a.id, b.id));
      const rows = [...alternatives.values()].sort((a, b) => compare(a.id, b.id));
      const program = stableKey([
        'grounding-program-v1',
        namespace,
        roots,
        ordered.map((node) => [node.id, node.depth]),
        rows,
        seeds,
        complete ? 'complete' : 'bounded',
        [...caps].sort(compare),
        declarationComplete,
        factories.map((factory) => [
          factory.id,
          factory.version,
          factory.source.kind === 'backward' ? factory.source.rule : 'topology',
          factory.kinds,
          factory.configuration,
        ]),
      ]);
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
        seeds,
        nodes: ordered.map((node) => ({
          id: node.id,
          goal: node.goal,
          depth: node.depth,
          alternatives: [...node.alternatives].sort(compare),
        })),
        alternatives: rows,
        enumeration: complete ? ('complete' as const) : ('bounded' as const),
        caps: [...caps].sort(compare),
        limits,
        stats: { examined, expanded, premiseLinks: rows.reduce((count, row) => count + row.premises.length, 0) },
        unresolved: ordered.filter((node) => !node.alternatives.length).map((node) => node.id),
        depthBoundary: ordered.filter((node) => node.depth >= domain.expansionDepth).map((node) => node.id),
      });
      state = 'frozen';
      const compiled = Object.freeze({ graph, snapshot, registry });
      if (complete && declarationComplete)
        completedOrigins.set(
          compiled,
          Object.freeze({
            session,
            factories: Object.freeze(factories),
            roots: Object.freeze(ownedRoots),
            seeds: Object.freeze(ownedSeeds),
          }),
        );
      return compiled;
    },
  });
  return session;
}
