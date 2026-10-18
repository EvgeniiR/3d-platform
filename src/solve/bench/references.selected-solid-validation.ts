/** Declared supporting facets certify a complete selected convex body independently of production hulls. */
import { radIsZero, radSign } from '../../math/rad';
import { vCross, vDot, vEq, vIsZero, vSub, type V3 } from '../../math/vec3';
import type { LibraryTask } from '../../tasks/library';
import { need, type RecordCheck } from './references.geometry';

export function selectedReferenceSolidFaces(
  source: LibraryTask,
  p: (name: string) => V3,
  declared: readonly (readonly string[])[],
  check: RecordCheck,
): { readonly faces: readonly (readonly string[])[]; readonly valid: boolean } {
  const body = source.slots.body;
  if (Object.keys(source.slots).length !== 1 || !Array.isArray(body) || body.length !== 1)
    throw new Error('Reference validation: unsupported selected solid target');
  const index = /^polyhedron-([1-9]\d*)$/u.exec(body[0]);
  if (!index) throw new Error('Reference validation: missing selected solid identity');
  const selected = need(source.polyhedra?.[Number(index[1]) - 1], 'missing selected solid vertices');
  let valid = true;
  const record = (claim: string, holds: boolean): void => {
    valid &&= holds;
    check(claim, holds, 'construction');
  };
  const vertices = new Set(selected),
    used = new Set(declared.flat());
  record(
    'The declared solid boundary uses exactly the vertices of the authored target',
    selected.length >= 4 &&
      selected.length <= 40 &&
      vertices.size === selected.length &&
      used.size === vertices.size &&
      [...used].every((id) => vertices.has(id)) &&
      selected.every((a, i) => selected.slice(i + 1).every((b) => !vEq(p(a), p(b)))),
  );
  const edges = new Map<string, number[]>(),
    facetKeys = new Set<string>();
  for (const [at, face] of declared.entries()) {
    const key = [...face].sort().join('/');
    let holds = face.length >= 3 && new Set(face).size === face.length && face.every((id) => vertices.has(id)) && !facetKeys.has(key);
    facetKeys.add(key);
    if (holds) {
      const points = face.map(p),
        normal = vCross(vSub(points[1], points[0]), vSub(points[2], points[0]));
      holds = !vIsZero(normal) && points.every((point) => radIsZero(vDot(normal, vSub(point, points[0]))));
      const outside = selected.filter((id) => !face.includes(id)).map((id) => radSign(vDot(normal, vSub(p(id), points[0]))));
      holds &&= outside.length > 0 && (outside.every((sign) => sign > 0) || outside.every((sign) => sign < 0));
      // A strict cyclic face, including every coplanar selected vertex, disallows overlapping fans.
      holds &&= points.every((a, i) => {
        const b = points[(i + 1) % points.length];
        return points.every(
          (c, j) => j === i || j === (i + 1) % points.length || radSign(vDot(vCross(vSub(b, a), vSub(c, a)), normal)) > 0,
        );
      });
    }
    record(`Facet ${at + 1} is a complete strictly convex supporting face`, holds);
    face.forEach((a, i) => {
      const edge = [a, face[(i + 1) % face.length]].sort().join('/');
      edges.set(edge, [...(edges.get(edge) ?? []), at]);
    });
  }
  const reached = new Set<number>();
  const visit = (at: number): void => {
    if (reached.has(at)) return;
    reached.add(at);
    for (const incident of edges.values()) if (incident.includes(at)) incident.forEach(visit);
  };
  if (declared.length) visit(0);
  record(
    'The supporting facets form one closed boundary with every edge counted twice',
    declared.length >= 4 &&
      [...edges.values()].every((incident) => incident.length === 2 && incident[0] !== incident[1]) &&
      reached.size === declared.length &&
      vertices.size - edges.size + declared.length === 2,
  );
  return { faces: declared, valid };
}
