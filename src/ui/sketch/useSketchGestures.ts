/**
 * The pointer gesture machine of the “Sketch” page: what a press, a drag and a release mean
 * under the active tool.
 *
 * One gesture is in flight at a time (`ActiveGesture`); `down` chooses it, `move` advances it
 * and shows its preview, `up` commits it, and `abandon` drops it without a trace. What stands
 * under the pointer is decided by `sketchHits.ts` and where a placement lands by
 * `sketchPlacement.ts`, both through the screen ↔ sketch mapping, so the machine itself only
 * sequences them.
 *
 * A points/draw/label press by finger or pen claims its whole gesture (`place`), exactly like a
 * cloud drag claims its own: an interactive board has no hover, so the only place left to show
 * a placement preview at all is the moves between the press and its release, and the pan/tap
 * slop arbitration every other press uses would swallow any real finger travel into a pan
 * before a preview ever appeared (the click/pan slop is only 14 px on a coarse pointer, far
 * short of a natural drag toward "straight up"). The trade-off is accepted there: that gesture
 * stays with placement, while two fingers, the +/− buttons and “fit” remain free to navigate,
 * and “Pan” hands the left drag to the page for as long as it is the chosen tool.
 *
 * A mouse needs no such trade: its preview is already shown on hover, before the press. So a
 * mouse press under these tools takes the ordinary arbitration — a click places, a drag moves
 * the sheet — the same rule as the 3D construction, where a drag on empty space looks around
 * under any tool. Without it, a teacher dragging to look at the rest of a polyline in progress
 * extends it by one segment per drag.
 */

import { type Dispatch, type RefObject, type SetStateAction, useEffect, useRef, useState } from 'react';
import type { SketchDragTarget } from '../../app/store';
import type { SketchSelection } from '../../app/sketchSelection';
import { addSketchBlob, nextSketchLabelId, sketchBlobPathInFrame } from '../../model/sketch';
import { advanceGesture, beginGesture, capturePointer, gestureSlop, isTap, type GestureSession } from '../../input/gesture';
import { useNativePointerStream } from '../nativePointer';
import type { ViewBox } from '../flatFrame';
import { cloudPath } from './sketchCloud';
import { blobAt, objectAt, objectsInRect, pointAt, transformHandleAt, type PreparedSketch } from './sketchHits';
import {
  allowedSketchZoomFactor,
  panSketchFrame,
  scaleSketchFrameAt,
  screenPointInSketch,
  type SketchScaleRange,
} from './sketchNavigation';
import { circleFrom, resolvePlacement, type PlacementContext } from './sketchPlacement';
import type { SketchSnapResult } from './sketchSnap';
import { simplifyStroke } from './sketchStroke';
import { transformedBlobFrame, transformedCircle, type TransformPayload } from './sketchTransform';
import type { SketchPanelProps } from './SketchPanel';
import type { Pt2, SketchPointer, SketchView } from './sketchView';

type TapEvent = SketchPointer & Pick<PointerEvent, 'shiftKey' | 'ctrlKey' | 'metaKey'>;

/** The one gesture in flight; its kind says which tool's press started it. */
type ActiveGesture =
  | { kind: 'pan'; session: GestureSession<ViewBox>; /** Pan only: a release is never a tap. */ only: boolean }
  | { kind: 'object'; session: GestureSession<SketchDragTarget>; last: Pt2 }
  | { kind: 'transform'; session: GestureSession<TransformPayload> }
  | { kind: 'marquee'; session: GestureSession<Pt2> }
  | { kind: 'blob'; session: GestureSession<Pt2> }
  /** The raw trail so far, thinned only once, on release (`simplifyStroke`). */
  | { kind: 'pencil'; trail: Pt2[] }
  /** The centre the drag started from, already snapped like any other placement. */
  | { kind: 'circle'; session: GestureSession<Pt2> }
  | { kind: 'place' };

