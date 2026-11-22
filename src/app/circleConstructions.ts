import { tr } from '../i18n/messages';
/** Semantic circle constructions shared by the inspector and the reducer. */
import { displayName } from '../math/format';
import { radEq, radIsZero } from '../math/rad';
import { vDot, vEq, vLenSq, vSub, type V3 } from '../math/vec3';
import { circleGeometryLookup, definedCircleGeometry, resolvedCirclePositions } from '../model/circles';
import { faceCircumcircle, faceIncircle, faceSupport, type FaceKind, type FaceSupport } from '../model/faceCircles';
import { computeFigure, topologyEdgeKeys } from '../model/figure';
import {
  circleDefinitionId,
  circleId,
  definitionCircleId,
  faceCircleCenterDefSupports,
  planeShare,
  sameDefinition,
} from '../model/definitions';
import { readPlaneRef, samePlaneRef } from '../model/planeRef';
import { findPointAt, resolveScene } from '../model/resolveScene';
import {
  addPoint,
  findPointByDefinition,
  sectionPlaneRef,
  suggestAuxName,
  updatePoint,
  withDefinedCircle,
  withSegment,
} from '../model/sceneObjects';
import {
  SPACE_TARGET,
  type CircleDefinition,
  type FaceCircle,
  type FaceCircleKind,
  type PointDef,
  type ResolvedScene,
  type Scene,
  type SceneCircle,
  type ScenePoint,
} from '../model/types';

/** The centre a circle of a face is built around: an inscribed circle needs the incentre, a circumscribed one the circumcentre. */
function centreKindOfCircle(kind: FaceCircleKind): FaceKind {
  return kind === 'face-incircle' ? 'face-incenter' : 'face-circumcenter';
}

/** Whether the face has a circle of this kind, or the reason it has none. */
export function faceCircleSupport(kind: FaceCircleKind, positions: readonly V3[]): FaceSupport {
  return faceSupport(centreKindOfCircle(kind), positions);
}

/**
 * What the platform can say about a face's circle of one kind before it is built: whether the
 * circle exists on this face, and the circle that already stands on it, if any. The face's
 * action list and the add form both ask this, so they offer the same circles.
 */
export function faceCircleOffer(
  scene: Scene,
  kind: FaceCircleKind,
  ids: readonly string[],
  positions: readonly V3[],
): { support: FaceSupport; existing: FaceCircle | undefined } {
  const id = circleId(kind, ids);
  return {
    support: faceCircleSupport(kind, positions),
    existing: scene.circles.find(
      (circle): circle is FaceCircle => circle.id === id && (circle.kind === 'face-incircle' || circle.kind === 'face-circumcircle'),
    ),
  };
}

export type CircleConstruction = 'contacts' | 'radii' | 'radius' | 'antipode';
export type CircleConstructionResult = { ok: true; scene: Scene } | { ok: false; reason: string };

/** Membership is checked in the exact plane as well as at the exact radius. */
export function pointBelongsToCircle(scene: Scene, circleId: string, pointId: string): boolean {
  const resolved = resolveScene(scene);
  const geometry = circleGeometryLookup(scene, resolvedCirclePositions(resolved))(circleId);
  const position = resolved.byId.get(pointId)?.position;
  if (typeof geometry === 'string' || !position) return false;
  const radial = vSub(position, geometry.center);
  return radIsZero(vDot(radial, geometry.normal)) && radEq(vLenSq(radial), geometry.radiusSq);
}

function triangleCircleCenter(circle: Extract<CircleDefinition, { kind: 'three-point' }>): PointDef {
  return { kind: 'triangle-point', centre: 'circumcentre', refs: circle.refs };
}

export function findCircleCenter(scene: Scene, circle: CircleDefinition): ScenePoint | undefined {
  if (circle.kind === 'center-radius') return scene.points.find((point) => point.id === circle.center);
  if (circle.kind === 'three-point') {
    return findPointByDefinition(scene, triangleCircleCenter(circle)) ?? undefined;
  }
  return scene.points.find((point) => faceCircleCenterDefSupports(point.def, circle));
}

