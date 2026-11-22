import { tr } from '../i18n/messages';
/**
 * The constructions a plane in space takes part in (D-103): what a line and a plane share, what two
 * planes share, the perpendicular to a plane and the parallel through a point. A line stays two points
 * of the drawing, so each press leaves ordinary named points and ordinary segments and nothing hidden.
 */

import { crossFailureText, crossPlane, crossPlanes, crossPlanesFailureText, pointOnCrossing } from '../geometry/cross';
import { V3_ZERO, vCross, vDot, vEq, vIsZero, vSub, type V3 } from '../math/vec3';
import { radIsZero } from '../math/rad';
import type { FigureFace } from '../model/figure';
import { edgeKeys, NO_COORDINATES, placeDependentPoint, placePoint, pointStandingAt, positionOf } from '../model/parallelPlans';
import {
  axisDirection,
  axisLabel,
  COORDINATE_AXES,
  COORDINATE_PLANES,
  coordinatePlaneLabel,
  planeAxes,
  planeNormalAxis,
  planePerpendicularTo,
  type CoordinateAxis,
  type CoordinatePlane,
} from '../model/coordinateFrame';
import {
  axisPerpendicularForm,
  coordinatePlaneForm,
  copyPlaneRef,
  readPlaneRef,
  samePlaneRef,
  type PointPlaneRef,
} from '../model/planeRef';
import { sectionBasePlane } from '../model/sections';
import { pointName } from '../model/sceneNames';
import { resolveScene } from '../model/resolveScene';
import { extendedSegment, findPointByDefinition, sectionId, sectionPlaneRef, segmentId, withSection } from '../model/sceneObjects';
import { describeSection } from '../model/sceneWording';
import { SPACE_TARGET, type PointDef, type ResolvedScene, type Scene, type SceneSection } from '../model/types';
import type { Plane } from '../geometry/section';
import { frameLineVertices, walkVertices, type FrameLevel } from './coordinateConstructions';
import { withDrawnSegment, type ConstructionPlan } from './parallelConstructions';
import { planSectionByDefinition, sectionShifted, type SectionPlanePlan } from './sectionConstructions';

const FACE_OPERAND = 'face:';

/** A face of the polyhedron as the id a plane construction reads: the three vertices that fix its plane. */
export const facePlaneOperand = (refs: readonly string[]): string => `${FACE_OPERAND}${refs.slice(0, 3).join(',')}`;

/** The plane an operand stands on (a section's id or a face, `facePlaneOperand`), or the sentence why a moved section does not offer one. */
export function operandPlane(scene: Scene, id: string): { section: SceneSection; ref: PointPlaneRef } | string {
  if (id.startsWith(FACE_OPERAND)) {
    const refs = id.slice(FACE_OPERAND.length).split(',');
    if (refs.length !== 3 || refs.some((ref) => !scene.points.some((point) => point.id === ref))) return tr('Такой грани нет');
    return { section: { id, plane: refs }, ref: { refs } };
  }
  const section = scene.sections.find((candidate) => candidate.id === id);
  if (!section) return tr('Такой плоскости нет');
  if (sectionShifted(section)) return tr('Плоскость сечения перенесена и не проходит через точки, которыми задана');
  return { section, ref: sectionPlaneRef(section) };
}

/** The plane after «и», «к» or «через»: the genitive and the dative of «плоскость» are one form, so one parameter serves both. */
const planeWord = (scene: Scene, section: SceneSection): string =>
  section.id.startsWith(FACE_OPERAND)
    ? tr('плоскости грани')
    : section.target === SPACE_TARGET
      ? describeSection(scene, section, 'dative')
      : tr('плоскости сечения');

/** Where a line meets a plane, or why it does not. */
export function planLinePlanePoint(
  scene: Scene,
  resolved: ResolvedScene,
  line: readonly [string, string],
  planeId: string,
): { ok: true; def: PointDef; label: string } | { ok: false; reason: string } {
  const plane = operandPlane(scene, planeId);
  if (typeof plane === 'string') return { ok: false, reason: `${plane}.` };
  const exact = sectionBasePlane(scene, resolved, plane.section);
  if (typeof exact === 'string') return { ok: false, reason: `${exact}.` };
  const a = positionOf(resolved, line[0]);
  const b = positionOf(resolved, line[1]);
  if (!a || !b) return { ok: false, reason: NO_COORDINATES };
  const meeting = crossPlane(a, vSub(b, a), exact);
  if (!meeting.ok) {
    const reason =
      meeting.why === 'inexpressible'
        ? crossFailureText(meeting.why)
        : tr('Прямая параллельна плоскости или лежит в ней: одной общей точки нет.');
    return { ok: false, reason };
  }
  return {
    ok: true,
    def: {
      kind: 'cross-plane',
      a: line[0],
      b: line[1],
      ...copyPlaneRef(plane.ref),
    },
    label: tr('Построить точку пересечения прямой {{0}}{{1}} и {{2}}', [
      pointName(scene, line[0]),
      pointName(scene, line[1]),
      planeWord(scene, plane.section),
    ]),
  };
}

