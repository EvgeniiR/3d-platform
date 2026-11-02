/** One source-bound tabled agenda and extraction cursor outlive quick publication and bounded search slices. */
import { stableKey, immutable } from './identity';
import { createExtensibleInferenceWorkspace } from './inferenceWorkspace';
import { createLiveInferenceExtraction, LIVE_EXTRACTION_LIMITS } from './liveInferenceExtraction';
import type { InferenceSupportRef } from './inferenceExtraction';
import { searchLimits } from './replay';
import { createIncrementalSearch } from '../planning/incrementalSearch';
import { ORDINARY_CONSTRUCTOR_FRAME } from '../planning/ordinaryConstructorFrame';
import { mathematicalSourceIdentity } from './sourceLifecycle';
import { refreshFigureDefinitions } from '../rules/figureDefinitionArena';

import type { OrdinarySessionRequest } from './ordinaryFamilyTypes';
import { factShape } from './factShape';
import { ordinarySourceChecks } from '../rules/ordinarySourceChecks';
import { ordinaryDiscovery } from '../planning/ordinaryDiscovery';
import { ALLOWANCE_WORK_CEILING, activeSearchAllowance } from './searchAllowance';

let nextSession = 0;
export function createOrdinaryFamilySession(options: OrdinarySessionRequest) {
  const task = options.task;
  let source = task.source;
  let limits = searchLimits(options.limits);
  const workspace = createExtensibleInferenceWorkspace(
    source,
    task.context,
    options.rules,
    options.authority,
    undefined,
    options.stableChecks ?? ordinarySourceChecks(options.rules),
  );
  const agenda = createIncrementalSearch({
    workspace,
    roots: task.goals ?? (task.goal ? [task.goal] : []),
    discover: options.discovery ?? ordinaryDiscovery,
    ...(options.structureFirst === undefined ? {} : { structureFirst: options.structureFirst }),
    ...(options.variant === 'structural' ? { structuralBranches: true as const } : {}),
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
      // An interactive command is bounded by its clock (see searchAllowance.ts); the reported limits stay unchanged.
      work: activeSearchAllowance() ? Math.max(limits.proposals, ALLOWANCE_WORK_CEILING) : limits.proposals,
    },
  });
  for (const producer of options.discoveryProducers ?? [])
    agenda.addProducer(producer.id, (view) => producer.acquire({ ...view, source }), producer.progress);
  const acceptedRoots = new Set<number>();
  let inspectedRoots = 0;
  const roots = () => {
    for (const fact of agenda.roots()) acceptedRoots.add(fact);
    if (options.acceptsRoot)
      while (inspectedRoots < workspace.facts.length) {
        const fact = inspectedRoots++;
        if (options.acceptsRoot(workspace.facts[fact])) acceptedRoots.add(fact);
      }
    return [...acceptedRoots];
  };
  const rootRules = task.rootRules && new Set(task.rootRules);
  if (rootRules && !rootRules.size) throw Error('An ordinary root rule restriction cannot be empty');
  const extraction = createLiveInferenceExtraction(workspace, roots, {
    rootInference: rootRules ? (edge) => rootRules.has(workspace.edges[edge.id].binding.kind) : undefined,
    depth: limits.depth,
    alternatives: { footprints: Math.max(1, limits.alternatives), supports: Math.max(2, limits.alternatives) },
    // Retention is a fixed profile of this owner; widening work does not restore discarded alternatives or enlarge memory.
    limits: {
      work: activeSearchAllowance() ? Math.max(limits.expansions, ALLOWANCE_WORK_CEILING) : limits.expansions,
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
    while (rootCursor < workspace.facts.length || pendingRootAt < pendingRootGoals.length) {
      if (pendingRootAt >= pendingRootGoals.length) {
        let exhausted = false;
        pendingRootGoals = options.rootGoals(workspace.snapshot, [workspace.facts[rootCursor]], () => {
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
    observedEdges = workspace.edges.length;
  const lifecycle = () => {
    const state = agenda.state();
    return state === 'bounded' ? ('bounded' as const) : state === 'running' ? ('running' as const) : ('closed' as const);
  };
  const diagnostics = () => {
    const search = agenda.diagnostics(), extracted = extraction.diagnostics();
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
      state: lifecycle(),
    });
  };
  /** The counters a slice loop compares and stops on; `diagnostics` copies every goal, row and acquisition. */
  const progress = () => {
    const search = agenda.progress(), extracted = extraction.diagnostics();
    return {
      work: search.work + extracted.stats.work,
      agendaWork: search.work,
      extractionWork: extracted.stats.work,
      revision,
      toolHolds: search.held,
      extraction: extracted.status,
      state: lifecycle(),
    };
  };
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
    diagnostics,
    progress,
    /** Current labels and offered definitions rebind without replacing compatible checked mathematical work. */
    refreshSource(incoming: typeof workspace.snapshot) {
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
      extraction.widenWork(activeSearchAllowance() ? Math.max(limits.expansions, ALLOWANCE_WORK_CEILING) : limits.expansions);
      agenda.widenLimits({
        work: activeSearchAllowance() ? Math.max(limits.proposals, ALLOWANCE_WORK_CEILING) : limits.proposals,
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
      if (workspace.edges.length !== observedEdges) {
        if (extractionClosed) {
          extraction.reopen();
          extractionClosed = false;
        }
        extraction.notifyGrowth();
        observedEdges = workspace.edges.length;
        updateRoots();
        revision++;
      }
      for (let at = 0; at < supply; at++) {
        const previous = workspace.edges.length;
        const grounding = { state: agenda.state() };
        phase = !phase;
        const finishingFirst =
          !supports.length &&
          roots().some(
            (fact) => !rootRules || workspace.producers(fact).some((producer) => rootRules.has(workspace.edges[producer.inference].rule)),
          );
        // A first trace has priority, but later checked edges can repair an ineligible or over-deep support.
        if (phase && grounding.state === 'running' && (!finishingFirst || ++firstTraceTurns % 8 === 0)) agenda.step(1);
        else {
          const next = extraction.advance(1);
          if (next.support) {
            supports.push(next.support);
            supportView = Object.freeze([...supports]);
            revision++;
          }
        }
        updateRoots();
        if (workspace.edges.length !== previous) {
          extraction.notifyGrowth();
          observedEdges = workspace.edges.length;
          revision++;
        }
        turns++;
        const current = { state: agenda.state() };
        if (current.state !== 'running' && !extractionClosed) {
          extractionClosed = true;
          extraction.close();
        }
        const extractionState = extraction.diagnostics().status;
        if ((current.state !== 'running' && extractionState === 'exhausted') || extractionState === 'resource') break;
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
    !known.session.diagnostics().cancelled &&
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
      discoveryProducers: options.discoveryProducers && Object.freeze(options.discoveryProducers.map((producer) => Object.freeze({ ...producer }))),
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
