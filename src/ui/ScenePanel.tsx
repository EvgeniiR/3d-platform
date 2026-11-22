import { tr } from '../i18n/messages';
/**
 * The 3D scene. Nothing takes permanent vertical space from it: the coordinates of the point
 * under the cursor and the tool's clarifications lie as floating groups over the canvas, while
 * the camera views, the tabs and the display switches stand in the shared strips of the central
 * column. The canvas therefore does not change size either when the mode changes or when a form
 * appears — so a click lands where it was aimed.
 */

import { type ReactNode, useLayoutEffect, useEffect, useImperativeHandle, useRef, useState, type RefObject } from 'react';
import type { FoldPlan } from '../geometry/foldPlan';
import type { Vec } from '../geometry/vec';
import { sceneCover } from './drawerCover';
import { dimensionalPlain, scaleLabelPlain, type MeasureScale } from '../math/dimension';
import { decimalLabel } from '../i18n/numbers';
import { renderedGridCell, renderedSnapStep } from '../scene/gridCell';
import type { BodyPickHit, BodyPreview, FacePickHit, FacePreview, PracticeTarget, RenderFigure, ScenePickHit } from '../scene/renderFigure';
import type { CoordinateAxis } from '../model/coordinateFrame';
import type { FitRequest } from '../app/store/framing';
import type { DragAxis, LabelScale, PickKind, Projection, StandardView, ViewportFlags } from '../scene/view';
import type { DragFreezeReason } from '../scene/pointerController';
import { drawnFlags } from '../scene/axes';
import { Viewport } from '../scene/viewport';
import type { DragConstraint } from '../model/drag';
import type { Cue } from '../solve/types';
import type { InteractionMode } from '../app/store';
import { selectionKey, type OperandKind, type SceneObjectSelection } from '../app/selection';
import { Button, Segmented, Switch } from './atoms';
import { SegmentEndForm } from './SegmentEndForm';
import { NotesButton, SceneInk, type NotesController } from './SceneInk';
import type { InkSession } from './sceneInk';

/** What the scene reports outwards — to the shared status line under the drawings and to the rail. */
export interface SceneReport {
  /** The figure is unfolded at least a little: clicks on it do not work in this state. */
  unfolded: boolean;
  /** Unfolded by more than half — then the rail's button folds it back. */
  folded: boolean;
  freeze: DragFreezeReason | null;
  /** A point is being moved: Escape belongs to the gesture meanwhile. */
  dragging: boolean;
  /** One unit is too short on the screen to draw the unit vectors: the view menu says so beside their switch. */
  unitVectorsShort?: boolean;
}

/**
 * The tool rail and the tab panel live outside the scene, while the camera and the unfolding
 * live inside it: this is the bridge. The animation frames do not rise to the top through it.
 */
export interface SceneController {
  toggleFold: () => void;
  setStandardView: (view: StandardView) => void;
  fitView: () => void;
  /** Fly the camera to look along a direction — a solution step's viewpoint (“View …”). */
  flyAlong: (direction: Vec, options?: { up?: Vec | null; aim?: Vec | null }) => void;
  /** Fly to the school view of a face — “Make this the front face”. Nothing while unfolded. */
  turnToFace: (ids: readonly string[]) => void;
  /** Give the keys back to the drawing: after a menu closes, the focus belongs to the canvas. */
  focusCanvas: () => void;
  /** Starts note editing over this drawing: the frame is measured here, where the host lives. */
  openNotes: () => void;
}

