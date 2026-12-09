/** Demand-tabled concrete extraction from an append-only packed inference graph. */
import { ownedInferenceEdgeReader } from './inferenceWorkspace';
import { isImmutableData } from './identity';
import type { InferenceEdge, InferenceGraph, InferenceSupport, InferenceSupportRef } from './inferenceExtraction';
import { createSupportInterner, supportInterningStats, type SupportInterningLimits } from './inferenceSupportInterner';

export interface LiveExtractionLimits {
  readonly work: number;
  readonly queries: number;
  readonly arms: number;
  readonly answers: number;
  readonly batches: number;
  /** Logical structural reservations for retained indexes/records/keys, excluding borrowed graph and VM overhead. */
  readonly bytes: number;
}
export const LIVE_EXTRACTION_LIMITS: LiveExtractionLimits = Object.freeze({
  work: 32768,
  queries: 8192,
  arms: 8192,
  answers: 8192,
  batches: 8192,
  bytes: 1_048_576,
});
export interface LiveExtractionOptions {
  /** A search language bound, independently of replay's mathematical validity. */
  readonly depth: number;
  readonly limits?: Partial<LiveExtractionLimits>;
  readonly supportLimits?: SupportInterningLimits;
  /** Root proposal qualification only; intermediate producers and original replay are unchanged. */
  readonly rootInference?: (edge: InferenceEdge) => boolean;
  /** Bounded diversity, never a claim of local or global proof optimality. */
  readonly alternatives?: { readonly footprints: number; readonly supports: number };
}
export type LiveExtractionStatus = 'running' | 'waiting' | 'exhausted' | 'resource';
export interface LiveExtractionStats {
  readonly work: number;
  readonly growthEdges: number;
  readonly prefixChecks: number;
  readonly ownerChecks: number;
  readonly orderingVisits: number;
  readonly rootAdmissions: number;
  readonly queries: number;
  readonly queryReuses: number;
  readonly arms: number;
  readonly producerVisits: number;
  readonly producerScans: number;
  readonly answers: number;
  readonly duplicateAnswers: number;
  readonly tupleVisits: number;
  readonly batches: number;
  readonly cycles: number;
  readonly depthExcluded: number;
  readonly emissions: number;
  readonly retainedBytes: number;
  readonly pending: number;
  readonly caps: readonly (keyof LiveExtractionLimits | 'support-cache' | 'alternative-retention')[];
  readonly alternativesExcluded: number;
  readonly supportInterning: ReturnType<typeof supportInterningStats>;
}
interface Answer {
  readonly ref: InferenceSupportRef;
}
interface Query {
  readonly fact: number;
  readonly remaining: number;
  readonly answers: Answer[];
  readonly footprints: Map<string, number>;
  readonly seen: WeakMap<InferenceSupport, Set<number>>;
  readonly consumers: { arm: Arm; slot: number }[];
  readonly inspected: Set<string>;
  root: boolean;
  scan?: { at: number; best?: Producer };
}
interface Batch {
  readonly counts: readonly number[];
  readonly fixed?: { slot: number; index: number };
  positions: number[];
  started: boolean;
}
interface Arm {
  readonly query: Query;
  readonly edge: InferenceEdge;
  readonly output: number;
  readonly children: readonly Query[];
  readonly batches: Batch[];
}
type Job = { kind: 'query'; query: Query } | { kind: 'arm'; arm: Arm };
interface Producer {
  readonly edge: InferenceEdge;
  readonly output: number;
}

/**
 * Checked alternatives remain packed in the borrowed workspace. Only an actually requested
 * root opens bounded support queries, whose producer and ordered-product cursors survive growth.
 * Repeated templates on one ancestry are a search normalization; complete proofs still require
 * the caller's independent original-rule replay, source admission and publication checks.
 */
