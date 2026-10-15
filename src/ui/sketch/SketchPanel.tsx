import { tr } from '../../i18n/messages';
/**
 * “Sketch” (Sketch) — a flat, non-rotatable page of the document for schematic school
 * drawings: points and segments without a single figure, a «plane» cloud labelled with a
 * letter, a dash for hidden parts, equality ticks and parallelism arrows, free text.
 *
 * It is drawn in SVG, not WebGL: the drawing does not rotate (that is the reason to have a
 * separate flat page — a mark glued to the screen coordinates of a rotating camera would
 * drift on rotation), and this also keeps labels and lines crisp at any magnification. The
 * panel draws exactly what lies in the model, coordinate for coordinate — no hull, no
 * solver, no binding to the vertices of a figure.
 *
 * The visual language is deliberately different from the exact model's: its own warm
 * «pencil» palette instead of `scene/palette.ts`, and the «cloud» of a plane is an uneven
 * closed curve rather than an ellipse. A schematic drawing must not read, even for a moment,
 * as a snapshot of a computed model (AGENTS.md: «do not present an approximate visualization
 * as exact mathematics»).
 *
 * The squared paper under the drawing is a real grid in the drawing's own coordinates —
 * it pans and zooms with it, and its step is `gridStepFor` (`sketchGrid.ts`), the very
 * number “Snap to grid” rounds to. The two come from one variable computed here, in
 * one render, so what is drawn and what is snapped to can never be two different grids.
 *
 * Placing a point or drawing a line previews and snaps through `resolveDrawSnap`
 * (`sketchSnap.ts`) — see that module's own doc comment for what is snapped to and
 * why. This component's job is only to feed it the current pointer, sketch and toggle
 * state, and to draw what it returns: the resolved marker, a direction guide when a lock
 * engaged, and (while a line is in progress) a rubber-band segment that follows the
 * pointer. The same resolution runs again, fresh, on the tap that commits — never the
 * preview state — so a preview can never promise a placement the tap does not deliver.
 *
 * The component itself derives what one frame needs (the screen ↔ sketch mapping, the grid, the
 * zoom range) and lays out the layers; what stands under a pointer is `sketchHits.ts`, the
 * gesture machine is `useSketchGestures.ts`, and the controls over the page are their own
 * components.
 */

import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Action, InteractionMode } from '../../app/store';
import type { SketchRelationPick, SketchSelection } from '../../app/sketchSelection';
import { sketchBlobFrame } from '../../model/sketch';
import type { Sketch, SketchLine, SketchPoint } from '../../model/types';
import { useFlatView, type ViewBox } from '../flatFrame';
import { SketchArtwork } from './SketchArtwork';
import { SketchBlobHandles, SketchCircleHandles, SketchGridLayer, SketchPreviewLayer } from './SketchLayers';
import { SketchQuickBar } from './SketchQuickBar';
import { SketchRelationPicker } from './SketchRelationPicker';
import { SketchToolbar } from './SketchToolbar';
import { gridLines, gridStepFor, gridUnitsPerPixel, visibleGridFrame } from './sketchGrid';
import { prepareSketch } from './sketchHits';
import { allowedSketchZoomFactor, SKETCH_OPENING_FRAME, sketchFitFrame, sketchScaleRange, sketchZoomHasRoom } from './sketchNavigation';
import { sketchDisplayBounds } from './sketchGeometry';
import { sketchLineRefs, type PlacementContext } from './sketchPlacement';
import { alignReachFor, createSketchSnapPreparationCache, sketchSnapGeometryKey } from './sketchSnap';
import { blobHandleGeometry, circleHandleGeometry } from './sketchTransform';
import { svgSketchView, toSvg, type Pt2 } from './sketchView';
import { SKETCH_UNIT as UNIT } from './SketchArtwork';
import { useSketchGestures } from './useSketchGestures';
import './sketch.css';

