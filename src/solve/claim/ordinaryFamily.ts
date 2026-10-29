/** The same source-owned producer serves quick publication and subsequent research commands. */
import { immutable } from './identity';
import { createExtensibleInferenceWorkspace } from './inferenceWorkspace';
import { buildSchoolRenderPlan } from './render';
import { replayOrdinaryAcyclicProgram, searchLimits } from './replay';
import { createCompetitionObjective, finalizeCompetition } from './competitionPolicy';
import { competitionIdentity, activeCompetitionScope, scopedLimits, scopedPlan, scopedPlanAllowed } from './competitionScope';
import { ordinaryRenderPlan, type CompetitionAttempt, type CompetitionRequest, type CompetitionResult } from './competition';
import type { SchoolRenderPlan } from './schoolRenderPlanTypes';
import { presentationGaps } from './publicationGaps';
import { checkedProofQuality } from './proofQuality';
import type { ApplicationStore, Candidate, Claim, CompletedGoal, SearchStats } from './types';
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

export function solveOrdinaryFamily<Value>(options: OrdinaryFamilyRequest<Value>): OrdinaryFamilyResult<Value> {
  const task = options.task;
  if (options.candidateBudget !== undefined && (!Number.isSafeInteger(options.candidateBudget) || options.candidateBudget < 0))
    throw Error('Invalid incremental candidate budget');
  const scope = activeCompetitionScope();
  const identity = competitionIdentity({ plans: [{ id: task.owner }] });
  const injected = scope?.inject ? (scope.inject(identity) ?? null) : undefined;
  const budgetAvailable = (options.candidateBudget ?? 1) > 0;
  const limits = scopedLimits(searchLimits(options.limits));
  const owner = ordinaryFamilySession({ ...options, limits, acceptsRoot: (claim) => options.readValue(claim) !== null });
  const publish = () => publishOrdinaryFamily(options, owner, injected, budgetAvailable);
  if (injected !== undefined || !budgetAvailable) return publish();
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
          const result = publish();
          if (terminal) return result;
          yield result;
        } else if (terminal) return publish();
        else yield undefined;
      }
    });
    return retained ?? publish();
  }
  // A quick command yields its first complete ordinary publication. It leaves the
  // resident agenda and extraction frontier intact rather than making it terminal.
  let result = publish(),
    dispatches = 0;
  while (result.status !== 'proved' && dispatches < limits.expansions + limits.proposals) {
    const previous = owner.revision;
    const before = owner.diagnostics();
    owner.advance(64);
    dispatches += 64;
    const diagnostic = owner.diagnostics();
    // A retained support can fail presentation after discovery has stopped making progress.
    // Leave that resident owner available for later commands instead of spinning on its same frontier.
    if (
      owner.revision === previous &&
      diagnostic.agenda.work === before.agenda.work &&
      diagnostic.extraction.stats.work === before.extraction.stats.work
    )
      break;
    if (owner.supports.length && owner.revision !== previous) result = publish();
    if (diagnostic.extraction.status === 'resource' || (diagnostic.state !== 'running' && diagnostic.extraction.status === 'exhausted'))
      break;
  }
  return result.status === 'proved' ? result : publish();
}

function publishOrdinaryFamily<Value>(
  options: OrdinaryFamilyRequest<Value>,
  owner: OrdinaryFamilySession,
  injected: import('./competition').TransferredCandidate | null | undefined,
  budgetAvailable: boolean,
): OrdinaryFamilyResult<Value> {
  const task = options.task;
  const limits = scopedLimits(searchLimits(options.limits));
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
  const request: CompetitionRequest<Value> = {
    plans: [plan],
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
  const accept = (candidate: Candidate, store: ApplicationStore) => {
    const checked = replayOrdinaryAcyclicProgram(workspace.snapshot, candidate, store, options.rules, limits, options.authority, {
      context: task.context,
      goalPolicy: plan.goalPolicy,
    });
    if (!checked.ok) {
      rejected.push(checked.error);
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
      ? immutable({ ...replayed, quality: checkedProofQuality(workspace.snapshot, replayed, options.rules) })
      : replayed;
    const claim = proof.applications.find((application) => application.id === proof.root.app)?.outputs[proof.root.output];
    if (!claim || !goal(claim)) {
      rejected.push('Wrong incremental goal');
      return;
    }
    try {
      let renderPlan: ReturnType<typeof buildSchoolRenderPlan>;
      try {
        renderPlan = buildSchoolRenderPlan(workspace.snapshot, proof, options.rules, { policy: plan.renderPolicy });
      } catch {
        // Optional teaching groups cannot remove a checked argument from the
        // common language. The semantic publisher still checks every assertion.
        renderPlan = buildSchoolRenderPlan(workspace.snapshot, proof, options.rules);
      }
      completed.push({ candidate, store, proof, renderPlan });
    } catch (error) {
      rejected.push(String(error));
    }
  };
  if (allowed) {
    if (injected) accept(injected.candidate, injected.store);
    else
      for (const support of owner.supports) {
        try {
          const materialized = workspace.materialize(support);
          accept(materialized.candidate, materialized.store);
        } catch (error) {
          rejected.push(String(error));
        }
      }
  }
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
  const result = finalizeCompetition(request, {
    plans: [plan],
    context: task.context,
    attempts,
    completeObjective: createCompetitionObjective(request, [plan], task.context),
    candidates: {
      available: 1,
      attempted: allowed ? 1 : 0,
      completed: allowed ? 1 : 0,
      batchSize: 1,
      budget: options.candidateBudget ?? 1,
      capHit: !budgetAvailable || bounded || diagnostic.state === 'running',
      unsearchedPlanIds: allowed ? [] : [plan.id],
    },
  });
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
