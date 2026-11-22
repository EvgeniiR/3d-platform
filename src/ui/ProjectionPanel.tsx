import { useFlatLabelMetrics } from './flatLabelMetrics';
import { tr } from '../i18n/messages';
/**
 * The detached drawing — a flat projection of the figure next to the scene.
 *
 * It is drawn in SVG for the same reasons as the net (`NetPanel.tsx`): lines and labels stay
 * crisp at any zoom, a second WebGL context does not eat memory on a school laptop, and such a
 * drawing can be checked element by element.
 *
 * The panel introduces no mathematics of its own. The layout is computed by `geometry/project.ts`,
 * what can be labelled by `model/projection.ts`, and a click goes to the same `pick-face` action
 * as a click on the scene and on the net: the drawing's point is carried into space by a ray
 * along the viewing direction, and the shared code takes it from there.
 */

import { type CSSProperties, type ReactNode, useLayoutEffect, useMemo, useRef } from 'react';
import { axesBox, drawnAxes, type AxisOfSpace } from '../geometry/drawnAxes';
import { isFigureless } from '../geometry/extent';
import {
  bodyHitAt,
  drawsSpaceObjects,
  hitAt,
  polyhedronFaceHitAt,
  spaceToFlat,
  type Projection,
  type ProjectedPoint,
} from '../geometry/project';
import type { Pt2, Vec } from '../geometry/vec';
import type { ProjectionLabels } from '../model/projection';
import { cssColor, PALETTE } from '../scene/palette';
import { labelScaleFactor } from '../scene/view';
import { Button, Segmented, Select, Switch } from './atoms';
import { FlatSegment, dashedOverHidden, flatBoldClass, type FlatStyle } from './flat';
import { useFlatView, useReadableFont, type ViewBox } from './flatFrame';
import { canonicalEdgeKey } from '../model/sceneObjects';
import { polyhedronOfEdgeId } from '../model/polyhedra';
import { findSegmentBetween, lineSelectionOf, toSvg } from './flatHitTest';
import { useFlatDrawingInteraction, type FlatDrawingProps } from './useFlatDrawingInteraction';

import { CUE_LABEL_SHARE, cueLabelCentre, type ProjectionOverlay } from './projectionCues';
import {
  ARROW_LENGTH,
  ARROW_WING,
  axisLineBoxes,
  axisNumbers,
  axisNumberBand,
  placeAxisNumbers,
  placeImportantNumbers,
  TICK_LENGTH,
} from './axisLabels';
import { boxAround, labelBox, labelLeader, layoutProjectionLabels, outlineObstacles, type ProjectionLabel } from './projectionLabels';

export type { ProjectionOverlay };

export interface ProjectionPanelProps extends FlatDrawingProps {
  projection: Projection;
  trueShape?: boolean;
  trueShapeNotice?: string | null;
  /** Exact dimensions of the focused cue strokes, replacing ordinary edge dimensions. */
  measurements?: readonly { from: Vec; to: Vec; text: string }[] | null;
  stepFigureChoice?: {
    value: 'step' | 'whole';
    available: boolean;
    onChange: (value: 'step' | 'whole') => void;
  };
  /** The key of the selected base and all the options — faces and vertices. */
  baseKey: string;
  baseOptions: { value: string; label: string; group?: string }[];
  /**
   * The basis a guided lesson teaches, while that step lasts: the list has to show the
   * mark itself where the system draws the list and carries no mark of ours.
   */
  taughtBase?: string;
  onBaseChange: (value: string) => void;
  labels: ProjectionLabels | null;
  /** The styling of segments — the same as in the scene and on the net. */
  styles: ReadonlyMap<string, FlatStyle>;
  bodyLabels: ReadonlyMap<string, { radius: string; topRadius?: string; height?: string }>;
  overlay: readonly ProjectionOverlay[];
  showLengths: boolean;
  showHeights: boolean;
  /** The axes of the coordinate plane the drawing stands on; null for any other base, which has no axes. */
  axes: readonly AxisOfSpace[] | null;
  showAxes: boolean;
  /** Show the lines hidden by the body dashed. */
  dashed: boolean;
  /**
   * Fill the surfaces. The same switch as in the scene: the fill asserts opacity, and without it
   * a face and a body's surface stop being a click area (D-005, D-073). The outline stays on the
   * drawing too, and the body can still be selected through it.
   */
  filled: boolean;
  onLengthsChange: (value: boolean) => void;
  onHeightsChange: (value: boolean) => void;
  onAxesChange: (value: boolean) => void;
  onPickBody: (id: string, at: Vec) => void;
}

function key(at: Pt2): string {
  return `${Math.round(at[0] * 1e6)}|${Math.round(at[1] * 1e6)}`;
}

function norm2(at: Pt2): Pt2 {
  const size = Math.hypot(at[0], at[1]);
  return size < 1e-12 ? [0, 0] : [at[0] / size, at[1] / size];
}

/** The right-angle corner and the caption of a tabular angle — only where the drawing has not lied about them. */
interface Corner {
  id: string;
  at: Pt2;
  /** Unit directions to the neighbours along the face. */
  arms: [Pt2, Pt2];
  right: boolean;
  text: string | null;
}

/** The three points of a right-angle mark, in SVG coordinates: one step along each arm and the corner between them. */
function rightAnglePoints(corner: Corner, mark: number): [Pt2, Pt2, Pt2] {
  const [u, v] = corner.arms;
  const at = corner.at;
  return [
    toSvg([at[0] + u[0] * mark, at[1] + u[1] * mark]),
    toSvg([at[0] + (u[0] + v[0]) * mark, at[1] + (u[1] + v[1]) * mark]),
    toSvg([at[0] + v[0] * mark, at[1] + v[1] * mark]),
  ];
}

/**
 * The lengths the drawing writes: only the edges it has not shortened (for an inclined line the
 * real length here would be a lie), at the middle of the edge, with the edge's ends for the layout.
 */
function shownLengths(
  edges: Projection['edges'],
  labels: ProjectionLabels,
  lengthOf: (a: string, b: string) => string | null,
): { key: string; text: string; middle: Pt2; a: Pt2; b: Pt2 }[] {
  return edges.flatMap((edge) => {
    if (edge.routePoint !== undefined || !labels.undistorted(edge.aId, edge.bId)) return [];
    const text = lengthOf(edge.aId, edge.bId);
    if (!text || !edge.labelAt) return [];
    return [{ key: edge.id, text, middle: toSvg(edge.labelAt), a: toSvg(edge.a), b: toSvg(edge.b) }];
  });
}

