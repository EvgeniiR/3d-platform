/** Состояние площадки и все действия над ним. */

import type { ProjectionBase } from '../geometry/project';
import { vApprox } from '../math/vec3';
import { dragToDef } from '../model/drag';
import { bodyTargetToPointDef } from '../model/bodySurface';
import { bodyRefs, resolveBodies } from '../model/bodies';
import { faceClickToSpot, type FaceSpot, type Vec } from '../model/onFace';
import { segmentClickToPlacement, type SegmentCrossing } from '../model/onSegment';
import { computeFigure, topologyEdgeKeys } from '../model/figure';
import {
  addPoint,
  definitionRefs,
  emptyScene,
  findPoint,
  findPointAt,
  resolveScene,
  sameDefinition,
  rebuildFromTemplate,
  sceneFromTemplate,
  suggestAuxName,
  suggestVertexName,
  updateBody,
  updateCircle,
  updatePoint,
  withBody,
  withCircle,
  withSegment,
  withoutBody,
  withoutCircle,
  withoutPoint,
} from '../model/scene';
import { TEMPLATES, defaultParams, getTemplate } from '../model/templates';
import type { NewBody, PointDef, Scene, SceneCircle, Segment } from '../model/types';
import type { SegmentColor } from '../scene/palette';
import { FIGURE_TARGET, getTaskSpec, type TaskKind } from '../solve/types';
import type { DragAxis, FacePickHit, ViewportFlags } from '../scene/viewport';
import { loadLibraryTask, type LibraryTask } from '../tasks/library';
import {
  DEFAULT_PRESENTATION,
  DOCUMENT_FORMAT,
  DOCUMENT_VERSION,
  type CenterView,
  createDocumentId,
  statementTextNode,
  type DocumentProvenance,
  type DocumentState,
  type StatementReference,
  type StatementState,
  type StatementNode,
} from './document';
import { canonicalDocument } from './persist';
import { PLAIN_SCALE, sameScale, type MeasureScale } from '../math/dimension';
import { createSceneStatement, statementReferences, statementText } from '../tasks/statement';

/**
 * 'select' — выбор объектов для условия задачи,
 * 'points' — постановка точек щелчком по грани,
 * 'draw'   — построение отрезков,
 * 'move'   — перетаскивание точек мышью.
 */
export type InteractionMode = 'select' | 'points' | 'draw' | 'move';

// Вид центральной колонки входит в сохраняемый документ, поэтому и объявлен там.
export type { CenterView } from './document';

/** Снимок всей математической постановки: она отменяется как один согласованный документ. */
export interface Snapshot {
  scene: Scene;
  taskKind: TaskKind;
  slots: Record<string, string[]>;
  statement: StatementState;
  scale: MeasureScale;
  figureEdited: boolean;
}

export interface History {
  past: Snapshot[];
  future: Snapshot[];
}

/** Глубина отмены: дальше история стоит памяти больше, чем приносит пользы. */
const HISTORY_LIMIT = 30;

/** За сколько миллисекунд подряд идущие правки одного поля считаются одной. */
const COALESCE_MS = 600;

const EMPTY_HISTORY: History = { past: [], future: [] };

export interface AppState {
  documentId: string;
  revision: number;
  scene: Scene;
  templateId: string;
  templateParams: Record<string, string>;
  templateError: string | null;
  mode: InteractionMode;
  /** Первая точка при построении отрезка. */
  pendingSegmentStart: string | null;
  /** Новые точки незавершённого отрезка; после завершения владение перейдёт к нему. */
  pendingSegmentPointIds: string[];
  taskKind: TaskKind;
  slots: Record<string, string[]>;
  activeSlot: string | null;
  statement: StatementState;
  provenance: DocumentProvenance;
  libraryTaskId: string | null;
  solved: boolean;
  /** Было рассчитанное решение, но математическая постановка после этого изменилась. */
  solutionStale: boolean;
  /** Сколько шагов решения раскрыто. */
  revealed: number;
  /** Какой шаг подсвечен в сцене; null — итоговый кадр. */
  activeStepId: string | null;
  hideAnswer: boolean;
  /** Привязывать ли щелчок по грани к её узлам и сетке четвертей. */
  faceSnap: boolean;
  /** Куда ведёт перенос свободной точки: по горизонтали или по высоте. */
  dragAxis: DragAxis;
  flags: ViewportFlags;
  centerView: CenterView;
  /** Стоит ли объёмная фигура рядом с плоским чертежом. При `centerView: 'figure'` не значит ничего. */
  withFigure: boolean;
  /** Подписывать ли на развёртке длины рёбер — по ним считают площадь поверхности. */
  netLengths: boolean;
  /** Относительно чего строится выносной чертёж; null — «первая грань фигуры». */
  projectionBase: ProjectionBase | null;
  /** Подписывать ли на выносном чертеже длины неискажённых линий. */
  projectionLengths: boolean;
  /** Подписывать ли расстояния от точек до плоскости чертежа. */
  projectionHeights: boolean;
  /** Величина, в которой записаны все длины сцены: просто числа, масштаб a или единица длины. */
  scale: MeasureScale;
  /** Выбранный в редакторе отрезок; это состояние интерфейса, оно не сохраняется. */
  selectedSegmentId: string | null;
  /** Счётчик, по изменению которого камера заново подгоняется под фигуру. */
  refitToken: number;
  message: string | null;
  /** Вершины шаблонной фигуры правились руками — «Построить» вернёт заготовку. */
  figureEdited: boolean;
  /** Идёт перетаскивание: пока оно идёт, решение не пересчитывается. */
  dragging: boolean;
  history: History;
  /** Что правили последним — чтобы посимвольный ввод не забивал историю. */
  lastEdit: { key: string; time: number } | null;
}

