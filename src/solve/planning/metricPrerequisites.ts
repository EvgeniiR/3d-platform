import { constructorPrerequisites, CONSTRUCTOR_PREREQUISITE_RULES } from './constructorPrerequisites';
import { definitionExistence } from '../rules/definitionExistence';
import { planeDependencies } from '../claim/planes';
import { authoredMetricPrerequisites, AUTHORED_PREREQUISITE_RULES } from './authoredMetricPrerequisites';
/** Relevant native-source prerequisite productions; outputs of checked declarations index requests, never supplied facts. */
import { factShape } from '../claim/factShape';
import { planeAnchors } from '../claim/planes';
import { ruleAllowed } from '../claim/policy';
import { holds } from '../claim/truth';
import type { BackwardObligation, BackwardView, ClaimPattern, ProofContext, ProofSnapshot, RuleRegistry, RuleId } from '../claim/types';
import type { GenerationStage } from './generationAccounting';
import { metricGoalCapability } from './structure/metricGoalCapabilities';

const RULES: readonly RuleId[] = [
  ...CONSTRUCTOR_PREREQUISITE_RULES,
  'metric.foot-line-lengths',
  'square.centre',
  'pyramid.height-direction',
  'pyramid.stated-height',
  'incidence.definition',
  'incidence.line-in-plane',
  'perpendicular.plane-direction',
];
export const PREREQUISITE_CATALOGUE_LIMITS = Object.freeze({ work: 4096, outputs: 2048 });

