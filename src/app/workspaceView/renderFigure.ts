/**
 * The render model of the figure: the one list of points, lines, faces, sections, circles and
 * bodies that the scene and both flat drawings are given (D-030).
 *
 * Pure: every colour name turns into a number here and nowhere else, so the drawings know
 * nothing of the palette, and what a drawing shows is decided once, from the same resolved
 * scene, the same visibility and the same figure.
 */

import { dimensionalPlain, hasLabel, type MeasureScale } from '../../math/dimension';
import { radToLabel, vecToLabel, displayName } from '../../math/format';
import { coordinateList } from '../../i18n/numbers';
import { radToNumber } from '../../math/rad';
import { vApprox, vEq, type V3 } from '../../math/vec3';
import { solidOfBody, type ResolvedBody } from '../../model/bodies';
import type { ResolvedCircle } from '../../model/circles';
import { faceBoundaryEdges, type FigureGeometry } from '../../model/figure';
import { resolvePolygons, type ResolvedPolygon } from '../../model/polygons';
import { polyhedronEdges, pyramidBaseFace, type ResolvedPolyhedron } from '../../model/polyhedra';
import { canonicalEdgeKey, canonicalFaceKey } from '../../model/sceneObjects';
import { spacePlaneLabel } from '../../model/sceneWording';
import type { ResolvedSection } from '../../model/sections';
import type { ResolvedScene, Scene, SceneMark } from '../../model/types';
import { bodyColor, markColor, polyhedronColor, polyhedronFill, segmentColor } from '../../scene/palette';
// The one import line of the render types; it moves with them (`scene/renderFigure.ts`).
import type { RenderFigure, RenderMark, RenderPolygon, RenderPolyhedron, RenderSection } from '../../scene/renderFigure';
import { partStrokes, type MarkPart, type MarkSlot } from '../../scene/markShapes';
import { conicOutline } from '../../geometry/conicOutline';
import { centroid, dist, sub, type Vec } from '../../geometry/vec';
import { lineKey, markPoints, sceneMarks } from '../../model/markDefinition';
import { marksTruth } from '../../model/marks';
import { bodyKey, containmentOf, FIGURE_KEY, polyhedronKey, type ContainmentBody } from '../../geometry/containment';
import { circleFaceAttachments } from '../circleAttachments';
import { sectionOwnSides } from '../sectionConstructions';
import type { HiddenObjects } from '../visibility';

/** Everything the render model is made of. */
export interface RenderFigureInput {
  scene: Scene;
  scale: MeasureScale;
  resolved: ResolvedScene;
  geometry: FigureGeometry;
  hidden: HiddenObjects;
  polyhedra: readonly ResolvedPolyhedron[];
  polygons?: readonly ResolvedPolygon[];
  sections: readonly ResolvedSection[];
  circles: readonly ResolvedCircle[];
  bodies: readonly ResolvedBody[];
  /** The step of the drawing's size scale (`labelScaleFactor`): the marks grow with it, as the letters do. */
  markScale?: number;
}

/** A caption, not a derivation: an unreadable exact fraction gives way to an approximation. */
export function pointCoordinateLabel(position: V3, scale: MeasureScale): string {
  return hasLabel(scale)
    ? coordinateList([position.x, position.y, position.z].map((coordinate) => dimensionalPlain(radToLabel(coordinate), 1, scale)))
    : vecToLabel(position);
}

/** Exact constructions keep their own ids while a visible point already marks the same position. */
function coincidentPointAliases(scene: Scene, points: FigureGeometry['points'], hidden: ReadonlySet<string>): Map<string, string> {
  const dependent = new Set(
    scene.points
      .filter(
        ({ role, def, origin }) =>
          role === 'aux' &&
          (def.kind === 'triangle-point' ||
            (origin === 'segment' && ['foot-line', 'foot-plane', 'cross-plane', 'on-body'].includes(def.kind))),
      )
      .map((point) => point.id),
  );
  const aliases = new Map<string, string>();
  if (dependent.size === 0) return aliases;
  const visible = points.filter((point) => !hidden.has(point.id));
  const established = visible.filter((point) => !dependent.has(point.id));
  for (const point of visible) {
    if (!dependent.has(point.id)) continue;
    const matches = (other: (typeof visible)[number]) => vEq(point.position, other.position);
    const standing = established.find((other) => other.role === 'vertex' && matches(other)) ?? established.find(matches);
    if (standing) aliases.set(point.id, standing.id);
    else established.push(point);
  }
  return aliases;
}

