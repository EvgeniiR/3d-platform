/**
 * The pointer on the drawing: a tap that picks, a press that drags a point, a long press and a
 * right click that open the object menu, the keys that belong to the drawing, and the hover that
 * lights what the pointer rests on.
 *
 * It decides nothing about the figure: what is under a screen point comes from the picker, what is
 * lit from the highlights, and every outcome is reported through `PointerCallbacks`.
 */

import * as THREE from 'three';

import type { SceneObjectSelection } from '../app/selection';
import { LONG_PRESS_MS, beginGesture, gestureSlop, isTap, type GestureSession } from '../input/gesture';
import type { DragConstraint } from '../model/drag';
import { polyhedronOfEdgeId } from '../model/polyhedra';
import type { CameraRig } from './cameraRig';
import { acceptsDelta } from './dragGuard';
import { selectionKey, type HitKey, type Highlights } from './highlights';
import { ANY_PICK, hoverKey, type PickedHit, type ScenePicker } from './picker';
import type { PreviewGhost } from './previewGhost';
import type { BodyPickHit, BodyPreview, FacePickHit, FacePreview, RenderFigure, ScenePickHit } from './renderFigure';
import type { CoordinateAxis } from '../model/coordinateFrame';
import type { DragAxis, PickKind } from './view';

/**
 * How fast a drag turns the scene, as OrbitControls' `rotateSpeed`. A finger on a board drags a
 * whole hand's width across a large glass and turned the figure about 90° in 150 px at the mouse's
 * speed; a finger has no fine positioning to lose, so it turns the scene slower. The mouse keeps its
 * own value: the change is for a coarse pointer only.
 */
export const MOUSE_ROTATE_SPEED = 0.75;
const TOUCH_ROTATE_SPEED = 0.4;

/** How long a finger's coordinate readout stays after release (`releaseFingerReadout`). */
const FINGER_READOUT_MS = 2500;

/** The offset of a keyboard-opened menu from the object's highlight — in CSS pixels. */
const KEYBOARD_MENU_OFFSET = 12;

/** Whether text is being typed now: then the keys belong to the field, not to the drawing. */
function typingInto(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLElement && target.isContentEditable;
}

export interface PointerCallbacks {
  /** Optional guided-workspace filter shared by tap and hover; camera gestures stay untouched. */
  allowPracticePick?: (hit: { kind: string; id?: string; pointIds?: readonly string[] }) => boolean;
  onPracticeMiss?: () => void;
  onPickPoint(id: string, additive: boolean): void;
  /**
   * `polyhedronId` is set when the line is a side of a polyhedron on chosen points: such a
   * side is drawn from the object and is no segment of the scene, so what a press selects
   * is the object.
   */
  onPickSegment(pointIds: [string, string], at: [number, number, number], additive: boolean, polyhedronId?: string): void;
  onPickCircle(id: string, at: [number, number, number], additive: boolean): void;
  /** A press on an axis of the coordinate frame; it is a target only while the axes are shown. */
  onPickAxis(axis: CoordinateAxis, at: [number, number, number], additive: boolean): void;
  /** A press on the drawn grid, where it is a target: the plane Oxy at `at`. */
  onPickGrid(at: [number, number, number]): void;
  onPickSection(id: string, at: [number, number, number], additive: boolean): void;
  onPickPolygon?(id: string, additive: boolean): void;
  /** A press on a stroke of a teacher's mark. */
  onPickMark(id: string, additive: boolean): void;
  /** A body capture inside the fill of a polyhedron on points. */
  onPickPolyhedron(id: string, additive: boolean): void;
  onPickPolyhedronFace?(id: string, ids: string[], additive: boolean): void;
  onPickFace(pointIds: string[], hit: FacePickHit, additive: boolean): void;
  /** A click on a round body: it can be inserted into the statement or into a task field. */
  onPickBody(id: string, hit: BodyPickHit, additive: boolean): void;
  /**
   * The click landed on nothing: no point, line, face or solid under it — not merely
   * none of what the current tool catches, but nothing at all. «None of these» is an
   * answer too, and outside it takes the selection off.
   */
  onPickNothing(): void;
  /**
   * Secondary-click accelerator. Every command is also available in the inspector, but
   * only here is the place known: the menu carries it along so that its entries act
   * where the finger pointed rather than merely turning a tool on.
   */
  onContextObject(selection: SceneObjectSelection | null, hit: ScenePickHit | null, clientX: number, clientY: number): void;
  onHoverPoint(id: string | null): void;
  /** A point was dragged — called once, when the cursor has gone past the threshold. */
  onDragStart(id: string): void;
  onDragMove(id: string, at: [number, number, number]): void;
  onDragEnd(): void;
  /** The gesture was interrupted (Escape, pointercancel): the point must be returned to its place. */
  onDragCancel(): void;
  /**
   * The drag has frozen or has not started, and why. Staying silent here is not allowed: at the
   * board a frozen gesture is indistinguishable from a hung program.
   */
  onDragStatus(status: DragFreezeReason | null): void;
  /**
   * A drag gesture is in progress. Outside this is needed for exactly one thing: Escape cancels
   * what was begun, and while the gesture is alive it belongs to the gesture, not to leaving the mode.
   */
  onDragActive(active: boolean, freeCoordinates?: boolean): void;
  /**
   * What appears and where if the user clicks this place on the face. It is computed by the same
   * function as the click itself, so the highlight cannot diverge from the action.
   */
  previewFace(pointIds: string[], hit: FacePickHit): FacePreview | null;
  previewCircle(id: string, at: [number, number, number]): FacePreview | null;
  previewAxis(axis: CoordinateAxis, at: [number, number, number]): FacePreview | null;
  previewGrid(at: [number, number, number]): FacePreview | null;
  /** The same for a segment: what appears and where on a click at this place. */
  previewSegment(pointIds: string[], at: [number, number, number]): FacePreview | null;
  /** The exact snapped point and surface promised by a click on a round solid. */
  previewBody(id: string, hit: BodyPickHit): BodyPreview | null;
}

