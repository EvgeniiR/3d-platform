/** Finite AND/OR extraction. Estimates order the queue; they never certify a lower bound. */
import { isImmutableData } from './identity';
import {
  createSupportInterner,
  supportInterningStats,
  type SupportInterningStats,
  type SupportInterningLimits,
} from './inferenceSupportInterner';

export interface InferenceEdge {
  readonly id: number;
  readonly premises: readonly number[];
  readonly outputs: readonly number[];
  readonly estimate: number;
}
export interface InferenceGraph {
  readonly namespace: object;
  readonly edges: readonly InferenceEdge[];
  producers(fact: number): readonly { readonly inference: number; readonly output: number }[];
}
export interface InferenceSupport {
  readonly namespace: object;
  readonly edge: InferenceEdge;
  readonly inference: number;
  readonly premises: readonly InferenceSupportRef[];
}
export interface InferenceSupportRef {
  readonly node: InferenceSupport;
  readonly output: number;
}
export interface ExtractionStats {
  states: number;
  ordering: number;
  choices: number;
  candidates: number;
  cycles: number;
  depthRejected: number;
  dropped: number;
  peakQueue: number;
  exhausted: boolean;
  readonly supportInterning: SupportInterningStats;
}
interface Demand {
  readonly fact: number;
  readonly parent: number;
  readonly slot: number;
  readonly ancestors: readonly number[];
  readonly depth: number;
}
interface Node {
  readonly inference: number;
  readonly premises: readonly { readonly node: number; readonly output: number }[];
}
interface State {
  readonly nodes: readonly Node[];
  readonly open: readonly Demand[];
  readonly root?: { readonly node: number; readonly output: number };
  readonly estimate: number;
  readonly priority: number;
  readonly order: number;
}
export interface ExtractionOptions {
  /** Search normalization only; concrete validity is decided by original acyclic replay.
   * The finite exact extractor below retains its separate full-cooutput ancestor language.
   */
  readonly language?: 'acyclic-simple-inference-v1';
  /** Shared live-state residency; failed reservations yield with the pending state intact and retry later. */
  readonly queueBudget?: { reserve(cells: number): boolean; release(cells: number): void };
  readonly supportLimits?: SupportInterningLimits;
  /** Prolonged jobs also yield while preparing ordering hints, before concrete extraction. */
  readonly cooperative?: boolean;
  /** A live prolonged session freezes before overflowing instead of deleting queued paths. */
  readonly onCapacity?: () => void;
  /** Heuristic retention bound, reported separately from exhausting the retained graph. */
  readonly queueLimit: number;
  readonly rootInference?: number;
  readonly depth: number;
  /** Queue removals, producer choices, completed nodes/references and root lookups all pay, including cache hits. */
  readonly spend: () => boolean;
  readonly stats: ExtractionStats;
}
export const extractionStats = (): ExtractionStats => ({
  states: 0,
  ordering: 0,
  choices: 0,
  candidates: 0,
  cycles: 0,
  depthRejected: 0,
  dropped: 0,
  peakQueue: 0,
  exhausted: false,
  supportInterning: supportInterningStats(),
});

