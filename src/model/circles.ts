/** Exact geometry of authored circles and the boundary of a live circular section. */
import { tr } from '../i18n/messages';
import { displayName } from '../math/format';
import { tryParseExact } from '../math/parse';
import { radIsZero, radMul, radSign, type Rad } from '../math/rad';
import { type V3, vCross, vDot, vIsZero, vLenSq, vSub } from '../math/vec3';
import { sceneBodyLookup, type BodyGeometry } from './bodies';
import { circlePointRefs } from './definitions';
import { faceCircumcircle, faceIncircle } from './faceCircles';
import { cuttingPlane, sectionPlaneDefinedBy } from './sections';
import { solidSection } from './solidSection';
import { SPACE_TARGET, type CircleDefinition, type ResolvedScene, type Scene, type SceneCircle } from './types';

export interface CircleGeometry {
  center: V3;
  normal: V3;
  radiusSq: Rad;
}

export type ResolvedCircle = CircleDefinition & {
  id: string;
  /** Only a circle of a hull face belongs to its unfolding. */
  faceIds?: string[];
  color: SceneCircle['color'];
  bold: boolean;
  geometry: CircleGeometry | null;
  error: string | null;
};

export type PositionLookup = (id: string) => V3 | string;
export type CircleLookup = (id: string) => CircleGeometry | string;

/** Section IDs already have their own namespace. The boundary needs no second object or ID. */
export function roundSectionOf(scene: Scene, id: string) {
  return scene.sections.find((section) => section.id === id && section.target !== undefined && section.target !== SPACE_TARGET);
}

export function resolvedCirclePositions(resolved: ResolvedScene): PositionLookup {
  return (id) => {
    const point = resolved.byId.get(id);
    return point?.position ?? tr('Точка {{0}} не вычислена', [displayName(point?.name ?? id)]);
  };
}

export function circleGeometryLookup(
  scene: Scene,
  positionOf: PositionLookup,
  bodyOf: (id: string) => BodyGeometry | string = sceneBodyLookup(scene.bodies, positionOf),
): CircleLookup {
  const cache = new Map<string, CircleGeometry | string>();
  const visiting = new Set<string>();
  function compute(id: string): CircleGeometry | string {
    const circle = scene.circles.find((candidate) => candidate.id === id);
    if (circle) return definedCircleGeometry(scene, circle, positionOf);
    const section = roundSectionOf(scene, id);
    if (!section?.target) return tr('Окружность, на которой стояла точка, удалена');
    const body = bodyOf(section.target);
    if (typeof body === 'string') return body;
    const base = sectionPlaneDefinedBy(scene, section, positionOf);
    if (typeof base === 'string') return base;
    const plane = cuttingPlane(base, section.shift, { kind: 'body', id: section.target, geometry: body }, []);
    if (typeof plane === 'string') return plane;
    const cut = solidSection(body, plane);
    if (!cut.ok) return capitalized(cut.reason);
    return cut.section.kind === 'circle' ? cut.section : tr('Сечение не является кругом');
  }
  return (id) => {
    const previous = cache.get(id);
    if (previous !== undefined) return previous;
    if (visiting.has(id)) return tr('Точки заданы друг через друга по кругу');
    visiting.add(id);
    let geometry: CircleGeometry | string;
    try {
      geometry = compute(id);
    } catch {
      geometry = tr('Окружность нельзя построить точно');
    }
    visiting.delete(id);
    cache.set(id, geometry);
    return geometry;
  };
}

export function resolveCircles(scene: Scene, resolved: ResolvedScene): ResolvedCircle[] {
  const geometryOf = circleGeometryLookup(scene, resolvedCirclePositions(resolved));
  return scene.circles.map((circle) => {
    const base = {
      ...circle,
      ...(circle.kind === 'face-incircle' || circle.kind === 'face-circumcircle' ? { faceIds: circle.refs } : {}),
      color: circle.color,
      bold: circle.bold === true,
    };
    const geometry = geometryOf(circle.id);
    return typeof geometry === 'string' ? { ...base, geometry: null, error: geometry } : { ...base, geometry, error: null };
  });
}

export function circleRadiusValue(text: string): Rad | string {
  const radius = tryParseExact(text);
  if (!radius.ok) return radius.error;
  try {
    return radSign(radius.value) > 0 ? radius.value : tr('Радиус окружности должен быть положительным');
  } catch {
    return tr('Радиус окружности не выражается точно');
  }
}

export function definedCircleGeometry(scene: Scene, circle: CircleDefinition, positionOf: PositionLookup): CircleGeometry | string {
  try {
    const positions: V3[] = [];
    for (const id of circlePointRefs(circle)) {
      const at = positionOf(id);
      if (typeof at === 'string') return at;
      positions.push(at);
    }
    if (circle.kind !== 'center-radius') return circleGeometry(circle, positions);
    const section = scene.sections.find((candidate) => candidate.id === circle.planeId && candidate.target === SPACE_TARGET);
    if (!section) return tr('Выбранная плоскость удалена');
    const plane = sectionPlaneDefinedBy(scene, section, positionOf);
    if (typeof plane === 'string') return plane;
    const [center, a, b] = positions;
    if (!radIsZero(vDot(vSub(center, plane.point), plane.normal))) return tr('Центр окружности должен лежать в выбранной плоскости');
    let radiusSq: Rad;
    if (circle.radius.kind === 'expr') {
      const radius = circleRadiusValue(circle.radius.value);
      if (typeof radius === 'string') return radius;
      radiusSq = radMul(radius, radius);
    } else {
      radiusSq = vLenSq(vSub(a, b));
      if (radIsZero(radiusSq)) return tr('Радиус окружности должен быть положительным');
    }
    return { center, normal: plane.normal, radiusSq };
  } catch {
    return tr('Окружность нельзя построить точно');
  }
}

export function circleGeometry(
  circle: Exclude<CircleDefinition, { kind: 'center-radius' }>,
  positions: readonly V3[],
): CircleGeometry | string {
  if (positions.length < 3) return tr('Для окружности нужны три точки');
  const [a, b, c] = positions;
  const normal = vCross(vSub(b, a), vSub(c, a));
  if (circle.kind === 'three-point' && vIsZero(normal)) return tr('Три точки лежат на одной прямой: окружность не существует');
  const outcome = circle.kind === 'face-incircle' ? faceIncircle(positions) : faceCircumcircle(positions);
  if (!outcome.ok) return capitalized(outcome.reason);
  return { ...outcome.circle, normal };
}

function capitalized(reason: string): string {
  return reason.charAt(0).toUpperCase() + reason.slice(1);
}