interface CirclePreview {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

export interface SketchGestureInput {
  props: SketchPanelProps;
  svgRef: RefObject<SVGSVGElement | null>;
  box: ViewBox | null;
  setBox: Dispatch<SetStateAction<ViewBox | null>>;
  view: SketchView;
  prepared: PreparedSketch;
  placement: PlacementContext;
  selections: readonly SketchSelection[];
  /** The persistent “Several” switch: taps add to the selection and a drag starts a rectangle. */
  multiSelect: boolean;
  /** The tool resolves one spot through the snap and previews it before the tap. */
  placing: boolean;
  /** Length of the rotate handle's stem, in sketch units. */
  handleGap: number;
  stageSize: { width: number; height: number };
  scaleRange: SketchScaleRange;
}

export interface SketchGesturePreviews {
  /** Where the next placement would land, with the guides that explain it. */
  preview: SketchSnapResult | null;
  /** The cloud being dragged out: its two corners. */
  blobPreview: { start: Pt2; end: Pt2 } | null;
  /** The pencil trail so far. */
  strokePreview: Pt2[] | null;
  circlePreview: CirclePreview | null;
  marqueePreview: { start: Pt2; end: Pt2 } | null;
}

export function useSketchGestures(input: SketchGestureInput): SketchGesturePreviews {
  const { props, svgRef, box, setBox, view, prepared, selections, multiSelect, placing } = input;
  const { mode, sketch } = props;

  const [blobPreview, setBlobPreview] = useState<SketchGesturePreviews['blobPreview']>(null);
  const [preview, setPreview] = useState<SketchSnapResult | null>(null);
  const [strokePreview, setStrokePreview] = useState<Pt2[] | null>(null);
  const [circlePreview, setCirclePreview] = useState<CirclePreview | null>(null);
  const [marqueePreview, setMarqueePreview] = useState<SketchGesturePreviews['marqueePreview']>(null);

  const gesture = useRef<ActiveGesture | null>(null);
  const activeTouches = useRef(new Map<number, Pt2>());
  const pinch = useRef<{ box: ViewBox; midpoint: Pt2; distance: number; anchor: Pt2 } | null>(null);

  const place = (event: SketchPointer) => resolvePlacement(input.placement, event);
  const isSelected = (candidate: SketchSelection): boolean =>
    selections.some((item) => item.kind === candidate.kind && item.id === candidate.id);
  const isAdditive = (event: TapEvent): boolean => multiSelect || event.shiftKey || event.ctrlKey || event.metaKey;

  const handleTap = (event: TapEvent): void => {
    if (mode === 'select') {
      const picked = objectAt(prepared, view, event);
      const additive = isAdditive(event);
      if (picked) props.onSelect(picked, additive);
      else if (!additive) props.onSelect(null);
      return;
    }
    if (mode === 'angle') {
      // An angle mark is written in terms of three points that already exist, so this tool
      // never creates one: a tap on empty canvas has nothing to mark and does nothing. The
      // running hint in the message bar says which of the three taps comes next.
      const point = pointAt(prepared, view, event);
      if (point) props.dispatch({ type: 'sketch-angle-pick', id: point.id });
      return;
    }
    if (mode === 'points') {
      const placement = place(event);
      if (placement) props.dispatch({ type: 'add-sketch-point', x: placement.point[0], y: placement.point[1] });
      return;
    }
    if (mode === 'draw') {
      const placement = place(event);
      if (!placement) return;
      // Landing on an existing point reuses it: `resolveDrawSnap`'s own "existing point"
      // candidate makes that decision, with a live preview beforehand instead of a silent
      // pixel test.
      if (placement.kind === 'point' && placement.pointId) props.dispatch({ type: 'sketch-draw-point', id: placement.pointId });
      else props.dispatch({ type: 'sketch-draw-at', x: placement.point[0], y: placement.point[1] });
      return;
    }
    if (mode === 'label') {
      const placement = place(event);
      if (!placement) return;
      // A label is nothing but its text, so placing one also selects it right away — the id
      // it will get is computed here, deterministically, from the very sketch this dispatch
      // acts on (`nextSketchLabelId`) — landing the left column on its text field. An empty
      // label is nothing until it is typed into, so the field must be reachable the moment
      // it is placed, including when the column holding it is collapsed, where focus alone
      // would land on a hidden input and the keystrokes would go to the canvas.
      props.dispatch({ type: 'add-sketch-label', x: placement.point[0], y: placement.point[1] });
      props.onSelect({ kind: 'label', id: nextSketchLabelId(sketch) });
      props.onRevealInspector?.();
    }
  };

  const moveTransform = (held: GestureSession<TransformPayload>, event: PointerEvent): void => {
    const move = advanceGesture(held, event, 'drag');
    if (move.kind === 'below-slop') return;
    const spot = view.toModel(event);
    if (!spot) return;
    const payload = held.payload;
    if (move.kind === 'started') {
      const target: SketchDragTarget =
        'circle' in payload ? { kind: 'circle', id: payload.circle.id } : { kind: 'blob', id: payload.blob.id };
      props.dispatch({ type: 'sketch-drag-start', target });
    }
    if ('circle' in payload) {
      props.dispatch({ type: 'sketch-circle-transform-move', id: payload.circle.id, geometry: transformedCircle(payload, spot) });
      return;
    }
    const target = transformedBlobFrame(payload, spot, input.handleGap);
    const path = sketchBlobPathInFrame(payload.blob, target);
    if (path) props.dispatch({ type: 'sketch-blob-reshape-move', id: payload.blob.id, path, rotation: target.rotation });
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
        const factor = allowedSketchZoomFactor(heldPinch.box, heldPinch.distance / distance, rect, input.scaleRange);
        setBox(
          scaleSketchFrameAt(heldPinch.box, factor, heldPinch.anchor, { x: midpoint[0] - rect.left, y: midpoint[1] - rect.top }, rect),
        );
        return;
      }
    }
    const held = gesture.current;
    if (!held) {
      setPreview(placing ? place(event) : null);
      return;
    }
    switch (held.kind) {
      case 'transform':
        moveTransform(held.session, event);
        return;
      case 'object': {
        const move = advanceGesture(held.session, event, 'drag');
        if (move.kind === 'below-slop') return;
        const spot = view.toModel(event);
        if (!spot) return;
        if (move.kind === 'started') {
          // The threshold-crossing frame itself carries no delta — the guarantee the pan
          // gesture gets from `advanceGesture` — or the object would jump by exactly the
          // slop distance the instant a drag is recognised.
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
      case 'blob': {
        if (advanceGesture(held.session, event, 'drag').kind === 'below-slop') return;
        const spot = view.toModel(event);
        if (spot) setBlobPreview({ start: held.session.payload, end: spot });
        return;
      }
      case 'pencil': {
        // Every move is kept, however small: the trail is what the teacher drew, and it is
        // thinned once, on release, where the whole shape is known. Thinning as it goes
        // would decide about a point before seeing what follows it.
        const spot = view.toModel(event);
        if (!spot) return;
        held.trail.push(spot);
        setStrokePreview([...held.trail]);
        return;
      }
      case 'circle': {
        if (advanceGesture(held.session, event, 'drag').kind === 'below-slop') return;
        // The rim resolves through the same snap the centre did, so a circle can be drawn
        // through an existing point and both half-extents come out as whole grid steps.
        const rim = place(event);
        if (rim) {
          setPreview(rim);
          setCirclePreview(circleFrom(held.session.payload, rim.point as Pt2, props.anchorSnap));
        }
        return;
      }
      case 'place':
        // No slop gating and no pan fallback: every move while the press lasts updates the
        // live preview, the only chance a touch gesture gets to show one at all.
        setPreview(place(event));
        return;
      case 'marquee': {
        if (advanceGesture(held.session, event, 'drag').kind === 'below-slop') return;
        const spot = view.toModel(event);
        if (spot) setMarqueePreview({ start: held.session.payload, end: spot });
        return;
      }
      case 'pan': {
        const move = advanceGesture(held.session, event, 'click');
        if (move.kind === 'below-slop') return;
        // The press became a pan, so no placement is coming: a hover preview left on screen
        // would ride along with the sheet and promise a point where none will land.
        if (move.kind === 'started') setPreview(null);
        const rect = svgRef.current?.getBoundingClientRect();
        if (rect) setBox(panSketchFrame(held.session.payload, { x: move.dx, y: move.dy }, rect));
        return;
      }
    }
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
    const held = gesture.current;
    gesture.current = null;
    if (!held) return;
    switch (held.kind) {
      case 'transform':
        if (held.session.phase === 'moving') props.dispatch({ type: 'sketch-drag-end' });
        return;
      case 'object':
        if (held.session.phase === 'moving') props.dispatch({ type: 'sketch-drag-end' });
        else handleTap(event);
        return;
      case 'blob': {
        setBlobPreview(null);
        if (isTap(held.session, event)) return;
        const spot = view.toModel(event);
        if (!spot) return;
        const path = cloudPath(held.session.payload, spot);
        // Select the object we are about to add. Besides making the just-drawn plane's label
        // immediately editable, predicting through the model keeps this exact even when ids
        // contain gaps after Undo/delete. The caption field is focused on arrival, which is
        // worth nothing while the column that holds it is collapsed.
        const prediction = addSketchBlob(sketch, path);
        props.dispatch({ type: 'add-sketch-blob', path });
        props.onSelect({ kind: 'blob', id: prediction.id });
        props.onRevealInspector?.();
        return;
      }
      case 'pencil': {
        setStrokePreview(null);
        const spot = view.toModel(event);
        if (spot) held.trail.push(spot);
        // A tap draws nothing, the same answer the cloud and the circle give — but the pencil
        // cannot ask it the way they do. `isTap` measures start to release, and a freehand
        // loop ends where it began, so that test would throw away a hand-drawn circle.
        // `simplifyStroke` weighs the trail it actually travelled instead.
        const path = simplifyStroke(held.trail, view.unitsPerPixel, gestureSlop(event.pointerType, 'click'));
        if (path) props.dispatch({ type: 'add-sketch-stroke', path });
        return;
      }
      case 'circle': {
        setCirclePreview(null);
        setPreview(null);
        if (isTap(held.session, event)) return;
        const rim = place(event);
        if (rim) props.dispatch({ type: 'add-sketch-circle', ...circleFrom(held.session.payload, rim.point as Pt2, props.anchorSnap) });
        return;
      }
      case 'place':
        // Always commits at the resolved final position, tap or drag alike: unlike a cloud
        // (meaningless at zero size, so a tap there cancels it), a single decisive tap is the
        // ordinary, common way to place a point at all.
        handleTap(event);
        setPreview(null);
        return;
      case 'marquee': {
        setMarqueePreview(null);
        if (isTap(held.session, event)) {
          handleTap(event);
          return;
        }
        const spot = view.toModel(event);
        if (!spot) return;
        const picked = objectsInRect(prepared, held.session.payload, spot);
        const next = isAdditive(event) ? [...selections, ...picked.filter((candidate) => !isSelected(candidate))] : picked;
        if (props.onSelectionsChange) props.onSelectionsChange(next);
        else props.onSelect(next[0] ?? null);
        return;
      }
      case 'pan':
        if (!held.only && isTap(held.session, event)) {
          handleTap(event);
          // As after `place`: the next hover move resolves a fresh preview against the
          // drawing the tap has just changed.
          setPreview(null);
        }
        return;
    }
  };

  /**
   * Everything in flight, dropped: the two ways a gesture can end without a release
   * (`pointercancel`, and losing the capture) mean exactly the same thing here.
   */
  const abandon = (): void => {
    const held = gesture.current;
    if (held?.kind === 'object' || held?.kind === 'transform') props.dispatch({ type: 'sketch-drag-cancel' });
    gesture.current = null;
    setBlobPreview(null);
    setStrokePreview(null);
    setCirclePreview(null);
    setMarqueePreview(null);
    setPreview(null);
    activeTouches.current.clear();
    pinch.current = null;
  };

  const handleDown = (event: PointerEvent): void => {
    const svg = svgRef.current;
    if (!box || !svg) return;
    capturePointer(svg, event);
    if (event.pointerType === 'touch') {
      activeTouches.current.set(event.pointerId, [event.clientX, event.clientY]);
      const touchEntries = [...activeTouches.current.entries()];
      const touches = touchEntries.map(([, point]) => point);
      if (touchEntries.length >= 2) {
        abandon();
        for (const [id, point] of touchEntries) activeTouches.current.set(id, point);
        const rect = svg.getBoundingClientRect();
        const midpoint: Pt2 = [(touches[0][0] + touches[1][0]) / 2, (touches[0][1] + touches[1][1]) / 2];
        const distance = Math.max(8, Math.hypot(touches[1][0] - touches[0][0], touches[1][1] - touches[0][1]));
        const anchor = screenPointInSketch(box, rect, { x: midpoint[0] - rect.left, y: midpoint[1] - rect.top });
        if (!anchor) return;
        pinch.current = { box, midpoint, distance, anchor: [anchor[0], anchor[1]] };
        return;
      }
    }
    const pan = (only: boolean): void => {
      gesture.current = { kind: 'pan', session: beginGesture(event, box), only };
    };
    // “Pan” is the hand: the whole left gesture goes to the sheet, nothing is placed and
    // nothing is selected. The middle button does the same under any tool.
    if (event.button === 1 || (event.button === 0 && mode === 'pan')) {
      pan(true);
      return;
    }
    if (event.button !== 0) return;
    if (props.relationPick) {
      const blob = blobAt(prepared, view, view.toModel(event), event.pointerType);
      if (blob) props.onRelationBlobPick?.(blob.id);
      return;
    }
    const spot = view.toModel(event);
    if (mode === 'select') {
      const handle = transformHandleAt(prepared, view, event, selections, input.handleGap);
      if (handle) {
        gesture.current = { kind: 'transform', session: beginGesture(event, handle) };
        return;
      }
      // A rectangle must also be reachable when its natural starting point lies over a large
      // plane/cloud. Shift is the standard temporary mouse modifier; the persistent “Several”
      // switch provides the same gesture for touch and pen. A modifier tap still falls
      // through to `handleTap` on release and therefore keeps the additive-click contract.
      if (multiSelect || event.shiftKey) {
        if (spot) gesture.current = { kind: 'marquee', session: beginGesture(event, spot) };
        return;
      }
      const picked = objectAt(prepared, view, event);
      const additive = isAdditive(event);
      if (picked && (!additive || isSelected(picked))) {
        if (!isSelected(picked)) props.onSelect(picked);
        const refs = isSelected(picked) && selections.length > 0 ? selections : [picked];
        if (spot) gesture.current = { kind: 'object', session: beginGesture(event, { kind: 'objects', refs }), last: spot };
        return;
      }
      if (picked) {
        pan(false);
        return;
      }
      if (spot) gesture.current = { kind: 'marquee', session: beginGesture(event, spot) };
      return;
    }
    if (mode === 'blob') {
      if (spot) {
        gesture.current = { kind: 'blob', session: beginGesture(event, spot) };
        return;
      }
    } else if (mode === 'pencil') {
      if (spot) {
        gesture.current = { kind: 'pencil', trail: [spot] };
        setStrokePreview([spot]);
        return;
      }
    } else if (mode === 'circle') {
      // The centre is placed like any other spot — on a point, on a line, on the grid — so a
      // circle can be centred exactly on something rather than near it.
      const placement = place(event);
      if (placement) {
        gesture.current = { kind: 'circle', session: beginGesture(event, [placement.point[0], placement.point[1]] as Pt2) };
        setPreview(placement);
        return;
      }
    } else if (placing && event.pointerType !== 'mouse') {
      // A mouse press falls through to `pan(false)` below: see the file's opening comment.
      gesture.current = { kind: 'place' };
      setPreview(place(event));
      return;
    }
    pan(false);
  };

  // Escape belongs to the in-flight gesture before it belongs to selection or the active
  // tool. External transaction endings (toolbar Undo or keyboard Delete in `App`) also
  // clear the local gesture so a late pointermove cannot resurrect a cancelled drag.
  const draggingObject = (): boolean => gesture.current?.kind === 'object' || gesture.current?.kind === 'transform';
  useEffect(() => {
    const keyDown = (event: KeyboardEvent): void => {
      if (!svgRef.current?.isConnected || event.key !== 'Escape' || !draggingObject()) return;
      event.preventDefault();
      abandon();
    };
    window.addEventListener('keydown', keyDown);
    return () => window.removeEventListener('keydown', keyDown);
  });
  useEffect(() => {
    if (!props.dragging && draggingObject()) abandon();
  }, [props.dragging]);

  useNativePointerStream(svgRef, true, {
    down: handleDown,
    move: handleMove,
    up: handleUp,
    cancel: abandon,
    lostCapture: abandon,
    leave: () => setPreview(null),
  });

  return { preview, blobPreview, strokePreview, circlePreview, marqueePreview };
}
