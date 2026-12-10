import type { SolidMeasureOptions } from '../solve/solidMeasureOptions';
import type { ClassVariantsSet } from './classVariantsTypes';
import type { StatementQuestionParts } from './statementQuestionParts';
import type { ProjectionBase } from '../geometry/project';
import type { MeasureScale } from '../math/dimension';
import type { Scene } from '../model/types';
import type { LabelScale, Projection, ViewportFlags } from '../scene/view';
import type { RouteCode } from '../solve/routes';
import type { SlotValue, SolutionMethod, TaskKind } from '../solve/types';
import type { StoredSolutionProgress } from './solutionProgressTypes';

export const DOCUMENT_FORMAT = 'stereometry-document' as const;
export const DOCUMENT_VERSION = 45 as const;

/**
 * What the central column shows. How many panels is a separate question, `withFigure`.
 *
 * `'sketch'` opens the flat, non-exact “Sketch” page (`Scene.sketch`). It honours
 * `withFigure` like the net and the projection do, with one difference of its own: it is
 * the view that also works in a document with no figure at all, and there the pairing is
 * not offered, because there would be nothing to put beside it (`pairAvailable` in
 * `App.tsx`).
 */
export type CenterView = 'figure' | 'net' | 'projection' | 'sketch';

export type DocumentSource = 'new' | 'library' | 'import' | 'share' | 'user' | 'recovery';

/**
 * How “Next step” opens a step of the solution.
 *
 * `'full'` opens the whole step at once. `'question'` — “Reveal steps in two taps” — opens it in
 * two presses: first its title and its cues on the drawing, so the class can say what to
 * compute, then its formulas and note.
 */
export type StepReveal = 'full' | 'question';

/** The codes in the order the document accepts them. */
export const STEP_REVEALS: readonly StepReveal[] = ['full', 'question'];

type StatementGenerator =
  | {
      kind: 'scene';
      /** The teacher's source premises, independent of the generated question. Empty text omits the premise paragraph. */
      commonGivens?: string;
    }
  | { kind: 'library'; taskId: string };

export type StatementState = (
  | {
      mode: 'plain';
      /** Ordinary authored text that is not synchronised with the scene. */
      text: string;
      /** Whether the teacher changed the starting template of the chosen task type. */
      edited: boolean;
    }
  | {
      mode: 'scene';
      /** With explicit parts these nodes hold the common givens. */
      nodes: StatementNode[];
      /** The code that regenerates untouched product copy in the reader's language. */
      generator?: StatementGenerator;
      /** Whether the teacher changed the starting template of the chosen task type. */
      edited: boolean;
    }
) & {
  /** Ordered prompts with the position of the current mathematical question. */
  parts?: StatementQuestionParts;
};

/** Generated copy persists as codes; authored copy persists exactly as entered. */
export type StoredStatementState = StatementState | { mode: 'generated'; generator: StatementGenerator; parts?: StatementQuestionParts };

export function storedStatement(statement: StatementState): StoredStatementState {
  if (statement.mode === 'plain') return statement;
  const { generator, ...authored } = statement;
  return !statement.edited && generator
    ? { mode: 'generated', generator, ...(statement.parts ? { parts: statement.parts } : {}) }
    : authored;
}

export function sceneCommonGivens(statement: StatementState): string | undefined {
  return statement.mode === 'scene' && !statement.edited && statement.generator?.kind === 'scene'
    ? statement.generator.commonGivens
    : undefined;
}

export const STATEMENT_POINT_WORDINGS = ['coordinates', 'name', 'round-measure', 'offset-length'] as const;
export const STATEMENT_FIELD_WORDINGS = [
  'plane-subject',
  'plane-object',
  'plane-instrumental',
  'plane-dative',
  'dihedral-side',
  'solid-name',
] as const;
export type StatementPointWording = (typeof STATEMENT_POINT_WORDINGS)[number];
export type StatementFieldWording = (typeof STATEMENT_FIELD_WORDINGS)[number];

export type StatementReference =
  /** Includes the current mathematical figure kind, rather than its name alone. */
  | { kind: 'figure'; definition?: true }
  /** Includes the point's current relative construction, rather than its name alone. */
  | { kind: 'point'; pointId: string; definition?: true; wording?: StatementPointWording }
  | { kind: 'line'; a: string; b: string }
  | { kind: 'face'; refs: string[] }
  /** A round body of the scene: a cylinder, a cone or a sphere. */
  | { kind: 'body'; bodyId: string }
  /** A polyhedron on chosen points: measured, never cut (D-001). */
  | { kind: 'polyhedron'; polyhedronId: string }
  /**
   * `clause` includes the current parameter label and value, or the whole sentence part of
   * a phrase choice (“vertex A₁ is projected to the midpoint of AB”). A reference saved
   * without it remains a value-only insertion after the teacher's own words.
   */
  | { kind: 'parameter'; key: string; clause?: true }
  /** Wording changes the grammatical role of the live value in prose. The field itself keeps its usual label. */
  | { kind: 'taskField'; key: string; wording?: StatementFieldWording };

