import { plural } from '../i18n/plural';
import { tr } from '../i18n/messages';
import { hasMeaningfulTaskWork } from './taskChange';
import { libraryPremisesChanged } from './libraryPremises';
import { describeRemovalOf, dropMissingFromSlots, lostFieldObjects, removalCount, removalOf, type Removal } from './removal';
/** The state of the board and every action over it. */

import { questionScene, questionShape } from './questionScene';
import { questionView } from './lessonAdditions';
import { describeLessonChanges, sameLessonDocument } from './lessonChanges';
import { capitalize, displayName } from '../math/format';
import { constructCircle, ensureCircleCenter, type CircleConstruction } from './circleConstructions';
import { updatePolyhedron, withoutPolyhedron, withPolyhedron } from '../model/polyhedra';
import { planPolyhedron } from './polyhedronConstructions';
import { circlePlacement } from './circlePlacement';
import { constructCircleIntersections } from './circleIntersections';
import { circleClickToPointDef, circlePointFrame } from '../model/onCircle';
import type { V3 } from '../math/vec3';
import type { ProjectionBase } from '../geometry/project';
import { readPlaneRef, type PlaneForm } from '../model/planeRef';
import { vApprox } from '../math/vec3';
import { dragToDef } from '../model/drag';
import {
  bodyClickToPointDef,
  bodyDefSurface,
  bodyTargetToPointDef,
  isBodySurfaceDef,
  type BodySurfaceDef,
} from '../model/bodySurface';
import { bodyRefs, resolveBodies } from '../model/bodies';
import { faceClickToSpot, type FaceSpot, type Vec } from '../model/onFace';
import { segmentClickToPlacement, type SegmentCrossing } from '../model/onSegment';
import { computeFigure, topologyEdgeKeys } from '../model/figure';
import {
  addPoint,
  bodyWord,
  canonicalEdgeKey,
  canonicalFaceKey,
  extendedEdgeStyle,
  extendedSegment,
  definitionBodyId,
  definitionCircleId,
  definitionRefs,
  describeCircle,
  describePolyhedron,
  describeSection,
  emptyScene,
  findPoint,
  findPointAt,
  findPointByDefinition,
  faceRefsForDisplay,
  lineEndsForDisplay,
  planeShare,
  pointName,
  resolveScene,
  sameDefinition,
  sameShare,
  sectionId,
  sectionPlaneRef,
  definitionPlaneRef,
  shareText,
  rebuildFromTemplate,
  type Rebuilt,
  sceneFromTemplate,
  suggestAuxName,
  suggestVertexName,
  withReservedPointNames,
  updateBody,
  updateCircle,
  updatePoint,
  updateSection,
  validSectionPlaneRef,
  withBody,
  withCircle,
  withSection,
  withSegment,
  withoutBody,
  withoutCircle,
  withoutPoint,
  withoutSection,
} from '../model/scene';
import { TEMPLATES, activeParams, defaultParams, getTemplate } from '../model/templates';
import { planTemplateParamChange } from '../model/templateTransitions';
import { getSketchPreset } from '../model/sketchPresets';
import {
  addSketchBlob,
  addSketchLabel,
  addSketchLine,
  addSketchPoint,
  deleteSketchBlob,
  deleteSketchLabel,
  deleteSketchLineWithOwnedPoints,
  deleteSketchPoint,
  editSketchLabel,
  emptySketch,
  isSketchEmpty,
  moveSketchBlob,
  moveSketchLabel,
  moveSketchPoint,
  relabelSketchBlob,
  renameSketchPoint,
  addSketchAngle,
  addSketchArea,
  addSketchCircle,
  addSketchStroke,
  sketchLineMidpoint,
  sketchPointAt,
  captionSketchLine,
  reverseSketchLineIssue,
  setSketchLineKindIssue,
  deleteSketchAngle,
  deleteSketchArea,
  deleteSketchCircle,
  deleteSketchStroke,
  deleteSketchObjects,
  duplicateSketchObjects,
  moveSketchCircle,
  moveSketchObjects,
  moveSketchStroke,
  relabelSketchAngle,
  reverseSketchLine,
  reshapeSketchBlob,
  setSketchAngleArcs,
  setSketchAngleSquare,
  setSketchAreaStyle,
  setSketchAccent,
  setSketchCircleStyle,
  setSketchLineDashed,
  setSketchLineEqualMarks,
  setSketchLineKind,
  setSketchLineOccludedByList,
  setSketchLineParallelMarks,
  setSketchLinePerpendicularTo,
  setSketchLabelPlacement,
  sketchLabelPlacement,
  setSketchStrokeArrow,
  setSketchStrokeDashed,
  sketchAreaIssue,
  sketchObjectsMoveIssue,
  sketchPointMoveIssue,
  transformSketchBlob,
  transformSketchCircle,
  type SketchBlobGeometry,
  type SketchAnchoredLabelKind,
  type SketchAreaIssue,
  type SketchObjectKind,
  type SketchObjectRef,
} from '../model/sketch';
import type {
  BodyRadius,
  EdgeStyleOverride,
  NewBody,
  PointDef,
  Scene,
  SceneCircle,
  SceneSection,
  Segment,
  Sketch,
  SketchArea,
  SketchCircle,
  SketchLine,
} from '../model/types';
import { isSegmentColor, type SegmentColor } from '../scene/palette';
import {
  getTaskSpec,
  isPlaneSlotValue,
  sameSlotValue,
  slotFilled,
  slotHasValue,
  slotIds,
  isSectionTask,
  slotPlaneRef,
  slotTakes,
  targetObjectOf,
  targetTakes,
  threePointPlaneOnly,
  type SlotValue,
  type StatementRole,
  type SolutionMethod,
  type TaskKind,
} from '../solve/types';
import { collectCrossings } from '../model/crossings';
import type { DragAxis, FacePickHit, LabelScale, Projection, ScenePickHit, ViewportFlags } from '../scene/viewport';
import { findLibraryTask, loadLibraryTask, type LibraryTask } from '../tasks/library';
import { storedStatement } from './document';
import {
  DEFAULT_PRESENTATION,
  DOCUMENT_FORMAT,
  DOCUMENT_VERSION,
  type CenterView,
  type ClassVariantsSet,
  createDocumentId,
  statementTextNode,
  type DocumentProvenance,
  type DocumentState,
  type StatementReference,
  type StatementState,
  type StatementNode,
  type StepReveal,
} from './document';
import { canonicalDocument, validateDocumentState } from './persist';
import { PLAIN_SCALE, sameScale, type MeasureScale } from '../math/dimension';
import {
  createSceneStatement,
  statementReferences,
  statementReferencesFigure,
  statementText,
  statementWithoutFigureReference,
  statementWithTaskFieldMention,
} from '../tasks/statement';
import {
  DRAFT_HISTORY_LIMIT,
  type DraftHistory,
  type DraftHistoryRecord,
  type DraftSnapshot,
} from './history';
import {
  hasHiddenObjects,
  hiddenObjects,
  withEverythingShown,
  withHidden,
  type HideableRef,
} from './visibility';
import { bodySurfacePlacement } from './bodySurfacePlacement';
import { isLineSelection, liveSelections, pairTask, type SceneObjectSelection, type SceneObjectSelections } from './selection';
import { planLineIntersection } from './lineIntersections';
import { planAxialSection, planTransverseSection, planSectionByDefinition, planSectionCenter, planParallelSectionPair, planSectionFromTask, planSectionParts, planSectionPlane, sectionOwnConstructions, sectionPartSegments, sectionShifted, staleSectionParts, withSectionStyle, type AxialSectionPlan, type ParallelSectionPairPlan } from './sectionConstructions';
import { planTaskConstruction } from './taskConstruction';
import { planParallelLine, planProjection, planSegmentAlong, type ConstructionPlan, type ProjectionSubject, type ProjectionTarget } from './parallelConstructions';
import { shiftAllowed } from './sectionShift';
import { lineHeading, lineNoun, MISSING_LINE_NOUN } from './segmentNames';
import { routeKey, type RouteCode } from '../solve/routes';
import type { RevealStage } from '../solve/steps';

export type { DraftHistory as History, DraftSnapshot as Snapshot } from './history';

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

/** Tools whose button exists only in the sketch rail (`SKETCH_TOOLS`). */
const SKETCH_ONLY_MODES: readonly InteractionMode[] = ['pan', 'blob', 'label', 'pencil', 'circle', 'angle'];

/**
 * The tool a drawing opens with, until the teacher picks another one.
 *
 * For the sketch that is “Pan”, the hand. The active tool is stored nowhere — not in the
 * document and not in `PresentationState`, so a task arriving by link never brings its
 * author's tool with it — which means every page load and every opened task starts from this
 * default. On a schematic the first act is almost always to look around and move the sheet
 * rather than to build: a hand creates nothing, so a miss with it costs nothing, while a page
 * opened on “Place point” answers the first stray click with a point. The other drawings
 * open on “Select”: a drag there already moves the sheet or turns the camera, and they have
 * no hand of their own.
 */
export function defaultModeFor(view: CenterView): InteractionMode {
  return view === 'sketch' ? 'pan' : 'select';
}

/**
 * A tool this drawing can honour: one that belongs to another page becomes the page default.
 *
 * Needed wherever the active tool and the drawing on screen change independently — otherwise
 * a state is left in which no rail button is pressed and a click on the drawing does nothing:
 * `PICK_ORDER` is empty for a sketch tool on the 3D scene. There are two such places: the
 * view switch (`set-center-view`) and an opened document, which may come with another drawing.
 *
 * `from` is the drawing being left, when leaving is the reason for asking. A tool that is
 * merely the page that page opened with (its `defaultModeFor`) was never chosen — it came to
 * the teacher by itself, so there is nothing to carry over to another page, which has a
 * default of its own. Without this the default would hold only until the first tab switch:
 * sketch → “Figure” → sketch came back on “Select”, because the hand cannot live on the
 * figure and was replaced there, while “Select” is valid on the sketch and therefore stayed.
 * Anything picked by hand that exists on the new page survives the switch untouched —
 * “Place point” and “Line” are not taken away.
 */
export function modeForView(mode: InteractionMode, view: CenterView, from?: CenterView): InteractionMode {
  if (from !== undefined && mode === defaultModeFor(from)) return defaultModeFor(view);
  if (view === 'sketch') return mode === 'move' ? defaultModeFor(view) : mode;
  return SKETCH_ONLY_MODES.includes(mode) ? defaultModeFor(view) : mode;
}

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

type DragTransaction =
  | { kind: 'exact'; id: string }
  | { kind: 'sketch'; target: SketchDragTarget };

// The central column's view is part of the saved document, so it is declared there.
export type { CenterView } from './document';

/** How many milliseconds apart successive edits of one field still count as a single edit. */
const COALESCE_MS = 600;

/**
 * Why a moved section cannot become the task, or fill a plane field: one sentence for the
 * button and the reducer. The field names the plane by the construction it was given by,
 * and a moved plane no longer passes through those points.
 */
export const SHIFTED_SECTION_TASK =
  tr("Плоскость сечения перенесена и не проходит через точки, которыми задана: верните её кнопкой «Вернуть», чтобы задать задачу");

const EMPTY_HISTORY: DraftHistory = { past: [], future: [] };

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

/** Something to read: a refusal, a warning, a result. Nothing to take back. */
const note = (text: string): AppMessage => ({ text });

/** A change one undo step takes back; the line offers the way back next to the loss. */
const undoable = (text: string): AppMessage => ({ text, undo: true });

/** The same, under its own heading: not every undoable change is a loss. */
const undoableAs = (label: string, text: string): AppMessage => ({ text, undo: true, label });