export function auxiliaryCircleOffer(
  scene: Scene,
  resolved: ResolvedScene,
  definition: Exclude<CircleDefinition, { kind: FaceCircleKind }>,
): { ok: true; id: string } | { ok: false; reason: string } {
  if (definition.kind === 'three-point' && new Set(definition.refs).size !== 3) {
    return { ok: false, reason: tr('Выберите три разные точки окружности') };
  }
  const id = circleDefinitionId(definition);
  if (scene.circles.some((circle) => circle.id === id)) return { ok: false, reason: tr('Эта окружность уже построена') };
  const geometry = definedCircleGeometry(scene, definition, resolvedCirclePositions(resolved));
  return typeof geometry === 'string' ? { ok: false, reason: geometry } : { ok: true, id };
}

export function constructAuxiliaryCircle(
  scene: Scene,
  definition: Exclude<CircleDefinition, { kind: FaceCircleKind }>,
): { ok: true; scene: Scene; id: string; centerWarning?: string } | { ok: false; reason: string } {
  const plan = auxiliaryCircleOffer(scene, resolveScene(scene), definition);
  if (!plan.ok) return plan;
  const next = withDefinedCircle(scene, definition);
  if (definition.kind === 'center-radius') return { ok: true, scene: next, id: plan.id };
  const centered = ensureCircleCenter(next, plan.id);
  return centered.ok
    ? { ok: true, scene: centered.scene, id: plan.id }
    : { ok: true, scene: next, id: plan.id, centerWarning: centered.reason };
}

function sameFace(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && [...a].sort().every((id, index) => id === [...b].sort()[index]);
}

function isCircleSide(circle: FaceCircle, a: string, b: string): boolean {
  return circle.refs.some((start, index) => {
    const end = circle.refs[(index + 1) % circle.refs.length];
    return (a === start && b === end) || (a === end && b === start);
  });
}

/** The unique tangency can already have been constructed as a line intersection. */
export function findCircleContact(scene: Scene, circle: SceneCircle, a: string, b: string): ScenePoint | undefined {
  if (circle.kind !== 'face-incircle' || !isCircleSide(circle, a, b)) return undefined;
  return scene.points.find((point) => {
    const def = point.def;
    if (def.kind !== 'foot-line' && def.kind !== 'cross-circle') return false;
    if (!((def.a === a && def.b === b) || (def.a === b && def.b === a))) return false;
    if (def.kind === 'cross-circle') return def.circleId === circle.id && def.branch === 'first';
    const center = scene.points.find((item) => item.id === def.point);
    return Boolean(center && faceCircleCenterDefSupports(center.def, circle));
  });
}

/** A radius endpoint in the plane is an existing defining point of the circumference. */
function isRadiusEndpoint(scene: Scene, circle: Extract<CircleDefinition, { kind: 'center-radius' }>, point: ScenePoint): boolean {
  if (circle.radius.kind !== 'to-point') return false;
  const { from, to } = circle.radius;
  if (!((from === circle.center && to === point.id) || (to === circle.center && from === point.id))) return false;

  const plane = scene.sections.find((section) => section.id === circle.planeId && section.target === SPACE_TARGET);
  if (!plane) return false;
  const ref = sectionPlaneRef(plane);
  const read = readPlaneRef(ref);
  if (typeof read === 'string') return false;
  if (
    ('points' in read && read.points.includes(point.id)) ||
    ('point' in read && read.point === point.id) ||
    (read.form === 'coordinate' && point.def.kind === 'origin')
  )
    return true;

  const def = point.def;
  const onPlane = def.kind === 'on-plane' || def.kind === 'foot-plane' || (def.kind === 'cross-plane' && planeShare(def.shift)?.n === 0n);
  return onPlane && samePlaneRef(ref, def);
}

