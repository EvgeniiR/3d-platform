import type { SolidMeasureOptions } from './solidMeasureOptions';
import type { SolveSearchDiagnostics } from './searchDiagnostics';
import { tr } from '../i18n/messages';
/** Task kinds, solution steps and cues for the 3D scene. */

import type { Plane } from '../geometry/section';
import type { RouteCode } from './routes';
import type { Rad } from '../math/rad';
import type { V3 } from '../math/vec3';
import type { MeasureScale } from '../math/dimension';
import type { BodyGeometry } from '../model/bodies';
import type { Scene } from '../model/types';
import type { PlaneNaming } from './planeNames';
import type { Chapter, ExplicitCurriculum, RenderedProof, ReplayedProof } from './claim/types';
import type { GraphRenderedProof } from './claim/renderGraphTypes';
import type { CheckedCoordinateProof } from './coordinates/types';
import type { CheckedCoordinatePresentation } from './coordinates/presentationTypes';
import type { CoordinateAnswerDefinitionEvidence } from './coordinates/answerDefinitionTypes';
import { answerDefinitionsKey, type AnswerDefinitions } from './answerDefinitions';
import {
  EQUATION_PLANE_TASK,
  FRAME_PLANE_TASK,
  PERPENDICULAR_PLANE_TASK,
  TANGENT_PLANE_TASK,
  isSolverBlindForm,
  readPlaneRef,
  type PlaneForm,
  type PlaneRef,
  type PointPlaneForm,
} from '../model/planeRef';

export interface Pt {
  id: string;
  name: string;
  position: V3;
}

/**
 * The colour roles of highlighting: the first object, the second object, the result, the
 * auxiliary one (the projection plane and the rest of a step's background — muted, it must not
 * compete with the figure), and focus (the object selected in the statement or the walkthrough).
 */
export type CueColor = 'a' | 'b' | 'result' | 'aux' | 'focus';

/** What to show in the scene at a given step of the solution. */
export type Cue =
  | { kind: 'coordinate-frame'; color: CueColor }
  | { kind: 'body'; id: string; color: CueColor }
  | {
      kind: 'point';
      at: V3;
      label?: string;
      color: CueColor;
      /** Keep labels for other objects clear of this marker. */
      keepMarkerClear?: true;
    }
  | {
      kind: 'segment';
      from: V3;
      to: V3;
      color: CueColor;
      dashed?: boolean;
      label?: string;
      labelKind?: 'measurement';
      measurementName?: string;
    }
  | { kind: 'vector'; from: V3; to: V3; color: CueColor; label?: string; labelKind?: 'measurement'; measurementName?: string }
  | { kind: 'line'; through: V3; direction: V3; color: CueColor; label?: string }
  | { kind: 'plane'; plane: Plane; outline?: V3[]; color: CueColor; label?: string }
  | { kind: 'polygon'; points: V3[]; color: CueColor; label?: string; filled?: boolean }
  /** The circle of a round body's section: the centre, the plane and the squared radius — as everywhere. */
  | { kind: 'circle'; center: V3; normal: V3; radiusSq: Rad; color: CueColor; label?: string }
  | { kind: 'angle'; at: V3; toward1: V3; toward2: V3; color: CueColor; label?: string };

/**
 * How long a step's explanation may be.
 *
 * The explanation column is about 309 px wide on a phone, and in the walkthrough the
 * step counter is the class's only navigation: a note is one sentence read under a screen
 * of formulas, not a paragraph scrolled past mid-lesson. The corpus median is about 130
 * characters and the densest single construction the school methods explain needs a
 * little over 320; past that the column stops being an explanation. The outliers this
 * bound was written against ran to 535 — five sentences, three of them the step's own
 * formulas said again in words.
 *
 * It is a reading bound, not a licence to stop at the first clause: a note still has to
 * carry the mathematics of its step, and shortening means dropping what the lines already
 * show, never the reason they are true.
 */
export const NOTE_BUDGET = 340;

/**
 * The longest of the wordings that fits `NOTE_BUDGET`, tried in the order given (fullest first).
 * When none fits the last one is returned whole: a note is shortened by dropping a clause the lines
 * already show, never by cutting a sentence, so the last wording is the one that must be written to fit.
 */
/** Whether a text of this length reads within `NOTE_BUDGET`. */
export const fitsNote = (text: string): boolean => text.length <= NOTE_BUDGET;

export function fitNote(full: string, ...shorter: string[]): string {
  return [full, ...shorter].find(fitsNote) ?? shorter.at(-1) ?? full;
}

/**
 * Where a step is looked at from: along `direction`, which is the same as projecting the
 * figure onto the plane perpendicular to it.
 *
 * A step owns its picture (D-060), and the side the class looks at that picture from is
 * part of it: the linear angle of a dihedral angle is read along its edge, a triangle is
 * read face on. The solver derives the direction from the exact data of the task, like a
 * cue, and one rule per geometric situation (`src/solve/stepViews.ts`) gives every step
 * about the same thing the same direction and the same side, so two steps never disagree
 * about where the class stands. It is never stored: a document holds the task, and the view
 * is recomputed with the solution.
 */
interface StepLook {
  /** Non-zero; the camera looks along it, from the side of the figure the default view stands on. */
  direction: V3;
  /**
   * The drawing's vertical where the direction alone does not decide it — a look straight
   * up or down, where the world vertical has no image. Elsewhere the vertical stays up.
   */
  up?: V3;
  /**
   * The words completing “View …” in the interface language: “along edge AB”, “onto plane BDC₁”. They name
   * objects of the task; like `title`, they are display text and never enter a document.
   */
  along: string;
  /**
   * A point of the line the look runs along, when the step has such a line — the edge of a
   * dihedral angle, the line of a distance, a plane seen edge-on. The scene's camera is a
   * perspective one and shows a line end-on, as a point, only from a point of that line, so
   * the flight carries the centre of its orbit onto the line through `aim`; every plane
   * through the line then shows as a line too. A look across a plane needs none: a plane
   * facing the camera keeps its shape wherever the camera stands.
   */
  aim?: V3;
}

/**
 * The plane, perpendicular to the view, that holds the step's own figure — the linear
 * angle, the triangle, the section. Seen along the view it is drawn in true shape, which is
 * what “Draw in true shape” puts on the flat drawing.
 */