/** Why the drag froze: the ray grazes the drag surface or the frame came out discontinuous. */
export type DragFreezeReason = 'grazing' | 'discontinuous';

/**
 * The quantities frozen for the duration of a gesture. While the pointer is not released, the
 * drag is computed in the same frame of reference in which it began: the camera, the drag
 * surface and the scene size must not change because of the drag itself.
 */
interface FrozenProjection {
  plane: THREE.Plane;
  worldPerPixel: number;
  sceneRadius: number;
}

/** The gesture lifecycle: candidate → active → (frozen ⇄ active) → commit | cancelled. */
interface DragSession {
  gesture: GestureSession<null>;
  id: string;
  constraint: DragConstraint;
  /** The drag direction, read at the press. */
  vertical: boolean;
  /** The point's position at the moment of the grab — all displacements are counted from it. */
  startPosition: THREE.Vector3;
  /** The intersection of the ray with the frozen plane at the moment of the grab. */
  grab: THREE.Vector3;
  frozen: FrozenProjection;
  phase: 'active' | 'frozen';
  freezeReason: DragFreezeReason | null;
  /** The last accepted position and the screen point corresponding to it. */
  last: THREE.Vector3;
  lastX: number;
  lastY: number;
  moved: boolean;
}

export interface PointerHost {
  readonly element: HTMLElement;
  readonly callbacks: PointerCallbacks;
  readonly picker: ScenePicker;
  readonly highlights: Highlights;
  readonly ghost: PreviewGhost;
  readonly rig: CameraRig;
  figure(): RenderFigure;
  /** Whether the frame loop runs: a scene nobody sees takes no keys. */
  looping(): boolean;
  sceneRadius(): number;
  /** The first selected object, the one the keyboard menu speaks about. */
  primarySelection(): SceneObjectSelection | null;
  positionOf(id: string): THREE.Vector3 | null;
  /** The markers of draggable points follow the pointer kind and the drag mode. */
  rebuildMarkers(): void;
  invalidate(): void;
  /** A drag has ended: a camera frame deferred during it can be taken now. */
  dragReleased(): void;
}

export class PointerController {
  /** The order in which hits are resolved: the nearer to the start, the more the click is won. */
  pickOrder: readonly PickKind[] = ['point', 'segment', 'face', 'body'];
  /** Whether a press on an object `pickOrder` ignores is a miss — see `setPickOrder`. */
  private strayIsMiss = false;
  private pickRoutes = true;
  /**
   * A finger or a pen was used last. Specifically last, not «the device is such»:
   * a mouse is also connected to a board, and a media query will not report a change mid-lesson.
   */
  coarse = false;
  dragEnabled = false;
  private dragAxis: DragAxis = 'plane';
  draggable = new Map<string, DragConstraint>();
  private drag: DragSession | null = null;
  private dragStatus: DragFreezeReason | null = null;
  private pointerDown: GestureSession<null> | null = null;
  private secondaryPointer: { x: number; y: number; moved: boolean } | null = null;
  private suppressNextContextMenu = false;
  private pendingContextMenu: {
    selection: SceneObjectSelection | null;
    hit: ScenePickHit | null;
    clientX: number;
    clientY: number;
  } | null = null;
  /**
   * A finger placed on the drawing and not yet lifted: a long press grows out of it. It lives
   * exactly from the press to the release, so it is stored as one field next to the right-button
   * state — it is the same gesture, only by another pointer.
   */
  private longPress: { timer: number; pointerId: number; x: number; y: number; slop: number } | null = null;
  /**
   * The last pointer movement that has not been resolved into hover yet.
   *
   * A mouse sends movements faster than the scene is drawn, and each one costs a ray cast
   * through the figure and a rebuilt ghost point. One per frame is all the drawing can
   * show, so the events are collected and the newest is answered when the frame comes.
   */
  private hoverPending: PointerEvent | null = null;
  /** Ends the coordinate readout a finger raised — see `releaseFingerReadout`. */
  private fingerReadoutTimer: number | null = null;

