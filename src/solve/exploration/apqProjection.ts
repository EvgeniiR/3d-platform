/** Explicit school macros over an already replayed APQ witness; never inferred from rendered stages. */
import { applicationId, canonicalLine, factKey, immutable, stableKey } from '../claim/identity';
import { ruleAllowed } from '../claim/policy';
import type { Application, Claim, EvidenceRef, LineRef, ProofSnapshot, ReplayedProof, RuleSpec, Triple } from '../claim/types';
import type { MeasureQuestion } from '../measures/types';
import { metricAffineLength, metricDivisionLength } from '../rules/elementaryMetric';
import { checkedSourceFact, FIGURE_AUTHORITY } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
import { areaEdgeScale, areaEquilateral, areaHeron } from '../rules/triangleArea';
import type { ExplorationMacro, ExplorationPort, ExplorationProjection } from './model';

/** Goal descriptions deliberately have no result value or proof/archive identity. */
export type ApqQuantity =
  { readonly kind: 'triangle-area'; readonly triangle: Triple } | { readonly kind: 'segment-length'; readonly segment: LineRef };

export type ApqMathAction =
  | { readonly kind: 'equilateral-area' | 'heron-area'; readonly triangle: Triple }
  | {
      readonly kind: 'common-height-area';
      readonly triangle: Triple;
      readonly parent: Triple;
      readonly fixed: string;
      readonly point: string;
      readonly a: string;
      readonly b: string;
    }
  | { readonly kind: 'division-length'; readonly segment: LineRef; readonly point: string; readonly a: string; readonly b: string }
  | {
      readonly kind: 'cosine-length';
      readonly segment: LineRef;
      readonly point: string;
      readonly vertex: string;
      readonly a: string;
      readonly b: string;
    };

/** Private provider data. Public session views must not expose these ports or hidden values. */
type ApqPort = ExplorationPort;
export type ApqMacro = ExplorationMacro;

export interface ApqProjectionInput {
  readonly snapshot: ProofSnapshot;
  readonly proof: ReplayedProof;
  readonly question: Extract<MeasureQuestion, { kind: 'triangle-area' }>;
}

export interface ApqProjection extends ExplorationProjection {
  readonly rootMethod: 'common-height' | 'heron';
  readonly hostGoal?: string;
  readonly hostMethod?: 'equilateral' | 'heron';
  /** Private original evidence for per-action templates; never part of a public session view. */
  readonly checked: { readonly snapshot: ProofSnapshot; readonly proof: ReplayedProof };
}

export type ApqProjectionResult = ApqProjection | { readonly status: 'unsupported'; readonly reason: string };

const LIMITS = Object.freeze({ applications: 64, sources: 128, premises: 16, outputs: 16, macros: 64 });
const RULES: ReadonlyMap<string, RuleSpec> = new Map(
  [sourceAdmit, metricDivisionLength, metricAffineLength, areaEquilateral, areaHeron, areaEdgeScale].map((rule) => [rule.id, rule]),
);
const triangle = (points: Triple): Triple => [...points].sort() as unknown as Triple;

function quantity(claim: Claim): ApqQuantity | undefined {
  if (claim.kind === 'length-sq') return { kind: 'segment-length', segment: canonicalLine(claim.segment) };
  if (claim.kind === 'triangle-area-sq') return { kind: 'triangle-area', triangle: triangle(claim.triangle) };
  return undefined;
}

/** Mathematical key only; the session also binds the original problem and candidate world. */
export function apqGoalKey(goal: ApqQuantity): string {
  return stableKey(
    goal.kind === 'segment-length'
      ? { kind: goal.kind, segment: canonicalLine(goal.segment) }
      : { kind: goal.kind, triangle: [...goal.triangle].sort() },
  );
}

