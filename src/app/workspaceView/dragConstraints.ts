/** What can be moved with the mouse in the scene: a map of ready constraints, one per point. */

import { vApprox, type V3 } from '../../math/vec3';
import { definitionRefs } from '../../model/definitions';
import { dragConstraintFor, type DragConstraint } from '../../model/drag';
import { circlePointFrame } from '../../model/onCircle';
import type { Vec } from '../../model/onFace';
import type { ResolvedScene, Scene } from '../../model/types';

export function buildDragConstraints(scene: Scene, resolved: ResolvedScene): ReadonlyMap<string, DragConstraint> {
  const map = new Map<string, DragConstraint>();
  const positionOf = (id: string): Vec | null => {
    const position = resolved.byId.get(id)?.position;
    return position ? vApprox(position) : null;
  };
  for (const point of scene.points) {
    const self = positionOf(point.id);
    if (!self) continue;
    if (point.def.kind === 'on-circle') {
      const circleId = point.def.circleId;
      const circle = scene.circles.find((item) => item.id === circleId);
      if (!circle) continue;
      const corners = circle.refs.map((id) => resolved.byId.get(id)?.position);
      if (corners.some((position) => !position)) continue;
      const frame = circlePointFrame(circle, corners as V3[]);
      if (typeof frame !== 'string')
        map.set(point.id, {
          kind: 'plane',
          origin: vApprox(frame.center),
          normal: vApprox(frame.normal),
        });
      continue;
    }
    const refs: Vec[] = [];
    for (const refId of definitionRefs(point.def)) {
      const at = positionOf(refId);
      if (!at) break;
      refs.push(at);
    }
    const constraint = dragConstraintFor(point.def, self, refs);
    if (constraint) map.set(point.id, constraint);
  }
  return map;
}
