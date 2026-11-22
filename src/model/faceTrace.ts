import { intersectConvexFace, type Plane } from '../geometry/section';
import { tr } from '../i18n/messages';
import { radIsZero } from '../math/rad';
import { vDot, vEq, vSub, type V3 } from '../math/vec3';

export function isFaceBoundaryEdge(ids: readonly string[], a: string, b: string): boolean {
  const index = ids.indexOf(a);
  return index >= 0 && (ids[(index + 1) % ids.length] === b || ids[(index + ids.length - 1) % ids.length] === b);
}

/** Keep a named end on its original edge. Never substitute an extension or a different edge. */
export function traceEndpoint(polygon: readonly V3[], from: number, to: number, tip: number, plane: Plane): V3 | string {
  if (from < 0 || to < 0 || ((from + 1) % polygon.length !== to && (to + 1) % polygon.length !== from)) {
    return tr('Вершины больше не образуют границу выбранной грани.');
  }
  const result = intersectConvexFace(polygon, plane);
  if (result.kind === 'inexpressible') return tr('Пересечение с гранью не удаётся вычислить точно.');
  if (result.kind === 'segment') {
    const a = polygon[from];
    const b = polygon[to];
    const endpoint = result.endpoints.find(({ point, support }) => {
      if (support.kind === 'edge') {
        return (vEq(a, support.from) && vEq(b, support.to)) || (vEq(a, support.to) && vEq(b, support.from));
      }
      if (tip < 0 || !vEq(point, polygon[tip])) return false;
      const other = tip === from ? b : a;
      return !radIsZero(vDot(plane.normal, vSub(other, plane.point)));
    });
    if (endpoint) return endpoint.point;
  }
  return tr('Конец пересечения больше не лежит на исходном ребре. Постройте пересечение грани и плоскости заново.');
}
