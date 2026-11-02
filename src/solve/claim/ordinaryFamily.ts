/** One retained source agenda discovers checked proofs; bounded rival restrictions use the same engine. */
import { buildPublicationRenderPlan } from './render';
import { replayOrdinaryAcyclicProgram, searchLimits } from './replay';
import { ALLOWANCE_WORK_CEILING, activeSearchAllowance, withNarrowedAllowance } from './searchAllowance';
import { DEFERRED_TOOL_RULES } from './toolClasses';
import { createCompetitionObjective, finalizeCompetition } from './competitionPolicy';
import { type CompetitionAttempt, type CompetitionRequest, type CompetitionResult } from './competition';
import { presentationGaps } from './publicationGaps';
import type { Claim, CompletedGoal, ProofSnapshot, RenderPlan, ReplayedProof, RuleId, RuleRegistry, SearchStats } from './types';
import { ordinaryFamilySession, type OrdinaryFamilySession } from './ordinaryFamilySession';
import type { OrdinaryFamilyRequest } from './ordinaryFamilyTypes';
import { teachingEventsByRule } from './teachingQuality';
export type { OrdinaryFamilyTask, OrdinaryFamilyRequest } from './ordinaryFamilyTypes';
export { ordinarySourceChecks } from '../rules/ordinarySourceChecks';
export { ordinaryFamilySession, createOrdinaryFamilySession } from './ordinaryFamilySession';

export interface OrdinaryFamilyDiagnostics {
  readonly route: 'incremental-tabled-v1';
  readonly origin: 'search';
  readonly session: { readonly id: string; readonly turns: number; readonly revision: number; readonly cancelled: boolean };
  readonly agenda: ReturnType<OrdinaryFamilySession['agenda']['diagnostics']>;
  readonly inference: ReturnType<OrdinaryFamilySession['workspace']['extensionStatistics']>;
  readonly storage: ReturnType<OrdinaryFamilySession['workspace']['statistics']>;
  readonly extraction: ReturnType<ReturnType<(typeof import('./liveInferenceExtraction'))['createLiveInferenceExtraction']>['diagnostics']>;
  readonly state: 'running' | 'bounded' | 'closed';
  readonly replayRejected: readonly string[];
}
export type OrdinaryFamilyResult<Value> = CompetitionResult<Value> & { readonly ordinary: OrdinaryFamilyDiagnostics };
export const ORDINARY_WORK = 49_152;
export const RIVAL_WORK = ORDINARY_WORK / 2;
const RIVAL_MILLISECONDS = 1_000;
const PRESENTATION_PATIENCE = 256;
/** The cheap first look at the omission that carries the most teaching work: a rival of that kind either proves within this or is not worth more. */
const PROBE_WORK = 4096;
/**
 * What an argument's session has already been given. A reused session keeps its frontier, so its search allowance is
 * counted from the session's whole life: a repeated solve of the same input is bounded as the first one was and selects
 * the same proof, however many times it is asked.
 */
const spent = new WeakMap<OrdinaryFamilySession, { dispatches: number; unpresentableAt: number; published: number }>();
interface OrdinaryArgument {
  readonly id: string;
  readonly session: OrdinaryFamilySession;
  readonly rules: OrdinaryFamilyRequest<unknown>['rules'];
}

