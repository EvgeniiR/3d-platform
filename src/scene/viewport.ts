/**
 * The 3D scene on Three.js.
 *
 * It is responsible for three things: showing a polyhedron (faces, edges, labelled vertices),
 * letting the user pick vertices, edges and faces with the mouse, and highlighting what the
 * current solution step is about — vectors, normals, angle arcs, perpendiculars, sections.
 */

import * as THREE from 'three';
import './labels.css';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';

import { LONG_PRESS_MS, beginGesture, gestureSlop, isTap, pickRadiusPx, type GestureSession } from '../input/gesture';
import { AutoFrame } from './autoFrame';
import { acceptsDelta, refitDecision, worldPerPixelAt, worldPerPixelParallel } from './dragGuard';
import {
  FRAME_MARGIN,
  fitDistance as frameFitDistance,
  parallelHalfHeight,
  projectionSwitchScale,
  reframeScale,
  stripFrame,
  type SideCover,
} from './frame';
import { eyeOf, sameEye, syncParallelCamera } from './parallelCamera';
import { continuationSpans, type ContinuationFrame } from '../geometry/continuation';
import { cueFramePoints, cueFrameRadius, CueFramePreparation, openingFramePoints } from './cueFrame';
import { applyScreenShift, planFlight, type Flight } from './flight';
import { choosePoint, type ScreenCandidate } from './screenPick';
import { chooseSegment, type PickSpan } from './segmentPick';
import { pickCircleOnScreen } from './circlePicking';
// The view description lives separately — the saved document reads it, and three.js is not pulled into that.
export type { DragAxis, LabelScale, PickKind, Projection, StandardView, ViewportFlags } from './view';
import {
  LABEL_SCALE_STEPS,
  type DragAxis,
  type LabelScale,
  type PickKind,
  type Projection,
  type StandardView,
  type ViewportFlags,
} from './view';
import {
  foldTransforms,
  placeAt,
  surfaceCircleRing,
  type Pt2,
  type SurfaceCircle,
  type SurfaceMark,
  type SurfaceSegment,
  type Unfolding,
} from '../geometry/unfold';
import {
  coneFoldSidePoint,
  coneFoldSourcePlacement,
  coneFoldSurfacePoint,
  type ConeFoldComponent,
  type FoldPlan,
} from '../geometry/foldPlan';
import { arcMidpoint, circlePath, pathSpans } from '../geometry/circle';
import { FOLD_VIEW_MIN_NORMAL_SHARE, readableFoldDirection } from '../geometry/foldView';
import { centroid, scale as scaleVec, type Vec } from '../geometry/vec';
import { hiddenOnOwnSurface, occludedBySolid, solidCircles, solidSilhouette, sphereEquator } from '../geometry/quadric';
import { axisHeadHeight, axisSpan, resolveFigureBox, type AxisFrame } from './axes';
import { frontViewOffset } from './frontView';
import { ISO_READABLE, isometricDirection, planeNormals } from './isoView';
import {
  edgeKey,
  frontFaces,
  occluded,
  outwardNormal,
  splitByVisibility,
  visibleEdgeKeys,
  type Eye,
  type Occluders,
} from '../geometry/visible';
import { radIsZero, radToNumber } from '../math/rad';
import { type V3, vApprox } from '../math/vec3';
import type { DragConstraint } from '../model/drag';
import { polyhedronOfEdgeId } from '../model/polyhedra';
import type { Cue } from '../solve/types';
import type { SceneObjectSelection } from '../app/selection';
import { PALETTE } from './palette';

export interface RenderPoint {
  /** Circle attachment: its supporting face also carries points beyond the polygon. */
  faceIds?: readonly string[];
  id: string;
  name: string;
  xyz: [number, number, number];
  role: 'vertex' | 'aux';
  /** The exact coordinate notation — «(0; 4; 5/2)». Shown in the label and on hover. */
  coords: string;
}

export interface RenderSegment {
  /** A circle construction may extend beyond its supporting face polygon. */
  faceIds?: readonly string[];
  id: string;
  /** The endpoints' identifiers — a click on the edge uses them to fill in the task statement. */
  aId: string;
  bId: string;
  a: [number, number, number];
  b: [number, number, number];
  kind: 'edge' | 'drawn';
  /** Whether to draw the dashed extension beyond the endpoints and let a click hit it. */
  extend?: boolean;
  /** The styling, already parsed: the colour name is turned into a number where the figure is assembled. */
  color: number;
  bold?: boolean;
  /** An arrowhead at end b — the segment is drawn as a vector. */
  arrow?: boolean;
}

export interface RenderFace {
  ids: string[];
  corners: [number, number, number][];
  /**
   * The colour a face is filled with, or `undefined` — the ordinary fill.
   *
   * It comes and goes together with the fill itself: the «Surface fill» switch says that the
   * body is not opaque, and an unfilled face has nothing to paint. The section stays filled
   * all the same — see `RenderSection`: that is the teacher's own mark, not a statement that
   * the body is opaque.
   */
  color?: number;
}

/**
 * A circle on a face, already expanded into a closed polyline.
 *
 * It gets its visibility from the face as a whole: on a convex body everything lying in the
 * plane of a face turned toward the viewer is visible, and everything else is hidden by the
 * body. There is no need to cut the arc into pieces like an arbitrary segment — hence `faceIds`
 * instead of geometry.
 */
export interface RenderCircle {
  id: string;
  faceIds: string[];
  center: [number, number, number];
  /** The normal of the circle's plane — both the polyline and the projection ellipse are built from it. */
  normal: [number, number, number];
  radius: number;
  color: number;
  bold?: boolean;
}

/**
 * A section by a plane — an already computed polygon.
 *
 * The scene stores the plane, not this polygon (D-092): here it arrives ready, like everything
 * else on the drawing. The outline's visibility is decided by the general rule — the section
 * lies inside the body, and its far half is hidden exactly as any drawn segment is.
 */
export interface RenderSection {
  id: string;
  /**
   * The vertices in section traversal order: the fill is built from them.
   *
   * For a round section this is its own polyline: the fill of a disc and the fill of a polygon
   * are one and the same fan triangulation, and no second code is needed for it.
   */
  corners: [number, number, number][];
  /**
   * The sides that the section draws itself.
   *
   * It does not draw a side already drawn as a segment or running along a figure edge: two
   * coinciding strokes read as one inexplicably bold line. Which ones those are is decided by
   * the drawing assembly in `App.tsx`, one for all three drawings.
   */
  sides: { a: [number, number, number]; b: [number, number, number] }[];
  color: number;
  bold?: boolean;
  /**
   * A section of a round body: a circle lying on the surface of that body.
   *
   * The general visibility rule does not work here: all points of such a line lie exactly on
   * the surface, and «inside the body» is false for them — the far half would stay solid.
   * `hiddenOnOwnSurface` decides, exactly as for the outline of the bases, and the middle of a
   * piece is given by `arcMidpoint`: for an arc it does not coincide with the middle of the chord.
   */
  circle?: {
    /** The body on whose surface the circle lies; the others hide it in the ordinary way. */
    bodyId: string;
    center: Vec;
    normal: Vec;
    radius: number;
    /** Its own copy of the body: the section is visible even when the body itself is removed from the drawing. */
    solid: RenderSolid;
  };
}

/**
 * A round body in numbers. The shape is the same as the visibility geometry sees it: one record
 * for both uses, so that drawing and occlusion do not diverge in their understanding of the body.
 */
export type RenderSolid =
  | { kind: 'cylinder'; base: Vec; top: Vec; radius: number }
  | { kind: 'cone'; base: Vec; apex: Vec; radius: number }
  | { kind: 'sphere'; center: Vec; radius: number };

export interface RenderBody {
  id: string;
  solid: RenderSolid;
  color: number;
  bold?: boolean;
}

export interface RenderFigure {
  points: RenderPoint[];
  segments: RenderSegment[];
  faces: RenderFace[];
  circles: RenderCircle[];
  sections: RenderSection[];
  bodies: RenderBody[];
}

/** What appears on a click: a place and a verbal description — «midpoint of AB», «centre of ABCD». */
export interface FacePreview {
  at: [number, number, number];
  label: string;
}

export type BodySurface = 'base' | 'top' | 'side' | 'sphere';

export interface BodyPreview extends FacePreview {
  surface: BodySurface;
}

/** Exactly where the ray hit the face — enough to place a point there. */
export interface FacePickHit {
  corners: [number, number, number][];
  at: [number, number, number];
}

export interface BodyPickHit {
  at: [number, number, number];
}

/**
 * Exactly where the click landed: the object under the pointer together with the place on it — as one thing.
 *
 * A click knows both, and they must not be separated: a point is placed by the place, and a
 * place without an object means nothing. A face carries its own corners in the same coordinates
 * in which the ray hit, from which the fractions are computed, and while the figure is being
 * unfolded they stay correct even though the face has already moved away from its vertices in the scene.
 */
export type ScenePickHit =
  | ({ kind: 'face'; ids: string[] } & FacePickHit)
  | ({ kind: 'body'; id: string } & BodyPickHit)
  | { kind: 'circle'; id: string; at: [number, number, number] }
  // The section is not included here: `ScenePickHit` is a «place where something can be
  // put», and nothing is built on a section in this part. Part 2 introduces named vertices and
  // sides on it — then it will get a place as well.
  | { kind: 'line'; pointIds: [string, string]; at: [number, number, number] };

/**
 * What the fixed introduction asks a teacher to press on the drawing.
 *
 * A lesson step waits either for a point or for a whole line — the edge an action starts
 * from, the second line of an intersection. Both are marked the same way: a ring at the
 * place to press, and, for a line, the line itself lit along its length.
 */
export type PracticeTarget =
  | { kind: 'point'; id: string }
  | { kind: 'line'; a: string; b: string };
const practiceKey = (target: PracticeTarget | null): string =>
  !target ? '' : target.kind === 'point' ? `p:${target.id}` : `l:${target.a}:${target.b}`;

/** Everything a ray can hit at all: this order answers whether the pointer is over emptiness. */
/**
 * How fast a drag turns the scene, as OrbitControls' `rotateSpeed`. A finger on a board drags a
 * whole hand's width across a large glass and turned the figure about 90° in 150 px at the mouse's
 * speed; a finger has no fine positioning to lose, so it turns the scene slower. The mouse keeps its
 * own value: the change is for a coarse pointer only.
 */
const MOUSE_ROTATE_SPEED = 0.75;
const TOUCH_ROTATE_SPEED = 0.4;

/** How long a finger's coordinate readout stays after release (`releaseFingerReadout`). */
const FINGER_READOUT_MS = 2500;

const ANY_PICK: readonly PickKind[] = ['point', 'segment', 'circle', 'section', 'body', 'face'];

/**
 * Whether a hit of this kind occupies an area of the screen. An area is a fill: a face and the
 * surface of a round body. Such targets compete by depth, and the nearest wins. The rest are
 * thin targets: a point, a line and an outline have their own place on the drawing, and they are
 * aimed at exactly there, whatever the depth it lies at (D-073). A body outline is thin and is
 * therefore found not by a ray but by screen position — `pickBodyOutline`.
 */
function filledArea(kind: PickKind): boolean {
  return kind === 'face' || kind === 'body';
}

