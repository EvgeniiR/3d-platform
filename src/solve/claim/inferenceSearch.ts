/** Compact discovery with concrete certificate extraction deferred to complete goals. */
import { observePhase, observeProofEvent } from '../observation';
import { lowerCheckedContinuation, prepareCheckedFragmentWorkspace } from './checkedFragmentWorkspace';
import { createProofAgenda } from './agenda';
import { createFactIndex } from './factIndex';
import type { CheckedInferenceViewRecorder } from './inferenceViewObservation';
import { compare, factKey, immutable, stableKey } from './identity';
import { extractInference, extractionStats, type InferenceSupportRef, type InferenceGraph } from './inferenceExtraction';
import { ruleAllowed } from './policy';
import { compareProofRank, objectiveRejection, rankCompleteProof } from './ranking';
import { buildSchoolRenderPlan } from './render';
import { createReplaySession, replay, searchLimits } from './replay';
import { proofSemanticSignature } from './proofQuality';
import { createRuleCheckMemo } from './ruleCheckMemo';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';
import type {
  Application,
  Candidate,
  ReplayedProof,
  CompletedGoal,
  EvidenceRef,
  RuleId,
  RuleProposal,
  SearchLimits,
  SearchRequest,
  SearchResult,
} from './types';

/** Shared immutable graph views for exceptional recoveries; units count edge, fact and producer slots. */
export function createRecoveryCapturePool(source: InferenceGraph & { readonly facts: readonly unknown[] }, limit: number) {
  if (!Number.isSafeInteger(limit) || limit < 0) throw Error('Invalid recovery capture capacity');
  const captures = new Map<string, { readonly graph: InferenceGraph; readonly cells: number; references: number }>();
  let cells = 0,
    peak = 0;
  return {
    acquire(): { readonly graph: InferenceGraph; release(): void } | undefined {
      // Inference workspaces append immutable edges and facts; these counts identify one captured revision.
      const revision = `${source.edges.length}:${source.facts.length}`;
      let capture = captures.get(revision);
      if (!capture) {
        let required = source.edges.length + source.facts.length;
        for (let fact = 0; fact < source.facts.length; fact++) required += source.producers(fact).length;
        // Admission precedes all copied edge/producer buffers. A failed lease leaves existing cursors untouched.
        if (required > limit - cells) return undefined;
        const edges = Object.freeze([...source.edges]);
        const producers = new Map<number, ReturnType<InferenceGraph['producers']>>();
        for (let fact = 0; fact < source.facts.length; fact++) producers.set(fact, Object.freeze([...source.producers(fact)]));
        capture = {
          cells: required,
          references: 0,
          graph: Object.freeze({ namespace: source.namespace, edges, producers: (fact: number) => producers.get(fact) ?? [] }),
        };
        captures.set(revision, capture);
        cells += required;
        peak = Math.max(peak, cells);
      }
      capture.references++;
      let released = false;
      return {
        graph: capture.graph,
        release() {
          if (released) return;
          released = true;
          if (--capture.references === 0) {
            captures.delete(revision);
            cells -= capture.cells;
          }
        },
      };
    },
    get cells() {
      return cells;
    },
    get peak() {
      return peak;
    },
    limit,
  };
}

/** One recovery group shares this charged serialized-state envelope. */
export function createRecoveryQueueBudget(limit: number) {
  if (!Number.isSafeInteger(limit) || limit < 0) throw Error('Invalid recovery queue capacity');
  let cells = 0,
    peak = 0;
  return {
    canReserve(required: number) {
      return required <= limit - cells;
    },
    reserve(required: number) {
      if (!Number.isSafeInteger(required) || required < 0) throw Error('Invalid recovery queue reservation');
      if (required > limit - cells) return false;
      cells += required;
      peak = Math.max(peak, cells);
      return true;
    },
    release(released: number) {
      if (!Number.isSafeInteger(released) || released < 0 || released > cells) throw Error('Invalid recovery queue release');
      cells -= released;
    },
    get cells() {
      return cells;
    },
    get peak() {
      return peak;
    },
    limit,
  };
}