  constructor(private readonly host: PointerHost) {
    const element = host.element;
    element.addEventListener('pointerdown', this.handlePointerDown);
    element.addEventListener('pointerup', this.handlePointerUp);
    element.addEventListener('pointermove', this.handlePointerMove);
    element.addEventListener('pointerleave', this.handlePointerLeave);
    element.addEventListener('pointercancel', this.handlePointerCancel);
    element.addEventListener('lostpointercapture', this.handlePointerCancel);
    element.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('keydown', this.handleKeyDown);
  }

  /** Whether a point is being dragged. */
  get dragging(): boolean {
    return this.drag !== null;
  }

  dispose(): void {
    this.cancelFingerReadout();
    this.cancelLongPress();
    const element = this.host.element;
    element.removeEventListener('pointerdown', this.handlePointerDown);
    element.removeEventListener('pointerup', this.handlePointerUp);
    element.removeEventListener('pointermove', this.handlePointerMove);
    element.removeEventListener('pointerleave', this.handlePointerLeave);
    element.removeEventListener('pointercancel', this.handlePointerCancel);
    element.removeEventListener('lostpointercapture', this.handlePointerCancel);
    element.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('keydown', this.handleKeyDown);
  }

  /** The drawing is no longer looked at: what was collected or armed is dropped. */
  suspend(): void {
    this.hoverPending = null;
    this.cancelLongPress();
  }

  /**
   * Which objects intercept a press before the rest.
   *
   * While a point is being placed on a face, the invisible cylinder around an edge must
   * not eat the press at the face's rim.
   *
   * `strayIsMiss` says what a press on an object this order ignores means. In a tool it
   * means nothing: «Перенести точку» resolves a press over points alone, and a poke at a
   * face there must not read as a miss and drop the selection. While a request waits for
   * an operand it *is* a miss and is answered as one — a miss costs the teacher nothing
   * there, and silence after a press that visibly landed on the drawing reads as a fault.
   */
  setPickOrder(order: readonly PickKind[], strayIsMiss = false, pickRoutes = true): void {
    this.pickOrder = [...order];
    this.strayIsMiss = strayIsMiss;
    this.pickRoutes = pickRoutes;
  }

  /** Whether point dragging is enabled. In other modes pressing on a point rotates the camera. */
  setDragEnabled(enabled: boolean): void {
    if (this.dragEnabled === enabled) return;
    this.dragEnabled = enabled;
    if (!enabled) this.cancelDrag();
    this.host.rebuildMarkers();
  }

  /** Which points can be moved and along which surface each one travels. */
  setDraggable(constraints: ReadonlyMap<string, DragConstraint>): void {
    this.draggable = new Map(constraints);
    if (this.drag && !this.draggable.has(this.drag.id)) this.cancelDrag();
    this.host.rebuildMarkers();
  }

  /**
   * Where dragging a free point leads: horizontally or in height.
   * Set by an on-screen button so as to work without a keyboard; Shift temporarily swaps the
   * choice for the opposite — the familiar mouse shorthand.
   */
  setDragAxis(axis: DragAxis): void {
    this.dragAxis = axis;
  }

  private handlePointerDown = (event: PointerEvent): void => {
    this.host.invalidate();
    // The canvas is a clear, non-textual destination: pressing it dismisses an
    // accidental browser text selection before the gesture becomes a pick or orbit.
    if (event.button === 0) window.getSelection()?.removeAllRanges();
    // A movement collected before the press does not describe the press.
    this.hoverPending = null;
    this.cancelFingerReadout();
    this.notePointerKind(event);
    this.cancelLongPress();
    // The previous suppression belonged to the previous press: a new one starts the count afresh.
    this.suppressNextContextMenu = false;
    // A secondary click belongs to the context menu and must never also become a tap.
    if (event.button !== 0) {
      this.pointerDown = null;
      if (event.button === 2) {
        this.secondaryPointer = { x: event.clientX, y: event.clientY, moved: false };
      }
      return;
    }
    // The previous refusal has been explained and is no longer relevant: the next press starts afresh.
    this.setDragStatus(null);
    // A drag intercepts the press before the orbit, but only on the point itself:
    // from any other place the scene still rotates.
    if (this.dragEnabled && event.button === 0 && this.startDrag(event)) return;
    this.pointerDown = beginGesture(event, null);
    this.armLongPress(event);
  };

  /**
   * A long press by a finger is the right button of an interactive board.
   *
   * A mouse does not get here: it already has a right click, and a held left button
   * must not suddenly start to mean a menu. The gesture is not started either where the press has
   * already been taken by a point drag: it does not reach this line.
   */
  private armLongPress(event: PointerEvent): void {
    if (event.pointerType === 'mouse') return;
    // A second finger on the glass is already a pinch: the menu grows neither from it nor from
    // the first finger that waited for it.
    if (!event.isPrimary) return;
    const { clientX, clientY, pointerType } = event;
    this.longPress = {
      timer: window.setTimeout(() => this.openLongPressMenu(clientX, clientY, pointerType), LONG_PRESS_MS),
      pointerId: event.pointerId,
      x: clientX,
      y: clientY,
      // The threshold is the same one past which a press turns into a scene rotation: one number
      // for both outcomes, otherwise a gap with no meaning would remain between them.
      slop: gestureSlop(pointerType, 'drag'),
    };
  }

