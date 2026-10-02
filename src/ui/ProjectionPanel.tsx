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

import { type CSSProperties, type ReactNode, useMemo, useRef, useState } from 'react';
import {
  bodyHitAt,
  hitAt,
  spaceToFlat,
  type Projection,
  type ProjectedPoint,
} from '../geometry/project';
import type { Pt2, Vec } from '../geometry/vec';
import type { ProjectionLabels } from '../model/projection';
import type { InteractionMode } from '../app/store';
import type { StatementReference } from '../app/document';
import type { OperandKind, SceneObjectSelection } from '../app/selection';
import { cssColor, PALETTE } from '../scene/palette';
import { labelScaleFactor, type LabelScale } from '../scene/view';
import {
  advanceGesture,
  beginGesture,
  capturePointer,
  isTap,
  pickRadiusPx,
  type GestureSession,
} from '../input/gesture';
import { Button, Select, Switch } from './atoms';
import { FlatSegment, flatBoldClass, screenSegmentDistance, svgScreenPoint, type FlatStyle } from './flat';
import { useNativePointerStream } from './nativePointer';
import { useFlatView, useReadableFont, type ViewBox } from './flatFrame';
import { canonicalEdgeKey } from '../model/scene';
import { polyhedronOfEdgeId } from '../model/polyhedra';
import { pickCircleOnScreen } from '../scene/circlePicking';
import { chooseFlatObject, pointInPolygon, segmentScreenHit } from './flatPicking';
import type { RenderFigure } from '../scene/viewport';

import { CUE_LABEL_SHARE, cueLabelCentre, type ProjectionOverlay } from './projectionCues';

export type { ProjectionOverlay };

export interface ProjectionPanelProps {
  projection: Projection;
  figure: RenderFigure;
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
  bodyLabels: ReadonlyMap<string, { radius: string; height?: string }>;
  overlay: readonly ProjectionOverlay[];
  mode: InteractionMode;
  referencePickActive?: boolean;
  taskPickActive?: boolean;
  /** The waiting field is a plane field: a section on the drawing answers it. */
  planePickActive?: boolean;
  onPickReference?: (reference: StatementReference) => void;
  /**
   * Everything selected right now, in the order it was chosen. The drawing marks every
   * member the same way; the order matters only to whoever reads the selection back.
   */
  selectedObjects?: readonly SceneObjectSelection[];
  /**
   * The kinds of object a press may name right now. Set while an action over several
   * objects waits for its next operand: what cannot answer the request does not take the
   * press (see `chooseFlatObject`). Absent in ordinary work, where the nearest drawn
   * thing wins.
   */
  wantedOperands?: readonly OperandKind[] | null;
  onSelectObject?: (selection: SceneObjectSelection, additive: boolean) => void;
  onPickNothing?: () => void;
  onContextObject?: (
    selection: SceneObjectSelection | null,
    clientX: number,
    clientY: number,
    fitView: () => void,
  ) => void;
  showLabels: boolean;
  showLengths: boolean;
  showHeights: boolean;
  /** The drawing's size — the same as for the scene and the net; see `NetPanelProps.labelScale`. */
  labelScale: LabelScale;
  /** Show the lines hidden by the body dashed. */
  dashed: boolean;
  /**
   * Fill the surfaces. The same switch as in the scene: the fill asserts opacity, and without it
   * a face and a body's surface stop being a click area (D-005, D-073). The outline stays on the
   * drawing too, and the body can still be selected through it.
   */
  filled: boolean;
  /**
   * The length of a line in the short notation — «4», «4√2»: the same as on the net, and by the
   * same `segmentLength`. null — for a line degenerated into a point.
   */
  lengthOf: (a: string, b: string) => string | null;
  onLengthsChange: (value: boolean) => void;
  onHeightsChange: (value: boolean) => void;
  onPickCircle: (id: string, at: Vec) => void;
  onPreviewCircle: (id: string, at: Vec) => { at: Vec; label: string } | null;
  onPickPoint: (id: string) => void;
  onPickSegment: (ids: [string, string], at: Vec) => void;
  onPreviewSegment: (ids: [string, string], at: Vec) => { at: Vec; label: string } | null;
  onPickFace: (ids: string[], at: Vec) => void;
  onPickBody: (id: string, at: Vec) => void;
  onPreviewFace: (ids: string[], at: Vec) => { at: Vec; label: string } | null;
}