/** Where the solution walkthrough (D-099) stands: the large card beside the drawing, or only the step remote. */
export type WalkthroughView = 'card' | 'collapsed';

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
export interface LessonCheckpoint {
  document: DraftSnapshot;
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
  solutionMethod: SolutionMethod;
  /** The teacher's route of that method (`DocumentState.solutionRoute`); absent means the default. */
  solutionRoute?: RouteCode;
  /**
   * The set of problem variants the teacher printed or edited (`DocumentState.classVariants`); `null` while
   * there is none. A search in the dialog does not write it: a set is stored by the first print or edit.
   */
  classVariants: ClassVariantsSet | null;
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
  /** How many solution steps are revealed. */
  revealed: number;
  /**
   * How far the last revealed step is open: its question alone — the number, the title and
   * the cues on the drawing — or its formulas and note too. Only the last revealed step can
   * stand at its question (every step before it has been opened in full), and only while
   * `stepReveal` asks for two presses; otherwise this is always `'full'`. Transient like
   * `revealed`: never saved, never undone (D-016, D-024).
   */
  revealedStage: RevealStage;
  /** Which step is highlighted in the scene; null is the final frame. */
  activeStepId: string | null;
  hideAnswer: boolean;
  /**
   * “Update answer as you edit”: the answer stays shown while the teacher moves the question's values.
   *
   * An exploration the teacher opens deliberately over a revealed answer (D-024). While it
   * is on, an edit that keeps the question's structure (`questionShape`) and changes only
   * its values — a point moved, a ratio or a dimension typed — keeps `solved`, the answer
   * and the reveal progress, and the solution is recomputed for the new position. An edit
   * that changes the structure ends it and hides the answer as always.
   *
   * Workspace state like `revealed`: not in the document, the undo history, autosave or a
   * share, and gone with a replaced document or a reload. It holds only over a solved task
   * whose answer is shown — `reducer` ends it the moment either stops being true.
   */
  exploring: boolean;
  /**
   * The solution walkthrough (D-099): whether the workspace shows the card beside the drawing,
   * only the step remote under it, or neither (`null`, the problem column).
   *
   * Workspace state like `revealed`: never in the document, the undo history, autosave, a share
   * or an export (D-016), and gone with every replaced document and every reload.
   */
  walkthrough: WalkthroughView | null;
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
   * “Show in a plane”: the step whose own plane the orthographic drawing stands on,
   * instead of the base the lesson saved (`projectionBase`).
   *
   * The plane itself is not kept here: it is the step's `view`, read from the solution as
   * it is now, so a followed answer moves the drawing with the point. Workspace state like
   * `revealed` (D-016): not in the document, the undo history, autosave or a share. It
   * lasts until another base is chosen in the drawing's own list or another step's plane is
   * asked for, and the reducer drops it with the revealed steps — a question changed, a
   * document replaced, a reload — so the saved base comes back.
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
   * step comes from that grid itself (`gridStepFor` in `ui/sketchGrid.ts`, a ladder of powers
   * of two around `COORD_STEP`) rather than being fixed — otherwise the promise "on the grid"
   * could not be checked by eye.
   *
   * A switch of its own, separate from `sketchAnchorSnap`, because a sketch coordinate is a
   * plain number with no algebra behind it: the grid here is a matter of looks, not of
   * precision (compare `faceSnap`, where rounding also protects the solver from an ugly
   * fraction). Separate, but not blind to its neighbour: with both on, the grid claims the
   * degree of freedom the lock left over and moves the point *along* the locked line rather
   * than across it («The grid and a lock» in `ui/sketchSnap.ts`).
   */
  sketchGridSnap: boolean;
  /** Where moving a free point goes: horizontally or by height. */
  dragAxis: DragAxis;
  flags: ViewportFlags;
  centerView: CenterView;
  /** Whether the solid stands beside the flat drawing. Means nothing when `centerView: 'figure'`. */
  withFigure: boolean;
  /**
   * Which of the paired drawings the left column and the tool rail currently serve, while
   * `centerView === 'sketch'` and the figure stands paired beside it. Workspace state, like
   * `mode`: not saved in `PresentationState`, not part of undo — a shared task must not
   * arrive with its author's panel choice, and switching it never touches the document.
   */
  sketchFocus: SketchFocus;
  /**
   * Whether the scene writes the length of the selected segment and the area of the
   * selected face. Off by default — see `PresentationState.sceneMeasures`.
   */
  sceneMeasures: boolean;
  /** Whether the net is labelled with edge lengths — the surface area is computed from them. */
  netLengths: boolean;
  /** What the offset drawing is built relative to; null is «the figure's first face». */
  projectionBase: ProjectionBase | null;
  /** Whether the offset drawing is labelled with the lengths of the undistorted lines. */
  projectionLengths: boolean;
  /** Whether distances from points to the drawing's plane are labelled. */
  projectionHeights: boolean;
  /**
   * How large the readable parts of every drawing are — see `PresentationState.labelScale`.
   * Prepared with the lesson and saved with it, like the switches beside it.
   */
  labelScale: LabelScale;
  /** How the 3D scene is drawn — see `PresentationState.projection`. Saved with the lesson. */
  projection: Projection;
  /**
   * Whether “Next step” opens a step's question before its formulas — see
   * `PresentationState.stepReveal`. Prepared with the lesson and saved with it.
   */
  stepReveal: StepReveal;
  /** The quantity all the scene's lengths are written in: plain numbers, the scale a, or a unit of length. */
  scale: MeasureScale;
  /** A counter whose change makes the camera fit the figure afresh. */
  refitToken: number;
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
const POLYHEDRON_TASK_KINDS: readonly TaskKind[] = ['polyhedron-kind', 'solid-volume', 'solid-surface-area'];

export type Action =
  | { type: 'set-template'; id: string }
  | { type: 'set-template-param'; key: string; value: string }
  /** Give the vertices the template's coordinates back after manual edits. */
  | { type: 'restore-template' }
  | { type: 'reset-figure' }
  | { type: 'set-point-coord'; id: string; axis: 'x' | 'y' | 'z'; value: string }
  | { type: 'rename-point'; id: string; name: string }
  | { type: 'add-vertex' }
  | { type: 'remove-point'; id: string }
  /**
   * `reveal` — the point is the answer to a construction over several objects, so the
   * workspace is handed it (see `AppState.created`).
   *
   * The very same action builds the centre of a face, and there it must *not* be handed
   * over: that press is a toggle on the face — “Add face center” becomes “Remove face center” — and moving the column to the new point would take the teacher away
   * from the object whose button they just pressed, and from the rest of its list. One
   * action, two callers, and the caller that asked for a new object says so.
   */
  | { type: 'add-derived-point'; def: PointDef; name?: string; reveal?: true }
  | { type: 'add-axial-section'; bodyId: string }
  | { type: 'add-transverse-section'; bodyId: string }
  | { type: 'add-face-circle'; kind: SceneCircle['kind']; refs: string[] }
  | { type: 'remove-circle'; id: string }
  | { type: 'add-polyhedron'; refs: readonly string[] }
  | { type: 'remove-polyhedron'; id: string }
  | { type: 'set-polyhedron-color'; id: string; color: SegmentColor }
  | { type: 'toggle-polyhedron-bold'; id: string }
  /**
   * A section by a plane given the way the teacher gave it (D-092, D-097): three scene points,
   * or points together with the lines or the plane it is parallel to (`PlaneRef`).
   */
  | { type: 'add-section'; plane: { refs: readonly string[]; form?: PlaneForm }; target?: string }
  /**
   * Two parallel sections through a pair of skew lines: the plane through `a` parallel to `b`
   * and the plane through `b` parallel to `a`. The ends of the lines come in the order they
   * are named on the drawing; whichever of the two already exists, the missing one is added.
   */
  | { type: 'add-parallel-section-pair'; a: readonly [string, string]; b: readonly [string, string] }
  /**
   * “Draw through K a line parallel to SC”: the figure's chord along that line is an
   * ordinary segment between two points on the surface (`planParallelLine`). The ends of the
   * line SC come in the order it is named on the drawing.
   */
  | { type: 'add-parallel-line'; point: string; line: readonly [string, string] }
  /**
   * The projection of a point, segment or section onto a face or onto a section's plane along
   * a line. The section is named by its identifier, not by a copy of the plane: a moved plane
   * is read from the section itself (`planProjection`).
   */
  | {
      type: 'project-along';
      subject: ProjectionSubject;
      along: readonly [string, string];
      onto: ProjectionTarget;
    }
  /** A segment between two lines, parallel to a third: the points P, Q and the segment PQ itself. */
  | {
      type: 'add-segment-along';
      first: readonly [string, string];
      second: readonly [string, string];
      along: readonly [string, string];
    }
  /** “Construct center” — a round section has no vertices, but it does have a centre. */
  | { type: 'add-section-center'; id: string }
  /** A section by two named objects: a line and a point off it, or two non-intersecting lines. */
  | { type: 'add-section-from-pair'; selections: SceneObjectSelections }
  /** A section by the plane already filled in the task field. */
  | { type: 'add-section-from-task' }
  | { type: 'add-construction-from-task' }
  /** Ask for the area of this section: the task type and its fields come from the object itself. */
  | { type: 'set-task-from-section'; id: string }
  /** Ask the kind, volume or surface of a polyhedron on points: the task kind and its body field, from the object. */
  | { type: 'set-task-from-polyhedron'; id: string; kind: PolyhedronTaskKind }
  /**
   * A section clicked while a plane field waits: the field takes that section's plane, in
   * the construction the section was given by (D-097).
   */
  | { type: 'pick-section'; id: string }
  /** Named vertices and sides of a section — one press, one undo step. */
  | { type: 'add-section-parts'; id: string }
  | { type: 'remove-section-parts'; id: string }
  | { type: 'rebuild-section-parts'; id: string }
  | { type: 'remove-section'; id: string }
  | { type: 'set-section-color'; id: string; color: SegmentColor }
  | { type: 'toggle-section-bold'; id: string }
  /**
   * “Translation”: move the section's plane to this exact share of the body's
   * extent (`SceneSection.shift`); `'0'` puts it back on its three points.
   *
   * `gesture` names one slider gesture — a pointer held down, or a run of arrow keys in one
   * visit to the slider — and every step of it is one undo step together (`editKey`).
   * Without it the press is a step of its own: «−», «+» and “Reset”.
   */
  | { type: 'set-section-shift'; id: string; shift: string; gesture?: string }
  | { type: 'intersect-circle'; id: string; a: string; b: string }
  /**
   * The intersection point of two chosen lines. The extensions that have to be switched on for
   * it belong to the same press: it is one construction and one undo step.
   */
  | { type: 'intersect-lines'; selections: SceneObjectSelections }
  | { type: 'ensure-circle-center'; id: string }
  | { type: 'construct-circle'; id: string; construction: CircleConstruction; pointId?: string }
  | { type: 'pick-circle'; id: string; at: [number, number, number] }
  | { type: 'add-body'; body: NewBody }
  | { type: 'remove-body'; id: string }
  | { type: 'set-body-color'; id: string; color: SegmentColor }
  | { type: 'toggle-body-bold'; id: string }
  | { type: 'set-circle-color'; id: string; color: SegmentColor }
  | { type: 'toggle-circle-bold'; id: string }
  /** Take a construction off the drawings or put it back on them (D-055). */
  | { type: 'set-object-hidden'; object: HideableRef; hidden: boolean }
  | { type: 'show-all-objects' }
  | {
      type: 'set-point-param';
      id: string;
      key: 'u' | 'v' | 'm' | 'n' | 't' | 'angle' | 'latitude' | 'longitude';
      value: string;
    }
  | { type: 'set-mode'; mode: InteractionMode }
  | { type: 'set-face-snap'; value: boolean }
  | { type: 'set-sketch-anchor-snap'; value: boolean }
  | { type: 'set-sketch-grid-snap'; value: boolean }
  | { type: 'set-sketch-draw-kind'; kind: NonNullable<SketchLine['kind']> }
  | { type: 'set-drag-axis'; axis: DragAxis }
  | { type: 'pick-point'; id: string }
  | { type: 'pick-segment'; ids: [string, string]; at?: [number, number, number]; crossings?: readonly SegmentCrossing[] }
  /**
   * A click on a face. The place it landed is needed only to build a point there: a face
   * that goes into the statement fixes a plane by its own vertices, so the menu entry
   * “into the statement” comes here without a place, having nothing to do with one.
   */
  | { type: 'pick-face'; ids: string[]; hit?: FacePickHit }
  /** A solid-surface click carries its hit point for legacy-point proximity reuse. */
  | { type: 'pick-body-surface'; def: BodySurfaceDef; at?: [number, number, number] }
  /** Place a point where the press landed, whichever tool is currently in use. */
  | { type: 'place-point-at'; hit: ScenePickHit }
  | { type: 'finish-segment-at'; x: string; y: string; z: string }
  | { type: 'cancel-segment' }
  | { type: 'begin-segment-from-point'; id: string }
  | { type: 'add-segment'; a: string; b: string }
  | { type: 'remove-segment'; id: string }
  | { type: 'remove-drawn-segments' }
  | { type: 'reverse-segment'; id: string }
  | { type: 'toggle-segment-extend'; id: string }
  | { type: 'set-segment-color'; id: string; color: SegmentColor }
  | { type: 'toggle-segment-arrow'; id: string }
  | { type: 'toggle-segment-bold'; id: string }
  | { type: 'set-edge-color'; key: string; color: SegmentColor }
  /**
   * A face's colour is its styling, like an edge's, not a construction on top of it (D-030).
   * `color: null` removes the fill: the face returns to the ordinary shading.
   */
  | { type: 'set-face-color'; key: string; color: SegmentColor | null }
  | { type: 'toggle-edge-bold'; key: string }
  | { type: 'toggle-edge-extend'; key: string }
  /**
   * Where the edge's arrowhead sits, or `null` for no arrow.
   *
   * A drawn segment reverses by swapping its own ends; an edge has none of its own — the
   * key is sorted by id — so the end is named. Turning the arrow on, turning it off and
   * turning it round are therefore one action, and the inspector's switch and “Reverse vector” ask for the same thing rather than two rules that can drift (D-072).
   */
  | { type: 'set-edge-arrow'; key: string; to: string | null }
  // ─────────────────────── sketch (“Sketch”): one gesture, one undo step ───────────────────────
  | { type: 'add-sketch-point'; x: number; y: number }
  | { type: 'rename-sketch-point'; id: string; name: string }
  | { type: 'remove-sketch-point'; id: string }
  /** A tap on an existing sketch point with the “Construct segment” tool. */
  | { type: 'sketch-draw-point'; id: string }
  /** A tap on empty space with the same tool: a point is placed there first. */
  | { type: 'sketch-draw-at'; x: number; y: number }
  | { type: 'cancel-sketch-line' }
  | { type: 'remove-sketch-line'; id: string }
  | { type: 'set-sketch-line-dashed'; id: string; value: boolean }
  | { type: 'set-sketch-line-kind'; id: string; kind: NonNullable<SketchLine['kind']> }
  | { type: 'reverse-sketch-line'; id: string }
  | { type: 'set-sketch-line-equal-marks'; id: string; value: SketchLine['equalMarks'] }
  | { type: 'set-sketch-line-parallel-marks'; id: string; value: SketchLine['parallelMarks'] }
  | { type: 'set-sketch-line-occluded-by-list'; id: string; blobIds: readonly string[] }
  | { type: 'set-sketch-line-perpendicular-to'; id: string; value?: SketchLine['perpendicularTo'] }
  | { type: 'insert-sketch-preset'; id: string }
  /** Wipes the whole sketch back to empty — one dispatch, one undo step. Refused (no-op) when it is already empty. */
  | { type: 'clear-sketch' }
  | { type: 'caption-sketch-line'; id: string; caption: string }
  | {
      type: 'set-sketch-label-offset';
      kind: SketchAnchoredLabelKind;
      id: string;
      offset: [number, number];
      axis: 'x' | 'y' | 'both';
      /** One focused numeric-field visit; a later visit must start a new Undo step. */
      editKey?: string;
    }
  | { type: 'set-sketch-label-hidden'; kind: SketchAnchoredLabelKind; id: string; value: boolean }
  /** “Add midpoint”: an ordinary sketch point exactly in the middle of a line — see the reducer case. */
  | { type: 'add-sketch-midpoint'; id: string }
  | { type: 'add-sketch-blob'; path: readonly [number, number][] }
  | { type: 'relabel-sketch-blob'; id: string; label: string }
  | { type: 'set-sketch-blob-geometry'; id: string; geometry: SketchBlobGeometry; editKey?: string }
  | { type: 'remove-sketch-blob'; id: string }
  | { type: 'add-sketch-label'; x: number; y: number }
  | { type: 'edit-sketch-label'; id: string; text: string }
  | { type: 'remove-sketch-label'; id: string }
  /** Freehand: the traced path, already thinned by `simplifyStroke` (`ui/sketchStroke.ts`). */
  | { type: 'add-sketch-stroke'; path: readonly [number, number][] }
  | { type: 'set-sketch-stroke-dashed'; id: string; value: boolean }
  | { type: 'set-sketch-stroke-arrow'; id: string; value: boolean }
  | { type: 'remove-sketch-stroke'; id: string }
  /** A circle or ellipse from its centre out — `rx`/`ry` are half-extents, not a drag corner. */
  | { type: 'add-sketch-circle'; cx: number; cy: number; rx: number; ry: number }
  | { type: 'set-sketch-circle-style'; id: string; style: SketchCircle['style'] }
  | { type: 'set-sketch-circle-geometry'; id: string; geometry: Pick<SketchCircle, 'cx' | 'cy' | 'rx' | 'ry' | 'rotation'>; editKey?: string }
  | { type: 'remove-sketch-circle'; id: string }
  /**
   * One tap of “Angle mark” on an existing point: the vertex, then a point on each side.
   * The mark appears on the third — see `pendingSketchAnglePointIds`.
   */
  | { type: 'sketch-angle-pick'; id: string }
  | { type: 'cancel-sketch-angle' }
  | { type: 'relabel-sketch-angle'; id: string; label: string }
  | { type: 'set-sketch-angle-square'; id: string; value: boolean }
  | { type: 'set-sketch-angle-arcs'; id: string; value: 1 | 2 | 3 }
  | { type: 'remove-sketch-angle'; id: string }
  | { type: 'add-sketch-area'; pointIds: readonly string[]; style?: SketchArea['style'] }
  | { type: 'set-sketch-area-style'; id: string; style: SketchArea['style'] }
  | { type: 'remove-sketch-area'; id: string }
  /** “Highlight with color” — see `SketchAccent` in `model/types.ts`. */
  | { type: 'set-sketch-accent'; kind: SketchObjectKind; id: string; value: boolean }
  | { type: 'duplicate-sketch-objects'; refs: readonly SketchObjectRef[]; dx?: number; dy?: number }
  | { type: 'nudge-sketch-objects'; refs: readonly SketchObjectRef[]; dx: number; dy: number }
  | { type: 'remove-sketch-objects'; refs: readonly SketchObjectRef[] }
  | { type: 'sketch-drag-start'; target: SketchDragTarget }
  | { type: 'sketch-drag-move'; target: SketchDragTarget; dx: number; dy: number }
  | { type: 'sketch-circle-transform-move'; id: string; geometry: Pick<SketchCircle, 'cx' | 'cy' | 'rx' | 'ry' | 'rotation'> }
  | { type: 'sketch-blob-reshape-move'; id: string; path: readonly [number, number][]; rotation?: number }
  | { type: 'sketch-drag-end' }
  | { type: 'sketch-drag-cancel' }
  | { type: 'set-task-kind'; kind: TaskKind }
  | { type: 'set-solution-method'; method: SolutionMethod }
  /** `null` returns to the default route. */
  | { type: 'set-solution-route'; route: RouteCode | null }
  /** Build a supported task directly from the two transiently selected objects. */
  | { type: 'set-task-from-selection'; selections: SceneObjectSelections }
  | { type: 'set-active-slot'; key: string | null }
  | { type: 'slot-add-point'; key: string; id: string }
  | { type: 'slot-remove-point'; key: string; index: number }
  | { type: 'restart-slot'; key: string }
  | { type: 'set-slot-target'; key: string; value: string }
  | { type: 'clear-slots' }
  | { type: 'solve' }
  | { type: 'reveal-next'; stepIds: readonly string[] }
  /** “‹ Step back” of “Walkthrough”: the exact inverse of one `reveal-next`. */
  | { type: 'reveal-prev'; stepIds: readonly string[] }
  | { type: 'reveal-all'; stepIds: readonly string[] }
  | { type: 'collapse-steps' }
  | { type: 'set-active-step'; id: string | null }
  /** “Show in a plane”: the step becomes active and its plane the drawing's base — see `AppState.stepPlaneId`. */
  | { type: 'show-step-plane'; stepId: string }
  | { type: 'sync-step-progress'; revealed: number; activeStepId: string | null; stage: RevealStage }
  | { type: 'toggle-hide-answer' }
  /**
   * Open the walkthrough (D-099). `solve` computes the solution first, with the answer hidden
   * (D-024) — the workspace asks for it when nothing is solved yet; a solved task enters at the step it stands on.
   * The tool becomes Select and any task field waiting for a pick stops waiting.
   */
  | { type: 'enter-walkthrough'; solve: boolean }
  /** Leave the walkthrough keeping the solution and its progress; the checkpoint stays when the drawing differs from it. */
  | { type: 'exit-walkthrough' }
  | { type: 'set-walkthrough-view'; view: WalkthroughView }
  /** One undoable step back to the drawing the walkthrough began with. */
  | { type: 'return-to-walkthrough-start' }
  /** Accept what was built during the walkthrough: the offer to remove it ends. */
  | { type: 'keep-walkthrough-changes' }
  /** The labels the displayed solution writes — see `AppState.reservedLabels`. */
  | { type: 'sync-solution-labels'; labels: readonly string[] }
  /** “Update answer as you edit” — see `AppState.exploring`. */
  | { type: 'set-exploring'; value: boolean }
  | { type: 'set-flag'; key: keyof ViewportFlags; value: boolean }
  | { type: 'set-flags'; flags: ViewportFlags }
  | { type: 'set-center-view'; view: CenterView }
  | { type: 'set-with-figure'; value: boolean }
  | { type: 'set-sketch-focus'; focus: SketchFocus }
  | { type: 'set-scene-measures'; value: boolean }
  | { type: 'set-net-lengths'; value: boolean }
  | { type: 'set-projection-base'; base: ProjectionBase | null }
  | { type: 'set-projection-lengths'; value: boolean }
  | { type: 'set-projection-heights'; value: boolean }
  | { type: 'set-label-scale'; scale: LabelScale }
  | { type: 'set-projection'; projection: Projection }
  | { type: 'set-step-reveal'; value: StepReveal }
  | { type: 'set-scale'; scale: MeasureScale }
  /**
   * Stores, replaces or (with `null`) forgets the set of problem variants. An ordinary document edit: undoable,
   * saved and synchronised. `settings` marks a change of the print choices alone, which folds into one undo step
   * while the teacher clicks through them.
   */
  | { type: 'set-class-variants'; set: ClassVariantsSet | null; settings?: true }
  | { type: 'load-library-task'; task: LibraryTask }
  | { type: 'load-scene'; scene: Scene; title?: string }
  /**
   * `pristineRevision` is what the local companion of a restored draft knows about it (see
   * `restoredPristineRevision`); any other opening leaves it out.
   */
  | { type: 'apply-document'; document: DocumentState; history?: DraftHistory; pristineRevision?: number | null }
  /**
   * A completed save carries the original document identity and revision. Copies may
   * return a different identity, so the saved payload cannot identify the source.
   */
  | { type: 'apply-saved'; document: DocumentState; base: number; sourceDocumentId: string }
  | { type: 'set-statement-mode'; mode: StatementState['mode'] }
  | { type: 'set-plain-statement'; text: string }
  | { type: 'set-scene-statement'; nodes: StatementNode[] }
  | { type: 'replace-statement-reference'; id: string; reference: StatementReference }
  /** Put back into the statement text the placeholder of a task field that the statement no longer names. */
  | { type: 'mention-task-field'; key: string }
  | { type: 'set-scene-title'; title: string }
  | { type: 'set-message'; message: string | null; undo?: boolean; label?: string }
  | { type: 'drag-start'; id: string }
  | { type: 'drag-move'; id: string; at: [number, number, number] }
  | { type: 'drag-end' }
  | { type: 'drag-cancel' }
  | { type: 'undo' }
  /** «Вернуть как было» under a broken figure: every consecutive coordinate edit of vertices, taken back together. */
  | { type: 'undo-figure-edits' }
  | { type: 'redo' }
  /** Remember an object construction for the transient context-menu accelerator. */
  | { type: 'remember-construction'; kind: RepeatableConstructionKind }
  | { type: 'refit' };

const DEFAULT_TEMPLATE = 'cube';

/** The name of the object being hidden — the very one the inspector, the catalogue and the menu use. */
function describeHideable(scene: Scene, ref: HideableRef): string {
  switch (ref.kind) {
    case 'point':
      return tr("Точка {{0}}", [pointName(scene, ref.id)]);
    case 'segment': {
      const segment = scene.segments.find((item) => item.id === ref.id);
      // Noun and letters both from the one rule: the sentence about hiding this line says
      // the very words the strip, the menu and the catalogue say — “Vector CA”, not
      // “Segment AC” about the same object.
      return segment ? lineHeading(scene, segment) : capitalize(MISSING_LINE_NOUN.one);
    }
    case 'circle': {
      const circle = scene.circles.find((item) => item.id === ref.id);
      return circle ? capitalize(describeCircle(scene, circle)) : tr("Окружность");
    }
    case 'polyhedron': {
      const polyhedron = scene.polyhedra.find((item) => item.id === ref.id);
      return polyhedron ? capitalize(describePolyhedron(scene, polyhedron)) : tr("Многогранник");
    }
    case 'section': {
      const section = scene.sections.find((item) => item.id === ref.id);
      return section ? capitalize(describeSection(scene, section)) : tr("Сечение");
    }
    case 'body': {
      const body = scene.bodies.find((item) => item.id === ref.id);
      return capitalize(body ? bodyWord(body.kind) : tr("тело"));
    }
  }
}

/**
 * «Точка скрыта», but «отрезок скрыт»: the object's grammatical gender decides the ending.
 *
 * A line has no one gender: “segment” and “vector” are masculine while “line” is
 * feminine, so the ending is asked of the noun the object is actually called by.
 */
const feminine = (scene: Scene, ref: HideableRef): boolean => {
  if (ref.kind === 'point' || ref.kind === 'circle') return true;
  if (ref.kind !== 'segment') return false;
  const segment = scene.segments.find((item) => item.id === ref.id);
  return (segment ? lineNoun(segment) : MISSING_LINE_NOUN).gender === 'feminine';
};

/** The styling of one segment. The undo snapshot is taken on its own: the scene changed. */
function styleSegment(
  state: AppState,
  id: string,
  change: (segment: Segment) => Segment,
): AppState {
  const index = state.scene.segments.findIndex((segment) => segment.id === id);
  if (index < 0) return state;
  const next = change(state.scene.segments[index]);
  if (JSON.stringify(next) === JSON.stringify(state.scene.segments[index])) return state;
  const segments = state.scene.segments.slice();
  segments[index] = next;
  return {
    ...state,
    scene: {
      ...state.scene,
      segments,
    },
  };
}

function styleEdge(
  state: AppState,
  key: string,
  change: (style: EdgeStyleOverride) => EdgeStyleOverride,
): AppState {
  if (!edgesOf(state.scene).has(key)) return state;
  const current = state.scene.edgeStyles.find((style) => style.key === key) ?? { key };
  const next = change(current);
  if (JSON.stringify(next) === JSON.stringify(current)) return state;
  return {
    ...state,
    scene: {
      ...state.scene,
      edgeStyles: [...state.scene.edgeStyles.filter((style) => style.key !== key), next],
    },
  };
}
function emptySlots(kind: TaskKind): Record<string, SlotValue> {
  const slots: Record<string, SlotValue> = {};
  for (const slot of getTaskSpec(kind).slots) slots[slot.key] = [];
  return slots;
}

function firstSlotKey(kind: TaskKind): string | null {
  return getTaskSpec(kind).slots.find((slot) => !slot.target)?.key ?? null;
}

function firstIncompleteSlot(kind: TaskKind, slots: Record<string, SlotValue>): string | null {
  return getTaskSpec(kind).slots.find(
    (slot) => !slot.target && !slotFilled(slot, slots[slot.key]),
  )?.key ?? null;
}

/** A live task field owns the next scene click, so it always arms Select with it. */
function armSlot(state: AppState, key: string | null): AppState {
  const mode = key === null ? state.mode : 'select';
  return state.activeSlot === key && state.mode === mode
    ? state
    : { ...state, activeSlot: key, mode };
}

export function createInitialState(): AppState {
  const template = getTemplate(DEFAULT_TEMPLATE) ?? TEMPLATES[0];
  const params = defaultParams(template);
  const built = sceneFromTemplate(template.id, params);
  const kind: TaskKind = 'angle-lines';
  const initial: AppState = {
    documentId: createDocumentId(),
    revision: 1,
    pristineRevision: 1,
    scene: built.ok ? built.scene : emptyScene(),
    templateId: template.id,
    templateParams: params,
    templateError: built.ok ? null : built.error,
    mode: defaultModeFor(DEFAULT_PRESENTATION.centerView),
    pendingSegmentStart: null,
    segmentFromContext: undefined,
    pendingSegmentPointIds: [],
    pendingSketchLineStart: null,
    pendingSketchLinePointIds: [],
    sketchDrawKind: 'segment',
    pendingSketchAnglePointIds: [],
    taskKind: kind,
    solutionMethod: 'coordinate',
    classVariants: null,
    slots: emptySlots(kind),
    // A neutral start: a slot is activated by an explicit user action (choosing a task type,
    // clicking a slot row), not immediately when the board is first opened.
    activeSlot: null,
    statement: { mode: 'plain', text: '', edited: false },
    provenance: { source: 'new', templateId: template.id, libraryTaskId: null },
    libraryTaskId: null,
    solved: false,
    solutionStale: false,
    solutionStaleCause: null,
    revealed: 0,
    revealedStage: 'full',
    activeStepId: null,
    hideAnswer: true,
    exploring: false,
    walkthrough: null,
    lessonCheckpoint: null,
    reservedLabels: [],
    stepPlaneId: null,
    faceSnap: true,
    sketchAnchorSnap: true,
    sketchGridSnap: true,
    dragAxis: 'plane',
    flags: DEFAULT_PRESENTATION.flags,
    centerView: DEFAULT_PRESENTATION.centerView,
    withFigure: DEFAULT_PRESENTATION.withFigure,
    sketchFocus: 'sketch',
    sceneMeasures: DEFAULT_PRESENTATION.sceneMeasures,
    netLengths: DEFAULT_PRESENTATION.netLengths,
    projectionBase: DEFAULT_PRESENTATION.projectionBase,
    projectionLengths: DEFAULT_PRESENTATION.projectionLengths,
    projectionHeights: DEFAULT_PRESENTATION.projectionHeights,
    labelScale: DEFAULT_PRESENTATION.labelScale,
    projection: DEFAULT_PRESENTATION.projection,
    stepReveal: DEFAULT_PRESENTATION.stepReveal,
    scale: PLAIN_SCALE,
    refitToken: 0,
    message: null,
    figureEdited: false,
    dragging: false,
    dragTransaction: null,
    history: EMPTY_HISTORY,
    lastEdit: null,
    lastConstruction: null,
    created: null,
  };
  return { ...initial, statement: createSceneStatement(initial) };
}

/**
 * Adding a point to a slot: the slot works as a queue of a given length.
 *
 * What the object came as — a point or a line — is answered by `slotTakes`, the single
 * rule of acceptance: a field of solids takes no points, a field of one point takes no line.
 */
function pushIntoSlot(
  state: AppState,
  key: string,
  ids: string[],
  role: StatementRole = 'point',
): AppState {
  const spec = getTaskSpec(state.taskKind).slots.find((s) => s.key === key);
  if (!spec || !slotTakes(spec, role)) return state;
  // Slots are persisted references, not a best-effort selection cache. A late click from
  // a previous render must not make the current document impossible to reopen.
  if (ids.some((id) => !state.scene.points.some((point) => point.id === id))) return state;
  // A plane given by parallelism came whole from a section; a point or a line pushed into
  // it starts a plane through points afresh rather than editing a construction by its ids.
  const current = state.slots[key];
  let chosen = isPlaneSlotValue(current) ? [] : [...(current ?? [])];
  for (const id of ids) {
    if (chosen.includes(id)) {
      chosen = chosen.filter((existing) => existing !== id);
      continue;
    }
    chosen.push(id);
    while (chosen.length > spec.count) chosen.shift();
  }
  const slots = { ...state.slots, [key]: chosen };
  // When the slot is full, move on to the next unfilled one.
  let activeSlot = state.activeSlot;
  if (slotFilled(spec, chosen)) {
    activeSlot = firstIncompleteSlot(state.taskKind, slots);
  }
  if (sameSlotValue(chosen, current) && activeSlot === state.activeSlot) return state;
  return armSlot({ ...state, slots, solved: false, revealed: 0, activeStepId: null }, activeSlot);
}

/**
 * The point matching a click on a face: a vertex is taken as is, anything else is added to
 * the scene. Clicking the same place again does not make duplicates.
 */
function pointForSpot(
  scene: Scene,
  spot: FaceSpot,
  origin?: 'segment',
  options: { existingChecked?: boolean } = {},
): { scene: Scene; id: string; created: boolean } {
  if (spot.kind === 'existing') return { scene, id: spot.id, created: false };
  // A visibility-aware pointer resolver has already checked eligible twins. Repeating
  // the unrestricted semantic lookup here would resurrect a hidden exact twin.
  const twin = options.existingChecked
    ? null
    : scene.points.find((p) => sameDefinition(p.def, spot.def)) ?? findPointAt(scene, spot.def);
  if (twin) return { scene, id: twin.id, created: false };
  const added = addPoint(scene, {
    name: suggestAuxName(scene),
    role: 'aux',
    def: spot.def,
    ...(origin ? { origin } : {}),
  });
  return { scene: added.scene, id: added.id, created: true };
}

/**
 * A face in the order its name is read, together with the click's angles. The angles come
 * from the same hit as the place: the fractions are computed from them, not from the scene's vertices.
 */
function displayFace(
  scene: Scene,
  ids: readonly string[],
  corners: readonly [number, number, number][],
): { ids: string[]; corners: [number, number, number][] } | null {
  const display = faceRefsForDisplay(scene, ids);
  const cornerById = new Map(ids.map((id, index) => [id, corners[index]] as const));
  const ordered = display
    .map((id) => cornerById.get(id))
    .filter((corner): corner is [number, number, number] => corner !== undefined);
  return ordered.length === display.length ? { ids: display, corners: ordered } : null;
}

/**
 * The point a click at this place gives — one rule for every way of clicking.
 *
 * Tools and the “Place a point here” menu item both take it from here: snapping, naming
 * and the answer “point already here” must not depend on where the click came from.
 * `null` — the place cannot be described exactly: a degenerate face, a cone's axis, a
 * vanished vertex.
 */
function pointAtHit(
  state: AppState,
  hit: ScenePickHit,
  options: { origin?: 'segment'; crossings?: readonly SegmentCrossing[] } = {},
): { scene: Scene; id: string; created: boolean } | null {
  const scene = state.scene;
  const snap = { snap: state.faceSnap };
  if (hit.kind === 'circle') {
    if (hiddenObjects(state).circles.has(hit.id)) return null;
    const placement = circlePlacement(scene, hit.id, hit.at, snap, hiddenObjects(state).points);
    return placement ? pointForSpot(scene, placement.spot, options.origin, { existingChecked: true }) : null;
  }
  if (hit.kind === 'face') {
    const face = displayFace(scene, hit.ids, hit.corners);
    if (!face) return null;
    const spot = faceClickToSpot({ ids: face.ids, corners: face.corners, at: hit.at }, snap);
    return spot ? pointForSpot(scene, spot, options.origin) : null;
  }
  if (hit.kind === 'line') {
    const resolved = resolveScene(scene);
    const from = resolved.byId.get(hit.pointIds[0])?.position;
    const to = resolved.byId.get(hit.pointIds[1])?.position;
    if (!from || !to) return null;
    const placement = segmentClickToPlacement(
      {
        a: hit.pointIds[0],
        b: hit.pointIds[1],
        from: vApprox(from),
        to: vApprox(to),
        at: hit.at,
        crossings: options.crossings,
      },
      snap,
    );
    return placement ? pointForSpot(scene, placement.spot, options.origin) : null;
  }
  const geometry = resolveBodies(scene, resolveScene(scene))
    .find((body) => body.id === hit.id)?.geometry;
  if (!geometry) return null;
  const def = bodyClickToPointDef(hit.id, geometry, hit.at, undefined, snap);
  if (!def) return null;
  const placement = bodySurfacePlacement(scene, def, hit.at, hiddenObjects(state).points);
  return placement
    ? pointForSpot(scene, placement.spot, options.origin, { existingChecked: true })
    : null;
}

/**
 * The intersections a click on this line snaps to. Tools take them from the list recomputed
 * for the scene; the menu item is one click per lesson, and it is cheaper for it to compute
 * them on the spot than to keep a second copy of the rule.
 *
 * They are asked for by the canonical key of the pair of ends: an edge has no segment
 * identifier of its own, and intersections with it are needed just as much as with a drawn line.
 */
function crossingsOnLine(
  state: AppState,
  ids: readonly [string, string],
): readonly SegmentCrossing[] | undefined {
  const scene = state.scene;
  const resolved = resolveScene(scene);
  // The same question «what is on the drawing now» as for every other hit: a removed line
  // does not attract the click, while one named by the statement does, even if hidden.
  return collectCrossings(scene, resolved, computeFigure(scene, resolved).faces, hiddenObjects(state).segments)
    .get(canonicalEdgeKey(ids[0], ids[1]));
}

/** The board's answer to a point placed by a click — the same wherever the click came from. */
function placedPointState(
  state: AppState,
  placed: { scene: Scene; id: string; created: boolean },
): AppState {
  const name = displayName(placed.scene.points.find((point) => point.id === placed.id)?.name ?? '');
  return {
    ...state,
    scene: placed.scene,
    message: placed.created ? null : note(tr("Здесь уже есть точка {{0}}", [name])),
  };
}

function withoutPoints(scene: Scene, ids: readonly string[]): Scene {
  let next = scene;
  for (const id of ids) {
    if (next.points.some((point) => point.id === id)) next = withoutPoint(next, id);
  }
  return next;
}

function hasLivePointRefs(scene: Scene, ids: readonly string[]): boolean {
  const live = new Set(scene.points.map((point) => point.id));
  return ids.every((id) => live.has(id));
}

function finiteVec2(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2
    && value.every((coordinate) => typeof coordinate === 'number' && Number.isFinite(coordinate));
}

function finiteVec3(value: unknown): value is [number, number, number] {
  return Array.isArray(value) && value.length === 3
    && value.every((coordinate) => typeof coordinate === 'number' && Number.isFinite(coordinate));
}

function validBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

function validFaceCircleKind(value: unknown): value is SceneCircle['kind'] {
  switch (value) {
    case 'face-incircle':
    case 'face-circumcircle':
      return true;
    default:
      return false;
  }
}

function validFaceRefs(scene: Scene, value: unknown): value is string[] {
  if (!Array.isArray(value)
    || !value.every((id): id is string => typeof id === 'string')) return false;
  return value.length >= 3 && new Set(value).size === value.length && hasLivePointRefs(scene, value);
}

function validBodyRadius(scene: Scene, value: unknown): value is BodyRadius {
  if (!value || typeof value !== 'object') return false;
  const radius = value as Record<string, unknown>;
  if (radius.kind === 'expr') return typeof radius.value === 'string';
  if (radius.kind === 'to-point') {
    return typeof radius.from === 'string' && typeof radius.to === 'string'
      && hasLivePointRefs(scene, [radius.from, radius.to]);
  }
  if (radius.kind === 'face-incircle' || radius.kind === 'face-circumcircle') {
    return Array.isArray(radius.refs)
      && radius.refs.every((ref): ref is string => typeof ref === 'string')
      && validFaceRefs(scene, radius.refs);
  }
  return false;
}

/** Runtime actions cross the same trust boundary as imported JSON. */
function validNewBody(scene: Scene, value: unknown): value is NewBody {
  if (!value || typeof value !== 'object') return false;
  const body = value as Record<string, unknown>;
  if (!validBodyRadius(scene, body.radius)) return false;
  if (body.color !== undefined && !isSegmentColor(body.color)) return false;
  if (body.bold !== undefined && typeof body.bold !== 'boolean') return false;
  if (body.hidden !== undefined && body.hidden !== true) return false;
  if (body.kind === 'sphere') {
    return typeof body.center === 'string' && hasLivePointRefs(scene, [body.center]);
  }
  if (body.kind === 'cylinder') {
    return typeof body.base === 'string' && typeof body.top === 'string'
      && hasLivePointRefs(scene, [body.base, body.top]);
  }
  if (body.kind === 'cone') {
    return typeof body.base === 'string' && typeof body.apex === 'string'
      && hasLivePointRefs(scene, [body.base, body.apex]);
  }
  return false;
}

function validSketchLineKind(value: unknown): value is NonNullable<SketchLine['kind']> {
  switch (value) {
    case 'segment':
    case 'ray':
    case 'line':
    case 'vector':
      return true;
    default:
      return false;
  }
}

function validSketchObjectKind(value: unknown): value is SketchObjectKind {
  switch (value) {
    case 'point':
    case 'line':
    case 'blob':
    case 'label':
    case 'stroke':
    case 'circle':
    case 'angle':
    case 'area':
      return true;
    default:
      return false;
  }
}

function validSketchAnchoredLabelKind(value: unknown): value is SketchAnchoredLabelKind {
  switch (value) {
    case 'point':
    case 'line':
    case 'blob':
    case 'angle':
      return true;
    default:
      return false;
  }
}

function validSketchLabelOffsetAxis(value: unknown): value is 'x' | 'y' | 'both' {
  return value === 'x' || value === 'y' || value === 'both';
}

function validSketchObjectRefShape(value: unknown): value is SketchObjectRef {
  if (!value || typeof value !== 'object') return false;
  const ref = value as Record<string, unknown>;
  return validSketchObjectKind(ref.kind) && typeof ref.id === 'string' && ref.id !== '';
}

function validSketchObjectRefs(sketch: Sketch, value: unknown): value is SketchObjectRef[] {
  return Array.isArray(value) && value.every((ref) => sketchObjectExists(sketch, ref));
}

function validSketchDragTarget(sketch: Sketch, value: unknown): value is SketchDragTarget {
  if (!value || typeof value !== 'object') return false;
  const target = value as Record<string, unknown>;
  if (target.kind === 'objects') {
    return Array.isArray(target.refs) && target.refs.length > 0
      && validSketchObjectRefs(sketch, target.refs);
  }
  if (target.kind !== 'point' && target.kind !== 'label' && target.kind !== 'blob'
    && target.kind !== 'stroke' && target.kind !== 'circle') return false;
  return typeof target.id === 'string'
    && sketchObjectExists(sketch, { kind: target.kind, id: target.id });
}

function validSketchPerpendicularTo(value: unknown): value is SketchLine['perpendicularTo'] | undefined {
  if (value === undefined) return true;
  if (!value || typeof value !== 'object') return false;
  const relation = value as Record<string, unknown>;
  return typeof relation.blobId === 'string' && (relation.at === 'a' || relation.at === 'b');
}

function validSketchMarkCount(value: unknown, max: number): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;
}

function validSketchCircleStyle(value: unknown): value is SketchCircle['style'] {
  return value === 'solid' || value === 'dashed' || value === 'far-dashed';
}

function validSketchAreaStyle(value: unknown): value is SketchArea['style'] {
  return value === 'fill' || value === 'hatch';
}

function usableScenePickHit(scene: Scene, hit: ScenePickHit): boolean {
  if (hit.kind === 'circle') return finiteVec3(hit.at) && scene.circles.some((circle) => circle.id === hit.id);
  if (!finiteVec3(hit.at)) return false;
  if (hit.kind === 'line') {
    return hit.pointIds[0] !== hit.pointIds[1] && hasLivePointRefs(scene, hit.pointIds);
  }
  if (hit.kind === 'body') return scene.bodies.some((body) => body.id === hit.id);
  return validFaceRefs(scene, hit.ids)
    && hit.corners.length === hit.ids.length
    && hit.corners.every(finiteVec3);
}

/** Every persisted dependency of a new point must already belong to this scene. */
function hasLiveDefinitionRefs(scene: Scene, def: PointDef): boolean {
  switch (def.kind) {
    case 'polyhedron-center':
      if (def.refs.length < 4) return false;
      break;
    case 'face-center':
    case 'face-incenter':
    case 'face-circumcenter':
    case 'face-common-circle-center':
    case 'on-face':
      if (def.refs.length < 3) return false;
      break;
    case 'cross-lines':
      if (def.along !== undefined && def.along[0] === def.along[1]) return false;
      break;
    case 'cross-plane':
    case 'foot-plane':
    case 'reflect-plane':
      if (def.kind === 'cross-plane' && def.along !== undefined && def.along[0] === def.along[1]) return false;
      if (def.refs.length < 3) return false;
      if (def.form !== undefined && typeof readPlaneRef(definitionPlaneRef(def)) === 'string') return false;
      break;
    case 'on-body':
      if ((def.surface === 'side' || def.surface === 'sphere') && def.chart === undefined) return false;
      if (def.surface === 'side' && def.t === undefined) return false;
      break;
    default:
      break;
  }
  if (!hasLivePointRefs(scene, definitionRefs(def))) return false;
  const circleId = definitionCircleId(def);
  if (circleId !== null && !scene.circles.some((circle) => circle.id === circleId)) return false;
  const bodyId = definitionBodyId(def);
  if (bodyId === null) return true;
  const body = scene.bodies.find((candidate) => candidate.id === bodyId);
  if (!body) return false;
  if (!isBodySurfaceDef(def)) return true;
  const surface = bodyDefSurface(def);
  if (body.kind === 'sphere') return surface === 'sphere';
  if (surface === 'sphere') return false;
  return body.kind !== 'cone' || surface !== 'top';
}