export function planAxisPlanePoint(
  scene: Scene,
  resolved: ResolvedScene,
  axis: CoordinateAxis,
  planeId: string,
): { ok: true; def: PointDef; label: string } | { ok: false; reason: string } {
  const plane = operandPlane(scene, planeId);
  if (typeof plane === 'string') return { ok: false, reason: `${plane}.` };
  const exact = sectionBasePlane(scene, resolved, plane.section);
  if (typeof exact === 'string') return { ok: false, reason: `${exact}.` };
  const hit = crossPlane(V3_ZERO, axisDirection(axis), exact);
  if (!hit.ok) {
    const reason =
      hit.why === 'inexpressible' ? crossFailureText(hit.why) : tr('Ось параллельна плоскости или лежит в ней: одной общей точки нет.');
    return { ok: false, reason };
  }
  return {
    ok: true,
    def: { kind: 'cross-axis-plane', axis, plane: copyPlaneRef(plane.ref) },
    label: tr('Построить точку пересечения оси {{0}} и {{1}}', [axisLabel(axis), planeWord(scene, plane.section)]),
  };
}

export function planBisectorPlane(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  a: string,
  b: string,
): { ok: true; scene: Scene; id: string; existing: boolean } | { ok: false; reason: string } {
  const start = positionOf(resolved, a);
  const end = positionOf(resolved, b);
  if (!start || !end) return { ok: false, reason: NO_COORDINATES };
  if (vEq(start, end)) return { ok: false, reason: tr('Точки совпадают: единственной серединной плоскости нет.') };
  const middle = placePoint(scene, { kind: 'midpoint', a, b }, null);
  if (typeof middle === 'string') return { ok: false, reason: middle };
  if (!middle.fresh && !middle.byDefinition) {
    return { ok: false, reason: tr('В середине отрезка уже стоит точка {{0}}, заданная другим способом.', [pointName(scene, middle.id)]) };
  }
  const ref: PointPlaneRef = { refs: [middle.id, a, b], form: 'perpendicular-line' };
  const plan = planSectionByDefinition(middle.scene, resolveScene(middle.scene), faces, ref, SPACE_TARGET);
  if (!plan.ok) return plan;
  return {
    ok: true,
    scene: withSection(middle.scene, ref, SPACE_TARGET),
    id: sectionId(ref, SPACE_TARGET),
    existing: plan.existing,
  };
}

/**
 * A line a plane's own definition names, as a cross-plane definition reads it: through two points, or
 * through a point parallel to a line (the `along` variant, so no helper point is made).
 */
type PlaneLine = { a: string; b: string } | { a: string; along: [string, string] };

/**
 * The lines of a plane its own definition names: the sides of its three points, or for a plane given by
 * parallelism the lines through its point. A plane perpendicular to a line, and a plane of the frame, name none.
 */
function linesOf(ref: PointPlaneRef): PlaneLine[] {
  const def = readPlaneRef(ref);
  if (typeof def === 'string') return [];
  switch (def.form) {
    case 'points': {
      const [p, q, r] = def.points;
      return [
        { a: p, b: q },
        { a: p, b: r },
        { a: q, b: r },
      ];
    }
    case 'parallel-line':
      return [
        { a: def.points[0], b: def.points[1] },
        { a: def.points[0], along: [def.line[0], def.line[1]] },
      ];
    case 'parallel-lines':
      return def.lines.map(([x, y]) => ({ a: def.point, along: [x, y] as [string, string] }));
    case 'parallel-plane': {
      const [r0, r1, r2] = def.plane;
      return [
        { a: def.point, along: [r0, r1] },
        { a: def.point, along: [r0, r2] },
      ];
    }
    default:
      return [];
  }
}