/** The Y axis in SVG grows downwards, in mathematics upwards. The sign is flipped in one place. */
function toSvg(at: Pt2): Pt2 {
  return [at[0], -at[1]];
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

export function ProjectionPanel(props: ProjectionPanelProps): ReactNode {
  const selectedObjects = props.selectedObjects ?? [];
  const { projection, labels } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  const focusedBodies = useMemo(
    () => new Set(props.overlay.flatMap((shape) => shape.kind === 'body' ? [shape.bodyId] : [])),
    [props.overlay],
  );
  const [preview, setPreview] = useState<{ at: Pt2; label: string } | null>(null);
  const drag = useRef<GestureSession<ViewBox> | null>(null);

  /**
   * The drawing in its own coordinates — a fallback frame for when there is no canvas yet and
   * nothing to measure. The fit to the canvas is computed by `useFlatView`: it leaves room for
   * the floating buttons, while a share of the drawing's size knows nothing about them.
   */
  const content = useMemo<ViewBox | null>(() => {
    if (projection.faces.length === 0 && projection.bodies.length === 0) return null;
    const { min, max } = projection.bounds;
    const w = Math.max(max[0] - min[0], 1e-6);
    const h = Math.max(max[1] - min[1], 1e-6);
    const pad = Math.max(w, h) * 0.14;
    // The top of the frame is the drawing's maximal y, because the axis is flipped.
    return { x: min[0] - pad, y: -max[1] - pad, w: w + pad * 2, h: h + pad * 2 };
  }, [projection]);

  // The base or the figure changed — show the whole drawing: the frame of the previous one does
  // not apply to it.
  const view = useFlatView(svgRef, content);
  const { box, setBox, fit } = view;

  /**
   * The unit of styling is the size of the whole drawing. On the net the labels are measured by
   * a face, because there are many faces and they lie all over the sheet; here the drawing is
   * one, and labels tied to an edge would grow to fill the screen on a small figure.
   */
  const unit = useMemo(() => {
    const { min, max } = projection.bounds;
    return Math.max(max[0] - min[0], max[1] - min[1], 1e-6);
  }, [projection]);

  // The size step goes into the quantities from which everything readable is derived: the label,
  // the halo, the point, the arrow and the mark. The smallest text — at 0.66 of the font — never draws under a
  // readable size on screen, and the fit is redone when that raises the font.
  const step = labelScaleFactor(props.labelScale);
  const font = useReadableFont(svgRef, view, unit * 0.042 * step, 0.66);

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
        ...new Set(
          ordered
            .map((point) => labels?.heightOf(point.id) ?? null)
            .filter((height): height is string => height !== null),
        ),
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

  const at = (event: { clientX: number; clientY: number }): Pt2 | null => {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return null;
    const user = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return [user.x, -user.y];
  };

  const referenceAt = (
    event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType' | 'target'>,
    allowBodies = true,
  ): StatementReference | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const pointer: Pt2 = [event.clientX, event.clientY];
    const radius = pickRadiusPx(event.pointerType);

    let nearestPoint: { id: string; distance: number } | null = null;
    for (const mark of marks) {
      const screen = svgScreenPoint(svg, toSvg(mark.at));
      if (!screen) continue;
      const distance = Math.hypot(pointer[0] - screen[0], pointer[1] - screen[1]);
      if (distance <= radius && (!nearestPoint || distance < nearestPoint.distance)) nearestPoint = { id: mark.pointId, distance };
    }
    if (nearestPoint) return { kind: 'point', pointId: nearestPoint.id };

    const lineCandidates: { a: string; b: string; distance: number }[] = [];
    const considerLine = (a: string, b: string, from: Pt2, to: Pt2) => {
      const screenFrom = svgScreenPoint(svg, toSvg(from));
      const screenTo = svgScreenPoint(svg, toSvg(to));
      if (!screenFrom || !screenTo) return;
      const distance = screenSegmentDistance(pointer, screenFrom, screenTo);
      if (distance <= radius) lineCandidates.push({ a, b, distance });
    };
    for (const edge of projection.edges) considerLine(edge.aId, edge.bId, edge.a, edge.b);
    // A continuation's dashes are as much a target as the line itself: they are drawn, so
    // they are aimed at. Otherwise a visible dash would be a dead zone — and it carries the
    // very point the line was continued for.
    for (const line of projection.continuations) {
      considerLine(line.aId, line.bId, line.before[0], line.before[1]);
      considerLine(line.aId, line.bId, line.after[0], line.after[1]);
    }
    lineCandidates.sort((one, two) => one.distance - two.distance);
    const nearestLine = lineCandidates[0];
    if (nearestLine) return { kind: 'line', a: nearestLine.a, b: nearestLine.b };

    const bodyId = allowBodies && event.target instanceof Element
      ? event.target.closest<SVGGElement>('[data-body-id]')?.dataset.bodyId
      : undefined;
    if (bodyId) return { kind: 'body', bodyId };

    if (!props.filled) return null;
    const spot = at(event);
    const body = allowBodies && spot ? bodyHitAt(projection, spot) : null;
    if (body) return { kind: 'body', bodyId: body.id };
    const target = spot ? hitAt(projection, spot) : null;
    return target ? { kind: 'face', refs: [...target.ids] } : null;
  };

  const circleAt = (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>) => {
    const svg = svgRef.current;
    if (!svg || props.taskPickActive || props.referencePickActive) return null;
    return pickCircleOnScreen(props.figure.circles, [event.clientX, event.clientY], (point) => {
      const flat = spaceToFlat(projection, point);
      return flat ? svgScreenPoint(svg, toSvg(flat)) : null;
    }, pickRadiusPx(event.pointerType));
  };

  /**
   * The nearest side of the section under the pointer.
   *
   * The contour is a thin target, like a line, and it is the contour that is aimed at.
   */
  const sectionAt = (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>) => {
    const svg = svgRef.current;
    if (!svg || (props.taskPickActive && !props.planePickActive) || props.referencePickActive) return null;
    const pointer: Pt2 = [event.clientX, event.clientY];
    const radius = pickRadiusPx(event.pointerType);
    let nearest: { id: string; distance: number } | null = null;
    for (const section of projection.sections) {
      // The sides of the polygon and the pieces of the circle are the same for hitting: a
      // polyline of two points. A round section must be pickable by a click like any other (D-073).
      const strokes = [
        ...section.sides.map((side) => [side.a, side.b] as const),
        ...section.arcs.flatMap((arc) => arc.at.slice(1).map((at, index) => [arc.at[index], at] as const)),
      ];
      for (const [a, b] of strokes) {
        const from = svgScreenPoint(svg, toSvg(a));
        const to = svgScreenPoint(svg, toSvg(b));
        if (!from || !to) continue;
        const distance = screenSegmentDistance(pointer, from, to);
        if (distance <= radius && (!nearest || distance < nearest.distance)) nearest = { id: section.id, distance };
      }
    }
    return nearest;
  };

  /**
   * The section the pointer stands inside, if any.
   *
   * The fill takes no press of its own (`pointer-events: none`), so the face beneath it
   * still answers `referenceAt`; what is inside the cut is decided here, geometrically,
   * and `chooseFlatObject` puts that answer ahead of the face — the same order the spatial
   * scene now follows, so that one drawing does not name the cut where another names the
   * face under it (D-092). Thin targets still win: a side, an edge or a point over the
   * polygon is reached before its area.
   */
  const sectionAreaAt = (event: Pick<PointerEvent, 'clientX' | 'clientY'>) => {
    const svg = svgRef.current;
    if (!svg || (props.taskPickActive && !props.planePickActive) || props.referencePickActive) return null;
    const pointer: Pt2 = [event.clientX, event.clientY];
    for (const section of projection.sections) {
      if (section.at.length < 3) continue;
      const corners = section.at
        .map((at) => svgScreenPoint(svg, toSvg(at)))
        .filter((point): point is Pt2 => point !== null);
      if (corners.length !== section.at.length) continue;
      if (pointInPolygon(pointer, corners)) return { id: section.id };
    }
    return null;
  };

  const lineAt = (event: Pick<PointerEvent, 'clientX' | 'clientY'>, reference: Extract<StatementReference, { kind: 'line' }>) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const source = props.figure.segments.find((segment) => (segment.aId === reference.a && segment.bId === reference.b)
      || (segment.bId === reference.a && segment.aId === reference.b));
    if (!source) return null;
    // A continued line's ends are the ends of its dashes: a point is placed along the whole
    // of what is drawn, and a share past the end reaches the model exactly as it does from
    // the spatial scene.
    const continuation = projection.continuations.find((line) => line.sourceId === source.id);
    const candidates = continuation
      ? [{
          a: continuation.before[0],
          b: continuation.after[1],
          spaceA: continuation.spaceA,
          spaceB: continuation.spaceB,
        }]
      : [{ a: spaceToFlat(projection, source.a), b: spaceToFlat(projection, source.b), spaceA: source.a, spaceB: source.b }];
    let nearest: { at: Vec; distance: number } | null = null;
    for (const candidate of candidates) {
      const from = svgScreenPoint(svg, toSvg(candidate.a));
      const to = svgScreenPoint(svg, toSvg(candidate.b));
      if (!from || !to) continue;
      const hit = segmentScreenHit([event.clientX, event.clientY], from, to, candidate.spaceA, candidate.spaceB);
      if (!nearest || hit.distance < nearest.distance) nearest = hit;
    }
    return nearest ? { ids: [source.aId, source.bId] as [string, string], at: nearest.at, distance: nearest.distance } : null;
  };

  const objectAt = (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType' | 'target'>): SceneObjectSelection | null => {
    const reference = referenceAt(event, !props.taskPickActive);
    const picked = chooseFlatObject(
      reference,
      circleAt(event),
      sectionAt(event),
      reference?.kind === 'line' ? lineAt(event, reference) : null,
      props.wantedOperands ?? null,
      sectionAreaAt(event),
    );
    if (!picked) return null;
    if (picked.kind === 'face') return { kind: 'face', ids: [...picked.refs] };
    if (picked.kind !== 'line') return picked;
    const segment = projection.edges.find((candidate) => (
      (candidate.aId === picked.a && candidate.bId === picked.b)
      || (candidate.aId === picked.b && candidate.bId === picked.a)
    ));
    if (!segment) return null;
    // A side of a polyhedron on points is drawn from that object, not from a segment.
    const owner = polyhedronOfEdgeId(segment.sourceId);
    if (owner !== null) return { kind: 'polyhedron', id: owner };
    return segment.kind === 'edge'
      ? {
          kind: 'edge',
          key: canonicalEdgeKey(segment.aId, segment.bId),
          pointIds: [segment.aId, segment.bId],
        }
      : { kind: 'segment', id: segment.sourceId, pointIds: [segment.aId, segment.bId] };
  };

  const placing = props.mode === 'points' || props.mode === 'draw';

  const handleMove = (event: PointerEvent): void => {
    const held = drag.current;
    if (held) {
      const move = advanceGesture(held, event, 'click');
      if (move.kind === 'below-slop') return;
      const box = svgRef.current?.getBoundingClientRect();
      if (!box) return;
      setBox({
        ...held.payload,
        x: held.payload.x - (move.dx * held.payload.w) / box.width,
        y: held.payload.y - (move.dy * held.payload.h) / box.height,
      });
      setPreview(null);
      return;
    }

    if (!placing) return;
    const reference = referenceAt(event, false);
    const circle = circleAt(event);
    const line = reference?.kind === 'line' ? lineAt(event, reference) : null;
    if (reference?.kind === 'point') {
      const mark = marks.find((item) => item.pointId === reference.pointId);
      setPreview(mark ? { at: mark.at, label: tr("существующая точка") } : null);
      return;
    }
    if (line && (!circle || line.distance <= circle.distance + 0.01)) {
      const shown = line ? props.onPreviewSegment(line.ids, line.at) : null;
      setPreview(shown ? { at: spaceToFlat(projection, shown.at), label: shown.label } : null);
      return;
    }
    if (circle) {
      const shown = props.onPreviewCircle(circle.id, circle.at);
      setPreview(shown ? { at: spaceToFlat(projection, shown.at), label: shown.label } : null);
      return;
    }
    // No fill — no area in which a point is placed: the ghost has nowhere to come from.
    const spot = props.filled ? at(event) : null;
    const target = spot ? hitAt(projection, spot) : null;
    if (!target) {
      const body = spot ? bodyHitAt(projection, spot) : null;
      setPreview(body ? { at: spaceToFlat(projection, body.at), label: tr("точка на поверхности тела") } : null);
      return;
    }
    const shown = props.onPreviewFace(target.ids, target.at);
    // The highlight is returned by the same function as the click, but in the coordinates of
    // space. We translate it back onto the drawing, otherwise the circle would drift off the cursor.
    setPreview(shown ? { at: spaceToFlat(projection, shown.at), label: shown.label } : null);
  };

  const handleUp = (event: PointerEvent): void => {
    const held = drag.current;
    drag.current = null;
    if (!held || !isTap(held, event)) return;
    if (props.referencePickActive) {
      const reference = referenceAt(event);
      if (reference) props.onPickReference?.(reference);
      return;
    }
    if (props.mode === 'select') {
      const selection = objectAt(event);
      if (!selection) {
        props.onPickNothing?.();
        return;
      }
      props.onSelectObject?.(selection, event.ctrlKey || event.metaKey);
      if (selection?.kind !== 'face') return;
      const spot = at(event);
      const target = spot ? hitAt(projection, spot) : null;
      if (target) props.onPickFace(target.ids, target.at);
      return;
    }
    if (props.mode === 'move') return;
    if (placing && !props.taskPickActive) {
      const reference = referenceAt(event, false);
      if (reference?.kind === 'point') { props.onPickPoint(reference.pointId); return; }
      const circle = circleAt(event);
      const line = reference?.kind === 'line' ? lineAt(event, reference) : null;
      if (line && (!circle || line.distance <= circle.distance + 0.01)) {
        props.onPickSegment(line.ids, line.at); return;
      }
      if (circle) { props.onPickCircle(circle.id, circle.at); return; }
    }
    const spot = props.filled ? at(event) : null;
    const target = spot ? hitAt(projection, spot) : null;
    if (target) {
      props.onPickFace(target.ids, target.at);
      return;
    }
    const body = spot ? bodyHitAt(projection, spot) : null;
    if (body && placing) props.onPickBody(body.id, body.at);
  };

  const zoom = (factor: number, around?: Pt2): void => {
    setBox((current) => {
      if (!current) return current;
      const center = around ?? [current.x + current.w / 2, current.y + current.h / 2];
      const w = current.w * factor;
      const h = current.h * factor;
      return {
        x: center[0] - ((center[0] - current.x) * w) / current.w,
        y: center[1] - ((center[1] - current.y) * h) / current.h,
        w,
        h,
      };
    });
  };

  useNativePointerStream(svgRef, projection.faces.length > 0 || projection.bodies.length > 0, {
    down: (event) => {
      if (event.button !== 0) return;
      if (!box || !svgRef.current) return;
      capturePointer(svgRef.current, event);
      drag.current = beginGesture(event, box);
    },
    move: handleMove,
    up: handleUp,
    cancel: () => {
      drag.current = null;
      setPreview(null);
    },
    lostCapture: () => {
      drag.current = null;
      setPreview(null);
    },
    leave: () => setPreview(null),
  });

  /*
   * All the controls of the drawing stand over the canvas in the same groups as in the scene:
   * the base and the scale at the top, the labels at the bottom. We do not repeat the drawing's
   * name; the tab above the column names it.
   */
  const overlays = (
    <>
      <div className="canvas-overlay canvas-overlay--top">
        <div className="overlay-group">
          <span className="overlay-label">{tr("относительно")}</span>
          <Select
            value={props.baseKey}
            onChange={props.onBaseChange}
            options={props.baseOptions}
            ariaLabel={tr("Относительно чего строить чертёж")}
            taught={props.taughtBase}
          />
        </div>
        <div className="overlay-group">
          <Button size="sm" onClick={() => zoom(1 / 1.25)} ariaLabel={tr("Приблизить чертёж")} title={tr("Приблизить")}>
            +
          </Button>
          <Button size="sm" onClick={() => zoom(1.25)} ariaLabel={tr("Отдалить чертёж")} title={tr("Отдалить")}>
            −
          </Button>
          <Button size="sm" onClick={fit} title={tr("Показать чертёж целиком")}>{tr("вписать")}</Button>
        </div>
      </div>

      <div className="canvas-overlay canvas-overlay--bottom">
        <div className="overlay-group overlay-group--plain" />
        <div className="overlay-group overlay-group--flags">
          <Switch
            checked={props.showLengths}
            onChange={props.onLengthsChange}
            label={tr("длины")}
            title={tr("Подписывать длины тех линий, которые чертёж не сократил")}
          />
          <Switch
            checked={props.showHeights}
            onChange={props.onHeightsChange}
            label={tr("высоты")}
            title={tr("Подписывать расстояния от точек до плоскости чертежа")}
          />
        </div>
      </div>
    </>
  );

  // Empty when there is nothing to draw at all. A scene with a single round body has no faces,
  // but the drawing exists — its outline — and hiding it behind a message would be untrue.
  if (projection.faces.length === 0 && projection.bodies.length === 0) {
    return (
      <div className="proj-panel">
        <p className="proj-empty">
          {projection.warning ?? tr("Чертёж появится, когда у фигуры будут грани")}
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

  return (
    <div className="proj-panel">
      {projection.warning ? <p className="proj-warning">{projection.warning}</p> : null}

      <div className="flat-stage">
      <svg
        ref={svgRef}
        className={`proj-svg${placing || props.referencePickActive ? ' proj-svg--placing' : ''}`}
        style={lineStyle}
        viewBox={box ? `${box.x} ${box.y} ${box.w} ${box.h}` : undefined}
        preserveAspectRatio="xMidYMid meet"
        role="graphics-document"
        aria-roledescription={tr("интерактивный чертёж")}
        aria-label={tr("Выносной чертёж фигуры. Управляется мышью или пальцем; точки и построения доступны также через панели «Дополнительные точки» и «Линии» слева.")}
        data-testid="projection"
        onWheel={(event) => zoom(event.deltaY > 0 ? 1.1 : 1 / 1.1, at(event) ?? undefined)}
        onContextMenu={(event) => {
          event.preventDefault();
          props.onContextObject?.(
            objectAt({
              clientX: event.clientX,
              clientY: event.clientY,
              pointerType: 'mouse',
              target: event.target,
            }),
            event.clientX,
            event.clientY,
            fit,
          );
        }}
      >
        {/* The faces turned towards us give the body: without the fill the drawing reads as a
            wireframe, and this is the same switch that removes the fill in the scene. */}
        <g>
          {(props.filled ? projection.faces : []).map((face, index) =>
            face.front ? (
              <polygon
                key={face.ids.join()}
                className={`${index === projection.baseFace ? 'proj-face proj-face--base' : 'proj-face'}${face.color === undefined ? '' : ' proj-face--painted'}`}
                data-selected={selectedObjects.some((selection) => selection.kind === 'face'
                  && [...selection.ids].sort().join('|') === [...face.ids].sort().join('|'))}
                data-testid="projection-face"
                data-painted={face.color === undefined ? undefined : 'true'}
                points={face.at.map((p) => toSvg(p).join(',')).join(' ')}
                fill={cssColor(face.color ?? PALETTE.face)}
              />
            ) : null,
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
                    x1={toSvg(segment[0])[0]}
                    y1={toSvg(segment[0])[1]}
                    x2={toSvg(segment[1])[0]}
                    y2={toSvg(segment[1])[1]}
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
                    className={`proj-drawn${flatBoldClass(style?.bold)}`}
                    x1={toSvg(segment[0])[0]}
                    y1={toSvg(segment[0])[1]}
                    x2={toSvg(segment[1])[0]}
                    y2={toSvg(segment[1])[1]}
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
            return (
              <g
                key={section.id}
                data-testid="projection-section"
                data-section-id={section.id}
                data-selected={selectedObjects.some((selection) => selection.kind === 'section' && selection.id === section.id)}
              >
                {section.at.length >= 3 ? (
                  <polygon
                    className="proj-section-fill"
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

        {/* The projection of a circle is an ellipse; its axes have already been found by the drawing layout. */}
        <g>
          {projection.circles.map((circle) => {
            const style = props.styles.get(circle.id);
            const hidden = circle.hidden && props.dashed;
            const center = toSvg(circle.ellipse.center);
            // The Y axis is flipped, so the tilt is flipped along with it.
            const degrees = (-circle.ellipse.angle * 180) / Math.PI;
            const attributes = {
              className: `${hidden ? 'proj-hidden' : 'proj-drawn'}${flatBoldClass(style?.bold)}`,
              'data-testid': hidden ? 'projection-circle-hidden' : 'projection-circle',
              'data-circle-id': circle.id,
              'data-selected': selectedObjects.some((selection) => selection.kind === 'circle' && selection.id === circle.id),
              transform: `translate(${center[0]} ${center[1]}) rotate(${degrees})`,
              fill: 'none', stroke: style?.color,
              vectorEffect: 'non-scaling-stroke',
            };
            // SVG omits an ellipse whose minor radius is zero. Its exact edge-on
            // projection is a segment, which stays visible but cannot locate one point.
            return circle.ellipse.ry <= circle.ellipse.rx * 1e-7
              ? <line key={circle.id} {...attributes} x1={-circle.ellipse.rx} y1={0} x2={circle.ellipse.rx} y2={0} />
              : <ellipse key={circle.id} {...attributes} cx={0} cy={0} rx={circle.ellipse.rx} ry={circle.ellipse.ry} />;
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
                data-selected={selectedObjects.some((selection) => line.kind === 'edge'
                  ? selection.kind === 'edge' && selection.key === canonicalEdgeKey(line.aId, line.bId)
                  : selection.kind === 'segment' && selection.id === line.sourceId)}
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
            const style =
              sourceStyle?.arrow && !edge.terminal ? { ...sourceStyle, arrow: false } : sourceStyle;
            return (
              <g
                key={edge.id}
                data-testid={edge.hidden ? 'projection-hidden' : 'projection-edge'}
                data-line-a={edge.aId}
                data-line-b={edge.bId}
                data-selected={selectedObjects.some((selection) => edge.kind === 'edge'
                  ? selection.kind === 'edge'
                    && selection.key === canonicalEdgeKey(edge.aId, edge.bId)
                  : selection.kind === 'segment' && selection.id === edge.sourceId)}
              >
                <FlatSegment
                  className={`${edge.kind === 'drawn' ? 'proj-drawn' : 'proj-edge'}${
                    props.dashed && edge.hidden ? ' proj-hidden' : ''
                  }`}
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
                    stroke="none"
                    vectorEffect="non-scaling-stroke"
                  />
                );
              case 'segment': {
                const className = shape.dashed || (props.dashed && shape.hidden)
                  ? 'proj-cue-line proj-cue-line--dashed'
                  : 'proj-cue-line';
                return shape.arrow ? (
                  <g key={shape.id} data-testid="projection-cue-vector">
                    <FlatSegment className={className} a={toSvg(shape.at[0])} b={toSvg(shape.at[1])} style={{ color: shape.color, arrow: true }} head={font * 0.42} />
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
              const one = toSvg([corner.at[0] + u[0] * mark, corner.at[1] + u[1] * mark]);
              const two = toSvg([
                corner.at[0] + (u[0] + v[0]) * mark,
                corner.at[1] + (u[1] + v[1]) * mark,
              ]);
              const three = toSvg([corner.at[0] + v[0] * mark, corner.at[1] + v[1] * mark]);
              return (
                <polyline
                  key={corner.id}
                  className="proj-right-angle"
                  data-testid="projection-right-angle"
                  points={[one, two, three].map((p) => p.join(',')).join(' ')}
                  fill="none"
                  stroke={cssColor(PALETTE.edge)}
                  vectorEffect="non-scaling-stroke"
                />
              );
            }
            const away = norm2([u[0] + v[0], u[1] + v[1]]);
            return (
              <text
                key={corner.id}
                className="proj-angle"
                data-testid="projection-angle"
                x={spot[0] + away[0] * mark * 2.2}
                y={spot[1] - away[1] * mark * 2.2}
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

        {props.showLengths && labels ? (
          <g>
            {projection.edges.map((edge) => {
              // We label only what the drawing has not shortened: for an inclined line the
              // real length here would be a lie.
              if (!labels.undistorted(edge.aId, edge.bId)) return null;
              const text = props.lengthOf(edge.aId, edge.bId);
              if (!text || !edge.labelAt) return null;
              const middle = toSvg(edge.labelAt);
              return (
                <text
                  key={`len-${edge.id}`}
                  className="proj-length"
                  data-testid="projection-length"
                  x={middle[0]}
                  y={middle[1]}
                  fontSize={font * 0.72}
                  strokeWidth={halo}
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {text}
                </text>
              );
            })}
          </g>
        ) : null}

        {props.showLengths ? (
          <g>
            {projection.bodies.flatMap((body) => body.measures.map((measure, index) => {
              const label = props.bodyLabels.get(body.id)?.[measure.kind];
              if (!label) return null;
              const a = toSvg(measure.a);
              const b = toSvg(measure.b);
              const middle: Pt2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
              return (
                <g key={`${body.id}-${measure.kind}-${index}`} data-testid="projection-body-measure">
                  <line className="proj-drawn" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} vectorEffect="non-scaling-stroke" />
                  <text className="proj-length" x={middle[0]} y={middle[1]} fontSize={font * 0.72} strokeWidth={halo} textAnchor="middle" dominantBaseline="middle">
                    {label}
                  </text>
                </g>
              );
            }))}
          </g>
        ) : null}

        <g>
          {marks.map((mark) => {
            const spot = toSvg(mark.at);
            const colour = cssColor(mark.role === 'vertex' ? PALETTE.vertex : PALETTE.aux);
            return (
              <g
                key={mark.id}
                data-selected={selectedObjects.some((selection) => selection.kind === 'point'
                  && selection.id === mark.pointId)}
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
                    x={spot[0] + font * 0.34}
                    y={spot[1] - font * 0.34}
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
                    x={spot[0] + font * 0.34}
                    y={spot[1] + font * 0.95}
                    fontSize={font * 0.66}
                    strokeWidth={halo}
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
            const spot = toSvg(cueLabelCentre(shape, size));
            return (
              <text
                key={shape.id}
                className="proj-cue-label"
                data-testid="projection-cue-label"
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