export function buildRenderFigure(input: RenderFigureInput): RenderFigure {
  const { scene, scale, resolved, geometry, hidden, polyhedra, sections, circles, bodies } = input;
  const positionById = new Map(geometry.points.map((p) => [p.id, vApprox(p.position)]));
  const at = (id: string) => positionById.get(id) as [number, number, number];
  const exactPositions = new Map(geometry.points.map((point) => [point.id, point.position]));
  const faceIdsForPoint = circleFaceAttachments(scene, exactPositions);

  const topologyEdges = faceBoundaryEdges(geometry.faces);
  const topologyKeys = new Set(topologyEdges.map(([a, b]) => canonicalEdgeKey(a, b)));
  const faceColors = new Map(scene.faceStyles.map((style) => [style.key, style.color]));
  const aliases = coincidentPointAliases(scene, geometry.points, hidden.points);
  const displayId = (id: string): string => aliases.get(id) ?? id;
  const drawnKey = (a: string, b: string): string => canonicalEdgeKey(displayId(a), displayId(b));
  const segments: RenderFigure['segments'] = scene.segments
    .filter((segment) => {
      const a = exactPositions.get(segment.a);
      const b = exactPositions.get(segment.b);
      return (
        a &&
        b &&
        !vEq(a, b) &&
        !topologyKeys.has(drawnKey(segment.a, segment.b)) &&
        !hidden.segments.has(segment.id) &&
        !resolved.faceTraceErrors.has(segment.id)
      );
    })
    .map((s) => ({
      id: s.id,
      kind: s.kind,
      aId: s.a,
      bId: s.b,
      a: at(s.a),
      b: at(s.b),
      faceIds: faceIdsForPoint(s.a, s.b),
      extend: s.extend,
      color: segmentColor(s.kind, s.color),
      bold: s.bold,
      arrow: s.arrow,
      ...(s.kind === 'drawn' && s.dashed ? { dashed: true as const } : {}),
    }));

  // Topological edges are always produced from the single verified set of faces.
  if (geometry.analysis.capabilities.faces) {
    const styles = new Map(scene.edgeStyles.map((style) => [style.key, style]));
    for (const [a, b] of topologyEdges) {
      const key = canonicalEdgeKey(a, b);
      const style = styles.get(key);
      // The continuation and the arrow are the same kind of edge styling as colour and
      // thickness: the line itself still comes from the faces of the shell (D-030). The arrow
      // is drawn at the `b` end but stored by the end it stands on — the key is sorted by id
      // and knows nothing of direction, so here the ends are put in the order of the arrow.
      const arrowTo = style?.arrowTo === a || style?.arrowTo === b ? style.arrowTo : undefined;
      const [from, to] = arrowTo === a ? [b, a] : [a, b];
      segments.push({
        id: `topology-${key}`,
        kind: 'edge' as const,
        aId: from,
        bId: to,
        a: at(from),
        b: at(to),
        faceIds: undefined,
        extend: style?.extend,
        color: segmentColor('edge', style?.color),
        bold: style?.bold,
        arrow: arrowTo !== undefined,
      });
    }
  }

  /*
   * The edges of a polyhedron on chosen points join the same list as every other line, so
   * the drawing, both flat drawings and the hit test need nothing of their own. They are
   * derived on every pass (D-030) and never stored: an edge the figure already has, or a
   * segment already drawn between the same points, is left to that line — two coincident
   * strokes read as one thicker, unexplained line.
   */
  const occupied = new Set(segments.map((segment) => drawnKey(segment.aId, segment.bId)));
  // The visible base already owns these sides. Keep its outline available for picking.
  const derivedOccupied = new Set(occupied);
  for (const body of polyhedra) {
    if (body.pyramidBase !== 'current' || hidden.polyhedra.has(body.id)) continue;
    const stored = scene.polyhedra.find((candidate) => candidate.id === body.id);
    const source = stored?.pyramidBase;
    if (!stored || !source || (source.kind === 'section' ? hidden.sections : hidden.polygons).has(source.id)) continue;
    const base = pyramidBaseFace(stored, body.faces);
    if (!base) continue;
    for (const [a, b] of faceBoundaryEdges([base])) derivedOccupied.add(canonicalEdgeKey(a, b));
  }
  for (const side of polyhedronEdges(scene, polyhedra, hidden.polyhedra, derivedOccupied)) {
    segments.push({
      id: side.id,
      kind: 'drawn' as const,
      aId: side.a,
      bId: side.b,
      a: at(side.a),
      b: at(side.b),
      faceIds: undefined,
      extend: undefined,
      color: polyhedronColor(side.polyhedron.color),
      bold: side.polyhedron.bold,
      arrow: undefined,
      polyhedron: side.polyhedron.id,
    });
  }

  const visiblePoints = geometry.points.filter((point) => !hidden.points.has(point.id));
  const coincidentRoutePoints = new Set<string>();
  for (const point of scene.points) {
    if (point.def.kind !== 'surface-route-crossing' || hidden.points.has(point.id)) continue;
    const crossing = resolved.byId.get(point.id);
    const from = resolved.byId.get(point.def.from)?.position;
    const to = resolved.byId.get(point.def.to)?.position;
    if (!crossing?.position || !crossing.surfaceRoute || !from || !to) continue;
    const atCrossing = crossing.position;
    if (visiblePoints.some((other) => other.id !== point.id && !other.surfaceRoute && vEq(other.position, atCrossing))) {
      coincidentRoutePoints.add(point.id);
    }
    const attachFaces = crossing.surfaceRoute.contact !== 'along-edge';
    const legs = [
      { a: point.def.from, b: point.id, other: from, face: point.def.firstFace },
      { a: point.id, b: point.def.to, other: to, face: point.def.secondFace },
    ];
    for (const [index, leg] of legs.entries()) {
      if (vEq(leg.other, atCrossing)) continue;
      segments.push({
        id: `surface-route:${point.id}:${index}`,
        kind: 'drawn',
        aId: leg.a,
        bId: leg.b,
        a: at(leg.a),
        b: at(leg.b),
        faceIds: attachFaces ? leg.face : undefined,
        color: segmentColor('drawn', 'water'),
        bold: true,
        routePoint: point.id,
      });
    }
  }

  const drawnBodies = bodies.flatMap((body) => {
    if (!body.geometry || hidden.bodies.has(body.id)) return [];
    const radiusSq = radToNumber(body.geometry.radiusSq);
    if (radiusSq <= 0) return [];
    return [{ id: body.id, solid: solidOfBody(body.geometry, radiusSq), color: bodyColor(body.color), bold: body.bold }];
  });

  for (const segment of segments) occupied.add(drawnKey(segment.aId, segment.bId));
  const polygons = (input.polygons ?? resolvePolygons(scene, resolved)).flatMap((polygon): RenderPolygon[] => {
    if (!polygon.positions || hidden.polygons.has(polygon.id)) return [];
    const corners = polygon.positions.map(vApprox);
    const sides = corners.flatMap((point, index) => {
      const next = (index + 1) % corners.length;
      return occupied.has(canonicalEdgeKey(polygon.refs[index], polygon.refs[next])) ? [] : [{ a: point, b: corners[next] }];
    });
    return [
      {
        kind: 'polygon',
        id: polygon.id,
        refs: polygon.refs,
        corners,
        sides,
        color: segmentColor('drawn', polygon.color),
        bold: polygon.bold,
      },
    ];
  });

  return {
    ...(polygons.length > 0 ? { polygons } : {}),
    points: visiblePoints
      .filter((p) => !coincidentRoutePoints.has(p.id) && !aliases.has(p.id))
      .map((p) => ({
        id: p.id,
        // The one place a name reaches a drawing: the 3D labels, the net marks and the
        // orthographic marks are all built from this list, so the index is written once.
        name: displayName(p.name),
        role: p.role,
        xyz: at(p.id),
        faceIds: faceIdsForPoint(p.id),
        coords: pointCoordinateLabel(p.position, scale),
      })),
    segments,
    faces: geometry.faces.map((face) => {
      // A stale entry — a face the hull no longer has — simply colours nothing, exactly
      // as a stale `edgeStyles` entry draws nothing (D-030).
      const painted = faceColors.get(canonicalFaceKey(face.ids));
      return {
        ids: face.ids,
        corners: face.positions.map((position) => vApprox(position)),
        ...(painted === undefined ? {} : { color: segmentColor('drawn', painted) }),
      };
    }),
    /**
     * Sections: the polygon is recomputed from the current figure (D-092) and arrives here
     * already computed. A section without geometry is not drawn as a polygon: a zero area is
     * not a section (D-069). A plane that only touches the figure has its
     * touched vertex or edge marked instead (`contactCues`); one that misses it draws
     * nothing, and the reason stands in the catalogue and the inspector.
     */
    sections: sections.flatMap((section): RenderSection[] => {
      if (!section.geometry || hidden.sections.has(section.id)) return [];
      const color = segmentColor('drawn', section.color);
      /*
       * A circular section goes to the drawing as a centre, a normal and a radius — like the
       * circle of a face. The polyline is built by the drawing code, not by this assembly: in
       * each of the three drawings it is its own, while the object is one. The body's own copy
       * travels with it: the circle lies on the surface of that body, and the body itself
       * covers half of it — even when the body is taken off the drawing and the section is
       * left (hiding does not propagate, D-055).
       */
      if (section.geometry.kind === 'circle') {
        const radius = Math.sqrt(Math.max(0, radToNumber(section.geometry.radiusSq)));
        const body = bodies.find((candidate) => candidate.id === section.target);
        if (radius <= 0 || !body?.geometry) return [];
        return [
          {
            id: section.id,
            corners: [],
            sides: [],
            color,
            bold: section.bold,
            circle: {
              bodyId: body.id,
              center: vApprox(section.geometry.center),
              normal: vApprox(section.geometry.normal),
              radius,
              solid: solidOfBody(body.geometry, radToNumber(body.geometry.radiusSq)),
            },
          },
        ];
      }
      /*
       * An oblique section: the exact plane and body stay in the model, and the true curve is
       * sampled here (D-003). Its boundary is the fill, the chords across a base are its sides,
       * and the curve itself travels as spans that lie on the surface of the body, like the circle.
       */
      if (section.geometry.kind === 'conic') {
        const body = bodies.find((candidate) => candidate.id === section.target);
        if (!body?.geometry) return [];
        const solid = solidOfBody(body.geometry, radToNumber(body.geometry.radiusSq));
        if (solid.kind !== 'cylinder' && solid.kind !== 'cone') return [];
        const outline = conicOutline(solid, vApprox(section.geometry.plane.point), vApprox(section.geometry.plane.normal));
        if (!outline) return [];
        return [
          {
            id: section.id,
            corners: outline.loop.map((corner): [number, number, number] => [corner[0], corner[1], corner[2]]),
            sides: outline.chords.map(([a, b]) => ({ a: [a[0], a[1], a[2]], b: [b[0], b[1], b[2]] })),
            color,
            bold: section.bold,
            curve: { bodyId: body.id, solid, spans: outline.spans },
          },
        ];
      }
      // A plane in space is its window: an outline, a fill and its letter, and no parts of its own (D-103).
      if (section.geometry.kind === 'window') {
        const corners = section.geometry.corners.map((corner): [number, number, number] => [corner[0], corner[1], corner[2]]);
        const stored = scene.sections.find((candidate) => candidate.id === section.id);
        const named = stored && spacePlaneLabel(stored);
        return [
          {
            id: section.id,
            corners,
            sides: corners.map((corner, index) => ({ a: corner, b: corners[(index + 1) % corners.length] })),
            color,
            bold: section.bold,
            window: true,
            ...(named === undefined ? {} : { label: displayName(named) }),
          },
        ];
      }
      const polygon = section.geometry.polygon;
      if (polygon.length < 3) return [];
      const stored = scene.sections.find((candidate) => candidate.id === section.id);
      // The one place the rule lives: a side already joined by a drawn segment, or
      // running along an edge of the figure, is left to that line — two coincident
      // strokes read as one thicker, unexplained line. The fill is unaffected, and all
      // three drawings read this same record, so they cannot decide it differently.
      const own = stored
        ? sectionOwnSides(scene, stored, section.geometry, resolved, topologyKeys, hidden.segments)
        : polygon.map((_, index) => index);
      const corners = polygon.map((corner) => vApprox(corner));
      return [
        {
          id: section.id,
          corners,
          sides: own.map((index) => ({ a: corners[index], b: corners[(index + 1) % corners.length] })),
          color,
          bold: section.bold,
        },
      ];
    }),
    circles: circles.flatMap((circle) => {
      if (!circle.geometry || hidden.circles.has(circle.id)) return [];
      const radius = Math.sqrt(Math.max(0, radToNumber(circle.geometry.radiusSq)));
      return radius <= 0
        ? []
        : [
            {
              id: circle.id,
              faceIds: circle.faceIds ?? [],
              center: vApprox(circle.geometry.center),
              normal: vApprox(circle.geometry.normal),
              radius,
              color: segmentColor('drawn', circle.color),
              bold: circle.bold,
            },
          ];
    }),
    bodies: drawnBodies,
    marks: renderMarks(input, at),
    polyhedra: renderPolyhedra(input, at),
    containment: renderContainment(input, at, drawnBodies),
  };
}

