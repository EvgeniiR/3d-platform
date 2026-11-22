import { useFlatLabelMetrics } from './flatLabelMetrics';
import { boxAround, labelLeader, layoutProjectionLabels, uniqueFlatMarks, type ProjectionLabel } from './projectionLabels';
import { tr } from '../i18n/messages';
/**
 * The net of a polyhedron — a flat drawing next to the 3D scene.
 *
 * It is drawn in SVG rather than as a second three.js view: lines and labels stay crisp at any
 * zoom (important for the board), a second WebGL context does not eat memory and frames on a
 * school laptop, and such a drawing can be checked by elements rather than by pixels.
 *
 * A click introduces no mathematics of its own: the net's point is carried back into space
 * (`flatToSpace`) and goes to the same `pick-face` action as a click on the 3D scene. So snapping
 * to vertices, edge midpoints and quarters works here by itself, and a placed point appears on
 * the figure at once.
 */

import { type CSSProperties, type ReactNode, useLayoutEffect, useMemo, useRef } from 'react';
import {
  faceAt,
  flatToSpace,
  oneSurfaceSegmentPerSource,
  spaceToFlat,
  surfaceCircles,
  surfaceMarks,
  surfaceSegments,
  type Pt2,
  type Unfolding,
  type Vec,
} from '../geometry/unfold';
import { cssColor, PALETTE } from '../scene/palette';
import {
  solidNetHit,
  solidNetPoint,
  solidNetLevel,
  solidNetSegment,
  type NetMeasure,
  type NetSolid,
  type NetSurfacePosition,
  type SolidNet,
} from '../geometry/solidNet';
import { labelScaleFactor } from '../scene/view';
import { Button, Switch } from './atoms';
import { baseSegmentId, FlatSegment, flatBoldClass, flatStyles } from './flat';
import { useFlatView, useReadableFont, type ViewBox } from './flatFrame';
import { canonicalFaceKey } from '../model/sceneObjects';
import { surfaceMarkStrokes } from '../geometry/markNet';
import { arcStrokes, findSegmentBetween, lineSelectionOf, toSvg } from './flatHitTest';
import { useFlatDrawingInteraction, type FlatDrawingProps } from './useFlatDrawingInteraction';

import type { SceneObjectSelection } from '../app/selection';

export interface NetPanelProps extends FlatDrawingProps {
  unfolding: Unfolding;
  /** The nets of round bodies: they have no faces and are laid out in their own way. */
  solidNets: readonly {
    id: string;
    net: SolidNet;
    solid: NetSolid;
    color: number;
    bold: boolean;
    labels: Partial<Record<NetMeasure['key'], string>>;
  }[];
  bodyPoints: readonly {
    id: string;
    name: string;
    role: 'vertex' | 'aux';
    bodyId: string;
    position: NetSurfacePosition;
    /** A hidden point still locates its visible dependent segments, but has no marker. */
    visible: boolean;
  }[];
  /** Reasons why a body cannot contribute a net, kept visible beside the nets that can. */
  solidWarnings: readonly string[];
  showLengths: boolean;
  /** The object under the cursor in the list: highlighted differently from the selected one. */
  hoveredObject?: SceneObjectSelection | null;
  /** Statement reference focus can name several points without selecting an object. */
  focusedPointIds?: readonly string[];
  focusedLineIds?: readonly string[];
  focusedFaceIds?: readonly string[];
  focusedBodyId?: string | null;
  focusFigure?: boolean;
  onPickBody: (id: string, position: NetSurfacePosition) => void;
  onLengthsChange: (value: boolean) => void;
}

/**
 * The frame around the whole sheet: the polyhedron's net and the nets of round bodies next to it.
 * The bodies are already laid out with their own shift, so all that remains here is to unite the bounds.
 */
function boundsWithSolids(unfolding: Unfolding, solids: readonly { net: SolidNet }[]): { min: Pt2; max: Pt2 } {
  let [minX, minY] = unfolding.faces.length > 0 ? unfolding.bounds.min : [Infinity, Infinity];
  let [maxX, maxY] = unfolding.faces.length > 0 ? unfolding.bounds.max : [-Infinity, -Infinity];
  for (const { net } of solids) {
    minX = Math.min(minX, net.bounds.min[0]);
    minY = Math.min(minY, net.bounds.min[1]);
    maxX = Math.max(maxX, net.bounds.max[0]);
    maxY = Math.max(maxY, net.bounds.max[1]);
  }
  return { min: [minX, minY], max: [maxX, maxY] };
}

/** Conventional symbols remain the fallback for a net without exact model labels. */
const MEASURE_LABEL: Record<NetMeasure['key'], string> = {
  circumference: '2πr',
  topCircumference: '2πr₂',
  height: 'h',
  slant: 'l',
  angle: 'α',
};

/**
 * A sector as an SVG path. The arc is drawn as a true arc, not a polyline: the net is zoomed in,
 * and a faceted arc would give itself away at the first magnification.
 */
/** The arc a transverse cut leaves on a cone's sector: same sweep, smaller radius. */
function levelArcPath(level: { center: Pt2; radius: number; from: number; to: number }): string {
  const at = (angle: number): Pt2 =>
    toSvg([level.center[0] + level.radius * Math.cos(angle), level.center[1] + level.radius * Math.sin(angle)]);
  const [sx, sy] = at(level.from);
  const [ex, ey] = at(level.to);
  const large = level.to - level.from > Math.PI ? 1 : 0;
  // The Y axis is flipped, so a counter-clockwise traversal in mathematics goes clockwise here.
  return `M ${sx} ${sy} A ${level.radius} ${level.radius} 0 ${large} 0 ${ex} ${ey}`;
}

