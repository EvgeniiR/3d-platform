/**
 * Where a task names its faces and planes, read once into `SolveInput.planeNames`
 * (`src/solve/planeNames.ts` explains the rule). The order here is the order of precedence.
 */
import type { StatementNode } from '../app/document';
import type { Scene } from '../model/types';
import type { PlaneNaming } from '../solve/planeNames';
import { getTaskSpec, slotPlaneRef, type Pt, type SlotValue, type TaskKind } from '../solve/types';

export function planeNamingSources(
  scene: Scene,
  kind: TaskKind | null,
  slots: Readonly<Record<string, SlotValue>>,
  statement: readonly StatementNode[],
  points: readonly Pt[],
): PlaneNaming {
  const byId = new Map(points.map((point) => [point.id, point]));
  const sources: Pt[][] = [];
  const add = (ids: readonly string[]): void => {
    const named = ids.map((id) => byId.get(id));
    if (ids.length >= 3 && named.every((point) => point !== undefined)) sources.push(named as Pt[]);
  };
  for (const node of statement) {
    if (node.kind === 'reference' && node.reference.kind === 'face') add(node.reference.refs);
  }
  for (const spec of kind ? getTaskSpec(kind).slots : []) {
    // A plane given by parallelism holds the points it passes through, not a polygon's corners.
    if (!spec.plane) continue;
    const plane = slotPlaneRef(slots[spec.key]);
    if (plane && plane.form === undefined) add(plane.refs);
  }
  for (const point of scene.points) {
    if (point.def.kind === 'face-center' || point.def.kind === 'on-face') add(point.def.refs);
  }
  return sources;
}