export function ProjectionPanel(props: ProjectionPanelProps): ReactNode {
  const selectedObjects = props.selectedObjects ?? [];
  const { projection, labels } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  // A scene with no figure is drawn from what it holds: points, lines and planes.
  const figureless = isFigureless(projection.points, projection.bodies.length);
  const hasContent =
    props.trueShape ||
    projection.faces.length > 0 ||
    projection.bodies.length > 0 ||
    drawsSpaceObjects(projection) ||
    (props.stepFigureChoice?.value === 'step' &&
      (projection.points.length > 0 ||
        projection.edges.length > 0 ||
        projection.sections.length > 0 ||
        projection.circles.length > 0 ||
        props.overlay.length > 0));
  /** The axes the drawing writes, reaching past its content; none unless the base is a coordinate plane. */
  const axes = useMemo(
    () => (props.axes && props.showAxes && hasContent ? drawnAxes(projection, props.axes) : []),
    [projection, props.axes, props.showAxes, hasContent],
  );
  /** What the frame holds: the drawing, and the axes that run past it. */
  const extent = useMemo(() => {
    const reach = axesBox(axes);
    const { min, max } = projection.bounds;
    return reach
      ? {
          min: [Math.min(min[0], reach.min[0]), Math.min(min[1], reach.min[1])] as Pt2,
          max: [Math.max(max[0], reach.max[0]), Math.max(max[1], reach.max[1])] as Pt2,
        }
      : projection.bounds;
  }, [axes, projection.bounds]);
  const focusedBodies = useMemo(
    () => new Set(props.overlay.flatMap((shape) => (shape.kind === 'body' ? [shape.bodyId] : []))),
    [props.overlay],
  );

  /**
   * The drawing in its own coordinates — a fallback frame for when there is no canvas yet and
   * nothing to measure. The fit to the canvas is computed by `useFlatView`: it leaves room for
   * the floating buttons, while a share of the drawing's size knows nothing about them.
   */
  const content = useMemo<ViewBox | null>(() => {
    if (!hasContent) return null;
    const { min, max } = extent;
    const w = Math.max(max[0] - min[0], 1e-6);
    const h = Math.max(max[1] - min[1], 1e-6);
    const pad = Math.max(w, h) * 0.14;
    // The top of the frame is the drawing's maximal y, because the axis is flipped.
    return { x: min[0] - pad, y: -max[1] - pad, w: w + pad * 2, h: h + pad * 2 };
  }, [extent, hasContent]);

  // The base or the figure changed — show the whole drawing: the frame of the previous one does
  // not apply to it.
  const view = useFlatView(svgRef, content);
  const { box, fit, remeasureInk } = view;

  /**
   * The unit of styling is the size of the whole drawing. On the net the labels are measured by
   * a face, because there are many faces and they lie all over the sheet; here the drawing is
   * one, and labels tied to an edge would grow to fill the screen on a small figure.
   */
  const unit = useMemo(() => {
    const { min, max } = extent;
    return Math.max(max[0] - min[0], max[1] - min[1], 1e-6);
  }, [extent]);

  // The size step goes into the quantities from which everything readable is derived: the label,
  // the halo, the point, the arrow and the mark. The smallest text — at 0.66 of the font — never draws under a
  // readable size on screen, and the fit is redone when that raises the font.
  const step = labelScaleFactor(props.labelScale);
  const font = useReadableFont(svgRef, view, unit * 0.042 * step, 0.66);
  const labelMetrics = useFlatLabelMetrics(svgRef);
  useLayoutEffect(() => remeasureInk(), [labelMetrics, remeasureInk]);

  /**
   * Points that landed in one place on the drawing. The projection merges them inevitably —
   * in a view onto a face of a cube the upper vertex lies exactly on the lower one. A draughtsman
   * in such a case writes «A(A₁)»: first the one nearer the viewer, then in brackets the one it
   * hides.
   */
  const marks = useMemo(() => {
    const groups = new Map<string, ProjectedPoint[]>();
    for (const point of projection.points) {
      const at = key(point.at);
      const known = groups.get(at);
      if (known) known.push(point);
      else groups.set(at, [point]);
    }

    return [...groups.values()].map((group) => {
      const ordered = [...group].sort((a, b) => a.depth - b.depth);
      const behind = ordered.slice(1).map((point) => point.name);
      const heights = [
        ...new Set(ordered.map((point) => labels?.heightOf(point.id) ?? null).filter((height): height is string => height !== null)),
      ];
      return {
        id: ordered.map((point) => point.id).join(),
        pointId: ordered[0].id,
        at: ordered[0].at,
        role: ordered[0].role,
        name: behind.length > 0 ? `${ordered[0].name}(${behind.join(', ')})` : ordered[0].name,
        /** The nearer point lies in the plane of the drawing — so the circle is filled. */
        inPlane: (labels?.heightOf(ordered[0].id) ?? null) === null,
        height: heights.length > 0 ? heights.join(' / ') : null,
      };
    });
  }, [labels, projection]);

  /**
   * The angles the drawing shows honestly: on faces that face us and are parallel to the plane
   * of the drawing. A turned-away parallel face would give the same marks as a second layer, so
   * we take only those turned towards the viewer.
   */
  const corners = useMemo<Corner[]>(() => {
    if (!labels) return [];
    const marks: Corner[] = [];
    for (const face of projection.faces) {
      if (!face.front || !face.trueShape) continue;
      for (let i = 0; i < face.ids.length; i += 1) {
        const id = face.ids[i];
        const before = face.ids[(i + face.ids.length - 1) % face.ids.length];
        const after = face.ids[(i + 1) % face.ids.length];
        const right = labels.rightAngle(id, before, after);
        const text = right ? null : labels.angleText(id, before, after);
        if (!right && !text) continue;

        const at = face.at[i];
        const to = (other: Pt2): Pt2 => norm2([other[0] - at[0], other[1] - at[1]]);
        marks.push({
          id: `${face.ids.join()}-${id}`,
          at,
          arms: [to(face.at[(i + face.ids.length - 1) % face.at.length]), to(face.at[(i + 1) % face.at.length])],
          right,
          text,
        });
      }
    }
    return marks;
  }, [labels, projection]);

  const lineTargets = useMemo(
    () => [
      ...projection.edges.map((edge) => ({ a: edge.aId, b: edge.bId, from: edge.a, to: edge.b, routePoint: edge.routePoint })),
      // A continuation's dashes are as much a target as the line itself: they are drawn, so
      // they are aimed at. Otherwise a visible dash would be a dead zone — and it carries the
      // very point the line was continued for.
      ...projection.continuations.flatMap((line) => [
        { a: line.aId, b: line.bId, from: line.before[0], to: line.before[1] },
        { a: line.aId, b: line.bId, from: line.after[0], to: line.after[1] },
      ]),
    ],
    [projection],
  );

  // The sides of the polygon and the pieces of the circle are the same for hitting: a polyline
  // of two points. A round section must be pickable by a click like any other (D-073).
  const sectionStrokes = useMemo(
    () =>
      projection.sections.flatMap((section) => [
        ...section.sides.map((side) => ({ id: section.id, kind: section.kind, a: side.a, b: side.b })),
        ...section.arcs.flatMap((arc) => arc.at.slice(1).map((at, index) => ({ id: section.id, a: arc.at[index], b: at }))),
      ]),
    [projection],
  );

  // The pieces of a mark are thin targets like the sides of a section: only what is drawn takes a press (D-073).
  const markStrokes = useMemo(
    () => projection.marks.flatMap((mark) => mark.pieces.map((piece) => ({ id: mark.id, a: piece.a, b: piece.b }))),
    [projection],
  );

  const sectionAreas = useMemo(
    () => projection.sections.map((section) => ({ id: section.id, kind: section.kind, corners: section.at })),
    [projection],
  );
  const interaction = useFlatDrawingInteraction(svgRef, view, props, {
    kind: 'projection',
    active: hasContent,
    marks: marks.map((mark) => ({ pointId: mark.pointId, at: mark.at })),
    lineTargets,
    circleToFlat: (point) => spaceToFlat(projection, point),
    circleSpaceToFlat: (_id, space) => spaceToFlat(projection, space),
    sectionStrokes,
    sectionAreas,
    markStrokes,
    polyhedronTargetAt: (spot) => (props.filled ? polyhedronFaceHitAt(projection, spot) : null),
    segmentCandidates: (source) => {
      // A continued line's ends are the ends of its dashes: a point is placed along the whole
      // of what is drawn, and a share past the end reaches the model exactly as it does from
      // the spatial scene.
      const continuation = projection.continuations.find((line) => line.sourceId === source.id);
      return continuation
        ? [{ a: continuation.before[0], b: continuation.after[1], spaceA: continuation.spaceA, spaceB: continuation.spaceB }]
        : [{ a: spaceToFlat(projection, source.a), b: spaceToFlat(projection, source.b), spaceA: source.a, spaceB: source.b }];
    },
    lineSelection: (a, b) => {
      const segment = findSegmentBetween(projection.edges, a, b);
      if (!segment) return null;
      // A side of a polyhedron on points is drawn from that object, not from a segment.
      const owner = polyhedronOfEdgeId(segment.sourceId);
      return owner !== null ? { kind: 'polyhedron', id: owner } : lineSelectionOf(segment, segment.sourceId);
    },
    lineSpaceToFlat: (_face, space) => spaceToFlat(projection, space),
    areaReference: (spot, allowBodies) => {
      if (!props.filled) return null;
      const body = allowBodies && spot ? bodyHitAt(projection, spot) : null;
      if (body) return { kind: 'body', bodyId: body.id };
      const target = spot ? hitAt(projection, spot) : null;
      return target ? { kind: 'face', refs: [...target.ids] } : null;
    },
    faceTargetAt: (spot) => {
      const target = hitAt(projection, spot);
      return target ? { ids: [...target.ids], space: target.at } : null;
    },
    areaPreview: (pointer) => {
      // No fill — no area in which a point is placed: the ghost has nowhere to come from.
      const spot = props.filled ? pointer : null;
      const target = spot ? hitAt(projection, spot) : null;
      if (!target) {
        const body = spot ? bodyHitAt(projection, spot) : null;
        return body ? { at: spaceToFlat(projection, body.at), label: tr('точка на поверхности тела') } : null;
      }
      const shown = props.onPreviewFace(target.ids, target.at);
      // The highlight is returned by the same function as the click, but in the coordinates of
      // space. We translate it back onto the drawing, otherwise the circle would drift off the cursor.
      return shown ? { at: spaceToFlat(projection, shown.at), label: shown.label } : null;
    },
    tapArea: (pointer, placing) => {
      const spot = props.filled ? pointer : null;
      const target = spot ? hitAt(projection, spot) : null;
      if (target) {
        props.onPickFace(target.ids, target.at);
        return;
      }
      const body = spot ? bodyHitAt(projection, spot) : null;
      if (body && placing) props.onPickBody(body.id, body.at);
    },
  });
  const { preview, placing, zoom } = interaction;

  /*
   * All the controls of the drawing stand over the canvas in the same groups as in the scene:
   * the base and the scale at the top, the labels at the bottom. We do not repeat the drawing's
   * name; the tab above the column names it.
   */
  const overlays = (
    <>
      <div className="canvas-overlay canvas-overlay--top">
        <div className="overlay-group">
          <span className="overlay-label">{tr('относительно')}</span>
          <Select
            value={props.baseKey}
            onChange={props.onBaseChange}
            options={props.baseOptions}
            ariaLabel={tr('Относительно чего строить чертёж')}
            taught={props.taughtBase}
          />
        </div>
        <div className="overlay-group">
          <Button size="sm" onClick={() => zoom(1 / 1.25)} ariaLabel={tr('Приблизить чертёж')} title={tr('Приблизить')}>
            +
          </Button>
          <Button size="sm" onClick={() => zoom(1.25)} ariaLabel={tr('Отдалить чертёж')} title={tr('Отдалить')}>
            −
          </Button>
          <Button size="sm" onClick={fit} title={tr('Показать чертёж целиком')}>
            {tr('вписать')}
          </Button>
        </div>
      </div>

      <div className="canvas-overlay canvas-overlay--bottom">
        <div className="overlay-group overlay-group--plain" />
        <div className="overlay-group overlay-group--flags">
          <Switch
            checked={props.showLengths}
            onChange={props.onLengthsChange}
            label={tr('длины')}
            title={tr('Подписывать длины тех линий, которые чертёж не сократил')}
          />
          <Switch
            checked={props.showHeights}
            onChange={props.onHeightsChange}
            label={tr('высоты')}
            title={tr('Подписывать расстояния от точек до плоскости чертежа')}
          />
          {props.axes ? (
            <Switch
              checked={props.showAxes}
              onChange={props.onAxesChange}
              label={tr('оси')}
              title={tr('Проводить оси координат плоскости чертежа с числами на них')}
            />
          ) : null}
        </div>
      </div>
    </>
  );

  // Empty when there is nothing to draw at all. A scene with a single round body has no faces,
  // but the drawing exists — its outline — and hiding it behind a message would be untrue.
  if (!hasContent) {
    return (
      <div className="proj-panel">
        <p className="proj-empty">
          {projection.warning ??
            (figureless
              ? tr('Чертёж появится, когда в сцене будут точки или плоскости')
              : tr('Чертёж появится, когда у фигуры будут грани'))}
        </p>
        {/* The base stays available on an empty drawing too: after changing it, one leaves this
            state. */}
        <div className="flat-stage">{overlays}</div>
      </div>
    );
  }

  // The size step goes into two quantities from which everything readable is derived: the label
  // with its halo and the size of the angle mark.
  /** The label halo: in drawing units, otherwise it would overlap the drawing itself. */
  const halo = font * 0.22;
  const mark = unit * 0.03 * step;
  /** The line thickness is set in the styles, in screen pixels: the size step enters there as a multiplier. */
  const lineStyle = { '--flat-line': String(step) } as CSSProperties;

  // The drawing's words are placed together, so that none lies on another or on a mark.
  const lengthTexts = !props.showLengths
    ? []
    : props.measurements
      ? props.measurements.map((measure, index) => {
          const a = toSvg(spaceToFlat(projection, measure.from));
          const b = toSvg(spaceToFlat(projection, measure.to));
          return { key: `step-${index}`, text: measure.text, a, b, middle: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Pt2 };
        })
      : labels
        ? shownLengths(projection.edges, labels, props.lengthOf)
        : [];
  const bodyMeasures = props.showLengths
    ? projection.bodies.flatMap((body) =>
        body.measures.flatMap((measure, index) => {
          const text = props.bodyLabels.get(body.id)?.[measure.kind];
          return text ? [{ key: `${body.id}-${measure.kind}-${index}`, text, a: toSvg(measure.a), b: toSvg(measure.b) }] : [];
        }),
      )
    : [];
  // The axes' own words: the letter beyond each arrow, and the origin's O unless the scene has a point there
  // or a point named O (that point keeps its name; a second O would name another place).
  const originFree =
    axes.length > 0 &&
    !projection.points.some(
      (point) => point.name === 'O' || Math.hypot(point.at[0] - axes[0].origin[0], point.at[1] - axes[0].origin[1]) < unit * 1e-6,
    );
  const axisWords: ProjectionLabel[] = [
    ...axes.map((axis): ProjectionLabel => {
      const tip = toSvg(axis.tip);
      return {
        id: `axis-letter-${axis.name}`,
        text: axis.name,
        at: [tip[0] + axis.direction[0] * font * 0.8, tip[1] - axis.direction[1] * font * 0.8],
        size: font * 0.95,
        anchor: 'middle',
        target: tip,
      };
    }),
    ...(originFree
      ? [
          {
            id: 'axis-origin',
            text: 'O',
            at: [axes[0].origin[0] - font * 0.55, -axes[0].origin[1] + font * 0.8] as Pt2,
            size: font * 0.95,
            anchor: 'middle' as const,
            target: toSvg(axes[0].origin),
          },
        ]
      : []),
  ];
  // The axes' lines and arrowheads: a plane's letter and a length are written beside them, not across them. The numbers
  // at the coordinates of the drawing's points are written first (the axes exist to read them off), and every other word
  // yields to them.
  const lineBoxes = axes.map((axis) => axisLineBoxes(axis, font));
  const ticked = axisNumbers(
    axes,
    font,
    lineBoxes,
    marks.map((mark) => mark.at),
  );
  const importantNumbers = placeImportantNumbers(ticked, font, labelMetrics);
  // Where a plane's letter and a length keep off: the lines, and the row of numbers along them, which a length would join.
  const axisBoxes = [...lineBoxes.flat(), ...axes.flatMap((axis) => axisNumberBand(axis, font))];
  const words: ProjectionLabel[] = [
    ...(props.showLabels
      ? marks.map((mark): ProjectionLabel => {
          const spot = toSvg(mark.at);
          return {
            id: `name-${mark.id}`,
            text: mark.name,
            at: [spot[0] + font * 0.34, spot[1] - font * 0.34],
            size: font,
            anchor: 'start',
            target: spot,
          };
        })
      : []),
    ...corners.flatMap((corner): ProjectionLabel[] => {
      if (corner.right || !corner.text) return [];
      const spot = toSvg(corner.at);
      const away = norm2([corner.arms[0][0] + corner.arms[1][0], corner.arms[0][1] + corner.arms[1][1]]);
      const at: Pt2 = [spot[0] + away[0] * mark * 2.2, spot[1] - away[1] * mark * 2.2];
      return [{ id: `angle-${corner.id}`, text: corner.text, at, size: font * 0.66, anchor: 'middle' }];
    }),
    ...lengthTexts.map((length): ProjectionLabel => ({
      id: `len-${length.key}`,
      text: length.text,
      at: length.middle,
      size: font * 0.72,
      anchor: 'middle',
      along: [length.a, length.b],
      avoid: axisBoxes,
    })),
    // The letter of a plane of space stands at its first corner, placed with the other names.
    ...projection.sections.flatMap((section): ProjectionLabel[] => {
      if (section.label === undefined || section.at.length === 0) return [];
      const spot = toSvg(section.at[0]);
      return [
        {
          id: `plane-${section.id}`,
          text: section.label,
          at: [spot[0] + font * 0.4, spot[1] - font * 0.4],
          size: font * 0.9,
          anchor: 'start',
          target: spot,
          avoid: axisBoxes,
        },
      ];
    }),
    ...bodyMeasures.map((measure): ProjectionLabel => ({
      id: `measure-${measure.key}`,
      text: measure.text,
      at: [(measure.a[0] + measure.b[0]) / 2, (measure.a[1] + measure.b[1]) / 2],
      size: font * 0.72,
      anchor: 'middle',
      along: [measure.a, measure.b],
      avoid: axisBoxes,
    })),
    ...(props.showHeights
      ? marks.flatMap((mark): ProjectionLabel[] => {
          if (mark.height === null) return [];
          const spot = toSvg(mark.at);
          return [
            {
              id: `height-${mark.id}`,
              text: mark.height,
              at: [spot[0] + font * 0.34, spot[1] + font * 0.95],
              size: font * 0.66,
              anchor: 'start',
              // A height stands under its own point; where it cannot, a line says whose it is.
              target: spot,
              tether: 0.5,
            },
          ];
        })
      : []),
    ...axisWords,
  ];
  const marking = [
    ...marks.map((point) => boxAround([toSvg(point.at)], font * (point.role === 'vertex' ? 0.26 : 0.3))),
    ...corners.filter((corner) => corner.right).map((corner) => boxAround(rightAnglePoints(corner, mark), font * 0.25)),
    ...(props.trueShape
      ? projection.marks.flatMap((mark) =>
          mark.pieces.filter((piece) => !piece.hidden).map((piece) => boxAround([toSvg(piece.a), toSvg(piece.b)], font * 0.12)),
        )
      : []),
  ];
  const obstacles = [
    ...marking,
    // The border of a plane's window: a label across it would read as part of it. The numbers of the axes do not
    // mind it: a trace is a line like any other, and a tick's number stands beside its tick.
    ...projection.sections.flatMap((section) =>
      section.at.length >= 3 ? outlineObstacles(section.at.map(toSvg), font * 0.5, font * 0.12) : [],
    ),
    ...[...importantNumbers.values()].map((number) => number.box),
  ];
  const cueWords: ProjectionLabel[] = props.overlay.flatMap((shape) =>
    shape.kind === 'label'
      ? [
          {
            id: `cue-${shape.id}`,
            text: shape.text,
            at: toSvg(cueLabelCentre(shape, font * CUE_LABEL_SHARE)),
            size: font * CUE_LABEL_SHARE,
            anchor: 'middle' as const,
            target: toSvg(shape.at),
          },
        ]
      : [],
  );
  const placed = layoutProjectionLabels([...words, ...cueWords], obstacles, font, labelMetrics);
  const wordAt = (id: string, fallback: Pt2): Pt2 => placed.get(id) ?? fallback;
  // The numbers on the axes yield to everything else: they take the room that is left, beside their ticks.
  const numberAt = placeAxisNumbers(
    ticked,
    [...marking, ...[...words, ...cueWords].map((word) => labelBox({ ...word, at: wordAt(word.id, word.at) }, labelMetrics))],
    font,
    labelMetrics,
    importantNumbers,
  );

  return (
    <div className="proj-panel">
      {props.stepFigureChoice ? (
        <div className="projection-subject">
          <Segmented
            value={props.stepFigureChoice.value}
            onChange={props.stepFigureChoice.onChange}
            ariaLabel={tr('Содержание плоского чертежа')}
            options={[
              { value: 'step', label: tr('Фигура шага'), disabled: !props.stepFigureChoice.available },
              { value: 'whole', label: tr('Вся проекция') },
            ]}
          />
          {!props.stepFigureChoice.available ? <p>{tr('Для этого шага нет отдельной плоской фигуры. Показана вся проекция.')}</p> : null}
        </div>
      ) : null}
      {props.trueShapeNotice ? (
        <p className="proj-warning" role="status">
          {props.trueShapeNotice}
        </p>
      ) : null}
      {projection.warning ? <p className="proj-warning">{projection.warning}</p> : null}

      <div className="flat-stage">
        <svg
          ref={svgRef}
          className={`proj-svg${placing || props.referencePickActive ? ' proj-svg--placing' : ''}`}
          style={lineStyle}
          viewBox={box ? `${box.x} ${box.y} ${box.w} ${box.h}` : undefined}
          preserveAspectRatio="xMidYMid meet"
          role="graphics-document"
          aria-roledescription={tr('интерактивный чертёж')}
          aria-label={tr(
            'Проекция фигуры. Управляется мышью или пальцем; точки и построения доступны также через разделы «Дополнительные точки» и «Линии» справа.',
          )}
          data-testid="projection"
          data-true-shape={props.trueShape || undefined}
          onWheel={interaction.onWheel}
          onContextMenu={interaction.onContextMenu}
        >
          {/* The axes of the coordinate plane, under everything else: the figure's lines are drawn over them. */}
          {axes.length > 0 ? (
            <g className="proj-axes" data-testid="projection-axes" pointerEvents="none">
              {axes.map((axis) => {
                const tail = toSvg(axis.tail);
                const tip = toSvg(axis.tip);
                const along: Pt2 = [axis.direction[0], -axis.direction[1]];
                const across: Pt2 = [-along[1], along[0]];
                const head = font * ARROW_LENGTH;
                const back: Pt2 = [tip[0] - along[0] * head, tip[1] - along[1] * head];
                const wing = font * ARROW_WING;
                return (
                  <g key={axis.name} data-axis={axis.name}>
                    <line className="proj-axis" x1={tail[0]} y1={tail[1]} x2={back[0]} y2={back[1]} vectorEffect="non-scaling-stroke" />
                    <polygon
                      className="proj-axis-head"
                      points={`${tip[0]},${tip[1]} ${back[0] + across[0] * wing},${back[1] + across[1] * wing} ${back[0] - across[0] * wing},${back[1] - across[1] * wing}`}
                    />
                    {ticked
                      .filter((number) => number.id.startsWith(`axis-${axis.name}-`))
                      .map((number) => {
                        const half = font * TICK_LENGTH * 0.5;
                        return (
                          <line
                            key={number.id}
                            className="proj-axis"
                            data-testid="projection-axis-tick"
                            x1={number.tick[0] - number.normal[0] * half}
                            y1={number.tick[1] - number.normal[1] * half}
                            x2={number.tick[0] + number.normal[0] * half}
                            y2={number.tick[1] + number.normal[1] * half}
                            vectorEffect="non-scaling-stroke"
                          />
                        );
                      })}
                  </g>
                );
              })}
              {axisWords.map((word) => {
                const at = wordAt(word.id, word.at);
                return (
                  <text
                    key={word.id}
                    className="proj-axis-letter"
                    data-testid="projection-axis-letter"
                    data-flat-label={word.id}
                    x={at[0]}
                    y={at[1]}
                    fontSize={word.size}
                    strokeWidth={halo}
                    textAnchor="middle"
                    dominantBaseline="central"
                  >
                    {word.text}
                  </text>
                );
              })}
            </g>
          ) : null}

          {/* The faces turned towards us give the body: without the fill the drawing reads as a
            wireframe, and this is the same switch that removes the fill in the scene. */}
          <g>
            {(props.filled ? projection.faces : []).map((face, index) =>
              face.front ? (
                <polygon
                  key={face.ids.join()}
                  className={`${index === projection.baseFace ? 'proj-face proj-face--base' : 'proj-face'}${face.color === undefined ? '' : ' proj-face--painted'}`}
                  data-selected={selectedObjects.some(
                    (selection) => selection.kind === 'face' && [...selection.ids].sort().join('|') === [...face.ids].sort().join('|'),
                  )}
                  data-testid="projection-face"
                  data-painted={face.color === undefined ? undefined : 'true'}
                  points={face.at.map((p) => toSvg(p).join(',')).join(' ')}
                  fill={cssColor(face.color ?? PALETTE.face)}
                />
              ) : null,
            )}
          </g>

          {/* A polyhedron on points is a body: its faces are translucent, and the sides drawn over them are its edges. */}
          <g data-testid="projection-polyhedra">
            {(props.filled ? projection.polyhedra : []).flatMap((polyhedron) =>
              polyhedron.faces.map((face, index) => (
                <polygon
                  key={`${polyhedron.id}:${index}`}
                  className="proj-polyhedron-fill"
                  data-polyhedron-face={polyhedron.id}
                  data-front={face.front}
                  data-face-ids={face.ids.join('|')}
                  data-selected={selectedObjects.some(
                    (selection) =>
                      selection.kind === 'polyhedron-face' &&
                      selection.polyhedronId === polyhedron.id &&
                      [...selection.ids].sort().join('|') === [...face.ids].sort().join('|'),
                  )}
                  points={face.at.map((p) => toSvg(p).join(',')).join(' ')}
                  fill={cssColor(polyhedron.fill ?? PALETTE.face)}
                />
              )),
            )}
          </g>

          {/* A round body: the silhouette generators and the pieces of the base circles. */}
          <g>
            {projection.bodies.map((body) => {
              const style = props.styles.get(body.id);
              return (
                <g
                  key={body.id}
                  data-testid="projection-body"
                  data-body-id={body.id}
                  data-selected={selectedObjects.some((selection) => selection.kind === 'body' && selection.id === body.id)}
                  data-focused={focusedBodies.has(body.id)}
                >
                  {body.segments.map((segment, index) => (
                    <line
                      key={`${body.id}-hit-segment-${index}`}
                      x1={toSvg(segment.a)[0]}
                      y1={toSvg(segment.a)[1]}
                      x2={toSvg(segment.b)[0]}
                      y2={toSvg(segment.b)[1]}
                      stroke="transparent"
                      strokeWidth={20}
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                  {body.arcs.map((arc, index) => (
                    <polyline
                      key={`${body.id}-hit-arc-${index}`}
                      points={arc.at.map((at) => toSvg(at).join(',')).join(' ')}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={20}
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                  {body.segments.map((segment, index) => (
                    <line
                      key={`${body.id}-${index}`}
                      className={`${segment.hidden && props.dashed ? 'proj-hidden' : 'proj-drawn'}${flatBoldClass(style?.bold)}`}
                      x1={toSvg(segment.a)[0]}
                      y1={toSvg(segment.a)[1]}
                      x2={toSvg(segment.b)[0]}
                      y2={toSvg(segment.b)[1]}
                      stroke={style?.color}
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                  {body.arcs.map((arc, index) => {
                    const hidden = arc.hidden && props.dashed;
                    return (
                      <polyline
                        key={`${body.id}-arc-${index}`}
                        className={`${hidden ? 'proj-hidden' : 'proj-drawn'}${flatBoldClass(style?.bold)}`}
                        data-testid={hidden ? 'projection-body-hidden' : 'projection-body-arc'}
                        points={arc.at.map((at) => toSvg(at).join(',')).join(' ')}
                        fill="none"
                        stroke={style?.color}
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  })}
                </g>
              );
            })}
          </g>

          {/* The section: a semi-transparent fill and a contour cut by the common visibility rule.
            The «Заливка поверхностей» (Fill surfaces) switch does not remove it — it is about the
            body's opacity, and the section is the teacher's mark (D-092). */}
          <g>
            {projection.sections.map((section) => {
              const style = props.styles.get(section.id);
              const corner = section.at.length > 0 ? toSvg(section.at[0]) : null;
              const letterAt = corner ? wordAt(`plane-${section.id}`, [corner[0] + font * 0.4, corner[1] - font * 0.4]) : null;
              return (
                <g
                  key={section.id}
                  data-testid={section.kind === 'polygon' ? 'projection-polygon' : 'projection-section'}
                  data-section-id={section.kind === undefined ? section.id : undefined}
                  data-polygon-id={section.kind === 'polygon' ? section.id : undefined}
                  data-selected={selectedObjects.some(
                    (selection) => selection.kind === (section.kind ?? 'section') && selection.id === section.id,
                  )}
                >
                  {section.at.length >= 3 ? (
                    <polygon
                      className={section.label === undefined ? 'proj-section-fill' : 'proj-section-fill proj-section-fill--plane'}
                      points={section.at.map((p) => toSvg(p).join(',')).join(' ')}
                      fill={style?.color ?? cssColor(PALETTE.drawn)}
                      pointerEvents="none"
                    />
                  ) : null}
                  {section.sides.map((side, index) => (
                    <line
                      key={`${section.id}-hit-${index}`}
                      x1={toSvg(side.a)[0]}
                      y1={toSvg(side.a)[1]}
                      x2={toSvg(side.b)[0]}
                      y2={toSvg(side.b)[1]}
                      stroke="transparent"
                      strokeWidth={20}
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                  {section.sides.map((side, index) => {
                    const hidden = side.hidden && props.dashed;
                    return (
                      <line
                        key={`${section.id}-${index}`}
                        className={`${hidden ? 'proj-hidden' : 'proj-drawn'}${flatBoldClass(style?.bold)}`}
                        data-testid={hidden ? 'projection-section-hidden' : 'projection-section-side'}
                        x1={toSvg(side.a)[0]}
                        y1={toSvg(side.a)[1]}
                        x2={toSvg(side.b)[0]}
                        y2={toSvg(side.b)[1]}
                        stroke={style?.color}
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  })}
                  {section.label !== undefined && letterAt ? (
                    <text
                      className="proj-plane-letter"
                      data-testid="projection-plane-letter"
                      data-flat-label={`plane-${section.id}`}
                      x={letterAt[0]}
                      y={letterAt[1]}
                      fontSize={font * 0.9}
                      strokeWidth={halo}
                      fill={style?.color ?? cssColor(PALETTE.drawn)}
                      pointerEvents="none"
                    >
                      {section.label}
                    </text>
                  ) : null}
                  {/* A round section: its far half is hidden by the body, hence in pieces,
                    exactly like the base circle of the body's outline. */}
                  {section.arcs.map((arc, index) => {
                    const hidden = arc.hidden && props.dashed;
                    return (
                      <polyline
                        key={`${section.id}-arc-${index}`}
                        className={`${hidden ? 'proj-hidden' : 'proj-drawn'}${flatBoldClass(style?.bold)}`}
                        data-testid={hidden ? 'projection-section-hidden' : 'projection-section-side'}
                        points={arc.at.map((at) => toSvg(at).join(',')).join(' ')}
                        fill="none"
                        stroke={style?.color}
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  })}
                </g>
              );
            })}
          </g>

          {/* The teacher's marks: strokes beside the lines they speak of, cut by the same visibility rule (D-005). */}
          <g>
            {projection.marks.map((mark) => (
              <g
                key={mark.id}
                data-testid="projection-mark"
                data-mark-id={mark.id}
                data-selected={selectedObjects.some((selection) => selection.kind === 'mark' && selection.id === mark.id)}
              >
                {/* Solid even where it stands on a hidden line: a tick between dashes cannot be read. */}
                {mark.pieces.map((piece, index) => (
                  <line
                    key={index}
                    className="proj-drawn proj-mark"
                    data-testid="projection-mark-stroke"
                    x1={toSvg(piece.a)[0]}
                    y1={toSvg(piece.a)[1]}
                    x2={toSvg(piece.b)[0]}
                    y2={toSvg(piece.b)[1]}
                    stroke={mark.color === undefined ? undefined : cssColor(mark.color)}
                    vectorEffect="non-scaling-stroke"
                    pointerEvents="none"
                  />
                ))}
              </g>
            ))}
          </g>

          {/* The projection of a circle is an ellipse; its axes have already been found by the drawing layout. */}
          <g>
            {projection.circles.map((circle) => {
              const style = props.styles.get(circle.id);
              const selected = selectedObjects.some((selection) => selection.kind === 'circle' && selection.id === circle.id);
              // A round solid in front of part of the circle: the covered pieces are dashed.
              if (circle.arcs) {
                return (
                  <g key={circle.id}>
                    {circle.arcs.map((arc, index) => {
                      const hidden = arc.hidden && props.dashed;
                      return (
                        <polyline
                          key={index}
                          className={`${hidden ? 'proj-hidden' : 'proj-drawn'}${flatBoldClass(style?.bold)}`}
                          data-testid={hidden ? 'projection-circle-hidden' : 'projection-circle'}
                          data-circle-id={circle.id}
                          data-selected={selected}
                          points={arc.at.map((at) => toSvg(at).join(',')).join(' ')}
                          fill="none"
                          stroke={style?.color}
                          vectorEffect="non-scaling-stroke"
                        />
                      );
                    })}
                  </g>
                );
              }
              const hidden = circle.hidden && props.dashed;
              const center = toSvg(circle.ellipse.center);
              // The Y axis is flipped, so the tilt is flipped along with it.
              const degrees = (-circle.ellipse.angle * 180) / Math.PI;
              const attributes = {
                className: `${hidden ? 'proj-hidden' : 'proj-drawn'}${flatBoldClass(style?.bold)}`,
                'data-testid': hidden ? 'projection-circle-hidden' : 'projection-circle',
                'data-circle-id': circle.id,
                'data-selected': selected,
                transform: `translate(${center[0]} ${center[1]}) rotate(${degrees})`,
                fill: 'none',
                stroke: style?.color,
                vectorEffect: 'non-scaling-stroke',
              };
              // SVG omits an ellipse whose minor radius is zero. Its exact edge-on
              // projection is a segment, which stays visible but cannot locate one point.
              return circle.ellipse.ry <= circle.ellipse.rx * 1e-7 ? (
                <line key={circle.id} {...attributes} x1={-circle.ellipse.rx} y1={0} x2={circle.ellipse.rx} y2={0} />
              ) : (
                <ellipse key={circle.id} {...attributes} cx={0} cy={0} rx={circle.ellipse.rx} ry={circle.ellipse.ry} />
              );
            })}
          </g>

          {/* The continuation of a line: dashes past both ends, drawn the way a teacher draws
            them at the board and the way the spatial scene already does. It stands before
            the figure's own lines, so that a dash coinciding with an edge goes under the
            solid line rather than over it. */}
          <g>
            {projection.continuations.map((line) => {
              const style = props.styles.get(line.sourceId);
              return (
                <g
                  key={`continuation-${line.sourceId}`}
                  // A continuation runs past the figure on purpose, so «вписать» does not
                  // measure it — the same reason the sketch page's squared paper is not
                  // measured: the drawing would otherwise be fitted into dashes it drew
                  // itself and shrink with every press. A point on the continuation is a
                  // point of the drawing, stays in the measurement, and keeps its frame.
                  data-ink="none"
                  data-testid="projection-continuation"
                  data-line-a={line.aId}
                  data-line-b={line.bId}
                  data-selected={selectedObjects.some((selection) =>
                    line.kind === 'edge'
                      ? selection.kind === 'edge' && selection.key === canonicalEdgeKey(line.aId, line.bId)
                      : selection.kind === 'segment' && selection.id === line.sourceId,
                  )}
                >
                  {[line.before, line.after].map(([from, to], index) => (
                    <line
                      key={index === 0 ? 'before' : 'after'}
                      className={`${line.kind === 'drawn' ? 'proj-drawn' : 'proj-edge'} proj-continuation${flatBoldClass(style?.bold)}`}
                      x1={toSvg(from)[0]}
                      y1={toSvg(from)[1]}
                      x2={toSvg(to)[0]}
                      y2={toSvg(to)[1]}
                      stroke={style?.color}
                      vectorEffect="non-scaling-stroke"
                    />
                  ))}
                </g>
              );
            })}
          </g>

          <g>
            {projection.edges.map((edge) => {
              const sourceStyle = props.styles.get(edge.sourceId);
              const style = sourceStyle?.arrow && !edge.terminal ? { ...sourceStyle, arrow: false } : sourceStyle;
              return (
                <g
                  key={edge.id}
                  data-testid={edge.hidden ? 'projection-hidden' : 'projection-edge'}
                  data-line-a={edge.aId}
                  data-line-b={edge.bId}
                  data-selected={selectedObjects.some((selection) =>
                    edge.routePoint !== undefined
                      ? selection.kind === 'point' && selection.id === edge.routePoint
                      : edge.kind === 'edge'
                        ? selection.kind === 'edge' && selection.key === canonicalEdgeKey(edge.aId, edge.bId)
                        : selection.kind === 'segment' && selection.id === edge.sourceId,
                  )}
                >
                  <FlatSegment
                    className={`${edge.kind === 'drawn' && edge.polyhedron === undefined ? 'proj-drawn' : 'proj-edge'}${dashedOverHidden(style, props.dashed && edge.hidden)}`}
                    a={toSvg(edge.a)}
                    b={toSvg(edge.b)}
                    style={style}
                    head={font * 0.42}
                  />
                </g>
              );
            })}
          </g>

          {/* The cues of the active step, the statement and the hovered row, projected like
            the figure (`projectCues`): the step's own drawing on its own plane. Their lines
            stand under every caption of the drawing — a side's exact length, a corner's
            angle — as the figure's own lines do, so a vector along a diagonal passes under
            its «4√2» instead of striking through the radical. */}
          <g data-testid="projection-cues">
            {props.overlay.map((shape) => {
              switch (shape.kind) {
                case 'polygon':
                  return (
                    <polygon
                      key={shape.id}
                      className="proj-cue"
                      data-testid="projection-cue-polygon"
                      points={shape.at.map((p) => toSvg(p).join(',')).join(' ')}
                      fill={shape.filled ? shape.color : 'none'}
                      stroke={shape.outlined ? shape.color : 'none'}
                      vectorEffect="non-scaling-stroke"
                    />
                  );
                case 'segment': {
                  const className =
                    shape.dashed || (props.dashed && shape.hidden) ? 'proj-cue-line proj-cue-line--dashed' : 'proj-cue-line';
                  return shape.arrow ? (
                    <g key={shape.id} data-testid="projection-cue-vector">
                      <FlatSegment
                        className={className}
                        a={toSvg(shape.at[0])}
                        b={toSvg(shape.at[1])}
                        style={{ color: shape.color, arrow: true }}
                        head={font * 0.42}
                      />
                    </g>
                  ) : (
                    <line
                      key={shape.id}
                      className={className}
                      data-testid={shape.hidden ? 'projection-cue-hidden' : 'projection-cue-segment'}
                      x1={toSvg(shape.at[0])[0]}
                      y1={toSvg(shape.at[0])[1]}
                      x2={toSvg(shape.at[1])[0]}
                      y2={toSvg(shape.at[1])[1]}
                      stroke={shape.color}
                      vectorEffect="non-scaling-stroke"
                    />
                  );
                }
                case 'angle':
                  return (
                    <g key={shape.id} data-testid="projection-cue-angle">
                      {shape.sector ? (
                        <polygon
                          className="proj-cue-sector"
                          points={shape.sector.map((p) => toSvg(p).join(',')).join(' ')}
                          fill={shape.color}
                          stroke="none"
                        />
                      ) : null}
                      <polyline
                        className="proj-cue-arc"
                        points={shape.at.map((p) => toSvg(p).join(',')).join(' ')}
                        fill="none"
                        stroke={shape.color}
                        vectorEffect="non-scaling-stroke"
                      />
                    </g>
                  );
                case 'point':
                  return (
                    <circle
                      key={shape.id}
                      data-testid="projection-cue-point"
                      cx={toSvg(shape.at)[0]}
                      cy={toSvg(shape.at)[1]}
                      r={font * 0.24}
                      fill={shape.color}
                    />
                  );
                default:
                  return null;
              }
            })}
          </g>

          <g>
            {corners.map((corner) => {
              const [u, v] = corner.arms;
              const spot = toSvg(corner.at);
              if (corner.right) {
                return (
                  <polyline
                    key={corner.id}
                    className="proj-right-angle"
                    data-testid="projection-right-angle"
                    points={rightAnglePoints(corner, mark)
                      .map((p) => p.join(','))
                      .join(' ')}
                    fill="none"
                    stroke={cssColor(PALETTE.edge)}
                    vectorEffect="non-scaling-stroke"
                  />
                );
              }
              const away = norm2([u[0] + v[0], u[1] + v[1]]);
              const text = wordAt(`angle-${corner.id}`, [spot[0] + away[0] * mark * 2.2, spot[1] - away[1] * mark * 2.2]);
              return (
                <text
                  key={corner.id}
                  className="proj-angle"
                  data-testid="projection-angle"
                  data-flat-label={`angle-${corner.id}`}
                  x={text[0]}
                  y={text[1]}
                  fontSize={font * 0.66}
                  strokeWidth={halo}
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {corner.text}
                </text>
              );
            })}
          </g>

          <g pointerEvents="none" aria-hidden="true">
            {[...words, ...cueWords].map((word) => {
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

          {lengthTexts.length > 0 ? (
            <g>
              {lengthTexts.map((length) => {
                const at = wordAt(`len-${length.key}`, length.middle);
                return (
                  <text
                    key={`len-${length.key}`}
                    className="proj-length"
                    data-testid="projection-length"
                    data-flat-label={`len-${length.key}`}
                    x={at[0]}
                    y={at[1]}
                    fontSize={font * 0.72}
                    strokeWidth={halo}
                    textAnchor="middle"
                    dominantBaseline="middle"
                  >
                    {length.text}
                  </text>
                );
              })}
            </g>
          ) : null}

          {bodyMeasures.length > 0 ? (
            <g>
              {bodyMeasures.map((measure) => {
                const middle = wordAt(`measure-${measure.key}`, [(measure.a[0] + measure.b[0]) / 2, (measure.a[1] + measure.b[1]) / 2]);
                return (
                  <g key={measure.key} data-testid="projection-body-measure">
                    <line
                      className="proj-drawn"
                      x1={measure.a[0]}
                      y1={measure.a[1]}
                      x2={measure.b[0]}
                      y2={measure.b[1]}
                      vectorEffect="non-scaling-stroke"
                    />
                    <text
                      className="proj-length"
                      data-flat-label={`measure-${measure.key}`}
                      x={middle[0]}
                      y={middle[1]}
                      fontSize={font * 0.72}
                      strokeWidth={halo}
                      textAnchor="middle"
                      dominantBaseline="middle"
                    >
                      {measure.text}
                    </text>
                  </g>
                );
              })}
            </g>
          ) : null}

          {/* The numbers of the axes stand over the figure's lines, their halo clearing a line that crosses a number:
              the numbers at the coordinates of points are exactly where the planes through the points are drawn. */}
          {axes.length > 0 ? (
            <g className="proj-axis-numbers" pointerEvents="none">
              {ticked.map((number) => {
                const at = numberAt.get(number.id);
                return at ? (
                  <text
                    key={number.id}
                    className="proj-axis-number"
                    data-testid="projection-axis-number"
                    data-flat-label={number.id}
                    x={at[0]}
                    y={at[1]}
                    fontSize={number.size}
                    strokeWidth={halo}
                    textAnchor="middle"
                    dominantBaseline="central"
                  >
                    {number.text}
                  </text>
                ) : null;
              })}
            </g>
          ) : null}

          <g>
            {marks.map((mark) => {
              const spot = toSvg(mark.at);
              const colour = cssColor(mark.role === 'vertex' ? PALETTE.vertex : PALETTE.aux);
              const nameAt = wordAt(`name-${mark.id}`, [spot[0] + font * 0.34, spot[1] - font * 0.34]);
              const heightAt = wordAt(`height-${mark.id}`, [spot[0] + font * 0.34, spot[1] + font * 0.95]);
              return (
                <g
                  key={mark.id}
                  data-selected={selectedObjects.some((selection) => selection.kind === 'point' && selection.id === mark.pointId)}
                >
                  {/* Lies in the plane of the drawing — the circle is filled; projected — outlined. */}
                  <circle
                    data-point-id={mark.pointId}
                    cx={spot[0]}
                    cy={spot[1]}
                    r={font * (mark.role === 'vertex' ? 0.26 : 0.3)}
                    fill={mark.inPlane ? colour : cssColor(PALETTE.background)}
                    stroke={colour}
                    strokeWidth={halo * 0.6}
                    data-testid={mark.inPlane ? 'projection-point' : 'projection-shadow'}
                  />
                  {props.showLabels ? (
                    <text
                      className="proj-name"
                      data-testid="projection-name"
                      data-flat-label={`name-${mark.id}`}
                      x={nameAt[0]}
                      y={nameAt[1]}
                      fontSize={font}
                      strokeWidth={halo}
                      fill={colour}
                    >
                      {mark.name}
                    </text>
                  ) : null}
                  {props.showHeights && mark.height !== null ? (
                    <text
                      className="proj-height"
                      data-testid="projection-height"
                      data-flat-label={`height-${mark.id}`}
                      x={heightAt[0]}
                      y={heightAt[1]}
                      fontSize={font * 0.66}
                      strokeWidth={halo}
                      fill={colour}
                    >
                      {mark.height}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </g>

          {/* The words the cues carry, over everything else and with the halo every caption
            of the drawing has: a letter clear of the lines out of its point, a side's name
            beside the side, φ just outside its arc (`cueLabelCentre`). */}
          <g>
            {props.overlay.map((shape) => {
              if (shape.kind !== 'label') return null;
              const size = font * CUE_LABEL_SHARE;
              const spot = wordAt(`cue-${shape.id}`, toSvg(cueLabelCentre(shape, size)));
              return (
                <text
                  key={shape.id}
                  className="proj-cue-label"
                  data-testid="projection-cue-label"
                  data-flat-label={`cue-${shape.id}`}
                  x={spot[0]}
                  y={spot[1]}
                  fontSize={size}
                  strokeWidth={halo}
                  fill={shape.color}
                  textAnchor="middle"
                  dominantBaseline="central"
                >
                  {shape.text}
                </text>
              );
            })}
          </g>

          {preview ? (
            <g className="proj-preview" data-testid="projection-preview">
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

        {overlays}
      </div>
    </div>
  );
}
