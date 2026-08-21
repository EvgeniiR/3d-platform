/**
 * Circles of the scene, resolved from their definitions.
 *
 * A circle is stored as «which of the two, on which face» (`SceneCircle`); here it turns
 * into geometry — centre, plane and squared radius — the same way a derived point turns
 * into coordinates. A face that lost a vertex, or never had the circle at all, produces
 * a reason instead: the drawing shows nothing there, and the panel says why.
 *
 * The radius stays squared for the same reason as in `faceCircles`: r² is exact where r
 * is not, and the square root belongs at the border where the label is written.
 */

import { displayName } from '../math/format';
import type { Rad } from '../math/rad';
import { type V3, vCross, vIsZero, vSub } from '../math/vec3';
import { faceCircumcircle, faceIncircle } from './faceCircles';
import type { ResolvedScene, Scene, SceneCircle } from './types';

export interface ResolvedCircle {
  id: string;
  kind: SceneCircle['kind'];
  refs: string[];
  color: SceneCircle['color'];
  bold: boolean;
  /** Геометрия окружности либо null, если у этой грани её нет. */
  geometry: { center: V3; normal: V3; radiusSq: Rad } | null;
  error: string | null;
}

export function resolveCircles(scene: Scene, resolved: ResolvedScene): ResolvedCircle[] {
  return scene.circles.map((circle) => {
    const base = {
      id: circle.id,
      kind: circle.kind,
      refs: circle.refs,
      color: circle.color,
      bold: circle.bold === true,
    };

    const positions: V3[] = [];
    for (const ref of circle.refs) {
      const point = resolved.byId.get(ref);
      if (!point?.position) {
        return { ...base, geometry: null, error: `Вершина ${displayName(point?.name ?? ref)} не вычислена` };
      }
      positions.push(point.position);
    }

    const outcome = circle.kind === 'face-incircle' ? faceIncircle(positions) : faceCircumcircle(positions);
    if (!outcome.ok) return { ...base, geometry: null, error: capitalized(outcome.reason) };

    const normal = vCross(vSub(positions[1], positions[0]), vSub(positions[2], positions[0]));
    if (vIsZero(normal)) return { ...base, geometry: null, error: 'Грань вырождена' };

    return { ...base, geometry: { center: outcome.circle.center, normal, radiusSq: outcome.circle.radiusSq }, error: null };
  });
}

function capitalized(reason: string): string {
  return reason.charAt(0).toUpperCase() + reason.slice(1);
}
