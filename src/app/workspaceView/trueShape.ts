/** An isolated orthographic drawing of an exact scene object. */
import { NO_CONTAINMENT } from '../../geometry/containment';
import { spaceToFlat, type Projection, type TrueShapeBase } from '../../geometry/project';
import { centroid } from '../../geometry/vec';
import { planeFromPoints, type Plane } from '../../geometry/section';
import { radIsZero, radSign } from '../../math/rad';
import { vApprox, vCross, vDot, vEq, vSub, type V3 } from '../../math/vec3';
import { markPoints, sceneMarks } from '../../model/markDefinition';
import { describePolygon, type ResolvedPolygon } from '../../model/polygons';
import { describeMark, describeSection } from '../../model/sceneWording';
import type { ResolvedSection } from '../../model/sections';
import type { ResolvedScene, Scene, SceneMark } from '../../model/types';
import { partStrokes } from '../../scene/markShapes';
import type { RenderFigure } from '../../scene/renderFigure';
import type { Cue } from '../../solve/types';

type AngleMark = Extract<SceneMark, { kind: 'angle' | 'right-angle' }>;

interface PlanarSubject {
  base: TrueShapeBase;
  plane: Plane;
  label: string;
  points: readonly V3[];
}

export type TrueShapeSubject =
  | (PlanarSubject & { kind: 'boundary' })
  | (PlanarSubject & { kind: 'angle'; refs: readonly [string, string, string]; points: readonly [V3, V3, V3] });

/** The current exact plane, including when a section has moved away from its defining points. */
export function boundaryPlane(points: readonly V3[]): Plane | null {
  const [a, b] = points;
  for (const c of points.slice(2)) {
    const plane = planeFromPoints(a, b, c);
    if (plane) return plane;
  }
  return null;
}

export function markedAngle(mark: AngleMark, resolved: ResolvedScene) {
  const refs = [mark.at, mark.a, mark.b] as const;
  const [at, a, b] = refs.map((id) => resolved.byId.get(id)?.position);
  if (!at || !a || !b) return null;
  const plane = planeFromPoints(at, a, b);
  return plane ? { refs, points: [at, a, b] as const, plane } : null;
}

export function trueShapeSubjects(
  scene: Scene,
  resolved: ResolvedScene,
  sections: readonly ResolvedSection[],
  polygons: readonly ResolvedPolygon[],
  figure: RenderFigure,
): TrueShapeSubject[] {
  const subjects: TrueShapeSubject[] = [];
  for (const polygon of polygons) {
    if (polygon.plane && figure.polygons?.some((item) => item.id === polygon.id)) {
      subjects.push({
        kind: 'boundary',
        base: { kind: 'polygon', id: polygon.id },
        label: describePolygon(scene, polygon),
        plane: polygon.plane,
        points: polygon.positions,
      });
    }
  }
  for (const section of sections) {
    if (section.geometry?.kind !== 'polygon' || !figure.sections.some((item) => item.id === section.id)) continue;
    const points = section.geometry.polygon;
    const plane = boundaryPlane(points);
    const stored = scene.sections.find((item) => item.id === section.id);
    if (plane && stored) {
      subjects.push({ kind: 'boundary', base: { kind: 'section', id: section.id }, label: describeSection(scene, stored), plane, points });
    }
  }
  for (const mark of sceneMarks(scene)) {
    if ((mark.kind !== 'angle' && mark.kind !== 'right-angle') || !figure.marks.some((item) => item.id === mark.id)) continue;
    const angle = markedAngle(mark, resolved);
    if (angle) subjects.push({ kind: 'angle', base: { kind: 'mark', id: mark.id }, label: describeMark(scene, mark), ...angle });
  }
  return subjects;
}

/** The exact closed polygon. An unrelated point at the same screen position is outside the subject. */
function inBoundary(subject: PlanarSubject, point: V3): boolean {
  const { plane, points } = subject;
  if (!radIsZero(vDot(vSub(point, plane.point), plane.normal))) return false;
  let side = 0;
  for (const [index, corner] of points.entries()) {
    const next = points[(index + 1) % points.length];
    let turn: number;
    try {
      turn = radSign(vDot(vCross(vSub(next, corner), vSub(point, corner)), plane.normal));
    } catch {
      return false;
    }
    if (turn === 0) continue;
    if (side !== 0 && turn !== side) return false;
    side = turn;
  }
  return true;
}