  private cancelLongPress(): void {
    if (!this.longPress) return;
    clearTimeout(this.longPress.timer);
    this.longPress = null;
  }

  private openLongPressMenu(clientX: number, clientY: number, pointerType: string): void {
    this.longPress = null;
    // The same touch must not also become a tap: the press has already been answered with a menu.
    // For the right button this is decided by `secondaryPointer`, for a finger — by the click gesture removed.
    this.pointerDown = null;
    // For its long press the browser also answers with a `contextmenu` event. There is one menu per
    // press, so the next such event is skipped.
    this.suppressNextContextMenu = true;
    const target = this.menuTargetAt({ clientX, clientY, pointerType });
    this.host.callbacks.onContextObject(target.selection, target.hit, clientX, clientY);
  }

  private handlePointerUp = (event: PointerEvent): void => {
    this.host.invalidate();
    this.cancelLongPress();
    if (event.pointerType !== 'mouse') this.releaseFingerReadout();
    if (event.button === 2) {
      const moved = Boolean(this.secondaryPointer?.moved);
      this.suppressNextContextMenu = moved;
      this.secondaryPointer = null;
      const pending = this.pendingContextMenu;
      this.pendingContextMenu = null;
      if (!moved && pending) {
        this.host.callbacks.onContextObject(pending.selection, pending.hit, pending.clientX, pending.clientY);
      }
      return;
    }
    if (this.drag) {
      this.endDrag();
      return;
    }

    const start = this.pointerDown;
    this.pointerDown = null;
    if (!start || !isTap(start, event)) return;

    const hit = this.host.picker.pick(event, this.pickOrder, this.pickRoutes);
    if (!hit) {
      // A tool does not catch everything: in «Перенести точку» a click is resolved over
      // points alone. A place counts as empty only when nothing at all is under it —
      // otherwise a poke at a face mid-move would read as a miss and drop the selection.
      if (this.strayIsMiss || !this.host.picker.pick(event, ANY_PICK)) this.host.callbacks.onPickNothing();
      return;
    }
    if (this.host.callbacks.allowPracticePick && !this.host.callbacks.allowPracticePick(hit)) {
      this.host.callbacks.onPracticeMiss?.();
      return;
    }
    // A touch gives no hover, so a tap on a point itself shows its coordinates — for as long as
    // `releaseFingerReadout` allows after the finger has left the glass.
    const additive = event.ctrlKey || event.metaKey;
    if (hit.kind === 'point') {
      this.focusPoint(hit.id);
      // The finger is already up: nothing else would end the readout of the point it tapped.
      if (event.pointerType !== 'mouse') this.releaseFingerReadout();
    }
    if (hit.kind === 'point') this.host.callbacks.onPickPoint(hit.id, additive);
    else if (hit.kind === 'body') this.host.callbacks.onPickBody(hit.id, { at: hit.at }, additive);
    else if (hit.kind === 'circle') this.host.callbacks.onPickCircle(hit.id, hit.at, additive);
    else if (hit.kind === 'axis') this.host.callbacks.onPickAxis(hit.axis, hit.at, additive);
    else if (hit.kind === 'grid') this.host.callbacks.onPickGrid(hit.at);
    else if (hit.kind === 'section') this.host.callbacks.onPickSection(hit.id, hit.at, additive);
    else if (hit.kind === 'polygon') this.host.callbacks.onPickPolygon?.(hit.id, additive);
    else if (hit.kind === 'mark') this.host.callbacks.onPickMark(hit.id, additive);
    else if (hit.kind === 'polyhedron-face') this.host.callbacks.onPickPolyhedronFace?.(hit.polyhedronId, hit.pointIds, additive);
    else if (hit.kind === 'polyhedron') this.host.callbacks.onPickPolyhedron(hit.id, additive);
    else if (hit.kind === 'segment') {
      this.host.callbacks.onPickSegment(hit.pointIds as [string, string], hit.at, additive, polyhedronOfEdgeId(hit.segmentId) ?? undefined);
    } else this.host.callbacks.onPickFace(hit.pointIds, { corners: hit.corners, at: hit.at }, additive);
  };

  private handleContextMenu = (event: MouseEvent): void => {
    this.host.invalidate();
    event.preventDefault();
    if (this.suppressNextContextMenu) {
      this.suppressNextContextMenu = false;
      return;
    }
    const target = this.menuTargetAt({
      clientX: event.clientX,
      clientY: event.clientY,
      pointerType: 'mouse',
    });
    if (this.secondaryPointer) {
      this.pendingContextMenu = {
        selection: target.selection,
        hit: target.hit,
        clientX: event.clientX,
        clientY: event.clientY,
      };
      return;
    }
    this.host.callbacks.onContextObject(target.selection, target.hit, event.clientX, event.clientY);
  };