export interface StepPlane {
  /** A point of the figure: the plane of the flat drawing passes through it. */
  through: V3;
  /** What lies in the plane, in the nominative: “linear angle at edge AB”, “triangle ABC”. */
  name: string;
  /**
   * The plane's short name, written the way a school solution names a plane: by the named
   * points that span it — «ABC», «BDC₁», «ABCD», the section's «MNK» — and, where no named
   * points span it, by the angle it carries in school notation — “∠ at AB” for the linear
   * angle at an edge, «∠(AB, CD)» between lines, «∠(AB, ABC)» between a line and a plane,
   * «∠(ABC, ABD)» between planes. It completes “Draw in true shape” and names the plane
   * in the drawing's base list (“step 4 · ∠ at AB”), where a phrase would not fit.
   */
  short: string;
}

export type StepView = (StepLook & { trueShape: false }) | (StepLook & { trueShape: true; plane: StepPlane });

export interface SolutionStep {
  /**
   * The step's stable name. The title is the visible label, the id is what the step remains
   * under a recomputation: a change of units must not collapse steps already shown to the class.
   *
   * The rule: one and the same mathematical step in a task of one kind always has one id; a
   * step that replaces it in another branch gets another id — it is another step.
   */
  id: string;
  title: string;
  /** The step's formulas in LaTeX — each line is output separately. */
  lines: string[];
  /** A plain-text explanation: why this step. */
  note?: string;
  cues: Cue[];
  /** Named parts whose vertices the notation omits (e.g. V₁ and V₂ in a decomposition).
   * Their exact geometry is available for inspection only once the calculation opens. */
  symbolFigures?: readonly { symbol: string; cues: Cue[] }[];
  /**
   * A homogeneous family of steps: same `code` means the same kind of measurement of the
   * same figure, stated for different segments. The optional computation identifies an
   * equal-value class within that family. A finished solution combines compatible steps
   * only after all their prerequisites, titled `plural` once it holds more than one
   * segment. The code is a language-independent identity; the titles are what the class
   * sees.
   */
  group?: { code: string; plural: string; computation?: string };
  /** Stable IDs of prerequisite proof steps; grouping must preserve these dependencies. */
  dependsOn?: string[];
  /**
   * The point this step builds, by the label the drawing shows — «P₁», «H», «O».
   *
   * A point enters the reasoning lazily: a step made in one place is pulled into the
   * solution by the first length or membership that happens to need it, which is not
   * where the class first reads its name. The field is what lets a finished solution be
   * ordered so that the step saying where a point lies stands before every step that
   * names it.
   */
  defines?: string;
  /** Individually named introductions in a checked application group. */
  definedPoints?: readonly string[];
  /**
   * Internal: the lines and the note sentence of share steps (`CN = ½·CC₁`) that this step says in its own lines
   * instead of citing them. A finished solution says a share once: `finishSchoolSteps` drops what an earlier step
   * has already said, and removes this field.
   */
  folded?: { id: string; line: string; sentence: string }[];
  /**
   * The viewpoint this step is best read from, when the school picture has one: the class
   * may fly the camera there (“View …”) and, when the step's figure lies in a plane
   * across the view, put that plane on the flat drawing (“Draw in true shape”). A step
   * without a natural viewpoint — coordinates, a normal, arithmetic — has none.
   */
  view?: StepView;
}

export type SolutionMethod = 'coordinate' | 'synthetic' | 'volume' | 'traces';

export interface Solution {
  /** Transient nonorthogonal coefficient frame; no Cartesian scale normalization is needed. */
  coordinateFrame?: 'affine';
  /** Transient exact operation provenance shared by legacy coordinate consumers. */
  coordinateOperations?: import('./coordinateOperations').CoordinateOperationEvidence;
  /** Transient mathematical argument actually printed; method remains the saved choice. */
  argument?: 'school' | 'traces-coordinate';
  /** The route the steps follow (`routes.ts`). */
  route?: RouteCode;
  /** Transient localized label of the selected construction, including a sole route. Never stored. */
  routeLabel?: string;
  /** Every route of the task, best first; present only when there are two or more. Labels are built at display time. */
  routes?: { code: RouteCode; label: string; cost: number }[];
  /**
   * The route the teacher asked for no longer fits the data, and `route` is the default
   * (`chooseRoute`). A flag of the preparation, not a warning of the solution: it is never
   * added to `warnings`, which are shown over the answer.
   */
  routeFallback?: true;
  /** Stable preparation choice; display names are localized by the method registry. */
  method?: SolutionMethod;
  /** What exactly is found — the heading over the solution. */
  question: string;
  steps: SolutionStep[];
  /** The final answer in LaTeX (without the word “Answer”). */
  answerTex: string;
  /**
   * The answer in words, for a question whose answer is a word — the kind of a polygon, the
   * mutual position of two lines. `answerTex` then carries the facts that decide it. Shown,
   * hidden and revealed together with `answerTex` (D-024, D-059); never stored.
   */
  answerText?: string;
  /** Numeric definitions needed to read answer aliases; transient and revealed with the answer. */
  answerDefinitions?: AnswerDefinitions;
  /** Highlighting of the final frame. */
  cues: Cue[];
  /** Always-visible limits or omitted context; task conclusions belong to revealed steps. */
  warnings: string[];
}

/** One comparable identity of a printed answer: words, formula and numeric alias definitions. */
export function answerKey(solution: Pick<Solution, 'answerText' | 'answerTex' | 'answerDefinitions'>): string {
  const plain = solution.answerText === undefined ? solution.answerTex : `${solution.answerText}\n${solution.answerTex}`;
  return solution.answerDefinitions === undefined ? plain : `${plain}\n${answerDefinitionsKey(solution.answerDefinitions)}`;
}

/** Transient proof evidence for verification tools; absent for legacy solutions. */
export interface SemanticProofDiagnostics {
  readonly kind: 'semantic-proof';
  readonly proof: ReplayedProof;
  /** Printed block IDs map to applications in the independently checked proof. */
  readonly blocks: RenderedProof['diagnostics'];
  /** The displayed name of every point of the proof, for independent review of the printed stages. */
  readonly names?: RenderedProof['names'];
  /** The source snapshot the proof was replayed from. */
  readonly snapshot?: import('./claim/types').ProofSnapshot;
  /** What the displayed-derivation contract examined and found in the published argument (`claim/presentationFinalize.ts`). */
  readonly derivation?: import('./claim/presentationFinalize').PresentationRecord;
  /** Retained proposed display semantics are rechecked, never treated as a saved certificate. */
  readonly semanticExplanation?: import('./claim/semanticExplanationTypes').SemanticExplanation;
  readonly semanticLocale?: import('../i18n/locale').AppLocale;
  readonly sectionOrder?: readonly string[];
}

