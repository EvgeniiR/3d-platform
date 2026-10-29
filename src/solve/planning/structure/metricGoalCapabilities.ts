/** Shared metric definition inventory and the existing finite native constructor profile. */
import { freezeSnapshot, planeId } from '../../claim/identity';
import { figureVertices } from '../../claim/sectionTruth';
import type { Claim, LineRef, ProofSnapshot, RuleBinding } from '../../claim/types';
import { figureCapabilities } from '../../rules/figureCapabilities';
import { figureStructure } from './figureStructure';
import type { Scene } from '../../../model/types';
import { authoredDivision, createFigureSnapshot, selectedDefinitionClosure } from '../../rules/figureSources';
import { metricSourceCapabilities, type MetricSourceDomainLimits } from './metricSourceCapabilities';

export interface MetricGoalCapability {
  readonly id: string;
  readonly declarations: readonly RuleBinding[];
  readonly constructions: readonly RuleBinding[];
  readonly divisions: readonly Extract<Claim, { kind: 'division' }>[];
  readonly carrierGroups: readonly { readonly line: LineRef; readonly points: readonly string[] }[];
  readonly ancestryDepth: number;
  readonly pyramid?: { readonly apex: string; readonly base: import('../../claim/types').Square; readonly basePlane: string };
}

/** Shared selected-definition inventory; enrollment supplies no mathematical premise. */
export function inspectMetricGoalCapability(
  snapshot: Pick<ProofSnapshot, 'figure' | 'points'>,
  limits: Partial<MetricSourceDomainLimits> = {},
  unboundedWork = false,
) {
  const inspected = metricSourceCapabilities(snapshot, limits, unboundedWork);
  return {
    ...inspected,
    generation: { ...inspected.generation, id: 'metric-definition-domain' },
  };
}

/** Observe supported definition resources even when exact snapshot realization stops first. */
export function inspectSelectedMetricDefinitionClosure(scene: Scene, selected: readonly string[]) {
  const closure = selectedDefinitionClosure(scene, selected);
  if (!closure) return null;
  const native = createFigureSnapshot(scene, [], {}, {});
  if (!native) return null;
  const points = { ...native.points };
  for (const point of closure) {
    if (points[point]) continue;
    const division = authoredDivision(scene, closure, point);
    if (!division) return null;
    points[point] = { origin: 'given', definition: { kind: 'division', ...division } };
  }
  return inspectMetricGoalCapability({ figure: native.figure, points });
}

/** Existing finite native construction provider; authored source admission is independent. */
export function nativeMetricConstructionProfile(snapshot: ProofSnapshot): boolean {
  const figure = figureCapabilities(snapshot.figure);
  if (!figure || figureVertices(figure).length > 8) return false;
  return (
    (figure.kind === 'box' && figure.mode === 'edges') ||
    (figure.kind === 'regular-prism' && figure.bottom.length === 3) ||
    snapshot.figure?.kind === 'regular-tetrahedron' ||
    (figure.kind === 'regular-pyramid' && figure.base.length === 4 && figure.mode === 'side-height')
  );
}

export function metricGoalCapability(snapshot: ProofSnapshot): MetricGoalCapability | null {
  return inspectMetricGoalCapability(snapshot).capability;
}

/** Semantic carriers over admitted native faces; no points, memberships or perpendiculars are asserted here. */
export function declareMetricPrerequisitePlanes(snapshot: ProofSnapshot): ProofSnapshot {
  if (!metricGoalCapability(snapshot)) return snapshot;
  const planes = { ...snapshot.planes };
  for (const cycle of figureStructure(snapshot.figure!).faces) {
    const triple = [cycle[0], cycle[1], cycle[2]] as const;
    const id = planeId(triple);
    planes[id] ??= { triple };
  }
  const { id: _id, ...data } = snapshot;
  return freezeSnapshot({ ...data, planes });
}
