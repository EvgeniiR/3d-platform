/** One source-bound tabled agenda and extraction cursor outlive quick publication and bounded search slices. */
import { factKey, stableKey, immutable } from './identity';
import { createExtensibleInferenceWorkspace, type ExtensibleInferenceWorkspace } from './inferenceWorkspace';
import { createLiveInferenceExtraction, LIVE_EXTRACTION_LIMITS } from './liveInferenceExtraction';
import type { InferenceSupportRef } from './inferenceExtraction';
import { searchLimits } from './replay';
import { createIncrementalSearch } from '../planning/incrementalSearch';
import { ORDINARY_CONSTRUCTOR_FRAME } from '../planning/ordinaryConstructorFrame';
import { mathematicalSourceIdentity } from './sourceLifecycle';
import { onRetainedStateReset } from './retainedState';
import { refreshFigureDefinitions } from '../rules/figureDefinitionArena';

import type { OrdinarySessionRequest } from './ordinaryFamilyTypes';
import { factShape } from './factShape';
import { ordinarySourceChecks } from '../rules/ordinarySourceChecks';
import { ordinaryDiscovery } from '../planning/ordinaryDiscovery';
import { observePhase } from '../observation';

/** The session variant that runs the focused order of `createIncrementalSearch`. */
export const FOCUSED_VARIANT = 'focused';
/**
 * A rival that follows a search starts from what that search has checked: every application of a rule the rival keeps, in order, whose
 * premises it holds. A fact reachable only through a forbidden rule is not carried over, and each application is checked again by its rule.
 */
