/** Состояние площадки и все действия над ним. */

import type { ProjectionBase } from '../geometry/project';
import { vApprox } from '../math/vec3';
import { dragToDef } from '../model/drag';
import { faceClickToSpot, type FaceSpot, type Vec } from '../model/onFace';
import { segmentClickToPlacement, type SegmentCrossing } from '../model/onSegment';
import {
  addPoint,
  definitionRefs,
  emptyScene,
  findPoint,
  findPointAt,
  newId,
  resolveScene,
  sameDefinition,
  rebuildFromTemplate,
  sceneFromTemplate,
  suggestAuxName,
  suggestVertexName,
  updatePoint,
  withSegment,
  withoutPoint,
} from '../model/scene';
import { TEMPLATES, defaultParams, getTemplate } from '../model/templates';
import type { PointDef, Scene, Segment } from '../model/types';
import type { SegmentColor } from '../scene/palette';
import { getTaskSpec, type TaskKind } from '../solve/types';
import type { DragAxis, FacePickHit, ViewportFlags } from '../scene/viewport';
import { loadLibraryTask, type LibraryTask } from '../tasks/library';

/**
 * 'select' — выбор объектов для условия задачи,
 * 'points' — постановка точек щелчком по грани,
 * 'draw'   — построение отрезков,
 * 'move'   — перетаскивание точек мышью.
 */
export type InteractionMode = 'select' | 'points' | 'draw' | 'move';

/** На что смотрим в центральной колонке. Сколько панелей — отдельный вопрос, `withFigure`. */
export type CenterView = 'figure' | 'net' | 'projection';

/** Снимок для отмены: сцена вместе со слотами, потому что удаление точки чистит слоты. */
export interface Snapshot {
  scene: Scene;
  slots: Record<string, string[]>;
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
  /** Текст условия — заполняется при загрузке задачи из задачника. */
  statement: string | null;
  libraryTaskId: string | null;
  solved: boolean;
  /** Сколько шагов решения раскрыто. */
  revealed: number;
  /** Какой шаг подсвечен в сцене; null — итоговый кадр. */
  activeStep: number | null;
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
  /** Все введённые координаты и размеры — коэффициенты одного положительного масштаба a. */
  symbolicScale: boolean;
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
  | { type: 'set-point-param'; id: string; key: 'u' | 'v' | 'm' | 'n' | 't'; value: string }
  | { type: 'set-mode'; mode: InteractionMode }
  | { type: 'set-face-snap'; value: boolean }
  | { type: 'set-drag-axis'; axis: DragAxis }
  | { type: 'pick-point'; id: string }
  | { type: 'pick-segment'; ids: [string, string]; at?: [number, number, number]; crossings?: readonly SegmentCrossing[] }
  | { type: 'pick-face'; ids: string[]; hit: FacePickHit }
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
  | { type: 'set-active-slot'; key: string }
  | { type: 'slot-add-point'; key: string; id: string }
  | { type: 'slot-remove-point'; key: string; index: number }
  | { type: 'clear-slots' }
  | { type: 'solve' }
  | { type: 'reveal-next'; total: number }
  | { type: 'reveal-all'; total: number }
  | { type: 'collapse-steps' }
  | { type: 'set-active-step'; index: number | null }
  | { type: 'toggle-hide-answer' }
  | { type: 'set-flag'; key: keyof ViewportFlags; value: boolean }
  | { type: 'set-center-view'; view: CenterView }
  | { type: 'set-with-figure'; value: boolean }
  | { type: 'set-net-lengths'; value: boolean }
  | { type: 'set-projection-base'; base: ProjectionBase | null }
  | { type: 'set-projection-lengths'; value: boolean }
  | { type: 'set-projection-heights'; value: boolean }
  | { type: 'set-symbolic-scale'; value: boolean }
  | { type: 'load-library-task'; task: LibraryTask }
  | { type: 'load-scene'; scene: Scene; title?: string }
  | { type: 'apply-saved'; saved: SavedState }
  | { type: 'set-scene-title'; title: string }
  | { type: 'recompute-faces' }
  | { type: 'set-message'; message: string | null }
  | { type: 'drag-start'; id: string }
  | { type: 'drag-move'; id: string; at: [number, number, number] }
  | { type: 'drag-end' }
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

function firstSlotKey(kind: TaskKind): string {
  return getTaskSpec(kind).slots[0]?.key ?? '';
}

export function createInitialState(): AppState {
  const template = getTemplate(DEFAULT_TEMPLATE) ?? TEMPLATES[0];
  const params = defaultParams(template);
  const built = sceneFromTemplate(template.id, params);
  const kind: TaskKind = 'angle-lines';
  return {
    scene: built.ok ? built.scene : emptyScene(),
    templateId: template.id,
    templateParams: params,
    templateError: built.ok ? null : built.error,
    mode: 'select',
    pendingSegmentStart: null,
    pendingSegmentPointIds: [],
    taskKind: kind,
    slots: emptySlots(kind),
    activeSlot: firstSlotKey(kind),
    statement: null,
    libraryTaskId: null,
    solved: false,
    revealed: 0,
    activeStep: null,
    hideAnswer: false,
    faceSnap: true,
    dragAxis: 'plane',
    flags: { labels: true, axes: true, grid: true, faces: true, coords: false, dashed: true },
    centerView: 'figure',
    withFigure: true,
    netLengths: true,
    projectionBase: null,
    projectionLengths: true,
    projectionHeights: true,
    symbolicScale: false,
    selectedSegmentId: null,
    refitToken: 0,
    message: null,
    figureEdited: false,
    dragging: false,
    history: EMPTY_HISTORY,
    lastEdit: null,
  };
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
    const next = getTaskSpec(state.taskKind).slots.find((s) => (slots[s.key]?.length ?? 0) < s.count);
    activeSlot = next?.key ?? key;
  }
  return { ...state, slots, activeSlot };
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
    scene: withSegment(scene, state.pendingSegmentStart, id, 'drawn'),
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
  const existing = new Set(scene.points.map((p) => p.id));
  const slots: Record<string, string[]> = {};
  for (const [key, ids] of Object.entries(state.slots)) slots[key] = ids.filter((id) => existing.has(id));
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
  for (const face of state.scene.faces ?? []) for (const id of face) used.add(id);
  for (const slot of Object.values(state.slots)) for (const id of slot) used.add(id);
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

