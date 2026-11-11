import { tr } from '../i18n/messages';
import { radEq, radFromInt, radIsZero } from '../math/rad';
import { vAdd, vCentroid, vEq, vLenSq, vScale, vSub, vTriple, type V3 } from '../math/vec3';

export type PolyhedronCenterDefinition = 'center-of-symmetry' | 'regular-tetrahedron-center';

export type PolyhedronCenterSupport =
  { supported: true; definition: PolyhedronCenterDefinition; position: V3; label: string } | { supported: false; reason: string };

function centrallySymmetric(points: readonly V3[], center: V3): boolean {
  if (points.length < 4 || points.length % 2 !== 0) return false;
  const doubled = vScale(center, radFromInt(2));
  const used = new Set<number>();
  for (let left = 0; left < points.length; left += 1) {
    if (used.has(left)) continue;
    const right = points.findIndex((point, index) => index !== left && !used.has(index) && vEq(vAdd(points[left], point), doubled));
    if (right < 0) return false;
    used.add(left);
    used.add(right);
  }
  return used.size === points.length;
}

function regularTetrahedron(points: readonly V3[]): boolean {
  if (points.length !== 4) return false;
  const lengths = points.flatMap((point, left) =>
    points.slice(left + 1).map((other) => vLenSq(vAdd(point, vScale(other, radFromInt(-1))))),
  );
  return lengths.length === 6 && !radIsZero(lengths[0]) && lengths.every((length) => radEq(length, lengths[0]));
}

function spansThreeDimensions(points: readonly V3[]): boolean {
  if (points.length < 4) return false;
  const origin = points[0];
  for (let first = 1; first < points.length - 2; first += 1) {
    for (let second = first + 1; second < points.length - 1; second += 1) {
      for (let third = second + 1; third < points.length; third += 1) {
        if (!radIsZero(vTriple(vSub(points[first], origin), vSub(points[second], origin), vSub(points[third], origin)))) return true;
      }
    }
  }
  return false;
}

/** Recognize only classes whose phrase “polyhedron centre” is unambiguous. */
export function recognizePolyhedronCenter(points: readonly V3[]): PolyhedronCenterSupport {
  if (points.length < 4) return { supported: false, reason: tr('Сначала постройте замкнутый многогранник.') };
  if (!spansThreeDimensions(points)) {
    return { supported: false, reason: tr('Центр многогранника доступен только для объёмной замкнутой фигуры.') };
  }
  const position = vCentroid(points);
  if (centrallySymmetric(points, position)) {
    return { supported: true, definition: 'center-of-symmetry', position, label: tr('центр симметрии многогранника') };
  }
  if (regularTetrahedron(points)) {
    return {
      supported: true,
      definition: 'regular-tetrahedron-center',
      position,
      label: tr('центр правильного тетраэдра (центр вписанного и описанного шаров)'),
    };
  }
  return {
    supported: false,
    reason: tr('У этой фигуры нет единственного центра. Можно построить конкретный центр грани или центроид вершин.'),
  };
}
