/**
 * Which relation a body has to the figure it sits in: inscribed in it, circumscribed about it.
 *
 * The relation is never stored. It is read from the resolved geometry every time, so a name
 * that says «вписанный в куб» cannot outlive the edit that made it false (D-013), and a body
 * built through the forms or loaded from an older document is named the same as one built by
 * the one-press action. One entry per scene value holds what the readings share.
 */

import { convexHullFaces, type HullInput } from '../geometry/hull';
import { classifyPolyhedron, type PolyhedronKind } from '../geometry/polyhedronKind';
import { RAD_ONE, radDiv, radEq, radIsZero, radMul, radSign, radSub, type Rad } from '../math/rad';
import { type V3, vAdd, vCross, vDot, vEq, vIsZero, vLenSq, vScale, vSub } from '../math/vec3';
import { type BodyGeometry, resolveBodies } from './bodies';
import { sameSet } from './definitions';
import { faceCircumcircle, faceIncircle } from './faceCircles';
import { resolvedPolyhedraOf } from './polyhedra';
import { resolveScene } from './resolveScene';
import { coneSphere, cylinderSphere, polyhedronSphere, type SphereOutcome } from './sphereCenters';
import type { InscriptionKind, Scene } from './types';

/** What a body can be inscribed in or circumscribed about. */
export type BodyHost = { kind: 'figure' } | { kind: 'polyhedron'; id: string } | { kind: 'body'; id: string };

export interface BodyRelation {
  relation: InscriptionKind;
  host: BodyHost;
}

export interface FigureHull {
  /** Faces in the hull's contour order, normals outward. */
  faces: { ids: string[]; positions: V3[] }[];
}

type HullFace = FigureHull['faces'][number];

interface SceneFacts {
  inputs: HullInput[];
  hull: FigureHull | null;
  kind: PolyhedronKind | null;
  /** The resolved geometry of each body that resolves. */
  geometries: ReadonlyMap<string, BodyGeometry>;
  /** The sphere of the figure, of a polyhedron on points (by id) or of a body (by id), computed on first ask. */
  sphere(host: BodyHost, sphere: InscriptionKind): SphereOutcome | null;
  relations: Map<string, BodyRelation | null>;
}

const cache = new WeakMap<Scene, SceneFacts>();

function factsOf(scene: Scene): SceneFacts {
  let facts = cache.get(scene);
  if (facts) return facts;
  facts = readFacts(scene);
  cache.set(scene, facts);
  return facts;
}

function readFacts(scene: Scene): SceneFacts {
  const resolved = resolveScene(scene);
  const geometries = new Map<string, BodyGeometry>();
  for (const body of resolveBodies(scene, resolved)) if (body.geometry) geometries.set(body.id, body.geometry);

  const vertices = resolved.points.filter((point) => point.role === 'vertex');
  const inputs: HullInput[] = vertices.flatMap((point) => (point.position ? [{ id: point.id, position: point.position }] : []));
  let hull: FigureHull | null = null;
  let kind: PolyhedronKind | null = null;
  if (vertices.length >= 4 && inputs.length === vertices.length) {
    const found = convexHullFaces(inputs);
    if (found.warning === null && found.faces.length > 0) {
      const positions = new Map(inputs.map((input) => [input.id, input.position]));
      const faces = found.faces.map((ids) => ({ ids, positions: ids.map((id) => positions.get(id) as V3) }));
      hull = { faces };
      // The same indexing as the polyhedron on points: the unique ids in face order.
      const index = new Map<string, number>();
      const corners: V3[] = [];
      for (const face of faces) {
        face.ids.forEach((id, at) => {
          if (!index.has(id)) {
            index.set(id, corners.length);
            corners.push(face.positions[at]);
          }
        });
      }
      kind = classifyPolyhedron(
        corners,
        faces.map((face) => face.ids.map((id) => index.get(id) as number)),
      );
    }
  }

  const spheres = new Map<string, SphereOutcome | null>();
  const sphere = (host: BodyHost, which: InscriptionKind): SphereOutcome | null => {
    const key = `${host.kind}:${host.kind === 'figure' ? '' : host.id}:${which}`;
    if (spheres.has(key)) return spheres.get(key) ?? null;
    let outcome: SphereOutcome | null = null;
    if (host.kind === 'figure') {
      outcome = hull ? polyhedronSphere(inputs, which) : null;
    } else if (host.kind === 'polyhedron') {
      const refs = scene.polyhedra.find((polyhedron) => polyhedron.id === host.id)?.refs ?? [];
      const points = refs.flatMap((id) => {
        const position = resolved.byId.get(id)?.position;
        return position ? [{ id, position }] : [];
      });
      outcome = refs.length > 0 && points.length === refs.length ? polyhedronSphere(points, which) : null;
    } else {
      const geometry = geometries.get(host.id);
      outcome = !geometry
        ? null
        : geometry.kind === 'cone'
          ? coneSphere(geometry, which)
          : geometry.kind === 'cylinder'
            ? cylinderSphere(geometry, which)
            : null;
    }
    spheres.set(key, outcome);
    return outcome;
  };
  return { inputs, hull, kind, geometries, sphere, relations: new Map() };
}

