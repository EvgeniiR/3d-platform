import { tr } from '../i18n/messages';
/**
 * Round solids of the scene, resolved from their definitions.
 *
 * A cylinder, a cone, a frustum of a cone and a sphere are not describable by a list of faces, so they live
 * beside the polyhedron rather than inside it (D-001 as amended). What they share with
 * everything else in the scene is how they are stored: by meaning. The axis is a pair of
 * points, the radius is a definition and not a number, and moving a vertex moves the
 * solid that was built on it — “cone inscribed in a pyramid” stays inscribed when the
 * pyramid is resized.
 *
 * The radius is returned squared, for the same reason as in `faceCircles`: r² stays
 * inside the exact numbers where r itself does not, and the square root is taken at the
 * border where the label is written.
 */

import type { Solid } from '../geometry/quadric';
import { displayName } from '../math/format';
import { radDiv, radMul, radSign, radSub, radToNumber, type Rad } from '../math/rad';
import { ExprError, parseExact } from '../math/parse';
import { vApprox, vCross, vDot, vEq, vIsZero, vLenSq, vSub, type V3 } from '../math/vec3';
import { faceCircumcircle, faceIncircle } from './faceCircles';
import type { BodyRadius, NewBody, ResolvedScene, Scene, SceneBody } from './types';

export type BodyGeometry =
  | { kind: 'cylinder'; base: V3; top: V3; radiusSq: Rad }
  | { kind: 'cone'; base: V3; apex: V3; radiusSq: Rad }
  /** A cone cut by a plane parallel to its base: `radiusSq` is the lower base's, `topRadiusSq` the smaller upper one's. */
  | { kind: 'frustum'; base: V3; top: V3; radiusSq: Rad; topRadiusSq: Rad }
  | { kind: 'sphere'; center: V3; radiusSq: Rad };

export interface ResolvedBody {
  id: string;
  kind: SceneBody['kind'];
  color: SceneBody['color'];
  bold: boolean;
  /** The geometry of the body, or null if the definition does not give a body. */
  geometry: BodyGeometry | null;
  error: string | null;
}

/**
 * Resolve one body against an arbitrary point provider (also used by dependent points).
 *
 * `bodyAt` answers for another body when the radius is taken from one (`body-radius`); a caller
 * that has no scene of bodies leaves it out, and such a radius is then refused in words.
 */
export function resolveBodyGeometry(
  body: NewBody | SceneBody,
  at: (id: string) => V3 | string,
  bodyAt?: (id: string) => BodyGeometry | string,
): BodyGeometry | string {
  const radiusSq = resolveRadius(body.radius, at, bodyAt);
  if (typeof radiusSq === 'string') return radiusSq;
  if (radSign(radiusSq) <= 0) return tr('Радиус должен быть положительным');

  if (body.kind === 'sphere') {
    const center = at(body.center);
    return typeof center === 'string' ? center : { kind: 'sphere', center, radiusSq };
  }

  const bottom = at(body.base);
  if (typeof bottom === 'string') return bottom;
  const other = at(body.kind === 'cone' ? body.apex : body.top);
  if (typeof other === 'string') return other;
  if (vEq(bottom, other)) {
    return body.kind === 'cone'
      ? tr('Вершина конуса совпала с центром основания: высоты нет')
      : body.kind === 'frustum'
        ? tr('Центры оснований усечённого конуса совпали: высоты нет')
        : tr('Центры оснований цилиндра совпали: высоты нет');
  }
  if (body.kind === 'frustum') {
    const topRadiusSq = resolveRadius(body.topRadius, at, bodyAt);
    if (typeof topRadiusSq === 'string') return topRadiusSq;
    if (radSign(topRadiusSq) <= 0) return tr('Радиус должен быть положительным');
    // The lower base is the larger one; equal radii make a cylinder and a larger upper one an inverted cone.
    if (radSign(radSub(radiusSq, topRadiusSq)) <= 0)
      return tr('Радиус верхнего основания усечённого конуса должен быть меньше радиуса нижнего');
    return { kind: 'frustum', base: bottom, top: other, radiusSq, topRadiusSq };
  }
  return body.kind === 'cylinder'
    ? { kind: 'cylinder', base: bottom, top: other, radiusSq }
    : { kind: 'cone', base: bottom, apex: other, radiusSq };
}