/** A plane of the frame as a level along its axis, or null for any other plane. */
function frameLevel(ref: PointPlaneRef): FrameLevel | null {
  const def = readPlaneRef(ref);
  if (typeof def === 'string') return null;
  if (def.form === 'coordinate') return { axis: planeNormalAxis(def.plane), point: null };
  if (def.form === 'axis-perpendicular') return { axis: def.axis, point: def.point };
  return null;
}

/** The line drawn through two points as the object it is: one segment, extended past both, whatever it was before. */
function withExtendedLine(scene: Scene, faces: readonly FigureFace[], a: string, b: string): Scene {
  const drawn = withDrawnSegment(scene, edgeKeys(faces), a, b, { extend: true }).scene;
  const id = segmentId(a, b);
  if (drawn.segments.every((segment) => segment.id !== id || segment.extend === true)) return drawn;
  return { ...drawn, segments: drawn.segments.map((segment) => (segment.id === id ? extendedSegment(segment) : segment)) };
}

/**
 * The line two planes share, drawn as a school draws it: through two common points, each where a line
 * of one plane meets the other. Named points and an extended segment; no hidden helper (D-097). Two
 * planes of the frame meet in a line whose points are vertices of a box (`frameLineVertices`).
 * A pair without two such points derives its own from the two exact plane definitions.
 */
export function planPlaneIntersection(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  firstId: string,
  secondId: string,
): ConstructionPlan {
  const first = operandPlane(scene, firstId);
  if (typeof first === 'string') return { ok: false, reason: `${first}.` };
  const second = operandPlane(scene, secondId);
  if (typeof second === 'string') return { ok: false, reason: `${second}.` };
  const alpha = sectionBasePlane(scene, resolved, first.section);
  if (typeof alpha === 'string') return { ok: false, reason: `${alpha}.` };
  const beta = sectionBasePlane(scene, resolved, second.section);
  if (typeof beta === 'string') return { ok: false, reason: `${beta}.` };
  if (vIsZero(vCross(alpha.normal, beta.normal))) {
    const same = radIsZero(vDot(alpha.normal, vSub(beta.point, alpha.point)));
    return { ok: false, reason: same ? tr('Плоскости совпадают.') : tr('Плоскости параллельны: общей прямой у них нет.') };
  }
  const label = tr('Построить прямую пересечения плоскостей');
  let next = scene;
  const ids: string[] = [];
  const one = frameLevel(first.ref);
  const other = frameLevel(second.ref);
  if (one && other && one.point === null && other.point === null) {
    // Two coordinate planes share an axis of the frame: it is already there, and nothing is built on it.
    const shared = COORDINATE_AXES.find((axis) => axis !== one.axis && axis !== other.axis) as CoordinateAxis;
    const name = (axis: CoordinateAxis) => coordinatePlaneLabel(planePerpendicularTo(axis));
    return {
      ok: true,
      scene,
      label,
      message: tr('Плоскости {{0}} и {{1}} пересекаются по оси {{2}}: это ось координат, строить её не нужно', [
        name(one.axis),
        name(other.axis),
        axisLabel(shared),
      ]),
      select: { kind: 'axis', axis: shared },
      done: true,
    };
  }
  if (one && other) {
    const vertices = frameLineVertices(scene, resolved, one, other);
    if (typeof vertices === 'string') return { ok: false, reason: `${vertices}.` };
    const walked = walkVertices(scene, vertices);
    if (typeof walked === 'string') return { ok: false, reason: walked };
    next = walked.scene;
    ids.push(...walked.ids);
  } else {
    const common: { def: PointDef; at: V3 }[] = [];
    const collect = (lines: PlaneLine[], by: PointPlaneRef, against: Plane): void => {
      for (const line of lines) {
        if (common.length === 2) return;
        const from = positionOf(resolved, line.a);
        const end = 'b' in line ? positionOf(resolved, line.b) : positionOf(resolved, line.along[1]);
        const start = 'b' in line ? from : positionOf(resolved, line.along[0]);
        if (!from || !end || !start) continue;
        const meeting = crossPlane(from, vSub(end, start), against);
        if (!meeting.ok || common.some((point) => vEq(point.at, meeting.at))) continue;
        common.push({
          def: { kind: 'cross-plane', ...line, ...copyPlaneRef(by) },
          at: meeting.at,
        });
      }
    };
    if (first.ref.form !== 'equation' && second.ref.form !== 'equation') {
      collect(linesOf(first.ref), second.ref, beta);
      collect(linesOf(second.ref), first.ref, alpha);
    }
    if (common.length < 2) {
      const crossing = crossPlanes(alpha, beta);
      if (!crossing.ok) return { ok: false, reason: crossPlanesFailureText(crossing.why) };
      const planes = [copyPlaneRef(first.ref), copyPlaneRef(second.ref)] as const;
      common.length = 0;
      // Keep previously named crossing points even when an edit opens room closer to O.
      const saved = scene.points.flatMap((point) => {
        const def = point.def;
        if (def.kind !== 'cross-planes') return [];
        const same =
          (samePlaneRef(planes[0], def.planes[0]) && samePlaneRef(planes[1], def.planes[1])) ||
          (samePlaneRef(planes[0], def.planes[1]) && samePlaneRef(planes[1], def.planes[0]));
        return same ? [{ def, at: pointOnCrossing(crossing, def.offset) }] : [];
      });
      common.push(...saved.slice(0, 2));
      for (let offset = 0; offset <= scene.points.length + 1 && common.length < 2; offset++) {
        const def: PointDef = { kind: 'cross-planes', planes, offset };
        const at = pointOnCrossing(crossing, offset);
        // An unrelated named point at this position could leave the line after an edit.
        if (!findPointByDefinition(scene, def) && !pointStandingAt(scene, resolved, at)) common.push({ def, at });
      }
    }
    for (const point of common) {
      const placed = placePoint(next, point.def, point.at);
      if (typeof placed === 'string') return { ok: false, reason: placed };
      next = placed.scene;
      ids.push(placed.id);
    }
  }
  if (ids[0] === ids[1])
    return { ok: false, reason: tr('Общих точек этих плоскостей на чертеже меньше двух: прямую через них не провести.') };
  const drawn = withExtendedLine(next, faces, ids[0], ids[1]);
  if (drawn === scene) {
    return { ok: true, scene, label, message: tr('Эта прямая уже построена'), select: null, done: true };
  }
  return {
    ok: true,
    scene: drawn,
    label,
    message: tr('Прямая пересечения {{0}}{{1}} построена', [pointName(drawn, ids[0]), pointName(drawn, ids[1])]),
    select: { kind: 'point', id: ids[0] },
    done: false,
  };
}