/** Coordinate evidence has its own proof language and cost manifest. Never a school certificate. */
export interface CoordinateProofDiagnostics {
  readonly kind: 'coordinate-proof';
  readonly pointAliases?: readonly import('./coordinates/pointAliases').CoordinatePointAlias[];
  readonly proof: CheckedCoordinateProof;
  readonly presentation: CheckedCoordinatePresentation;
  /** Printed blocks own presentation nodes, which in turn retain their mathematical owners. */
  readonly blocks: GraphRenderedProof['diagnostics'];
  /** Retained coordinate ownership of the numeric definitions attached to the displayed answer. */
  readonly answerDefinitions?: CoordinateAnswerDefinitionEvidence;
}
export type SolveProofDiagnostics = SemanticProofDiagnostics | CoordinateProofDiagnostics;

/**
 * A refusal is a statement about the data. `reason: 'internal-error'` marks the one that is not: an exception
 * escaped a solver and was turned into an honest refusal at the entry (`detail` keeps its message); the
 * library-wide tests assert that no task of the book gets it.
 */
export type SolveOutcome = { readonly search?: SolveSearchDiagnostics } & (
  | { ok: true; solution: Solution; diagnostics?: SolveProofDiagnostics }
  | { ok: false; error: string; reason?: 'internal-error'; detail?: string }
);

/** Internal finishing instruction, consumed before the public outcome is returned. */
export type MethodSolveOutcome = { readonly search?: SolveSearchDiagnostics } & (
  { ok: true; solution: Solution; finish?: 'semantic-proof'; diagnostics?: SolveProofDiagnostics } | { ok: false; error: string }
);

/**
 * A plane of the task, read from its field into the solver's terms (D-097): the construction
 * the teacher gave, by its roles, and the exact plane it fixes.
 *
 * Every method reads a plane field through this and never re-derives it from ids: a plane
 * given by parallelism keeps its premise «∥ SC» as `lines`, which is what a method that
 * explains the construction argues from, and a method that has not learned a form refuses it
 * rather than falling back to three points.
 */
interface GivenPlaneGeometry {
  /** The points the plane passes through: three, two (parallel to a line) or one. */
  through: Pt[];
  /** The lines it is parallel to, by two points each: one for `parallel-line`, two for `parallel-lines`. */
  lines: [Pt, Pt][];
  /** For `parallel-plane`: the points of the plane it is parallel to. */
  parallelTo: Pt[] | null;
  /** Exact: a point of the plane and a normal, from `resolvePlaneDef`. */
  plane: Plane;
  /** The field-style name — «MNK», «(K, L ∥ SC)» — as text and as TeX. */
  name: { display: string; tex: string };
}

export type GivenPlane = GivenPlaneGeometry &
  ({ form: Exclude<PlaneForm, 'perpendicular-line'> | 'points' } | { form: 'perpendicular-line'; perpendicularTo: [Pt, Pt] });

export type PerpendicularTaskKind = 'prove-lines-perpendicular' | 'prove-line-plane-perpendicular' | 'prove-planes-perpendicular';

export type TaskKind =
  | 'angle-lines'
  | 'angle-line-plane'
  | 'angle-planes'
  | 'dihedral-edge'
  | 'distance-point-plane'
  | 'distance-point-line'
  | 'distance-skew-lines'
  | 'segment-length'
  | 'segment-ratio'
  | 'lines-position'
  | PerpendicularTaskKind
  | 'prove-lines-parallel'
  | 'prove-line-plane-parallel'
  | 'prove-planes-parallel'
  | 'prove-lines-skew'
  | 'prove-segments-concurrent'
  | 'segment-plane-ratio'
  | 'segment-plane-length'
  | 'plane-equation'
  | 'triangle-area'
  | 'tetrahedron-volume'
  | 'solid-volume'
  | 'volume-ratio'
  | 'solid-surface-area'
  | 'polyhedron-kind'
  | 'section'
  | 'section-kind'
  | 'construct-section'
  | 'construct-parallel-sections'
  | 'construct-parallel-line'
  | 'construct-projection';

export function isPerpendicularTaskKind(kind: TaskKind): kind is PerpendicularTaskKind {
  return kind === 'prove-lines-perpendicular' || kind === 'prove-line-plane-perpendicular' || kind === 'prove-planes-perpendicular';
}

export type TaskGroup = 'angles' | 'distances' | 'relations' | 'proofs' | 'planes' | 'measures' | 'sections' | 'constructions';

/** The value of a body-choice slot that means the polyhedron itself. */
export const FIGURE_TARGET = 'figure';

/** A polyhedron on chosen points has ids of its own kind, told apart from a body's `body-N` (`model/polyhedra.ts`). */
export const POLYHEDRON_ID_PREFIX = 'polyhedron-';

export function isPolyhedronId(id: string): boolean {
  return id.startsWith(POLYHEDRON_ID_PREFIX);
}

/** Which kind of object a value of a body field names. */
export function targetObjectOf(value: string): TargetObject {
  return value === FIGURE_TARGET ? 'figure' : isPolyhedronId(value) ? 'polyhedron' : 'body';
}

/**
 * What a body field accepts. `figure-or-body` is the section's «что сечём»: the figure or a
 * round body, never a polyhedron on points (D-001: it is measured, not cut). `solid` is any
 * of the three, `polyhedron` the figure or a polyhedron on points, `body` a round body only.
 */
export type SlotTarget = 'figure-or-body' | 'body' | 'solid' | 'polyhedron';

/** The three kinds of object a body field can hold. */
export type TargetObject = 'figure' | 'body' | 'polyhedron';

/** The one rule of what a body field takes; every reader of `SlotSpec.target` goes through it. */
export function targetTakes(target: SlotTarget | undefined, object: TargetObject): boolean {
  switch (target) {
    case undefined:
      return false;
    case 'figure-or-body':
      return object !== 'polyhedron';
    case 'body':
      return object === 'body';
    case 'solid':
      return true;
    case 'polyhedron':
      return object !== 'body';
  }
}