/** What fraction of the segment on screen is closest to the pointer: it is also the place on the line itself. */
function shareAlong(a: readonly [number, number], b: readonly [number, number], at: readonly [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  if (length < 1e-12) return 0;
  return Math.min(1, Math.max(0, ((at[0] - a[0]) * dx + (at[1] - a[1]) * dy) / length));
}

export interface ViewportCallbacks {
  /**
   * What the open overlay drawers cover of the canvas now. The opening frame and the explicit
   * fit aim into what they leave (`setStandardView`); opening or closing a drawer never
   * moves the camera by itself.
   */
  fitCover?: () => SideCover;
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
  onPickSection(id: string, additive: boolean): void;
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
  onContextObject(
    selection: SceneObjectSelection | null,
    hit: ScenePickHit | null,
    clientX: number,
    clientY: number,
  ): void;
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
  onDragActive(active: boolean): void;
  /**
   * What appears and where if the user clicks this place on the face. It is computed by the same
   * function as the click itself, so the highlight cannot diverge from the action.
   */
  previewFace(pointIds: string[], hit: FacePickHit): FacePreview | null;
  previewCircle(id: string, at: [number, number, number]): FacePreview | null;
  /** The same for a segment: what appears and where on a click at this place. */
  previewSegment(pointIds: string[], at: [number, number, number]): FacePreview | null;
  /** The exact snapped point and surface promised by a click on a round solid. */
  previewBody(id: string, hit: BodyPickHit): BodyPreview | null;
}


/** What is drawn while folding: surface points and segments in the net's coordinates. */
export interface FoldSurface {
  marks: readonly SurfaceMark[];
  segments: readonly SurfaceSegment[];
  circles: readonly SurfaceCircle[];
}

export interface FoldState {
  plan: FoldPlan;
  /** The degree of opening: 0 — the figure, 1 — the flat net. */
  t: number;
}

/** A stretch of the shared buffer belonging to one face. */
interface FoldSpan {
  face: number;
  start: number;
  count: number;
}

interface FoldBuffers {
  plan: FoldPlan;
  unfolding: Unfolding;
  surface: FoldSurface;
  spans: FoldSpan[];
  positions: Float32Array;
  edgePairs: { face: number; a: number; b: number }[];
  edgePositions: Float32Array;
  drawnPositions: Float32Array;
  rings: { circle: SurfaceCircle; ring: Pt2[] }[];
  ringPositions: Float32Array;
  mesh: THREE.Mesh;
  edges: THREE.LineSegments;
  drawn: THREE.LineSegments;
  circles: THREE.LineSegments;
  cones: ConeFoldBuffers[];
}

interface ConeFoldBuffers {
  component: ConeFoldComponent;
  /** Fixed source frame: the cone develops in place around its material apex. */
  matrix: THREE.Matrix4;
  sideSamples: { around: number; along: number }[];
  sidePositions: Float32Array;
  side: THREE.Mesh;
  outlineSamples: [number, number][];
  outlinePositions: Float32Array;
  outline: THREE.LineSegments;
  diskSamples: { u: number; v: number }[];
  diskPositions: Float32Array;
  disk: THREE.Mesh;
  diskOutlinePositions: Float32Array;
  diskOutline: THREE.LineSegments;
  segmentPositions: Float32Array;
  segments: THREE.LineSegments;
  labels: CSS2DObject[];
}

interface CameraFrame {
  position: THREE.Vector3;
  target: THREE.Vector3;
  near: number;
  far: number;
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

const EMPTY_FIGURE: RenderFigure = { points: [], segments: [], faces: [], circles: [], sections: [], bodies: [] };

/** The offset of a keyboard-opened menu from the object's highlight — in CSS pixels. */
const KEYBOARD_MENU_OFFSET = 12;

/** Whether text is being typed now: then the keys belong to the field, not to the drawing. */
function typingInto(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLElement && target.isContentEditable;
}

export class Viewport {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly labelRenderer: CSS2DRenderer;
  private readonly scene = new THREE.Scene();
  /**
   * The orbit rig: the perspective camera `OrbitControls` moves, and the one every distance
   * rule — the fit, a resize, a flight, the fold — talks about. It is not necessarily the
   * camera the scene is seen through: drawing and picking go through `view()`, and the
   * shared visibility rule is asked with `eye()`.
   */
  private readonly camera: THREE.PerspectiveCamera;
  /**
   * The camera of the parallel projection, derived from the rig by `view()` each time the
   * scene is drawn or picked with (`syncParallelCamera`): the rig's orientation and view
   * offset, and the rig's frame at the orbit centre.
   */
  private readonly parallelCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
  /** How the scene is drawn now — see `setProjection`. */
  private projection: Projection = 'perspective';
  private readonly controls: OrbitControls;

  private readonly gridGroup = new THREE.Group();
  private readonly axesGroup = new THREE.Group();
  private readonly facesGroup = new THREE.Group();
  /** The fill of a round body — also its opacity; switched off together with the faces. */
  private readonly bodyFillGroup = new THREE.Group();
  /** The outline of a round body: it is the drawing of the body and stays when the fill is removed. */
  private readonly bodyOutlineGroup = new THREE.Group();
  /**
   * The section fill. A group of its own, not `facesGroup`, precisely because the «Surface fill»
   * switch does not remove it: that switch is about the body's opacity, while a section is the
   * teacher's mark, and a wireframe with a filled section is an ordinary textbook drawing.
   */
  private readonly sectionFillGroup = new THREE.Group();
  private readonly edgesGroup = new THREE.Group();
  private readonly segmentSelectionGroup = new THREE.Group();
  /** The highlight of what the cursor is over now: separate from the selection in the inspector. */
  private readonly segmentHoverGroup = new THREE.Group();
  private readonly sectionHoverGroup = new THREE.Group();
  private readonly faceHoverGroup = new THREE.Group();
  private readonly verticesGroup = new THREE.Group();
  private readonly labelsGroup = new THREE.Group();
  private readonly cuesGroup = new THREE.Group();
  private readonly markersGroup = new THREE.Group();
  private standingPoints: readonly [number, number, number][] = [];
  /**
   * The frame sphere continued lines stay inside, as it was when the figure was last built: the
   * dashes, the picker and both halos of a line read it, so they cannot disagree about where the
   * line ends while the frame moves under them (`continuationSpans`).
   */
  /** The sections of the figure last built, to tell that one has appeared (`setFigure`). */
  private sectionsKey = '';
  private lineFrame: ContinuationFrame = { centre: [0, 0, 0], radius: 1 };
  private practiceTarget: PracticeTarget | null = null;
  private practiceMarker: HTMLDivElement | null = null;
  private readonly previewGroup = new THREE.Group();
  private readonly pickGroup = new THREE.Group();
  /**
   * Every drawn line as it is clicked: the segment itself, or the stretch a continued line is
   * drawn over. Lines have no extent for a ray, so they are searched on screen (`segmentPick`).
   */
  private readonly segmentSpans: PickSpan[] = [];
  private readonly foldGroup = new THREE.Group();

  private readonly lineMaterials = new Set<LineMaterial>();

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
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

  private previewEnabled = false;
  private previewAnchor: string | null = null;
  /** The key of the ghost shown — so it is not rebuilt on every mouse-move frame. */
  private previewKey: string | null = null;

  private dragEnabled = false;
  private dragAxis: DragAxis = 'plane';
  private draggable = new Map<string, DragConstraint>();
  private drag: DragSession | null = null;
  private dragStatus: DragFreezeReason | null = null;
  /**
   * A finger or a pen was used last. Specifically last, not «the device is such»:
   * a mouse is also connected to a board, and a media query will not report a change mid-lesson.
   */
  private coarse = false;
  /** A camera frame deferred until the end of the gesture. */
  private pendingRefit = false;

  private figure: RenderFigure = EMPTY_FIGURE;
  /**
   * How large the readable parts of the drawing are. Kept as the factor it stands for,
   * because every use is a multiplication: `LABEL_SCALE_STEPS` is read once, here.
   */
  private labelScale: LabelScale = 'normal';
  private drawScale = LABEL_SCALE_STEPS.normal.factor;
  /**
   * The cues drawn now. Their geometry bakes in the current size, so a changed size has
   * to build them again — and a cue arrives from the solution, not from the figure.
   */
  private cues: readonly Cue[] = [];
  /** The cue colours the current cues were drawn in; a theme switch replaces the object. */
  private cuePalette = PALETTE.cue;
  private flags: ViewportFlags = {
    labels: true,
    axes: true,
    grid: true,
    faces: true,
    coords: false,
    dashed: true,
  };
  /** Solid and dashed copies of each line: visibility is toggled, not the material. */
  private readonly lines: {
    segment: RenderSegment;
    from: Vec;
    to: Vec;
    solid: LineSegments2;
    dashed: LineSegments2;
    arrow: THREE.Mesh<THREE.ConeGeometry, THREE.MeshStandardMaterial> | null;
  }[] = [];
  /** The sides of the solution's polygons are split into visible and hidden parts. */
  private readonly cueLines: { from: Vec; to: Vec; solid: LineSegments2; dashed: LineSegments2 }[] = [];
  /**
   * The outline of round bodies. It depends on where one looks from, so it is recomputed
   * together with the dashing rather than built once with the figure.
   */
  private readonly bodyOutlines: {
    body: RenderBody;
    solid: LineSegments2;
    dashed: LineSegments2;
    /** The outline pieces drawn now: they are clicked, and the body is picked through them. */
    spans: [Vec, Vec][];
  }[] = [];

  /** The circles of faces: the whole polyline is either solid or dashed. */
  private readonly circleLines: {
    faceKey: string;
    spans: [Vec, Vec][];
    solid: LineSegments2;
    dashed: LineSegments2;
  }[] = [];
  /**
   * The section sides: each is cut by the general visibility rule, like a drawn segment.
   *
   * The section lies inside the body, so its far half is hidden — exactly as for a diagonal —
   * and it becomes dashed by the same code, not by a second rule.
   */
  private readonly sectionLines: {
    from: Vec;
    to: Vec;
    solid: LineSegments2;
    dashed: LineSegments2;
    /** A piece of the circle of a round section: it has its own visibility rule. */
    arc?: RenderSection['circle'];
  }[] = [];
  /**
   * The eye the dashing was last worked out for (`sameEye` decides when it is stale);
   * `null` asks for it to be worked out again.
   */
  private dashedEye: Eye | null = null;
  /** The eye a round body's outline was last worked out for while dashing is off. */
  private outlineEye: Eye | null = null;
  private selectedIds: string[] = [];
  /**
   * The selected objects, in the order they were chosen. Every member is highlighted the
   * same way, so a third one draws like the second; the first member is additionally the
   * object the measurement label and the keyboard menu speak about, because each of those
   * can only speak about one.
   */
  private selectedObjects: readonly SceneObjectSelection[] = [];
  /** The finished measurement of the selected object; null — switched off or nothing to measure. */
  private measureText: string | null = null;
  private measureLabel: CSS2DObject | null = null;
  /** Ends of the measured line: the label steps aside across it, never along it. */
  private measureSpan: [THREE.Vector3, THREE.Vector3] | null = null;
  private hoveredId: string | null = null;
  /** The segment and the face under the cursor are not the same as the selection in the inspector. */
  private hoveredSegmentId: string | null = null;
  private hoveredSectionId: string | null = null;
  private hoveredFaceKey: string | null = null;
  private hoveredBodySurface: { id: string; surface: BodySurface } | null = null;
  /** The order in which hits are resolved: the nearer to the start, the more the click is won. */
  private pickOrder: readonly PickKind[] = ['point', 'segment', 'face', 'body'];
  /** Whether a press on an object `pickOrder` ignores is a miss — see `setPickOrder`. */
  private strayIsMiss = false;
  private sceneRadius = 5;
  private framingPoints: ReturnType<typeof cueFramePoints> = [];
  /** What the steps revealed so far added to the frame beyond the opening one; only grows. */
  private widenedPoints: ReturnType<typeof cueFramePoints> = [];
  private readonly framePreparation = new CueFramePreparation();
  /** Whether the camera is still the automatic framing, and for which drawer cover (`refitToDrawers`). */
  private readonly autoFrame = new AutoFrame();
  private cameraGesture: {position: THREE.Vector3; target: THREE.Vector3} | null = null;
  private readonly beginCameraGesture = () => {
    // A hand on the orbit takes the camera over: a flight in progress stops where it is.
    this.flight = null;
    this.cameraGesture = {position: this.camera.position.clone(), target: this.controls.target.clone()};
  };
  /**
   * The camera's flight to a step's viewpoint while it lasts (`flyAlong`). The frame loop
   * advances it and asks for frames only while it runs (D-094); every other way of setting
   * the camera — a gesture, a standard view, the fit, the fold — ends it.
   */
  private flight: { plan: Flight; started: number; reach: number } | null = null;
  /**
   * How far right of the canvas middle the orbit centre is drawn, in CSS pixels: non-zero
   * only after a flight that aimed beside an overlay drawer (`flyAlong`).
   */
  private screenShift = 0;
  private screenShiftY = 0;
  /**
   * What the drawers cover of the canvas, read afresh, for as long as the camera stays aimed
   * into what they leave: a canvas that changes shape is aimed again (`resize`).
   */
  private aimCover: (() => SideCover) | null = null;
  private readonly trackCameraGesture = () => {
    if (this.cameraGesture && (this.camera.position.distanceToSquared(this.cameraGesture.position) > 1e-16
      || this.controls.target.distanceToSquared(this.cameraGesture.target) > 1e-16)) { this.framePreparation.chooseView(); this.autoFrame.touched(); }
  };
  private readonly endCameraGesture = () => { this.trackCameraGesture(); this.cameraGesture = null; };
  private sceneCentre = new THREE.Vector3();
  private sceneBox = new THREE.Box3();
  /** The cell and the scale for which the grid with the axes was built. */
  private gridSpan = 0;
  private gridUnit = 1;
  /** The axis lengths the axes were built for, as a string: the rebuild decision is made on it. */
  private axesKey = '';
  /** Point labels live between rebuilds: there is no need to recreate the DOM every frame. */
  private readonly pointLabels = new Map<string, CSS2DObject>();
  private originLabel: CSS2DObject | null = null;
  /** The DOM labels' layout is needed after camera or geometry movement, but not every frame. */
  private labelsDirty = true;
  /** Retaining a valid offset prevents labels jumping during small camera moves. */
  private labelOffsets = new WeakMap<HTMLElement,[number,number]>();
  /** The scene size at the last camera fit. */
  private fittedRadius = 0;
  /** The folding buffers: they live while the figure and its net have not changed. */
  private fold: FoldBuffers | null = null;
  private foldLabels: CSS2DObject[] = [];
  /** The authored 3D view is restored exactly when the net is folded back. */
  private foldCamera: CameraFrame | null = null;
  /** Optional minimal final frame, blended late instead of snapped onto the last frame. */
  private foldCameraTarget: CameraFrame | null = null;
  private foldCameraPrepared = false;
  private foldSheetNormal: THREE.Vector3 | null = null;

  private frameHandle = 0;
  /**
   * Whether the coming frame has anything new to show.
   *
   * The scene stands still most of the time it is open — a figure on the board while the
   * teacher talks about it — and a frame drawn for an unchanged scene costs exactly as
   * much as a frame that shows something new: on software WebGL, where every browser
   * check runs, an untouched board kept about five cores busy drawing the same picture
   * sixty times a second. So the loop draws on request, and everything that changes what
   * is on screen asks for a frame through `invalidate`.
   */
  private needsRender = true;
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
  private readonly resizeObserver: ResizeObserver;
  /** Watches whether the drawing is on screen at all — see `syncLoop`. */
  private readonly screenObserver: IntersectionObserver;

  constructor(
    private readonly container: HTMLElement,
    private readonly callbacks: ViewportCallbacks,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(PALETTE.background, 1);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.touchAction = 'none';
    // The canvas can take focus but is not in the Tab order: the scene's keys are listened to by
    // the window, and focus is needed only to return it here after a closed menu.
    this.renderer.domElement.tabIndex = -1;
    container.appendChild(this.renderer.domElement);

    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.domElement.className = 'viewport-labels';
    this.applyLabelScale();
    container.appendChild(this.labelRenderer.domElement);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.05, 2000);
    this.camera.up.set(0, 0, 1); // in the school coordinate system Oz points up
    this.camera.position.set(12, -16, 11);
    this.parallelCamera.up.set(0, 0, 1);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.rotateSpeed = MOUSE_ROTATE_SPEED;
    this.controls.addEventListener('change', this.markLabelsDirty);
    this.controls.addEventListener('start', this.beginCameraGesture);
    this.controls.addEventListener('change', this.trackCameraGesture);
    this.controls.addEventListener('end', this.endCameraGesture);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb8c4d4, 1.2));
    const keyLight = new THREE.DirectionalLight(0xffffff, 0.5);
    keyLight.position.set(1, -1.4, 2.2);
    this.scene.add(keyLight);
    this.scene.add(
      this.gridGroup,
      this.axesGroup,
      this.facesGroup,
      this.bodyFillGroup,
      this.bodyOutlineGroup,
      this.sectionFillGroup,
      this.edgesGroup,
      this.faceHoverGroup,
      this.sectionHoverGroup,
      this.segmentSelectionGroup,
      this.segmentHoverGroup,
      this.verticesGroup,
      this.labelsGroup,
      this.cuesGroup,
      this.markersGroup,
      this.previewGroup,
      this.pickGroup,
      this.foldGroup,
    );

    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerleave', this.handlePointerLeave);
    this.renderer.domElement.addEventListener('pointercancel', this.handlePointerCancel);
    this.renderer.domElement.addEventListener('lostpointercapture', this.handlePointerCancel);
    this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('keydown', this.handleKeyDown);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    // A narrow centre hides the figure behind the flat drawing with `display: none`, and
    // the panel stays mounted while hidden. Nothing there is worth a frame.
    this.screenObserver = new IntersectionObserver((entries) => {
      const onScreen = entries.at(-1)?.isIntersecting ?? this.onScreen;
      if (this.onScreen === onScreen) return;
      this.onScreen = onScreen;
      this.syncLoop();
    });
    this.screenObserver.observe(container);
    this.syncLoop();
  }

  dispose(): void {
    this.cancelFingerReadout();
    this.looping = false;
    cancelAnimationFrame(this.frameHandle);
    this.cancelLongPress();
    this.resizeObserver.disconnect();
    this.screenObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerleave', this.handlePointerLeave);
    this.renderer.domElement.removeEventListener('pointercancel', this.handlePointerCancel);
    this.renderer.domElement.removeEventListener('lostpointercapture', this.handlePointerCancel);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('keydown', this.handleKeyDown);
    this.controls.removeEventListener('change', this.markLabelsDirty);
    this.controls.dispose();
    for (const group of [
      this.gridGroup,
      this.axesGroup,
      this.facesGroup,
      this.bodyFillGroup,
      this.bodyOutlineGroup,
      this.sectionFillGroup,
      this.edgesGroup,
      this.faceHoverGroup,
      this.sectionHoverGroup,
      this.segmentSelectionGroup,
      this.segmentHoverGroup,
      this.verticesGroup,
      this.labelsGroup,
      this.cuesGroup,
      this.markersGroup,
      this.previewGroup,
      this.pickGroup,
      this.foldGroup,
    ]) {
      this.clear(group);
    }
    this.pointLabels.clear();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labelRenderer.domElement.remove();
  }

  // ───────────────────────────── public API ─────────────────────────────

  setFigure(figure: RenderFigure, options: { refit: boolean }): void {
    this.invalidate();
    // The clear colour is set once in the constructor otherwise; a theme switch rebuilds
    // the figure it is fed with (`App`'s `figure` memo depends on the theme), so this is
    // the one place already guaranteed to run again and pick up the repainted `PALETTE`.
    this.renderer.setClearColor(PALETTE.background, 1);
    this.figure = figure;
    // Where the drawn points are, for the one question asked of all of them at once: how
    // far a continued line has to run. Kept beside the figure rather than gathered per
    // line, because every line asks it and the answer changes only with the figure.
    this.standingPoints = figure.points.map((point) => point.xyz);
    const sectionsBefore = this.sectionsKey;
    this.sectionsKey = figure.sections.map((section) => section.id).join('|');
    this.updateBounds();
    const framing = this.framingSphere();
    this.lineFrame = { centre: toTriple(framing.centre), radius: framing.radius * FRAME_MARGIN * 0.95 };
    this.rebuildGridAndAxes();
    this.rebuildFigure();
    // The step colours change with the theme too, but the cues themselves do not: redraw
    // them here, where the theme switch already arrives, rather than waiting for the
    // solution to change.
    if (this.cuePalette !== PALETTE.cue) {
      this.cuePalette = PALETTE.cue;
      this.setCues(this.cues);
    }
    // Compare with the size the camera was last fitted to: while coordinate edits are small
    // the frame does not twitch, and if the figure has grown or shrunk noticeably — fit
    // again. During a drag — only after it.
    // A section built across the figure while the camera is still the automatic frame: if the line
    // of sight lays it nearly edge-on it reads as a sliver, so the frame is made again with the section
    // judged like a face (`isometricDirection`). A camera the teacher has taken is never moved.
    if (this.sectionsKey !== sectionsBefore && this.autoFrame.isAutomatic && !this.fold && !this.drag && this.sectionEdgeOn()) {
      this.resetView();
      return;
    }
    const decision = refitDecision({
      requested: options.refit,
      sceneRadius: this.sceneRadius,
      fittedRadius: this.fittedRadius,
      dragging: this.drag !== null,
    });
    if (decision === 'no') return;
    if (decision === 'later') {
      this.pendingRefit = true;
      return;
    }
    this.framingPoints = [];
    this.widenedPoints = [];
    this.framePreparation.reset();
    // A new figure arriving while the old one is still folding back: the view recorded
    // for the old figure must not be restored over this fresh fit when the fold clears.
    this.foldCamera = null;
    this.resetView();
  }

  /**
   * Prepare an untouched default view before any step is revealed: the figure, the
   * solution's own cues and the steps that stay near the figure (`openingFramePoints`). A
   * step that reaches farther widens it when it is revealed (`widenFor`).
   */
  setFramingCues(cues: readonly Cue[], steps: readonly (readonly Cue[])[] = []): void {
    this.invalidate();
    this.framingPoints = openingFramePoints(
      toTriple(this.sceneCentre), this.sceneRadius, cueFramePoints(cues), steps.map(cueFramePoints));
    if (!this.fold && this.framePreparation.prepare(this.framingPoints.length > 0, this.framingRadius())) this.resetView();
  }

  setCues(cues: readonly Cue[]): void {
    this.invalidate();
    this.cues = cues;
    this.clear(this.cuesGroup);
    this.cueLines.length = 0;
    for (const cue of cues) this.addCue(cue);
    this.syncOriginLabel();
    // Cue labels are DOM elements and join the same screen-space layout as point and
    // axis labels. A changed solution therefore invalidates layout even when neither
    // the camera nor the figure moved.
    this.labelsDirty = true;
    this.dashedEye = null;
    this.applyDashed();
  }

  setSelection(pointIds: readonly string[]): void {
    this.invalidate();
    this.selectedIds = [...pointIds];
    this.rebuildMarkers();
  }

  /**
   * The selected object gets a noticeable halo over the figure. Hover is suppressed on the
   * object that is now selected: both highlights on one line would only get in each
   * other's way.
   */
  setSelectedObjects(selections: readonly SceneObjectSelection[]): void {
    this.invalidate();
    this.selectedObjects = [...selections];
    this.rebuildSegmentSelection();
    this.rebuildSegmentHover();
    this.rebuildMeasure();
  }

  /** The member a single-object answer is about: the one chosen first. */
  private get primarySelection(): SceneObjectSelection | null {
    return this.selectedObjects[0] ?? null;
  }

  /**
   * The number standing at the selected object: the length of a line, the area of a face.
   *
   * The drawing does not measure anything of its own. The exact value and its notation
   * arrive already written by `selectionMeasure`, from the same call the inspector
   * makes, so the label at the line and the row in the column are one text. Here only
   * its place is decided.
   */
  setMeasure(text: string | null): void {
    this.invalidate();
    if (this.measureText === text) return;
    this.measureText = text;
    this.rebuildMeasure();
  }

  /** Return focus to the canvas: a closed menu gives the keys back to the drawing. */
  focus(): void {
    this.invalidate();
    this.renderer.domElement.focus({ preventScroll: true });
  }

  /** Fit the current figure without changing document or presentation state. */
  fitView(): void {
    this.invalidate();
    this.flight = null;
    this.aimAtWholeCanvas();
    // «Вписать» is the teacher asking for everything on screen: the cues shown now count
    // even where a camera of theirs kept `widenFor` from making room for them.
    this.widenedPoints = [...this.widenedPoints, ...cueFramePoints(this.cues)];
    if (this.fold) this.fitFoldView();
    else this.resetView();
    this.framePreparation.chooseView();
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
  setPickOrder(order: readonly PickKind[], strayIsMiss = false): void {
    this.invalidate();
    this.pickOrder = [...order];
    this.strayIsMiss = strayIsMiss;
  }

  /** Whether point dragging is enabled. In other modes pressing on a point rotates the camera. */
  setDragEnabled(enabled: boolean): void {
    this.invalidate();
    if (this.dragEnabled === enabled) return;
    this.dragEnabled = enabled;
    if (!enabled) this.cancelDrag();
    this.rebuildMarkers();
  }

  /** Which points can be moved and along which surface each one travels. */
  setDraggable(constraints: ReadonlyMap<string, DragConstraint>): void {
    this.invalidate();
    this.draggable = new Map(constraints);
    if (this.drag && !this.draggable.has(this.drag.id)) this.cancelDrag();
    this.rebuildMarkers();
  }

  /**
   * Where dragging a free point leads: horizontally or in height.
   * Set by an on-screen button so as to work without a keyboard; Shift temporarily swaps the
   * choice for the opposite — the familiar mouse shorthand.
   */
  setDragAxis(axis: DragAxis): void {
    this.invalidate();
    this.dragAxis = axis;
  }

  /** Whether to show under the cursor where a point or a segment will appear. */
  setPreviewEnabled(enabled: boolean): void {
    this.invalidate();
    if (this.previewEnabled === enabled) return;
    this.previewEnabled = enabled;
    if (!enabled) this.showPreview(null);
  }

  /** The point the future segment extends from; null — the segment has not been started. */
  setPreviewAnchor(id: string | null): void {
    this.invalidate();
    if (this.previewAnchor === id) return;
    this.previewAnchor = id;
    // The ghost is recomputed on pointer movement, and the anchor changes without one:
    // a segment ends where the mouse already stood. Clearing the key alone is not enough —
    // the dashes to the former anchor would hang there until the next movement, and after
    // leaving the drawing tool for good: `showPreview(null)` would meet an already empty
    // key and take nothing away.
    this.previewKey = null;
    this.clear(this.previewGroup);
  }

  setFlags(flags: Partial<ViewportFlags>): void {
    this.invalidate();
    const showedCoords = this.flags.coords;
    const showedFaces = this.flags.faces;
    this.flags = { ...this.flags, ...flags };
    this.gridGroup.visible = this.flags.grid;
    this.axesGroup.visible = this.flags.axes;
    this.facesGroup.visible = this.flags.faces;
    this.bodyFillGroup.visible = this.flags.faces;
    this.labelsGroup.visible = this.flags.labels;
    if (showedCoords !== this.flags.coords) this.syncPointLabels();
    // The body's highlight changes shape with the fill: with it — the surface, without it — the outline.
    if (showedFaces !== this.flags.faces) {
      this.rebuildFaceHover();
      this.rebuildSegmentSelection();
    }
    this.labelsDirty = true;
    this.applyDashed();
  }

  /**
   * How large the drawing's readable parts are: letters, markers, line widths, arrows.
   *
   * Not a flag: `setFlags` takes booleans, and a size is a step on a scale. Every size
   * is baked into geometry that was built for the old step, so the figure, the scenery
   * and the cues are all rebuilt. The remembered label offsets go with them — an offset
   * chosen for a small chip puts a large one back on its own marker.
   */
  setLabelScale(scale: LabelScale): void {
    this.invalidate();
    if (this.labelScale === scale) return;
    this.labelScale = scale;
    this.drawScale = LABEL_SCALE_STEPS[scale].factor;
    this.applyLabelScale();
    this.labelOffsets = new WeakMap();
    this.rebuildGridAndAxes();
    this.rebuildFigure();
    this.setCues(this.cues);
  }

  /**
   * Perspective or the textbook's parallel projection — a drawing convention saved with the
   * lesson. The switch keeps the frame's reach, so a fitted figure stays fitted, and keeps
   * the teacher's direction, orbit centre and flight: only the rig's distance changes
   * (`projectionSwitchScale`), since the parallel frame is the rig's frame at the centre.
   */
  setProjection(projection: Projection): void {
    this.invalidate();
    if (this.projection === projection) return;
    const scale = projectionSwitchScale(this.camera.fov, this.camera.aspect, this.projection, projection);
    this.projection = projection;
    this.scaleDistance(scale);
    // The eye changes kind, so every hidden line and a round body's outline is worked out
    // again — the outline even with dashing off, which is why this is not left to the loop.
    this.dashedEye = null;
    this.labelsDirty = true;
    this.applyDashed();
  }

  /**
   * The letters are DOM, so their size is a custom property on the label host and the
   * stylesheet does the arithmetic: one property instead of a rule per variant, and the
   * ratios between a vertex name, an axis letter and a step cue stay where they were.
   */
  private applyLabelScale(): void {
    const step = LABEL_SCALE_STEPS[this.labelScale];
    const host = this.labelRenderer.domElement;
    host.dataset.labelScale = this.labelScale;
    host.style.setProperty('--scene-label-scale', String(step.factor));
    host.style.setProperty('--scene-label-veil', String(step.veil));
  }

  /**
   * Steps are revealed that draw farther out than the frame reaches: the frame widens for
   * them, once, and never back. Only an automatic camera is widened (`AutoFrame`): a view the
   * teacher chose, a step's flight or a folded figure stay where they are, so a far copy may
   * then be cut by the canvas — «вписать» (`fitView`) counts the cues on screen.
   */
  widenFor(cues: readonly Cue[]): void {
    this.invalidate();
    const points = cueFramePoints(cues);
    if (points.length === 0) return;
    const before = this.framingSphere().radius;
    const grown = this.framingSphere([...this.widenedPoints, ...points]).radius;
    if (grown <= before * (1 + 1e-6)) return;
    this.widenedPoints = [...this.widenedPoints, ...points];
    const prepared = this.framePreparation.prepare(true, this.framingRadius());
    if (prepared && this.autoFrame.isAutomatic && !this.fold && !this.drag) this.resetView();
  }

  /** Does the camera see some section of the figure closer to edge-on than a face may be shown? */
  private sectionEdgeOn(): boolean {
    const sight = this.camera.position.clone().sub(this.controls.target).normalize();
    return planeNormals(this.figure.sections.map((section) => section.corners))
      .some((normal) => Math.abs(normal[0] * sight.x + normal[1] * sight.y + normal[2] * sight.z) < ISO_READABLE);
  }

  resetView(): void {
    this.invalidate();
    const radius = Math.max(this.framingRadius(), 1);
    this.camera.near = Math.max(0.02, radius / 200);
    this.camera.far = radius * 60;
    this.camera.updateProjectionMatrix();
    this.fittedRadius = this.sceneRadius;
    this.setStandardView('iso', true, true);
  }

  /**
   * The sphere the automatic frame fits: the figure and the cues. Before any step reached past
   * the opening frame it is the figure's own sphere with the near cues inside it. Once steps
   * have widened it, it is centred on the box round the figure and everything they drew, not
   * on the figure: one far construction then costs the room on its own side only, and the
   * figure keeps about a quarter more of the canvas.
   */
  private framingSphere(widened: readonly (readonly [number, number, number])[] = this.widenedPoints): { centre: THREE.Vector3; radius: number } {
    if (widened.length === 0) {
      const centre = this.sceneCentre.clone();
      return { centre, radius: cueFrameRadius(toTriple(centre), this.sceneRadius, this.framingPoints) };
    }
    const box = this.sceneBox.clone();
    for (const point of [...this.framingPoints, ...widened]) box.expandByPoint(new THREE.Vector3(...point));
    const centre = box.getCenter(new THREE.Vector3());
    const { min, max } = this.sceneBox;
    const corners = [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => [x, y, z] as const)));
    // The farthest of the figure's corners and the cue points from that centre.
    const reach = [...corners, ...this.framingPoints, ...widened]
      .reduce((far, point) => Math.max(far, centre.distanceTo(new THREE.Vector3(...point))), 0);
    return { centre, radius: Math.max(reach, 1e-6) };
  }

  /** The distance at which the figure fits the frame entirely with a small margin. */
  private framingRadius(): number {
    return this.framingSphere().radius;
  }

  private fitDistance(radius = this.framingRadius()): number {
    return frameFitDistance(radius, this.camera.fov, this.camera.aspect, this.projection);
  }

  /**
   * The standard views: the isometry and the four looks along an axis.
   *
   * A view along an axis aims a ten-thousandth off that axis rather than exactly at it.
   * Exactly along `Oz` the direction would coincide with `camera.up`, and the orientation
   * of the frame would be undefined — the camera is built by `lookAt`, which returns a
   * degenerate basis on two collinear vectors. The deflection is invisible on screen, and
   * it decides the rotation: the bottom view comes out an exact mirror of the top one
   * instead of a random turn of it.
   */
  setStandardView(view: StandardView, automatic = false, intoDrawers = false): void {
    this.invalidate();
    this.flight = null;
    this.aimAtWholeCanvas();
    if (!automatic) this.framePreparation.chooseView();
    /*
     * The opening frame and the explicit fit (`intoDrawers`) stand the figure in what the
     * overlay drawers leave of the canvas, the way a flat drawing is fitted and a step's
     * flight is aimed (`stripFrame`): on a notebook screen the open task drawer takes a third
     * of the canvas, and a figure fitted to the whole of it had its right third under the
     * panel. The cover is kept as the aim, so a canvas that changes shape is aimed again; a
     * drawer that opens or closes afterwards moves nothing. The standard views the teacher
     * picks keep aiming at the whole canvas, as before.
     */
    const cover = intoDrawers && this.callbacks.fitCover ? this.callbacks.fitCover() : null;
    const strip = cover ? stripFrame(this.camera.fov, this.width, this.height, cover, this.projection) : null;
    if (cover) this.autoFrame.framed(cover); else this.autoFrame.touched();
    if (strip) {
      this.aimCover = this.callbacks.fitCover ?? null;
      this.setScreenShift(strip.shift, strip.shiftY);
    }
    const distance = this.fitDistance() * (strip?.scale ?? 1);
    const directions: Record<StandardView, THREE.Vector3> = {
      // Turned about the vertical when the standard direction leaves a face, or a section, edge-on (`isoView.ts`).
      iso: new THREE.Vector3(...isometricDirection(
        this.figure.faces.map((face) => face.corners),
        this.figure.sections.map((section) => section.corners),
      )),
      top: new THREE.Vector3(0.0001, -0.0001, 1),
      bottom: new THREE.Vector3(0.0001, -0.0001, -1),
      front: new THREE.Vector3(0, -1, 0.0001),
      side: new THREE.Vector3(1, 0.0001, 0.0001),
    };
    const target = this.framingSphere().centre;
    this.camera.position.copy(target).addScaledVector(directions[view], distance);
    this.controls.target.copy(target);
    this.controls.update();
  }

  /**
   * Fly the camera round to look along `direction` — the viewpoint of a solution step
   * («Взглянуть …»).
   *
   * The camera orbits the point it looks at, over `FLIGHT_MS` with a slow start and end
   * (`planFlight`); a reader who asked the system for reduced motion gets the end at once.
   * Where the step looks along a line (`aim`), the centre of the orbit slides onto that line
   * so that it is seen end-on, and the camera draws back just enough to keep the figure as
   * far inside the frame as it was. Like a standard view it is the teacher's choice of
   * camera, so a step revealed afterwards does not refit the frame over it. A gesture on
   * the orbit ends the flight where it stands.
   *
   * `cover` reads what overlay drawers take of the canvas's width, in CSS pixels from each
   * edge. The flight then aims at the middle of the rest (`stripFrame`): the orbit centre is
   * drawn off the canvas middle by the camera's principal point (`screenShift`), and the
   * camera stands farther where the rest is narrower than the frame. A canvas that changes
   * shape afterwards is aimed again by the same reading. The ordinary fit, the standard views
   * and the fold keep aiming at the whole canvas, and put the centre back.
   */
  flyAlong(direction: Vec, options: { up?: Vec | null; aim?: Vec | null; cover?: (() => SideCover) | null } = {}): void {
    this.invalidate();
    this.autoFrame.touched();
    this.framePreparation.chooseView();
    const reducedMotion = typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
    this.aimCover = options.cover ?? null;
    const strip = this.aimCover
      ? stripFrame(this.camera.fov, this.width, this.height, this.aimCover(), this.projection)
      : null;
    const plan = planFlight(
      { position: this.camera.position.toArray(), target: this.controls.target.toArray(), shift: this.screenShift, shiftY: this.screenShiftY },
      direction,
      {
        up: options.up,
        aim: options.aim,
        figure: { centre: this.sceneCentre.toArray(), radius: Math.max(this.sceneRadius, 1e-6) },
        reducedMotion,
        strip,
      },
    );
    this.flight = plan ? { plan, started: performance.now(), reach: 1 } : null;
    if (this.flight) this.advanceFlight(this.flight.started);
  }

  /**
   * Fly to the school view of a face (`frontViewOffset`): the face in front, its top and
   * side neighbours visible, the figure centred. Nothing while the figure is unfolded.
   */
  turnToFace(ids: readonly string[], options: { cover?: (() => SideCover) | null } = {}): void {
    this.invalidate();
    if (this.fold) return;
    const key = [...ids].sort().join('|');
    const face = this.figure.faces.find((candidate) => [...candidate.ids].sort().join('|') === key);
    if (!face) return;
    const centre = centroid(this.figure.points.filter((p) => p.role === 'vertex').map((p) => p.xyz as Vec));
    const normal = outwardNormal(face.corners as Vec[], centre);
    if (!normal) return;
    const current = toTriple(this.camera.position.clone().sub(this.controls.target));
    const offset = frontViewOffset(normal, current);
    if (!offset) return;
    this.flyAlong(scaleVec(offset, -1), { aim: toTriple(this.sceneCentre), cover: options.cover });
  }

  /**
   * Draw the orbit centre `shift` CSS pixels right of and `shiftY` below the canvas middle (`applyScreenShift`).
   * Only a flight beside a drawer sets it; everything that frames the figure anew sets it
   * back to zero.
   */
  private setScreenShift(shift: number, shiftY = 0): void {
    if (shift === this.screenShift && shiftY === this.screenShiftY) return;
    this.screenShift = shift;
    this.screenShiftY = shiftY;
    applyScreenShift(this.camera, shift, this.width, this.height, shiftY);
    this.labelsDirty = true;
  }

  /**
   * A drawer opened or closed by the teacher's own control (`follow`): an untouched automatic frame is made again for what the drawers
   * now leave (the rule lives in `AutoFrame`). A camera the teacher moved, a folded figure and
   * a point being dragged are left alone.
   */
  refitToDrawers(follow = true): void {
    this.invalidate();
    const cover = this.callbacks.fitCover?.();
    if (!cover || this.fold || this.drag || !this.autoFrame.needsRefit(cover)) return;
    // A drawer opened by a press on the drawing: the camera stays under the teacher's hand,
    // and the cover it now has is taken as the one the frame was made for.
    if (!follow) { this.autoFrame.adopt(cover); return; }
    this.resetView();
  }

  /**
   * The canvas changed shape on purpose — the walkthrough card takes its right side or gives it back.
   * An untouched automatic frame is made again once for the new shape; a camera the teacher
   * has moved, a folded figure and a point being dragged are left alone, as for a drawer.
   * Unlike a drawer this cannot ask `AutoFrame.needsRefit`: the cover does not change, the
   * canvas does. The container is measured here, not left to its `ResizeObserver`, so the
   * frame is fitted to the new aspect instead of to the old one and then rescaled.
   */
  refitToLayout(): void {
    this.invalidate();
    this.resize();
    if (this.fold || this.drag || !this.autoFrame.isAutomatic) return;
    this.resetView();
  }

  /** Back to the middle of the whole canvas, where everything but a flight aims. */
  private aimAtWholeCanvas(): void {
    this.aimCover = null;
    this.setScreenShift(0);
  }

  /**
   * One frame of the flight. A container resized in the middle of it keeps the reach it was
   * just given (`keepFrameReach` scales `reach`) instead of being pulled back to the
   * distance the flight had planned.
   */
  private advanceFlight(now: number): void {
    const flight = this.flight;
    if (!flight) return;
    const elapsed = now - flight.started;
    const pose = flight.plan.poseAt(elapsed);
    this.setScreenShift(pose.shift ?? 0, pose.shiftY ?? 0);
    this.controls.target.set(...pose.target);
    this.camera.position.set(...pose.position).sub(this.controls.target).multiplyScalar(flight.reach).add(this.controls.target);
    this.controls.update();
    this.labelsDirty = true;
    this.needsRender = true;
    if (flight.plan.done(elapsed)) this.flight = null;
  }

  // ────────────────────────────── construction ──────────────────────────────

  /**
   * The figure's box together with the bodies — the common source of truth for the camera
   * (`updateBounds`) and for the grid with the axes (`rebuildGridAndAxes`). Previously each of
   * them had its own copy of this computation with its own fallback for the empty scene — they
   * diverged, and a transition to a figure without points and bodies gave either an orbit
   * centre away from the origin or axes one cell long. The empty and boundary cases (the
   * origin inside the box) are decided by `resolveFigureBox` — in numbers, without three.js,
   * and therefore checked by sweeping over figures in
   * `axes.test.ts`.
   */
  private figureBox(): THREE.Box3 {
    const box = new THREE.Box3();
    for (const p of this.figure.points) box.expandByPoint(new THREE.Vector3(...p.xyz));
    // A round body enters the frame whole, not by its one axis: a scene with a single sphere
    // would otherwise have no size at all, and the camera would stand right at its centre.
    for (const body of this.figure.bodies) {
      for (const at of solidExtent(body.solid)) box.expandByPoint(new THREE.Vector3(...at));
    }
    const resolved = resolveFigureBox(
      box.isEmpty() ? null : { min: [box.min.x, box.min.y, box.min.z], max: [box.max.x, box.max.y, box.max.z] },
    );
    return new THREE.Box3(new THREE.Vector3(...resolved.min), new THREE.Vector3(...resolved.max));
  }

  private updateBounds(): void {
    const box = this.figureBox();
    this.sceneBox = box;
    this.sceneCentre = box.getCenter(new THREE.Vector3());
    this.sceneRadius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 1);
  }

  /** The scene's characteristic size — the thickness and the size of arrows and labels depend on it. */
  private get unit(): number {
    return this.sceneRadius;
  }

  private rebuildGridAndAxes(): void {
    // The same box as the camera's (`figureBox`) — round bodies measure the axes on a par with
    // vertices, and an empty scene gives a box symmetric about the origin instead of one
    // degenerate to a point, because of which the axes collapsed to a single cell.
    const box = this.figureBox();
    const size = box.getSize(new THREE.Vector3());
    const span = Math.max(4, Math.ceil(Math.max(size.x, size.y)) + 2);

    // The axis runs from the figure's edge to the figure's edge with a small overshoot: the arrow
    // stands beyond the body, not inside it, and falls in the «fit to view» frame together with
    // its letter. The rule itself lives in `axes.ts` — in numbers, without a scene, and is
    // therefore checked by sweeping over figures.
    const frame: AxisFrame = {
      min: [box.min.x, box.min.y, box.min.z],
      max: [box.max.x, box.max.y, box.max.z],
      centre: [this.sceneCentre.x, this.sceneCentre.y, this.sceneCentre.z],
      radius: this.sceneRadius,
      unit: this.unit,
    };
    const labelGap = this.unit * 0.1;
    const axes: {
      dir: THREE.Vector3;
      color: number;
      label: string;
      tick: THREE.Vector3;
      forward: number;
      backward: number;
      headHeight: number;
    }[] = [
      { dir: new THREE.Vector3(1, 0, 0), color: PALETTE.axisX, label: 'x', tick: new THREE.Vector3(0, 0, 1) },
      { dir: new THREE.Vector3(0, 1, 0), color: PALETTE.axisY, label: 'y', tick: new THREE.Vector3(0, 0, 1) },
      { dir: new THREE.Vector3(0, 0, 1), color: PALETTE.axisZ, label: 'z', tick: new THREE.Vector3(1, 0, 0) },
    ].map((axis, index) => {
      const coordinate = index as 0 | 1 | 2;
      const span = axisSpan(frame, coordinate);
      return { ...axis, ...span, headHeight: axisHeadHeight(frame, coordinate, span.forward, this.drawScale) };
    });

    // While a point is dragged the scene bounds breathe every frame, and a grid with ticks
    // and arrows costs more than everything else together. We rebuild it only when the cell
    // changed, the scale moved noticeably, or an axis grew by half a division.
    const key = `${span}|${this.drawScale}|${axes.map((axis) => `${axis.forward}:${axis.backward}:${axis.headHeight < this.unit * 0.07 * this.drawScale ? axis.headHeight.toFixed(3) : 'full'}`).join(',')}`;
    if (this.gridSpan === span && this.axesKey === key && Math.abs(this.unit / this.gridUnit - 1) < 0.02) return;
    this.gridSpan = span;
    this.gridUnit = this.unit;
    this.axesKey = key;

    this.clear(this.gridGroup);
    this.clear(this.axesGroup);
    this.originLabel = null;

    const grid = new THREE.GridHelper(span * 2, span * 2, PALETTE.grid, PALETTE.grid);
    grid.rotation.x = Math.PI / 2;
    const gridMaterial = grid.material as THREE.LineBasicMaterial;
    gridMaterial.transparent = true;
    gridMaterial.opacity = 0.55;
    this.gridGroup.add(grid);

    for (const axis of axes) {
      const end = axis.dir.clone().multiplyScalar(axis.forward);
      const start = axis.dir.clone().multiplyScalar(-axis.backward);
      // Where an axis runs along the figure's own edge (a cube standing on the origin) it is drawn
      // faint over the stretch the figure occupies, and in full only outside it: the arrow then
      // grows out of the figure's corner instead of making the edge itself read as a vector.
      const index = axis.label === 'x' ? 0 : axis.label === 'y' ? 1 : 2;
      const through = Math.min(axis.forward, Math.max(box.max.getComponent(index), 0));
      if (through > 1e-6 && through < axis.forward) {
        this.axesGroup.add(this.fatLine([start, new THREE.Vector3()], axis.color, 1.7));
        const inside = this.fatLine([new THREE.Vector3(), axis.dir.clone().multiplyScalar(through)], axis.color, 1.4);
        inside.material.transparent = true;
        inside.material.opacity = 0.35;
        this.axesGroup.add(inside);
        this.axesGroup.add(this.fatLine([axis.dir.clone().multiplyScalar(through), end], axis.color, 1.7));
      } else {
        this.axesGroup.add(this.fatLine([start, end], axis.color, 1.7));
      }
      if (axis.headHeight > 0) this.axesGroup.add(this.arrowHead(end, axis.dir, axis.color, axis.headHeight));
      const label = this.label(axis.label, end.clone().addScaledVector(axis.dir, labelGap), 'axis');
      label.element.dataset.axisLabel = axis.label;
      this.axesGroup.add(label);

      // Unit ticks as one geometry — so that the scale is visible but the scene stays light.
      const ticks: number[] = [];
      const half = this.unit * 0.02;
      for (let k = -Math.floor(axis.backward); k <= Math.floor(axis.forward); k += 1) {
        if (k === 0) continue;
        const at = axis.dir.clone().multiplyScalar(k);
        const from = at.clone().addScaledVector(axis.tick, -half);
        const to = at.clone().addScaledVector(axis.tick, half);
        ticks.push(from.x, from.y, from.z, to.x, to.y, to.z);
      }
      const tickGeometry = new THREE.BufferGeometry();
      tickGeometry.setAttribute('position', new THREE.Float32BufferAttribute(ticks, 3));
      this.axesGroup.add(new THREE.LineSegments(tickGeometry, new THREE.LineBasicMaterial({ color: axis.color })));
    }

    this.originLabel = this.label(
      'O',
      new THREE.Vector3(-this.unit * 0.075, -this.unit * 0.075, -this.unit * 0.04),
      'axis',
    );
    this.originLabel.element.dataset.axisLabel = 'O';
    // The origin is read from the back desk together with the vertices, so its label
    // is as dense as theirs — not a faded axis letter.
    this.originLabel.element.classList.add('scene-label--origin');
    this.axesGroup.add(this.originLabel);
    this.syncOriginLabel();
    this.axesGroup.visible = this.flags.axes;
    this.gridGroup.visible = this.flags.grid;

    // The grid and axes are decoration: a drawn segment lying on a coordinate axis must
    // remain visible over it. So they are drawn first and do not write depth.
    for (const group of [this.gridGroup, this.axesGroup]) {
      group.traverse((node) => {
        node.renderOrder = -1;
        const material = (node as Partial<THREE.Mesh>).material;
        if (!material) return;
        for (const single of Array.isArray(material) ? material : [material]) single.depthWrite = false;
      });
    }
  }

  private rebuildFigure(): void {
    this.clear(this.facesGroup);
    this.clear(this.sectionFillGroup);
    this.clear(this.edgesGroup);
    this.clear(this.verticesGroup);
    this.clear(this.pickGroup);
    this.segmentSpans.length = 0;

    for (const face of this.figure.faces) {
      if (face.corners.length < 3) continue;
      const geometry = fanGeometry(face.corners);
      // A filled face takes its own colour and a noticeably denser fill: the point of the
      // fill is «this face», and it must be visible from the back desk.
      const material = new THREE.MeshStandardMaterial({
        color: face.color ?? PALETTE.face,
        transparent: true,
        opacity: face.color === undefined ? 0.2 : 0.45,
        side: THREE.DoubleSide,
        roughness: 0.9,
        metalness: 0,
        depthWrite: false,
      });
      this.facesGroup.add(new THREE.Mesh(geometry, material));

      // Double-sided on purpose: the vertex order of the template's faces is not consistent in
      // one direction, and a single-sided material made some faces invisible to the ray — a click
      // on them hit nothing. Which face is nearer is resolved below, by distance.
      const pickMesh = new THREE.Mesh(
        geometry.clone(),
        new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }),
      );
      pickMesh.userData = { kind: 'face', ids: face.ids, corners: face.corners };
      this.pickGroup.add(pickMesh);
    }

    this.lines.length = 0;
    for (const segment of this.figure.segments) {
      const from = new THREE.Vector3(...segment.a);
      const to = new THREE.Vector3(...segment.b);
      const isDrawn = segment.kind === 'drawn';
      const width = (isDrawn ? 4.4 : 2.4) * (segment.bold ? 1.85 : 1);

      // A vector ends in an arrowhead, so the line does not reach the end. For an edge it
      // does: the edge's end is a vertex where other edges meet, and a shortened line would
      // leave a hole in the wireframe. An edge is drawn whole, and the arrowhead is
      // placed right at the vertex.
      const direction = to.clone().sub(from);
      const head = segment.arrow && direction.lengthSq() > 1e-12
        ? Math.min(this.unit * 0.075 * this.drawScale, direction.length() * 0.28)
        : 0;
      const tip = head > 0 && isDrawn
        ? to.clone().addScaledVector(direction.clone().normalize(), -head * 0.9)
        : to;
      const arrow = head > 0
        ? this.arrowHead(to, direction.clone().normalize(), segment.color, head)
        : null;
      if (arrow) this.edgesGroup.add(arrow);

      // Solid and dashed copies are built at once, and visibility is toggled:
      // a material's `dashed` is a define in the shader, and changing it on every camera
      // turn would mean rebuilding the program several times per revolution.
      const solid = this.fatSegments([[from, tip]], segment.color, width);
      const dashed = this.fatSegments([[from, tip]], segment.color, width, true, false, 1.65);
      this.edgesGroup.add(solid);
      this.edgesGroup.add(dashed);
      this.lines.push({ segment, from: toTriple(from), to: toTriple(tip), solid, dashed, arrow });

      // The extension is drawn dotted beyond both ends — that is how it is drawn on a board,
      // to find an intersection outside the figure. The dotted line can be clicked: the picker
      // is stretched to the same length. The dashes carry the line's own thickness: “Make the
      // line bold” has to make a line bold, not the middle of one.
      const [tail, beyond] = this.lineSpan(segment, from, to);
      if (tail !== from || beyond !== to) {
        this.edgesGroup.add(this.fatLine([tail, from], segment.color, width, true));
        this.edgesGroup.add(this.fatLine([to, beyond], segment.color, width, true));
      }
      this.segmentSpans.push({ id: segment.id, a: toTriple(tail), b: toTriple(beyond) });
    }

    this.clear(this.bodyFillGroup);
    this.clear(this.bodyOutlineGroup);
    this.bodyOutlines.length = 0;
    for (const body of this.figure.bodies) {
      const mesh = solidMesh(body.solid);
      if (mesh) {
        mesh.userData.foldBodyId = body.id;
        this.bodyFillGroup.add(mesh);
        // A separate invisible mesh for the ray: the visible one has depth writing off and
        // transparency on, and the picker needs only the shape.
        const picker = solidPickerMesh(body.solid);
        if (picker) {
          picker.userData = { kind: 'body', id: body.id };
          this.pickGroup.add(picker);
        }
      }
      // The outline — the bases plus the silhouette generators — is drawn as lines over the surface:
      // it is what reads as the drawing, while the translucent mesh only gives the body volume.
      // The pieces themselves are assigned by `applyDashed`, when it is known where one looks from.
      const width = 3.4 * (body.bold ? 1.85 : 1);
      const solid = this.fatSegments([], body.color, width);
      const dashed = this.fatSegments([], body.color, width, true, false, 1.2);
      solid.userData.foldBodyId = body.id;
      dashed.userData.foldBodyId = body.id;
      this.bodyOutlineGroup.add(solid);
      this.bodyOutlineGroup.add(dashed);
      this.bodyOutlines.push({ body, solid, dashed, spans: [] });
    }

    // Section: the outline through the ordinary visibility pipeline plus a translucent fill.
    //
    // The fill deliberately does not obey the «Surface fill» switch. That switch is about the
    // body's opacity, while a section is the teacher's own mark: a wireframe figure with a
    // filled section is exactly how a textbook draws it. What is drawn stays clickable (D-073),
    // so together with the fill its picker stays in place.
    this.sectionLines.length = 0;
    for (const section of this.figure.sections) {
      const width = 3.6 * (section.bold ? 1.85 : 1);
      // A round section arrives as a centre, a normal and a radius — like a face's circle, and
      // for the same reason: a polyline is a way to draw, not what a circle is. It is built here,
      // and the fill is by the same fan as for a polygon.
      const path = section.circle
        ? circlePath(section.circle.center, section.circle.normal, section.circle.radius)
        : null;
      const corners = path ?? section.corners;
      const sides = path
        ? pathSpans(path).map(([a, b]) => ({ a, b }))
        : section.sides;
      for (const side of sides) {
        const from = new THREE.Vector3(...side.a);
        const to = new THREE.Vector3(...side.b);
        if (from.distanceToSquared(to) < 1e-12) continue;
        const solid = this.fatSegments([[from, to]], section.color, width);
        const dashed = this.fatSegments([[from, to]], section.color, width, true, false, 1.65);
        this.edgesGroup.add(solid, dashed);
        this.sectionLines.push({
          from: toTriple(from), to: toTriple(to), solid, dashed,
          ...(section.circle === undefined ? {} : { arc: section.circle }),
        });
        this.pickGroup.add(this.sectionPicker(from, to, section.id));
      }
      if (corners.length >= 3) {
        this.sectionFillGroup.add(new THREE.Mesh(
          fanGeometry(corners),
          new THREE.MeshBasicMaterial({
            color: section.color,
            transparent: true,
            opacity: 0.22,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        ));
        const area = new THREE.Mesh(
          fanGeometry(corners),
          new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }),
        );
        area.userData = { kind: 'section', id: section.id, area: true };
        this.pickGroup.add(area);
      }
    }

    this.circleLines.length = 0;
    for (const circle of this.figure.circles) {
      const path = circlePath(circle.center, circle.normal, circle.radius);
      if (path.length < 3) continue;
      const spans = pathSpans(path);
      const width = 3.4 * (circle.bold ? 1.85 : 1);
      const toPair = ([from, to]: readonly [Vec, Vec]) =>
        [new THREE.Vector3(...from), new THREE.Vector3(...to)] as const;
      const solid = this.fatSegments(spans.map(toPair), circle.color, width);
      const dashed = this.fatSegments(spans.map(toPair), circle.color, width, true, false, 1.2);
      this.edgesGroup.add(solid);
      this.edgesGroup.add(dashed);
      this.circleLines.push({ faceKey: faceKey(circle.faceIds), spans, solid, dashed });
      for (const [from, to] of spans) {
        this.pickGroup.add(this.circlePicker(new THREE.Vector3(...from), new THREE.Vector3(...to), circle.id));
      }
    }

    // The dot and the sphere that takes a click at it keep their ratio: a marker
    // enlarged for the back row that answered only its former, smaller area would be
    // teaching the class to aim beside it.
    const vertexRadius = Math.max(this.unit * 0.017, 0.02) * this.drawScale;
    for (const point of this.figure.points) {
      const position = new THREE.Vector3(...point.xyz);
      const isVertex = point.role === 'vertex';
      const geometry = new THREE.SphereGeometry(isVertex ? vertexRadius : vertexRadius * 0.9, 18, 12);
      const material = new THREE.MeshStandardMaterial({
        color: isVertex ? PALETTE.vertex : PALETTE.aux,
        roughness: 0.5,
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.copy(position);
      this.verticesGroup.add(mesh);

      const picker = new THREE.Mesh(
        new THREE.SphereGeometry(vertexRadius * 2.8, 10, 8),
        new THREE.MeshBasicMaterial({ visible: false }),
      );
      picker.position.copy(position);
      picker.userData = { kind: 'point', id: point.id };
      this.pickGroup.add(picker);
    }

    this.syncPointLabels();
    this.labelsGroup.visible = this.flags.labels;
    this.facesGroup.visible = this.flags.faces;
    this.bodyFillGroup.visible = this.flags.faces;
    this.dashedEye = null;
    this.applyDashed();
    this.rebuildMarkers();
    this.rebuildSegmentSelection();
    this.rebuildSegmentHover();
    this.rebuildSectionHover();
    this.rebuildFaceHover();
    this.rebuildMeasure();
  }

  /**
   * Where the number stands: at the middle of the line, at the centre of the face,
   * lifted off the object away from the centre of the drawing by the same rule that
   * keeps a vertex name off its vertex. It shares `labelsGroup` with those names, so
   * the screen-space layout moves it out of their way and the camera never turns it
   * over: a CSS2D label always faces the viewer.
   */
  private rebuildMeasure(): void {
    const at = this.measureText === null ? null : this.measureAnchor();
    if (!at || this.measureText === null) {
      if (this.measureLabel) {
        this.labelsGroup.remove(this.measureLabel);
        this.measureLabel.element.remove();
        this.measureLabel = null;
        this.labelsDirty = true;
      }
      return;
    }
    if (!this.measureLabel) {
      this.measureLabel = this.label(this.measureText, at, 'measure');
      this.labelsGroup.add(this.measureLabel);
    } else {
      this.measureLabel.element.textContent = this.measureText;
      this.measureLabel.position.copy(at);
    }
    this.labelsDirty = true;
  }

  private measureAnchor(): THREE.Vector3 | null {
    const selection = this.primarySelection;
    this.measureSpan = null;
    if (!selection) return null;
    if (selection.kind === 'face') {
      const chosen = faceKey(selection.ids);
      const face = this.figure.faces.find((candidate) => faceKey(candidate.ids) === chosen);
      if (!face || face.corners.length < 3) return null;
      const at = new THREE.Vector3();
      for (const corner of face.corners) at.add(new THREE.Vector3(...corner));
      at.multiplyScalar(1 / face.corners.length);
      // The centre of a face lies on the face: the same step out of the figure that
      // keeps a vertex name off its vertex lifts the area off the surface it measures.
      const offset = at.clone().sub(this.sceneCentre);
      if (offset.lengthSq() < 1e-9) offset.set(0, 0, 1);
      return at.addScaledVector(offset.normalize(), this.unit * 0.1);
    }
    const segmentId = selection.kind === 'segment'
      ? selection.id
      : selection.kind === 'edge'
        ? `topology-${selection.key}`
        : null;
    if (!segmentId) return null;
    const segment = this.figure.segments.find((candidate) => candidate.id === segmentId);
    if (!segment) return null;
    const from = new THREE.Vector3(...segment.a);
    const to = new THREE.Vector3(...segment.b);
    if (from.distanceToSquared(to) < 1e-12) return null;
    // The anchor does not move the label off the line — the layout does. Across the line
    // is measured on screen, the only place that knows where the line points at this camera.
    this.measureSpan = [from, to];
    return from.clone().add(to).multiplyScalar(0.5);
  }

  /**
   * Where to move a length label: across the line, outwards from the drawing first.
   *
   * A step away from the centre of the figure taken in space does not help a line: the
   * direction that leads outwards may be the one the camera looks along, and then the
   * number keeps lying on the very line it measures. Where the line points on screen is
   * known only at layout time, hence here.
   */
  private measureOffsets(host: DOMRect, element: HTMLElement): [number, number][] {
    const span = this.measureSpan;
    if (!span || host.width <= 0 || host.height <= 0) return [];
    const view = this.view();
    const toScreen = (point: THREE.Vector3): [number, number] => {
      const ndc = point.clone().project(view);
      return [(ndc.x * 0.5 + 0.5) * host.width, (-ndc.y * 0.5 + 0.5) * host.height];
    };
    const [ax, ay] = toScreen(span[0]);
    const [bx, by] = toScreen(span[1]);
    const length = Math.hypot(bx - ax, by - ay);
    // A line pointing at the viewer degenerates to a dot: it has no across.
    if (length < 1) return [];
    const nx = -(by - ay) / length;
    const ny = (bx - ax) / length;
    const outward = nx * ((ax + bx) / 2 - host.width / 2) + ny * ((ay + by) / 2 - host.height / 2) >= 0
      ? 1
      : -1;
    // How far across is «clear of the line»: half the extent of the label itself along
    // that direction, and a couple of pixels more. A short number beside a horizontal
    // edge steps aside by its own height; a long one across a diagonal has to step by
    // most of its width, or a corner of it would still lie on the line.
    const box = element.getBoundingClientRect();
    const gap = (box.width * Math.abs(nx) + box.height * Math.abs(ny)) / 2 + 5 * this.drawScale;
    return [gap, gap + 14 * this.drawScale].flatMap((distance): [number, number][] => [
      [nx * outward * distance, ny * outward * distance],
      [-nx * outward * distance, -ny * outward * distance],
    ]);
  }

  private rebuildSegmentSelection(): void {
    this.clear(this.segmentSelectionGroup);
    for (const selection of this.selectedObjects) this.addObjectSelection(selection);
  }

  private addObjectSelection(selection: SceneObjectSelection): void {
    if (selection.kind === 'point') {
      const point = this.figure.points.find((candidate) => candidate.id === selection.id);
      if (!point) return;
      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(Math.max(this.unit * 0.045, 0.055) * this.drawScale, 20, 14),
        new THREE.MeshBasicMaterial({ color: PALETTE.selection, wireframe: true, depthTest: false }),
      );
      halo.position.set(...point.xyz);
      halo.renderOrder = 12;
      this.segmentSelectionGroup.add(halo);
      return;
    }
    if (selection.kind === 'face') {
      const chosen = faceKey(selection.ids);
      const face = this.figure.faces.find((candidate) => faceKey(candidate.ids) === chosen);
      if (!face || face.corners.length < 3) return;
      const corners = face.corners.map((corner) => new THREE.Vector3(...corner));
      const fill = new THREE.Mesh(
        fanGeometry(face.corners),
        new THREE.MeshBasicMaterial({ color: PALETTE.selection, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthTest: false }),
      );
      fill.renderOrder = 11;
      this.segmentSelectionGroup.add(fill, this.fatLine([...corners, corners[0]], PALETTE.selection, 5, false, true));
      return;
    }
    if (selection.kind === 'circle') {
      const circle = this.figure.circles.find((candidate) => candidate.id === selection.id);
      if (!circle) return;
      const spans = pathSpans(circlePath(circle.center, circle.normal, circle.radius));
      const halo = this.fatSegments(
        spans.map(([from, to]) => [new THREE.Vector3(...from), new THREE.Vector3(...to)] as const),
        PALETTE.selection,
        circle.bold ? 8 : 6.5,
        false,
        true,
      );
      halo.material.opacity = 0.42;
      halo.material.transparent = true;
      this.segmentSelectionGroup.add(halo);
      return;
    }
    if (selection.kind === 'section') {
      // A section has two drawn parts, and the highlight repeats both: the outline and the fill.
      // The fill stays on the drawing when «Surface fill» is off, so the halo
      // returns nothing — it lights exactly what is drawn.
      const section = this.figure.sections.find((candidate) => candidate.id === selection.id);
      if (!section || section.corners.length < 2) return;
      const corners = section.corners.map((corner) => new THREE.Vector3(...corner));
      if (section.corners.length >= 3) {
        const fill = new THREE.Mesh(
          fanGeometry(section.corners),
          new THREE.MeshBasicMaterial({ color: PALETTE.selection, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthTest: false }),
        );
        fill.renderOrder = 11;
        this.segmentSelectionGroup.add(fill);
      }
      // The halo goes round the whole polygon, including a side left to somebody else's
      // line: what is selected is the section, and a gap in its outline would read as a
      // different shape.
      this.segmentSelectionGroup.add(
        this.fatLine([...corners, corners[0]], PALETTE.selection, section.bold ? 8 : 6.5, false, true),
      );
      return;
    }
    if (selection.kind === 'polyhedron') {
      // Every side is lit, exactly as a selected section lights its whole outline.
      for (const side of this.polyhedronSides(selection.id)) {
        const halo = this.fatLine(
          [new THREE.Vector3(...side.a), new THREE.Vector3(...side.b)],
          PALETTE.selection,
          side.bold ? 8 : 6.5,
          false,
          true,
        );
        halo.material.opacity = 0.36;
        halo.material.transparent = true;
        this.segmentSelectionGroup.add(halo);
      }
      return;
    }
    if (selection.kind === 'body') {
      // With the surface fill off there is no surface on the drawing and nothing to highlight:
      // the halo follows the outline — the very one by which a body in wireframe view is also picked.
      if (!this.flags.faces) {
        const halo = this.bodyOutlineHalo(selection.id, PALETTE.selection, 8, 0.5);
        if (halo) this.segmentSelectionGroup.add(halo);
        return;
      }
      const body = this.figure.bodies.find((candidate) => candidate.id === selection.id);
      const mesh = body ? solidMesh(body.solid) : null;
      if (!mesh) return;
      mesh.material = new THREE.MeshBasicMaterial({
        color: PALETTE.selection,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthTest: false,
      });
      mesh.renderOrder = 11;
      this.segmentSelectionGroup.add(mesh);
      return;
    }

    const segmentId = selection.kind === 'segment'
      ? selection.id
      : selection.kind === 'edge'
        ? `topology-${selection.key}`
        : null;
    if (!segmentId) return;
    const segment = this.figure.segments.find((candidate) => candidate.id === segmentId);
    if (!segment) return;
    const from = new THREE.Vector3(...segment.a);
    const to = new THREE.Vector3(...segment.b);
    if (from.distanceToSquared(to) < 1e-12) return;
    // A line is selected, so a line is lit: the halo runs the whole of it, dashes included.
    const [tail, beyond] = this.lineSpan(segment, from, to);
    const halo = this.fatLine([tail, beyond], PALETTE.selection, segment.bold ? 8 : 6.5, false, true);
    halo.material.opacity = 0.36;
    halo.material.transparent = true;
    this.segmentSelectionGroup.add(halo);
  }

  /**
   * The hover halo on a segment is separate from the selection in the inspector and thinner than it,
   * so that «hovered» and «selected» do not read the same when they coincide on one segment.
   */
  private rebuildSegmentHover(): void {
    this.clear(this.segmentHoverGroup);
    const selectedSegments = this.selectedObjects.flatMap((selection) =>
      selection.kind === 'segment'
        ? [selection.id]
        : selection.kind === 'edge'
          ? [`topology-${selection.key}`]
          : []);
    if (!this.hoveredSegmentId || selectedSegments.includes(this.hoveredSegmentId)) return;
    const segment = this.figure.segments.find((candidate) => candidate.id === this.hoveredSegmentId);
    if (!segment) return;
    const from = new THREE.Vector3(...segment.a);
    const to = new THREE.Vector3(...segment.b);
    if (from.distanceToSquared(to) < 1e-12) return;
    // The pointer is on the dashes, so the whole line lights up: the picker covers it all.
    const [tail, beyond] = this.lineSpan(segment, from, to);
    const halo = this.fatLine([tail, beyond], PALETTE.hover, segment.bold ? 6 : 5, false, true);
    halo.material.opacity = 0.4;
    halo.material.transparent = true;
    this.segmentHoverGroup.add(halo);
  }

  /** The section under the cursor — the same pair of parts as for selection, but thinner and paler. */
  private rebuildSectionHover(): void {
    this.clear(this.sectionHoverGroup);
    const selected = this.selectedObjects
      .some((selection) => selection.kind === 'section' && selection.id === this.hoveredSectionId);
    if (!this.hoveredSectionId || selected) return;
    const section = this.figure.sections.find((candidate) => candidate.id === this.hoveredSectionId);
    if (!section || section.corners.length < 2) return;
    const corners = section.corners.map((corner) => new THREE.Vector3(...corner));
    if (section.corners.length >= 3) {
      const fill = new THREE.Mesh(
        fanGeometry(section.corners),
        new THREE.MeshBasicMaterial({ color: PALETTE.hover, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
      );
      this.sectionHoverGroup.add(fill);
    }
    const halo = this.fatLine([...corners, corners[0]], PALETTE.hover, section.bold ? 6 : 5, false, true);
    halo.material.opacity = 0.4;
    halo.material.transparent = true;
    this.sectionHoverGroup.add(halo);
  }

  /**
   * The fill of a face under the cursor. The ordinary fill (`PALETTE.face` at 20% opacity)
   * nearly merges with the scene background by itself — without this, hover was not visible at all.
   */
  private rebuildFaceHover(): void {
    this.clear(this.faceHoverGroup);
    if (this.hoveredFaceKey) {
      const face = this.figure.faces.find((candidate) => faceKey(candidate.ids) === this.hoveredFaceKey);
      if (!face || face.corners.length < 3) return;
      const mesh = new THREE.Mesh(
        fanGeometry(face.corners),
        new THREE.MeshBasicMaterial({
          color: PALETTE.hover,
          transparent: true,
          opacity: 0.3,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      this.faceHoverGroup.add(mesh);
      return;
    }

    if (!this.hoveredBodySurface) return;
    // With no fill, what is drawn under the cursor is the outline, not the surface: so it glows.
    // A separate part of the surface — a base, the lateral surface, a sphere — is not
    // distinguished in the wireframe, because it is not drawn.
    if (!this.flags.faces) {
      const halo = this.bodyOutlineHalo(this.hoveredBodySurface.id, PALETTE.hover, 6, 0.55);
      if (halo) this.faceHoverGroup.add(halo);
      return;
    }
    const body = this.figure.bodies.find((candidate) => candidate.id === this.hoveredBodySurface?.id);
    const mesh = body ? solidSurfaceMesh(body.solid, this.hoveredBodySurface.surface) : null;
    if (!mesh) return;
    mesh.material = new THREE.MeshBasicMaterial({
      color: PALETTE.hover,
      transparent: true,
      opacity: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.faceHoverGroup.add(mesh);
  }

  /**
   * The halo along the outline of a round body — on the same pieces that are drawn now.
   *
   * The outline depends on the camera, so the halo lives exactly as long: `updateBodyOutlines`
   * rebuilds it together with the spans, otherwise pieces from the previous position would remain.
   * Empty spans mean the body has not yet been computed for this camera; there is simply no halo.
   */
  private bodyOutlineHalo(id: string, color: number, width: number, opacity: number): LineSegments2 | null {
    const outline = this.bodyOutlines.find((candidate) => candidate.body.id === id);
    if (!outline || outline.spans.length === 0) return null;
    const halo = this.fatSegments(
      outline.spans.map(([from, to]) => [new THREE.Vector3(...from), new THREE.Vector3(...to)] as const),
      color,
      width * (outline.body.bold ? 1.3 : 1),
      false,
      true,
    );
    halo.material.opacity = opacity;
    halo.material.transparent = true;
    return halo;
  }

  /** The highlight of an unfilled body holds on to the outline and is rebuilt together with it. */
  private refreshBodyOutlineHighlight(): void {
    if (this.flags.faces) return;
    if (this.hoveredBodySurface) this.rebuildFaceHover();
    if (this.selectedObjects.some((selection) => selection.kind === 'body')) this.rebuildSegmentSelection();
  }

  /**
   * What is hidden by the body and what is visible. The rule is shared with the callout drawing
   * (`geometry/visible.ts`), so an edge that is dashed on the drawing does not turn out
   * solid in the scene next to it.
   *
   * Recomputed only when the camera has really moved: for edges the facing of the faces is
   * enough, while arbitrary lines are cut at the occlusion boundaries.
   */
  private applyDashed(): void {
    if (
      this.lines.length === 0
      && this.cueLines.length === 0
      && this.circleLines.length === 0
      && this.sectionLines.length === 0
      && this.bodyOutlines.length === 0
    ) return;

    if (!this.flags.dashed) {
      for (const line of this.lines) {
        this.setLineSegments(line.solid, [[line.from, line.to]]);
        line.dashed.visible = false;
        if (line.arrow) line.arrow.material.opacity = 1;
      }
      for (const line of this.cueLines) {
        this.setLineSegments(line.solid, [[line.from, line.to]]);
        line.dashed.visible = false;
      }
      for (const circle of this.circleLines) {
        this.setLineSegments(circle.solid, circle.spans);
        circle.dashed.visible = false;
      }
      for (const side of this.sectionLines) {
        this.setLineSegments(side.solid, [[side.from, side.to]]);
        side.dashed.visible = false;
      }
      // The body's outline depends on the camera even without dashing: there will be no dotted
      // line, but the outline itself must stay in place, so it is computed by the same code.
      this.updateBodyOutlines(false);
      this.dashedEye = null;
      return;
    }

    const eye = this.eye();
    if (sameEye(this.dashedEye, eye, this.unit * 1e-3)) return;
    this.dashedEye = eye;

    const faces = this.figure.faces.map((face) => ({ ids: face.ids, corners: face.corners as Vec[] }));
    const centre = centroid(this.figure.points.filter((p) => p.role === 'vertex').map((p) => p.xyz as Vec));
    const solids = this.figure.bodies.map((body) => body.solid);
    const scene: Occluders = { faces, centre, solids };
    const front = frontFaces(faces, centre, eye);
    const visible = visibleEdgeKeys(faces, front);

    for (const line of this.lines) {
      const { segment } = line;
      // A polyhedron's own edge is decided by the facing of its faces, but a round body
      // nearby may hide it too — then the edge is cut by the general rule, like a construction.
      if (segment.kind === 'edge' && solids.length === 0) {
        const shown = faces.length === 0 || visible.has(edgeKey(segment.aId, segment.bId));
        this.setLineSegments(line.solid, shown ? [[line.from, line.to]] : []);
        this.setLineSegments(line.dashed, shown ? [] : [[line.from, line.to]]);
      } else {
        const spans = splitByVisibility(scene, eye, line.from, line.to);
        this.setLineSegments(
          line.solid,
          spans.filter((span) => !span.hidden).map((span) => [span.from, span.to]),
        );
        this.setLineSegments(
          line.dashed,
          spans.filter((span) => span.hidden).map((span) => [span.from, span.to]),
        );
      }
      if (line.arrow) line.arrow.material.opacity = occluded(scene, eye, segment.b) ? 0.45 : 1;
    }

    for (const line of this.cueLines) {
      const spans = splitByVisibility(scene, eye, line.from, line.to);
      this.setLineSegments(
        line.solid,
        spans.filter((span) => !span.hidden).map((span) => [span.from, span.to]),
      );
      this.setLineSegments(
        line.dashed,
        spans.filter((span) => span.hidden).map((span) => [span.from, span.to]),
      );
    }

    // A section side is an ordinary line inside the body, and it is cut by the same rule as
    // a drawn segment: the half going behind the far faces becomes dashed.
    for (const side of this.sectionLines) {
      if (side.arc) {
        // A section circle lies on the surface of its own body, so half of it is
        // hidden by the body itself — by the same question that hides the outline of a base.
        // The other bodies are asked by the ordinary rule.
        const arc = side.arc;
        const others = this.figure.bodies
          .filter((body) => body.id !== arc.bodyId)
          .map((body) => body.solid);
        const middle = arcMidpoint(arc.center, arc.radius, side.from, side.to);
        const hidden = hiddenOnOwnSurface(arc.solid, eye, middle)
          || occluded({ faces, centre, solids: others }, eye, middle);
        this.setLineSegments(side.solid, hidden ? [] : [[side.from, side.to]]);
        this.setLineSegments(side.dashed, hidden ? [[side.from, side.to]] : []);
        continue;
      }
      const spans = splitByVisibility(scene, eye, side.from, side.to);
      this.setLineSegments(side.solid, spans.filter((span) => !span.hidden).map((span) => [span.from, span.to]));
      this.setLineSegments(side.dashed, spans.filter((span) => span.hidden).map((span) => [span.from, span.to]));
    }

    // A circle lies entirely in the plane of its face, and on a convex body a front-facing
    // face is visible whole: so the circle is either wholly visible or wholly hidden.
    const frontKeys = new Set(faces.filter((_, index) => front[index]).map((face) => faceKey(face.ids)));
    for (const circle of this.circleLines) {
      const shown = (faces.length === 0 || frontKeys.has(circle.faceKey))
        && !solids.some((solid) => occludedBySolid(solid, eye, circle.spans[0][0]));
      this.setLineSegments(circle.solid, shown ? circle.spans : []);
      this.setLineSegments(circle.dashed, shown ? [] : circle.spans);
    }

    this.updateBodyOutlines(true);
  }

  /**
   * A round body's outline depends on where the camera looks from even when nothing is
   * dashed, so with dashing off the frame loop still recomputes it when the eye moves.
   */
  private followOutlines(): void {
    if (this.bodyOutlines.length === 0) return;
    const eye = this.eye();
    if (sameEye(this.outlineEye, eye, this.unit * 1e-3)) return;
    this.outlineEye = eye;
    this.updateBodyOutlines(false);
  }

  /**
   * The outline of round bodies for the current camera.
   *
   * The silhouette generators are the body's edge, and they are always visible. The base circles
   * are half hidden by the body, and there is no way to split them analytically: the boundary
   * passes where the circle touches the silhouette. So the circle goes as a polyline, and each of
   * its pieces asks the general visibility rule — the same one that cuts an arbitrary segment.
   */
  private updateBodyOutlines(dashed: boolean): void {
    if (this.bodyOutlines.length === 0) return;
    const eye = this.eye();
    const faces = this.figure.faces.map((face) => ({ ids: face.ids, corners: face.corners as Vec[] }));
    const centre = centroid(this.figure.points.filter((p) => p.role === 'vertex').map((p) => p.xyz as Vec));
    const solids = this.figure.bodies.map((body) => body.solid);

    for (const outline of this.bodyOutlines) {
      const own = outline.body.solid;
      const others = solids.filter((solid) => solid !== own);
      const scene: Occluders = { faces, centre, solids: others };
      const visible: [Vec, Vec][] = [];
      const covered: [Vec, Vec][] = [];

      const silhouette = solidSilhouette(own, eye);
      for (const [from, to] of silhouette.segments) visible.push([from, to]);

      const equator = sphereEquator(own, eye);
      const circles = [
        ...solidCircles(own).map((circle) => ({ circle, conceptualOutline: false })),
        ...(equator ? [{ circle: equator, conceptualOutline: false }] : []),
        ...silhouette.circles.map((circle) => ({
          circle,
          // A sphere deliberately shown inside a polyhedron is a mathematical object,
          // not a hidden construction line. Its own outline stays readable through the
          // container; another round solid may still cover it in the ordinary way.
          conceptualOutline: own.kind === 'sphere',
        })),
      ];
      for (const { circle, conceptualOutline } of circles) {
        const path = circlePath(circle.center, circle.normal, circle.radius);
        for (const [from, to] of pathSpans(path)) {
          const middle = arcMidpoint(circle.center, circle.radius, from, to);
          const externallyHidden = conceptualOutline
            ? others.some((solid) => occludedBySolid(solid, eye, middle))
            : occluded(scene, eye, middle);
          const hidden = hiddenOnOwnSurface(own, eye, middle) || externallyHidden;
          (hidden ? covered : visible).push([from, to]);
        }
      }

      this.setLineSegments(outline.solid, dashed ? visible : [...visible, ...covered]);
      this.setLineSegments(outline.dashed, dashed ? covered : []);
      outline.spans = [...visible, ...covered];
    }

    this.refreshBodyOutlineHighlight();
  }

  /**
   * Point labels are updated in place: a label element is DOM, and recreating
   * it on every drag frame costs more than moving it.
   */
  private syncPointLabels(): void {
    const alive = new Set<string>();
    for (const point of this.figure.points) {
      alive.add(point.id);
      const at = new THREE.Vector3(...point.xyz);
      const offset = at.clone().sub(this.sceneCentre);
      if (offset.lengthSq() < 1e-9) offset.set(0, 0, 1);
      at.addScaledVector(offset.normalize(), this.unit * 0.06);

      const variant = point.role === 'vertex' ? 'vertex' : 'aux';
      const existing = this.pointLabels.get(point.id) ?? this.createPointLabel(point.id);
      existing.position.copy(at);
      const className = `scene-label scene-label--${variant}`;
      if (existing.element.className !== className) existing.element.className = className;

      const [nameNode, coordsNode] = existing.element.children as unknown as HTMLElement[];
      if (nameNode.textContent !== point.name) nameNode.textContent = point.name;
      const coords = this.flags.coords ? point.coords : '';
      if (coordsNode.textContent !== coords) coordsNode.textContent = coords;
      coordsNode.hidden = coords === '';
    }

    this.syncOriginLabel();

    for (const [id, label] of this.pointLabels) {
      if (alive.has(id)) continue;
      this.labelsGroup.remove(label);
      label.element.remove();
      this.pointLabels.delete(id);
    }
    this.labelsDirty = true;
  }

  /** A named construction at the origin replaces the axis label while that cue is shown. */
  private syncOriginLabel(): void {
    if (!this.originLabel) return;
    const originOccupied = this.figure.points.some(
      (point) => Math.abs(point.xyz[0]) < 1e-9 && Math.abs(point.xyz[1]) < 1e-9 && Math.abs(point.xyz[2]) < 1e-9,
    ) || this.cues.some(cue => cue.kind === 'point' && !!cue.label
      && radIsZero(cue.at.x) && radIsZero(cue.at.y) && radIsZero(cue.at.z));
    this.originLabel.element.dataset.suppressed = String(originOccupied);
    // Cue labels remain visible when ordinary point labels are switched off, so this
    // cannot depend on the optional screen-space label layout running afterward.
    this.originLabel.element.style.visibility = originOccupied ? 'hidden' : '';
  }

  /** A point's label consists of the name and the coordinates — the latter is shown by a switch. */
  private createPointLabel(id: string): CSS2DObject {
    const element = document.createElement('div');
    element.dataset.pointLabel = id;
    const name = document.createElement('span');
    name.className = 'scene-label__name';
    const coords = document.createElement('span');
    coords.className = 'scene-label__coords';
    coords.hidden = true;
    element.append(name, coords);

    const object = new CSS2DObject(element);
    object.center.set(0.5, 0.5);
    this.pointLabels.set(id, object);
    this.labelsGroup.add(object);
    return object;
  }

  /**
   * Show the figure in an intermediate state between itself and its net.
   * `null` — return to the ordinary view.
   *
   * The path is deliberately separate and lean. The ordinary figure assembly creates anew, on
   * every call, a mesh and a material per face, an invisible picker per face, two thick
   * segments per edge and a sphere per point — no school laptop will sustain that sixty times a
   * second. Folding does not need so much: two geometries for the whole figure whose
   * coordinates are rewritten in place, and labels that only move.
   */
  setFold(state: FoldState | null): void {
    this.invalidate();
    // The fold carries the camera itself and returns it to the frame it recorded.
    if (state && state.t > 0) {
      this.flight = null;
      this.aimAtWholeCanvas();
    }
    if (!state || state.t <= 0) {
      if (this.fold) this.clearFold();
      return;
    }

    if (this.fold?.plan !== state.plan) {
      if (this.fold) this.clearFold(false);
      if (!this.foldCamera) {
        this.foldCamera = {
          position: this.camera.position.clone(),
          target: this.controls.target.clone(),
          near: this.camera.near,
          far: this.camera.far,
        };
      }
      this.buildFold(state);
    }
    this.updateFold(state.t);
    if (!this.foldCameraPrepared) this.prepareFoldCamera();
    this.updateFoldCamera(state.t);

    // While the figure is unfolded, a transformed copy is shown, not the model itself:
    // there is nothing to click or drag, and the solution step's highlight does not apply to it.
    // Unsupported round solids stay as spatial context; cones represented by the plan
    // are replaced by their moving developable copies. A section lives on the faces
    // being unfolded, not beside them like a round body — left in place it would hang
    // over a sheet that has moved out from under it, so it is hidden with the rest of
    // the static drawing rather than kept as spatial context.
    for (const group of [this.facesGroup, this.edgesGroup, this.faceHoverGroup, this.segmentSelectionGroup, this.segmentHoverGroup, this.verticesGroup, this.labelsGroup, this.cuesGroup, this.markersGroup, this.previewGroup, this.sectionFillGroup, this.sectionHoverGroup]) {
      group.visible = false;
    }
    // A net is a planar layout, not the original spatial coordinate system. Leaving
    // the 3D guides under it suggested coordinates the unfolded vertices do not have.
    this.gridGroup.visible = false;
    this.axesGroup.visible = false;
    this.pickGroup.visible = false;
    this.hideFoldBodies();
  }

  private clearFold(restoreView = true): void {
    this.clear(this.foldGroup);
    for (const label of this.foldLabels) this.foldGroup.remove(label);
    this.foldLabels = [];
    this.fold = null;
    this.foldGroup.visible = false;
    this.foldCameraTarget = null;
    this.foldCameraPrepared = false;
    this.foldSheetNormal = null;
    delete this.renderer.domElement.dataset.foldSheetNormalShare;

    this.gridGroup.visible = this.flags.grid;
    this.axesGroup.visible = this.flags.axes;
    this.facesGroup.visible = this.flags.faces;
    this.bodyFillGroup.visible = this.flags.faces;
    this.bodyOutlineGroup.visible = true;
    this.labelsGroup.visible = this.flags.labels;
    for (const group of [this.edgesGroup, this.faceHoverGroup, this.segmentSelectionGroup, this.segmentHoverGroup, this.verticesGroup, this.cuesGroup, this.markersGroup, this.previewGroup, this.sectionFillGroup, this.sectionHoverGroup]) {
      group.visible = true;
    }
    this.pickGroup.visible = true;
    for (const child of [...this.bodyFillGroup.children, ...this.bodyOutlineGroup.children]) {
      child.visible = true;
    }

    if (restoreView && this.foldCamera) {
      this.camera.position.copy(this.foldCamera.position);
      this.controls.target.copy(this.foldCamera.target);
      this.camera.near = this.foldCamera.near;
      this.camera.far = this.foldCamera.far;
      this.camera.updateProjectionMatrix();
      this.controls.update();
      this.labelsDirty = true;
      this.foldCamera = null;
    }
    // The cone outline had been hidden child-by-child. Recompute its solid/dashed split
    // from the restored camera instead of leaving both line copies visible.
    this.dashedEye = null;
    this.applyDashed();
  }

  /** The geometry for folding: buffers are allocated once per figure. */
  private buildFold(state: FoldState): void {
    const { plan } = state;
    const { unfolding, polyhedron: surface } = plan;

    // Faces as fans: n vertices give n − 2 triangles, and they all lie in a row,
    // so one face can be moved knowing only its stretch in the shared buffer.
    const spans: FoldSpan[] = [];
    let vertices = 0;
    const indices: number[] = [];
    for (const [index, face] of unfolding.faces.entries()) {
      const count = face.flat.length;
      spans.push({ face: index, start: vertices, count });
      for (let i = 1; i + 1 < count; i += 1) {
        indices.push(vertices, vertices + i, vertices + i + 1);
      }
      vertices += count;
    }

    const positions = new Float32Array(vertices * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({
        color: PALETTE.face,
        transparent: true,
        opacity: 0.35,
        side: THREE.DoubleSide,
        roughness: 0.9,
        metalness: 0,
      }),
    );
    mesh.frustumCulled = false;

    // The edges of each face as its own pairs. An edge shared by two faces is drawn twice,
    // but they coincide at any degree of opening, so one line is seen.
    const edgePairs: { face: number; a: number; b: number }[] = [];
    for (const [index, face] of unfolding.faces.entries()) {
      for (let i = 0; i < face.flat.length; i += 1) {
        edgePairs.push({ face: index, a: i, b: (i + 1) % face.flat.length });
      }
    }
    const edgePositions = new Float32Array(edgePairs.length * 6);
    const edgeGeometry = new THREE.BufferGeometry();
    edgeGeometry.setAttribute('position', new THREE.BufferAttribute(edgePositions, 3));
    const edges = new THREE.LineSegments(
      edgeGeometry,
      new THREE.LineBasicMaterial({ color: PALETTE.edge }),
    );
    edges.frustumCulled = false;

    const drawnPositions = new Float32Array(surface.segments.length * 6);
    const drawnGeometry = new THREE.BufferGeometry();
    drawnGeometry.setAttribute('position', new THREE.BufferAttribute(drawnPositions, 3));
    const drawn = new THREE.LineSegments(
      drawnGeometry,
      new THREE.LineBasicMaterial({ color: PALETTE.drawn }),
    );
    drawn.frustumCulled = false;

    // A circle travels with its face: the ring is computed once in the net's coordinates,
    // and folding moves its points by the same motion as the face.
    const rings = surface.circles.map((circle) => ({ circle, ring: surfaceCircleRing(circle) }));
    const ringPositions = new Float32Array(rings.reduce((total, item) => total + item.ring.length * 6, 0));
    const ringGeometry = new THREE.BufferGeometry();
    ringGeometry.setAttribute('position', new THREE.BufferAttribute(ringPositions, 3));
    const circles = new THREE.LineSegments(
      ringGeometry,
      new THREE.LineBasicMaterial({ color: PALETTE.drawn }),
    );
    circles.frustumCulled = false;

    this.foldGroup.add(mesh, edges, drawn, circles);

    // A label per «face + point» pair: when unfolded, vertex A is seen three times,
    // and when folding, the three letters converge into one — that is how the motion explains
    // which face goes where.
    for (const mark of surface.marks) {
      const element = document.createElement('div');
      element.className = `scene-label scene-label--${mark.role}`;
      const name = document.createElement('span');
      name.className = 'scene-label__name';
      name.textContent = mark.name;
      element.append(name);
      const label = new CSS2DObject(element);
      label.center.set(0.5, 0.5);
      this.foldGroup.add(label);
      this.foldLabels.push(label);
    }

    const cones = plan.cones.map((component) => this.buildConeFold(component));

    this.fold = {
      plan,
      unfolding,
      surface,
      spans,
      positions,
      edgePairs,
      edgePositions,
      drawnPositions,
      rings,
      ringPositions,
      mesh,
      edges,
      drawn,
      circles,
      cones,
    };
    this.foldGroup.visible = true;
  }

  /** Allocate one deformable side and one rigid base disk for a cone. */
  private buildConeFold(component: ConeFoldComponent): ConeFoldBuffers {
    const sector = component.net.sectors[0];
    if (!sector) throw new Error('A cone fold component requires its sector');

    const source = coneFoldSourcePlacement(component);
    if (!source) throw new Error('A cone fold component requires a non-degenerate source frame');
    const sourceX = new THREE.Vector3(...source.ex);
    const sourceY = new THREE.Vector3(...source.ey);
    const sourceAxis = new THREE.Vector3(...source.ez);
    const sourceRotation = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(sourceX, sourceY, sourceAxis),
    );
    const sourcePosition = new THREE.Vector3(...source.origin);

    const matrix = new THREE.Matrix4().compose(
      sourcePosition,
      sourceRotation,
      new THREE.Vector3(1, 1, 1),
    );

    const aroundSteps = 72;
    const alongSteps = 12;
    const sideSamples: { around: number; along: number }[] = [];
    for (let along = 0; along <= alongSteps; along += 1) {
      for (let around = 0; around <= aroundSteps; around += 1) {
        sideSamples.push({
          around: 2 * Math.PI * around / aroundSteps,
          along: along / alongSteps,
        });
      }
    }
    const sideIndices: number[] = [];
    for (let along = 0; along < alongSteps; along += 1) {
      for (let around = 0; around < aroundSteps; around += 1) {
        const a = along * (aroundSteps + 1) + around;
        const b = a + aroundSteps + 1;
        sideIndices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const sidePositions = new Float32Array(sideSamples.length * 3);
    const sideGeometry = new THREE.BufferGeometry();
    sideGeometry.setAttribute('position', new THREE.BufferAttribute(sidePositions, 3));
    sideGeometry.setIndex(sideIndices);
    const side = new THREE.Mesh(sideGeometry, new THREE.MeshStandardMaterial({
      color: PALETTE.face,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.9,
      metalness: 0,
    }));
    side.frustumCulled = false;

    const outlineSamples: [number, number][] = [];
    for (let around = 0; around < aroundSteps; around += 1) {
      outlineSamples.push(
        [2 * Math.PI * around / aroundSteps, 0],
        [2 * Math.PI * (around + 1) / aroundSteps, 0],
      );
    }
    outlineSamples.push([0, 0], [0, 1], [2 * Math.PI, 0], [2 * Math.PI, 1]);
    const outlinePositions = new Float32Array(outlineSamples.length * 3);
    const outlineGeometry = new THREE.BufferGeometry();
    outlineGeometry.setAttribute('position', new THREE.BufferAttribute(outlinePositions, 3));
    const outline = new THREE.LineSegments(
      outlineGeometry,
      new THREE.LineBasicMaterial({ color: component.color }),
    );
    outline.frustumCulled = false;

    const diskSteps = 72;
    const diskSamples = [{ u: 0, v: 0 }];
    for (let index = 0; index < diskSteps; index += 1) {
      const angle = 2 * Math.PI * index / diskSteps;
      diskSamples.push({ u: Math.cos(angle), v: Math.sin(angle) });
    }
    const diskIndices: number[] = [];
    for (let index = 0; index < diskSteps; index += 1) {
      diskIndices.push(0, index + 1, (index + 1) % diskSteps + 1);
    }
    const diskPositions = new Float32Array(diskSamples.length * 3);
    const diskGeometry = new THREE.BufferGeometry();
    diskGeometry.setAttribute('position', new THREE.BufferAttribute(diskPositions, 3));
    diskGeometry.setIndex(diskIndices);
    const disk = new THREE.Mesh(diskGeometry, new THREE.MeshStandardMaterial({
      color: PALETTE.face,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.9,
      metalness: 0,
    }));
    disk.frustumCulled = false;

    const diskOutlinePositions = new Float32Array(diskSteps * 6);
    const diskOutlineGeometry = new THREE.BufferGeometry();
    diskOutlineGeometry.setAttribute('position', new THREE.BufferAttribute(diskOutlinePositions, 3));
    const diskOutline = new THREE.LineSegments(
      diskOutlineGeometry,
      new THREE.LineBasicMaterial({ color: component.color }),
    );
    diskOutline.frustumCulled = false;

    const segmentPositions = new Float32Array(component.segments.length * 6);
    const segmentGeometry = new THREE.BufferGeometry();
    segmentGeometry.setAttribute('position', new THREE.BufferAttribute(segmentPositions, 3));
    const segments = new THREE.LineSegments(
      segmentGeometry,
      new THREE.LineBasicMaterial({ color: PALETTE.drawn }),
    );
    segments.frustumCulled = false;

    const labels = component.marks.map((mark) => {
      const element = document.createElement('div');
      element.className = `scene-label scene-label--${mark.role}`;
      const name = document.createElement('span');
      name.className = 'scene-label__name';
      name.textContent = mark.name;
      element.append(name);
      const label = new CSS2DObject(element);
      label.center.set(0.5, 0.5);
      this.foldGroup.add(label);
      this.foldLabels.push(label);
      return label;
    });

    this.foldGroup.add(side, outline, disk, diskOutline, segments);
    return {
      component,
      matrix,
      sideSamples,
      sidePositions,
      side,
      outlineSamples,
      outlinePositions,
      outline,
      diskSamples,
      diskPositions,
      disk,
      diskOutlinePositions,
      diskOutline,
      segmentPositions,
      segments,
      labels,
    };
  }

  private hideFoldBodies(): void {
    if (!this.fold) return;
    const ids = new Set(this.fold.plan.cones.map((cone) => cone.id));
    for (const child of [...this.bodyFillGroup.children, ...this.bodyOutlineGroup.children]) {
      if (ids.has(child.userData.foldBodyId as string)) child.visible = false;
    }
  }

  /** Bounds of the final geometry, independent of the current scrubber position. */
  private finalFoldBox(): THREE.Box3 {
    const fold = this.fold;
    const box = new THREE.Box3();
    if (!fold) return box;
    const placements = foldTransforms(fold.unfolding, 1);
    for (const [faceIndex, face] of fold.unfolding.faces.entries()) {
      for (const at of face.flat) box.expandByPoint(new THREE.Vector3(...placeAt(placements[faceIndex], at)));
    }
    for (const cone of fold.cones) {
      for (const sample of cone.sideSamples) {
        const at = coneFoldSidePoint(cone.component, sample.around, sample.along, 1);
        if (at) box.expandByPoint(new THREE.Vector3(...at).applyMatrix4(cone.matrix));
      }
      for (const sample of cone.diskSamples) {
        const at = coneFoldSurfacePoint(cone.component, { surface: 'base', ...sample }, 1);
        if (at) box.expandByPoint(new THREE.Vector3(...at).applyMatrix4(cone.matrix));
      }
    }
    return box;
  }

  private cameraFrameFitsBox(frame: CameraFrame, box: THREE.Box3): boolean {
    if (box.isEmpty()) return true;
    const probe = this.camera.clone();
    probe.position.copy(frame.position);
    probe.near = frame.near;
    probe.far = frame.far;
    probe.lookAt(frame.target);
    probe.updateProjectionMatrix();
    probe.updateMatrixWorld(true);
    // The frame must fit the drawing actually made from it: in parallel projection that is
    // the camera derived from the probe, which keeps the rig's frame at the target for every
    // depth, near and far.
    let seen: THREE.Camera = probe;
    if (this.projection === 'parallel') {
      const derived = this.parallelCamera.clone();
      syncParallelCamera(probe, frame.target, this.parallelReach(frame.target), derived);
      seen = derived;
    }
    const points = [
      [box.min.x, box.min.y, box.min.z], [box.min.x, box.min.y, box.max.z],
      [box.min.x, box.max.y, box.min.z], [box.min.x, box.max.y, box.max.z],
      [box.max.x, box.min.y, box.min.z], [box.max.x, box.min.y, box.max.z],
      [box.max.x, box.max.y, box.min.z], [box.max.x, box.max.y, box.max.z],
    ];
    return points.every((point) => {
      const projected = new THREE.Vector3(...point).project(seen);
      return Number.isFinite(projected.x) && Number.isFinite(projected.y) && Number.isFinite(projected.z)
        && Math.abs(projected.x) <= 0.9 && Math.abs(projected.y) <= 0.9
        && projected.z >= -1 && projected.z <= 1;
    });
  }

  /** Prepare the smallest final camera change; a readable, framed view needs none. */
  private prepareFoldCamera(): void {
    const fold = this.fold;
    const source = this.foldCamera;
    if (!fold || !source) return;
    const box = this.finalFoldBox();
    if (box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const direction = source.position.clone().sub(source.target);
    if (direction.lengthSq() < 1e-12) direction.set(0.95, -1.35, 0.85);
    const placements = foldTransforms(fold.unfolding, 1);
    const root = fold.unfolding.faces.findIndex((face) => face.parent === null);
    const firstConePlacement = fold.plan.cones[0]
      ? coneFoldSourcePlacement(fold.plan.cones[0])
      : null;
    const sheetNormal = root >= 0 && placements[root]
      ? new THREE.Vector3(...placements[root].ez).normalize()
      : firstConePlacement
        ? new THREE.Vector3(...firstConePlacement.ez).normalize()
        : new THREE.Vector3(0, 0, 1);
    this.foldSheetNormal = sheetNormal;
    const readable = readableFoldDirection(
      [direction.x, direction.y, direction.z],
      [sheetNormal.x, sheetNormal.y, sheetNormal.z],
    );
    direction.normalize();
    const adjusted = readable ? new THREE.Vector3(...readable) : direction.clone();
    const alreadyReadable = Math.abs(direction.dot(sheetNormal)) >= FOLD_VIEW_MIN_NORMAL_SHARE - 1e-9;
    if (alreadyReadable && this.cameraFrameFitsBox(source, box)) {
      this.foldCameraTarget = null;
      this.foldCameraPrepared = true;
      return;
    }

    // First try only the required tilt around the existing target and at the existing
    // distance. It changes less than recentering and refitting the whole drawing.
    const distance = source.position.distanceTo(source.target);
    const tilted: CameraFrame = {
      position: source.target.clone().addScaledVector(adjusted, distance),
      target: source.target.clone(),
      near: source.near,
      far: source.far,
    };
    if (this.cameraFrameFitsBox(tilted, box)) {
      this.foldCameraTarget = tilted;
      this.foldCameraPrepared = true;
      return;
    }

    const radius = Math.max(sphere.radius, 1);
    this.foldCameraTarget = {
      position: sphere.center.clone().addScaledVector(adjusted, this.fitDistance(radius)),
      target: sphere.center.clone(),
      near: Math.max(0.02, radius / 200),
      far: radius * 60,
    };
    this.foldCameraPrepared = true;
  }

  private applyCameraFrame(frame: CameraFrame): void {
    this.camera.position.copy(frame.position);
    this.controls.target.copy(frame.target);
    this.camera.near = frame.near;
    this.camera.far = frame.far;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.labelsDirty = true;
  }

  /** Blend the optional correction late, with zero velocity at the final frame. */
  private updateFoldCamera(t: number): void {
    const source = this.foldCamera;
    if (!source) return;
    const target = this.foldCameraTarget;
    if (target) {
      const share = Math.max(0, Math.min(1, (t - 0.75) / 0.25));
      const eased = share ** 3 * (share * (share * 6 - 15) + 10);
      this.applyCameraFrame({
        position: source.position.clone().lerp(target.position, eased),
        target: source.target.clone().lerp(target.target, eased),
        near: source.near + (target.near - source.near) * eased,
        far: source.far + (target.far - source.far) * eased,
      });
    }
    if (t >= 1 - 1e-6 && this.foldSheetNormal) {
      const direction = this.camera.position.clone().sub(this.controls.target).normalize();
      this.renderer.domElement.dataset.foldSheetNormalShare = Math.abs(direction.dot(this.foldSheetNormal)).toFixed(6);
    }
  }

  /** The explicit fit command applies the already prepared final frame immediately. */
  private fitFoldView(): void {
    if (!this.foldCameraPrepared) this.prepareFoldCamera();
    if (this.foldCameraTarget) this.applyCameraFrame(this.foldCameraTarget);
  }

  /** Recomputing the coordinates for a new degree of opening — without a single memory allocation. */
  private updateFold(t: number): void {
    const fold = this.fold;
    if (!fold) return;
    if (t < 1 - 1e-6) {
      delete this.renderer.domElement.dataset.foldSheetNormalShare;
    }
    const placements = foldTransforms(fold.unfolding, t);

    for (const span of fold.spans) {
      const face = fold.unfolding.faces[span.face];
      for (let i = 0; i < span.count; i += 1) {
        const [x, y, z] = placeAt(placements[span.face], face.flat[i]);
        const at = (span.start + i) * 3;
        fold.positions[at] = x;
        fold.positions[at + 1] = y;
        fold.positions[at + 2] = z;
      }
    }
    fold.mesh.geometry.attributes.position.needsUpdate = true;
    fold.mesh.geometry.computeVertexNormals();

    for (const [index, pair] of fold.edgePairs.entries()) {
      const face = fold.unfolding.faces[pair.face];
      const from = placeAt(placements[pair.face], face.flat[pair.a]);
      const to = placeAt(placements[pair.face], face.flat[pair.b]);
      fold.edgePositions.set(from, index * 6);
      fold.edgePositions.set(to, index * 6 + 3);
    }
    fold.edges.geometry.attributes.position.needsUpdate = true;

    for (const [index, segment] of fold.surface.segments.entries()) {
      fold.drawnPositions.set(placeAt(placements[segment.face], segment.a), index * 6);
      fold.drawnPositions.set(placeAt(placements[segment.face], segment.b), index * 6 + 3);
    }
    fold.drawn.geometry.attributes.position.needsUpdate = true;

    let ringAt = 0;
    for (const { circle, ring } of fold.rings) {
      for (let index = 0; index < ring.length; index += 1) {
        fold.ringPositions.set(placeAt(placements[circle.face], ring[index]), ringAt);
        fold.ringPositions.set(placeAt(placements[circle.face], ring[(index + 1) % ring.length]), ringAt + 3);
        ringAt += 6;
      }
    }
    fold.circles.geometry.attributes.position.needsUpdate = true;

    for (const [index, mark] of fold.surface.marks.entries()) {
      const label = this.foldLabels[index];
      if (!label) continue;
      const [x, y, z] = placeAt(placements[mark.face], mark.at);
      label.position.set(x, y, z);
      label.visible = this.flags.labels;
    }

    const local = new THREE.Vector3();
    const world = new THREE.Vector3();
    const write = (target: Float32Array, offset: number, point: Vec | null, matrix: THREE.Matrix4): void => {
      if (!point) return;
      local.set(...point);
      world.copy(local).applyMatrix4(matrix);
      target[offset] = world.x;
      target[offset + 1] = world.y;
      target[offset + 2] = world.z;
    };

    for (const cone of fold.cones) {
      for (const [index, sample] of cone.sideSamples.entries()) {
        write(
          cone.sidePositions,
          index * 3,
          coneFoldSidePoint(cone.component, sample.around, sample.along, t),
          cone.matrix,
        );
      }
      cone.side.geometry.attributes.position.needsUpdate = true;
      cone.side.geometry.computeVertexNormals();

      for (const [index, sample] of cone.outlineSamples.entries()) {
        write(
          cone.outlinePositions,
          index * 3,
          coneFoldSidePoint(cone.component, sample[0], sample[1], t),
          cone.matrix,
        );
      }
      cone.outline.geometry.attributes.position.needsUpdate = true;

      for (const [index, sample] of cone.diskSamples.entries()) {
        write(
          cone.diskPositions,
          index * 3,
          coneFoldSurfacePoint(cone.component, { surface: 'base', ...sample }, t),
          cone.matrix,
        );
      }
      cone.disk.geometry.attributes.position.needsUpdate = true;
      cone.disk.geometry.computeVertexNormals();

      for (let index = 0; index < cone.diskSamples.length - 1; index += 1) {
        const current = cone.diskSamples[index + 1];
        const next = cone.diskSamples[(index + 1) % (cone.diskSamples.length - 1) + 1];
        write(
          cone.diskOutlinePositions,
          index * 6,
          coneFoldSurfacePoint(cone.component, { surface: 'base', ...current }, t),
          cone.matrix,
        );
        write(
          cone.diskOutlinePositions,
          index * 6 + 3,
          coneFoldSurfacePoint(cone.component, { surface: 'base', ...next }, t),
          cone.matrix,
        );
      }
      cone.diskOutline.geometry.attributes.position.needsUpdate = true;

      for (const [index, segment] of cone.component.segments.entries()) {
        write(
          cone.segmentPositions,
          index * 6,
          coneFoldSurfacePoint(cone.component, segment.first, t),
          cone.matrix,
        );
        write(
          cone.segmentPositions,
          index * 6 + 3,
          coneFoldSurfacePoint(cone.component, segment.second, t),
          cone.matrix,
        );
      }
      cone.segments.geometry.attributes.position.needsUpdate = true;

      for (const [index, mark] of cone.component.marks.entries()) {
        const at = coneFoldSurfacePoint(cone.component, mark.position, t);
        const label = cone.labels[index];
        if (!at || !label) continue;
        local.set(...at).applyMatrix4(cone.matrix);
        label.position.copy(local);
        label.visible = this.flags.labels;
      }
    }
    this.hideFoldBodies();
  }


  setPracticeTarget(target: PracticeTarget | null): void {
    this.invalidate();
    if (practiceKey(this.practiceTarget) === practiceKey(target)) return;
    this.practiceTarget = target;
    if (target && !this.practiceMarker) {
      this.practiceMarker = document.createElement('div');
      this.practiceMarker.className = 'practice-point-target';
      this.practiceMarker.setAttribute('aria-hidden', 'true');
      // Beside the label layer rather than inside it: the labels are a layer of their own
      // and everything in it stays under the strips that float over the drawing. The one
      // mark that may never be hidden is the one saying where to press — a request asking
      // for the top edge of a box stands exactly over that edge.
      this.container.appendChild(this.practiceMarker);
    }
    if (this.practiceMarker) this.practiceMarker.hidden = !target;
    if (!target) this.focusPoint(null);
    this.rebuildMarkers();
    this.showPreview(null);
  }

  private rebuildMarkers(): void {
    this.clear(this.markersGroup);
    const radius = Math.max(this.unit * 0.032, 0.035) * this.drawScale;
    const add = (id: string, color: number, opacity: number, order: number, scale = 1, matchTouchZone = false) => {
      const point = this.figure.points.find((p) => p.id === id);
      if (!point) return;
      const drawn = matchTouchZone
        ? Math.max(radius * scale, this.screenRadiusInWorld(new THREE.Vector3(...point.xyz), pickRadiusPx('touch')))
        : radius * scale;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(drawn, 20, 14),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
      );
      mesh.position.set(...point.xyz);
      // The drag halo is the largest: without an explicit order it would cover the narrower
      // selection and hover halos placed later in the same frame.
      mesh.renderOrder = order;
      this.markersGroup.add(mesh);
    };
    // An interactive board has no cursor, so in drag mode it shows without hover
    // which points can be grabbed at all. Under a finger the halo is drawn out to the real
    // hit zone: promising less than is picked up teaches the user to aim wrong.
    if (this.dragEnabled) {
      for (const id of this.draggable.keys()) add(id, PALETTE.draggable, 0.34, 1, 2.4, this.coarse);
    }
    const asked = this.practiceTarget;
    if (asked?.kind === 'point') add(asked.id, PALETTE.practice, 0.55, 4, 1.6, this.coarse);
    // A lesson step that waits for a line lights the whole line: a teacher aims at the
    // line itself, and the ring over its middle only says where the press is easiest.
    if (asked?.kind === 'line') {
      const from = this.positionOf(asked.a);
      const to = this.positionOf(asked.b);
      if (from && to) this.markersGroup.add(this.fatLine([from, to], PALETTE.practice, 7, false, true));
    }
    for (const id of this.selectedIds) add(id, PALETTE.selection, 0.4, 2);
    if (this.hoveredId && !this.selectedIds.includes(this.hoveredId)) add(this.hoveredId, PALETTE.hover, 0.45, 3);
  }

  // ──────────────────────────────── hints ────────────────────────────────

  /**
   * Whether this point already carries such a label.
   *
   * A step's hint names a vertex that is labelled on the drawing from the very start:
   * a second letter in the same place must not appear — it reads as two different points.
   * The hint's own label stays for everything that is not yet on the drawing: the midpoint
   * of an unnamed segment, the centre of a section, the result of a construction.
   */
  private alreadyNamed(text: string, at: THREE.Vector3): boolean {
    if (!this.flags.labels) return false;
    const near = Math.max(this.unit * 0.02, 0.02) ** 2;
    return this.figure.points.some(
      (point) => point.name === text && at.distanceToSquared(new THREE.Vector3(...point.xyz)) <= near,
    );
  }

  private addCue(cue: Cue): void {
    const color = PALETTE.cue[cue.color];
    switch (cue.kind) {
      case 'body': {
        const body = this.figure.bodies.find((candidate) => candidate.id === cue.id);
        if (!body) break;
        const mesh = solidMesh(body.solid);
        if (!mesh) break;
        mesh.material = new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.3,
          side: THREE.DoubleSide,
          depthTest: false,
          depthWrite: false,
        });
        mesh.renderOrder = 10;
        this.cuesGroup.add(mesh);
        break;
      }
      case 'point': {
        const at = toVector(cue.at);
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(Math.max(this.unit * 0.024, 0.028) * this.drawScale, 20, 14),
          new THREE.MeshStandardMaterial({ color, roughness: 0.4, depthTest: false }),
        );
        mesh.position.copy(at);
        mesh.renderOrder = 11;
        this.cuesGroup.add(mesh);
        if (cue.label && !this.alreadyNamed(cue.label, at)) {
          this.cuesGroup.add(this.label(cue.label, at, 'cue', cue.color));
        }
        break;
      }
      case 'circle': {
        // The section disc: the same polyline as for a face's circle, but over everything —
        // it is the result of the solution, and the body it cuts must not hide it.
        const radius = Math.sqrt(Math.max(0, radToNumber(cue.radiusSq)));
        const path = circlePath(vApprox(cue.center), vApprox(cue.normal), radius);
        if (path.length >= 3) {
          const spans = pathSpans(path).map(([from, to]) =>
            [new THREE.Vector3(...from), new THREE.Vector3(...to)] as const);
          this.cuesGroup.add(this.fatSegments(spans, color, 3.6, false, true));
        }
        if (cue.label) this.cuesGroup.add(this.label(cue.label, toVector(cue.center), 'cue', cue.color));
        break;
      }
      case 'segment': {
        const from = toVector(cue.from);
        const to = toVector(cue.to);
        this.cuesGroup.add(this.fatLine([from, to], color, 3.6, cue.dashed, true));
        if (cue.label) {
          this.cuesGroup.add(this.label(cue.label, from.clone().add(to).multiplyScalar(0.5), 'cue', cue.color));
        }
        break;
      }
      case 'vector': {
        const from = toVector(cue.from);
        const to = toVector(cue.to);
        const direction = to.clone().sub(from);
        if (direction.lengthSq() < 1e-12) break;
        const head = Math.min(this.unit * 0.08 * this.drawScale, direction.length() * 0.3);
        const unit = direction.clone().normalize();
        this.cuesGroup.add(this.fatLine([from, to.clone().addScaledVector(unit, -head * 0.9)], color, 3.6, false, true));
        this.cuesGroup.add(this.arrowHead(to, unit, color, head, true));
        if (cue.label) {
          this.cuesGroup.add(this.label(cue.label, from.clone().addScaledVector(direction, 0.55), 'cue', cue.color));
        }
        break;
      }
      case 'line': {
        const through = toVector(cue.through);
        const direction = toVector(cue.direction);
        if (direction.lengthSq() < 1e-12) break;
        direction.normalize().multiplyScalar(this.sceneRadius * 2.2);
        this.cuesGroup.add(
          this.fatLine([through.clone().sub(direction), through.clone().add(direction)], color, 3, true, true),
        );
        if (cue.label) {
          this.cuesGroup.add(
            this.label(cue.label, through.clone().addScaledVector(direction, 0.5), 'cue', cue.color),
          );
        }
        break;
      }
      case 'plane': {
        const normal = toVector(cue.plane.normal).normalize();
        const origin = toVector(cue.plane.point);
        const centre = projectOnPlane(this.sceneCentre, origin, normal);
        const { u, w } = basisFor(normal);
        const size = this.sceneRadius * 1.3;
        const corners = [
          centre.clone().addScaledVector(u, size).addScaledVector(w, size),
          centre.clone().addScaledVector(u, -size).addScaledVector(w, size),
          centre.clone().addScaledVector(u, -size).addScaledVector(w, -size),
          centre.clone().addScaledVector(u, size).addScaledVector(w, -size),
        ];
        this.cuesGroup.add(
          new THREE.Mesh(
            fanGeometry(corners.map(toTriple)),
            new THREE.MeshBasicMaterial({
              color,
              transparent: true,
              opacity: 0.12,
              side: THREE.DoubleSide,
              depthWrite: false,
            }),
          ),
        );
        this.cuesGroup.add(this.fatLine([...corners, corners[0]], color, 1.6, true));
        if (cue.outline && cue.outline.length >= 3) {
          const outline = cue.outline.map(toVector);
          this.cuesGroup.add(this.fatLine([...outline, outline[0]], color, 3, false, true));
        }
        if (cue.label) this.cuesGroup.add(this.label(cue.label, corners[0], 'cue', cue.color));
        break;
      }
      case 'polygon': {
        const points = cue.points.map(toVector);
        if (points.length < 2) break;
        for (let index = 0; index < points.length; index += 1) {
          const from = points[index];
          const to = points[(index + 1) % points.length];
          const solid = this.fatSegments([[from, to]], color, 3.4, false, true);
          const dashed = this.fatSegments([[from, to]], color, 3.4, true, true, 1.65);
          this.cuesGroup.add(solid, dashed);
          this.cueLines.push({
            from: toTriple(from),
            to: toTriple(to),
            solid,
            dashed,
          });
        }
        if (cue.filled && points.length >= 3) {
          this.cuesGroup.add(
            new THREE.Mesh(
              fanGeometry(points.map(toTriple)),
              new THREE.MeshBasicMaterial({
                color,
                transparent: true,
                opacity: 0.22,
                side: THREE.DoubleSide,
                depthWrite: false,
              }),
            ),
          );
        }
        if (cue.label) {
          const centre = points
            .reduce((acc, p) => acc.add(p), new THREE.Vector3())
            .multiplyScalar(1 / points.length);
          this.cuesGroup.add(this.label(cue.label, centre, 'cue', cue.color));
        }
        break;
      }
      case 'angle':
        this.addAngleCue(cue, color);
        break;
      default:
        break;
    }
  }

  private addAngleCue(cue: Extract<Cue, { kind: 'angle' }>, color: number): void {
    const at = toVector(cue.at);
    const first = toVector(cue.toward1).sub(at);
    const second = toVector(cue.toward2).sub(at);
    if (first.lengthSq() < 1e-12 || second.lengthSq() < 1e-12) return;

    const radius = Math.min(first.length(), second.length(), this.sceneRadius) * 0.32;
    const d1 = first.clone().normalize();
    const d2 = second.clone().normalize();
    const cos = THREE.MathUtils.clamp(d1.dot(d2), -1, 1);
    const axis = new THREE.Vector3().crossVectors(d1, d2);
    if (axis.lengthSq() < 1e-14) return;
    axis.normalize();

    if (Math.abs(cos) < 1e-9) {
      // A right angle is customarily marked with a square corner, not an arc.
      const size = radius * 0.75;
      const corner1 = at.clone().addScaledVector(d1, size);
      const corner2 = at.clone().addScaledVector(d2, size);
      const opposite = at.clone().addScaledVector(d1, size).addScaledVector(d2, size);
      this.cuesGroup.add(this.fatLine([corner1, opposite, corner2], color, 2.6, false, true));
      if (cue.label) this.cuesGroup.add(this.label(cue.label, opposite, 'cue', cue.color));
      return;
    }

    const angle = Math.acos(cos);
    const steps = 40;
    const arc: THREE.Vector3[] = [];
    for (let i = 0; i <= steps; i += 1) {
      const rotated = d1.clone().applyAxisAngle(axis, (angle * i) / steps);
      arc.push(at.clone().addScaledVector(rotated, radius));
    }
    this.cuesGroup.add(this.fatLine(arc, color, 2.8, false, true));

    const positions: number[] = [];
    for (let i = 0; i + 1 < arc.length; i += 1) {
      positions.push(at.x, at.y, at.z, arc[i].x, arc[i].y, arc[i].z, arc[i + 1].x, arc[i + 1].y, arc[i + 1].z);
    }
    const sector = new THREE.BufferGeometry();
    sector.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    sector.computeVertexNormals();
    this.cuesGroup.add(
      new THREE.Mesh(
        sector,
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.2,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      ),
    );

    if (cue.label) {
      const middle = arc[Math.floor(arc.length / 2)];
      const outward = middle.clone().sub(at).normalize().multiplyScalar(radius * 0.5);
      this.cuesGroup.add(this.label(cue.label, middle.clone().add(outward), 'cue', cue.color));
    }
  }

  // ──────────────────────────── building blocks ────────────────────────────

  /**
   * A thick line. The solution's hints are drawn over the figure (onTop):
   * otherwise a vector coinciding with an already constructed segment sinks under it.
   */
  private fatLine(
    points: THREE.Vector3[],
    color: number,
    width: number,
    dashed = false,
    onTop = false,
    dashScale = 1,
  ): Line2 {
    const geometry = new LineGeometry();
    geometry.setPositions(points.flatMap((p) => [p.x, p.y, p.z]));
    const material = new LineMaterial({
      color,
      // Every caller passes the width the drawing is designed at; the step that makes
      // the drawing readable from the back row is applied once, here, so a bold line
      // stays exactly as much bolder than a plain one as it was.
      linewidth: width * this.drawScale,
      dashed,
      dashSize: this.unit * 0.055 * dashScale,
      gapSize: this.unit * 0.035 * dashScale,
      depthTest: !onTop,
    });
    material.resolution.set(this.width, this.height);
    const line = new Line2(geometry, material);
    if (dashed) line.computeLineDistances();
    if (onTop) line.renderOrder = 10;
    this.lineMaterials.add(material);
    return line;
  }

  /** A set of independent thick segments with one material. */
  private fatSegments(
    spans: readonly (readonly [THREE.Vector3, THREE.Vector3])[],
    color: number,
    width: number,
    dashed = false,
    onTop = false,
    dashScale = 1,
  ): LineSegments2 {
    const geometry = new LineSegmentsGeometry();
    geometry.setPositions(spans.flatMap(([from, to]) => [from.x, from.y, from.z, to.x, to.y, to.z]));
    const material = new LineMaterial({
      color,
      /** The drawing's step, applied once — see `fatLine`. */
      linewidth: width * this.drawScale,
      dashed,
      dashSize: this.unit * 0.055 * dashScale,
      gapSize: this.unit * 0.035 * dashScale,
      depthTest: !onTop,
    });
    material.resolution.set(this.width, this.height);
    const line = new LineSegments2(geometry, material);
    if (dashed) line.computeLineDistances();
    if (onTop) line.renderOrder = 10;
    this.lineMaterials.add(material);
    return line;
  }

  /** Updates the line's visible pieces after a camera rotation. */
  private setLineSegments(
    line: LineSegments2,
    spans: readonly (readonly [Vec, Vec])[],
  ): void {
    if (spans.length === 0) {
      line.visible = false;
      return;
    }
    /*
     * A fat line whose number of pieces changes needs a geometry of its own for each number.
     * three.js records how many instances a geometry may draw the first time it is drawn
     * (`_maxInstanceCount`) and never raises it, so a line first drawn with 48 pieces and later
     * given 96 draws 48: a hidden base circle of a cylinder, seen along its axis after an
     * isometric view had hidden half of it, came out as half a circle with a stray stub. The
     * old geometry is released with the replacement.
     */
    if (line.geometry.instanceCount !== spans.length) {
      const old = line.geometry;
      line.geometry = new LineSegmentsGeometry();
      old.dispose();
    }
    line.geometry.setPositions(spans.flatMap(([from, to]) => [...from, ...to]));
    line.visible = true;
    if (line.material.dashed) line.computeLineDistances();
  }

  private arrowHead(
    tip: THREE.Vector3,
    direction: THREE.Vector3,
    color: number,
    height: number,
    onTop = false,
  ): THREE.Mesh<THREE.ConeGeometry, THREE.MeshStandardMaterial> {
    const mesh = new THREE.Mesh(
      new THREE.ConeGeometry(height * 0.38, height, 20),
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.45,
        depthTest: !onTop,
        transparent: true,
      }),
    );
    if (onTop) mesh.renderOrder = 11;
    const unit = direction.clone().normalize();
    mesh.position.copy(tip).addScaledVector(unit, -height / 2);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), unit);
    return mesh;
  }

  private label(text: string, position: THREE.Vector3, variant: string, colorKey?: string): CSS2DObject {
    const element = document.createElement('div');
    element.className = `scene-label scene-label--${variant}${colorKey ? ` scene-label--cue-${colorKey}` : ''}`;
    element.textContent = text;
    const object = new CSS2DObject(element);
    object.position.copy(position);
    object.center.set(0.5, 0.5);
    return object;
  }

  /**
   * Places labels in screen coordinates. Vertices outrank auxiliary points, solution
   * cues move around both, and axes yield to all mathematical labels. If a long
   * coordinate row does not fit, only that row is removed; the point name remains.
   */
  private layoutLabels(): void {
    if (!this.labelsDirty) return;
    // Cleared even with the labels switched off: while the flag stands, the frame counts
    // as unfinished and the loop never comes to rest. `setFlags` sets it again when the
    // labels are switched back on.
    this.labelsDirty = false;
    if (!this.flags.labels) return;

    const host = this.labelRenderer.domElement.getBoundingClientRect();
    if (host.width <= 0 || host.height <= 0) return;
    /**
     * Every number below is a distance on screen, tuned for the chip this layout was
     * written against. A larger chip needs them all larger in the same proportion, or
     * an enlarged label would sit on the very marker the offset exists to clear. The
     * inset from the edge of the canvas is the exception: a margin is a margin at any
     * size.
     */
    const step = this.drawScale;
    const occupied: DOMRect[] = [];
    const pointEntries = this.figure.points
      .map((point) => ({ point, label: this.pointLabels.get(point.id) }))
      .filter((entry): entry is { point: RenderPoint; label: CSS2DObject } => entry.label !== undefined)
      .sort((a, b) => Number(a.point.role !== 'vertex') - Number(b.point.role !== 'vertex'));

    // Leave a six-pixel reading gap, including around point names under step cues.
    const gap = 6 * step;
    const overlaps = (box: DOMRect): boolean => occupied.some((other) => (
      box.left < other.right + gap
      && box.right + gap > other.left
      && box.top < other.bottom + gap
      && box.bottom + gap > other.top
    ));
    const inside = (box: DOMRect): boolean => (
      box.left >= host.left + 4
      && box.right <= host.right - 4
      && box.top >= host.top + 4
      && box.bottom <= host.bottom - 4
    );
    const candidates = (box: DOMRect): [number, number][] => {
      const dx = Math.sign(box.left + box.width / 2 - (host.left + host.width / 2)) || 1;
      const dy = Math.sign(box.top + box.height / 2 - (host.top + host.height / 2)) || -1;
      return ([
        [dx * 7, dy * 5],
        [dx * 15, dy * 11],
        [-dy * 17, dx * 13],
        [dy * 17, -dx * 13],
        [dx * 24, dy * 18],
      ] as [number, number][]).map(([x, y]): [number, number] => [x * step, y * step]);
    };
    const extendedOffsets: [number,number][] = [];
    // Search complete concentric rings: looking nearly along a height can project
    // its midpoint and both endpoints into the same small screen region.
    for(const ring of [28,40,52,64,80])for(let i=0;i<16;i++){
      const radius=ring*step,angle=i*Math.PI/8;
      extendedOffsets.push([Math.round(radius*Math.cos(angle)),Math.round(radius*Math.sin(angle))]);
    }
    // Beyond this the label has left its marker and needs a line back to it.
    const displaced=28*step;
    const remember = (element:HTMLElement,offset:[number,number],box:DOMRect):void => {
      this.labelOffsets.set(element,offset);
      const [x,y]=offset,distance=Math.hypot(x,y);
      element.classList.toggle('scene-label--displaced',distance>displaced);
      if(distance<=displaced)return;
      const ux=-x/distance,uy=-y/distance;
      const edge=Math.min(Math.abs(ux)>1e-6?box.width/2/Math.abs(ux):Infinity,Math.abs(uy)>1e-6?box.height/2/Math.abs(uy):Infinity)+2*step;
      element.style.setProperty('--label-leader-x',`${ux*edge}px`);
      element.style.setProperty('--label-leader-y',`${uy*edge}px`);
      element.style.setProperty('--label-leader-length',`${Math.max(0,distance-edge)}px`);
      element.style.setProperty('--label-leader-angle',`${Math.atan2(uy,ux)}rad`);
    };
    const previous = (element:HTMLElement):[number,number][] => {
      const offset=this.labelOffsets.get(element);return offset?[offset]:[];
    };
    /**
     * The chip where it sits with no offset of its own. Every candidate below differs
     * from it by a translation and nothing else, so one measurement serves them all.
     */
    const baseBox = (element: HTMLElement): DOMRect => {
      element.style.translate = '';
      return element.getBoundingClientRect();
    };
    const shifted = (box: DOMRect, [x, y]: readonly [number, number]): DOMRect =>
      new DOMRect(box.x + x, box.y + y, box.width, box.height);
    /**
     * The first offset that keeps the chip on the canvas and clear of everything placed
     * before it.
     *
     * The candidates are compared arithmetically rather than by writing each one to the
     * element and measuring it back. A written offset followed by `getBoundingClientRect`
     * makes the browser recompute the style of the chip, once per candidate, so a frame
     * cost as much as the search was long — about twenty-three recomputations per frame
     * with the camera turning, against ten now. That is not where the frame's time goes
     * (measured: a turning camera costs the same either way), but the work is plainly
     * unnecessary, and the arithmetic is the shorter way to say it too. The offsets may be
     * handed over as a list, or as a function of the measured chip where the list depends
     * on where the chip sits.
     */
    const tryPlace = (
      element: HTMLElement,
      offsets: readonly [number, number][] | ((box: DOMRect) => readonly [number, number][]),
    ): DOMRect | null => {
      const base = baseBox(element);
      for (const [x, y] of typeof offsets === 'function' ? offsets(base) : offsets) {
        const box = shifted(base, [x, y]);
        if (!inside(box) || overlaps(box)) continue;
        element.style.translate = `${x}px ${y}px`;
        remember(element,[x,y],box);
        return box;
      }
      element.style.translate = '';
      return null;
    };
    const clampedOffset = (box: DOMRect): [number, number] => {
      const left = host.left + 4;
      const right = host.right - 4;
      const top = host.top + 4;
      const bottom = host.bottom - 4;
      const x = box.left < left ? left - box.left : box.right > right ? right - box.right : 0;
      const y = box.top < top ? top - box.top : box.bottom > bottom ? bottom - box.bottom : 0;
      return [x, y];
    };

    for (const { label } of pointEntries) {
      const element = label.element;
      element.style.visibility = '';
      element.style.translate = '';
      element.classList.remove('scene-label--compact');
      let placed = tryPlace(element, (box) => [...previous(element),...candidates(box)]);
      const coords = element.querySelector<HTMLElement>('.scene-label__coords');
      if (!placed && coords && !coords.hidden) {
        element.classList.add('scene-label--compact');
        placed = tryPlace(element, candidates);
      }
      if(!placed)placed=tryPlace(element,extendedOffsets);
      if (!placed) {
        const fallback = candidates(baseBox(element)).at(-1) ?? [0, 0];
        element.style.translate = `${fallback[0]}px ${fallback[1]}px`;
        placed = element.getBoundingClientRect();
        remember(element,fallback,placed);
      }
      occupied.push(placed);
    }

    // A label anchored to mathematical content: it keeps its own anchor but tries the
    // same surrounding positions as point labels, and a dense drawing never silently
    // erases it. Clamping into the canvas is the deterministic last resort — a plane
    // corner may be outside the camera even though the labelled plane crosses the
    // visible drawing.
    const placeAnchored = (element: HTMLElement, preferred: readonly [number, number][] = []): void => {
      element.style.visibility = '';
      const placed = tryPlace(element, (box) => {
        const clamped = clampedOffset(box);
        return [
          ...previous(element),
          ...preferred,
          ...candidates(box),
          ...extendedOffsets,
          clamped,
          [clamped[0] - 18 * step, clamped[1]],
          [clamped[0] + 18 * step, clamped[1]],
          [clamped[0], clamped[1] - 18 * step],
          [clamped[0], clamped[1] + 18 * step],
        ] as [number, number][];
      });
      if (placed) {
        occupied.push(placed);
        return;
      }
      const base = baseBox(element);
      const clamped = clampedOffset(base);
      element.style.translate = `${clamped[0]}px ${clamped[1]}px`;
      const box=shifted(base,clamped);remember(element,clamped,box);occupied.push(box);
    };

    // The size of the selected object goes before the solution cues: it is written
    // because the teacher has just pointed at that very line, and a cue of a step
    // running beside it must give way rather than sit on the number.
    if (this.measureLabel) placeAnchored(this.measureLabel.element, this.measureOffsets(host, this.measureLabel.element));

    // Labels such as d, phi, or ABC carry the explanation of the active solution step.
    for (const element of this.labelRenderer.domElement.querySelectorAll<HTMLElement>('.scene-label--cue')) {
      placeAnchored(element);
    }

    // An axis pointing at the viewer degenerates to a point: its letter would land in the middle
    // of the figure and read as a label for whatever is under it. In such a view it is not placed.
    const gaze = this.camera.getWorldDirection(new THREE.Vector3());
    const headOn = new Set(
      (['x', 'y', 'z'] as const).filter((_, index) => Math.abs(gaze.getComponent(index)) > 0.97),
    );

    for (const element of this.labelRenderer.domElement.querySelectorAll<HTMLElement>('.scene-label--axis')) {
      element.style.translate = '';
      if (element.dataset.suppressed === 'true' || headOn.has(element.dataset.axisLabel as 'x' | 'y' | 'z')) {
        element.style.visibility = 'hidden';
        continue;
      }
      element.style.visibility = '';
      // The axis letter is offset by the same shifts as a point's label: an axis end
      // may hold a vertex or a base centre, and it must not sit right on them.
      const placed = tryPlace(element, candidates);
      if (placed) occupied.push(placed);
      else element.style.visibility = 'hidden';
    }
  }

  /**
   * How far to extend a segment beyond each end: to the edge of the frame, but not infinitely —
   * otherwise the dotted line runs out of the canvas, or drags the camera away and gets in the way
   * of looking at the figure itself. And in any case — up to the points that stand on this line: the
   * cutting plane's trace is built just beyond the end, and a dotted line that stops short of it says
   * the point does not lie on the line (`continuationSpans`).
   */
  private extensionSpans(from: THREE.Vector3, to: THREE.Vector3): [number, number] {
    const length = to.distanceTo(from);
    if (length < 1e-6) return [0, 0];
    return continuationSpans(
      toTriple(from),
      toTriple(to),
      this.standingPoints,
      Math.max(this.sceneRadius * 1.2 - length / 2, length * 0.5),
      this.lineFrame,
    );
  }

  /**
   * The whole line as the drawing shows it: a continued one reaches past both ends.
   *
   * Everything that answers for the line asks here — the dashes, the click picker, the
   * selection halo and the hover halo — so that what is drawn, what takes a press and
   * what lights up under it are one and the same object. A halo over the middle alone
   * answered a teacher who pointed at the dashes by lighting up somewhere else.
   *
   * The ends themselves come back when there is no continuation, so the caller can tell
   * the two cases apart without measuring anything.
   */
  private lineSpan(
    segment: RenderSegment,
    from: THREE.Vector3,
    to: THREE.Vector3,
  ): [THREE.Vector3, THREE.Vector3] {
    const [before, after] = segment.extend ? this.extensionSpans(from, to) : [0, 0];
    if (before <= 0 && after <= 0) return [from, to];
    const way = to.clone().sub(from).normalize();
    return [from.clone().addScaledVector(way, -before), to.clone().addScaledVector(way, after)];
  }

  /** A thin target along a section side — the same as for a line, and with the same priority. */
  private sectionPicker(from: THREE.Vector3, to: THREE.Vector3, id: string): THREE.Mesh {
    const direction = to.clone().sub(from);
    const length = Math.max(direction.length(), 1e-4);
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(Math.max(this.unit * 0.035, 0.035), Math.max(this.unit * 0.035, 0.035), length, 8, 1, true),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    mesh.position.copy(from).addScaledVector(direction, 0.5);
    if (direction.lengthSq() > 1e-12) {
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
    }
    mesh.userData = { kind: 'section', id };
    return mesh;
  }

  private circlePicker(from: THREE.Vector3, to: THREE.Vector3, id: string): THREE.Mesh {
    const direction = to.clone().sub(from);
    const length = Math.max(direction.length(), 1e-4);
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(Math.max(this.unit * 0.035, 0.035), Math.max(this.unit * 0.035, 0.035), length, 8, 1, true),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    mesh.position.copy(from).addScaledVector(direction, 0.5);
    if (direction.lengthSq() > 1e-12) {
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
    }
    mesh.userData = { kind: 'circle', id };
    return mesh;
  }

  // ───────────────────────────── interaction ─────────────────────────────

  private handlePointerDown = (event: PointerEvent): void => {
    this.invalidate();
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
      timer: window.setTimeout(
        () => this.openLongPressMenu(clientX, clientY, pointerType),
        LONG_PRESS_MS,
      ),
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
    this.callbacks.onContextObject(target.selection, target.hit, clientX, clientY);
  }

  private handlePointerUp = (event: PointerEvent): void => {
    this.invalidate();
    this.cancelLongPress();
    if (event.pointerType !== 'mouse') this.releaseFingerReadout();
    if (event.button === 2) {
      const moved = Boolean(this.secondaryPointer?.moved);
      this.suppressNextContextMenu = moved;
      this.secondaryPointer = null;
      const pending = this.pendingContextMenu;
      this.pendingContextMenu = null;
      if (!moved && pending) {
        this.callbacks.onContextObject(pending.selection, pending.hit, pending.clientX, pending.clientY);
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

    const hit = this.pick(event, this.pickOrder);
    if (!hit) {
      // A tool does not catch everything: in «Перенести точку» a click is resolved over
      // points alone. A place counts as empty only when nothing at all is under it —
      // otherwise a poke at a face mid-move would read as a miss and drop the selection.
      if (this.strayIsMiss || !this.pick(event, ANY_PICK)) this.callbacks.onPickNothing();
      return;
    }
    if (this.callbacks.allowPracticePick && !this.callbacks.allowPracticePick(hit)) { this.callbacks.onPracticeMiss?.(); return; }
    // A touch gives no hover, so a tap on a point itself shows its coordinates — for as long as
    // `releaseFingerReadout` allows after the finger has left the glass.
    const additive = event.ctrlKey || event.metaKey;
    if (hit.kind === 'point') this.focusPoint(hit.id);
    if (hit.kind === 'point') this.callbacks.onPickPoint(hit.id, additive);
    else if (hit.kind === 'body') this.callbacks.onPickBody(hit.id, { at: hit.at }, additive);
    else if (hit.kind === 'circle') this.callbacks.onPickCircle(hit.id, hit.at, additive);
    else if (hit.kind === 'section') this.callbacks.onPickSection(hit.id, additive);
    else if (hit.kind === 'segment') {
      this.callbacks.onPickSegment(
        hit.pointIds as [string, string],
        hit.at,
        additive,
        polyhedronOfEdgeId(hit.segmentId) ?? undefined,
      );
    }
    else this.callbacks.onPickFace(hit.pointIds, { corners: hit.corners, at: hit.at }, additive);
  };

  private handleContextMenu = (event: MouseEvent): void => {
    this.invalidate();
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
    this.callbacks.onContextObject(target.selection, target.hit, event.clientX, event.clientY);
  };

  /**
   * What object is under this screen point and where exactly on it — one resolution.
   *
   * A right click, a finger long press and the Menu key open the same menu, so the hit is
   * computed for them by one function: they cannot diverge. The pick radius is taken by the
   * pointer kind — a finger aims more coarsely than a mouse.
   */
  private menuTargetAt(
    sample: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>,
  ): { selection: SceneObjectSelection | null; hit: ScenePickHit | null } {
    const hit = this.pick(sample, ANY_PICK);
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
          : hit.kind === 'circle'
            ? { kind: 'circle', id: hit.id }
            : hit.kind === 'section'
              ? { kind: 'section', id: hit.id }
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
            : null;
    return { selection, hit: place };
  }

  /** The «can be grabbed» halo is drawn for the pointer that is being used now. */
  private notePointerKind(event: PointerEvent): void {
    const coarse = event.pointerType !== 'mouse';
    if (this.coarse === coarse) return;
    this.coarse = coarse;
    this.controls.rotateSpeed = coarse ? TOUCH_ROTATE_SPEED : MOUSE_ROTATE_SPEED;
    this.invalidate();
    this.rebuildMarkers();
  }

  private handlePointerMove = (event: PointerEvent): void => {
    this.notePointerKind(event);
    // The finger moved away — that is already a scene rotation, and no menu grows from it.
    if (this.longPress && this.longPress.pointerId === event.pointerId) {
      const drift = Math.hypot(event.clientX - this.longPress.x, event.clientY - this.longPress.y);
      if (drift > this.longPress.slop) this.cancelLongPress();
    }
    if (this.secondaryPointer && (event.buttons & 2) !== 0) {
      const distance = Math.hypot(
        event.clientX - this.secondaryPointer.x,
        event.clientY - this.secondaryPointer.y,
      );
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
   * ghost asks for a frame here: `focusPoint` and its neighbours do that, each behind its
   * own «has anything changed» guard, so a pointer crossing an empty part of the drawing
   * costs no redraw at all.
   */
  private applyPendingHover(): void {
    const event = this.hoverPending;
    this.hoverPending = null;
    // A press or a drag owns the pointer; what was collected before it is not about it.
    if (!event || this.drag || this.pointerDown) return;
    const picked = this.pick(event, this.pickOrder);
    const hit = picked && (!this.callbacks.allowPracticePick || this.callbacks.allowPracticePick(picked)) ? picked : null;
    const bodyPreview = hit?.kind === 'body'
      ? this.callbacks.previewBody(hit.id, { at: hit.at })
      : null;
    const id = hit && hit.kind === 'point' ? hit.id : null;
    const grabbable = id !== null && this.dragEnabled && this.draggable.has(id);
    this.renderer.domElement.style.cursor = grabbable ? 'grab' : hit ? 'pointer' : 'default';
    this.focusPoint(id);
    // Each frame lands on exactly one kind — a face, an edge or a point — so
    // the highlight of a segment and of a face is cleared if the cursor moved to something else.
    this.focusSegment(hit?.kind === 'segment' ? hit.segmentId : null);
    this.focusSection(hit?.kind === 'section' ? hit.id : null);
    this.focusFace(hit?.kind === 'face' ? faceKey(hit.pointIds) : null);
    this.focusBodySurface(hit?.kind === 'body' && bodyPreview
      ? { id: hit.id, surface: bodyPreview.surface }
      : null);
    this.updatePreview(hit, bodyPreview);
  }

  /**
   * A ghost of what will appear on a click: the point in its place — already with snapping taken
   * into account — and, if a segment is started, a dotted line to it. The place is computed by the same function as the click.
   */
  private updatePreview(hit: ReturnType<Viewport['pick']>, bodyPreview: BodyPreview | null): void {
    if (!this.previewEnabled) {
      this.showPreview(null);
      return;
    }
    let preview: FacePreview | null = null;
    if (hit?.kind === 'face') {
      preview = this.callbacks.previewFace(hit.pointIds, { corners: hit.corners, at: hit.at });
    } else if (hit?.kind === 'segment') {
      preview = this.callbacks.previewSegment(hit.pointIds, hit.at);
    } else if (hit?.kind === 'circle') {
      preview = this.callbacks.previewCircle(hit.id, hit.at);
    } else if (hit?.kind === 'point') {
      const position = this.positionOf(hit.id);
      const point = this.figure.points.find((p) => p.id === hit.id);
      if (position && point) preview = { at: [position.x, position.y, position.z], label: point.name };
    } else if (hit?.kind === 'body') {
      preview = bodyPreview;
    }
    this.showPreview(preview);
  }

  private showPreview(preview: FacePreview | null): void {
    const at = preview?.at ?? null;
    const key = at
      ? `${at[0].toFixed(4)}|${at[1].toFixed(4)}|${at[2].toFixed(4)}|${preview?.label}|${this.previewAnchor}`
      : null;
    if (key === this.previewKey) return;
    this.previewKey = key;
    this.invalidate();
    this.clear(this.previewGroup);
    if (!at) return;

    const target = new THREE.Vector3(...at);
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(this.unit * 0.03, 0.035), 18, 12),
      new THREE.MeshBasicMaterial({
        color: PALETTE.aux,
        transparent: true,
        opacity: 0.55,
        depthTest: false,
      }),
    );
    mesh.position.copy(target);
    mesh.renderOrder = 12;
    this.previewGroup.add(mesh);

    // The label says not only where but what will result: «midpoint of AB», «centre of ABCD».
    if (preview?.label) {
      const offset = target.clone().sub(this.sceneCentre);
      if (offset.lengthSq() < 1e-9) offset.set(0, 0, 1);
      offset.normalize().multiplyScalar(this.unit * 0.09);
      this.previewGroup.add(this.label(preview.label, target.clone().add(offset), 'preview'));
    }

    const anchor = this.previewAnchor ? this.positionOf(this.previewAnchor) : null;
    if (anchor && anchor.distanceToSquared(target) > 1e-8) {
      this.previewGroup.add(this.fatLine([anchor, target], PALETTE.drawn, 3, true, true));
    }
  }

  /** The point being talked about now: under the cursor, under a finger or in a drag. */
  private focusPoint(id: string | null): void {
    if (id === this.hoveredId) return;
    this.hoveredId = id;
    this.invalidate();
    this.rebuildMarkers();
    this.callbacks.onHoverPoint(id);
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
    if (this.hoveredId === null) return;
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

  private focusSegment(id: string | null): void {
    if (id === this.hoveredSegmentId) return;
    this.hoveredSegmentId = id;
    this.invalidate();
    this.rebuildSegmentHover();
  }

  private focusSection(id: string | null): void {
    if (id === this.hoveredSectionId) return;
    this.hoveredSectionId = id;
    this.invalidate();
    this.rebuildSectionHover();
  }

  private focusFace(key: string | null): void {
    if (key === this.hoveredFaceKey) return;
    this.hoveredFaceKey = key;
    this.invalidate();
    this.rebuildFaceHover();
  }

  private focusBodySurface(next: { id: string; surface: BodySurface } | null): void {
    const currentKey = this.hoveredBodySurface
      ? `${this.hoveredBodySurface.id}:${this.hoveredBodySurface.surface}`
      : '';
    const nextKey = next ? `${next.id}:${next.surface}` : '';
    if (currentKey === nextKey) return;
    this.hoveredBodySurface = next;
    this.invalidate();
    if (nextKey) this.renderer.domElement.dataset.hoveredBodySurface = nextKey;
    else delete this.renderer.domElement.dataset.hoveredBodySurface;
    this.rebuildFaceHover();
  }

  private handlePointerLeave = (event: PointerEvent): void => {
    if (this.drag) return;
    this.invalidate();
    this.hoverPending = null;
    this.showPreview(null);
    this.focusSegment(null);
    this.focusSection(null);
    this.focusFace(null);
    this.focusBodySurface(null);
    // A finger «leaves» the screen right after the touch, yet the coordinates must be read
    // only after the point has been released. So the coordinate display is cleared only for a mouse.
    if (event.pointerType === 'mouse') this.focusPoint(null);
  };

  private handlePointerCancel = (event: PointerEvent): void => {
    this.invalidate();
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
    if (!this.looping) return;
    this.invalidate();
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
    const rect = this.renderer.domElement.getBoundingClientRect();
    const centre = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    const primary = this.primarySelection;
    const anchor = primary ? this.anchorOf(primary) : null;
    if (!anchor) {
      this.callbacks.onContextObject(null, null, centre.x, centre.y);
      return;
    }
    const at = this.toScreen(anchor);
    // A small offset from the object: a menu corner placed exactly on it would cover
    // its highlight — and that is what says what the menu is about.
    this.callbacks.onContextObject(
      primary,
      null,
      at ? at.x + KEYBOARD_MENU_OFFSET : centre.x,
      at ? at.y + KEYBOARD_MENU_OFFSET : centre.y,
    );
  }

  /** The drawn sides of one polyhedron on points, found by the id they were given (`polyhedronEdgeId`). */
  private polyhedronSides(id: string): RenderSegment[] {
    return this.figure.segments.filter((segment) => polyhedronOfEdgeId(segment.id) === id);
  }

  /** The drawing point the object is about: the menu finds its place on screen from it. */
  private anchorOf(selection: SceneObjectSelection): THREE.Vector3 | null {
    switch (selection.kind) {
      case 'point': {
        const point = this.figure.points.find((candidate) => candidate.id === selection.id);
        return point ? new THREE.Vector3(...point.xyz) : null;
      }
      case 'segment':
      case 'edge': {
        const id = selection.kind === 'edge' ? `topology-${selection.key}` : selection.id;
        const segment = this.figure.segments.find((candidate) => candidate.id === id);
        if (!segment) return null;
        return new THREE.Vector3(...segment.a).add(new THREE.Vector3(...segment.b)).multiplyScalar(0.5);
      }
      case 'face': {
        const chosen = faceKey(selection.ids);
        const face = this.figure.faces.find((candidate) => faceKey(candidate.ids) === chosen);
        if (!face || face.corners.length === 0) return null;
        const centre = new THREE.Vector3();
        for (const corner of face.corners) centre.add(new THREE.Vector3(...corner));
        return centre.multiplyScalar(1 / face.corners.length);
      }
      case 'circle': {
        const circle = this.figure.circles.find((candidate) => candidate.id === selection.id);
        return circle ? new THREE.Vector3(...circle.center) : null;
      }
      case 'polyhedron': {
        const sides = this.polyhedronSides(selection.id);
        if (sides.length === 0) return null;
        const centre = new THREE.Vector3();
        for (const side of sides) centre.add(new THREE.Vector3(...side.a)).add(new THREE.Vector3(...side.b));
        return centre.multiplyScalar(1 / (2 * sides.length));
      }
      case 'section': {
        const section = this.figure.sections.find((candidate) => candidate.id === selection.id);
        if (!section || section.corners.length === 0) return null;
        const centre = new THREE.Vector3();
        for (const corner of section.corners) centre.add(new THREE.Vector3(...corner));
        return centre.multiplyScalar(1 / section.corners.length);
      }
      case 'body': {
        const body = this.figure.bodies.find((candidate) => candidate.id === selection.id);
        if (!body) return null;
        const box = new THREE.Box3();
        for (const at of solidExtent(body.solid)) box.expandByPoint(new THREE.Vector3(...at));
        return box.isEmpty() ? null : box.getCenter(new THREE.Vector3());
      }
    }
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
    const hit = this.pick(event, ['point']);
    if (!hit || hit.kind !== 'point') return false;
    const constraint = this.draggable.get(hit.id);
    if (!constraint) return false;
    const position = this.positionOf(hit.id);
    if (!position) return false;

    const vertical = this.verticalDrag(event.shiftKey);
    const plane = this.dragPlane(constraint, position, vertical);
    this.aim(event);
    const grab = this.rayOnPlane(plane);
    if (!grab) {
      this.setDragStatus('grazing');
      return false;
    }

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.callbacks.onDragActive(true);
    this.drag = {
      gesture: beginGesture(event, null),
      id: hit.id,
      constraint,
      vertical,
      startPosition: position.clone(),
      grab,
      frozen: {
        plane,
        worldPerPixel: this.worldPerPixel(
          grab,
          this.raycaster.ray.direction.dot(plane.normal),
          Math.max(rect.height, 1),
        ),
        sceneRadius: this.sceneRadius,
      },
      phase: 'active',
      freezeReason: null,
      last: position.clone(),
      lastX: event.clientX,
      lastY: event.clientY,
      moved: false,
    };
    this.controls.enabled = false;
    this.renderer.domElement.setPointerCapture(event.pointerId);
    this.renderer.domElement.style.cursor = 'grabbing';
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
    this.invalidate();

    this.aim(event);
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
      if (Math.hypot(event.clientX - drag.gesture.startX, event.clientY - drag.gesture.startY) <
        gestureSlop(event.pointerType, 'drag')) {
        return;
      }
      drag.moved = true;
      this.callbacks.onDragStart(drag.id);
    }

    drag.last.copy(target);
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    if (drag.phase === 'frozen') this.setDragStatus(null);
    drag.phase = 'active';
    this.callbacks.onDragMove(drag.id, [target.x, target.y, target.z]);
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
    this.callbacks.onDragStatus(status);
  }

  private endDrag(): void {
    const drag = this.drag;
    if (!drag) return;
    this.releaseDrag(drag);
    if (drag.moved) this.callbacks.onDragEnd();
  }

  /** The gesture is interrupted: the point returns to its place rather than staying where it was caught. */
  private cancelDrag(): void {
    const drag = this.drag;
    if (!drag) return;
    this.releaseDrag(drag);
    if (drag.moved) this.callbacks.onDragCancel();
  }

  private releaseDrag(drag: DragSession): void {
    this.drag = null;
    this.callbacks.onDragActive(false);
    this.setDragStatus(null);
    this.controls.enabled = true;
    this.renderer.domElement.style.cursor = 'default';
    if (this.renderer.domElement.hasPointerCapture(drag.gesture.pointerId)) {
      this.renderer.domElement.releasePointerCapture(drag.gesture.pointerId);
    }
    // The camera frame was deferred while the gesture ran: now it can be fitted.
    if (this.pendingRefit) {
      this.pendingRefit = false;
      this.resetView();
    }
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
      const toCamera = this.towardEye(from);
      const normal = toCamera.addScaledVector(direction, -toCamera.dot(direction));
      if (normal.lengthSq() < 1e-12) normal.set(0, 0, 1);
      return new THREE.Plane().setFromNormalAndCoplanarPoint(normal.normalize(), from);
    }

    if (vertical) {
      // The vertical: a plane through the point, turned toward the camera but standing upright.
      const toCamera = this.towardEye(position);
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
    if (Math.abs(this.raycaster.ray.direction.dot(plane.normal)) < 0.12) return null;
    return this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
  }

  private positionOf(id: string): THREE.Vector3 | null {
    const point = this.figure.points.find((p) => p.id === id);
    return point ? new THREE.Vector3(...point.xyz) : null;
  }

  /**
   * Where on a line the lesson's ring goes.
   *
   * The middle is the natural place and it is the wrong one wherever something else is
   * drawn over it: at the lesson's own camera the middle of AM lands on the vertex D, and
   * a press there is answered by the vertex — a point takes a press whatever else was
   * asked for. A ring that cannot be pressed is worse than no ring, so the mark
   * asks the picker itself and takes the first place along the line where a press would
   * reach that line. The places tried run outwards from the middle, so it moves as little
   * as it has to; with none of them free the middle stands, and the press is refused in
   * words like any other miss.
   */
  private practiceSpot(target: PracticeTarget): THREE.Vector3 | null {
    if (target.kind === 'point') return this.positionOf(target.id);
    const from = this.positionOf(target.a);
    const to = this.positionOf(target.b);
    if (!from || !to) return null;
    const middle = from.clone().lerp(to, 0.5);
    const rect = this.renderer.domElement.getBoundingClientRect();
    const size = this.renderer.getSize(new THREE.Vector2());
    const view = this.view();
    for (const share of [0.5, 0.38, 0.62, 0.26, 0.74, 0.16, 0.84]) {
      const at = from.clone().lerp(to, share);
      const projected = at.clone().project(view);
      if (projected.z < -1 || projected.z > 1) continue;
      const hit = this.pick({
        clientX: rect.left + ((projected.x + 1) * size.x) / 2,
        clientY: rect.top + ((1 - projected.y) * size.y) / 2,
        // The ring is placed for the hand that will press it: a finger carries a wider
        // zone than a pointer, and a place free for one of them is not free for the other.
        pointerType: this.coarse ? 'touch' : 'mouse',
      }, this.pickOrder);
      if (hit?.kind === 'segment'
        && ((hit.pointIds[0] === target.a && hit.pointIds[1] === target.b)
          || (hit.pointIds[0] === target.b && hit.pointIds[1] === target.a))) return at;
    }
    return middle;
  }

  /** Aim the ray by the pointer position. */
  private aim(event: Pick<PointerEvent, 'clientX' | 'clientY'>): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.view());
  }

  private pick(
    event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>,
    kinds: readonly PickKind[],
  ):
    | { kind: 'point'; id: string }
    | { kind: 'segment'; pointIds: string[]; segmentId: string; segmentKind: RenderSegment['kind']; at: [number, number, number] }
    | { kind: 'circle'; id: string; at: [number, number, number] }
    | { kind: 'section'; id: string; at: [number, number, number] }
    | { kind: 'face'; pointIds: string[]; corners: [number, number, number][]; at: [number, number, number] }
    | { kind: 'body'; id: string; at: [number, number, number] }
    | null {
    // While the figure is unfolded, its transformed copy is on screen, and the pickers remain
    // from the folded one. They cannot be clicked: you would hit not where you aimed.
    if (this.fold) return null;

    this.aim(event);
    const rays = this.raycaster.intersectObjects(this.pickGroup.children, false);
    // The fill is off — the surface has left the drawing and stopped being a click area:
    // lines and points become reachable behind it, and it no longer accepts a point itself.
    const hits = rays.filter((hit) => {
      const kind = hit.object.userData.kind as PickKind;
      if (!kinds.includes(kind)) return false;
      // «Surface fill» removes the body's surface from the drawing, not the section: it is
      // drawn in both cases and therefore remains a target in both (D-073).
      if (kind === 'section') return true;
      return this.flags.faces || !filledArea(kind);
    });

    // A point is searched on screen: its zone must not shrink as the figure recedes.
    // The rest is resolved by the raycast — an edge and a face have real extent.
    if (kinds.includes('point')) {
      const id = this.pickPointOnScreen(event, rays);
      if (id !== null) return { kind: 'point', id };
    }

    const rect = this.renderer.domElement.getBoundingClientRect();
    const view = this.view();
    const onScreen = (point: Vec): [number, number] | null => {
      const projected = new THREE.Vector3(...point).project(view);
      return projected.z > 1 ? null : [rect.left + (projected.x + 1) * rect.width / 2, rect.top + (1 - projected.y) * rect.height / 2];
    };
    const circleHit = kinds.includes('circle')
      ? pickCircleOnScreen(this.figure.circles, [event.clientX, event.clientY], onScreen, pickRadiusPx(event.pointerType))
      : null;

    // First the thin targets, in kind order and at any depth: their place on the screen
    // is a drawn line, and a click on it is unambiguous even if the line passes
    // inside the body or behind a face.
    for (const kind of kinds) {
      if (kind === 'body') {
        const outline = this.pickBodyOutline(event);
        if (outline) return outline;
      }
      if (kind === 'circle') {
        if (circleHit) return { kind: 'circle', id: circleHit.id, at: circleHit.at };
        continue;
      }
      if (kind === 'section') {
        // The section outline is a thin target with line priority; its fill competes
        // by depth below, together with the faces and the bodies.
        const outline = hits.find((h) => h.object.userData.kind === 'section' && h.object.userData.area !== true);
        if (outline) {
          return {
            kind: 'section',
            id: outline.object.userData.id as string,
            at: [outline.point.x, outline.point.y, outline.point.z],
          };
        }
        continue;
      }
      if (filledArea(kind)) continue;
      if (kind === 'point') {
        const hit = hits.find((h) => h.object.userData.kind === kind);
        if (hit) return { kind: 'point', id: hit.object.userData.id as string };
        continue;
      }
      if (kind !== 'segment') continue;
      const chosen = this.pickSegmentOnScreen(event);
      if (!chosen) continue;
      // A round body's circle that is nearer to the pointer than this line takes the press.
      if (circleHit && circleHit.distance + 0.01 < chosen.distance) return { kind: 'circle', id: circleHit.id, at: circleHit.at };
      return {
        kind: 'segment',
        pointIds: [chosen.segment.aId, chosen.segment.bId],
        segmentId: chosen.segment.id,
        segmentKind: chosen.segment.kind,
        at: chosen.at,
      };
    }

    /*
     * A construction stands over the figure, and the press goes to it.
     *
     * Fills otherwise compete by depth — the nearest covers the rest and takes the press —
     * but a section can never win that contest: the cut lies inside the body, so a near
     * face is always in front of it. It is nonetheless drawn *over* that face: a
     * translucent surface hides no polygon, the class is looking at the cut, and not one
     * press inside the drawn section ever reached it. So the order here is by kind and not
     * by depth: the nearest section fill first, the figure's own surfaces after it. The
     * face stays available outside the cut — where it is the thing on view (D-092).
     *
     * A face turned away from a convex body has no screen area of its own, so a press into
     * it is ambiguous by construction.
     */
    const sectionArea = hits.find((hit) => hit.object.userData.area === true);
    const surface = sectionArea
      ?? hits.find((hit) => filledArea(hit.object.userData.kind as PickKind));
    if (!surface) return null;
    const at: [number, number, number] = [surface.point.x, surface.point.y, surface.point.z];
    if (surface.object.userData.kind === 'body') {
      return { kind: 'body', id: surface.object.userData.id as string, at };
    }
    if (surface.object.userData.kind === 'section') {
      return { kind: 'section', id: surface.object.userData.id as string, at };
    }
    return {
      kind: 'face',
      pointIds: surface.object.userData.ids as string[],
      corners: surface.object.userData.corners as [number, number, number][],
      at,
    };
  }

  /**
   * The drawn line under the pointer, solid or dashed, by screen distance (`chooseSegment`).
   *
   * The pointer's own ray was aimed in `pick`; it gives the place on the line itself — the point
   * of the line nearest to the ray — which a screen distance alone does not.
   */
  private pickSegmentOnScreen(
    event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>,
  ): { segment: RenderSegment; distance: number; at: [number, number, number] } | null {
    if (this.segmentSpans.length === 0) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const view = this.view();
    const world = new THREE.Vector3();
    const chosen = chooseSegment(
      this.segmentSpans,
      (point) => {
        world.set(...point);
        const projected = world.clone().project(view);
        if (projected.z > 1) return null;
        return {
          x: ((projected.x + 1) / 2) * rect.width,
          y: ((1 - projected.y) / 2) * rect.height,
          depth: this.depthOf(world),
        };
      },
      [event.clientX - rect.left, event.clientY - rect.top],
      pickRadiusPx(event.pointerType),
    );
    if (!chosen) return null;
    const segment = this.figure.segments.find((item) => item.id === chosen.id);
    const span = this.segmentSpans.find((item) => item.id === chosen.id);
    if (!segment || !span) return null;
    const onLine = new THREE.Vector3();
    this.raycaster.ray.distanceSqToSegment(new THREE.Vector3(...span.a), new THREE.Vector3(...span.b), undefined, onLine);
    return { segment, distance: chosen.distance, at: [onLine.x, onLine.y, onLine.z] };
  }

  /**
   * The outline of a round body under the pointer.
   *
   * The outline is a line, not a surface: it has no extent for a ray to hit, so it is
   * searched on screen with the same radius as a point — 10 px for a mouse, 20 px for a finger.
   * It is searched over the very pieces that are drawn now: both solid and dashed ones,
   * because a dashed line exists on the drawing (D-073).
   */
  private pickBodyOutline(
    event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>,
  ): { kind: 'body'; id: string; at: [number, number, number] } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const at: [number, number] = [event.clientX - rect.left, event.clientY - rect.top];
    const radius = pickRadiusPx(event.pointerType);
    const view = this.view();
    // There are hundreds of outline pieces, and every mouse move recomputes them. So
    // the canvas size is taken once, not through `toScreen` for every end.
    const onScreen = (point: Vec): [number, number] | null => {
      const projected = new THREE.Vector3(...point).project(view);
      if (projected.z > 1) return null;
      return [((projected.x + 1) / 2) * rect.width, ((1 - projected.y) / 2) * rect.height];
    };
    let best: { id: string; at: [number, number, number]; distance: number } | null = null;

    for (const outline of this.bodyOutlines) {
      for (const [from, to] of outline.spans) {
        const a = onScreen(from);
        const b = onScreen(to);
        if (!a || !b) continue;
        const share = shareAlong(a, b, at);
        const distance = Math.hypot(a[0] + (b[0] - a[0]) * share - at[0], a[1] + (b[1] - a[1]) * share - at[1]);
        if (distance > radius || (best && distance >= best.distance)) continue;
        best = {
          id: outline.body.id,
          at: [
            from[0] + (to[0] - from[0]) * share,
            from[1] + (to[1] - from[1]) * share,
            from[2] + (to[2] - from[2]) * share,
          ],
          distance,
        };
      }
    }

    return best ? { kind: 'body', id: best.id, at: best.at } : null;
  }

  /** How much world a screen radius takes at the distance of this point. */
  private screenRadiusInWorld(at: THREE.Vector3, pixels: number): number {
    return pixels * this.worldPerPixel(at, 1, this.height);
  }

  /**
   * The point under the pointer by screen distance.
   *
   * Occlusion is determined by the same raycast: if the nearest fill — a face or the surface
   * of a round body — lies between the viewer and the point, the point is hidden and yields to
   * the open ones. We do not remove it entirely though — otherwise in the wireframe view and
   * see-through one could not pick a vertex at all. All fills are counted, not only the kinds
   * the current mode catches: in «Перенести точку» the ray resolves points alone, but the near
   * vertex of a cube must still win over the far one.
   */
  private pickPointOnScreen(
    event: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>,
    hits: readonly THREE.Intersection[],
  ): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const at: [number, number] = [event.clientX - rect.left, event.clientY - rect.top];
    const nearestFill = this.flags.faces
      ? hits.find((hit) => filledArea(hit.object.userData.kind as PickKind))?.distance ?? Infinity
      : Infinity;

    const candidates: ScreenCandidate[] = [];
    const view = this.view();
    for (const point of this.figure.points) {
      const position = new THREE.Vector3(...point.xyz);
      const screen = this.toScreen(position, view);
      // Behind the camera and outside the frame no points are picked: there is no hit zone there either.
      if (!screen) continue;
      const x = screen.x - rect.left;
      const y = screen.y - rect.top;
      if (Math.abs(x - rect.width / 2) > rect.width * 0.6) continue;
      if (Math.abs(y - rect.height / 2) > rect.height * 0.6) continue;
      const distance = this.depthOf(position);
      candidates.push({
        id: point.id,
        x,
        y,
        depth: distance,
        occluded: distance > nearestFill + Math.max(this.unit * 0.02, 0.02),
      });
    }

    return choosePoint(candidates, at, pickRadiusPx(event.pointerType));
  }

  /**
   * Where a drawing point lands on screen, in window coordinates.
   *
   * One conversion for everyone: it picks the vertex under a finger and it is also how the
   * keyboard-opened menu finds the selected object. Behind the camera there is no screen
   * place — there `null`, not a meaningless point on the opposite side of the frame.
   *
   * A caller converting many points passes the camera it took from `view()` once.
   */
  private toScreen(position: THREE.Vector3, view: THREE.Camera = this.view()): { x: number; y: number } | null {
    const projected = position.clone().project(view);
    if (projected.z > 1) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    return {
      x: rect.left + ((projected.x + 1) / 2) * rect.width,
      y: rect.top + ((1 - projected.y) / 2) * rect.height,
    };
  }

  // ─────────────────────────────── utility ───────────────────────────────

  private get width(): number {
    return Math.max(this.container.clientWidth, 1);
  }

  private get height(): number {
    return Math.max(this.container.clientHeight, 1);
  }

  /**
   * The camera the scene is drawn and picked through, brought up to date with the rig: the
   * rig itself in perspective, the camera derived from it in parallel projection. Taken
   * once per method, not per point — deriving it rebuilds its matrices.
   */
  private view(): THREE.Camera {
    if (this.projection === 'perspective') {
      this.camera.updateMatrixWorld();
      return this.camera;
    }
    syncParallelCamera(this.camera, this.controls.target, this.parallelReach(), this.parallelCamera);
    return this.parallelCamera;
  }

  /**
   * The radius around `target` that holds everything drawn: the figure and the grid, plus
   * however far the orbit centre has wandered off the figure. The parallel camera keeps it
   * all between its near and far planes (`parallelDepth`).
   */
  private parallelReach(target: THREE.Vector3 = this.controls.target): number {
    return Math.max(this.sceneRadius, this.gridSpan, 1) + target.distanceTo(this.sceneCentre);
  }

  /** The eye the shared visibility rule is asked with — the one the drawing is made from. */
  private eye(): Eye {
    return eyeOf(this.projection, this.camera);
  }

  /**
   * A direction from `at` towards the viewer, not normalised: to the rig in perspective,
   * against the view in parallel projection, where the viewer is at infinity.
   */
  private towardEye(at: THREE.Vector3): THREE.Vector3 {
    if (this.projection === 'perspective') return this.camera.position.clone().sub(at);
    return new THREE.Vector3(0, 0, 1).applyQuaternion(this.camera.quaternion);
  }

  /**
   * World units one screen pixel spans at `at`, on a surface the ray meets at
   * `cosIncidence`. In perspective it grows with the distance to the rig; in parallel
   * projection it is the same at every depth — the rig's frame at the orbit centre.
   */
  private worldPerPixel(at: THREE.Vector3, cosIncidence: number, height: number): number {
    if (this.projection === 'perspective') {
      return worldPerPixelAt({
        distance: this.camera.position.distanceTo(at),
        cosIncidence,
        fov: THREE.MathUtils.degToRad(this.camera.fov),
        height,
      });
    }
    return worldPerPixelParallel({
      halfHeight: parallelHalfHeight(this.camera.position.distanceTo(this.controls.target), this.camera.fov),
      cosIncidence,
      height,
    });
  }

  /**
   * How deep `position` lies along the ray last aimed (`aim`), in the units a ray-cast hit's
   * `distance` is measured in — so the two can be compared.
   *
   * In perspective the ray starts at the rig and the distance to it is that depth. In
   * parallel projection the ray starts on the derived camera's near plane, far behind the
   * rig, and a hit's distance runs from there: compared with a distance to the rig, no
   * vertex behind a face would ever count as covered. There the depth is measured from the
   * ray's own origin along its direction.
   */
  private depthOf(position: THREE.Vector3): number {
    if (this.projection === 'perspective') return this.camera.position.distanceTo(position);
    const { origin, direction } = this.raycaster.ray;
    return position.clone().sub(origin).dot(direction);
  }

  private resize(): void {
    if (!this.looping || !this.container.isConnected) return;
    this.invalidate();
    const width = this.width;
    const height = this.height;
    const previousAspect = this.camera.aspect;
    // updateStyle is left on: otherwise the canvas stretches to the size
    // in physical pixels and breaks the column layout.
    this.renderer.setSize(width, height);
    this.labelRenderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    // The principal point is written in pixels of the canvas it was aimed for: a canvas that
    // changed shape is aimed again into what the drawers leave of it now — a figure put
    // beside a flat drawing, clear of the drawer, is drawn in the middle of its own half.
    if (this.aimCover && !this.flight) {
      const strip = stripFrame(this.camera.fov, width, height, this.aimCover(), this.projection);
      this.screenShift = strip?.shift ?? 0;
      this.screenShiftY = strip?.shiftY ?? 0;
    }
    applyScreenShift(this.camera, this.screenShift, width, height, this.screenShiftY);
    this.keepFrameReach(previousAspect);
    for (const material of this.lineMaterials) material.resolution.set(width, height);
    this.labelsDirty = true;
  }

  /**
   * Keep the reach of the frame when the container changes shape.
   *
   * The camera holds its vertical angle and derives the horizontal one from the container's
   * proportions. So a panel that grew narrower — a flat drawing opened beside the figure, a
   * column folded away, a resized window — used to keep the figure's height on screen and
   * cut it off at the sides: the vertex names went past the edge, and by default the teacher
   * saw a clipped drawing.
   *
   * The camera is pushed back by exactly the ratio the frame narrowed by (`reframeScale`),
   * which preserves the reach — the radius the frame covers around the point it looks at —
   * instead of restoring the opening isometry. A scene zoomed in or turned by hand stays
   * zoomed in and turned: only the distance changes, the direction and the target are left
   * alone. A container that only grows wider does not move the camera at all, because there
   * the frame is already held by the vertical angle.
   *
   * Moving a camera changes no DOM box, so this cannot wake its own `ResizeObserver`: there
   * is no «reframe — measure — reframe» loop to fall into.
   */
  private keepFrameReach(previousAspect: number): void {
    this.scaleDistance(reframeScale(this.camera.fov, previousAspect, this.camera.aspect, this.projection));
  }

  /**
   * Move the rig `scale` times as far from the orbit centre, along the direction it looks
   * from — and every recorded frame that the camera is going to return to with it: the
   * fold's frames and the reach of a flight in progress.
   */
  private scaleDistance(scale: number): void {
    if (!Number.isFinite(scale) || Math.abs(scale - 1) < 1e-6) return;
    // The fold frames are recorded in the same world coordinates and the animation returns
    // to them every frame: a recording left behind would undo the reframing right after it.
    for (const frame of [this.foldCamera, this.foldCameraTarget]) {
      if (!frame) continue;
      const recorded = frame.position.clone().sub(frame.target);
      if (recorded.lengthSq() < 1e-12) continue;
      frame.position.copy(frame.target).addScaledVector(recorded, scale);
    }
    if (this.flight) this.flight.reach *= scale;
    const offset = this.camera.position.clone().sub(this.controls.target);
    if (offset.lengthSq() < 1e-12) return;
    this.camera.position.copy(this.controls.target).addScaledVector(offset, scale);
    this.controls.update();
  }

  private markLabelsDirty = (): void => {
    this.labelsDirty = true;
  };

  /** Clearing a group with release of geometries, materials and DOM labels. */
  private clear(group: THREE.Group): void {
    for (const child of [...group.children]) {
      group.remove(child);
      child.traverse((node) => {
        if (node instanceof CSS2DObject) node.element.remove();
        const withGeometry = node as Partial<THREE.Mesh>;
        withGeometry.geometry?.dispose();
        const material = withGeometry.material;
        if (!material) return;
        for (const single of Array.isArray(material) ? material : [material]) {
          if (single instanceof LineMaterial) this.lineMaterials.delete(single);
          single.dispose();
        }
      });
    }
  }

  /** Whether the owner shows this scene: the practice board is mounted beside the ordinary one. */
  private active = true;
  /** Whether the drawing is on screen: a hidden canvas is drawn for nobody. */
  private onScreen = true;
  /** Whether frames are being asked for at all — `active` and `onScreen` together. */
  private looping = false;

  setActive(active: boolean): void {
    this.invalidate();
    if (this.active === active) return;
    this.active = active;
    this.syncLoop();
  }

  /**
   * Ask for one drawn frame.
   *
   * The loop draws only what has changed (see `needsRender`), so everything that changes
   * the drawing says so here. Three families do, and together they cover every way the
   * scene can change: the public API — uniformly, on entry, whether or not that
   * particular call moves a pixel; the pointer and keyboard handlers; and the hover
   * helpers the frame's own hover step runs. Camera movement needs no call of its own:
   * `OrbitControls` answers each `update` with whether it moved the camera, which covers
   * the inertia that keeps going after the hand has let go.
   *
   * `handlePointerMove` is deliberately absent from that list. A pointer crossing the
   * drawing without touching anything must not cost a frame, and everything it does
   * change goes through `focusPoint`, its neighbours, or `showPreview`, which do call
   * this.
   */
  invalidate(): void {
    this.needsRender = true;
  }

  /**
   * Start or stop the frame loop to match the two reasons for having one.
   *
   * Both conditions are held by other people — the owner mounts a second board for
   * practice and hands frames to one of them, and the layout hides the figure when the
   * centre is too narrow for two drawings — so neither may overwrite the other's answer.
   * A resumed loop measures the container first: it may well have changed shape while
   * nobody was drawing it.
   */
  private syncLoop(): void {
    const looping = this.active && this.onScreen;
    if (this.looping === looping) return;
    this.looping = looping;
    if (looping) {
      this.invalidate();
      this.resize();
      this.animate();
      return;
    }
    cancelAnimationFrame(this.frameHandle);
    this.frameHandle = 0;
    this.hoverPending = null;
    this.cancelLongPress();
  }

  private animate = (): void => {
    if (!this.looping) return;
    this.frameHandle = requestAnimationFrame(this.animate);
    // Hover is resolved once per frame rather than once per movement: there is nothing
    // to answer a movement with in between two frames.
    this.applyPendingHover();
    // A flight to a step's viewpoint draws every frame while it runs, and only then.
    if (this.flight) this.advanceFlight(performance.now());
    // The orbit keeps going after the hand has let go, and `update` answers whether that
    // inertia moved the camera in this frame.
    if (this.controls.update()) this.needsRender = true;
    // Labels are laid out inside the frame, so an unfinished layout is a frame to draw.
    if (this.labelsDirty) this.needsRender = true;
    if (!this.needsRender) return;
    this.needsRender = false;
    // Dashing depends on where one looks from, so it is checked every frame —
    // but the recomputation itself runs only if the camera has moved.
    if (this.flags.dashed) this.applyDashed();
    else this.followOutlines();
    if (this.fold) this.hideFoldBodies();
    const view = this.view();
    this.renderer.render(this.scene, view);
    this.labelRenderer.render(this.scene, view);
    this.layoutLabels();
    if (this.practiceMarker && this.practiceTarget) {
      const asked = this.practiceTarget;
      const world = this.practiceSpot(asked);
      const at = world?.clone().project(view);
      const size = this.renderer.getSize(new THREE.Vector2());
      this.practiceMarker.hidden = !at || at.z < -1 || at.z > 1;
      if (at) {
        this.practiceMarker.style.left = `${(at.x + 1) * size.x / 2}px`;
        this.practiceMarker.style.top = `${(1 - at.y) * size.y / 2}px`;
        this.practiceMarker.dataset.point = practiceKey(asked);
      }
    }
  };
}

