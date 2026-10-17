/** Independent truth checks for relation, equation, shape and construction witnesses. */
import { radAdd, radCmp, radEq, radIsZero, radNeg, radSign, radSqrt, type Rad } from '../../math/rad';
import { vAdd, vCentroid, vDot, vEq, vIsZero, vLenSq, vParallel, vScale, vSub, vTriple, type V3 } from '../../math/vec3';
import type { Plane } from '../../geometry/section';
import type { PolygonKindCode } from '../../geometry/polygonKind';
import type { ReferenceExpected, MetricReferenceExpected } from './references.expected';
import { checkSectionBoundary, div, facesOf, len2, need, plane, q, type ReferenceContext } from './references.geometry';

type QualitativeExpected = Exclude<ReferenceExpected, MetricReferenceExpected>;
const onPlane = (point: V3, target: Plane): boolean => radIsZero(vDot(vSub(point, target.point), target.normal));
const samePlane = (a: Plane, b: Plane): boolean => vParallel(a.normal, b.normal) && onPlane(a.point, b);
function relation(a: V3, b: V3, c: V3, d: V3): 'parallel' | 'coincident' | 'intersecting' | 'skew' {
  const u = vSub(b, a),
    v = vSub(d, c),
    w = vSub(c, a);
  if (vIsZero(u) || vIsZero(v)) throw new Error('Reference validation: degenerate relation line');
  if (vParallel(u, v)) return vParallel(w, u) ? 'coincident' : 'parallel';
  return radIsZero(vTriple(w, u, v)) ? 'intersecting' : 'skew';
}

/** Elementary shape invariants for a strictly convex planar cycle, checked by the caller. */
export function referencePolygonKind(corners: readonly V3[]): PolygonKindCode {
  const sides = corners.map((a, i) => len2(a, corners[(i + 1) % corners.length]));
  if (corners.length === 3) {
    const sorted = [...sides].sort(radCmp);
    const equal = radEq(sorted[0], sorted[1]) || radEq(sorted[1], sorted[2]);
    const right = radEq(radAdd(sorted[0], sorted[1]), sorted[2]);
    if (radEq(sorted[0], sorted[2])) return 'equilateral-triangle';
    if (right && equal) return 'isosceles-right-triangle';
    if (right) return 'right-triangle';
    return equal ? 'isosceles-triangle' : 'scalene-triangle';
  }
  if (corners.length === 4 && vEq(vAdd(corners[0], corners[2]), vAdd(corners[1], corners[3]))) {
    const right = radIsZero(vDot(vSub(corners[1], corners[0]), vSub(corners[3], corners[0])));
    const equal = radEq(sides[0], sides[1]);
    return right ? (equal ? 'square' : 'rectangle') : equal ? 'rhombus' : 'parallelogram';
  }
  if (corners.length === 4) {
    const edges = corners.map((a, i) => vSub(corners[(i + 1) % 4], a));
    const parallel02 = vParallel(edges[0], edges[2]);
    const parallel13 = vParallel(edges[1], edges[3]);
    // Trapezoids have exactly one parallel pair; a parallelogram is never a trapezoid.
    if (parallel02 !== parallel13) {
      const base = parallel02 ? 0 : 1;
      const legs = parallel02 ? [1, 3] : [0, 2];
      if (radEq(sides[legs[0]], sides[legs[1]])) return 'isosceles-trapezoid';
      if (legs.some((i) => radIsZero(vDot(edges[base], edges[i])))) return 'right-trapezoid';
      return 'trapezoid';
    }
    return 'quadrilateral';
  }
  if (corners.length === 6) {
    // Equal sides alone do not establish regularity. At every vertex the two outward
    // rays must have cosine -1/2 (the exact 120-degree interior angle).
    const regular =
      sides.every((s) => radEq(s, sides[0])) &&
      corners.every((at, i) => {
        const u = vSub(corners[(i + 5) % 6], at);
        const v = vSub(corners[(i + 1) % 6], at);
        return radEq(radAdd(vDot(u, v), vDot(u, v)), radNeg(sides[0]));
      });
    return regular ? 'regular-polygon' : 'polygon';
  }
  throw new Error('Reference validation: unsupported classification witness');
}

