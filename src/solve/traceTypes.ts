import { tr } from '../i18n/messages';
import { type Plane } from '../geometry/section';
import { type V3 } from '../math/vec3';
import { type FigureReading } from './figureParallels';
import { type PolygonLabel } from './helpers';
import { type CarrierRef, type KnownPoint, type PointHow } from './planarRatio';
import { type RouteCode, type StepKind } from './routes';
import { otherMethodsTail } from './methodSupport';
import { type Cue, type GivenPlane, type Pt, type SolutionStep, type SolveInput } from './types';

/**
 * The vocabulary of the trace method: the faces and edges it reads, the points it has on the board,
 * the results it hands back, and the three state objects its stages share — `TraceContext` (what the
 * task and the figure fix, built once), `RouteState` (one route's reach over the face planes) and
 * `WalkState` (one walk round the section, with its steps and points). Also the refusal texts.
 */

/** The refusals a caller can recognise (the sweep in `traces.test.ts` tells them apart). */
export const TRACE_NO_START = tr('Ни одна пара из точек');

export const TRACE_STUCK = tr('След на грани');

const TRACE_INEXPRESSIBLE = tr('Точку пересечения следа с прямой ребра не удалось выразить точно');

/** The start refusal of a plane given by parallelism: its through points alone may not share a face. */
export const TRACE_NO_PARALLEL_START = tr('Методу следов не с чего начать');

/*
 * The methods a refusal sends the teacher to are the ones that answer the task being solved. The
 * construction does not know the kind: its refusals carry the tail without one, `solveTraces`
 * fills the kind in (`bindRefusalKind`), and a refusal nobody bound is worded for a section.
 */
export const chooseOtherMethods = (): string => otherMethodsTail(null, 'traces');

/** The independent coordinate method remains available when a trace construction is unsupported. */
export const CHOOSE_COORDINATE = tr('Выберите координатно-векторный метод.');

/** The polygon agrees exactly, but a required vertex-incidence derivation is outside the supported trace lemmas. */
export const TRACE_VERTEX_UNSUPPORTED = tr('Для этого построения площадка пока не доказывает, почему след проходит через вершину фигуры.');

/** A defect of the construction, never shown as a step: the drawing would claim what the model denies (D-069). */
export const MISMATCH_TEXT = tr('Построение методом следов не совпало с точным сечением.');

export const mismatchFor = (): string => `${MISMATCH_TEXT} ${chooseOtherMethods()}`;

export const INEXPRESSIBLE = tr('{{0}} в радикалах, с которыми работает площадка. Выберите координатно-векторный метод.', [
  TRACE_INEXPRESSIBLE,
]);

export const NAME_ORDER = new Intl.Collator('ru-RU', { numeric: true, sensitivity: 'base' });

export interface FaceEdge {
  key: string;
  from: V3;
  to: V3;
  /** Both ends, in the order a textbook writes the edge. */
  name: PolygonLabel;
  fromName: PolygonLabel;
  toName: PolygonLabel;
  /** The face across this edge; -1 for a side of an auxiliary carrier. */
  other: number;
  /** A native face diagonal used by an auxiliary carrier: its line lies in that face. */
  diagonal?: boolean;
}

/**
 * A plane the walk draws a trace in: a native face or a justified auxiliary section.
 * Auxiliary edges lie on native edges or face diagonals; the section retains the
 * construction and incidence evidence that the presentation prints.
 */
export interface Face {
  index: number;
  vertices: V3[];
  plane: Plane;
  edges: FaceEdge[];
  name: PolygonLabel;
  /** The corners as points of the scene, in the order `name` writes them. */
  refs: Pt[];
  section?: { reason: string; parallelogram?: string; fact: string; auxiliary?: true; incidence?: readonly string[] };
}

export type Membership = { kind: 'vertex' } | { kind: 'edge'; edge: FaceEdge } | { kind: 'edge-line'; edge: FaceEdge } | { kind: 'face' };