export interface SlotSpec {
  key: string;
  label: string;
  /** How many points must be chosen. */
  count: number;
  /**
   * The slot defines a plane: such a slot can be filled with one click on a face. An explicit
   * flag is needed — by the number of points a plane cannot be told from, for example, the
   * vertices of a triangle, which also have count = 3.
   */
  plane?: boolean;
  /**
   * The plane field accepts a plane given by parallelism as well as by three points
   * (D-097): «через K и L ∥ SC». Such a plane enters the field only from a section on the
   * drawing, never from clicks on points, so a field without this flag keeps holding three
   * points and refuses the other forms in words.
   */
  planeDefinitions?: true;
  /** This field also accepts a plane through one point perpendicular to a line. */
  perpendicularPlane?: true;
  /**
   * The slot chooses a **body**, not points: the value is `figure` (the figure's polyhedron),
   * the id of a round body or the id of a polyhedron on points. A separate flag is needed
   * because everything else in a task's fields is point ids, and parsing the document checks
   * them against the scene. What the field accepts is decided by `targetTakes`.
   */
  target?: SlotTarget;
  /** Undefined retains the usual figure default; null requires an explicit object choice. */
  defaultTarget?: typeof FIGURE_TARGET | null;
  /** The hint under the slot. */
  hint?: string;
}

export interface TaskSpec {
  kind: TaskKind;
  /** Necessary source point count where separate operands need distinct supporting points. */
  minimumPoints?: number;
  title: string;
  group: TaskGroup;
  /** The key formula — shown in the task panel before the solution. */
  formulaTex: string;
  slots: SlotSpec[];
  /** A short description of the method. */
  method: string;
}

/*
 * The list a teacher reads down when choosing what to find.
 *
 * Areas and volumes are one entry, not two: «Площадь треугольника», «Объём тетраэдра»,
 * «Объём тела» and «Площадь полной поверхности» all answer the same kind of question, and
 * split across «Плоскости» and a solids group a teacher looking for «объём» had to guess
 * which half held it. «Плоскости» keeps one task of its own — writing the equation of a
 * plane is not a measurement and belongs with neither the areas nor the angles.
 *
 * The identifiers are display-only: nothing stores a group, and `TaskSpec.group` is read
 * solely to build this list. The stored codes are the task kinds, and those are unchanged.
 */
export const TASK_GROUPS: { id: TaskGroup; title: string }[] = [
  { id: 'angles', title: tr('Углы') },
  { id: 'distances', title: tr('Расстояния') },
  { id: 'relations', title: tr('Отношения и расположение') },
  { id: 'proofs', title: tr('Доказательства') },
  { id: 'planes', title: tr('Плоскости') },
  { id: 'measures', title: tr('Площади и объёмы') },
  { id: 'sections', title: tr('Сечения') },
  { id: 'constructions', title: tr('Построения') },
];

const twoPointLine = (key: string, label: string): SlotSpec => ({
  key,
  label,
  count: 2,
  hint: 'две точки прямой',
});

const segmentEnds = (key: string, label: string): SlotSpec => ({
  key,
  label,
  count: 2,
  hint: 'два конца отрезка',
});

const threePointPlane = (key: string, label: string): SlotSpec => ({
  key,
  label,
  count: 3,
  plane: true,
  hint: 'три точки плоскости',
});

