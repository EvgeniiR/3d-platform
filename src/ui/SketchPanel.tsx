/**
 * «Набросок» — плоская, не вращаемая страница документа для условных школьных чертежей:
 * точки и отрезки без единой фигуры, «плоскость»-облако с подписью буквой, штрих для
 * скрытых частей, засечки равенства и стрелки параллельности, произвольный текст.
 *
 * Рисуется в SVG, не в WebGL: чертёж не вращается (это и есть причина завести отдельную
 * плоскую страницу — метка, приклеенная к экранным координатам вращающейся камеры,
 * поехала бы при повороте), и это же делает подписи и линии чёткими при любом
 * увеличении. Панель рисует ровно то, что лежит в модели, координата в координату —
 * никакой оболочки, никакого решателя, никакой привязки к вершинам фигуры.
 *
 * Визуальный язык нарочно другой, чем у точной модели: своя, тёплая «карандашная»
 * палитра вместо `scene/palette.ts`, и «облако» плоскости — неровная замкнутая кривая,
 * а не эллипс. Условный чертёж не должен даже мельком читаться как снимок посчитанной
 * модели (AGENTS.md: «не выдавайте приближённую визуализацию за точную математику»).
 *
 * The squared paper under the drawing is a real grid in the drawing's own coordinates —
 * it pans and zooms with it, and its step is `gridStepFor` (`ui/sketchGrid.ts`), the very
 * number «Привязка к сетке» rounds to. The two come from one variable computed here, in
 * one render, so what is drawn and what is snapped to can never be two different grids.
 *
 * Placing a point or drawing a line previews and snaps through `resolveDrawSnap`
 * (`ui/sketchSnap.ts`) — see that module's own doc comment for what is snapped to and
 * why. This component's job is only to feed it the current pointer, sketch and toggle
 * state, and to draw what it returns: the resolved marker, a direction guide when a lock
 * engaged, and (while a line is in progress) a rubber-band segment that follows the
 * pointer. The same resolution runs again, fresh, on the tap that commits — never the
 * preview state — so a preview can never promise a placement the tap does not deliver.
 */

import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Action, InteractionMode, SketchDragTarget } from '../app/store';
import type { SketchRelationPick, SketchSelection } from '../app/sketchSelection';
import {
  addSketchBlob,
  duplicateSketchObjects,
  nextSketchLabelId,
  reverseSketchLineIssue,
  setSketchLineKindIssue,
  sketchBlobFrame,
  sketchBlobPathInFrame,
  type SketchBlobFrame,
} from '../model/sketch';
import type { Sketch, SketchAngle, SketchBlob, SketchCircle, SketchLabel, SketchLine, SketchPoint, SketchStroke } from '../model/types';
import {
  advanceGesture,
  beginGesture,
  capturePointer,
  gestureSlop,
  isTap,
  pickRadiusPx,
  type GestureSession,
} from '../input/gesture';
import { screenSegmentDistance, svgScreenPoint } from './flat';
import { cloudPath, smoothClosedPathD, smoothClosedPoints } from './sketchCloud';
import { gridLines, gridStepFor, gridStepLabel, gridUnitsPerPixel, visibleGridFrame } from './sketchGrid';
import { angleMark, angleMarkHit, angleMarkIntersectsRect } from './sketchAngle';
import { insidePolygon, pickBlobWithLabelTargets } from './sketchPick';
import { simplifyStroke, smoothOpenPathD, smoothOpenPoints } from './sketchStroke';
import {
  alignReachFor,
  createSketchSnapPreparationCache,
  resolveDrawSnap,
  sketchSnapGeometryKey,
  type SketchLineRef,
  type SketchSnapResult,
} from './sketchSnap';
import { SketchArtwork, SKETCH_UNIT as UNIT } from './SketchArtwork';
import {
  ellipseOutlineDistance,
  ellipseOutlineIntersectsRect,
  expandedSketchRect,
  lineCaptionAnchor,
  lineDisplayEnds,
  pointInRect,
  polylineIntersectsRect,
  polygonIntersectsRect,
  rectFromPoints,
  segmentIntersectsRect,
  sketchBlobLabelAnchor,
  sketchDisplayBounds,
  sketchLineRelationPaths,
  sketchLineRelationPolylines,
  sketchPlacedTextAnchor,
  sketchPlacedTextBounds,
  sketchRectsIntersect,
  sketchTextBounds,
  sketchTextTargetContains,
  sketchVisibleLineSegments,
  smoothClosedIntersectsRect,
  smoothOpenIntersectsRect,
} from './sketchGeometry';
import { useNativePointerStream } from './nativePointer';
import { useFlatView, type ViewBox } from './flatFrame';
import {
  allowedSketchZoomFactor,
  panSketchFrame,
  SKETCH_OPENING_FRAME,
  scaleSketchFrameAt,
  screenPointInSketch,
  sketchFitFrame,
  sketchScaleRange,
  sketchZoomHasRoom,
} from './sketchNavigation';
import { Button, Segmented, Select, Switch } from './atoms';

type Pt2 = [number, number];

type TransformPayload =
  | { kind: 'circle-x' | 'circle-y' | 'circle-rotate'; circle: SketchCircle; start: Pt2 }
  | {
      kind: 'blob-resize' | 'blob-rotate';
      blob: SketchBlob;
      start: Pt2;
      frame: SketchBlobFrame;
    };

function rotateAround(point: Pt2, centre: Pt2, degrees: number): Pt2 {
  const radians = degrees * Math.PI / 180;
  const dx = point[0] - centre[0];
  const dy = point[1] - centre[1];
  return [
    centre[0] + dx * Math.cos(radians) - dy * Math.sin(radians),
    centre[1] + dx * Math.sin(radians) + dy * Math.cos(radians),
  ];
}

function blobHandleGeometry(frame: SketchBlobFrame, gap: number): {
  corners: [Pt2, Pt2, Pt2, Pt2];
  top: Pt2;
  resize: Pt2;
  rotate: Pt2;
  anchor: Pt2;
} {
  const centre: Pt2 = [frame.cx, frame.cy];
  const local = (x: number, y: number): Pt2 => rotateAround(
    [frame.cx + x, frame.cy + y],
    centre,
    frame.rotation,
  );
  const top = local(0, frame.height / 2);
  return {
    corners: [
      local(-frame.width / 2, frame.height / 2),
      local(frame.width / 2, frame.height / 2),
      local(frame.width / 2, -frame.height / 2),
      local(-frame.width / 2, -frame.height / 2),
    ],
    top,
    resize: local(frame.width / 2, -frame.height / 2),
    rotate: local(0, frame.height / 2 + gap),
    anchor: local(-frame.width / 2, frame.height / 2),
  };
}

/**
 * The sketch's colour and line language lives in `styles.css` (`.sketch-*` rules), a
 * separate warm "pencil" palette — deliberately not `scene/palette.ts`, which belongs to
 * the WebGL scene and the two exact flat drawings. Nothing here reaches for a colour by
 * value the way `NetPanel`/`ProjectionPanel` do for a per-object style, because a sketch
 * has no per-object colour choice: every point, line, cloud and label shares one look.
 */

/**
 * How far off round a circle drag may be and still be pulled onto a true circle — a
 * relative tolerance, so it means the same thing for a small circle and a big one. Wide
 * enough that a hand tracing a circle by eye lands on one; far short of the flattening any
 * useful base ellipse has (a base foreshortened enough to read as one is under half as tall
 * as it is wide).
 */
const CIRCLE_ROUND_TOLERANCE = 0.12;

/** Repeated choices get the same compact visible and accessible ordinal. */
function ordinalAccessibleNames(labels: readonly string[]): string[] {
  const canonical = labels.map((label) => label.trim().replace(/\s+/gu, ' '));
  const totals = new Map<string, number>();
  for (const label of canonical) totals.set(label, (totals.get(label) ?? 0) + 1);
  const seen = new Map<string, number>();
  return canonical.map((label) => {
    const ordinal = (seen.get(label) ?? 0) + 1;
    seen.set(label, ordinal);
    const total = totals.get(label) ?? 1;
    return total > 1 ? `${label} · ${ordinal}/${total}` : label;
  });
}

/** One cell of overscan keeps the outermost line beyond the clipped SVG edge. */
function paddedGridFrame(box: ViewBox, step: number): ViewBox {
  return {
    x: box.x - step,
    y: box.y - step,
    w: box.w + step * 2,
    h: box.h + step * 2,
  };
}

export interface SketchPanelProps {
  sketch: Sketch;
  mode: InteractionMode;
  selection: SketchSelection | null;
  selections?: readonly SketchSelection[];
  onSelect: (selection: SketchSelection | null, additive?: boolean) => void;
  onSelectionsChange?: (selections: SketchSelection[]) => void;
  /** Первая точка ещё не завершённой линии наброска — `null`, если построение не начато или инструмент другой. Тот же приём, что `segmentStart` у `ScenePanel`. */
  lineStart: string | null;
  /** Sticky type used for the next line and every following polyline edge. */
  drawKind: NonNullable<SketchLine['kind']>;
  onDrawKindChange: (kind: NonNullable<SketchLine['kind']>) => void;
  /** Точки, уже набранные «Пометкой угла» — вершина, затем первая сторона. See `AppState.pendingSketchAnglePointIds`. */
  anglePicks: readonly string[];
  /** «К опорным направлениям» — see `AppState.sketchAnchorSnap`'s own doc comment. */
  anchorSnap: boolean;
  onAnchorSnapChange: (value: boolean) => void;
  /** «Привязка к сетке» — see `AppState.sketchGridSnap`'s own doc comment. */
  gridSnap: boolean;
  onGridSnapChange: (value: boolean) => void;
  /** Store drag transaction state; lets external Undo/Delete also release local pointer refs. */
  dragging: boolean;
  /**
   * Bring the object inspector into view — the column that holds the «Текст» field of a
   * label and the «Подпись» field of a plane cloud.
   *
   * Placing one of those two selects it and the inspector focuses its field, but a field
   * inside a collapsed column is `display: none`, and focusing it does nothing at all: the
   * teacher placed an inscription, saw a bare mark appear, and typed into a canvas that
   * answers keys with tool shortcuts. Only the app knows where the inspector lives and
   * whether it is open, so the panel asks rather than reaches — the same request
   * `App.tsx` already honours when an object is selected in the scene.
   */
  onRevealInspector?: () => void;
  relationPick?: SketchRelationPick | null;
  onRelationBlobPick?: (blobId: string) => void;
  onRelationPickFinish?: () => void;
  onRelationPickCancel?: () => void;
  dispatch: (action: Action) => void;
}

function toSvg([x, y]: Pt2): Pt2 {
  return [x, -y];
}