export type Action =
  | { type: 'set-template'; id: string }
  | { type: 'set-template-param'; key: string; value: string }
  /** Вернуть вершинам координаты заготовки после ручных правок. */
  | { type: 'restore-template' }
  | { type: 'reset-figure' }
  | { type: 'set-point-coord'; id: string; axis: 'x' | 'y' | 'z'; value: string }
  | { type: 'rename-point'; id: string; name: string }
  | { type: 'add-vertex' }
  | { type: 'remove-point'; id: string }
  | { type: 'add-derived-point'; def: PointDef; name?: string }
  | { type: 'add-face-circle'; kind: SceneCircle['kind']; refs: string[] }
  | { type: 'remove-circle'; id: string }
  | { type: 'add-body'; body: NewBody }
  | { type: 'remove-body'; id: string }
  | { type: 'set-body-color'; id: string; color: SegmentColor }
  | { type: 'toggle-body-bold'; id: string }
  | { type: 'set-circle-color'; id: string; color: SegmentColor }
  | { type: 'toggle-circle-bold'; id: string }
  | { type: 'set-point-param'; id: string; key: 'u' | 'v' | 'm' | 'n' | 't'; value: string }
  | { type: 'set-mode'; mode: InteractionMode }
  | { type: 'set-face-snap'; value: boolean }
  | { type: 'set-drag-axis'; axis: DragAxis }
  | { type: 'pick-point'; id: string }
  | { type: 'pick-segment'; ids: [string, string]; at?: [number, number, number]; crossings?: readonly SegmentCrossing[] }
  | { type: 'pick-face'; ids: string[]; hit: FacePickHit }
  | { type: 'pick-body-surface'; def: Extract<PointDef, { kind: 'on-body' }> }
  | { type: 'finish-segment-at'; x: string; y: string; z: string }
  | { type: 'cancel-segment' }
  | { type: 'add-segment'; a: string; b: string }
  | { type: 'remove-segment'; id: string }
  | { type: 'remove-drawn-segments' }
  | { type: 'select-segment'; id: string | null }
  | { type: 'reverse-segment'; id: string }
  | { type: 'toggle-segment-extend'; id: string }
  | { type: 'set-segment-color'; id: string; color: SegmentColor }
  | { type: 'toggle-segment-arrow'; id: string }
  | { type: 'toggle-segment-bold'; id: string }
  | { type: 'set-task-kind'; kind: TaskKind }
  | { type: 'set-active-slot'; key: string | null }
  | { type: 'slot-add-point'; key: string; id: string }
  | { type: 'slot-remove-point'; key: string; index: number }
  | { type: 'restart-slot'; key: string }
  | { type: 'set-slot-target'; key: string; value: string }
  | { type: 'clear-slots' }
  | { type: 'solve' }
  | { type: 'reveal-next'; stepIds: readonly string[] }
  | { type: 'reveal-all'; stepIds: readonly string[] }
  | { type: 'collapse-steps' }
  | { type: 'set-active-step'; id: string | null }
  | { type: 'sync-step-progress'; revealed: number; activeStepId: string | null }
  | { type: 'toggle-hide-answer' }
  | { type: 'set-flag'; key: keyof ViewportFlags; value: boolean }
  | { type: 'set-flags'; flags: ViewportFlags }
  | { type: 'set-center-view'; view: CenterView }
  | { type: 'set-with-figure'; value: boolean }
  | { type: 'set-net-lengths'; value: boolean }
  | { type: 'set-projection-base'; base: ProjectionBase | null }
  | { type: 'set-projection-lengths'; value: boolean }
  | { type: 'set-projection-heights'; value: boolean }
  | { type: 'set-scale'; scale: MeasureScale }
  | { type: 'load-library-task'; task: LibraryTask }
  | { type: 'load-scene'; scene: Scene; title?: string }
  | { type: 'apply-document'; document: DocumentState }
  /**
   * Результат сохранения, вернувшийся к той же задаче: `base` — ревизия, с которой
   * сохранение начиналось.
   */
  | { type: 'apply-saved'; document: DocumentState; base: number }
  | { type: 'set-statement-mode'; mode: StatementState['mode'] }
  | { type: 'set-plain-statement'; text: string }
  | { type: 'set-scene-statement'; nodes: StatementNode[] }
  | { type: 'replace-statement-reference'; id: string; reference: StatementReference }
  | { type: 'set-scene-title'; title: string }
  | { type: 'set-message'; message: string | null }
  | { type: 'drag-start'; id: string }
  | { type: 'drag-move'; id: string; at: [number, number, number] }
  | { type: 'drag-end' }
  | { type: 'drag-cancel' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'refit' };

const DEFAULT_TEMPLATE = 'cube';

/** Оформление одного отрезка. Снимок для отмены кладётся сам: сцена изменилась. */
function styleSegment(
  state: AppState,
  id: string,
  change: (segment: Segment) => Segment,
): AppState {
  return {
    ...state,
    scene: {
      ...state.scene,
      segments: state.scene.segments.map((s) => (s.id === id ? change(s) : s)),
    },
  };
}
function emptySlots(kind: TaskKind): Record<string, string[]> {
  const slots: Record<string, string[]> = {};
  for (const slot of getTaskSpec(kind).slots) slots[slot.key] = [];
  return slots;
}

function firstSlotKey(kind: TaskKind): string | null {
  return getTaskSpec(kind).slots.find((slot) => !slot.target)?.key ?? null;
}

function firstIncompleteSlot(kind: TaskKind, slots: Record<string, string[]>): string | null {
  return getTaskSpec(kind).slots.find(
    (slot) => !slot.target && (slots[slot.key]?.length ?? 0) < slot.count,
  )?.key ?? null;
}

export function createInitialState(): AppState {
  const template = getTemplate(DEFAULT_TEMPLATE) ?? TEMPLATES[0];
  const params = defaultParams(template);
  const built = sceneFromTemplate(template.id, params);
  const kind: TaskKind = 'angle-lines';
  const initial: AppState = {
    documentId: createDocumentId(),
    revision: 1,
    scene: built.ok ? built.scene : emptyScene(),
    templateId: template.id,
    templateParams: params,
    templateError: built.ok ? null : built.error,
    mode: 'select',
    pendingSegmentStart: null,
    pendingSegmentPointIds: [],
    taskKind: kind,
    slots: emptySlots(kind),
    // Нейтральный старт: слот активируется явным действием пользователя (выбор
    // типа задачи, клик по строке слота), а не сразу при первом открытии площадки.
    activeSlot: null,
    statement: { mode: 'plain', text: '', edited: false },
    provenance: { source: 'new', templateId: template.id, libraryTaskId: null },
    libraryTaskId: null,
    solved: false,
    solutionStale: false,
    revealed: 0,
    activeStepId: null,
    hideAnswer: true,
    faceSnap: true,
    dragAxis: 'plane',
    flags: DEFAULT_PRESENTATION.flags,
    centerView: DEFAULT_PRESENTATION.centerView,
    withFigure: DEFAULT_PRESENTATION.withFigure,
    netLengths: DEFAULT_PRESENTATION.netLengths,
    projectionBase: DEFAULT_PRESENTATION.projectionBase,
    projectionLengths: DEFAULT_PRESENTATION.projectionLengths,
    projectionHeights: DEFAULT_PRESENTATION.projectionHeights,
    scale: PLAIN_SCALE,
    selectedSegmentId: null,
    refitToken: 0,
    message: null,
    figureEdited: false,
    dragging: false,
    history: EMPTY_HISTORY,
    lastEdit: null,
  };
  return { ...initial, statement: createSceneStatement(initial) };
}

/** Добавление точки в слот: слот работает как очередь заданной длины. */
function pushIntoSlot(state: AppState, key: string, ids: string[]): AppState {
  const spec = getTaskSpec(state.taskKind).slots.find((s) => s.key === key);
  if (!spec) return state;
  let chosen = [...(state.slots[key] ?? [])];
  for (const id of ids) {
    if (chosen.includes(id)) {
      chosen = chosen.filter((existing) => existing !== id);
      continue;
    }
    chosen.push(id);
    while (chosen.length > spec.count) chosen.shift();
  }
  const slots = { ...state.slots, [key]: chosen };
  // Когда слот заполнен, переходим к следующему незаполненному.
  let activeSlot = state.activeSlot;
  if (chosen.length === spec.count) {
    activeSlot = firstIncompleteSlot(state.taskKind, slots);
  }
  return { ...state, slots, activeSlot, solved: false, revealed: 0, activeStepId: null };
}