export function createLiveInferenceExtraction(graph: InferenceGraph, roots: () => readonly number[], options: LiveExtractionOptions) {
  const diversity = options.alternatives ?? { footprints: 4, supports: 8 };
  for (const value of Object.values(diversity))
    if (!Number.isSafeInteger(value) || value < 1) throw Error('Invalid extraction diversity bound');
  const namespace = graph.namespace;
  const owned = ownedInferenceEdgeReader(graph);
  const ownedEdges = owned ? Object.getOwnPropertyDescriptor(graph, 'edges') : undefined;
  if (!isImmutableData(namespace)) throw Error('Live extraction requires an owned graph namespace');
  const limits = Object.freeze({ ...LIVE_EXTRACTION_LIMITS, ...options.limits });
  for (const value of Object.values(limits)) if (!Number.isSafeInteger(value) || value < 0) throw Error('Invalid live extraction limit');
  if (!Number.isSafeInteger(options.depth) || options.depth < 1 || options.depth > 64) throw Error('Invalid live extraction depth');
  let depthLimit = options.depth,
    workLimit = limits.work;
  const edges: InferenceEdge[] = [];
  const producers = new Map<number, Producer[]>();
  const heightConsumers = new Map<number, Set<InferenceEdge>>();
  const heightJobs = new Set<InferenceEdge>();
  const heights = new Map<number, number>();
  let lastEdges: readonly InferenceEdge[] | undefined;
  const subscribers = new Map<number, Set<Query>>();
  const queries = new Map<string, Query>();
  const rootQueries = new Map<number, Query>();
  const jobs = new Map<object, Job>();
  const urgent = new Set<object>();
  const deferredQueries = new Map<Query, true>();
  let activeQuery: Query | undefined;
  let fairDispatches = 0;
  const emitted = new WeakMap<InferenceSupport, Set<number>>();
  const pendingRoots: InferenceSupportRef[] = [];
  const interning = supportInterningStats();
  const supports = createSupportInterner(namespace, interning, options.supportLimits);
  const caps = new Set<keyof LiveExtractionLimits | 'support-cache'>();
  let activeBatches = 0;
  let closed = false,
    work = 0,
    growthEdges = 0,
    prefixChecks = 0,
    ownerChecks = 0,
    orderingVisits = 0,
    rootAdmissions = 0,
    queryReuses = 0,
    arms = 0,
    producerVisits = 0,
    producerScans = 0,
    answers = 0,
    duplicateAnswers = 0,
    tupleVisits = 0,
    batches = 0,
    cycles = 0,
    depthExcluded = 0,
    emissions = 0,
    retainedBytes = 0,
    urgentTurns = 0,
    alternativesExcluded = 0;
  const fail = (cap: keyof LiveExtractionLimits | 'support-cache') => {
    caps.add(cap);
    return false;
  };
  const reserve = (cap: keyof LiveExtractionLimits, count: number, amount = 1) =>
    count + amount <= (cap === 'work' ? workLimit : limits[cap]) || fail(cap);
  const allocate = (bytes: number) => {
    if (!reserve('bytes', retainedBytes, bytes)) return false;
    retainedBytes += bytes;
    return true;
  };
  const spend = () => (reserve('work', work) ? (++work, true) : false);
  const enqueue = (key: object, job: Job, priority = false) => {
    if (!jobs.has(key)) jobs.set(key, job);
    if (priority) urgent.add(key);
  };
  const enqueueQuery = (query: Query, priority = false) => enqueue(query, { kind: 'query', query }, priority);
  const keyOf = (fact: number, remaining: number) => `${fact}/${remaining}`;
  const query = (fact: number, remaining: number): Query | undefined => {
    const key = keyOf(fact, remaining),
      prior = queries.get(key);
    if (prior) {
      queryReuses++;
      return prior;
    }
    if (!reserve('queries', queries.size) || !allocate(128 + key.length * 2)) return;
    const made: Query = {
      fact,
      remaining,
      answers: [],
      footprints: new Map(),
      seen: new WeakMap(),
      consumers: [],
      inspected: new Set(),
      root: false,
    };
    queries.set(key, made);
    const readers = subscribers.get(fact) ?? new Set<Query>();
    readers.add(made);
    subscribers.set(fact, readers);
    enqueueQuery(made, true);
    return made;
  };
  const batch = (arm: Arm, fixed?: { slot: number; index: number }) => {
    const counts = arm.children.map((child, slot) => {
      if (!fixed) return child.answers.length;
      const selected = arm.children[fixed.slot];
      // The last ordered role containing the newest answer owns a tuple. Repeated
      // roles therefore enumerate independent producers exactly once, without a tuple-key set.
      return child === selected && slot > fixed.slot ? fixed.index : child.answers.length;
    });
    if (counts.some((count) => !count)) return;
    if (!reserve('batches', activeBatches) || !allocate(48 + counts.length * 16)) return;
    arm.batches.push({ counts, fixed, positions: counts.map((_, slot) => (fixed?.slot === slot ? fixed.index : 0)), started: false });
    batches++;
    activeBatches++;
    enqueue(arm, { kind: 'arm', arm }, true);
  };
  const ancestry = new WeakMap<InferenceSupport, ReadonlySet<number>>();
  const constructionFootprints = new WeakMap<InferenceSupport, string>();
  const introductions = new WeakMap<InferenceSupport, ReadonlySet<string>>();
  const complete = (edge: InferenceEdge, premises: readonly InferenceSupportRef[]) => {
    const ancestors = new Set<number>([edge.id]);
    const points = new Set(edge.introduces ?? []);
    for (const { node } of premises) {
      const child = ancestry.get(node)!;
      if (child.has(edge.id)) {
        cycles++;
        return;
      }
      for (const id of child) ancestors.add(id);
      for (const point of introductions.get(node)!) points.add(point);
    }
    const node = supports.intern(edge, premises);
    if (interning.saturated) {
      fail('support-cache');
      return;
    }
    if (!ancestry.has(node)) {
      if (!allocate(48 + ancestors.size * 8 + [...points].reduce((sum, point) => sum + 16 + point.length * 2, 0))) return;
      ancestry.set(node, ancestors);
      introductions.set(node, points);
      constructionFootprints.set(node, JSON.stringify([...points].sort()));
    }
    return node;
  };
  const deliver = (target: Query, ref: InferenceSupportRef) => {
    const seen = target.seen.get(ref.node);
    if (seen?.has(ref.output)) {
      duplicateAnswers++;
      return;
    }
    const footprint = constructionFootprints.get(ref.node)!;
    const retained = target.footprints.get(footprint) ?? 0;
    // Different constructor footprints are kept independently. Within one footprint,
    // distinct concrete supports preserve possible sharing with other premise roles;
    // no local scalar price is used to discard a supposedly dominated alternative.
    if (retained >= diversity.supports || (!retained && target.footprints.size >= diversity.footprints)) {
      alternativesExcluded++;
      return;
    }
    if (!reserve('answers', answers) || !allocate(40 + (retained ? 0 : footprint.length * 2 + 24))) return;
    target.footprints.set(footprint, retained + 1);
    const slots = seen ?? new Set<number>();
    slots.add(ref.output);
    target.seen.set(ref.node, slots);
    target.answers.push({ ref });
    answers++;
    for (const { arm, slot } of target.consumers) batch(arm, { slot, index: target.answers.length - 1 });
    if (target.root) pendingRoots.push(ref);
  };
  const indexed = new Set<number>();
  interface Synchronization {
    readonly external: readonly InferenceEdge[] | undefined;
    readonly end: number;
    readonly roots: readonly number[];
    readonly open: boolean;
    phase: 'owner' | 'prefix' | 'growth' | 'heights' | 'roots';
    prefix: number;
    root: number;
  }
  let synchronization: Synchronization | undefined;
  const capture = (): Synchronization => {
    const external = owned ? undefined : graph.edges;
    return {
      external,
      end: owned ? owned.count() : external!.length,
      roots: [...roots()],
      open: !closed,
      phase: 'owner',
      prefix: 0,
      root: 0,
    };
  };
  const synchronize = () => {
    synchronization ??= capture();
    while (synchronization) {
      const sync: Synchronization = synchronization;
      if (graph.namespace !== namespace || sync.end < edges.length) throw Error('Live inference graph identity changed');
      // Each source-validation phase retains its exact position when work stops.
      if (sync.phase === 'owner') {
        if (owned) {
          if (!spend()) return;
          ownerChecks++;
          const descriptor = Object.getOwnPropertyDescriptor(graph, 'edges');
          if (
            !descriptor ||
            descriptor.get !== ownedEdges!.get ||
            descriptor.set !== ownedEdges!.set ||
            descriptor.value !== ownedEdges!.value ||
            descriptor.writable !== ownedEdges!.writable ||
            descriptor.enumerable !== ownedEdges!.enumerable ||
            descriptor.configurable !== ownedEdges!.configurable
          )
            throw Error('Live inference graph owner changed');
        }
        sync.phase = 'prefix';
      }
      if (sync.phase === 'prefix') {
        if (sync.external && (lastEdges !== sync.external || !Object.isFrozen(sync.external)))
          while (sync.prefix < edges.length) {
            if (!spend()) return;
            prefixChecks++;
            const at = sync.prefix++;
            if (sync.external[at] !== edges[at]) throw Error('Live inference graph prefix changed');
          }
        sync.phase = 'growth';
      }
      if (sync.phase === 'growth') {
        while (edges.length < sync.end) {
          if (!spend()) return;
          const edge = owned ? owned.at(edges.length) : sync.external![edges.length];
          if (
            !isImmutableData(edge) ||
            edge.id !== edges.length ||
            !edge.outputs.length ||
            edge.outputs.some((fact) => !Number.isSafeInteger(fact) || fact < 0) ||
            edge.premises.some((fact) => !Number.isSafeInteger(fact) || fact < 0)
          )
            throw Error('Invalid live inference edge');
          if (!sync.open) throw Error('A closed extraction domain cannot grow');
          if (!allocate(24 + edge.outputs.length * 24 + edge.premises.length * 16)) return;
          edges.push(edge);
          growthEdges++;
          heightJobs.add(edge);
          for (const fact of edge.premises) {
            const consumers = heightConsumers.get(fact) ?? new Set<InferenceEdge>();
            consumers.add(edge);
            heightConsumers.set(fact, consumers);
          }
          for (const [output, fact] of edge.outputs.entries()) {
            const entries = producers.get(fact) ?? [];
            entries.push({ edge, output });
            producers.set(fact, entries);
            for (const reader of subscribers.get(fact) ?? []) enqueueQuery(reader);
          }
        }
        sync.phase = 'heights';
      }
      if (sync.phase === 'heights') {
        // Minimal unfolded heights only order work; they never authorize a proof.
        while (heightJobs.size) {
          if (!spend()) return;
          orderingVisits++;
          const edge = heightJobs.values().next().value!;
          heightJobs.delete(edge);
          const height = 1 + Math.max(0, ...edge.premises.map((fact) => heights.get(fact) ?? Infinity));
          if (!Number.isFinite(height)) continue;
          for (const fact of edge.outputs)
            if (height < (heights.get(fact) ?? Infinity)) {
              heights.set(fact, height);
              for (const consumer of heightConsumers.get(fact) ?? []) heightJobs.add(consumer);
            }
        }
        sync.phase = 'roots';
      }
      if (sync.phase === 'roots') {
        while (sync.root < sync.roots.length) {
          const fact = sync.roots[sync.root];
          if (!Number.isSafeInteger(fact) || fact < 0) throw Error('Invalid live extraction root');
          if (indexed.has(fact)) {
            sync.root++;
            continue;
          }
          if (!sync.open) throw Error('A closed extraction root domain cannot grow');
          if (!spend()) return;
          const selected = query(fact, depthLimit);
          if (!selected) return;
          selected.root = true;
          rootQueries.set(fact, selected);
          indexed.add(fact);
          rootAdmissions++;
          for (const answer of selected.answers) pendingRoots.push(answer.ref);
          sync.root++;
        }
        lastEdges = sync.external;
        synchronization = undefined;
        // Growth announced while a phase was suspended must be authenticated before using its rows.
        const latest = owned ? undefined : graph.edges;
        const grew = owned ? owned.count() !== sync.end : latest !== lastEdges || latest!.length !== sync.end;
        if (grew || roots().some((fact) => !indexed.has(fact))) synchronization = capture();
      }
    }
  };
  // Trace the first proof by facts, sharing each completed support across every
  // consumer. Alternative extraction remains available when this witness fails
  // a construction cap, replay, presentation or complete-proof ranking.
  const firstAttempts = new Map<number, number>();
  const firstProofs = new Set<number>();
  let firstTrace: { root: Query; iterator: Generator<void, InferenceSupportRef | null> } | undefined;
  function* traceFirst(root: number): Generator<void, InferenceSupportRef | null> {
    const memo = new Map<number, { ref: InferenceSupportRef; depth: number }>();
    const active = new Set<number>();
    function* visit(fact: number, remaining: number): Generator<void, { ref: InferenceSupportRef; depth: number } | null> {
      if (remaining < 1 || active.has(fact)) return null;
      const known = memo.get(fact);
      if (known && known.depth <= remaining) return known;
      active.add(fact);
      for (const { edge, output } of producers.get(fact) ?? []) {
        yield;
        if (fact === root && remaining === depthLimit && options.rootInference && !options.rootInference(edge)) continue;
        const children: { ref: InferenceSupportRef; depth: number }[] = [];
        for (const premise of edge.premises) {
          const child = yield* visit(premise, remaining - 1);
          if (!child) break;
          children.push(child);
        }
        if (children.length !== edge.premises.length) continue;
        // A later ordered role may already prove an earlier role as a cooutput.
        // Reuse only nodes present in this selected support, so the adjustment
        // introduces no theorem or construction that the proof did not need.
        const replacements = children.map((child, slot) => {
          const known = memo.get(edge.premises[slot]);
          return known && known.depth < remaining && known.ref.node !== child.ref.node ? known : undefined;
        });
        if (replacements.some(Boolean)) {
          const selected = new Set<InferenceSupport>();
          function* collect(node: InferenceSupport): Generator<void> {
            if (selected.has(node)) return;
            yield;
            selected.add(node);
            for (const premise of node.premises) yield* collect(premise.node);
          }
          for (const child of children) yield* collect(child.ref.node);
          for (let slot = 0; slot < children.length; slot++) {
            const replacement = replacements[slot];
            if (replacement && selected.has(replacement.ref.node)) children[slot] = replacement;
          }
        }
        const node = complete(
          edge,
          children.map((child) => child.ref),
        );
        if (!node) {
          if (caps.size) return null;
          continue;
        }
        const depth = 1 + Math.max(0, ...children.map((child) => child.depth));
        for (const [port, conclusion] of edge.outputs.entries()) {
          yield;
          if (!memo.has(conclusion) && !allocate(40)) return null;
          memo.set(conclusion, { ref: { node, output: port }, depth });
        }
        const found = { ref: { node, output }, depth };
        active.delete(fact);
        return found;
      }
      active.delete(fact);
      return null;
    }
    const result = yield* visit(root, depthLimit);
    return result?.ref ?? null;
  }
  const advanceFirst = () => {
    if (!firstTrace) {
      const entry = [...rootQueries].find(([fact]) => !firstProofs.has(fact) && firstAttempts.get(fact) !== edges.length);
      if (!entry) return false;
      const [fact, root] = entry;
      firstAttempts.set(fact, edges.length);
      firstTrace = { root, iterator: traceFirst(fact) };
    }
    if (!spend()) return true;
    const next = firstTrace.iterator.next();
    if (next.done) {
      if (next.value) {
        firstProofs.add(firstTrace.root.fact);
        deliver(firstTrace.root, next.value);
      }
      firstTrace = undefined;
    }
    return true;
  };
  const openProducer = (target: Query) => {
    const alternatives = producers.get(target.fact) ?? [];
    // Every selection scan pays, including already inspected alternatives. The
    // retained inspected set prevents a producer or ordered arm being reopened.
    const scan = (target.scan ??= { at: 0 });
    const edgeHeight = (edge: InferenceEdge) => 1 + Math.max(0, ...edge.premises.map((fact) => heights.get(fact) ?? Infinity));
    const compareProducer = (a: Producer, b: Producer) =>
      edgeHeight(a.edge) - edgeHeight(b.edge) || a.edge.estimate - b.edge.estimate || a.edge.id - b.edge.id || a.output - b.output;
    while (scan.at < alternatives.length) {
      if (!spend()) return false;
      const candidate = alternatives[scan.at++];
      producerScans++;
      if (target.root && options.rootInference && !options.rootInference(candidate.edge)) continue;
      if (!target.inspected.has(`${candidate.edge.id}:${candidate.output}`) && (!scan.best || compareProducer(candidate, scan.best) < 0))
        scan.best = candidate;
    }
    const producer = scan.best;
    target.scan = undefined;
    if (!producer) return true;
    producerVisits++;
    const { edge, output } = producer;
    const inspectedKey = `${edge.id}:${output}`;
    if (!allocate(16 + inspectedKey.length * 2)) return true;
    target.inspected.add(inspectedKey);
    deferredQueries.set(target, true);
    if (target.remaining <= 0) {
      depthExcluded++;
      enqueueQuery(target);
      return true;
    }
    if (!reserve('arms', arms) || !allocate(96 + edge.premises.length * 32)) return true;
    const children = edge.premises.map((fact) => query(fact, target.remaining - 1));
    if (children.some((child) => !child)) return true;
    const arm: Arm = { query: target, edge, output, children: children as Query[], batches: [] };
    arms++;
    for (const [slot, child] of arm.children.entries()) child.consumers.push({ arm, slot });
    // A premise-free inference has one concrete support even while its fact table is open.
    if (!children.length) {
      const node = complete(edge, []);
      if (node) deliver(target, { node, output });
    } else batch(arm);
    return true;
  };
  const advanceBatch = (arm: Arm) => {
    const current = arm.batches[0];
    if (!current) return;
    if (current.started) {
      let slot = current.positions.length - 1;
      for (; slot >= 0; slot--) {
        if (current.fixed?.slot === slot) continue;
        current.positions[slot]++;
        if (current.positions[slot] < current.counts[slot]) break;
        current.positions[slot] = 0;
      }
      if (slot < 0) {
        arm.batches.shift();
        activeBatches--;
        retainedBytes -= 48 + current.counts.length * 16;
        if (arm.batches.length) enqueue(arm, { kind: 'arm', arm });
        return;
      }
    }
    current.started = true;
    tupleVisits++;
    const premises = current.positions.map((at, slot) => arm.children[slot].answers[at].ref);
    const node = complete(arm.edge, premises);
    if (node) deliver(arm.query, { node, output: arm.output });
    enqueue(arm, { kind: 'arm', arm });
  };
  const status = (): LiveExtractionStatus =>
    caps.size
      ? 'resource'
      : synchronization || firstTrace || activeQuery || jobs.size || deferredQueries.size || pendingRoots.length
        ? 'running'
        : closed
          ? alternativesExcluded
            ? 'resource'
            : 'exhausted'
          : 'waiting';
  const diagnostics = (): LiveExtractionStats =>
    Object.freeze({
      work,
      growthEdges,
      prefixChecks,
      ownerChecks,
      orderingVisits,
      rootAdmissions,
      queries: queries.size,
      queryReuses,
      arms,
      producerVisits,
      producerScans,
      answers,
      duplicateAnswers,
      tupleVisits,
      batches,
      cycles,
      depthExcluded,
      emissions,
      retainedBytes,
      pending: jobs.size + deferredQueries.size + pendingRoots.length + (synchronization ? 1 : 0) + (activeQuery ? 1 : 0),
      caps: Object.freeze([...caps, ...(closed && alternativesExcluded ? ['alternative-retention' as const] : [])]),
      alternativesExcluded,
      supportInterning: Object.freeze({ ...interning }),
    });
  const step = (supply: number): InferenceSupportRef | undefined => {
    if (!Number.isSafeInteger(supply) || supply < 1 || supply > 1_000_000) throw Error('Invalid live extraction supply');
    if (synchronization && !caps.size) synchronize();
    for (let at = 0; at < supply && !caps.size; at++) {
      const root = pendingRoots.shift();
      if (root) {
        const slots = emitted.get(root.node);
        if (slots?.has(root.output)) continue;
        const next = slots ?? new Set<number>();
        next.add(root.output);
        emitted.set(root.node, next);
        emissions++;
        return root;
      }
      if (advanceFirst()) continue;
      if (activeQuery) {
        if (openProducer(activeQuery)) activeQuery = undefined;
        continue;
      }
      if (!jobs.size && !deferredQueries.size) break;
      // Pay before selecting/dequeuing a job, so a work boundary cannot drop it.
      if (!spend()) break;
      // Finite alternatives rotate even while productive child work remains. Their
      // lazy admission avoids eagerly unfolding every deep sibling before one root.
      if (deferredQueries.size && (!jobs.size || fairDispatches >= 32)) {
        const next = deferredQueries.keys().next().value!;
        deferredQueries.delete(next);
        enqueueQuery(next);
        fairDispatches = 0;
      }
      fairDispatches++;
      const prioritized = urgent.size > 0 && urgentTurns < 3;
      const key = prioritized ? urgent.values().next().value : jobs.keys().next().value;
      if (!key) break;
      urgent.delete(key);
      urgentTurns = prioritized ? urgentTurns + 1 : 0;
      const job = jobs.get(key)!;
      jobs.delete(key);
      if (job.kind === 'query') {
        deferredQueries.delete(job.query);
        activeQuery = job.query;
        if (openProducer(activeQuery)) activeQuery = undefined;
      } else advanceBatch(job.arm);
    }
    return undefined;
  };
  synchronize();
  return Object.freeze({
    /** Increase cumulative extraction work without replacing any cursor or refunding spent work. */
    widenWork(next: number) {
      if (!Number.isSafeInteger(next) || next < 0) throw Error('Invalid live extraction work');
      if (next > workLimit) {
        workLimit = next;
        caps.delete('work');
      }
      return { status: status(), stats: diagnostics() };
    },
    /** Wider proof depth opens additional root queries without discarding earlier products or spent work. */
    widenDepth(depth: number) {
      if (!Number.isSafeInteger(depth) || depth < 1 || depth > 64) throw Error('Invalid live extraction depth');
      if (depth <= depthLimit) return;
      depthLimit = depth;
      firstAttempts.clear();
      indexed.clear();
      rootQueries.clear();
      closed = false;
      synchronize();
    },
    notifyGrowth: synchronize,
    close() {
      synchronize();
      closed = true;
      return { status: status(), stats: diagnostics() };
    },
    /** Reopen this live search domain before admitting further checked graph rows.
     * Previous queries, producer ports, products and resource charges stay resident;
     * this operation issues no finite-domain certificate or mathematical authority.
     */
    reopen() {
      closed = false;
      if (synchronization) synchronization = { ...synchronization, open: true };
      synchronize();
      return { status: status(), stats: diagnostics() };
    },
    /** Advance one slice and return only an emitted support; scheduling does not need a diagnostic snapshot. */
    step,
    advance(supply = 64) {
      const support = step(supply);
      return { ...(support ? { support } : {}), status: status(), stats: diagnostics() };
    },
    diagnostics: () => ({ status: status(), stats: diagnostics() }),
    /** The status and the cumulative work alone: a session reads them after every turn, where the full counters would be copied each time. */
    progress: () => ({ status: status(), work }),
  });
}