// ───────────────────────────── helpers ─────────────────────────────

/** A body's axis: from what to what it extends. A sphere has no axis, and it enters the frame by its radius. */
function solidAxis(solid: RenderSolid): { from: Vec; to: Vec } | null {
  if (solid.kind === 'sphere') return null;
  return solid.kind === 'cylinder'
    ? { from: solid.base, to: solid.top }
    : { from: solid.base, to: solid.apex };
}

/** The points sufficient for a body to fit the frame entirely. */
function solidExtent(solid: RenderSolid): Vec[] {
  const r = solid.radius;
  if (solid.kind === 'sphere') {
    const [x, y, z] = solid.center;
    return [[x - r, y - r, z - r], [x + r, y + r, z + r]];
  }
  const axis = solidAxis(solid) as { from: Vec; to: Vec };
  return [axis.from, axis.to].flatMap(([x, y, z]) => [
    [x - r, y - r, z - r] as Vec,
    [x + r, y + r, z + r] as Vec,
  ]);
}

/**
 * A translucent body. Transparency here is not decoration but a condition of the task: a sphere
 * inscribed in a cube must be visible together with the cube, not instead of it.
 */
function solidMesh(solid: RenderSolid): THREE.Mesh | null {
  const material = new THREE.MeshStandardMaterial({
    color: PALETTE.face,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    roughness: 0.85,
    metalness: 0,
    depthWrite: false,
  });

  if (solid.kind === 'sphere') {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(solid.radius, 48, 32), material);
    mesh.position.set(...solid.center);
    return mesh;
  }

  const axis = solidAxis(solid) as { from: Vec; to: Vec };
  const direction = new THREE.Vector3(...axis.to).sub(new THREE.Vector3(...axis.from));
  const height = direction.length();
  if (height < 1e-9 || solid.radius <= 0) return null;

  // The bases belong to the body, not only its side: without them a cylinder viewed along its axis
  // looked like a ring with a hole in the middle through which the background shows.
  const geometry = solid.kind === 'cylinder'
    ? new THREE.CylinderGeometry(solid.radius, solid.radius, height, 64, 1, false)
    : new THREE.ConeGeometry(solid.radius, height, 64, 1, false);
  const mesh = new THREE.Mesh(geometry, material);
  // Three.js builds both bodies along the Y axis from the middle: we turn the axis into place
  // and put the middle between the ends.
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
  mesh.position.set(...axis.from).addScaledVector(direction, 0.5);
  return mesh;
}