export function nativeMetricPrerequisites(
  snapshot: ProofSnapshot,
  context: ProofContext,
  registry: RuleRegistry,
  limits: { readonly work: number; readonly outputs: number } = PREREQUISITE_CATALOGUE_LIMITS,
  capability = metricGoalCapability(snapshot),
  unboundedWork = false,
  sharedUsage = { work: () => 0, outputs: () => 0 },
) {
  if (!capability) return null;
  for (const value of Object.values(limits))
    if (!Number.isSafeInteger(value) || value < 0 || value > 1_000_000) throw Error('Invalid prerequisite catalogue limit');
  const available = new Map(registry.filter((rule) => ruleAllowed(rule, context)).map((rule) => [rule.id, rule]));
  const primitive: import('../claim/types').Claim[] = [];
  const declarations = new Map<string, BackwardObligation[]>();
  const sourceBundles = new Map<string, ReadonlySet<string>[]>();
  let examined = 0,
    outputs = 0,
    capHit = false;
  const spend = () => (unboundedWork || examined + sharedUsage.work() < limits.work ? (++examined, true) : ((capHit = true), false));
  const retainOutput = () => (outputs + sharedUsage.outputs() < limits.outputs ? (++outputs, true) : ((capHit = true), false));
  outer: for (const binding of [...capability.declarations, ...capability.constructions]) {
    if (!spend()) break;
    const checked = available.get(binding.kind)?.check(snapshot, binding, []);
    if (!checked) continue;
    const bundle = new Set<string>();
    for (const output of checked.outputs) {
      if (!spend()) break outer;
      if (!retainOutput()) break outer;
      primitive.push(output);
      const key = factShape(output);
      bundle.add(key);
      const bundles = sourceBundles.get(key) ?? [];
      bundles.push(bundle);
      sourceBundles.set(key, bundles);
      const rows = declarations.get(key) ?? [];
      rows.push({ binding, premises: [], conditions: [] });
      declarations.set(key, rows);
    }
  }
  const authored = capability.divisions.length
    ? authoredMetricPrerequisites(
        snapshot,
        capability,
        available,
        [...primitive, ...Object.values(snapshot.sources).map((source) => source.claim)],
        spend,
        retainOutput,
      )
    : null;
  const generation: GenerationStage = {
    id: 'metric-prerequisites',
    get examined() {
      return examined;
    },
    get generated() {
      return outputs;
    },
    get capHit() {
      return capHit;
    },
    limits: unboundedWork ? { outputs: limits.outputs } : { ...limits },
    reasons: capability.divisions.length ? { 'enrolled-authored-domain': 1 } : { 'enrolled-native-domain': 1 },
  };
  const row = (binding: BackwardObligation['binding'], premises: readonly ClaimPattern[]): BackwardObligation => ({
    binding,
    premises,
    conditions: [],
  });
  return {
    id: capability.id,
    sourceObservations: primitive as readonly import('../claim/types').Claim[],
    sourceBundles,
    // A demanded collinear share uses at most three checked two-equation rebasing steps per definition level.
    additionalDepth: 3 + capability.ancestryDepth * 3,
    generation,
    ruleIds: [
      ...RULES,
      'metric.right-triangle-altitude' as const,
      ...(authored ? AUTHORED_PREREQUISITE_RULES : []),
      ...capability.constructions.map((binding) => binding.kind),
      ...capability.declarations.map((binding) => binding.kind),
    ].filter((id) => available.has(id)),
    *expand(view: BackwardView): Iterable<BackwardObligation> {
      const { goal } = view;
      for (const obligation of constructorPrerequisites(view)) if (available.has(obligation.binding.kind)) yield obligation;
      if (authored) yield* authored(view);
      for (const construction of capability.constructions) {
        if (
          construction.kind !== 'construction.foot-line' ||
          goal.kind !== 'length-sq' ||
          !goal.segment.includes(construction.foot) ||
          ![construction.point, ...construction.line].some((point) => goal.segment.includes(point))
        )
          continue;
        if (!view.spend()) return;
        const { point, line, foot } = construction;
        const footClaim = { kind: 'foot-line' as const, point, line, foot };
        if (available.has('metric.right-triangle-altitude') && factShape(goal) === factShape({ kind: 'length-sq', segment: [point, foot] }))
          yield row({ kind: 'metric.right-triangle-altitude', at: point, a: line[0], b: line[1], foot }, [
            { kind: 'orthogonal-directions', first: [point, line[0]], second: [point, line[1]] },
            { kind: 'length-sq', segment: [point, line[0]] },
            { kind: 'length-sq', segment: [point, line[1]] },
            { kind: 'length-sq', segment: line },
            footClaim,
          ]);
        if (!available.has('metric.foot-line-lengths')) continue;
        yield row({ kind: 'metric.foot-line-lengths', point, a: line[0], b: line[1], foot }, [
          footClaim,
          { kind: 'length-sq', segment: line },
          { kind: 'length-sq', segment: [point, line[0]] },
          { kind: 'length-sq', segment: [point, line[1]] },
        ]);
      }
      // Source-specific roles are supplied by the capability provider; original checks own every conclusion.
      const figure = capability.pyramid;
      if (figure) {
        const square = figure.base as import('../claim/types').Square;
        for (const division of capability.divisions) {
          if (!view.spend()) return;
          const centre = { kind: 'centre' as const, point: division.point, square };
          if (available.has('square.centre') && goal.kind === 'centre' && factShape(goal) === factShape(centre))
            yield row({ kind: 'square.centre', square, centre: division.point }, [{ kind: 'square', cycle: square }, division]);
          if (
            available.has('pyramid.stated-height') &&
            goal.kind === 'length-sq' &&
            goal.segment.includes(figure.apex) &&
            goal.segment.includes(division.point)
          )
            yield row({ kind: 'pyramid.stated-height', apex: figure.apex, centre: division.point, base: figure.basePlane }, [centre]);
          if (
            available.has('pyramid.height-direction') &&
            goal.kind === 'line-perp-plane' &&
            goal.line.includes(figure.apex) &&
            goal.line.includes(division.point)
          )
            yield row({ kind: 'pyramid.height-direction', apex: figure.apex, centre: division.point, base: goal.plane }, [centre]);
        }
      }
      for (const declaration of declarations.get(factShape(goal)) ?? []) {
        if (!view.spend()) return;
        yield declaration;
      }
      if (goal.kind === 'on-line' || goal.kind === 'in-plane') {
        const carrier =
          goal.kind === 'on-line' ? { kind: 'line' as const, line: goal.line } : { kind: 'plane' as const, plane: goal.plane };
        const anchors = goal.kind === 'on-line' ? goal.line : planeAnchors(snapshot, goal.plane);
        if (available.has('incidence.definition') && anchors.includes(goal.point)) {
          if (!view.spend()) return;
          for (const premises of definitionExistence(
            snapshot,
            carrier.kind === 'line' ? carrier.line : planeDependencies(snapshot, carrier.plane),
            view.spend,
          ))
            yield row({ kind: 'incidence.definition', point: goal.point, carrier }, premises);
        }
      }
      // Native corner facts are primitive declarations in this grammar; re-deriving them through normals would create circular routes.
      if (goal.kind === 'orthogonal-directions' && !declarations.has(factShape(goal)) && available.has('perpendicular.plane-direction'))
        for (const [normal, line] of [
          [goal.first, goal.second],
          [goal.second, goal.first],
        ] as const)
          for (const plane of Object.keys(snapshot.planes)) {
            if (!view.spend()) return;
            const perpendicular = { kind: 'line-perp-plane' as const, line: normal, plane };
            const contained = { kind: 'line-in-plane' as const, line, plane };
            if (holds(snapshot, perpendicular) && holds(snapshot, contained))
              yield row({ kind: 'perpendicular.plane-direction', normal, line, plane }, [perpendicular, contained]);
          }
    },
  };
}
