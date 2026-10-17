/** Source admission and semantic capability selection happen before bounded proof search. */
import { planeFromPoints } from '../../geometry/section';
import { vEq } from '../../math/vec3';
import { immutable, planeId } from '../claim/identity';
import { resolvePoint } from '../claim/truth';
import type { ProofContext, ProofSnapshot, Triple } from '../claim/types';
import { checkedFigureSource, createFigureSnapshot, selectedDefinitionClosure } from '../rules/figureSources';
import type { SolveInput } from '../types';
import type { DistanceRecipe } from '../planning/distanceTypes';
import { remainingPointPlaneStrategies } from './remainingStrategies';
import {
  matchPointPlaneStrategy,
  pointPlaneCarriers,
  type PointPlaneArgumentPlan,
  type PointPlaneRoles,
  type PointPlaneStrategy,
} from './strategies';

export type PointPlaneScopeReason = 'method' | 'route' | 'template' | 'configuration' | 'plane-form';
type PointPlaneInputReason = 'fields' | 'geometry' | 'point-mismatch' | 'definitions' | 'replay';
export interface PreparedPointPlane {
  readonly status: 'ready';
  readonly argumentPlan: PointPlaneArgumentPlan;
  readonly snapshot: ProofSnapshot;
  readonly strategy: PointPlaneStrategy;
  readonly roles: PointPlaneRoles;
  readonly context: ProofContext;
  readonly recipe?: DistanceRecipe;
}
export interface PreparedPointPlaneTask {
  readonly status: 'ready';
  readonly context: ProofContext;
  readonly strategy: PointPlaneStrategy;
  readonly plans: readonly PreparedPointPlane[];
}
export type PointPlanePreparation =
  | PreparedPointPlaneTask
  | { readonly status: 'outside-framework'; readonly reason: PointPlaneScopeReason }
  | { readonly status: 'invalid-input'; readonly reason: PointPlaneInputReason };

/** Explicit pins stay outside until an adapter maps their mathematical carrier semantics. */
export function preparePointPlane(input: SolveInput): PointPlanePreparation {
  if (input.method && input.method !== 'synthetic' && input.method !== 'volume') return { status: 'outside-framework', reason: 'method' };
  if (input.route) return { status: 'outside-framework', reason: 'route' };
  if (input.planes?.plane) return { status: 'outside-framework', reason: 'plane-form' };
  const target = input.slots.point,
    face = input.slots.plane;
  if (target?.length !== 1 || face?.length !== 3 || Object.keys(input.unresolved ?? {}).length)
    return { status: 'invalid-input', reason: 'fields' };
  if (
    input.surfaceError ||
    new Set(face.map((point) => point.id)).size !== 3 ||
    !planeFromPoints(face[0].position, face[1].position, face[2].position)
  )
    return { status: 'invalid-input', reason: 'geometry' };
  if (!input.scene) return { status: 'outside-framework', reason: 'template' };
  // A fresh immutable copy is the authority even if a caller mutates an imported Scene in place.
  const scene = structuredClone(input.scene);
  const source = checkedFigureSource(scene);
  if (!source || source.kind === 'general-prism' || source.kind === 'general-pyramid')
    return { status: 'outside-framework', reason: 'template' };
  const selected = [...new Set([...target, ...face].map((point) => point.id))].sort();
  const closure = selectedDefinitionClosure(scene, selected);
  if (!closure) return { status: 'invalid-input', reason: 'definitions' };
  const triple = face.map((point) => point.id) as unknown as Triple;
  const strategy = matchPointPlaneStrategy(source, scene, closure, target[0].id, triple);
  // Written order changes labels, never carrier identity or strategy eligibility.
  const named = input.planeNames?.find(
    (value) =>
      value.length === 3 && new Set(value.map((point) => point.id)).size === 3 && value.every((point) => triple.includes(point.id)),
  );
  const displayOrder = (named ?? face).map((point) => point.id) as unknown as Triple;
  const method = input.method === 'volume' ? 'volume' : 'synthetic';
  const context: ProofContext = { chapter: input.chapter ?? 'perpendicularity', method, allowBeyondSyllabus: false };
  const validation = createFigureSnapshot(scene, selected, {}, {});
  // Without a native strategy a figure the snapshot cannot admit is left to the other solvers, not refused.
  if (!validation)
    return strategy ? { status: 'invalid-input', reason: 'definitions' } : { status: 'outside-framework', reason: 'configuration' };
  for (const point of [...target, ...face]) {
    const position = resolvePoint(validation, point.id);
    if (!position || !vEq(position, point.position)) return { status: 'invalid-input', reason: 'point-mismatch' };
  }
  if (!strategy) {
    const targetPlane = planeId(triple);
    const planes = { [targetPlane]: { triple, displayOrder } };
    const base = createFigureSnapshot(scene, selected, planes, {});
    if (!base) return { status: 'outside-framework', reason: 'configuration' };
    const recipes = remainingPointPlaneStrategies({
      question: { kind: 'distance-point-plane', point: target[0].id, plane: targetPlane },
      base,
      context,
    });
    const remaining: PointPlaneStrategy = { id: 'remaining-direct', base: triple };
    const plans: PreparedPointPlane[] = [];
    for (const recipe of recipes) {
      const snapshot = createFigureSnapshot(
        scene,
        [...selected, ...recipe.witnesses],
        { ...base.planes, ...recipe.planes },
        recipe.auxiliaries,
      );
      if (!snapshot) continue;
      plans.push({
        status: 'ready',
        argumentPlan: recipe.argument,
        snapshot,
        strategy: remaining,
        roles: { target: target[0].id, targetPlane },
        context,
        recipe,
      });
    }
    if (!plans.length) return { status: 'outside-framework', reason: 'configuration' };
    return immutable({ status: 'ready', context, strategy: remaining, plans });
  }
  // These box recipes already use the same volume argument for either public method.
  const identical = ['box-corner', 'box-diagonal', 'box-intercepts'].includes(strategy.id);
  const argumentPlans: readonly PointPlaneArgumentPlan[] =
    method === 'volume'
      ? strategy.id === 'tetrahedron-height'
        ? []
        : ['volume']
      : identical
        ? ['volume']
        : strategy.id === 'tetrahedron-height'
          ? ['geometry']
          : ['geometry', 'volume'];
  const plans: PreparedPointPlane[] = [];
  for (const argumentPlan of argumentPlans) {
    const proposed = pointPlaneCarriers(strategy, source, scene, closure, target[0].id, triple, displayOrder, argumentPlan);
    const snapshot = createFigureSnapshot(scene, selected, proposed.planes, proposed.auxiliaries);
    if (!snapshot) return { status: 'invalid-input', reason: 'definitions' };
    plans.push({ status: 'ready', argumentPlan, snapshot, strategy, roles: proposed.roles, context });
  }
  return immutable({ status: 'ready', context, strategy, plans });
}

/** A search failure never changes the pre-search capability domain. */
export function supportsPointPlane(input: SolveInput): boolean {
  return preparePointPlane(input).status === 'ready';
}
