/** One retained source agenda discovers checked proofs; bounded rival restrictions use the same engine. */
import { buildPublicationRenderPlan } from './render';
import { replayOrdinaryAcyclicProgram, searchLimits } from './replay';
import { stableKey } from './identity';
import { yieldToAllowance } from './searchAllowance';
import { DEFERRED_TOOL_RULES, rulesOfToolClass, toolClassOf } from './toolClasses';
import { createCompetitionObjective, finalizeCompetition } from './competitionPolicy';
import { type CompetitionAttempt, type CompetitionRequest, type CompetitionResult } from './competition';
import { presentationGaps } from './publicationGaps';
import type { Claim, CompletedGoal, ProofSnapshot, RenderPlan, ReplayedProof, RuleId, RuleRegistry, SearchStats } from './types';
import { FOCUSED_VARIANT, createOrdinaryFamilySession, ordinaryFamilySession, type OrdinaryFamilySession } from './ordinaryFamilySession';
import type { OrdinaryFamilyRequest } from './ordinaryFamilyTypes';
import { TEACHING_WEIGHTS, exteriorPoints, teachingEventsByRule } from './teachingQuality';
import { domainWeights } from './teachingEnrollment';
import { observePhase, observeProofEvent } from '../observation';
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
  /** What the focused search of a refused owner has done: a refusal that still moves there is not finished. */
  readonly focusedWork?: number;
}
export type OrdinaryFamilyResult<Value> = CompetitionResult<Value> & { readonly ordinary: OrdinaryFamilyDiagnostics };
export const ORDINARY_WORK = 49_152;
export const RIVAL_WORK = ORDINARY_WORK / 2;
/** What the repairs of a first proof may spend in all, beside the rivals' allowance: taken from it, they cost the rivals better proofs than they find. */
export const REPAIR_WORK = RIVAL_WORK / 2;
const PRESENTATION_PATIENCE = 256;
/** The cheap first look at the omission that carries the most teaching work: a rival of that kind either proves within this or is not worth more. */
const PROBE_WORK = 4096;
/** The work a repair gets on its first look; what is left of the repairs' allowance then goes to those still open, up to `PROBE_WORK` each. */
const REPAIR_FIRST_LOOK = 1536;
/** What a deep repair may reach on a last look of its own, beside the repairs' allowance: it rebuilds what a tool or an exterior point gave in one step. */
const DEEP_REPAIR_WORK = 2 * PROBE_WORK;
/** How many times a deep repair that proves may go on without the rules it added: each round is short, and a detour rarely has more layers. */
const DEEP_REPAIR_ROUNDS = 3;
/**
 * What an argument's session has already been given. A reused session keeps its frontier, so its search allowance is
 * counted from the session's whole life: a repeated solve of the same input is bounded as the first one was and selects
 * the same proof, however many times it is asked, and a search handed back by a clock goes on where it stopped. `settledUnder`
 * holds the limits under which a search ended by its own rule: asked again under them it does no further work, and wider limits reopen it.
 */
const spent = new WeakMap<
  OrdinaryFamilySession,
  { dispatches: number; unpresentableAt: number; published: number; settledUnder?: string }
>();
/** The repairs of an owner's first proof. They are not retained as sessions, so a repeated solve reads them here and selects what the first one did. */
const repaired = new WeakMap<OrdinaryFamilySession, readonly OrdinaryArgument[]>();
interface OrdinaryArgument {
  readonly id: string;
  readonly session: OrdinaryFamilySession;
  readonly rules: OrdinaryFamilyRequest<unknown>['rules'];
}

export function solveOrdinaryFamily<Value>(options: OrdinaryFamilyRequest<Value>): OrdinaryFamilyResult<Value> {
  return observePhase('search', () => solveOrdinary(options));
}

