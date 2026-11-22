/**
 * Pointing at a flat drawing: the hit test, the gestures and the placement preview that the net and
 * the orthographic drawing share.
 *
 * The two panels differ only in what their drawing is made of. Each describes that as a
 * `FlatSurface` (its marks, line targets, section strokes and how a spot on the sheet maps to a face
 * or a body); everything that follows — what a press names, the order in which a tap is read, the
 * drag that pans, the wheel that zooms, the ghost point under the cursor — is decided here once, so
 * the two drawings cannot answer the same press differently (D-073).
 */
import { type MouseEvent as ReactMouseEvent, type RefObject, type WheelEvent as ReactWheelEvent, useRef, useState } from 'react';
import { tr } from '../i18n/messages';
import type { StatementReference } from '../app/document';
import type { InteractionMode } from '../app/store';
import type { OperandKind, SceneObjectSelection } from '../app/selection';
import type { Pt2, Vec } from '../geometry/vec';
import { advanceGesture, beginGesture, capturePointer, isTap, pickRadiusPx, type GestureSession } from '../input/gesture';
import { markTakesPress } from '../scene/segmentPick';
import { pickCircleOnScreen, sectionBoundaryPickTargets } from '../scene/circlePicking';
import type { LabelScale } from '../scene/view';
import type { RenderFigure } from '../scene/renderFigure';
import { svgScreenPoint } from './flat';
import type { FlatView, ViewBox } from './flatFrame';
import {
  areaContaining,
  findSegmentBetween,
  nearestLineTarget,
  nearestMark,
  nearestSegmentHit,
  nearestStroke,
  panBox,
  toSvg,
  zoomBox,
  type ToScreen,
} from './flatHitTest';
import { chooseFlatObject } from './flatPicking';
import { useNativePointerStream } from './nativePointer';

/** Which flat drawing a press came from; the context menu words its entries by it. */
type FlatDrawingKind = 'net' | 'projection';

/**
 * What every flat drawing is told by the application, identical for the net and the projection:
 * the render record, the mode, the waiting captures and the callbacks a press ends in. `App` builds
 * one object of this type and gives it to both panels.
 */
export interface FlatDrawingProps {
  figure: RenderFigure;
  mode: InteractionMode;
  showLabels: boolean;
  /**
   * The drawing's size — the same as for the 3D scene: «large» on a flat drawing and on the scene
   * means the same thing, because the teacher asks for one thing («can't be seen from the back
   * desk»), not for each drawing separately.
   */
  labelScale: LabelScale;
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
    drawing: FlatDrawingKind,
    selection: SceneObjectSelection | null,
    clientX: number,
    clientY: number,
    fitView: () => void,
  ) => void;
  /**
   * The length of an edge in the short notation — «4», «4√2»: all the edges are labelled at once,
   * and an approximation on each would be noise. The form is chosen by App, computed by
   * `segmentLength`. null — for an edge degenerated into a point.
   */
  lengthOf: (a: string, b: string) => string | null;
  onPickCircle: (id: string, at: Vec) => void;
  onPreviewCircle: (id: string, at: Vec) => { at: Vec; label: string } | null;
  onPickPoint: (id: string) => void;
  onPickSegment: (ids: [string, string], at: Vec) => void;
  onPreviewSegment: (ids: [string, string], at: Vec) => { at: Vec; label: string } | null;
  onPickFace: (ids: string[], at: Vec) => void;
  onPreviewFace: (ids: string[], at: Vec) => { at: Vec; label: string } | null;
}

/** A line the pointer is on: the ends' ids, the place in space and, on a net, the face it was read on. */
interface FlatLineHit {
  ids: [string, string];
  at: Vec;
  distance: number;
  face?: number;
}

