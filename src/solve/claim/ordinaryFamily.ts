/** The same source-owned producer serves quick publication and subsequent research commands. */
import { immutable } from './identity';
import { createExtensibleInferenceWorkspace } from './inferenceWorkspace';
import { buildSchoolRenderPlan } from './render';
import { replayOrdinaryAcyclicProgram, searchLimits } from './replay';
import { ALLOWANCE_WORK_CEILING, activeSearchAllowance, withNarrowedAllowance } from './searchAllowance';
import { DEFERRED_TOOL_RULES, toolClassOf, type GeneralToolClass } from './toolClasses';
import { createCompetitionObjective, finalizeCompetition } from './competitionPolicy';
import { competitionIdentity, activeCompetitionScope, scopedLimits, scopedPlan, scopedPlanAllowed } from './competitionScope';
import { ordinaryRenderPlan, type CompetitionAttempt, type CompetitionRequest, type CompetitionResult } from './competition';
import type { SchoolRenderPlan } from './schoolRenderPlanTypes';
import { presentationGaps } from './publicationGaps';
import { checkedProofQuality } from './proofQuality';
import type { ApplicationStore, Candidate, Claim, CompletedGoal, ProofSnapshot, SearchLimits, SearchStats } from './types';
import { ordinaryFamilySession, type OrdinaryFamilySession } from './ordinaryFamilySession';
import { ordinarySourceChecks } from '../rules/ordinarySourceChecks';
import type { OrdinaryFamilyRequest } from './ordinaryFamilyTypes';
export type { OrdinaryFamilyTask, OrdinaryFamilyRequest, OrdinarySessionRequest, OrdinaryCertificateProducer } from './ordinaryFamilyTypes';
export { ordinarySourceChecks } from '../rules/ordinarySourceChecks';
export { ordinaryFamilySession, createOrdinaryFamilySession } from './ordinaryFamilySession';

export interface OrdinaryFamilyDiagnostics {
  readonly route: 'incremental-tabled-v1';
  readonly origin: 'search' | 'adopted-candidate';
  readonly session: { readonly id: string; readonly turns: number; readonly revision: number; readonly cancelled: boolean };
  readonly agenda: ReturnType<OrdinaryFamilySession['agenda']['diagnostics']>;
  readonly inference: ReturnType<OrdinaryFamilySession['workspace']['extensionStatistics']>;
  readonly storage: ReturnType<OrdinaryFamilySession['workspace']['statistics']>;
  readonly extraction: ReturnType<ReturnType<(typeof import('./liveInferenceExtraction'))['createLiveInferenceExtraction']>['diagnostics']>;
  readonly state: 'running' | 'bounded' | 'closed';
  readonly producers: ReturnType<OrdinaryFamilySession['diagnostics']>['producers'];
  readonly replayRejected: readonly string[];
}
export type OrdinaryFamilyResult<Value> = CompetitionResult<Value> & { readonly ordinary: OrdinaryFamilyDiagnostics };

/**
 * Work allowance of the incremental search for a quick deterministic caller (tests, probe, grid), sized from what the
 * screened and indexed search needs on the probe. An interactive command runs under a wall-clock allowance instead
 * (searchAllowance.ts); the limits it reports stay these. A search owned by a competition session keeps the default:
 * the competition shares its turns among plans, and a plan that no longer reaches its allowance for a long time
 * starves the sibling plan that proves the question.
 */
export const ORDINARY_WORK = 49_152;
/**
 * The share of work (and of the clock under an allowance) that a rival search without any general-purpose tool may use
 * after a first proof that applies one; it bounds the cost of the competition, so a first proof is never delayed by more.
 * Half of the allowance: the tool-free proofs of the task book that the objective rates optimal arrive between 8k and 24k
 * work units, and a share beyond 24k found none more.
 */
const RIVAL_WORK = ORDINARY_WORK / 2;
const RIVAL_MILLISECONDS = 1_000;
/**
 * The dispatches a quick search that held tools back goes on after a complete proof that cannot be presented: its neighbours
 * usually fail the same way, each costing a full publication, while the fallback order reaches a presentable proof sooner.
 */
const PRESENTATION_PATIENCE = 256;
/** The general-purpose tool classes whose rules the published proof applies. */
const usedClasses = (result: {
  readonly proof: { readonly applications: readonly { readonly rule: string }[] };
}): Set<GeneralToolClass> => {
  const classes = new Set<GeneralToolClass>();
  for (const { rule } of result.proof.applications) {
    const tool = toolClassOf(rule as never);
    if (tool && DEFERRED_TOOL_RULES.has(rule as never)) classes.add(tool);
  }
  return classes;
};
const ordinaryLimits = (limits: Partial<SearchLimits> | undefined) =>
  limits?.proposals === undefined && !activeCompetitionScope()?.session ? { ...limits, proposals: ORDINARY_WORK } : limits;