/** Structural membership used when a construction must survive a later figure edit. */
export function pointDefinedOnCircle(scene: Scene, circle: SceneCircle, pointId: string, visited = new Set<string>()): boolean {
  if (visited.has(pointId)) return false;
  visited.add(pointId);
  const point = scene.points.find((item) => item.id === pointId);
  if (!point) return false;
  if (definitionCircleId(point.def) === circle.id) return true;
  if ((circle.kind === 'face-circumcircle' || circle.kind === 'three-point') && circle.refs.includes(pointId)) return true;
  if (circle.kind === 'center-radius' && isRadiusEndpoint(scene, circle, point)) return true;
  if (point.def.kind === 'foot-line' && point.def.axis === undefined) {
    return findCircleContact(scene, circle, point.def.a, point.def.b)?.id === point.id;
  }
  if (point.def.kind === 'reflect-point') {
    const def = point.def;
    const center = scene.points.find((item) => item.id === def.center);
    const centered =
      circle.kind === 'center-radius'
        ? def.center === circle.center
        : Boolean(
            center &&
            (circle.kind === 'three-point'
              ? sameDefinition(center.def, triangleCircleCenter(circle))
              : faceCircleCenterDefSupports(center.def, circle)),
          );
    return centered && pointDefinedOnCircle(scene, circle, def.point, visited);
  }
  return false;
}

export type CircleCenterResult = { ok: true; scene: Scene; center: string } | { ok: false; reason: string };

/** A shared centre asserts both circle properties instead of retaining a coincidental one. */
export function ensureCircleCenter(source: Scene, circleId: string): CircleCenterResult {
  const circle = source.circles.find((item) => item.id === circleId);
  if (!circle) return { ok: false, reason: tr('Окружность недоступна') };
  if (circle.kind === 'face-incircle' || circle.kind === 'face-circumcircle') return ensureFaceCircleCenter(source, circle);
  const existing = findCircleCenter(source, circle);
  if (existing) {
    const resolved = resolveScene(source).byId.get(existing.id);
    if (!resolved?.position) return { ok: false, reason: resolved?.error ?? tr('Центр окружности недоступен') };
    return { ok: true, center: existing.id, scene: existing.hidden ? updatePoint(source, existing.id, { hidden: undefined }) : source };
  }
  if (circle.kind !== 'three-point') return { ok: false, reason: tr('Центр окружности недоступен') };
  const def = triangleCircleCenter(circle);
  const occupant = findPointAt(source, def);
  return occupant ? occupiedCenter(occupant) : addCircleCenter(source, def);
}

/** `ensureCircleCenter` without a SceneCircle object: reuse, upgrade to the common centre, or refuse. */
export function ensureFaceCircleCenter(source: Scene, circle: Pick<FaceCircle, 'kind' | 'refs'>): CircleCenterResult {
  const existing = findCircleCenter(source, circle);
  if (existing) {
    const resolved = resolveScene(source).byId.get(existing.id);
    if (!resolved?.position) return { ok: false, reason: resolved?.error ?? tr('Центр окружности недоступен') };
    return { ok: true, center: existing.id, scene: existing.hidden ? updatePoint(source, existing.id, { hidden: undefined }) : source };
  }
  const def: PointDef = { kind: circle.kind === 'face-incircle' ? 'face-incenter' : 'face-circumcenter', refs: [...circle.refs] };
  const occupant = findPointAt(source, def);
  if (occupant) {
    const previous = occupant.def;
    if (
      (previous.kind === 'face-incenter' || previous.kind === 'face-circumcenter' || previous.kind === 'face-center') &&
      sameFace(previous.refs, circle.refs)
    ) {
      const resolved = resolveScene(source);
      const corners = circle.refs.map((id) => resolved.byId.get(id)?.position);
      if (corners.every((point): point is NonNullable<typeof point> => Boolean(point))) {
        const inner = faceIncircle(corners);
        const outer = faceCircumcircle(corners);
        if (inner.ok && outer.ok && vEq(inner.circle.center, outer.circle.center)) {
          return {
            ok: true,
            center: occupant.id,
            scene: updatePoint(source, occupant.id, {
              def: { kind: 'face-common-circle-center', refs: [...circle.refs] },
              hidden: undefined,
            }),
          };
        }
      }
    }
    return occupiedCenter(occupant);
  }
  return addCircleCenter(source, def);
}

function occupiedCenter(occupant: ScenePoint): CircleCenterResult {
  return {
    ok: false,
    reason: tr('В центре уже стоит точка {{0}}, заданная другим способом. Её определение не заменено.', [displayName(occupant.name)]),
  };
}