export interface ScenePanelProps {
  practiceTarget?: PracticeTarget | null;
  allowPracticePick?: (hit: { kind: string; id?: string; pointIds?: readonly string[] }) => boolean;
  /** Stops a request over several objects while the fixed lesson hides its floating strip. */
  onStopPracticeCapture?: (() => void) | null;
  onPracticeMiss?: () => void;
  active?: boolean;
  /** Changes whenever a drawer opens or closes, or the walkthrough starts or ends: an untouched automatic frame follows it. */
  drawers?: string;
  /**
   * The width of the task column beside the drawing, 0 where it is a drawer or closed (their
   * width is part of `drawers`). A change from one width to another — the teacher moved the
   * handle — refits an automatic frame once for the new canvas.
   */
  panelWidth?: number;
  /** False while the drawer that changed was opened by a press on the drawing: the camera then stays where it is. */
  followDrawers?: boolean;
  /** What shape the workspace gives the canvas; a change of it fits an untouched camera once. */
  layout?: string;
  /** Opens live, screen-fixed temporary notes; the frame is the size of this drawing's host. */
  onOpenNotes: (frame: { width: number; height: number }) => void;
  /** Notes session is workspace-owned and survives this panel being unmounted. */
  notes: InkSession;
  onNotesChange: (change: (current: InkSession) => InkSession) => void;
  notesController: RefObject<NotesController | null>;
  /** Through it the rail reaches the unfolding without lifting the animation frames to the top. */
  controller: RefObject<SceneController | null>;
  /** The scene's state for the shared status line: it changes rarely, not frame by frame. */
  onReport: (report: SceneReport) => void;
  figure: RenderFigure;
  /** Every developable component that moves under the one fold control. */
  foldPlan: FoldPlan;
  cues: readonly Cue[];
  /** The active solution picture alone; hover highlights cannot request a camera turn. */
  stepCues?: readonly Cue[];
  /** Non-disclosing extents of the prepared explanation. */
  framingCues: readonly Cue[];
  /** The cues of each step, in order: those near the figure join the opening frame, the rest widen it when shown. */
  framingSteps: readonly (readonly Cue[])[];
  /** The cues of the steps revealed so far: one that reaches past the frame widens an automatic camera. */
  revealedCues: readonly Cue[];
  selection: readonly string[];
  /**
   * Everything selected right now, in the order it was chosen: the drawing highlights
   * every member, and the first one is the object the length label stands beside.
   */
  selectedObjects: readonly SceneObjectSelection[];
  /**
   * The kinds of object a press may name right now, while an action over several objects
   * waits for its next operand. Absent in ordinary work.
   */
  wantedOperands?: readonly OperandKind[] | null;
  /**
   * The finished size of the selected object — the very string that stands first in the
   * inspector; null when the switch is off or there is nothing to measure.
   */
  measure: string | null;
  flags: ViewportFlags;
  /** The size of the readable parts of the drawing; not a flag — see `PresentationState.labelScale`. */
  labelScale: LabelScale;
  /** How the scene is drawn: perspective or parallel projection; see `PresentationState.projection`. */
  projection: Projection;
  refitToken: number;
  /** The points a coordinate construction created: the figure is fitted when some are off the canvas. */
  fitRequest: FitRequest;
  mode: InteractionMode;
  /** A temporary choice of a reference for the statement does not change the main construction mode. */
  referencePickActive?: boolean;
  /** A task target is waiting for a round solid from the drawing. */
  bodyPickActive?: boolean;
  /** A point, line, or plane slot is waiting; unrelated circles and bodies must not intercept it. */
  taskPickActive?: boolean;
  /** The waiting field is a plane field: a section on the drawing answers it (`pick-section`). */
  planePickActive?: boolean;
  /** Which points can be moved with the mouse and over which surface each one travels. */
  draggable: ReadonlyMap<string, DragConstraint>;
  /** Where the move of a free point leads — chosen with a button, without the keyboard. */
  dragAxis: DragAxis;
  /** The first end of a started segment: the highlight of the future segment stretches from it. */
  segmentStart: string | null;
  /** A segment is started — the second end can be given by coordinates. */
  awaitingSegmentEnd: boolean;
  /** Whether a click is attracted to the vertices, midpoints and the grid of quarters. */
  faceSnap: boolean;
  onFaceSnapChange: (value: boolean) => void;
  /** Whether the computation of hidden lines is available for the verified surface. */
  dashedAvailable: boolean;
  onPickPoint: (id: string, additive: boolean) => void;
  onHoverPoint: (id: string | null) => void;
  onPickSegment: (ids: [string, string], at: [number, number, number], additive: boolean, polyhedronId?: string) => void;
  onPickPolyhedron: (id: string, additive: boolean) => void;
  onPickPolyhedronFace?: (id: string, ids: string[], additive: boolean) => void;
  onPickCircle: (id: string, at: [number, number, number], additive: boolean) => void;
  onPickAxis: (axis: CoordinateAxis, at: [number, number, number], additive: boolean) => void;
  onPickGrid: (at: [number, number, number]) => void;
  onPickSection: (id: string, at: [number, number, number], additive: boolean) => void;
  onPickPolygon?: (id: string, additive: boolean) => void;
  onPickMark: (id: string, additive: boolean) => void;
  onPickFace: (ids: string[], hit: FacePickHit, additive: boolean) => void;
  onPickBody: (id: string, hit: BodyPickHit, additive: boolean) => void;
  /** A click that missed everything: no object of the drawing was under the pointer. */
  onPickNothing: () => void;
  onContextObject: (
    selection: SceneObjectSelection | null,
    /** The place of a click, when a point can be built from it: a face, a round body, a line. */
    hit: ScenePickHit | null,
    clientX: number,
    clientY: number,
  ) => void;
  onDragStart: (id: string) => void;
  onDragMove: (id: string, at: [number, number, number]) => void;
  onDragEnd: () => void;
  /** The gesture is aborted: the point returns to where it was taken. */
  onDragCancel: () => void;
  /** Exact placement promised by a circle contour click. */
  onPreviewCircle: (id: string, at: [number, number, number]) => FacePreview | null;
  /** The same for a coordinate axis: the coordinate the press would give. */
  onPreviewAxis: (axis: CoordinateAxis, at: [number, number, number]) => FacePreview | null;
  onPreviewGrid: (at: [number, number, number]) => FacePreview | null;
  /** Exact placement promised by a face click. */
  onPreviewFace: (ids: string[], hit: FacePickHit) => FacePreview | null;
  /** The same for a segment: where and what will appear on a click on it. */
  onPreviewSegment: (ids: string[], at: [number, number, number]) => FacePreview | null;
  /** The same promise for a snapped point on a round-solid surface. */
  onPreviewBody: (id: string, hit: BodyPickHit) => BodyPreview | null;
  onDragAxisChange: (axis: DragAxis) => void;
  onFinishSegmentAt: (x: string, y: string, z: string) => void;
  onCancelSegment: () => void;
  onFlagChange: (key: keyof ViewportFlags, value: boolean) => void;
  /** The unit of length a is on — the coordinate fields show a coefficient, not a number. */
  scale: MeasureScale;
}