/**
 * The marks the drawings share: each true mark that is not hidden, as strokes. A mark that an edit made
 * false is not here — it stays in the document with its reason (`marksTruth`).
 */
function renderMarks(input: RenderFigureInput, at: (id: string) => [number, number, number]): RenderMark[] {
  const { scene, resolved, geometry, hidden } = input;
  if (sceneMarks(scene).length === 0) return [];
  const truth = marksTruth(scene, resolved);
  const points = geometry.points.map((point) => at(point.id));
  const middle = centroid(points.length > 0 ? points : [[0, 0, 0]]);
  const size = Math.max(1e-6, ...points.map((point) => dist(point, middle))) * (input.markScale ?? 1);
  // Several marks on one segment stand side by side along it instead of on its middle, where they would merge.
  const drawnMarks = sceneMarks(scene).filter(
    (mark) =>
      truth.get(mark.id)?.state === 'true' && !hidden.marks.has(mark.id) && markPoints(mark).every((id) => validPoint(geometry, id)),
  );
  const marksOn = new Map<string, string[]>();
  for (const mark of drawnMarks) {
    if (mark.kind !== 'equal' && mark.kind !== 'parallel') continue;
    for (const line of mark.lines) {
      const key = lineKey(line);
      marksOn.set(key, [...(marksOn.get(key) ?? []), mark.id]);
    }
  }
  // A shared segment is measured from the same end whichever way each mark names it.
  const onLine = (mark: SceneMark, [a, b]: readonly [string, string]): { points: [Vec, Vec]; slot?: MarkSlot } => {
    const sharing = marksOn.get(lineKey([a, b])) ?? [];
    if (sharing.length < 2) return { points: [at(a), at(b)] };
    return { points: a < b ? [at(a), at(b)] : [at(b), at(a)], slot: { index: sharing.indexOf(mark.id), of: sharing.length } };
  };
  const partsOf = (mark: SceneMark): MarkPart[] => {
    switch (mark.kind) {
      case 'angle':
        return [{ kind: 'angle', points: [at(mark.at), at(mark.a), at(mark.b)], arcs: mark.arcs }];
      case 'right-angle':
        return [{ kind: 'angle', points: [at(mark.at), at(mark.a), at(mark.b)], arcs: 'right' }];
      case 'equal':
        return mark.lines.map((line) => ({ kind: 'ticks', count: mark.ticks, ...onLine(mark, line) }));
      case 'parallel': {
        const heading = sub(at(mark.lines[0][1]), at(mark.lines[0][0]));
        return mark.lines.map((line) => ({ kind: 'chevrons', count: mark.arrows, heading, ...onLine(mark, line) }));
      }
    }
  };
  return drawnMarks.flatMap((mark): RenderMark[] => {
    const parts = partsOf(mark);
    const drawn = parts
      .flatMap((part) => partStrokes(part, size))
      .map((stroke) => stroke.map((point): [number, number, number] => [point[0], point[1], point[2]]));
    if (drawn.length === 0) return [];
    const anchor = centroid(drawn.flat());
    return [{ id: mark.id, parts, size, strokes: drawn, color: markColor(mark.color), anchor: [anchor[0], anchor[1], anchor[2]] }];
  });
}