function seedWorkspace(
  workspace: ExtensibleInferenceWorkspace,
  from: ExtensibleInferenceWorkspace,
  kept: ReadonlySet<string>,
  limits: { readonly facts: number; readonly applications: number },
) {
  if (workspace.snapshot.id !== from.snapshot.id && !workspace.extend(from.snapshot).ok) return false;
  const held = new Map<number, number>();
  for (const edge of from.edges) {
    const premises = edge.premises.map((fact) => held.get(fact));
    if (!kept.has(edge.rule) || premises.some((fact) => fact === undefined)) continue;
    try {
      if (!workspace.intern(edge.binding, premises as number[], { facts: limits.facts, applications: limits.applications })) continue;
    } catch {
      return true; // The store is full: the rival starts from what fits.
    }
    for (const output of edge.outputs) {
      const fact = workspace.fact(factKey(from.factAt(output)));
      if (fact !== undefined) held.set(output, fact);
    }
  }
  return true;
}
let nextSession = 0;
export function createOrdinaryFamilySession(options: OrdinarySessionRequest) {
  const task = options.task;
  let source = task.source;
  let limits = searchLimits(options.limits);
  const newWorkspace = () =>
    createExtensibleInferenceWorkspace(
      source,
      task.context,
      options.rules,
      options.authority,
      undefined,
      options.stableChecks ?? ordinarySourceChecks(options.rules),
    );
  let workspace = newWorkspace();
  // A refused extension invalidates its workspace: the search then starts fresh.
  if (options.seed && !seedWorkspace(workspace, options.seed, new Set(options.rules.map((rule) => rule.id)), limits))
    workspace = newWorkspace();
  const agenda = createIncrementalSearch({
    workspace,
    roots: task.goals ?? (task.goal ? [task.goal] : []),
    discover: options.discovery ?? ordinaryDiscovery,
    ...(options.structureFirst === undefined ? {} : { structureFirst: options.structureFirst }),
    ...(options.variant === 'structural' || options.variant?.startsWith(FOCUSED_VARIANT) ? { structuralBranches: true as const } : {}),
    ...(options.variant?.startsWith(FOCUSED_VARIANT) ? { focused: true as const } : {}),
    ...(options.repair ? { repair: true as const } : {}),
    registry: options.rules,
    context: task.context,
    authority: options.authority,
    limits: {
      auxiliaries: source.constructors?.limits.auxiliaries ?? ORDINARY_CONSTRUCTOR_FRAME.auxiliaries,
      constructionDepth: source.constructors?.limits.depth ?? ORDINARY_CONSTRUCTOR_FRAME.depth,
      goalCorners: limits.goalCorners,
      depth: limits.depth,
      facts: limits.facts,
      applications: limits.applications,
      work: limits.proposals,
    },
  });
  for (const producer of options.discoveryProducers ?? [])
    agenda.addProducer(producer.id, (view) => producer.acquire({ ...view, source }), producer.progress);
  const acceptedRoots = new Set<number>();
  let inspectedRoots = 0;
  const roots = () => {
    for (const fact of agenda.roots()) acceptedRoots.add(fact);
    if (options.acceptsRoot)
      while (inspectedRoots < workspace.factCount) {
        const fact = inspectedRoots++;
        if (options.acceptsRoot(workspace.factAt(fact))) acceptedRoots.add(fact);
      }
    return [...acceptedRoots];
  };
  const rootRules = task.rootRules && new Set(task.rootRules);
  if (rootRules && !rootRules.size) throw Error('An ordinary root rule restriction cannot be empty');
  const extraction = createLiveInferenceExtraction(workspace, roots, {
    rootInference: rootRules ? (edge) => rootRules.has(workspace.edgeAt(edge.id).binding.kind) : undefined,
    depth: limits.depth,
    alternatives: { footprints: Math.max(1, limits.alternatives), supports: Math.max(2, limits.alternatives) },
    // Retention is a fixed profile of this owner; widening work does not restore discarded alternatives or enlarge memory.
    limits: {
      work: limits.expansions,
      bytes: LIVE_EXTRACTION_LIMITS.bytes * Math.min(8, Math.max(1, Math.ceil(limits.expansions / 4096))),
    },
  });
  const id = `ordinary-source-session:${++nextSession}`;
  let rootCursor = 0;
  let pendingRootGoals: readonly import('./types').ClaimPattern[] = [];
  let pendingRootAt = 0;
  const requestedRoots = new Set((task.goals ?? (task.goal ? [task.goal] : [])).map(factShape));
  const updateRoots = () => {
    if (!options.rootGoals) return;
    while (rootCursor < workspace.factCount || pendingRootAt < pendingRootGoals.length) {
      if (pendingRootAt >= pendingRootGoals.length) {
        let exhausted = false;
        pendingRootGoals = options.rootGoals(workspace.snapshot, [workspace.factAt(rootCursor)], () => {
          const spent = agenda.spendSourceWork();
          if (!spent) exhausted = true;
          return spent;
        });
        pendingRootAt = 0;
        // A callback that could not inspect its complete input retries the same fact
        // after widening; prior admitted roots are deduplicated independently.
        if (exhausted) return;
        rootCursor++;
      }
      while (pendingRootAt < pendingRootGoals.length) {
        const goal = pendingRootGoals[pendingRootAt],
          shape = factShape(goal);
        if (!requestedRoots.has(shape)) {
          if (!agenda.addRoot(goal)) return;
          requestedRoots.add(shape);
        }
        pendingRootAt++;
      }
    }
  };
  const supports: InferenceSupportRef[] = [];
  let supportView: readonly InferenceSupportRef[] = Object.freeze([]);
  let firstTraceTurns = 0;
  let phase = false,
    cancelled = false,
    turns = 0,
    revision = 0,
    extractionClosed = false,
    retentionReached = limits.goals === 0,
    observedEdges = workspace.edgeCount;
  const diagnostics = () => {
    const search = agenda.diagnostics(),
      extracted = extraction.diagnostics();
    return immutable({
      id,
      turns,
      work: search.work + extracted.stats.work,
      revision,
      cancelled,
      retentionReached,
      agenda: search,
      extraction: extracted,
      inference: workspace.extensionStatistics(),
      storage: workspace.statistics(),
      supports: supports.length,
      rootInspections: inspectedRoots,
      state: search.state,
    });
  };
  /** The counters a slice loop compares and stops on; `diagnostics` copies every goal, row and acquisition. */
  const progress = () => {
    const search = agenda.progress(),
      extracted = extraction.progress();
    return {
      work: search.work + extracted.work,
      agendaWork: search.work,
      checkedTuples: search.checkedTuples,
      extractionWork: extracted.work,
      revision,
      retentionReached,
      toolHolds: search.held,
      extraction: extracted.status,
      state: search.state,
    };
  };
  const agendaStep = () => agenda.step(1);
  const extractionStep = () => extraction.step(1);
  const session = Object.freeze({
    id,
    source,
    workspace,
    agenda,
    get limits() {
      return limits;
    },
    get supports(): readonly InferenceSupportRef[] {
      return supportView;
    },
    get revision() {
      return revision;
    },
    get cancelled() {
      return cancelled;
    },
    diagnostics,
    progress,
    /** Current labels and offered definitions rebind without replacing compatible checked mathematical work. */
    refreshSource(incoming: typeof workspace.snapshot) {
      // The same source has nothing to rebind, and an admission reschedules the agenda: a search continued on it would take another path.
      if (incoming.id === source.id) return true;
      const refreshed = options.refreshSource
        ? options.refreshSource(workspace.snapshot, incoming)
        : refreshFigureDefinitions(workspace.snapshot, incoming);
      if (!refreshed) return false;
      const result = agenda.admitSnapshot(refreshed);
      if (result.ok) source = incoming;
      if (result.ok && extractionClosed && agenda.state() === 'running') {
        extraction.reopen();
        extractionClosed = false;
      }
      return result.ok;
    },
    widenLimits(requested: OrdinarySessionRequest['limits']) {
      if (requested?.alternatives !== undefined && requested.alternatives > limits.alternatives)
        throw Error('A different support-diversity profile requires a new source job');
      const wider = searchLimits(requested);
      const previousDepth = limits.depth;
      const retained = { ...limits };
      for (const key of Object.keys(requested ?? wider) as (keyof typeof limits)[]) retained[key] = Math.max(retained[key], wider[key]);
      limits = Object.freeze(retained);
      retentionReached = supports.length >= limits.goals;
      extraction.widenWork(limits.expansions);
      agenda.widenLimits({
        work: limits.proposals,
        depth: limits.depth,
        facts: limits.facts,
        applications: limits.applications,
        goalCorners: limits.goalCorners,
      });
      if (limits.depth > previousDepth) {
        extraction.widenDepth(limits.depth);
        if (extractionClosed) extraction.reopen();
        extractionClosed = false;
      } else if (extractionClosed && agenda.state() === 'running') {
        extraction.reopen();
        extractionClosed = false;
      }
    },
    /** Cancellation prevents future work; retained mathematical records remain usable only under fresh replay. */
    cancel() {
      cancelled = true;
    },
    advance(supply = 64) {
      if (!Number.isSafeInteger(supply) || supply < 1) throw Error('Invalid ordinary-family supply');
      if (cancelled || retentionReached) return progress();
      if (workspace.edgeCount !== observedEdges) {
        if (extractionClosed) {
          extraction.reopen();
          extractionClosed = false;
        }
        observePhase('proof-extraction', extraction.notifyGrowth);
        observedEdges = workspace.edgeCount;
        updateRoots();
        revision++;
      }
      for (let at = 0; at < supply; at++) {
        const previous = workspace.edgeCount;
        const grounding = agenda.state();
        phase = !phase;
        const finishingFirst =
          !supports.length &&
          roots().some(
            (fact) => !rootRules || workspace.producers(fact).some((producer) => rootRules.has(workspace.edgeAt(producer.inference).rule)),
          );
        // A first trace has priority, but later checked edges can repair an ineligible or over-deep support.
        if (phase && grounding === 'running' && (!finishingFirst || ++firstTraceTurns % 8 === 0))
          observePhase('agenda-scheduling', agendaStep);
        else {
          const support = observePhase('proof-extraction', extractionStep);
          if (support) {
            supports.push(support);
            supportView = Object.freeze([...supports]);
            revision++;
          }
        }
        updateRoots();
        if (workspace.edgeCount !== previous) {
          observePhase('proof-extraction', extraction.notifyGrowth);
          observedEdges = workspace.edgeCount;
          revision++;
        }
        turns++;
        const current = agenda.state();
        if (current !== 'running' && !extractionClosed) {
          extractionClosed = true;
          extraction.close();
        }
        const extractionState = extraction.progress().status;
        if ((current !== 'running' && extractionState === 'exhausted') || extractionState === 'resource') break;
        if (supports.length >= limits.goals) {
          retentionReached = true;
          break;
        }
      }
      return progress();
    },
  });
  return session;
}
export type OrdinaryFamilySession = ReturnType<typeof createOrdinaryFamilySession>;