const TASK_SOURCES: TaskSpec[] = [
  {
    kind: 'angle-lines',
    title: 'Угол между прямыми',
    group: 'angles',
    method: 'Через направляющие векторы прямых.',
    formulaTex: '\\cos\\varphi=\\dfrac{\\left|\\vec{a}\\cdot\\vec{b}\\right|}{\\left|\\vec{a}\\right|\\cdot\\left|\\vec{b}\\right|}',
    slots: [twoPointLine('l1', 'Первая прямая'), twoPointLine('l2', 'Вторая прямая')],
  },
  {
    kind: 'angle-line-plane',
    title: 'Угол между прямой и плоскостью',
    group: 'angles',
    method: 'Через направляющий вектор прямой и нормаль плоскости.',
    formulaTex: '\\sin\\varphi=\\dfrac{\\left|\\vec{a}\\cdot\\vec{n}\\right|}{\\left|\\vec{a}\\right|\\cdot\\left|\\vec{n}\\right|}',
    slots: [twoPointLine('line', 'Прямая'), { ...threePointPlane('plane', 'Плоскость'), planeDefinitions: true }],
  },
  {
    kind: 'angle-planes',
    title: 'Угол между плоскостями',
    group: 'angles',
    method: 'Через нормали двух плоскостей; получается угол не больше 90°.',
    formulaTex:
      '\\cos\\varphi=\\dfrac{\\left|\\vec{n_1}\\cdot\\vec{n_2}\\right|}{\\left|\\vec{n_1}\\right|\\cdot\\left|\\vec{n_2}\\right|}',
    slots: [threePointPlane('plane1', 'Первая плоскость'), threePointPlane('plane2', 'Вторая плоскость')],
  },
  {
    kind: 'dihedral-edge',
    minimumPoints: 3,
    title: 'Двугранный угол при ребре',
    group: 'angles',
    method: 'Через перпендикуляры к ребру в каждой грани; угол может получиться и тупым.',
    formulaTex: '\\cos\\varphi=\\dfrac{\\vec{u}\\cdot\\vec{v}}{\\left|\\vec{u}\\right|\\cdot\\left|\\vec{v}\\right|}',
    slots: [
      twoPointLine('edge', 'Ребро угла'),
      { key: 'p1', label: 'Точка в первой грани', count: 1 },
      { key: 'p2', label: 'Точка во второй грани', count: 1 },
    ],
  },
  {
    kind: 'distance-point-plane',
    title: 'Расстояние от точки до плоскости',
    group: 'distances',
    method: 'По уравнению плоскости.',
    formulaTex: 'd=\\dfrac{\\left|Ax_0+By_0+Cz_0+D\\right|}{\\sqrt{A^2+B^2+C^2}}',
    slots: [{ key: 'point', label: 'Точка', count: 1 }, threePointPlane('plane', 'Плоскость')],
  },
  {
    kind: 'distance-point-line',
    title: 'Расстояние от точки до прямой',
    group: 'distances',
    method: 'Через векторное произведение.',
    formulaTex: 'd=\\dfrac{\\left|\\overrightarrow{AM}\\times\\vec{a}\\right|}{\\left|\\vec{a}\\right|}',
    slots: [{ key: 'point', label: 'Точка', count: 1 }, twoPointLine('line', 'Прямая')],
  },
  {
    kind: 'distance-skew-lines',
    title: 'Расстояние между скрещивающимися прямыми',
    group: 'distances',
    method: 'Через общий перпендикуляр и смешанное произведение.',
    formulaTex:
      'd=\\dfrac{\\left|\\overrightarrow{AC}\\cdot\\left(\\vec{a}\\times\\vec{b}\\right)\\right|}{\\left|\\vec{a}\\times\\vec{b}\\right|}',
    slots: [twoPointLine('l1', 'Первая прямая'), twoPointLine('l2', 'Вторая прямая')],
  },
  {
    kind: 'segment-length',
    title: 'Длина отрезка',
    group: 'distances',
    method: 'Через координаты вектора отрезка.',
    formulaTex: 'AB=\\sqrt{\\left(x_B-x_A\\right)^2+\\left(y_B-y_A\\right)^2+\\left(z_B-z_A\\right)^2}',
    slots: [segmentEnds('segment', 'Отрезок')],
  },
  {
    kind: 'segment-ratio',
    title: 'Отношение длин отрезков',
    group: 'relations',
    method: 'Через длины векторов; для параллельных отрезков — через коэффициент между векторами.',
    formulaTex: '\\dfrac{PQ}{CM}=\\dfrac{\\left|\\overrightarrow{PQ}\\right|}{\\left|\\overrightarrow{CM}\\right|}',
    slots: [segmentEnds('s1', 'Первый отрезок'), segmentEnds('s2', 'Второй отрезок')],
  },
  {
    kind: 'lines-position',
    title: 'Взаимное расположение прямых',
    group: 'relations',
    method: 'Через направляющие векторы и смешанное произведение; для пересекающихся прямых находится общая точка.',
    formulaTex: '\\vec{a}\\times\\vec{b}=\\vec{0},\\quad \\left(\\overrightarrow{AC},\\vec{a},\\vec{b}\\right)=0',
    slots: [twoPointLine('l1', 'Первая прямая'), twoPointLine('l2', 'Вторая прямая')],
  },
  {
    kind: 'prove-lines-perpendicular',
    title: 'Доказать: прямые перпендикулярны',
    group: 'proofs',
    method: 'По свойствам фигуры и признакам перпендикулярности прямых.',
    formulaTex: 'a\\perp b',
    slots: [twoPointLine('l1', 'Первая прямая'), twoPointLine('l2', 'Вторая прямая')],
  },
  {
    kind: 'prove-line-plane-perpendicular',
    title: 'Доказать: прямая перпендикулярна плоскости',
    group: 'proofs',
    method: 'По признаку перпендикулярности прямой и плоскости.',
    formulaTex: 'a\\perp\\alpha',
    slots: [twoPointLine('line', 'Прямая'), { ...threePointPlane('plane', 'Плоскость'), planeDefinitions: true }],
  },
  {
    kind: 'prove-planes-perpendicular',
    title: 'Доказать: плоскости перпендикулярны',
    group: 'proofs',
    method: 'По признаку перпендикулярности плоскостей.',
    formulaTex: '\\alpha\\perp\\beta',
    slots: [
      { ...threePointPlane('plane1', 'Первая плоскость'), planeDefinitions: true },
      { ...threePointPlane('plane2', 'Вторая плоскость'), planeDefinitions: true },
    ],
  },
  {
    kind: 'prove-lines-parallel',
    title: 'Доказать: прямые параллельны',
    group: 'proofs',
    method: 'Направляющие векторы коллинеарны, а прямые не совпадают.',
    formulaTex: '\\overrightarrow{CD}=k\\,\\overrightarrow{AB},\\quad C\\notin AB',
    slots: [twoPointLine('l1', 'Первая прямая'), twoPointLine('l2', 'Вторая прямая')],
  },
  {
    kind: 'prove-line-plane-parallel',
    title: 'Доказать: прямая параллельна плоскости',
    group: 'proofs',
    method: 'Направляющий вектор прямой перпендикулярен нормали плоскости, а точка прямой не лежит в плоскости.',
    formulaTex: '\\vec{n}\\cdot\\vec{a}=0,\\quad M\\notin\\alpha',
    slots: [twoPointLine('line', 'Прямая'), { ...threePointPlane('plane', 'Плоскость'), planeDefinitions: true }],
  },
  {
    kind: 'prove-planes-parallel',
    title: 'Доказать: плоскости параллельны',
    group: 'proofs',
    method: 'Нормали плоскостей коллинеарны, а плоскости не совпадают.',
    formulaTex: '\\vec{n}_2=k\\,\\vec{n}_1,\\quad P\\notin\\alpha',
    slots: [
      { ...threePointPlane('plane1', 'Первая плоскость'), planeDefinitions: true },
      { ...threePointPlane('plane2', 'Вторая плоскость'), planeDefinitions: true },
    ],
  },
  {
    kind: 'prove-lines-skew',
    title: 'Доказать: прямые скрещиваются',
    group: 'proofs',
    method: 'Смешанное произведение вектора между точками прямых и их направляющих векторов не равно нулю.',
    formulaTex: '\\left(\\overrightarrow{AC},\\vec{a},\\vec{b}\\right)\\ne 0',
    slots: [twoPointLine('l1', 'Первая прямая'), twoPointLine('l2', 'Вторая прямая')],
  },
  {
    kind: 'prove-segments-concurrent',
    title: 'Доказать: три отрезка пересекаются в одной точке',
    group: 'proofs',
    method: 'Находим общую точку двух отрезков и проверяем, что третий проходит через неё; параметры показывают отношения деления.',
    formulaTex: 'AA_1\\cap BB_1\\cap CC_1=G',
    slots: [segmentEnds('s1', 'Первый отрезок'), segmentEnds('s2', 'Второй отрезок'), segmentEnds('s3', 'Третий отрезок')],
  },
  {
    kind: 'segment-plane-ratio',
    title: 'Отношение, в котором плоскость делит отрезок',
    group: 'relations',
    method: 'Через уравнение плоскости и параметр точки пересечения на прямой отрезка.',
    formulaTex: '\\dfrac{AK}{KB}=\\dfrac{t}{1-t},\\quad K=A+t\\,\\overrightarrow{AB}\\in\\alpha',
    slots: [
      { ...threePointPlane('plane', 'Плоскость'), planeDefinitions: true, perpendicularPlane: true },
      { key: 'from', label: 'Начало отрезка', count: 1 },
      { key: 'to', label: 'Конец отрезка', count: 1 },
    ],
  },
  {
    kind: 'segment-plane-length',
    title: 'Длина отрезка до точки пересечения с плоскостью',
    group: 'distances',
    method: 'Через уравнение плоскости и параметр точки пересечения на прямой; длина — модуль параметра, умноженный на длину вектора.',
    formulaTex: 'AK=\\left|t\\right|\\cdot AB,\\quad K=A+t\\,\\overrightarrow{AB}\\in\\alpha',
    slots: [
      { ...threePointPlane('plane', 'Плоскость'), planeDefinitions: true },
      { key: 'from', label: 'Начало отсчёта', count: 1 },
      { key: 'to', label: 'Вторая точка прямой', count: 1 },
    ],
  },
  {
    kind: 'plane-equation',
    title: 'Уравнение плоскости',
    group: 'planes',
    method: 'По трём точкам через нормаль.',
    formulaTex: 'Ax+By+Cz+D=0',
    slots: [threePointPlane('plane', 'Плоскость')],
  },
  {
    kind: 'triangle-area',
    title: 'Площадь треугольника',
    group: 'measures',
    method: 'Через векторное произведение.',
    formulaTex: 'S=\\dfrac{1}{2}\\left|\\overrightarrow{AB}\\times\\overrightarrow{AC}\\right|',
    slots: [{ key: 'tri', label: 'Вершины треугольника', count: 3 }],
  },
  {
    kind: 'tetrahedron-volume',
    title: 'Объём тетраэдра',
    group: 'measures',
    method: 'Через смешанное произведение.',
    formulaTex: 'V=\\dfrac{1}{6}\\left|\\left(\\overrightarrow{AB},\\overrightarrow{AC},\\overrightarrow{AD}\\right)\\right|',
    slots: [{ key: 'tetra', label: 'Вершины тетраэдра', count: 4 }],
  },
  {
    kind: 'solid-volume',
    title: 'Объём тела',
    group: 'measures',
    method: 'У круглого тела — по радиусу и высоте; у многогранника — разбиением на тетраэдры.',
    formulaTex:
      'V_{\\text{цил}}=\\pi r^2h,\\quad V_{\\text{кон}}=\\dfrac{1}{3}\\pi r^2h,\\quad V_{\\text{шара}}=\\dfrac{4}{3}\\pi r^3,\\quad V=\\sum V_{\\text{тетр}}',
    slots: [{ key: 'body', label: 'Тело', count: 1, target: 'solid', hint: 'многогранник или круглое тело' }],
  },
  {
    kind: 'volume-ratio',
    title: 'Отношение объёмов тел',
    group: 'measures',
    method: 'Через отношение объёмов тетраэдров и разбиение тела.',
    formulaTex: '\\dfrac{V_1}{V_2}',
    slots: [
      { key: 'numerator', label: 'Тело в числителе', count: 1, target: 'polyhedron', defaultTarget: null },
      { key: 'denominator', label: 'Тело в знаменателе', count: 1, target: 'polyhedron' },
    ],
  },
  {
    kind: 'solid-surface-area',
    title: 'Площадь полной поверхности',
    group: 'measures',
    method: 'У круглого тела — основание и боковая поверхность; у многогранника — сумма площадей граней.',
    formulaTex:
      'S_{\\text{цил}}=2\\pi r(r+h),\\quad S_{\\text{кон}}=\\pi r(r+l),\\quad S_{\\text{шара}}=4\\pi r^2,\\quad S=\\sum S_{\\text{грани}}',
    slots: [{ key: 'body', label: 'Тело', count: 1, target: 'solid', hint: 'многогранник или круглое тело' }],
  },
  {
    kind: 'polyhedron-kind',
    title: 'Вид многогранника',
    group: 'measures',
    method:
      'По координатам вершин определяются грани, параллельность, равенство и перпендикулярность рёбер и подбирается самое точное название.',
    formulaTex: '\\overrightarrow{AA_1}=\\overrightarrow{BB_1}=\\ldots',
    slots: [{ key: 'body', label: 'Многогранник', count: 1, target: 'polyhedron', hint: 'многогранник фигуры или построенный на точках' }],
  },
  {
    kind: 'section',
    title: 'Сечение плоскостью',
    group: 'sections',
    method: 'Плоскость задаётся тремя точками; строится многоугольник сечения и находится его площадь.',
    formulaTex: 'S=\\dfrac{1}{2}\\left|\\sum\\overrightarrow{P_0P_i}\\times\\overrightarrow{P_0P_{i+1}}\\right|',
    slots: [
      { key: 'target', label: 'Рассекаемое тело', count: 1, target: 'figure-or-body' },
      { ...threePointPlane('plane', 'Секущая плоскость'), planeDefinitions: true },
    ],
  },
  {
    kind: 'section-kind',
    title: 'Вид сечения',
    group: 'sections',
    method: 'Строится многоугольник сечения; по координатам вершин проверяются параллельность, равенство и перпендикулярность сторон.',
    formulaTex:
      '\\overrightarrow{KL}\\parallel\\overrightarrow{MN},\\quad \\overrightarrow{KL}\\cdot\\overrightarrow{LM}=0,\\quad KL^2=LM^2',
    slots: [{ ...threePointPlane('plane', 'Секущая плоскость'), planeDefinitions: true }],
  },
  {
    kind: 'construct-section',
    title: 'Построить сечение',
    group: 'constructions',
    method: 'Строится многоугольник, по которому секущая плоскость пересекает многогранник; ответ — само сечение.',
    formulaTex: '\\alpha\\cap(ABCD\\ldots)',
    slots: [{ ...threePointPlane('plane', 'Секущая плоскость'), planeDefinitions: true }],
  },
  {
    kind: 'construct-parallel-sections',
    title: 'Построить параллельные сечения через две прямые',
    group: 'constructions',
    method:
      'Через каждую из двух скрещивающихся прямых проводится плоскость, параллельная другой; строятся сечения фигуры этими плоскостями.',
    formulaTex: '\\alpha\\parallel\\beta,\\quad a\\subset\\alpha,\\quad b\\subset\\beta',
    slots: [twoPointLine('l1', 'Первая прямая'), twoPointLine('l2', 'Вторая прямая')],
  },
  {
    kind: 'construct-parallel-line',
    title: 'Построить прямую через точку параллельно прямой',
    group: 'constructions',
    method: 'Через точку проводится прямая, параллельная данной; ответ — отрезок, который она высекает из фигуры.',
    formulaTex: 'a\\ni K,\\quad a\\parallel l',
    slots: [{ key: 'point', label: 'Точка', count: 1 }, twoPointLine('line', 'Прямая')],
  },
  {
    kind: 'construct-projection',
    title: 'Построить проекцию точки вдоль прямой',
    group: 'constructions',
    method: 'Через точку проводится прямая, параллельная направлению проектирования; проекция — точка её пересечения с плоскостью.',
    formulaTex: "KK'\\parallel l,\\quad K'\\in\\alpha",
    slots: [
      { key: 'point', label: 'Точка', count: 1 },
      twoPointLine('direction', 'Направление проектирования'),
      { ...threePointPlane('plane', 'Плоскость проекции'), planeDefinitions: true },
    ],
  },
];

