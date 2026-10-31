import { observationEnabled, observePhase } from '../observation';
/** Charged, deterministic discovery and evidence-frontier scheduling; no theorem admission. */
import { factShape } from './factShape';
import { compare, immutable, stableKey } from './identity';
import type {
  AgendaDiagnostics,
  CombinationWorkPhase,
  Claim,
  RuleProposal,
  RuleSpec,
  RuleView,
  RuleBinding,
  ProposalWorkPhase,
} from './types';

type Vector<T> = readonly (readonly T[])[];
interface AgendaOptions<T> {
  /** Resident proposal records, independent of cumulative scheduling work. */
  readonly proposalCapacity?: { readonly limit: number; readonly reached: () => void };
  readonly rules: readonly RuleSpec[];
  readonly view: (spend: (phase?: ProposalWorkPhase) => boolean, shapes?: readonly string[], kinds?: readonly string[]) => RuleView | null;
  readonly publish?: (claims: readonly Claim[], spend: (phase?: ProposalWorkPhase) => boolean) => boolean;
  readonly frontier: (key: string) => { readonly revision: number; readonly alternatives: readonly T[] };
  readonly identity: (alternative: T) => string;
  readonly spend: (kind: 'proposals' | 'expansions' | 'combinations') => boolean;
  readonly stopped: () => boolean;
  readonly valid: (proposal: RuleProposal, rule: RuleSpec, binding?: RuleBinding) => boolean;
  readonly admit: (proposal: RuleProposal, selected: readonly T[]) => void;
}
type RuleCounters = {
  -readonly [K in keyof AgendaDiagnostics['rules'][number] as K extends 'rule' ? never : K]: AgendaDiagnostics['rules'][number][K];
};
interface Discovery<T> {
  readonly kind: 'discovery';
  readonly rule: RuleSpec;
  readonly id: string;
  readonly binding?: RuleBinding;
  readonly goalDepth?: number;
  readonly localShapes?: readonly string[];
  /** A deferred lane that declares its reads is woken only by a new accepted fact of one of these kinds. */
  readonly reads?: NonNullable<RuleSpec['deferredReads']>;
  readonly propose: (view: RuleView) => Iterable<RuleProposal>;
  readonly counters: RuleCounters;
  /** No fact-shape or demand metadata: the proposer reads every fact. */
  readonly wildcard: boolean;
  /** An independent continuation yields its lane after each proposal. */
  readonly deferred: boolean;
  dirty: boolean;
  generation: number;
  /** Proposals currently active; equal to the session's seen set exactly when reconciliation has nothing to withdraw. */
  activeCount: number;
  /** Demand shapes not yet seen; the job is not queued while any remain, until released by a drained queue. */
  gate?: Set<string>;
  session?: { readonly iterator: Iterator<RuleProposal>; readonly seen: Set<string> };
  readonly proposals: Map<string, Combination<T>>;
}
interface Combination<T> {
  readonly kind: 'combination';
  readonly owner: Discovery<T>;
  readonly id: string;
  readonly proposal: RuleProposal;
  active: boolean;
  confirmed: number;
  dirty: boolean;
  completed?: Vector<T>;
  revisions?: readonly number[];
  batch?: { readonly choices: Vector<T>; readonly revisions: readonly number[]; readonly iterator: Iterator<readonly T[]> };
}

