/** The shape of the board's state and the types every module of the store shares. */
import type { SolidMeasureOptions } from '../../solve/solidMeasureOptions';
import type { FitRequest } from './framing';
import type { SketchObjectRef } from '../../model/sketch';
import type { Scene, SketchLine } from '../../model/types';
import type { SlotValue, SolutionMethod, TaskKind } from '../../solve/types';
import type { DragAxis } from '../../scene/view';
import type { PresentationState, ClassVariantsSet, DocumentProvenance, StatementState } from '../document';
import type { MeasureScale } from '../../math/dimension';
import type { DraftHistory, DraftSnapshot } from '../history';
import type { SceneObjectSelection } from '../selection';
import type { RouteCode } from '../../solve/routes';
import type { RevealStage } from '../../solve/steps';
import type { StoredSolutionProgress, StoredSolutionSource } from '../solutionProgressTypes';

/**
 * 'select' — choosing objects for the task statement,
 * 'points' — placing points by clicking a face,
 * 'draw'   — drawing segments,
 * 'move'   — dragging points with the mouse (the exact figure only),
 * 'blob'   — sketch: draw the cloud of a schematic plane (only on the “Sketch” tab),
 * 'label'  — sketch: place a free-form label (only on the “Sketch” tab),
 * 'pan'    — sketch: the hand, moves the sheet and builds nothing (“Sketch” tab only),
 * 'pencil' — sketch: freehand drawing (only on the “Sketch” tab),
 * 'circle' — sketch: a circle or ellipse from its centre (only on the “Sketch” tab),
 * 'angle'  — sketch: an angle mark from three points (only on the “Sketch” tab).
 *
 * The sketch-only tools (`pan` and the last five) exist only for that page: `select`/`points`/`draw` mean the same act
 * there as on the figure — a teacher does not learn a second vocabulary — but a schematic
 * also needs a cloud "plane", free text, a freehand mark, a circle and an angle mark, none
 * of which have a counterpart on the exact model. `ToolRail` shows only the tools that
 * belong to the current `CenterView`.
 *
 * `move` is the one shared name the sketch does *not* borrow: dragging an object there
 * lives inside “Select”, so a second mode would make the same gesture depend on which
 * tool happens to be active. `set-center-view` therefore rewrites `move` to `select` on
 * the way into the sketch, and `SketchPanel` has no branch for it — and rewrites every
 * sketch-only tool, `pan` included, to `select` on the way out, so no drawing is left
 * under a tool its own rail does not show.
 */
export type InteractionMode = 'pan' | 'select' | 'points' | 'draw' | 'move' | 'blob' | 'label' | 'pencil' | 'circle' | 'angle';

/**
 * While a sketch and a figure stand paired, whose controls the left column and the tool
 * rail currently show. Off the pair this has no effect: both surfaces simply follow
 * `centerView` as they always did.
 */
export type SketchFocus = 'sketch' | 'figure';

/**
 * What a sketch drag gesture moves. Every kind here is one that moves as a whole: a point
 * and a label by their own spot, a cloud, a freehand stroke and a circle by an offset. A
 * line and an angle mark are missing on purpose — both are written in terms of points, and
 * dragging one means dragging the points it names.
 */
export type SketchDragTarget =
  | { kind: 'point'; id: string }
  | { kind: 'label'; id: string }
  | { kind: 'blob'; id: string }
  | { kind: 'stroke'; id: string }
  | { kind: 'circle'; id: string }
  | { kind: 'objects'; refs: readonly SketchObjectRef[] };

export type DragTransaction = { kind: 'exact'; id: string } | { kind: 'sketch'; target: SketchDragTarget };

/**
 * A line about what has just happened.
 *
 * `undo` marks the kind of message a single undo step takes back — a deletion, above all.
 * The workspace draws such a line under the drawing, right where the loss was, and puts
 * “Undo” beside it: an interactive board has no Ctrl+Z, and the undo button in the
 * top bar is far from the object that has just gone. Everything else is an ordinary
 * notice, and stays a notice.
 */
export interface AppMessage {
  text: string;
  /** A refusal of this explicit question capture; ends with progress or its request. */
  questionCapture?: string;
  undo?: boolean;
  /**
   * The status-line label. By default an undoable message is about a loss: “Deleted”.
   * Hiding loses nothing, so it names itself with its own word.
   */
  label?: string;
  /**
   * The take-back stays on the strip until the document changes by another action or the
   * walkthrough is left (`withLastingNotice`), not for the few seconds an ordinary notice lasts.
   */
  lasting?: boolean;
}

