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

import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Action, InteractionMode, SketchDragTarget } from '../app/store';
import type { SketchSelection } from '../app/sketchSelection';
import { nextSketchLabelId, sketchBounds } from '../model/sketch';
import type { Sketch, SketchAngle, SketchBlob, SketchCircle, SketchLabel, SketchLine, SketchPoint, SketchStroke } from '../model/types';
import {
  advanceGesture,
  beginGesture,
  capturePointer,
  isTap,
  pickRadiusPx,
  type GestureSession,
} from '../input/gesture';
import { screenSegmentDistance, svgScreenPoint } from './flat';
import { cloudPath, smoothClosedPathD } from './sketchCloud';
import { gridLines, gridStepFor, gridStepLabel } from './sketchGrid';
import { angleMarkHit } from './sketchAngle';
import { pickBlob } from './sketchPick';
import { simplifyStroke, smoothOpenPathD } from './sketchStroke';
import { resolveDrawSnap, type SketchLineRef, type SketchSnapResult } from './sketchSnap';
import { SketchArtwork, SKETCH_UNIT as UNIT } from './SketchArtwork';
import { useNativePointerStream } from './nativePointer';
import { useFlatView, type ViewBox } from './flatFrame';
import { Button, Switch } from './atoms';

type Pt2 = [number, number];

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

/**
 * How far past the visible frame the grid is drawn, as a fraction of it. `preserveAspectRatio`
 * letterboxes the frame when the canvas and the frame disagree on proportions, and the strip
 * that appears is outside the `viewBox` — without this margin the grid would stop short of
 * the canvas edge there, which reads as the paper ending rather than as the frame fitting.
 */
const GRID_MARGIN = 0.15;

function paddedFrame(box: ViewBox): ViewBox {
  return {
    x: box.x - box.w * GRID_MARGIN,
    y: box.y - box.h * GRID_MARGIN,
    w: box.w * (1 + GRID_MARGIN * 2),
    h: box.h * (1 + GRID_MARGIN * 2),
  };
}

/** Стартовый кадр пустого наброска — с запасом, чтобы поставить с десяток точек без панорамы. */
const DEFAULT_CONTENT: ViewBox = { x: -9, y: -9, w: 18, h: 18 };

export interface SketchPanelProps {
  sketch: Sketch;
  mode: InteractionMode;
  selection: SketchSelection | null;
  onSelect: (selection: SketchSelection | null) => void;
  /** Первая точка ещё не завершённой линии наброска — `null`, если построение не начато или инструмент другой. Тот же приём, что `segmentStart` у `ScenePanel`. */
  lineStart: string | null;
  /** Точки, уже набранные «Пометкой угла» — вершина, затем первая сторона. See `AppState.pendingSketchAnglePointIds`. */
  anglePicks: readonly string[];
  /** «К опорным направлениям» — see `AppState.sketchAnchorSnap`'s own doc comment. */
  anchorSnap: boolean;
  onAnchorSnapChange: (value: boolean) => void;
  /** «Привязка к сетке» — see `AppState.sketchGridSnap`'s own doc comment. */
  gridSnap: boolean;
  onGridSnapChange: (value: boolean) => void;
  dispatch: (action: Action) => void;
}

function toSvg([x, y]: Pt2): Pt2 {
  return [x, -y];
}