/** The school kind of the figure, or null when it is not a closed polyhedron. */
export function figureKind(scene: Scene): PolyhedronKind | null {
  return factsOf(scene).kind;
}

/** Hull faces (ids and positions, outward) of the figure, or null when it is not a closed polyhedron. */
export function figureHull(scene: Scene): FigureHull | null {
  return factsOf(scene).hull;
}

const faceNormal = (face: HullFace): V3 => vCross(vSub(face.positions[1], face.positions[0]), vSub(face.positions[2], face.positions[0]));

function faceOf(hull: FigureHull, ids: readonly string[]): HullFace | null {
  return hull.faces.find((face) => sameSet(face.ids, ids)) ?? null;
}

/**
 * The face opposite a base in a right prism: the same number of corners, no corner in common,
 * parallel to the base, with every other vertex of the figure on one of the two and every other
 * face perpendicular to the base.
 */
export function rightPrismTop(hull: FigureHull, baseIds: readonly string[]): string[] | null {
  const base = faceOf(hull, baseIds);
  if (!base) return null;
  const baseNormal = faceNormal(base);
  const vertices = new Set(hull.faces.flatMap((face) => face.ids));
  for (const top of hull.faces) {
    if (top.ids.length !== base.ids.length || top.ids.some((id) => base.ids.includes(id))) continue;
    if (!vIsZero(vCross(baseNormal, faceNormal(top)))) continue;
    if (vertices.size !== base.ids.length + top.ids.length) continue;
    const sides = hull.faces.filter((face) => face !== base && face !== top);
    if (sides.every((face) => radIsZero(vDot(faceNormal(face), baseNormal)))) return [...top.ids];
  }
  return null;
}

/** The one vertex outside a base when the figure is a pyramid on it, else null. */
export function pyramidApex(hull: FigureHull, baseIds: readonly string[]): string | null {
  const vertices = new Set(hull.faces.flatMap((face) => face.ids));
  if (vertices.size !== baseIds.length + 1 || !baseIds.every((id) => vertices.has(id))) return null;
  return [...vertices].find((id) => !baseIds.includes(id)) ?? null;
}

type Circle = { center: V3; radiusSq: Rad };

function circleOf(positions: readonly V3[], relation: InscriptionKind): Circle | null {
  const outcome = relation === 'inscribed' ? faceIncircle(positions) : faceCircumcircle(positions);
  return outcome.ok ? outcome.circle : null;
}

const RELATIONS: readonly InscriptionKind[] = ['inscribed', 'circumscribed'];

function sameCircle(circle: Circle | null, center: V3, radiusSq: Rad): boolean {
  return circle !== null && vEq(circle.center, center) && radEq(circle.radiusSq, radiusSq);
}

/**
 * Whether a body is inscribed in or circumscribed about the figure, a polyhedron on points or
 * another round body — read from the current geometry, never from how the body was built.
 */
export function bodyRelation(scene: Scene, bodyId: string): BodyRelation | null {
  const facts = factsOf(scene);
  if (facts.relations.has(bodyId)) return facts.relations.get(bodyId) ?? null;
  const geometry = facts.geometries.get(bodyId);
  const found = geometry ? recognize(scene, facts, bodyId, geometry) : null;
  facts.relations.set(bodyId, found);
  return found;
}

