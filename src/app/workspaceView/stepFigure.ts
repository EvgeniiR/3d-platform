/** Exact provenance of the flat witness: only geometry the chosen step actually draws. */
import { radIsReadable } from '../../math/format';
import { segmentLength } from '../../model/measures';
import type { MeasureScale } from '../../math/dimension';
import { radEq, radIsZero, radSign, radToNumber } from '../../math/rad';
import { vApprox, vCross, vDot, vEq, vIsZero, vLen, vSub, type V3 } from '../../math/vec3';
import type { ResolvedScene, Scene } from '../../model/types';
import type { ResolvedSection } from '../../model/sections';
import type { RenderFigure } from '../../scene/renderFigure';
import type { Cue } from '../../solve/types';
import type { StepPlane } from './projectionView';
import { spaceToFlat, type Projection } from '../../geometry/project';
import { NO_CONTAINMENT } from '../../geometry/containment';
import { trueShapeMarks } from './trueShape';

export interface StepFigure {
  figure: RenderFigure;
  cues: readonly Cue[];
  points: readonly V3[];
  measurementStrokes: readonly [V3, V3][];
}

function cuePoints(cue: Cue): V3[] {
  switch (cue.kind) {
    case 'point':
      return [cue.at];
    case 'segment':
    case 'vector':
      return [cue.from, cue.to];
    case 'polygon':
      return cue.points;
    case 'angle':
      return [cue.at, cue.toward1, cue.toward2];
    default:
      return [];
  }
}

const sameStroke = ([a, b]: readonly [V3, V3], [p, q]: readonly [V3, V3]) => (vEq(a, p) && vEq(b, q)) || (vEq(a, q) && vEq(b, p));

const samePolygon = (a: readonly V3[], b: readonly V3[]) => a.length === b.length && a.every((p) => b.some((q) => vEq(p, q)));

/** No projected-coordinate, point-name or step-id heuristic can add an object to this subset. */
export function buildStepFigure(
  figure: RenderFigure,
  resolved: ResolvedScene,
  sections: readonly ResolvedSection[],
  plane: StepPlane,
  authoredScene?: Scene,
): StepFigure | null {
  const {
    direction,
    plane: { through },
  } = plane.view;
  if (vIsZero(direction)) return null;
  const inPlane = (point: V3) => radIsZero(vDot(vSub(point, through), direction));
  const cues = plane.cues.flatMap((cue): Cue[] => {
    if (cue.kind === 'circle')
      return inPlane(cue.center) && !vIsZero(cue.normal) && vIsZero(vCross(cue.normal, direction)) && radSign(cue.radiusSq) > 0
        ? [cue]
        : [];
    if (
      cue.kind === 'plane' &&
      cue.outline &&
      cue.outline.length >= 3 &&
      !vIsZero(cue.plane.normal) &&
      vIsZero(vCross(cue.plane.normal, direction)) &&
      inPlane(cue.plane.point) &&
      cue.outline.every(inPlane)
    ) {
      return [{ kind: 'polygon', points: cue.outline, color: cue.color, label: cue.label }];
    }
    const points = cuePoints(cue);
    return points.length > 0 && points.every(inPlane) ? [cue] : [];
  });
  const circles = cues.filter((cue): cue is Extract<Cue, { kind: 'circle' }> => cue.kind === 'circle');
  const points = cues.flatMap(cuePoints);
  // A plane alone is not a witness. Require a nondegenerate polygon or two independent arms.
  const witnessPoints = cues.filter((cue) => cue.kind !== 'point').flatMap(cuePoints);
  const a = witnessPoints[0];
  const b = a && witnessPoints.find((point) => !vEq(point, a));
  if (circles.length === 0 && (!a || !b || !witnessPoints.some((c) => !vIsZero(vCross(vSub(b, a), vSub(c, a)))))) return null;
  const polygons = cues.flatMap((cue) => (cue.kind === 'polygon' ? [cue.points] : []));
  const strokes: [V3, V3][] = cues.flatMap((cue): [V3, V3][] => {
    if (cue.kind === 'segment' || cue.kind === 'vector') return [[cue.from, cue.to]];
    if (cue.kind === 'polygon') return cue.points.map((p, i) => [p, cue.points[(i + 1) % cue.points.length]]);
    if (cue.kind === 'angle')
      return [
        [cue.at, cue.toward1],
        [cue.at, cue.toward2],
      ];
    return [];
  });
  const position = (id: string) => resolved.byId.get(id)?.position;
  // Direction arrows and angle rays may be scaled for presentation. Only a finite cue
  // or an actual scene segment authenticates a physical length on those carriers.
  const finiteStrokes: [V3, V3][] = cues.flatMap((cue): [V3, V3][] => {
    // A plane's normalized outline is a display patch, not a finite mathematical polygon.
    if (!plane.cues.includes(cue)) return [];
    if (cue.kind === 'segment') return [[cue.from, cue.to]];
    return cue.kind === 'polygon' ? cue.points.map((p, i) => [p, cue.points[(i + 1) % cue.points.length]]) : [];
  });
  const measurementStrokes = strokes.filter(
    (stroke) =>
      finiteStrokes.some((other) => sameStroke(stroke, other)) ||
      figure.segments.some((segment) => {
        const a = position(segment.aId),
          b = position(segment.bId);
        return a && b && sameStroke(stroke, [a, b]);
      }),
  );
  const hasPoint = (p: V3) => points.some((q) => vEq(p, q));
  const sectionIds = new Set(
    sections
      .filter((section) => {
        const geometry = section.geometry;
        return geometry?.kind === 'polygon'
          ? polygons.some((polygon) => samePolygon(polygon, geometry.polygon))
          : geometry?.kind === 'circle' &&
              circles.some(
                (circle) =>
                  vEq(circle.center, geometry.center) &&
                  vIsZero(vCross(circle.normal, geometry.normal)) &&
                  radEq(circle.radiusSq, geometry.radiusSq),
              );
      })
      .map((section) => section.id),
  );
  const drawnPoints = figure.points.filter((point) => {
    const p = position(point.id);
    return p && hasPoint(p);
  });
  const marks = authoredScene
    ? trueShapeMarks(
        figure.marks,
        authoredScene,
        new Set(resolved.valid.filter((point) => hasPoint(point.position)).map((point) => point.id)),
        { point: through, normal: direction },
      )
    : [];
  return {
    cues,
    points,
    measurementStrokes,
    figure: {
      points: drawnPoints,
      segments: figure.segments
        .filter((segment) => {
          const a = position(segment.aId),
            b = position(segment.bId);
          return a && b && strokes.some(([p, q]) => (vEq(a, p) && vEq(b, q)) || (vEq(a, q) && vEq(b, p)));
        })
        .map((segment) => ({ ...segment, extend: false, polyhedron: undefined })),
      // An authored step can use ordinary marks of its planar figure. Solver steps use their own cues.
      marks,
      faces: figure.faces.filter((face) => {
        const corners = face.ids.map(position);
        return corners.every((point): point is V3 => !!point) && polygons.some((polygon) => samePolygon(polygon, corners));
      }),
      sections: figure.sections
        .filter((section) => sectionIds.has(section.id))
        .map((section) => ({
          ...section,
          sides: section.circle
            ? section.sides
            : section.corners.map((a, i) => ({ a, b: section.corners[(i + 1) % section.corners.length] })),
        })),
      polygons: figure.polygons?.flatMap((outline) => {
        const corners = outline.refs.map(position);
        return corners.every((point): point is V3 => !!point) && polygons.some((polygon) => samePolygon(polygon, corners))
          ? [{ ...outline, sides: outline.corners.map((a, i) => ({ a, b: outline.corners[(i + 1) % outline.corners.length] })) }]
          : [];
      }),
      circles: [],
      bodies: [],
      polyhedra: [],
      containment: NO_CONTAINMENT,
    },
  };
}

