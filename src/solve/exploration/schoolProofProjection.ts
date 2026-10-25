/**
 * Printed walkthrough steps of one published, independently checked ordinary school proof as guided-exploration macros.
 * A step is a macro because the proof is shown, performed and explained step by step; the step's own applications
 * stay inside it. The projection reads a finished checked proof and issues no proof or publication authority.
 */
import { factKey, immutable, stableKey } from '../claim/identity';
import { valueFreeClaim, valueFreeKey } from '../claim/valueFree';
import type { Application, Claim, EvidenceRef, ProofSnapshot, ReplayedProof, RuleBinding } from '../claim/types';
import type { ExplorationMacro, ExplorationPort, ExplorationProjection } from './model';
import { choiceTheorems } from './schoolProofTheorems';
import {
  SCHOOL_PROOF_EXPLORATION_ACTIONS,
  type SchoolProofAction,
  type SchoolProofExplorationLanguage,
  type SchoolProofGoal,
} from './schoolProofLanguage';

export type SchoolProofMacro = ExplorationMacro<SchoolProofExplorationLanguage>;
type SchoolProofProjection = ExplorationProjection<SchoolProofExplorationLanguage>;
export type SchoolProofProjectionResult = SchoolProofProjection | { readonly status: 'unsupported'; readonly reason: string };

export interface SchoolProofProjectionInput {
  readonly proof: ReplayedProof;
  readonly snapshot: ProofSnapshot;
  /** Printed step id to the applications that step owns (`SemanticProofDiagnostics.blocks`). */
  readonly blocks: Readonly<Record<string, readonly string[]>>;
  /** The published steps in reading order. */
  readonly stepIds: readonly string[];
  readonly maxMacros: number;
}

/** The ceiling of one projected proof: a longer one stays an ordinary solution. */
const MAX_APPLICATIONS = 512;

/** The binding without what an answer would reveal: the classification a goal declaration names. */
function valueFreeBinding(binding: RuleBinding): RuleBinding {
  return binding.kind === 'section.kind-goal' ? { ...binding, value: 'polygon' } : binding;
}
/** Whether a claim names the point anywhere in its fields. */
export function claimMentions(claim: Claim, point: string): boolean {
  const visit = (value: unknown): boolean =>
    value === point ||
    (Array.isArray(value) ? value.some(visit) : !!value && typeof value === 'object' && Object.values(value).some(visit));
  return visit(claim);
}
export const schoolGoalOf = (claim: Claim): SchoolProofGoal => ({ claim: valueFreeClaim(claim) });
export const schoolGoalKey = (goal: SchoolProofGoal): string => factKey(goal.claim);

/** The identity of one method choice: where it lands, which theorem and which binding of it. */
export const schoolChoiceKey = (action: SchoolProofAction): string =>
  stableKey({ target: schoolGoalKey(action.target), rule: action.rule, binding: action.binding });

interface ActionRegion {
  readonly rule: string;
  readonly binding: RuleBinding;
  readonly targets: Set<string>;
}
/** Where each theorem-with-binding concludes: the goals it produces. Figure facts are no choices. */
export function actionRegions(proof: ReplayedProof): Map<string, ActionRegion> {
  const actions = new Map<string, ActionRegion>();
  for (const app of proof.applications)
    for (const claim of app.premises.length || app.introduces.length ? app.outputs : []) {
      const binding = valueFreeBinding(app.binding),
        key = `${app.rule}|${stableKey(binding)}`;
      let region = actions.get(key);
      if (!region) actions.set(key, (region = { rule: app.rule, binding, targets: new Set() }));
      region.targets.add(valueFreeKey(claim));
    }
  return actions;
}
/**
 * The method choices a proof makes, keyed like `schoolChoiceKey`. It covers every output of every derived step, so it
 * contains the key of each choice the proof's projection offers and is cheap to compare without printing the proof.
 */
export function choiceFootprint(proof: ReplayedProof): string[] {
  return [...actionRegions(proof).values()].flatMap(({ rule, binding, targets }) =>
    [...targets].map((target) => stableKey({ target, rule, binding })),
  );
}
/** The value-free goal a proof concludes, as the projection's `rootGoal`, without printing the proof. */
export function rootGoalOf(proof: ReplayedProof): string | undefined {
  const claim = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  return claim ? schoolGoalKey(schoolGoalOf(claim)) : undefined;
}
/** Whether the proof applies this theorem with this binding to conclude this goal. */
export function performsAction(regions: ReturnType<typeof actionRegions>, action: SchoolProofAction): boolean {
  return regions.get(`${action.rule}|${stableKey(action.binding)}`)?.targets.has(schoolGoalKey(action.target)) ?? false;
}