function recognize(scene: Scene, facts: SceneFacts, bodyId: string, geometry: BodyGeometry): BodyRelation | null {
  const { hull } = facts;
  if (geometry.kind === 'sphere') {
    const hosts: BodyHost[] = [
      { kind: 'figure' },
      ...scene.polyhedra.map((polyhedron): BodyHost => ({ kind: 'polyhedron', id: polyhedron.id })),
    ];
    for (const body of scene.bodies) if (body.id !== bodyId && body.kind !== 'sphere') hosts.push({ kind: 'body', id: body.id });
    for (const host of hosts) {
      for (const relation of RELATIONS) {
        const outcome = facts.sphere(host, relation);
        if (outcome?.ok && vEq(outcome.center, geometry.center) && radEq(outcome.radiusSq, geometry.radiusSq)) return { relation, host };
      }
    }
    return null;
  }
  // A frustum is neither inscribed in nor circumscribed about a host: no relation names it.
  if (geometry.kind === 'frustum') return null;
  if (geometry.kind === 'cylinder') {
    if (!hull) return null;
    for (const face of hull.faces) {
      const topIds = rightPrismTop(hull, face.ids);
      const top = topIds && faceOf(hull, topIds);
      if (!top) continue;
      for (const relation of RELATIONS) {
        const lower = circleOf(face.positions, relation);
        const upper = circleOf(top.positions, relation);
        if (!lower || !upper) continue;
        const straight = sameCircle(lower, geometry.base, geometry.radiusSq) && sameCircle(upper, geometry.top, geometry.radiusSq);
        const flipped = sameCircle(lower, geometry.top, geometry.radiusSq) && sameCircle(upper, geometry.base, geometry.radiusSq);
        if (straight || flipped) return { relation, host: { kind: 'figure' } };
      }
    }
    return null;
  }
  if (hull) {
    for (const face of hull.faces) {
      const apexId = pyramidApex(hull, face.ids);
      if (apexId === null) continue;
      const apexAt = hull.faces
        .flatMap((item) => item.ids.map((id, at) => ({ id, position: item.positions[at] })))
        .find((item) => item.id === apexId);
      if (!apexAt || !vEq(apexAt.position, geometry.apex)) continue;
      // The axis stands on the base plane at a right angle.
      if (!vIsZero(vCross(vSub(geometry.apex, geometry.base), faceNormal(face)))) continue;
      for (const relation of RELATIONS) {
        if (sameCircle(circleOf(face.positions, relation), geometry.base, geometry.radiusSq)) return { relation, host: { kind: 'figure' } };
      }
    }
  }
  for (const [id, other] of facts.geometries) {
    if (id === bodyId || other.kind !== 'cylinder' || !radEq(other.radiusSq, geometry.radiusSq)) continue;
    const ends =
      (vEq(other.base, geometry.base) && vEq(other.top, geometry.apex)) ||
      (vEq(other.base, geometry.apex) && vEq(other.top, geometry.base));
    if (ends) return { relation: 'inscribed', host: { kind: 'body', id } };
  }
  return null;
}

/* ───────────────────────────── similar bodies with one centre ───────────────────────────── */

/**
 * Two bodies that are one homothety of each other about a common point: the part cut off a cone or a
 * pyramid by a plane parallel to its base, and the whole. `k` is the ratio of the part to the whole
 * (below 1), the exact ratio of their heights.
 */
export interface Similarity {
  part: BodyHost;
  whole: BodyHost;
  k: Rad;
  centre: V3;
}

interface Shape {
  host: BodyHost;
  /** A cone: its apex, the centre of its base and the squared radius. */
  cone?: { apex: V3; base: V3; radiusSq: Rad };
  /** A polyhedron: its corners (the vertices that are not in the middle of an edge or of a face). */
  corners?: V3[];
}

const similarityCache = new WeakMap<Scene, Similarity[]>();

function cornersOf(faces: readonly { positions: readonly V3[] }[]): V3[] {
  const corners: V3[] = [];
  for (const face of faces) {
    const n = face.positions.length;
    for (let i = 0; i < n; i += 1) {
      const before = face.positions[(i + n - 1) % n];
      const here = face.positions[i];
      const after = face.positions[(i + 1) % n];
      if (!vIsZero(vCross(vSub(here, before), vSub(after, here))) && !corners.some((known) => vEq(known, here))) corners.push(here);
    }
  }
  return corners;
}

/** Image of the corners of `whole` under the homothety about `centre` with ratio `t`, as a set equal to `part`. */
function isHomothety(whole: readonly V3[], part: readonly V3[], centre: V3, t: Rad): boolean {
  if (whole.length !== part.length) return false;
  return whole.every((corner) => {
    const image = vAdd(centre, vScale(vSub(corner, centre), t));
    return part.some((other) => vEq(other, image));
  });
}