/** Where the solution walkthrough (D-099) stands: the large card beside the drawing, or only the step remote. */
export type WalkthroughView = 'card' | 'collapsed';

/**
 * Whose steps the walkthrough presents: the solver's checked argument, or the teacher's own text
 * (`Scene.teacherSolution`, D-104). The solver's is the default; the teacher's lasts as long as its walkthrough does.
 */
export type WalkthroughSource = 'solver' | 'teacher';

/** How far the reveal had got: what `reveal-next` and the answer button write, and a return restores. */
export interface RevealCheckpoint {
  solved: boolean;
  solutionStale: boolean;
  revealed: number;
  revealedStage: RevealStage;
  activeStepId: string | null;
  hideAnswer: boolean;
}

/**
 * The start of a walkthrough (D-099): the document as the lesson was prepared, the reveal, and
 * the method and route that reveal belongs to.
 *
 * While the walkthrough lasts `reveal` follows the shown reveal whenever the question is again
 * the checkpoint's own, so “Return the drawing to the start” brings back the solution and the
 * step reached even after an edit of the question restarted the steps (`withLessonCheckpoint`).
 */
interface LessonCheckpoint {
  document: DraftSnapshot;
  /** Restored intent keeps the original question scope over the new reload drawing baseline. */
  questionSource?: StoredSolutionSource;
  reveal: RevealCheckpoint;
  method: SolutionMethod;
  route?: RouteCode;
}