/** Cue-only auxiliary points contribute ink and fitting, without acquiring fabricated scene identities. */
export function frameStepFigure(projection: Projection, subject: StepFigure): Projection {
  const at = subject.points.map((point) => spaceToFlat(projection, vApprox(point)));
  const xs = at.map((p) => p[0]),
    ys = at.map((p) => p[1]);
  for (const cue of subject.cues) {
    if (cue.kind !== 'circle') continue;
    const center = spaceToFlat(projection, vApprox(cue.center));
    const radius = Math.sqrt(radToNumber(cue.radiusSq));
    xs.push(center[0] - radius, center[0] + radius);
    ys.push(center[1] - radius, center[1] + radius);
  }
  const min: [number, number] = [Math.min(...xs), Math.min(...ys)];
  const max: [number, number] = [Math.max(...xs), Math.max(...ys)];
  return { ...projection, bounds: { min, max }, radius: Math.max(max[0] - min[0], max[1] - min[1]) / 2 };
}

/** Requested drawing dimensions use exact model lengths, independently of proof labels or scene IDs. */
export function stepFigureMeasurements(subject: StepFigure, scale: MeasureScale) {
  const checked = subject.cues.flatMap((cue): [V3, V3][] =>
    (cue.kind === 'segment' || cue.kind === 'vector') && cue.labelKind === 'measurement' && cue.label ? [[cue.from, cue.to]] : [],
  );
  return subject.measurementStrokes.flatMap((stroke, index) => {
    if (
      subject.measurementStrokes.slice(0, index).some((other) => sameStroke(stroke, other)) ||
      checked.some((other) => sameStroke(stroke, other))
    )
      return [];
    const [from, to] = stroke;
    const length = vLen(vSub(to, from));
    if (!length || !radIsReadable(length)) return [];
    const text = segmentLength(from, to, scale, 'exact');
    return text ? [{ from: vApprox(from), to: vApprox(to), text }] : [];
  });
}