function actionFor(app: Application, selected: Claim, premises: readonly ApqPort[]): ApqMathAction | undefined {
  const binding = app.binding;
  switch (binding.kind) {
    case 'area.equilateral':
    case 'area.heron':
      return selected.kind === 'triangle-area-sq'
        ? { kind: binding.kind === 'area.equilateral' ? 'equilateral-area' : 'heron-area', triangle: triangle(binding.triangle) }
        : undefined;
    case 'area.edge-scale': {
      const parent = premises[1]?.claim;
      const selectedEnd = selected.kind === 'triangle-area-sq' && selected.triangle.includes(binding.a) ? binding.a : binding.b;
      return selected.kind === 'triangle-area-sq' && parent?.kind === 'triangle-area-sq'
        ? {
            kind: 'common-height-area',
            triangle: triangle(selected.triangle),
            parent: triangle(parent.triangle),
            fixed: binding.fixed,
            point: binding.point,
            a: selectedEnd,
            b: selectedEnd === binding.a ? binding.b : binding.a,
          }
        : undefined;
    }
    case 'metric.division-length': {
      const selectedEnd = selected.kind === 'length-sq' && selected.segment.includes(binding.a) ? binding.a : binding.b;
      return selected.kind === 'length-sq'
        ? {
            kind: 'division-length',
            segment: canonicalLine(selected.segment),
            point: binding.point,
            a: selectedEnd,
            b: selectedEnd === binding.a ? binding.b : binding.a,
          }
        : undefined;
    }
    case 'metric.affine-length': {
      const [a, b] = canonicalLine([binding.a, binding.b]);
      return selected.kind === 'length-sq'
        ? {
            kind: 'cosine-length',
            segment: canonicalLine(selected.segment),
            point: binding.point,
            vertex: binding.vertex,
            a,
            b,
          }
        : undefined;
    }
    default:
      return undefined;
  }
}

/**
 * Requires a provider-owned independently replayed complete witness. The compiler additionally checks
 * finite macro schemas and exact ports; it neither grants publication nor replaces ordinary replay.
 */