  const { scene, dropped } = built.rebuilt;
  const parts: string[] = [];
  if (dropped.points > 0) {
    parts.push(`${dropped.points} ${plural(dropped.points, 'точка', 'точки', 'точек')}`);
  }
  if (dropped.segments > 0) {
    parts.push(`${dropped.segments} ${plural(dropped.segments, 'отрезок', 'отрезка', 'отрезков')}`);
  }

  // Условие задачи держится на тех же точках: пережившие остаются на местах.
  const slots = options.keepWork ? dropMissingFromSlots(state, scene) : emptySlots(state.taskKind);
  return {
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
    activeStep: null,
    statement: options.keepWork ? state.statement : null,
    libraryTaskId: options.keepWork ? state.libraryTaskId : null,
    pendingSegmentStart: null,
    pendingSegmentPointIds: [],
    // Кадр подбирается заново только для другой фигуры: правка размера не должна
    // отбирать у учителя поворот, который он выставил. Заметный рост или сжатие
    // сцена подхватит сама — по отношению радиусов в `setFigure`.
    refitToken: options.refit ? state.refitToken + 1 : state.refitToken,
    figureEdited: false,
    message: parts.length > 0 ? `Фигура заменена: удалено ${parts.join(' и ')}. Ctrl+Z вернёт` : null,
  };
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
  const kept = new Set(built.rebuilt.scene.points.map((p) => p.id));
  let slots = 0;
  for (const ids of Object.values(state.slots)) slots += ids.filter((id) => !kept.has(id)).length;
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
      return rebuild(state, { keepWork: false, refit: true });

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
      // Ручное добавление вершины ломает соответствие шаблону — грани пересчитываются по оболочке.
      return { ...state, scene: { ...added.scene, faces: null }, figureEdited: markEdited(state, 'vertex') };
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
        const next = getTaskSpec(state.taskKind).slots.find((s) => (slots[s.key]?.length ?? 0) < s.count);
        return { ...state, slots, activeSlot: next?.key ?? key };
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
        const next = getTaskSpec(state.taskKind).slots.find((s) => (slots[s.key]?.length ?? 0) < s.count);
        return { ...state, slots, activeSlot: next?.key ?? key };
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
        scene: withSegment(target.scene, state.pendingSegmentStart, target.id, 'drawn'),
        pendingSegmentStart: null,
        pendingSegmentPointIds: [],
        message: existing ? `Отрезок проведён к точке ${existing.name}` : null,
      };
    }

    case 'cancel-segment':
      return cancelPendingSegment(state);

    case 'add-segment':
      return { ...state, scene: withSegment(state.scene, action.a, action.b, 'drawn') };

    case 'remove-segment':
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

    case 'set-task-kind':
      return {
        ...state,
        taskKind: action.kind,
        slots: emptySlots(action.kind),
        activeSlot: firstSlotKey(action.kind),
        solved: false,
        revealed: 0,
        activeStep: null,
      };

    case 'set-active-slot':
      return { ...state, activeSlot: action.key };

    case 'slot-add-point':
      return pushIntoSlot(state, action.key, [action.id]);

    case 'slot-remove-point': {
      const ids = [...(state.slots[action.key] ?? [])];
      ids.splice(action.index, 1);
      return { ...state, slots: { ...state.slots, [action.key]: ids }, activeSlot: action.key };
    }

    case 'clear-slots':
      return {
        ...state,
        slots: emptySlots(state.taskKind),
        activeSlot: firstSlotKey(state.taskKind),
        solved: false,
        revealed: 0,
        activeStep: null,
      };

    case 'solve':
      return { ...state, solved: true, revealed: Math.max(state.revealed, 1), activeStep: null };

    case 'reveal-next':
      return { ...state, revealed: Math.min(action.total, state.revealed + 1), activeStep: Math.min(action.total - 1, state.revealed) };

    case 'reveal-all':
      return { ...state, revealed: action.total, activeStep: null };

    case 'collapse-steps':
      return { ...state, revealed: 0, activeStep: null };

    case 'set-active-step':
      return { ...state, activeStep: action.index };

    case 'toggle-hide-answer':
      return { ...state, hideAnswer: !state.hideAnswer };

    case 'set-flag':
      return { ...state, flags: { ...state.flags, [action.key]: action.value } };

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

    case 'set-symbolic-scale':
      return {
        ...state,
        symbolicScale: action.value,
        solved: false,
        revealed: 0,
        activeStep: null,
      };

    case 'load-library-task': {
      const loaded = loadLibraryTask(action.task);
      if (!loaded.ok) return { ...state, message: loaded.error };
      const template = getTemplate(action.task.template.id);
      return {
        ...state,
        scene: loaded.loaded.scene,
        templateId: action.task.template.id,
        templateParams: template
          ? { ...defaultParams(template), ...action.task.template.params }
          : { ...action.task.template.params },
        templateError: null,
        taskKind: action.task.kind,
        slots: { ...emptySlots(action.task.kind), ...loaded.loaded.slots },
        activeSlot: firstSlotKey(action.task.kind),
        statement: action.task.statement,
        libraryTaskId: action.task.id,
        solved: false,
        revealed: 0,
        activeStep: null,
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
      return {
        ...state,
        scene,
        slots: emptySlots(state.taskKind),
        activeSlot: firstSlotKey(state.taskKind),
        templateId: scene.template?.id ?? state.templateId,
        templateParams: scene.template?.params ?? state.templateParams,
        solved: false,
        revealed: 0,
        activeStep: null,
        statement: null,
        libraryTaskId: null,
        pendingSegmentStart: null,
        pendingSegmentPointIds: [],
        refitToken: state.refitToken + 1,
        figureEdited: false,
        selectedSegmentId: null,
        message: action.title ?? null,
      };
    }

    case 'apply-saved':
      return applySavedState(state, action.saved);

    case 'set-scene-title':
      return { ...state, scene: { ...state.scene, title: action.title } };

    case 'recompute-faces': {
      if (!state.scene.faces) return state;
      // Грани шаблона больше не описывают фигуру — отдаём их выпуклой оболочке.
      return {
        ...state,
        scene: { ...state.scene, faces: null },
        message: 'Грани пересчитаны по вершинам',
      };
    }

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
      const def = dragToDef(point.def, action.at, { refs, snap: state.faceSnap });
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
      return state.dragging ? { ...state, dragging: false } : state;

    case 'refit':
      return { ...state, refitToken: state.refitToken + 1 };

    default:
      return state;
  }
}

