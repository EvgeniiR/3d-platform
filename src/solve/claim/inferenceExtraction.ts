/** Finite AND/OR extraction. Estimates order the queue; they never certify a lower bound. */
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
  /** Checked constructor outputs, used only to retain diverse concrete supports. */
  readonly introduces?: readonly string[];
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