/**
 * Точка, соответствующая щелчку по грани: вершина берётся как есть, остальное
 * добавляется в сцену. Повторный щелчок по тому же месту не плодит дубли.
 */
function pointForSpot(
  scene: Scene,
  spot: FaceSpot,
  origin?: 'segment',
): { scene: Scene; id: string; created: boolean } {
  if (spot.kind === 'existing') return { scene, id: spot.id, created: false };
  const twin = scene.points.find((p) => sameDefinition(p.def, spot.def)) ?? findPointAt(scene, spot.def);
  if (twin) return { scene, id: twin.id, created: false };
  const added = addPoint(scene, {
    name: suggestAuxName(scene),
    role: 'aux',
    def: spot.def,
    ...(origin ? { origin } : {}),
  });
  return { scene: added.scene, id: added.id, created: true };
}

function withoutPoints(scene: Scene, ids: readonly string[]): Scene {
  let next = scene;
  for (const id of ids) {
    if (next.points.some((point) => point.id === id)) next = withoutPoint(next, id);
  }
  return next;
}

/** Отмена незавершённого построения убирает созданный им, но ещё ничему не нужный конец. */
function cancelPendingSegment(state: AppState, scene = state.scene): AppState {
  if (state.pendingSegmentStart === null) return state;
  return {
    ...state,
    scene: withoutPoints(scene, state.pendingSegmentPointIds),
    pendingSegmentStart: null,
    pendingSegmentPointIds: [],
    message: null,
  };
}

/**
 * Рёбра многогранника для сцены: их знает не сцена, а её геометрия, поэтому
 * спрашивать приходится в момент действия. Щелчок — не кадр анимации, и оболочка
 * школьной фигуры считается за доли миллисекунды.
 */
function edgesOf(scene: Scene): Set<string> {
  return topologyEdgeKeys(computeFigure(scene, resolveScene(scene)).faces);
}

/** Общая для точек, отрезков и граней логика построения по двум щелчкам. */
function continueSegment(state: AppState, scene: Scene, id: string, created = false): AppState {
  const createdNow = created ? [id] : [];
  if (state.pendingSegmentStart === null) {
    return {
      ...state,
      scene,
      pendingSegmentStart: id,
      pendingSegmentPointIds: createdNow,
      message: null,
    };
  }
  if (state.pendingSegmentStart === id) return cancelPendingSegment(state, scene);
  return {
    ...state,
    scene: withSegment(scene, edgesOf(scene), state.pendingSegmentStart, id, 'drawn'),
    pendingSegmentStart: null,
    pendingSegmentPointIds: [],
    message: null,
  };
}

/** Русское склонение после числа: 1 зависимая, 2 зависимые, 5 зависимых. */
function plural(count: number, one: string, few: string, many: string): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

/** Правка вершины разводит фигуру с заготовкой — об этом стоит сказать в панели. */
function markEdited(state: AppState, role: 'vertex' | 'aux'): boolean {
  return state.figureEdited || (role === 'vertex' && state.scene.template !== null);
}

function dropMissingFromSlots(state: AppState, scene: Scene): Record<string, string[]> {
  const points = new Set(scene.points.map((point) => point.id));
  const bodies = new Set(scene.bodies.map((body) => body.id));
  const slots: Record<string, string[]> = {};
  for (const spec of getTaskSpec(state.taskKind).slots) {
    const values = state.slots[spec.key] ?? [];
    slots[spec.key] = spec.target
      ? values.filter((value) => value === FIGURE_TARGET
        ? spec.target === 'figure-or-body'
        : bodies.has(value))
      : values.filter((id) => points.has(id));
  }
  return slots;
}

/**
 * Удаляет отрезки и созданные именно вместе с ними концы, если эти точки больше
 * ничему не нужны. Заранее поставленные точки, условие и другие построения защищены.
 */
function removeSegmentsWithOwnedPoints(state: AppState, ids: ReadonlySet<string>): AppState {
  const removed = state.scene.segments.filter((segment) => ids.has(segment.id));
  if (removed.length === 0) return state;

  const remaining = state.scene.segments.filter((segment) => !ids.has(segment.id));
  const candidates = new Set(
    state.scene.points
      .filter((point) => point.role === 'aux' && point.origin === 'segment')
      .map((point) => point.id),
  );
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
  for (const body of state.scene.bodies) for (const ref of bodyRefs(body)) used.add(ref);
  for (const slot of Object.values(state.slots)) for (const id of slot) used.add(id);
  for (const reference of statementReferences(state.statement)) {
      if (reference.kind === 'point') used.add(reference.pointId);
      if (reference.kind === 'line') {
        used.add(reference.a);
        used.add(reference.b);
      }
      if (reference.kind === 'face') for (const id of reference.refs) used.add(id);
  }
  if (state.pendingSegmentStart) used.add(state.pendingSegmentStart);

  const deletable = [...candidates].filter((id) => {
    const point = state.scene.points.find((candidate) => candidate.id === id);
    return point?.role === 'aux' && !used.has(id);
  });
  const scene = withoutPoints({ ...state.scene, segments: remaining }, deletable);
  const selectedSegmentId = scene.segments.some((segment) => segment.id === state.selectedSegmentId)
    ? state.selectedSegmentId
    : null;
  return {
    ...state,
    scene,
    slots: dropMissingFromSlots(state, scene),
    selectedSegmentId,
    message:
      deletable.length > 0
        ? `Удалено отрезков: ${removed.length}; созданных с ними точек: ${deletable.length}`
        : null,
  };
}

/**
 * Пересборка фигуры по текущей заготовке — общий ход для смены размеров, возврата
 * к заготовке и «Новой задачи». Разбирать значения полей не нужно: `rebuildFromTemplate`
 * сама скажет, что не читается.
 */