/** IDs must distinguish immutable producer/output/proof alternatives, never merely claim values. */
export function createProofAgenda<T>(options: AgendaOptions<T>) {
  type Job = Discovery<T> | Combination<T>;
  const queue: Job[] = [],
    pending = new Set<Job>();
  // Rotate relevant goal levels and preserve FIFO within each; also reserve progress for unannotated active work.
  const relevant = new Map<number, { jobs: Job[]; head: number }>();
  let relevantTurn = true,
    lastDepth = -1;
  function pushRelevant(job: Job, depth: number) {
    const bucket = relevant.get(depth) ?? { jobs: [], head: 0 };
    bucket.jobs.push(job);
    relevant.set(depth, bucket);
  }
  function popRelevant(): Job {
    const depths = [...relevant.keys()].sort((a, b) => a - b);
    const depth = depths.find((value) => value > lastDepth) ?? depths[0];
    lastDepth = depth;
    const bucket = relevant.get(depth)!,
      job = bucket.jobs[bucket.head++];
    if (bucket.head === bucket.jobs.length) relevant.delete(depth);
    else if (bucket.head >= 256) {
      bucket.jobs.splice(0, bucket.head);
      bucket.head = 0;
    }
    return job;
  }
  const shapeSubscribers = new Map<string, Set<Discovery<T>>>();
  const frontierSubscribers = new Map<string, Set<Combination<T>>>();
  const wildcard: Discovery<T>[] = [];
  /** Deferred jobs with a declared read set, by the claim kind that wakes them. */
  const kindSubscribers = new Map<string, Discovery<T>[]>();
  /** Dirty wildcard jobs waiting for the queue to drain; they run one at a time in rule order. */
  const lane = new Set<Discovery<T>>();
  let laneCursor = '';
  const gated = new Set<Discovery<T>>();
  const countersByRule = new Map<RuleSpec, RuleCounters>();
  const combinationWork: Record<CombinationWorkPhase, number> = { queue: 0, frontier: 0, preparation: 0, leaf: 0 };
  const proposalWork: Record<ProposalWorkPhase, number> = {
    queue: 0,
    index: 0,
    selection: 0,
    domain: 0,
    selector: 0,
    registration: 0,
    reconciliation: 0,
    notification: 0,
    legacy: 0,
  };
  const captureStats = { hits: 0, misses: 0, copiedEntries: 0, identityHits: 0, identityMisses: 0 };
  const combinationWorkByRule = new Map<string, Record<CombinationWorkPhase, number>>();
  let combinationOwner: string | undefined;
  let retainedProposals = 0;
  let head = 0,
    notificationProposalCharges = 0,
    unchangedVectors = 0;
  /** Work of a discovery job, paid from `proposals`. */
  function spend(job: Discovery<T>, phase: ProposalWorkPhase = 'legacy'): boolean {
    if (options.stopped() || !options.spend('proposals')) return false;
    proposalWork[phase]++;
    job.counters.discoveryProposalCharges++;
    return true;
  }
  /** Work by or for a combination job (reading frontiers, partitioning, admitting), paid from `combinations`. */
  function work(phase: CombinationWorkPhase): boolean {
    if (options.stopped() || !options.spend('combinations')) return false;
    combinationWork[phase]++;
    if (combinationOwner) {
      const counts = combinationWorkByRule.get(combinationOwner) ?? { queue: 0, frontier: 0, preparation: 0, leaf: 0 };
      counts[phase]++;
      combinationWorkByRule.set(combinationOwner, counts);
    }
    return true;
  }
  function notification(phase: ProposalWorkPhase = 'notification'): boolean {
    if (options.stopped() || !options.spend('proposals')) return false;
    proposalWork[phase]++;
    notificationProposalCharges++;
    return true;
  }
  function enqueue(job: Job): void {
    if (!pending.has(job)) {
      pending.add(job);
      const depth = job.kind === 'discovery' ? job.goalDepth : job.owner.goalDepth;
      if (depth === undefined) queue.push(job);
      else pushRelevant(job, depth);
    }
  }
  function wake(rule: Discovery<T>): void {
    if (rule.gate?.size) return;
    rule.counters.factWakeups++;
    rule.dirty = true;
    enqueue(rule);
  }
  /** A job whose demanded shapes are all present is no longer gated. */
  function open(rule: Discovery<T>): void {
    if (rule.gate && !rule.gate.size) {
      rule.gate = undefined;
      gated.delete(rule);
    }
  }
  for (const rule of options.rules) {
    const counters: RuleCounters = {
      discoveryStarts: 0,
      discoveryResumes: 0,
      discoveryProposalCharges: 0,
      factWakeups: 0,
    };
    countersByRule.set(rule, counters);
    const descriptor = rule.discovery;
    const demands = descriptor?.kind === 'finite-demands' ? descriptor.demands : [undefined];
    const discoveries = [
      ...demands.map((demand) => ({ demand, deferred: undefined })),
      ...(rule.deferredDiscovery ? [{ demand: undefined, deferred: rule.deferredDiscovery }] : []),
    ];
    for (const { demand, deferred } of discoveries) {
      if (!notification('registration')) break;
      if (demand?.goalDepth !== undefined && (!Number.isSafeInteger(demand.goalDepth) || demand.goalDepth < 0))
        throw Error('Invalid finite goal distance');
      const shapes = deferred ? undefined : (demand?.shapes ?? (descriptor?.kind === 'fact-shapes' ? descriptor.shapes : undefined));
      const job: Discovery<T> = {
        kind: 'discovery',
        rule,
        counters,
        id: deferred
          ? stableKey([rule.id, 'deferred'])
          : demand
            ? stableKey([rule.id, rule.revision, demand.binding, demand.shapes])
            : rule.id,
        binding: demand?.binding,
        ...(demand?.goalDepth !== undefined ? { goalDepth: demand.goalDepth } : {}),
        localShapes: deferred ? undefined : demand ? shapes : descriptor?.kind === 'fact-shapes' && descriptor.propose ? shapes : undefined,
        propose:
          deferred ??
          (demand && descriptor?.kind === 'finite-demands'
            ? (view) => descriptor.propose(view, demand.binding, demand.shapes)
            : descriptor?.kind === 'fact-shapes' && descriptor.propose
              ? descriptor.propose
              : (view) => rule.propose(view)),
        ...(deferred && rule.deferredReads ? { reads: rule.deferredReads } : {}),
        wildcard: !shapes && !(deferred && rule.deferredReads),
        deferred: !!deferred,
        dirty: true,
        generation: 0,
        activeCount: 0,
        gate: demand && descriptor?.kind === 'finite-demands' && descriptor.gated && shapes?.length ? new Set(shapes) : undefined,
        proposals: new Map(),
      };
      if (job.gate) gated.add(job);
      if (shapes)
        for (const shape of shapes) {
          if (!notification('registration')) break;
          const subscribers = shapeSubscribers.get(shape) ?? new Set();
          subscribers.add(job);
          shapeSubscribers.set(shape, subscribers);
        }
      else if (job.reads) {
        for (const kind of new Set(job.reads.kinds)) kindSubscribers.set(kind, [...(kindSubscribers.get(kind) ?? []), job]);
      } else wildcard.push(job);
      if (!job.gate) {
        if (deferred) lane.add(job);
        else enqueue(job);
      }
    }
    if (options.stopped()) break;
  }

  // A completed vector, including [], is different from a proposal never evaluated.
  // Partition by the first new slot, so each newly possible tuple occurs exactly once.
  function* delta(current: Vector<T>, previous?: Vector<T>): Generator<readonly T[]> {
    const nonempty = (factors: Vector<T>): boolean => {
      for (const choices of factors) {
        if (!work('preparation') || !choices.length) return false;
      }
      return true;
    };
    // An empty factor must not incur an exponential walk through the preceding factors.
    if (!nonempty(current)) return;
    const old: Set<string>[] = [];
    for (const choices of previous ?? []) {
      captureStats.identityMisses++;
      const ids = new Set<string>();
      for (const item of choices) {
        if (!work('preparation')) return;
        ids.add(options.identity(item));
      }
      old.push(ids);
    }
    function* product(choices: Vector<T>, index: number, selected: readonly T[]): Generator<readonly T[]> {
      if (index === choices.length) {
        yield selected;
        return;
      }
      for (const item of choices[index]) {
        if (!work('preparation')) return;
        yield* product(choices, index + 1, [...selected, item]);
        if (options.stopped()) return;
      }
    }
    if (previous === undefined) {
      yield* product(current, 0, []);
      return;
    }
    const retained: T[][] = [],
      added: T[][] = [];
    for (const [i, choices] of current.entries()) {
      const kept: T[] = [],
        fresh: T[] = [];
      for (const item of choices) {
        if (!work('preparation')) return;
        (old[i].has(options.identity(item)) ? kept : fresh).push(item);
      }
      retained.push(kept);
      added.push(fresh);
    }
    for (let i = 0; i < current.length; i++) {
      if (!work('preparation')) return;
      if (added[i].length) {
        const factors = [...retained.slice(0, i), added[i], ...current.slice(i + 1)];
        if (nonempty(factors)) yield* product(factors, 0, []);
      }
      if (options.stopped()) return;
    }
  }
  function combine(job: Combination<T>, queued = false): void {
    const previous = combinationOwner;
    combinationOwner = job.owner.rule.id;
    try {
      if (queued && !work('queue')) return;
      combineOwned(job);
    } finally {
      combinationOwner = previous;
    }
  }
  function combineOwned(job: Combination<T>): void {
    if (!job.batch) {
      const owner = job.owner;
      // Old proposals cannot start fresh work against a generation that has not confirmed them.
      if (!job.active || (owner.session ? job.confirmed !== owner.generation : owner.dirty)) return;
      if (!job.dirty) return;
      const revisions: number[] = [],
        observed: (readonly T[])[] = [];
      for (const key of job.proposal.premises) {
        if (!work('frontier')) return;
        const entry = options.frontier(key);
        revisions.push(entry.revision);
        observed.push(entry.alternatives);
      }
      if (job.revisions && revisions.every((revision, i) => revision === job.revisions![i])) {
        job.dirty = false;
        unchangedVectors++;
        return;
      }
      const choices: (readonly T[])[] = [];
      for (const alternatives of observed) {
        captureStats.misses++;
        const captured: T[] = [];
        for (const alternative of alternatives) {
          if (!work('preparation')) return;
          captured.push(alternative);
          captureStats.copiedEntries++;
        }
        choices.push(captured);
      }
      job.dirty = false;
      job.batch = { choices, revisions, iterator: delta(choices, job.completed) };
    }
    const batch = job.batch;
    const next = observationEnabled() ? observePhase('premise-combinations', () => batch.iterator.next()) : batch.iterator.next();
    if (options.stopped()) return;
    if (next.done) {
      job.completed = batch.choices;
      job.revisions = batch.revisions;
      job.batch = undefined;
      if (job.dirty) enqueue(job);
    } else {
      if (!work('leaf')) return;
      options.admit(job.proposal, next.value);
      if (!options.stopped()) enqueue(job);
    }
  }
  function discover(job: Discovery<T>): void {
    if (!job.session) {
      if (!job.dirty) return;
      if (!options.spend('expansions')) return;
      job.counters.discoveryStarts++;
      job.dirty = false;
      job.generation++;
      const view = options.view((phase) => spend(job, phase), job.localShapes, job.reads?.kinds);
      if (!view) return;
      job.session = { iterator: job.propose(view)[Symbol.iterator](), seen: new Set() };
    }
    job.counters.discoveryResumes++;
    const next = observationEnabled() ? observePhase('theorem-proposal', () => job.session!.iterator.next()) : job.session.iterator.next();
    if (options.stopped()) return; // An interrupted generator is not a completed generation.
    if (next.done) {
      // Reconciliation is charged and staged: completion/removal is one atomic publication.
      const removed: Combination<T>[] = [];
      // Every active proposal was confirmed again: nothing can be withdrawn, so the scan is one unit.
      if (job.session.seen.size === job.activeCount) {
        if (!spend(job, 'reconciliation')) return;
      } else
        for (const proposal of job.proposals.values()) {
          if (!spend(job, 'reconciliation')) return;
          if (proposal.active && !job.session.seen.has(proposal.id)) {
            for (const _key of new Set(proposal.proposal.premises)) {
              if (!spend(job, 'reconciliation')) return;
            }
            removed.push(proposal);
          }
        }
      for (const proposal of removed) {
        proposal.active = false;
        job.activeCount--;
        for (const key of new Set(proposal.proposal.premises)) frontierSubscribers.get(key)?.delete(proposal);
      }
      job.session = undefined;
      if (job.dirty) {
        if (job.wildcard || job.deferred) lane.add(job);
        else enqueue(job);
      }
      return;
    }
    if (!spend(job, 'registration')) return;
    if (options.valid(next.value, job.rule, job.binding)) {
      const proposal = immutable(next.value);
      const id = stableKey([job.rule.id, job.rule.revision, proposal.binding, proposal.premises]);
      let found = job.proposals.get(id);
      if (!found || !found.active) {
        // Charge all subscription work before publishing the new proposal.
        for (const _key of new Set(proposal.premises)) {
          if (!spend(job, 'registration')) return;
        }
        if (!found) {
          if (options.proposalCapacity && retainedProposals >= options.proposalCapacity.limit) {
            options.proposalCapacity.reached();
            return;
          }
          retainedProposals++;
          found = { kind: 'combination', owner: job, id, proposal, active: true, confirmed: job.generation, dirty: true };
          job.proposals.set(id, found);
        }
        found.active = true;
        job.activeCount++;
        for (const key of new Set(proposal.premises)) {
          const subscribers = frontierSubscribers.get(key) ?? new Set();
          subscribers.add(found);
          frontierSubscribers.set(key, subscribers);
        }
      }
      found.confirmed = job.generation;
      found.dirty = true;
      job.session.seen.add(id);
      // Stream one tuple before asking the generator for its potentially expensive tail.
      combine(found);
    }
    if (!options.stopped()) {
      if (job.deferred) lane.add(job);
      else enqueue(job);
    }
  }
  return {
    /** Facts only grow; frontiers additionally replace and evict exact producer alternatives. */
    notify(claims: readonly Claim[], keys: readonly string[]): void {
      if (options.publish && !options.publish(claims, (phase) => notification(phase))) return;
      const affected = new Set<Discovery<T>>();
      for (const claim of claims) {
        if (!notification()) return;
        const shape = factShape(claim);
        for (const rule of shapeSubscribers.get(shape) ?? []) {
          if (!notification()) return;
          rule.gate?.delete(shape);
          affected.add(rule);
        }
      }
      for (const rule of [...affected].sort((a, b) => compare(a.id, b.id))) {
        open(rule);
        wake(rule);
      }
      for (const key of keys) {
        if (!work('frontier')) return;
        for (const proposal of [...(frontierSubscribers.get(key) ?? [])].sort((a, b) => compare(a.id, b.id))) {
          if (!work('frontier')) return;
          proposal.dirty = true;
          enqueue(proposal);
        }
      }
      // A deferred lane with a declared read set wakes on a new accepted fact of those kinds only.
      if (kindSubscribers.size) {
        const woken = new Set<Discovery<T>>();
        for (const claim of claims)
          for (const job of kindSubscribers.get(claim.kind) ?? [])
            if (!woken.has(job) && (!job.reads!.accepts || job.reads!.accepts(claim))) woken.add(job);
        for (const rule of [...woken].sort((a, b) => compare(a.id, b.id))) {
          rule.counters.factWakeups++;
          rule.dirty = true;
          if (!rule.session && !pending.has(rule)) lane.add(rule);
        }
      }
      // A proposer reads only its view, so a frontier change alone never restarts discovery.
      if (claims.length && wildcard.length) {
        if (!notification()) return;
        for (const rule of wildcard) {
          rule.counters.factWakeups++;
          rule.dirty = true;
          if (!rule.session && !pending.has(rule)) lane.add(rule);
        }
      }
    },
    /** A dispatch includes one atomic proposer/tuple resume; its existing hard quotas still apply. */
    run(maxDispatches = Number.POSITIVE_INFINITY): boolean {
      if (maxDispatches !== Number.POSITIVE_INFINITY && (!Number.isSafeInteger(maxDispatches) || maxDispatches < 1))
        throw Error('Invalid agenda slice');
      let dispatched = 0;
      for (;;) {
        while ((head < queue.length || relevant.size) && !options.stopped()) {
          if (dispatched >= maxDispatches) {
            if (head >= 256) {
              queue.splice(0, head);
              head = 0;
            }
            return false;
          }
          dispatched++;
          const both = relevant.size > 0 && head < queue.length;
          const chooseRelevant = relevant.size > 0 && (!both || relevantTurn);
          if (both) relevantTurn = !relevantTurn;
          const job = chooseRelevant ? popRelevant() : queue[head++];
          pending.delete(job);
          if (job.kind === 'discovery') {
            if (!spend(job, 'queue')) return true;
            discover(job);
          } else {
            combine(job, true);
          }
        }
        // Drop consumed queue references, including completed generations and evicted alternatives.
        queue.splice(0, head);
        head = 0;
        if (options.stopped()) return true;
        if (lane.size) {
          // The replaced sweep's order: cyclic by rule id, so a rule sees what earlier rules admitted.
          // A proposer that ran to completion and found nothing waits behind the others: the facts they derive
          // are what it can still use, so the many rules that never apply do not rescan each intermediate state.
          const idle = (job: Discovery<T>) => !!job.reads && !job.session && job.counters.discoveryStarts > 0 && job.proposals.size === 0;
          const active = [...lane].filter((job) => !idle(job));
          const order = (active.length ? active : [...lane]).sort((a, b) => compare(a.id, b.id));
          const next = order.find((job) => compare(job.id, laneCursor) > 0) ?? order[0];
          if (!notification('queue')) return true;
          lane.delete(next);
          laneCursor = next.id;
          enqueue(next);
          continue;
        }
        if (!gated.size) return true;
        // Nothing else can run: a demand whose shapes never all appear (it may be satisfied by
        // other premises) is released, paying for each job, so gating never narrows the search.
        for (const job of [...gated].sort((a, b) => compare(a.id, b.id))) {
          if (!notification('queue')) return true;
          job.gate = undefined;
          gated.delete(job);
          job.dirty = true;
          enqueue(job);
        }
      }
    },
    diagnostics() {
      const pendingRules = new Map<string, { rule: string; ready: number; deferred: number; gated: number }>();
      const count = (job: Job, lane: 'ready' | 'deferred' | 'gated') => {
        const rule = job.kind === 'discovery' ? job.rule.id : job.owner.rule.id;
        const entry = pendingRules.get(rule) ?? { rule, ready: 0, deferred: 0, gated: 0 };
        entry[lane]++;
        pendingRules.set(rule, entry);
      };
      for (const job of pending) count(job, 'ready');
      for (const job of lane) count(job, 'deferred');
      for (const job of gated) count(job, 'gated');
      return {
        pendingRules: [...pendingRules.values()].sort((a, b) => compare(a.rule, b.rule)),
        rules: [...countersByRule].map(([rule, counters]) => ({ rule: rule.id, ...counters })),
        proposalWork,
        combinationWork,
        frontierCaptures: { ...captureStats, retainedFacts: 0 },
        combinationWorkByRule: [...combinationWorkByRule].sort(([a], [b]) => compare(a, b)).map(([rule, work]) => ({ rule, work })),
        notificationProposalCharges,
        unchangedVectors,
      };
    },
  };
}