function sectorPath(sector: SolidNet['sectors'][number]): string {
  const at = (angle: number): Pt2 =>
    toSvg([sector.center[0] + sector.radius * Math.cos(angle), sector.center[1] + sector.radius * Math.sin(angle)]);
  const [sx, sy] = at(sector.from);
  const [ex, ey] = at(sector.to);
  const [cx, cy] = toSvg(sector.center);
  const large = sector.to - sector.from > Math.PI ? 1 : 0;
  // The Y axis is flipped, so a counter-clockwise traversal in mathematics goes clockwise here.
  if (sector.innerRadius) {
    // The annular sector of a frustum: out along one edge, the outer arc, back along the other edge, the inner arc.
    const inner = sector.innerRadius;
    const innerAt = (angle: number): Pt2 => toSvg([sector.center[0] + inner * Math.cos(angle), sector.center[1] + inner * Math.sin(angle)]);
    const [isx, isy] = innerAt(sector.from);
    const [iex, iey] = innerAt(sector.to);
    return (
      `M ${isx} ${isy} L ${sx} ${sy} A ${sector.radius} ${sector.radius} 0 ${large} 0 ${ex} ${ey} ` +
      `L ${iex} ${iey} A ${inner} ${inner} 0 ${large} 1 ${isx} ${isy} Z`
    );
  }
  return `M ${cx} ${cy} L ${sx} ${sy} A ${sector.radius} ${sector.radius} 0 ${large} 0 ${ex} ${ey} Z`;
}

/**
 * Whether this is that object of the drawing.
 *
 * Selection and hovering ask about the same thing, so there is one predicate: were they to
 * diverge, the cursor would highlight something other than what a click opens.
 */
function isFace(selection: SceneObjectSelection | null | undefined, ids: readonly string[]): boolean {
  return selection?.kind === 'face' && [...selection.ids].sort().join('|') === [...ids].sort().join('|');
}

function isLine(selection: SceneObjectSelection | null | undefined, ids: readonly [string, string] | readonly string[]): boolean {
  if (selection?.kind !== 'segment' && selection?.kind !== 'edge') return false;
  const [a, b] = selection.pointIds;
  return (a === ids[0] && b === ids[1]) || (b === ids[0] && a === ids[1]);
}

function sameIds(first: readonly string[] | null | undefined, second: readonly string[]): boolean {
  return Boolean(first && first.length === second.length && [...first].sort().join('|') === [...second].sort().join('|'));
}

function sameLine(first: readonly string[] | null | undefined, second: readonly string[]): boolean {
  return Boolean(
    first &&
    first.length === 2 &&
    second.length === 2 &&
    ((first[0] === second[0] && first[1] === second[1]) || (first[0] === second[1] && first[1] === second[0])),
  );
}

function key(at: Pt2): string {
  return `${Math.round(at[0] * 1e6)}|${Math.round(at[1] * 1e6)}`;
}