/** Closed geometry for object selection; circular bases are part of a solid too. */
function solidPickerMesh(solid: RenderSolid): THREE.Mesh | null {
  const material = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
  if (solid.kind === 'sphere') {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(solid.radius, 32, 20), material);
    mesh.position.set(...solid.center);
    return mesh;
  }
  const axis = solidAxis(solid) as { from: Vec; to: Vec };
  const direction = new THREE.Vector3(...axis.to).sub(new THREE.Vector3(...axis.from));
  const height = direction.length();
  if (height < 1e-9 || solid.radius <= 0) return null;
  const geometry = solid.kind === 'cylinder'
    ? new THREE.CylinderGeometry(solid.radius, solid.radius, height, 48, 1, false)
    : new THREE.ConeGeometry(solid.radius, height, 48, 1, false);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  mesh.position.set(...axis.from).addScaledVector(direction, height / 2);
  return mesh;
}

/** Visual hover for the exact analytic surface that would receive the next point. */
function solidSurfaceMesh(solid: RenderSolid, surface: BodySurface): THREE.Mesh | null {
  if (solid.kind === 'sphere') return surface === 'sphere' ? solidMesh(solid) : null;
  if (surface === 'sphere' || (solid.kind === 'cone' && surface === 'top')) return null;

  const axis = solidAxis(solid) as { from: Vec; to: Vec };
  const from = new THREE.Vector3(...axis.from);
  const direction = new THREE.Vector3(...axis.to).sub(from);
  const height = direction.length();
  if (height < 1e-9 || solid.radius <= 0) return null;
  const material = new THREE.MeshBasicMaterial({ visible: false });

  if (surface === 'side') {
    const geometry = solid.kind === 'cylinder'
      ? new THREE.CylinderGeometry(solid.radius, solid.radius, height, 64, 1, true)
      : new THREE.ConeGeometry(solid.radius, height, 64, 1, true);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize());
    mesh.position.copy(from).addScaledVector(direction, 0.5);
    return mesh;
  }

  const normal = direction.clone().normalize().multiplyScalar(surface === 'base' ? -1 : 1);
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(solid.radius, 64), material);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  mesh.position.copy(surface === 'base' ? from : new THREE.Vector3(...axis.to));
  return mesh;
}