  /**
   * What object is under this screen point and where exactly on it — one resolution.
   *
   * A right click, a finger long press and the Menu key open the same menu, so the hit is
   * computed for them by one function: they cannot diverge. The pick radius is taken by the
   * pointer kind — a finger aims more coarsely than a mouse.
   */
  private menuTargetAt(sample: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>): {
    selection: SceneObjectSelection | null;
    hit: ScenePickHit | null;
  } {
    const picked = this.host.picker.pick(
      sample,
      this.pickOrder.includes('polyhedron-face') ? ANY_PICK : ANY_PICK.filter((kind) => kind !== 'polyhedron-face'),
    );
    // `ANY_PICK` has no grid; the narrowing is for the type.
    const hit = picked?.kind === 'grid' ? null : picked;
    const selection: SceneObjectSelection | null = !hit
      ? null
      : hit.kind === 'point'
        ? { kind: 'point', id: hit.id }
        : hit.kind === 'segment'
          ? polyhedronOfEdgeId(hit.segmentId) !== null
            ? { kind: 'polyhedron', id: polyhedronOfEdgeId(hit.segmentId) as string }
            : hit.segmentKind === 'edge'
              ? {
                  kind: 'edge',
                  key: hit.segmentId.replace(/^topology-/, ''),
                  pointIds: hit.pointIds as [string, string],
                }
              : { kind: 'segment', id: hit.segmentId, pointIds: hit.pointIds as [string, string] }
          : hit.kind === 'axis'
            ? { kind: 'axis', axis: hit.axis }
            : hit.kind === 'circle'
              ? { kind: 'circle', id: hit.id }
              : hit.kind === 'mark'
                ? { kind: 'mark', id: hit.id }
                : hit.kind === 'section' || hit.kind === 'polygon'
                  ? { kind: hit.kind, id: hit.id }
                  : hit.kind === 'polyhedron-face'
                    ? { kind: 'polyhedron-face', polyhedronId: hit.polyhedronId, ids: [...hit.pointIds] }
                    : hit.kind === 'polyhedron'
                      ? { kind: 'polyhedron', id: hit.id }
                      : hit.kind === 'body'
                        ? { kind: 'body', id: hit.id }
                        : { kind: 'face', ids: hit.pointIds };
    // The context action keeps the same location as ordinary placement, including
    // circle contours outside a supporting face. An existing point needs only its ID.
    const place: ScenePickHit | null = !hit
      ? null
      : hit.kind === 'face'
        ? { kind: 'face', ids: hit.pointIds, corners: hit.corners, at: hit.at }
        : hit.kind === 'body'
          ? { kind: 'body', id: hit.id, at: hit.at }
          : hit.kind === 'circle'
            ? { kind: 'circle', id: hit.id, at: hit.at }
            : hit.kind === 'segment'
              ? { kind: 'line', pointIds: hit.pointIds as [string, string], at: hit.at }
              : hit.kind === 'axis'
                ? { kind: 'axis', axis: hit.axis, at: hit.at }
                : hit.kind === 'section'
                  ? { kind: 'plane', id: hit.id, at: hit.at }
                  : null;
    return { selection, hit: place };
  }

  /** The «can be grabbed» halo is drawn for the pointer that is being used now. */
  private notePointerKind(event: PointerEvent): void {
    const coarse = event.pointerType !== 'mouse';
    if (this.coarse === coarse) return;
    this.coarse = coarse;
    this.host.rig.controls.rotateSpeed = coarse ? TOUCH_ROTATE_SPEED : MOUSE_ROTATE_SPEED;
    this.host.invalidate();
    this.host.rebuildMarkers();
  }

  private handlePointerMove = (event: PointerEvent): void => {
    this.notePointerKind(event);
    // The finger moved away — that is already a scene rotation, and no menu grows from it.
    if (this.longPress && this.longPress.pointerId === event.pointerId) {
      const drift = Math.hypot(event.clientX - this.longPress.x, event.clientY - this.longPress.y);
      if (drift > this.longPress.slop) this.cancelLongPress();
    }
    if (this.secondaryPointer && (event.buttons & 2) !== 0) {
      const distance = Math.hypot(event.clientX - this.secondaryPointer.x, event.clientY - this.secondaryPointer.y);
      if (distance > 5) {
        this.secondaryPointer.moved = true;
        this.suppressNextContextMenu = true;
      }
    }
    if (this.drag) {
      this.moveDrag(event);
      return;
    }
    if (this.pointerDown) return;
    // What remains is hover, and one resolution per frame is all of it the drawing can
    // show. The newest movement is kept; `animate` answers it.
    this.hoverPending = event;
  };