export type StatementNode = { id: string; kind: 'text'; text: string } | { id: string; kind: 'reference'; reference: StatementReference };

let statementNodeSequence = 0;

export function createStatementNodeId(): string {
  statementNodeSequence += 1;
  return `statement-${Date.now().toString(36)}-${statementNodeSequence.toString(36)}`;
}

export function statementTextNode(text: string): StatementNode {
  return { id: createStatementNodeId(), kind: 'text', text };
}

export function statementReferenceNode(reference: StatementReference): StatementNode {
  return { id: createStatementNodeId(), kind: 'reference', reference };
}

/** How many variants of a task are asked for: the dialog's field and the stored set both obey it. */
export const VARIANTS_COUNT = { default: 4, min: 2, max: 40 } as const;

/**
 * What bounds a stored set of problem variants, enforced by `parseDocument`. The dialog never builds a set beyond
 * them: the variants are never more than the largest count (`VARIANTS_COUNT.max`), the teacher's own included;
 * `excluded` is longer because every replacement leaves one set of numbers behind.
 */
export const CLASS_VARIANTS_LIMITS = { variants: VARIANTS_COUNT.max, excluded: 200, params: 16, keyLength: 32, valueLength: 64 } as const;

export type {
  ClassVariantSource,
  ClassVariantsPrint,
  StoredClassVariant,
  PinnedClassVariant,
  ClassVariantsSet,
  ClassVariantsPreservation,
} from './classVariantsTypes';

export interface DocumentProvenance {
  source: DocumentSource;
  templateId: string | null;
  libraryTaskId: string | null;
}

/**
 * How the teacher prepared the presentation.
 *
 * It is saved together with the task but is not the task: undo does not reach here, and the
 * solution does not go stale because of it. The boundary is drawn by the intent "continue the
 * lesson": the chosen drawing survives a link and a file; hovering, open windows and the
 * current gesture do not. Validated solution disclosure is stored separately from this setup.
 */
export interface PresentationState {
  centerView: CenterView;
  /** Whether the solid figure stands beside the flat drawing. */
  withFigure: boolean;
  /** What the detached drawing is built relative to; null — "the first face of the figure". */
  projectionBase: ProjectionBase | null;
  flags: ViewportFlags;
  /**
   * Length and area written next to the selected object in the 3D scene itself.
   *
   * Off until the teacher asks for it. A click on the figure in front of the class is a
   * question about the object, not a request to publish the answer of the very task on
   * the board: the area of a face and the length of an edge are what the class is asked
   * to find. The switch stays, so a size can still be shown right where the line is.
   */
  sceneMeasures: boolean;
  /** Length labels on flat drawings. */
  netLengths: boolean;
  projectionLengths: boolean;
  projectionHeights: boolean;
  /** Measurement labels for a true-shape drawing of a scene object or authored step, including its fallback. */
  trueShapeLengths: boolean;
  trueShapeHeights: boolean;
  /** The axes of a drawing that stands on a coordinate plane, with their numbers. */
  projectionAxes: boolean;
  /**
   * How large the readable parts of every drawing are — see `LabelScale`.
   *
   * Not a member of `ViewportFlags`: that type is the booleans handed to
   * `Viewport.setFlags`, and a scale is neither on nor off. It has its own field and
   * its own setter, and the flat drawings read it directly.
   */
  labelScale: LabelScale;
  /**
   * How the 3D scene is drawn — see `Projection`. A drawing convention prepared with the
   * lesson, unlike the camera pose, which is not saved (D-016).
   */
  projection: Projection;
  /**
   * How the teacher means to walk the class through the solution — see `StepReveal`.
   *
   * The way of opening steps belongs to presentation preparation; the current disclosure is
   * bound separately to the reproduced argument in `solutionProgress` (D-016).
   */
  stepReveal: StepReveal;
}