// ────────────────────────────── отмена действия ──────────────────────────────

function snapshot(state: AppState): Snapshot {
  return { scene: state.scene, slots: state.slots, figureEdited: state.figureEdited };
}

function remember(history: History, entry: Snapshot): History {
  const past = [...history.past, entry];
  if (past.length > HISTORY_LIMIT) past.shift();
  return { past, future: [] };
}

/** Действия, после которых прошлое теряет смысл: это не правка, а другая задача. */
const RESET_HISTORY = new Set<Action['type']>(['apply-saved', 'load-library-task', 'load-scene']);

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
    default:
      return null;
  }
}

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
  if (action.type === 'drag-end') {
    const next = baseReducer(state, action);
    const last = next.history.past[next.history.past.length - 1];
    // Потащили и вернули на место: сцена та же, отменять нечего.
    if (last && last.scene === next.scene) {
      return { ...next, history: { ...next.history, past: next.history.past.slice(0, -1) } };
    }
    return next;
  }

  const next = baseReducer(state, action);
  if (RESET_HISTORY.has(action.type)) return { ...next, history: EMPTY_HISTORY, lastEdit: null };
  if (next.scene === state.scene) return next;

  const key = editKey(action);
  const now = Date.now();
  if (key !== null && state.lastEdit?.key === key && now - state.lastEdit.time < COALESCE_MS) {
    return { ...next, lastEdit: { key, time: now } };
  }
  return {
    ...next,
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

  return {
    ...state,
    scene: entry.scene,
    slots: entry.slots,
    figureEdited: entry.figureEdited,
    history,
    lastEdit: null,
    dragging: false,
    pendingSegmentStart: null,
    pendingSegmentPointIds: [],
    // Решение относилось к прежней фигуре — показывать его дальше нечестно.
    solved: false,
    revealed: 0,
    activeStep: null,
    message: null,
  };
}