/**
 * What a click catches at all in each mode. Listed is exactly what the mode answers with a deed:
 * otherwise an invisible cylinder of an edge or a vertex intercepted a click meant for a face,
 * and it silently vanished.
 */
const PICK_ORDER: Record<InteractionMode, readonly PickKind[]> = {
  // “Pan” is the sketch's hand: there the whole gesture goes into moving the sheet. It has
  // no button in the 3D scene's own rail, yet the scene does see the mode — with “figure
  // beside” on it stands on screen beside the sketch and receives the same shared `mode`.
  // There is nothing here for it to pick: the tool moves the sheet next door, it does not
  // build on the figure.
  pan: [],
  // A section is selected, not built upon: it appears here and nowhere else. Its outline
  // takes a click like a line; its fill competes with the faces below by depth.
  select: ['mark', 'point', 'segment', 'axis', 'circle', 'section', 'polygon', 'polyhedron-face', 'polyhedron', 'body', 'face'],
  // Existing points and straight lines keep priority at shared locations. A circle
  // contour precedes the face beneath it, including beyond the face polygon.
  // The grid is the last target of the tools that place a point, and only where the scene has no figure.
  // A plane in space takes a point as a face does; the cut of a body takes none (D-103).
  points: ['point', 'segment', 'axis', 'circle', 'window', 'face', 'body', 'grid'],
  draw: ['point', 'segment', 'axis', 'circle', 'window', 'face', 'body', 'grid'],
  move: ['point'],
  // Only the sketch page's own flat SVG (`SketchPanel.tsx`) ever sees these modes — the
  // 3D scene is never shown while it is open (see `withFigure` in `App.tsx`) — so there is
  // nothing for a click here to pick.
  blob: [],
  label: [],
  pencil: [],
  circle: [],
  angle: [],
};
// A polyhedron on points is named by its fill as well as by its sides wherever a press names an object.
const REFERENCE_PICK_ORDER: readonly PickKind[] = ['point', 'segment', 'polyhedron', 'body', 'face'];
const TASK_PICK_ORDER: readonly PickKind[] = ['point', 'segment', 'polyhedron', 'face'];
// A plane field also takes a section: it names the plane the section lies in.
const TASK_PLANE_PICK_ORDER: readonly PickKind[] = ['point', 'segment', 'section', 'face'];