export function SketchPanel(props: SketchPanelProps): ReactNode {
  const { sketch, mode, selection } = props;
  const svgRef = useRef<SVGSVGElement>(null);

  const content = useMemo<ViewBox>(() => DEFAULT_CONTENT, []);
  const { box, setBox, fit } = useFlatView(svgRef, content);

  const [blobPreview, setBlobPreview] = useState<{ start: Pt2; end: Pt2 } | null>(null);
  const [preview, setPreview] = useState<SketchSnapResult | null>(null);
  const [strokePreview, setStrokePreview] = useState<Pt2[] | null>(null);
  const [circlePreview, setCirclePreview] = useState<{ cx: number; cy: number; rx: number; ry: number } | null>(null);

  /**
   * The canvas width in CSS pixels, tracked as state rather than read from the ref on
   * demand: the grid is *rendered*, so the scale it is drawn at has to be part of what a
   * render depends on. `useFlatView` keeps its own frame in step with this same element,
   * but does not expose the size it measured.
   */
  const [stageWidth, setStageWidth] = useState(0);
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = (): void => setStageWidth(svg.getBoundingClientRect().width);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  const panDrag = useRef<GestureSession<ViewBox> | null>(null);
  const objectDrag = useRef<{ session: GestureSession<SketchDragTarget>; last: Pt2 } | null>(null);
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
   * trade-off is the same one `blob` mode already accepts: no click-drag-to-pan while
   * placing, with the wheel, the +/− buttons and «вписать» still free to navigate.
   */
  const placeDraw = useRef<GestureSession<null> | null>(null);

  /** Tools that resolve a single spot through `resolveDrawSnap` and preview it before the tap. */
  const placing = mode === 'points' || mode === 'draw' || mode === 'label';
  /** Tools drawn by a drag rather than a tap — the cursor says so, and none of them pans. */
  const dragging = mode === 'blob' || mode === 'pencil' || mode === 'circle';

  const byId = useMemo(() => new Map(sketch.points.map((point) => [point.id, point])), [sketch.points]);

  /** Every drawn line as a direction candidate for `resolveDrawSnap` — raw sketch coordinates, matching `at()`. */
  const lineRefs = useMemo<SketchLineRef[]>(() => {
    const refs: SketchLineRef[] = [];
    for (const line of sketch.lines) {
      const a = byId.get(line.a);
      const b = byId.get(line.b);
      if (a && b) refs.push({ id: line.id, a: [a.x, a.y], b: [b.x, b.y] });
    }
    return refs;
  }, [sketch.lines, byId]);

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
   * element's own width converts either axis; the same approximation the pan gesture
   * below already uses for the opposite conversion.
   */
  const unitsPerPixel = (): number => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!box || !rect || rect.width <= 0) return 0;
    return box.w / rect.width;
  };

  /**
   * The grid step for the frame as it is right now — one value per render, used both to
   * draw the grid below and to round a placement onto it (`SketchSnapOptions.gridStep`).
   * Coming from one variable is the whole guarantee: the toggle promises the point lands on
   * a line the teacher can see, and it can only keep that promise if the two numbers are
   * the same number.
   */
  const gridStep = gridStepFor(box && stageWidth > 0 ? box.w / stageWidth : 0);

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
      pointRadius: pickRadiusPx(event.pointerType) * unitsPerPixel(),
      options: { anchor: props.anchorSnap, grid: props.gridSnap, gridStep },
    });
  };

  const pointAt = (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>): SketchPoint | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const pointer: Pt2 = [event.clientX, event.clientY];
    const radius = pickRadiusPx(event.pointerType);
    let nearest: { point: SketchPoint; distance: number } | null = null;
    for (const point of sketch.points) {
      const screen = svgScreenPoint(svg, toSvg([point.x, point.y]));
      if (!screen) continue;
      const distance = Math.hypot(pointer[0] - screen[0], pointer[1] - screen[1]);
      if (distance <= radius && (!nearest || distance < nearest.distance)) nearest = { point, distance };
    }
    return nearest?.point ?? null;
  };

  const lineAt = (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>): SketchLine | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const pointer: Pt2 = [event.clientX, event.clientY];
    const radius = pickRadiusPx(event.pointerType);
    let nearest: { line: SketchLine; distance: number } | null = null;
    for (const line of sketch.lines) {
      const a = byId.get(line.a);
      const b = byId.get(line.b);
      if (!a || !b) continue;
      const from = svgScreenPoint(svg, toSvg([a.x, a.y]));
      const to = svgScreenPoint(svg, toSvg([b.x, b.y]));
      if (!from || !to) continue;
      const distance = screenSegmentDistance(pointer, from, to);
      if (distance <= radius && (!nearest || distance < nearest.distance)) nearest = { line, distance };
    }
    return nearest?.line ?? null;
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
      for (let index = 0; index < stroke.path.length - 1; index += 1) {
        const from = svgScreenPoint(svg, toSvg(stroke.path[index]));
        const to = svgScreenPoint(svg, toSvg(stroke.path[index + 1]));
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
      // Расстояние до эллипса точно не выражается; берётся обычное приближение — снос
      // точки на эллипс по лучу из центра. У пологих эллипсов оно занижает промах у
      // концов малой оси, но радиус захвата и без того в несколько раз шире штриха.
      const dx = (spot[0] - circle.cx) / circle.rx;
      const dy = (spot[1] - circle.cy) / circle.ry;
      const reach = Math.hypot(dx, dy);
      if (reach < 1e-9) continue;
      const onOutline: Pt2 = [circle.cx + (dx / reach) * circle.rx, circle.cy + (dy / reach) * circle.ry];
      const distance = Math.hypot(spot[0] - onOutline[0], spot[1] - onOutline[1]);
      if (distance <= radius && (!nearest || distance < nearest.distance)) nearest = { circle, distance };
    }
    return nearest?.circle ?? null;
  };

  const labelAt = (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>): SketchLabel | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const pointer: Pt2 = [event.clientX, event.clientY];
    const radius = pickRadiusPx(event.pointerType) + UNIT * 4; // текст шире одной точки
    let nearest: { label: SketchLabel; distance: number } | null = null;
    for (const label of sketch.labels) {
      const screen = svgScreenPoint(svg, toSvg([label.x, label.y]));
      if (!screen) continue;
      const distance = Math.hypot(pointer[0] - screen[0], pointer[1] - screen[1]);
      if (distance <= radius && (!nearest || distance < nearest.distance)) nearest = { label, distance };
    }
    return nearest?.label ?? null;
  };

  /**
   * The smallest cloud containing the tap wins (`pickBlob`'s doc comment), not the last
   * one drawn: a small plane cut from a bigger one must stay reachable everywhere it
   * visibly sits on top of the bigger cloud, not just be permanently swallowed by it.
   */
  const blobAt = (spot: Pt2 | null): SketchBlob | null => (spot ? pickBlob(spot, sketch.blobs) : null);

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
    const blob = blobAt(spot);
    if (blob) return { kind: 'blob', id: blob.id };
    return null;
  };

  const draggableAt = (
    event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>,
  ): SketchDragTarget | null => {
    const point = pointAt(event);
    if (point) return { kind: 'point', id: point.id };
    const stroke = strokeAt(event);
    if (stroke) return { kind: 'stroke', id: stroke.id };
    const circle = circleAt(event);
    if (circle) return { kind: 'circle', id: circle.id };
    const label = labelAt(event);
    if (label) return { kind: 'label', id: label.id };
    const spot = at(event);
    const blob = blobAt(spot);
    if (blob) return { kind: 'blob', id: blob.id };
    return null;
  };

  const handleTap = (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>): void => {
    if (mode === 'select') {
      props.onSelect(objectAt(event));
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
      // «Выбрать» mode. `SketchInspector` focuses that field itself once it is open.
      props.dispatch({ type: 'add-sketch-label', x: placement.point[0], y: placement.point[1] });
      props.onSelect({ kind: 'label', id: nextSketchLabelId(sketch) });
    }
  };

  const handleMove = (event: PointerEvent): void => {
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
    const held = panDrag.current;
    if (held) {
      const move = advanceGesture(held, event, 'click');
      if (move.kind === 'below-slop') return;
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return;
      setBox({
        ...held.payload,
        x: held.payload.x - (move.dx * held.payload.w) / rect.width,
        y: held.payload.y - (move.dy * held.payload.h) / rect.height,
      });
      return;
    }
    setPreview(placing ? resolvePlacement(event) : null);
  };

  const handleUp = (event: PointerEvent): void => {
    if (objectDrag.current) {
      const held = objectDrag.current;
      objectDrag.current = null;
      if (held.session.phase === 'moving') props.dispatch({ type: 'sketch-drag-end' });
      return;
    }
    if (blobDraw.current) {
      const held = blobDraw.current;
      blobDraw.current = null;
      setBlobPreview(null);
      if (isTap(held, event)) return;
      const spot = at(event);
      if (spot) props.dispatch({ type: 'add-sketch-blob', path: cloudPath(held.payload, spot) });
      return;
    }
    if (pencilDraw.current) {
      const held = pencilDraw.current;
      pencilDraw.current = null;
      setStrokePreview(null);
      const spot = at(event);
      if (spot) held.trail.push(spot);
      const path = simplifyStroke(held.trail, unitsPerPixel());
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
    const held = panDrag.current;
    panDrag.current = null;
    if (!held || !isTap(held, event)) return;
    handleTap(event);
  };

  /**
   * Everything in flight, dropped: the two ways a gesture can end without a release
   * (`pointercancel`, and losing the capture) mean exactly the same thing here, and used to
   * say it twice in two copies that had to be kept in step by hand.
   */
  const abandonGesture = (): void => {
    if (objectDrag.current) props.dispatch({ type: 'sketch-drag-cancel' });
    objectDrag.current = null;
    blobDraw.current = null;
    pencilDraw.current = null;
    circleDraw.current = null;
    placeDraw.current = null;
    panDrag.current = null;
    setBlobPreview(null);
    setStrokePreview(null);
    setCirclePreview(null);
    setPreview(null);
  };

  useNativePointerStream(svgRef, true, {
    down: (event) => {
      if (event.button !== 0) return;
      if (!box || !svgRef.current) return;
      capturePointer(svgRef.current, event);
      if (mode === 'move') {
        const target = draggableAt(event);
        const spot = at(event);
        if (target && spot) {
          objectDrag.current = { session: beginGesture(event, target), last: spot };
          return;
        }
      } else if (mode === 'blob') {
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

  /** «Вписать» считает по текущему содержимому наброска, а не по кадру, взятому при монтировании. */
  const fitToSketch = (): void => {
    const svg = svgRef.current;
    const stage = svg?.getBoundingClientRect();
    if (!svg || !stage || stage.width <= 1 || stage.height <= 1) {
      fit();
      return;
    }
    const bounds = sketchBounds(sketch);
    if (!bounds) {
      setBox(DEFAULT_CONTENT);
      return;
    }
    const { minX, minY, maxX, maxY } = bounds;
    const w = Math.max(maxX - minX, 2);
    const h = Math.max(maxY - minY, 2);
    const pad = Math.max(w, h) * 0.25 + 1;
    const centre: Pt2 = [(minX + maxX) / 2, (minY + maxY) / 2];
    const reachX = w / 2 + pad;
    const reachY = h / 2 + pad;
    const scale = Math.min(stage.width / (2 * reachX), stage.height / (2 * reachY));
    const frameW = stage.width / scale;
    const frameH = stage.height / scale;
    setBox({ x: centre[0] - frameW / 2, y: -centre[1] - frameH / 2, w: frameW, h: frameH });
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
  const grid = box ? gridLines(paddedFrame(box), gridStep) : null;
  const gridSpan = box ? paddedFrame(box) : null;
  const anglePicks = props.anglePicks
    .map((id) => byId.get(id))
    .filter((point): point is SketchPoint => point !== undefined);
  const alignSourcePoints = guides
    .filter((g) => g.sourcePointId)
    .map((g) => byId.get(g.sourcePointId as string))
    .filter((point): point is SketchPoint => point !== undefined);
  const previewPoint = preview?.point;

  return (
    <div className="sketch-panel">
      <div className="flat-stage">
        <svg
          ref={svgRef}
          className={`sketch-svg${placing || mode === 'angle' ? ' sketch-svg--placing' : ''}${dragging ? ' sketch-svg--blob' : ''}`}
          viewBox={box ? `${box.x} ${box.y} ${box.w} ${box.h}` : undefined}
          preserveAspectRatio="xMidYMid meet"
          role="graphics-document"
          aria-roledescription="условный чертёж"
          aria-label="Набросок: условный чертёж по образцу учебника. Управляется мышью или пальцем; не является точной геометрией."
          data-testid="sketch"
          onWheel={(event) => zoom(event.deltaY > 0 ? 1.1 : 1 / 1.1, at(event) ?? undefined)}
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
          <SketchArtwork sketch={sketch} selection={selection} />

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
                    'Новая точка встаёт ровно на пересечение линий сетки, которые видно под чертежом. '
                    + 'Шаг сетки меняется с приближением — вдвое мельче или вдвое крупнее, — поэтому '
                    + 'точка, поставленная на крупном шаге, лежит на сетке и после приближения. '
                    + 'Независимо от «К опорным направлениям»: там — чистые углы и параллели, здесь — '
                    + 'координата. Действует и для надписи: у неё нет направления, но есть место.'
                  }
                />
                {props.gridSnap ? (
                  <span className="overlay-note" data-testid="sketch-grid-step">шаг {gridStepLabel(gridStep)}</span>
                ) : null}
              </>
            ) : null}
          </div>
          <div className="overlay-group">
            <Button size="sm" onClick={() => zoom(1 / 1.25)} ariaLabel="Приблизить набросок" title="Приблизить">
              +
            </Button>
            <Button size="sm" onClick={() => zoom(1.25)} ariaLabel="Отдалить набросок" title="Отдалить">
              −
            </Button>
            <Button size="sm" onClick={fitToSketch} title="Показать набросок целиком">
              вписать
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