export function solveOrdinaryFamily<Value>(options: OrdinaryFamilyRequest<Value>): OrdinaryFamilyResult<Value> {
  const task = options.task;
  if (options.candidateBudget !== undefined && (!Number.isSafeInteger(options.candidateBudget) || options.candidateBudget < 0))
    throw Error('Invalid incremental candidate budget');
  const scope = activeCompetitionScope();
  const identity = competitionIdentity({ plans: [{ id: task.owner }] });
  const injected = scope?.inject ? (scope.inject(identity) ?? null) : undefined;
  const budgetAvailable = (options.candidateBudget ?? 1) > 0;
  const limits = scopedLimits(searchLimits(ordinaryLimits(options.limits)));
  const acceptsRoot = (claim: Claim) => options.readValue(claim) !== null;
  const owner = ordinaryFamilySession({ ...options, limits, acceptsRoot });
  const refusals = new WeakMap<object, string>();
  const publish = (session: OrdinaryFamilySession, rival?: Rival<Value>) =>
    publishOrdinaryFamily(options, session, injected, budgetAvailable, refusals, rival);
  if (injected !== undefined || !budgetAvailable) return publish(owner);
  if (scope?.session) {
    // The outer request owns coroutine scheduling; the producer itself is shared with
    // the earlier quick solve and other paths for this exact source and curriculum.
    const retained = scope.session.advance(`incremental:${owner.id}:${identity}`, function* (): Generator<
      OrdinaryFamilyResult<Value> | undefined,
      OrdinaryFamilyResult<Value>
    > {
      let previous = -1;
      for (;;) {
        owner.advance(16, true);
        const diagnostic = owner.diagnostics();
        const terminal =
          diagnostic.cancelled ||
          diagnostic.retentionReached ||
          diagnostic.extraction.status === 'resource' ||
          (diagnostic.state !== 'running' && diagnostic.extraction.status === 'exhausted');
        if (owner.supports.length && (owner.revision !== previous || terminal)) {
          previous = owner.revision;
          const result = publish(owner);
          if (terminal) return result;
          yield result;
        } else if (terminal) return publish(owner);
        else yield undefined;
      }
    });
    return retained ?? publish(owner);
  }
  // A quick command yields its first complete ordinary publication. It leaves the
  // resident agenda and extraction frontier intact rather than making it terminal.
  const quick = (session: OrdinaryFamilySession, rival?: Rival<Value>, share = Infinity) => {
    let found = publish(session, rival),
      dispatches = 0,
      published = session.supports.length,
      unpresentableAt = published ? 0 : -1;
    const ceiling = Math.min(share, limits.expansions + (activeSearchAllowance() ? ALLOWANCE_WORK_CEILING : limits.proposals));
    while (found.status !== 'proved' && dispatches < ceiling) {
      const previous = session.revision;
      const before = session.diagnostics();
      // A construction the arena rejects invalidates its session for good: the search ends where it stands.
      try {
        session.advance(64);
      } catch (error) {
        if (String(error).includes('Incremental arena rejected')) break;
        throw error;
      }
      dispatches += 64;
      const diagnostic = session.diagnostics();
      // A retained support can fail presentation after discovery has stopped making progress.
      // Leave that resident owner available for later commands instead of spinning on its same frontier.
      if (
        session.revision === previous &&
        diagnostic.agenda.work === before.agenda.work &&
        diagnostic.extraction.stats.work === before.extraction.stats.work
      )
        break;
      // Publication renders and finalizes every complete proof, so it repeats only for a proof it has not seen.
      if (unpresentableAt >= 0 && dispatches - unpresentableAt >= PRESENTATION_PATIENCE && diagnostic.agenda.toolHolds.held) break;
      if (session.supports.length > published) {
        published = session.supports.length;
        found = publish(session, rival);
        if (found.status !== 'proved' && unpresentableAt < 0) unpresentableAt = dispatches;
      }
      if (diagnostic.extraction.status === 'resource' || (diagnostic.state !== 'running' && diagnostic.extraction.status === 'exhausted'))
        break;
    }
    return found.status === 'proved' ? found : publish(session, rival);
  };
  const first = quick(owner);
  // Structure first orders the search; it must not cost an argument. A search that held a tool back and found nothing
  // runs again in the order that admits every tool at once.
  if (first.status !== 'proved') {
    if (scope || !first.ordinary.agenda.toolHolds.held || first.reason === 'closure-exhausted') return first;
    return quick(ordinaryFamilySession({ ...options, limits, acceptsRoot, structureFirst: 0 }));
  }
  if (scope) return first;
  // Rivals: a first proof that applies a general-purpose tool meets a search of the same question that forbids every such tool,
  // bounded to a share of the work (a share of the clock under an allowance), and every complete proof competes. Forbidding all
  // the classes, not only the used ones, keeps the rival from trading one tool for another at the same price.
  const used = usedClasses(first);
  if (!used.size) return first;
  const rules = options.rules.filter((rule) => !DEFERRED_TOOL_RULES.has(rule.id as never));
  const share = limits.proposals === ORDINARY_WORK ? RIVAL_WORK : Math.ceil(limits.proposals / 6);
  const rivalSession = ordinaryFamilySession({
    ...options,
    rules,
    limits: { ...limits, proposals: share },
    acceptsRoot,
    variant: 'structural',
  });
  const rivalRequest: Rival<Value> = { session: rivalSession, rules };
  const raced = withNarrowedAllowance(RIVAL_MILLISECONDS, () => quick(rivalSession, rivalRequest, share));
  return raced.status === 'proved' ? raced : first;
}
type Rival<Value> = NonNullable<Parameters<typeof publishOrdinaryFamily<Value>>[5]>;