/** Clip a line against the independently enumerated convex template faces. */
function chord(through: V3, direction: V3, ctx: ReferenceContext): readonly [V3, V3] {
  if (vIsZero(direction)) throw new Error('Reference validation: degenerate construction direction');
  const faces = facesOf(ctx.source).map((face) => face.map(ctx.p));
  const centre = vCentroid([...new Set(facesOf(ctx.source).flat())].map(ctx.p));
  let low: Rad | undefined, high: Rad | undefined;
  for (const face of faces) {
    const boundary = plane(face[0], face[1], face[2]);
    const insideSign = radSign(vDot(vSub(centre, boundary.point), boundary.normal));
    if (!insideSign) throw new Error('Reference validation: invalid convex template face');
    const normal = insideSign > 0 ? vScale(boundary.normal, q(-1)) : boundary.normal;
    const offset = vDot(vSub(through, boundary.point), normal);
    const slope = vDot(direction, normal);
    const sign = radSign(slope);
    if (!sign) {
      if (radSign(offset) > 0) throw new Error('Reference validation: line misses the solid');
      continue;
    }
    const bound = div(radNeg(offset), slope);
    if (sign > 0) high = high === undefined || radCmp(bound, high) < 0 ? bound : high;
    else low = low === undefined || radCmp(bound, low) > 0 ? bound : low;
  }
  const a = need(low, 'unbounded chord'),
    b = need(high, 'unbounded chord');
  if (radCmp(a, b) >= 0) throw new Error('Reference validation: empty or tangent chord');
  return [vAdd(through, vScale(direction, a)), vAdd(through, vScale(direction, b))];
}