/** Product-owned catalog wording follows the active language without rebuilding task structure. */
export const TASK_SPECS: TaskSpec[] = TASK_SOURCES.map((source) => ({
  ...source,
  get title() {
    return tr(source.title);
  },
  get method() {
    return tr(source.method);
  },
  get formulaTex() {
    return tr(source.formulaTex);
  },
  slots: source.slots.map((slot) => ({
    ...slot,
    get label() {
      return tr(slot.label);
    },
    get hint() {
      return slot.hint === undefined ? undefined : tr(slot.hint);
    },
  })),
}));

export function getTaskSpec(kind: TaskKind): TaskSpec {
  const spec = TASK_SPECS.find((s) => s.kind === kind);
  if (!spec) throw new Error(tr('Неизвестный тип задачи: {{0}}', [kind]));
  return spec;
}

/** Figure-capable fields default to the figure unless the task requires an explicit object choice. */
export function targetDefault(field: SlotSpec): string | null {
  return field.defaultTarget === null || !targetTakes(field.target, 'figure') ? null : FIGURE_TARGET;
}

/** A target is read by its field role; numerator and denominator are never merged or reordered. */
export function taskTargetAt(kind: TaskKind, slots: Readonly<Record<string, SlotValue>>, key: string): string | null {
  const field = getTaskSpec(kind).slots.find((slot) => slot.key === key && slot.target !== undefined);
  return field ? (slotIds(slots[key])[0] ?? targetDefault(field)) : null;
}