/** The ends of the subject's finite outline, without synthetic scene objects. */
function boundarySides(subject: TrueShapeSubject): readonly (readonly [V3, V3])[] {
  const points = subject.points;
  return subject.kind === 'angle'
    ? [
        [points[0], points[1]],
        [points[0], points[2]],
      ]
    : points.map((point, index) => [point, points[(index + 1) % points.length]]);
}

/** Angle arcs and conventional marks on every line that the view contains. */
export function trueShapeMarks(
  marks: RenderFigure['marks'],
  scene: Scene,
  included: ReadonlySet<string>,
  plane: Plane,
  angleId?: string,
): RenderFigure['marks'] {
  const definitions = new Map(sceneMarks(scene).map((mark) => [mark.id, mark]));
  const normal = vApprox(plane.normal);
  return marks.flatMap((mark) => {
    if (angleId !== undefined && mark.id !== angleId) return [];
    const stored = definitions.get(mark.id);
    if (!stored) return [];
    const parts = mark.parts.filter((_, index) =>
      (stored.kind === 'equal' || stored.kind === 'parallel' ? stored.lines[index] : markPoints(stored)).every((id) => included.has(id)),
    );
    const strokes = parts
      .flatMap((part) => partStrokes(part, mark.size, normal))
      .map((stroke) => stroke.map(([x, y, z]): [number, number, number] => [x, y, z]));
    if (strokes.length === 0) return [];
    const [x, y, z] = centroid(strokes.flat());
    return [{ ...mark, parts, strokes, anchor: [x, y, z] }];
  });
}

export function buildTrueShapeFigure(figure: RenderFigure, scene: Scene, resolved: ResolvedScene, subject: TrueShapeSubject) {
  const position = (id: string) => resolved.byId.get(id)?.position;
  const included = new Set(
    subject.kind === 'angle'
      ? subject.refs
      : resolved.valid.filter((point) => inBoundary(subject, point.position)).map((point) => point.id),
  );
  const segments = figure.segments
    // Topological sides of a secondary solid retain their semantic owner when selected.
    .filter(
      (segment) =>
        included.has(segment.aId) &&
        included.has(segment.bId) &&
        (subject.kind !== 'angle' || segment.aId === subject.refs[0] || segment.bId === subject.refs[0]),
    )
    .map((segment) => ({ ...segment, extend: false }));
  const represented = ([from, to]: readonly [V3, V3]) =>
    segments.some((segment) => {
      const a = position(segment.aId);
      const b = position(segment.bId);
      return a && b && ((vEq(a, from) && vEq(b, to)) || (vEq(a, to) && vEq(b, from)));
    });
  const sides = boundarySides(subject).filter((side) => !represented(side));
  const numericSides = sides.map(([a, b]) => ({ a: vApprox(a), b: vApprox(b) }));
  // A mark can be made without drawing either arm. These strokes explain the mark without
  // adding selectable lines or changing the lesson scene.
  const cues: Cue[] = subject.kind === 'angle' ? sides.map(([from, to]) => ({ kind: 'segment', from, to, color: 'aux' })) : [];
  const planar: RenderFigure = {
    points: figure.points.filter((point) => included.has(point.id)),
    segments,
    sections: figure.sections
      .filter((section) => subject.base.kind === 'section' && section.id === subject.base.id)
      .map((section) => ({ ...section, sides: numericSides })),
    polygons: figure.polygons
      ?.filter((polygon) => subject.base.kind === 'polygon' && polygon.id === subject.base.id)
      .map((polygon) => ({ ...polygon, sides: numericSides })),
    marks: trueShapeMarks(figure.marks, scene, included, subject.plane, subject.kind === 'angle' ? subject.base.id : undefined),
    faces: [],
    circles: [],
    bodies: [],
    polyhedra: [],
    containment: NO_CONTAINMENT,
  };
  return { figure: planar, cues };
}

/** Fit even the unnamed corners (and angle arms that exist only as guides). */
export function frameTrueShape(projection: Projection, subject: TrueShapeSubject): Projection {
  const points = subject.points.map((point) => spaceToFlat(projection, vApprox(point)));
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const min: [number, number] = [Math.min(...xs), Math.min(...ys)];
  const max: [number, number] = [Math.max(...xs), Math.max(...ys)];
  return { ...projection, bounds: { min, max }, radius: Math.max(max[0] - min[0], max[1] - min[1]) / 2 };
}
