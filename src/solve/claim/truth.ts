import { squarePolarFrame, squareBipyramidFaces, squareBipyramidEdges, supportingSquareFans } from '../../geometry/squareBipyramid';
import { certifiesPolygonPartition } from './polygonPartitions';
import { definitionRefs } from '../../model/definitions';
import { readPlaneRef, resolvePlaneDef } from '../../model/planeRef';
import { planeDependencies, planeReference, validPlaneRecord } from './planes';
import { convexHullFaces } from '../../geometry/hull';
import { measuresOfPolyhedron } from '../../model/polyhedronMeasures';
import { figureFaces, sectionTruth } from './sectionTruth';
import { footOnLine, footOnPlane, planeFromPoints, type Plane } from '../../geometry/section';
import { radDiv, radEq, radIsZero, radSign, radSquare, radFromInt, radMul, radSub, radSqrt, RAD_ONE } from '../../math/rad';
import { vAdd, vCentroid, vCross, vDot, vEq, vIsZero, vLenSq, vMid, vParallel, vScale, vSub, type V3 } from '../../math/vec3';
import type { Claim, ClaimPattern, PointDefinition, ProofSnapshot } from './types';
import { canonicalSurfaceTerms, factKey, stableKey } from './identity';

export function definitionParents(definition: PointDefinition): readonly string[] {
  switch (definition.kind) {
    case 'authored-intersection':
      return definitionRefs(definition.definition);
    case 'parallel-plane-intersection':
      return [definition.through, ...definition.direction, ...definition.plane];
    case 'face-center':
      return definition.refs;
    case 'line-intersection':
      return [...definition.first, ...definition.second];
    case 'parallel-intersection':
      return [definition.through, ...definition.direction, ...definition.carrier];
    case 'translation':
      return [definition.origin, definition.from, definition.to];
    case 'fixed':
      return [];
    case 'midpoint':
    case 'division':
      return [definition.a, definition.b];
    case 'foot-line':
      return [definition.point, ...definition.line];
    case 'foot-plane':
      return [definition.point, ...definition.plane];
  }
}
/** Exact realization of the two authored meanings, without regularity or metric premises. */
export function faceCentrePosition(
  definition: Extract<PointDefinition, { kind: 'face-center' }>['definition'],
  vertices: readonly V3[],
): V3 | null {
  if (definition === 'triangle-medians') {
    if (vertices.length !== 3 || vIsZero(vCross(vSub(vertices[1], vertices[0]), vSub(vertices[2], vertices[0])))) return null;
    return vCentroid(vertices);
  }
  if (definition === 'parallelogram-diagonals') {
    if (
      vertices.length !== 4 ||
      vIsZero(vCross(vSub(vertices[1], vertices[0]), vSub(vertices[3], vertices[0]))) ||
      !vEq(vAdd(vertices[0], vertices[2]), vAdd(vertices[1], vertices[3]))
    )
      return null;
    return vMid(vertices[0], vertices[2]);
  }
  return null;
}
/** The normal of a planar polygon whose every vertex lies strictly on the inner side of every edge, else null. */
function strictlyConvexPlanarNormal(points: readonly V3[]): V3 | null {
  const n = points.length;
  const normal = vCross(vSub(points[1], points[0]), vSub(points[2], points[0]));
  if (vIsZero(normal) || points.some((p) => !radIsZero(vDot(vSub(p, points[0]), normal)))) return null;
  for (let i = 0; i < n; i++) {
    const edge = vSub(points[(i + 1) % n], points[i]);
    for (let j = 0; j < n; j++)
      if (j !== i && j !== (i + 1) % n && radSign(vDot(vCross(edge, vSub(points[j], points[i])), normal)) <= 0) return null;
  }
  return normal;
}
/** Exact hull certification only; these measurements never create theorem premises. */
function convexSolidGeometry(vertices: readonly string[], point: (id: string) => V3) {
  if (vertices.length < 4 || vertices.length > 40 || new Set(vertices).size !== vertices.length) return null;
  const positions = new Map(vertices.map((id) => [id, point(id)]));
  const hull = convexHullFaces([...positions].map(([id, position]) => ({ id, position })));
  if (hull.warning || hull.coincident.length || new Set(hull.faces.flat()).size !== vertices.length) return null;
  // Hull contours retain points splitting an edge. An extreme vertex instead needs
  // three independent incident supporting-plane normals; repeated planes add no rank.
  const normals = new Map(vertices.map((id) => [id, [] as V3[]]));
  for (const face of hull.faces) {
    const origin = positions.get(face[0])!,
      edge = vSub(positions.get(face[1])!, origin);
    let normal: V3 | undefined;
    for (let i = 2; i < face.length; i++) {
      const candidate = vCross(edge, vSub(positions.get(face[i])!, origin));
      if (!vIsZero(candidate)) {
        normal = candidate;
        break;
      }
    }
    if (!normal) return null;
    for (const id of face) {
      const basis = normals.get(id)!;
      if (
        basis.length === 0 ||
        (basis.length === 1 && !vIsZero(vCross(basis[0], normal))) ||
        (basis.length === 2 && !radIsZero(vDot(vCross(basis[0], basis[1]), normal)))
      )
        basis.push(normal);
    }
  }
  if ([...normals.values()].some((basis) => basis.length !== 3)) return null;
  const measures = measuresOfPolyhedron(hull.faces.map((face) => face.map((id) => positions.get(id)!)));
  return measures && radSign(measures.volume) > 0 ? { faces: hull.faces, measures } : null;
}
const nativeMeasuresMemo = new WeakMap<ProofSnapshot, Map<string, ReturnType<typeof convexSolidGeometry>>>();
/**
 * Native totals still require the entire independently revalidated native vertex set.
 *
 * The exact hull of a regular prism with a dozen radical corners costs seconds, and every candidate proof of
 * the same snapshot replays the same total; the answer depends only on the frozen snapshot and the vertex list.
 */