/** A point of α the construction has said something about, with the letter it goes by. */
export interface Introduced {
  at: V3;
  key: string;
  label: PolygonLabel;
  /** A vertex of the figure. */
  vertex: boolean;
  /** The edge line this point was found on, when it is not a vertex and not a given point. */
  onEdge?: FaceEdge;
  given?: { point: Pt; memberships: Map<number, Membership> };
  /** How the construction found it: the trace it lies on, and the line that trace was cut on. */
  origin?: Origin;
}

/** A trace as drawn: through two known points, or through one parallel to the line `along`. */
export type TraceLine =
  | { kind: 'join'; through: [Introduced, Introduced] }
  /** `named`: the segment the trace's step calls it parallel to (it may be another line than `along`: the edge through the point is replaced by the plane's own). */
  | { kind: 'parallel'; through: Introduced; along: [V3, V3]; named: [V3, V3] };

export interface Origin {
  carrier: Face;
  on: FaceEdge;
  line: TraceLine;
}

/** A segment between two vertices of the figure: an edge, or a diagonal of a face. */
export type Segment = Pick<FaceEdge, 'from' | 'to' | 'name'>;

/**
 * Why the trace on a face has a known direction: α contains `edge` — an edge or a face
 * diagonal, the trace of the carrier face — which the figure makes parallel to the face's
 * own edge `along`; or the
 * carrier is a face the figure makes parallel to this one, and its trace is known.
 */
export type Direction =
  | { kind: 'line'; carrier: Face; reason: string; edge: Segment; along: FaceEdge }
  | { kind: 'faces'; carrier: Face; reason: string }
  | PremiseDirection;

/**
 * A line the plane's own definition makes parallel to α: the line of «∥ SC», or a line
 * through two points of the plane β of «∥ (β)», which α is parallel to because β is.
 */
export interface Premise {
  from: V3;
  to: V3;
  name: PolygonLabel;
  /** The plane β the line lies in, for «∥ (β)»; absent for a line the statement names. */
  plane?: PolygonLabel;
}

/**
 * A direction the definition fixes on its own, with no trace drawn before it (D1, D2): the
 * premise line lies in the face's plane; or the figure makes it parallel to the face's
 * edge `along`, or it lies in the plane of the face `parallelFace` the figure makes
 * parallel to this one — `reason` says why the figure makes it so.
 */
export interface PremiseDirection {
  kind: 'premise';
  premise: Premise;
  along: FaceEdge | null;
  parallelFace: Face | null;
  reason: string | null;
}

/**
 * A point the construction found on the line of an edge: what the property sweep checks.
 * A `vertex` of the figure, a `corner` of the section inside an edge, or an `aux` point
 * on the continuation of an edge, outside the figure.
 */
export interface BuiltPoint {
  at: V3;
  label: PolygonLabel;
  /** The line it was found on: an edge, or a diagonal of a face that is a side of a diagonal section. */
  edge: [V3, V3];
  kind: 'vertex' | 'corner' | 'aux';
  /** Its provenance in the terms of the planar ratio engine. */
  how: PointHow;
  /**
   * The step of the route that introduced the point (the one that draws the trace it lies on): what is
   * derived about the point stands right after it. Absent for a point the route's steps never reached.
   */
  stepId?: string;
  /** Its own trace step proves this vertex incidence from the figure's native edges. */
  vertexIncidenceProved?: true;
  /**
   * For a vertex the trace reaches: the trace itself (join or parallel), which `how` does not keep
   * because a vertex is `{ kind: 'vertex' }` to the arguments that read it. The proof that the trace
   * passes through the vertex rests on it.
   */
  via?: Extract<PointHow, { kind: 'join' | 'parallel' }>;
}

/**
 * One way the walk reaches the section (stage 7 routes): by the faces alone, or through
 * diagonal sections it draws a trace in. `shape` prices it (§4.2 of `routes.ts`).
 */
export interface TraceRoute {
  code: RouteCode;
  label: string;
  shape: StepKind[];
  steps: SolutionStep[];
  built: BuiltPoint[];
  known: KnownPoint[];
}