export function* runInferenceSearch(
  request: SearchRequest<SchoolContinuationPolicy | undefined>,
  observation?: CheckedInferenceViewRecorder,
): Generator<void, SearchResult<SchoolRenderPlan>> {
  let workspace = request.workspace!;
  let continuationOutputs: readonly EvidenceRef[] = [];
  if (request.continuation?.length || request.preparedContinuation) {
    const imported = request.preparedContinuation
      ? lowerCheckedContinuation(workspace, request.preparedContinuation, request.authority, searchLimits(request.limits))
      : prepareCheckedFragmentWorkspace(workspace, request.continuation!, request.authority, searchLimits(request.limits));
    if (!imported.ok) throw Error(`Invalid fragment continuation: ${imported.error}`);
    if (imported.snapshot.id !== request.snapshot.id) throw Error('Fragment construction union requires family enrollment');
    workspace = imported.workspace;
    continuationOutputs = imported.data.required ?? [];
    request = { ...request, workspace, rules: request.continuationRules?.(imported.snapshot, imported.demands) ?? request.rules };
  }
  const { snapshot, context, registry } = workspace;
  if (!workspace.matches(request.snapshot, request.context, registry, request.authority)) throw Error('Incompatible inference workspace');
  const rules = [...request.rules].sort((a, b) => compare(a.id, b.id));
  for (const rule of rules) {
    const original = registry.find((item) => item.id === rule.id);
    if (
      !original ||
      rule.check !== original.check ||
      stableKey([rule.cost, rule.revision, rule.print, rule.family, rule.chapter]) !==
        stableKey([original.cost, original.revision, original.print, original.family, original.chapter])
    )
      throw Error('Incompatible inference registry');
  }
  const limits = searchLimits(request.limits, snapshot);
  if ((snapshot.section || context.method === 'volume') && !request.goalPolicy) throw Error('Proof requires a goal policy');
  const inheritedTemplates = workspace.edges.length;
  const memo = request.ruleCheckMemo ?? createRuleCheckMemo(registry, context),
    memoStart = memo.statistics();
  // Discovery retains its normalized witness language; final mathematical validity is ordinary acyclic replay.
  const verifyWitness = createReplaySession(
    snapshot,
    registry,
    limits,
    request.authority,
    context,
    false,
    false,
    'full-cooutput-ancestor-v1',
  );
  const verifyGoal = createReplaySession(snapshot, registry, limits, request.authority, context, true);
  const store: Record<string, Application> = Object.create(null);
  let concreteApplications = 0;
  const counters = { proposals: 0, combinations: 0, expansions: 0, goals: 0, applications: 0, facts: 0, discarded: 0 };
  const caps = new Set<keyof SearchLimits>(),
    pruned = new Set<'incompatible-producers'>();
  let residentPaused = false;
  let discoveryStopped = !workspace.authorized,
    attemptedHits = 0,
    witnessValidations = 0,
    materializations = 0,
    extractionCharges = 0;
  const attempted = new Set<string>(),
    available = new Set<number>(),
    pending = new Set<number>();
  const pendingRevisions = new Map<number, string>();
  const failedWitnesses = new Map<number, string>();
  interface Recovery {
    readonly revision: string;
    latestRevision: string;
    readonly iterator: Generator<InferenceSupportRef | undefined>;
    readonly release: () => void;
    readonly queueState: { waitingCells: number };
  }
  const recoveryCaptures = createRecoveryCapturePool(workspace, 4 * (limits.applications + limits.facts));
  const recoveries = new Map<number, Recovery>();
  const deferredRecoveries = new Map<number, string>();
  const recoveryQueues = createRecoveryQueueBudget(Math.max(16, Math.min(131072, 32 * (limits.applications + limits.facts))));
  const maxRecoveryCursors = 4;
  let recoveryActivePeak = 0,
    recoveryDeferredPeak = 0;
  const deferRecovery = (id: number, revision: string) => {
    deferredRecoveries.set(id, revision);
    recoveryDeferredPeak = Math.max(recoveryDeferredPeak, deferredRecoveries.size);
  };
  let recoveryCursor = -1;

  // Extraction order is a base-objective estimate. A declared complete objective must see every
  // complete candidate the original goal budget admits before any retention limit applies.
  const extractionGoalLimit =
    request.prolongedWork || request.completeObjective ? limits.goals : Math.min(limits.goals, limits.alternatives * 4);
  const firstAdmissions = new Map<
    RuleId,
    { rule: RuleId; sequence: number; outputs: string[]; omittedOutputs: number; truncatedOutputs: number }
  >();
  const chargedGoals: { root: EvidenceRef; accepted: boolean }[] = [];
  const renderRejected: { root: EvidenceRef; rule: string; error: string }[] = [];
  let renderRejectedCount = 0,
    omittedGoals = 0;
  const extraction = extractionStats();
  const capacity = (key: keyof SearchLimits) => {
    caps.add(key);
    discoveryStopped = true;
    if (request.prolongedWork) {
      residentPaused = true;
      request.onResidentCapacity?.();
    }
  };
  // Keep part of the existing combination envelope for certificate extraction after discovery stops.
  const discoveryCombinationLimit = Math.floor((limits.combinations * 3) / 4);
  const spend = (key: 'proposals' | 'combinations' | 'expansions' | 'goals', discovery = true): boolean => {
    const limit = key === 'combinations' && discovery ? discoveryCombinationLimit : limits[key];
    if (!request.prolongedWork && counters[key] >= limit) {
      caps.add(key);
      if (discovery) discoveryStopped = true;
      return false;
    }
    counters[key]++;
    if (key === 'combinations' && !discovery) extractionCharges++;
    return true;
  };
  const capFromReplay = (error: string) => {
    if (error.includes('depth budget')) caps.add('depth');
    if (error.includes('Goal corner budget')) caps.add('goalCorners');
    if (error.includes('Auxiliary point budget')) caps.add('auxiliaries');
    if (error.includes('operation budget')) caps.add('replayOperations');
    if (error === 'Conflicting construction ownership' || error === 'Conclusion depends on itself') pruned.add('incompatible-producers');
  };
  const materialize = (support: InferenceSupportRef) => {
    materializations++;
    try {
      return observePhase('candidate-store', () => {
        const concrete = workspace.materialize(support, memo);
        const canonical: Record<string, Application> = Object.create(null);
        for (const app of Object.values(concrete.store)) {
          if (store[app.id] && stableKey(store[app.id]) !== stableKey(app)) throw Error('Application identity collision');
          canonical[app.id] = store[app.id] ?? app;
        }
        return { ...concrete, store: immutable(canonical) };
      });
    } catch (error) {
      if (!(error instanceof Error) || error.message !== 'Incompatible concrete inference') throw error;
      counters.discarded++;
      pruned.add('incompatible-producers');
      return undefined;
    }
  };
  const keep = (archive: Readonly<Record<string, Application>>): boolean => {
    // Prolonged discovery retains inference supports, not every materialized certificate.
    // Extracted incumbents own their small concrete archives independently below.
    if (request.prolongedWork) return true;
    const fresh = Object.values(archive).filter((app) => !store[app.id]);
    if (concreteApplications + fresh.length > limits.applications) {
      caps.add('applications');
      return false;
    }
    for (const app of fresh) store[app.id] = app;
    concreteApplications += fresh.length;
    return true;
  };
  const index = createFactIndex();
  const agenda = createProofAgenda<InferenceSupportRef>({
    ...(request.prolongedWork ? { proposalCapacity: { limit: limits.proposals, reached: () => capacity('proposals') } } : {}),
    rules: rules.filter((rule) => ruleAllowed(rule, context)),
    publish: (claims, charge) =>
      index.append(
        claims.map((claim) => ({ key: factKey(claim), claim })),
        charge,
      ),
    view: (charge, shapes) => {
      const entries = index.capture(shapes, charge);
      return (
        entries && {
          snapshot,
          facts: entries,
          byKey: index.keyed(entries),
          byShape: index.shaped(entries),
          factRevision: shapes === undefined ? index.revision : undefined,
          spend: charge,
        }
      );
    },
    frontier: (key) => {
      const id = workspace.fact(key),
        ref = id === undefined || !available.has(id) ? undefined : workspace.witness(id);
      return { revision: ref ? 1 : 0, alternatives: ref ? [ref] : [] };
    },
    identity: (ref) => stableKey([ref.node.inference, ref.output]),
    spend,
    stopped: () => discoveryStopped,
    valid: (proposal, rule, binding) => {
      if (
        proposal.binding.kind === rule.id &&
        proposal.premises.length <= limits.facts &&
        (!binding || stableKey(binding) === stableKey(proposal.binding))
      )
        return true;
      counters.discarded++;
      return false;
    },
    admit,
  });
  // A reused immutable fact still pays for admission to this plan's discovery index.
  const seeded = [];
  if (workspace.facts.length > limits.facts) capacity('facts');
  if (workspace.edges.length > limits.applications) capacity('applications');
  for (let id = 0; !discoveryStopped && id < workspace.facts.length; id++) {
    if (workspace.witness(id)) {
      available.add(id);
      seeded.push(workspace.facts[id]);
    }
  }
  counters.facts = available.size;
  if (seeded.length) agenda.notify(seeded, seeded.map(factKey));
  if (request.prolongedWork) {
    let agendaDone = false;
    while (!discoveryStopped && (!agendaDone || recoveries.size || deferredRecoveries.size)) {
      if (!agendaDone) agendaDone = observePhase('agenda-scheduling', () => agenda.run(1));
      fillRecoverySlots();
      if (!discoveryStopped && runnableRecoveries().length) {
        if (resumeRecovery()) agendaDone = false;
      } else if (agendaDone && (recoveries.size || deferredRecoveries.size)) {
        // No runnable peer can release a capture or serialized state; the shared resident envelope is full.
        capacity('applications');
      }
      yield;
    }
  } else while (!observePhase('agenda-scheduling', () => agenda.run(1))) yield;
  // A resident cap freezes the owning session. Keep this exact coroutine instead of returning a capped terminal job.
  if (request.prolongedWork && residentPaused) {
    request.onResidentCapacity?.();
    for (;;) yield;
  }
  observation?.discovered(workspace, request, limits, {
    stopped: discoveryStopped,
    caps,
    counters,
    available,
    pending,
    failures: failedWitnesses,
    inheritedTemplates,
    agenda: () => agenda.diagnostics(),
  });
  yield;
  const roots = [...available].filter((id) => request.goal(workspace.facts[id]));
  const iterator = extractInference(workspace, roots, {
    ...(request.prolongedWork ? { cooperative: true } : {}),
    queueLimit:
      request.prolongedWork || request.completeObjective ? limits.applications : Math.min(limits.applications, limits.alternatives * 32),
    depth: limits.depth,
    spend: () => spend('combinations', false),
    stats: extraction,
    ...(request.prolongedWork ? { onCapacity: () => request.onResidentCapacity?.() } : {}),
  });
  const completed = new Map<string, CompletedGoal<SchoolRenderPlan>>();
  const pool = new Map<string, { candidate: Candidate; proof: ReplayedProof; signature: string }>();
  let best: CompletedGoal<SchoolRenderPlan> | undefined;
  const seen = new Set<string>();
  type LiveGoal = CompletedGoal<SchoolRenderPlan> & {
    readonly signature: string;
    readonly complete: ReturnType<typeof rankCompleteProof>;
    readonly publication: 'complete' | 'incomplete';
  };
  let live = new Map<string, LiveGoal>();
  let liveArchive: Readonly<Record<string, Application>> = immutable({});
  const liveArchiveByteLimit = 8 * 1024 * 1024;
  let observedUnmeasured = false;
  const observedUnknown = new Set<string>();
  const baseCost = (goal: LiveGoal) => goal.proof.quality?.cost ?? goal.proof.cost;
  const completeCost = (goal: LiveGoal) => (goal.complete && 'cost' in goal.complete ? goal.complete.cost : baseCost(goal));
  const liveOrder = (a: LiveGoal, b: LiveGoal) => {
    const fallback = request.completeObjective?.incomplete === 'control-pool' && observedUnmeasured;
    return (
      (a.publication === b.publication ? 0 : a.publication === 'complete' ? -1 : 1) ||
      compareProofRank(
        { cost: fallback ? baseCost(a) : completeCost(a), blocks: 0, signature: a.signature },
        { cost: fallback ? baseCost(b) : completeCost(b), blocks: 0, signature: b.signature },
      )
    );
  };
  const liveResult = (pendingGoal?: LiveGoal): SearchResult<SchoolRenderPlan> | undefined => {
    const visible = new Map(live);
    if (pendingGoal) visible.set(pendingGoal.signature, pendingGoal);
    const ranked = [...visible.values()].sort(liveOrder),
      winner = ranked[0];
    if (!winner) return undefined;
    return {
      status: 'proved',
      candidate: winner.candidate,
      proof: winner.proof,
      renderPlan: winner.renderPlan,
      // A discovery checkpoint owns each goal's archive independently; it does not install an enlarged resident union.
      store: pendingGoal ? winner.store! : liveArchive,
      stats: immutable({ ...counters, caps: [...caps].sort(compare), pruned: [...pruned] }),
      search: 'bounded',
      agenda: diagnosticSnapshot(),
      objectiveObservation: { unmeasured: observedUnmeasured, unknown: [...observedUnknown].sort(compare) },
      completedGoals: ranked.map(({ candidate, proof, renderPlan, store }) => ({ candidate, proof, renderPlan, store })),
      goalCollection: { retained: ranked.length, omitted: omittedGoals },
    };
  };
  function* goalSupports(): Generator<InferenceSupportRef | undefined> {
    for (const fact of roots) {
      if (!spend('combinations', false)) return;
      yield workspace.witness(fact);
    }
    for (;;) {
      const next = observePhase('proof-extraction', () => iterator.next());
      if (next.done) return;
      yield next.value;
    }
  }
  for (const support of goalSupports()) {
    if (!support) {
      yield;
      continue;
    }
    const concrete = materialize(support);
    if (!concrete) {
      yield;
      continue;
    }
    const identity = stableKey(concrete.candidate);
    if (seen.has(identity)) {
      attemptedHits++;
      yield;
      continue;
    }
    if (!request.prolongedWork && counters.goals >= extractionGoalLimit && extractionGoalLimit < limits.goals) {
      caps.add('alternatives');
      omittedGoals++;
      break;
    }
    if (!spend('goals', false)) {
      if (request.prolongedWork) {
        request.onResidentCapacity?.();
        for (;;) yield;
      }
      omittedGoals++;
      break;
    }
    seen.add(identity);
    // Deduplication is only a cache: saturation may repeat checking, never discard a candidate.
    if (request.prolongedWork && seen.size > Math.max(32, limits.applications)) seen.delete(seen.values().next().value!);
    const checked = observePhase('candidate-verification', () => verifyGoal(concrete.candidate, concrete.store));
    if (!checked.ok) {
      capFromReplay(checked.error);
      counters.discarded++;
      yield;
      continue;
    }
    const consumed = new Set([checked.proof.root, ...checked.proof.applications.flatMap((app) => app.premises)].map(stableKey));
    const retainedPorts = continuationOutputs.every((ref) => consumed.has(stableKey(ref)));
    const accepted = retainedPorts && (!request.goalPolicy || request.goalPolicy.accept(snapshot, checked.proof));
    if (!request.prolongedWork || chargedGoals.length < 256) chargedGoals.push({ root: concrete.candidate.root, accepted });
    if (!accepted) {
      counters.discarded++;
      yield;
      continue;
    }
    if (!keep(concrete.store)) {
      counters.discarded++;
      yield;
      continue;
    }
    observeProofEvent('first-checked-goal');
    const signature = proofSemanticSignature(checked.proof);
    if (request.prolongedWork) {
      // Rate every checked candidate before releasing any payload: the objective's observation
      // ledger can put the entire competition on its control objective, even for a rejected publication.
      const complete = rankCompleteProof(request, snapshot, checked.proof, registry);
      const measurement = request.completeObjective?.measurement?.();
      const previousUnmeasured: boolean = observedUnmeasured,
        previousUnknown = observedUnknown.size;
      observedUnmeasured ||=
        (measurement?.unmeasured ?? 0) > 0 || Boolean(complete && 'measured' in complete && complete.measured === false);
      for (const unknown of measurement?.unknown ?? []) observedUnknown.add(unknown);
      if (observedUnmeasured !== previousUnmeasured || observedUnknown.size !== previousUnknown) {
        const checkpoint = liveResult();
        if (checkpoint) request.onCheckpoint?.(checkpoint);
      }
      if (objectiveRejection(complete)) {
        counters.discarded++;
        yield;
        continue;
      }
      let renderPlan: SchoolRenderPlan;
      try {
        renderPlan = buildSchoolRenderPlan(snapshot, checked.proof, registry, {
          policy: request.renderPolicy,
          schoolPresentation: request.schoolPresentation,
        });
      } catch (error) {
        renderRejectedCount++;
        if (renderRejected.length < 16)
          renderRejected.push({
            root: concrete.candidate.root,
            rule: concrete.store[concrete.candidate.root.app].rule,
            error: String(error),
          });
        counters.discarded++;
        yield;
        continue;
      }
      const goal = { candidate: concrete.candidate, proof: checked.proof, renderPlan, store: concrete.store };
      const publication = request.publicationClass?.(goal) ?? 'complete';
      if (publication === 'rejected') {
        counters.discarded++;
        yield;
        continue;
      }
      const pendingGoal: LiveGoal = { ...goal, signature, complete, publication };
      // Exploration may expose a new local method from a costlier complete proof. Offer this
      // checked pending proof before payload retention releases it, with one slice to consume it.
      const discovery = liveResult(pendingGoal);
      if (discovery) request.onCheckpoint?.(discovery);
      yield;
      const proposed = new Map(live);
      proposed.set(signature, pendingGoal);
      const retained = new Map<string, LiveGoal>();
      // Whole-proof minima under both real objectives are retained. This is payload retention
      // after complete checking, never a partial-proof bound or branch pruning.
      for (const tier of ['complete', 'incomplete'] as const) {
        const members = [...proposed.values()].filter((entry) => entry.publication === tier);
        for (const cost of [baseCost, completeCost]) {
          const minimum = Math.min(...members.map(cost));
          for (const entry of members) if (cost(entry) === minimum) retained.set(entry.signature, entry);
        }
      }
      const archive = new Map<string, Application>();
      let encodedBytes = 0;
      for (const goal of retained.values())
        for (const app of Object.values(goal.store!))
          if (!archive.has(app.id)) {
            archive.set(app.id, app);
            encodedBytes += 2 * stableKey(app).length;
          }
      if (archive.size > limits.applications || encodedBytes > liveArchiveByteLimit) {
        // The old admitted union stays installed; one checked pending proof and this exact
        // retention transaction remain on the suspended cursor, rather than losing an equal path.
        const checkpoint = liveResult();
        if (checkpoint) request.onCheckpoint?.(checkpoint);
        request.onResidentCapacity?.();
        for (;;) yield;
      }
      omittedGoals += [...proposed.keys()].filter((key) => !retained.has(key)).length;
      live = retained;
      liveArchive = immutable(Object.fromEntries(archive));
      const checkpoint = liveResult();
      if (checkpoint) request.onCheckpoint?.(checkpoint);
      if (live.size > limits.alternatives) {
        // Keep the pending proof and exact extraction cursor resident at this boundary.
        request.onResidentCapacity?.();
        for (;;) yield;
      }
      yield;
      continue;
    }
    if (!pool.has(signature)) pool.set(signature, { candidate: concrete.candidate, proof: checked.proof, signature });
    yield;
  }
  if (request.prolongedWork) {
    observation?.prepare(workspace);
    request.retainWorkspace?.(workspace);
    if (extraction.depthRejected) caps.add('depth');
    const final = liveResult();
    if (final?.status === 'proved') {
      const checked = replay(snapshot, final.candidate, final.store, registry, limits, request.authority, {
        context,
        goalPolicy: request.goalPolicy,
      });
      if (!checked.ok) throw Error(`Final inference replay failed: ${checked.error}`);
      return { ...final, proof: checked.proof, search: caps.size || !extraction.exhausted ? 'bounded' : 'exhausted' };
    }
    return {
      status: 'not-found',
      reason: caps.size ? 'budget' : renderRejectedCount ? 'presentation' : pruned.size ? 'pruned' : 'closure-exhausted',
      store: immutable({}),
      stats: immutable({ ...counters, caps: [...caps].sort(compare), pruned: [...pruned] }),
      agenda: diagnosticSnapshot(),
      objectiveObservation: { unmeasured: observedUnmeasured, unknown: [...observedUnknown].sort(compare) },
    };
  }
  // The declared complete objective ranks every verified goal before any retention limit applies;
  // an ineligible candidate is rejected here, exactly as the legacy engine rejects it.
  const scored = [...pool.values()].map((goal) => ({ ...goal, complete: rankCompleteProof(request, snapshot, goal.proof, registry) }));
  for (const goal of scored)
    if (objectiveRejection(goal.complete)) {
      renderRejectedCount++;
      if (renderRejected.length < 16)
        renderRejected.push({
          root: goal.candidate.root,
          rule: store[goal.candidate.root.app].rule,
          error: objectiveRejection(goal.complete)!,
        });
      counters.discarded++;
    }
  const ranked = scored
    .filter((goal) => !objectiveRejection(goal.complete))
    .sort((a, b) =>
      compareProofRank(
        {
          cost: (a.complete && 'cost' in a.complete ? a.complete.cost : undefined) ?? a.proof.quality!.cost,
          blocks: 0,
          signature: (a.complete && 'signature' in a.complete ? a.complete.signature : undefined) ?? a.signature,
        },
        {
          cost: (b.complete && 'cost' in b.complete ? b.complete.cost : undefined) ?? b.proof.quality!.cost,
          blocks: 0,
          signature: (b.complete && 'signature' in b.complete ? b.complete.signature : undefined) ?? b.signature,
        },
      ),
    );
  // Full mathematical ranking precedes presentation. Keep a bounded set of printable rivals;
  // a failed presenter never consumes a retained slot or suppresses the next candidate.
  for (const [index, goal] of ranked.entries()) {
    if (completed.size >= limits.alternatives) {
      omittedGoals += ranked.length - index;
      caps.add('alternatives');
      break;
    }
    let renderPlan: SchoolRenderPlan;
    try {
      renderPlan = buildSchoolRenderPlan(snapshot, goal.proof, registry, {
        policy: request.renderPolicy,
        schoolPresentation: request.schoolPresentation,
      });
    } catch (error) {
      renderRejectedCount++;
      if (renderRejected.length < 16)
        renderRejected.push({ root: goal.candidate.root, rule: store[goal.candidate.root.app].rule, error: String(error) });
      counters.discarded++;
      yield;
      continue;
    }
    const printable = { candidate: goal.candidate, proof: goal.proof, renderPlan };
    completed.set(goal.signature, printable);
    best ??= printable;
    yield;
  }
  if (extraction.dropped) caps.add('alternatives');
  if (extraction.depthRejected) caps.add('depth');
  const stats = immutable({ ...counters, caps: [...caps].sort(compare), pruned: [...pruned] });
  const diagnostics = diagnosticSnapshot();
  observation?.prepare(workspace);
  request.retainWorkspace?.(workspace);
  const archive = immutable(store);
  if (!best)
    return {
      status: 'not-found',
      reason: caps.size ? 'budget' : renderRejectedCount ? 'presentation' : pruned.size ? 'pruned' : 'closure-exhausted',
      store: archive,
      stats,
      agenda: diagnostics,
    };
  const final = replay(snapshot, best.candidate, archive, registry, limits, request.authority, { context, goalPolicy: request.goalPolicy });
  if (!final.ok) throw Error(`Final inference replay failed: ${final.error}`);
  return {
    status: 'proved',
    candidate: best.candidate,
    proof: final.proof,
    renderPlan: best.renderPlan,
    store: archive,
    stats,
    agenda: diagnostics,
    search: caps.size || !extraction.exhausted ? 'bounded' : 'exhausted',
    ...(request.retainGoals
      ? {
          // Proof records are already owned; checked render plans also carry identity-bound Map metadata.
          completedGoals: Object.freeze([...completed.values()].map((goal) => Object.freeze(goal))),
          goalCollection: { retained: completed.size, omitted: omittedGoals },
        }
      : {}),
  };

  function createRecovery(id: number, revision: string): Recovery | undefined {
    const capture = recoveryCaptures.acquire();
    if (!capture) return undefined;
    const captured = capture.graph,
      queueState = { waitingCells: 0 };
    const iterator = extractInference(captured, [captured.edges[id].outputs[0]], {
      cooperative: true,
      rootInference: id,
      queueLimit: recoveryQueues.limit,
      depth: limits.depth,
      stats: extractionStats(),
      spend: () => spend('combinations', false),
      queueBudget: {
        reserve(cells) {
          const accepted = recoveryQueues.reserve(cells);
          queueState.waitingCells = accepted ? 0 : cells;
          return accepted;
        },
        release: recoveryQueues.release,
      },
      // The product of these four cache shares is bounded; saturation only bypasses reuse.
      supportLimits: {
        nodes: Math.max(1, Math.min(4096, Math.floor(limits.applications / maxRecoveryCursors))),
        premiseLinks: Math.max(1, Math.min(32768, Math.floor((limits.applications * limits.depth) / maxRecoveryCursors))),
        keyBytes: (1024 * 1024) / maxRecoveryCursors,
        roots: Math.max(1, Math.min(4096, Math.floor(limits.applications / maxRecoveryCursors))),
      },
    });
    let released = false;
    return {
      revision,
      latestRevision: revision,
      iterator,
      queueState,
      release() {
        if (released) return;
        released = true;
        iterator.return(undefined);
        capture.release();
      },
    };
  }

  function fillRecoverySlots(): void {
    for (const [id, revision] of deferredRecoveries) {
      if (!pending.has(id)) {
        deferredRecoveries.delete(id);
        continue;
      }
      if (recoveries.size >= maxRecoveryCursors) break;
      const recovery = createRecovery(id, revision);
      if (!recovery) break;
      deferredRecoveries.delete(id);
      recoveries.set(id, recovery);
      recoveryActivePeak = Math.max(recoveryActivePeak, recoveries.size);
    }
  }

  function runnableRecoveries(): number[] {
    return [...recoveries]
      .filter(([, recovery]) => !recovery.queueState.waitingCells || recoveryQueues.canReserve(recovery.queueState.waitingCells))
      .map(([id]) => id)
      .sort((a, b) => a - b);
  }

  /** One exceptional concrete-owner recovery gets one dispatch, fairly beside ordinary discovery. */
  function resumeRecovery(): boolean {
    const ids = runnableRecoveries(),
      id = ids.find((value) => value > recoveryCursor) ?? ids[0];
    recoveryCursor = id;
    const recovery = recoveries.get(id)!;
    const next = recovery.iterator.next();
    if (next.done) {
      recoveries.delete(id);
      recovery.release();
      if (recovery.latestRevision !== recovery.revision && pending.has(id)) {
        deferRecovery(id, recovery.latestRevision);
      }
      return false;
    }
    const alternative = next.value;
    if (!alternative || alternative.node.inference !== id) return false;
    const concrete = materialize(alternative);
    if (!concrete) return false;
    witnessValidations++;
    const checked = verifyWitness(concrete.candidate, concrete.store);
    if (!checked.ok) {
      capFromReplay(checked.error);
      counters.discarded++;
      return false;
    }
    const publish: number[] = [];
    for (const [output, fact] of workspace.edges[id].outputs.entries())
      if (!available.has(fact)) {
        workspace.establish(fact, { ...alternative, output });
        available.add(fact);
        publish.push(fact);
        counters.facts++;
      }
    pending.delete(id);
    recoveries.delete(id);
    recovery.release();
    if (publish.length)
      agenda.notify(
        publish.map((fact) => workspace.facts[fact]),
        publish.map((fact) => factKey(workspace.facts[fact])),
      );
    return publish.length > 0;
  }

  function diagnosticSnapshot() {
    const memoEnd = memo.statistics();
    return immutable({
      ...agenda.diagnostics(),
      ruleCheckMemo: {
        ...memoEnd,
        hits: memoEnd.hits - memoStart.hits,
        misses: memoEnd.misses - memoStart.misses,
        evictions: memoEnd.evictions - memoStart.evictions,
      },
      inference: {
        manifest: 'compact-inference-v1' as const,
        inheritedTemplates,
        concreteApplications,
        ...(request.prolongedWork
          ? {
              recoveryCaptureCells: recoveryCaptures.cells,
              recoveryCapturePeak: recoveryCaptures.peak,
              recoveryCaptureLimit: recoveryCaptures.limit,
              recoveryActive: recoveries.size,
              recoveryActivePeak,
              recoveryDeferred: deferredRecoveries.size,
              recoveryDeferredPeak,
              recoveryQueueCells: recoveryQueues.cells,
              recoveryQueuePeak: recoveryQueues.peak,
              recoveryQueueLimit: recoveryQueues.limit,
            }
          : {}),
        extractionGoalLimit: request.prolongedWork ? null : extractionGoalLimit,
        pendingTemplates: [...pending]
          .map((id) => ({ rule: workspace.edges[id].rule, reason: failedWitnesses.get(id) ?? 'unavailable-premise' }))
          .slice(0, 16),
        pendingTemplateCount: pending.size,
        ...workspace.statistics(),
        witnessValidations,
        materializations,
        extractionCharges,
        extraction,
      },
      firstAdmissions: [...firstAdmissions.values()],
      attemptedHits,
      frontierAdditions: available.size,
      frontierEvictions: 0,
      chargedGoals,
      renderRejected,
      renderRejectedCount,
    });
  }

  function admit(proposal: RuleProposal, selected: readonly InferenceSupportRef[]): void {
    const stamp = stableKey([proposal.binding, proposal.premises]);
    if (attempted.has(stamp)) {
      attemptedHits++;
      return;
    }
    attempted.add(stamp);
    const premises = proposal.premises.map((key) => workspace.fact(key)!);
    let found;
    try {
      found = observePhase('rule-check-cache', () => workspace.intern(proposal.binding, premises, memo, limits));
    } catch (error) {
      if (error instanceof Error && error.message === 'Inference facts capacity') {
        capacity('facts');
        return;
      }
      if (error instanceof Error && error.message === 'Inference applications capacity') {
        capacity('applications');
        return;
      }
      throw error;
    }
    if (!found) {
      counters.discarded++;
      return;
    }
    if (found.added) counters.applications++;
    if (!firstAdmissions.has(found.edge.rule))
      firstAdmissions.set(found.edge.rule, {
        rule: found.edge.rule,
        sequence: counters.applications,
        outputs: found.edge.outputs.slice(0, 2).map((id) => factKey(workspace.facts[id]).slice(0, 1024)),
        omittedOutputs: Math.max(0, found.edge.outputs.length - 2),
        truncatedOutputs: found.edge.outputs.slice(0, 2).filter((id) => factKey(workspace.facts[id]).length > 1024).length,
      });
    pending.add(found.edge.id);
    const publish: number[] = [];
    for (const id of pending) {
      const edge = workspace.edges[id];
      if (edge.outputs.every((fact) => available.has(fact))) {
        pending.delete(id);
        recoveries.get(id)?.release();
        recoveries.delete(id);
        deferredRecoveries.delete(id);
        continue;
      }
      const related = new Set<number>(),
        seenFacts = new Set<number>(),
        queue = [...edge.premises];
      while (queue.length) {
        const fact = queue.pop()!;
        if (seenFacts.has(fact)) continue;
        seenFacts.add(fact);
        for (const producer of workspace.producers(fact)) {
          if (related.has(producer.inference)) continue;
          related.add(producer.inference);
          queue.push(...workspace.edges[producer.inference].premises);
        }
      }
      const revision = [...related].sort((a, b) => a - b).join(',');
      if (pendingRevisions.get(id) === revision) continue;
      pendingRevisions.set(id, revision);
      const inputs = id === found.edge.id ? selected : edge.premises.map((fact) => workspace.witness(fact));
      if (inputs.some((ref) => !ref)) continue;
      let support: InferenceSupportRef = immutable({
        node: { namespace: workspace.namespace, edge, inference: id, premises: inputs as readonly InferenceSupportRef[] },
        output: 0,
      });
      let concrete = materialize(support);
      let checked = !concrete
        ? { ok: false as const, error: 'Incompatible concrete inference' }
        : failedWitnesses.has(id)
          ? { ok: false as const, error: 'Previously incompatible first witnesses' }
          : observePhase('candidate-verification', () => {
              witnessValidations++;
              return verifyWitness(concrete!.candidate, concrete!.store);
            });
      if (!checked.ok) {
        if (!failedWitnesses.has(id)) {
          capFromReplay(checked.error);
          counters.discarded++;
          failedWitnesses.set(id, checked.error);
        }
        // A valid template may need a different combination of owners than the first witnesses.
        // Prolonged recovery owns a cursor over one captured graph, dispatched outside this callback.
        if (request.prolongedWork) {
          const existing = recoveries.get(id);
          if (existing) existing.latestRevision = revision;
          else deferRecovery(id, revision);
          continue;
        }
        const recovery = extractionStats();
        let recoveryWork = 0;
        for (const alternative of extractInference(workspace, [edge.outputs[0]], {
          rootInference: id,
          queueLimit: request.completeObjective ? limits.applications : Math.min(limits.applications, limits.alternatives * 32),
          depth: limits.depth,
          stats: recovery,
          spend: () => ++recoveryWork <= 512 && spend('combinations', false),
        })) {
          if (!alternative || alternative.node.inference !== id) continue;
          const replacement = materialize(alternative);
          if (!replacement) continue;
          witnessValidations++;
          const validation = verifyWitness(replacement.candidate, replacement.store);
          if (!validation.ok) {
            capFromReplay(validation.error);
            counters.discarded++;
            continue;
          }
          support = alternative;
          concrete = replacement;
          checked = validation;
          break;
        }
        if (!checked.ok) {
          if (!recovery.exhausted) caps.add('alternatives');
          continue;
        }
      }
      if (!concrete) continue;
      if (!keep(concrete.store)) {
        discoveryStopped = true;
        return;
      }
      for (const [output, fact] of edge.outputs.entries())
        if (!available.has(fact)) {
          workspace.establish(fact, { ...support, output });
          available.add(fact);
          publish.push(fact);
          counters.facts++;
        }
      pending.delete(id);
    }
    if (publish.length)
      agenda.notify(
        publish.map((id) => workspace.facts[id]),
        publish.map((id) => factKey(workspace.facts[id])),
      );
  }
}