/** Each yield is one bounded state expansion or a complete concrete support tree. */
export function* extractInference(
  graph: InferenceGraph,
  roots: readonly number[],
  options: ExtractionOptions,
): Generator<InferenceSupportRef | undefined> {
  const { stats, spend } = options;
  const supports = createSupportInterner(graph.namespace, stats.supportInterning, options.supportLimits);
  if (!roots.length) {
    stats.exhausted = true;
    return;
  }
  if (options.queueLimit < 1) {
    stats.dropped += roots.length;
    return;
  }
  const orderingWork = () => {
    if (!spend()) return false;
    stats.ordering++;
    return true;
  };
  const reachable = new Set<number>(),
    visitedFacts = new Set<number>();
  const pendingFacts = [...roots];
  const scheduledFacts = new Set(roots);
  while (pendingFacts.length) {
    if (!orderingWork()) return;
    const fact = pendingFacts.pop()!;
    if (visitedFacts.has(fact)) continue;
    visitedFacts.add(fact);
    if (options.cooperative) yield undefined;
    for (const producer of graph.producers(fact)) {
      if (roots.includes(fact) && options.rootInference !== undefined && producer.inference !== options.rootInference) continue;
      if (reachable.has(producer.inference)) continue;
      reachable.add(producer.inference);
      if (options.language === 'acyclic-simple-inference-v1') {
        for (const premise of graph.edges[producer.inference].premises)
          if (!scheduledFacts.has(premise)) {
            scheduledFacts.add(premise);
            pendingFacts.push(premise);
          }
      } else pendingFacts.push(...graph.edges[producer.inference].premises);
      if (options.cooperative) yield undefined;
    }
  }
  const relevant = graph.edges.filter((edge) => reachable.has(edge.id));
  let blocked = false;
  let sequence = 0;
  const queue: State[] = [];
  const charged = new Map<State, number>();
  const cellsOf = (state: State) =>
    4 +
    state.nodes.length * 3 +
    state.nodes.reduce((sum, node) => sum + node.premises.length * 2, 0) +
    state.open.length * 5 +
    state.open.reduce((sum, demand) => sum + demand.ancestors.length, 0);
  const release = (state: State) => {
    const cells = charged.get(state);
    if (cells !== undefined) {
      charged.delete(state);
      options.queueBudget!.release(cells);
    }
  };
  // Relaxed tree estimates are ordering hints only: shared work and root features are nonadditive.
  const costs = new Map<number, number>();
  const variability = new Map<number, boolean>();
  if (options.language === 'acyclic-simple-inference-v1' && relevant.every((edge) => edge.estimate >= 0)) {
    // A nonnegative AND/OR cost settles each fact once. Indexed premise-role deliveries
    // replace repeated whole-graph scans; repeated roles still contribute separately.
    const consumers = new Map<number, InferenceEdge[]>();
    const remaining = new Map<number, number>();
    const sums = new Map<number, number>();
    const initiallyVariable: InferenceEdge[] = [];
    const ready: { fact: number; cost: number }[] = [];
    const unsettled = new Map<number, number>();
    const offer = (fact: number, cost: number) => {
      if (!costs.has(fact) && cost < (unsettled.get(fact) ?? Infinity)) {
        unsettled.set(fact, cost);
        ready.push({ fact, cost });
      }
    };
    for (const edge of relevant) {
      if (!orderingWork()) return;
      remaining.set(edge.id, edge.premises.length);
      sums.set(edge.id, edge.estimate);
      let variable = false;
      for (const fact of edge.premises) {
        if (!orderingWork()) return;
        const entries = consumers.get(fact) ?? [];
        entries.push(edge);
        consumers.set(fact, entries);
        variable ||= graph.producers(fact).length > 1;
      }
      if (variable) initiallyVariable.push(edge);
      if (!edge.premises.length)
        for (const fact of edge.outputs) {
          if (!visitedFacts.has(fact)) continue;
          if (!orderingWork()) return;
          offer(fact, edge.estimate);
        }
      if (options.cooperative) yield undefined;
    }
    while (ready.length) {
      if (!orderingWork()) return;
      ready.sort((a, b) => a.cost - b.cost || a.fact - b.fact);
      const item = ready.shift()!;
      if (costs.has(item.fact) || unsettled.get(item.fact) !== item.cost) continue;
      costs.set(item.fact, item.cost);
      for (const edge of consumers.get(item.fact) ?? []) {
        if (!orderingWork()) return;
        const count = remaining.get(edge.id)! - 1;
        remaining.set(edge.id, count);
        sums.set(edge.id, sums.get(edge.id)! + item.cost);
        if (!count)
          for (const fact of edge.outputs) {
            if (!visitedFacts.has(fact)) continue;
            if (!orderingWork()) return;
            offer(fact, sums.get(edge.id)!);
          }
      }
      if (options.cooperative) yield undefined;
    }
    // A variable producer affects precisely the inference consumers of its outputs.
    // Marking an edge once terminates even in a zero-cost cycle.
    const variableFacts: number[] = [];
    const markedFacts = new Set<number>();
    const mark = (edge: InferenceEdge) => {
      variability.set(edge.id, true);
      for (const fact of edge.outputs)
        if (consumers.has(fact) && !markedFacts.has(fact)) {
          markedFacts.add(fact);
          variableFacts.push(fact);
        }
    };
    // Direct variability was observed during the paid premise-index visit above.
    initiallyVariable.forEach(mark);
    for (let at = 0; at < variableFacts.length; at++) {
      for (const consumer of consumers.get(variableFacts[at]) ?? []) {
        if (!orderingWork()) return;
        if (!variability.has(consumer.id)) mark(consumer);
      }
      if (options.cooperative) yield undefined;
    }
  } else {
    for (let pass = 0; pass <= relevant.length; pass++) {
      let changed = false;
      for (const edge of relevant) {
        if (!orderingWork()) return;
        const cost = edge.estimate + edge.premises.reduce((sum, fact) => sum + (costs.get(fact) ?? Infinity), 0);
        for (const fact of edge.outputs)
          if (cost < (costs.get(fact) ?? Infinity)) {
            costs.set(fact, cost);
            changed = true;
          }
        if (options.cooperative) yield undefined;
      }
      if (!changed) break;
    }
    for (const edge of relevant) {
      if (!orderingWork()) return;
      variability.set(
        edge.id,
        edge.premises.some((fact) => graph.producers(fact).length > 1),
      );
      if (options.cooperative) yield undefined;
    }
    for (let pass = 0; pass < relevant.length; pass++) {
      let changed = false;
      for (const edge of relevant) {
        if (!orderingWork()) return;
        if (
          !variability.get(edge.id) &&
          edge.premises.some((fact) => graph.producers(fact).some((producer) => variability.get(producer.inference)))
        ) {
          variability.set(edge.id, true);
          changed = true;
        }
        if (options.cooperative) yield undefined;
      }
      if (!changed) break;
    }
  }
  const order = (a: State, b: State) => a.priority - b.priority || a.open.length - b.open.length || a.order - b.order;
  const enqueue = function* (state: State): Generator<undefined> {
    state = {
      ...state,
      priority:
        state.estimate + [...new Set(state.open.map((demand) => demand.fact))].reduce((sum, fact) => sum + (costs.get(fact) ?? 0), 0),
    };
    if (options.queueBudget) {
      const cells = cellsOf(state);
      while (!options.queueBudget.reserve(cells)) yield undefined;
      charged.set(state, cells);
    }
    queue.push(state);
    queue.sort(order);
    if (queue.length > options.queueLimit) {
      if (options.onCapacity) {
        blocked = true;
        options.onCapacity();
      } else {
        queue.pop();
        stats.dropped++;
      }
    }
    stats.peakQueue = Math.max(stats.peakQueue, queue.length);
  };
  try {
    for (const fact of roots) {
      yield* enqueue({
        nodes: [],
        open: [{ fact, parent: -1, slot: 0, ancestors: [], depth: 1 }],
        estimate: 0,
        priority: 0,
        order: sequence++,
      });
      while (blocked) yield undefined;
    }
    while (queue.length) {
      if (!spend()) return;
      stats.states++;
      const state = queue.shift()!;
      try {
        if (!state.open.length) {
          for (const node of state.nodes) {
            if (!spend()) return;
            for (const _ref of node.premises) if (!spend()) return;
          }
          if (!spend()) return; // The completed-root cache lookup also pays.
          const built = new Map<number, InferenceSupport>();
          const build = (index: number): InferenceSupport => {
            const previous = built.get(index);
            if (previous) return previous;
            const item = state.nodes[index];
            const node = supports.intern(
              graph.edges[item.inference],
              item.premises.map((ref) => ({ node: build(ref.node), output: ref.output })),
            );
            built.set(index, node);
            return node;
          };
          const root = { node: build(state.root!.node), output: state.root!.output };
          if (supports.seenRoot(root)) {
            yield undefined;
            continue;
          }
          stats.candidates++;
          yield root;
          continue;
        }
        const [demand, ...remaining] = state.open;
        const alternatives = graph.producers(demand.fact);
        for (const producer of alternatives) {
          if (!spend()) return;
          stats.choices++;
          if (demand.parent < 0 && options.rootInference !== undefined && producer.inference !== options.rootInference) continue;
          const edge = graph.edges[producer.inference];
          // Repeated cooutputs are valid in an acyclic program. This bounded search profile
          // excludes repeated *templates* along one branch, rather than confusing a fact
          // repeated by another theorem with a cycle in concrete producer references.
          if (
            options.language === 'acyclic-simple-inference-v1'
              ? demand.ancestors.includes(edge.id)
              : edge.outputs.some((fact) => demand.ancestors.includes(fact))
          ) {
            stats.cycles++;
            continue;
          }
          if (demand.depth > options.depth) {
            stats.depthRejected++;
            continue;
          }
          const link = function* (
            nodes: readonly Node[],
            ref: { node: number; output: number },
            extra: readonly Demand[],
            estimate: number,
          ): Generator<undefined> {
            const updated = [...nodes];
            if (demand.parent >= 0) {
              const parent = updated[demand.parent],
                premises = [...parent.premises];
              premises[demand.slot] = ref;
              updated[demand.parent] = { ...parent, premises };
            }
            yield* enqueue({
              nodes: updated,
              open: [...extra, ...remaining],
              root: state.root ?? ref,
              estimate,
              priority: 0,
              order: sequence++,
            });
          };
          const reaches = (from: number, target: number, seen = new Set<number>()): boolean => {
            if (from === target) return true;
            if (seen.has(from)) return false;
            seen.add(from);
            return state.nodes[from].premises.some((ref) => ref && reaches(ref.node, target, seen));
          };
          const reusable = state.nodes.flatMap((node, index) => (node.inference === edge.id ? [index] : []));
          for (const index of reusable) {
            if (!reaches(index, demand.parent)) yield* link(state.nodes, { node: index, output: producer.output }, [], state.estimate);
            else stats.cycles++;
            while (blocked) yield undefined;
          }
          // A premise-free inference has exactly one concrete instance. With several possible
          // dependencies, retain fresh instances as well as sharing the existing one.
          if (reusable.length && !variability.get(edge.id)) continue;
          const index = state.nodes.length;
          const ref = { node: index, output: producer.output };
          const nodes = [...state.nodes, { inference: edge.id, premises: [] }];
          const ancestors = [...demand.ancestors, ...(options.language === 'acyclic-simple-inference-v1' ? [edge.id] : edge.outputs)];
          const open = edge.premises.map((fact, slot) => ({ fact, parent: index, slot, ancestors, depth: demand.depth + 1 }));
          const used = new Set(state.nodes.map((node) => node.inference));
          yield* link(nodes, ref, open, state.estimate + (used.has(edge.id) ? 0 : edge.estimate));
          while (blocked) yield undefined;
        }
        yield undefined;
      } finally {
        release(state);
      }
    }
    stats.exhausted = stats.dropped === 0;
  } finally {
    for (const state of charged.keys()) release(state);
  }
}