const validPoint = (geometry: FigureGeometry, id: string): boolean => geometry.points.some((point) => point.id === id);

/**
 * The polyhedra on points the drawings share.
 */
function renderPolyhedra(input: RenderFigureInput, at: (id: string) => [number, number, number]): RenderPolyhedron[] {
  return builtPolyhedra(input, at).map((one) => ({
    id: one.stored.id,
    faces: one.faces,
    centre: one.centre,
    color: polyhedronColor(one.stored.color),
    fill: polyhedronFill(one.stored.color),
    bold: one.stored.bold,
  }));
}

function builtPolyhedra(input: RenderFigureInput, at: (id: string) => [number, number, number]) {
  const { scene, hidden, polyhedra } = input;
  return polyhedra.flatMap((found) => {
    const stored = scene.polyhedra.find((candidate) => candidate.id === found.id);
    if (!stored || found.error !== null || hidden.polyhedra.has(found.id)) return [];
    const faces = found.faces.map((face) => ({ ids: [...face.ids], corners: face.ids.map(at) }));
    const vertices = [...new Set(faces.flatMap((face) => face.ids))].map(at);
    return [{ stored, faces, vertices, centre: centroid(vertices) as Vec }];
  });
}

/**
 * Which drawn body lies in which: a numeric drawing decision (D-003) taken once here, so a body is
 * drawn through the bodies that contain it and not dashed by them (D-070), and a click inside it goes
 * to it (D-073). A surface resting on another counts as inside. The bodies are the figure, the round
 * bodies drawn, the polyhedra on points drawn, and the round body under a section that stays drawn
 * after the body itself is hidden (its circle is still hidden by the bodies in front of that body).
 */
