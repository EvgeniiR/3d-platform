/** Exact development of two rectangular hull faces along their common edge. */
import { tr } from '../i18n/messages';
import { classifyPolygon } from '../geometry/polygonKind';
import { RAD_ONE, radAdd, radCmp, radDiv, radIsZero, radMul, radSign, radSquare, radSub, type Rad } from '../math/rad';
import { vAdd, vCross, vDot, vLen, vLenSq, vMid, vScale, vSub, type V3 } from '../math/vec3';
import { sameSet } from './definitions';
import type { FigureFace } from './figure';

export interface SurfaceRouteDef {
  kind: 'surface-route-crossing';
  firstFace: string[];
  secondFace: string[];
  from: string;
  to: string;
}

export interface SurfaceRouteGeometry {
  hinge: [string, string];
  lengthSq: Rad;
  contact: 'crossing' | 'endpoint' | 'along-edge';
}

type SurfaceRouteResult = { ok: true; position: V3; geometry: SurfaceRouteGeometry } | { ok: false; reason: string };

const arithmeticReason = () => tr('Координаты или длина маршрута не вычисляются в поддерживаемых точных числах');

export function routeRectangle(face: FigureFace): boolean {
  if (face.ids.length !== 4) return false;
  const { code } = classifyPolygon(face.positions);
  return code === 'rectangle' || code === 'square';
}

export function routeFacesAdjacent(first: FigureFace, second: FigureFace): boolean {
  const common = first.ids.filter((id) => second.ids.includes(id));
  if (common.length !== 2) return false;
  const consecutive = (face: FigureFace) => {
    const i = face.ids.indexOf(common[0]);
    const j = face.ids.indexOf(common[1]);
    return Math.abs(i - j) === 1 || Math.abs(i - j) === face.ids.length - 1;
  };
  return consecutive(first) && consecutive(second);
}

/** Starting faces with at least one adjacent rectangle on the current hull. */
export function surfaceRouteFaces(faces: readonly FigureFace[]): FigureFace[] {
  const rectangles = faces.filter(routeRectangle);
  return rectangles.filter((face) => rectangles.some((candidate) => routeFacesAdjacent(face, candidate)));
}

function inRectangle(x: Rad, alongSq: Rad, y: Rad, acrossSq: Rad): boolean {
  return radSign(x) >= 0 && radCmp(x, alongSq) <= 0 && radSign(y) >= 0 && radCmp(y, acrossSq) <= 0;
}

/** An endpoint in hinge coordinates, using dot products so incidence is checked before division or square roots. */
function developPoint(face: FigureFace, a: string, b: string, origin: V3, edge: V3, edgeSq: Rad, at: V3) {
  const index = face.ids.indexOf(a);
  const next = (index + 1) % face.ids.length;
  const previous = (index + face.ids.length - 1) % face.ids.length;
  const inward = vSub(face.positions[face.ids[next] === b ? previous : next], origin);
  const delta = vSub(at, origin);
  const along = vDot(delta, edge);
  const across = vDot(delta, inward);
  const inwardSq = vLenSq(inward);
  if (!radIsZero(vDot(vCross(edge, inward), delta)) || !inRectangle(along, edgeSq, across, inwardSq)) return null;
  return { along, across, inward };
}

export function routePointOnFace(face: FigureFace, at: V3): boolean {
  const [a, b] = face.ids;
  const origin = face.positions[0];
  const edge = vSub(face.positions[1], origin);
  try {
    return developPoint(face, a, b, origin, edge, vLenSq(edge), at) !== null;
  } catch {
    return false;
  }
}

export function developSurfaceRoute(def: SurfaceRouteDef, faces: readonly FigureFace[], from: V3, to: V3): SurfaceRouteResult {
  try {
    return develop(def, faces, from, to);
  } catch {
    return { ok: false, reason: arithmeticReason() };
  }
}

function develop(def: SurfaceRouteDef, faces: readonly FigureFace[], from: V3, to: V3): SurfaceRouteResult {
  const first = faces.find((face) => sameSet(face.ids, def.firstFace));
  const second = faces.find((face) => sameSet(face.ids, def.secondFace));
  if (!first || !second) return { ok: false, reason: tr('Нужны две грани текущего многогранника') };
  if (!routeRectangle(first) || !routeRectangle(second)) {
    return { ok: false, reason: tr('Для маршрута обе грани должны быть прямоугольниками') };
  }
  if (!routeFacesAdjacent(first, second)) return { ok: false, reason: tr('Выберите две грани с общим ребром') };
  const hinge = first.ids.filter((id) => second.ids.includes(id)) as [string, string];
  const [a, b] = hinge;
  const origin = first.positions[first.ids.indexOf(a)];
  const edge = vSub(first.positions[first.ids.indexOf(b)], origin);
  const edgeSq = vLenSq(edge);
  const p = developPoint(first, a, b, origin, edge, edgeSq, from);
  const q = developPoint(second, a, b, origin, edge, edgeSq, to);
  if (!p || !q) return { ok: false, reason: tr('Каждый конец маршрута должен лежать на своей грани') };

  // If a route starts or ends on the hinge, the whole length is a single spatial
  // segment. If both ends lie there, its midpoint is a stable representative point.
  const fromOnHinge = radIsZero(p.across);
  const toOnHinge = radIsZero(q.across);
  if (fromOnHinge || toOnHinge) {
    const alongEdge = fromOnHinge && toOnHinge;
    return {
      ok: true,
      position: alongEdge ? vMid(from, to) : fromOnHinge ? from : to,
      geometry: { hinge, lengthSq: vLenSq(vSub(to, from)), contact: alongEdge ? 'along-edge' : 'endpoint' },
    };
  }

  // Develop the faces on opposite sides of the hinge. The heights are distances from
  // the common edge. Interpolate the along-edge coordinate at height zero.
  const heightOf = (point: NonNullable<typeof p>): Rad | null => {
    const width = vLen(point.inward);
    return width !== null ? radDiv(point.across, width) : null;
  };
  const firstHeight = heightOf(p);
  const secondHeight = heightOf(q);
  if (firstHeight === null || secondHeight === null) return { ok: false, reason: arithmeticReason() };
  const totalHeight = radAdd(firstHeight, secondHeight);
  const hingeShare = radDiv(radAdd(radMul(secondHeight, p.along), radMul(firstHeight, q.along)), radMul(totalHeight, edgeSq));
  const alongLengthSq = radDiv(radSquare(radSub(q.along, p.along)), edgeSq);
  if (hingeShare === null || alongLengthSq === null) return { ok: false, reason: arithmeticReason() };
  if (radSign(hingeShare) < 0 || radCmp(hingeShare, RAD_ONE) > 0) {
    return { ok: false, reason: tr('Отрезок на развёртке не пересекает общее ребро в его пределах') };
  }
  return {
    ok: true,
    position: vAdd(origin, vScale(edge, hingeShare)),
    geometry: {
      hinge,
      lengthSq: radAdd(alongLengthSq, radSquare(totalHeight)),
      contact: 'crossing',
    },
  };
}