/** Finite structural language, independent of physical traversal and replay budgets. */
export interface ExactExtractionRoot {
  readonly fact: number;
  /** Omitted means every captured producer/output of this fact. */
  readonly producers?: readonly { readonly inference: number; readonly output: number }[];
}
export interface ExactExtractionManifest {
  readonly graph: InferenceGraph;
  readonly roots: readonly ExactExtractionRoot[];
  /** Root depth is one; deeper supports are outside this explicitly declared language. */
  readonly depth: number;
}
export interface ExactExtractionLimits {
  readonly work: number;
  readonly choices: number;
  readonly states: number;
  readonly emissions: number;
  readonly records: number;
  /** Cumulative structural reservations, excluding borrowed input, VM overhead and replay. */
  readonly bytes: number;
}
export const EXACT_EXTRACTION_LIMITS: ExactExtractionLimits = Object.freeze({
  work: 200_000,
  choices: 200_000,
  states: 200_000,
  emissions: 4096,
  records: 65_536,
  bytes: 8 * 1024 * 1024,
});
interface ExactExtractionStats extends ExactExtractionLimits {
  readonly rawSupports: number;
  readonly cycles: number;
  readonly depthExcluded: number;
  readonly peakDepth: number;
  readonly continuations: number;
  readonly peakContinuations: number;
  readonly supplyYields: number;
  readonly supportInterning: Readonly<SupportInterningStats>;
}
type ExactExtractionState =
  | { readonly status: 'running' }
  | { readonly status: 'complete' | 'exhausted' }
  | { readonly status: 'unsupported'; readonly reason: string }
  | { readonly status: 'inconclusive'; readonly reason: keyof ExactExtractionLimits | 'cancelled' };