type PerpendicularPlan =
  Extract<ConstructionPlan, { ok: false }> | (Extract<ConstructionPlan, { ok: true }> & { foot: string; footPosition: V3 });

/** The perpendicular from a point to a plane: its foot and the segment, one history step. */
export function planPerpendicularToPlane(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  point: string,
  planeId: string,
): PerpendicularPlan {
  const plane = operandPlane(scene, planeId);
  if (typeof plane === 'string') return { ok: false, reason: `${plane}.` };
  const exact = sectionBasePlane(scene, resolved, plane.section);
  if (typeof exact === 'string') return { ok: false, reason: `${exact}.` };
  const at = positionOf(resolved, point);
  if (!at) return { ok: false, reason: NO_COORDINATES };
  const source = pointName(scene, point);
  if (radIsZero(vDot(exact.normal, vSub(at, exact.point)))) {
    return { ok: false, reason: tr('Точка {{0}} лежит в этой плоскости: перпендикуляр из неё не опускается.', [source]) };
  }
  const label = tr('Опустить перпендикуляр из точки {{0}} на плоскость', [source]);
  const def: PointDef = {
    kind: 'foot-plane',
    point,
    ...copyPlaneRef(plane.ref),
  };
  const placed = placeDependentPoint(scene, def, null, 'segment');
  if (typeof placed === 'string') return { ok: false, reason: placed };
  const drawn = withDrawnSegment(placed.scene, edgeKeys(faces), point, placed.id, { dashed: true });
  const standing = pointStandingAt(scene, resolved, placed.at);
  const shown = standing && !standing.hidden ? standing.id : placed.id;
  const done = drawn.scene === scene;
  return {
    ok: true,
    scene: drawn.scene,
    label,
    message: done
      ? tr('Этот перпендикуляр уже построен')
      : tr('Перпендикуляр {{0}}{{1}} построен', [source, pointName(drawn.scene, shown)]),
    select: { kind: 'point', id: shown },
    foot: placed.id,
    footPosition: placed.at,
    done,
  };
}