export function solveOrdinaryFamily<Value>(options: OrdinaryFamilyRequest<Value>): OrdinaryFamilyResult<Value> {
  const limits = searchLimits({ ...options.limits, proposals: options.limits?.proposals ?? ORDINARY_WORK });
  const acceptsRoot = (claim: Claim) => options.readValue(claim) !== null;
  const owner: OrdinaryArgument = {
    id: options.task.owner,
    rules: options.rules,
    session: ordinaryFamilySession({ ...options, limits, acceptsRoot }),
  };
  const refusals = new WeakMap<object, string>();
  const publish = (arguments_: readonly OrdinaryArgument[]) => publishOrdinaryFamily(options, arguments_, refusals);
  const quick = (argument: OrdinaryArgument, share = Infinity) => {
    const session = argument.session;
    let found = publish([argument]);
    const earlier = spent.get(session);
    let dispatches = earlier?.dispatches ?? 0, published = earlier?.published ?? session.supports.length;
    // A method-ineligible proof does not start the printer's waiting allowance.
    const hasPresentableCandidate = (result: OrdinaryFamilyResult<Value>) =>
      result.attempts.some((attempt) => attempt.found.status === 'proved');
    let unpresentableAt = earlier?.unpresentableAt ?? (found.status !== 'proved' && hasPresentableCandidate(found) ? 0 : -1);
    const ceiling = Math.min(share, limits.expansions + (activeSearchAllowance() ? ALLOWANCE_WORK_CEILING : limits.proposals));
    while (found.status !== 'proved' && dispatches < ceiling && !activeSearchAllowance()?.exhausted()) {
      const before = session.progress();
      const diagnostic = session.advance(Math.max(1, Math.min(64, ceiling - dispatches)));
      dispatches += diagnostic.work - before.work;
      if (diagnostic.revision === before.revision && diagnostic.agendaWork === before.agendaWork && diagnostic.extractionWork === before.extractionWork)
        break;
      if (session.supports.length > published) {
        published = session.supports.length;
        found = publish([argument]);
        if (found.status !== 'proved') {
          if (!hasPresentableCandidate(found)) unpresentableAt = -1;
          else if (unpresentableAt < 0) unpresentableAt = dispatches;
        }
      }
      if (unpresentableAt >= 0 && dispatches - unpresentableAt >= PRESENTATION_PATIENCE && diagnostic.toolHolds) break;
      if (diagnostic.extraction === 'resource' || (diagnostic.state !== 'running' && diagnostic.extraction === 'exhausted')) break;
    }
    spent.set(session, { dispatches, unpresentableAt, published });
    return found.status === 'proved' ? found : publish([argument]);
  };
  const first = quick(owner);
  if (first.status !== 'proved') return first;

  // Different approaches forbid a proved reduction or lemma, never prescribe a figure/task recipe.
  const byId = new Map(first.proof.applications.map((application) => [application.id, application]));
  const root = byId.get(first.proof.root.app);
  const reductions = first.proof.applications.filter((application) => {
    const rule = options.rules.find((rule) => rule.id === application.rule);
    return rule && rule.family !== 'definition' && rule.cost > 0;
  });
  const rootReduction = root && reductions.find((application) => application.id === root.id);
  const main = rootReduction ?? reductions.at(-1);
  const arguments_: OrdinaryArgument[] = [owner];
  let remaining = limits.proposals === ORDINARY_WORK ? RIVAL_WORK : Math.ceil(limits.proposals / 2);
  const plan = rivalPlan(options.rules, first.snapshot, first.proof, reductions.map((application) => application.rule), main?.rule, owner.session.diagnostics().work);
  for (let at = 0; at < plan.length && remaining > 0 && !activeSearchAllowance()?.exhausted(); at++) {
    const { restriction } = plan[at];
    const share = rivalShare(plan, at, remaining);
    const rules = options.rules.filter((rule) => !restriction.forbidden.has(rule.id));
    const session = ordinaryFamilySession({ ...options, rules, stableChecks: options.stableChecks?.filter((check) => rules.some((rule) => rule.check === check)), limits: { ...limits, proposals: share }, acceptsRoot, variant: restriction.id, allowance: share });
    const rival = { id: `${options.task.owner}.${restriction.id}`, session, rules };
    const result = withNarrowedAllowance(RIVAL_MILLISECONDS, () => quick(rival, share));
    remaining -= spent.get(session)!.dispatches;
    if (result.status === 'proved') arguments_.push(rival);
  }
  return arguments_.length === 1 ? first : publish(arguments_);
}

/** What the rival at `at` may spend of `remaining`: the structural one all, a probe its small allowance, the others equal parts. */
export function rivalShare(plan: readonly { readonly restriction: RivalRestriction; readonly probe: boolean }[], at: number, remaining: number): number {
  const { restriction, probe } = plan[at];
  if (restriction.id === 'structural') return remaining;
  if (probe) return Math.min(PROBE_WORK, remaining);
  return Math.ceil(remaining / plan.slice(at).filter((entry) => !entry.probe).length);
}
export interface RivalRestriction {
  readonly id: string;
  readonly forbidden: ReadonlySet<RuleId>;
}
/**
 * The rivals of a first proof, in the order they run. A first proof that applies a general-purpose tool meets the structural
 * rival alone, which takes the whole allowance: the tool-free argument it looks for is the deepest search there is. Otherwise:
 * - two probes, when the first proof was cheap: the omission of a rule that carries teaching work of it (the objective that rates
 *   the rivals already counts that work), chosen once among those whose results the fewest later steps read and once among those
 *   that most other rules could replace, each with a small allowance of its own;
 * - the omission of the root's own reduction, unless the two probes ran;
 * - the omission of the rule that the most other rules could replace (declared output kinds).
 * The rivals that are not probes share what remains in equal parts. At most three rivals run, so that they and the owner fit the session
 * retention of a source.
 */