function rebuild(state: AppState, options: { keepWork: boolean; refit?: boolean }): AppState {
  const built = rebuildFromTemplate(state.scene, state.templateId, state.templateParams, options);
  if (!built.ok) return { ...state, templateError: built.error };

  const { scene, dropped, keptIdentity } = built.rebuilt;
  // Работа поверх фигуры сохраняется, только если фигура осталась прежней. Другая
  // заготовка или другое число сторон основания — уже другая фигура, и условие,
  // собранное про прежние вершины, к ней не относится, как бы ни совпали буквы.
  const keepWork = options.keepWork && keptIdentity;
  const parts: string[] = [];
  if (dropped.points > 0) {
    parts.push(`${dropped.points} ${plural(dropped.points, 'точка', 'точки', 'точек')}`);
  }
  if (dropped.segments > 0) {
    parts.push(`${dropped.segments} ${plural(dropped.segments, 'отрезок', 'отрезка', 'отрезков')}`);
  }

  // Условие задачи держится на тех же точках: пережившие остаются на местах.
  const slots = keepWork ? dropMissingFromSlots(state, scene) : emptySlots(state.taskKind);
  const next: AppState = {
    ...state,
    scene,
    selectedSegmentId: scene.segments.some((segment) => segment.id === state.selectedSegmentId)
      ? state.selectedSegmentId
      : null,
    templateError: null,
    slots,
    activeSlot: firstSlotKey(state.taskKind),
    // Фигура изменилась — прежнее решение относилось к другой.
    solved: false,
    revealed: 0,
    activeStepId: null,
    statement: state.statement,
    libraryTaskId: keepWork ? state.libraryTaskId : null,
    provenance: keepWork ? state.provenance : { source: 'new', templateId: state.templateId, libraryTaskId: null },
    pendingSegmentStart: null,
    pendingSegmentPointIds: [],
    // Кадр подбирается заново только для другой фигуры: правка размера не должна
    // отбирать у учителя поворот, который он выставил. Заметный рост или сжатие
    // сцена подхватит сама — по отношению радиусов в `setFigure`.
    refitToken: options.refit ? state.refitToken + 1 : state.refitToken,
    figureEdited: false,
    message: parts.length > 0 ? `Фигура заменена: удалено ${parts.join(' и ')}. Ctrl+Z вернёт` : null,
  };
  return keepWork ? next : { ...next, statement: createSceneStatement(next) };
}

/** Что пропадёт, если собрать фигуру по этим параметрам. `null` — значения не читаются. */
export interface RebuildLoss {
  points: number;
  segments: number;
  /** Сколько мест в условии задачи опустеет. */
  slots: number;
}

export function rebuildLoss(
  state: AppState,
  templateId: string,
  params: Record<string, string>,
): RebuildLoss | null {
  const built = rebuildFromTemplate(state.scene, templateId, params, { keepWork: true });
  if (!built.ok) return null;
  const keptSlots = dropMissingFromSlots(state, built.rebuilt.scene);
  let slots = 0;
  for (const [key, ids] of Object.entries(state.slots)) {
    slots += Math.max(0, ids.length - (keptSlots[key]?.length ?? 0));
  }
  return { ...built.rebuilt.dropped, slots };
}

/** Пересборка без потерь проходит молча; всё остальное сначала спрашивают у пользователя. */
export function isLossless(loss: RebuildLoss | null): boolean {
  return loss !== null && loss.points === 0 && loss.segments === 0 && loss.slots === 0;
}

/** Что именно пропадёт — строкой для диалога подтверждения. */
export function describeLoss(loss: RebuildLoss): string {
  const parts: string[] = [];
  if (loss.points > 0) parts.push(`${loss.points} ${plural(loss.points, 'точка', 'точки', 'точек')}`);
  if (loss.segments > 0) {
    parts.push(`${loss.segments} ${plural(loss.segments, 'отрезок', 'отрезка', 'отрезков')}`);
  }
  if (loss.slots > 0) parts.push('условие задачи');
  return parts.join(', ');
}

function baseReducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    // Заготовка и размеры применяются сразу — как координаты в таблице рядом. Спросить,
    // если пересборка что-то стирает, — забота панели: сюда действие доходит уже решённым.
    case 'set-template': {
      const template = getTemplate(action.id);
      if (!template) return state;
      return rebuild(
        { ...state, templateId: action.id, templateParams: defaultParams(template) },
        { keepWork: true, refit: true },
      );
    }

    case 'set-template-param':
      return rebuild(
        { ...state, templateParams: { ...state.templateParams, [action.key]: action.value } },
        { keepWork: true },
      );

    case 'restore-template':
      return rebuild(state, { keepWork: true });

    case 'reset-figure':
      return {
        ...rebuild(state, { keepWork: false, refit: true }),
        documentId: createDocumentId(),
        revision: 1,
        provenance: { source: 'new', templateId: state.templateId, libraryTaskId: null },
      };

    case 'set-point-coord': {
      const point = state.scene.points.find((p) => p.id === action.id);
      if (!point || point.def.kind !== 'coords') return state;
      const def: PointDef = { ...point.def, [action.axis]: action.value };
      return {
        ...state,
        scene: updatePoint(state.scene, action.id, { def }),
        figureEdited: markEdited(state, point.role),
      };
    }

    case 'rename-point': {
      const trimmed = action.name.trim();
      if (trimmed === '') return state;
      const taken = state.scene.points.some((p) => p.id !== action.id && p.name === trimmed);
      if (taken) return { ...state, message: `Имя «${trimmed}» уже занято` };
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
      const scene = withoutPoint(state.scene, action.id);
      // Вместе с точкой уходят те, что на неё опирались: середины, центры, точки на грани.
      // Молчать об этом нельзя — пропажу легко не заметить.
      const alsoGone = state.scene.points.length - scene.points.length - 1;
      return {
        ...state,
        scene,
        figureEdited: markEdited(state, removed?.role ?? 'aux'),
        slots: dropMissingFromSlots(state, scene),
        pendingSegmentStart:
          state.pendingSegmentStart && scene.points.some((point) => point.id === state.pendingSegmentStart)
            ? state.pendingSegmentStart
            : null,
        pendingSegmentPointIds: state.pendingSegmentPointIds.filter((id) =>
          scene.points.some((point) => point.id === id),
        ),
        selectedSegmentId: scene.segments.some((segment) => segment.id === state.selectedSegmentId)
          ? state.selectedSegmentId
          : null,
        message:
          alsoGone > 0
            ? `Удалена точка ${removed?.name ?? ''} и ${alsoGone} ${plural(alsoGone, 'зависимая', 'зависимые', 'зависимых')}`
            : null,
      };
    }

    case 'add-derived-point': {
      const twin = findPointAt(state.scene, action.def);
      if (twin) return { ...state, message: `Здесь уже есть точка ${twin.name}` };
      const name = action.name ?? suggestAuxName(state.scene);
      const added = addPoint(state.scene, { name, role: 'aux', def: action.def });
      return { ...state, scene: added.scene, message: null };
    }

    case 'add-face-circle': {
      // Окружность и её центр появляются вместе одним шагом: учителю нужны обе вещи —
      // точка как основание высоты и окружность как то, что видно на чертеже, — а
      // удаляются они по отдельности.
      const withDrawn = withCircle(state.scene, action.kind, action.refs);
      if (withDrawn === state.scene) return { ...state, message: 'Эта окружность уже построена' };
      const def: PointDef = {
        kind: action.kind === 'face-incircle' ? 'face-incenter' : 'face-circumcenter',
        refs: [...action.refs],
      };
      const twin = findPointAt(withDrawn, def);
      const scene = twin
        ? withDrawn
        : addPoint(withDrawn, { name: suggestAuxName(withDrawn), role: 'aux', def }).scene;
      return { ...state, scene, message: null };
    }

    case 'remove-circle':
      return { ...state, scene: withoutCircle(state.scene, action.id), message: null };

    case 'add-body': {
      const scene = withBody(state.scene, action.body);
      if (scene === state.scene) return { ...state, message: 'Такое тело уже построено' };
      return { ...state, scene, message: null };
    }

    case 'remove-body': {
      let scene = withoutBody(state.scene, action.id);
      const surfacePoints = state.scene.points.filter(
        (point) => point.def.kind === 'on-body' && point.def.bodyId === action.id,
      );
      for (const point of surfacePoints) scene = withoutPoint(scene, point.id);
      const slots = dropMissingFromSlots(state, scene);
      const changedTask = Object.entries(state.slots).some(([key, values]) => {
        const next = slots[key] ?? [];
        return values.length !== next.length || values.some((value, at) => value !== next[at]);
      });
      return {
        ...state,
        scene,
        slots,
        solved: changedTask ? false : state.solved,
        revealed: changedTask ? 0 : state.revealed,
        activeStepId: changedTask ? null : state.activeStepId,
        message: surfacePoints.length === 0
          ? null
          : `Вместе с телом удалены ${surfacePoints.length} ${plural(surfacePoints.length, 'точка', 'точки', 'точек')} на его поверхности`,
      };
    }

    case 'set-body-color':
      return { ...state, scene: updateBody(state.scene, action.id, { color: action.color }) };

    case 'toggle-body-bold': {
      const body = state.scene.bodies.find((item) => item.id === action.id);
      if (!body) return state;
      return { ...state, scene: updateBody(state.scene, action.id, { bold: !body.bold }) };
    }

    case 'set-circle-color':
      return { ...state, scene: updateCircle(state.scene, action.id, { color: action.color }) };

    case 'toggle-circle-bold': {
      const circle = state.scene.circles.find((item) => item.id === action.id);
      if (!circle) return state;
      return { ...state, scene: updateCircle(state.scene, action.id, { bold: !circle.bold }) };
    }

    case 'set-point-param': {
      const point = state.scene.points.find((p) => p.id === action.id);
      if (!point) return state;
      // u и v — у точки на грани, m и n — у точки, делящей ребро; чужой параметр не трогаем.
      const onFace = point.def.kind === 'on-face' && (action.key === 'u' || action.key === 'v');
      const onEdge = point.def.kind === 'ratio' && (action.key === 'm' || action.key === 'n');
      const onLine = point.def.kind === 'on-line' && action.key === 't';
      if (!onFace && !onEdge && !onLine) return state;
      const def: PointDef = { ...point.def, [action.key]: action.value };
      return { ...state, scene: updatePoint(state.scene, action.id, { def }) };
    }

    case 'set-mode': {
      const cancelled = cancelPendingSegment(state);
      return { ...cancelled, mode: action.mode };
    }

    case 'set-face-snap':
      return { ...state, faceSnap: action.value };

    case 'set-drag-axis':
      return { ...state, dragAxis: action.axis };

    case 'pick-point': {
      if (state.mode === 'draw') return continueSegment(state, state.scene, action.id);
      if (state.mode !== 'select') return state;
      if (!state.activeSlot) return state;
      return pushIntoSlot(state, state.activeSlot, [action.id]);
    }

    case 'pick-segment': {
      // Вне режима выбора щелчок по отрезку ставит на нём точку: по ребру, по диагонали,
      // по отрезку внутри фигуры и по пунктирному продолжению — одинаково.
      if (state.mode === 'points' || state.mode === 'draw') {
        if (!action.at) return state;
        const [aId, bId] = action.ids;
        const resolved = resolveScene(state.scene);
        const from = resolved.byId.get(aId)?.position;
        const to = resolved.byId.get(bId)?.position;
        if (!from || !to) return state;

        const placement = segmentClickToPlacement(
          {
            a: aId,
            b: bId,
            from: vApprox(from),
            to: vApprox(to),
            at: action.at,
            crossings: action.crossings,
          },
          { snap: state.faceSnap },
        );
        if (!placement) return state;

        const placed =
          placement.spot.kind === 'existing'
            ? { scene: state.scene, id: placement.spot.id, created: false }
            : pointForSpot(state.scene, placement.spot, state.mode === 'draw' ? 'segment' : undefined);
        if (state.mode === 'draw') return continueSegment(state, placed.scene, placed.id, placed.created);

        const name = placed.scene.points.find((p) => p.id === placed.id)?.name ?? '';
        return {
          ...state,
          scene: placed.scene,
          message: placed.created ? null : `Здесь уже есть точка ${name}`,
        };
      }
      if (state.mode !== 'select') return state;
      const key = state.activeSlot;
      if (!key) return state;
      const spec = getTaskSpec(state.taskKind).slots.find((s) => s.key === key);
      if (!spec) return state;
      if (spec.count === 2) {
        const slots = { ...state.slots, [key]: [...action.ids] };
        return { ...state, slots, activeSlot: firstIncompleteSlot(state.taskKind, slots) };
      }
      return pushIntoSlot(state, key, action.ids);
    }

    case 'pick-face': {
      if (state.mode === 'select') {
        const key = state.activeSlot;
        if (!key) return state;
        const spec = getTaskSpec(state.taskKind).slots.find((s) => s.key === key);
        if (!spec) return state;
        // Гранью задаётся плоскость — и только она. Слот «вершины треугольника»
        // тоже ждёт три точки, но щёлкнувший по четырёхугольной грани имел в виду не это.
        if (!spec.plane) {
          return { ...state, message: `Здесь нужно указывать точки: ${spec.label.toLowerCase()}` };
        }
        if (action.ids.length < 3) return state;
        const slots = { ...state.slots, [key]: action.ids.slice(0, 3) };
        return { ...state, slots, activeSlot: firstIncompleteSlot(state.taskKind, slots) };
      }

      // В режиме перетаскивания щелчок по грани ничего не ставит: там работает мышь с зажатой кнопкой.
      if (state.mode === 'move') return state;

      const spot = faceClickToSpot(
        { ids: action.ids, corners: action.hit.corners, at: action.hit.at },
        { snap: state.faceSnap },
      );
      if (!spot) return state;
      const placed = pointForSpot(state.scene, spot, state.mode === 'draw' ? 'segment' : undefined);
      if (state.mode === 'draw') return continueSegment(state, placed.scene, placed.id, placed.created);

      const name = placed.scene.points.find((p) => p.id === placed.id)?.name ?? '';
      return {
        ...state,
        scene: placed.scene,
        message: placed.created ? null : `Здесь уже есть точка ${name}`,
      };
    }

    case 'pick-body-surface': {
      if (state.mode !== 'points' && state.mode !== 'draw') return state;
      const existing = findPointAt(state.scene, action.def);
      const placed = existing
        ? { scene: state.scene, id: existing.id, created: false }
        : {
            ...addPoint(state.scene, {
              name: suggestAuxName(state.scene),
              role: 'aux',
              def: action.def,
              origin: state.mode === 'draw' ? 'segment' : undefined,
            }),
            created: true,
          };
      if (state.mode === 'draw') return continueSegment(state, placed.scene, placed.id, placed.created);
      const name = placed.scene.points.find((point) => point.id === placed.id)?.name ?? '';
      return {
        ...state,
        scene: placed.scene,
        message: placed.created ? null : `Здесь уже есть точка ${name}`,
      };
    }

    case 'finish-segment-at': {
      if (state.pendingSegmentStart === null) return state;
      const def: PointDef = { kind: 'coords', x: action.x, y: action.y, z: action.z };
      // Если в этом месте точка уже есть, отрезок ведём к ней, а не к её двойнику.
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
        pendingSegmentStart: null,
        pendingSegmentPointIds: [],
        message: existing ? `Отрезок проведён к точке ${existing.name}` : null,
      };
    }

    case 'cancel-segment':
      return cancelPendingSegment(state);

    case 'add-segment':
      return { ...state, scene: withSegment(state.scene, edgesOf(state.scene), action.a, action.b, 'drawn') };

    case 'remove-segment':
      if (state.scene.segments.find((segment) => segment.id === action.id)?.kind === 'edge') {
        return { ...state, message: 'Ребро принадлежит многограннику и не может быть удалено' };
      }
      return removeSegmentsWithOwnedPoints(state, new Set([action.id]));

    case 'remove-drawn-segments':
      return removeSegmentsWithOwnedPoints(
        state,
        new Set(state.scene.segments.filter((segment) => segment.kind === 'drawn').map((segment) => segment.id)),
      );

    case 'select-segment':
      return { ...state, selectedSegmentId: action.id };

    case 'reverse-segment':
      return styleSegment(state, action.id, (segment) => ({
        ...segment,
        a: segment.b,
        b: segment.a,
      }));

    case 'toggle-segment-extend':
      return {
        ...state,
        scene: {
          ...state.scene,
          segments: state.scene.segments.map((s) =>
            s.id === action.id
              ? s.extend
                ? { ...s, extend: false }
                : { ...s, extend: true, arrow: false }
              : s,
          ),
        },
      };

    case 'set-segment-color':
      return styleSegment(state, action.id, (s) => ({ ...s, color: action.color }));

    case 'toggle-segment-arrow':
      // Вектор и продолжение прямой друг другу противоречат: у вектора конец —
      // это стрелка, дальше он не идёт.
      return styleSegment(state, action.id, (s) =>
        s.arrow ? { ...s, arrow: false } : { ...s, arrow: true, extend: false },
      );

    case 'toggle-segment-bold':
      return styleSegment(state, action.id, (s) => ({ ...s, bold: !s.bold }));

    case 'set-task-kind': {
      const next: AppState = {
        ...state,
        taskKind: action.kind,
        slots: emptySlots(action.kind),
        activeSlot: firstSlotKey(action.kind),
        solved: false,
        revealed: 0,
        activeStepId: null,
      };
      return { ...next, statement: createSceneStatement(next, action.kind) };
    }

    case 'set-active-slot':
      return { ...state, activeSlot: action.key };

    case 'slot-add-point':
      return pushIntoSlot(state, action.key, [action.id]);

    case 'slot-remove-point': {
      const ids = [...(state.slots[action.key] ?? [])];
      ids.splice(action.index, 1);
      return {
        ...state,
        slots: { ...state.slots, [action.key]: ids },
        activeSlot: action.key,
        solved: false,
        revealed: 0,
        activeStepId: null,
      };
    }

    case 'set-slot-target': {
      const spec = getTaskSpec(state.taskKind).slots.find((slot) => slot.key === action.key);
      if (!spec?.target) return state;
      const slots = { ...state.slots, [action.key]: action.value ? [action.value] : [] };
      return {
        ...state,
        slots,
        activeSlot: firstIncompleteSlot(state.taskKind, slots),
        solved: false,
        revealed: 0,
        activeStepId: null,
      };
    }

    case 'restart-slot': {
      if (!getTaskSpec(state.taskKind).slots.some((slot) => slot.key === action.key)) return state;
      return {
        ...state,
        slots: { ...state.slots, [action.key]: [] },
        activeSlot: action.key,
        solved: false,
        revealed: 0,
        activeStepId: null,
      };
    }

    case 'clear-slots':
      return {
        ...state,
        slots: emptySlots(state.taskKind),
        activeSlot: firstSlotKey(state.taskKind),
        solved: false,
        revealed: 0,
        activeStepId: null,
      };

    case 'solve':
      // Каждый новый расчёт начинается безопасно: ответ открывается только отдельной
      // кнопкой уже в готовом решении и не наследует состояние прошлого показа.
      return { ...state, solved: true, solutionStale: false, revealed: 0, activeStepId: null, hideAnswer: true };

    case 'reveal-next':
      // Раскрытый шаг сразу становится подсвеченным: класс смотрит именно на него.
      return {
        ...state,
        revealed: Math.min(action.stepIds.length, state.revealed + 1),
        activeStepId: action.stepIds[state.revealed] ?? null,
      };

    case 'reveal-all':
      return { ...state, revealed: action.stepIds.length, activeStepId: null };

    case 'collapse-steps':
      return { ...state, revealed: 0, activeStepId: null };

    case 'set-active-step':
      return { ...state, activeStepId: action.id };

    // Пересчёт решения переносит раскрытые шаги на новый список: это состояние показа,
    // а не правка документа, поэтому ни истории, ни новой ревизии здесь нет.
    case 'sync-step-progress':
      return state.revealed === action.revealed && state.activeStepId === action.activeStepId
        ? state
        : { ...state, revealed: action.revealed, activeStepId: action.activeStepId };

    case 'toggle-hide-answer':
      return { ...state, hideAnswer: !state.hideAnswer };

    case 'set-flag':
      return { ...state, flags: { ...state.flags, [action.key]: action.value } };

    case 'set-flags':
      return { ...state, flags: action.flags };

    case 'set-center-view':
      // Смена чертежа не трогает `withFigure`: на что смотрим и сколько панелей —
      // разные вопросы, и переключение развёртки на проекцию не должно гасить сцену.
      return { ...state, centerView: action.view };

    case 'set-with-figure':
      return { ...state, withFigure: action.value };

    case 'set-net-lengths':
      return { ...state, netLengths: action.value };

    case 'set-projection-base':
      return { ...state, projectionBase: action.base };

    case 'set-projection-lengths':
      return { ...state, projectionLengths: action.value };

    case 'set-projection-heights':
      return { ...state, projectionHeights: action.value };

    // Величина меняет запись ответа, а не задачу: решение пересчитывается на месте,
    // а раскрытые шаги переносятся на новый список по их устойчивым id.
    case 'set-scale':
      return sameScale(action.scale, state.scale) ? state : { ...state, scale: action.scale };

    case 'load-library-task': {
      const loaded = loadLibraryTask(action.task);
      if (!loaded.ok) return { ...state, message: loaded.error };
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
        slots,
        activeSlot: firstIncompleteSlot(action.task.kind, slots),
        statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false },
        scale: PLAIN_SCALE,
        provenance: { source: 'library', templateId: action.task.template.id, libraryTaskId: action.task.id },
        libraryTaskId: action.task.id,
        solved: false,
        solutionStale: false,
        revealed: 0,
        activeStepId: null,
        hideAnswer: true,
        mode: 'select',
        pendingSegmentStart: null,
        pendingSegmentPointIds: [],
        refitToken: state.refitToken + 1,
        figureEdited: false,
        selectedSegmentId: null,
        message: null,
      };
    }

    case 'load-scene': {
      const scene = action.scene;
      const next: AppState = {
        ...state,
        documentId: createDocumentId(),
        revision: 1,
        scene,
        slots: emptySlots(state.taskKind),
        activeSlot: firstSlotKey(state.taskKind),
        templateId: scene.template?.id ?? state.templateId,
        templateParams: scene.template?.params ?? state.templateParams,
        solved: false,
        solutionStale: false,
        revealed: 0,
        activeStepId: null,
        hideAnswer: true,
        statement: { mode: 'plain', text: '', edited: false },
        provenance: { source: 'import', templateId: scene.template?.id ?? null, libraryTaskId: null },
        libraryTaskId: null,
        pendingSegmentStart: null,
        pendingSegmentPointIds: [],
        refitToken: state.refitToken + 1,
        figureEdited: false,
        selectedSegmentId: null,
        message: action.title ?? null,
      };
      return { ...next, statement: createSceneStatement(next) };
    }

    case 'apply-document':
      return applyDocumentState(state, action.document);

    /*
     * Сохранение записало ту версию, которую взяло. Если учитель за это время что-то
     * набрал, набранное остаётся на экране: сохранение идёт через диск и сеть, за это
     * время успевают дописать название, и молча заменять экран сохранённой версией
     * значит терять работу — вместе с историей отмены, которую замена обнуляет.
     * Экранная версия при этом впереди сохранённой, и строка состояния честно
     * называет её черновиком, пока её не сохранят снова.
     */
    case 'apply-saved':
      if (state.revision === action.base) return applyDocumentState(state, action.document);
      /*
       * Экранная версия разошлась с сохранённой, и номер ей нужен свой: сохранение
       * прибавляет единицу к той ревизии, с которой начиналось, — ровно столько же
       * прибавляет набранная в это время правка. Совпавший номер строка состояния
       * прочитала бы как «эта версия и есть сохранённая» и назвала бы набранное
       * сохранённым. Номер больше обоих не совпадёт ни с чем.
       */
      return { ...state, revision: Math.max(state.revision, action.document.revision) + 1 };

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
      if (state.statement.mode !== 'plain') return state;
      return { ...state, statement: { ...state.statement, text: action.text, edited: true } };

    case 'set-scene-statement':
      if (state.statement.mode !== 'scene') return state;
      return { ...state, statement: { ...state.statement, nodes: action.nodes, edited: true } };

    case 'replace-statement-reference':
      if (state.statement.mode !== 'scene') return state;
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

    case 'set-scene-title':
      return { ...state, scene: { ...state.scene, title: action.title } };

    case 'set-message':
      return { ...state, message: action.message };

    case 'drag-start':
      return { ...state, dragging: true, message: null };

    case 'drag-move': {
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
      if (point.def.kind === 'on-body') {
        const surfaceDef = point.def;
        const body = resolveBodies(state.scene, resolved).find((item) => item.id === surfaceDef.bodyId);
        def = body?.geometry ? bodyTargetToPointDef(surfaceDef, body.geometry, action.at) : null;
      } else {
        def = dragToDef(point.def, action.at, { refs, snap: state.faceSnap });
      }
      // Привязка делает большинство кадров пустыми — тогда состояние не трогаем вовсе,
      // и React не перерисовывает сцену зря.
      if (!def || sameDefinition(def, point.def)) return state;
      return {
        ...state,
        scene: updatePoint(state.scene, action.id, { def }),
        figureEdited: markEdited(state, point.role),
      };
    }

    case 'drag-end':
    case 'drag-cancel':
      return state.dragging ? { ...state, dragging: false } : state;

    case 'refit':
      return { ...state, refitToken: state.refitToken + 1 };

    default:
      return state;
  }
}