export function validateQualitativeExpected(expected: QualitativeExpected, ctx: ReferenceContext): boolean {
  const { source, p, slot, target, line, check } = ctx;
  switch (expected.quantity) {
    case 'verdict': {
      if (source.kind !== expected.predicate) return false;
      let holds: boolean;
      switch (expected.predicate) {
        case 'prove-lines-parallel':
        case 'prove-lines-skew': {
          const kind = relation(...(slot('l1', 2) as [V3, V3]), ...(slot('l2', 2) as [V3, V3]));
          holds = kind === (expected.predicate === 'prove-lines-parallel' ? 'parallel' : 'skew');
          break;
        }
        case 'prove-line-plane-parallel':
          holds = radIsZero(vDot(line('line'), target().normal)) && !onPlane(slot('line', 2)[0], target());
          break;
        case 'prove-planes-parallel': {
          const a = target('plane1'),
            b = target('plane2');
          holds = vParallel(a.normal, b.normal) && !onPlane(a.point, b);
          break;
        }
      }
      return holds === expected.holds;
    }
    case 'line-position': {
      if (source.kind !== 'lines-position') return false;
      const [a, b] = slot('l1', 2),
        [c, d] = slot('l2', 2);
      if (relation(a, b, c, d) !== expected.position) return false;
      if (expected.position !== 'intersecting') return expected.intersection === undefined;
      if (!expected.intersection) return false;
      const intersection = p(expected.intersection);
      return vParallel(vSub(intersection, a), vSub(b, a)) && vParallel(vSub(intersection, c), vSub(d, c));
    }
    case 'concurrency': {
      if (source.kind !== 'prove-segments-concurrent') return false;
      const point = p(expected.point);
      const segments = ['s1', 's2', 's3'].map((key) => slot(key, 2));
      const nondegenerate =
        segments.every(([a, b]) => !vEq(a, b)) && !vParallel(vSub(segments[0][1], segments[0][0]), vSub(segments[1][1], segments[1][0]));
      return (
        nondegenerate &&
        segments.every(([a, b], i) => {
          const t = expected.shares[i];
          return radSign(t) >= 0 && radCmp(t, q(1)) <= 0 && vEq(point, vAdd(a, vScale(vSub(b, a), t)));
        })
      );
    }
    case 'plane': {
      if (source.kind !== 'plane-equation' || source.id !== 'cube-plane-equation')
        throw new Error('Reference validation: unsupported stated coordinate frame');
      const origin = p(expected.frame.origin);
      const axes = expected.frame.axes.map(([a, b]) => {
        const u = vSub(p(b), p(a));
        return vScale(u, div(q(1), need(radSqrt(vLenSq(u)), 'unsupported frame norm')));
      });
      // The book states this particular frame in prose. Its semantics are encoded explicitly here,
      // rather than inferred by parsing that prose or by trusting the proposed frame itself.
      const stated = ['B', 'D', 'A1'].map((name) => {
        const u = vSub(p(name), p('A'));
        return vScale(u, div(q(1), need(radSqrt(vLenSq(u)), 'unsupported frame norm')));
      });
      const frameHolds =
        vEq(origin, p('A')) &&
        axes.every((axis, i) => vEq(axis, stated[i])) &&
        radIsZero(vDot(axes[0], axes[1])) &&
        radIsZero(vDot(axes[0], axes[2])) &&
        radIsZero(vDot(axes[1], axes[2]));
      check('The equation uses the orthonormal frame stated in the problem', frameHolds, 'construction');
      const [a, b, c, d] = expected.coefficients;
      const nonzero = !radIsZero(a) || !radIsZero(b) || !radIsZero(c);
      const normal = vAdd(vAdd(vScale(axes[0], a), vScale(axes[1], b)), vScale(axes[2], c));
      const cut = target(); // Reject collinear source triples even if an equation happens to contain them.
      return frameHolds && nonzero && vParallel(normal, cut.normal) && radIsZero(radAdd(vDot(normal, vSub(cut.point, origin)), d));
    }
    case 'polygon-kind': {
      if (source.kind !== 'section-kind') return false;
      const corners = expected.boundary.map(p);
      return checkSectionBoundary(source, p, target(), corners, check) && referencePolygonKind(corners) === expected.kind;
    }
    case 'polyhedron-kind': {
      if (source.kind !== 'polyhedron-kind') return false;
      const body = source.slots.body;
      if (!Array.isArray(body) || body.length !== 1 || !/^polyhedron-\d+$/.test(body[0]))
        throw new Error('Reference validation: unsupported polyhedron target');
      const names = need(source.polyhedra?.[Number(body[0].slice('polyhedron-'.length)) - 1], 'missing source polyhedron');
      const vertices = expected.vertices.map(p),
        sourceVertices = names.map(p);
      const sameVertices =
        vertices.length === sourceVertices.length &&
        vertices.every((v, i) => sourceVertices.some((u) => vEq(v, u)) && vertices.slice(i + 1).every((u) => !vEq(v, u)));
      check('The classification uses every vertex of the selected polyhedron exactly once', sameVertices, 'construction');
      if (!sameVertices || vertices.length !== 4) return false;
      const faceKeys = expected.faces.map((face) => [...face].sort().join(','));
      const validFaces =
        faceKeys.length === 4 &&
        new Set(faceKeys).size === 4 &&
        faceKeys.every((key) => ['0,1,2', '0,1,3', '0,2,3', '1,2,3'].includes(key));
      check('The tetrahedron has all four distinct triangular boundary faces', validFaces, 'construction');
      const noncoplanar = !radIsZero(
        vTriple(vSub(vertices[1], vertices[0]), vSub(vertices[2], vertices[0]), vSub(vertices[3], vertices[0])),
      );
      const edge = len2(vertices[0], vertices[1]);
      const regular = noncoplanar && vertices.every((v, i) => vertices.slice(i + 1).every((u) => radEq(len2(v, u), edge)));
      return validFaces && regular && expected.kind === 'regular-tetrahedron';
    }
    case 'construction': {
      const object = expected.object;
      if (object.kind === 'point') {
        if (source.kind !== 'construct-projection') return false;
        const point = p(object.point),
          from = slot('point', 1)[0],
          direction = line('direction'),
          cut = target();
        return !radIsZero(vDot(direction, cut.normal)) && onPlane(point, cut) && vParallel(vSub(point, from), direction);
      }
      if (object.kind === 'line') {
        if (source.kind !== 'construct-parallel-line') return false;
        const through = p(object.through),
          direction = vSub(p(object.direction[1]), p(object.direction[0]));
        if (vIsZero(direction) || !vEq(through, slot('point', 1)[0]) || !vParallel(direction, line('line'))) return false;
        const [a, b] = chord(through, direction, ctx),
          [u, v] = object.chord.map(p);
        return (vEq(a, u) && vEq(b, v)) || (vEq(a, v) && vEq(b, u));
      }
      if (source.kind !== 'construct-section' && source.kind !== 'construct-parallel-sections') return false;
      const count = source.kind === 'construct-section' ? 1 : 2;
      if (object.sections.length !== count) return false;
      const planes = object.sections.map((section) => plane(...(section.plane.map(p) as [V3, V3, V3])));
      let valid: boolean;
      if (source.kind === 'construct-section') valid = samePlane(planes[0], target());
      else {
        valid = vParallel(planes[0].normal, planes[1].normal) && !onPlane(planes[0].point, planes[1]);
        for (let i = 0; i < 2; i++)
          valid &&=
            slot(i === 0 ? 'l1' : 'l2', 2).every((point) => onPlane(point, planes[i])) &&
            radIsZero(vDot(line(i === 0 ? 'l2' : 'l1'), planes[i].normal));
      }
      check('Each constructed plane satisfies its source incidences and parallelism', valid, 'construction');
      for (let i = 0; i < count; i++) {
        const boundaryHolds = checkSectionBoundary(source, p, planes[i], object.sections[i].boundary.map(p), check);
        valid &&= boundaryHolds;
      }
      return valid;
    }
  }
}