export function NetPanel(props: NetPanelProps): ReactNode {
  const { unfolding, figure } = props;
  const selectedObjects = props.selectedObjects ?? [];
  const svgRef = useRef<SVGSVGElement>(null);

  /**
   * The net in its own coordinates — a fallback frame for when there is no canvas yet and
   * nothing to measure. The fit to the canvas is computed by `useFlatView`: it leaves room for
   * the floating buttons, while a share of the sheet's size knows nothing about them.
   */
  const measuredContent = useMemo<ViewBox | null>(() => {
    if (unfolding.faces.length === 0 && props.solidNets.length === 0) return null;
    const bounds = boundsWithSolids(unfolding, props.solidNets);
    const min = [...bounds.min];
    const max = [...bounds.max];
    for (const circle of surfaceCircles(unfolding, figure.circles)) {
      for (let axis = 0; axis < 2; axis += 1) {
        min[axis] = Math.min(min[axis], circle.at[axis] - circle.radius);
        max[axis] = Math.max(max[axis], circle.at[axis] + circle.radius);
      }
    }
    for (const mark of surfaceMarks(
      unfolding,
      figure.points.map((point) => ({ ...point, at: point.xyz })),
    )) {
      for (let axis = 0; axis < 2; axis += 1) {
        min[axis] = Math.min(min[axis], mark.at[axis]);
        max[axis] = Math.max(max[axis], mark.at[axis]);
      }
    }
    const w = Math.max(max[0] - min[0], 1e-6);
    const h = Math.max(max[1] - min[1], 1e-6);
    const pad = Math.max(w, h) * 0.08;
    // The top of the frame is the net's maximal y, because the axis is flipped.
    return { x: min[0] - pad, y: -max[1] - pad, w: w + pad * 2, h: h + pad * 2 };
  }, [unfolding, props.solidNets, figure.circles, figure.points]);

  // A new point or tool may change the render record without changing the sheet's
  // extent. Keep that case from resetting the teacher's zoom and panning.
  const content = useMemo(() => measuredContent, [measuredContent?.x, measuredContent?.y, measuredContent?.w, measuredContent?.h]);

  // The figure changed — show the whole net. A scale set by hand is lost deliberately:
  // the net is a different one, and the old frame does not apply to it.
  const view = useFlatView(svgRef, content);
  const { box, fit, remeasureInk } = view;

  /**
   * The unit of styling is the mean edge length, not the size of the whole drawing: labels
   * must be commensurate with the faces they label, otherwise on the net of an octagonal prism
   * they would crawl over each other.
   */
  const unit = useMemo(() => {
    let total = 0;
    let count = 0;
    for (const face of unfolding.faces) {
      for (let i = 0; i < face.flat.length; i += 1) {
        const a = face.flat[i];
        const b = face.flat[(i + 1) % face.flat.length];
        total += Math.hypot(a[0] - b[0], a[1] - b[1]);
        count += 1;
      }
    }
    if (count > 0) return total / count;
    // There are no faces — the measure is the sheet of the body's net itself: labels must be
    // commensurate with what they label, not with a unit left over from an empty polyhedron.
    const box = boundsWithSolids(unfolding, props.solidNets);
    const size = Math.max(box.max[0] - box.min[0], box.max[1] - box.min[1]);
    return Number.isFinite(size) && size > 0 ? size / 4 : 1;
  }, [unfolding, props.solidNets]);

  // The size step goes into the quantities from which everything readable is derived: the label,
  // the halo, the point, the arrow and the mark. The smallest text — at 0.72 of the font — never draws under a
  // readable size on screen, and the fit is redone when that raises the font.
  const step = labelScaleFactor(props.labelScale);
  const font = useReadableFont(svgRef, view, unit * 0.16 * step, 0.72);
  const labelMetrics = useFlatLabelMetrics(svgRef);
  useLayoutEffect(() => remeasureInk(), [labelMetrics, remeasureInk]);

  /**
   * The circles of faces. Unfolding a face is a motion, so a circle remains a circle of the
   * same radius: only the centre is carried over.
   */
  const circles = useMemo(() => {
    const style = new Map(figure.circles.map((circle) => [circle.id, circle]));
    return surfaceCircles(
      unfolding,
      figure.circles.map((circle) => ({
        id: circle.id,
        faceIds: circle.faceIds,
        center: circle.center as Vec,
        radius: circle.radius,
      })),
    ).map((circle) => ({ ...circle, style: style.get(circle.id) }));
  }, [figure.circles, unfolding]);

  /**
   * Sections on the net.
   *
   * Each side of a section is a chord inside one face, and unfolding a face is a motion: the
   * chord lies on the sheet as it is. So there is no separate mechanism here — the same
   * `surfaceSegments` by which a drawn segment lying in a face gets onto the net. A closed
   * contour does not come out on the sheet and cannot: the faces have moved apart, and the
   * section reads as a set of chords across them — exactly how it is drawn when a box is unfolded.
   */
  const sectionChords = useMemo(() => {
    // A plane in space is no section of the figure: the net does not carry its window.
    const outlines = [
      ...figure.sections.filter((section) => !section.window).map((section) => ({ ...section, kind: undefined })),
      ...(figure.polygons ?? []),
    ];
    const style = new Map(outlines.map((outline) => [outline.id, outline]));
    const sides = outlines.flatMap((section) =>
      section.sides.map((side, index) => ({
        id: `${section.id}#${index}`,
        a: side.a as Vec,
        b: side.b as Vec,
      })),
    );
    return surfaceSegments(unfolding, sides)
      .map((piece) => ({
        ...piece,
        sectionId: piece.sourceId.slice(0, piece.sourceId.lastIndexOf('#')),
      }))
      .map((piece) => ({ ...piece, style: style.get(piece.sectionId) }));
  }, [figure.sections, figure.polygons, unfolding]);

  /**
   * A round section on the net.
   *
   * A circle at one height goes round the whole body, and unfolding straightens it: for a
   * cylinder the sheet is a rectangle, and the cut becomes a straight line across it; for a cone
   * the sheet is a sector, and the cut becomes an arc of the same radius. That is exactly how an
   * unfolded tin can is drawn. The mechanism is the same as the net's own: `solidNetLevel`
   * computes from its primitives, not from a second map of the surface.
   */
  const sectionLevels = useMemo(
    () =>
      figure.sections.flatMap((section) => {
        const circle = section.circle;
        if (!circle || circle.solid.kind === 'sphere') return [];
        const sheet = props.solidNets.find((candidate) => candidate.id === circle.bodyId);
        if (!sheet) return [];
        const solid = circle.solid;
        const far = solid.kind === 'cone' ? solid.apex : solid.top;
        const axis = [far[0] - solid.base[0], far[1] - solid.base[1], far[2] - solid.base[2]];
        const along = axis[0] * axis[0] + axis[1] * axis[1] + axis[2] * axis[2];
        if (along <= 0) return [];
        const offset = [circle.center[0] - solid.base[0], circle.center[1] - solid.base[1], circle.center[2] - solid.base[2]];
        const t = (offset[0] * axis[0] + offset[1] * axis[1] + offset[2] * axis[2]) / along;
        const level = solidNetLevel(sheet.net, sheet.solid, t);
        return level ? [{ id: section.id, level, style: section }] : [];
      }),
    [figure.sections, props.solidNets],
  );

  /**
   * The lines of the drawing. An edge that got onto the net twice is a fold: two faces lay on
   * opposite sides of it. One that got there once is a cut, the outer contour.
   * It is computed from the place on the plane, not from the tree: that is how a net is read.
   */
  const lines = useMemo(() => {
    const map = new Map<string, { a: Pt2; b: Pt2; ids: [string, string]; count: number }>();
    for (const face of unfolding.faces) {
      for (let i = 0; i < face.flat.length; i += 1) {
        const j = (i + 1) % face.flat.length;
        const a = face.flat[i];
        const b = face.flat[j];
        const middle: Pt2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const known = map.get(key(middle));
        if (known) known.count += 1;
        else map.set(key(middle), { a, b, ids: [face.ids[i], face.ids[j]], count: 1 });
      }
    }
    return [...map.values()];
  }, [unfolding]);

  /** The model's points and the segments on the surface — folding in the scene computes the same. */
  const marks = useMemo(
    () =>
      surfaceMarks(
        unfolding,
        figure.points.map((point) => ({
          id: point.id,
          name: point.name,
          role: point.role,
          at: point.xyz as Vec,
          faceIds: point.faceIds,
        })),
      ),
    [figure.points, unfolding],
  );

  const bodyMarks = useMemo(
    () =>
      props.bodyPoints.flatMap((point) => {
        if (!point.visible) return [];
        const sheet = props.solidNets.find((item) => item.id === point.bodyId);
        const at = sheet ? solidNetPoint(sheet.net, sheet.solid, point.position) : null;
        return at ? [{ id: point.id, name: point.name, role: point.role, at }] : [];
      }),
    [props.bodyPoints, props.solidNets],
  );
  const allMarks = useMemo(() => uniqueFlatMarks([...marks, ...bodyMarks]), [marks, bodyMarks]);

  const bodyDrawn = useMemo(() => {
    const points = new Map(props.bodyPoints.map((point) => [point.id, point]));
    return figure.segments.flatMap((segment) => {
      if (segment.kind !== 'drawn') return [];
      const first = points.get(segment.aId);
      const second = points.get(segment.bId);
      if (!first || !second || first.bodyId !== second.bodyId || first.position.surface !== second.position.surface) return [];
      const sheet = props.solidNets.find((item) => item.id === first.bodyId);
      if (!sheet) return [];
      const mapped = solidNetSegment(sheet.net, sheet.solid, first.position, second.position);
      if (!mapped) return [];
      const [a, b] = mapped;
      return [{ id: segment.id, sourceId: segment.id, face: -1, a, b }];
    });
  }, [figure.segments, props.bodyPoints, props.solidNets]);
  /** The styling of segments — the same as in the scene: colour and boldness are set once. */
  const styles = useMemo(() => flatStyles(figure.segments), [figure.segments]);
  const segmentById = useMemo(() => new Map(figure.segments.map((segment) => [segment.id, segment])), [figure.segments]);
  /** The fill colour by the canonical face — one source with the scene and the projection. */
  const faceColors = useMemo(
    () => new Map(figure.faces.flatMap((face) => (face.color === undefined ? [] : [[canonicalFaceKey(face.ids), face.color] as const]))),
    [figure.faces],
  );

  const drawn = useMemo(() => {
    const segments = figure.segments
      .filter((segment) => segment.kind === 'drawn')
      .map((segment) => ({ id: segment.id, a: segment.a as Vec, b: segment.b as Vec, faceIds: segment.faceIds }));
    return surfaceSegments(unfolding, segments);
  }, [figure.segments, unfolding]);
  const allDrawn = useMemo(() => [...drawn, ...bodyDrawn], [drawn, bodyDrawn]);

  /**
   * The sheet decides only where a label goes. Its value still comes from the shared exact
   * model measurement supplied by App. Copies on seams remain drawn but share one label.
   */
  const drawnLengths = useMemo(() => {
    return oneSurfaceSegmentPerSource(allDrawn).flatMap((part) => {
      const segment = segmentById.get(part.sourceId);
      if (!segment || segment.routePoint !== undefined) return [];
      const text = props.lengthOf(segment.aId, segment.bId);
      return text ? [{ ...part, text }] : [];
    });
  }, [allDrawn, segmentById, props.lengthOf]);

  /** The face under the point and the place in space — the common part of the click and the highlight. */
  const targetAt = (spot: Pt2): { ids: string[]; space: Vec } | null => {
    const index = faceAt(unfolding, spot);
    if (index === null) return null;
    const face = unfolding.faces[index];
    return { ids: face.ids, space: flatToSpace(face, spot) };
  };

  const bodyTargetAt = (spot: Pt2) => {
    for (const sheet of props.solidNets) {
      const position = solidNetHit(sheet.net, sheet.solid, spot);
      if (position) return { id: sheet.id, position };
    }
    return null;
  };

  /** Every line the sheet draws as a thin target: folds and cuts first, then the drawn segments. */
  const lineTargets = useMemo(
    () => [
      ...lines.map((line) => ({ a: line.ids[0], b: line.ids[1], from: line.a, to: line.b })),
      ...allDrawn.flatMap((part) => {
        const source = figure.segments.find((segment) => segment.id === baseSegmentId(part.id));
        return source ? [{ a: source.aId, b: source.bId, from: part.a, to: part.b, routePoint: source.routePoint }] : [];
      }),
    ],
    [allDrawn, figure.segments, lines],
  );

  // The polyhedron's chords and the straightened round section are one and the same thin
  // target: what is drawn must be pickable by a click (D-073).
  const sectionStrokes = useMemo(
    () => [
      ...sectionChords.map((chord) => ({ id: chord.sectionId, kind: chord.style?.kind, a: chord.a, b: chord.b })),
      ...sectionLevels.flatMap(({ id, level }) => (level.kind === 'line' ? [{ id, a: level.from, b: level.to }] : arcStrokes(id, level))),
    ],
    [sectionChords, sectionLevels],
  );

  /**
   * The teacher's marks on the sheet: every piece that stands on points of one face, carried over by that face.
   * What is drawn here is also what takes a press (D-073), so the same strokes are the mark's thin targets.
   */
  const teacherMarks = useMemo(() => {
    const colors = new Map(figure.marks.map((mark) => [mark.id, mark.color]));
    return surfaceMarkStrokes(unfolding, figure.marks).map((piece) => ({ ...piece, color: colors.get(piece.markId) }));
  }, [figure.marks, unfolding]);
  const markTargets = useMemo(
    () => teacherMarks.flatMap((piece) => piece.stroke.slice(1).map((to, index) => ({ id: piece.markId, a: piece.stroke[index], b: to }))),
    [teacherMarks],
  );

  const interaction = useFlatDrawingInteraction(svgRef, view, props, {
    kind: 'net',
    active: unfolding.faces.length > 0 || props.solidNets.length > 0,
    marks: allMarks.map((mark) => ({ pointId: mark.id, at: mark.at })),
    lineTargets,
    circleToFlat: (point, id) => {
      const surface = circles.find((item) => item.id === id);
      return surface ? spaceToFlat(unfolding.faces[surface.face], point) : null;
    },
    circleSpaceToFlat: (id, space) => {
      const surface = circles.find((item) => item.id === id);
      return surface ? spaceToFlat(unfolding.faces[surface.face], space) : null;
    },
    sectionStrokes,
    markStrokes: markTargets,
    segmentCandidates: (source) =>
      unfolding.faces.flatMap((face, faceIndex) => {
        const a = spaceToFlat(face, source.a);
        const b = spaceToFlat(face, source.b);
        return a && b ? [{ a, b, spaceA: source.a, spaceB: source.b, face: faceIndex }] : [];
      }),
    lineSelection: (a, b) => {
      const segment = findSegmentBetween(figure.segments, a, b);
      return segment ? lineSelectionOf(segment, segment.id) : null;
    },
    lineSpaceToFlat: (face, space) => (face === undefined ? null : spaceToFlat(unfolding.faces[face], space)),
    areaReference: (spot) => {
      const index = spot ? faceAt(unfolding, spot) : null;
      return index === null ? null : { kind: 'face', refs: [...unfolding.faces[index].ids] };
    },
    faceTargetAt: targetAt,
    areaPreview: (spot) => {
      if (!spot) return null;
      if (bodyTargetAt(spot)) return { at: spot, label: tr('точка на поверхности тела') };
      const target = targetAt(spot);
      if (!target) return null;
      const shown = props.onPreviewFace(target.ids, target.space);
      if (!shown) return null;
      // The highlight is returned by the same function as the click — but in the coordinates of
      // space. We translate it back onto the net, otherwise the circle would drift off the cursor.
      const index = faceAt(unfolding, spot);
      const flat = index === null ? null : spaceToFlat(unfolding.faces[index], shown.at, 1e-6);
      return flat ? { at: flat, label: shown.label } : null;
    },
    tapArea: (spot, placing) => {
      const body = spot ? bodyTargetAt(spot) : null;
      if (body && placing) {
        props.onPickBody(body.id, body.position);
        return;
      }
      const target = spot ? targetAt(spot) : null;
      if (target) props.onPickFace(target.ids, target.space);
    },
  });
  const { preview, placing, zoom } = interaction;
  if (unfolding.faces.length === 0 && props.solidNets.length === 0) {
    return (
      <div className="net-panel">
        <p className="net-empty">{props.solidWarnings[0] ?? unfolding.warning ?? tr('Развёртка появится, когда у фигуры будут грани')}</p>
      </div>
    );
  }

  // Everything readable on the net is derived from one size: the label, the point, the vector
  // arrow and the label halo. So the step is applied here once, not to each of them.
  /** The label halo: in drawing units, otherwise it would overlap the drawing itself. */
  const halo = font * 0.22;
  /** The line thickness is set in the styles, in screen pixels: the step enters there as a multiplier. */
  const lineStyle = { '--flat-line': String(step) } as CSSProperties;

  const words: ProjectionLabel[] = [
    ...(props.showLabels
      ? allMarks.map((mark, index): ProjectionLabel => {
          const spot = toSvg(mark.at);
          return {
            id: `name-${index}`,
            text: mark.name,
            at: [spot[0] + font * 0.3, spot[1] - font * 0.3],
            size: font,
            anchor: 'start',
            target: spot,
          };
        })
      : []),
    ...(props.showLengths
      ? lines.flatMap((line): ProjectionLabel[] => {
          const text = props.lengthOf(line.ids[0], line.ids[1]);
          const at = toSvg([(line.a[0] + line.b[0]) / 2, (line.a[1] + line.b[1]) / 2]);
          return text
            ? [{ id: `len-${key(at)}`, text, at, size: font * 0.72, anchor: 'middle', along: [toSvg(line.a), toSvg(line.b)] }]
            : [];
        })
      : []),
    ...(props.showLengths
      ? drawnLengths.map((segment): ProjectionLabel => ({
          id: `drawn-${segment.sourceId}`,
          text: segment.text,
          at: toSvg([(segment.a[0] + segment.b[0]) / 2, (segment.a[1] + segment.b[1]) / 2]),
          size: font * 0.72,
          anchor: 'middle',
          along: [toSvg(segment.a), toSvg(segment.b)],
        }))
      : []),
    ...(props.showLengths
      ? props.solidNets.flatMap(({ id, net, labels }) =>
          net.measures.map((measure): ProjectionLabel => ({
            id: `solid-${id}-${measure.key}`,
            text: labels[measure.key] ?? MEASURE_LABEL[measure.key],
            at: toSvg(measure.at),
            size: font * 0.72,
            anchor: 'middle',
          })),
        )
      : []),
  ];
  const placed = layoutProjectionLabels(
    words,
    allMarks.map((mark) => boxAround([toSvg(mark.at)], font * 0.26)),
    font,
    labelMetrics,
  );
  const wordAt = (id: string, fallback: Pt2): Pt2 => placed.get(id) ?? fallback;

  return (
    <div className="net-panel">
      {unfolding.warning ? <p className="net-warning">{unfolding.warning}</p> : null}
      {props.solidWarnings.map((warning) => (
        <p className="net-warning" key={warning}>
          {warning}
        </p>
      ))}
      {/* The sheet carries a round section only as a line or an arc across the lateral surface; an oblique conic stays off it. */}
      {figure.sections.some((section) => section.curve) ? (
        <p className="net-warning" data-testid="net-conic-note">
          {tr('Косые сечения круглых тел — эллипс, парабола, гипербола — на развёртке не показаны: их кривая на развёртке не строится.')}
        </p>
      ) : null}

      {/* We do not repeat the drawing's name: the tab above the column names it. The scale
          and the labels stand over the canvas in the same groups as in the 3D scene. */}
      <div className="flat-stage">
        <svg
          ref={svgRef}
          className={`net-svg${placing || props.referencePickActive ? ' net-svg--placing' : ''}`}
          style={lineStyle}
          viewBox={box ? `${box.x} ${box.y} ${box.w} ${box.h}` : undefined}
          preserveAspectRatio="xMidYMid meet"
          role="graphics-document"
          aria-roledescription={tr('интерактивный чертёж')}
          aria-label={tr(
            'Развёртка многогранника. Управляется мышью или пальцем; точки и построения доступны также через разделы «Дополнительные точки» и «Линии» справа.',
          )}
          data-testid="net"
          onWheel={interaction.onWheel}
          onContextMenu={interaction.onContextMenu}
        >
          {/* A filled face on the net answers «where is this face on the sheet»: the colour
            comes through the same `RenderFace.color` field as in the scene. */}
          <g>
            {unfolding.faces.map((face) => {
              const painted = faceColors.get(canonicalFaceKey(face.ids));
              return (
                <polygon
                  key={face.ids.join()}
                  className={`net-face${painted === undefined ? '' : ' net-face--painted'}`}
                  data-selected={selectedObjects.some((selection) => isFace(selection, face.ids))}
                  data-hovered={isFace(props.hoveredObject, face.ids)}
                  data-focused={Boolean(props.focusFigure || sameIds(props.focusedFaceIds, face.ids))}
                  data-testid="net-face"
                  data-painted={painted === undefined ? undefined : 'true'}
                  points={face.flat.map((p) => toSvg(p).join(',')).join(' ')}
                  fill={cssColor(painted ?? PALETTE.face)}
                />
              );
            })}
          </g>

          <g>
            {lines.map((line) => (
              <line
                key={key([(line.a[0] + line.b[0]) / 2, (line.a[1] + line.b[1]) / 2])}
                className={line.count > 1 ? 'net-fold' : 'net-cut'}
                data-line-a={line.ids[0]}
                data-line-b={line.ids[1]}
                data-selected={selectedObjects.some((selection) => isLine(selection, line.ids))}
                data-hovered={isLine(props.hoveredObject, line.ids)}
                data-focused={Boolean(props.focusFigure || sameLine(props.focusedLineIds, line.ids))}
                x1={toSvg(line.a)[0]}
                y1={toSvg(line.a)[1]}
                x2={toSvg(line.b)[0]}
                y2={toSvg(line.b)[1]}
                stroke={cssColor(PALETTE.edge)}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>

          {/* A round section on the sheet: a straight line for a cylinder, an arc for a cone. */}
          <g>
            {sectionLevels.map(({ id, level, style }) => (
              <g
                key={`level-${id}`}
                data-testid="net-section"
                data-section-id={id}
                data-selected={selectedObjects.some((selection) => selection.kind === 'section' && selection.id === id)}
                data-hovered={props.hoveredObject?.kind === 'section' && props.hoveredObject.id === id}
              >
                {level.kind === 'line' ? (
                  <line
                    className={`net-drawn${flatBoldClass(style.bold)}`}
                    x1={toSvg(level.from)[0]}
                    y1={toSvg(level.from)[1]}
                    x2={toSvg(level.to)[0]}
                    y2={toSvg(level.to)[1]}
                    stroke={cssColor(style.color)}
                    vectorEffect="non-scaling-stroke"
                  />
                ) : (
                  <path
                    className={`net-drawn${flatBoldClass(style.bold)}`}
                    d={levelArcPath(level)}
                    fill="none"
                    stroke={cssColor(style.color)}
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </g>
            ))}
          </g>
          {/* The net of a round body: the lateral surface and the bases. */}
          <g>
            {props.solidNets.map(({ id, net, color, bold, labels }) => (
              <g
                key={id}
                data-testid="net-solid"
                data-body-id={id}
                data-selected={selectedObjects.some((selection) => selection.kind === 'body' && selection.id === id)}
                data-hovered={props.hoveredObject?.kind === 'body' && props.hoveredObject.id === id}
                data-focused={props.focusedBodyId === id}
              >
                {net.rects.map((rect, index) => (
                  <rect
                    key={`${id}-rect-${index}`}
                    className={`net-drawn${flatBoldClass(bold)}`}
                    data-testid="net-solid-rect"
                    x={rect.at[0]}
                    y={-(rect.at[1] + rect.height)}
                    width={rect.width}
                    height={rect.height}
                    fill={cssColor(PALETTE.face)}
                    fillOpacity={0.22}
                    stroke={cssColor(color)}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                {net.sectors.map((sector, index) => (
                  <path
                    key={`${id}-sector-${index}`}
                    className={`net-drawn${flatBoldClass(bold)}`}
                    data-testid="net-solid-sector"
                    d={sectorPath(sector)}
                    fill={cssColor(PALETTE.face)}
                    fillOpacity={0.22}
                    stroke={cssColor(color)}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                {net.circles.map((circle, index) => (
                  <circle
                    key={`${id}-circle-${index}`}
                    className={`net-drawn${flatBoldClass(bold)}`}
                    data-testid="net-solid-circle"
                    cx={toSvg(circle.center)[0]}
                    cy={toSvg(circle.center)[1]}
                    r={circle.radius}
                    fill={cssColor(PALETTE.face)}
                    fillOpacity={0.22}
                    stroke={cssColor(color)}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                {props.showLengths
                  ? net.measures.map((measure) => (
                      <text
                        key={`${id}-${measure.key}`}
                        className="net-length"
                        data-testid="net-solid-measure"
                        data-flat-label={`solid-${id}-${measure.key}`}
                        x={wordAt(`solid-${id}-${measure.key}`, toSvg(measure.at))[0]}
                        y={wordAt(`solid-${id}-${measure.key}`, toSvg(measure.at))[1]}
                        fontSize={font * 0.72}
                        strokeWidth={halo}
                        textAnchor="middle"
                        dominantBaseline="middle"
                      >
                        {labels[measure.key] ?? MEASURE_LABEL[measure.key]}
                      </text>
                    ))
                  : null}
              </g>
            ))}
          </g>

          <g>
            {circles.map((circle) => (
              <circle
                key={circle.id}
                className={`net-drawn${flatBoldClass(circle.style?.bold)}`}
                data-testid="net-circle"
                data-circle-id={circle.id}
                data-selected={selectedObjects.some((selection) => selection.kind === 'circle' && selection.id === circle.id)}
                data-hovered={props.hoveredObject?.kind === 'circle' && props.hoveredObject.id === circle.id}
                cx={toSvg(circle.at)[0]}
                cy={toSvg(circle.at)[1]}
                r={circle.radius}
                fill="none"
                stroke={circle.style ? cssColor(circle.style.color) : undefined}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>

          {/* A section on the net: chords across the faces that it crosses. */}
          <g>
            {sectionChords.map((chord) => (
              <line
                key={chord.id}
                className={`net-drawn${flatBoldClass(chord.style?.bold)}`}
                data-testid={chord.style?.kind === 'polygon' ? 'net-polygon' : 'net-section'}
                data-section-id={chord.style?.kind === undefined ? chord.sectionId : undefined}
                data-polygon-id={chord.style?.kind === 'polygon' ? chord.sectionId : undefined}
                data-selected={selectedObjects.some(
                  (selection) => selection.kind === (chord.style?.kind ?? 'section') && selection.id === chord.sectionId,
                )}
                data-hovered={props.hoveredObject?.kind === (chord.style?.kind ?? 'section') && props.hoveredObject.id === chord.sectionId}
                x1={toSvg(chord.a)[0]}
                y1={toSvg(chord.a)[1]}
                x2={toSvg(chord.b)[0]}
                y2={toSvg(chord.b)[1]}
                stroke={chord.style ? cssColor(chord.style.color) : undefined}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>

          {/* A teacher's mark: its pieces on the faces that hold their points. */}
          <g>
            {teacherMarks.map((piece, index) => (
              <polyline
                key={`${piece.markId}-${index}`}
                className="net-drawn net-mark"
                data-testid="net-mark"
                data-mark-id={piece.markId}
                data-selected={selectedObjects.some((selection) => selection.kind === 'mark' && selection.id === piece.markId)}
                points={piece.stroke.map((at) => toSvg(at).join(',')).join(' ')}
                fill="none"
                stroke={piece.color === undefined ? undefined : cssColor(piece.color)}
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
            ))}
          </g>

          <g>
            {allDrawn.map((segment) => {
              const source = segmentById.get(segment.sourceId);
              const selected = selectedObjects.some((selection) =>
                source?.routePoint === undefined
                  ? selection.kind === 'segment' && selection.id === segment.sourceId
                  : selection.kind === 'point' && selection.id === source.routePoint,
              );
              return (
                <g key={segment.id} data-surface-route={source?.routePoint}>
                  <FlatSegment
                    className={`net-drawn${selected ? ' is-selected' : ''}`}
                    a={toSvg(segment.a)}
                    b={toSvg(segment.b)}
                    style={styles.get(segment.sourceId)}
                    head={font * 0.42}
                  />
                </g>
              );
            })}
          </g>

          <g pointerEvents="none" aria-hidden="true">
            {words.map((word) => {
              const at = wordAt(word.id, word.at);
              const leader = labelLeader(word, at, font, labelMetrics);
              return leader ? (
                <line
                  key={word.id}
                  x1={leader[0][0]}
                  y1={leader[0][1]}
                  x2={leader[1][0]}
                  y2={leader[1][1]}
                  stroke={cssColor(PALETTE.edge)}
                  strokeWidth={font * 0.035}
                  strokeOpacity={0.55}
                  strokeDasharray={`${font * 0.12} ${font * 0.1}`}
                  data-testid="flat-label-leader"
                />
              ) : null;
            })}
          </g>

          {props.showLengths ? (
            <g>
              {lines.map((line) => {
                const text = props.lengthOf(line.ids[0], line.ids[1]);
                if (!text) return null;
                const middle = toSvg([(line.a[0] + line.b[0]) / 2, (line.a[1] + line.b[1]) / 2]);
                return (
                  <text
                    key={`len-${key(middle)}`}
                    className="net-length"
                    data-testid="net-length"
                    data-flat-label={`len-${key(middle)}`}
                    x={wordAt(`len-${key(middle)}`, middle)[0]}
                    y={wordAt(`len-${key(middle)}`, middle)[1]}
                    fontSize={font * 0.72}
                    strokeWidth={halo}
                    textAnchor="middle"
                    dominantBaseline="middle"
                  >
                    {text}
                  </text>
                );
              })}
              {drawnLengths.map((segment) => {
                const middle = toSvg([(segment.a[0] + segment.b[0]) / 2, (segment.a[1] + segment.b[1]) / 2]);
                return (
                  <text
                    key={`drawn-len-${segment.sourceId}`}
                    className="net-length"
                    data-testid="net-drawn-length"
                    data-flat-label={`drawn-${segment.sourceId}`}
                    data-segment-id={segment.sourceId}
                    x={wordAt(`drawn-${segment.sourceId}`, middle)[0]}
                    y={wordAt(`drawn-${segment.sourceId}`, middle)[1]}
                    fontSize={font * 0.72}
                    strokeWidth={halo}
                    textAnchor="middle"
                    dominantBaseline="middle"
                  >
                    {segment.text}
                  </text>
                );
              })}
            </g>
          ) : null}

          <g>
            {allMarks.map((mark, index) => {
              const spot = toSvg(mark.at);
              return (
                <g
                  key={`${mark.id}-${index}`}
                  data-selected={selectedObjects.some((selection) => selection.kind === 'point' && selection.id === mark.id)}
                  data-hovered={props.hoveredObject?.kind === 'point' && props.hoveredObject.id === mark.id}
                  data-focused={Boolean(props.focusFigure || props.focusedPointIds?.includes(mark.id))}
                >
                  <circle
                    data-testid="net-point"
                    data-point-id={mark.id}
                    cx={spot[0]}
                    cy={spot[1]}
                    r={font * (mark.role === 'vertex' ? 0.22 : 0.26)}
                    fill={cssColor(mark.role === 'vertex' ? PALETTE.vertex : PALETTE.aux)}
                  />
                  {props.showLabels ? (
                    <text
                      className="net-name"
                      data-testid="net-name"
                      data-flat-label={`name-${index}`}
                      x={wordAt(`name-${index}`, spot)[0]}
                      y={wordAt(`name-${index}`, spot)[1]}
                      fontSize={font}
                      strokeWidth={halo}
                      fill={cssColor(mark.role === 'vertex' ? PALETTE.vertex : PALETTE.aux)}
                    >
                      {mark.name}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </g>

          {preview ? (
            <g className="net-preview" data-testid="net-preview">
              <circle
                cx={toSvg(preview.at)[0]}
                cy={toSvg(preview.at)[1]}
                r={font * 0.4}
                fill="none"
                stroke={cssColor(PALETTE.hover)}
                vectorEffect="non-scaling-stroke"
              />
              <text
                x={toSvg(preview.at)[0] + font * 0.5}
                y={toSvg(preview.at)[1] + font}
                fontSize={font * 0.8}
                strokeWidth={halo}
                fill={cssColor(PALETTE.hover)}
              >
                {preview.label}
              </text>
            </g>
          ) : null}
        </svg>

        <div className="canvas-overlay canvas-overlay--top">
          <div className="overlay-group overlay-group--plain" />
          <div className="overlay-group net-control-group">
            <Button size="sm" onClick={() => zoom(1 / 1.25)} ariaLabel={tr('Приблизить развёртку')} title={tr('Приблизить')}>
              +
            </Button>
            <Button size="sm" onClick={() => zoom(1.25)} ariaLabel={tr('Отдалить развёртку')} title={tr('Отдалить')}>
              −
            </Button>
            <Button size="sm" onClick={fit} title={tr('Показать развёртку целиком')}>
              {tr('вписать')}
            </Button>
            <Switch
              checked={props.showLengths}
              onChange={props.onLengthsChange}
              label={tr('длины')}
              title={tr('Подписывать длины рёбер и проведённых по поверхности отрезков')}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