function toVector(value: V3): THREE.Vector3 {
  const [x, y, z] = vApprox(value);
  return new THREE.Vector3(x, y, z);
}

function toTriple(v: THREE.Vector3): [number, number, number] {
  return [v.x, v.y, v.z];
}

/** A face's key by its vertices — the face's picker in userData is marked with it too. */
function faceKey(ids: readonly string[]): string {
  return ids.join('|');
}

/** A triangular fan over the contour of a convex polygon. */
function fanGeometry(corners: readonly Vec[]): THREE.BufferGeometry {
  const positions: number[] = [];
  for (let i = 1; i + 1 < corners.length; i += 1) {
    positions.push(...corners[0], ...corners[i], ...corners[i + 1]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function projectOnPlane(point: THREE.Vector3, origin: THREE.Vector3, normal: THREE.Vector3): THREE.Vector3 {
  const offset = point.clone().sub(origin);
  return point.clone().addScaledVector(normal, -offset.dot(normal));
}

function basisFor(normal: THREE.Vector3): { u: THREE.Vector3; w: THREE.Vector3 } {
  const helper = Math.abs(normal.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  const u = new THREE.Vector3().crossVectors(normal, helper).normalize();
  const w = new THREE.Vector3().crossVectors(normal, u).normalize();
  return { u, w };
}