function finiteSketchPath(path: readonly [number, number][], least: number): boolean {
  return path.length >= least
    && path.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
}

/** Runtime boundary for editor-produced nodes; stale semantic refs remain intentional. */
function validStatementReferenceShape(reference: StatementReference): boolean {
  if (!reference || typeof reference !== 'object') return false;
  switch (reference.kind) {
    case 'figure': return true;
    case 'point': return typeof reference.pointId === 'string' && reference.pointId !== '';
    case 'line': return typeof reference.a === 'string' && typeof reference.b === 'string'
      && reference.a !== '' && reference.b !== '' && reference.a !== reference.b;
    case 'face': return Array.isArray(reference.refs) && reference.refs.length >= 3
      && reference.refs.every((id) => typeof id === 'string' && id !== '')
      && new Set(reference.refs).size === reference.refs.length;
    case 'body': return typeof reference.bodyId === 'string' && reference.bodyId !== '';
    case 'parameter':
    case 'taskField': return typeof reference.key === 'string' && reference.key !== '';
    default: return false;
  }
}

function validStatementNodes(nodes: readonly StatementNode[]): boolean {
  if (!Array.isArray(nodes) || nodes.length === 0) return false;
  const ids = new Set<string>();
  for (const node of nodes) {
    if (!node || typeof node !== 'object' || typeof node.id !== 'string' || node.id === '' || ids.has(node.id)) {
      return false;
    }
    ids.add(node.id);
    if (node.kind === 'text') {
      if (typeof node.text !== 'string') return false;
    } else if (node.kind === 'reference') {
      if (!node.reference || !validStatementReferenceShape(node.reference)) return false;
    } else return false;
  }
  return true;
}

/** Preserve the scene reference when a sketch operation is an exact no-op. */
function sceneWithSketch(scene: Scene, sketch: Sketch): Scene {
  return sketch === scene.sketch ? scene : { ...scene, sketch };
}

function reconciledSketchPicks(state: AppState, sketch: Sketch): Pick<
  AppState,
  'pendingSketchLineStart' | 'pendingSketchLinePointIds' | 'pendingSketchAnglePointIds'
> {
  const live = new Set(sketch.points.map((point) => point.id));
  const lineStart = state.pendingSketchLineStart && live.has(state.pendingSketchLineStart)
    ? state.pendingSketchLineStart
    : null;
  return {
    pendingSketchLineStart: lineStart,
    pendingSketchLinePointIds: lineStart
      ? state.pendingSketchLinePointIds.filter((id) => live.has(id))
      : [],
    pendingSketchAnglePointIds: state.pendingSketchAnglePointIds.every((id) => live.has(id))
      ? state.pendingSketchAnglePointIds
      : [],
  };
}

/** Undoing an unfinished construction removes the end it created that nothing else needs yet. */
function cancelPendingSegment(state: AppState, scene = state.scene): AppState {
  if (state.pendingSegmentStart === null) return state;
  return {
    ...state,
    scene: withoutPoints(scene, state.pendingSegmentPointIds),
    mode: state.segmentFromContext ? 'select' : state.mode,
    pendingSegmentStart: null,
    segmentFromContext: undefined,
    pendingSegmentPointIds: [],
    message: null,
  };
}

/** Undoing an unfinished sketch line removes the point it created that nothing else needs yet. */
function cancelPendingSketchLine(state: AppState): AppState {
  if (state.pendingSketchLineStart === null) return state;
  let sketch = state.scene.sketch;
  for (const id of state.pendingSketchLinePointIds) sketch = deleteSketchPoint(sketch, id);
  return {
    ...state,
    scene: sceneWithSketch(state.scene, sketch),
    pendingSketchLineStart: null,
    pendingSketchLinePointIds: [],
    pendingSketchAnglePointIds: [],
    message: null,
  };
}

/**
 * Undoing an unfinished angle mark is just forgetting the points collected: unlike a sketch
 * line, the mark creates nothing until the third tap, so there is nothing to remove after it.
 */
function cancelPendingSketchAngle(state: AppState): AppState {
  if (state.pendingSketchAnglePointIds.length === 0) return state;
  return { ...state, pendingSketchAnglePointIds: [], message: null };
}

/** One exit for every unfinished exact/sketch construction, including view switches. */
function cancelPendingConstructions(state: AppState): AppState {
  return cancelPendingSketchAngle(cancelPendingSketchLine(cancelPendingSegment(state)));
}

function hasPendingConstruction(state: AppState): boolean {
  return state.pendingSegmentStart !== null
    || state.pendingSketchLineStart !== null
    || state.pendingSketchAnglePointIds.length > 0;
}

function hasProvisionalConstructionPoint(state: AppState): boolean {
  return state.pendingSegmentPointIds.length > 0 || state.pendingSketchLinePointIds.length > 0;
}

/**
 * Polyline construction: after the second tap the new endpoint immediately becomes the
 * start of the next segment. Tapping it again, Escape, or the visible “Finish” action
 * ends the chain; a lone point created before any segment is still removed on cancel.
 */
function continueSketchLine(state: AppState, sketch: Sketch, id: string, created = false): AppState {
  const createdNow = created ? [id] : [];
  const withSketch: AppState = { ...state, scene: sceneWithSketch(state.scene, sketch) };
  if (state.pendingSketchLineStart === null) {
    return { ...withSketch, pendingSketchLineStart: id, pendingSketchLinePointIds: createdNow, message: null };
  }
  if (state.pendingSketchLineStart === id) return cancelPendingSketchLine(withSketch);
  const added = addSketchLine(sketch, state.pendingSketchLineStart, id, state.sketchDrawKind);
  const nextSketch = added?.sketch ?? sketch;
  return {
    ...withSketch,
    scene: sceneWithSketch(state.scene, nextSketch),
    pendingSketchLineStart: id,
    pendingSketchLinePointIds: [],
    pendingSketchAnglePointIds: [],
    message: note(tr("Линия построена — укажите следующую точку или завершите ломаную")),
  };
}

/**
 * The polyhedron's edges for the scene: they are known not to the scene but to its geometry,
 * so they have to be asked for at the moment of the action. A click is not an animation
 * frame, and a school figure's hull is computed in a fraction of a millisecond.
 */
function edgesOf(scene: Scene): Set<string> {
  return topologyEdgeKeys(computeFigure(scene, resolveScene(scene)).faces);
}

/** The logic of building by two clicks, shared by points, segments and faces. */
function continueSegment(state: AppState, scene: Scene, id: string, created = false): AppState {
  const createdNow = created ? [id] : [];
  if (state.pendingSegmentStart === null) {
    return {
      ...state,
      scene,
      pendingSegmentStart: id,
      segmentFromContext: undefined,
      pendingSegmentPointIds: createdNow,
      message: null,
    };
  }
  if (state.pendingSegmentStart === id) return cancelPendingSegment(state, scene);
  return {
    ...state,
    scene: withSegment(scene, edgesOf(scene), state.pendingSegmentStart, id, 'drawn'),
    mode: state.segmentFromContext ? 'select' : state.mode,
    pendingSegmentStart: null,
    segmentFromContext: undefined,
    pendingSegmentPointIds: [],
    message: null,
  };
}

function sketchAreaMoveMessage(issue: SketchAreaIssue): string {
  if (issue === 'self-intersection') {
    return tr("Перемещение отменено: точки области должны идти подряд по границе; иначе граница пересекает сама себя");
  }
  if (issue === 'degenerate') return tr("Перемещение отменено: область стала бы вырожденной");
  return tr("Перемещение отменено: граница области стала бы недопустимой");
}

/**
 * Editing a vertex makes the figure diverge from the template — the panel should say so.
 *
 * A template that builds no vertices (“Empty scene”, round bodies) cannot diverge from the
 * figure: vertices can only be added to it, and there is nothing to restore.
 */
function markEdited(state: AppState, role: 'vertex' | 'aux'): boolean {
  if (state.figureEdited) return true;
  const template = state.scene.template;
  if (role !== 'vertex' || template === null) return false;
  const built = sceneFromTemplate(template.id, template.params);
  return !built.ok || built.scene.points.some((point) => point.role === 'vertex');
}

/** A section's plane as a task field holds it: three points as a list, a construction whole. */
function sectionSlotValue(section: SceneSection): SlotValue {
  return section.form === undefined ? [...section.plane] : { refs: [...section.plane], form: section.form };
}

/**
 * Removes segments and the ends created together with them, if those points are no longer
 * needed by anything. Points placed beforehand, the statement and other constructions are protected.
 */
/**
 * Which of the candidate points nothing else needs once these segments are gone.
 *
 * The one answer to “does anyone else still hold this point?”: another line, another point's
 * definition, a circle, a body, a task field, the statement, an unfinished construction.
 * Written once, because the bulk cleanup of drawn lines and the removal of a section's own
 * vertices must not disagree about what “is no longer needed by anyone” means. A construction
 * named by the statement or held by a task field therefore survives both of them.
 */
function orphanedPoints(
  state: AppState,
  remaining: readonly Segment[],
  candidates: ReadonlySet<string>,
): string[] {
  const used = new Set<string>();
  for (const segment of remaining) {
    used.add(segment.a);
    used.add(segment.b);
  }
  for (const point of state.scene.points) {
    if (!candidates.has(point.id)) {
      for (const ref of definitionRefs(point.def)) used.add(ref);
    }
  }
  for (const circle of state.scene.circles) for (const ref of circle.refs) used.add(ref);
  for (const section of state.scene.sections) for (const ref of section.plane) used.add(ref);
  for (const body of state.scene.bodies) for (const ref of bodyRefs(body)) used.add(ref);
  for (const slot of Object.values(state.slots)) for (const id of slotIds(slot)) used.add(id);
  for (const reference of statementReferences(state.statement)) {
      if (reference.kind === 'point') used.add(reference.pointId);
      if (reference.kind === 'line') {
        used.add(reference.a);
        used.add(reference.b);
      }
      if (reference.kind === 'face') for (const id of reference.refs) used.add(id);
  }
  if (state.pendingSegmentStart) used.add(state.pendingSegmentStart);

  return [...candidates].filter((id) => {
    const point = state.scene.points.find((candidate) => candidate.id === id);
    return point?.role === 'aux' && !used.has(id);
  });
}

/**
 * “Remove vertices and sides” — and the first half of a rebuild.
 *
 * The sides and those vertices that nobody needs any more are removed; the question of
 * whether they are needed is asked by `orphanedPoints`, the very one the shared clean-up of
 * drawn lines uses. So a vertex named in the statement or standing in a task field survives
 * this press too — there is one rule, not two similar ones.
 */
/**
 * A finished construction, announced and handed over.
 *
 * Every construction that puts a new object on the drawing ends here: the status line says
 * what was built and offers to undo it, and `created` names the object so that the
 * workspace can select it (see `AppState.created`). Without the second half a teacher who
 * built a section went on looking at the three vertices they had named, and the finished
 * press answered them “This section has already been constructed” — a refusal at the moment of success.
 */
function builtObject(state: AppState, scene: Scene, selection: SceneObjectSelection, sentence: string): AppState {
  return {
    ...state,
    scene,
    message: undoableAs(tr("Построено"), sentence),
    created: selection,
  };
}

/**
 * The result of a construction plan that is possible: nothing to build says so and hands over
 * what already stands there; otherwise one history step holds the whole new scene.
 */
function builtConstruction(state: AppState, plan: Extract<ConstructionPlan, { ok: true }>): AppState {
  if (plan.done) return { ...state, message: note(plan.message), created: plan.select };
  return plan.select
    ? builtObject(state, plan.scene, plan.select, plan.message)
    : { ...state, scene: plan.scene, message: undoableAs(tr("Построено"), plan.message) };
}

/**
 * The two parallel sections of a possible plan, in one history step. What is already an object
 * of the scene is left alone; the new section standing first is handed over.
 */
function builtSectionPair(state: AppState, plan: Extract<ParallelSectionPairPlan, { ok: true }>): AppState {
  if (plan.done) return { ...state, message: note(tr("Оба сечения уже построены")) };
  const fresh = plan.sections.filter((section) => !section.plan.existing);
  let scene = state.scene;
  for (const section of fresh) scene = withSection(scene, section.ref);
  const built = fresh.map((section) => describeSection(scene, { plane: [...section.ref.refs], form: section.ref.form }));
  const sentence = fresh.length === 2
    ? tr("{{0}} и {{1}} построены", [capitalize(built[0]), built[1]])
    : tr("{{0}} построено", [capitalize(built[0])]);
  return builtObject(state, scene, { kind: 'section', id: sectionId(fresh[0].ref) }, sentence);
}

/** The same, for the object a plane section is. */
function builtSection(state: AppState, scene: Scene, id: string): AppState {
  const section = scene.sections.find((candidate) => candidate.id === id);
  const name = section ? describeSection(scene, section) : tr("сечение");
  return builtObject(state, scene, { kind: 'section', id }, tr("{{0}} построено", [capitalize(name)]));
}

/**
 * The axial or the transverse cut of a round solid, built from the body's own list.
 *
 * Handed over like every other section, although the press is a toggle on the body: unlike
 * the centre of a face (`reveal`), a section has a column of its own — “Translation”, its letters, its task — and the body's “Remove” is one selection away.
 */
function builtRoundSection(state: AppState, plan: Extract<AxialSectionPlan, { ok: true }>): AppState {
  const scene = withSection(plan.scene, plan.plane, plan.target);
  return builtObject(state, scene, { kind: 'section', id: sectionId(plan.plane, plan.target) }, plan.message);
}

/** The section's own sides redrawn in the section's colour — one place, two callers. */
function sectionStyled(scene: Scene, id: string): Scene {
  const resolved = resolveScene(scene);
  return withSectionStyle(scene, resolved, computeFigure(scene, resolved).faces, id);
}

function removeSectionParts(
  state: AppState,
  segmentIds: readonly string[],
  sectionId: string,
  alsoPoints: readonly string[] = [],
): AppState {
  const ids = new Set(segmentIds);
  const remaining = state.scene.segments.filter((segment) => !ids.has(segment.id));
  const candidates = new Set([
    ...state.scene.points
      .filter((point) => point.role === 'aux' && point.origin === 'segment')
      .map((point) => point.id),
    ...alsoPoints,
  ]);
  const deletable = orphanedPoints(state, remaining, candidates);
  const scene = withoutPoints({ ...state.scene, segments: remaining }, deletable);
  const section = state.scene.sections.find((candidate) => candidate.id === sectionId);
  const removedSegments = state.scene.segments.length - scene.segments.length;
  const removedPoints = state.scene.points.length - scene.points.length;
  /*
   * Nothing removed is nothing announced.
   *
   * The scenes cannot be compared by reference here: `{ ...state.scene, segments }` a line
   * above is a new object whatever it holds, so the old guard never fired. A press on the
   * red button of a section whose every corner is a vertex of the figure announced a
   * removal — “removed — ” with an empty list — and pushed a step onto the undo history,
   * having touched nothing on the drawing.
   */
  if (removedSegments === 0 && removedPoints === 0) return state;
  const parts = [
    removedSegments > 0 ? tr("сторон: {{0}}", [removedSegments]) : null,
    removedPoints > 0 ? tr("вершин: {{0}}", [removedPoints]) : null,
  ].filter((part): part is string => part !== null);
  return {
    ...state,
    scene,
    slots: dropMissingFromSlots(state, scene),
    message: undoable(
      tr("{{0}}: убрано — {{1}}", [capitalize(section ? describeSection(state.scene, section) : tr("сечение")), parts.join(', ')]),
    ),
  };
}

function removeSegmentsWithOwnedPoints(state: AppState, ids: ReadonlySet<string>): AppState {
  const removed = state.scene.segments.filter((segment) => ids.has(segment.id));
  if (removed.length === 0) return state;

  const remaining = state.scene.segments.filter((segment) => !ids.has(segment.id));
  const candidates = new Set(
    state.scene.points
      .filter((point) => point.role === 'aux' && point.origin === 'segment')
      .map((point) => point.id),
  );
  const deletable = orphanedPoints(state, remaining, candidates);
  const scene = withoutPoints({ ...state.scene, segments: remaining }, deletable);
  // The loss is named: one line by its own noun and its own name — “Vector CA deleted”,
  // “Line AC deleted” — and several by their number, where the count is of the objects
  // and not of any one of them. What lived only for them — the points made with them, and
  // whatever stood on those — is named after it: its disappearance is the easy one to miss.
  const gone = removed.length === 1
    ? `${lineHeading(state.scene, removed[0])} ${lineNoun(removed[0]).removed}`
    : tr("Удалено отрезков: {{0}}", [removed.length]);
  const withThem = describeRemovalOf(removalOf(state, scene, { targets: ids }));
  const alongside = withThem
    ? (removed.length === 1 ? tr("; вместе с ним: {{0}}", [withThem]) : tr("; вместе с ними: {{0}}", [withThem]))
    : '';
  return {
    ...state,
    scene,
    slots: dropMissingFromSlots(state, scene),
    message: undoable(`${gone}${alongside}`),
  };
}

/**
 * What rebuilding the figure from the current template does — decided once, read by two
 * callers: `rebuild` applies it, `rebuildLoss` asks what it would take before the press. A
 * dialog that computed the loss by a rule of its own is how «Будет удалено: 1 точка» came to be
 * shown over a rebuild that also took an axial section and emptied the task's fields.
 */
type RebuildPlan =
  | { ok: false; error: string }
  | {
    ok: true;
    rebuilt: Rebuilt;
    /** Whether the work over the figure — task fields, the statement — stays with it. */
    keepWork: boolean;
    /** The task fields as they will stand, before a sole body is put back into an emptied one. */
    slots: Record<string, SlotValue>;
    removal: Removal;
    /** The statement names the figure itself and the figure disappears outright. */
    losesFigureReference: boolean;
  };

function planRebuild(state: AppState, options: { keepWork: boolean }): RebuildPlan {
  const built = rebuildFromTemplate(state.scene, state.templateId, state.templateParams, options);
  if (!built.ok) return built;
  const { rebuilt } = built;
  // Work over the figure is kept only if the figure stayed the same. Another template or
  // another number of base sides is already another figure, and a statement assembled about
  // the former vertices does not apply to it, however the letters happen to coincide.
  const keepWork = options.keepWork && rebuilt.keptIdentity;

  // The figure disappearing outright (no vertices, no round body left at all — the target
  // `set-template('empty')` reaches through «Пустая сцена» in the template picker) breaks
  // any reference the statement makes to the figure itself: its label (`{kind: 'figure'}`)
  // or one of its own size parameters
  // (`{kind: 'parameter'}`) can only ever resolve to “figure is undefined”/«параметр
  // недоступен» from here on. Take those references out in this same step, the way
  // `objectActions.ts` removes a dependent alongside the object it depends on, instead of
  // leaving the statement to contradict the very state this action produced.
  // `options.keepWork` (not the identity-gated `keepWork` above) is the right gate: an
  // explicit reset (“New problem”) still wants the ordinary fresh default statement.
  //
  // Gated on `state.statement.edited` too: an untouched default statement (`edited:
  // false`) is regenerated wholesale by `rebuild` regardless of this flag — the same move
  // `createSceneStatement` already makes for any other different template — so nothing is
  // actually lost for it. Without this gate, every fresh document's own default statement
  // (which always opens with “For the figure {kind: 'figure'}” or names a body parameter)
  // read as a "loss" here, and the confirm dialog this flag drives fired on the very first
  // click a teacher who has touched nothing at all makes — exactly the noise AGENTS.md's
  // "silence when there is nothing to lose" rule exists to prevent.
  const figureless = !rebuilt.scene.points.some((point) => point.role === 'vertex') && rebuilt.scene.bodies.length === 0;
  const losesFigureReference = options.keepWork && figureless && state.statement.edited
    && statementReferencesFigure(state.statement);

  // The task statement rests on the same points: the surviving ones stay in place; another
  // figure starts from empty fields, even where a letter happens to coincide.
  const slots = keepWork ? dropMissingFromSlots(state, rebuilt.scene) : emptySlots(state.taskKind);
  const removal: Removal = {
    before: state.scene,
    scene: rebuilt.removed,
    taskFields: lostFieldObjects(state.slots, slots),
    figureReference: losesFigureReference,
  };
  return { ok: true, rebuilt, keepWork, slots, removal, losesFigureReference };
}

/**
 * Rebuilding the figure from the current template — the common path for changing dimensions,
 * returning to the template and «Новой задачи». There is no need to parse the field values:
 * `rebuildFromTemplate` itself says what cannot be read.
 */
function rebuild(state: AppState, options: { keepWork: boolean; refit?: boolean }): AppState {
  const plan = planRebuild(state, options);
  if (!plan.ok) return { ...state, templateError: plan.error };

  const { scene } = plan.rebuilt;
  const { keepWork, removal } = plan;
  const losses = describeRemovalOf(removal);

  // Replacing a template first removes targets that belonged to the old scene, then
  // applies the same sole-body rule as an explicit task-kind choice. This keeps the
  // rule single-sourced while still refusing to guess between a polyhedron and a body,
  // or between several bodies.
  const slots = withOnlyBody(plan.slots, state.taskKind, scene);
  const next: AppState = {
    ...state,
    scene,
    templateError: null,
    slots,
    // The figure was changed, not a statement assembled: there is nothing to give the drawing
    // an expectation of task data for. A slot is switched on by an explicit action — choosing a task type or clicking a slot.
    activeSlot: null,
    // The figure changed — the former solution was about another one.
    solved: false,
    revealed: 0,
    activeStepId: null,
    statement: state.statement,
    libraryTaskId: keepWork ? state.libraryTaskId : null,
    provenance: keepWork ? state.provenance : { source: 'new', templateId: state.templateId, libraryTaskId: null },
    pendingSegmentStart: null,
    segmentFromContext: undefined,
    pendingSegmentPointIds: [],
    pendingSketchLineStart: null,
    pendingSketchLinePointIds: [],
    pendingSketchAnglePointIds: [],
    // The frame is refitted only for another figure: resizing must not take away the rotation
    // the teacher set. A noticeable growth or shrinkage the scene picks up on its own — by the
    // ratio of the radii in `setFigure`.
    refitToken: options.refit ? state.refitToken + 1 : state.refitToken,
    figureEdited: false,
    // The take-back stands under the drawing beside the loss, as for a deleted object: the
    // question before the press promised it, and a board has no Ctrl+Z.
    message: losses === null ? null : undoableAs(tr("Заменено"), tr("Фигура заменена. Удалено: {{0}}", [losses])),
  };
  if (keepWork) {
    // A changed set of givens needs new product wording. Authored prose remains
    // untouched, including references to a quantity that is no longer given.
    const activeKeys = (source: Scene): string => {
      const template = source.template ? getTemplate(source.template.id) : undefined;
      return template ? activeParams(template, source.template?.params).map((param) => param.key).join('|') : '';
    };
    const changedGivens = activeKeys(state.scene) !== activeKeys(scene);
    return changedGivens && state.statement.mode === 'scene' && state.statement.generator && !state.statement.edited
      ? { ...next, statement: createSceneStatement(next) }
      : next;
  }
  // A statement the teacher never touched (`edited: false`) is the platform's own default
  // wording, not the teacher's — regenerating it for the new, figureless scene is the same
  // move `createSceneStatement` already makes for any other different template, and it
  // produces a clean sentence (`createTaskStatementNodes` itself knows how to open one with
  // no figure to name) instead of a hand-edited one with a hole cut into it. A statement the
  // teacher did write (`edited: true`) is preserved instead, and only stripped of the
  // reference that names the figure itself — silently replacing the teacher's own words
  // would be the more surprising move (see `docs/architecture.md`, “Sketch”).
  // `losesFigureReference` already implies `state.statement.edited` (see above).
  if (plan.losesFigureReference) {
    return { ...next, statement: statementWithoutFigureReference(state.statement) };
  }
  return { ...next, statement: createSceneStatement(next) };
}

/**
 * What replacing the figure with these parameters takes. `null` — the values cannot be read,
 * and then there is nothing to ask about: the panel will show the error.
 *
 * The same plan `rebuild` runs, so the question before the press and the line after it are
 * one record.
 */
export function rebuildLoss(
  state: AppState,
  templateId: string,
  params: Record<string, string>,
): Removal | null {
  const plan = planRebuild({ ...state, templateId, templateParams: params }, { keepWork: true });
  return plan.ok ? plan.removal : null;
}

/** A rebuild with no losses passes silently; everything else is asked about first. */
export function isLossless(loss: Removal | null): boolean {
  return loss !== null && removalCount(loss) === 0;
}

/** What exactly will be lost — as a string for the confirmation dialog. */
export function describeLoss(loss: Removal): string {
  return describeRemovalOf(loss) ?? '';
}

/**
 * A task set over prepared work leaves the way back under the drawing, where a deletion leaves
 * it. The question before the press (`taskReplacementConfirmation`) promised it, and a board
 * has no Ctrl+Z. A task set over nothing replaces nothing and stays silent, as it asks nothing.
 */
function replacingTask(before: AppState, after: AppState): AppState {
  if (!hasMeaningfulTaskWork(before)) return after;
  return {
    ...after,
    message: undoableAs(tr("Заменено"), tr("Задача заменена: {{0}}", [getTaskSpec(after.taskKind).title])),
  };
}

/** Keep the generated premise closure aligned before undo captures the action. */
function baseReducer(state: AppState, action: Action): AppState {
  const next = applyBaseAction(state, action);
  const statement = next.statement;
  if (next === state || (next.scene === state.scene && next.slots === state.slots)
    || statement !== state.statement || statement.mode !== 'scene' || statement.edited) return next;
  if (statement.generator?.kind === 'library') {
    return libraryPremisesChanged(statement.generator.taskId, state, next)
      ? { ...next, statement: createSceneStatement(next) }
      : next;
  }
  if (statement.generator?.kind !== 'scene') return next;
  const refreshed = createSceneStatement(next);
  if (refreshed.mode !== 'scene') return next;
  // Unrelated construction edits do not change the question's premises. Preserve
  // the existing nodes and their editing identities when their meaning is equal.
  const meaning = (nodes: StatementNode[]) => JSON.stringify(nodes.map(({ id: _id, ...node }) => node));
  return meaning(statement.nodes) === meaning(refreshed.nodes)
    ? next
    : { ...next, statement: refreshed };
}

