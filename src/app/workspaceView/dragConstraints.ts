/** What can be moved with the mouse in the scene: a map of ready constraints, one per point. */

import { vApprox } from '../../math/vec3';
import { resolvedCirclePositions } from '../../model/circles';
import { definitionRefs } from '../../model/definitions';
import { dragConstraintFor, type DragConstraint } from '../../model/drag';
import { circleFrameLookup } from '../../model/onCircle';
import type { Vec } from '../../model/onFace';
import type { ResolvedScene, Scene } from '../../model/types';

export function buildDragConstraints(scene: Scene, resolved: ResolvedScene): ReadonlyMap<string, DragConstraint> {
  const map = new Map<string, DragConstraint>();
  const positionOf = (id: string): Vec | null => {
    const position = resolved.byId.get(id)?.position;
    return position ? vApprox(position) : null;
  };
  const frameOf = circleFrameLookup(scene, resolvedCirclePositions(resolved));
  for (const point of scene.points) {
    const self = positionOf(point.id);
    if (!self) continue;
    if (point.def.kind === 'on-circle') {
      const frame = frameOf(point.def.circleId);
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

/** Which ways the points that can be moved travel: freely (the choice of horizontal or vertical is theirs), along a plane, along a line. */
export interface MoveFreedom {
  free: boolean;
  plane: boolean;
  line: boolean;
}

export function moveFreedom(draggable: ReadonlyMap<string, DragConstraint>): MoveFreedom {
  const kinds = new Set([...draggable.values()].map((constraint) => constraint.kind));
  return { free: kinds.has('space'), plane: kinds.has('plane'), line: kinds.has('line') };
}
