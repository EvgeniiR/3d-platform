/** Exact witnesses for the bounded convex square-bipyramid criterion. */
import { radEq, radIsZero, radSign } from '../math/rad';
import { vCross, vDot, vEq, vIsZero, vLenSq, vMid, vSub, type V3 } from '../math/vec3';

export function squarePolarFrame(equator: readonly V3[], poles: readonly V3[], centre: V3): boolean {
  if (equator.length !== 4 || poles.length !== 2) return false;
  const [a, b, c, d] = equator,
    u = vSub(b, a),
    v = vSub(d, a),
    normal = vCross(u, v);
  if (vIsZero(normal) || !vEq(vMid(a, c), centre) || !vEq(vMid(b, d), centre) || !radEq(vLenSq(u), vLenSq(v)) || !radIsZero(vDot(u, v)))
    return false;
  // The polar segment meets the strict interior at the square's centre. Both poles lie
  // on its normal, strictly on opposite sides; symmetry of their heights is not assumed.
  const offsets = poles.map((p) => vSub(p, centre));
  return (
    offsets.every((w) => radIsZero(vDot(w, u)) && radIsZero(vDot(w, v))) &&
    radSign(vDot(offsets[0], normal)) * radSign(vDot(offsets[1], normal)) === -1
  );
}

export function squareBipyramidFaces<T>(equator: readonly T[], poles: readonly T[]): [T, T, T][] {
  return poles.flatMap((p) => equator.map((a, i): [T, T, T] => [p, a, equator[(i + 1) % 4]]));
}
export function squareBipyramidEdges<T>(equator: readonly T[], poles: readonly T[]): [T, T][] {
  return [...equator.map((a, i): [T, T] => [a, equator[(i + 1) % 4]]), ...poles.flatMap((p) => equator.map((a): [T, T] => [p, a]))];
}

/** A rejection oracle, not a source of school premises: all eight fans must support strictly. */
export function supportingSquareFans(equator: readonly V3[], poles: readonly V3[]): boolean {
  if (equator.length !== 4 || poles.length !== 2) return false;
  const vertices = [...equator, ...poles];
  if (vertices.some((p, i) => vertices.slice(i + 1).some((q) => vEq(p, q)))) return false;
  return squareBipyramidFaces(equator, poles).every((face) => {
    const n = vCross(vSub(face[1], face[0]), vSub(face[2], face[0]));
    if (vIsZero(n)) return false;
    const signs = vertices.filter((p) => !face.includes(p)).map((p) => radSign(vDot(vSub(p, face[0]), n)));
    return signs.length === 3 && signs.every((sign) => sign !== 0 && sign === signs[0]);
  });
}