function solveOrdinary<Value>(options: OrdinaryFamilyRequest<Value>): OrdinaryFamilyResult<Value> {
  const limits = searchLimits({ ...options.limits, proposals: options.limits?.proposals ?? ORDINARY_WORK });
  const acceptsRoot = (claim: Claim) => options.readValue(claim) !== null;
  const owner: OrdinaryArgument = {
    id: options.task.owner,
    rules: options.rules,
    session: ordinaryFamilySession({ ...options, limits, acceptsRoot }),
  };
  const published: Published = { refusals: new WeakMap(), completions: new WeakMap(), finalized: new WeakMap() };
  const rivalAllowance = () => (limits.proposals === ORDINARY_WORK ? RIVAL_WORK : Math.ceil(limits.proposals / 2));
  const without = (forbidden: ReadonlySet<RuleId>) => {
    const rules = options.rules.filter((rule) => !forbidden.has(rule.id));
    return { rules, stableChecks: options.stableChecks?.filter((check) => rules.some((rule) => rule.check === check)) };
  };
  /** A refused owner runs no rivals, so their allowance and what it left unspent go to one search in the focused order; a proof it finds is the argument. */
  let focusedRejected: readonly string[] = [];
  let focusedWork = 0;
  const focusedSearch = () => {
    const allowance = rivalAllowance() + Math.max(0, limits.proposals - owner.session.progress().agendaWork);
    const session = ordinaryFamilySession({
      ...options,
      limits: { ...limits, proposals: allowance },
      acceptsRoot,
      variant: FOCUSED_VARIANT,
      allowance,
    });
    const focused = { id: `${options.task.owner}.${FOCUSED_VARIANT}`, session, rules: options.rules };
    const result = quick(focused, allowance, true);
    if (result.status !== 'proved') {
      focusedRejected = result.replayRejected;
      focusedWork = session.progress().work;
      return undefined;
    }
    // A proof that applies a tool meets a tool-free rival in what is left. A fresh search would not fit, so it starts from the checked facts.
    const left = allowance - spent.get(session)!.dispatches;
    if (left <= 0 || !result.proof.applications.some(({ rule }) => DEFERRED_TOOL_RULES.has(rule))) return result;
    const restricted = without(DEFERRED_TOOL_RULES);
    const variant = `${FOCUSED_VARIANT}.structural`;
    const rival = {
      id: `${options.task.owner}.${variant}`,
      rules: restricted.rules,
      session: ordinaryFamilySession({
        ...options,
        ...restricted,
        limits: { ...limits, proposals: left },
        acceptsRoot,
        variant,
        allowance: left,
        seed: session.workspace,
      }),
    };
    return quick(rival, left).status === 'proved' ? publish([focused, rival]) : result;
  };
  const publish = (arguments_: readonly OrdinaryArgument[]) => publishOrdinaryFamily(options, arguments_, published);
  /** The search for a first proof may be handed back between blocks (`yields`); what follows a proof has no answer to give until it ends. */
  const quick = (argument: OrdinaryArgument, share = Infinity, yields = false) => {
    const session = argument.session;
    let found = publish([argument]);
    const earlier = spent.get(session);
    let dispatches = earlier?.dispatches ?? 0,
      published = earlier?.published ?? session.supports.length;
    const profile = stableKey(limits);
    let settled = earlier?.settledUnder === profile;
    // A method-ineligible proof does not start the printer's waiting allowance.
    const hasPresentableCandidate = (result: OrdinaryPublication<Value>) =>
      result.attempts.some((attempt) => attempt.found.status === 'proved');
    let unpresentableAt = earlier?.unpresentableAt ?? (found.status !== 'proved' && hasPresentableCandidate(found) ? 0 : -1);
    const ceiling = Math.min(share, limits.expansions + limits.proposals);
    const keep = () => spent.set(session, { dispatches, unpresentableAt, published, ...(settled ? { settledUnder: profile } : {}) });
    while (!settled && found.status !== 'proved' && dispatches < ceiling) {
      keep();
      if (yields) yieldToAllowance();
      const before = session.progress();
      const diagnostic = session.advance(Math.max(1, Math.min(64, ceiling - dispatches)));
      dispatches += diagnostic.work - before.work;
      if (
        diagnostic.revision === before.revision &&
        diagnostic.agendaWork === before.agendaWork &&
        diagnostic.extractionWork === before.extractionWork
      )
        settled = true;
      else {
        if (session.supports.length > published) {
          published = session.supports.length;
          found = publish([argument]);
          if (found.status !== 'proved') {
            if (!hasPresentableCandidate(found)) unpresentableAt = -1;
            else if (unpresentableAt < 0) unpresentableAt = dispatches;
          }
        }
        settled =
          (unpresentableAt >= 0 && dispatches - unpresentableAt >= PRESENTATION_PATIENCE && diagnostic.toolHolds > 0) ||
          diagnostic.extraction === 'resource' ||
          (diagnostic.state !== 'running' && diagnostic.extraction === 'exhausted');
      }
    }
    keep();
    return found.status === 'proved' ? found : publish([argument]);
  };
  const first = quick(owner, Infinity, true);
  if (first.status !== 'proved') {
    if (first.reason !== 'budget') return withOrdinaryDiagnostics(first);
    // A refusal for budget may hide a proof that replay rejected: its diagnostics keep what either search had rejected.
    const focused = focusedSearch();
    return focused ? withOrdinaryDiagnostics(focused) : withOrdinaryDiagnostics(first, focusedWork, focusedRejected);
  }

  // Different approaches forbid a proved reduction or lemma, never prescribe a figure/task recipe.
  const byId = new Map(first.proof.applications.map((application) => [application.id, application]));
  const root = byId.get(first.proof.root.app);
  const reducing = (id: RuleId) => {
    const rule = options.rules.find((rule) => rule.id === id);
    return !!rule && rule.family !== 'definition' && rule.cost > 0;
  };
  const reductions = first.proof.applications.filter((application) => reducing(application.rule));
  const rootReduction = root && reductions.find((application) => application.id === root.id);
  const main = rootReduction ?? reductions.at(-1);
  const reduced = reductions.map((application) => application.rule);
  /**
   * Repairs of the first proof, in looks so that a repair that cannot finish does not take the work of the next. A repair that
   * proves ends; a rule that a no longer proof already avoids needs no repair of its own.
   */
  const repairs = () => {
    const proved: OrdinaryArgument[] = [],
      open = new Map<string, { readonly argument: OrdinaryArgument; spent: number; closed: boolean }>(),
      avoided = new Set<RuleId>();
    const teaching = options.teaching;
    const exteriorPriced = (teaching?.weights ?? (teaching && domainWeights(teaching.domain)) ?? TEACHING_WEIGHTS).exterior > 0;
    const exterior = new Set(exteriorPriced ? exteriorPoints(first.snapshot, first.proof) : []);
    const builders = first.proof.applications
      .filter((application) => application.introduces.some((point) => exterior.has(point)))
      .map(({ rule }) => rule);
    const plan = [...repairPlan(first.proof, reduced, builders)];
    let left = limits.proposals === ORDINARY_WORK ? REPAIR_WORK : Math.ceil(rivalAllowance() / 2);
    for (const look of [REPAIR_FIRST_LOOK, PROBE_WORK, DEEP_REPAIR_WORK])
      for (const restriction of plan) {
        const [single] = restriction.forbidden.size === 1 ? restriction.forbidden : [];
        const last = look === DEEP_REPAIR_WORK;
        // A later round waits for the last look too, so that it takes no work from the first proof's own repairs.
        if ((last ? !restriction.deep : left <= 0 || restriction.round) || (single && avoided.has(single))) continue;
        let repair = open.get(restriction.id);
        if (repair?.closed) continue;
        if (!repair) {
          const variant = `${FOCUSED_VARIANT}.${restriction.id}`;
          const restricted = without(restriction.forbidden);
          // The figure's own producers do not run again: what they found is in the seed, and without them a repair costs what it repairs.
          const session = createOrdinaryFamilySession({
            ...options,
            ...restricted,
            discoveryProducers: [],
            limits: { ...limits, proposals: DEEP_REPAIR_WORK },
            acceptsRoot,
            variant,
            ...(restriction.deep ? { repair: true as const } : {}),
            allowance: DEEP_REPAIR_WORK,
            seed: owner.session.workspace,
          });
          repair = {
            argument: { id: `${options.task.owner}.${restriction.id}.repair`, session, rules: restricted.rules },
            spent: 0,
            closed: false,
          };
          open.set(restriction.id, repair);
        }
        const session = repair.argument.session;
        // The tool-free repair is the one worth the most, so it does not wait for the second look.
        const ceiling = last ? look : Math.min(single ? look : PROBE_WORK, repair.spent + left);
        const before = repair.spent;
        while (!session.supports.length && !repair.closed && repair.spent < ceiling) {
          const start = session.progress();
          const end = session.advance(Math.max(1, Math.min(64, ceiling - repair.spent)));
          repair.spent += end.work - start.work;
          repair.closed =
            (end.work === start.work && end.revision === start.revision) ||
            end.extraction === 'resource' ||
            (end.state !== 'running' && end.extraction === 'exhausted');
        }
        left -= repair.spent - before;
        if (!session.supports.length) continue;
        repair.closed = true;
        proved.push(repair.argument);
        const { candidate, store } = observePhase('candidate-store', () => session.workspace.materialize(session.supports[0]));
        const kept = new Set(candidate.applications.map((id) => store[id].rule));
        // What a deep repair put in the place of the omission may be a detour of its own, so the next round omits that too.
        const round = restriction.round ?? 0;
        const detour = [...kept].filter((id) => !reduced.includes(id) && reducing(id));
        if (restriction.deep && detour.length && round < DEEP_REPAIR_ROUNDS)
          plan.push({
            id: `${restriction.id}.${round + 1}`,
            forbidden: new Set([...restriction.forbidden, ...detour]),
            deep: true,
            round: round + 1,
          });
        if (candidate.applications.length > first.proof.applications.length) continue;
        for (const rule of reduced) if (!kept.has(rule)) avoided.add(rule);
      }
    return proved;
  };
  // Current labels and definitions rebind on a kept repair as they do on the owner.
  if (!repaired.get(owner.session)?.every(({ session }) => session.refreshSource(options.task.source)))
    repaired.set(owner.session, repairs());
  const arguments_: OrdinaryArgument[] = [owner, ...repaired.get(owner.session)!];
  let remaining = rivalAllowance();
  const plan = rivalPlan(options.rules, first.snapshot, first.proof, reduced, main?.rule, owner.session.progress().work);
  for (let at = 0; at < plan.length && remaining > 0; at++) {
    const { restriction, structureFirst } = plan[at];
    const share = rivalShare(plan, at, remaining);
    const restricted = without(restriction.forbidden);
    const session = ordinaryFamilySession({
      ...options,
      ...restricted,
      limits: { ...limits, proposals: share },
      acceptsRoot,
      variant: restriction.id,
      allowance: share,
      ...(structureFirst === undefined ? {} : { structureFirst }),
    });
    const rival = { id: `${options.task.owner}.${restriction.id}`, session, rules: restricted.rules };
    const result = quick(rival, share);
    remaining -= spent.get(session)!.dispatches;
    if (result.status === 'proved') arguments_.push(rival);
  }
  return withOrdinaryDiagnostics(arguments_.length === 1 ? first : publish(arguments_));
}