// This inventory retains actual issued owners. Full source data locates a job; source authority and
// original callback identities are rechecked before reuse, so a copied diagnostic cannot issue one.
const sessions = new Map<
  string,
  {
    readonly session: OrdinaryFamilySession;
    readonly rules: OrdinarySessionRequest['rules'];
    readonly discovery: OrdinarySessionRequest['discovery'];
    readonly rootGoals: OrdinarySessionRequest['rootGoals'];
    readonly stableChecks: readonly import('./types').RuleSpec['check'][];
    readonly discoveryProducers: OrdinarySessionRequest['discoveryProducers'];
    readonly bytes: number;
    readonly group: string;
    readonly primary: boolean;
  }
>();
const sourceGroups = new Map<string, Set<string>>();
const MAX_OWNERS = 4,
  MAX_SOURCE_BYTES = 1_000_000;
let retainedBytes = 0;
onRetainedStateReset(() => {
  for (const { session } of sessions.values()) session.cancel();
  sessions.clear();
  sourceGroups.clear();
  retainedBytes = 0;
});
const sameChecks = (first: readonly import('./types').RuleSpec['check'][], second: readonly import('./types').RuleSpec['check'][]) =>
  first.length === second.length && first.every((check, index) => check === second[index]);
export function ordinaryFamilySession(options: OrdinarySessionRequest): OrdinaryFamilySession {
  const task = options.task;
  if (!options.authority.validate(task.source)) throw Error('Unauthenticated ordinary source');
  const retention = searchLimits(options.limits);
  const group = stableKey([
    task.owner,
    options.sourceIdentity?.(task.source) ?? mathematicalSourceIdentity(task.source),
    task.goal,
    task.goals,
    task.rootRules,
    task.question,
    task.context,
    retention.alternatives,
    Math.min(8, Math.max(1, Math.ceil(retention.expansions / 4096))),
  ]);
  const key = stableKey([group, options.structureFirst ?? null, options.variant ?? null, options.allowance ?? null]);
  const touch = () => {
    const members = sourceGroups.get(group) ?? new Set<string>();
    members.delete(key);
    members.add(key);
    sourceGroups.delete(group);
    sourceGroups.set(group, members);
  };
  const remove = (id: string) => {
    const entry = sessions.get(id);
    if (!entry) return;
    entry.session.cancel();
    retainedBytes -= entry.bytes;
    sessions.delete(id);
    const members = sourceGroups.get(entry.group);
    members?.delete(id);
    if (!members?.size) sourceGroups.delete(entry.group);
  };
  const known = sessions.get(key);
  if (
    known &&
    !known.session.cancelled &&
    known.session.workspace.matches(known.session.workspace.snapshot, task.context, options.rules, options.authority) &&
    known.discovery === options.discovery &&
    known.rootGoals === options.rootGoals &&
    sameChecks(known.stableChecks, options.stableChecks ?? ordinarySourceChecks(options.rules)) &&
    (known.discoveryProducers?.length ?? 0) === (options.discoveryProducers?.length ?? 0) &&
    (known.discoveryProducers ?? []).every(
      (producer, index) =>
        producer.id === options.discoveryProducers![index].id && producer.acquire === options.discoveryProducers![index].acquire,
    ) &&
    options.rules.length === known.rules.length &&
    options.rules.every((rule, at) => {
      const original = known.rules[at];
      return (
        rule.id === original.id &&
        rule.check === original.check &&
        rule.propose === original.propose &&
        rule.boundDiscovery === original.boundDiscovery &&
        rule.backward === original.backward &&
        rule.revision === original.revision &&
        rule.cost === original.cost &&
        rule.family === original.family &&
        rule.chapter === original.chapter &&
        rule.print === original.print &&
        rule.theorem === original.theorem
      );
    }) &&
    known.session.refreshSource(task.source)
  ) {
    sessions.delete(key);
    sessions.set(key, known);
    touch();
    known.session.widenLimits(options.limits);
    return known.session;
  }
  if (known) remove(key);
  const session = createOrdinaryFamilySession(options),
    bytes = 2 * key.length;
  if (bytes <= MAX_SOURCE_BYTES) {
    sessions.set(key, {
      session,
      rules: Object.freeze(options.rules.map((rule) => Object.freeze({ ...rule }))),
      discovery: options.discovery,
      rootGoals: options.rootGoals,
      stableChecks: Object.freeze([...(options.stableChecks ?? ordinarySourceChecks(options.rules))]),
      discoveryProducers:
        options.discoveryProducers && Object.freeze(options.discoveryProducers.map((producer) => Object.freeze({ ...producer }))),
      bytes,
      group,
      primary: options.variant === undefined,
    });
    touch();
    retainedBytes += bytes;
    while (sessions.size > MAX_OWNERS || retainedBytes > MAX_SOURCE_BYTES) {
      const oldest = sourceGroups.entries().next().value!;
      if (sourceGroups.size > 1) {
        for (const id of [...oldest[1]]) remove(id);
      } else {
        // One source may rotate restricted rivals, but its first-proof owner keeps the frontier.
        const rival = [...oldest[1]].find((id) => !sessions.get(id)!.primary && id !== key);
        if (rival) remove(rival);
        else {
          remove(key);
          break;
        }
      }
    }
  }
  return session;
}