/** The ratio `t` of the homothety about `centre` taking `whole` to `part`, if there is one. */
function polyhedronRatio(whole: readonly V3[], part: readonly V3[], centre: V3): Rad | null {
  const origin = whole.find((corner) => !vEq(corner, centre));
  if (!origin) return null;
  const arm = vSub(origin, centre);
  for (const candidate of part) {
    if (vEq(candidate, centre)) continue;
    const image = vSub(candidate, centre);
    if (!vIsZero(vCross(arm, image)) || radSign(vDot(arm, image)) <= 0) continue;
    const t = radDiv(vDot(arm, image), vLenSq(arm));
    if (t !== null && !radEq(t, RAD_ONE) && isHomothety(whole, part, centre, t)) return t;
  }
  return null;
}

function coneRatio(whole: NonNullable<Shape['cone']>, part: NonNullable<Shape['cone']>): Rad | null {
  if (!vEq(whole.apex, part.apex)) return null;
  const a = vSub(whole.base, whole.apex);
  const b = vSub(part.base, part.apex);
  if (!vIsZero(vCross(a, b)) || radSign(vDot(a, b)) <= 0) return null;
  const t = radDiv(vDot(a, b), vLenSq(a));
  if (t === null || radEq(t, RAD_ONE)) return null;
  return radEq(part.radiusSq, radMul(radMul(t, t), whole.radiusSq)) ? t : null;
}

/**
 * Every pair of cones, or of polyhedra (the figure and the polyhedra on points), that are similar with
 * one centre — read from the current geometry, so an edit that breaks the similarity drops the claim (D-013).
 * Two cones share the apex and the axis; two polyhedra share a corner and are images of each other under
 * the homothety about it.
 */
export function similarities(scene: Scene): Similarity[] {
  const known = similarityCache.get(scene);
  if (known) return known;
  const facts = factsOf(scene);
  const shapes: Shape[] = [];
  if (facts.hull) shapes.push({ host: { kind: 'figure' }, corners: cornersOf(facts.hull.faces) });
  for (const found of resolvedPolyhedraOf(scene)) {
    if (found.error === null && found.faces.length > 0)
      shapes.push({ host: { kind: 'polyhedron', id: found.id }, corners: cornersOf(found.faces) });
  }
  for (const [id, geometry] of facts.geometries) {
    if (geometry.kind === 'cone')
      shapes.push({ host: { kind: 'body', id }, cone: { apex: geometry.apex, base: geometry.base, radiusSq: geometry.radiusSq } });
  }
  const found: Similarity[] = [];
  for (let i = 0; i < shapes.length; i += 1) {
    for (let j = i + 1; j < shapes.length; j += 1) {
      const [x, y] = [shapes[i], shapes[j]];
      let centre: V3 | null = null;
      let t: Rad | null = null;
      if (x.cone && y.cone) {
        t = coneRatio(x.cone, y.cone);
        centre = x.cone.apex;
      } else if (x.corners && y.corners) {
        centre = x.corners.find((corner) => (y.corners as V3[]).some((other) => vEq(other, corner))) ?? null;
        // A common corner other than the first may be the centre: try each.
        for (const common of x.corners.filter((corner) => (y.corners as V3[]).some((other) => vEq(other, corner)))) {
          t = polyhedronRatio(x.corners, y.corners, common);
          if (t !== null) {
            centre = common;
            break;
          }
        }
      }
      if (t === null || centre === null) continue;
      // t takes x to y; the part is the smaller one.
      if (radSign(radSub(t, RAD_ONE)) < 0) found.push({ part: y.host, whole: x.host, k: t, centre });
      else {
        const k = radDiv(RAD_ONE, t);
        if (k !== null) found.push({ part: x.host, whole: y.host, k, centre });
      }
    }
  }
  similarityCache.set(scene, found);
  return found;
}

/** The similarities a body, a polyhedron or the figure takes part in. */
export function similaritiesOf(scene: Scene, host: BodyHost): Similarity[] {
  const same = (a: BodyHost, b: BodyHost): boolean => a.kind === b.kind && (a.kind === 'figure' || (b.kind !== 'figure' && a.id === b.id));
  return similarities(scene).filter((item) => same(item.part, host) || same(item.whole, host));
}