/** The solution of a section by traces: the construction's steps, those that measure the section, and the answer they end in. */
export interface TraceMeasurement {
  readonly argument?: 'school' | 'traces-coordinate';
  steps: SolutionStep[];
  answerTex: string;
  answerText?: string;
  cues: Cue[];
}

/**
 * The measurement of a section the construction has drawn, injected by the caller (`traceMeasurement.ts`
 * supplies the exact coordinate continuation). Null when the polygon cannot be located on the
 * figure's edges, and the route is then not offered (D-069).
 */
export type TraceMeasure = (
  kind: 'section' | 'section-kind',
  input: SolveInput,
  section: { route: TraceRoute; polygon: V3[]; labels: PolygonLabel[] },
) => TraceMeasurement | null;

/** The proofs that the traces of a route pass through the vertices its steps say they pass through (`traceMeasurement.ts`), set after the steps that claim them. */
export type TraceVertexProofs = (input: SolveInput, route: TraceRoute) => SolutionStep[] | null;

/** Work on goal-relevant auxiliary triangles; a cap leaves the remaining candidates unexamined. */
export interface TraceCarrierGeneration {
  readonly candidatesExamined: number;
  readonly produced: number;
  readonly limit: number;
  readonly capHit: boolean;
}

interface TraceGenerationEvidence {
  readonly search?: import('./searchDiagnostics').SolveSearchDiagnostics;
  readonly carrierGeneration?: TraceCarrierGeneration;
}

export type TraceOutcome = TraceGenerationEvidence &
  (
    | {
        ok: true;
        steps: SolutionStep[];
        polygon: V3[];
        labels: PolygonLabel[];
        built: BuiltPoint[];
        /** Every point the chosen route put on the board, one per place, each with its provenance (the input of the planar ratio engine). */
        known: KnownPoint[];
        /** The default route, whose steps and points the fields above are. */
        code: RouteCode;
        shape: StepKind[];
        /** Every route that reaches the section, the default among them. */
        routes: TraceRoute[];
      }
    | { ok: false; error: string }
  );

/** What one route's walk drew: its steps and points, its shape, the sections it used, and with a target the trace there. */
export interface RouteRun {
  steps: SolutionStep[];
  built: BuiltPoint[];
  known: KnownPoint[];
  shape: StepKind[];
  used: Face[];
  plane: { line: [Pt, Pt]; points: KnownPoint[] } | null;
}

/** The trace on one plane by one route, with what `traceOnPlane` hands on. */
interface PartialTrace {
  code: RouteCode;
  label: string;
  shape: StepKind[];
  steps: SolutionStep[];
  line: [Pt, Pt];
  points: KnownPoint[];
  /** Every point the route put on the board and the auxiliary ones it built: the input of the ratio engine, as for a whole section. */
  known: KnownPoint[];
  built: BuiltPoint[];
  carrier: CarrierRef;
}

export type PlaneTrace = TraceGenerationEvidence &
  (
    | {
        ok: true;
        steps: SolutionStep[];
        line: [Pt, Pt];
        points: KnownPoint[];
        /** The whole route's points, when the trace is the construction's own (`tracesOnPlane`); the ratio engine reads them. */
        known?: KnownPoint[];
        built?: BuiltPoint[];
        shape: StepKind[];
        carrier: CarrierRef;
        route: RouteCode;
        label: string;
      }
    | { ok: false; error: string }
  );

export type Work = TraceGenerationEvidence &
  ({ ok: false; error: string } | { ok: true; full: Extract<TraceOutcome, { ok: true }> } | { ok: true; partial: PartialTrace[] });

/** The trace method's work: the whole section by every route, or, with `target`, the trace on that one plane. */

// ─── the sides of the section, one per crossed face ───
export interface Side {
  a: V3;
  b: V3;
  faces: number[];
}

/** A walk's steps, and `merges`: how many continuations its steps mark instead of steps of their own. */
export interface Walk {
  steps: SolutionStep[];
  built: BuiltPoint[];
  failure: string | null;
  outOfTurn: number;
  merges: number;
  /** The §4.2 kinds of what the walk drew, for the route's cost. */
  shape: StepKind[];
  /** The sections the walk drew a trace in. */
  used: Face[];
  /** Every point on the board at the end, with its provenance. */
  known: KnownPoint[];
  /** With a target: two points of its trace, and every point on the board with its provenance. */
  plane: { line: [Pt, Pt]; points: KnownPoint[] } | null;
}