/** Ordered target fields, including an explicit missing choice. */
export function taskTargets(kind: TaskKind, slots: Readonly<Record<string, SlotValue>>): readonly { key: string; target: string | null }[] {
  return getTaskSpec(kind)
    .slots.filter((slot) => slot.target !== undefined)
    .map((slot) => ({ key: slot.key, target: taskTargetAt(kind, slots, slot.key) }));
}

/** Legacy single-target reader; multi-target consumers use taskTargets or taskTargetAt. */
export function taskTarget(kind: TaskKind, slots: Readonly<Record<string, SlotValue>>): string | null {
  return taskTargets(kind, slots)[0]?.target ?? null;
}

/**
 * The tasks about the section of a polyhedron by a plane: its area, its kind, and the
 * construction itself. All build the same section on the drawing and offer the same
 * «Построить сечение на чертеже».
 */
export function isSectionTask(kind: TaskKind): boolean {
  return kind === 'section' || kind === 'section-kind' || kind === 'construct-section';
}

/**
 * The answer comes from a round body's own formula rather than from a vector argument on
 * the figure.
 *
 * Three task kinds accept either object. With a cylinder, cone or sphere chosen the
 * coordinate code runs the school formulas of that body (D-091: the displayed argument is
 * the one actually used, so it is labelled «По формулам тела» and offers no comparison).
 * With the polyhedron chosen the very same kinds are ordinary figure tasks and keep the
 * ordinary method list.
 */
export function usesBodyFormulas(kind: TaskKind, target: string | null): boolean {
  // The figure and a polyhedron on points are measured by their faces, the round bodies by formula.
  if (!target || target === FIGURE_TARGET || isPolyhedronId(target)) return false;
  return kind === 'solid-volume' || kind === 'solid-surface-area' || kind === 'section';
}

/**
 * What a drawing object stands for in a statement: a point, a line (given by two of its
 * points), a plane (given by a face), or a solid.
 *
 * The rule of what a field accepts is written once, here beside the field itself, and is
 * read by both surfaces that fill a field — the click that lands while the field is
 * waiting, and the context-menu entry that names the field. Neither may grow a rule of
 * its own: a vertex must be refused by a plane field in exactly the same words wherever
 * the refusal comes from.
 */
export type StatementRole = 'point' | 'line' | 'plane' | 'body' | 'polyhedron';

/** The field takes an object of this kind. */
export function slotTakes(spec: SlotSpec, role: StatementRole): boolean {
  switch (role) {
    // A solid goes only where a solid is asked for; every other field holds point ids.
    case 'body':
    case 'polyhedron':
      return targetTakes(spec.target, role);
    // A face fixes a plane and nothing else: a field of three triangle vertices also
    // wants three points, but whoever clicked a quadrilateral face did not mean that.
    case 'plane':
      return Boolean(spec.plane);
    // A line brings both of its ends at once, so it needs room for two.
    case 'line':
      return spec.target === undefined && spec.count >= 2;
    case 'point':
      return spec.target === undefined;
  }
}

/**
 * A plane field holding a plane given by its construction (D-097): the same record the
 * section on the drawing holds, with point ids in the role order of its form.
 */
export interface PlaneSlotValue {
  refs: string[];
  form: PlaneForm;
}

/**
 * What a task field holds: point ids (or a body id in a target field), or — in a plane field
 * that accepts it (`SlotSpec.planeDefinitions`) — a constructed plane. A plane
 * through three points is always the list, never an object: one spelling per plane.
 */
export type SlotValue = string[] | PlaneSlotValue;

type SlotValueLike = readonly string[] | Readonly<PlaneSlotValue>;