export const DEFAULT_PRESENTATION: PresentationState = {
  centerView: 'figure',
  withFigure: true,
  projectionBase: null,
  flags: { labels: true, axes: true, grid: true, faces: true, coords: false, dashed: true, unitVectors: false, axisNumbers: false },
  sceneMeasures: false,
  netLengths: true,
  projectionLengths: true,
  projectionHeights: true,
  trueShapeLengths: false,
  trueShapeHeights: false,
  projectionAxes: true,
  labelScale: 'normal',
  projection: 'perspective',
  stepReveal: 'full',
};

/**
 * The document stores the mathematical statement, presentation setup and bounded solution
 * progress. Progress is intent and disclosure, never a saved proof: it is revalidated on open.
 * Camera, tools, hovering and open windows remain workspace state (D-016).
 *
 * The format is language-independent: codes instead of labels (`scale.unit === 'cm'`,
 * `template.id === 'cube'`), an empty title instead of the automatic «Куб» (Cube).
 */
export interface DocumentState {
  format: typeof DOCUMENT_FORMAT;
  version: typeof DOCUMENT_VERSION;
  documentId: string;
  revision: number;
  scene: Scene;
  taskKind: TaskKind;
  solidMeasure?: SolidMeasureOptions;
  /** The prepared explanation; disclosure is bound separately to a reproduced argument. */
  solutionMethod: SolutionMethod;
  /**
   * The route of that method the teacher chose (stage 7), as a language-independent code over
   * point ids (D-021); the label is built at display time. Absent means the default route. The
   * code is per method, so changing the method clears it, and a code that no longer fits the data
   * falls back to the default in the solver (`Solution.routeFallback`) instead of being erased.
   */
  solutionRoute?: RouteCode;
  slots: Record<string, SlotValue>;
  statement: StoredStatementState;
  /** The quantity in which all the scene's lengths are written. */
  scale: MeasureScale;
  provenance: DocumentProvenance;
  figureEdited: boolean;
  presentation: PresentationState;
  /**
   * The set of problem variants of this task, when the teacher printed or edited one. Absent means none.
   * It is a document edit like any other (undo, save, cloud, file, link), except that publication to the
   * shared task book leaves it out (`publicationPayload`).
   */
  classVariants?: ClassVariantsSet;
  /** Language-independent choices and disclosure; fresh proof validation precedes restoration. */
  solutionProgress?: StoredSolutionProgress;
}

/** A published problem starts neutral; the author's class variants and solution progress stay with their work. */
export function publicationPayload(document: DocumentState): DocumentState {
  const { classVariants: _own, solutionProgress: _progress, ...task } = document;
  return task;
}

/**
 * How the scene relates to the cloud. Filled in by the local layer on read and not stored in
 * the document itself — like `incompatible`.
 */
export type SceneSyncState =
  /** The cloud is not connected: the scene lives only in this browser. */
  | 'local'
  /** There is an account, the changes have not been sent yet. */
  | 'pending'
  /** Sent to the cloud. */
  | 'synced'
  /** Sending failed — it will be retried. */
  | 'failed';

/** One and the same envelope for IndexedDB, a file and the cloud. */
export interface DocumentEnvelope<Payload = DocumentState> {
  envelope: 'stereometry-envelope';
  version: 1;
  documentId: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  source: DocumentSource;
  /** Authored title; an empty value is displayed through `documentDisplayTitle`. */
  title: string;
  payload: Payload;
  /**
   * The content is written in a format this version cannot open. Set on read and not stored:
   * such a record cannot be opened, but it must not be lost either — it stays visible and
   * available for export.
   */
  incompatible?: true;
  /** The synchronisation state; set by the local layer on read. */
  sync?: SceneSyncState;
}

/** Raw unreadable records remain exportable, while valid reads expose normalized documents. */
export type ReadDocumentEnvelope = DocumentEnvelope | (DocumentEnvelope<unknown> & { incompatible: true });

export function createDocumentId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    // Plain-http hosts and some embedded webviews do not provide randomUUID outside a secure context.
  }
  return `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function envelopeDocument(
  payload: DocumentState,
  previous?: Pick<DocumentEnvelope, 'createdAt'>,
  now = new Date().toISOString(),
): DocumentEnvelope {
  return {
    envelope: 'stereometry-envelope',
    version: 1,
    documentId: payload.documentId,
    revision: payload.revision,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
    source: payload.provenance.source,
    title: payload.scene.title,
    payload,
  };
}

export function copyDocument(document: DocumentState, source: DocumentSource = 'user'): DocumentState {
  return {
    ...document,
    documentId: createDocumentId(),
    revision: 1,
    provenance: { ...document.provenance, source },
  };
}