function renderContainment(input: RenderFigureInput, at: (id: string) => [number, number, number], drawn: RenderFigure['bodies']) {
  const { geometry, bodies, sections } = input;
  const figureVertices = geometry.points.filter((point) => point.role === 'vertex').map((point) => at(point.id));
  const largest = Math.max(1, ...geometry.points.flatMap((point) => at(point.id).map(Math.abs)));
  const members: ContainmentBody[] = [];
  if (geometry.analysis.capabilities.faces) {
    members.push({
      key: FIGURE_KEY,
      kind: 'polyhedron',
      shell: { faces: geometry.faces.map((face) => ({ ids: face.ids, corners: face.ids.map(at) })), centre: centroid(figureVertices) },
      vertices: figureVertices,
    });
  }
  for (const body of drawn) members.push({ key: bodyKey(body.id), kind: 'round', solid: body.solid });
  for (const one of builtPolyhedra(input, at)) {
    members.push({
      key: polyhedronKey(one.stored.id),
      kind: 'polyhedron',
      shell: { faces: one.faces, centre: one.centre },
      vertices: one.vertices,
    });
  }
  // The body under a round section that is left on the drawing while the body is hidden.
  for (const section of sections) {
    const body = bodies.find((candidate) => candidate.id === section.target);
    if (
      !section.geometry ||
      (section.geometry.kind !== 'circle' && section.geometry.kind !== 'conic') ||
      !body?.geometry ||
      drawn.some((one) => one.id === body.id)
    )
      continue;
    if (members.some((member) => member.key === bodyKey(body.id))) continue;
    members.push({ key: bodyKey(body.id), kind: 'round', solid: solidOfBody(body.geometry, radToNumber(body.geometry.radiusSq)) });
  }
  return containmentOf(members, 1e-7 * largest);
}
