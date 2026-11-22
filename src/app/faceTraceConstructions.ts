import { intersectConvexFace, type SectionSupport } from '../geometry/section';
import { tr } from '../i18n/messages';
import { vEq, type V3 } from '../math/vec3';
import { sameDefinition } from '../model/definitions';
import { isFaceBoundaryEdge } from '../model/faceTrace';
import type { FigureFace } from '../model/figure';
import { edgeKeys, positionOf } from '../model/parallelPlans';
import { copyPlaneRef, readPlaneRef, type PointPlaneRef } from '../model/planeRef';
import { resolvePolyhedra } from '../model/polyhedra';
import { lineNameForDisplay, pointName } from '../model/sceneNames';
import {
  addPoint,
  canonicalEdgeKey,
  canonicalFaceKey,
  findPointByDefinition,
  sectionPlaneRef,
  segmentId,
  suggestAuxName,
} from '../model/sceneObjects';
import { sectionBasePlane } from '../model/sections';
import { SPACE_TARGET, type PointDef, type ResolvedScene, type Scene } from '../model/types';
import { withDrawnSegment, type ConstructionPlan } from './parallelConstructions';
import { selectedPolyhedronFace } from './polyhedronFaces';
import { sectionShifted } from './sectionConstructions';
import type { SceneObjectSelection } from './selection';

export type TraceFace = Extract<SceneObjectSelection, { kind: 'face' | 'polyhedron-face' }>;

const traceLabel = tr('Построить пересечение грани и плоскости');

/** Points the plane is defined to contain, irrespective of later edits to those points. */
function anchorsOf(ref: PointPlaneRef): readonly string[] {
  const plane = readPlaneRef(ref);
  if (typeof plane === 'string') return [];
  switch (plane.form) {
    case 'points':
    case 'parallel-line':
      return plane.points;
    case 'coordinate':
    case 'equation':
      return [];
    default:
      return [plane.point];
  }
}

function showPoint(scene: Scene, id: string): Scene {
  if (!scene.points.find((point) => point.id === id)?.hidden) return scene;
  return { ...scene, points: scene.points.map((point) => (point.id === id ? { ...point, hidden: undefined } : point)) };
}

function endpointId(face: FigureFace, at: V3): string {
  return face.ids[face.positions.findIndex((position) => vEq(position, at))];
}

/**
 * An endpoint follows its boundary edge. Reuse plane anchors on that edge when their own
 * definition already ensures the incidence, or a previously constructed endpoint of this trace.
 */
function placeTraceEnd(
  scene: Scene,
  resolved: ResolvedScene,
  face: FigureFace,
  ref: PointPlaneRef,
  anchors: readonly string[],
  at: V3,
  support: SectionSupport,
): { scene: Scene; id: string } {
  const a = endpointId(face, support.kind === 'edge' ? support.from : support.at);
  const tip = support.kind === 'vertex' ? a : undefined;
  // A non-edge trace through a vertex has no adjacent vertex on the trace.
  const b = support.kind === 'edge' ? endpointId(face, support.to) : face.ids[(face.ids.indexOf(a) + 1) % face.ids.length];
  const anchor = anchors.find((id) => {
    if (id === tip) return true;
    const def = scene.points.find((point) => point.id === id)?.def;
    const position = positionOf(resolved, id);
    return (
      (def?.kind === 'midpoint' || def?.kind === 'ratio') &&
      ((def.a === a && def.b === b) || (def.a === b && def.b === a)) &&
      position !== null &&
      vEq(position, at)
    );
  });
  if (anchor) return { scene: showPoint(scene, anchor), id: anchor };
  const def: PointDef = {
    kind: 'cross-plane',
    a,
    b,
    ...copyPlaneRef(ref),
    bounds: { refs: [...face.ids], ...(tip === undefined ? {} : { tip }) },
  };
  const existing =
    findPointByDefinition(scene, def) ??
    scene.points.find((point) => {
      const prior = point.def;
      const position = positionOf(resolved, point.id);
      // Adjacent faces share this endpoint. The first face's boundary remains its validity check.
      return (
        prior.kind === 'cross-plane' &&
        prior.b !== undefined &&
        prior.bounds !== undefined &&
        position !== null &&
        vEq(position, at) &&
        sameDefinition(def, { ...prior, bounds: { ...prior.bounds, refs: face.ids } })
      );
    });
  if (existing) return { scene: showPoint(scene, existing.id), id: existing.id };
  return addPoint(scene, { role: 'aux', name: suggestAuxName(scene), def, origin: 'segment' });
}