/** The field holds a plane given by its construction. */
export function isPlaneSlotValue(value: SlotValueLike | undefined): value is Readonly<PlaneSlotValue> {
  return value !== undefined && !Array.isArray(value);
}

/**
 * Every id the field names, whatever it holds. The reader for everything that treats a field
 * as a set of dependencies — validation, deletion, renaming, what the statement forces onto
 * the drawing — and has no business interpreting a plane.
 */
export function slotIds(value: SlotValueLike | undefined): string[] {
  if (value === undefined) return [];
  return isPlaneSlotValue(value) ? [...value.refs] : [...value];
}

/**
 * The plane a plane field names, in the shape every plane reader takes; `null` for an empty
 * field. Three point ids read as a plane through points — possibly not yet a whole one, which
 * `readPlaneRef` decides.
 */
export function slotPlaneRef(value: SlotValueLike | undefined): PlaneRef | null {
  if (value === undefined) return null;
  if (isPlaneSlotValue(value)) return { refs: value.refs, form: value.form };
  return value.length === 0 ? null : { refs: value };
}

/**
 * The field holds a value the teacher chose.
 *
 * This is not `slotFilled`: a field of three points holding one is not full, but it is not
 * untouched either. And it is not the resolved display of the placeholder: «что сечём»
 * shows the polyhedron by default, with the vertices of the figure behind the label, while
 * the field itself is still empty.
 */
export function slotHasValue(value: SlotValueLike | undefined): boolean {
  return value !== undefined && (isPlaneSlotValue(value) || value.length > 0);
}

/** Two field values are the same value — the same ids in the same order, the same form. */
export function sameSlotValue(a: SlotValueLike | undefined, b: SlotValueLike | undefined): boolean {
  const planeA = isPlaneSlotValue(a) ? a.form : undefined;
  const planeB = isPlaneSlotValue(b) ? b.form : undefined;
  if (planeA !== planeB) return false;
  const idsA = slotIds(a);
  const idsB = slotIds(b);
  return idsA.length === idsB.length && idsA.every((id, index) => id === idsB[index]);
}

/**
 * Why a plane field refuses a plane given by parallelism: every field but the ones that say
 * otherwise (`planeDefinitions`) keeps holding three points. One sentence for the reducer,
 * the solver and the task-book loader.
 */
export function threePointPlaneOnly(spec: Pick<SlotSpec, 'label'>): string {
  return tr('Поле «{{0}}» принимает только плоскость по трём точкам', [spec.label]);
}

/** Whether a task's plane field can hold the selected construction, before geometry is resolved. */
export function planeFieldFormRefusal(spec: SlotSpec, form: PointPlaneForm | undefined): string | null {
  if (form === undefined) return null;
  if (isSolverBlindForm(form)) {
    if (form === 'equation') return EQUATION_PLANE_TASK;
    if (form === 'tangent-generator') return TANGENT_PLANE_TASK;
    return FRAME_PLANE_TASK;
  }
  if (!spec.planeDefinitions) return threePointPlaneOnly(spec);
  return form === 'perpendicular-line' && !spec.perpendicularPlane ? PERPENDICULAR_PLANE_TASK : null;
}

/** The field is complete when its construction is admitted and all its roles are filled. */
export function slotFilled(spec: SlotSpec, chosen: SlotValueLike | undefined): boolean {
  if (isPlaneSlotValue(chosen)) return planeFieldFormRefusal(spec, chosen.form) === null && typeof readPlaneRef(chosen) !== 'string';
  return (chosen?.length ?? 0) >= spec.count;
}

/** What every solver is given: the exact task as the board and the tests assemble it (`assembleSolveInput`). */
export interface SolveInput {
  method?: SolutionMethod;
  /** A lateral surface, a quotient by pi, or both. Absent means the ordinary measure. */
  solidMeasure?: SolidMeasureOptions;
  /** Task curriculum context, assembled from structural source metadata; never persisted. */
  chapter?: Chapter;
  /** Explicit allowed school chapters; absent permits the supported syllabus, and unverified paths refuse. */
  curriculum?: ExplicitCurriculum;
  /**
   * The route the teacher chose (`routes.ts`). A route producer that gets a code it cannot
   * honour solves the default route and sets `Solution.routeFallback` (`chooseRoute`).
   */
  route?: RouteCode;
  /** Semantic definitions and template parameters used as school-proof premises. */
  scene?: Scene;
  slots: Record<string, Pt[]>;
  /** The figure's faces in traversal order — needed for the section. */
  faces?: V3[][];
  /** Why geometric operations on the figure's surface are blocked. */
  surfaceError?: string | null;
  /**
   * By slot key: a point the slot names that the figure could not place, as the sentence
   * that says why (`slotsToPoints`). Such a point is missing from `slots`, and the refusal
   * names it rather than counting the points that are left.
   */
  unresolved?: Record<string, string>;
  /** All points of the scene — the vertices of the section are labelled from them. */
  allPoints?: Pt[];
  /** The round bodies of the scene — they can be chosen as the subject of a section. */
  bodies?: { id: string; label: string; geometry: BodyGeometry }[];
  /** Polyhedra on chosen points (`polyhedronSolveInputs`): measured and named, never cut (D-001). */
  polyhedra?: {
    id: string;
    label: string;
    /** The letters of its vertices in the order they were chosen. */ name: string;
    /** Their ids, in the same order. */ refs: string[];
    faces: V3[][];
    error: string | null;
  }[];
  /** Compatibility target by task kind, retained for tasks with exactly one body field. */
  targets?: Record<string, string>;
  /** Target objects by ordered field role; dual-body questions never read the legacy kind map. */
  targetSlots?: Readonly<Record<string, string>>;
  /** The quantity the scene's lengths are written in; the coordinates are its dimensionless coefficients. */
  scale?: MeasureScale | null;
  /**
   * By slot key: a plane field holding a plane given by parallelism (D-097), read by
   * `slotsToPoints` — its construction, or why it fixes no plane. Such a field's `slots` entry
   * holds only the points the plane passes through. A field of three points is not here:
   * `planeOfSlot` reads it from `slots`, so an input built by hand needs nothing more.
   */
  planes?: Record<string, GivenPlane | string>;
  /**
   * The faces and planes the task itself names, as points in the order it writes them, most
   * authoritative first (`src/solve/planeNames.ts`). Absent: every face keeps the platform's own name.
   */
  planeNames?: PlaneNaming;
}
