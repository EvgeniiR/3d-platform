/** Demand-tabled concrete extraction from an append-only packed inference graph. */
import { isOwnedInferenceWorkspace } from './inferenceWorkspace';
import { immutable, isImmutableData } from './identity';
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
  /**
   * Edges of checked certificates, which the session grows while it runs. A root that a certificate derives is read back
   * from the producers the certificate names, one support per fact, before any alternative is searched.
   */
  readonly certified?: ReadonlySet<number>;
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
  readonly caps: readonly (keyof LiveExtractionLimits | 'support-cache')[];
  readonly supportInterning: ReturnType<typeof supportInterningStats>;
}
interface Answer {
  readonly ref: InferenceSupportRef;
  readonly birth: number;
}
interface Query {
  readonly id: number;
  readonly fact: number;
  readonly remaining: number;
  readonly ancestors: readonly number[];
  readonly answers: Answer[];
  readonly seen: WeakMap<InferenceSupport, Set<number>>;
  readonly consumers: { arm: Arm; slot: number }[];
  readonly inspected: Set<string>;
  readonly distance: number;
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
  const namespace = graph.namespace;
  const owned = isOwnedInferenceWorkspace(graph);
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
    births = 0;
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
  const keyOf = (fact: number, remaining: number, ancestors: readonly number[]) => `${fact}/${remaining}/${ancestors.join(',')}`;
  const query = (fact: number, remaining: number, ancestors: readonly number[], distance: number): Query | undefined => {
    const key = keyOf(fact, remaining, ancestors),
      prior = queries.get(key);
    if (prior) {
      queryReuses++;
      return prior;
    }
    if (!reserve('queries', queries.size) || !allocate(128 + key.length * 2 + ancestors.length * 8)) return;
    const made: Query = {
      id: queries.size,
      fact,
      remaining,
      ancestors,
      distance,
      answers: [],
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
  const deliver = (target: Query, ref: InferenceSupportRef) => {
    const seen = target.seen.get(ref.node);
    if (seen?.has(ref.output)) {
      duplicateAnswers++;
      return;
    }
    if (!reserve('answers', answers) || !allocate(40)) return;
    const slots = seen ?? new Set<number>();
    slots.add(ref.output);
    target.seen.set(ref.node, slots);
    target.answers.push({ ref, birth: ++births });
    answers++;
    for (const { arm, slot } of target.consumers) batch(arm, { slot, index: target.answers.length - 1 });
    if (target.root) pendingRoots.push(ref);
  };
  const indexed = new Set<number>();
  interface Synchronization {
    readonly current: readonly InferenceEdge[];
    readonly roots: readonly number[];
    readonly open: boolean;
    phase: 'owner' | 'prefix' | 'growth' | 'heights' | 'roots';
    prefix: number;
    root: number;
  }
  let synchronization: Synchronization | undefined;
  const synchronize = () => {
    if (!synchronization)
      synchronization = {
        current: graph.edges,
        roots: [...roots()],
        open: !closed,
        phase: 'owner',
        prefix: 0,
        root: 0,
      };
    while (synchronization) {
      const sync: Synchronization = synchronization;
      if (graph.namespace !== namespace || sync.current.length < edges.length) throw Error('Live inference graph identity changed');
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
        if (!owned && lastEdges !== sync.current)
          while (sync.prefix < edges.length) {
            if (!spend()) return;
            prefixChecks++;
            const at = sync.prefix++;
            if (sync.current[at] !== edges[at]) throw Error('Live inference graph prefix changed');
          }
        sync.phase = 'growth';
      }
      if (sync.phase === 'growth') {
        while (edges.length < sync.current.length) {
          if (!spend()) return;
          const edge = sync.current[edges.length];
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
          const selected = query(fact, depthLimit, [], 0);
          if (!selected) return;
          selected.root = true;
          rootQueries.set(fact, selected);
          indexed.add(fact);
          rootAdmissions++;
          for (const answer of selected.answers) pendingRoots.push(answer.ref);
          sync.root++;
        }
        lastEdges = sync.current;
        synchronization = undefined;
        // Growth announced while a phase was suspended must be authenticated before using its rows.
        if (graph.edges !== lastEdges || roots().some((fact) => !indexed.has(fact)))
          synchronization = { current: graph.edges, roots: [...roots()], open: !closed, phase: 'owner', prefix: 0, root: 0 };
      }
    }
  };
  /** The support of a root read straight from the certified producers: one node per fact, with no search among alternatives. */
  const servedAt = new Map<number, number>();
  const serveCertified = () => {
    const certified = options.certified;
    if (!certified?.size || synchronization) return;
    for (const [fact, root] of rootQueries) {
      if (servedAt.get(fact) === certified.size) continue;
      servedAt.set(fact, certified.size);
      const memo = new Map<number, { ref: InferenceSupportRef; depth: number } | null>(),
        active = new Set<number>();
      const visit = (target: number): { ref: InferenceSupportRef; depth: number } | null => {
        const known = memo.get(target);
        if (known !== undefined) return known;
        if (active.has(target) || !spend()) return null;
        active.add(target);
        const alternatives = producers.get(target) ?? [];
        // A certificate's own producers first; of the others only the one the search itself would try first.
        const others = alternatives.filter((producer) => !certified.has(producer.edge.id));
        const ordered = [...alternatives.filter((producer) => certified.has(producer.edge.id)), ...others.slice(0, 1)];
        let found: { ref: InferenceSupportRef; depth: number } | null = null;
        for (const { edge, output } of ordered) {
          const children: { ref: InferenceSupportRef; depth: number }[] = [];
          for (const premise of edge.premises) {
            const child = visit(premise);
            if (!child) break;
            children.push(child);
          }
          if (children.length !== edge.premises.length) continue;
          const depth = 1 + Math.max(0, ...children.map((child) => child.depth));
          if (depth > depthLimit) continue;
          const node = supports.intern(
            edge,
            children.map((child) => child.ref),
          );
          if (interning.saturated) {
            fail('support-cache');
            break;
          }
          found = { ref: { node, output }, depth };
          break;
        }
        active.delete(target);
        memo.set(target, found);
        return found;
      };
      const support = visit(fact);
      if (support) deliver(root, support.ref);
    }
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
    if (target.ancestors.includes(edge.id)) {
      cycles++;
      enqueueQuery(target);
      return true;
    }
    if (target.remaining <= 0) {
      depthExcluded++;
      enqueueQuery(target);
      return true;
    }
    if (!reserve('arms', arms) || !allocate(96 + edge.premises.length * 32)) return true;
    const nextAncestors = [...target.ancestors, edge.id].sort((a, b) => a - b);
    const children = edge.premises.map((fact) => query(fact, target.remaining - 1, nextAncestors, target.distance + 1));
    if (children.some((child) => !child)) return true;
    const arm: Arm = { query: target, edge, output, children: children as Query[], batches: [] };
    arms++;
    for (const [slot, child] of arm.children.entries()) child.consumers.push({ arm, slot });
    // A premise-free inference has one concrete support even while its fact table is open.
    if (!children.length) {
      const node = supports.intern(edge, []);
      if (interning.saturated) {
        fail('support-cache');
        return true;
      }
      deliver(target, { node, output });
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
    const node = supports.intern(arm.edge, premises);
    if (interning.saturated) {
      fail('support-cache');
      return;
    }
    deliver(arm.query, { node, output: arm.output });
    enqueue(arm, { kind: 'arm', arm });
  };
  const status = (): LiveExtractionStatus =>
    caps.size
      ? 'resource'
      : synchronization || activeQuery || jobs.size || deferredQueries.size || pendingRoots.length
        ? 'running'
        : closed
          ? 'exhausted'
          : 'waiting';
  const diagnostics = (): LiveExtractionStats =>
    immutable({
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
      caps: [...caps],
      supportInterning: { ...interning },
    });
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
      indexed.clear();
      rootQueries.clear();
      closed = false;
      synchronize();
    },
    notifyGrowth() {
      synchronize();
      serveCertified();
      return { status: status(), stats: diagnostics() };
    },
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
      synchronize();
      closed = false;
      return { status: status(), stats: diagnostics() };
    },
    advance(supply = 64): {
      readonly support?: InferenceSupportRef;
      readonly status: LiveExtractionStatus;
      readonly stats: LiveExtractionStats;
    } {
      if (!Number.isSafeInteger(supply) || supply < 1 || supply > 1_000_000) throw Error('Invalid live extraction supply');
      if (synchronization && !caps.size) synchronize();
      for (let at = 0; at < supply && !caps.size; at++) {
        if (activeQuery) {
          if (openProducer(activeQuery)) activeQuery = undefined;
          continue;
        }
        const root = pendingRoots.shift();
        if (root) {
          const slots = emitted.get(root.node);
          if (slots?.has(root.output)) continue;
          const next = slots ?? new Set<number>();
          next.add(root.output);
          emitted.set(root.node, next);
          emissions++;
          return { support: root, status: status(), stats: diagnostics() };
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
      return { status: status(), stats: diagnostics() };
    },
    diagnostics: () => ({ status: status(), stats: diagnostics() }),
  });
}