export function canUndo(state: AppState): boolean {
  return state.history.past.length > 0;
}

export function canRedo(state: AppState): boolean {
  return state.history.future.length > 0;
}

/** Полное состояние задачи для сохранения и восстановления. */
export interface SavedState {
  version: 1;
  scene: Scene;
  taskKind: TaskKind;
  slots: Record<string, string[]>;
  statement: string | null;
  symbolicScale?: boolean;
}

export function toSavedState(state: AppState): SavedState {
  return {
    version: 1,
    scene: state.scene,
    taskKind: state.taskKind,
    slots: state.slots,
    statement: state.statement,
    symbolicScale: state.symbolicScale,
  };
}

export function applySavedState(state: AppState, saved: SavedState): AppState {
  const kind = getTaskSpec(saved.taskKind) ? saved.taskKind : state.taskKind;
  const existing = new Set(saved.scene.points.map((p) => p.id));
  const slots = { ...emptySlots(kind) };
  for (const [key, ids] of Object.entries(saved.slots ?? {})) {
    if (key in slots) slots[key] = ids.filter((id) => existing.has(id));
  }
  return {
    ...state,
    scene: saved.scene,
    templateId: saved.scene.template?.id ?? state.templateId,
    templateParams: saved.scene.template?.params ?? state.templateParams,
    taskKind: kind,
    slots,
    activeSlot: firstSlotKey(kind),
    statement: saved.statement ?? null,
    symbolicScale: saved.symbolicScale ?? false,
    libraryTaskId: null,
    solved: false,
    revealed: 0,
    activeStep: null,
    pendingSegmentStart: null,
    pendingSegmentPointIds: [],
    refitToken: state.refitToken + 1,
    figureEdited: false,
    selectedSegmentId: null,
    message: null,
  };
}

/** Идентификатор для новых объектов, вынесен для тестов. */
export const nextId = newId;