  /**
   * What the pointer is on: the halo, the highlight, and the ghost of the point to come.
   *
   * Called from the frame, on the newest collected movement. Neither the halo nor the
   * ghost asks for a frame here: `lightUp` and the ghost do that, each behind its
   * own «has anything changed» guard, so a pointer crossing an empty part of the drawing
   * costs no redraw at all.
   */
  applyPendingHover(): void {
    const event = this.hoverPending;
    this.hoverPending = null;
    // A press or a drag owns the pointer; what was collected before it is not about it.
    if (!event || this.drag || this.pointerDown) return;
    const picked = this.host.picker.pick(event, this.pickOrder, this.pickRoutes);
    const hit = picked && (!this.host.callbacks.allowPracticePick || this.host.callbacks.allowPracticePick(picked)) ? picked : null;
    const bodyPreview = hit?.kind === 'body' ? this.host.callbacks.previewBody(hit.id, { at: hit.at }) : null;
    const id = hit && hit.kind === 'point' ? hit.id : null;
    const grabbable = id !== null && this.dragEnabled && this.draggable.has(id);
    this.host.element.style.cursor = grabbable ? 'grab' : hit ? 'pointer' : 'default';
    this.lightUp(hit ? hoverKey(hit, bodyPreview) : null);
    this.updatePreview(hit, bodyPreview);
  }

  /**
   * A ghost of what will appear on a click: the point in its place — already with snapping taken
   * into account — and, if a segment is started, a dotted line to it. The place is computed by the same function as the click.
   */
  private updatePreview(hit: PickedHit | null, bodyPreview: BodyPreview | null): void {
    if (!this.host.ghost.enabled) {
      this.host.ghost.show(null);
      return;
    }
    let preview: FacePreview | null = null;
    if (hit?.kind === 'face') {
      preview = this.host.callbacks.previewFace(hit.pointIds, { corners: hit.corners, at: hit.at });
    } else if (hit?.kind === 'segment') {
      preview = this.host.callbacks.previewSegment(hit.pointIds, hit.at);
    } else if (hit?.kind === 'circle') {
      preview = this.host.callbacks.previewCircle(hit.id, hit.at);
    } else if (hit?.kind === 'axis') {
      preview = this.host.callbacks.previewAxis(hit.axis, hit.at);
    } else if (hit?.kind === 'grid') {
      preview = this.host.callbacks.previewGrid(hit.at);
    } else if (hit?.kind === 'point') {
      const position = this.host.positionOf(hit.id);
      const point = this.host.figure().points.find((p) => p.id === hit.id);
      if (position && point) preview = { at: [position.x, position.y, position.z], label: point.name };
    } else if (hit?.kind === 'body') {
      preview = bodyPreview;
    }
    this.host.ghost.show(preview);
  }

  /**
   * The object being talked about now: under the cursor, under a finger or in a drag.
   *
   * One at a time — each frame lands on exactly one kind, so the halo of a segment, a face or a
   * point is cleared when the cursor moves to something else. Nothing here asks for a frame
   * unless the object really changed, so a pointer crossing an empty part of the drawing costs
   * no redraw at all.
   */
  private lightUp(next: HitKey | null): void {
    const before = this.host.highlights.hovered;
    if (!this.host.highlights.setHovered(next)) return;
    this.host.invalidate();
    const surface = next?.kind === 'body' && next.surface ? `${next.id}:${next.surface}` : null;
    if (surface) this.host.element.dataset.hoveredBodySurface = surface;
    else delete this.host.element.dataset.hoveredBodySurface;
    if (before?.kind === 'point' || next?.kind === 'point') {
      const id = next?.kind === 'point' ? next.id : null;
      this.host.callbacks.onHoverPoint(id);
    }
  }

  /** The point a finger holds or a drag moves; `null` lets go of it only if it is what is on focus. */
  focusPoint(id: string | null): void {
    if (id !== null) this.lightUp({ kind: 'point', id });
    else if (this.host.highlights.hovered?.kind === 'point') this.lightUp(null);
  }

  /**
   * How long the coordinates of a point stay in the corner after a finger has left the glass.
   *
   * A finger has no hover, so a touch shows them itself — while it holds a point and for a moment
   * after, long enough to read the numbers of the point just dropped. Nothing else ends them on a
   * board: there is no pointer to leave, so a readout left standing would stay until the next
   * point is touched. Hover feedback must not outlive its touch.
   */
  private releaseFingerReadout(): void {
    this.cancelFingerReadout();
    if (this.host.highlights.hovered?.kind !== 'point') return;
    this.fingerReadoutTimer = window.setTimeout(() => {
      this.fingerReadoutTimer = null;
      // A press that has begun since owns the readout again.
      if (!this.drag && !this.pointerDown) this.focusPoint(null);
    }, FINGER_READOUT_MS);
  }

  private cancelFingerReadout(): void {
    if (this.fingerReadoutTimer === null) return;
    window.clearTimeout(this.fingerReadoutTimer);
    this.fingerReadoutTimer = null;
  }