// ────────────────────────────── отмена действия ──────────────────────────────

function snapshot(state: AppState): Snapshot {
  return {
    scene: state.scene,
    taskKind: state.taskKind,
    slots: state.slots,
    statement: state.statement,
    scale: state.scale,
    figureEdited: state.figureEdited,
  };
}

function remember(history: History, entry: Snapshot): History {
  const past = [...history.past, entry];
  if (past.length > HISTORY_LIMIT) past.shift();
  return { past, future: [] };
}

/** Действия, после которых прошлое теряет смысл: это не правка, а другая задача. */
const RESET_HISTORY = new Set<Action['type']>([
  'apply-document', 'apply-saved', 'load-library-task', 'load-scene', 'reset-figure',
]);

/** Ключ правки: подряд идущие изменения одного поля складываются в один шаг отмены. */
function editKey(action: Action): string | null {
  switch (action.type) {
    case 'set-point-coord':
      return `coord:${action.id}:${action.axis}`;
    case 'set-point-param':
      return `param:${action.id}:${action.key}`;
    // Размер набирают по символу, а фигура пересобирается на каждый — отменяться
    // это должно одним нажатием, как и правка координаты.
    case 'set-template-param':
      return `template:${action.key}`;
    case 'rename-point':
      return `name:${action.id}`;
    case 'set-scene-title':
      return 'title';
    case 'set-plain-statement':
      return 'statement:plain';
    case 'set-scene-statement':
      return 'statement:scene';
    default:
      return null;
  }
}