/** Which drawn thing answers a request for an operand of this kind. */
const OPERAND_PICK: Record<OperandKind, PickKind> = {
  figure: 'face',
  polyhedron: 'polyhedron',
  'polyhedron-face': 'polyhedron-face',
  body: 'body',
  point: 'point',
  line: 'segment',
  face: 'face',
  'polyhedron-face': 'polyhedron-face',
  circle: 'circle',
  section: 'section',
  polygon: 'polygon',
  axis: 'axis',
};

/**
 * What may take a press while an action over several objects waits for its next operand.
 *
 * Only what can answer the request, in the ordinary order of thin targets — and a point
 * always, because hitting a vertex and being told “a line is required” is honest, while letting
 * the press fall through would hand it to one of the edges meeting there, chosen by
 * nothing the teacher can see. The same thought the other captures above are built on: a
 * mode that has asked for a solid lets nothing but solids be pressed.
 */
function operandPickOrder(wanted: readonly OperandKind[]): readonly PickKind[] {
  const kinds = new Set<PickKind>(['point', ...wanted.map((kind) => OPERAND_PICK[kind])]);
  return PICK_ORDER.select.filter((kind) => kinds.has(kind));
}

export function ScenePanel(props: ScenePanelProps): ReactNode {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<Viewport | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const suspendNotes = () => {
    const current = latest.current;
    const suspended = current.notesController.current?.run({ kind: 'suspend' });
    if (suspended === undefined) current.onNotesChange((notes) => ({ ...notes, editing: false }));
  };
  const lastRefit = useRef(-1);
  // Hovering lives in the panel itself: there is no need to drive it through the shared state,
  // and still less to redraw the whole page on every mouse movement.
  const [focused, setFocused] = useState<string | null>(null);
  // A frozen move is also a state of the view, not of the work: it arrives frame by frame.
  const [dragFreeze, setDragFreeze] = useState<DragFreezeReason | null>(null);
  const [dragging, setDragging] = useState(false);
  // The moved point is free (a coordinate triple): only then the step of the grid is what it snaps to.
  const [dragFree, setDragFree] = useState(false);
  const [unitVectorsShort, setUnitVectorsShort] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const viewport = new Viewport(host, {
      fitCover: () => sceneCover(host),
      allowPracticePick: (hit) => latest.current.allowPracticePick?.(hit) ?? true,
      onPracticeMiss: () => latest.current.onPracticeMiss?.(),
      onPickPoint: (id, additive) => latest.current.onPickPoint(id, additive),
      onPickSegment: (ids, at, additive, polyhedronId) => latest.current.onPickSegment(ids, at, additive, polyhedronId),
      onPickCircle: (id, at, additive) => latest.current.onPickCircle(id, at, additive),
      onPickAxis: (axis, at, additive) => latest.current.onPickAxis(axis, at, additive),
      onPickGrid: (at) => latest.current.onPickGrid(at),
      onPickSection: (id, at, additive) => latest.current.onPickSection(id, at, additive),
      onPickPolygon: (id, additive) => latest.current.onPickPolygon?.(id, additive),
      onPickMark: (id, additive) => latest.current.onPickMark(id, additive),
      onPickPolyhedron: (id, additive) => latest.current.onPickPolyhedron(id, additive),
      onPickPolyhedronFace: (id, ids, additive) => latest.current.onPickPolyhedronFace?.(id, ids, additive),
      onPickFace: (ids, hit, additive) => latest.current.onPickFace(ids, hit, additive),
      onPickBody: (id, hit, additive) => latest.current.onPickBody(id, hit, additive),
      onPickNothing: () => latest.current.onPickNothing(),
      onContextObject: (selection, hit, clientX, clientY) => latest.current.onContextObject(selection, hit, clientX, clientY),
      onHoverPoint: (id) => {
        setFocused(id);
        latest.current.onHoverPoint(id);
      },
      onDragStart: (id) => latest.current.onDragStart(id),
      onDragMove: (id, at) => latest.current.onDragMove(id, at),
      onDragEnd: () => latest.current.onDragEnd(),
      onDragCancel: () => latest.current.onDragCancel(),
      onDragStatus: (status) => setDragFreeze(status),
      onDragActive: (active, free) => {
        setDragging(active);
        setDragFree(active && free === true);
      },
      onUnitVectorsLength: (long) => setUnitVectorsShort(!long),
      previewCircle: (id, at) => latest.current.onPreviewCircle(id, at),
      previewAxis: (axis, at) => latest.current.onPreviewAxis(axis, at),
      previewGrid: (at) => latest.current.onPreviewGrid(at),
      previewFace: (ids, hit) => latest.current.onPreviewFace(ids, hit),
      previewSegment: (ids, at) => latest.current.onPreviewSegment(ids, at),
      previewBody: (id, hit) => latest.current.onPreviewBody(id, hit),
    });
    viewportRef.current = viewport;
    return () => {
      suspendNotes();
      latest.current.onHoverPoint(null);
      viewport.dispose();
      viewportRef.current = null;
    };
  }, []);

  /**
   * The scene draws on request, and this is the standing request behind all of the ones
   * below.
   *
   * Every effect in this panel tells the scene something, and every one of them has to
   * ask for a frame; so will the one written next. A forgotten request does not show up
   * as a red test — it shows up as a drawing frozen on the teacher's board. An effect
   * with no dependency list runs after every commit of this panel, which is after every
   * such conversation, and costs one frame per re-render — against the frame sixty times
   * a second that all of this is for.
   */
  useEffect(() => {
    viewportRef.current?.invalidate();
  });

  // A drawer opened or closed: the automatic frame, if the teacher has not moved the camera,
  // stands in what the drawers leave. On mount nothing is framed yet, so nothing happens.
  useEffect(() => {
    viewportRef.current?.refitToDrawers(props.followDrawers ?? true);
  }, [props.drawers]);

  // The workspace changed the canvas's own shape (“Walkthrough” in or out): one fit, not a stream
  // of them, so the frame is not chasing the canvas during an interaction.
  useEffect(() => {
    viewportRef.current?.refitToLayout();
  }, [props.layout]);

  // The column beside the drawing was widened or narrowed: the canvas changed shape, once,
  // after the handle was let go (the width is committed at the end of the drag). Opening or
  // closing the column (0 on one side) is not this effect's business.
  const lastPanelWidth = useRef(props.panelWidth ?? 0);
  useEffect(() => {
    const before = lastPanelWidth.current;
    const now = props.panelWidth ?? 0;
    lastPanelWidth.current = now;
    if (before > 0 && now > 0 && before !== now) viewportRef.current?.refitToLayout();
  }, [props.panelWidth]);

  useEffect(() => {
    const refit = lastRefit.current !== props.refitToken;
    lastRefit.current = props.refitToken;
    viewportRef.current?.setFigure(props.figure, { refit });
  }, [props.figure, props.refitToken]);

  const lastFit = useRef(props.fitRequest.token);
  useEffect(() => {
    if (lastFit.current === props.fitRequest.token) return;
    lastFit.current = props.fitRequest.token;
    viewportRef.current?.fitToShow(props.fitRequest.pointIds);
  }, [props.fitRequest]);

  useEffect(() => {
    viewportRef.current?.setFramingCues(props.framingCues, props.framingSteps);
  }, [props.framingCues, props.framingSteps, props.refitToken]);

  useEffect(() => {
    viewportRef.current?.widenFor(props.revealedCues);
  }, [props.revealedCues, props.framingCues, props.refitToken]);

  useEffect(() => {
    viewportRef.current?.setCues(props.cues);
  }, [props.cues]);

  useEffect(() => {
    viewportRef.current?.revealCues(props.stepCues ?? []);
  }, [props.stepCues]);

  // The lesson rebuilds its answer on every render, so the scene is told about it by what
  // it says rather than by the identity of the object that says it.
  const practiceTargetKey = props.practiceTarget
    ? props.practiceTarget.kind === 'point'
      ? `p:${props.practiceTarget.id}`
      : `l:${props.practiceTarget.a}:${props.practiceTarget.b}`
    : '';
  useEffect(() => {
    viewportRef.current?.setPracticeTarget(props.practiceTarget ?? null);
  }, [practiceTargetKey]);

  // The point ids the task data, an unfinished segment and a statement reference stand on
  // — not the chosen objects, which `selectedObjectsKey` below writes out.
  const pickedPointsKey = props.selection.join(',');
  useEffect(() => {
    viewportRef.current?.setSelection(pickedPointsKey === '' ? [] : pickedPointsKey.split(','));
  }, [pickedPointsKey]);

  // The whole selection written out, and never only its first members: a key that stopped
  // at the second one would leave a third selected object undrawn until some other change
  // happened to wake the scene up. The array itself is deliberately not a dependency —
  // what is selected is fully said by this text, while the array's identity is not.
  const selectedObjectsKey = props.selectedObjects.map(selectionKey).join(' ');
  useEffect(() => {
    viewportRef.current?.setSelectedObjects(props.selectedObjects);
  }, [selectedObjectsKey]);

  useEffect(() => {
    viewportRef.current?.setMeasure(props.measure);
  }, [props.measure, selectedObjectsKey]);

  useEffect(() => {
    viewportRef.current?.setFlags(drawnFlags(props.flags, props.scale));
    viewportRef.current?.setAxisUnit(props.scale.kind === 'unit' ? scaleLabelPlain(props.scale, 1) : '');
  }, [props.flags, props.scale]);

  useEffect(() => {
    viewportRef.current?.setLabelScale(props.labelScale);
  }, [props.labelScale]);

  useEffect(() => {
    viewportRef.current?.setProjection(props.projection);
  }, [props.projection]);

  useEffect(() => {
    const wanted = props.wantedOperands ?? null;
    const transientPick = props.referencePickActive || props.bodyPickActive || props.taskPickActive || wanted !== null;
    viewportRef.current?.setPickOrder(
      props.bodyPickActive
        ? ['body']
        : props.referencePickActive
          ? REFERENCE_PICK_ORDER
          : props.taskPickActive
            ? props.planePickActive
              ? TASK_PLANE_PICK_ORDER
              : TASK_PICK_ORDER
            : wanted
              ? operandPickOrder(wanted)
              : PICK_ORDER[props.mode],
      wanted !== null,
      !transientPick && props.mode === 'select',
    );
    viewportRef.current?.setDragEnabled(!transientPick && props.mode === 'move');
    viewportRef.current?.setPreviewEnabled(!transientPick && (props.mode === 'points' || props.mode === 'draw'));
  }, [props.bodyPickActive, props.mode, props.referencePickActive, props.taskPickActive, props.planePickActive, props.wantedOperands]);

  useEffect(() => {
    viewportRef.current?.setPreviewAnchor(props.segmentStart);
  }, [props.segmentStart]);

  useEffect(() => {
    viewportRef.current?.setDraggable(props.draggable);
  }, [props.draggable]);

  useEffect(() => {
    viewportRef.current?.setDragAxis(props.dragAxis);
  }, [props.dragAxis]);

  /**
   * The degree of unfolding lives here, not in the shared state: it is the view, not the work,
   * and there is no need to drive sixty frames a second through the reducer.
   */
  const [foldT, setFoldT] = useState(0);
  /**
   * The unfolding slider is shown. This is not the same as «the figure is unfolded»: taking the
   * slider to zero is an ordinary move of the presentation, and it must not vanish from under the
   * finger at zero. What removes it is the return to work, not the value.
   */
  const [foldOpen, setFoldOpen] = useState(false);
  const foldPlay = useRef(0);
  const foldPlanKey = useRef(props.foldPlan.key);

  const activeFoldT = foldPlanKey.current === props.foldPlan.key ? foldT : 0;

  useEffect(() => {
    viewportRef.current?.setFold(activeFoldT > 0 ? { plan: props.foldPlan, t: activeFoldT } : null);
  }, [activeFoldT, props.foldPlan]);

  // Replacing fold geometry closes the demonstration immediately. Comparing the key
  // during render makes the old progress inactive before effects get a chance to run.
  useEffect(() => {
    if (foldPlanKey.current === props.foldPlan.key) return;
    cancelAnimationFrame(foldPlay.current);
    foldPlanKey.current = props.foldPlan.key;
    viewportRef.current?.setFold(null);
    setFoldT(0);
    setFoldOpen(false);
  }, [props.foldPlan.key]);

  // The teacher took up work — the figure folds by itself. Otherwise the teacher at the board is
  // left with an unfolded figure on which nothing can be placed, and does not know why.
  useEffect(() => {
    cancelAnimationFrame(foldPlay.current);
    setFoldT(0);
    setFoldOpen(false);
  }, [props.mode]);

  useEffect(() => () => cancelAnimationFrame(foldPlay.current), []);

  /** A smooth playback to the target: this is what such presentations at the board are loved for. */
  const playFold = (to: number): void => {
    cancelAnimationFrame(foldPlay.current);
    // The system reduced-motion setting — the figure goes straight to the target state, without
    // the intermediate motion along the folds.
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setFoldT(to);
      return;
    }
    const from = activeFoldT;
    const started = performance.now();
    const duration = 1200 * Math.max(0.25, Math.abs(to - from));
    const step = (now: number) => {
      const share = Math.min(1, (now - started) / duration);
      // Smoothing at both ends: the motion starts and ends gently.
      const eased = share < 0.5 ? 2 * share * share : 1 - (-2 * share + 2) ** 2 / 2;
      setFoldT(from + (to - from) * eased);
      if (share < 1) foldPlay.current = requestAnimationFrame(step);
    };
    foldPlay.current = requestAnimationFrame(step);
  };

  // The unfolding button stands in the rail outside, while the animation frames stay here: there
  // is no need to drive sixty page redraws a second for the sake of a slider.
  useLayoutEffect(() => {
    viewportRef.current?.setActive(props.active !== false);
    if (props.active === false) {
      cancelAnimationFrame(foldPlay.current);
      if (latest.current.notes.editing) suspendNotes();
    }
  }, [props.active]);

  // Responsive layouts may keep the panel mounted while its paired figure is hidden.
  // A zero-sized host cannot provide a usable notes surface, so leave note editing
  // before the top-right controls disappear; completed notes remain in the session.
  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if ((width <= 0 || height <= 0) && latest.current.notes.editing) suspendNotes();
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  useImperativeHandle(props.controller, () => ({
    toggleFold: () => {
      foldPlanKey.current = props.foldPlan.key;
      setFoldOpen(true);
      playFold(activeFoldT > 0.5 ? 0 : 1);
    },
    setStandardView: (view: StandardView) => viewportRef.current?.setStandardView(view),
    fitView: () => viewportRef.current?.fitView(),
    // The flight aims into what an overlay drawer leaves of the canvas, read off the page.
    flyAlong: (direction: Vec, options?: { up?: Vec | null; aim?: Vec | null }) =>
      viewportRef.current?.flyAlong(direction, {
        ...options,
        cover: () => sceneCover(hostRef.current),
      }),
    turnToFace: (ids: readonly string[]) =>
      viewportRef.current?.turnToFace(ids, {
        cover: () => sceneCover(hostRef.current),
      }),
    focusCanvas: () => viewportRef.current?.focus(),
    openNotes: () => {
      const box = hostRef.current?.getBoundingClientRect();
      props.onOpenNotes({ width: box?.width ?? 1, height: box?.height ?? 1 });
    },
  }));

  // The status line is shared by the scene and the flat drawings, so what only the scene knows
  // about itself it reports outwards. The values are booleans: while the slider moves, none of
  // them changes, and the page is not redrawn.
  const unfolded = activeFoldT > 0;
  const folded = activeFoldT > 0.5;
  const { onReport } = props;
  useEffect(() => {
    onReport({ unfolded, folded, freeze: dragFreeze, dragging, unitVectorsShort });
  }, [onReport, unfolded, folded, dragFreeze, dragging, unitVectorsShort]);

  // The scene was taken off the screen — there is nothing more to tell about it. As a separate
  // effect, so that the reset happens exactly on unmount, not on every change.
  useEffect(() => () => onReport({ unfolded: false, folded: false, freeze: null, dragging: false }), [onReport]);

  const focusedPoint = focused === null ? null : props.figure.points.find((point) => point.id === focused);
  // What a cell of the grid is and what a moved point snaps to, in the document's own unit: read off the same
  // figure the grid is drawn from, so the number is the grid the class sees.
  const showsCell = props.flags.grid || props.flags.axes;
  const cellLabel = (length: number): string => dimensionalPlain(decimalLabel(String(length)), 1, props.scale);
  const cell = showsCell ? renderedGridCell(props.figure) : null;
  const snapLength = dragging && dragFree && props.faceSnap ? renderedSnapStep(props.figure) : null;

  return (
    <div className="scene-panel">
      <div className="viewport" ref={hostRef}>
        {props.notes.visible && hostRef.current ? (
          <SceneInk host={hostRef.current} session={props.notes} onChange={props.onNotesChange} controller={props.notesController} />
        ) : null}
        <div className="canvas-overlay canvas-overlay--top">
          {/* The coordinates of the point being talked about right now: under the cursor, under a
              finger or in a move. In the corner, so as not to clutter the drawing itself. */}
          <div className="overlay-group overlay-group--plain">
            {focusedPoint ? (
              <div className="scene-readout" data-testid="point-readout">
                <span className="scene-readout__name">{focusedPoint.name}</span>
                <span className="scene-readout__coords">{focusedPoint.coords}</span>
                {snapLength !== null ? (
                  <span className="scene-readout__step" data-testid="snap-step">
                    {tr('шаг {{0}}', [cellLabel(snapLength)])}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
          {cell !== null ? (
            <div className="overlay-group overlay-group--plain scene-cell-group">
              <span className="scene-cell" data-testid="grid-cell" data-cell={cell}>
                {tr('клетка {{0}}', [cellLabel(cell)])}
              </span>
            </div>
          ) : null}
          {!props.allowPracticePick && !props.notes.editing && props.notes.history.present.length > 0 ? (
            <div className="overlay-group overlay-group--plain scene-ink-launch">
              {props.notes.visible ? (
                <NotesButton
                  className="btn hit-target btn--ghost btn--sm"
                  onClick={() => props.onNotesChange((current) => ({ ...current, visible: false }))}
                >
                  {tr('Скрыть пометки')}
                </NotesButton>
              ) : (
                <NotesButton
                  className="btn hit-target btn--ghost btn--sm"
                  onClick={() => props.onNotesChange((current) => ({ ...current, visible: true }))}
                >
                  {tr('Показать пометки')}
                </NotesButton>
              )}
            </div>
          ) : null}
        </div>

        <div className="canvas-overlay canvas-overlay--bottom">
          {/*
            Clarifications of the current tool. An unfolded figure accepts no clicks,
            so in their place stands the unfolding slider: there is no point in showing the
            settings of a tool that cannot be worked with at the moment.
          */}
          <div className="overlay-group overlay-group--wrap">
            {foldOpen ? (
              <input
                type="range"
                className="fold-range"
                min={0}
                max={100}
                value={Math.round(activeFoldT * 100)}
                onChange={(event) => {
                  cancelAnimationFrame(foldPlay.current);
                  foldPlanKey.current = props.foldPlan.key;
                  setFoldT(Number(event.target.value) / 100);
                }}
                aria-label={tr('Степень раскрытия фигуры')}
              />
            ) : props.onStopPracticeCapture ? (
              /*
               * The way out of a running request, where the fixed lesson can show it.
               *
               * Its own strip hangs over the drawing, and the lesson asks the teacher to
               * press an object *on* the drawing — on a laptop the strip lands over the
               * very edge the step names. The lesson's card already carries the request in
               * words, so in the lesson the strip stays away and only its button comes
               * here, beside the one that cancels an unfinished segment.
               */
              <Button practiceTarget="capture-stop" onClick={props.onStopPracticeCapture}>
                {tr('Остановить выбор')}
              </Button>
            ) : props.awaitingSegmentEnd && props.allowPracticePick ? (
              <Button practiceTarget="cancel-segment" onClick={props.onCancelSegment}>
                {tr('Отменить отрезок')}
              </Button>
            ) : props.awaitingSegmentEnd ? (
              <SegmentEndForm onSubmit={props.onFinishSegmentAt} onCancel={props.onCancelSegment} scale={props.scale} />
            ) : (
              <>
                {props.mode === 'select' || props.allowPracticePick ? null : (
                  <Switch
                    checked={props.faceSnap}
                    onChange={props.onFaceSnapChange}
                    label={tr('К характерным точкам')}
                    title={tr(
                      'Щелчок притягивается к именуемой точке: вершина, середина ребра, центр грани, узел сетки. Поэтому с привязкой можно ставить точки и на то, чего не видно, — на отрезок за фигурой, внутри шара: результат назван и виден в списке. Без привязки точка встаёт ровно туда, куда щёлкнули, и остаётся безымянной.',
                    )}
                  />
                )}
                {/* The choice is for a free point: one on a plane or a line travels along it. */}
                {props.mode === 'move' &&
                (props.draggable.size === 0 || [...props.draggable.values()].some((constraint) => constraint.kind === 'space')) ? (
                  <Segmented
                    value={props.dragAxis}
                    onChange={props.onDragAxisChange}
                    options={[
                      { value: 'plane', label: tr('по горизонтали'), title: tr('Точка ходит по плоскости, высота не меняется') },
                      { value: 'vertical', label: tr('вверх и вниз'), title: tr('Точка меняет только высоту') },
                    ]}
                  />
                ) : null}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