/** One cell of overscan keeps the outermost line beyond the clipped SVG edge. */
function paddedGridFrame(box: ViewBox, step: number): ViewBox {
  return { x: box.x - step, y: box.y - step, w: box.w + step * 2, h: box.h + step * 2 };
}

export interface SketchPanelProps {
  sketch: Sketch;
  mode: InteractionMode;
  selection: SketchSelection | null;
  selections?: readonly SketchSelection[];
  onSelect: (selection: SketchSelection | null, additive?: boolean) => void;
  onSelectionsChange?: (selections: SketchSelection[]) => void;
  /** The first point of a sketch line not yet completed — `null` if nothing has been started or the tool is another one. The same device as `segmentStart` of `ScenePanel`. */
  lineStart: string | null;
  /** Sticky type used for the next line and every following polyline edge. */
  drawKind: NonNullable<SketchLine['kind']>;
  onDrawKindChange: (kind: NonNullable<SketchLine['kind']>) => void;
  /** The points already collected by the «Пометка угла» tool — the vertex, then the first side. See `AppState.pendingSketchAnglePointIds`. */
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

export function SketchPanel(props: SketchPanelProps): ReactNode {
  const { sketch, mode, selection } = props;
  const selections = props.selections ?? (selection ? [selection] : []);
  const svgRef = useRef<SVGSVGElement>(null);
  const content = useMemo<ViewBox>(() => SKETCH_OPENING_FRAME, []);
  const { box, setBox, fit } = useFlatView(svgRef, content);
  const [multiSelect, setMultiSelect] = useState(false);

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

  /** Tools that resolve a single spot through `resolveDrawSnap` and preview it before the tap. */
  const placing = mode === 'points' || mode === 'draw' || mode === 'label';
  /** Tools drawn by a drag rather than a tap — the cursor says so, and none of them pans. */
  const dragging = mode === 'blob' || mode === 'pencil' || mode === 'circle';

  const view = svgSketchView(svgRef, box);
  const prepared = useMemo(() => prepareSketch(sketch), [sketch]);
  const byId = prepared.pointsById;
  const lineRefs = useMemo(() => sketchLineRefs(sketch, byId), [sketch.lines, byId]);

  // Presentation edits replace immutable arrays too, but do not move geometry. Cache by
  // numeric geometry so a caption/placement/style change cannot repeat every intersection
  // solve; fresh line refs still flow into pointer constraints.
  const snapPreparationCache = useMemo(() => createSketchSnapPreparationCache(), []);
  const snapGeometryKey = useMemo(() => sketchSnapGeometryKey(lineRefs, sketch.circles), [lineRefs, sketch.circles]);
  const preparedSnap = useMemo(
    () => snapPreparationCache.get(snapGeometryKey, lineRefs, sketch.circles),
    [snapPreparationCache, snapGeometryKey, lineRefs, sketch.circles],
  );

  // The grid step for the frame as it is right now — one value per render, used both to draw
  // the grid and to round a placement onto it. Coming from one variable is the whole
  // guarantee: the switch promises the point lands on a line the teacher can see, and it can
  // only keep that promise if the two numbers are the same number.
  const gridStep = gridStepFor(box ? gridUnitsPerPixel(box, stageSize) : 0);
  // The page as it is actually on screen: the rectangle the grid is drawn across, and the one
  // an alignment's reach is measured against, so a snap may only pull a placement onto a point
  // the teacher can see next to the pointer.
  const visibleFrame = box ? visibleGridFrame(box, stageSize) : null;
  const alignReach = alignReachFor(visibleFrame);

  /** Everything drawn, including its names and captions: what “fit” has to show. */
  const displayBounds = useMemo(() => sketchDisplayBounds(sketch), [sketch]);
  // How far the sheet may be zoomed either way. One range for every way of zooming (wheel, +/−
  // and pinch all pass their factor through it), and it moves with the drawing: the stop is
  // “fit” plus room, and “fit” grows as the drawing does.
  const scaleRange = useMemo(
    () => sketchScaleRange(displayBounds ? sketchFitFrame(displayBounds, stageSize) : SKETCH_OPENING_FRAME, stageSize),
    [displayBounds, stageSize],
  );
  // A zoom button that can no longer move the sheet goes grey and says why in its tooltip: an
  // endless identical grid looks the same at every scale, so nothing else shows the stop.
  const canZoomOut = !box || sketchZoomHasRoom(box, 1.25, stageSize, scaleRange);
  const canZoomIn = !box || sketchZoomHasRoom(box, 1 / 1.25, stageSize, scaleRange);
  const handleUnit = box ? gridUnitsPerPixel(box, stageSize) : 0;
  const handleSizes = {
    half: handleUnit > 0 ? handleUnit * 6 : UNIT * 0.32,
    radius: handleUnit > 0 ? handleUnit * 7 : UNIT * 0.4,
  };
  const handleGap = handleUnit > 0 ? handleUnit * 32 : UNIT * 2;

  const placement: PlacementContext = {
    sketch,
    mode,
    pointsById: byId,
    lineStart: props.lineStart,
    anchorSnap: props.anchorSnap,
    gridSnap: props.gridSnap,
    gridStep,
    alignReach,
    lineRefs,
    preparedSnap,
    view,
  };
  const { preview, blobPreview, strokePreview, circlePreview, marqueePreview } = useSketchGestures({
    props,
    svgRef,
    box,
    setBox,
    view,
    prepared,
    placement,
    selections,
    multiSelect,
    placing,
    handleGap,
    stageSize,
    scaleRange,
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

  // “Fit” works from the current content of the sketch, not from the frame taken at mounting.
  // It is the same `sketchFitFrame` from which the zoom-out limit is taken (`scaleRange`), so
  // by construction “fit” cannot go beyond it.
  const fitToSketch = (): void => {
    const stage = svgRef.current?.getBoundingClientRect();
    if (!stage || stage.width <= 1 || stage.height <= 1) {
      fit();
      return;
    }
    setBox(displayBounds ? sketchFitFrame(displayBounds, stage) : SKETCH_OPENING_FRAME);
  };

  const guides = preview?.guides ?? [];
  // A `sourceLineId` guide (a direction lock) and a `sourcePointId` guide (an alignment) can
  // be present at once, and two guides can name two different lines (the crossing of two drawn
  // lines), so every named line and point is highlighted, not the first one found.
  const guideLines = guides
    .map((guide) => (guide.sourceLineId ? sketch.lines.find((line) => line.id === guide.sourceLineId) : undefined))
    .map((line) => (line ? { id: line.id, a: byId.get(line.a), b: byId.get(line.b) } : undefined))
    .filter((line): line is { id: string; a: SketchPoint; b: SketchPoint } => !!line?.a && !!line.b);
  const alignSources = guides
    .filter((guide) => guide.sourcePointId)
    .map((guide) => byId.get(guide.sourcePointId as string))
    .filter((point): point is SketchPoint => point !== undefined);
  const anglePicks = props.anglePicks.map((id) => byId.get(id)).filter((point): point is SketchPoint => point !== undefined);
  const gridSpan = visibleFrame ? paddedGridFrame(visibleFrame, gridStep) : null;
  const only = selections.length === 1 ? selections[0] : null;
  const selectedCircle = only?.kind === 'circle' ? sketch.circles.find((circle) => circle.id === only.id) : undefined;
  const selectedBlob = only?.kind === 'blob' ? sketch.blobs.find((blob) => blob.id === only.id) : undefined;
  const selectedBlobFrame = selectedBlob ? sketchBlobFrame(selectedBlob) : null;
  const startPoint = mode === 'draw' && props.lineStart ? byId.get(props.lineStart) : undefined;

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
          aria-roledescription={tr('условный чертёж')}
          aria-label={tr('Набросок: условный чертёж по образцу учебника. Управляется мышью или пальцем; не является точной геометрией.')}
          aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Delete"
          data-testid="sketch"
          onKeyDown={(event) => {
            if (props.dragging || mode !== 'select' || selections.length === 0) return;
            const direction =
              event.key === 'ArrowLeft'
                ? [-1, 0]
                : event.key === 'ArrowRight'
                  ? [1, 0]
                  : event.key === 'ArrowUp'
                    ? [0, 1]
                    : event.key === 'ArrowDown'
                      ? [0, -1]
                      : null;
            if (!direction) return;
            event.preventDefault();
            const amount = gridStep * (event.shiftKey ? 5 : 1);
            props.dispatch({ type: 'nudge-sketch-objects', refs: selections, dx: direction[0] * amount, dy: direction[1] * amount });
          }}
          onWheel={(event) => {
            event.preventDefault();
            const focus = view.toModel(event);
            zoom(event.deltaY > 0 ? 1.1 : 1 / 1.1, focus ? toSvg(focus) : undefined);
          }}
        >
          {/* The squared paper under the drawing is real, in the drawing's coordinates: it moves
              and scales with it, and its step is the very one “Snap to grid” rounds to
              (`sketchGrid.ts`). */}
          {gridSpan ? <SketchGridLayer span={gridSpan} step={gridStep} lines={gridLines(gridSpan, gridStep)} /> : null}

          {/* The plane clouds lie at the very bottom: points and lines can be placed on them.
              Points, lines, ticks and labels are drawn by `SketchArtwork`, shared with the preset previews. */}
          <SketchArtwork
            sketch={sketch}
            selection={selection}
            selections={selections}
            relationBlobIds={
              props.relationPick?.kind === 'occlusion'
                ? props.relationPick.blobIds
                : props.relationPick?.blobId
                  ? [props.relationPick.blobId]
                  : []
            }
          />

          {mode === 'select' && selectedCircle ? (
            <SketchCircleHandles handles={circleHandleGeometry(selectedCircle, handleGap)} sizes={handleSizes} />
          ) : null}
          {mode === 'select' && selectedBlobFrame ? (
            <SketchBlobHandles handles={blobHandleGeometry(selectedBlobFrame, handleGap)} sizes={handleSizes} />
          ) : null}

          <SketchPreviewLayer
            marquee={marqueePreview}
            stroke={strokePreview}
            circle={circlePreview}
            blob={blobPreview}
            snap={preview}
            lineStart={startPoint}
            guideLines={guideLines}
            anglePicks={anglePicks}
            alignSources={alignSources}
          />
        </svg>

        <SketchToolbar
          mode={mode}
          placing={placing}
          multiSelect={multiSelect}
          onMultiSelectChange={setMultiSelect}
          lineStart={props.lineStart}
          drawKind={props.drawKind}
          onDrawKindChange={props.onDrawKindChange}
          anchorSnap={props.anchorSnap}
          onAnchorSnapChange={props.onAnchorSnapChange}
          gridSnap={props.gridSnap}
          onGridSnapChange={props.onGridSnapChange}
          gridStep={gridStep}
          canZoomIn={canZoomIn}
          canZoomOut={canZoomOut}
          onZoom={zoom}
          onFit={fitToSketch}
          dispatch={props.dispatch}
        />

        {props.relationPick ? (
          <SketchRelationPicker
            sketch={sketch}
            relationPick={props.relationPick}
            onBlobPick={props.onRelationBlobPick}
            onFinish={props.onRelationPickFinish}
            onCancel={props.onRelationPickCancel}
          />
        ) : mode === 'select' && selections.length > 0 ? (
          <SketchQuickBar
            sketch={sketch}
            selections={selections}
            dispatch={props.dispatch}
            onSelect={props.onSelect}
            onSelectionsChange={props.onSelectionsChange}
          />
        ) : null}
      </div>
    </div>
  );
}