export type ExactExtractionCompletion = ExactExtractionState & { readonly stats: ExactExtractionStats };
export interface ExactExtractionCursor {
  /** One supply unit resumes one paid coroutine checkpoint; at most one support is returned. */
  advance(supply?: number): { readonly support?: InferenceSupportRef; readonly completion: ExactExtractionCompletion };
  completion(): ExactExtractionCompletion;
  cancel(): ExactExtractionCompletion;
}
class ExactExtractionStop {
  constructor(readonly reason: keyof ExactExtractionLimits) {}
}
const exactInteger = (n: number) => Number.isSafeInteger(n) && n >= 0;

/**
 * Opt-in exact tree unfolding. Every concrete acyclic DAG has one ordered unfolding; completed
 * payload interning restores sharing without discarding a different wiring. Unlike heuristic
 * extraction, this path never reuses an unfinished subtree or drops an unexplored alternative.
 * Completion covers only the captured graph, explicit roots and declared ancestry depth.
 */
export function createExactExtractionCursor(
  input: ExactExtractionManifest,
  overrides: Partial<ExactExtractionLimits> = {},
): ExactExtractionCursor {
  const limits = Object.freeze({ ...EXACT_EXTRACTION_LIMITS, ...overrides });
  for (const key of Object.keys(limits) as (keyof ExactExtractionLimits)[])
    if (!exactInteger(limits[key]) || limits[key] > EXACT_EXTRACTION_LIMITS[key]) throw Error('Invalid exact extraction limit');
  const stats = {
    work: 0,
    choices: 0,
    states: 0,
    emissions: 0,
    records: 0,
    bytes: 0,
    rawSupports: 0,
    cycles: 0,
    depthExcluded: 0,
    peakDepth: 0,
    continuations: 0,
    peakContinuations: 0,
    supplyYields: 0,
  };
  const interning = supportInterningStats();
  const graph = input.graph,
    namespace = graph.namespace,
    edges = graph.edges,
    depth = input.depth;
  let terminal: ExactExtractionState | undefined;
  const reserve = (key: keyof ExactExtractionLimits, amount = 1) => {
    if (amount > limits[key] - stats[key]) throw new ExactExtractionStop(key);
    stats[key] += amount;
  };
  const allocation = (records: number, bytes: number) => {
    // Check the complete reservation before updating either counter or allocating.
    if (records > limits.records - stats.records) throw new ExactExtractionStop('records');
    if (bytes > limits.bytes - stats.bytes) throw new ExactExtractionStop('bytes');
    stats.records += records;
    stats.bytes += bytes;
  };
  const completion = (): ExactExtractionCompletion => {
    if (graph.namespace !== namespace || graph.edges !== edges)
      terminal = { status: 'unsupported', reason: 'Captured graph identity changed' };
    return {
      ...(terminal ?? { status: 'running' as const }),
      stats: { ...stats, supportInterning: { ...interning } },
    };
  };
  const changed = () => graph.namespace !== namespace || graph.edges !== edges;
  const unsupported = (reason: string) => {
    terminal = { status: 'unsupported', reason };
  };
  type Producer = { readonly inference: number; readonly output: number };
  const producers = new Map<number, Producer[]>();
  let roots: readonly ExactExtractionRoot[] = [];
  try {
    if (!Number.isSafeInteger(depth) || depth < 1 || depth > 24) unsupported('Outside declared depth envelope');
    else if (!isImmutableData(namespace) || !Object.isFrozen(edges) || edges.length > 24)
      unsupported('Expected an owned frozen graph of at most 24 templates');
    else if (input.roots.length > 4096) unsupported('Outside root manifest envelope');
    else {
      allocation(1 + input.roots.length, 24 + 48 * input.roots.length);
      roots = Object.freeze(
        input.roots.map((root) => {
          if (!exactInteger(root.fact) || (root.producers && root.producers.length > 1536)) throw Error('Invalid root selector');
          const selected = root.producers;
          if (!selected) return Object.freeze({ fact: root.fact });
          allocation(1 + selected.length, 24 + 32 * selected.length);
          return Object.freeze({
            fact: root.fact,
            producers: Object.freeze(
              selected.map((ref) => {
                if (!exactInteger(ref.inference) || !exactInteger(ref.output)) throw Error('Invalid root producer');
                return Object.freeze({ inference: ref.inference, output: ref.output });
              }),
            ),
          });
        }),
      );
    }
  } catch (error) {
    if (error instanceof ExactExtractionStop) terminal = { status: 'inconclusive', reason: error.reason };
    else unsupported(error instanceof Error ? error.message : String(error));
  }
  const supports = createSupportInterner(namespace, interning);
  function checkpoint(key?: 'choices' | 'states'): void {
    reserve('work');
    if (key) reserve(key);
  }
  function* prove(
    fact: number,
    forbidden: readonly number[],
    level: number,
    selected?: readonly Producer[],
  ): Generator<InferenceSupportRef | undefined> {
    stats.continuations++;
    stats.peakContinuations = Math.max(stats.peakContinuations, stats.continuations);
    try {
      checkpoint('states');
      yield undefined;
      stats.peakDepth = Math.max(stats.peakDepth, level);
      if (level > depth) {
        stats.depthExcluded++;
        return;
      }
      const alternatives = selected ?? producers.get(fact) ?? [];
      for (const producer of alternatives) {
        checkpoint('choices');
        yield undefined;
        const edge = edges[producer.inference];
        if (edge.outputs.some((output) => forbidden.includes(output))) {
          stats.cycles++;
          continue;
        }
        allocation(2, 48 + 8 * (forbidden.length + edge.outputs.length + edge.premises.length));
        const active = [...forbidden, ...edge.outputs];
        const inputs: InferenceSupportRef[] = new Array(edge.premises.length);
        // Each child iterator retains its next alternative; tuples are streamed, never multiplied into arrays.
        allocation(1, 24 + 8 * edge.premises.length);
        const children: (Generator<InferenceSupportRef | undefined> | undefined)[] = new Array(edge.premises.length);
        let slot = 0;
        try {
          while (slot >= 0) {
            checkpoint();
            yield undefined;
            if (slot === edge.premises.length) {
              // Reserve wrappers, maps and bounded key content before invoking the completed-support interner.
              // Its private ceilings remain independent; saturation bypasses retention, never the language.
              allocation(3 + inputs.length, 320 + 160 * inputs.length);
              checkpoint();
              yield undefined;
              const node = supports.intern(edge, inputs);
              allocation(1, 32);
              yield { node, output: producer.output };
              slot--;
              continue;
            }
            let child = children[slot];
            if (!child) {
              allocation(1, 96);
              child = prove(edge.premises[slot], active, level + 1);
              children[slot] = child;
            }
            const next = child.next();
            if (next.done) {
              children[slot] = undefined;
              slot--;
            } else if (!next.value) yield undefined;
            else {
              inputs[slot] = next.value;
              slot++;
            }
          }
        } finally {
          for (const child of children) child?.return(undefined);
        }
      }
    } finally {
      stats.continuations--;
    }
  }
  function* run(): Generator<InferenceSupportRef | undefined, void, void> {
    try {
      for (const [index, edge] of edges.entries()) {
        checkpoint();
        yield undefined;
        allocation(1, 32 + 16 * edge.outputs.length);
        if (
          !isImmutableData(edge) ||
          edge.id !== index ||
          !edge.outputs.length ||
          edge.outputs.length > 64 ||
          edge.premises.length > 64 ||
          !edge.outputs.every(exactInteger) ||
          !edge.premises.every(exactInteger) ||
          new Set(edge.outputs).size !== edge.outputs.length
        ) {
          unsupported('Invalid owned template or outside arity envelope');
          return;
        }
        for (const [output, fact] of edge.outputs.entries()) {
          checkpoint();
          yield undefined;
          allocation(1, 48);
          const list = producers.get(fact);
          if (list) list.push({ inference: index, output });
          else {
            allocation(1, 72);
            producers.set(fact, [{ inference: index, output }]);
          }
        }
      }
      for (const root of roots) {
        if (root.producers?.some((ref) => edges[ref.inference]?.outputs[ref.output] !== root.fact)) {
          unsupported('Root selector does not name its captured fact/output');
          return;
        }
        allocation(1, 96);
        for (const ref of prove(root.fact, [], 1, root.producers)) {
          if (!ref) {
            yield undefined;
            continue;
          }
          checkpoint();
          yield undefined;
          stats.rawSupports++;
          // Root-output slots stay distinct. Saturation may emit duplicate payloads; stats never call them unique.
          allocation(0, 48);
          if (supports.seenRoot(ref)) {
            yield undefined;
            continue;
          }
          reserve('emissions');
          yield ref;
        }
      }
      terminal = { status: stats.emissions ? 'complete' : 'exhausted' };
    } catch (error) {
      if (error instanceof ExactExtractionStop) terminal = { status: 'inconclusive', reason: error.reason };
      else unsupported(`Exact traversal failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const iterator = run();
  return {
    advance(supply = 64) {
      if (!Number.isSafeInteger(supply) || supply < 1 || supply > 1_000_000) throw Error('Invalid exact extraction supply');
      if (changed()) unsupported('Captured graph identity changed');
      if (terminal) return { completion: completion() };
      for (let i = 0; i < supply; i++) {
        const next = iterator.next();
        if (next.done) break;
        if (next.value) return { support: next.value, completion: completion() };
      }
      if (!terminal) stats.supplyYields++;
      return { completion: completion() };
    },
    completion,
    cancel() {
      if (!terminal) {
        terminal = { status: 'inconclusive', reason: 'cancelled' };
        iterator.return(undefined);
      }
      return completion();
    },
  };
}