function addCircleCenter(source: Scene, def: PointDef): CircleCenterResult {
  const added = addPoint(source, { name: suggestAuxName(source), role: 'aux', def });
  const point = resolveScene(added.scene).byId.get(added.id);
  return point?.position
    ? { ok: true, scene: added.scene, center: added.id }
    : { ok: false, reason: point?.error ?? tr('Центр окружности нельзя построить точно') };
}

/** Build an entire mathematical action atomically, including any missing centre. */
export function constructCircle(
  source: Scene,
  circleId: string,
  construction: CircleConstruction,
  pointId?: string,
): CircleConstructionResult {
  const circle = source.circles.find((item) => item.id === circleId);
  const resolved = resolveScene(source);
  const geometry = circleGeometryLookup(source, resolvedCirclePositions(resolved))(circleId);
  if (!circle || typeof geometry === 'string') {
    return { ok: false, reason: typeof geometry === 'string' ? geometry : tr('Окружность недоступна') };
  }
  if (construction === 'radii' && circle.kind === 'center-radius') {
    return { ok: false, reason: tr('Выберите точку на этой окружности') };
  }
  if (construction === 'contacts' && circle.kind !== 'face-incircle') {
    return { ok: false, reason: tr('Точки касания со сторонами есть у вписанной окружности') };
  }
  if ((construction === 'radius' || construction === 'antipode') && (!pointId || !pointBelongsToCircle(source, circleId, pointId))) {
    return { ok: false, reason: tr('Выберите точку на этой окружности') };
  }

  const centered = ensureCircleCenter(source, circleId);
  if (!centered.ok) return centered;
  let scene = centered.scene;
  const center = centered.center;
  let failure: string | null = null;
  const ensurePoint = (def: PointDef): string | null => {
    const existing =
      findPointByDefinition(scene, def) ??
      (def.kind === 'foot-line' && def.axis === undefined ? findCircleContact(scene, circle, def.a, def.b) : undefined);
    if (existing) {
      if (existing.hidden)
        scene = { ...scene, points: scene.points.map((point) => (point.id === existing.id ? { ...point, hidden: undefined } : point)) };
      return existing.id;
    }
    const occupant = findPointAt(scene, def);
    if (occupant) {
      if (def.kind === 'reflect-point') {
        failure = tr('Диаметрально противоположная точка уже есть: {{0}}. Дополнительная точка не нужна.', [displayName(occupant.name)]);
        return null;
      }
      failure = tr(
        'Здесь уже есть точка {{0}}, заданная другим способом. Построение не выполнено: точки совпадают только при нынешних размерах, и при изменении фигуры нужное свойство пропадёт.',
        [displayName(occupant.name)],
      );
      return null;
    }
    const added = addPoint(scene, { name: suggestAuxName(scene), role: 'aux', def });
    if (!resolveScene(added.scene).byId.get(added.id)?.position) return null;
    scene = added.scene;
    return added.id;
  };
  const targets: string[] = [];
  if (construction === 'radius' || construction === 'antipode') targets.push(pointId!);
  else if (circle.kind === 'face-circumcircle' || circle.kind === 'three-point') targets.push(...circle.refs);
  else if (circle.kind === 'face-incircle') {
    for (let i = 0; i < circle.refs.length; i++) {
      const target = ensurePoint({ kind: 'foot-line', point: center, a: circle.refs[i], b: circle.refs[(i + 1) % circle.refs.length] });
      if (!target) return { ok: false, reason: failure ?? tr('Точку касания нельзя построить точно') };
      targets.push(target);
    }
  }
  if (construction === 'antipode') {
    if (!ensurePoint({ kind: 'reflect-point', point: pointId!, center })) {
      return { ok: false, reason: failure ?? tr('Диаметрально противоположную точку нельзя построить точно') };
    }
  } else if (construction !== 'contacts') {
    const edges = topologyEdgeKeys(computeFigure(scene, resolveScene(scene)).faces);
    for (const target of targets) {
      scene = withSegment(scene, edges, center, target);
      const segment = scene.segments.find((item) => (item.a === center && item.b === target) || (item.a === target && item.b === center));
      if (segment?.hidden)
        scene = { ...scene, segments: scene.segments.map((item) => (item.id === segment.id ? { ...item, hidden: undefined } : item)) };
    }
  }
  return { ok: true, scene };
}