export function SketchPanel(props: SketchPanelProps): ReactNode {
  const { sketch, mode, selection } = props;
  const selections = props.selections ?? (selection ? [selection] : []);
  const svgRef = useRef<SVGSVGElement>(null);
  const firstRelationChoiceRef = useRef<HTMLInputElement>(null);
  const relationBlobSignature = sketch.blobs.map((blob) => blob.id).join('\u0000');

  // The transient picker appears over the drawing, so keyboard work begins on its first
  // real choice immediately. Selection changes do not steal focus back from Done/Cancel.
  useEffect(() => {
    if (!props.relationPick) return;
    const picker = firstRelationChoiceRef.current?.closest('[data-testid="sketch-relation-picker"]');
    // Do not steal focus from Done/Cancel while choices merely toggle. When Undo/delete
    // unmounts the focused choice, however, hand focus to the first surviving plane.
    if (picker?.contains(document.activeElement)) return;
    firstRelationChoiceRef.current?.focus();
  }, [props.relationPick?.kind, props.relationPick?.lineId, relationBlobSignature]);

  const content = useMemo<ViewBox>(() => SKETCH_OPENING_FRAME, []);
  const { box, setBox, fit } = useFlatView(svgRef, content);

  const [blobPreview, setBlobPreview] = useState<{ start: Pt2; end: Pt2 } | null>(null);
  const [preview, setPreview] = useState<SketchSnapResult | null>(null);
  const [strokePreview, setStrokePreview] = useState<Pt2[] | null>(null);
  const [circlePreview, setCirclePreview] = useState<{ cx: number; cy: number; rx: number; ry: number } | null>(null);
  const [marqueePreview, setMarqueePreview] = useState<{ start: Pt2; end: Pt2 } | null>(null);
  const [multiSelect, setMultiSelect] = useState(false);
  const [lastPointerType, setLastPointerType] = useState<'mouse' | 'touch' | 'pen'>(() => (
    typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse'
  ));

  /** Both stage axes determine the uniform SVG scale and the letterboxed visible frame. */
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = (): void => {
      const rect = svg.getBoundingClientRect();
      setStageSize({ width: rect.width, height: rect.height });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  const panDrag = useRef<GestureSession<ViewBox> | null>(null);
  const panOnly = useRef(false);
  const objectDrag = useRef<{ session: GestureSession<SketchDragTarget>; last: Pt2 } | null>(null);
  const transformDrag = useRef<GestureSession<TransformPayload> | null>(null);
  const marqueeDrag = useRef<GestureSession<Pt2> | null>(null);
  const blobDraw = useRef<GestureSession<Pt2> | null>(null);
  /** «Карандаш»: the raw trail so far, thinned only once, on release (`simplifyStroke`). */
  const pencilDraw = useRef<{ session: GestureSession<null>; trail: Pt2[] } | null>(null);
  /** «Окружность»: the centre the drag started from, already snapped like any other placement. */
  const circleDraw = useRef<GestureSession<Pt2> | null>(null);
  /**
   * A points/draw/label press claims its whole gesture, exactly like `blobDraw` already
   * claims a blob drag: an interactive board has no hover, so the only place left to show
   * a placement preview at all is the moves between this press and its release, and the
   * pan/tap slop arbitration `panDrag` uses for everything else would swallow any real
   * finger travel into a pan before a preview ever appeared (found by looking at a
   * recorded touch gesture, not by a passing assertion — the click/pan slop is only
   * 14 px on a coarse pointer, far short of a natural drag toward "straight up"). The
   * left-drag trade-off is the same one `blob` mode already accepts: that gesture stays
   * with placement, while wheel, middle-drag, two fingers, the +/− buttons and «вписать»
   * remain free to navigate without changing the active tool — and «Обзор» (`mode ===
   * 'pan'`) hands the left drag to the page itself for as long as it is the chosen tool.
   */
  const placeDraw = useRef<GestureSession<null> | null>(null);
  const activeTouches = useRef(new Map<number, Pt2>());
  const pinch = useRef<{
    box: ViewBox;
    midpoint: Pt2;
    distance: number;
    anchor: Pt2;
  } | null>(null);

  /** Tools that resolve a single spot through `resolveDrawSnap` and preview it before the tap. */
  const placing = mode === 'points' || mode === 'draw' || mode === 'label';
  /** Tools drawn by a drag rather than a tap — the cursor says so, and none of them pans. */
  const dragging = mode === 'blob' || mode === 'pencil' || mode === 'circle';

  const byId = useMemo(() => new Map(sketch.points.map((point) => [point.id, point])), [sketch.points]);
  const blobIds = useMemo(() => new Set(sketch.blobs.map((blob) => blob.id)), [sketch.blobs]);

  /**
   * Every drawn line as a snap candidate. `a`/`b` describe the visible stroke so picking
   * follows the drawing; the authored pair stays separate so a ray's rendered extension
   * cannot masquerade as one of its defining endpoints.
   */
  const lineRefs = useMemo<SketchLineRef[]>(() => {
    const refs: SketchLineRef[] = [];
    for (const line of sketch.lines) {
      const a = byId.get(line.a);
      const b = byId.get(line.b);
      if (a && b) {
        const [from, to] = lineDisplayEnds([a.x, a.y], [b.x, b.y], line.kind ?? 'segment');
        refs.push({
          id: line.id,
          a: from,
          b: to,
          authoredA: [a.x, a.y],
          authoredB: [b.x, b.y],
        });
      }
    }
    return refs;
  }, [sketch.lines, byId]);

  /**
   * Presentation edits replace immutable arrays too, but do not move geometry. Cache by
   * numeric geometry so a caption/placement/style change cannot repeat every intersection
   * solve; fresh line refs still flow into pointer constraints below.
   */
  const snapPreparationCache = useMemo(() => createSketchSnapPreparationCache(), []);
  const snapGeometryKey = useMemo(
    () => sketchSnapGeometryKey(lineRefs, sketch.circles),
    [lineRefs, sketch.circles],
  );
  const preparedSnap = useMemo(
    () => snapPreparationCache.get(snapGeometryKey, lineRefs, sketch.circles),
    [snapPreparationCache, snapGeometryKey, lineRefs, sketch.circles],
  );
  const visibleLineSegments = useMemo(
    () => sketchVisibleLineSegments(sketch),
    [sketch.lines, sketch.points],
  );

  /**
   * Where every plane letter is written and whether it was carried off its own cloud.
   *
   * The single answer both ways of selecting a cloud are given: a pointer click
   * (`blobAt` → `pickBlobWithLabelTargets`) and a marquee (`objectsInRect`). They used to
   * decide "is this label foreground ink" separately, and disagreed — the marquee asked
   * about the label's anchor, the click about the pointer — so a letter still sitting
   * inside its own cloud could win a click while losing the equivalent rectangle.
   */
  const blobLabelTargets = useMemo(() => sketch.blobs.flatMap((blob) => {
    const automatic = sketchBlobLabelAnchor(blob.path, visibleLineSegments, UNIT * 0.9);
    const bounds = sketchPlacedTextBounds(automatic, blob.label, UNIT * 1.5, 'middle', blob.labelPlacement);
    if (!bounds) return [];
    const anchor = sketchPlacedTextAnchor(automatic, blob.labelPlacement);
    return [{ blob, bounds, exterior: !insidePolygon(anchor, smoothClosedPoints(blob.path)) }];
  }), [sketch.blobs, visibleLineSegments]);

  /** Место щелчка в координатах наброска — тех же, что хранит модель (не экранных). */
  const at = (event: { clientX: number; clientY: number }): Pt2 | null => {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return null;
    const user = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return [user.x, -user.y];
  };

  /**
   * A screen-pixel radius (`pickRadiusPx`: 10px mouse, 20px touch — same radius every
   * other pick on this page uses), converted into the sketch's own coordinate units for
   * `resolveDrawSnap`, which knows nothing about pixels. The SVG only ever pans and
   * zooms uniformly (no rotation, no independent x/y scale — `preserveAspectRatio`
   * keeps it that way), so one scalar ratio of the current frame's width to the
   * element's dimensions converts either axis. `gridUnitsPerPixel` uses the larger axis
   * ratio, matching `xMidYMid meet`; pan and pinch use the same uniform rule through
   * `sketchNavigation.ts`, including any centred letterbox around the nominal viewBox.
   */
  const unitsPerPixel = (): number => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!box || !rect) return 0;
    return gridUnitsPerPixel(box, rect);
  };

  /**
   * The grid step for the frame as it is right now — one value per render, used both to
   * draw the grid below and to round a placement onto it (`SketchSnapOptions.gridStep`).
   * Coming from one variable is the whole guarantee: the toggle promises the point lands on
   * a line the teacher can see, and it can only keep that promise if the two numbers are
   * the same number.
   */
  const gridStep = gridStepFor(box ? gridUnitsPerPixel(box, stageSize) : 0);
  /**
   * The page as it is actually on screen right now — the same rectangle the grid is drawn
   * across below, and the one an alignment's reach is measured against («Reach» in
   * `sketchSnap.ts`): a snap may only pull a placement onto a point the teacher can see
   * next to the pointer, so the two answers must come from one frame.
   */
  const visibleFrame = box ? visibleGridFrame(box, stageSize) : null;
  const alignReach = alignReachFor(visibleFrame);

  /** Everything drawn, including its names and captions: what «вписать» has to show. */
  const displayBounds = useMemo(() => sketchDisplayBounds(sketch), [sketch]);
  /**
   * How far the sheet may be zoomed either way, given this drawing on this canvas.
   *
   * One range for every way of zooming — wheel, +/− and pinch all pass their factor
   * through it — so none of them can leave the teacher somewhere the others refuse to go.
   * It moves with the drawing: the stop is «вписать» plus room (`SKETCH_ZOOM_ROOM`), and
   * «вписать» grows as the drawing does, so building outward opens the sheet outward too.
   */
  const scaleRange = useMemo(() => sketchScaleRange(
    displayBounds ? sketchFitFrame(displayBounds, stageSize) : SKETCH_OPENING_FRAME,
    stageSize,
  ), [displayBounds, stageSize]);
  /**
   * Whether each zoom button still has somewhere to go. A stop nobody can see reads as a
   * broken button — the page has no other cue that the sheet has stopped, an endless
   * identical grid looking the same at every scale — so the button that can no longer
   * move the sheet goes grey and says why in its tooltip.
   */
  const canZoomOut = !box || sketchZoomHasRoom(box, 1.25, stageSize, scaleRange);
  const canZoomIn = !box || sketchZoomHasRoom(box, 1 / 1.25, stageSize, scaleRange);
  const handleUnit = box ? gridUnitsPerPixel(box, stageSize) : 0;
  const handleHalf = handleUnit > 0 ? handleUnit * 6 : UNIT * 0.32;
  const handleRadius = handleUnit > 0 ? handleUnit * 7 : UNIT * 0.4;
  const handleGap = handleUnit > 0 ? handleUnit * 32 : UNIT * 2;

  /**
   * The circle a drag from `centre` out to `spot` describes: the two half-extents are read
   * off the two axes separately, so one gesture draws both shapes the page needs — a true
   * circle for a planimetry problem, and the flattened ellipse a textbook draws for the
   * base of a cone or a cylinder standing on the page.
   *
   * With «К опорным направлениям» on, a drag that came out nearly round is rounded to
   * exactly round, the same service the direction ladder does for a line that came out
   * nearly horizontal. It is the same kind of promise, and it is behind the same switch:
   * off, the ellipse stays exactly as it was drawn.
   *
   * Both ends of the drag are resolved placements — the centre when the press lands, the
   * rim on every move and again on release — so the two are measured against each other in
   * the same coordinates. Measuring a rounded centre against a raw pointer instead let the
   * two axes disagree by up to half a grid step each, which turned a drag traced square
   * into a visibly lopsided ellipse.
   */
  const circleFrom = (centre: Pt2, spot: Pt2): { cx: number; cy: number; rx: number; ry: number } => {
    let rx = Math.abs(spot[0] - centre[0]);
    let ry = Math.abs(spot[1] - centre[1]);
    if (props.anchorSnap && Math.abs(rx - ry) <= Math.max(rx, ry) * CIRCLE_ROUND_TOLERANCE) {
      rx = (rx + ry) / 2;
      ry = rx;
    }
    return { cx: centre[0], cy: centre[1], rx, ry };
  };

  /**
   * Where a placing gesture resolves right now — the single entry point `handleMove`
   * (preview) and `handleTap` (commit) both call, on the event each actually has, so the
   * two can never disagree (this module's own doc comment).
   */
  const resolvePlacement = (
    event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>,
  ): SketchSnapResult | null => {
    const raw = at(event);
    if (!raw) return null;
    if (mode === 'label') {
      // A label has no direction and no reuse — only the grid applies.
      return resolveDrawSnap({
        raw,
        start: null,
        points: [],
        lines: [],
        pointRadius: 0,
        options: { anchor: false, grid: props.gridSnap, gridStep },
      });
    }
    const startPoint = mode === 'draw' && props.lineStart ? byId.get(props.lineStart) : undefined;
    const start: Pt2 | null = startPoint ? [startPoint.x, startPoint.y] : null;
    return resolveDrawSnap({
      raw,
      start,
      points: sketch.points.map((point) => ({ id: point.id, at: [point.x, point.y] as Pt2 })),
      lines: lineRefs,
      circles: sketch.circles,
      prepared: preparedSnap,
      pointRadius: pickRadiusPx(event.pointerType) * unitsPerPixel(),
      options: { anchor: props.anchorSnap, grid: props.gridSnap, gridStep, alignReach },
    });
  };

  const pointAt = (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>): SketchPoint | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const pointer: Pt2 = [event.clientX, event.clientY];
    const radius = pickRadiusPx(event.pointerType);
    const modelPointer = at(event);
    const modelRadius = radius * unitsPerPixel();
    let nearest: { point: SketchPoint; distance: number } | null = null;
    // Two names can overlap where their points sit close together, and the pointer then
    // falls inside both boxes. Resolve that by the letter the teacher actually aimed at —
    // the one whose box the pointer is deepest inside — rather than by whichever happened
    // to come last in `points`, which is an order nothing on the paper shows.
    let nameHit: { point: SketchPoint; distance: number } | null = null;
    for (const point of sketch.points) {
      const screen = svgScreenPoint(svg, toSvg([point.x, point.y]));
      if (!screen) continue;
      const distance = Math.hypot(pointer[0] - screen[0], pointer[1] - screen[1]);
      if (distance <= radius && (!nearest || distance < nearest.distance)) nearest = { point, distance };
      const bounds = sketchPlacedTextBounds(
        [point.x + UNIT * 0.3, point.y + UNIT * 0.3],
        point.name,
        UNIT,
        'start',
        point.labelPlacement,
      );
      if (modelPointer && bounds && sketchTextTargetContains(modelPointer, bounds, modelRadius)) {
        const centre: Pt2 = [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2];
        const offset = Math.hypot(modelPointer[0] - centre[0], modelPointer[1] - centre[1]);
        if (!nameHit || offset < nameHit.distance) nameHit = { point, distance: offset };
      }
    }
    return nameHit?.point ?? nearest?.point ?? null;
  };

  const lineAt = (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>): SketchLine | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const pointer: Pt2 = [event.clientX, event.clientY];
    const radius = pickRadiusPx(event.pointerType);
    const modelPointer = at(event);
    const modelRadius = radius * unitsPerPixel();
    let nearest: { line: SketchLine; distance: number } | null = null;
    let captionHit: SketchLine | null = null;
    for (const line of sketch.lines) {
      const a = byId.get(line.a);
      const b = byId.get(line.b);
      if (!a || !b) continue;
      const [fromModel, toModel] = lineDisplayEnds([a.x, a.y], [b.x, b.y], line.kind ?? 'segment');
      const from = svgScreenPoint(svg, toSvg(fromModel));
      const to = svgScreenPoint(svg, toSvg(toModel));
      if (!from || !to) continue;
      const distance = screenSegmentDistance(pointer, from, to);
      if (distance <= radius && (!nearest || distance < nearest.distance)) nearest = { line, distance };
      const relationPaths = sketchLineRelationPaths(
        [a.x, a.y],
        [b.x, b.y],
        line,
        !!line.perpendicularTo && blobIds.has(line.perpendicularTo.blobId),
      );
      for (const path of sketchLineRelationPolylines(relationPaths)) {
        for (let index = 0; index + 1 < path.length; index += 1) {
          const markFrom = svgScreenPoint(svg, toSvg(path[index]));
          const markTo = svgScreenPoint(svg, toSvg(path[index + 1]));
          if (!markFrom || !markTo) continue;
          const markDistance = screenSegmentDistance(pointer, markFrom, markTo);
          if (markDistance <= radius && (!nearest || markDistance < nearest.distance)) {
            nearest = { line, distance: markDistance };
          }
        }
      }
      const captionBounds = line.caption ? sketchPlacedTextBounds(
        lineCaptionAnchor([a.x, a.y], [b.x, b.y]),
        line.caption,
        UNIT * 0.9,
        'middle',
        line.labelPlacement,
      ) : null;
      if (modelPointer && captionBounds
        && sketchTextTargetContains(modelPointer, captionBounds, modelRadius)) captionHit = line;
    }
    // Captions are painted after their line and can sit well away from its centreline.
    // Treating the visible text as part of the owner keeps the far edge selectable.
    return captionHit ?? nearest?.line ?? null;
  };

  /**
   * Пометка угла под указателем — попадание считается по самой дуге (или по квадратику), а
   * не по всему углу: `angleMarkHit`, в экранных точках, тем же радиусом, что и остальные
   * попадания. Пометка нарисована поверх линий, поэтому и в списке проверяется раньше них.
   */
  const angleAt = (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>): SketchAngle | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const pointer: Pt2 = [event.clientX, event.clientY];
    const radius = pickRadiusPx(event.pointerType);
    const perUnit = unitsPerPixel();
    if (perUnit <= 0) return null;
    const modelPointer = at(event);
    for (const angle of sketch.angles) {
      const vertex = byId.get(angle.vertex);
      const a = byId.get(angle.a);
      const b = byId.get(angle.b);
      if (!vertex || !a || !b) continue;
      const screen = (point: SketchPoint): Pt2 | null => {
        const spot = svgScreenPoint(svg, toSvg([point.x, point.y]));
        return spot ? [spot[0], spot[1]] : null;
      };
      const sv = screen(vertex);
      const sa = screen(a);
      const sb = screen(b);
      if (!sv || !sa || !sb) continue;
      if (modelPointer && angle.label && !angle.labelPlacement?.hidden) {
        const modelMark = angleMark(
          [vertex.x, vertex.y],
          [a.x, a.y],
          [b.x, b.y],
          UNIT * 1.1,
          { arcs: angle.arcs, square: angle.square },
        );
        const labelBounds = modelMark ? sketchPlacedTextBounds(
          modelMark.labelAt,
          angle.label,
          UNIT * 0.9,
          'middle',
          angle.labelPlacement,
        ) : null;
        if (labelBounds && sketchTextTargetContains(modelPointer, labelBounds, radius * perUnit)) return angle;
      }
      // Тот же радиус пометки, что и при отрисовке, переведённый в экранные точки: рисунок
      // и попадание должны говорить об одной и той же дуге.
      const markRadius = (UNIT * 1.1) / perUnit;
      if (angleMarkHit(sv, sa, sb, markRadius, { arcs: angle.arcs, square: angle.square }, pointer, radius)) {
        return angle;
      }
    }
    return null;
  };

  /** Ближайший карандашный штрих под указателем — по звеньям ломаной, как линия по своему отрезку. */
  const strokeAt = (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>): SketchStroke | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const pointer: Pt2 = [event.clientX, event.clientY];
    const radius = pickRadiusPx(event.pointerType);
    let nearest: { stroke: SketchStroke; distance: number } | null = null;
    for (const stroke of sketch.strokes) {
      const visiblePath = smoothOpenPoints(stroke.path);
      for (let index = 0; index < visiblePath.length - 1; index += 1) {
        const from = svgScreenPoint(svg, toSvg(visiblePath[index]));
        const to = svgScreenPoint(svg, toSvg(visiblePath[index + 1]));
        if (!from || !to) continue;
        const distance = screenSegmentDistance(pointer, from, to);
        if (distance <= radius && (!nearest || distance < nearest.distance)) nearest = { stroke, distance };
      }
    }
    return nearest?.stroke ?? null;
  };

  /**
   * Ближайшая окружность — по её очертанию, не по кругу внутри: окружность наброска это
   * линия, а не заливка, и щелчок в её середине должен доставаться тому, что там нарисовано.
   */
  const circleAt = (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>): SketchCircle | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const spot = at(event);
    if (!spot) return null;
    const radius = pickRadiusPx(event.pointerType) * unitsPerPixel();
    let nearest: { circle: SketchCircle; distance: number } | null = null;
    for (const circle of sketch.circles) {
      const distance = ellipseOutlineDistance(spot, circle);
      if (distance <= radius && (!nearest || distance < nearest.distance)) nearest = { circle, distance };
    }
    return nearest?.circle ?? null;
  };

  const labelAt = (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>): SketchLabel | null => {
    const pointer = at(event);
    if (!pointer) return null;
    const radius = pickRadiusPx(event.pointerType) * unitsPerPixel();
    let nearest: { label: SketchLabel; distance: number } | null = null;
    for (const label of sketch.labels) {
      const anchor: Pt2 = [label.x, label.y];
      const visibleBounds = label.text.trim() === ''
        ? sketchTextBounds([label.x + UNIT * 0.65, label.y], 'надпись…', UNIT * 0.85)
        : sketchTextBounds(anchor, label.text, UNIT * 0.95);
      const hitsText = pointInRect(pointer, expandedSketchRect(visibleBounds, radius));
      const hitsEmptyAnchor = label.text.trim() === ''
        && Math.hypot(pointer[0] - label.x, pointer[1] - label.y) <= UNIT * 0.42 + radius;
      if (!hitsText && !hitsEmptyAnchor) continue;
      const distance = Math.hypot(pointer[0] - label.x, pointer[1] - label.y);
      if (!nearest || distance < nearest.distance) nearest = { label, distance };
    }
    return nearest?.label ?? null;
  };

  /**
   * The smallest cloud containing the tap wins (`pickBlob`'s doc comment), not the last
   * one drawn: a small plane cut from a bigger one must stay reachable everywhere it
   * visibly sits on top of the bigger cloud, not just be permanently swallowed by it.
   */
  const blobAt = (
    spot: Pt2 | null,
    pointerType: Pick<PointerEvent, 'pointerType'>['pointerType'] = 'mouse',
  ): SketchBlob | null => {
    if (!spot) return null;
    const modelRadius = pickRadiusPx(pointerType) * unitsPerPixel();
    return pickBlobWithLabelTargets(spot, sketch.blobs, blobLabelTargets, modelRadius);
  };

  const areaAt = (spot: Pt2 | null) => {
    if (!spot) return null;
    for (let index = sketch.areas.length - 1; index >= 0; index -= 1) {
      const area = sketch.areas[index];
      const polygon = area.points.flatMap((id) => {
        const point = byId.get(id);
        return point ? [[point.x, point.y] as Pt2] : [];
      });
      if (polygon.length === area.points.length && insidePolygon(spot, polygon)) return area;
    }
    return null;
  };

  /** Что стоит под указателем — с тем же приоритетом, что и на остальных чертежах: точка, линия, облако, надпись. */
  const objectAt = (
    event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>,
  ): SketchSelection | null => {
    const point = pointAt(event);
    if (point) return { kind: 'point', id: point.id };
    const angle = angleAt(event);
    if (angle) return { kind: 'angle', id: angle.id };
    const line = lineAt(event);
    if (line) return { kind: 'line', id: line.id };
    const stroke = strokeAt(event);
    if (stroke) return { kind: 'stroke', id: stroke.id };
    const circle = circleAt(event);
    if (circle) return { kind: 'circle', id: circle.id };
    const label = labelAt(event);
    if (label) return { kind: 'label', id: label.id };
    const spot = at(event);
    const area = areaAt(spot);
    if (area) return { kind: 'area', id: area.id };
    const blob = blobAt(spot, event.pointerType);
    if (blob) return { kind: 'blob', id: blob.id };
    return null;
  };

  const isSelected = (candidate: SketchSelection): boolean =>
    selections.some((item) => item.kind === candidate.kind && item.id === candidate.id);

  const transformHandleAt = (
    event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>,
  ): TransformPayload | null => {
    if (selections.length !== 1) return null;
    const selected = selections[0];
    const spot = at(event);
    const svg = svgRef.current;
    if (!spot || !svg) return null;
    const radius = pickRadiusPx(event.pointerType) + 4;
    const hit = (point: Pt2): boolean => {
      const screen = svgScreenPoint(svg, toSvg(point));
      return !!screen && Math.hypot(event.clientX - screen[0], event.clientY - screen[1]) <= radius;
    };
    if (selected.kind === 'circle') {
      const circle = sketch.circles.find((item) => item.id === selected.id);
      if (!circle) return null;
      const centre: Pt2 = [circle.cx, circle.cy];
      const x = rotateAround([circle.cx + circle.rx, circle.cy], centre, circle.rotation ?? 0);
      const y = rotateAround([circle.cx, circle.cy + circle.ry], centre, circle.rotation ?? 0);
      const rotate = rotateAround([circle.cx, circle.cy + circle.ry + handleGap], centre, circle.rotation ?? 0);
      if (hit(rotate)) return { kind: 'circle-rotate', circle, start: spot };
      if (hit(x)) return { kind: 'circle-x', circle, start: spot };
      if (hit(y)) return { kind: 'circle-y', circle, start: spot };
    }
    if (selected.kind === 'blob') {
      const blob = sketch.blobs.find((item) => item.id === selected.id);
      const frame = blob ? sketchBlobFrame(blob) : null;
      if (!blob || !frame) return null;
      const handles = blobHandleGeometry(frame, handleGap);
      if (hit(handles.rotate)) return { kind: 'blob-rotate', blob, start: spot, frame };
      if (hit(handles.resize)) return { kind: 'blob-resize', blob, start: spot, frame };
    }
    return null;
  };

  /** Every object whose model-space bounds touch a drag rectangle, for board marquee selection. */
  const objectsInRect = (one: Pt2, two: Pt2): SketchSelection[] => {
    const area = rectFromPoints(one, two);
    const picked: SketchSelection[] = [];
    for (const point of sketch.points) {
      const nameBounds = sketchPlacedTextBounds(
        [point.x + UNIT * 0.3, point.y + UNIT * 0.3],
        point.name,
        UNIT,
        'start',
        point.labelPlacement,
      );
      if (pointInRect([point.x, point.y], area) || (nameBounds && sketchRectsIntersect(area, nameBounds))) {
        picked.push({ kind: 'point', id: point.id });
      }
    }
    for (const line of sketch.lines) {
      const a = byId.get(line.a);
      const b = byId.get(line.b);
      if (a && b) {
        const [from, to] = lineDisplayEnds([a.x, a.y], [b.x, b.y], line.kind ?? 'segment');
        const captionBounds = line.caption ? sketchPlacedTextBounds(
          lineCaptionAnchor([a.x, a.y], [b.x, b.y]),
          line.caption,
          UNIT * 0.9,
          'middle',
          line.labelPlacement,
        ) : null;
        const hitsCaption = captionBounds ? sketchRectsIntersect(area, captionBounds) : false;
        const relationPaths = sketchLineRelationPaths(
          [a.x, a.y],
          [b.x, b.y],
          line,
          !!line.perpendicularTo && blobIds.has(line.perpendicularTo.blobId),
        );
        const hitsRelation = sketchLineRelationPolylines(relationPaths)
          .some((path) => polylineIntersectsRect(path, area));
        if (segmentIntersectsRect(from, to, area) || hitsCaption || hitsRelation) {
          picked.push({ kind: 'line', id: line.id });
        }
      }
    }
    // A moved plane label is foreground ink, just like it is for direct pointer picking.
    // If a narrow marquee reaches that label while lying over another cloud, selecting
    // the background cloud as well would make the label owner's inspector unreachable.
    // Prefer the exterior-label owners for the cloud layer; points, lines and other
    // genuinely intersected object kinds still retain the usual group-selection rules.
    const foregroundBlobLabels = new Set(blobLabelTargets
      .filter((target) => target.exterior && sketchRectsIntersect(area, target.bounds))
      .map((target) => target.blob.id));
    for (const blob of sketch.blobs) {
      const target = blobLabelTargets.find((candidate) => candidate.blob.id === blob.id);
      const hitsLabel = !!(target && sketchRectsIntersect(area, target.bounds));
      if (foregroundBlobLabels.size > 0
        ? foregroundBlobLabels.has(blob.id)
        : smoothClosedIntersectsRect(blob.path, area) || hitsLabel) {
        picked.push({ kind: 'blob', id: blob.id });
      }
    }
    for (const label of sketch.labels) {
      const bounds = label.text.trim() === ''
        ? sketchTextBounds([label.x + UNIT * 0.65, label.y], 'надпись…', UNIT * 0.85)
        : sketchTextBounds([label.x, label.y], label.text, UNIT * 0.95);
      if (pointInRect([label.x, label.y], area) || sketchRectsIntersect(area, bounds)) {
        picked.push({ kind: 'label', id: label.id });
      }
    }
    for (const stroke of sketch.strokes) if (smoothOpenIntersectsRect(stroke.path, area)) picked.push({ kind: 'stroke', id: stroke.id });
    for (const circle of sketch.circles) {
      if (ellipseOutlineIntersectsRect(circle, area)) picked.push({ kind: 'circle', id: circle.id });
    }
    for (const angle of sketch.angles) {
      const vertex = byId.get(angle.vertex);
      const a = byId.get(angle.a);
      const b = byId.get(angle.b);
      if (vertex && a && b) {
        const mark = angleMark(
          [vertex.x, vertex.y],
          [a.x, a.y],
          [b.x, b.y],
          UNIT * 1.1,
          { arcs: angle.arcs, square: angle.square },
        );
        const labelBounds = mark && angle.label ? sketchPlacedTextBounds(
          mark.labelAt,
          angle.label,
          UNIT * 0.9,
          'middle',
          angle.labelPlacement,
        ) : null;
        const hitsLabel = !!(labelBounds && sketchRectsIntersect(area, labelBounds));
        if (hitsLabel || angleMarkIntersectsRect(
          [vertex.x, vertex.y],
          [a.x, a.y],
          [b.x, b.y],
          UNIT * 1.1,
          { arcs: angle.arcs, square: angle.square },
          area,
        )) picked.push({ kind: 'angle', id: angle.id });
      }
    }
    for (const areaObject of sketch.areas) {
      const polygon = areaObject.points.flatMap((id) => {
        const point = byId.get(id);
        return point ? [[point.x, point.y] as Pt2] : [];
      });
      if (polygon.length === areaObject.points.length && polygonIntersectsRect(polygon, area)) {
        picked.push({ kind: 'area', id: areaObject.id });
      }
    }
    return picked;
  };

  const handleTap = (
    event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType' | 'shiftKey' | 'ctrlKey' | 'metaKey'>,
  ): void => {
    if (mode === 'select') {
      const picked = objectAt(event);
      const additive = multiSelect || event.shiftKey || event.ctrlKey || event.metaKey;
      if (picked) props.onSelect(picked, additive);
      else if (!additive) props.onSelect(null);
      return;
    }
    if (mode === 'angle') {
      // An angle mark is written in terms of three points that already exist, so this tool
      // never creates one: a tap on empty canvas has nothing to mark and does nothing. The
      // running hint in the message bar says which of the three taps comes next.
      const point = pointAt(event);
      if (point) props.dispatch({ type: 'sketch-angle-pick', id: point.id });
      return;
    }
    if (mode === 'points') {
      const placement = resolvePlacement(event);
      if (!placement) return;
      props.dispatch({ type: 'add-sketch-point', x: placement.point[0], y: placement.point[1] });
      return;
    }
    if (mode === 'draw') {
      const placement = resolvePlacement(event);
      if (!placement) return;
      // Landing on an existing point reuses it, exactly like a tap that used to hit it by
      // pixel radius alone — `resolveDrawSnap`'s own "existing point" candidate now makes
      // that decision, with a live preview beforehand instead of a silent pixel test.
      if (placement.kind === 'point' && placement.pointId) {
        props.dispatch({ type: 'sketch-draw-point', id: placement.pointId });
      } else {
        props.dispatch({ type: 'sketch-draw-at', x: placement.point[0], y: placement.point[1] });
      }
      return;
    }
    if (mode === 'label') {
      const placement = resolvePlacement(event);
      if (!placement) return;
      // A label is nothing but its text: unlike a point or a cloud (auto-named, visible
      // on its own), an empty label is meaningless until the teacher types into it. So
      // placing one also selects it right away — the id it will get is computed here,
      // deterministically, from the very `sketch` this dispatch is about to act on
      // (`nextSketchLabelId`'s doc comment) — landing the left column straight on its
      // «Текст» field instead of leaving the teacher to hunt for a barely-visible dot in
      // «Выбрать» mode. `SketchInspector` focuses that field itself once it is open, and
      // `onRevealInspector` below is what makes sure it is.
      props.dispatch({ type: 'add-sketch-label', x: placement.point[0], y: placement.point[1] });
      props.onSelect({ kind: 'label', id: nextSketchLabelId(sketch) });
      // An empty label is nothing until it is typed into, so the field must be reachable
      // the moment it is placed — including when the column holding it is collapsed, where
      // focus alone would land on a hidden input and the keystrokes would go to the canvas.
      props.onRevealInspector?.();
    }
  };

  const handleMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch' && activeTouches.current.has(event.pointerId)) {
      activeTouches.current.set(event.pointerId, [event.clientX, event.clientY]);
      const heldPinch = pinch.current;
      const rect = svgRef.current?.getBoundingClientRect();
      const touches = [...activeTouches.current.values()];
      if (heldPinch && rect && touches.length >= 2) {
        const midpoint: Pt2 = [(touches[0][0] + touches[1][0]) / 2, (touches[0][1] + touches[1][1]) / 2];
        const distance = Math.max(8, Math.hypot(touches[1][0] - touches[0][0], touches[1][1] - touches[0][1]));
        // The pinch scales the frame it started from, so its factor is bounded against
        // that same frame — one gesture cannot walk past the stop by accumulating steps.
        const factor = allowedSketchZoomFactor(
          heldPinch.box,
          heldPinch.distance / distance,
          rect,
          scaleRange,
        );
        setBox(scaleSketchFrameAt(
          heldPinch.box,
          factor,
          heldPinch.anchor,
          { x: midpoint[0] - rect.left, y: midpoint[1] - rect.top },
          rect,
        ));
        return;
      }
    }
    if (transformDrag.current) {
      const held = transformDrag.current;
      const move = advanceGesture(held, event, 'drag');
      if (move.kind === 'below-slop') return;
      const spot = at(event);
      if (!spot) return;
      if (move.kind === 'started') {
        const target: SketchDragTarget = 'circle' in held.payload
          ? { kind: 'circle', id: held.payload.circle.id }
          : { kind: 'blob', id: held.payload.blob.id };
        props.dispatch({ type: 'sketch-drag-start', target });
      }
      if (held.payload.kind.startsWith('circle')) {
        const payload = held.payload as Extract<TransformPayload, { kind: 'circle-x' | 'circle-y' | 'circle-rotate' }>;
        const circle = payload.circle;
        const centre: Pt2 = [circle.cx, circle.cy];
        if (payload.kind === 'circle-rotate') {
          const rotation = Math.atan2(spot[1] - circle.cy, spot[0] - circle.cx) * 180 / Math.PI - 90;
          props.dispatch({
            type: 'sketch-circle-transform-move',
            id: circle.id,
            geometry: { ...circle, rotation },
          });
        } else {
          const local = rotateAround(spot, centre, -(circle.rotation ?? 0));
          props.dispatch({
            type: 'sketch-circle-transform-move',
            id: circle.id,
            geometry: {
              ...circle,
              rx: payload.kind === 'circle-x' ? Math.abs(local[0] - circle.cx) : circle.rx,
              ry: payload.kind === 'circle-y' ? Math.abs(local[1] - circle.cy) : circle.ry,
            },
          });
        }
      } else {
        const payload = held.payload as Extract<TransformPayload, { kind: 'blob-resize' | 'blob-rotate' }>;
        const { frame, blob } = payload;
        let target: SketchBlobFrame;
        if (payload.kind === 'blob-resize') {
          const anchor = blobHandleGeometry(frame, handleGap).anchor;
          const localPointer = rotateAround(spot, anchor, -frame.rotation);
          const width = Math.max(UNIT, localPointer[0] - anchor[0]);
          const height = Math.max(UNIT, anchor[1] - localPointer[1]);
          const centreOffset = rotateAround(
            [anchor[0] + width / 2, anchor[1] - height / 2],
            anchor,
            frame.rotation,
          );
          target = {
            cx: centreOffset[0],
            cy: centreOffset[1],
            width,
            height,
            rotation: frame.rotation,
          };
        } else {
          const centre: Pt2 = [frame.cx, frame.cy];
          const start = Math.atan2(payload.start[1] - centre[1], payload.start[0] - centre[0]);
          const current = Math.atan2(spot[1] - centre[1], spot[0] - centre[0]);
          const delta = (current - start) * 180 / Math.PI;
          target = { ...frame, rotation: frame.rotation + delta };
        }
        const path = sketchBlobPathInFrame(blob, target);
        if (path) props.dispatch({ type: 'sketch-blob-reshape-move', id: blob.id, path, rotation: target.rotation });
      }
      return;
    }
    if (objectDrag.current) {
      const held = objectDrag.current;
      const move = advanceGesture(held.session, event, 'drag');
      if (move.kind === 'below-slop') return;
      const spot = at(event);
      if (!spot) return;
      if (move.kind === 'started') {
        // The threshold-crossing frame itself carries no delta — same guarantee the pan
        // gesture gets from `advanceGesture` (see its doc comment): otherwise the object
        // would jump by exactly the slop distance the instant a drag is recognised.
        props.dispatch({ type: 'sketch-drag-start', target: held.session.payload });
        held.last = spot;
        return;
      }
      const dx = spot[0] - held.last[0];
      const dy = spot[1] - held.last[1];
      held.last = spot;
      props.dispatch({ type: 'sketch-drag-move', target: held.session.payload, dx, dy });
      return;
    }
    if (blobDraw.current) {
      const move = advanceGesture(blobDraw.current, event, 'drag');
      if (move.kind === 'below-slop') return;
      const spot = at(event);
      if (spot) setBlobPreview({ start: blobDraw.current.payload, end: spot });
      return;
    }
    if (pencilDraw.current) {
      // Every move is kept, however small: the trail is what the teacher drew, and it is
      // thinned once, on release, where the whole shape is known (`simplifyStroke`).
      // Thinning as it goes would decide about a point before seeing what follows it.
      const spot = at(event);
      if (!spot) return;
      pencilDraw.current.trail.push(spot);
      setStrokePreview([...pencilDraw.current.trail]);
      return;
    }
    if (circleDraw.current) {
      const move = advanceGesture(circleDraw.current, event, 'drag');
      if (move.kind === 'below-slop') return;
      // The rim resolves through the same snap the centre did, so a circle can be drawn
      // *through* an existing point, and so both half-extents come out as whole grid steps
      // rather than as the raw pixel distance from a centre that has since been rounded.
      const rim = resolvePlacement(event);
      if (rim) {
        setPreview(rim);
        setCirclePreview(circleFrom(circleDraw.current.payload, rim.point as Pt2));
      }
      return;
    }
    if (placeDraw.current) {
      // No slop gating and no pan fallback — every move while the press lasts updates the
      // live preview (this is the only chance a touch gesture gets to show one at all;
      // see `placeDraw`'s own doc comment).
      setPreview(resolvePlacement(event));
      return;
    }
    if (marqueeDrag.current) {
      const move = advanceGesture(marqueeDrag.current, event, 'drag');
      if (move.kind === 'below-slop') return;
      const spot = at(event);
      if (spot) setMarqueePreview({ start: marqueeDrag.current.payload, end: spot });
      return;
    }
    const held = panDrag.current;
    if (held) {
      const move = advanceGesture(held, event, 'click');
      if (move.kind === 'below-slop') return;
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return;
      setBox(panSketchFrame(held.payload, { x: move.dx, y: move.dy }, rect));
      return;
    }
    setPreview(placing ? resolvePlacement(event) : null);
  };

  const handleUp = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') {
      const wasPinching = pinch.current !== null;
      activeTouches.current.delete(event.pointerId);
      if (wasPinching) {
        activeTouches.current.clear();
        pinch.current = null;
        return;
      }
    }
    if (transformDrag.current) {
      const held = transformDrag.current;
      transformDrag.current = null;
      if (held.phase === 'moving') props.dispatch({ type: 'sketch-drag-end' });
      return;
    }
    if (objectDrag.current) {
      const held = objectDrag.current;
      objectDrag.current = null;
      if (held.session.phase === 'moving') props.dispatch({ type: 'sketch-drag-end' });
      else handleTap(event);
      return;
    }
    if (blobDraw.current) {
      const held = blobDraw.current;
      blobDraw.current = null;
      setBlobPreview(null);
      if (isTap(held, event)) return;
      const spot = at(event);
      if (spot) {
        const path = cloudPath(held.payload, spot);
        // Select the object we are about to add. Besides making the just-drawn plane's
        // label immediately editable, predicting through the model keeps this exact even
        // when ids contain gaps after Undo/delete.
        const prediction = addSketchBlob(sketch, path);
        props.dispatch({ type: 'add-sketch-blob', path });
        props.onSelect({ kind: 'blob', id: prediction.id });
        // Same promise as a freshly placed label: the caption field is focused on arrival,
        // which is worth nothing while the column that holds it is collapsed.
        props.onRevealInspector?.();
      }
      return;
    }
    if (pencilDraw.current) {
      const held = pencilDraw.current;
      pencilDraw.current = null;
      setStrokePreview(null);
      const spot = at(event);
      if (spot) held.trail.push(spot);
      // A tap draws nothing, the same answer «Облако плоскости» and «Окружность» already
      // give — but the pencil cannot ask it the way they do. `isTap` measures start to
      // release, and a freehand loop ends where it began, so that test would throw away a
      // hand-drawn circle. `simplifyStroke` weighs the trail it actually travelled instead.
      const path = simplifyStroke(held.trail, unitsPerPixel(), gestureSlop(event.pointerType, 'click'));
      if (path) props.dispatch({ type: 'add-sketch-stroke', path });
      return;
    }
    if (circleDraw.current) {
      const held = circleDraw.current;
      circleDraw.current = null;
      setCirclePreview(null);
      setPreview(null);
      if (isTap(held, event)) return;
      const rim = resolvePlacement(event);
      if (!rim) return;
      props.dispatch({ type: 'add-sketch-circle', ...circleFrom(held.payload, rim.point as Pt2) });
      return;
    }
    if (placeDraw.current) {
      // Always commits at the resolved final position, tap or drag alike: unlike a blob
      // (meaningless at zero size, so a tap there cancels it), a single decisive tap is
      // the ordinary, common way to place a point at all.
      placeDraw.current = null;
      handleTap(event);
      setPreview(null);
      return;
    }
    if (marqueeDrag.current) {
      const held = marqueeDrag.current;
      marqueeDrag.current = null;
      setMarqueePreview(null);
      if (isTap(held, event)) {
        handleTap(event);
        return;
      }
      const spot = at(event);
      if (!spot) return;
      const picked = objectsInRect(held.payload, spot);
      const additive = multiSelect || event.shiftKey || event.ctrlKey || event.metaKey;
      const next = additive
        ? [...selections, ...picked.filter((candidate) => !isSelected(candidate))]
        : picked;
      if (props.onSelectionsChange) props.onSelectionsChange(next);
      else props.onSelect(next[0] ?? null);
      return;
    }
    const held = panDrag.current;
    panDrag.current = null;
    const wasPanOnly = panOnly.current;
    panOnly.current = false;
    if (!held || wasPanOnly || !isTap(held, event)) return;
    handleTap(event);
  };

  /**
   * Everything in flight, dropped: the two ways a gesture can end without a release
   * (`pointercancel`, and losing the capture) mean exactly the same thing here, and used to
   * say it twice in two copies that had to be kept in step by hand.
   */
  const abandonGesture = (): void => {
    if (objectDrag.current || transformDrag.current) props.dispatch({ type: 'sketch-drag-cancel' });
    objectDrag.current = null;
    transformDrag.current = null;
    marqueeDrag.current = null;
    blobDraw.current = null;
    pencilDraw.current = null;
    circleDraw.current = null;
    placeDraw.current = null;
    panDrag.current = null;
    panOnly.current = false;
    setBlobPreview(null);
    setStrokePreview(null);
    setCirclePreview(null);
    setMarqueePreview(null);
    setPreview(null);
    activeTouches.current.clear();
    pinch.current = null;
  };

  // Escape belongs to the in-flight gesture before it belongs to selection or the active
  // tool. External transaction endings (toolbar Undo or keyboard Delete in `App`) also
  // clear the local capture refs so a late pointermove cannot resurrect a cancelled drag.
  useEffect(() => {
    const keyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      if (!objectDrag.current && !transformDrag.current) return;
      event.preventDefault();
      abandonGesture();
    };
    window.addEventListener('keydown', keyDown);
    return () => window.removeEventListener('keydown', keyDown);
  });
  useEffect(() => {
    if (!props.dragging && (objectDrag.current || transformDrag.current)) abandonGesture();
  }, [props.dragging]);

  useNativePointerStream(svgRef, true, {
    down: (event) => {
      if (!box || !svgRef.current) return;
      if (event.pointerType === 'touch' || event.pointerType === 'pen' || event.pointerType === 'mouse') {
        setLastPointerType(event.pointerType);
      }
      capturePointer(svgRef.current, event);
      if (event.pointerType === 'touch') {
        activeTouches.current.set(event.pointerId, [event.clientX, event.clientY]);
        const touchEntries = [...activeTouches.current.entries()];
        const touches = touchEntries.map(([, point]) => point);
        if (touchEntries.length >= 2) {
          abandonGesture();
          for (const [id, point] of touchEntries) activeTouches.current.set(id, point);
          const rect = svgRef.current.getBoundingClientRect();
          const midpoint: Pt2 = [(touches[0][0] + touches[1][0]) / 2, (touches[0][1] + touches[1][1]) / 2];
          const distance = Math.max(8, Math.hypot(touches[1][0] - touches[0][0], touches[1][1] - touches[0][1]));
          const anchor = screenPointInSketch(
            box,
            rect,
            { x: midpoint[0] - rect.left, y: midpoint[1] - rect.top },
          );
          if (!anchor) return;
          pinch.current = {
            box,
            midpoint,
            distance,
            anchor: [anchor[0], anchor[1]],
          };
          return;
        }
      }
      // «Обзор» is the hand: the whole left gesture goes to the sheet, nothing is placed and
      // nothing is selected. The middle button does the same under any tool.
      const forcePan = event.button === 1 || (event.button === 0 && mode === 'pan');
      if (forcePan) {
        panOnly.current = true;
        panDrag.current = beginGesture(event, box);
        return;
      }
      if (event.button !== 0) return;
      if (props.relationPick) {
        const blob = blobAt(at(event), event.pointerType);
        if (blob) props.onRelationBlobPick?.(blob.id);
        return;
      }
      if (mode === 'select') {
        const handle = transformHandleAt(event);
        if (handle) {
          transformDrag.current = beginGesture(event, handle);
          return;
        }
        // A rectangle must also be reachable when its natural starting point lies over
        // a large plane/cloud. Shift is the standard temporary mouse modifier; the
        // persistent «Несколько» switch provides the same gesture for touch and pen.
        // A modifier tap still falls through to `handleTap` on release and therefore
        // keeps the existing additive-click contract.
        if (multiSelect || event.shiftKey) {
          const spot = at(event);
          if (spot) marqueeDrag.current = beginGesture(event, spot);
          return;
        }
        const picked = objectAt(event);
        const additive = multiSelect || event.shiftKey || event.ctrlKey || event.metaKey;
        if (picked && (!additive || isSelected(picked))) {
          if (!isSelected(picked)) props.onSelect(picked);
          const refs = isSelected(picked) && selections.length > 0 ? selections : [picked];
          const spot = at(event);
          if (spot) objectDrag.current = { session: beginGesture(event, { kind: 'objects', refs }), last: spot };
          return;
        }
        if (picked) {
          panDrag.current = beginGesture(event, box);
          return;
        }
        const spot = at(event);
        if (spot) marqueeDrag.current = beginGesture(event, spot);
        return;
      }
      if (mode === 'blob') {
        const spot = at(event);
        if (spot) {
          blobDraw.current = beginGesture(event, spot);
          return;
        }
      } else if (mode === 'pencil') {
        const spot = at(event);
        if (spot) {
          pencilDraw.current = { session: beginGesture(event, null), trail: [spot] };
          setStrokePreview([spot]);
          return;
        }
      } else if (mode === 'circle') {
        // The centre is placed like any other spot — on a point, on a line, on the grid —
        // so a circle can be centred exactly on something rather than near it.
        const placement = resolvePlacement(event);
        if (placement) {
          circleDraw.current = beginGesture(event, [placement.point[0], placement.point[1]]);
          setPreview(placement);
          return;
        }
      } else if (placing) {
        placeDraw.current = beginGesture(event, null);
        setPreview(resolvePlacement(event));
        return;
      }
      panDrag.current = beginGesture(event, box);
    },
    move: handleMove,
    up: handleUp,
    cancel: abandonGesture,
    lostCapture: abandonGesture,
    leave: () => setPreview(null),
  });

  const zoom = (factor: number, around?: Pt2): void => {
    setBox((current) => {
      if (!current) return current;
      const allowed = allowedSketchZoomFactor(current, factor, stageSize, scaleRange);
      if (allowed === 1) return current;
      const center = around ?? [current.x + current.w / 2, current.y + current.h / 2];
      const w = current.w * allowed;
      const h = current.h * allowed;
      return {
        x: center[0] - ((center[0] - current.x) * w) / current.w,
        y: center[1] - ((center[1] - current.y) * h) / current.h,
        w,
        h,
      };
    });
  };

  /**
   * «Вписать» считает по текущему содержимому наброска, а не по кадру, взятому при
   * монтировании. Тот же `sketchFitFrame`, из которого берётся предел отдаления
   * (`scaleRange` выше), поэтому «вписать» по построению не может выйти за него.
   */
  const fitToSketch = (): void => {
    const svg = svgRef.current;
    const stage = svg?.getBoundingClientRect();
    if (!svg || !stage || stage.width <= 1 || stage.height <= 1) {
      fit();
      return;
    }
    if (!displayBounds) {
      setBox(SKETCH_OPENING_FRAME);
      return;
    }
    setBox(sketchFitFrame(displayBounds, stage));
  };

  const startPoint = mode === 'draw' && props.lineStart ? byId.get(props.lineStart) : undefined;
  const guides = preview?.guides ?? [];
  // A `sourceLineId` guide (a direction lock, `'extension'`/`'parallel'`) and a
  // `sourcePointId` guide (an alignment, `'align'` or a direction composed with one) can now
  // both be present at once — `resolveDrawSnap`'s own doc comment on composition — so these
  // two lookups are independent, not mutually exclusive: a composed result highlights the
  // drawn line AND the aligned point together, exactly the "two things explain this" cue a
  // teacher needs to trust that both locks actually engaged.
  // Two guides can now name two *different* lines at once — the crossing of two drawn
  // lines — so every named line is highlighted, not the first one found.
  const sourceLines = guides
    .map((g) => (g.sourceLineId ? sketch.lines.find((line) => line.id === g.sourceLineId) : undefined))
    .map((line) => (line ? { id: line.id, a: byId.get(line.a), b: byId.get(line.b) } : undefined))
    .filter((line): line is { id: string; a: SketchPoint; b: SketchPoint } => !!line?.a && !!line.b);
  const gridSpan = visibleFrame ? paddedGridFrame(visibleFrame, gridStep) : null;
  const grid = gridSpan ? gridLines(gridSpan, gridStep) : null;
  const anglePicks = props.anglePicks
    .map((id) => byId.get(id))
    .filter((point): point is SketchPoint => point !== undefined);
  const alignSourcePoints = guides
    .filter((g) => g.sourcePointId)
    .map((g) => byId.get(g.sourcePointId as string))
    .filter((point): point is SketchPoint => point !== undefined);
  const previewPoint = preview?.point;
  const selectedCircle = selections.length === 1 && selections[0].kind === 'circle'
    ? sketch.circles.find((circle) => circle.id === selections[0].id)
    : undefined;
  const circleHandles = selectedCircle ? (() => {
    const centre: Pt2 = [selectedCircle.cx, selectedCircle.cy];
    return {
      centre,
      x: rotateAround([selectedCircle.cx + selectedCircle.rx, selectedCircle.cy], centre, selectedCircle.rotation ?? 0),
      y: rotateAround([selectedCircle.cx, selectedCircle.cy + selectedCircle.ry], centre, selectedCircle.rotation ?? 0),
      rotate: rotateAround([selectedCircle.cx, selectedCircle.cy + selectedCircle.ry + handleGap], centre, selectedCircle.rotation ?? 0),
    };
  })() : null;
  const selectedBlob = selections.length === 1 && selections[0].kind === 'blob'
    ? sketch.blobs.find((blob) => blob.id === selections[0].id)
    : undefined;
  const selectedBlobFrame = selectedBlob ? sketchBlobFrame(selectedBlob) : null;
  const blobHandles = selectedBlobFrame ? blobHandleGeometry(selectedBlobFrame, handleGap) : null;
  const selectedLine = selections.length === 1 && selections[0].kind === 'line'
    ? sketch.lines.find((line) => line.id === selections[0].id)
    : undefined;
  const selectedAngle = selections.length === 1 && selections[0].kind === 'angle'
    ? sketch.angles.find((angle) => angle.id === selections[0].id)
    : undefined;
  const selectedArea = selections.length === 1 && selections[0].kind === 'area'
    ? sketch.areas.find((area) => area.id === selections[0].id)
    : undefined;
  const duplicateSelected = (): void => {
    const prediction = duplicateSketchObjects(sketch, selections);
    props.dispatch({ type: 'duplicate-sketch-objects', refs: selections });
    props.onSelectionsChange?.(prediction.refs);
  };
  const relationSelectionCount = props.relationPick?.kind === 'occlusion'
    ? props.relationPick.blobIds.length
    : props.relationPick?.blobId ? 1 : 0;
  const relationBlobLabels = sketch.blobs.map((blob, index) => (
    `Плоскость ${blob.label.trim() || `без подписи ${index + 1}`}`
  ));
  const relationBlobAccessibleNames = ordinalAccessibleNames(relationBlobLabels);

  return (
    <div className="sketch-panel">
      <div className="flat-stage">
        <svg
          ref={svgRef}
          className={`sketch-svg${placing || mode === 'angle' ? ' sketch-svg--placing' : ''}${dragging ? ' sketch-svg--blob' : ''}${mode === 'pan' ? ' sketch-svg--panning' : ''}`}
          viewBox={box ? `${box.x} ${box.y} ${box.w} ${box.h}` : undefined}
          preserveAspectRatio="xMidYMid meet"
          role="graphics-document"
          tabIndex={0}
          aria-roledescription="условный чертёж"
          aria-label="Набросок: условный чертёж по образцу учебника. Управляется мышью или пальцем; не является точной геометрией."
          aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Delete"
          data-testid="sketch"
          onKeyDown={(event) => {
            if (props.dragging || mode !== 'select' || selections.length === 0) return;
            const direction = event.key === 'ArrowLeft' ? [-1, 0]
              : event.key === 'ArrowRight' ? [1, 0]
                : event.key === 'ArrowUp' ? [0, 1]
                  : event.key === 'ArrowDown' ? [0, -1]
                    : null;
            if (!direction) return;
            event.preventDefault();
            const amount = gridStep * (event.shiftKey ? 5 : 1);
            props.dispatch({
              type: 'nudge-sketch-objects',
              refs: selections,
              dx: direction[0] * amount,
              dy: direction[1] * amount,
            });
          }}
          onWheel={(event) => {
            event.preventDefault();
            const focus = at(event);
            zoom(event.deltaY > 0 ? 1.1 : 1 / 1.1, focus ? toSvg(focus) : undefined);
          }}
        >
          {/* Клетчатая бумага под чертежом — настоящая, в координатах чертежа: она едет и
              масштабируется вместе с ним, и её шаг — тот самый, к которому округляет
              «Привязка к сетке» (`ui/sketchGrid.ts`). */}
          {grid && gridSpan ? (
            <g
              className="sketch-grid"
              data-testid="sketch-grid"
              data-step={gridStep}
              // Бумага, а не чертёж: сетка не участвует в обмере «вписать» (`inkOf` в `flatFrame.ts`).
              data-ink="none"
              aria-hidden="true"
            >
              {grid.verticals.map((line) => (
                <line
                  key={`v${line.at}`}
                  className={line.major ? 'sketch-grid-line sketch-grid-line--major' : 'sketch-grid-line'}
                  x1={line.at}
                  y1={gridSpan.y}
                  x2={line.at}
                  y2={gridSpan.y + gridSpan.h}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {grid.horizontals.map((line) => (
                <line
                  key={`h${line.at}`}
                  className={line.major ? 'sketch-grid-line sketch-grid-line--major' : 'sketch-grid-line'}
                  x1={gridSpan.x}
                  y1={line.at}
                  x2={gridSpan.x + gridSpan.w}
                  y2={line.at}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </g>
          ) : null}

          {/* Облака-плоскости лежат в самом низу: на них можно поставить точки и линии сверху.
              Точки, линии, засечки и подписи рисует общий с превью пресетов `SketchArtwork`. */}
          <SketchArtwork
            sketch={sketch}
            selection={selection}
            selections={selections}
            relationBlobIds={props.relationPick?.kind === 'occlusion'
              ? props.relationPick.blobIds
              : props.relationPick?.blobId ? [props.relationPick.blobId] : []}
          />

          {mode === 'select' && selectedCircle && circleHandles ? (
            <g className="sketch-transform" data-testid="sketch-circle-handles">
              <line
                className="sketch-transform__stem"
                x1={toSvg(circleHandles.y)[0]}
                y1={toSvg(circleHandles.y)[1]}
                x2={toSvg(circleHandles.rotate)[0]}
                y2={toSvg(circleHandles.rotate)[1]}
                vectorEffect="non-scaling-stroke"
              />
              {[circleHandles.x, circleHandles.y].map((point, index) => (
                <rect
                  key={index}
                  className="sketch-transform__handle"
                  x={toSvg(point)[0] - handleHalf}
                  y={toSvg(point)[1] - handleHalf}
                  width={handleHalf * 2}
                  height={handleHalf * 2}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              <circle
                className="sketch-transform__handle sketch-transform__handle--rotate"
                cx={toSvg(circleHandles.rotate)[0]}
                cy={toSvg(circleHandles.rotate)[1]}
                r={handleRadius}
                vectorEffect="non-scaling-stroke"
              />
            </g>
          ) : null}

          {mode === 'select' && blobHandles ? (
            <g className="sketch-transform" data-testid="sketch-blob-handles">
              <polygon
                className="sketch-transform__box"
                points={blobHandles.corners.map((point) => toSvg(point).join(',')).join(' ')}
                vectorEffect="non-scaling-stroke"
              />
              <line
                className="sketch-transform__stem"
                x1={toSvg(blobHandles.top)[0]}
                y1={toSvg(blobHandles.top)[1]}
                x2={toSvg(blobHandles.rotate)[0]}
                y2={toSvg(blobHandles.rotate)[1]}
                vectorEffect="non-scaling-stroke"
              />
              <rect
                className="sketch-transform__handle"
                x={toSvg(blobHandles.resize)[0] - handleHalf}
                y={toSvg(blobHandles.resize)[1] - handleHalf}
                width={handleHalf * 2}
                height={handleHalf * 2}
                vectorEffect="non-scaling-stroke"
              />
              <circle
                className="sketch-transform__handle sketch-transform__handle--rotate"
                cx={toSvg(blobHandles.rotate)[0]}
                cy={toSvg(blobHandles.rotate)[1]}
                r={handleRadius}
                vectorEffect="non-scaling-stroke"
              />
            </g>
          ) : null}

          {marqueePreview ? (
            <rect
              className="sketch-marquee"
              data-testid="sketch-marquee"
              x={Math.min(marqueePreview.start[0], marqueePreview.end[0])}
              y={Math.min(-marqueePreview.start[1], -marqueePreview.end[1])}
              width={Math.abs(marqueePreview.end[0] - marqueePreview.start[0])}
              height={Math.abs(marqueePreview.end[1] - marqueePreview.start[1])}
              vectorEffect="non-scaling-stroke"
            />
          ) : null}

          {strokePreview && strokePreview.length > 1 ? (
            <path
              className="sketch-stroke sketch-stroke--preview"
              data-testid="sketch-stroke-preview"
              d={smoothOpenPathD(strokePreview.map(toSvg))}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ) : null}

          {circlePreview ? (
            <ellipse
              className="sketch-circle sketch-circle--preview"
              data-testid="sketch-circle-preview"
              cx={toSvg([circlePreview.cx, circlePreview.cy])[0]}
              cy={toSvg([circlePreview.cx, circlePreview.cy])[1]}
              rx={circlePreview.rx}
              ry={circlePreview.ry}
              vectorEffect="non-scaling-stroke"
            />
          ) : null}

          {blobPreview ? (
            <path
              className="sketch-blob sketch-blob--preview"
              data-testid="sketch-blob-preview"
              d={smoothClosedPathD(cloudPath(blobPreview.start, blobPreview.end).map(toSvg))}
              vectorEffect="non-scaling-stroke"
            />
          ) : null}

          {/* Что будет построено, видно до тапа, а не после: рубцовая линия следует за
              указателем от начатой точки, а замок направления показывает, куда именно она
              приляжет и что именно за это отвечает — направляющая, а на «продолжении» и
              «параллели» ещё и сама исходная линия, подсвеченная отдельно от остальных;
              на выравнивании — сама исходная точка, тем же приёмом. */}
          {sourceLines.map((line) => (
            <line
              key={line.id}
              className="sketch-guide-source"
              data-testid="sketch-guide-source"
              x1={toSvg([line.a.x, line.a.y])[0]}
              y1={toSvg([line.a.x, line.a.y])[1]}
              x2={toSvg([line.b.x, line.b.y])[0]}
              y2={toSvg([line.b.x, line.b.y])[1]}
              vectorEffect="non-scaling-stroke"
            />
          ))}

          {/* «Пометка угла» набирает три точки подряд, и без отметки уже выбранных
              учитель на третьем щелчке не помнит, какая из них была вершиной. */}
          {anglePicks.map((point, index) => (
            <circle
              key={point.id}
              className={`sketch-angle-pick${index === 0 ? ' sketch-angle-pick--vertex' : ''}`}
              data-testid="sketch-angle-pick"
              cx={toSvg([point.x, point.y])[0]}
              cy={toSvg([point.x, point.y])[1]}
              r={UNIT * (index === 0 ? 0.8 : 0.62)}
              vectorEffect="non-scaling-stroke"
            />
          ))}

          {alignSourcePoints.map((point) => (
            <circle
              key={point.id}
              className="sketch-align-source"
              data-testid="sketch-align-source"
              cx={toSvg([point.x, point.y])[0]}
              cy={toSvg([point.x, point.y])[1]}
              r={UNIT * 0.7}
              vectorEffect="non-scaling-stroke"
            />
          ))}

          {guides.map((guide, index) => (
            <line
              key={index}
              className="sketch-guide"
              data-testid="sketch-guide"
              x1={toSvg([guide.from[0], guide.from[1]])[0]}
              y1={toSvg([guide.from[0], guide.from[1]])[1]}
              x2={toSvg([guide.to[0], guide.to[1]])[0]}
              y2={toSvg([guide.to[0], guide.to[1]])[1]}
              vectorEffect="non-scaling-stroke"
            />
          ))}

          {startPoint && previewPoint ? (
            <line
              className="sketch-draw-preview"
              data-testid="sketch-draw-preview"
              x1={toSvg([startPoint.x, startPoint.y])[0]}
              y1={toSvg([startPoint.x, startPoint.y])[1]}
              x2={toSvg([previewPoint[0], previewPoint[1]])[0]}
              y2={toSvg([previewPoint[0], previewPoint[1]])[1]}
              vectorEffect="non-scaling-stroke"
            />
          ) : null}

          {preview && previewPoint ? (
            <circle
              className={`sketch-snap-marker sketch-snap-marker--${preview.kind}`}
              data-testid="sketch-snap-marker"
              data-snap-kind={preview.kind}
              cx={toSvg([previewPoint[0], previewPoint[1]])[0]}
              cy={toSvg([previewPoint[0], previewPoint[1]])[1]}
              r={preview.kind === 'point' ? UNIT * 0.42 : UNIT * 0.3}
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
        </svg>

        <div className="canvas-overlay canvas-overlay--top">
          <div className="overlay-group overlay-group--snap">
            {mode === 'select' ? (
              <Switch
                checked={multiSelect}
                onChange={setMultiSelect}
                label="Несколько"
                title="Добавляйте объекты тапами. В этом режиме рамку можно начать поверх объекта; мышью временно включить такую рамку можно с Shift."
              />
            ) : null}
            {mode === 'draw' && props.lineStart ? (
              <Button size="sm" onClick={() => props.dispatch({ type: 'cancel-sketch-line' })}>
                Завершить ломаную
              </Button>
            ) : null}
            {mode === 'draw' ? (
              <Segmented
                value={props.drawKind}
                onChange={props.onDrawKindChange}
                ariaLabel="Тип новой линии"
                options={[
                  { value: 'segment', label: 'Отрезок' },
                  { value: 'ray', label: 'Луч' },
                  { value: 'line', label: 'Прямая' },
                  { value: 'vector', label: 'Вектор' },
                ]}
              />
            ) : null}
            {mode === 'points' || mode === 'draw' || mode === 'circle' ? (
              <Switch
                checked={props.anchorSnap}
                onChange={props.onAnchorSnapChange}
                label="К опорным направлениям"
                title={
                  'Рисуемая линия притягивается к чистому углу от начальной точки (по сторонам света и '
                  + 'диагоналям), к направлению уже нарисованной линии — так линия выходит по-настоящему '
                  + 'параллельной ей — или к её продолжению. Направляющая и захваченная точка видны, пока '
                  + 'указатель ведёт линию, до самого тапа. Выключение возвращает линию на то место, куда '
                  + 'указывает палец или курсор, без подсказки. Для окружности этот же переключатель '
                  + 'выправляет почти круглый эллипс в ровную окружность.'
                }
              />
            ) : null}
            {placing || mode === 'circle' ? (
              <>
                <Switch
                  checked={props.gridSnap}
                  onChange={props.onGridSnapChange}
                  label="Привязка к сетке"
                  title={
                    'Новая точка встаёт на линии сетки, которые видно под чертежом: свободная — ровно '
                    + 'на их пересечение. Шаг сетки меняется с приближением — вдвое мельче или вдвое '
                    + 'крупнее, — поэтому точка, поставленная на крупном шаге, лежит на сетке и после '
                    + 'приближения. Вместе с «К опорным направлениям» обе привязки работают разом: '
                    + 'направление или выравнивание решает, куда идёт линия, а сетка — насколько далеко, '
                    + 'сдвигая точку вдоль пойманной прямой до ближайшей линии сетки. Действует и для '
                    + 'надписи: у неё нет направления, но есть место.'
                  }
                />
                {props.gridSnap ? (
                  <span className="overlay-note" data-testid="sketch-grid-step">шаг {gridStepLabel(gridStep)}</span>
                ) : null}
              </>
            ) : null}
          </div>
          <div className="overlay-group">
            <span className="overlay-note" title="Навигация не меняет инструмент: колесо масштабирует, средняя кнопка двигает лист, два пальца двигают и масштабируют. Лист двигает и отдельный инструмент «Обзор» в рельсе слева.">
              {lastPointerType === 'mouse'
                ? 'колесо — масштаб · средняя кнопка или «Обзор» — двигать лист'
                : 'два пальца — обзор и масштаб'}
            </span>
            <Button
              size="sm"
              onClick={() => zoom(1 / 1.25)}
              disabled={!canZoomIn}
              ariaLabel="Приблизить набросок"
              title={canZoomIn
                ? 'Приблизить'
                : 'Ближе некуда: на этом шаге сетка перестаёт дробиться вместе с чертежом'}
            >
              +
            </Button>
            <Button
              size="sm"
              onClick={() => zoom(1.25)}
              disabled={!canZoomOut}
              ariaLabel="Отдалить набросок"
              title={canZoomOut
                ? 'Отдалить'
                : 'Дальше некуда: виден весь чертёж и запас вокруг него. Отдалять сверх этого нечего — точки и подписи станут неразличимы'}
            >
              −
            </Button>
            <Button size="sm" onClick={fitToSketch} title="Показать набросок целиком">
              вписать
            </Button>
          </div>
        </div>

        {props.relationPick ? (
          <div className="canvas-overlay canvas-overlay--bottom sketch-relation-picker">
            <div
              className="overlay-group overlay-group--wrap sketch-relation-picker__panel"
              role="group"
              aria-label={props.relationPick.kind === 'occlusion'
                ? 'Плоскости, за которыми проходит линия'
                : 'Плоскость, которой перпендикулярна линия'}
              data-testid="sketch-relation-picker"
            >
              <fieldset className="sketch-relation-picker__choices">
                <legend>
                  {props.relationPick.kind === 'occlusion'
                    ? 'Выберите одну или несколько плоскостей'
                    : 'Выберите одну плоскость'}
                </legend>
                <div className="sketch-relation-picker__list">
                  {sketch.blobs.map((blob, index) => {
                    const checked = props.relationPick?.kind === 'occlusion'
                      ? props.relationPick.blobIds.includes(blob.id)
                      : props.relationPick?.blobId === blob.id;
                    return (
                      <label key={blob.id} className="sketch-relation-picker__choice">
                        <input
                          ref={index === 0 ? firstRelationChoiceRef : undefined}
                          type={props.relationPick?.kind === 'occlusion' ? 'checkbox' : 'radio'}
                          name={props.relationPick?.kind === 'perpendicular' ? `sketch-plane-${props.relationPick.lineId}` : undefined}
                          checked={checked}
                          aria-label={relationBlobAccessibleNames[index]}
                          onChange={() => props.onRelationBlobPick?.(blob.id)}
                        />
                        <span>{relationBlobAccessibleNames[index]}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              <span className="overlay-note" role="status" aria-live="polite" aria-atomic="true">
                {props.relationPick.kind === 'occlusion'
                  ? `Выбрано: ${relationSelectionCount}`
                  : relationSelectionCount > 0 ? 'Плоскость выбрана' : 'Плоскость не выбрана'}
              </span>
              <span className="sr-only">Плоскости можно также выбирать прямо на чертеже. Escape отменяет выбор.</span>
              <Button
                size="sm"
                variant="primary"
                disabled={props.relationPick.kind === 'perpendicular' && !props.relationPick.blobId}
                onClick={props.onRelationPickFinish}
              >
                Готово
              </Button>
              <Button size="sm" onClick={props.onRelationPickCancel}>Отмена</Button>
            </div>
          </div>
        ) : mode === 'select' && selections.length > 0 ? (
          <div className="canvas-overlay canvas-overlay--bottom sketch-quickbar" data-testid="sketch-quickbar">
            <div className="overlay-group overlay-group--wrap">
              {selectedLine ? (
                <>
                  <Select
                    value={selectedLine.kind ?? 'segment'}
                    onChange={(kind) => props.dispatch({ type: 'set-sketch-line-kind', id: selectedLine.id, kind })}
                    ariaLabel="Тип выбранной линии"
                    options={([
                      ['segment', 'Отрезок'],
                      ['ray', 'Луч'],
                      ['line', 'Прямая'],
                      ['vector', 'Вектор'],
                    ] as const).map(([value, label]) => {
                      const duplicate = setSketchLineKindIssue(sketch, selectedLine.id, value) === 'duplicate';
                      return {
                        value,
                        label: duplicate ? `${label} — уже есть` : label,
                        disabled: duplicate,
                      };
                    })}
                  />
                  <Button
                    size="sm"
                    active={!selectedLine.dashed}
                    onClick={() => props.dispatch({ type: 'set-sketch-line-dashed', id: selectedLine.id, value: false })}
                    ariaLabel="Сплошная линия"
                  >━</Button>
                  <Button
                    size="sm"
                    active={selectedLine.dashed}
                    onClick={() => props.dispatch({ type: 'set-sketch-line-dashed', id: selectedLine.id, value: true })}
                    ariaLabel="Вся линия скрытая"
                  >┄</Button>
                  {(selectedLine.kind === 'ray' || selectedLine.kind === 'vector') ? (
                    <Button
                      size="sm"
                      disabled={reverseSketchLineIssue(sketch, selectedLine.id) === 'duplicate'}
                      title={reverseSketchLineIssue(sketch, selectedLine.id) === 'duplicate'
                        ? 'Обратное направление уже занято другой линией того же типа.'
                        : 'Поменять начало и конец направленной линии местами.'}
                      onClick={() => props.dispatch({ type: 'reverse-sketch-line', id: selectedLine.id })}
                    >Развернуть направление</Button>
                  ) : null}
                </>
              ) : null}
              {selectedCircle ? (
                <>
                  <span className="overlay-note">Контур</span>
                  {([
                    ['solid', '○', 'Сплошной контур'],
                    ['dashed', '◌', 'Скрытый контур'],
                    ['far-dashed', '◒', 'Дальняя половина скрыта'],
                  ] as const).map(([style, icon, label]) => (
                    <Button
                      key={style}
                      size="sm"
                      active={selectedCircle.style === style}
                      onClick={() => props.dispatch({ type: 'set-sketch-circle-style', id: selectedCircle.id, style })}
                      ariaLabel={label}
                    >{icon}</Button>
                  ))}
                </>
              ) : null}
              {selectedAngle ? (
                <>
                  <Button
                    size="sm"
                    active={!selectedAngle.square}
                    onClick={() => props.dispatch({ type: 'set-sketch-angle-square', id: selectedAngle.id, value: false })}
                  >Дуга</Button>
                  <Button
                    size="sm"
                    active={selectedAngle.square}
                    onClick={() => props.dispatch({ type: 'set-sketch-angle-square', id: selectedAngle.id, value: true })}
                  >∟ Прямой</Button>
                  {!selectedAngle.square ? ([1, 2, 3] as const).map((value) => (
                    <Button
                      key={value}
                      size="sm"
                      active={selectedAngle.arcs === value}
                      onClick={() => props.dispatch({ type: 'set-sketch-angle-arcs', id: selectedAngle.id, value })}
                      ariaLabel={`Дуг угла: ${value}`}
                    >{value}</Button>
                  )) : null}
                </>
              ) : null}
              {selectedArea ? (
                <>
                  <Button
                    size="sm"
                    active={selectedArea.style === 'fill'}
                    onClick={() => props.dispatch({ type: 'set-sketch-area-style', id: selectedArea.id, style: 'fill' })}
                  >Заливка</Button>
                  <Button
                    size="sm"
                    active={selectedArea.style === 'hatch'}
                    onClick={() => props.dispatch({ type: 'set-sketch-area-style', id: selectedArea.id, style: 'hatch' })}
                  >Штриховка</Button>
                </>
              ) : null}
              <Button size="sm" onClick={duplicateSelected}>Дублировать</Button>
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  props.dispatch({ type: 'remove-sketch-objects', refs: selections });
                  props.onSelect(null);
                }}
              >
                Удалить
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}