/** What a panel's drawing is made of, in the drawing's own coordinates (y up). */
export interface FlatSurface {
  kind: FlatDrawingKind;
  /** Whether the drawing has anything to point at; the pointer stream is attached only then. */
  active: boolean;
  /** Every point mark drawn; a point on a seam may be drawn more than once. */
  marks: readonly { pointId: string; at: Pt2 }[];
  /** The thin line targets that are drawn, named by the ids of the line's ends. */
  lineTargets: readonly { a: string; b: string; from: Pt2; to: Pt2; routePoint?: string }[];
  /** Where a point of a face-bound circle lies on the drawing. */
  circleToFlat: (point: Vec, circleId: string) => Pt2 | null;
  /** The ghost point for a circle: where a place in space is drawn. */
  circleSpaceToFlat: (circleId: string, at: Vec) => Pt2 | null;
  /** The sides of every drawn section, and the pieces of a round section's contour. */
  sectionStrokes: readonly { id: string; kind?: 'polygon'; a: Pt2; b: Pt2 }[];
  /** The pieces of every drawn mark of the teacher: a thin target of the select mode, ahead of everything else. */
  markStrokes?: readonly { id: string; a: Pt2; b: Pt2 }[];
  /** The areas a section covers (the fill takes no press of its own); the net has none. */
  sectionAreas?: readonly { id: string; kind?: 'polygon'; corners: readonly Pt2[] }[];
  /** The faces of the polyhedra on points drawn filled, one area per face; the net has none (D-001). */
  polyhedronTargetAt?: (spot: Pt2) => { id: string; ids: readonly string[] } | null;
  /** Where the line stands on the drawing, once per place the drawing shows it. */
  segmentCandidates: (source: RenderFigure['segments'][number]) => {
    a: Pt2;
    b: Pt2;
    spaceA: Vec;
    spaceB: Vec;
    face?: number;
  }[];
  /** The selection a line named on the drawing stands for. */
  lineSelection: (a: string, b: string) => SceneObjectSelection | null;
  /** The ghost point for a line: where a place in space is drawn. */
  lineSpaceToFlat: (face: number | undefined, at: Vec) => Pt2 | null;
  /** What a spot on the sheet names when nothing thinner was hit: a face or, if allowed, a body. */
  areaReference: (spot: Pt2 | null, allowBodies: boolean) => StatementReference | null;
  /** The face under a spot and the place in space, for the pick that follows a selection. */
  faceTargetAt: (spot: Pt2) => { ids: string[]; space: Vec } | null;
  /** The ghost point for a spot on a face or a round body. */
  areaPreview: (spot: Pt2 | null) => { at: Pt2; label: string } | null;
  /** A tap on a spot that was not a thin target: places on a face or, where placing, on a body. */
  tapArea: (spot: Pt2 | null, placing: boolean) => void;
}

type PointerLike = Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType' | 'target'>;

export interface FlatDrawingInteraction {
  /** The ghost point of a placement under the cursor, in the drawing's coordinates. */
  preview: { at: Pt2; label: string } | null;
  /** Whether a press places points (the points and draw modes). */
  placing: boolean;
  /** The screen point in the drawing's coordinates. */
  at: (event: { clientX: number; clientY: number }) => Pt2 | null;
  zoom: (factor: number, around?: Pt2) => void;
  onWheel: (event: ReactWheelEvent) => void;
  onContextMenu: (event: ReactMouseEvent) => void;
}