export function planFaceTrace(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  selection: TraceFace,
  planeId: string,
): ConstructionPlan {
  const face =
    selection.kind === 'face'
      ? faces.find((candidate) => canonicalFaceKey(candidate.ids) === canonicalFaceKey(selection.ids))
      : selectedPolyhedronFace(scene, selection, resolvePolyhedra(scene, resolved));
  if (!face) return { ok: false, reason: tr('Такой грани нет') };
  const section = scene.sections.find((candidate) => candidate.id === planeId && candidate.target === SPACE_TARGET);
  if (!section) return { ok: false, reason: tr('Укажите плоскость в пространстве') };
  if (sectionShifted(section)) return { ok: false, reason: tr('Плоскость сечения перенесена и не проходит через точки, которыми задана') };
  const plane = sectionBasePlane(scene, resolved, section);
  if (typeof plane === 'string') return { ok: false, reason: plane };

  const done = (message: string, select: SceneObjectSelection): ConstructionPlan => ({
    ok: true,
    scene,
    label: traceLabel,
    message,
    select,
    done: true,
  });
  let result: ReturnType<typeof intersectConvexFace>;
  try {
    result = intersectConvexFace(face.positions, plane);
  } catch {
    return { ok: false, reason: tr('Пересечение с гранью не удаётся вычислить точно.') };
  }
  if (result.kind === 'miss') return { ok: false, reason: tr('У плоскости и этой грани нет общих точек.') };
  if (result.kind === 'inexpressible') return { ok: false, reason: tr('Пересечение с гранью не удаётся вычислить точно.') };
  if (result.kind === 'coincident') {
    return done(tr('Вся грань лежит в плоскости. Их пересечение — многоугольник грани.'), selection);
  }
  if (result.kind === 'point') {
    const id = endpointId(face, result.meeting.point);
    const message = tr('Единственная общая точка — вершина {{0}}.', [pointName(scene, id)]);
    const shown = showPoint(scene, id);
    return { ok: true, scene: shown, label: traceLabel, message, select: { kind: 'point', id }, done: shown === scene };
  }

  const [first, second] = result.endpoints;
  const edges = edgeKeys(faces);
  if (first.support.kind === 'vertex' && second.support.kind === 'vertex') {
    const a = endpointId(face, first.point);
    const b = endpointId(face, second.point);
    if (isFaceBoundaryEdge(face.ids, a, b)) {
      const key = canonicalEdgeKey(a, b);
      return done(
        tr('Пересечение — существующее ребро {{0}}.', [lineNameForDisplay(scene, a, b)]),
        edges.has(key) ? { kind: 'edge', key, pointIds: [a, b] } : selection,
      );
    }
  }
  const ref = sectionPlaneRef(section);
  const anchors = anchorsOf(ref);
  const start = placeTraceEnd(scene, resolved, face, ref, anchors, first.point, first.support);
  const end = placeTraceEnd(start.scene, resolved, face, ref, anchors, second.point, second.support);
  const { scene: drawn, state } = withDrawnSegment(end.scene, edges, start.id, end.id);
  const name = lineNameForDisplay(drawn, start.id, end.id);
  const select: SceneObjectSelection = { kind: 'segment', id: segmentId(start.id, end.id), pointIds: [start.id, end.id] };
  return {
    ok: true,
    scene: drawn,
    label: traceLabel,
    message: state === 'standing' ? tr('Отрезок пересечения {{0}} уже построен.', [name]) : tr('Отрезок пересечения {{0}}.', [name]),
    select,
    done: drawn === scene,
  };
}