function nativeSolidMeasures(snapshot: ProofSnapshot, vertices: readonly string[], point: (id: string) => V3) {
  if (!snapshot.figure || vertices.length < 4 || vertices.length > 40) return null;
  const native = new Set(figureFaces(snapshot.figure).flat());
  if (new Set(vertices).size !== vertices.length || native.size !== vertices.length || vertices.some((id) => !native.has(id))) return null;
  const memo = nativeMeasuresMemo.get(snapshot) ?? new Map<string, ReturnType<typeof convexSolidGeometry>>();
  nativeMeasuresMemo.set(snapshot, memo);
  const key = vertices.join('\u0000');
  if (!memo.has(key)) memo.set(key, convexSolidGeometry(vertices, point));
  return memo.get(key)?.measures ?? null;
}
/** Measures of the exact hull of a vertex set the admitted problem selected; memoized with the native totals. */
function hullMeasures(snapshot: ProofSnapshot, vertices: readonly string[], point: (id: string) => V3) {
  if (vertices.length < 4 || vertices.length > 40 || new Set(vertices).size !== vertices.length) return null;
  // Only the points an admitted problem selected can form a body; a name added to the point table is an alias.
  const selected = snapshot.admission?.selected;
  if (!selected || vertices.some((id) => !selected.includes(id))) return null;
  const memo = nativeMeasuresMemo.get(snapshot) ?? new Map<string, ReturnType<typeof convexSolidGeometry>>();
  nativeMeasuresMemo.set(snapshot, memo);
  const key = `hull\u0000${[...vertices].sort().join('\u0000')}`;
  if (!memo.has(key)) memo.set(key, convexSolidGeometry(vertices, point));
  return memo.get(key)?.measures ?? null;
}
function inOpenSegment(p: V3, a: V3, b: V3): boolean {
  const edge = vSub(b, a),
    offset = vSub(p, a),
    along = vDot(offset, edge);
  return !vIsZero(edge) && vIsZero(vCross(offset, edge)) && radSign(along) > 0 && radSign(radSub(vLenSq(edge), along)) > 0;
}
function tetrahedronPartitionHolds(claim: Extract<Claim, { kind: 'tetrahedron-partition' }>, point: (id: string) => V3): boolean {
  if (claim.tetra.length !== 4 || claim.cut.length !== 3 || new Set([...claim.tetra, ...claim.cut]).size !== 7) return false;
  const parent = claim.tetra.map(point),
    cuts = claim.cut.map(point),
    vertices = [...parent, ...cuts];
  if (vertices.some((v, i) => vertices.slice(i + 1).some((w) => vEq(v, w)))) return false;
  if (!cuts.every((p, i) => inOpenSegment(p, parent[0], parent[i + 1]))) return false;
  const normal = vCross(vSub(cuts[1], cuts[0]), vSub(cuts[2], cuts[0]));
  if (vIsZero(normal)) return false;
  const sides = parent.map((p) => radSign(vDot(vSub(p, cuts[0]), normal)));
  // Exactly the three common-apex edges cross this plane. The other edges stay on one side.
  if (!sides[0] || !sides.slice(1).every((sign) => sign === -sides[0])) return false;
  const whole = convexSolidGeometry(claim.tetra, point);
  const small = convexSolidGeometry([claim.tetra[0], ...claim.cut], point);
  const remainder = convexSolidGeometry([...claim.tetra.slice(1), ...claim.cut], point);
  const sharedFace = (faces: readonly (readonly string[])[]) =>
    faces.some((face) => face.length === 3 && face.every((id) => claim.cut.includes(id)));
  // Strict edge cuts and opposite halfspaces certify the partition, not a volume-sum coincidence.
  return !!whole && !!small && !!remainder && sharedFace(small.faces) && sharedFace(remainder.faces);
}
/** Common strict homothety and opposing halfspaces certify a real two-body partition. */
function pyramidPartitionHolds(claim: Extract<Claim, { kind: 'pyramid-partition' }>, point: (id: string) => V3): boolean {
  const { apex, base, cut } = claim;
  if (base.length !== 4 || cut.length !== 4 || new Set([apex, ...base, ...cut]).size !== 9) return false;
  const origin = point(apex),
    bottom = base.map(point),
    top = cut.map(point);
  const normal = vCross(vSub(bottom[1], bottom[0]), vSub(bottom[2], bottom[0]));
  if (vIsZero(normal) || bottom.some((p) => !radIsZero(vDot(vSub(p, bottom[0]), normal)))) return false;
  const shares = top.map((p, i) => radDiv(vDot(vSub(p, origin), vSub(bottom[i], origin)), vLenSq(vSub(bottom[i], origin))));
  if (!shares[0] || !top.every((p, i) => inOpenSegment(p, origin, bottom[i]) && !!shares[i] && radEq(shares[0]!, shares[i]!))) return false;
  const sectionNormal = vCross(vSub(top[1], top[0]), vSub(top[2], top[0]));
  const side = radSign(vDot(vSub(origin, top[0]), sectionNormal));
  if (!side || !bottom.every((p) => radSign(vDot(vSub(p, top[0]), sectionNormal)) === -side)) return false;
  const whole = convexSolidGeometry([apex, ...base], point),
    small = convexSolidGeometry([apex, ...cut], point),
    remainder = convexSolidGeometry([...base, ...cut], point);
  const face = (faces: readonly (readonly string[])[]) => faces.some((face) => face.length === 4 && face.every((id) => cut.includes(id)));
  const baseFace = whole?.faces.some(
    (face) => face.length === 4 && factKey({ kind: 'convex-polygon', cycle: face }) === factKey({ kind: 'convex-polygon', cycle: base }),
  );
  return !!baseFace && !!small && !!remainder && face(small.faces) && face(remainder.faces);
}
/** Candidate geometry only. Neither resolution nor truth establishes a point in a proof. */
export function resolvePoint(snapshot: ProofSnapshot, id: string): V3 | null {
  let remaining = 512;
  const active = new Set<string>(),
    cache = new Map<string, V3>();
  const resolve = (key: string, depth: number): V3 | null => {
    if (--remaining < 0 || depth > 32 || active.has(key)) return null;
    const cached = cache.get(key);
    if (cached) return cached;
    const record = snapshot.points[key],
      def = record?.definition;
    if (!def || (def.kind === 'face-center' && record.origin !== 'given')) return null;
    active.add(key);
    let position: V3 | null = null;
    if (def.kind === 'fixed') position = def.position;
    else {
      const parents = definitionParents(def).map((parent) => resolve(parent, depth + 1));
      if (parents.every((parent): parent is V3 => parent !== null)) {
        if (def.kind === 'authored-intersection') {
          const d = def.definition;
          const at = (id: string) => resolve(id, depth + 1)!;
          const u = d.along ? vSub(at(d.along[1]), at(d.along[0])) : vSub(at(d.b!), at(d.a));
          if (d.kind === 'cross-lines') position = intersection(at(d.a), u, at(d.c), vSub(at(d.d), at(d.c)));
          else if (d.shift === undefined) {
            const read = readPlaneRef(d, { exactlyThree: true });
            if (typeof read !== 'string') {
              const plane = resolvePlaneDef(
                read,
                (id) => ({ position: at(id) }),
                (id) => id,
              );
              if (plane.ok) position = planeIntersection(at(d.a), u, plane.plane);
            }
          }
        } else if (def.kind === 'parallel-plane-intersection') {
          const plane = planeFromPoints(parents[3], parents[4], parents[5]);
          if (plane) position = planeIntersection(parents[0], vSub(parents[2], parents[1]), plane);
        } else if (def.kind === 'face-center') position = faceCentrePosition(def.definition, parents);
        else if (def.kind === 'midpoint') position = vMid(parents[0], parents[1]);
        else if (def.kind === 'division') position = vAdd(parents[0], vScale(vSub(parents[1], parents[0]), def.t));
        else if (def.kind === 'translation') {
          if (!vEq(parents[1], parents[2])) position = vAdd(parents[0], vSub(parents[2], parents[1]));
        } else if (def.kind === 'foot-line') position = footOnLine(parents[0], parents[1], parents[2]);
        else if (def.kind === 'foot-plane') {
          const plane = planeFromPoints(parents[1], parents[2], parents[3]);
          if (plane) position = footOnPlane(parents[0], plane);
        } else if (def.kind === 'line-intersection')
          position = intersection(parents[0], vSub(parents[1], parents[0]), parents[2], vSub(parents[3], parents[2]));
        else position = intersection(parents[0], vSub(parents[2], parents[1]), parents[3], vSub(parents[4], parents[3]));
      }
    }
    active.delete(key);
    if (position) cache.set(key, position);
    return position;
  };
  try {
    return resolve(id, 0);
  } catch {
    return null;
  }
}
function planeIntersection(a: V3, u: V3, plane: Plane): V3 | null {
  if (vIsZero(u)) return null;
  const t = radDiv(vDot(vSub(plane.point, a), plane.normal), vDot(u, plane.normal));
  return t ? vAdd(a, vScale(u, t)) : null;
}
/** Unique finite intersection of supporting lines; skew, coincident and parallel lines reject. */
function intersection(a: V3, u: V3, b: V3, v: V3): V3 | null {
  const normal = vCross(u, v),
    delta = vSub(b, a);
  if (vIsZero(normal) || !radIsZero(vDot(delta, normal))) return null;
  const t = radDiv(vDot(vCross(delta, v), normal), vLenSq(normal));
  return t ? vAdd(a, vScale(u, t)) : null;
}
export function resolvePlane(snapshot: ProofSnapshot, id: string): Plane | null {
  const record = snapshot.planes[id];
  if (!record || !validPlaneRecord(record)) return null;
  const def = readPlaneRef(planeReference(record), { exactlyThree: true });
  if (typeof def === 'string') return null;
  const resolved = resolvePlaneDef(
    def,
    (point) => {
      const position = resolvePoint(snapshot, point);
      return position ? { position } : { error: 'Undefined plane dependency' };
    },
    (point) => point,
  );
  return resolved.ok ? resolved.plane : null;
}
/** Shared object references for claims and value-free requests; this asserts no theorem or metric value. */
export function claimPoints(snapshot: ProofSnapshot, claim: Claim | ClaimPattern): readonly string[] {
  const plane = (id: string) => {
    if (!Object.hasOwn(snapshot.planes, id) || !snapshot.planes[id]) throw new Error('Unknown plane definition');
    return planeDependencies(snapshot, id);
  };
  switch (claim.kind) {
    case 'bipyramid-partition':
      return [...claim.equator, ...claim.poles, claim.centre, ...plane(claim.plane)];
    case 'prism-body':
      return [...claim.base, ...claim.top];
    case 'pyramid-body':
      return [...claim.base, claim.apex];
    case 'bipyramid-poles':
      return [...claim.equator, ...claim.poles, claim.centre];
    case 'square-bipyramid-boundary':
      return [...claim.equator, ...claim.poles, ...claim.faces.flat()];
    case 'regular-tetrahedron':
    case 'polyhedron-kind':
      return claim.vertices;
    case 'segments-concurrent':
      return [...claim.segments.flat(), claim.point];
    case 'volume-ratio':
      return [...claim.numerator, ...claim.denominator];
    case 'pyramid-partition':
      return [claim.apex, ...claim.base, ...claim.cut];
    case 'tetrahedron-partition':
      return [...claim.tetra, ...claim.cut];
    case 'angle': {
      const target = claim.target;
      switch (target.kind) {
        case 'rays':
          return [target.at, target.first, target.second];
        case 'lines':
          return [...target.first, ...target.second];
        case 'line-plane':
          return [...target.line, ...plane(target.plane)];
        case 'planes':
          return [...plane(target.first), ...plane(target.second)];
        case 'dihedral':
          return [...target.edge, target.first, target.second];
      }
    }
    case 'parallel-plane-directions':
    case 'planes-parallel':
    case 'planes-perpendicular':
      return [...plane(claim.first), ...plane(claim.second)];
    case 'section-boundary':
    case 'section-area-sq':
    case 'section-kind':
      return [...claim.cycle, ...plane(claim.plane)];
    case 'distance-to-line-sq':
      return [claim.point, ...claim.line];
    case 'polygon-partition':
      return [...claim.cycle, ...claim.parts.flat()];
    case 'convex-polygon':
    case 'shape':
    case 'polygon-area-sq':
    case 'square':
    case 'regular-polygon':
      return claim.cycle;
    case 'polygon-centre':
    case 'parallelogram-centre':
      return [claim.point, ...claim.cycle];
    case 'triangle-centroid':
      return [claim.point, ...claim.triangle];
    case 'noncollinear':
    case 'triangle-area-sq':
      return claim.triangle;
    case 'tetra-volume-sq':
      return claim.tetra;
    case 'solid-volume-sq':
    case 'polyhedron-volume-sq':
    case 'solid-surface-area':
      return claim.vertices;
    case 'foot-plane':
      return [claim.point, claim.foot, ...plane(claim.plane)];
    case 'equal-plane-distances':
      return [claim.first, claim.second, ...plane(claim.plane)];
    case 'centre':
      return [claim.point, ...claim.square];
    case 'division':
      return [claim.point, claim.a, claim.b];
    case 'in-plane':
    case 'not-in-plane':
    case 'distance-sq':
      return [claim.point, ...plane(claim.plane)];
    case 'on-line':
      return [claim.point, ...claim.line];
    case 'direction-in-plane':
    case 'line-plane-parallel':
    case 'line-in-plane':
    case 'line-perp-plane':
      return [...claim.line, ...plane(claim.plane)];
    case 'distance-between-lines-sq':
    case 'parallel-triangles':
    case 'directed-scale':
    case 'not-parallel-directions':
    case 'length-less':
    case 'unequal-length':
    case 'not-orthogonal-directions':
    case 'equal-length':
    case 'parallel-directions':
    case 'equal-directed-segments':
    case 'orthogonal-directions':
      return [...claim.first, ...claim.second];
    case 'line-position':
      return [...claim.first, ...claim.second, ...(claim.value === 'intersecting' ? [claim.point] : [])];
    case 'foot-line':
      return [claim.point, claim.foot, ...claim.line];
    case 'length-sq':
      return claim.segment;
    case 'length-ratio-sq':
      return [...claim.numerator, ...claim.denominator];
  }
}
/** Exact certification, deliberately separate from each rule's hypothesis check (D-091). */
export function holds(snapshot: ProofSnapshot, claim: Claim): boolean {
  try {
    const point = (id: string): V3 => {
      const result = resolvePoint(snapshot, id);
      if (!result) throw new Error('Undefined point');
      return result;
    };
    const direction = (ends: readonly [string, string]): V3 => {
      if (ends.length !== 2) throw new Error('Invalid line arity');
      const result = vSub(point(ends[1]), point(ends[0]));
      if (vIsZero(result)) throw new Error('Degenerate line');
      return result;
    };
    const plane = (id: string): Plane => {
      const result = resolvePlane(snapshot, id);
      if (!result) throw new Error('Undefined plane');
      return result;
    };
    const member = (id: string, carrier: Plane): boolean => radIsZero(vDot(vSub(point(id), carrier.point), carrier.normal));
    const distanceSq = (id: string, planeId: string) => {
      const carrier = plane(planeId);
      return radDiv(radSquare(vDot(vSub(point(id), carrier.point), carrier.normal)), vLenSq(carrier.normal));
    };
    switch (claim.kind) {
      case 'regular-tetrahedron': {
        if (claim.vertices.length !== 4 || new Set(claim.vertices).size !== 4) return false;
        const [a, b, c, d] = claim.vertices.map(point);
        const edges = [vSub(a, b), vSub(a, c), vSub(a, d), vSub(b, c), vSub(b, d), vSub(c, d)].map(vLenSq);
        return (
          radSign(edges[0]) > 0 &&
          edges.every((value) => radEq(value, edges[0])) &&
          !radIsZero(vDot(vSub(d, a), vCross(vSub(b, a), vSub(c, a))))
        );
      }
      case 'bipyramid-partition': {
        if (new Set([...claim.equator, ...claim.poles, claim.centre]).size !== 7) return false;
        const eq = claim.equator.map(point),
          o = point(claim.centre),
          carrier = plane(claim.plane);
        const u = vSub(eq[1], eq[0]),
          v = vSub(eq[3], eq[0]),
          n = vCross(u, v);
        const offsets = claim.poles.map((p) => vSub(point(p), o));
        return (
          !vIsZero(n) &&
          vEq(vMid(eq[0], eq[2]), o) &&
          vEq(vMid(eq[1], eq[3]), o) &&
          eq.every((p) => radIsZero(vDot(vSub(p, carrier.point), carrier.normal))) &&
          offsets.every((w) => radIsZero(vDot(w, u)) && radIsZero(vDot(w, v))) &&
          radSign(vDot(offsets[0], n)) * radSign(vDot(offsets[1], n)) === -1 &&
          supportingSquareFans(eq, claim.poles.map(point))
        );
      }
      case 'prism-body': {
        const n = claim.base.length;
        if (n < 3 || n > 20 || claim.top.length !== n || new Set([...claim.base, ...claim.top]).size !== 2 * n) return false;
        const base = claim.base.map(point),
          normal = strictlyConvexPlanarNormal(base);
        if (!normal) return false;
        const lift = vSub(point(claim.top[0]), base[0]);
        return !vIsZero(lift) && vIsZero(vCross(lift, normal)) && claim.top.every((id, i) => vEq(vSub(point(id), base[i]), lift));
      }
      case 'pyramid-body': {
        if (claim.base.length < 3 || claim.base.length > 39 || new Set([...claim.base, claim.apex]).size !== claim.base.length + 1)
          return false;
        const base = claim.base.map(point),
          normal = strictlyConvexPlanarNormal(base);
        return !!normal && !radIsZero(vDot(vSub(point(claim.apex), base[0]), normal));
      }
      case 'bipyramid-poles':
        return (
          new Set([...claim.equator, ...claim.poles, claim.centre]).size === 7 &&
          squarePolarFrame(claim.equator.map(point), claim.poles.map(point), point(claim.centre))
        );
      case 'square-bipyramid-boundary': {
        if (claim.equator.length !== 4 || claim.poles.length !== 2 || new Set([...claim.equator, ...claim.poles]).size !== 6) return false;
        const expected = squareBipyramidFaces(claim.equator, claim.poles),
          key = (f: readonly string[]) => stableKey([...f].sort());
        return (
          claim.faces.length === 8 &&
          new Set(claim.faces.map(key)).size === 8 &&
          expected.every((f) => claim.faces.some((g) => key(f) === key(g))) &&
          squarePolarFrame(claim.equator.map(point), claim.poles.map(point), vMid(point(claim.equator[0]), point(claim.equator[2]))) &&
          supportingSquareFans(claim.equator.map(point), claim.poles.map(point))
        );
      }
      case 'polyhedron-kind': {
        if (claim.value === 'regular-tetrahedron') {
          // Six equal positive distances among four points: no three are collinear and the four are not coplanar,
          // because a plane holds at most three mutually equidistant points.
          if (claim.vertices.length !== 4 || new Set(claim.vertices).size !== 4) return false;
          const at = claim.vertices.map(point),
            lengths = at.flatMap((a, i) => at.slice(i + 1).map((b) => vLenSq(vSub(a, b))));
          return lengths.every((length) => radSign(length) > 0 && radEq(length, lengths[0]));
        }
        if (claim.value !== 'regular-octahedron' || claim.vertices.length !== 6 || new Set(claim.vertices).size !== 6) return false;
        // Independent exact verification enumerates polar pairs; the theorem still requires
        // its boundary and all twelve metric premises during replay.
        for (let i = 0; i < 6; i++)
          for (let j = i + 1; j < 6; j++) {
            const poles = [point(claim.vertices[i]), point(claim.vertices[j])],
              centre = vMid(...(poles as [V3, V3]));
            const remaining = claim.vertices.filter((_, k) => k !== i && k !== j).map(point);
            for (const order of [
              [0, 1, 2, 3],
              [0, 1, 3, 2],
              [0, 2, 1, 3],
            ]) {
              const equator = order.map((k) => remaining[k]);
              if (!squarePolarFrame(equator, poles, centre) || !supportingSquareFans(equator, poles)) continue;
              const lengths = squareBipyramidEdges(equator, poles).map(([a, b]) => vLenSq(vSub(a, b)));
              if (lengths.every((length) => radEq(length, lengths[0]))) return true;
            }
          }
        return false;
      }
      case 'segments-concurrent': {
        if (claim.segments.length !== 3) return false;
        const directions = claim.segments.map(direction),
          witness = point(claim.point);
        return (
          !vIsZero(vCross(directions[0], directions[1])) && claim.segments.every(([a, b]) => inOpenSegment(witness, point(a), point(b)))
        );
      }
      case 'polyhedron-volume-sq': {
        if (radSign(claim.value) <= 0) return false;
        const solid = convexSolidGeometry(claim.vertices, point);
        return !!solid && radEq(claim.value, radSquare(solid.measures.volume));
      }
      case 'volume-ratio': {
        if (radSign(claim.value) <= 0) return false;
        const numerator = convexSolidGeometry(claim.numerator, point),
          denominator = convexSolidGeometry(claim.denominator, point);
        const value = numerator && denominator && radDiv(numerator.measures.volume, denominator.measures.volume);
        return !!value && radEq(value, claim.value);
      }
      case 'pyramid-partition':
        return pyramidPartitionHolds(claim, point);
      case 'tetrahedron-partition':
        return tetrahedronPartitionHolds(claim, point);
      case 'triangle-centroid': {
        const centre = faceCentrePosition('triangle-medians', claim.triangle.map(point));
        return !!centre && vEq(point(claim.point), centre);
      }
      case 'parallelogram-centre': {
        const centre = faceCentrePosition('parallelogram-diagonals', claim.cycle.map(point));
        return !!centre && vEq(point(claim.point), centre);
      }
      case 'not-in-plane':
        return !member(claim.point, plane(claim.plane));
      case 'line-position': {
        const first = direction(claim.first),
          second = direction(claim.second),
          delta = vSub(point(claim.second[0]), point(claim.first[0])),
          normal = vCross(first, second);
        switch (claim.value) {
          case 'parallel':
            return vIsZero(normal) && !vIsZero(vCross(delta, first));
          case 'coincident':
            return vIsZero(normal) && vIsZero(vCross(delta, first));
          case 'skew':
            return !radIsZero(vDot(delta, normal));
          case 'intersecting': {
            const witness = point(claim.point);
            return (
              !vIsZero(normal) &&
              vIsZero(vCross(vSub(witness, point(claim.first[0])), first)) &&
              vIsZero(vCross(vSub(witness, point(claim.second[0])), second))
            );
          }
          default:
            return false;
        }
      }
      case 'line-plane-parallel': {
        const line = direction(claim.line),
          carrier = plane(claim.plane);
        return radIsZero(vDot(line, carrier.normal)) && !member(claim.line[0], carrier);
      }
      case 'planes-parallel': {
        const first = plane(claim.first),
          second = plane(claim.second);
        return vParallel(first.normal, second.normal) && !radIsZero(vDot(vSub(first.point, second.point), second.normal));
      }
      case 'noncollinear':
        return claim.triangle.length === 3 && !!planeFromPoints(...(claim.triangle.map(point) as [V3, V3, V3]));
      case 'length-less':
        return radSign(radSub(vLenSq(direction(claim.second)), vLenSq(direction(claim.first)))) > 0;
      case 'unequal-length':
        return !radEq(vLenSq(direction(claim.first)), vLenSq(direction(claim.second)));
      case 'not-orthogonal-directions':
        return !radIsZero(vDot(direction(claim.first), direction(claim.second)));
      case 'not-parallel-directions':
        return !vParallel(direction(claim.first), direction(claim.second));
      case 'direction-in-plane':
        return radIsZero(vDot(direction(claim.line), plane(claim.plane).normal));
      case 'parallel-plane-directions':
        return vParallel(plane(claim.first).normal, plane(claim.second).normal);
      case 'directed-scale':
        return !radIsZero(claim.scale) && vEq(direction(claim.first), vScale(direction(claim.second), claim.scale));
      case 'parallel-triangles': {
        if (claim.first.length !== 3 || claim.second.length !== 3) return false;
        const [a, b, c] = claim.first.map(point),
          [d, e, f] = claim.second.map(point);
        return (
          !radIsZero(claim.scale) &&
          !!planeFromPoints(d, e, f) &&
          vEq(vSub(b, a), vScale(vSub(e, d), claim.scale)) &&
          vEq(vSub(c, a), vScale(vSub(f, d), claim.scale))
        );
      }
      case 'equal-length':
        return radEq(vLenSq(direction(claim.first)), vLenSq(direction(claim.second)));
      case 'polygon-partition':
        return (
          certifiesPolygonPartition(claim.cycle, claim.parts) &&
          sectionTruth(snapshot, { kind: 'convex-polygon', cycle: claim.cycle }, point, plane)
        );
      case 'convex-polygon':
      case 'shape':
      case 'polygon-area-sq':
      case 'section-boundary':
      case 'section-area-sq':
      case 'section-kind':
        return sectionTruth(snapshot, claim, point, plane);
      case 'angle': {
        const { cosSquared, cosSign } = claim.value;
        if (
          ![-1, 0, 1].includes(cosSign) ||
          radSign(cosSquared) < 0 ||
          radSign(radSub(RAD_ONE, cosSquared)) < 0 ||
          (cosSign === 0) !== radIsZero(cosSquared)
        )
          return false;
        const target = claim.target;
        if (target.kind !== 'rays' && target.kind !== 'dihedral' && cosSign < 0) return false;
        const vectorAngle = (first: V3, second: V3, signed: boolean): boolean => {
          if (vIsZero(first) || vIsZero(second)) return false;
          const dot = vDot(first, second);
          const squared = radDiv(radSquare(dot), radMul(vLenSq(first), vLenSq(second)));
          const sign = radSign(dot);
          return !!squared && radEq(cosSquared, squared) && cosSign === (signed ? sign : sign === 0 ? 0 : 1);
        };
        switch (target.kind) {
          case 'rays':
            return vectorAngle(direction([target.at, target.first]), direction([target.at, target.second]), true);
          case 'lines':
            return vectorAngle(direction(target.first), direction(target.second), false);
          case 'planes':
            return vectorAngle(plane(target.first).normal, plane(target.second).normal, false);
          case 'line-plane': {
            const line = direction(target.line),
              normal = plane(target.plane).normal;
            const sineSquared = radDiv(radSquare(vDot(line, normal)), radMul(vLenSq(line), vLenSq(normal)));
            return !!sineSquared && radEq(cosSquared, radSub(RAD_ONE, sineSquared));
          }
          case 'dihedral': {
            const edge = direction(target.edge),
              base = point(target.edge[0]);
            const side = (id: string): V3 => {
              const delta = vSub(point(id), base);
              const along = radDiv(vDot(delta, edge), vLenSq(edge));
              if (!along) throw new Error('Undefined edge projection');
              return vSub(delta, vScale(edge, along));
            };
            return vectorAngle(side(target.first), side(target.second), true);
          }
        }
      }
      case 'planes-perpendicular':
        return radIsZero(vDot(plane(claim.first).normal, plane(claim.second).normal));
      case 'distance-between-lines-sq': {
        const first = direction(claim.first),
          second = direction(claim.second),
          delta = vSub(point(claim.second[0]), point(claim.first[0])),
          normal = vCross(first, second);
        const squared = vIsZero(normal)
          ? radDiv(vLenSq(vCross(delta, first)), vLenSq(first))
          : radDiv(radSquare(vDot(delta, normal)), vLenSq(normal));
        return radSign(claim.value) >= 0 && !!squared && radEq(squared, claim.value);
      }
      case 'distance-to-line-sq': {
        const line = direction(claim.line);
        const squared = radDiv(vLenSq(vCross(vSub(point(claim.point), point(claim.line[0])), line)), vLenSq(line));
        return radSign(claim.value) >= 0 && !!squared && radEq(squared, claim.value);
      }
      case 'regular-polygon': {
        const n = claim.cycle.length;
        if (![3, 4, 6, 8, 12].includes(n) || new Set(claim.cycle).size !== n) return false;
        const vertices = claim.cycle.map(point);
        if (vertices.some((v, i) => vertices.slice(i + 1).some((w) => vEq(v, w)))) return false;
        const edges = vertices.map((v, i) => vSub(vertices[(i + 1) % n], v));
        const length = vLenSq(edges[0]),
          normal = vCross(edges[0], edges[1]);
        const twiceCos = n === 8 || n === 12 ? radSqrt(radFromInt(n === 8 ? 2 : 3))! : radFromInt(n === 3 ? -1 : n === 4 ? 0 : 1);
        return (
          !radIsZero(length) &&
          !vIsZero(normal) &&
          edges.every(
            (edge, i) =>
              radEq(vLenSq(edge), length) &&
              radIsZero(vDot(edge, normal)) &&
              radEq(radMul(radFromInt(2), vDot(edge, edges[(i + 1) % n])), radMul(twiceCos, length)) &&
              radSign(vDot(vCross(edge, edges[(i + 1) % n]), normal)) > 0,
          )
        );
      }
      case 'polygon-centre':
        return (
          holds(snapshot, { kind: 'regular-polygon', cycle: claim.cycle }) && vEq(point(claim.point), vCentroid(claim.cycle.map(point)))
        );
      case 'parallel-directions':
        return vParallel(direction(claim.first), direction(claim.second));
      case 'equal-directed-segments':
        return vEq(direction(claim.first), direction(claim.second));
      case 'foot-plane': {
        const carrier = plane(claim.plane),
          delta = vSub(point(claim.point), point(claim.foot));
        return member(claim.foot, carrier) && vParallel(delta, carrier.normal);
      }
      case 'equal-plane-distances': {
        const a = distanceSq(claim.first, claim.plane),
          b = distanceSq(claim.second, claim.plane);
        return !!a && !!b && radEq(a, b);
      }
      case 'triangle-area-sq': {
        if (claim.triangle.length !== 3 || new Set(claim.triangle).size !== 3 || radSign(claim.value) < 0) return false;
        const [a, b, c] = claim.triangle.map(point);
        return radEq(claim.value, radDiv(vLenSq(vCross(vSub(b, a), vSub(c, a))), radFromInt(4))!);
      }
      case 'solid-volume-sq': {
        if (radSign(claim.value) <= 0) return false;
        const measures = nativeSolidMeasures(snapshot, claim.vertices, point);
        return !!measures && radEq(claim.value, radSquare(measures.volume));
      }
      case 'solid-surface-area': {
        const terms = canonicalSurfaceTerms(claim.terms);
        if (!terms?.length) return false;
        // A native total, or any strictly convex vertex set of the figure: the hull is exterior faces only.
        const measures = nativeSolidMeasures(snapshot, claim.vertices, point) ?? hullMeasures(snapshot, claim.vertices, point);
        return !!measures && stableKey(terms) === stableKey(canonicalSurfaceTerms(measures.surfaceTerms));
      }
      case 'tetra-volume-sq': {
        if (claim.tetra.length !== 4 || new Set(claim.tetra).size !== 4 || radSign(claim.value) < 0) return false;
        const [a, b, c, d] = claim.tetra.map(point);
        return radEq(claim.value, radDiv(radSquare(vDot(vSub(b, a), vCross(vSub(c, a), vSub(d, a)))), radFromInt(36))!);
      }
      case 'square': {
        const [a, b, c, d] = claim.cycle.map(point);
        const ab = vSub(b, a),
          bc = vSub(c, b);
        return !vIsZero(ab) && radEq(vLenSq(ab), vLenSq(bc)) && radIsZero(vDot(ab, bc)) && vEq(vAdd(a, c), vAdd(b, d));
      }
      case 'centre':
        return (
          holds(snapshot, { kind: 'square', cycle: claim.square }) &&
          vEq(point(claim.point), vMid(point(claim.square[0]), point(claim.square[2])))
        );
      case 'division':
        return (
          !vEq(point(claim.a), point(claim.b)) &&
          vEq(point(claim.point), vAdd(point(claim.a), vScale(vSub(point(claim.b), point(claim.a)), claim.t)))
        );
      case 'in-plane':
        return member(claim.point, plane(claim.plane));
      case 'on-line':
        return vIsZero(vCross(vSub(point(claim.point), point(claim.line[0])), direction(claim.line)));
      case 'line-in-plane':
        direction(claim.line);
        return claim.line.every((id) => member(id, plane(claim.plane)));
      case 'orthogonal-directions':
        return radIsZero(vDot(direction(claim.first), direction(claim.second)));
      case 'line-perp-plane':
        return vParallel(direction(claim.line), plane(claim.plane).normal);
      case 'foot-line': {
        direction(claim.line);
        const foot = footOnLine(point(claim.point), point(claim.line[0]), point(claim.line[1]));
        return !!foot && vEq(foot, point(claim.foot));
      }
      case 'length-sq':
        return radSign(claim.value) >= 0 && radEq(vLenSq(direction(claim.segment)), claim.value);
      case 'length-ratio-sq': {
        if (radSign(claim.value) <= 0) return false;
        const numerator = vLenSq(direction(claim.numerator)),
          denominator = vLenSq(direction(claim.denominator));
        const ratio = radDiv(numerator, denominator);
        return !!ratio && radEq(ratio, claim.value);
      }
      case 'distance-sq': {
        const squared = distanceSq(claim.point, claim.plane);
        return radSign(claim.value) >= 0 && !!squared && radEq(squared, claim.value);
      }
    }
  } catch {
    return false;
  }
}