function applyBaseAction(state: AppState, action: Action): AppState {
  switch (action.type) {
    // The template and the dimensions apply at once — like the coordinates in the table beside
    // them. Asking, when a rebuild erases something, is the panel's job: the action arrives here already decided.
    case 'set-template': {
      const template = getTemplate(action.id);
      if (!template) return state;
      return rebuild(
        { ...state, templateId: action.id, templateParams: defaultParams(template) },
        { keepWork: true, refit: true },
      );
    }

    case 'set-template-param': {
      if (state.templateParams[action.key] === action.value) return state;
      const transition = planTemplateParamChange(state.scene, state.templateId, state.templateParams, action.key, action.value);
      const next = rebuild({ ...state, templateParams: transition.params }, { keepWork: true });
      return transition.error && next.templateError
        ? { ...next, templateError: transition.error }
        : next;
    }

    // «Вернуть заготовку» brings back the template's own vertices at the sizes the figure on the
    // drawing was built with. The text in the size fields may be a refused one ("-3"): rebuilding
    // from it would refuse again and the button would do nothing, so the fields return to the
    // sizes of the figure first — the refusal goes away together with the text that caused it.
    case 'restore-template':
      return rebuild(
        { ...state, templateParams: state.scene.template?.params ?? state.templateParams },
        { keepWork: true },
      );

    case 'reset-figure':
      return {
        ...rebuild(state, { keepWork: false, refit: true }),
        // A new problem is a new document with no history: nothing here to take back.
        message: null,
        documentId: createDocumentId(),
        revision: 1,
        classVariants: null,
        provenance: { source: 'new', templateId: state.templateId, libraryTaskId: null },
        dragging: false,
        dragTransaction: null,
        lastConstruction: null,
        created: null,
      };

    case 'remember-construction':
      return state.lastConstruction === action.kind
        ? state
        : { ...state, lastConstruction: action.kind };

    case 'set-point-coord': {
      const point = state.scene.points.find((p) => p.id === action.id);
      if (!point || point.def.kind !== 'coords') return state;
      if (point.def[action.axis] === action.value) return state;
      const def: PointDef = { ...point.def, [action.axis]: action.value };
      return {
        ...state,
        scene: updatePoint(state.scene, action.id, { def }),
        figureEdited: markEdited(state, point.role),
      };
    }

    case 'rename-point': {
      const point = state.scene.points.find((candidate) => candidate.id === action.id);
      if (!point) return state;
      const trimmed = action.name.trim();
      if (trimmed === '' || point.name === trimmed) return state;
      const taken = state.scene.points.some((p) => p.id !== action.id && p.name === trimmed);
      // The message quotes what was typed, so it stays ASCII like the field itself.
      if (taken) return { ...state, message: note(tr("Имя «{{0}}» уже занято", [trimmed])) };
      return { ...state, scene: updatePoint(state.scene, action.id, { name: trimmed }), message: null };
    }

    case 'add-vertex': {
      const name = suggestVertexName(state.scene);
      const added = addPoint(state.scene, {
        name,
        role: 'vertex',
        def: { kind: 'coords', x: '0', y: '0', z: '0' },
      });
      return { ...state, scene: added.scene, figureEdited: markEdited(state, 'vertex') };
    }

    case 'remove-point': {
      const removed = findPoint(state.scene, action.id);
      if (!removed) return state;
      const scene = withoutPoint(state.scene, action.id);
      // What rested on the point goes along with it: midpoints, centres, points on a face, the
      // segments and sections through it, a solid it held. Staying silent about it is not an
      // option — the loss is easy to miss — and the line is the very list the question before
      // the press showed (`removalOf`).
      const withIt = describeRemovalOf(removalOf(state, scene, { targets: [action.id] }));
      return {
        ...state,
        scene,
        figureEdited: markEdited(state, removed.role),
        slots: dropMissingFromSlots(state, scene),
        pendingSegmentStart:
          state.pendingSegmentStart && scene.points.some((point) => point.id === state.pendingSegmentStart)
            ? state.pendingSegmentStart
            : null,
        pendingSegmentPointIds: state.pendingSegmentPointIds.filter((id) =>
          scene.points.some((point) => point.id === id),
        ),
        message: undoable(
          tr("{{0}} {{1}} удалена", [removed.role === 'vertex' ? tr("Вершина") : tr("Точка"), displayName(removed.name)])
          + (withIt ? tr("; вместе с ней: {{0}}", [withIt]) : ''),
        ),
      };
    }

    case 'add-derived-point': {
      if (!hasLiveDefinitionRefs(state.scene, action.def)) return state;
      const requestedName = action.name?.trim();
      if (action.name !== undefined && (requestedName === ''
        || state.scene.points.some((point) => point.name === requestedName))) return state;
      // Asked for the very same construction twice, the platform is refusing over its own
      // work, not over someone else's: `sameDefinition` recognizes «проекция A на AC» as the
      // point already standing in the list, whichever order that row wrote its ends in, and
      // the sentence says which point that is. «Здесь уже есть точка» stays for what it
      // really means — a point built some other way that happens to occupy the place.
      const built = findPointByDefinition(state.scene, action.def);
      if (built) return { ...state, message: note(tr("Эта точка уже построена: {{0}}", [displayName(built.name)])) };
      const twin = findPointAt(state.scene, action.def);
      if (twin) return { ...state, message: note(tr("Здесь уже есть точка {{0}}", [displayName(twin.name)])) };
      const name = requestedName ?? suggestAuxName(state.scene);
      const added = addPoint(state.scene, { name, role: 'aux', def: action.def });
      return action.reveal
        ? builtObject(state, added.scene, { kind: 'point', id: added.id }, tr("Точка {{0}} построена", [displayName(name)]))
        : { ...state, scene: added.scene, message: null };
    }

    /**
     * «Построить осевое сечение» — an object, not a set of points and segments.
     *
     * This command used to materialize the cut: it placed rim points and drew the sides.
     * That was a snapshot of the answer — exactly what D-092 rejected for the polyhedron — and
     * the board could say «section» in two ways. Now there is one way: the object, and the
     * letters come from its own «Построить вершины и стороны». It is removed by the ordinary
     * «Удалить сечение», so there is no reverse command here any more.
     */
    case 'add-axial-section': {
      const resolved = resolveScene(state.scene);
      const plan = planAxialSection(state.scene, resolved, action.bodyId);
      if (!plan.ok) return { ...state, message: note(plan.reason) };
      if (plan.existing) return { ...state, message: note(tr("Осевое сечение уже построено")) };
      return builtRoundSection(state, plan);
    }

    /**
     * «Построить поперечное сечение» — an object, not an immediate task setup.
     *
     * This press used to fill the task fields and draw nothing: the cut existed only inside
     * the solution. Now it builds the same object as for a polyhedron, and the same
     * «Найти площадь этого сечения» carries it into the task. One way there and one way back,
     * whatever is being cut.
     */
    case 'add-transverse-section': {
      const plan = planTransverseSection(state.scene, action.bodyId);
      if (!plan.ok) return { ...state, message: note(plan.reason) };
      if (plan.existing) return { ...state, message: note(tr("Поперечное сечение уже построено")) };
      return builtRoundSection(state, plan);
    }

    case 'add-face-circle': {
      if (!validFaceCircleKind(action.kind) || !validFaceRefs(state.scene, action.refs)) return state;
      // The circle and its centre appear together in one step: the teacher needs both — the
      // point as the foot of the height and the circle as what is visible on the drawing — and
      // they are removed separately.
      const withDrawn = withCircle(state.scene, action.kind, action.refs);
      if (withDrawn === state.scene) return { ...state, message: note(tr("Эта окружность уже построена")) };
      const circle = withDrawn.circles.find((item) => !state.scene.circles.some((previous) => previous.id === item.id))!;
      const centered = ensureCircleCenter(withDrawn, circle.id);
      return { ...state, scene: centered.ok ? centered.scene : withDrawn,
        message: centered.ok ? null : note(centered.reason) };
    }

    case 'ensure-circle-center': {
      const centered = ensureCircleCenter(state.scene, action.id);
      return centered.ok ? { ...state, scene: centered.scene, message: null }
        : { ...state, message: note(centered.reason) };
    }

    case 'intersect-circle': {
      const outcome = constructCircleIntersections(state.scene, action.id, action.a, action.b);
      if (!outcome.ok) return { ...state, message: note(outcome.reason) };
      return { ...state, scene: outcome.scene,
        message: note(tr("Точки пересечения: {{0}}", [outcome.pointIds.map((id) => displayName(pointName(outcome.scene, id))).join(', ')])) };
    }

    /**
     * The intersection point of a pair of chosen lines — a construction, not a question: there
     * is nothing to aim at, and it works the same for an edge, a segment and a combination of
     * them. What exactly comes out and why it does not is decided by `planLineIntersection`;
     * here there is only a check that both objects are still on the drawing, and one history step.
     */
    case 'intersect-lines': {
      const resolved = resolveScene(state.scene);
      const selections = liveSelections(action.selections, state.scene, computeFigure(state.scene, resolved).faces);
      if (selections.length !== 2) return state;
      const [first, second] = selections;
      if (!isLineSelection(first) || !isLineSelection(second)) return state;
      const plan = planLineIntersection(state.scene, resolved, [first, second]);
      if (!plan.ok) return { ...state, message: note(plan.reason) };
      // Nothing was built, but the point the two lines meet at is real and already named:
      // handing it over is the whole answer to «где же она».
      return plan.done
        ? { ...state, message: note(plan.message), created: { kind: 'point', id: plan.pointId } }
        : builtObject(state, plan.scene, { kind: 'point', id: plan.pointId }, plan.message);
    }

    case 'construct-circle': {
      if (!['contacts', 'radii', 'radius', 'antipode'].includes(action.construction)) return state;
      const outcome = constructCircle(state.scene, action.id, action.construction, action.pointId);
      if (!outcome.ok) return { ...state, message: note(outcome.reason) };
      return outcome.scene === state.scene ? state : { ...state, scene: outcome.scene, message: null };
    }

    case 'remove-circle': {
      const circle = state.scene.circles.find((candidate) => candidate.id === action.id);
      if (!circle) return state;
      const scene = withoutCircle(state.scene, action.id);
      const slots = dropMissingFromSlots(state, scene);
      const lost = describeRemovalOf(removalOf(state, scene, { targets: [action.id] }));
      const changedTask = Object.entries(state.slots).some(([key, value]) => !sameSlotValue(value, slots[key]));
      return {
        ...state,
        scene,
        slots,
        solved: changedTask ? false : state.solved,
        revealed: changedTask ? 0 : state.revealed,
        activeStepId: changedTask ? null : state.activeStepId,
        message: undoable(tr("{{0}} удалена{{1}}", [capitalize(describeCircle(state.scene, circle)), lost ? tr("; вместе с ней: {{0}}", [lost]) : ''])),
      };
    }

    /**
     * A section by a plane as an object of the scene.
     *
     * The definition is stored — the plane as it was given — and the polygon is recomputed from
     * the current figure (D-092). So only the definition is checked here: that it is
     * well-formed and made of points the scene has. That the plane misses the figure or merely
     * touches it is explained by `resolveSections`, and the object lives in the document with its own reason.
     */
    case 'add-section': {
      if (!validSectionPlaneRef(state.scene, action.plane)) return state;
      const resolved = resolveScene(state.scene);
      const faces = computeFigure(state.scene, resolved).faces;
      // The form refuses before the press; the reducer asks the same function again, so a
      // dispatch that arrives any other way cannot slip past that answer (D-072).
      const plan = planSectionByDefinition(state.scene, resolved, faces, action.plane, action.target);
      if (!plan.ok) return { ...state, message: note(plan.reason) };
      if (plan.existing) return { ...state, message: note(tr("Такое сечение уже построено")) };
      const plane = sectionPlaneRef(plan);
      return builtSection(state, withSection(state.scene, plane, plan.target), sectionId(plane, plan.target));
    }

    /**
     * A pair of parallel sections through two skew lines — one history step.
     *
     * Skewness, refusals, and which of the two sections is already built are decided by
     * `planParallelSectionPair` — the same module the button asks for its label.
     * The one built is selected first among the new ones: the plane through the first line.
     */
    case 'add-parallel-section-pair': {
      const resolved = resolveScene(state.scene);
      const faces = computeFigure(state.scene, resolved).faces;
      const known = (ends: readonly [string, string]) => ends.every((id) => state.scene.points.some((point) => point.id === id));
      if (!known(action.a) || !known(action.b)) return state;
      const plan = planParallelSectionPair(state.scene, resolved, faces, [action.a, action.b]);
      if (!plan.ok) return { ...state, message: note(plan.reason) };
      return builtSectionPair(state, plan);
    }

    /**
     * The press of a construction task, «Построить … на чертеже»: what `planTaskConstruction`
     * plans for the task's own fields — the panel asked the same function whether to offer it
     * (D-072). Nothing else builds a task's construction: revealing the answer draws it only
     * as cues.
     */
    case 'add-construction-from-task': {
      const resolved = resolveScene(state.scene);
      const faces = computeFigure(state.scene, resolved).faces;
      const built = planTaskConstruction(state.scene, resolved, faces, state.taskKind, state.slots);
      if (!built) return state;
      const { plan } = built;
      if (!plan.ok) return { ...state, message: note(plan.reason) };
      if ('sections' in plan) return builtSectionPair(state, plan);
      return builtConstruction(state, plan);
    }

    /**
     * The line through a point parallel to a line, the projection along a line and the segment
     * between two lines: one history step each, and the planners are the ones the buttons
     * asked (D-072). A plan that builds nothing is answered with its sentence and hands over
     * the point that already stands there.
     */
    case 'add-parallel-line':
    case 'project-along':
    case 'add-segment-along': {
      const resolved = resolveScene(state.scene);
      const faces = computeFigure(state.scene, resolved).faces;
      const known = (ids: readonly string[]) => ids.every((id) => state.scene.points.some((point) => point.id === id));
      let plan: ConstructionPlan;
      if (action.type === 'add-parallel-line') {
        if (!known([action.point, ...action.line])) return state;
        plan = planParallelLine(state.scene, resolved, faces, action.point, action.line);
      } else if (action.type === 'add-segment-along') {
        if (!known([...action.first, ...action.second, ...action.along])) return state;
        plan = planSegmentAlong(state.scene, resolved, faces, action.first, action.second, action.along);
      } else {
        const { subject, onto } = action;
        const alive = known(action.along)
          && (subject.kind === 'point' ? known([subject.id])
            : subject.kind === 'segment' ? known(subject.ends)
              : state.scene.sections.some((section) => section.id === subject.id))
          && (onto.kind === 'section' ? state.scene.sections.some((section) => section.id === onto.id) : known(onto.refs));
        if (!alive) return state;
        plan = planProjection(state.scene, resolved, faces, subject, action.along, onto);
      }
      if (!plan.ok) return { ...state, message: note(plan.reason) };
      return builtConstruction(state, plan);
    }

    /**
     * A section by two named objects.
     *
     * The plane, its refusals and the order of the three remembered points are decided by
     * `planSectionPlane` — the same module the panel asks what to write on the button.
     * There is no second command model here (D-072).
     */
    case 'add-section-from-pair': {
      const resolved = resolveScene(state.scene);
      const faces = computeFigure(state.scene, resolved).faces;
      const selections = liveSelections(action.selections, state.scene, faces);
      if (selections.length !== 2) return state;
      const plan = planSectionPlane(state.scene, resolved, faces, [selections[0], selections[1]]);
      if (!plan.ok) return { ...state, message: note(plan.reason) };
      // A pair of named lines always cuts the polyhedron, so the object keeps no target.
      const plane = sectionPlaneRef(plan);
      const scene = withSection(state.scene, plane);
      if (scene === state.scene) return { ...state, message: note(tr("Такое сечение уже построено")) };
      return builtSection(state, scene, sectionId(plane));
    }

    /**
     * «Построить сечение на чертеже» — the cut of the plane the task has already named.
     *
     * What may be built is decided by `planSectionFromTask`, the same module the panel asks
     * whether the press is available and what to write under it (D-072). A task that cuts a
     * round solid is therefore refused here rather than putting a cross-section of the
     * polyhedron on the drawing under that task's own name.
     */
    case 'add-section-from-task': {
      if (!isSectionTask(state.taskKind)) return state;
      const plane = slotPlaneRef(state.slots.plane);
      if (!plane || !validSectionPlaneRef(state.scene, plane)) {
        return { ...state, message: note(tr("Заполните все три точки секущей плоскости")) };
      }
      const resolved = resolveScene(state.scene);
      const faces = computeFigure(state.scene, resolved).faces;
      const plan = planSectionFromTask(state.scene, resolved, faces, state.taskKind, state.slots);
      if (!plan) return state;
      if (!plan.ok) return { ...state, message: note(plan.reason) };
      if (plan.existing) return { ...state, message: note(tr("Такое сечение уже построено")) };
      const planeRef = sectionPlaneRef(plan);
      return builtSection(state, withSection(state.scene, planeRef, plan.target), sectionId(planeRef, plan.target));
    }

    /**
     * «Найти площадь этого сечения» — the reverse bridge: the object fills the task fields.
     *
     * The confirmation of replacing the task is asked by the panel in the same words as the
     * other quick paths into a task (`taskReplacementConfirmation`), so there is none here.
     */
    case 'set-task-from-section': {
      const section = state.scene.sections.find((candidate) => candidate.id === action.id);
      if (!section) return state;
      // The task holds the plane's construction, and a moved plane does not pass through its
      // points: filling the fields from it would ask about a different section from the one
      // on the drawing.
      if (sectionShifted(section)) return { ...state, message: note(SHIFTED_SECTION_TASK) };
      const next: AppState = {
        ...state,
        taskKind: 'section',
        // The «Что сечём» field repeats what the object cuts: empty means a polyhedron —
        // exactly the same as the absence of `target` on the section itself.
        slots: {
          ...(section.target === undefined ? {} : { target: [section.target] }),
          plane: sectionSlotValue(section),
        },
        activeSlot: null,
        solved: false,
        revealed: 0,
        activeStepId: null,
        message: null,
      };
      return replacingTask(state, { ...next, statement: createSceneStatement(next, 'section') });
    }

    /**
     * The bridge into the task from a polyhedron on points: its own task fields, filled from
     * the object. The confirmation of replacing a prepared task is asked by the panel with
     * the same words as every other route into a task (`taskReplacementConfirmation`).
     */
    case 'set-task-from-polyhedron': {
      const polyhedron = state.scene.polyhedra.find((candidate) => candidate.id === action.id);
      if (!polyhedron || !POLYHEDRON_TASK_KINDS.includes(action.kind)) return state;
      const next: AppState = {
        ...state,
        taskKind: action.kind,
        slots: { body: [polyhedron.id] },
        activeSlot: null,
        solved: false,
        revealed: 0,
        activeStepId: null,
        message: null,
      };
      return replacingTask(state, { ...next, statement: createSceneStatement(next, action.kind) });
    }

    /**
     * Named vertices and sides of a section.
     *
     * One press — one undo step, together with all the points created: the plan arrives as a
     * finished scene, like for `add-axial-section` and `planLineIntersection`.
     */
    case 'add-section-parts': {
      const resolved = resolveScene(state.scene);
      const faces = computeFigure(state.scene, resolved).faces;
      const plan = planSectionParts(state.scene, resolved, faces, action.id);
      if (!plan.ok) return { ...state, message: note(plan.reason) };
      if (plan.done) return { ...state, message: note(plan.message) };
      // A construction is not a loss, so the line offers the way back under its own
      // heading rather than under «Удалено» (`undoableAs`).
      return { ...state, scene: plan.scene, message: undoableAs(tr("Построено"), plan.message) };
    }

    /**
     * The centre of a round section.
     *
     * One press — one undo step, and the definition is taken from the same module that writes
     * the button: for a sphere it is the foot of the perpendicular from the centre, for a
     * cylinder and a cone — the point where the axis meets the plane. There are no new kinds of definition here (D-039).
     */
    case 'add-section-center': {
      const resolved = resolveScene(state.scene);
      const faces = computeFigure(state.scene, resolved).faces;
      const plan = planSectionCenter(state.scene, resolved, faces, action.id);
      if (!plan) return state;
      if (!plan.ok) return { ...state, message: note(plan.reason) };
      if (plan.done) return { ...state, message: note(plan.message) };
      return { ...state, scene: plan.scene, message: undoableAs(tr("Построено"), plan.message) };
    }

    case 'remove-section-parts': {
      const resolved = resolveScene(state.scene);
      const faces = computeFigure(state.scene, resolved).faces;
      return removeSectionParts(state, sectionPartSegments(state.scene, resolved, faces, action.id), action.id);
    }

    /**
     * Rebuild: remove what is left of the figure's previous shape and build anew.
     *
     * One press and one undo step — the teacher corrected a size, and did not agree to lose
     * the labels and draw them again.
     */
    case 'rebuild-section-parts': {
      const resolved = resolveScene(state.scene);
      const faces = computeFigure(state.scene, resolved).faces;
      const stale = staleSectionParts(state.scene, resolved, faces, action.id);
      const cleaned = stale.points.length === 0 && stale.segments.length === 0
        ? state
        : removeSectionParts(state, stale.segments, action.id, stale.points);
      const afterResolved = resolveScene(cleaned.scene);
      const afterFaces = computeFigure(cleaned.scene, afterResolved).faces;
      const plan = planSectionParts(cleaned.scene, afterResolved, afterFaces, action.id);
      if (!plan.ok) return { ...state, message: note(plan.reason) };
      if (plan.scene === state.scene) return { ...state, message: note(plan.message) };
      return {
        ...state,
        scene: plan.scene,
        slots: dropMissingFromSlots(state, plan.scene),
        message: undoableAs(tr("Перестроено"), plan.message),
      };
    }

    /**
     * Deleting a section takes the object, not the letters.
     *
     * Its corners are ordinary points and its sides ordinary segments, written against the
     * three points of the plane rather than against this object, so nothing cascades —
     * D-047 asks only where an operation takes more than it was given, and here it takes
     * exactly what was named. Saying nothing about that reads as «удалилось не всё», so the
     * status line names what stayed.
     */
    case 'remove-section': {
      const section = state.scene.sections.find((candidate) => candidate.id === action.id);
      if (!section) return state;
      const resolved = resolveScene(state.scene);
      const faces = computeFigure(state.scene, resolved).faces;
      const own = sectionOwnConstructions(state.scene, resolved, faces, action.id);
      const kept = own.points.length + own.segments.length > 0;
      return {
        ...state,
        scene: withoutSection(state.scene, action.id),
        message: undoable(tr("{{0}} удалено{{1}}", [capitalize(describeSection(state.scene, section)), kept ? tr("; его вершины и стороны остались на чертеже обычными построениями") : ''])),
      };
    }

    /*
     * A section's look carries the sides its own press drew.
     *
     * After «Построить вершины и стороны» the outline is drawn by ordinary segments, and
     * without this the object would split in two: the swatch says «синий», the fill obeys
     * it, and the line the class is looking at keeps the colour it was born with. The rule
     * is written once, in `withSectionStyle` (D-092).
     */
    case 'set-section-color': {
      const section = state.scene.sections.find((item) => item.id === action.id);
      if (!isSegmentColor(action.color) || !section || section.color === action.color) return state;
      return { ...state, scene: sectionStyled(updateSection(state.scene, action.id, { color: action.color }), action.id) };
    }

    case 'toggle-section-bold': {
      const section = state.scene.sections.find((item) => item.id === action.id);
      if (!section) return state;
      return { ...state, scene: sectionStyled(updateSection(state.scene, action.id, { bold: !section.bold }), action.id) };
    }

    /*
     * «Параллельный перенос»: the section keeps its identity — the id comes from the three
     * points (D-039) — and only the share it is moved by changes, like its colour does.
     *
     * The share is exact; the slider only ever offers such shares (`shiftStops`). Whether a
     * share other than 0 may stand at all is asked of the same range the slider is drawn
     * from (D-072), so a stale press cannot move an axial cut the panel refuses to move.
     */
    case 'set-section-shift': {
      const section = state.scene.sections.find((item) => item.id === action.id);
      const share = planeShare(action.shift);
      if (!section || share === null) return state;
      const shift = shareText(share);
      if (sameShare(section.shift, shift)) return state;
      if (shift !== undefined) {
        const resolved = resolveScene(state.scene);
        const faces = computeFigure(state.scene, resolved).faces;
        if (!shiftAllowed(state.scene, resolved, faces, section, share)) return state;
      }
      const sections = state.scene.sections.map((item) => {
        if (item.id !== action.id) return item;
        const next = { ...item };
        if (shift === undefined) delete next.shift; else next.shift = shift;
        return next;
      });
      return { ...state, scene: { ...state.scene, sections } };
    }

    case 'add-body': {
      if (!validNewBody(state.scene, action.body)) return state;
      const scene = withBody(state.scene, action.body);
      if (scene === state.scene) return { ...state, message: note(tr("Такое тело уже построено")) };
      return { ...state, scene, message: null };
    }

    case 'remove-body': {
      const removedBody = state.scene.bodies.find((candidate) => candidate.id === action.id);
      if (!removedBody) return state;
      const scene = withoutBody(state.scene, action.id);
      const slots = dropMissingFromSlots(state, scene);
      const changedTask = Object.entries(state.slots).some(([key, value]) => !sameSlotValue(value, slots[key]));
      const withIt = describeRemovalOf(removalOf(state, scene, { targets: [action.id] }));
      return {
        ...state,
        scene,
        slots,
        solved: changedTask ? false : state.solved,
        revealed: changedTask ? 0 : state.revealed,
        activeStepId: changedTask ? null : state.activeStepId,
        message: undoable(
          tr("{{0}} удалён", [capitalize(bodyWord(removedBody.kind))])
          + (withIt ? tr("; вместе с ним: {{0}}", [withIt]) : ''),
        ),
      };
    }

    case 'set-body-color': {
      const body = state.scene.bodies.find((item) => item.id === action.id);
      if (!isSegmentColor(action.color) || !body || body.color === action.color) return state;
      return { ...state, scene: updateBody(state.scene, action.id, { color: action.color }) };
    }

    case 'toggle-body-bold': {
      const body = state.scene.bodies.find((item) => item.id === action.id);
      if (!body) return state;
      return { ...state, scene: updateBody(state.scene, action.id, { bold: !body.bold }) };
    }

    /*
     * A polyhedron on chosen points: one step of history, and the object is handed over.
     *
     * Whether the points span one is asked of `planPolyhedron`, the very function that words
     * the button (D-072), so a dispatch that arrives any other way meets the same refusal.
     * The same set asked twice is the same object (D-039): it is handed over again, not built
     * twice, and the status line says so.
     */
    case 'add-polyhedron': {
      const plan = planPolyhedron(state.scene, resolveScene(state.scene), action.refs);
      if (!plan.ok) return { ...state, message: note(plan.reason) };
      const selection = { kind: 'polyhedron', id: plan.id } as const;
      if (plan.existing) {
        return { ...state, created: selection, message: note(tr("Многогранник {{0}} уже построен", [plan.letters])) };
      }
      return builtObject(state, withPolyhedron(state.scene, plan.refs), selection, tr("Многогранник {{0}} построен", [plan.letters]));
    }

    /*
     * A polyhedron on points leaves the scene with nothing after it: it owns no points or
     * segments (its edges are derived, D-092), so the removal asks nothing beyond itself.
     */
    case 'remove-polyhedron': {
      const polyhedron = state.scene.polyhedra.find((candidate) => candidate.id === action.id);
      if (!polyhedron) return state;
      const scene = withoutPolyhedron(state.scene, action.id);
      // A task field that held the object is emptied, and an answer about it is no longer on screen.
      const slots = dropMissingFromSlots(state, scene);
      const withIt = describeRemovalOf(removalOf(state, scene, { targets: [action.id] }));
      const changedTask = Object.entries(state.slots).some(([key, value]) => !sameSlotValue(value, slots[key]));
      return {
        ...state,
        scene,
        slots,
        solved: changedTask ? false : state.solved,
        revealed: changedTask ? 0 : state.revealed,
        activeStepId: changedTask ? null : state.activeStepId,
        message: undoable(
          tr("{{0}} удалён", [capitalize(describePolyhedron(state.scene, polyhedron))])
          + (withIt ? tr("; вместе с ним: {{0}}", [withIt]) : ''),
        ),
      };
    }

    case 'set-polyhedron-color': {
      const polyhedron = state.scene.polyhedra.find((item) => item.id === action.id);
      if (!isSegmentColor(action.color) || !polyhedron || polyhedron.color === action.color) return state;
      return { ...state, scene: updatePolyhedron(state.scene, action.id, { color: action.color }) };
    }

    case 'toggle-polyhedron-bold': {
      const polyhedron = state.scene.polyhedra.find((item) => item.id === action.id);
      if (!polyhedron) return state;
      return { ...state, scene: updatePolyhedron(state.scene, action.id, { bold: !polyhedron.bold }) };
    }

    case 'set-circle-color': {
      const circle = state.scene.circles.find((item) => item.id === action.id);
      if (!isSegmentColor(action.color) || !circle || circle.color === action.color) return state;
      return { ...state, scene: updateCircle(state.scene, action.id, { color: action.color }) };
    }

    case 'toggle-circle-bold': {
      const circle = state.scene.circles.find((item) => item.id === action.id);
      if (!circle) return state;
      return { ...state, scene: updateCircle(state.scene, action.id, { bold: !circle.bold }) };
    }

    /**
     * Take a construction off the drawings or put it back on them.
     *
     * The field lies on the object itself and so survives saving, a link and a file, while
     * Ctrl+Z removes it like any scene edit. What happens meanwhile to dependent constructions
     * and to an object from the statement is decided by `visibility.ts`, and that decision is
     * one for all three drawings.
     */
    case 'set-object-hidden': {
      const scene = withHidden(state.scene, action.object, action.hidden);
      if (scene === state.scene) return state;
      return {
        ...state,
        scene,
        message: undoableAs(tr("Чертёж"), action.hidden
          ? `${describeHideable(state.scene, action.object)} ${feminine(state.scene, action.object) ? tr("скрыта") : tr("скрыт")}`
          : tr("{{0}} снова на чертеже", [describeHideable(state.scene, action.object)])),
      };
    }

    case 'show-all-objects': {
      if (!hasHiddenObjects(state)) return state;
      return {
        ...state,
        scene: withEverythingShown(state.scene),
        message: undoableAs(tr("Чертёж"), tr("Скрытые построения снова на чертеже")),
      };
    }

    case 'set-point-param': {
      const point = state.scene.points.find((p) => p.id === action.id);
      if (!point) return state;
      // u and v belong to a point on a face, m and n to a point dividing an edge; a foreign parameter is left alone.
      const onFace = point.def.kind === 'on-face' && (action.key === 'u' || action.key === 'v');
      const onEdge = point.def.kind === 'ratio' && (action.key === 'm' || action.key === 'n');
      const onLine = point.def.kind === 'on-line' && action.key === 't';
      const onRim = point.def.kind === 'rim-angle' && action.key === 'angle';
      const onSphere = point.def.kind === 'sphere-angle'
        && (action.key === 'latitude' || action.key === 'longitude');
      const onSide = point.def.kind === 'side-angle' && (action.key === 'angle' || action.key === 't');
      if (!onFace && !onEdge && !onLine && !onRim && !onSphere && !onSide) return state;
      if (Reflect.get(point.def, action.key) === action.value) return state;
      const def: PointDef = { ...point.def, [action.key]: action.value };
      return { ...state, scene: updatePoint(state.scene, action.id, { def }) };
    }

    case 'set-mode': {
      const cancelled = keepsPendingConstruction(state, action) ? state : cancelPendingConstructions(state);
      // A construction tool and a waiting task field cannot both own the next click.
      // Selecting a tool explicitly stops task capture; arming a field uses `armSlot`
      // and switches back to Select through the same invariant in the opposite direction.
      // «Обзор» builds nothing, so an armed task field survives it exactly as an unfinished
      // construction does: on the sketch the hand claims the whole gesture and there is
      // nothing to fill a field with, while on the figure beside it a click into a field
      // bypasses the tool entirely (`taskPickActive` in `ScenePanel`), so the field keeps
      // working exactly where it already did.
      const activeSlot = action.mode === 'select' || action.mode === 'pan' ? cancelled.activeSlot : null;
      if (cancelled.mode === action.mode && cancelled.activeSlot === activeSlot) return cancelled;
      return { ...cancelled, mode: action.mode, activeSlot };
    }

    case 'set-face-snap':
      return state.faceSnap === action.value ? state : { ...state, faceSnap: action.value };

    case 'set-sketch-anchor-snap':
      return state.sketchAnchorSnap === action.value ? state : { ...state, sketchAnchorSnap: action.value };

    case 'set-sketch-grid-snap':
      return state.sketchGridSnap === action.value ? state : { ...state, sketchGridSnap: action.value };

    case 'set-sketch-draw-kind':
      if (!validSketchLineKind(action.kind)) return state;
      return state.sketchDrawKind === action.kind ? state : { ...state, sketchDrawKind: action.kind };

    case 'set-drag-axis':
      return state.dragAxis === action.axis ? state : { ...state, dragAxis: action.axis };

    case 'pick-point': {
      if (!state.scene.points.some((point) => point.id === action.id)) return state;
      if (state.mode === 'draw') return continueSegment(state, state.scene, action.id);
      if (state.mode === 'points') return { ...state, message: note(tr("Здесь уже есть точка {{0}}", [displayName(pointName(state.scene, action.id))])) };
      if (state.mode !== 'select') return state;
      if (!state.activeSlot) return state;
      return pushIntoSlot(state, state.activeSlot, [action.id]);
    }

    case 'pick-segment': {
      // Outside selection mode a click on a segment places a point on it: on an edge, on a
      // diagonal, on a segment inside the figure and on a dashed extension — all the same.
      if (state.mode === 'points' || state.mode === 'draw') {
        if (!action.at || !finiteVec3(action.at)) return state;
        const placed = pointAtHit(
          state,
          { kind: 'line', pointIds: action.ids, at: action.at },
          { origin: state.mode === 'draw' ? 'segment' : undefined, crossings: action.crossings },
        );
        if (!placed) return state;
        if (state.mode === 'draw') return continueSegment(state, placed.scene, placed.id, placed.created);
        return placedPointState(state, placed);
      }
      if (state.mode !== 'select') return state;
      const key = state.activeSlot;
      if (!key) return state;
      const spec = getTaskSpec(state.taskKind).slots.find((s) => s.key === key);
      if (!spec || !slotTakes(spec, 'line')) return state;
      if (action.ids[0] === action.ids[1] || !hasLivePointRefs(state.scene, action.ids)) return state;
      /*
       * The ends go into the field in the order the figure names them, not in the order
       * the click reached them: the hit test answers a cube edge as A,B from one face and
       * as B,A from the other, and the field is read back as a name — in the statement, in
       * «Данные задачи», and on the direction vector the solver labels. Two clicks on the
       * same edge from two sides must give one question and one wording.
       */
      const ends = lineEndsForDisplay(state.scene, action.ids[0], action.ids[1]);
      // A line fills a line field whole, with both of its ends; into a field of three or
      // more points it puts those two ends and waits for the rest.
      if (spec.count === 2) {
        const slots = { ...state.slots, [key]: ends };
        return { ...state, slots, activeSlot: firstIncompleteSlot(state.taskKind, slots) };
      }
      return pushIntoSlot(state, key, ends, 'line');
    }

    /**
     * A section clicked while a plane field waits. The field takes the section's plane as the
     * section holds it — three points as a list, a plane given by parallelism as its
     * construction — so the task and the object name one plane, and `sectionOfTaskField`
     * recognises the section in the field. Refused in words: a field that wants points, a
     * moved plane (it no longer passes through its points), and a parallel construction in a
     * field that keeps three points.
     */
    case 'pick-section': {
      const section = state.scene.sections.find((candidate) => candidate.id === action.id);
      if (!section || state.mode !== 'select') return state;
      const key = state.activeSlot;
      if (!key) return state;
      const spec = getTaskSpec(state.taskKind).slots.find((s) => s.key === key);
      if (!spec) return state;
      if (!slotTakes(spec, 'plane')) {
        return { ...state, message: note(tr("Здесь нужно указывать точки: {{0}}", [spec.label.toLowerCase()])) };
      }
      if (sectionShifted(section)) return { ...state, message: note(SHIFTED_SECTION_TASK) };
      if (section.form !== undefined && !spec.planeDefinitions) return { ...state, message: note(threePointPlaneOnly(spec)) };
      const value = sectionSlotValue(section);
      const slots = { ...state.slots, [key]: value };
      const activeSlot = firstIncompleteSlot(state.taskKind, slots);
      if (sameSlotValue(value, state.slots[key])) return armSlot({ ...state, message: null }, activeSlot);
      return armSlot({ ...state, slots, solved: false, revealed: 0, activeStepId: null, message: null }, activeSlot);
    }

    case 'pick-face': {
      if (!validFaceRefs(state.scene, action.ids)) return state;
      if (state.mode === 'select') {
        const key = state.activeSlot;
        if (!key) return state;
        const spec = getTaskSpec(state.taskKind).slots.find((s) => s.key === key);
        if (!spec) return state;
        // A face defines a plane — and only that. The «вершины треугольника» slot also waits
        // for three points, but someone who clicked a quadrilateral face did not mean that.
        if (!slotTakes(spec, 'plane')) {
          return { ...state, message: note(tr("Здесь нужно указывать точки: {{0}}", [spec.label.toLowerCase()])) };
        }
        // A plane needs no more than the face vertices, in the traversal the face is named
        // by: the place of the click is not part of it, and the menu entry arrives without one.
        const refs = faceRefsForDisplay(state.scene, action.ids);
        if (refs.length < 3) return state;
        const slots = { ...state.slots, [key]: refs.slice(0, 3) };
        return { ...state, slots, activeSlot: firstIncompleteSlot(state.taskKind, slots) };
      }

      // In drag mode a click on a face places nothing: there the mouse with a held button works.
      if (state.mode === 'move') return state;
      if (!action.hit) return state;
      if (action.hit.corners.length !== action.ids.length
        || !finiteVec3(action.hit.at)
        || !action.hit.corners.every(finiteVec3)) return state;

      const placed = pointAtHit(
        state,
        { kind: 'face', ids: action.ids, corners: action.hit.corners, at: action.hit.at },
        { origin: state.mode === 'draw' ? 'segment' : undefined },
      );
      if (!placed) return state;
      if (state.mode === 'draw') return continueSegment(state, placed.scene, placed.id, placed.created);
      return placedPointState(state, placed);
    }

    case 'pick-circle': {
      if ((state.mode !== 'points' && state.mode !== 'draw') || !finiteVec3(action.at)) return state;
      const placed = pointAtHit(state, { kind: 'circle', id: action.id, at: action.at },
        { origin: state.mode === 'draw' ? 'segment' : undefined });
      if (!placed) return { ...state, message: note(tr("Точку на этой окружности нельзя задать точно. Измените ракурс или выберите другую проекцию")) };
      if (state.mode === 'draw') return continueSegment(state, placed.scene, placed.id, placed.created);
      return placedPointState(state, placed);
    }

    case 'pick-body-surface': {
      if (state.mode !== 'points' && state.mode !== 'draw') return state;
      if (!hasLiveDefinitionRefs(state.scene, action.def)) return state;
      if (!action.at || !finiteVec3(action.at)) return state;
      const placement = bodySurfacePlacement(state.scene, action.def, action.at, hiddenObjects(state).points);
      if (!placement) return state;
      const placed = pointForSpot(
        state.scene,
        placement.spot,
        state.mode === 'draw' ? 'segment' : undefined,
        { existingChecked: true },
      );
      if (state.mode === 'draw') return continueSegment(state, placed.scene, placed.id, placed.created);
      return placedPointState(state, placed);
    }

    /**
     * A point where the press landed — the «Поставить точку здесь» menu item.
     *
     * A separate action, not a tool click: `pick-face` and `pick-body-surface` belong to the
     * tools and in «Выбрать» mode hand the click to the task statement, whereas here the
     * teacher has switched nothing and should not have to. What exactly appears is decided by
     * the same `pointAtHit` as for an ordinary click — and it appears as one undo step,
     * because it is one action.
     */
    case 'place-point-at': {
      if (!usableScenePickHit(state.scene, action.hit)) return state;
      const placed = pointAtHit(state, action.hit, {
        crossings: action.hit.kind === 'line'
          ? crossingsOnLine(state, action.hit.pointIds)
          : undefined,
      });
      if (!placed) return { ...state, message: note(tr("Точку в этом месте нельзя задать точно")) };
      return placedPointState(state, placed);
    }

    case 'finish-segment-at': {
      if (state.pendingSegmentStart === null) return state;
      if (!state.scene.points.some((point) => point.id === state.pendingSegmentStart)) {
        return cancelPendingSegment(state);
      }
      const def: PointDef = { kind: 'coords', x: action.x, y: action.y, z: action.z };
      // If a point already exists at this place, the segment is drawn to it, not to its twin.
      const existing = findPointAt(state.scene, def);
      const target = existing
        ? { scene: state.scene, id: existing.id, created: false }
        : {
            ...addPoint(state.scene, {
              name: suggestAuxName(state.scene),
              role: 'aux',
              def,
              origin: 'segment',
            }),
            created: true,
          };
      return {
        ...state,
        scene: withSegment(target.scene, edgesOf(target.scene), state.pendingSegmentStart, target.id, 'drawn'),
        mode: state.segmentFromContext ? 'select' : state.mode,
        pendingSegmentStart: null,
        segmentFromContext: undefined,
        pendingSegmentPointIds: [],
        message: existing ? note(tr("Отрезок проведён к точке {{0}}", [displayName(existing.name)])) : null,
      };
    }

    case 'begin-segment-from-point': {
      if (!state.scene.points.some((point) => point.id === action.id)) return state;
      const singleAction = state.segmentFromContext || state.mode !== 'draw';
      const clean = cancelPendingConstructions(state);
      return {
        ...clean,
        mode: 'draw',
        activeSlot: null,
        pendingSegmentStart: action.id,
        pendingSegmentPointIds: [],
        segmentFromContext: singleAction ? true : undefined,
        message: null,
      };
    }

    case 'cancel-segment':
      return cancelPendingSegment(state);

    case 'add-segment':
      if (!hasLivePointRefs(state.scene, [action.a, action.b])) return state;
      {
        const scene = withSegment(state.scene, edgesOf(state.scene), action.a, action.b, 'drawn');
        return scene === state.scene ? state : { ...state, scene };
      }

    case 'remove-segment':
      if (state.scene.segments.find((segment) => segment.id === action.id)?.kind === 'edge') {
        return { ...state, message: note(tr("Ребро принадлежит многограннику и не может быть удалено")) };
      }
      return removeSegmentsWithOwnedPoints(state, new Set([action.id]));

    case 'remove-drawn-segments':
      return removeSegmentsWithOwnedPoints(
        state,
        new Set(state.scene.segments.filter((segment) => segment.kind === 'drawn').map((segment) => segment.id)),
      );

    case 'reverse-segment':
      return styleSegment(state, action.id, (segment) => ({
        ...segment,
        a: segment.b,
        b: segment.a,
      }));

    case 'toggle-segment-extend':
      return styleSegment(state, action.id, (segment) => (
        segment.extend ? { ...segment, extend: false } : extendedSegment(segment)
      ));

    case 'set-segment-color':
      if (!isSegmentColor(action.color)) return state;
      return styleSegment(state, action.id, (s) => ({ ...s, color: action.color }));

    case 'toggle-segment-arrow':
      // A vector and a line's extension contradict each other: a vector's end is an arrow,
      // it goes no further.
      return styleSegment(state, action.id, (s) =>
        s.arrow ? { ...s, arrow: false } : { ...s, arrow: true, extend: false },
      );

    case 'toggle-segment-bold':
      return styleSegment(state, action.id, (s) => ({ ...s, bold: !s.bold }));

    case 'set-edge-color':
      if (!isSegmentColor(action.color)) return state;
      return styleEdge(state, action.key, (style) => ({ ...style, color: action.color }));

    /**
     * Paint a face or give it the ordinary fill back.
     *
     * Nothing is refused and nothing follows along: the record hangs on the face's key, and a
     * face that has ceased to exist simply stops being drawn — exactly like an edge with its
     * own `edgeStyles`. So there is neither a check «is there such a face now» nor a cascade:
     * there would be nothing to ask them of after the next change to the figure.
     */
    case 'set-face-color': {
      const key = canonicalFaceKey(action.key.split('|'));
      const rest = state.scene.faceStyles.filter((style) => style.key !== key);
      if (action.color === null) {
        return rest.length === state.scene.faceStyles.length
          ? state
          : { ...state, scene: { ...state.scene, faceStyles: rest } };
      }
      if (!isSegmentColor(action.color)) return state;
      if (state.scene.faceStyles.some((style) => style.key === key && style.color === action.color)) return state;
      return {
        ...state,
        scene: { ...state.scene, faceStyles: [...rest, { key, color: action.color }] },
      };
    }

    case 'toggle-edge-bold':
      return styleEdge(state, action.key, (style) => ({ ...style, bold: !style.bold }));

    case 'toggle-edge-extend':
      // A vector and a line's extension contradict each other — the same rule as for a drawn
      // line: a vector's end is an arrow, it goes no further.
      return styleEdge(state, action.key, (style) => {
        const { extend, arrowTo: _arrowTo, ...rest } = style;
        return extend ? rest : extendedEdgeStyle(style);
      });

    case 'set-edge-arrow': {
      const { to } = action;
      if (to !== null && !action.key.split('|').includes(to)) return state;
      return styleEdge(state, action.key, (style) => {
        const { extend, arrowTo: _arrowTo, ...rest } = style;
        return to === null
          ? { ...rest, ...(extend ? { extend } : {}) }
          : { ...rest, arrowTo: to };
      });
    }

    // ─────────────────────── sketch ───────────────────────

    case 'add-sketch-point': {
      if (!Number.isFinite(action.x) || !Number.isFinite(action.y)) return state;
      // The coordinate arrives already resolved — grid, anchor or free — by
      // `SketchPanel`'s own snap preview (`ui/sketchSnap.ts`), the same «resolve once,
      // reuse for both preview and commit» rule the round-solid surface ladder follows
      // (`docs/architecture.md`). A place that already names an existing point exactly —
      // the anchor snap's own "existing point" candidate — is not a second, unnamed twin:
      // same refusal and message as `pointAtHit` gives the exact scene for the same case.
      const twin = sketchPointAt(state.scene.sketch, action.x, action.y);
      if (twin) return { ...state, message: note(tr("Здесь уже есть точка {{0}}", [displayName(twin.name)])) };
      const added = addSketchPoint(state.scene.sketch, action.x, action.y);
      return { ...state, scene: { ...state.scene, sketch: added.sketch }, message: null };
    }

    /**
     * «Добавить середину» on a chosen line. An ordinary point is placed, as by hand — a sketch
     * has no constraints, and the midpoint will not follow the ends if they are moved later
     * (`sketchLineMidpoint` in `model/sketch.ts` explains why that is more honest than a
     * promise there is nothing to keep). The refusal is exactly the same and in the same words
     * as for a tap on a place where a point already stands: the same `sketchPointAt` check.
     */
    case 'add-sketch-midpoint': {
      const middle = sketchLineMidpoint(state.scene.sketch, action.id);
      if (!middle) return state;
      const twin = sketchPointAt(state.scene.sketch, middle[0], middle[1]);
      if (twin) return { ...state, message: note(tr("Здесь уже есть точка {{0}}", [displayName(twin.name)])) };
      const added = addSketchPoint(state.scene.sketch, middle[0], middle[1]);
      const placed = added.sketch.points.find((point) => point.id === added.id);
      return {
        ...state,
        scene: { ...state.scene, sketch: added.sketch },
        // The point appears not under the cursor but on the drawing — telling its name is the same
        // as saying «Отрезок проведён к точке B» when constructing without looking.
        message: placed ? note(tr("Поставлена точка {{0}} — середина линии", [displayName(placed.name)])) : null,
      };
    }

    case 'rename-sketch-point': {
      const trimmed = action.name.trim();
      if (trimmed === '') return state;
      const taken = state.scene.sketch.points.some((p) => p.id !== action.id && p.name === trimmed);
      if (taken) return { ...state, message: note(tr("Имя «{{0}}» уже занято", [trimmed])) };
      const sketch = renameSketchPoint(state.scene.sketch, action.id, trimmed);
      if (sketch === state.scene.sketch) return state;
      return {
        ...state,
        scene: sceneWithSketch(state.scene, sketch),
        message: null,
      };
    }

    case 'remove-sketch-point': {
      const point = state.scene.sketch.points.find((p) => p.id === action.id);
      if (!point) return state;
      const sketch = deleteSketchPoint(state.scene.sketch, action.id);
      const lost = state.scene.sketch.lines.length - sketch.lines.length;
      return {
        ...state,
        scene: { ...state.scene, sketch },
        ...reconciledSketchPicks(state, sketch),
        message: undoable(
          tr("Точка {{0}} удалена", [point.name])
          + (lost > 0 ? tr("; вместе с ней {{0}} {{1}} наброска", [lost, plural(lost, tr("линия"), tr("линии"), tr("линий"))]) : ''),
        ),
      };
    }

    case 'sketch-draw-point':
      if (!state.scene.sketch.points.some((p) => p.id === action.id)) return state;
      return continueSketchLine(state, state.scene.sketch, action.id);

    case 'sketch-draw-at': {
      if (!Number.isFinite(action.x) || !Number.isFinite(action.y)) return state;
      // Already resolved by `SketchPanel` — see `add-sketch-point`'s own comment above.
      // Landing on an existing point does not reach this action at all: the panel
      // dispatches `sketch-draw-point` with that point's id instead, the same reuse the
      // draw tool already gave a tap on an existing point before this feature.
      //
      // `origin: 'line'` marks this point as the line's own by-product, not something the
      // teacher asked for in its own right — `deleteSketchLineWithOwnedPoints` reads it
      // back when the line goes (see `SketchPoint.origin`).
      const added = addSketchPoint(state.scene.sketch, action.x, action.y, undefined, 'line');
      return continueSketchLine(state, added.sketch, added.id, true);
    }

    case 'cancel-sketch-line':
      return cancelPendingSketchLine(state);

    case 'remove-sketch-line': {
      const exists = state.scene.sketch.lines.some((l) => l.id === action.id);
      if (!exists) return state;
      // Endpoints drawn just for this line go with it, the same "what disappears with
      // this" the exact scene tells for `removeSegmentsWithOwnedPoints` — a point placed
      // on purpose, or still an end of another line, stays untouched.
      const { sketch, removedPointIds } = deleteSketchLineWithOwnedPoints(state.scene.sketch, action.id);
      const withPoints = removedPointIds.length > 0
        ? tr("; вместе с ней {{0}} {{1}}", [removedPointIds.length, plural(removedPointIds.length, tr("точка"), tr("точки"), tr("точек"))])
        : '';
      return {
        ...state,
        scene: { ...state.scene, sketch },
        ...reconciledSketchPicks(state, sketch),
        message: undoable(tr("Линия наброска удалена{{0}}", [withPoints])),
      };
    }

    case 'set-sketch-line-dashed': {
      if (!validBoolean(action.value)) return state;
      const sketch = setSketchLineDashed(state.scene.sketch, action.id, action.value);
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'set-sketch-line-kind': {
      if (!validSketchLineKind(action.kind)) return state;
      if (setSketchLineKindIssue(state.scene.sketch, action.id, action.kind) === 'duplicate') {
        return { ...state, message: note(tr("Такая линия уже существует")) };
      }
      const sketch = setSketchLineKind(state.scene.sketch, action.id, action.kind);
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'reverse-sketch-line': {
      if (reverseSketchLineIssue(state.scene.sketch, action.id) === 'duplicate') {
        return { ...state, message: note(tr("Такая линия уже существует")) };
      }
      const sketch = reverseSketchLine(state.scene.sketch, action.id);
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'set-sketch-line-equal-marks': {
      if (!validSketchMarkCount(action.value, 3)) return state;
      const sketch = setSketchLineEqualMarks(state.scene.sketch, action.id, action.value);
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'set-sketch-line-parallel-marks': {
      if (!validSketchMarkCount(action.value, 2)) return state;
      const sketch = setSketchLineParallelMarks(state.scene.sketch, action.id, action.value);
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'set-sketch-line-occluded-by-list': {
      const sketch = setSketchLineOccludedByList(state.scene.sketch, action.id, action.blobIds);
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'set-sketch-line-perpendicular-to':
      {
        if (!validSketchPerpendicularTo(action.value)) return state;
        const sketch = setSketchLinePerpendicularTo(state.scene.sketch, action.id, action.value);
        return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
      }

    case 'caption-sketch-line': {
      // Spaces are authored content (for example, `5 см`). Trimming every onChange
      // frame makes it impossible to type such a caption because the intermediate
      // trailing space is discarded before the next character arrives.
      const sketch = captionSketchLine(state.scene.sketch, action.id, action.caption);
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'add-sketch-blob': {
      if (!finiteSketchPath(action.path, 3)) return state;
      const added = addSketchBlob(state.scene.sketch, action.path);
      return { ...state, scene: { ...state.scene, sketch: added.sketch }, message: null };
    }

    case 'relabel-sketch-blob': {
      const sketch = relabelSketchBlob(state.scene.sketch, action.id, action.label);
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'set-sketch-blob-geometry': {
      const sketch = transformSketchBlob(state.scene.sketch, action.id, action.geometry);
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'remove-sketch-blob': {
      if (!state.scene.sketch.blobs.some((b) => b.id === action.id)) return state;
      return {
        ...state,
        scene: { ...state.scene, sketch: deleteSketchBlob(state.scene.sketch, action.id) },
        message: undoable(tr("Плоскость-облако удалена")),
      };
    }

    case 'add-sketch-label': {
      if (!Number.isFinite(action.x) || !Number.isFinite(action.y)) return state;
      // Already resolved by `SketchPanel` — see `add-sketch-point`'s own comment above;
      // a label shares the same grid-precision policy as a point, gated by the same
      // `sketchGridSnap` toggle, so turning it off gives genuinely freehand text too.
      const added = addSketchLabel(state.scene.sketch, action.x, action.y);
      return { ...state, scene: { ...state.scene, sketch: added.sketch }, message: null };
    }

    case 'edit-sketch-label': {
      const sketch = editSketchLabel(state.scene.sketch, action.id, action.text);
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'remove-sketch-label': {
      if (!state.scene.sketch.labels.some((l) => l.id === action.id)) return state;
      return {
        ...state,
        scene: { ...state.scene, sketch: deleteSketchLabel(state.scene.sketch, action.id) },
        message: undoable(tr("Надпись удалена")),
      };
    }

    case 'add-sketch-stroke': {
      if (!finiteSketchPath(action.path, 2)) return state;
      const added = addSketchStroke(state.scene.sketch, action.path);
      if (!added) return state;
      return { ...state, scene: { ...state.scene, sketch: added.sketch }, message: null };
    }

    case 'set-sketch-stroke-dashed': {
      if (!validBoolean(action.value)) return state;
      const sketch = setSketchStrokeDashed(state.scene.sketch, action.id, action.value);
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'set-sketch-stroke-arrow': {
      const sketch = setSketchStrokeArrow(state.scene.sketch, action.id, action.value);
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'remove-sketch-stroke': {
      if (!state.scene.sketch.strokes.some((stroke) => stroke.id === action.id)) return state;
      return {
        ...state,
        scene: { ...state.scene, sketch: deleteSketchStroke(state.scene.sketch, action.id) },
        message: undoable(tr("Карандашный штрих удалён")),
      };
    }

    case 'add-sketch-circle': {
      if (![action.cx, action.cy, action.rx, action.ry].every(Number.isFinite)) return state;
      // A drag too small to be a circle leaves nothing behind rather than a dot-sized
      // outline nobody can see or select — `addSketchCircle`'s own `MIN_CIRCLE_RADIUS`.
      const added = addSketchCircle(state.scene.sketch, action.cx, action.cy, action.rx, action.ry);
      if (!added) return state;
      return { ...state, scene: { ...state.scene, sketch: added.sketch }, message: null };
    }

    case 'set-sketch-circle-style':
      {
        if (!validSketchCircleStyle(action.style)) return state;
        const sketch = setSketchCircleStyle(state.scene.sketch, action.id, action.style);
        return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
      }

    case 'set-sketch-circle-geometry': {
      const sketch = transformSketchCircle(state.scene.sketch, action.id, action.geometry);
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'remove-sketch-circle': {
      if (!state.scene.sketch.circles.some((circle) => circle.id === action.id)) return state;
      return {
        ...state,
        scene: { ...state.scene, sketch: deleteSketchCircle(state.scene.sketch, action.id) },
        message: undoable(tr("Окружность удалена")),
      };
    }

    /**
     * The three taps of «Пометка угла», in the order the mark is named: the vertex, then a
     * point on each side. Tapping the same point again takes it back — the same "tap the
     * start again to cancel" the line tool already has — and the running hint says which
     * tap comes next, because a tool that silently wants two more taps is a tool a teacher
     * abandons halfway.
     */
    case 'sketch-angle-pick': {
      if (!state.scene.sketch.points.some((point) => point.id === action.id)) return state;
      const picked = state.pendingSketchAnglePointIds;
      if (picked.includes(action.id)) {
        return { ...state, pendingSketchAnglePointIds: picked.filter((id) => id !== action.id), message: null };
      }
      if (picked.length < 2) {
        const next = [...picked, action.id];
        return {
          ...state,
          pendingSketchAnglePointIds: next,
          message: note(next.length === 1
            ? tr("Вершина отмечена: щёлкните точку на одной стороне угла")
            : tr("Теперь точку на второй стороне угла")),
        };
      }
      const added = addSketchAngle(state.scene.sketch, picked[0], picked[1], action.id);
      if (!added) return { ...state, pendingSketchAnglePointIds: [], message: null };
      // Marking a corner that is already marked hands back the mark that is already there
      // (`addSketchAngle`), so the drawing does not change — and three deliberate taps that
      // visibly do nothing read as a broken tool. Say which mark answered them instead, the
      // way «Линия / ломаная» reports the line it hands back rather than falling silent.
      const existed = added.sketch === state.scene.sketch;
      return {
        ...state,
        scene: { ...state.scene, sketch: added.sketch },
        pendingSketchAnglePointIds: [],
        message: existed ? note(tr("Этот угол уже отмечен — пометка выбрана, а не создана заново")) : null,
      };
    }

    case 'cancel-sketch-angle':
      return cancelPendingSketchAngle(state);

    case 'relabel-sketch-angle': {
      const sketch = relabelSketchAngle(state.scene.sketch, action.id, action.label);
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'set-sketch-angle-square':
      {
        if (!validBoolean(action.value)) return state;
        const sketch = setSketchAngleSquare(state.scene.sketch, action.id, action.value);
        return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
      }

    case 'set-sketch-angle-arcs':
      {
        if (action.value !== 1 && action.value !== 2 && action.value !== 3) return state;
        const sketch = setSketchAngleArcs(state.scene.sketch, action.id, action.value);
        return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
      }

    case 'remove-sketch-angle': {
      if (!state.scene.sketch.angles.some((angle) => angle.id === action.id)) return state;
      return {
        ...state,
        scene: { ...state.scene, sketch: deleteSketchAngle(state.scene.sketch, action.id) },
        message: undoable(tr("Пометка угла удалена")),
      };
    }

    case 'add-sketch-area': {
      if (action.style !== undefined && !validSketchAreaStyle(action.style)) return state;
      const issue = sketchAreaIssue(state.scene.sketch, action.pointIds);
      if (issue) {
        const reason = issue === 'self-intersection'
          ? tr("точки должны идти подряд по границе; сейчас граница пересекает сама себя")
          : issue === 'degenerate'
            ? tr("выбранные точки лежат почти на одной линии")
            : issue === 'missing-point'
              ? tr("одной из выбранных точек уже нет")
              : tr("нужны хотя бы три разные точки");
        return { ...state, message: note(tr("Область не создана: {{0}}", [reason])) };
      }
      const added = addSketchArea(state.scene.sketch, action.pointIds, action.style);
      if (!added || added.sketch === state.scene.sketch) return state;
      return { ...state, scene: { ...state.scene, sketch: added.sketch }, message: null };
    }

    case 'set-sketch-area-style': {
      if (!validSketchAreaStyle(action.style)) return state;
      const sketch = setSketchAreaStyle(state.scene.sketch, action.id, action.style);
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'remove-sketch-area': {
      const sketch = deleteSketchArea(state.scene.sketch, action.id);
      return sketch === state.scene.sketch ? state : {
        ...state,
        scene: sceneWithSketch(state.scene, sketch),
        message: undoable(tr("Замкнутая область удалена")),
      };
    }

    case 'set-sketch-accent':
      {
        if (!validSketchObjectKind(action.kind) || !validBoolean(action.value)) return state;
        const sketch = setSketchAccent(state.scene.sketch, action.kind, action.id, action.value);
        return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
      }

    case 'set-sketch-label-offset': {
      if (!validSketchAnchoredLabelKind(action.kind)
        || !validSketchLabelOffsetAxis(action.axis)
        || !finiteVec2(action.offset)) return state;
      const current = sketchLabelPlacement(state.scene.sketch, action.kind, action.id);
      const sketch = setSketchLabelPlacement(state.scene.sketch, action.kind, action.id, {
        ...(current?.hidden ? { hidden: true as const } : {}),
        offset: action.offset,
      });
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'set-sketch-label-hidden': {
      if (!validSketchAnchoredLabelKind(action.kind) || !validBoolean(action.value)) return state;
      const current = sketchLabelPlacement(state.scene.sketch, action.kind, action.id);
      const sketch = setSketchLabelPlacement(state.scene.sketch, action.kind, action.id, {
        ...(current?.offset ? { offset: current.offset } : {}),
        ...(action.value ? { hidden: true as const } : {}),
      });
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'duplicate-sketch-objects': {
      if (!validSketchObjectRefs(state.scene.sketch, action.refs)) return state;
      const duplicated = duplicateSketchObjects(state.scene.sketch, action.refs, action.dx, action.dy);
      if (duplicated.sketch === state.scene.sketch) return state;
      return {
        ...state,
        scene: { ...state.scene, sketch: duplicated.sketch },
        message: note(duplicated.refs.length > 1 ? tr("Создано копий: {{0}}", [duplicated.refs.length]) : tr("Создана копия")),
      };
    }

    case 'nudge-sketch-objects': {
      if (!validSketchObjectRefs(state.scene.sketch, action.refs)) return state;
      const issue = sketchObjectsMoveIssue(state.scene.sketch, action.refs, action.dx, action.dy);
      if (issue) return { ...state, message: note(sketchAreaMoveMessage(issue)) };
      const sketch = moveSketchObjects(state.scene.sketch, action.refs, action.dx, action.dy);
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'remove-sketch-objects': {
      if (!validSketchObjectRefs(state.scene.sketch, action.refs)) return state;
      const sketch = deleteSketchObjects(state.scene.sketch, action.refs);
      if (sketch === state.scene.sketch) return state;
      return {
        ...state,
        scene: { ...state.scene, sketch },
        ...reconciledSketchPicks(state, sketch),
        message: undoable(action.refs.length > 1 ? tr("Удалено объектов: {{0}}", [action.refs.length]) : tr("Объект наброска удалён")),
      };
    }

    case 'sketch-drag-start':
      return { ...state, dragging: true, message: null };

    case 'sketch-drag-move': {
      const { target, dx, dy } = action;
      const sketch = state.scene.sketch;
      let nextSketch: Sketch;
      switch (target.kind) {
        case 'objects': {
          const issue = sketchObjectsMoveIssue(sketch, target.refs, dx, dy);
          if (issue) return { ...state, message: note(sketchAreaMoveMessage(issue)) };
          nextSketch = moveSketchObjects(sketch, target.refs, dx, dy);
          break;
        }
        case 'point': {
          const point = sketch.points.find((p) => p.id === target.id);
          if (!point) return state;
          const issue = sketchPointMoveIssue(sketch, target.id, point.x + dx, point.y + dy);
          if (issue) return { ...state, message: note(sketchAreaMoveMessage(issue)) };
          nextSketch = moveSketchPoint(sketch, target.id, point.x + dx, point.y + dy);
          break;
        }
        case 'label': {
          const label = sketch.labels.find((l) => l.id === target.id);
          if (!label) return state;
          nextSketch = moveSketchLabel(sketch, target.id, label.x + dx, label.y + dy);
          break;
        }
        case 'stroke':
          if (!sketch.strokes.some((stroke) => stroke.id === target.id)) return state;
          nextSketch = moveSketchStroke(sketch, target.id, dx, dy);
          break;
        case 'circle':
          if (!sketch.circles.some((circle) => circle.id === target.id)) return state;
          nextSketch = moveSketchCircle(sketch, target.id, dx, dy);
          break;
        case 'blob':
          if (!sketch.blobs.some((blob) => blob.id === target.id)) return state;
          nextSketch = moveSketchBlob(sketch, target.id, dx, dy);
          break;
        default:
          return state;
      }
      return nextSketch === sketch ? state : { ...state, scene: sceneWithSketch(state.scene, nextSketch) };
    }

    case 'sketch-circle-transform-move': {
      const sketch = transformSketchCircle(state.scene.sketch, action.id, action.geometry);
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'sketch-blob-reshape-move': {
      const sketch = reshapeSketchBlob(state.scene.sketch, action.id, action.path, action.rotation);
      return sketch === state.scene.sketch ? state : { ...state, scene: sceneWithSketch(state.scene, sketch) };
    }

    case 'sketch-drag-end':
    case 'sketch-drag-cancel':
      return state.dragging ? { ...state, dragging: false, dragTransaction: null } : state;

    case 'insert-sketch-preset': {
      const preset = getSketchPreset(action.id);
      if (!preset) return state;
      // A scheme put over a drawing replaces it; the question before the press promised the way back.
      return {
        ...state,
        scene: { ...state.scene, sketch: preset.build() },
        message: isSketchEmpty(state.scene.sketch)
          ? null
          : undoableAs(tr("Заменено"), tr("Набросок заменён схемой «{{0}}»", [preset.title])),
      };
    }

    // «Очистить набросок» (`SketchOverview`): the UI only offers this button while
    // `!isSketchEmpty`, but the guard is repeated here so a stray dispatch can never turn
    // an already-empty sketch into a spurious undo step.
    case 'clear-sketch': {
      if (isSketchEmpty(state.scene.sketch)) return state;
      return { ...state, scene: { ...state.scene, sketch: emptySketch() }, message: undoable(tr("Набросок очищен")) };
    }

    case 'set-solution-method':
      if (action.method === state.solutionMethod) return state;
      return {
        ...state,
        solutionMethod: action.method,
        // A route code belongs to its method: another method has other constructions.
        solutionRoute: undefined,
        revealed: 0,
        activeStepId: null,
        hideAnswer: true,
        activeSlot: null,
      };

    // A route changes the constructions, so the steps are others: the reveal restarts exactly
    // as for a method. Changing the data of the task keeps the code; the solver falls back
    // with `routeFallback` when it no longer fits, and the code is not erased from the lesson.
    case 'set-solution-route': {
      const next = action.route ?? undefined;
      if ((next && state.solutionRoute ? routeKey(next) === routeKey(state.solutionRoute) : next === state.solutionRoute)) return state;
      return {
        ...state,
        solutionRoute: next,
        revealed: 0,
        activeStepId: null,
        hideAnswer: true,
        activeSlot: null,
      };
    }

    case 'set-task-kind': {
      const next = armSlot({
        ...state,
        taskKind: action.kind,
        // The scene's only body is filled in by itself: there is nothing to choose from, and
        // without a choice the walkthrough could not start and the column said «тело не выбрано» for a single body.
        slots: withOnlyBody(emptySlots(action.kind), action.kind, state.scene),
        solved: false,
        revealed: 0,
        activeStepId: null,
      }, firstSlotKey(action.kind));
      return replacingTask(state, { ...next, statement: createSceneStatement(next, action.kind) });
    }

    case 'set-task-from-selection': {
      const faces = computeFigure(state.scene, resolveScene(state.scene)).faces;
      const selections = liveSelections(action.selections, state.scene, faces);
      if (selections.length !== action.selections.length) return state;
      const task = pairTask(selections, state.scene);
      if (!task) return state;
      const next: AppState = {
        ...state,
        taskKind: task.kind,
        slots: task.slots,
        activeSlot: null,
        solved: false,
        revealed: 0,
        activeStepId: null,
        message: null,
      };
      return replacingTask(state, { ...next, statement: createSceneStatement(next, task.kind) });
    }

    case 'set-active-slot':
      /**
       * Waiting for task data also switches on selection mode.
       *
       * Otherwise a switched-on construction tool kept taking the clicks for itself: the teacher
       * pressed «Выбрать на чертеже», poked two vertices — and got not a filled field but two
       * extra segments, while the board showed two contradictory hints at once.
       */
      if (action.key !== null && !getTaskSpec(state.taskKind).slots.some(
        (slot) => slot.key === action.key && !slot.target,
      )) return state;
      return armSlot(state, action.key);

    case 'slot-add-point':
      return pushIntoSlot(state, action.key, [action.id]);

    case 'slot-remove-point': {
      const current = state.slots[action.key];
      // A plane given by parallelism is one item in the field: removing it clears the field,
      // since dropping one of its ids would leave a construction nobody gave.
      const ids = isPlaneSlotValue(current) ? [] : [...(current ?? [])];
      if (!isPlaneSlotValue(current)) {
        if (action.index < 0 || action.index >= ids.length) return state;
        ids.splice(action.index, 1);
      }
      return armSlot({
        ...state,
        slots: { ...state.slots, [action.key]: ids },
        solved: false,
        revealed: 0,
        activeStepId: null,
      }, action.key);
    }

    case 'set-slot-target': {
      const spec = getTaskSpec(state.taskKind).slots.find((slot) => slot.key === action.key);
      if (!spec?.target) return state;
      const object = targetObjectOf(action.value);
      const liveTarget = action.value === ''
        || (targetTakes(spec.target, object)
          && (object === 'figure'
            ? state.scene.points.some((point) => point.role === 'vertex')
            : object === 'polyhedron'
              ? state.scene.polyhedra.some((polyhedron) => polyhedron.id === action.value)
              : state.scene.bodies.some((body) => body.id === action.value)));
      if (!liveTarget) return state;
      const held = slotIds(state.slots[action.key]);
      if (held[0] === action.value || (action.value === '' && held.length === 0)) return state;
      const slots = { ...state.slots, [action.key]: action.value ? [action.value] : [] };
      return armSlot({
        ...state,
        slots,
        solved: false,
        revealed: 0,
        activeStepId: null,
      }, firstIncompleteSlot(state.taskKind, slots));
    }

    case 'restart-slot': {
      if (!getTaskSpec(state.taskKind).slots.some((slot) => slot.key === action.key)) return state;
      if (!slotHasValue(state.slots[action.key])) {
        return armSlot(state, action.key);
      }
      return armSlot({
        ...state,
        slots: { ...state.slots, [action.key]: [] },
        solved: false,
        revealed: 0,
        activeStepId: null,
      }, action.key);
    }

    case 'clear-slots':
      if (!Object.values(state.slots).some(slotHasValue)) {
        return armSlot(state, firstSlotKey(state.taskKind));
      }
      return armSlot({
        ...state,
        slots: emptySlots(state.taskKind),
        solved: false,
        revealed: 0,
        activeStepId: null,
      }, firstSlotKey(state.taskKind));

    case 'solve':
      // Every new computation starts safely: the answer is opened only by a separate button in
      // an already finished solution and does not inherit the state of the previous showing.
      return {
        ...state,
        solved: true,
        solutionStale: false,
        revealed: 0,
        revealedStage: 'full',
        activeStepId: null,
        hideAnswer: true,
      };

    case 'reveal-next': {
      // A revealed step at once becomes the highlighted one: the class looks at exactly it.
      //
      // With «Шаг в два касания» a step opens in two presses: its question first — the
      // title and the cues on the drawing — and its formulas on the next press, which also
      // brings the class back to that step if the final drawing was chosen in between.
      if (state.stepReveal === 'question') {
        if (state.revealed > 0 && state.revealedStage === 'question') {
          return { ...state, revealedStage: 'full', activeStepId: action.stepIds[state.revealed - 1] ?? state.activeStepId };
        }
        if (state.revealed >= action.stepIds.length) return state;
        return {
          ...state,
          revealed: state.revealed + 1,
          revealedStage: 'question',
          activeStepId: action.stepIds[state.revealed] ?? null,
        };
      }
      return {
        ...state,
        revealed: Math.min(action.stepIds.length, state.revealed + 1),
        revealedStage: 'full',
        activeStepId: action.stepIds[state.revealed] ?? null,
      };
    }

    // One press back undoes one press forward, so the two walk the same ladder: with
    // «Шаг в два касания» a step open in full goes back to its question first, then the
    // step before it is open in full. Without the option it is one whole step a press.
    // The focus follows the step the class lands on; nothing revealed leaves none.
    case 'reveal-prev': {
      const revealed = Math.min(state.revealed, action.stepIds.length);
      if (revealed === 0) return state;
      if (state.stepReveal === 'question' && state.revealedStage === 'full') {
        return { ...state, revealed, revealedStage: 'question', activeStepId: action.stepIds[revealed - 1] ?? null };
      }
      const previous = revealed - 1;
      return {
        ...state,
        revealed: previous,
        revealedStage: 'full',
        activeStepId: previous > 0 ? action.stepIds[previous - 1] ?? null : null,
      };
    }

    case 'reveal-all':
      return { ...state, revealed: action.stepIds.length, revealedStage: 'full', activeStepId: null };

    case 'collapse-steps':
      return { ...state, revealed: 0, revealedStage: 'full', activeStepId: null };

    case 'set-active-step':
      return { ...state, activeStepId: action.id };

    // The flat drawing draws the active step's cues, so the step whose plane it stands on
    // is made the active one in the same action.
    case 'show-step-plane':
      return state.stepPlaneId === action.stepId && state.activeStepId === action.stepId
        ? state
        : { ...state, stepPlaneId: action.stepId, activeStepId: action.stepId };

    // Recomputing the solution carries the revealed steps over onto the new list: this is the
    // state of the showing, not a document edit, so there is neither history nor a new revision here.
    case 'sync-step-progress':
      return state.revealed === action.revealed
        && state.activeStepId === action.activeStepId
        && state.revealedStage === action.stage
        ? state
        : { ...state, revealed: action.revealed, activeStepId: action.activeStepId, revealedStage: action.stage };

    case 'toggle-hide-answer':
      return { ...state, hideAnswer: !state.hideAnswer };

    // The walkthrough (D-099) is a mode of the workspace and no document edit: it keeps no
    // revision and no undo step, and its entry is the one place that remembers the start.
    case 'enter-walkthrough': {
      if (state.walkthrough !== null) {
        return state.walkthrough === 'card' ? state : { ...state, walkthrough: 'card' };
      }
      // The whole rail is available inside, but the walkthrough begins with nothing half done:
      // Select as the tool, and no task field waiting for a click.
      let next = baseReducer(state, { type: 'set-mode', mode: 'select' });
      next = next.activeSlot === null ? next : { ...next, activeSlot: null };
      if (action.solve) next = baseReducer(next, { type: 'solve' });
      return {
        ...next,
        walkthrough: 'card',
        lessonCheckpoint: {
          document: snapshot(next),
          reveal: revealOf(next),
          method: next.solutionMethod,
          route: next.solutionRoute,
        },
      };
    }

    case 'exit-walkthrough': {
      if (state.walkthrough === null) return state;
      const checkpoint = state.lessonCheckpoint;
      const left: AppState = { ...state, walkthrough: null };
      if (checkpoint === null) return left;
      // What differs from the start stays on the drawing, and the offer to remove it stays with
      // the checkpoint; with nothing built there is nothing to offer.
      const kept = sameLessonDocument(checkpoint.document, snapshot(state)) ? { ...left, lessonCheckpoint: null } : left;
      // Outside the walkthrough every addition is an ordinary object (D-024). If the question as
      // read there differs from the one the walkthrough has been answering, the solution is
      // another one: it is computed again, hidden, on the next walkthrough.
      if (questionScene(state.scene) === questionScene(questionView(state))) return kept;
      return {
        ...kept,
        solved: false,
        solutionStale: state.solved || state.solutionStale,
        revealed: 0,
        revealedStage: 'full',
        activeStepId: null,
        hideAnswer: true,
      };
    }

    case 'set-walkthrough-view':
      return state.walkthrough === null || state.walkthrough === action.view ? state : { ...state, walkthrough: action.view };

    case 'keep-walkthrough-changes':
      return state.walkthrough === null && state.lessonCheckpoint !== null ? { ...state, lessonCheckpoint: null } : state;

    case 'sync-solution-labels':
      return action.labels.length === state.reservedLabels.length
        && action.labels.every((label, index) => label === state.reservedLabels[index])
        ? state
        : { ...state, reservedLabels: action.labels };

    // Following the answer is offered over a shown answer only; switching it off hides
    // nothing by itself — it only returns later edits to the ordinary rule (D-024).
    case 'set-exploring':
      if (action.value === state.exploring) return state;
      if (action.value && (!state.solved || state.hideAnswer)) return state;
      return { ...state, exploring: action.value };

    case 'set-flag':
      return state.flags[action.key] === action.value
        ? state
        : { ...state, flags: { ...state.flags, [action.key]: action.value } };

    case 'set-flags':
      return JSON.stringify(state.flags) === JSON.stringify(action.flags) ? state : { ...state, flags: action.flags };

    case 'set-center-view':
      // Switching the drawing does not touch `withFigure`: what we look at and how many panels
      // there are are different questions, and switching from the net to a projection must not blank the scene.
      // «Перенести» does not exist on the sketch: direct manipulation lives in «Выбрать».
      // Conversely, sketch-only construction tools cannot leak onto an exact drawing.
      {
        const cancelled = cancelPendingConstructions(state);
        const mode = modeForView(cancelled.mode, action.view, state.centerView);
        // Leaving the sketch tab makes any figure-focus choice moot — it comes back to its
        // default so a later pairing does not silently reopen where a different tab left off.
        const sketchFocus: SketchFocus = action.view === 'sketch' ? cancelled.sketchFocus : 'sketch';
        if (
          cancelled === state
          && state.centerView === action.view
          && state.mode === mode
          && state.sketchFocus === sketchFocus
        ) return state;
        return {
        ...cancelled,
        centerView: action.view,
        mode,
        sketchFocus,
        };
      }

    case 'set-with-figure': {
      if (state.withFigure === action.value) return state;
      // Turning pairing off removes the figure the focus switch was pointing at.
      if (!action.value && state.centerView === 'sketch' && state.sketchFocus === 'figure') {
        return {
          ...state,
          withFigure: action.value,
          sketchFocus: 'sketch',
          mode: modeForView(state.mode, 'sketch', 'figure'),
        };
      }
      return { ...state, withFigure: action.value };
    }

    case 'set-sketch-focus': {
      if (state.sketchFocus === action.focus) return state;
      // The same boundary a tab switch crosses: an unfinished sketch line left waiting for
      // its next point must not sit stranded once the rail no longer offers to continue it.
      const cancelled = cancelPendingConstructions(state);
      return {
        ...cancelled,
        sketchFocus: action.focus,
        mode: modeForView(cancelled.mode, action.focus, state.sketchFocus),
      };
    }

    case 'set-scene-measures':
      return state.sceneMeasures === action.value ? state : { ...state, sceneMeasures: action.value };

    case 'set-net-lengths':
      return state.netLengths === action.value ? state : { ...state, netLengths: action.value };

    case 'set-label-scale':
      return state.labelScale === action.scale ? state : { ...state, labelScale: action.scale };

    case 'set-projection':
      return state.projection === action.projection ? state : { ...state, projection: action.projection };

    // Opening every step at once again closes no question already asked: the step waiting
    // at its question simply opens in full.
    case 'set-step-reveal':
      if (state.stepReveal === action.value) return state;
      return { ...state, stepReveal: action.value, revealedStage: action.value === 'full' ? 'full' : state.revealedStage };

    // A base chosen in the drawing's own list replaces a step's plane even when it is the
    // base already saved: the choice is the teacher's way back from the step to the lesson.
    case 'set-projection-base': {
      const released = state.stepPlaneId === null ? state : { ...state, stepPlaneId: null };
      return JSON.stringify(released.projectionBase) === JSON.stringify(action.base)
        ? released
        : { ...released, projectionBase: action.base };
    }

    case 'set-projection-lengths':
      return state.projectionLengths === action.value ? state : { ...state, projectionLengths: action.value };

    case 'set-projection-heights':
      return state.projectionHeights === action.value ? state : { ...state, projectionHeights: action.value };

    // The quantity changes the record of the answer, not the task: the solution is recomputed
    // in place, and the revealed steps are carried over onto the new list by their stable ids.
    case 'set-scale':
      return sameScale(action.scale, state.scale) ? state : { ...state, scale: action.scale };

    case 'set-class-variants':
      return JSON.stringify(action.set) === JSON.stringify(state.classVariants) ? state : { ...state, classVariants: action.set };

    case 'load-library-task': {
      const loaded = loadLibraryTask(action.task);
      if (!loaded.ok) return { ...state, message: note(loaded.error) };
      const template = getTemplate(action.task.template.id);
      const slots = { ...emptySlots(action.task.kind), ...loaded.loaded.slots };
      return {
        ...state,
        documentId: createDocumentId(),
        revision: 1,
        scene: loaded.loaded.scene,
        templateId: action.task.template.id,
        templateParams: template
          ? { ...defaultParams(template), ...action.task.template.params }
          : { ...action.task.template.params },
        templateError: null,
        taskKind: action.task.kind,
        solutionMethod: loaded.loaded.method,
        // A task of the book may pin the route its textbook argument takes.
        solutionRoute: loaded.loaded.route,
        classVariants: null,
        slots,
        activeSlot: firstIncompleteSlot(action.task.kind, slots),
        statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: action.task.id } },
        scale: PLAIN_SCALE,
        provenance: { source: 'library', templateId: action.task.template.id, libraryTaskId: action.task.id },
        libraryTaskId: action.task.id,
        solved: false,
        solutionStale: false,
        revealed: 0,
        activeStepId: null,
        hideAnswer: true,
        mode: defaultModeFor(state.centerView),
        pendingSegmentStart: null,
        segmentFromContext: undefined,
        pendingSegmentPointIds: [],
        pendingSketchLineStart: null,
        pendingSketchLinePointIds: [],
        pendingSketchAnglePointIds: [],
        dragging: false,
        dragTransaction: null,
        refitToken: state.refitToken + 1,
        figureEdited: false,
        message: null,
        lastConstruction: null,
        created: null,
      };
    }

    case 'load-scene': {
      const scene = action.scene;
      const next: AppState = {
        ...state,
        documentId: createDocumentId(),
        revision: 1,
        scene,
        solutionMethod: 'coordinate',
        solutionRoute: undefined,
        classVariants: null,
        slots: emptySlots(state.taskKind),
        activeSlot: null,
        // A scene without a template (a polyhedron given by coordinates) is the empty template's
        // figure; keeping the previous scene's template here named the wrong figure in the overview.
        templateId: scene.template?.id ?? 'empty',
        templateParams: scene.template?.params ?? {},
        templateError: null,
        solved: false,
        solutionStale: false,
        revealed: 0,
        activeStepId: null,
        hideAnswer: true,
        statement: { mode: 'plain', text: '', edited: false },
        provenance: { source: 'import', templateId: scene.template?.id ?? null, libraryTaskId: null },
        libraryTaskId: null,
        pendingSegmentStart: null,
        segmentFromContext: undefined,
        pendingSegmentPointIds: [],
        pendingSketchLineStart: null,
        pendingSketchLinePointIds: [],
        pendingSketchAnglePointIds: [],
        dragging: false,
        dragTransaction: null,
        refitToken: state.refitToken + 1,
        figureEdited: false,
        message: action.title ? note(action.title) : null,
        lastConstruction: null,
        created: null,
      };
      return { ...next, statement: createSceneStatement(next) };
    }

    case 'apply-document':
      return {
        ...applyDocumentState(state, action.document),
        history: action.history ?? EMPTY_HISTORY,
        // An opened task is an opened page: the tool is no part of the document (neither of
        // it nor of `PresentationState`), so the default of whichever drawing the task opens
        // is taken. The previous tool belonged to what was on screen a minute ago, and the
        // new drawing may have no button for it at all.
        mode: defaultModeFor(action.document.presentation?.centerView ?? DEFAULT_PRESENTATION.centerView),
      };

    case 'set-statement-mode':
      if (action.mode === state.statement.mode) return state;
      if (action.mode === 'plain') {
        return { ...state, statement: { mode: 'plain', text: statementText(state), edited: true } };
      }
      return {
        ...state,
        statement: {
          mode: 'scene',
          nodes: [statementTextNode(state.statement.mode === 'plain' ? state.statement.text : '')],
          edited: true,
        },
      };

    case 'set-plain-statement':
      if (state.statement.mode !== 'plain' || state.statement.text === action.text) return state;
      return { ...state, statement: { ...state.statement, text: action.text, edited: true } };

    case 'set-scene-statement':
      if (state.statement.mode !== 'scene') return state;
      if (!validStatementNodes(action.nodes)) return state;
      if (state.statement.edited
        && JSON.stringify(state.statement.nodes) === JSON.stringify(action.nodes)) return state;
      return { ...state, statement: { ...state.statement, nodes: action.nodes, edited: true } };

    case 'replace-statement-reference':
      if (state.statement.mode !== 'scene') return state;
      if (!validStatementReferenceShape(action.reference)) return state;
      {
        const node = state.statement.nodes.find(
          (candidate): candidate is Extract<StatementNode, { kind: 'reference' }> =>
            candidate.id === action.id && candidate.kind === 'reference',
        );
        if (!node || JSON.stringify(node.reference) === JSON.stringify(action.reference)) return state;
      }
      return {
        ...state,
        statement: {
          ...state.statement,
          edited: true,
          nodes: state.statement.nodes.map((node) =>
            node.id === action.id && node.kind === 'reference' ? { ...node, reference: action.reference } : node,
          ),
        },
      };

    case 'mention-task-field': {
      if (state.statement.mode !== 'scene') return state;
      const slot = getTaskSpec(state.taskKind).slots.find((candidate) => candidate.key === action.key);
      const named = state.statement.nodes.some(
        (node) => node.kind === 'reference' && node.reference.kind === 'taskField' && node.reference.key === action.key,
      );
      if (!slot || named) return state;
      return {
        ...state,
        statement: {
          ...state.statement,
          edited: true,
          nodes: statementWithTaskFieldMention(state.statement.nodes, slot.key, slot.label),
        },
      };
    }

    case 'set-scene-title':
      return state.scene.title === action.title ? state : { ...state, scene: { ...state.scene, title: action.title } };

    case 'set-message':
      return {
        ...state,
        message: action.message === null ? null : { text: action.message, undo: action.undo, label: action.label },
      };

    case 'drag-start':
      return { ...state, dragging: true, message: null };

    case 'drag-move': {
      if (!action.at.every(Number.isFinite)) return state;
      const point = findPoint(state.scene, action.id);
      if (!point) return state;
      const resolved = resolveScene(state.scene);
      const refs: Vec[] = [];
      for (const refId of definitionRefs(point.def)) {
        const position = resolved.byId.get(refId)?.position;
        if (!position) return state;
        refs.push(vApprox(position));
      }
      let def: PointDef | null;
      if (point.def.kind === 'on-circle') {
        const circleId = point.def.circleId;
        const circle = state.scene.circles.find((item) => item.id === circleId);
        if (!circle) return state;
        const corners = circle.refs.map((id) => resolved.byId.get(id)?.position);
        if (corners.some((position) => !position)) return state;
        const frame = circlePointFrame(circle, corners as V3[]);
        def = typeof frame === 'string' ? null
          : circleClickToPointDef(circleId, frame, action.at, { snap: state.faceSnap });
      } else if (isBodySurfaceDef(point.def)) {
        const surfaceDef = point.def;
        const body = resolveBodies(state.scene, resolved).find((item) => item.id === surfaceDef.bodyId);
        def = body?.geometry
          ? bodyTargetToPointDef(surfaceDef, body.geometry, action.at, { snap: state.faceSnap })
          : null;
      } else {
        def = dragToDef(point.def, action.at, { refs, snap: state.faceSnap });
      }
      // Snapping makes most frames empty — then the state is not touched at all,
      // and React does not redraw the scene for nothing.
      if (!def || sameDefinition(def, point.def)) return state;
      return {
        ...state,
        scene: updatePoint(state.scene, action.id, { def }),
        figureEdited: markEdited(state, point.role),
      };
    }

    case 'drag-end':
    case 'drag-cancel':
      return state.dragging ? { ...state, dragging: false, dragTransaction: null } : state;

    case 'refit':
      return { ...state, refitToken: state.refitToken + 1 };

    default:
      return state;
  }
}

// ────────────────────────────── undoing an action ──────────────────────────────

/** The lesson's document as one value: what undo remembers and what the walkthrough's checkpoint compares. */
export function draftSnapshot(state: AppState): DraftSnapshot {
  return {
    scene: state.scene,
    taskKind: state.taskKind,
    slots: state.slots,
    statement: state.statement,
    scale: state.scale,
    figureEdited: state.figureEdited,
    classVariants: state.classVariants,
  };
}

const snapshot = draftSnapshot;

function remember(history: DraftHistory, entry: DraftSnapshot): DraftHistory {
  return { past: appendBounded(history.past, entry), future: [] };
}

/** Append to either history stack without trusting its incoming size. */
function appendBounded(entries: readonly DraftSnapshot[], entry: DraftSnapshot): DraftSnapshot[] {
  return [...entries, entry].slice(-DRAFT_HISTORY_LIMIT);
}

/** A provisional construction keeps redo alive until it is actually completed. */
function rememberTransient(history: DraftHistory, entry: DraftSnapshot): DraftHistory {
  return { past: [...history.past, entry], future: history.future };
}

/** Commit a formerly private history origin only after its gesture/construction succeeds. */
function finishTransientHistory(history: DraftHistory): DraftHistory {
  const past = history.past.length > DRAFT_HISTORY_LIMIT
    ? history.past.slice(history.past.length - DRAFT_HISTORY_LIMIT)
    : history.past;
  return { past, future: [] };
}

/** The «какое тело» field with the body filled in when the scene has exactly one. */
function withOnlyBody(slots: Record<string, SlotValue>, kind: TaskKind, scene: Scene): Record<string, SlotValue> {
  if (scene.bodies.length !== 1) return slots;
  const bodyOnly = !scene.points.some((point) => point.role === 'vertex');
  const filled = { ...slots };
  for (const slot of getTaskSpec(kind).slots) {
    if (slot.target === 'body' || (bodyOnly && targetTakes(slot.target, 'figure'))) {
      filled[slot.key] = [scene.bodies[0].id];
    }
  }
  return filled;
}

/** Actions after which the past loses its meaning: this is not an edit but another task. */
const RESET_HISTORY = new Set<Action['type']>([
  'apply-document', 'load-library-task', 'load-scene', 'reset-figure',
]);

/** The edit key: successive changes of one field fold into a single undo step. */
function editKey(action: Action, state: AppState): string | null {
  switch (action.type) {
    case 'set-point-coord':
      return `coord:${action.id}:${action.axis}`;
    case 'set-point-param':
      return `param:${action.id}:${action.key}`;
    // A size is typed character by character while the figure is rebuilt on each — it should
    // undo in one press, like editing a coordinate.
    case 'set-template-param':
      return getTemplate(state.templateId)?.params.find((parameter) => parameter.key === action.key)?.kind === 'choice'
        ? null
        : `template:${action.key}`;
    case 'rename-point':
      return `name:${action.id}`;
    case 'set-scene-title':
      return 'title';
    case 'set-class-variants':
      return action.settings ? 'class-variants-settings' : null;
    case 'set-plain-statement':
      return 'statement:plain';
    case 'set-scene-statement':
      return 'statement:scene';
    case 'rename-sketch-point':
      return `sketch-name:${action.id}`;
    case 'edit-sketch-label':
      return `sketch-label-text:${action.id}`;
    case 'relabel-sketch-blob':
      return `sketch-blob-label:${action.id}`;
    case 'caption-sketch-line':
      return `sketch-line-caption:${action.id}`;
    case 'relabel-sketch-angle':
      return `sketch-angle-label:${action.id}`;
    case 'set-sketch-label-offset':
      return action.axis === 'both'
        ? null
        : `sketch-label-offset:${action.kind}:${action.id}:${action.axis}:${action.editKey ?? 'legacy'}`;
    case 'set-sketch-circle-geometry':
      return action.editKey === undefined ? null : `sketch-circle-geometry:${action.id}:${action.editKey}`;
    case 'set-sketch-blob-geometry':
      return action.editKey === undefined ? null : `sketch-blob-geometry:${action.id}:${action.editKey}`;
    case 'set-section-shift':
      return action.gesture === undefined ? null : `section-shift:${action.id}:${action.gesture}`;
    case 'nudge-sketch-objects':
      return `sketch-nudge:${action.refs.map((ref) => `${ref.kind}:${ref.id}`).sort().join(',')}`
        + `:${Math.sign(action.dx)},${Math.sign(action.dy)}`;
    default:
      return null;
  }
}

/**
 * Edits whose key names one explicit gesture: coalesced for the whole of it, however long
 * the teacher holds the slider or pauses between arrow presses. The time window is for
 * typing, where nothing marks where one edit ends; a gesture marks it itself, and a key it
 * wrote can never be written by the next one.
 */
function wholeGesture(action: Action): boolean {
  return action.type === 'set-section-shift' && action.gesture !== undefined;
}

/**
 * Preparation of the lesson — the drawing on show, its switches, the method — is saved, but
 * creates no undo entry and invalidates no solution.
 */
const PREPARATION_ACTIONS = new Set<Action['type']>([
  'set-solution-method',
  'set-solution-route',
  'set-flag',
  'set-flags',
  'set-center-view',
  'set-with-figure',
  'set-scene-measures',
  'set-net-lengths',
  'set-projection-base',
  'set-projection-lengths',
  'set-projection-heights',
  'set-label-scale',
  'set-projection',
  'set-step-reveal',
]);

function preparationChanged(one: AppState, two: AppState): boolean {
  return one.solutionMethod !== two.solutionMethod
    || one.solutionRoute !== two.solutionRoute
    || one.centerView !== two.centerView
    || one.withFigure !== two.withFigure
    || one.sceneMeasures !== two.sceneMeasures
    || one.netLengths !== two.netLengths
    || one.projectionLengths !== two.projectionLengths
    || one.projectionHeights !== two.projectionHeights
    || one.labelScale !== two.labelScale
    || one.projection !== two.projection
    || one.stepReveal !== two.stepReveal
    || JSON.stringify(one.flags) !== JSON.stringify(two.flags)
    || JSON.stringify(one.projectionBase) !== JSON.stringify(two.projectionBase);
}

/** Structural equality is only needed at gesture boundaries, never per pointer frame. */
function sameDocumentScene(one: Scene, two: Scene): boolean {
  return one === two || JSON.stringify(one) === JSON.stringify(two);
}

/** Persisted history is parsed into fresh arrays, so task input equality must be structural. */
function sameTaskSlots(one: Record<string, SlotValue>, two: Record<string, SlotValue>): boolean {
  const oneKeys = Object.keys(one).sort();
  const twoKeys = Object.keys(two).sort();
  return oneKeys.length === twoKeys.length
    && oneKeys.every((key, index) => key === twoKeys[index] && sameSlotValue(one[key], two[key]));
}

/**
 * The parts of a state that make up the mathematical question. The statement is among them
 * for one reason: inside the walkthrough a token that names an object the teacher drew
 * makes that object part of the question (`excludedLessonAdditions`).
 */
type QuestionParts = Pick<AppState, 'scene' | 'taskKind' | 'slots' | 'statement'>;

/**
 * The scene the question is read from for these parts, in the walkthrough that `state` is in:
 * the scene itself outside it, and inside it without the drawing the question does not name
 * (D-024). Every comparison of two questions in this file goes through here, so none of them
 * can take a lesson addition for an edit of the question.
 */
function questionSceneOf(state: AppState, parts: QuestionParts): Scene {
  return questionView({ walkthrough: state.walkthrough, lessonCheckpoint: state.lessonCheckpoint, ...parts });
}

/**
 * Whether an edit that changed the question from `from` to `to` only moved its values
 * while the teacher follows the answer (D-024).
 *
 * The task and its data must be the same — compared by content, because a rebuild of the
 * figure for a new dimension hands back fresh slot arrays holding the very same points —
 * and the scene must keep its shape: the same points attached to the same objects, the
 * same constructions, the same template (`questionShape`). Anything else is a different
 * question and ends the exploration the ordinary way.
 */
function followsExploration(state: AppState, from: QuestionParts, to: QuestionParts): boolean {
  if (!state.exploring || from.taskKind !== to.taskKind || !sameTaskSlots(from.slots, to.slots)) return false;
  const before = questionSceneOf(state, from);
  const after = questionSceneOf(state, to);
  return before === after || questionShape(before) === questionShape(after);
}

/**
 * The answer and the reveal exactly as they stood before a value edit the exploration
 * follows. The solution itself is not stored: it is recomputed from the new values by
 * whoever draws it, so keeping `solved` is what keeps it live.
 */
function keepingReveal(next: AppState, state: AppState): AppState {
  return {
    ...next,
    solved: state.solved,
    solutionStale: state.solutionStale,
    revealed: state.revealed,
    revealedStage: state.revealedStage,
    activeStepId: state.activeStepId,
    hideAnswer: state.hideAnswer,
    exploring: state.exploring,
  };
}

/**
 * State with history. A snapshot is pushed only when the scene really changed, so choosing
 * points, changing the mode and the like do not clutter the history.
 */
/**
 * Which of the four drag-lifecycle actions this is, scene or sketch alike.
 *
 * Both drag families end up here for the same reason: begin snapshots history once, the
 * per-frame moves never touch it, cancel rewinds to that snapshot, and end turns it into
 * an ordinary revision only if the gesture actually changed anything. One phase table
 * keeps that rule single-sourced instead of duplicated per family.
 */
function dragPhase(type: Action['type']): 'start' | 'move' | 'end' | 'cancel' | null {
  switch (type) {
    case 'drag-start':
    case 'sketch-drag-start':
      return 'start';
    case 'drag-move':
    case 'sketch-drag-move':
    case 'sketch-circle-transform-move':
    case 'sketch-blob-reshape-move':
      return 'move';
    case 'drag-end':
    case 'sketch-drag-end':
      return 'end';
    case 'drag-cancel':
    case 'sketch-drag-cancel':
      return 'cancel';
    default:
      return null;
  }
}

function sketchObjectExists(sketch: Sketch, value: unknown): value is SketchObjectRef {
  if (!validSketchObjectRefShape(value)) return false;
  const ref = value;
  switch (ref.kind) {
    case 'point': return sketch.points.some((point) => point.id === ref.id);
    case 'line': return sketch.lines.some((line) => line.id === ref.id);
    case 'blob': return sketch.blobs.some((blob) => blob.id === ref.id);
    case 'label': return sketch.labels.some((label) => label.id === ref.id);
    case 'stroke': return sketch.strokes.some((stroke) => stroke.id === ref.id);
    case 'circle': return sketch.circles.some((circle) => circle.id === ref.id);
    case 'angle': return sketch.angles.some((angle) => angle.id === ref.id);
    case 'area': return sketch.areas.some((area) => area.id === ref.id);
    default: return false;
  }
}

function canonicalSketchDragTarget(target: SketchDragTarget): string {
  if (target.kind !== 'objects') return JSON.stringify([target.kind, target.id]);
  return JSON.stringify([
    target.kind,
    [...new Set(target.refs.map((ref) => JSON.stringify([ref.kind, ref.id])))].sort(),
  ]);
}

function transactionForDragStart(state: AppState, action: Action): DragTransaction | null {
  if (action.type === 'drag-start') {
    return findPoint(state.scene, action.id) ? { kind: 'exact', id: action.id } : null;
  }
  if (action.type === 'sketch-drag-start' && validSketchDragTarget(state.scene.sketch, action.target)) {
    return { kind: 'sketch', target: action.target };
  }
  return null;
}

function dragMoveMatches(sketch: Sketch, transaction: DragTransaction, action: Action): boolean {
  if (transaction.kind === 'exact') {
    return action.type === 'drag-move' && action.id === transaction.id;
  }
  switch (action.type) {
    case 'sketch-drag-move':
      if (!validSketchDragTarget(sketch, action.target)) return false;
      return canonicalSketchDragTarget(action.target) === canonicalSketchDragTarget(transaction.target);
    case 'sketch-circle-transform-move':
      return transaction.target.kind === 'circle' && transaction.target.id === action.id;
    case 'sketch-blob-reshape-move':
      return transaction.target.kind === 'blob' && transaction.target.id === action.id;
    default:
      return false;
  }
}

function dragFinishMatches(transaction: DragTransaction, action: Action): boolean {
  return transaction.kind === 'exact'
    ? action.type === 'drag-end' || action.type === 'drag-cancel'
    : action.type === 'sketch-drag-end' || action.type === 'sketch-drag-cancel';
}

function cancelDragTransaction(state: AppState): AppState {
  if (!state.dragging) return state;
  const last = state.history.past[state.history.past.length - 1];
  if (!last) return { ...state, dragging: false, dragTransaction: null, lastEdit: null };
  return {
    ...state,
    scene: last.scene,
    figureEdited: last.figureEdited,
    dragging: false,
    dragTransaction: null,
    history: { ...state.history, past: state.history.past.slice(0, -1) },
    lastEdit: null,
  };
}

function cancelPendingConstructionTransaction(state: AppState): AppState {
  if (!hasPendingConstruction(state)) return state;
  const provisional = hasProvisionalConstructionPoint(state);
  const cancelled = cancelPendingConstructions(state);
  if (!provisional) return cancelled;
  const origin = state.history.past[state.history.past.length - 1];
  if (!origin || !sameDocumentScene(origin.scene, cancelled.scene)) return cancelled;
  return {
    ...cancelled,
    scene: origin.scene,
    figureEdited: origin.figureEdited,
    history: { ...state.history, past: state.history.past.slice(0, -1) },
    lastEdit: state.lastEdit,
  };
}

/**
 * Actions that answer "how does the next point land" — or nothing at all — and touch neither
 * the scene nor the history.
 *
 * The guard below exists to protect one thing: the private top history slot owned by a
 * provisional endpoint, which any unrelated *document* edit would bury. These actions make
 * no such edit, so settling the construction for them buys nothing and costs the teacher
 * their work — turning «Привязка к сетке» on halfway through a polyline used to delete its
 * first endpoint and drop the whole chain, which is the opposite of what a switch standing
 * over the drawing promises. The status timer has always been on this list for the same
 * reason: the four-second message clear must not erase a first endpoint while the teacher is
 * still choosing the second one.
 *
 * `set-sketch-draw-kind` belongs here too: choosing «Луч» in the middle of a polyline is a
 * choice about the *next* edge, and `continueSketchLine` reads the kind when it adds one.
 */
const TRANSACTION_NEUTRAL: readonly Action['type'][] = [
  'set-message',
  'set-face-snap',
  'set-sketch-anchor-snap',
  'set-sketch-grid-snap',
  'set-sketch-draw-kind',
  // The label report and a fold of the walkthrough card touch neither the scene nor the history.
  'sync-solution-labels',
  'set-walkthrough-view',
];

function transactionNeutral(action: Action): boolean {
  return TRANSACTION_NEUTRAL.includes(action.type);
}

/**
 * The tool an unfinished construction belongs to, or `null` when there is nothing to
 * build — and also when two are somehow under way at once: mixed state belongs to nobody,
 * and `continuesPendingConstruction` below deliberately refuses to keep it alive, so that one
 * construction cannot borrow the other's history origin.
 */
function pendingConstructionMode(state: AppState): InteractionMode | null {
  const angle = state.pendingSketchAnglePointIds.length > 0;
  const line = state.pendingSketchLineStart !== null || state.pendingSegmentStart !== null;
  if (angle && line) return null;
  if (angle) return 'angle';
  if (line) return 'draw';
  return null;
}

/**
 * «Обзор» builds nothing — it moves the sheet, and a held Space bar used to do that without
 * touching an unfinished polyline. So going into «Обзор» keeps it, and returning to the tool
 * that owns it continues it: the teacher went to look at another corner of the sheet and
 * carries on with the same polyline. Leaving «Обзор» for any *other* tool is a change of
 * occupation, and the construction is cancelled there as it is on every other tool change.
 */
function keepsPendingConstruction(state: AppState, action: { mode: InteractionMode }): boolean {
  if (action.mode === 'pan') return true;
  return state.mode === 'pan' && action.mode === pendingConstructionMode(state);
}

/**
 * Whether this action is another step of every unfinished construction currently owned
 * by the workspace. Invalid mixed pending state deliberately matches nothing: it is
 * safer to cancel both partial gestures than let one borrow the other's history origin.
 */
function continuesPendingConstruction(state: AppState, action: Action): boolean {
  // Transaction-neutral actions never settle a construction: see `TRANSACTION_NEUTRAL`.
  if (transactionNeutral(action)) return true;
  // Going into «Обзор» and coming back is no act upon a construction: see `keepsPendingConstruction`.
  if (action.type === 'set-mode' && keepsPendingConstruction(state, action)) return true;
  const statementEdit = editsStatementReference(action);
  let pending = false;
  if (state.pendingSegmentStart !== null) {
    pending = true;
    if (!statementEdit && ![
      'pick-point',
      'pick-segment',
      'pick-face',
      'pick-body-surface',
      'pick-circle',
      'finish-segment-at',
      'cancel-segment',
    ].includes(action.type)) return false;
  }
  if (state.pendingSketchLineStart !== null) {
    pending = true;
    if (!statementEdit
      && !['sketch-draw-point', 'sketch-draw-at', 'cancel-sketch-line'].includes(action.type)) return false;
  }
  if (state.pendingSketchAnglePointIds.length > 0) {
    pending = true;
    if (!['sketch-angle-pick', 'cancel-sketch-angle'].includes(action.type)) return false;
  }
  return pending;
}

/**
 * A durable projection never owns a pointer gesture or an unfinished auto-created
 * endpoint. Restoring the private origin also removes its uncommitted history slot, so
 * document and companion history always describe the same settled revision.
 */
function settledTransientState(state: AppState): AppState {
  const withoutDrag = state.dragging ? cancelDragTransaction(state) : state;
  return hasPendingConstruction(withoutDrag)
    ? cancelPendingConstructionTransaction(withoutDrag)
    : withoutDrag;
}

function editsStatementReference(action: Action): boolean {
  return action.type === 'set-scene-statement' || action.type === 'replace-statement-reference';
}

/** A private exact endpoint cannot become a durable statement dependency before its line exists. */
function statementEditReferencesAnyPoint(action: Action, blockedIds: readonly string[]): boolean {
  if (blockedIds.length === 0) return false;
  const blocked = new Set(blockedIds);
  const references: StatementReference[] = action.type === 'set-scene-statement'
    ? action.nodes.flatMap((node) => node.kind === 'reference' ? [node.reference] : [])
    : action.type === 'replace-statement-reference'
      ? [action.reference]
      : [];
  return references.some((reference) => {
    switch (reference.kind) {
      case 'point': return blocked.has(reference.pointId);
      case 'line': return blocked.has(reference.a) || blocked.has(reference.b);
      case 'face': return reference.refs.some((id) => blocked.has(id));
      default: return false;
    }
  });
}

/**
 * Commit a statement-reference edit underneath a provisional line transaction.
 *
 * The auto-created first endpoint owns the private top history entry. Appending an
 * ordinary statement edit above that entry would make both cancellation and completion
 * mistake the statement snapshot for the line's origin. Detach the private entry, run
 * the edit against the settled document, then resume the exact same transient scene on
 * a fresh origin containing the edited statement. The two edits consequently remain
 * independent: cancelling the line keeps the reference, while completing it makes the
 * line the next Undo step.
 */
function editStatementBelowProvisionalLine(state: AppState, action: Action): AppState {
  const origin = state.history.past[state.history.past.length - 1];
  if (!origin) {
    // Unreachable for reducer-produced state. Prefer a settled construction over
    // manufacturing an orphan if damaged external state is ever passed directly.
    return reducer(cancelPendingConstructions(state), action);
  }

  const settled: AppState = {
    ...cancelPendingConstructions(state),
    scene: origin.scene,
    figureEdited: origin.figureEdited,
    history: { ...state.history, past: state.history.past.slice(0, -1) },
    // The transient line is rebased after every contenteditable input event. Keep the
    // public edit session across that private rebase so typing a statement remains one
    // Undo step instead of consuming one history entry per character.
    lastEdit: state.lastEdit,
  };
  const edited = reducer(settled, action);
  if (edited === settled) return state;

  return {
    ...edited,
    scene: state.scene,
    figureEdited: state.figureEdited,
    pendingSegmentStart: state.pendingSegmentStart,
    pendingSegmentPointIds: state.pendingSegmentPointIds,
    segmentFromContext: state.segmentFromContext,
    mode: state.mode,
    pendingSketchLineStart: state.pendingSketchLineStart,
    pendingSketchLinePointIds: state.pendingSketchLinePointIds,
    pendingSketchAnglePointIds: state.pendingSketchAnglePointIds,
    message: state.message,
    history: rememberTransient(edited.history, snapshot(edited)),
  };
}

/**
 * A save acknowledges the current lesson; it does not reopen its stored projection.
 * The producer changes only identity, revision, provenance and title. In particular,
 * toDocumentState settles transient geometry, so adopting its scene would discard a
 * live endpoint or drag even when no durable revision has changed.
 * The source identity belongs to the save request; saved copies may have a new id.
 */
function acknowledgeSavedDocument(state: AppState, document: DocumentState, base: number, sourceDocumentId: string): AppState {
  if (state.documentId !== sourceDocumentId) return state;
  if (state.revision !== base) {
    // Keep newer work distinct from both the acknowledged and current revisions.
    return { ...state, revision: Math.max(state.revision, document.revision) + 1 };
  }
  const titleChanged = state.scene.title !== document.scene.title;
  const scene = titleChanged ? { ...state.scene, title: document.scene.title } : state.scene;
  let history = state.history;
  if (titleChanged && (state.dragging || hasProvisionalConstructionPoint(state))) {
    // The private transaction origin must keep the saved title on cancel or no-op end.
    // Ordinary Undo snapshots remain unchanged: they still describe the teacher's edits.
    const origin = history.past.at(-1);
    if (origin) {
      history = {
        ...history,
        past: [...history.past.slice(0, -1), { ...origin, scene: { ...origin.scene, title: document.scene.title } }],
      };
    }
  }
  return {
    ...state,
    documentId: document.documentId,
    revision: document.revision,
    provenance: document.provenance,
    libraryTaskId: document.provenance.libraryTaskId,
    scene,
    history,
  };
}

export function reducer(state: AppState, action: Action): AppState {
  return withReservedNames(state, () => withPristineRevision(
    state,
    withLastingNotice(state, withStaleCause(state, withLessonCheckpoint(state, withRevealInvariants(reduce(state, action))))),
    action,
  ));
}

/**
 * The names a new point may not take while the task is solved: the labels the shown solution
 * writes for the points it builds (`AppState.reservedLabels`), on top of the scene's own.
 *
 * One seam for every way a point gets its letter — a free point, a point on a face, a midpoint,
 * an intersection, a circle's centre, a section's corner. `suggestAuxName` reads the names set
 * here, so a construction added later cannot forget to ask. Names the teacher types are not
 * policed. Nothing is reserved without a solution, so a task nobody solved names points as ever.
 */
function withReservedNames<T>(state: AppState, run: () => T): T {
  return withReservedPointNames(state.solved ? state.reservedLabels : [], run);
}

/** The reveal as the checkpoint records it. */
function revealOf(state: AppState): RevealCheckpoint {
  return {
    solved: state.solved,
    solutionStale: state.solutionStale,
    revealed: state.revealed,
    revealedStage: state.revealedStage,
    activeStepId: state.activeStepId,
    hideAnswer: state.hideAnswer,
  };
}

function sameReveal(one: RevealCheckpoint, two: RevealCheckpoint): boolean {
  return one.solved === two.solved
    && one.solutionStale === two.solutionStale
    && one.revealed === two.revealed
    && one.revealedStage === two.revealedStage
    && one.activeStepId === two.activeStepId
    && one.hideAnswer === two.hideAnswer;
}

function sameRoute(one: RouteCode | undefined, two: RouteCode | undefined): boolean {
  return one && two ? routeKey(one) === routeKey(two) : one === two;
}

/**
 * A lasting notice (the take-back after a return to the start of a walkthrough) ends with the
 * walkthrough or with the next change of what the lesson holds — and not on a timer.
 */
function withLastingNotice(before: AppState, after: AppState): AppState {
  if (after === before || !after.message?.lasting || after.message !== before.message) return after;
  const left = before.walkthrough !== null && after.walkthrough === null;
  return left || documentContentChanged(before, after) ? { ...after, message: null } : after;
}

/**
 * Say what made the solution stale (`AppState.solutionStaleCause`), once, at the action that did.
 *
 * It is the same difference the card and the exit offer already describe: between the lesson
 * as it stood when the solution last agreed with it — the start of the walkthrough when one has
 * just been left, the state before the action otherwise — and the lesson now. A difference that
 * names only objects added or restyled is the drawing; anything else, or a later action that
 * changes the question after the drawing did, is the question.
 */
function withStaleCause(before: AppState, after: AppState): AppState {
  if (after === before) return after;
  if (!after.solutionStale) return after.solutionStaleCause === null ? after : { ...after, solutionStaleCause: null };
  const becameStale = !before.solutionStale;
  if (!becameStale && !documentContentChanged(before, after)) return after;
  const left = before.walkthrough !== null && after.walkthrough === null && before.lessonCheckpoint !== null;
  const base = left ? before.lessonCheckpoint!.document : snapshot(before);
  const changes = describeLessonChanges(base, snapshot(after));
  const drawingOnly = changes !== null
    && changes.problem.length === 0 && changes.changed.length === 0 && changes.moved.length === 0 && changes.removed.length === 0;
  const cause = drawingOnly && (becameStale || before.solutionStaleCause === 'drawing') ? 'drawing' : 'question';
  return after.solutionStaleCause === cause ? after : { ...after, solutionStaleCause: cause };
}

/**
 * Keep the checkpoint of the walkthrough (D-099) up to date after every action.
 *
 * While walking, the checkpoint's reveal follows the shown one whenever the question is again
 * the checkpoint's own and the method and route are unchanged. So an edit of the question
 * that restarts the steps leaves the checkpoint at the step reached before it, and a return
 * brings back the solution and that step, while whatever the teacher reveals on the
 * untouched question moves the checkpoint with it. A drag is judged at its end, not at every
 * frame: the key of a question is not computed while a pointer moves.
 *
 * Outside the walkthrough a checkpoint exists only as the offer to remove what was built. It
 * lasts until the document's content changes by any other action; preparation (view switches,
 * the method) is not content.
 */
function withLessonCheckpoint(before: AppState, after: AppState): AppState {
  const checkpoint = after.lessonCheckpoint;
  if (checkpoint === null || after === before) return after;
  if (after.walkthrough === null) {
    return after.lessonCheckpoint === before.lessonCheckpoint && documentContentChanged(before, after)
      ? { ...after, lessonCheckpoint: null }
      : after;
  }
  if (after.dragging) return after;
  if (after.solutionMethod !== checkpoint.method || !sameRoute(after.solutionRoute, checkpoint.route)) return after;
  const start = checkpoint.document;
  if (after.taskKind !== start.taskKind || !sameTaskSlots(after.slots, start.slots)) return after;
  if (questionScene(questionSceneOf(after, after)) !== questionScene(start.scene)) return after;
  const reveal = revealOf(after);
  return sameReveal(reveal, checkpoint.reveal) ? after : { ...after, lessonCheckpoint: { ...checkpoint, reveal } };
}

/**
 * A change of what the lesson holds, judged by identity so it costs nothing per action: the
 * scene (its title is a label, not content), the task and its data, the statement, the unit of
 * length, whether the figure was edited by hand. The set of class variants is not drawing.
 */
function documentContentChanged(one: AppState, two: AppState): boolean {
  const sceneChanged = one.scene !== two.scene && (Object.keys(one.scene) as (keyof Scene)[])
    .some((key) => key !== 'title' && one.scene[key] !== two.scene[key]);
  return sceneChanged
    || one.taskKind !== two.taskKind
    || one.slots !== two.slots
    || one.statement !== two.statement
    || one.scale !== two.scale
    || one.figureEdited !== two.figureEdited;
}

/**
 * “Return the drawing to the start of the walkthrough”: one ordinary undo step.
 *
 * It restores what the lesson is made of — the scene (the title stays what it is now), the
 * task and its data, the statement, the unit of length, whether the figure was edited by
 * hand — and not the set of class variants or the preparation (the view, the switches, the
 * size, the method: the walkthrough does not revert a method the teacher changed). The reveal
 * comes back with it when the method and route still match; otherwise the solution is shown
 * from its first step with the answer hidden. Whatever was half done is settled first, as an undo does.
 */
function returnToWalkthroughStart(source: AppState): AppState {
  const checkpoint = source.lessonCheckpoint;
  if (checkpoint === null) return source;
  const state = settledTransientState(source);
  const start = checkpoint.document;
  if (sameLessonDocument(start, snapshot(state))) return state.templateError === null ? state : {
    ...state,
    templateId: state.scene.template?.id ?? 'empty',
    templateParams: state.scene.template?.params ?? {},
    templateError: null,
  };
  const matches = state.solutionMethod === checkpoint.method && sameRoute(state.solutionRoute, checkpoint.route);
  const reveal: RevealCheckpoint = matches
    ? checkpoint.reveal
    : { solved: true, solutionStale: false, revealed: 0, revealedStage: 'full', activeStepId: null, hideAnswer: true };
  const scene = start.scene.title === state.scene.title ? start.scene : { ...start.scene, title: state.scene.title };
  return {
    ...state,
    revision: state.revision + 1,
    scene,
    templateId: scene.template?.id ?? 'empty',
    templateParams: scene.template?.params ?? {},
    templateError: null,
    taskKind: start.taskKind,
    slots: start.slots,
    activeSlot: null,
    statement: start.statement,
    scale: start.scale,
    figureEdited: start.figureEdited,
    history: remember(state.history, snapshot(state)),
    lastEdit: null,
    ...reveal,
    exploring: false,
    stepPlaneId: null,
    message: { ...undoableAs(tr("Возвращено"), tr("Чертёж возвращён к началу разбора.")), lasting: true },
  };
}

/**
 * The rules of the reveal that hold after every action, whichever path produced it.
 *
 * Dozens of transitions clear `solved`, collapse the steps or hide the answer — an edit of
 * the question, a new solve, a method switch, an opened document. Each of them would
 * otherwise have to remember the transient states that only make sense on top:
 *
 *   · following the answer needs a solved task whose answer is shown, so it ends the
 *     moment either stops being true (D-024);
 *   · only the last revealed step can wait at its question, and only while the lesson
 *     asks for two presses, so nothing revealed or the option turned off means `'full'`;
 *   · a step's plane on the flat drawing belongs to a step on screen, so it goes with the
 *     revealed steps and the saved base comes back.
 */
function withRevealInvariants(state: AppState): AppState {
  const exploring = state.exploring && state.solved && !state.hideAnswer;
  const revealedStage = state.revealed > 0 && state.stepReveal === 'question' ? state.revealedStage : 'full';
  const stepPlaneId = state.solved && state.revealed > 0 ? state.stepPlaneId : null;
  return exploring === state.exploring && revealedStage === state.revealedStage && stepPlaneId === state.stepPlaneId
    ? state
    : { ...state, exploring, revealedStage, stepPlaneId };
}

/**
 * Carry `AppState.pristineRevision` across one action.
 *
 * Every other rule of the reducer is about what an action does; this one is about which
 * revision it leaves behind, so it looks only at the two states and the action's type and
 * holds for every path through `reduce` at once. The first revision of a document is the
 * document as created, whichever way it came; a restored draft past it is pristine only
 * on the word of its local companion.
 */
function withPristineRevision(before: AppState, after: AppState, action: Action): AppState {
  const pristineRevision = after.revision === 1
    ? 1
    : action.type === 'apply-document'
      ? action.pristineRevision === after.revision ? after.revision : null
      : after.documentId !== before.documentId
        ? null
        : after.revision === before.revision
          ? before.pristineRevision
          : PREPARATION_ACTIONS.has(action.type) && before.pristineRevision === before.revision
            ? after.revision
            : null;
  return after.pristineRevision === pristineRevision ? after : { ...after, pristineRevision };
}

function reduce(state: AppState, action: Action): AppState {
  // Acknowledgments own no gesture or history entry; do not settle or reject them through
  // the ordinary editing guards below.
  if (action.type === 'apply-saved') return acknowledgeSavedDocument(state, action.document, action.base, action.sourceDocumentId);

  if (action.type === 'undo' || action.type === 'redo' || action.type === 'undo-figure-edits') {
    // A provisional point has its origin in the private transient history slot. Consume
    // that slot without creating a redo entry: otherwise Redo could resurrect the
    // invisible, orphaned endpoint after the construction was cancelled. A pending
    // construction made only from existing content has no such private document change;
    // finish it and continue with the ordinary Undo/Redo in the same command.
    if (hasProvisionalConstructionPoint(state)) return cancelPendingConstructionTransaction(state);
    const settled = hasPendingConstruction(state) ? cancelPendingConstructions(state) : state;
    if (settled.dragging) return cancelDragTransaction(settled);
    return action.type === 'undo-figure-edits' ? undoFigureEdits(settled) : travel(settled, action.type);
  }

  // Like undo, the return is one command that settles whatever is half done and is one step of
  // the history; it is handled before the guards below that would refuse or cancel around it.
  if (action.type === 'return-to-walkthrough-start') return returnToWalkthroughStart(state);

  if (hasProvisionalConstructionPoint(state)
    && editsStatementReference(action)
    && state.pendingSketchAnglePointIds.length === 0) {
    // The statement survives cancellation, whereas this endpoint deliberately does not.
    // Reject the dependency at the reducer boundary even if a stale picker exposes it.
    if (statementEditReferencesAnyPoint(action, state.pendingSegmentPointIds)) return state;
    return editStatementBelowProvisionalLine(state, action);
  }

  // A provisional endpoint owns the private top history slot. Settle that transaction
  // before *any* unrelated action can append a task/slot edit above it, evict it at the
  // history cap, or preserve an orphan in a later Undo/Redo snapshot. The requested
  // action is then applied normally to the clean origin state.
  if (hasPendingConstruction(state) && !continuesPendingConstruction(state, action)) {
    state = cancelPendingConstructionTransaction(state);
  }

  const phase = dragPhase(action.type);
  // A pointer drag owns the document until end/cancel. Keyboard shortcuts or a stale UI
  // action cannot create a second history origin inside that transaction. Carrying reveal
  // progress over to a recomputed solution is not an edit: while the teacher follows the
  // answer, the solution is recomputed on every snapped step of the drag.
  if (state.dragging && phase === null && action.type !== 'set-message' && action.type !== 'sync-step-progress'
    && action.type !== 'sync-solution-labels') {
    return state;
  }
  // A drag is one undo step for the whole movement: the snapshot is pushed by its start,
  // the intermediate frames do not touch the history.
  if (phase === 'start') {
    if (state.dragging) return state;
    const dragTransaction = transactionForDragStart(state, action);
    if (!dragTransaction) return state;
    return {
      ...baseReducer(state, action),
      dragTransaction,
      history: rememberTransient(state.history, snapshot(state)),
      lastEdit: null,
    };
  }
  if (phase === 'move') {
    return state.dragging && state.dragTransaction && dragMoveMatches(state.scene.sketch, state.dragTransaction, action)
      ? baseReducer(state, action)
      : state;
  }
  // The gesture was interrupted: the point returns to where it was picked up and no undo step
  // remains — the document is byte-for-byte what it was before the press.
  if (phase === 'cancel') {
    return state.dragTransaction && dragFinishMatches(state.dragTransaction, action)
      ? cancelDragTransaction(state)
      : state;
  }
  if (phase === 'end') {
    if (!state.dragging || !state.dragTransaction || !dragFinishMatches(state.dragTransaction, action)) return state;
    const next = baseReducer(state, action);
    const last = next.history.past[next.history.past.length - 1];
    // Dragged and put back in place: the scene is the same, nothing to undo.
    if (last && sameDocumentScene(last.scene, next.scene)) {
      return {
        ...next,
        scene: last.scene,
        history: { ...next.history, past: next.history.past.slice(0, -1) },
      };
    }
    if (!last) return next;
    // Classify the result by the actual mathematical projection, not by the action name:
    // a mixed action may change sketch presentation and exact geometry together. A drag
    // never changes what a point is attached to, so an exploration always survives it.
    if (questionScene(questionSceneOf(state, last)) === questionScene(questionSceneOf(state, next))) {
      return { ...next, revision: state.revision + 1, history: finishTransientHistory(next.history) };
    }
    return followsExploration(state, { ...state, scene: last.scene }, next)
      ? keepingReveal({ ...next, revision: state.revision + 1, history: finishTransientHistory(next.history) }, state)
      : {
          ...next,
          revision: state.revision + 1,
          history: finishTransientHistory(next.history),
          solved: false,
          solutionStale: state.solved || state.solutionStale,
          revealed: 0,
          activeStepId: null,
        };
  }

  const next = baseReducer(state, action);
  const hadProvisional = hasProvisionalConstructionPoint(state);
  const hasProvisional = hasProvisionalConstructionPoint(next);
  // The first auto-created endpoint is provisional workspace state. Keep its origin in a
  // private history slot, without a revision, solution invalidation or clearing redo.
  if (!hadProvisional && hasProvisional && next.scene !== state.scene) {
    return {
      ...next,
      revision: state.revision,
      solved: state.solved,
      solutionStale: state.solutionStale,
      revealed: state.revealed,
      activeStepId: state.activeStepId,
      history: rememberTransient(state.history, snapshot(state)),
      lastEdit: null,
    };
  }
  if (hadProvisional && !hasProvisional) {
    const origin = state.history.past[state.history.past.length - 1];
    if (origin && sameDocumentScene(origin.scene, next.scene)) {
      const cancelled = {
        ...next,
        scene: origin.scene,
        figureEdited: origin.figureEdited,
        history: { ...state.history, past: state.history.past.slice(0, -1) },
        lastEdit: null,
      };
      return preparationChanged(state, next)
        ? { ...cancelled, revision: state.revision + 1 }
        : { ...cancelled, revision: state.revision };
    }
    if (origin) {
      const invalidates = questionScene(questionSceneOf(state, origin)) !== questionScene(questionSceneOf(state, next));
      return invalidates
        ? {
            ...next,
            revision: state.revision + 1,
            history: finishTransientHistory(state.history),
            lastEdit: null,
            solved: false,
            solutionStale: state.solved || state.solutionStale,
            revealed: 0,
            activeStepId: null,
          }
        : {
            ...next,
            revision: state.revision + 1,
            history: finishTransientHistory(state.history),
            lastEdit: null,
          };
    }
  }
  if (RESET_HISTORY.has(action.type)) {
    // Another task is not the one the walkthrough began with: it ends, and its start is forgotten.
    const replaced = next.walkthrough === null && next.lessonCheckpoint === null ? next : { ...next, walkthrough: null, lessonCheckpoint: null };
    // Replacing a document resets its history unless an explicit companion was restored.
    if (action.type === 'apply-document' && action.history) return replaced;
    return replaced.scene === state.scene ? replaced : { ...replaced, history: EMPTY_HISTORY, lastEdit: null };
  }

  // Showing preparation is saved together with the task, so it changes the revision — otherwise
  // autosave would not notice it. But toggling the «grid» is not the same as solving the
  // task differently: it deserves no undo step and does not spoil the solution.
  if (PREPARATION_ACTIONS.has(action.type)) {
    if (next === state) return state;
    return preparationChanged(state, next) ? { ...next, revision: state.revision + 1 } : next;
  }

  const documentChanged =
    next.scene !== state.scene ||
    next.taskKind !== state.taskKind ||
    next.slots !== state.slots ||
    next.statement !== state.statement ||
    next.scale !== state.scale ||
    next.figureEdited !== state.figureEdited ||
    next.classVariants !== state.classVariants;
  const revised = documentChanged ? { ...next, revision: state.revision + 1 } : next;
  if (!documentChanged) return revised;

  // The quantity is not included: it changes the record of the answer, not the task itself,
  // and the solution is recomputed synchronously, never going stale. Visibility too: taking
  // a construction off the drawing before the walkthrough at the board does not mean solving the
  // task differently, and losing the finished solution at exactly that moment would be the
  // worst answer to «hide». The sketch is the third such exception: it illustrates the statement and does not solve it.
  const invalidatesSolution = questionEdited(state, next)
    || next.taskKind !== state.taskKind
    || next.slots !== state.slots;
  // An exploration the teacher opened keeps the answer through a change of values alone;
  // the solution is recomputed from them where it is drawn (D-024).
  const consistent = !invalidatesSolution
    ? revised
    : followsExploration(state, state, next)
      ? keepingReveal(revised, state)
      : {
          ...revised,
          solved: false,
          solutionStale: state.solved || state.solutionStale,
          revealed: 0,
          activeStepId: null,
        };

  const key = editKey(action, state);
  const now = Date.now();
  if (key !== null && state.lastEdit?.key === key && (wholeGesture(action) || now - state.lastEdit.time < COALESCE_MS)) {
    // A gesture that came back to where it started leaves nothing to undo, and an Undo
    // that seems to do nothing reads as a broken button. So the step it opened is closed.
    const origin = state.history.past[state.history.past.length - 1];
    if (wholeGesture(action) && origin && sameDocumentScene(origin.scene, consistent.scene)) {
      return { ...consistent, history: { ...state.history, past: state.history.past.slice(0, -1) }, lastEdit: null };
    }
    return { ...consistent, lastEdit: { key, time: now } };
  }
  return {
    ...consistent,
    history: remember(state.history, snapshot(state)),
    lastEdit: key === null ? null : { key, time: now },
  };
}

/**
 * Whether an action changed the exact scene the question is read from.
 *
 * Outside the walkthrough that is a change of the scene whose key differs, as ever. Inside it
 * the statement counts as well: a token that names an object drawn during the walkthrough
 * changes nothing in the scene and everything in what the question reaches.
 */
function questionEdited(state: AppState, next: AppState): boolean {
  if (next.scene === state.scene && !(state.walkthrough !== null && next.statement !== state.statement)) return false;
  return questionScene(questionSceneOf(state, next)) !== questionScene(questionSceneOf(state, state));
}

/**
 * Whether two scenes differ only in where the figure's own vertices stand.
 *
 * A vertex given by coordinates is the one thing a teacher edits in the table or drags; the
 * rest of the scene — names, constructions, sections, task, statement — is compared whole, so
 * a step that did anything else is not part of an editing session.
 */
function onlyVertexCoordinatesDiffer(earlier: DraftSnapshot, later: DraftSnapshot): boolean {
  const flattened = (snapshot: DraftSnapshot): string => JSON.stringify([
    {
      ...snapshot.scene,
      points: snapshot.scene.points.map((point) => (
        point.role === 'vertex' && point.def.kind === 'coords' ? { ...point, def: { kind: 'coords' } } : point
      )),
    },
    snapshot.taskKind,
    snapshot.slots,
    snapshot.statement,
    snapshot.scale,
  ]);
  return earlier.scene.points.length === later.scene.points.length && flattened(earlier) === flattened(later);
}

/**
 * Takes back the whole editing session of the figure's vertices, not the last number typed.
 *
 * «Вернуть как было» under a figure that has broken is a promise about the figure: coordinates
 * are typed one at a time, so one undo step brought back the last of three numbers and left
 * the cube a non-cube. The session is the run of steps, ending at the present, that moved
 * vertices and did nothing else (`onlyVertexCoordinatesDiffer`); the figure returns to the
 * state before the first of them. The steps are put back together, so a redo is one press.
 * Where the latest step was not a vertex edit — the figure was broken some other way — the
 * button still does what it did: one step back.
 */
function undoFigureEdits(state: AppState): AppState {
  let steps = 0;
  let later = snapshot(state);
  for (let index = state.history.past.length - 1; index >= 0; index -= 1) {
    const earlier = state.history.past[index];
    if (!onlyVertexCoordinatesDiffer(earlier, later)) break;
    steps += 1;
    later = earlier;
  }
  let result = travel(state, 'undo');
  for (let taken = 1; taken < steps; taken += 1) result = travel(result, 'undo');
  if (steps <= 1) return result;
  return { ...result, history: { past: result.history.past, future: appendBounded(state.history.future, snapshot(state)) } };
}

function travel(state: AppState, direction: 'undo' | 'redo'): AppState {
  const from = direction === 'undo' ? state.history.past : state.history.future;
  if (from.length === 0) return state;

  const entry = from[from.length - 1];
  const rest = from.slice(0, -1);
  const current = snapshot(state);
  const history: DraftHistory =
    direction === 'undo'
      ? {
          past: rest.slice(-DRAFT_HISTORY_LIMIT),
          future: appendBounded(state.history.future, current),
        }
      : {
          past: appendBounded(state.history.past, current),
          future: rest.slice(-DRAFT_HISTORY_LIMIT),
        };

  // The solution belongs to the figure, the task and the data. If an undo step does not touch
  // them — which is what switching the unit of length looks like — it is honest to keep showing the solution.
  // Visibility flags change the prepared drawing, not the mathematical question. They
  // are ordinary undoable document edits, so an undo/redo that only changes `hidden`
  // must preserve an already computed solution just like the original hide/show action.
  // The sketch is the same story: it is illustration, not the question,
  // so an undo/redo that only changes `scene.sketch` must not touch a computed solution.
  // An undo or redo inside an exploration that only moves values back or forth is a
  // change of values like any other, and the answer follows it too (D-024).
  const keepsAnswer = (
    (entry.scene === state.scene || questionScene(questionSceneOf(state, entry)) === questionScene(questionSceneOf(state, state)))
    && entry.taskKind === state.taskKind
    && sameTaskSlots(entry.slots, state.slots)
  ) || followsExploration(state, state, entry);

  return {
    ...state,
    revision: state.revision + 1,
    scene: entry.scene,
    // The figure editor's template and size fields follow the scene they describe, as they do for an
    // opened document (`applyDocumentState`): after taking back a replacement of the figure the
    // chooser must not keep naming the figure that has just left, nor a refused size typed over it.
    templateId: entry.scene.template?.id ?? 'empty',
    templateParams: entry.scene.template?.params ?? {},
    templateError: null,
    taskKind: entry.taskKind,
    slots: entry.slots,
    /**
     * Undo returns work, it does not switch a mode on.
     *
     * Here stood «the first unfilled slot», and any Ctrl+Z in the middle of a walkthrough
     * switched on waiting for task data: the banner demanded a point be chosen, and the next
     * click on the drawing went into the statement instead of selecting. The slot stays what
     * the user chose — if it still belongs to this task.
     */
    activeSlot: getTaskSpec(entry.taskKind).slots.some((slot) => slot.key === state.activeSlot)
      ? state.activeSlot
      : null,
    statement: entry.statement,
    scale: entry.scale,
    figureEdited: entry.figureEdited,
    // A history written before the field existed (`undefined`) has no opinion on it: the set stays.
    classVariants: entry.classVariants === undefined ? state.classVariants : entry.classVariants,
    history,
    lastEdit: null,
    dragging: false,
    dragTransaction: null,
    pendingSegmentStart: null,
    segmentFromContext: undefined,
    pendingSegmentPointIds: [],
    pendingSketchLineStart: null,
    pendingSketchLinePointIds: [],
    pendingSketchAnglePointIds: [],
    solved: keepsAnswer ? state.solved : false,
    solutionStale: keepsAnswer ? state.solutionStale : state.solved || state.solutionStale,
    revealed: keepsAnswer ? state.revealed : 0,
    activeStepId: keepsAnswer ? state.activeStepId : null,
    message: null,
  };
}

export function canUndo(state: AppState): boolean {
  return state.history.past.length > 0;
}

export function canRedo(state: AppState): boolean {
  return state.history.future.length > 0;
}

/** Serialize the bounded undo stack beside the local draft, never inside it. */
export function toDraftHistoryRecord(state: AppState): DraftHistoryRecord {
  const settled = settledTransientState(state);
  return {
    version: 1,
    documentId: settled.documentId,
    revision: settled.revision,
    history: {
      past: settled.history.past.map(entry => ({ ...entry, statement: storedStatement(entry.statement) })),
      future: settled.history.future.map(entry => ({ ...entry, statement: storedStatement(entry.statement) })),
    },
    pristine: settled.pristineRevision === settled.revision,
  };
}

export function emptyDraftHistoryRecord(document: DocumentState): DraftHistoryRecord {
  return {
    version: 1,
    documentId: document.documentId,
    revision: document.revision,
    history: EMPTY_HISTORY,
  };
}

/**
 * Validate local history against the already validated current document.
 * A stale or damaged companion is disposable; the document itself still opens.
 */
export function restoreDraftHistory(
  document: DocumentState,
  raw: DraftHistoryRecord | null,
): DraftHistory {
  if (
    !raw
    || raw.version !== 1
    || raw.documentId !== document.documentId
    || raw.revision !== document.revision
    || !raw.history
    || !Array.isArray(raw.history.past)
    || !Array.isArray(raw.history.future)
  ) return EMPTY_HISTORY;

  const validate = (entry: DraftHistoryRecord['history']['past'][number]): DraftSnapshot | null => {
    if (!entry || typeof entry !== 'object' || typeof entry.figureEdited !== 'boolean') return null;
    const checked = validateDocumentState({
      ...document,
      scene: entry.scene,
      taskKind: entry.taskKind,
      slots: entry.slots,
      statement: entry.statement,
      scale: entry.scale,
      figureEdited: entry.figureEdited,
      classVariants: entry.classVariants,
    });
    return checked ? {
      scene: checked.scene,
      taskKind: checked.taskKind,
      slots: checked.slots,
      statement: applyDocumentState(createInitialState(), checked).statement,
      scale: checked.scale,
      figureEdited: checked.figureEdited,
      // A set that does not read is no set (the document parser dropped it); `undefined` is a record that predates the field.
      classVariants: entry.classVariants === undefined ? undefined : checked.classVariants ?? null,
    } : null;
  };

  const past = raw.history.past.slice(-DRAFT_HISTORY_LIMIT).map(validate);
  const future = raw.history.future.slice(-DRAFT_HISTORY_LIMIT).map(validate);
  if (past.some((entry) => entry === null) || future.some((entry) => entry === null)) return EMPTY_HISTORY;
  return { past: past as DraftSnapshot[], future: future as DraftSnapshot[] };
}

/**
 * What the local companion knows about a restored draft: its revision when the record was
 * written for exactly this revision of this document and says only presentation had changed
 * by then, otherwise `null`. The draft and its companion are written side by side but not
 * in one transaction, so a record for another revision is no evidence at all.
 */
export function restoredPristineRevision(document: DocumentState, raw: DraftHistoryRecord | null): number | null {
  return raw?.version === 1
    && raw.documentId === document.documentId
    && raw.revision === document.revision
    && raw.pristine === true
    ? document.revision
    : null;
}

/**
 * The projection of the state into a document.
 *
 * What is written differs from what was typed only by converting expressions to a
 * language-independent notation: «2,5» in the field stays what the teacher sees, while «2.5» goes into the file.
 */
export function toDocumentState(state: AppState): DocumentState {
  const settled = settledTransientState(state);
  return canonicalDocument({
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    documentId: settled.documentId,
    revision: settled.revision,
    scene: settled.scene,
    taskKind: settled.taskKind,
    solutionMethod: settled.solutionMethod,
    ...(settled.solutionRoute ? { solutionRoute: settled.solutionRoute } : {}),
    ...(settled.classVariants ? { classVariants: settled.classVariants } : {}),
    slots: settled.slots,
    statement: storedStatement(settled.statement),
    scale: settled.scale,
    provenance: settled.provenance,
    figureEdited: settled.figureEdited,
    presentation: {
      centerView: settled.centerView,
      withFigure: settled.withFigure,
      projectionBase: settled.projectionBase,
      flags: settled.flags,
      sceneMeasures: settled.sceneMeasures,
      netLengths: settled.netLengths,
      projectionLengths: settled.projectionLengths,
      projectionHeights: settled.projectionHeights,
      labelScale: settled.labelScale,
      projection: settled.projection,
      stepReveal: settled.stepReveal,
    },
  });
}

/**
 * The document arrives already validated: `parseDocument` lets through neither a foreign
 * task field nor a reference to a nonexistent point. So there are no filters or silent
 * substitutions here — they would hide an error the user has already been told about.
 */
export function applyDocumentState(state: AppState, document: DocumentState): AppState {
  const kind = document.taskKind;
  const slots = { ...emptySlots(kind), ...document.slots };
  const next: AppState = {
    ...state,
    documentId: document.documentId,
    revision: document.revision,
    scene: document.scene,
    // No template means the empty template, never the previous document's one.
    templateId: document.scene.template?.id ?? 'empty',
    templateParams: document.scene.template?.params ?? {},
    templateError: null,
    taskKind: kind,
    solutionMethod: document.solutionMethod,
    solutionRoute: document.solutionRoute,
    classVariants: document.classVariants ?? null,
    slots,
    /**
     * An opened document does not switch on the choosing of task data.
     *
     * A page reload and «Новая задача» come here too, and the board met the teacher with a
     * mode they had not asked for: the banner over the drawing demanded a point be chosen, and a
     * click on the figure landed in the statement instead of selecting the object. Waiting for
     * data is the state of a task begun, and the user must be the one to begin it.
     */
    activeSlot: null,
    statement: document.statement.mode === 'generated'
      ? { mode: 'plain', text: '', edited: false } : document.statement,
    scale: document.scale,
    provenance: document.provenance,
    libraryTaskId: document.provenance.libraryTaskId,
    solved: false,
    solutionStale: false,
    revealed: 0,
    revealedStage: 'full',
    activeStepId: null,
    hideAnswer: true,
    exploring: false,
    walkthrough: null,
    lessonCheckpoint: null,
    stepPlaneId: null,
    pendingSegmentStart: null,
    segmentFromContext: undefined,
    pendingSegmentPointIds: [],
    pendingSketchLineStart: null,
    pendingSketchLinePointIds: [],
    pendingSketchAnglePointIds: [],
    dragging: false,
    dragTransaction: null,
    refitToken: state.refitToken + 1,
    figureEdited: document.figureEdited,
    message: null,
    history: EMPTY_HISTORY,
    lastEdit: null,
    lastConstruction: null,
    created: null,
    // The prepared showing: which drawing is open and what is switched on in it. The solution and its
    // revealing are not included — that is the state of a lesson in progress.
    ...presentationOf(document),
    // Adapt the current tool to the projected view. The application-level open action
    // selects that view's default tool explicitly in `apply-document`.
    mode: modeForView(state.mode, presentationOf(document).centerView),
    // Workspace-only, like `mode` above: an opened document never arrives with the previous
    // one's figure-focus choice.
    sketchFocus: 'sketch',
  };
  if (document.statement.mode !== 'generated') return next;
  const generator = document.statement.generator;
  if (generator.kind === 'scene') return { ...next, statement: createSceneStatement(next) };
  const task = findLibraryTask(generator.taskId);
  if (!task) throw new Error(tr('Источник автоматического условия не поддерживается.'));
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error(loaded.error);
  return { ...next, statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator } };
}

/** The part of the state restored from the showing-preparation layer. */
function presentationOf(document: DocumentState): Pick<
  AppState,
  | 'centerView'
  | 'withFigure'
  | 'projectionBase'
  | 'flags'
  | 'sceneMeasures'
  | 'netLengths'
  | 'projectionLengths'
  | 'projectionHeights'
  | 'labelScale'
  | 'projection'
  | 'stepReveal'
> {
  const presentation = document.presentation ?? DEFAULT_PRESENTATION;
  return {
    centerView: presentation.centerView,
    withFigure: presentation.withFigure,
    projectionBase: presentation.projectionBase,
    flags: presentation.flags,
    sceneMeasures: presentation.sceneMeasures,
    netLengths: presentation.netLengths,
    projectionLengths: presentation.projectionLengths,
    projectionHeights: presentation.projectionHeights,
    labelScale: presentation.labelScale,
    projection: presentation.projection,
    stepReveal: presentation.stepReveal,
  };
}