/**
 * Правки подготовки показа: сохраняются вместе с документом, но отменой не считаются
 * и решение не портят.
 */
const PRESENTATION_ACTIONS = new Set<Action['type']>([
  'set-flag',
  'set-flags',
  'set-center-view',
  'set-with-figure',
  'set-net-lengths',
  'set-projection-base',
  'set-projection-lengths',
  'set-projection-heights',
]);

/**
 * Состояние с историей. Снимок кладётся только когда сцена действительно изменилась,
 * поэтому выбор точек, смена режима и подобное историю не засоряют.
 */
export function reducer(state: AppState, action: Action): AppState {
  if (action.type === 'undo' || action.type === 'redo') return travel(state, action.type);

  // Перетаскивание — один шаг отмены на всё движение: снимок кладёт начало,
  // промежуточные кадры историю не трогают.
  if (action.type === 'drag-start') {
    return { ...baseReducer(state, action), history: remember(state.history, snapshot(state)), lastEdit: null };
  }
  if (action.type === 'drag-move') return baseReducer(state, action);
  // Жест оборвали: точка возвращается туда, где её взяли, и шага отмены не остаётся —
  // документ побайтово тот же, что был до нажатия.
  if (action.type === 'drag-cancel') {
    if (!state.dragging) return state;
    const next = baseReducer(state, action);
    const last = next.history.past[next.history.past.length - 1];
    if (!last) return next;
    return {
      ...next,
      scene: last.scene,
      figureEdited: last.figureEdited,
      history: { ...next.history, past: next.history.past.slice(0, -1) },
      lastEdit: null,
    };
  }
  if (action.type === 'drag-end') {
    const next = baseReducer(state, action);
    const last = next.history.past[next.history.past.length - 1];
    // Потащили и вернули на место: сцена та же, отменять нечего.
    if (last && last.scene === next.scene) {
      return { ...next, history: { ...next.history, past: next.history.past.slice(0, -1) } };
    }
    return last
      ? { ...next, revision: state.revision + 1, solved: false, revealed: 0, activeStepId: null }
      : next;
  }

  const next = baseReducer(state, action);
  if (RESET_HISTORY.has(action.type)) {
    // Прошлое теряет смысл там, где задачу заменили. Отклонённое `apply-saved` ничего
    // не заменило — набранное на экране осталось, и отменять его по-прежнему есть чем.
    return next.scene === state.scene ? next : { ...next, history: EMPTY_HISTORY, lastEdit: null };
  }

  // Подготовка показа сохраняется вместе с задачей, поэтому меняет ревизию — иначе
  // автосохранение её не заметит. Но переключить «сетку» — не то же самое, что решить
  // задачу иначе: шага отмены такое не заслуживает и решение не портит.
  if (PRESENTATION_ACTIONS.has(action.type)) {
    return next === state ? state : { ...next, revision: state.revision + 1 };
  }

  const documentChanged =
    next.scene !== state.scene ||
    next.taskKind !== state.taskKind ||
    next.slots !== state.slots ||
    next.statement !== state.statement ||
    next.scale !== state.scale ||
    next.figureEdited !== state.figureEdited;
  const revised = documentChanged ? { ...next, revision: state.revision + 1 } : next;
  if (!documentChanged) return revised;

  // Величина сюда не входит: она меняет запись ответа, а не саму задачу,
  // и решение пересчитывается синхронно, не устаревая.
  const invalidatesSolution =
    next.scene !== state.scene || next.taskKind !== state.taskKind || next.slots !== state.slots;
  const consistent = invalidatesSolution
    ? {
        ...revised,
        solved: false,
        solutionStale: state.solved || state.solutionStale,
        revealed: 0,
        activeStepId: null,
      }
    : revised;

  const key = editKey(action);
  const now = Date.now();
  if (key !== null && state.lastEdit?.key === key && now - state.lastEdit.time < COALESCE_MS) {
    return { ...consistent, lastEdit: { key, time: now } };
  }
  return {
    ...consistent,
    history: remember(state.history, snapshot(state)),
    lastEdit: key === null ? null : { key, time: now },
  };
}