/**
 * A resolved round solid in the plain numbers a drawing uses.
 *
 * One conversion, asked by the 3D scene, both flat drawings, and a section lying on the
 * body's own surface. Two copies could put the surface in two different places, and then
 * a circular cut would dash against the wrong half of its own body.
 */
export function solidOfBody(shape: BodyGeometry, radiusSq: number): Solid {
  const radius = Math.sqrt(Math.max(0, radiusSq));
  return shape.kind === 'sphere'
    ? { kind: 'sphere', center: vApprox(shape.center), radius }
    : shape.kind === 'cylinder'
      ? { kind: 'cylinder', base: vApprox(shape.base), top: vApprox(shape.top), radius }
      : shape.kind === 'frustum'
        ? {
            kind: 'frustum',
            base: vApprox(shape.base),
            top: vApprox(shape.top),
            radius,
            topRadius: Math.sqrt(Math.max(0, radToNumber(shape.topRadiusSq))),
          }
        : { kind: 'cone', base: vApprox(shape.base), apex: vApprox(shape.apex), radius };
}

/**
 * Every body of a scene resolved once, by id. A body whose radius is another body's resolves
 * through the same table, so a chain of bodies is computed once and a cycle is told apart from
 * a long chain: the body that meets itself on the way gets the sentence, and so does every
 * body that waits for it.
 */
export function sceneBodyLookup(bodies: readonly SceneBody[], at: (id: string) => V3 | string): (id: string) => BodyGeometry | string {
  const done = new Map<string, BodyGeometry | string>();
  const visiting = new Set<string>();
  const lookup = (id: string): BodyGeometry | string => {
    const known = done.get(id);
    if (known !== undefined) return known;
    const body = bodies.find((candidate) => candidate.id === id);
    if (!body) return tr('Тело, радиус которого взят, удалено');
    if (visiting.has(id)) return tr('Радиусы тел заданы друг через друга по кругу');
    visiting.add(id);
    const geometry = resolveBodyGeometry(body, at, lookup);
    visiting.delete(id);
    done.set(id, geometry);
    return geometry;
  };
  return lookup;
}

/** The point of a resolved scene by id, or the reason in words — what a body's points are looked up through. */
function resolvedPointAt(resolved: ResolvedScene): (id: string) => V3 | string {
  return (id) => {
    const point = resolved.byId.get(id);
    if (!point) return tr('Точка {{0}} не найдена', [id]);
    if (!point.position) return tr('Точка {{0}} не вычислена', [displayName(point.name)]);
    return point.position;
  };
}

export function resolveBodies(scene: Scene, resolved: ResolvedScene): ResolvedBody[] {
  const lookup = sceneBodyLookup(scene.bodies, resolvedPointAt(resolved));
  return scene.bodies.map((body) => {
    const base = { id: body.id, kind: body.kind, color: body.color, bold: body.bold === true };
    const geometry = lookup(body.id);
    return typeof geometry === 'string' ? { ...base, geometry: null, error: geometry } : { ...base, geometry, error: null };
  });
}