export interface AppState {
  documentId: string;
  revision: number;
  /**
   * The revision up to which this document's content is still what it was created with.
   *
   * The lesson's preparation — the drawing on show, its switches, the method — is saved, so
   * it bumps `revision` like any edit (`PREPARATION_ACTIONS`), and a fresh board somebody
   * only looked at stands past its first revision without a single change to the figure,
   * the task, its data, the statement or the scale. This marker keeps that apart: set at
   * the first revision of a document, carried forward by a preparation-only bump while it
   * still equals the revision, and cleared by any other revision change — an edit, an undo
   * or redo, a drag. `null` means changed or unknown, and `isMeaningfulDocument` then errs
   * towards the board being work. Workspace memory: never part of a document or snapshot.
   */
  pristineRevision: number | null;
  scene: Scene;
  templateId: string;
  templateParams: Record<string, string>;
  templateError: string | null;
  mode: InteractionMode;
  /** The first point while a segment is being drawn. */
  pendingSegmentStart: string | null;
  /** New points of an unfinished segment; once it is finished they belong to it. */
  pendingSegmentPointIds: string[];
  /** A contextual segment is a single action, not a persistent drawing-tool choice. */
  segmentFromContext?: true;
  /** The same for the sketch: the first point of an unfinished sketch line. */
  pendingSketchLineStart: string | null;
  /**
   * The points “Angle mark” has collected so far — the vertex first, then one point on
   * each side, at which moment the mark is created and this empties again. Transient
   * workspace state exactly like `pendingSketchLineStart` beside it: it never reaches the
   * document, and switching tools throws it away (`cancelPendingSketchAngle`).
   */
  pendingSketchAnglePointIds: string[];
  /** New points of an unfinished sketch line. */
  pendingSketchLinePointIds: string[];
  /** Sticky type for every subsequently constructed sketch line; workspace-only. */
  sketchDrawKind: NonNullable<SketchLine['kind']>;
  taskKind: TaskKind;
  solidMeasure?: SolidMeasureOptions;
  solutionMethod: SolutionMethod;
  /**
   * The method is the default of a task nobody has chosen one for, not a teacher's choice. Only then a
   * method that cannot answer is replaced by the first that can (`useSolution`). Workspace-only:
   * a restored document keeps exactly the method it stores.
   */
  methodDefaulted?: boolean;
  /** The teacher's route of that method (`DocumentState.solutionRoute`); absent means the default. */
  solutionRoute?: RouteCode;
  /**
   * The set of problem variants the teacher printed or edited (`DocumentState.classVariants`); `null` while
   * there is none. A search in the dialog does not write it: a set is stored by the first print or edit.
   */
  classVariants: ClassVariantsSet | null;
  /** Untrusted durable intent; live facts and reveal are restored only after fresh validation. */
  solutionProgress: StoredSolutionProgress | null;
  slots: Record<string, SlotValue>;
  activeSlot: string | null;
  statement: StatementState;
  provenance: DocumentProvenance;
  libraryTaskId: string | null;
  solved: boolean;
  /** A solution had been computed, but the mathematical statement has changed since. */
  solutionStale: boolean;
  /**
   * What made the solution stale, for the one line the problem column says about it: only the
   * drawing (objects drawn since — `describeLessonChanges` names nothing else), or the question.
   * `null` while the solution is not stale.
   */
  solutionStaleCause: 'drawing' | 'question' | null;
  /** Live disclosure; matching validated progress is recorded separately for saving. */
  revealed: number;
  /**
   * How far the last revealed step is open: its question alone — the number, the title and
   * the cues on the drawing — or its formulas and note too. Only the last revealed step can
   * stand at its question (every step before it has been opened in full), and only while
   * `stepReveal` asks for two presses; otherwise this is always `'full'`. Validated disclosure
   * is projected to `solutionProgress`; undo never records it (D-016, D-024).
   */
  revealedStage: RevealStage;
  /** Which step is highlighted in the scene; null is the final frame. */
  activeStepId: string | null;
  hideAnswer: boolean;
  /**
   * “Update answer as you edit”: the answer stays shown while the teacher moves the question's values.
   *
   * Answer following starts deliberately over a revealed answer (D-024). While it
   * is on, an edit that keeps the question's structure (`questionShape`) and changes only
   * its values — a point moved, a ratio or a dimension typed — keeps `solved`, the answer
   * and the reveal progress, and the solution is recomputed for the new position. An edit
   * that changes the structure ends it and hides the answer as always.
   *
   * Workspace state: not in the document or undo history, and gone with a replaced document
   * or a reload. It holds only over a solved task
   * whose answer is shown — `reducer` ends it the moment either stops being true.
   */
  followAnswer: boolean;
  /**
   * The solution walkthrough (D-099): whether the workspace shows the card beside the drawing,
   * only the step remote under it, or neither (`null`, the problem column).
   *
   * The live surface is workspace state. Its saved continuation intent enters `solutionProgress`
   * and reopens only after the current argument is freshly validated (D-016).
   */
  walkthrough: WalkthroughView | null;
  /**
   * Whose steps the card presents while `walkthrough` is open (`WalkthroughSource`). Workspace state like the walkthrough
   * itself: never saved, so a reload reopens nothing of the teacher's reveal, and `'solver'` whenever no walkthrough is open.
   */
  walkthroughSource: WalkthroughSource;
  /**
   * What the drawing and the reveal were when the walkthrough began (D-099), kept while the
   * walkthrough lasts and, if the drawing then differs, after it until the teacher removes or
   * keeps what was built. Transient exactly like `walkthrough`; see `LessonCheckpoint`.
   */
  lessonCheckpoint: LessonCheckpoint | null;
  /**
   * The labels of the points the shown solution writes (`solutionPointLabels`), reported by the
   * workspace whenever the displayed solution changes. A point the teacher creates never takes
   * one of them while the task is solved, so a point drawn for the class cannot be mistaken for
   * the point a step names. Workspace memory; never saved or undone.
   */
  reservedLabels: readonly string[];
  /**
   * “Draw in true shape”: the step whose own plane the orthographic drawing stands on,
   * instead of the base the lesson saved (`projectionBase`).
   *
   * The plane itself is not kept here: it is the step's `view`, read from the solution as
   * it is now, so a followed answer moves the drawing with the point. Workspace state like
   * `revealed` (D-016): bound to the reproduced argument in `solutionProgress`, never undo. It
   * lasts until another base or step plane is chosen, and drops with the revealed steps.
   * Reopening first shows the prepared base; validated continuation can restore a matching
   * step's current plane.
   */
  stepPlaneId: string | null;
  /** Whether a click on a face snaps to its nodes and the quarter grid. */
  faceSnap: boolean;
  /**
   * “Sketch”: whether the line being drawn snaps to a clean angle from its start point (the
   * cardinal directions and diagonals), to the direction of a line already drawn, or to its
   * extension — the same spirit as `faceSnap`, only for a schematic drawing. On by default:
   * a textbook drawing is almost entirely right angles, parallels and horizontal bases, and
   * without a hint drawing them by eye is a matter of chance.
   */
  sketchAnchorSnap: boolean;
  /**
   * “Sketch”: whether a new point lands on the grid lines drawn under the drawing. The
   * step comes from that grid itself (`gridStepFor` in `ui/sketch/sketchGrid.ts`, a ladder of powers
   * of two around `COORD_STEP`) rather than being fixed — otherwise the promise "on the grid"
   * could not be checked by eye.
   *
   * A switch of its own, separate from `sketchAnchorSnap`, because a sketch coordinate is a
   * plain number with no algebra behind it: the grid here is a matter of looks, not of
   * precision (compare `faceSnap`, where rounding also protects the solver from an ugly
   * fraction). Separate, but not blind to its neighbour: with both on, the grid claims the
   * degree of freedom the lock left over and moves the point *along* the locked line rather
   * than across it («The grid and a lock» in `ui/sketch/sketchSnap.ts`).
   */
  sketchGridSnap: boolean;
  /** Where moving a free point goes: horizontally or by height. */
  dragAxis: DragAxis;
  /**
   * The lesson's preparation (the drawing on show and its switches), saved with the document
   * but no edit of it. Replaced whole on every change, so a change shows as a new reference.
   */
  presentation: PresentationState;
  /**
   * Which of the paired drawings the left column and the tool rail currently serve, while
   * `centerView === 'sketch'` and the figure stands paired beside it. Workspace state, like
   * `mode`: not saved in `PresentationState`, not part of undo — a shared task must not
   * arrive with its author's panel choice, and switching it never touches the document.
   */
  sketchFocus: SketchFocus;
  /** The quantity all the scene's lengths are written in: plain numbers, the scale a, or a unit of length. */
  scale: MeasureScale;
  /** A counter whose change makes the camera fit the figure afresh. */
  refitToken: number;
  /** The points a coordinate construction created: the scene fits the figure when some are off the canvas. */
  fitRequest: FitRequest;
  message: AppMessage | null;
  /** The vertices of a template figure were edited by hand — “Construct” restores the template. */
  figureEdited: boolean;
  /** A drag is in progress: while it lasts the solution is not recomputed. */
  dragging: boolean;
  /** Family and target owning the current pointer transaction; never persisted or undone. */
  dragTransaction: DragTransaction | null;
  history: DraftHistory;
  /** What was edited last — so that character-by-character input does not flood the history. */
  lastEdit: { key: string; time: number } | null;
  /**
   * The semantic construction most recently completed through an object action.
   * This is workspace memory, not lesson data: documents and undo snapshots omit it.
   */
  lastConstruction: RepeatableConstructionKind | null;
  /**
   * The object the last construction put on the drawing, for the workspace to select.
   *
   * A construction that answered a request leaves the teacher looking at the objects they
   * named — three vertices, two lines — while the thing they asked for stands unselected
   * on the drawing and its own actions (“Construct vertices and sides”, “Find the area of this section”) are nowhere to be seen. Worse, the list recomputed for those operands
   * answers the finished press with “This section has already been constructed”: the words of a refusal,
   * arriving at the moment of success (D-093).
   *
   * So the reducer names what it built and the workspace moves the selection there. It is
   * workspace memory beside `lastConstruction`: documents and undo snapshots omit it, and
   * a fresh object every time means the workspace answers once per construction.
   */
  created: SceneObjectSelection | null;
}

/** Constructions whose ordinary object action can be repeated on another compatible target. */
export type RepeatableConstructionKind =
  | 'midpoint'
  | 'antipode'
  | 'face-center'
  | 'face-incircle'
  | 'face-circumcircle'
  | 'face-point'
  | 'circle-center'
  | 'body-axis'
  | 'axial-section'
  | 'transverse-section'
  | 'body-rim'
  | 'body-rim-opposite'
  | 'sphere-north'
  | 'sphere-south'
  | 'sphere-equator';

/** The questions a polyhedron on points is asked from its own menu. */
export type PolyhedronTaskKind = 'polyhedron-kind' | 'solid-volume' | 'solid-surface-area';

/** A new value for one key of `PresentationState`; the key decides the value's type. */
export type PresentationChange = {
  [K in keyof PresentationState]: { key: K; value: PresentationState[K] };
}[keyof PresentationState];

/** The reducer of one module: a handler per action type, so a missing handler is a compile error. */
export type Handlers<A extends { type: string }> = {
  [T in A['type']]: (state: AppState, action: Extract<A, { type: T }>) => AppState;
};