export function rivalPlan(
  rules: RuleRegistry,
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  reduced: readonly RuleId[],
  main: RuleId | undefined,
  ownerWork: number,
): readonly { readonly restriction: RivalRestriction; readonly probe: boolean }[] {
  if (reduced.some((rule) => DEFERRED_TOOL_RULES.has(rule)))
    return [{ restriction: { id: 'structural', forbidden: DEFERRED_TOOL_RULES }, probe: false }];
  const alternatives = (id: RuleId) => {
    const kinds = rules.find((rule) => rule.id === id)?.theorem?.outputKinds;
    return kinds
      ? rules.filter((rule) => rule.id !== id && rule.family !== 'definition' && rule.cost > 0 && rule.theorem?.outputKinds?.some((kind) => kinds.includes(kind))).length
      : 1;
  };
  const carried = teachingEventsByRule(snapshot, proof, rules);
  const others = [...new Set(reduced)].filter((rule) => rule !== main);
  const omission = (rule: RuleId, probe: boolean) => ({ restriction: { id: `without:${rule}`, forbidden: new Set([rule]) as ReadonlySet<RuleId> }, probe });
  const byAlternatives = others.filter((rule) => alternatives(rule) > 0).sort((a, b) => alternatives(b) - alternatives(a) || a.localeCompare(b));
  const replaceable = byAlternatives[0];
  const dependents = dependentsByRule(proof);
  const reach = (rule: RuleId) => dependents.get(rule) || Number.MAX_SAFE_INTEGER;
  const worked = others.filter((rule) => rule !== replaceable && (carried.get(rule) ?? 0) > 0 && alternatives(rule) > 0);
  const byWork = (tie: (a: RuleId, b: RuleId) => number) => [...worked].sort((a, b) => (carried.get(b) ?? 0) - (carried.get(a) ?? 0) || tie(a, b) || a.localeCompare(b));
  // Among rules that carry the same teaching work no single order predicts the omission that pays, so a cheap first proof tries two:
  // the one whose results the fewest later steps read (a detour rather than a foundation: the rest of the proof stays and a route
  // around it is shorter when it exists) and the one that most other rules could replace.
  const detour = byWork((a, b) => reach(a) - reach(b))[0],
    breadth = byWork((a, b) => alternatives(b) - alternatives(a)).find((rule) => rule !== detour);
  // A cheap first proof leaves budget for exploratory omissions. A rival rebuilds the closure the owner built, so it costs one to
  // four times the owner's work; only when five such searches fit in the allowance is there room for the probes beside the root's
  // rival, and then the replaceable rule's rival makes way for them. The threshold is a known tuning risk: the measured tasks fall on
  // both sides of it closely.
  const probes = ownerWork * 5 <= RIVAL_WORK ? [detour, breadth].filter((rule): rule is RuleId => rule !== undefined) : [];
  return [
    ...probes.map((rule) => omission(rule, true)),
    ...(main && alternatives(main) > 0 && probes.length < 2 ? [omission(main, false)] : []),
    ...(replaceable ? [omission(replaceable, false)] : []),
  ];
}

/** For each rule of a proof, the most later applications that transitively read the results of one of its applications. */
export function dependentsByRule(proof: ReplayedProof): ReadonlyMap<RuleId, number> {
  const readers = new Map<string, string[]>();
  for (const app of proof.applications) for (const premise of app.premises) readers.set(premise.app, [...(readers.get(premise.app) ?? []), app.id]);
  const reached = (id: string) => {
    const seen = new Set<string>(),
      open = [id];
    for (let next = open.pop(); next !== undefined; next = open.pop())
      for (const reader of readers.get(next) ?? []) if (!seen.has(reader)) (seen.add(reader), open.push(reader));
    return seen.size;
  };
  const result = new Map<RuleId, number>();
  for (const app of proof.applications) result.set(app.rule, Math.max(result.get(app.rule) ?? 0, reached(app.id)));
  return result;
}

