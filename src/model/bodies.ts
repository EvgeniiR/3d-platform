import { tr } from '../i18n/messages';
/**
 * Round solids of the scene, resolved from their definitions.
 *
 * A cylinder, a cone and a sphere are not describable by a list of faces, so they live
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
import { radMul, radSign, type Rad } from '../math/rad';
import { ExprError, parseExact } from '../math/parse';
import { vApprox, vEq, vLenSq, vSub, type V3 } from '../math/vec3';
import { faceCircumcircle, faceIncircle } from './faceCircles';
import type { BodyRadius, NewBody, ResolvedScene, Scene, SceneBody } from './types';

export type BodyGeometry =
  | { kind: 'cylinder'; base: V3; top: V3; radiusSq: Rad }
  | { kind: 'cone'; base: V3; apex: V3; radiusSq: Rad }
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

/** Resolve one body against an arbitrary point provider (also used by dependent points). */
export function resolveBodyGeometry(
  body: NewBody | SceneBody,
  at: (id: string) => V3 | string,
): BodyGeometry | string {
  const radiusSq = resolveRadius(body.radius, at);
  if (typeof radiusSq === 'string') return radiusSq;
  if (radSign(radiusSq) <= 0) return tr("Радиус должен быть положительным");

  if (body.kind === 'sphere') {
    const center = at(body.center);
    return typeof center === 'string' ? center : { kind: 'sphere', center, radiusSq };
  }

  const bottom = at(body.base);
  if (typeof bottom === 'string') return bottom;
  const other = at(body.kind === 'cylinder' ? body.top : body.apex);
  if (typeof other === 'string') return other;
  if (vEq(bottom, other)) {
    return body.kind === 'cylinder'
      ? tr("Основания цилиндра стоят в одной точке: высоты нет")
      : tr("Вершина конуса совпала с центром основания: высоты нет");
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
      : { kind: 'cone', base: vApprox(shape.base), apex: vApprox(shape.apex), radius };
}

export function resolveBodies(scene: Scene, resolved: ResolvedScene): ResolvedBody[] {
  return scene.bodies.map((body) => {
    const base = { id: body.id, kind: body.kind, color: body.color, bold: body.bold === true };
    const failed = (error: string): ResolvedBody => ({ ...base, geometry: null, error });

    const at = (id: string): V3 | string => {
      const point = resolved.byId.get(id);
      if (!point) return tr("Точка {{0}} не найдена", [id]);
      if (!point.position) return tr("Точка {{0}} не вычислена", [displayName(point.name)]);
      return point.position;
    };

    const geometry = resolveBodyGeometry(body, at);
    return typeof geometry === 'string' ? failed(geometry) : { ...base, geometry, error: null };
  });
}

/** The squared radius from its definition, or the reason in words. */
function resolveRadius(radius: BodyRadius, at: (id: string) => V3 | string): Rad | string {
  switch (radius.kind) {
    case 'expr': {
      try {
        const value = parseExact(radius.value);
        if (radSign(value) <= 0) return tr("Радиус должен быть положительным");
        return radMul(value, value);
      } catch (error) {
        return error instanceof ExprError ? tr("Радиус: {{0}}", [error.message]) : tr("Радиус не вычисляется");
      }
    }
    case 'to-point': {
      const from = at(radius.from);
      if (typeof from === 'string') return from;
      const to = at(radius.to);
      if (typeof to === 'string') return to;
      return vLenSq(vSub(to, from));
    }
    default: {
      const positions: V3[] = [];
      for (const ref of radius.refs) {
        const point = at(ref);
        if (typeof point === 'string') return point;
        positions.push(point);
      }
      const outcome = radius.kind === 'face-incircle' ? faceIncircle(positions) : faceCircumcircle(positions);
      return outcome.ok ? outcome.circle.radiusSq : tr("Радиус не определён: {{0}}", [outcome.reason]);
    }
  }
}

/** The points the body rests on: if any of them disappears, so does the body. */
export function bodyRefs(body: SceneBody): string[] {
  const radius = radiusRefs(body.radius);
  if (body.kind === 'sphere') return [body.center, ...radius];
  return body.kind === 'cylinder'
    ? [body.base, body.top, ...radius]
    : [body.base, body.apex, ...radius];
}

/**
 * The same body but with renamed references. Needed where points receive their identifiers
 * later than the body itself: a template names them by names.
 */
export function mapBodyRefs<T extends NewBody | SceneBody>(body: T, map: (ref: string) => string): T {
  const radius = mapRadiusRefs(body.radius, map);
  if (body.kind === 'sphere') return { ...body, center: map(body.center), radius };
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
    default:
      return { ...radius, refs: radius.refs.map(map) };
  }
}

function radiusRefs(radius: BodyRadius): string[] {
  switch (radius.kind) {
    case 'expr':
      return [];
    case 'to-point':
      return [radius.from, radius.to];
    default:
      return radius.refs;
  }
}
