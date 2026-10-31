/** One source-bound tabled agenda and extraction cursor outlive quick publication and research slices. */
import { factKey, stableKey, immutable } from './identity';
import { createExtensibleInferenceWorkspace } from './inferenceWorkspace';
import { createLiveInferenceExtraction, LIVE_EXTRACTION_LIMITS } from './liveInferenceExtraction';
import type { InferenceSupportRef } from './inferenceExtraction';
import { createCheckedFragmentScope, type CheckedFragmentData } from './checkedFragments';
import { searchLimits } from './replay';
import { createIncrementalSearch } from '../planning/incrementalSearch';
import { ORDINARY_CONSTRUCTOR_FRAME } from '../planning/ordinaryConstructorFrame';
import { mathematicalSourceIdentity } from './sourceLifecycle';
import { refreshFigureDefinitions } from '../rules/figureDefinitionArena';

import type { OrdinaryCertificateProducer, OrdinarySessionRequest } from './ordinaryFamilyTypes';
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
      depth: limits.depth,
      facts: limits.facts,
      applications: limits.applications,
      // An interactive command is bounded by its clock (see searchAllowance.ts); the reported limits stay unchanged.
      work: activeSearchAllowance() ? Math.max(limits.proposals, ALLOWANCE_WORK_CEILING) : limits.proposals,
    },
  });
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
  const certified = new Set<number>();
  const extraction = createLiveInferenceExtraction(workspace, roots, {
    depth: limits.depth,
    certified,
    // The retained-memory guard grows with a widened extraction allowance, so that a larger work limit is not cut by the byte cap first.
    limits: {
      work: limits.expansions,
      bytes: LIVE_EXTRACTION_LIMITS.bytes * Math.min(8, Math.max(1, Math.ceil(limits.expansions / 4096))),
    },
  });
  const id = `ordinary-source-session:${++nextSession}`;
  const producers = (options.producers ?? []).map((producer) => ({
    producer,
    iterator: undefined as ReturnType<OrdinaryCertificateProducer['acquire']> | undefined,
    done: false,
    pending: undefined as CheckedFragmentData | undefined,
    error: undefined as string | undefined,
  }));
  let producerCursor = 0,
    producerWork = 0,
    rootCursor = 0;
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
  let phase = false,
    cancelled = false,
    turns = 0,
    revision = 0,
    extractionClosed = false,
    retentionReached = false;
  const diagnostics = () =>
    immutable({
      id,
      turns,
      revision,
      cancelled,
      retentionReached,
      agenda: agenda.diagnostics(),
      extraction: extraction.diagnostics(),
      inference: workspace.extensionStatistics(),
      storage: workspace.statistics(),
      supports: supports.length,
      rootInspections: inspectedRoots,
      state:
        agenda.state() === 'bounded'
          ? ('bounded' as const)
          : agenda.state() === 'running' || producers.some((item) => !item.done && !item.error)
            ? ('running' as const)
            : producers.some((item) => item.error || item.producer.progress?.().state === 'resource')
              ? ('bounded' as const)
              : ('closed' as const),
      producers: {
        work: producerWork,
        entries: producers.map((item) => ({
          id: item.producer.id,
          state: item.error
            ? ('resource' as const)
            : (item.producer.progress?.().state ?? (item.done ? ('closed' as const) : ('running' as const))),
          caps: item.producer.progress?.().caps ?? [],
          ...(item.error ? { error: item.error } : {}),
        })),
      },
    });
  const admitContinuations = (data: readonly CheckedFragmentData[]) => {
    const scope = createCheckedFragmentScope({
      snapshot: workspace.snapshot,
      rules: options.rules,
      context: task.context,
      authority: options.authority,
      limits: { ...limits, auxiliaries: source.constructors?.limits.auxiliaries ?? ORDINARY_CONSTRUCTOR_FRAME.auxiliaries },
      proofLanguage: 'acyclic-program-v1',
    });
    const checked = scope.checkMany(data);
    if (!checked.ok) return checked;
    const view = scope.inspect(checked.fragment),
      previous = workspace.edges.length;
    // Reserve the complete import before changing the retained arena. Full rule
    // checks above have already validated every ordered application and output.
    const facts = new Set(workspace.facts.map(factKey));
    const templates = new Set(
      workspace.edges.map((edge) =>
        stableKey([edge.rule, edge.revision, edge.binding, edge.premises.map((fact) => factKey(workspace.facts[fact]))]),
      ),
    );
    for (const application of view.applications) {
      application.outputs.forEach((claim) => facts.add(factKey(claim)));
      templates.add(
        stableKey([application.rule, application.revision, application.binding, application.premises.map((port) => port.fact)]),
      );
    }
    if (facts.size > limits.facts || templates.size > limits.applications)
      return { ok: false as const, kind: 'inconclusive' as const, error: 'Checked continuation residency capacity' };
    // Reopening precedes the append so the extractor can authenticate its closed
    // prefix; it preserves all previously spent discovery and extraction limits.
    if (extractionClosed) {
      extraction.reopen();
      extractionClosed = false;
    }
    const admitted = agenda.admitSnapshot(view.snapshot);
    if (!admitted.ok) return { ok: false as const, kind: 'invalid' as const, error: admitted.reason ?? 'Incompatible definition union' };
    for (const application of view.applications) {
      const premises = application.premises.map((port) => workspace.fact(port.fact));
      const interned = premises.some((fact) => fact === undefined)
        ? null
        : workspace.intern(application.binding, premises as number[], undefined, limits);
      if (!interned) return { ok: false as const, kind: 'invalid' as const, error: 'Unregistered continuation inference' };
      certified.add(interned.edge.id);
    }
    agenda.observeCheckedFacts();
    updateRoots();
    if (workspace.edges.length !== previous) {
      extraction.notifyGrowth();
      revision++;
    }
    return { ok: true as const, rebindings: checked.rebindings };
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
    widenResearch(requested: OrdinarySessionRequest['limits']) {
      const wider = searchLimits(requested);
      const previousDepth = limits.depth;
      const retained = { ...limits };
      for (const key of Object.keys(requested ?? wider) as (keyof typeof limits)[]) retained[key] = Math.max(retained[key], wider[key]);
      limits = Object.freeze(retained);
      retentionReached = supports.length >= limits.goals;
      extraction.widenWork(limits.expansions);
      agenda.widenLimits({
        work: activeSearchAllowance() ? Math.max(limits.proposals, ALLOWANCE_WORK_CEILING) : limits.proposals,
        depth: limits.depth,
        facts: limits.facts,
        applications: limits.applications,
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
    admitContinuations,
    /** Cancellation prevents future work; retained mathematical records remain usable only under fresh replay. */
    cancel() {
      cancelled = true;
    },
    advance(supply = 64, continueDiscovery = false) {
      if (!Number.isSafeInteger(supply) || supply < 1) throw Error('Invalid ordinary-family supply');
      if (cancelled) return diagnostics();
      if (continueDiscovery && supports.length) agenda.releaseConstructionBranch();
      for (let at = 0; at < supply; at++) {
        const previous = workspace.edges.length;
        const grounding = { state: agenda.state() };
        phase = !phase;
        const finishingFirst = !supports.length && roots().length > 0;
        const pendingProducer = producers.some((item) => !item.done && !item.error);
        if (!finishingFirst && pendingProducer && grounding.state !== 'bounded' && (turns % 3 === 0 || grounding.state !== 'running')) {
          for (let inspected = 0; inspected < producers.length; inspected++) {
            const item = producers[producerCursor++ % producers.length];
            if (item.done || item.error) continue;
            if (!agenda.spendSourceWork()) break;
            producerWork++;
            item.iterator ??= item.producer.acquire({
              source,
              snapshot: () => workspace.snapshot,
              spend: () => {
                producerWork++;
                return agenda.spendSourceWork();
              },
            });
            const next = item.pending ? { done: false as const, value: item.pending } : item.iterator.next();
            if (next.done) item.done = true;
            else if (next.value) {
              item.pending = next.value;
              let reserved = true;
              for (const _application of next.value.applications) {
                if (!agenda.spendSourceWork()) {
                  reserved = false;
                  break;
                }
                producerWork++;
              }
              if (reserved) {
                const checked = admitContinuations([next.value]);
                if (!checked.ok) item.error = checked.error;
                item.pending = undefined;
              }
            }
            break;
          }
        } else if (!finishingFirst && phase && grounding.state === 'running') agenda.resume(1);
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
          revision++;
        }
        turns++;
        const current = { state: agenda.state() };
        const producersActive = producers.some((item) => !item.done && !item.error) && current.state !== 'bounded';
        if (current.state !== 'running' && !producersActive && !extractionClosed) {
          extractionClosed = true;
          extraction.close();
        }
        const extractionState = extraction.diagnostics().status;
        if ((current.state !== 'running' && !producersActive && extractionState === 'exhausted') || extractionState === 'resource') break;
        if (supports.length >= limits.goals) {
          retentionReached = true;
          break;
        }
      }
      return diagnostics();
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
    readonly bytes: number;
  }
>();
const MAX_SOURCES = 4,
  MAX_SOURCE_BYTES = 1_000_000;
let retainedBytes = 0;
export function ordinaryFamilySession(options: OrdinarySessionRequest): OrdinaryFamilySession {
  const task = options.task;
  if (!options.authority.validate(task.source)) throw Error('Unauthenticated ordinary source');
  const key = stableKey([
    task.owner,
    options.sourceIdentity?.(task.source) ?? mathematicalSourceIdentity(task.source),
    task.goal,
    task.goals,
    task.question,
    task.context,
    options.structureFirst ?? null,
    options.variant ?? null,
  ]);
  const known = sessions.get(key);
  if (
    known &&
    !known.session.diagnostics().cancelled &&
    known.session.workspace.matches(known.session.workspace.snapshot, task.context, options.rules, options.authority) &&
    known.discovery === options.discovery &&
    options.rules.length === known.rules.length &&
    options.rules.every((rule, at) => {
      const original = known.rules[at];
      return (
        rule.id === original.id &&
        rule.check === original.check &&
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
    known.session.widenResearch(options.limits);
    return known.session;
  }
  if (known) {
    sessions.delete(key);
    retainedBytes -= known.bytes;
    known.session.cancel();
  }
  const session = createOrdinaryFamilySession(options),
    bytes = 2 * key.length;
  if (bytes <= MAX_SOURCE_BYTES) {
    sessions.set(key, {
      session,
      rules: Object.freeze(options.rules.map((rule) => Object.freeze({ ...rule }))),
      discovery: options.discovery,
      bytes,
    });
    retainedBytes += bytes;
    while (sessions.size > MAX_SOURCES || retainedBytes > MAX_SOURCE_BYTES) {
      const oldest = sessions.keys().next().value!,
        entry = sessions.get(oldest)!;
      entry.session.cancel();
      retainedBytes -= entry.bytes;
      sessions.delete(oldest);
    }
  }
  return session;
}