function publishOrdinaryFamily<Value>(
  options: OrdinaryFamilyRequest<Value>,
  arguments_: readonly OrdinaryArgument[],
  refusals: WeakMap<object, string>,
): OrdinaryFamilyResult<Value> {
  const owner = arguments_[0].session;
  const limits = searchLimits({ ...options.limits, proposals: options.limits?.proposals ?? ORDINARY_WORK });
  const plans = arguments_.map((argument) => ({
    id: argument.id,
    proofLanguage: 'acyclic-program-v1' as const,
    snapshot: argument.session.workspace.snapshot,
    rules: argument.rules,
    renderPolicy: options.renderPolicy(argument.session.workspace.snapshot),
    goal: (claim: Claim) => options.readValue(claim) !== null,
    goalPolicy: options.goalPolicy(argument.session.workspace.snapshot),
  }));
  const rejected: string[] = [];
  const attempts: CompetitionAttempt<RenderPlan>[] = arguments_.map((argument, index) => {
    const session = argument.session, workspace = session.workspace, plan = plans[index];
    const completed: CompletedGoal<RenderPlan>[] = [];
    for (const support of session.supports) {
      const known = refusals.get(support);
      if (known !== undefined) { rejected.push(known); continue; }
      try {
        const materialized = workspace.materialize(support);
        const checked = replayOrdinaryAcyclicProgram(plan.snapshot, materialized.candidate, materialized.store, plan.rules, limits, options.authority, {
          context: options.task.context, goalPolicy: plan.goalPolicy,
        });
        if (!checked.ok) throw Error(checked.error);
        const root = checked.proof.applications.find((application) => application.id === checked.proof.root.app)?.outputs[checked.proof.root.output];
        if (!root || !plan.goal(root)) throw Error('Wrong incremental goal');
        const renderPlan = buildPublicationRenderPlan(plan.snapshot, checked.proof, plan.rules, plan.renderPolicy);
        completed.push({ ...materialized, proof: checked.proof, renderPlan });
      } catch (error) {
        const reason = String(error);
        refusals.set(support, reason);
        rejected.push(reason);
      }
    }
    const diagnostic = session.diagnostics();
    const bounded = diagnostic.cancelled || diagnostic.retentionReached || diagnostic.state === 'bounded' || diagnostic.extraction.status === 'resource';
    const stats: SearchStats = {
      proposals: diagnostic.agenda.work,
      combinations: diagnostic.agenda.checkedTuples,
      expansions: diagnostic.extraction.stats.work,
      goals: completed.length, applications: workspace.edges.length, facts: workspace.facts.length,
      discarded: rejected.length,
      caps: [...(diagnostic.state === 'bounded' ? ['proposals' as const] : []), ...(diagnostic.extraction.status === 'resource' ? ['expansions' as const] : [])],
      pruned: [],
    };
    return {
      id: plan.id, allocatedLimits: session.limits, snapshot: plan.snapshot,
      found: completed.length ? {
        status: 'proved', ...completed[0], store: completed[0].store!, completedGoals: completed, stats,
        search: bounded || diagnostic.state === 'running' ? 'bounded' : 'exhausted',
      } : {
        status: 'not-found', reason: bounded || diagnostic.state === 'running' ? 'budget' : rejected.length ? 'presentation' : 'closure-exhausted',
        store: {}, stats,
      },
    };
  });
  const request: CompetitionRequest<Value> = {
    plans, context: options.task.context, authority: options.authority, registry: options.rules,
    renderPolicy: options.renderPolicy(owner.workspace.snapshot), limits, teaching: options.teaching,
    readValue: (_plan, claim) => options.readValue(claim), equalValues: options.equalValues,
    finalize: (plan, proof, rendering) => options.finalize(plan.snapshot, proof, rendering),
    gaps: options.gaps ?? presentationGaps,
  };
  const diagnostic = owner.diagnostics();
  const result = finalizeCompetition(request, {
    plans, context: options.task.context, attempts,
    completeObjective: createCompetitionObjective(request, plans, options.task.context),
    candidates: {
      available: plans.length, attempted: plans.length,
      completed: attempts.filter((attempt) => attempt.found.status === 'proved').length,
      capHit: diagnostic.state !== 'closed' || diagnostic.extraction.status === 'resource',
    },
  });
  const ordinary: OrdinaryFamilyDiagnostics = {
    route: 'incremental-tabled-v1', origin: 'search',
    session: { id: owner.id, turns: diagnostic.turns, revision: owner.revision, cancelled: diagnostic.cancelled },
    agenda: diagnostic.agenda, inference: owner.workspace.extensionStatistics(), storage: owner.workspace.statistics(),
    extraction: diagnostic.extraction, state: diagnostic.state, replayRejected: rejected,
  };
  return { ...result, ordinary };
}