function travel(state: AppState, direction: 'undo' | 'redo'): AppState {
  const from = direction === 'undo' ? state.history.past : state.history.future;
  if (from.length === 0) return state;

  const entry = from[from.length - 1];
  const rest = from.slice(0, -1);
  const current = snapshot(state);
  const history: History =
    direction === 'undo'
      ? { past: rest, future: [...state.history.future, current] }
      : { past: [...state.history.past, current], future: rest };

  // Решение относится к фигуре, задаче и данным. Если шаг отмены их не трогает — а так
  // выглядит переключение единицы длины, — показывать решение дальше честно.
  const sameQuestion =
    entry.scene === state.scene && entry.taskKind === state.taskKind && entry.slots === state.slots;

  return {
    ...state,
    revision: state.revision + 1,
    scene: entry.scene,
    taskKind: entry.taskKind,
    slots: entry.slots,
    activeSlot: firstIncompleteSlot(entry.taskKind, entry.slots),
    statement: entry.statement,
    scale: entry.scale,
    figureEdited: entry.figureEdited,
    history,
    lastEdit: null,
    dragging: false,
    pendingSegmentStart: null,
    pendingSegmentPointIds: [],
    solved: sameQuestion ? state.solved : false,
    solutionStale: sameQuestion ? state.solutionStale : state.solved || state.solutionStale,
    revealed: sameQuestion ? state.revealed : 0,
    activeStepId: sameQuestion ? state.activeStepId : null,
    message: null,
  };
}

export function canUndo(state: AppState): boolean {
  return state.history.past.length > 0;
}

export function canRedo(state: AppState): boolean {
  return state.history.future.length > 0;
}

/**
 * Проекция состояния в документ.
 *
 * Записанное отличается от набранного только приведением выражений к языконезависимой
 * записи: «2,5» в поле остаётся тем, что видит учитель, а в файл уходит «2.5».
 */
export function toDocumentState(state: AppState): DocumentState {
  return canonicalDocument({
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    documentId: state.documentId,
    revision: state.revision,
    scene: state.scene,
    taskKind: state.taskKind,
    slots: state.slots,
    statement: state.statement,
    scale: state.scale,
    provenance: state.provenance,
    figureEdited: state.figureEdited,
    presentation: {
      centerView: state.centerView,
      withFigure: state.withFigure,
      projectionBase: state.projectionBase,
      flags: state.flags,
      netLengths: state.netLengths,
      projectionLengths: state.projectionLengths,
      projectionHeights: state.projectionHeights,
    },
  });
}

/**
 * Документ приходит уже проверенным: `parseDocument` не пропускает ни чужого поля
 * задачи, ни ссылки на несуществующую точку. Поэтому здесь нет ни фильтров, ни
 * молчаливых подмен — они прятали бы ошибку, о которой пользователю уже сказали.
 */
export function applyDocumentState(state: AppState, document: DocumentState): AppState {
  const kind = document.taskKind;
  const slots = { ...emptySlots(kind), ...document.slots };
  return {
    ...state,
    documentId: document.documentId,
    revision: document.revision,
    scene: document.scene,
    templateId: document.scene.template?.id ?? state.templateId,
    templateParams: document.scene.template?.params ?? state.templateParams,
    taskKind: kind,
    slots,
    activeSlot: firstIncompleteSlot(kind, slots),
    statement: document.statement,
    scale: document.scale,
    provenance: document.provenance,
    libraryTaskId: document.provenance.libraryTaskId,
    solved: false,
    solutionStale: false,
    revealed: 0,
    activeStepId: null,
    hideAnswer: true,
    pendingSegmentStart: null,
    pendingSegmentPointIds: [],
    refitToken: state.refitToken + 1,
    figureEdited: document.figureEdited,
    selectedSegmentId: null,
    message: null,
    // Подготовленный показ: какой чертёж открыт и что на нём включено. Решение и его
    // раскрытие сюда не входят — это состояние идущего урока.
    ...presentationOf(document),
  };
}

/** Часть состояния, восстанавливаемая из слоя подготовки показа. */
function presentationOf(document: DocumentState): Pick<
  AppState,
  | 'centerView'
  | 'withFigure'
  | 'projectionBase'
  | 'flags'
  | 'netLengths'
  | 'projectionLengths'
  | 'projectionHeights'
> {
  const presentation = document.presentation ?? DEFAULT_PRESENTATION;
  return {
    centerView: presentation.centerView,
    withFigure: presentation.withFigure,
    projectionBase: presentation.projectionBase,
    flags: presentation.flags,
    netLengths: presentation.netLengths,
    projectionLengths: presentation.projectionLengths,
    projectionHeights: presentation.projectionHeights,
  };
}