function publishOrdinaryFamily<Value>(
  options: OrdinaryFamilyRequest<Value>,
  owner: OrdinaryFamilySession,
  injected: import('./competition').TransferredCandidate | null | undefined,
  budgetAvailable: boolean,
  /** Supports of this request that cannot be published, by their error; one request keeps one memo across its publications. */
  refusals: WeakMap<object, string> = new WeakMap(),
  /** A search of the same question with the general-purpose tool of the first proof forbidden: one more plan of the competition. */
  rival?: { readonly session: OrdinaryFamilySession; readonly rules: OrdinaryFamilyRequest<Value>['rules'] },
): OrdinaryFamilyResult<Value> {
  const task = options.task;
  const limits = scopedLimits(searchLimits(ordinaryLimits(options.limits)));
  // Adoption starts from the original admitted source. A minimized selected closure
  // neither rewinds nor replaces the growing live arena used by ongoing research.
  const workspace = injected
    ? createExtensibleInferenceWorkspace(
        task.source,
        task.context,
        options.rules,
        options.authority,
        undefined,
        options.stableChecks ?? ordinarySourceChecks(options.rules),
      )
    : owner.workspace;
  const incompatible = !!injected?.snapshot && !workspace.extend(injected.snapshot).ok;
  const goal = (claim: Claim) => options.readValue(claim) !== null;
  const identity = competitionIdentity({ plans: [{ id: task.owner }] });
  const basePlan = {
    id: task.owner,
    proofLanguage: 'acyclic-program-v1' as const,
    snapshot: workspace.snapshot,
    rules: options.rules,
    renderPolicy: options.renderPolicy(workspace.snapshot),
    goal,
    goalPolicy: options.goalPolicy(workspace.snapshot),
  };
  const scope = activeCompetitionScope();
  const continuation = !injected ? scope?.continuation?.(identity, basePlan) : undefined;
  const imported = continuation?.length ? owner.admitContinuations(continuation) : undefined;
  const invalidContinuation = imported && !imported.ok;
  const plan = scopedPlan(
    {
      ...basePlan,
      snapshot: workspace.snapshot,
      renderPolicy: options.renderPolicy(workspace.snapshot),
      goalPolicy: options.goalPolicy(workspace.snapshot),
    },
    identity,
    imported?.ok ? imported.rebindings : [],
  );
  const allowed =
    !incompatible &&
    !invalidContinuation &&
    (budgetAvailable || !!injected) &&
    injected !== null &&
    (!injected || injected.plan === plan.id) &&
    scopedPlanAllowed(plan, identity);
  const rivalPlan = rival && {
    ...basePlan,
    id: `${task.owner}.structural`,
    snapshot: rival.session.workspace.snapshot,
    rules: rival.rules,
    renderPolicy: options.renderPolicy(rival.session.workspace.snapshot),
    goalPolicy: options.goalPolicy(rival.session.workspace.snapshot),
  };
  const plans = rivalPlan ? [plan, rivalPlan] : [plan];
  const request: CompetitionRequest<Value> = {
    plans,
    context: task.context,
    authority: options.authority,
    registry: options.rules,
    renderPolicy: options.renderPolicy(workspace.snapshot),
    limits,
    teaching: options.teaching,
    readValue: (_plan, claim) => options.readValue(claim),
    equalValues: options.equalValues,
    finalize: (entry, proof, rendering) => options.finalize(entry.snapshot, proof, ordinaryRenderPlan(rendering)),
    gaps: options.gaps ?? presentationGaps,
  };
  const completed: CompletedGoal[] = [],
    rejected: string[] = [];
  /** Replays and renders every support of a session; `into` receives the complete candidates. */
  const collect = (session: OrdinaryFamilySession, forPlan: typeof plan, into: CompletedGoal[], sink: string[], materialize: boolean) => {
    const accept = (candidate: Candidate, store: ApplicationStore) => {
      const checked = replayOrdinaryAcyclicProgram(forPlan.snapshot, candidate, store, forPlan.rules, limits, options.authority, {
        context: task.context,
        goalPolicy: forPlan.goalPolicy,
      });
      if (!checked.ok) {
        sink.push(checked.error);
        return;
      }
      // A transferred selection can prescribe a topological sibling order for its
      // displayed arithmetic. Reuse only the independently replayed applications.
      const byId = new Map(checked.proof.applications.map((application) => [application.id, application]));
      const ordered = candidate.applications.map((id) => byId.get(id));
      const preceding = new Set<string>();
      const preservesProgram =
        ordered.length === byId.size &&
        ordered.every((application) => {
          if (!application || preceding.has(application.id) || application.premises.some((port) => !preceding.has(port.app))) return false;
          preceding.add(application.id);
          return true;
        });
      const replayed = preservesProgram ? { ...checked.proof, applications: ordered as typeof checked.proof.applications } : checked.proof;
      const proof = preservesProgram
        ? immutable({ ...replayed, quality: checkedProofQuality(forPlan.snapshot, replayed, options.rules) })
        : replayed;
      const claim = proof.applications.find((application) => application.id === proof.root.app)?.outputs[proof.root.output];
      if (!claim || !goal(claim)) {
        sink.push('Wrong incremental goal');
        return;
      }
      try {
        let renderPlan: ReturnType<typeof buildSchoolRenderPlan>;
        try {
          renderPlan = buildSchoolRenderPlan(forPlan.snapshot, proof, options.rules, { policy: forPlan.renderPolicy });
        } catch {
          // Optional teaching groups cannot remove a checked argument from the
          // common language. The semantic publisher still checks every assertion.
          renderPlan = buildSchoolRenderPlan(forPlan.snapshot, proof, options.rules);
        }
        into.push({ candidate, store, proof, renderPlan });
      } catch (error) {
        sink.push(String(error));
      }
    };
    if (injected && materialize) accept(injected.candidate, injected.store);
    else
      for (const support of session.supports) {
        // A support that failed to replay or to render fails again for the same request: it is not rebuilt at every publication.
        const known = refusals.get(support);
        if (known !== undefined) {
          sink.push(known);
          continue;
        }
        const before = into.length;
        try {
          const materialized = session.workspace.materialize(support);
          accept(materialized.candidate, materialized.store);
        } catch (error) {
          sink.push(String(error));
        }
        if (into.length === before) refusals.set(support, sink[sink.length - 1] ?? 'rejected');
      }
  };
  if (allowed) collect(owner, plan, completed, rejected, !!injected);
  const rivalCompleted: CompletedGoal[] = [],
    rivalRejected: string[] = [];
  if (rival && rivalPlan) collect(rival.session, rivalPlan, rivalCompleted, rivalRejected, false);
  const diagnostic = owner.diagnostics(),
    agenda = diagnostic.agenda,
    extraction = diagnostic.extraction;
  const bounded = diagnostic.cancelled || diagnostic.retentionReached || diagnostic.state === 'bounded' || extraction.status === 'resource';
  const stats: SearchStats = {
    proposals: agenda.work,
    combinations: agenda.checkedTuples,
    expansions: extraction.stats.work,
    goals: completed.length,
    applications: workspace.edges.length,
    facts: workspace.facts.length,
    discarded: rejected.length,
    caps: [
      ...(diagnostic.state === 'bounded' ? ['proposals' as const] : []),
      ...(extraction.status === 'resource' ? ['expansions' as const] : []),
    ],
    pruned: [],
  };
  const first = completed[0];
  const attempts: CompetitionAttempt[] = [
    {
      id: plan.id,
      allocatedLimits: limits,
      found: first
        ? {
            status: 'proved',
            ...first,
            store: first.store!,
            completedGoals: completed,
            stats,
            search: bounded || diagnostic.state === 'running' ? 'bounded' : 'exhausted',
          }
        : {
            status: 'not-found',
            reason:
              !budgetAvailable || bounded || diagnostic.state === 'running'
                ? 'budget'
                : rejected.length
                  ? 'presentation'
                  : 'closure-exhausted',
            store: {},
            stats,
          },
    },
  ];
  // A rival that completed no proof is no attempt of the competition: it neither changes the result nor its accounting.
  // It also replaces nothing it does not beat: the rival joins only with a proof the objective rates strictly cheaper than every
  // complete proof of the first search, so an equal price (decided by the signature) never swaps one argument for another.
  const rivalFirst = rivalCompleted[0];
  const strictlyCheaper = () => {
    const rate = createCompetitionObjective({ ...request, plans: [plan, rivalPlan!] }, [plan, rivalPlan!], task.context);
    const cheapest = (forPlan: { readonly id: string; readonly snapshot: ProofSnapshot }, goals: readonly CompletedGoal[]) =>
      Math.min(
        ...goals.map(({ proof }) => {
          const rank = rate?.rank(forPlan, proof, options.rules);
          return rank && 'rejected' in rank ? Infinity : (rank?.cost ?? proof.quality?.cost ?? proof.cost);
        }),
      );
    return cheapest(rivalPlan!, rivalCompleted) < cheapest(plan, completed);
  };
  if (rival && rivalPlan && rivalFirst && strictlyCheaper()) {
    const rivalDiagnostic = rival.session.diagnostics();
    const rivalStats: SearchStats = {
      proposals: rivalDiagnostic.agenda.work,
      combinations: rivalDiagnostic.agenda.checkedTuples,
      expansions: rivalDiagnostic.extraction.stats.work,
      goals: rivalCompleted.length,
      applications: rival.session.workspace.edges.length,
      facts: rival.session.workspace.facts.length,
      discarded: rivalRejected.length,
      caps: [],
      pruned: [],
    };
    attempts.push({
      id: rivalPlan.id,
      allocatedLimits: limits,
      found: {
        status: 'proved',
        ...rivalFirst,
        store: rivalFirst.store!,
        completedGoals: rivalCompleted,
        stats: rivalStats,
        search: 'bounded',
      },
    });
  }
  const usedPlans = attempts.length > 1 ? plans : [plan];
  const result = finalizeCompetition(
    { ...request, plans: usedPlans },
    {
      plans: usedPlans,
      context: task.context,
      attempts,
      completeObjective: createCompetitionObjective({ ...request, plans: usedPlans }, usedPlans, task.context),
      candidates: {
        available: usedPlans.length,
        attempted: allowed ? usedPlans.length : 0,
        completed: allowed ? attempts.filter((attempt) => attempt.found.status === 'proved').length : 0,
        batchSize: usedPlans.length,
        budget: options.candidateBudget ?? 1,
        capHit: !budgetAvailable || bounded || diagnostic.state === 'running',
        unsearchedPlanIds: allowed ? [] : [plan.id],
      },
    },
  );
  const attemptsView = result.attempts.map(ordinaryAttempt);
  const ordinary: OrdinaryFamilyDiagnostics = immutable({
    route: 'incremental-tabled-v1',
    origin: injected ? 'adopted-candidate' : 'search',
    session: { id: owner.id, turns: diagnostic.turns, revision: owner.revision, cancelled: diagnostic.cancelled },
    agenda,
    inference: workspace.extensionStatistics(),
    storage: workspace.statistics(),
    extraction,
    state: diagnostic.state,
    producers: diagnostic.producers,
    replayRejected: rejected,
  });
  if (incompatible || invalidContinuation)
    return { ...result, status: 'invalid-input', reason: 'replay', attempts: attemptsView, ordinary };
  return result.status === 'proved'
    ? { ...result, renderPlan: ordinaryRenderPlan(result.renderPlan), attempts: attemptsView, ordinary }
    : { ...result, attempts: attemptsView, ordinary };
}
function ordinaryAttempt(attempt: CompetitionAttempt<SchoolRenderPlan>): CompetitionAttempt {
  if (attempt.found.status !== 'proved') return { ...attempt, found: attempt.found };
  const { completedGoals, ...found } = attempt.found;
  return {
    ...attempt,
    found: {
      ...found,
      renderPlan: ordinaryRenderPlan(found.renderPlan),
      ...(completedGoals
        ? { completedGoals: completedGoals.map((entry) => ({ ...entry, renderPlan: ordinaryRenderPlan(entry.renderPlan) })) }
        : {}),
    },
  };
}