/** A line through a point parallel to another, where there is no body to end a chord on. */
export function planParallelLineInSpace(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  point: string,
  line: readonly [string, string],
): ConstructionPlan {
  const at = positionOf(resolved, point);
  const a = positionOf(resolved, line[0]);
  const b = positionOf(resolved, line[1]);
  if (!at || !a || !b) return { ok: false, reason: NO_COORDINATES };
  const names = `${pointName(scene, line[0])}${pointName(scene, line[1])}`;
  const source = pointName(scene, point);
  if (vIsZero(vCross(vSub(at, a), vSub(b, a)))) return { ok: false, reason: tr('Точка {{0}} лежит на прямой {{1}}.', [source, names]) };
  const label = tr('Провести через точку {{0}} прямую, параллельную {{1}}', [source, names]);
  const placed = placePoint(scene, { kind: 'translate', point, a: line[0], b: line[1] }, null);
  if (typeof placed === 'string') return { ok: false, reason: placed };
  const drawn = withDrawnSegment(placed.scene, edgeKeys(faces), point, placed.id, { extend: true });
  if (!placed.fresh && drawn.scene === placed.scene) {
    return { ok: true, scene, label, message: tr('Эта прямая уже проведена'), select: { kind: 'point', id: placed.id }, done: true };
  }
  return { ok: true, scene: drawn.scene, label, message: tr('Прямая проведена'), select: { kind: 'point', id: placed.id }, done: false };
}

/**
 * The coordinate plane two axes lie in, as a plane in space: Ox and Oy give Oxy. The stored plane
 * has no points, so the same press twice is one plane (D-039).
 */
export function planCoordinatePlane(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  one: CoordinateAxis,
  other: CoordinateAxis,
): SectionPlanePlan {
  if (one === other) return { ok: false, reason: tr('Выберите две разные оси.') };
  const plane = COORDINATE_PLANES.find(
    (candidate) => planeAxes(candidate).includes(one) && planeAxes(candidate).includes(other),
  ) as CoordinatePlane;
  const plan = planSectionByDefinition(scene, resolved, faces, { refs: [], form: coordinatePlaneForm(plane) }, SPACE_TARGET);
  return plan.ok ? { ...plan, label: tr('Построить плоскость {{0}}', [coordinatePlaneLabel(plane)]) } : plan;
}

/** Why the command that shows the coordinate planes has nothing to build: all three stand. */
export const ALL_COORDINATE_PLANES_STAND = tr('Все три координатные плоскости уже построены.');

/**
 * «Показать координатные плоскости»: the coordinate planes the scene does not hold yet, in the order Oxy, Oyz, Ozx.
 * Each is the plane `planCoordinatePlane` would build for its two axes, so the button, the reducer and the
 * axis' own entry are one command (D-072); none missing is a plain answer, not a failure.
 */
export function planCoordinatePlanes(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
): { ok: true; missing: CoordinatePlane[] } | { ok: false; reason: string } {
  const missing: CoordinatePlane[] = [];
  for (const plane of COORDINATE_PLANES) {
    const [one, other] = planeAxes(plane);
    const plan = planCoordinatePlane(scene, resolved, faces, one, other);
    if (!plan.ok) return plan;
    if (!plan.existing) missing.push(plane);
  }
  return { ok: true, missing };
}

/**
 * The plane through a point parallel to a coordinate plane, stored as the plane through the point
 * perpendicular to the axis (D-102). A point lying in the coordinate plane is refused: the parallel plane
 * through it is that plane itself.
 */
export function planPlaneParallelToFrame(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  point: string,
  plane: CoordinatePlane,
): SectionPlanePlan {
  const at = positionOf(resolved, point);
  if (!at) return { ok: false, reason: NO_COORDINATES };
  const axis = planeNormalAxis(plane);
  if (radIsZero(at[axis])) {
    return {
      ok: false,
      reason: tr('Точка {{0}} лежит в плоскости {{1}}: параллельная ей плоскость через эту точку — сама эта плоскость.', [
        pointName(scene, point),
        coordinatePlaneLabel(plane),
      ]),
    };
  }
  const plan = planSectionByDefinition(scene, resolved, faces, { refs: [point], form: axisPerpendicularForm(axis) }, SPACE_TARGET);
  return plan.ok
    ? {
        ...plan,
        label: tr('Построить плоскость через точку {{0}} параллельно {{1}}', [pointName(scene, point), coordinatePlaneLabel(plane)]),
      }
    : plan;
}