/** What the rival at `at` may spend of `remaining`: the structural one and the first deep omission all, a probe its small allowance, the others equal parts. */
export function rivalShare(plan: readonly RivalEntry[], at: number, remaining: number): number {
  const { restriction, probe } = plan[at];
  if (restriction.id === 'structural' || (!probe && plan.slice(0, at).every((entry) => entry.probe))) return remaining;
  if (probe) return Math.min(PROBE_WORK, remaining);
  return Math.ceil(remaining / plan.slice(at).filter((entry) => !entry.probe).length);
}
export interface RivalEntry {
  readonly restriction: RivalRestriction;
  readonly probe: boolean;
  /** The head start of structural alternatives the rival's search gives general-purpose tools; zero admits the tools the restriction leaves at once. */
  readonly structureFirst?: number;
}
interface RivalRestriction {
  readonly id: string;
  readonly forbidden: ReadonlySet<RuleId>;
}
/**
 * The rivals of a first proof, in the order they run. A first proof that applies a general-purpose tool meets the structural
 * rival first, which takes the whole allowance: the tool-free argument it looks for is the deepest search there is. Then one
 * rival per tool class that the proof applied runs without that class and with the remaining tools admitted at once
 * (`structureFirst` 0), because a cheaper route can be another tool that the structural head start would hold back. Otherwise:
 * - two probes, when the first proof was cheap: the omission of a rule that carries teaching work of it (the objective that rates
 *   the rivals already counts that work), chosen once among those whose results the fewest later steps read and once among those
 *   that most other rules could replace, each with a small allowance of its own;
 * - the omission of the rule that the most other rules could replace (declared output kinds), the deep omission: its alternative
 *   may be a tool, so it admits the tools at once and takes the whole allowance;
 * - the omission of the root's own reduction, unless the two probes ran.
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
): readonly RivalEntry[] {
  const tools = reduced.filter((rule) => DEFERRED_TOOL_RULES.has(rule));
  if (tools.length)
    return [
      { restriction: { id: 'structural', forbidden: DEFERRED_TOOL_RULES }, probe: false },
      ...[...new Set(tools.map((rule) => toolClassOf(rule)!))].sort().map((tool) => ({
        restriction: { id: `without:${tool}`, forbidden: rulesOfToolClass(tool) },
        probe: false,
        structureFirst: 0,
      })),
    ];
  const alternatives = (id: RuleId) => {
    const kinds = rules.find((rule) => rule.id === id)?.theorem?.outputKinds;
    return kinds
      ? rules.filter(
          (rule) =>
            rule.id !== id &&
            rule.family !== 'definition' &&
            rule.cost > 0 &&
            rule.theorem?.outputKinds?.some((kind) => kinds.includes(kind)),
        ).length
      : 1;
  };
  const carried = teachingEventsByRule(snapshot, proof, rules);
  const others = [...new Set(reduced)].filter((rule) => rule !== main);
  const omission = (rule: RuleId, probe: boolean, structureFirst?: number): RivalEntry => ({
    restriction: { id: `without:${rule}`, forbidden: new Set([rule]) as ReadonlySet<RuleId> },
    probe,
    ...(structureFirst === undefined ? {} : { structureFirst }),
  });
  const byAlternatives = others
    .filter((rule) => alternatives(rule) > 0)
    .sort((a, b) => alternatives(b) - alternatives(a) || a.localeCompare(b));
  const replaceable = byAlternatives[0];
  const dependents = dependentsByRule(proof);
  const reach = (rule: RuleId) => dependents.get(rule) || Number.MAX_SAFE_INTEGER;
  const worked = others.filter((rule) => rule !== replaceable && (carried.get(rule) ?? 0) > 0 && alternatives(rule) > 0);
  const byWork = (tie: (a: RuleId, b: RuleId) => number) =>
    [...worked].sort((a, b) => (carried.get(b) ?? 0) - (carried.get(a) ?? 0) || tie(a, b) || a.localeCompare(b));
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
    ...(replaceable ? [omission(replaceable, false, 0)] : []),
    ...(main && alternatives(main) > 0 && probes.length < 2 ? [omission(main, false)] : []),
  ];
}

export interface RepairRestriction extends RivalRestriction {
  /** The repair goes on past the others, on a last look of its own, and asks the theorems' `repairRoles`; a repair of one rule keeps the order that gives it the first proof's route around that rule. */
  readonly deep?: true;
  /** How many deep repairs before it each omitted what the one before added. */
  readonly round?: number;
}
/**
 * The repairs of a first proof, in the order they run. A repair omits what the proof relies on and keeps the rest: it starts from the
 * checked applications of the first search that do not depend on the omission, in the focused order, so it spends its work on the
 * place it cut out and costs a fraction of a rival, which rebuilds the closure. A rule that built a point outside the figure (`builders`)
 * goes first, then the tool-free repair when the proof applies a tool: these two are deep, because the rest of the proof leans on what
 * they gave. Then one per rule, the rules applied fewest times first (a detour rather than a foundation), and among them the one whose
 * results the fewest later steps read.
 */
