import { planeFromPoints, type Plane } from '../geometry/section';
import { tr } from '../i18n/messages';
import { radIsZero } from '../math/rad';
import { vDot, vEq, vSub } from '../math/vec3';
import type { FigureFace } from '../model/figure';
import { polygonErrorText, resolvePolygonBoundary, scenePolygons } from '../model/polygons';
import { edgeKeys, NO_COORDINATES, positionOf } from '../model/parallelPlans';
import { resolvedPolyhedraOf, updatePolyhedron, withPolyhedron } from '../model/polyhedra';
import { resolveScene } from '../model/resolveScene';
import { faceName, faceRefsForDisplay, pointName } from '../model/sceneNames';
import { canonicalEdgeKey, segmentId } from '../model/sceneObjects';
import type { ResolvedScene, Scene, ScenePolyhedron } from '../model/types';
import type { ConstructionPlan } from './parallelConstructions';
import { facePlaneOperand, planPerpendicularToPlane } from './planeConstructions';
import { planPolyhedron } from './polyhedronConstructions';
import { planSectionCorners } from './sectionConstructions';
import type { SceneObjectSelection } from './selection';
import { altitudeBase } from './polyhedronFaces';

type PyramidBase = NonNullable<ScenePolyhedron['pyramidBase']>;
type PyramidCorners = { ok: true; scene: Scene; corners: readonly string[]; plane?: Plane } | { ok: false; reason: string };

function polygonCorners(scene: Scene, resolved: ResolvedScene, id: string): PyramidCorners {
  const polygon = scenePolygons(scene).find((candidate) => candidate.id === id);
  if (!polygon) return { ok: false, reason: tr('Основание пирамиды не найдено') };
  const result = resolvePolygonBoundary(resolved, polygon.refs);
  return result.plane
    ? { ok: true, scene, corners: polygon.refs, plane: result.plane }
    : { ok: false, reason: polygonErrorText(result.error) };
}

export function planPyramidOnBase(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  source: PyramidBase,
): ConstructionPlan {
  const base: PyramidCorners =
    source.kind === 'section'
      ? planSectionCorners(scene, resolved, faces, source.id, { preserveDependency: true })
      : polygonCorners(scene, resolved, source.id);
  if (!base.ok) return base;
  const appended = base.scene === scene ? resolved : resolveScene(base.scene);
  const { apex } = source;
  const head = positionOf(resolved, apex);
  const [a, b, c] = base.corners.slice(0, 3).map((id) => positionOf(appended, id));
  if (!head || !a || !b || !c) return { ok: false, reason: NO_COORDINATES };
  const plane = base.plane ?? planeFromPoints(a, b, c);
  if (!plane) return { ok: false, reason: tr('Основание пирамиды должно быть невырожденным многоугольником') };
  if (radIsZero(vDot(plane.normal, vSub(head, plane.point)))) {
    return { ok: false, reason: tr('Вершина пирамиды должна лежать вне плоскости основания') };
  }

  const body = planPolyhedron(base.scene, appended, [...base.corners, apex]);
  if (!body.ok) return body;
  const stored = base.scene.polyhedra.find((item) => item.id === body.id)?.pyramidBase;
  const previouslyBound = stored && (stored.kind !== source.kind || stored.id !== source.id || stored.apex !== apex);
  const next = stored ? base.scene : updatePolyhedron(withPolyhedron(base.scene, body.refs), body.id, { pyramidBase: source });
  const alreadyBuilt = previouslyBound
    ? tr('Многогранник {{0}} уже построен. Сохранено ранее выбранное основание.', [body.letters])
    : tr('Пирамида {{0}} уже построена', [body.letters]);
  return {
    ok: true,
    scene: next,
    label: tr('Построить пирамиду с вершиной {{0}}', [pointName(scene, apex)]),
    message: body.existing ? alreadyBuilt : tr('Пирамида {{0}} построена', [body.letters]),
    select: { kind: 'polyhedron', id: body.id },
    done: next === scene,
  };
}

type BaseFace = Extract<SceneObjectSelection, { kind: 'face' | 'polyhedron-face' }>;

export function altitudeHull(scene: Scene, main: readonly FigureFace[], selection: BaseFace): readonly FigureFace[] {
  return selection.kind === 'face' ? main : (resolvedPolyhedraOf(scene).find((body) => body.id === selection.polyhedronId)?.faces ?? []);
}

export function planPyramidAltitude(
  scene: Scene,
  resolved: ResolvedScene,
  main: readonly FigureFace[],
  selection: BaseFace,
): ConstructionPlan {
  const base = altitudeBase(altitudeHull(scene, main, selection), selection.ids);
  if (!base) return { ok: false, reason: tr('Для этой грани нужна ровно одна вершина многогранника вне её плоскости') };
  const refs = faceRefsForDisplay(scene, base.refs);
  const perpendicular = planPerpendicularToPlane(scene, resolved, main, base.apex, facePlaneOperand(refs));
  if (!perpendicular.ok) return perpendicular;

  const { foot, footPosition } = perpendicular;
  const coincident = base.face.ids.find((_, i) => vEq(base.face.positions[i], footPosition));
  const shownFoot = coincident ?? (perpendicular.select?.kind === 'point' ? perpendicular.select.id : foot);
  const key = canonicalEdgeKey(base.apex, shownFoot);
  const select: SceneObjectSelection = edgeKeys(main).has(key)
    ? { kind: 'edge', key, pointIds: [base.apex, shownFoot] }
    : { kind: 'segment', id: segmentId(base.apex, foot), pointIds: [base.apex, foot] };
  return {
    ...perpendicular,
    label: tr('Построить высоту к грани {{0}}', [faceName(scene, base.face.ids)]),
    message: tr('Высота {{0}}{{1}} к грани {{2}}', [
      pointName(scene, base.apex),
      pointName(perpendicular.scene, shownFoot),
      faceName(scene, base.face.ids),
    ]),
    select,
  };
}