/**
 * A trace drawn on the board: a point of it, its direction, its name and the points
 * marked on it, and how another step refers to it — by the side of the section it gives
 * inside its face, or by the whole stretch drawn when the face is not crossed.
 */
export interface Trace {
  at: V3;
  direction: V3;
  tex: string;
  display: string;
  extent: Introduced[];
  shown: { tex: string; display: string; from: V3; to: V3 };
  board: Board;
  line: TraceLine;
  ends: [Introduced, Introduced];
}

/**
 * The step that drew a trace, and what it shows on it: a continuation of an edge to that
 * trace is marked in this step when it fits (`MAX_MERGES`, `NOTE_BUDGET`), the way the board
 * marks all the meetings of one drawn line at once. Shared by the two faces of a side.
 */
interface Board {
  step: SolutionStep;
  merged: number;
  shown: Introduced[];
}

export interface Candidate {
  intro: Introduced;
  cost: number;
  source?: Face;
  edge?: FaceEdge;
}

export interface TraceContext {
  /** The task; the walk choice asks the ratio engine which corners a walk leaves underived. */
  input: SolveInput;
  names: readonly { at: V3; name: string }[];
  target: readonly V3[] | null;
  field: GivenPlane;
  alpha: Plane;
  byParallel: boolean;
  chooseOther: string;
  mismatch: string;
  read: { ok: true; faces: Face[] };
  polygon: V3[];
  known: Pt[];
  reserved: Set<string>;
  sectionLabels: PolygonLabel[];
  labelAt: Map<string, PolygonLabel>;
  figureName: PolygonLabel | null;
  family: string;
  alphaTex: string;
  alphaDisplay: string;
  /** The lines the definition makes parallel to α, each named as the teacher gave it. */
  premises: Premise[];
  introduced: Map<string, Introduced>;
  vertexKeys: Set<string>;
  givenIntro: Introduced[];
  edgePoints: Map<string, V3 | null>;
  inexpressible: boolean;
  sideOf: Map<number, [V3, V3]>;
  figure: FigureReading | null;
  parallelFaces: Map<number, { other: Face; reason: string }[]>;
  /**
   * The segments between vertices of one face that lie in α — edges and diagonals — each
   * with the faces whose trace it is: two for an edge, one for a diagonal.
   */
  alphaChords: { chord: Segment; owners: Face[] }[];
  sections: Face[];
  carrierGeneration?: TraceCarrierGeneration;
  /** The parallelogram sections the cutting plane is itself: no carrier of a trace, the reason a trace lands on a vertex. */
  alphaSections: Face[];
  chained: Side[] | null;
  /** How soon the faces alone reach each face plane: a section route must do better somewhere. */
  faceRounds: Map<number, number> | null;
}

export interface RouteState {
  ctx: TraceContext;
  route: readonly Face[];
  target: Face | null;
  carriers: Map<number, Face>;
  /**
   * The lines of the route's sections, each with the carriers holding it and their own
   * object for it: a figure edge in its two faces, a face diagonal in its face, a side in
   * every section of the route that has it.
   */
  lines: Map<string, Map<number, FaceEdge>>;
  traceRound: Map<number, number>;
  /** The sides of the section in cyclic order; `chained` itself is null when they do not close. */
  cycle: Side[];
  startIndex: number;
}

export interface WalkState {
  rc: RouteState;
  ctx: TraceContext;
  onBoard: Map<string, Introduced>;
  allocateAux: () => PolygonLabel;
  outOfTurn: number;
  merges: number;
  steps: SolutionStep[];
  emitted: Map<number, Trace>;
  foundSides: [V3, V3][];
  built: { point: Omit<BuiltPoint, 'how'>; intro: Introduced }[];
  shape: StepKind[];
  first: boolean;
  failure: string | null;
  premisePoints: Pt[];
}