export function projectApqContinuation({ snapshot, proof, question }: ApqProjectionInput): ApqProjectionResult {
  const unsupported = (reason: string): ApqProjectionResult => ({ status: 'unsupported', reason });
  try {
    if (proof.snapshot !== snapshot.id || proof.context.method !== 'synthetic' || !FIGURE_AUTHORITY.validate(snapshot))
      return unsupported('source-or-context');
    if (proof.applications.length > LIMITS.applications || Object.keys(snapshot.sources).length > LIMITS.sources)
      return unsupported('projection-capacity');
    const applications = new Map(proof.applications.map((app) => [app.id, app]));
    if (applications.size !== proof.applications.length) return unsupported('duplicate-application');
    const port = (ref: EvidenceRef): ApqPort => {
      const app = applications.get(ref.app);
      if (!app || !Number.isSafeInteger(ref.output) || ref.output < 0 || ref.output >= app.outputs.length)
        throw Error('invalid-output-port');
      const claim = app.outputs[ref.output];
      if (factKey(claim) !== ref.fact) throw Error('output-fact-mismatch');
      return { ref, claim };
    };
    const root = port(proof.root);
    const rootQuantity = quantity(root.claim);
    if (
      rootQuantity?.kind !== 'triangle-area' ||
      apqGoalKey(rootQuantity) !== apqGoalKey({ kind: 'triangle-area', triangle: question.triangle })
    )
      return unsupported('target-mismatch');

    const active = new Map<string, Set<number>>();
    const visited = new Set<string>();
    const visiting = new Set<string>();
    const ordered: Application[] = [];
    const visit = (ref: EvidenceRef) => {
      port(ref);
      const outputs = active.get(ref.app) ?? new Set<number>();
      outputs.add(ref.output);
      active.set(ref.app, outputs);
      if (visiting.has(ref.app)) throw Error('cyclic-witness');
      if (visited.has(ref.app)) return;
      const app = applications.get(ref.app)!;
      if (app.premises.length > LIMITS.premises || app.outputs.length > LIMITS.outputs) throw Error('projection-capacity');
      if (app.snapshot !== snapshot.id || app.introduces.length) throw Error('foreign-world-or-construction');
      const rule = RULES.get(app.rule);
      if (!rule || app.binding.kind !== rule.id || app.revision !== rule.revision || !ruleAllowed(rule, proof.context))
        throw Error('unsupported-rule');
      const { id, ...payload } = app;
      if (applicationId(payload) !== id) throw Error('application-identity');
      visiting.add(app.id);
      for (const premise of app.premises) visit(premise);
      const checked = rule.check(
        snapshot,
        app.binding,
        app.premises.map((ref) => port(ref).claim),
      );
      if (!checked || stableKey(checked) !== stableKey({ outputs: app.outputs, introduces: app.introduces }))
        throw Error('macro-rule-check');
      visiting.delete(app.id);
      visited.add(app.id);
      ordered.push(app);
    };
    visit(proof.root);
    if (visited.size !== applications.size) return unsupported('detached-witness-material');

    const rootApp = applications.get(proof.root.app)!;
    let rootMethod: ApqProjection['rootMethod'];
    let hostPort: ApqPort | undefined;
    let hostMethod: ApqProjection['hostMethod'];
    if (rootApp.rule === 'area.heron') {
      rootMethod = 'heron';
    } else if (rootApp.rule === 'area.edge-scale') {
      // Follow the consumed parent slot, never a same-valued area elsewhere in the proof.
      const parent = port(rootApp.premises[1]);
      const parentApp = applications.get(parent.ref.app)!;
      if (parent.claim.kind !== 'triangle-area-sq' || parentApp.rule !== 'area.edge-scale') return unsupported('unsupported-ratio-chain');
      hostPort = port(parentApp.premises[1]);
      const hostApp = applications.get(hostPort.ref.app)!;
      if (hostPort.claim.kind !== 'triangle-area-sq' || !['area.equilateral', 'area.heron'].includes(hostApp.rule))
        return unsupported('unsupported-host-area');
      hostMethod = hostApp.rule === 'area.equilateral' ? 'equilateral' : 'heron';
      rootMethod = 'common-height';
    } else return unsupported('unsupported-root-method');

    const givens = new Map<string, Claim>();
    for (const source of Object.keys(snapshot.sources).sort()) {
      const checked = checkedSourceFact(snapshot, source);
      if (!checked || stableKey(checked) !== stableKey(snapshot.sources[source])) return unsupported('source-fact-mismatch');
      givens.set(stableKey(checked.claim), checked.claim);
    }
    const goals: Record<string, ApqQuantity> = {};
    const addGoal = (claim: Claim): string | undefined => {
      const goal = quantity(claim);
      if (!goal) return undefined;
      const key = apqGoalKey(goal);
      goals[key] = goal;
      return key;
    };
    const macros: ApqMacro[] = [];
    for (const app of ordered) {
      if (app.rule === 'source.admit') {
        if (app.outputs.some((claim) => !givens.has(stableKey(claim)))) return unsupported('unadmitted-given');
        continue;
      }
      const requires = app.premises.map(port);
      const produces = [...active.get(app.id)!]
        .sort((a, b) => a - b)
        .map((output) => port({ app: app.id, output, fact: factKey(app.outputs[output]) }));
      for (const premise of requires) addGoal(premise.claim);
      for (const produced of produces) {
        const target = addGoal(produced.claim);
        const action = actionFor(app, produced.claim, requires);
        if (!target || !action) return unsupported('unsupported-macro-output');
        macros.push({
          semanticKey: stableKey({ target, action }),
          target,
          action,
          requires,
          produces,
          applications: [app.id],
          selectedOutput: produced.ref,
        });
      }
    }
    if (macros.length > LIMITS.macros) return unsupported('projection-capacity');
    const rootGoal = addGoal(root.claim)!;
    const hostGoal = hostPort ? addGoal(hostPort.claim) : undefined;
    return immutable({
      status: 'projected',
      profile: 'apq-school-macros-v1',
      world: snapshot.id,
      rootGoal,
      rootOutput: proof.root,
      rootMethod,
      ...(hostGoal && hostMethod ? { hostGoal, hostMethod } : {}),
      valuefreegoals: goals,
      givens: [...givens.values()],
      macros,
      checked: { snapshot, proof },
    });
  } catch (error) {
    return unsupported(error instanceof Error ? error.message : 'invalid-projection');
  }
}