export function projectSchoolProof(input: SchoolProofProjectionInput): SchoolProofProjectionResult {
  const unsupported = (reason: string): SchoolProofProjectionResult => ({ status: 'unsupported', reason });
  try {
    const { proof, snapshot, blocks } = input;
    if (proof.snapshot !== snapshot.id || proof.context.method !== 'synthetic') return unsupported('source-or-context');
    if (proof.applications.length > MAX_APPLICATIONS) return unsupported('projection-capacity');
    const apps = new Map<string, Application>(proof.applications.map((app) => [app.id, app]));
    if (apps.size !== proof.applications.length) return unsupported('duplicate-application');
    const port = (ref: EvidenceRef): ExplorationPort => {
      const app = apps.get(ref.app);
      const claim = app?.outputs[ref.output];
      if (!app || !claim || factKey(claim) !== ref.fact) throw Error('invalid-output-port');
      return { ref, claim };
    };
    // Figure facts need no walkthrough step: the figure itself states them. A construction is a step.
    const isFigure = (app: Application) => app.premises.length === 0 && app.introduces.length === 0;
    const givenClaims = new Map<string, Claim>();
    for (const fact of Object.values(snapshot.sources)) givenClaims.set(factKey(fact.claim), fact.claim);

    const position = new Map(proof.applications.map((app, index) => [app.id, index]));
    const order = new Map(input.stepIds.map((id, index) => [id, index]));
    const stepOf = new Map<string, number>();
    for (const [id, owned] of Object.entries(blocks)) {
      const index = order.get(id);
      for (const appId of owned) {
        const app = apps.get(appId);
        if (!app) return unsupported('block-outside-proof');
        if (isFigure(app)) continue;
        if (index === undefined) return unsupported('block-without-step');
        if (stepOf.has(appId)) return unsupported('application-in-two-steps');
        stepOf.set(appId, index);
      }
    }
    const regular = proof.applications.filter((app) => !isFigure(app));
    if (regular.some((app) => !stepOf.has(app.id))) return unsupported('unprinted-application');
    if (regular.some((app) => app.outputs.some((claim) => givenClaims.has(factKey(claim))))) return unsupported('given-rederived');
    const root = port(proof.root);
    const rootApp = apps.get(root.ref.app)!;
    if (isFigure(rootApp)) return unsupported('root-is-given');

    // Source side conditions and cross-step boundaries.
    const steps = [...new Set(stepOf.values())].sort((a, b) => a - b);
    const consumed = new Map<number, Map<string, ExplorationPort>>(),
      required = new Map<number, Map<string, ExplorationPort>>(),
      sources = new Map<number, Map<string, { readonly source: string; readonly claim: Claim }>>();
    for (const step of steps) {
      consumed.set(step, new Map());
      required.set(step, new Map());
      sources.set(step, new Map());
    }
    // A fact the proof derives in several places is Known through its earliest derivation: later ones restate it.
    const earliest = new Map<string, EvidenceRef>();
    const rank = (ref: EvidenceRef) => [stepOf.get(ref.app)!, position.get(ref.app)!, ref.output];
    const before = (a: EvidenceRef, b: EvidenceRef) => {
      const [left, right] = [rank(a), rank(b)];
      const at = left.findIndex((value, index) => value !== right[index]);
      return at >= 0 && left[at] < right[at];
    };
    for (const ref of [proof.root, ...regular.flatMap((app) => app.premises)]) {
      if (isFigure(apps.get(ref.app)!)) continue;
      const best = earliest.get(ref.fact);
      if (!best || before(ref, best)) earliest.set(ref.fact, ref);
    }
    const canonical = (ref: EvidenceRef) => earliest.get(ref.fact) ?? ref;
    const rootPort = port(canonical(proof.root));
    consumed.get(stepOf.get(rootPort.ref.app)!)!.set(`${rootPort.ref.app}.${rootPort.ref.output}`, rootPort);
    // A point the proof builds is announced by the first output of its introduction that names it. That claim is a
    // result of the step like any other, so the step can be chosen to build the point before anything mentions it.
    const constructions: Record<string, Claim> = {},
      builtAt = new Map<string, number>(),
      introducedBy = new Map<number, Set<string>>();
    for (const app of regular)
      for (const point of app.introduces) {
        const step = stepOf.get(app.id)!;
        if (builtAt.has(point) && builtAt.get(point)! <= step) continue;
        builtAt.set(point, step);
        const output = app.outputs.findIndex((claim) => claimMentions(claim, point));
        if (output < 0) {
          delete constructions[point];
          continue;
        }
        constructions[point] = app.outputs[output];
        const ref = canonical({ app: app.id, output, fact: factKey(app.outputs[output]) });
        const owner = stepOf.get(ref.app)!;
        consumed.get(owner)!.set(`${ref.app}.${ref.output}`, port(ref));
      }
    for (const [point, step] of builtAt) {
      if (!introducedBy.has(step)) introducedBy.set(step, new Set());
      introducedBy.get(step)!.add(point);
    }
    const givens = new Map<string, Claim>();
    for (const app of regular) {
      const step = stepOf.get(app.id)!;
      for (const original of app.premises) {
        const ref = canonical(original),
          premise = port(ref),
          producer = apps.get(ref.app)!;
        if (isFigure(producer)) {
          if (producer.rule === 'source.admit' && producer.binding.kind === 'source.admit') {
            const fact = snapshot.sources[producer.binding.source];
            if (!fact || factKey(fact.claim) !== factKey(premise.claim)) return unsupported('unadmitted-given');
            sources.get(step)!.set(producer.binding.source, { source: producer.binding.source, claim: fact.claim });
            givens.set(factKey(fact.claim), fact.claim);
          }
          continue;
        }
        const from = stepOf.get(producer.id)!;
        if (from > step) return unsupported('step-order');
        if (from === step) continue;
        consumed.get(from)!.set(`${ref.app}.${ref.output}`, premise);
        required.get(step)!.set(`${ref.app}.${ref.output}`, premise);
      }
    }

    const goals: Record<string, SchoolProofGoal> = {};
    const goalFor = (claim: Claim): string => {
      const goal = schoolGoalOf(claim),
        key = schoolGoalKey(goal);
      goals[key] = goal;
      return key;
    };
    const macros: SchoolProofMacro[] = [];
    for (const step of steps) {
      const produces = [...consumed.get(step)!.values()].sort(
        (a, b) => position.get(a.ref.app)! - position.get(b.ref.app)! || a.ref.output - b.ref.output,
      );
      if (!produces.length) return unsupported('step-without-conclusion');
      const requires = [...required.get(step)!.values()],
        sourceRequires = [...sources.get(step)!.values()];
      for (const premise of requires) goalFor(premise.claim);
      const seen = new Set<string>();
      for (const produced of produces) {
        const target = goalFor(produced.claim);
        if (seen.has(target)) continue;
        seen.add(target);
        const owner = apps.get(produced.ref.app)!;
        const stepApps = regular.filter((app) => stepOf.get(app.id) === step);
        const introduced = [...(introducedBy.get(step) ?? [])];
        const action: SchoolProofAction = {
          kind: 'school-step',
          rule: owner.rule,
          binding: valueFreeBinding(owner.binding),
          target: goals[target],
        };
        macros.push(
          immutable({
            semanticKey: stableKey({ target, step: produced.ref.app }),
            target,
            action,
            requires,
            ...(sourceRequires.length ? { sourceRequires } : {}),
            produces,
            applications: stepApps.map((app) => app.id),
            selectedOutput: produced.ref,
            ...(introduced.length ? { introduces: introduced } : {}),
            basis: choiceTheorems(owner, stepApps, new Set(produces.map((entry) => entry.ref.app))),
          } satisfies SchoolProofMacro),
        );
      }
    }
    if (macros.length > input.maxMacros) return unsupported('macro-budget');
    return immutable({
      status: 'projected',
      profile: SCHOOL_PROOF_EXPLORATION_ACTIONS,
      world: stableKey(proof.applications.map((app) => app.id)),
      rootGoal: goalFor(root.claim),
      rootOutput: proof.root,
      valuefreegoals: goals,
      givens: [...givens.values()],
      macros,
      ...(Object.keys(constructions).length ? { constructions } : {}),
    } satisfies SchoolProofProjection);
  } catch (error) {
    return unsupported(error instanceof Error ? error.message : 'invalid-projection');
  }
}