/** The squared radius from its definition, or the reason in words. */
function resolveRadius(radius: BodyRadius, at: (id: string) => V3 | string, bodyAt?: (id: string) => BodyGeometry | string): Rad | string {
  switch (radius.kind) {
    case 'expr': {
      try {
        const value = parseExact(radius.value);
        if (radSign(value) <= 0) return tr('Радиус должен быть положительным');
        return radMul(value, value);
      } catch (error) {
        return error instanceof ExprError ? tr('Радиус: {{0}}', [error.message]) : tr('Радиус не вычисляется');
      }
    }
    case 'to-point': {
      const from = at(radius.from);
      if (typeof from === 'string') return from;
      const to = at(radius.to);
      if (typeof to === 'string') return to;
      return vLenSq(vSub(to, from));
    }
    case 'face-incircle':
    case 'face-circumcircle': {
      const positions = atAll(radius.refs, at);
      if (typeof positions === 'string') return positions;
      const outcome = radius.kind === 'face-incircle' ? faceIncircle(positions) : faceCircumcircle(positions);
      return outcome.ok ? outcome.circle.radiusSq : tr('Радиус не определён: {{0}}', [outcome.reason]);
    }
    case 'body-radius': {
      if (!bodyAt) return tr('Радиус задан через другое тело');
      const host = bodyAt(radius.bodyId);
      if (typeof host === 'string') return host;
      try {
        const factor = parseExact(radius.factor ?? '1');
        if (radSign(factor) <= 0) return tr('Множитель радиуса должен быть положительным');
        return radMul(radMul(factor, factor), host.radiusSq);
      } catch (error) {
        return error instanceof ExprError ? tr('Множитель радиуса: {{0}}', [error.message]) : tr('Радиус не вычисляется');
      }
    }
    case 'to-plane': {
      const from = at(radius.from);
      if (typeof from === 'string') return from;
      const plane = atAll(radius.refs, at);
      if (typeof plane === 'string') return plane;
      if (plane.length < 3) return tr('Для плоскости нужны три точки');
      // d² = (n·(X−P))² / |n|²: the root is never taken, so the radius stays exact wherever the division does.
      const normal = vCross(vSub(plane[1], plane[0]), vSub(plane[2], plane[0]));
      if (vIsZero(normal)) return tr('Точки плоскости, до которой отсчитан радиус, лежат на одной прямой');
      const offset = vDot(normal, vSub(from, plane[0]));
      return radDiv(radMul(offset, offset), vLenSq(normal)) ?? tr('Радиус не вычисляется');
    }
  }
}

function atAll(ids: readonly string[], at: (id: string) => V3 | string): V3[] | string {
  const positions: V3[] = [];
  for (const id of ids) {
    const point = at(id);
    if (typeof point === 'string') return point;
    positions.push(point);
  }
  return positions;
}

/** The bodies whose radius this one takes: if any of them disappears, so does this body. */
export function bodyBodyRefs(body: NewBody | SceneBody): string[] {
  const radii = body.kind === 'frustum' ? [body.radius, body.topRadius] : [body.radius];
  return radii.flatMap((radius) => (radius.kind === 'body-radius' ? [radius.bodyId] : []));
}

/** The points the body rests on: if any of them disappears, so does the body. */
export function bodyRefs(body: NewBody | SceneBody): string[] {
  const radius = radiusRefs(body.radius);
  if (body.kind === 'sphere') return [body.center, ...radius];
  if (body.kind === 'frustum') return [body.base, body.top, ...radius, ...radiusRefs(body.topRadius)];
  return body.kind === 'cone' ? [body.base, body.apex, ...radius] : [body.base, body.top, ...radius];
}

/**
 * The same body but with renamed references. Needed where points receive their identifiers
 * later than the body itself: a template names them by names.
 */
export function mapBodyRefs<T extends NewBody | SceneBody>(body: T, map: (ref: string) => string): T {
  const radius = mapRadiusRefs(body.radius, map);
  if (body.kind === 'sphere') return { ...body, center: map(body.center), radius };
  if (body.kind === 'frustum')
    return { ...body, base: map(body.base), top: map(body.top), radius, topRadius: mapRadiusRefs(body.topRadius, map) };
  return body.kind === 'cylinder'
    ? { ...body, base: map(body.base), top: map(body.top), radius }
    : { ...body, base: map(body.base), apex: map(body.apex), radius };
}

function mapRadiusRefs(radius: BodyRadius, map: (ref: string) => string): BodyRadius {
  switch (radius.kind) {
    case 'expr':
      return radius;
    case 'to-point':
      return { ...radius, from: map(radius.from), to: map(radius.to) };
    case 'to-plane':
      return { ...radius, from: map(radius.from), refs: radius.refs.map(map) };
    case 'body-radius':
      // A body id is not a point reference and stays as written.
      return radius;
    case 'face-incircle':
    case 'face-circumcircle':
      return { ...radius, refs: radius.refs.map(map) };
  }
}

function radiusRefs(radius: BodyRadius): string[] {
  switch (radius.kind) {
    case 'expr':
      return [];
    case 'to-point':
      return [radius.from, radius.to];
    case 'to-plane':
      return [radius.from, ...radius.refs];
    case 'body-radius':
      return [];
    case 'face-incircle':
    case 'face-circumcircle':
      return radius.refs;
  }
}