  private handlePointerLeave = (event: PointerEvent): void => {
    if (this.drag) return;
    this.host.invalidate();
    this.hoverPending = null;
    this.host.ghost.show(null);
    // A finger «leaves» the screen right after the touch, yet the coordinates must be read
    // only after the point has been released. So the point is let go of only for a mouse.
    if (event.pointerType === 'mouse' || this.host.highlights.hovered?.kind !== 'point') this.lightUp(null);
  };

  private handlePointerCancel = (event: PointerEvent): void => {
    this.host.invalidate();
    this.hoverPending = null;
    if (event.pointerType !== 'mouse') this.releaseFingerReadout();
    this.cancelLongPress();
    this.secondaryPointer = null;
    this.suppressNextContextMenu = false;
    this.pendingContextMenu = null;
    this.cancelDrag();
  };

  /**
   * The keys that belong to the drawing itself.
   *
   * Escape cancels a begun drag — on the board the path is duplicated by the «Отменить» (Cancel) button.
   * The Menu key and Shift+F10 open the menu of the selected object: the same menu as the
   * right click and the long press — otherwise there is no way to it without a mouse.
   */
  private handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.host.looping()) return;
    this.host.invalidate();
    if (event.key === 'Escape') {
      if (this.drag) this.cancelDrag();
      return;
    }
    if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return;
    // Coordinate entry takes the keys for itself: the object menu does not interrupt typing.
    if (typingInto(event.target)) return;
    event.preventDefault();
    this.openMenuForSelection();
  };

  /**
   * The menu of the selected object, opened from the keyboard.
   *
   * The place is right at the object: a menu in a corner of the canvas would not say what it is
   * about. The screen point is computed by the same projection by which vertex labels are laid out.
   * If nothing is selected, the menu speaks of the drawing itself and stands in the middle of the
   * canvas; it stands there too when the selection has gone out of frame. A keyboard has no press
   * point, so there are no «here» items in such a menu either — exactly as in the inspector.
   */
  private openMenuForSelection(): void {
    const rect = this.host.element.getBoundingClientRect();
    const centre = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    const primary = this.host.primarySelection();
    const anchor = primary && primary.kind !== 'figure' ? this.host.highlights.anchorOf(selectionKey(primary)) : null;
    if (!anchor) {
      this.host.callbacks.onContextObject(null, null, centre.x, centre.y);
      return;
    }
    const at = this.host.picker.toScreen(anchor);
    // A small offset from the object: a menu corner placed exactly on it would cover
    // its highlight — and that is what says what the menu is about.
    this.host.callbacks.onContextObject(
      primary,
      null,
      at ? at.x + KEYBOARD_MENU_OFFSET : centre.x,
      at ? at.y + KEYBOARD_MENU_OFFSET : centre.y,
    );
  }

  // ────────────────────────────── dragging ──────────────────────────────

  /**
   * Did the press land on a draggable point? Then we capture the pointer and silence the orbit.
   *
   * The gesture does not start until the ray has lain on the drag surface: previously in this
   * case the grab was taken with zero offset, and the first accepted frame teleported the point
   * to where the ray had hit.
   */
  private startDrag(event: PointerEvent): boolean {
    const hit = this.host.picker.pick(event, ['point']);
    if (!hit || hit.kind !== 'point') return false;
    const constraint = this.draggable.get(hit.id);
    if (!constraint) return false;
    const position = this.host.positionOf(hit.id);
    if (!position) return false;

    const vertical = this.verticalDrag(event.shiftKey);
    const plane = this.dragPlane(constraint, position, vertical);
    this.host.picker.aim(event);
    const grab = this.rayOnPlane(plane);
    if (!grab) {
      this.setDragStatus('grazing');
      return false;
    }

    const rect = this.host.element.getBoundingClientRect();
    this.host.callbacks.onDragActive(true, constraint.kind === 'space');
    this.drag = {
      gesture: beginGesture(event, null),
      id: hit.id,
      constraint,
      vertical,
      startPosition: position.clone(),
      grab,
      frozen: {
        plane,
        worldPerPixel: this.host.rig.worldPerPixel(grab, this.host.picker.ray.direction.dot(plane.normal), Math.max(rect.height, 1)),
        sceneRadius: this.host.sceneRadius(),
      },
      phase: 'active',
      freezeReason: null,
      last: position.clone(),
      lastX: event.clientX,
      lastY: event.clientY,
      moved: false,
    };
    this.host.rig.controls.enabled = false;
    this.host.element.setPointerCapture(event.pointerId);
    this.host.element.style.cursor = 'grabbing';
    // During a drag the coordinates show in a corner of the scene — that is the feedback on the board.
    this.focusPoint(hit.id);
    this.setDragStatus(null);
    return true;
  }

  /**
   * A drag frame.
   *
   * The drag plane and the scene radius are taken once, at the grab. They must not be recomputed
   * from the point's current position: the plane would chase the point it itself leads,
   * and accelerate it — that is how jumps of thousands of units came about.
   */
  private moveDrag(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag) return;
    this.host.invalidate();

    this.host.picker.aim(event);
    const at = this.rayOnPlane(drag.frozen.plane);
    if (!at) {
      this.freezeDrag('grazing');
      return;
    }

    const target = drag.startPosition.clone().add(at.sub(drag.grab));
    // In height the point moves strictly up and down: x and y stay as they were.
    if (drag.constraint.kind === 'space' && drag.vertical) {
      target.x = drag.startPosition.x;
      target.y = drag.startPosition.y;
    }

    const screenDelta = Math.hypot(event.clientX - drag.lastX, event.clientY - drag.lastY);
    if (!acceptsDelta(target.distanceTo(drag.last), screenDelta, drag.frozen)) {
      this.freezeDrag('discontinuous');
      return;
    }

    if (!drag.moved) {
      if (Math.hypot(event.clientX - drag.gesture.startX, event.clientY - drag.gesture.startY) < gestureSlop(event.pointerType, 'drag')) {
        return;
      }
      drag.moved = true;
      this.host.callbacks.onDragStart(drag.id);
    }

    drag.last.copy(target);
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    if (drag.phase === 'frozen') this.setDragStatus(null);
    drag.phase = 'active';
    this.host.callbacks.onDragMove(drag.id, [target.x, target.y, target.z]);
  }

  /**
   * The frame is rejected: we do not move the point and measure the next frame from the last accepted
   * state. Freezing silently is not allowed — on a board it looks like a hung program.
   */
  private freezeDrag(reason: DragFreezeReason): void {
    const drag = this.drag;
    if (!drag || (drag.phase === 'frozen' && drag.freezeReason === reason)) return;
    drag.phase = 'frozen';
    this.setDragStatus(reason);
  }

  private setDragStatus(status: DragFreezeReason | null): void {
    if (this.drag) this.drag.freezeReason = status;
    if (this.dragStatus === status) return;
    this.dragStatus = status;
    this.host.callbacks.onDragStatus(status);
  }

  private endDrag(): void {
    const drag = this.drag;
    if (!drag) return;
    this.releaseDrag(drag);
    if (drag.moved) this.host.callbacks.onDragEnd();
  }

  /** The gesture is interrupted: the point returns to its place rather than staying where it was caught. */
  cancelDrag(): void {
    const drag = this.drag;
    if (!drag) return;
    this.releaseDrag(drag);
    if (drag.moved) this.host.callbacks.onDragCancel();
  }

  private releaseDrag(drag: DragSession): void {
    this.drag = null;
    this.host.callbacks.onDragActive(false);
    this.setDragStatus(null);
    this.host.rig.controls.enabled = true;
    this.host.element.style.cursor = 'default';
    if (this.host.element.hasPointerCapture(drag.gesture.pointerId)) {
      this.host.element.releasePointerCapture(drag.gesture.pointerId);
    }
    // The camera frame was deferred while the gesture ran: now it can be fitted.
    this.host.dragReleased();
  }

  /**
   * Shift temporarily swaps the chosen drag direction for the opposite one.
   * It is read once, at the press: changing the drag surface mid-gesture means
   * taking the grab anew in a frame the gesture has already shifted.
   */
  private verticalDrag(shift: boolean): boolean {
    return (this.dragAxis === 'vertical') !== shift;
  }

  /** The drag surface as a plane: the mouse ray is led along it. */
  private dragPlane(constraint: DragConstraint, position: THREE.Vector3, vertical: boolean): THREE.Plane {
    if (constraint.kind === 'plane') {
      const normal = new THREE.Vector3(...constraint.normal).normalize();
      return new THREE.Plane().setFromNormalAndCoplanarPoint(normal, new THREE.Vector3(...constraint.origin));
    }

    if (constraint.kind === 'line') {
      const from = new THREE.Vector3(...constraint.from);
      const direction = new THREE.Vector3(...constraint.to).sub(from).normalize();
      // A plane containing the line and turned toward the camera: we lead along it, and the
      // model projects the point onto the line itself.
      const toCamera = this.host.rig.towardEye(from);
      const normal = toCamera.addScaledVector(direction, -toCamera.dot(direction));
      if (normal.lengthSq() < 1e-12) normal.set(0, 0, 1);
      return new THREE.Plane().setFromNormalAndCoplanarPoint(normal.normalize(), from);
    }

    if (vertical) {
      // The vertical: a plane through the point, turned toward the camera but standing upright.
      const toCamera = this.host.rig.towardEye(position);
      toCamera.z = 0;
      if (toCamera.lengthSq() < 1e-12) toCamera.set(0, -1, 0);
      return new THREE.Plane().setFromNormalAndCoplanarPoint(toCamera.normalize(), position);
    }
    return new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1), position);
  }

  /**
   * The point where the mouse ray meets the plane.
   * A grazing ray (a top view when dragging vertically) is discarded: it carries the point
   * away by kilometres from one pixel of jitter.
   */
  private rayOnPlane(plane: THREE.Plane): THREE.Vector3 | null {
    if (Math.abs(this.host.picker.ray.direction.dot(plane.normal)) < 0.12) return null;
    return this.host.picker.ray.intersectPlane(plane, new THREE.Vector3());
  }
}