export function repairPlan(
  proof: ReplayedProof,
  reduced: readonly RuleId[],
  builders: readonly RuleId[] = [],
): readonly RepairRestriction[] {
  const applied = (rule: RuleId) => reduced.filter((other) => other === rule).length;
  const reach = dependentsByRule(proof);
  const rules = [...new Set(reduced)].sort(
    (a, b) => applied(a) - applied(b) || (reach.get(a) ?? 0) - (reach.get(b) ?? 0) || a.localeCompare(b),
  );
  const omission = (rule: RuleId) => ({ id: `without:${rule}`, forbidden: new Set([rule]) as ReadonlySet<RuleId> });
  return [
    ...[...new Set(builders)].filter((rule) => !rules.includes(rule)).map((rule) => ({ ...omission(rule), deep: true as const })),
    ...(rules.some((rule) => DEFERRED_TOOL_RULES.has(rule))
      ? [{ id: 'structural', forbidden: DEFERRED_TOOL_RULES, deep: true as const }]
      : []),
    ...rules.map(omission),
  ];
}

/** For each rule of a proof, the most later applications that transitively read the results of one of its applications. */
export function dependentsByRule(proof: ReplayedProof): ReadonlyMap<RuleId, number> {
  const readers = new Map<string, string[]>();
  for (const app of proof.applications)
    for (const premise of app.premises) readers.set(premise.app, [...(readers.get(premise.app) ?? []), app.id]);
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

/**
 * Publication caches concrete proofs and plans for each support in its current source snapshot. An authenticated source extension
 * retains supports but changes concrete application identities, so a completion or refusal belongs to the snapshot that produced it.
 */
interface Published {
  readonly refusals: WeakMap<object, { readonly snapshot: ProofSnapshot['id']; readonly reason: string }>;
  readonly completions: WeakMap<object, CompletedGoal<RenderPlan>>;
  readonly finalized: WeakMap<ReplayedProof, { readonly rendering: RenderPlan; readonly value: unknown }>;
}

type OrdinaryPublication<Value> = CompetitionResult<Value> & {
  readonly owner: OrdinaryFamilySession;
  readonly replayRejected: readonly string[];
};

function withOrdinaryDiagnostics<Value>(
  { owner, replayRejected, ...result }: OrdinaryPublication<Value>,
  focusedWork?: number,
  focusedRejected: readonly string[] = [],
): OrdinaryFamilyResult<Value> {
  const diagnostic = owner.diagnostics();
  return {
    ...result,
    ordinary: {
      route: 'incremental-tabled-v1',
      origin: 'search',
      session: { id: owner.id, turns: diagnostic.turns, revision: diagnostic.revision, cancelled: diagnostic.cancelled },
      agenda: diagnostic.agenda,
      inference: diagnostic.inference,
      storage: diagnostic.storage,
      extraction: diagnostic.extraction,
      state: diagnostic.state,
      replayRejected: [...replayRejected, ...focusedRejected],
      ...(focusedWork === undefined ? {} : { focusedWork }),
    },
  };
}

function publishOrdinaryFamily<Value>(
  options: OrdinaryFamilyRequest<Value>,
  arguments_: readonly OrdinaryArgument[],
  { refusals, completions, finalized }: Published,
): OrdinaryPublication<Value> {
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
    const session = argument.session,
      workspace = session.workspace,
      plan = plans[index];
    const beforeRejections = rejected.length;
    const completed: CompletedGoal<RenderPlan>[] = [];
    for (const support of session.supports) {
      const known = refusals.get(support);
      if (known?.snapshot === plan.snapshot.id) {
        rejected.push(known.reason);
        continue;
      }
      const completedBefore = completions.get(support);
      if (completedBefore?.proof.snapshot === plan.snapshot.id) {
        completed.push(completedBefore);
        continue;
      }
      try {
        const materialized = observePhase('candidate-store', () => workspace.materialize(support));
        // The whole registry prices a rival's proof, as it does at the final replay: a compound rule charges the techniques it stands for, and a rival may omit one.
        const proof = observePhase('candidate-verification', () => {
          const checked = replayOrdinaryAcyclicProgram(
            plan.snapshot,
            materialized.candidate,
            materialized.store,
            options.rules,
            limits,
            options.authority,
            {
              context: options.task.context,
              goalPolicy: plan.goalPolicy,
            },
          );
          if (!checked.ok) throw Error(checked.error);
          const { proof } = checked;
          const root = proof.applications.find((application) => application.id === proof.root.app)?.outputs[proof.root.output];
          if (!root || !plan.goal(root)) throw Error('Wrong incremental goal');
          return proof;
        });
        observeProofEvent('first-checked-goal');
        const renderPlan = observePhase('presentation', () =>
          buildPublicationRenderPlan(plan.snapshot, proof, options.rules, plan.renderPolicy),
        );
        const goal = { ...materialized, proof, renderPlan };
        completions.set(support, goal);
        completed.push(goal);
      } catch (error) {
        const reason = String(error);
        refusals.set(support, { snapshot: plan.snapshot.id, reason });
        rejected.push(reason);
      }
    }
    const discarded = rejected.length - beforeRejections;
    const progress = session.progress();
    const bounded = session.cancelled || progress.retentionReached || progress.state === 'bounded' || progress.extraction === 'resource';
    const stats: SearchStats = {
      proposals: progress.agendaWork,
      combinations: progress.checkedTuples,
      expansions: progress.extractionWork,
      goals: completed.length,
      applications: workspace.edgeCount,
      facts: workspace.factCount,
      discarded,
      caps: [
        ...(progress.state === 'bounded' ? ['proposals' as const] : []),
        ...(progress.extraction === 'resource' ? ['expansions' as const] : []),
      ],
      pruned: [],
    };
    return {
      id: plan.id,
      allocatedLimits: session.limits,
      snapshot: plan.snapshot,
      found: completed.length
        ? {
            status: 'proved',
            ...completed[0],
            store: completed[0].store!,
            completedGoals: completed,
            stats,
            search: bounded || progress.state === 'running' ? 'bounded' : 'exhausted',
          }
        : {
            status: 'not-found',
            reason: bounded || progress.state === 'running' ? 'budget' : discarded ? 'presentation' : 'closure-exhausted',
            store: {},
            stats,
          },
    };
  });
  const request: CompetitionRequest<Value> = {
    plans,
    context: options.task.context,
    authority: options.authority,
    registry: options.rules,
    renderPolicy: options.renderPolicy(owner.workspace.snapshot),
    limits,
    teaching: options.teaching,
    readValue: (_plan, claim) => options.readValue(claim),
    equalValues: options.equalValues,
    finalize: (plan, proof, rendering) => {
      const known = finalized.get(proof);
      if (known && known.rendering === rendering) return known.value as Value;
      const value = options.finalize(plan.snapshot, proof, rendering);
      finalized.set(proof, { rendering, value });
      return value;
    },
    gaps: options.gaps ?? presentationGaps,
  };
  const progress = owner.progress();
  const result = finalizeCompetition(request, {
    plans,
    context: options.task.context,
    attempts,
    completeObjective: createCompetitionObjective(request, plans, options.task.context),
    candidates: {
      available: plans.length,
      attempted: plans.length,
      completed: attempts.filter((attempt) => attempt.found.status === 'proved').length,
      capHit: progress.state !== 'closed' || progress.extraction === 'resource',
    },
  });
  return { ...result, owner, replayRejected: rejected };
}