export function useFlatDrawingInteraction(
  svgRef: RefObject<SVGSVGElement | null>,
  view: FlatView,
  props: FlatDrawingProps,
  surface: FlatSurface,
): FlatDrawingInteraction {
  const { box, setBox, fit } = view;
  const [preview, setPreview] = useState<{ at: Pt2; label: string } | null>(null);
  const drag = useRef<GestureSession<ViewBox> | null>(null);
  const placing = props.mode === 'points' || props.mode === 'draw';

  const at = (event: { clientX: number; clientY: number }): Pt2 | null => {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return null;
    const user = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return [user.x, -user.y];
  };

  const screenMap = (): ToScreen | null => {
    const svg = svgRef.current;
    return svg ? (flat) => svgScreenPoint(svg, toSvg(flat)) : null;
  };

  const referenceAt = (event: PointerLike, allowBodies = true): StatementReference | null => {
    const toScreen = screenMap();
    if (!toScreen) return null;
    const pointer: Pt2 = [event.clientX, event.clientY];
    const reach = pickRadiusPx(event.pointerType);

    const mark = nearestMark(surface.marks, pointer, reach, toScreen);
    if (mark) return { kind: 'point', pointId: mark.id };

    const pickRoutes = props.mode === 'select' && !props.referencePickActive && !props.taskPickActive && !props.wantedOperands;
    const targets = pickRoutes ? surface.lineTargets : surface.lineTargets.filter((line) => line.routePoint === undefined);
    const line = nearestLineTarget(targets, pointer, reach, toScreen);
    if (line) return { kind: 'line', a: line.a, b: line.b };

    const bodyId =
      allowBodies && event.target instanceof Element ? event.target.closest<SVGGElement>('[data-body-id]')?.dataset.bodyId : undefined;
    if (bodyId) return { kind: 'body', bodyId };

    return surface.areaReference(at(event), allowBodies);
  };

  const circleAt = (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>) => {
    const toScreen = screenMap();
    if (!toScreen || props.taskPickActive || props.referencePickActive) return null;
    const circles =
      placing && surface.kind === 'projection'
        ? [...props.figure.circles, ...sectionBoundaryPickTargets(props.figure.sections)]
        : props.figure.circles;
    return pickCircleOnScreen(
      circles,
      [event.clientX, event.clientY],
      (point, circle) => {
        const flat = surface.circleToFlat(point, circle.id);
        return flat ? toScreen(flat) : null;
      },
      pickRadiusPx(event.pointerType),
    );
  };

  /** An auxiliary polygon answers object captures; a section can also answer a plane field. */
  const planarPickable = (target: { kind?: 'polygon' }): boolean => {
    if (props.referencePickActive || (props.taskPickActive && (!props.planePickActive || target.kind === 'polygon'))) return false;
    return props.wantedOperands == null || props.wantedOperands.includes(target.kind ?? 'section');
  };

  /** The nearest side of a section under the pointer — the same thin target as a line (D-073). */
  const sectionAt = (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>) => {
    const toScreen = screenMap();
    if (!toScreen) return null;
    return nearestStroke(
      surface.sectionStrokes.filter(planarPickable),
      [event.clientX, event.clientY],
      pickRadiusPx(event.pointerType),
      toScreen,
    );
  };

  /**
   * The section the pointer stands inside, if any.
   *
   * The fill takes no press of its own (`pointer-events: none`), so the face beneath it
   * still answers `referenceAt`; what is inside the cut is decided here, geometrically,
   * and `chooseFlatObject` puts that answer ahead of the face — the same order the spatial
   * scene follows, so that one drawing does not name the cut where another names the
   * face under it (D-092). Thin targets still win: a side, an edge or a point over the
   * polygon is reached before its area.
   */
  const sectionAreaAt = (event: Pick<PointerEvent, 'clientX' | 'clientY'>) => {
    const toScreen = screenMap();
    if (!toScreen) return null;
    return areaContaining((surface.sectionAreas ?? []).filter(planarPickable), [event.clientX, event.clientY], toScreen);
  };

  /** The nearest filled secondary face in the displayed polyhedron layer. */
  const polyhedronAreaAt = (event: Pick<PointerEvent, 'clientX' | 'clientY'>) => {
    if (props.taskPickActive || props.referencePickActive) return null;
    const spot = at(event);
    return spot ? (surface.polyhedronTargetAt?.(spot) ?? null) : null;
  };

  const lineAt = (
    event: Pick<PointerEvent, 'clientX' | 'clientY'>,
    reference: Extract<StatementReference, { kind: 'line' }>,
  ): FlatLineHit | null => {
    const toScreen = screenMap();
    if (!toScreen) return null;
    const source = findSegmentBetween(props.figure.segments, reference.a, reference.b);
    if (!source) return null;
    const hit = nearestSegmentHit(surface.segmentCandidates(source), [event.clientX, event.clientY], toScreen);
    return hit
      ? {
          ids: [source.aId, source.bId],
          at: hit.at,
          distance: hit.distance,
          ...(hit.candidate.face === undefined ? {} : { face: hit.candidate.face }),
        }
      : null;
  };

  /** The nearest piece of a mark under the pointer; no capture that waits for an operand takes it. */
  const markAt = (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>): SceneObjectSelection | null => {
    const toScreen = screenMap();
    if (!toScreen || !surface.markStrokes || props.taskPickActive || props.referencePickActive || props.wantedOperands) return null;
    const pointer: Pt2 = [event.clientX, event.clientY];
    const hit = nearestStroke(surface.markStrokes, pointer, pickRadiusPx(event.pointerType), toScreen);
    if (!hit) return null;
    // A tick stands across its own line: the line takes the press within its stroke (`markTakesPress`).
    const line = nearestLineTarget(surface.lineTargets, pointer, Infinity, toScreen);
    return markTakesPress(line?.distance ?? null) ? { kind: 'mark', id: hit.id } : null;
  };

  const objectAt = (event: PointerLike): SceneObjectSelection | null => {
    const mark = markAt(event);
    if (mark) return mark;
    const reference = referenceAt(event, !props.taskPickActive);
    const picked = chooseFlatObject(
      reference,
      circleAt(event),
      sectionAt(event),
      reference?.kind === 'line' ? lineAt(event, reference) : null,
      props.wantedOperands ?? null,
      sectionAreaAt(event),
      polyhedronAreaAt(event),
    );
    if (!picked) return null;
    if (picked.kind === 'face') return { kind: 'face', ids: [...picked.refs] };
    if (picked.kind !== 'line') return picked;
    return surface.lineSelection(picked.a, picked.b);
  };

  const handleMove = (event: PointerEvent): void => {
    const held = drag.current;
    if (held) {
      const move = advanceGesture(held, event, 'click');
      if (move.kind === 'below-slop') return;
      const canvas = svgRef.current?.getBoundingClientRect();
      if (!canvas) return;
      setBox(panBox(held.payload, move.dx, move.dy, canvas));
      setPreview(null);
      return;
    }

    if (!placing) return;
    const reference = referenceAt(event, false);
    const circle = circleAt(event);
    const line = reference?.kind === 'line' ? lineAt(event, reference) : null;
    if (reference?.kind === 'point') {
      const toScreen = screenMap();
      const distance = (point: Pt2) => {
        const screen = toScreen?.(point);
        return screen ? Math.hypot(screen[0] - event.clientX, screen[1] - event.clientY) : Infinity;
      };
      const mark = surface.marks
        .filter((item) => item.pointId === reference.pointId)
        .sort((first, second) => distance(first.at) - distance(second.at))[0];
      setPreview(mark ? { at: mark.at, label: tr('существующая точка') } : null);
      return;
    }
    if (line && (!circle || line.distance <= circle.distance + 0.01)) {
      const shown = props.onPreviewSegment(line.ids, line.at);
      const flat = shown ? surface.lineSpaceToFlat(line.face, shown.at) : null;
      setPreview(shown && flat ? { at: flat, label: shown.label } : null);
      return;
    }
    if (circle) {
      const shown = props.onPreviewCircle(circle.id, circle.at);
      const flat = shown ? surface.circleSpaceToFlat(circle.id, shown.at) : null;
      setPreview(shown && flat ? { at: flat, label: shown.label } : null);
      return;
    }
    setPreview(surface.areaPreview(at(event)));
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
      if (selection.kind === 'face') {
        const spot = at(event);
        const target = spot ? surface.faceTargetAt(spot) : null;
        if (target) props.onPickFace(target.ids, target.space);
      }
      return;
    }
    if (props.mode === 'move') return;
    if (placing && !props.taskPickActive) {
      const reference = referenceAt(event, false);
      if (reference?.kind === 'point') {
        props.onPickPoint(reference.pointId);
        return;
      }
      const circle = circleAt(event);
      const line = reference?.kind === 'line' ? lineAt(event, reference) : null;
      if (line && (!circle || line.distance <= circle.distance + 0.01)) {
        props.onPickSegment(line.ids, line.at);
        return;
      }
      if (circle) {
        props.onPickCircle(circle.id, circle.at);
        return;
      }
    }
    surface.tapArea(at(event), placing);
  };

  const zoom = (factor: number, around?: Pt2): void => {
    setBox((current) => (current ? zoomBox(current, factor, around) : current));
  };

  useNativePointerStream(svgRef, surface.active, {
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

  return {
    preview,
    placing,
    at,
    zoom,
    onWheel: (event) => zoom(event.deltaY > 0 ? 1.1 : 1 / 1.1, at(event) ?? undefined),
    onContextMenu: (event) => {
      event.preventDefault();
      props.onContextObject?.(
        surface.kind,
        objectAt({ clientX: event.clientX, clientY: event.clientY, pointerType: 'mouse', target: event.target }),
        event.clientX,
        event.clientY,
        fit,
      );
    },
  };
}
