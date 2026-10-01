import type { ProjectionBase } from '../geometry/project';
import type { MeasureScale } from '../math/dimension';
import { PLAIN_SCALE } from '../math/dimension';
import type { Scene } from '../model/types';
import type { LabelScale, Projection, ViewportFlags } from '../scene/view';
import type { RouteCode } from '../solve/routes';
import type { SlotValue, SolutionMethod, TaskKind } from '../solve/types';

export const DOCUMENT_FORMAT = 'stereometry-document' as const;
export const DOCUMENT_VERSION = 19 as const;

/**
 * На что смотрим в центральной колонке. Сколько панелей — отдельный вопрос, `withFigure`.
 *
 * `'sketch'` opens the flat, non-exact «Набросок» page (`Scene.sketch`). It honours
 * `withFigure` like the net and the projection do, with one difference of its own: it is
 * the view that also works in a document with no figure at all, and there the pairing is
 * not offered, because there would be nothing to put beside it (`pairAvailable` in
 * `App.tsx`).
 */
export type CenterView = 'figure' | 'net' | 'projection' | 'sketch';

export type DocumentSource = 'new' | 'library' | 'import' | 'share' | 'user' | 'recovery';

/**
 * How «Следующий шаг» opens a step of the solution.
 *
 * `'full'` opens the whole step at once. `'question'` — «Шаг в два касания» — opens it in
 * two presses: first its title and its cues on the drawing, so the class can say what to
 * compute, then its formulas and note.
 */
export type StepReveal = 'full' | 'question';

/** The codes in the order the document accepts them. */
export const STEP_REVEALS: readonly StepReveal[] = ['full', 'question'];

export type StatementState =
  | {
      mode: 'plain';
      /** Обычный авторский текст, который не синхронизируется со сценой. */
      text: string;
      /** Менял ли учитель стартовый шаблон выбранного типа задачи. */
      edited: boolean;
    }
  | {
      mode: 'scene';
      /** Текст и предметные ссылки образуют одно редактируемое условие. */
      nodes: StatementNode[];
      /** Менял ли учитель стартовый шаблон выбранного типа задачи. */
      edited: boolean;
    };

export type StatementReference =
  | { kind: 'figure' }
  | { kind: 'point'; pointId: string }
  | { kind: 'line'; a: string; b: string }
  | { kind: 'face'; refs: string[] }
  /** Круглое тело сцены: цилиндр, конус или шар. */
  | { kind: 'body'; bodyId: string }
  /** A polyhedron on chosen points: measured, never cut (D-001). */
  | { kind: 'polyhedron'; polyhedronId: string }
  /**
   * `clause` makes the reference stand for the whole sentence part of a `given: 'phrase'`
   * choice («вершина A₁ проектируется в середину AB»), not for the option's accusative
   * label alone; a reference saved without it keeps reading after its own words.
   */
  | { kind: 'parameter'; key: string; clause?: true }
  | { kind: 'taskField'; key: string };

export type StatementNode =
  | { id: string; kind: 'text'; text: string }
  | { id: string; kind: 'reference'; reference: StatementReference };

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

export interface DocumentProvenance {
  source: DocumentSource;
  templateId: string | null;
  libraryTaskId: string | null;
}

/**
 * Как учитель подготовил показ.
 *
 * Сохраняется вместе с задачей, но задачей не является: отмена сюда не заходит,
 * решение от этого не устаревает. Граница проведена по намерению «продолжить урок»:
 * выбранный чертёж переживает ссылку и файл, а раскрытие ответа, наведение, открытые окна
 * и текущий жест — нет.
 */
export interface PresentationState {
  centerView: CenterView;
  /** Стоит ли объёмная фигура рядом с плоским чертежом. */
  withFigure: boolean;
  /** Относительно чего строится выносной чертёж; null — «первая грань фигуры». */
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
  /** Подписи длин на плоских чертежах. */
  netLengths: boolean;
  projectionLengths: boolean;
  projectionHeights: boolean;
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
   * The way of opening steps is prepared with the lesson; how far they have been opened is
   * not (D-016): the document never says which step is showing, or at which stage.
   */
  stepReveal: StepReveal;
}

export const DEFAULT_PRESENTATION: PresentationState = {
  centerView: 'figure',
  withFigure: true,
  projectionBase: null,
  flags: { labels: true, axes: true, grid: true, faces: true, coords: false, dashed: true },
  sceneMeasures: false,
  netLengths: true,
  projectionLengths: true,
  projectionHeights: true,
  labelScale: 'normal',
  projection: 'perspective',
  stepReveal: 'full',
};

/**
 * Документ состоит из двух слоёв: математическая постановка и подготовка показа.
 * Камера, режим работы, раскрытие решения, наведение и открытые окна сюда не входят —
 * это состояние идущей работы, а не сохранённого урока.
 *
 * Формат языконезависим: коды вместо подписей (`scale.unit === 'cm'`,
 * `template.id === 'cube'`), пустое название вместо автоматического «Куб».
 */
export interface DocumentState {
  format: typeof DOCUMENT_FORMAT;
  version: typeof DOCUMENT_VERSION;
  documentId: string;
  revision: number;
  scene: Scene;
  taskKind: TaskKind;
  /** The prepared explanation; answer visibility and step progress remain transient. */
  solutionMethod: SolutionMethod;
  /**
   * The route of that method the teacher chose (stage 7), as a language-independent code over
   * point ids (D-021); the label is built at display time. Absent means the default route. The
   * code is per method, so changing the method clears it, and a code that no longer fits the data
   * falls back to the default in the solver (`Solution.routeFallback`) instead of being erased.
   */
  solutionRoute?: RouteCode;
  slots: Record<string, SlotValue>;
  statement: StatementState;
  /** Величина, в которой записаны все длины сцены. */
  scale: MeasureScale;
  provenance: DocumentProvenance;
  figureEdited: boolean;
  presentation: PresentationState;
}

/**
 * Как сцена соотносится с облаком. Заполняется локальным слоем при чтении и в самом
 * документе не хранится — как и `incompatible`.
 */
export type SceneSyncState =
  /** Облако не подключено: сцена живёт только в этом браузере. */
  | 'local'
  /** Аккаунт есть, изменения ещё не отправлены. */
  | 'pending'
  /** Отправлено в облако. */
  | 'synced'
  /** Отправить не удалось — будет повторено. */
  | 'failed';

/** Одинаковая оболочка для IndexedDB, файла и облака. */
export interface DocumentEnvelope {
  envelope: 'stereometry-envelope';
  version: 1;
  documentId: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  source: DocumentSource;
  /** Название, введённое человеком; пустое — значит показать `sceneDisplayTitle`. */
  title: string;
  payload: DocumentState;
  /**
   * Содержимое записано в формате, который эта версия открыть не может. Проставляется
   * при чтении и не хранится: такую запись нельзя открыть, но и терять её нельзя —
   * она остаётся видимой и доступной для экспорта.
   */
  incompatible?: true;
  /** Состояние синхронизации; проставляется локальным слоем при чтении. */
  sync?: SceneSyncState;
}

export function createDocumentId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    // file:// и некоторые встроенные webview не дают randomUUID вне secure context.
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

export const DEFAULT_SCALE = PLAIN_SCALE;
