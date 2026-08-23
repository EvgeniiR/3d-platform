/** Состояние площадки и все действия над ним. */

import { displayName } from '../math/format';
import type { ProjectionBase } from '../geometry/project';
import { vApprox, vEq } from '../math/vec3';
import { dragToDef } from '../model/drag';
import { bodyClickToPointDef, bodyTargetToPointDef, isBodySurfaceDef, type BodySurfaceDef } from '../model/bodySurface';
import { axialSectionPlan } from '../model/axialSection';
import { transverseSectionPoints } from '../model/transverseSection';
import { bodyRefs, resolveBodies } from '../model/bodies';
import { faceClickToSpot, type FaceSpot, type Vec } from '../model/onFace';
import { segmentClickToPlacement, type SegmentCrossing } from '../model/onSegment';
import { computeFigure, topologyEdgeKeys } from '../model/figure';
import {
  addPoint,
  bodyWord,
  definitionBodyId,
  definitionRefs,
  describeCircle,
  edgeName,
  emptyScene,
  findPoint,
  findPointAt,
  findPointByDefinition,
  faceRefsForDisplay,
  pointName,
  resolveScene,
  sameDefinition,
  rebuildFromTemplate,
  sceneFromTemplate,
  segmentId,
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
import type { EdgeStyleOverride, NewBody, PointDef, Scene, SceneCircle, Segment } from '../model/types';
import type { SegmentColor } from '../scene/palette';
import {
  FIGURE_TARGET,
  getTaskSpec,
  slotFilled,
  slotTakes,
  type StatementRole,
  type TaskKind,
} from '../solve/types';
import { collectCrossings } from '../model/crossings';
import type { DragAxis, FacePickHit, ScenePickHit, ViewportFlags } from '../scene/viewport';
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
import { canonicalDocument, validateDocumentState } from './persist';
import { PLAIN_SCALE, sameScale, type MeasureScale } from '../math/dimension';
import {
  createSceneStatement,
  statementReferences,
  statementText,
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
  withEverythingShown,
  withHidden,
  type HideableRef,
} from './visibility';
import { pairTask, type SceneObjectSelections } from './selection';

export type { DraftHistory as History, DraftSnapshot as Snapshot } from './history';

/**
 * 'select' — выбор объектов для условия задачи,
 * 'points' — постановка точек щелчком по грани,
 * 'draw'   — построение отрезков,
 * 'move'   — перетаскивание точек мышью.
 */
export type InteractionMode = 'select' | 'points' | 'draw' | 'move';

// Вид центральной колонки входит в сохраняемый документ, поэтому и объявлен там.
export type { CenterView } from './document';

/** За сколько миллисекунд подряд идущие правки одного поля считаются одной. */
const COALESCE_MS = 600;

const EMPTY_HISTORY: DraftHistory = { past: [], future: [] };

/**
 * A line about what has just happened.
 *
 * `undo` marks the kind of message a single undo step takes back — a deletion, above all.
 * The workspace draws such a line under the drawing, right where the loss was, and puts
 * «Отменить» beside it: an interactive board has no Ctrl+Z, and the undo button in the
 * top bar is far from the object that has just gone. Everything else is an ordinary
 * notice, and stays a notice.
 */
export interface AppMessage {
  text: string;
  undo?: boolean;
  /**
   * Метка строки состояния. По умолчанию отменяемое сообщение — про потерю: «Удалено».
   * Скрытие ничего не теряет, поэтому оно называет себя своим словом.
   */
  label?: string;
}

/** Something to read: a refusal, a warning, a result. Nothing to take back. */
const note = (text: string): AppMessage => ({ text });

/** A change one undo step takes back; the line offers the way back next to the loss. */
const undoable = (text: string): AppMessage => ({ text, undo: true });

/** The same, under its own heading: not every undoable change is a loss. */
const undoableAs = (label: string, text: string): AppMessage => ({ text, undo: true, label });

/** A phrase built from model words opens a sentence: «вписанная окружность…» → «Вписанная…». */
const capitalize = (text: string): string =>
  text.replace(/^./, (letter) => letter.toLocaleUpperCase('ru'));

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
  /**
   * Whether the scene writes the length of the selected segment and the area of the
   * selected face. Off by default — see `PresentationState.sceneMeasures`.
   */
  sceneMeasures: boolean;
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
  /** Счётчик, по изменению которого камера заново подгоняется под фигуру. */
  refitToken: number;
  message: AppMessage | null;
  /** Вершины шаблонной фигуры правились руками — «Построить» вернёт заготовку. */
  figureEdited: boolean;
  /** Идёт перетаскивание: пока оно идёт, решение не пересчитывается. */
  dragging: boolean;
  history: DraftHistory;
  /** Что правили последним — чтобы посимвольный ввод не забивал историю. */
  lastEdit: { key: string; time: number } | null;
  /**
   * The semantic construction most recently completed through an object action.
   * This is workspace memory, not lesson data: documents and undo snapshots omit it.
   */
  lastConstruction: RepeatableConstructionKind | null;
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
  | { type: 'add-axial-section'; bodyId: string }
  | { type: 'remove-axial-section'; bodyId: string }
  | { type: 'prepare-transverse-section'; bodyId: string }
  | { type: 'add-face-circle'; kind: SceneCircle['kind']; refs: string[] }
  | { type: 'remove-circle'; id: string }
  | { type: 'add-body'; body: NewBody }
  | { type: 'remove-body'; id: string }
  | { type: 'set-body-color'; id: string; color: SegmentColor }
  | { type: 'toggle-body-bold'; id: string }
  | { type: 'set-circle-color'; id: string; color: SegmentColor }
  | { type: 'toggle-circle-bold'; id: string }
  /** Убрать построение с чертежей или вернуть его на них (D-055). */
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
  | { type: 'set-drag-axis'; axis: DragAxis }
  | { type: 'pick-point'; id: string }
  | { type: 'pick-segment'; ids: [string, string]; at?: [number, number, number]; crossings?: readonly SegmentCrossing[] }
  /**
   * A click on a face. The place it landed is needed only to build a point there: a face
   * that goes into the statement fixes a plane by its own vertices, so the menu entry
   * «в условие» comes here without a place, having nothing to do with one.
   */
  | { type: 'pick-face'; ids: string[]; hit?: FacePickHit }
  /** A solid-surface click carries its hit point for legacy-point proximity reuse. */
  | { type: 'pick-body-surface'; def: BodySurfaceDef; at?: [number, number, number] }
  /** Поставить точку там, куда нажали, каким бы инструментом сейчас ни работали. */
  | { type: 'place-point-at'; hit: ScenePickHit }
  | { type: 'finish-segment-at'; x: string; y: string; z: string }
  | { type: 'cancel-segment' }
  | { type: 'add-segment'; a: string; b: string }
  | { type: 'remove-segment'; id: string }
  | { type: 'remove-drawn-segments' }
  | { type: 'reverse-segment'; id: string }
  | { type: 'toggle-segment-extend'; id: string }
  | { type: 'set-segment-color'; id: string; color: SegmentColor }
  | { type: 'toggle-segment-arrow'; id: string }
  | { type: 'toggle-segment-bold'; id: string }
  | { type: 'set-edge-color'; key: string; color: SegmentColor }
  | { type: 'toggle-edge-bold'; key: string }
  | { type: 'set-task-kind'; kind: TaskKind }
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
  | { type: 'reveal-all'; stepIds: readonly string[] }
  | { type: 'collapse-steps' }
  | { type: 'set-active-step'; id: string | null }
  | { type: 'sync-step-progress'; revealed: number; activeStepId: string | null }
  | { type: 'toggle-hide-answer' }
  | { type: 'set-flag'; key: keyof ViewportFlags; value: boolean }
  | { type: 'set-flags'; flags: ViewportFlags }
  | { type: 'set-center-view'; view: CenterView }
  | { type: 'set-with-figure'; value: boolean }
  | { type: 'set-scene-measures'; value: boolean }
  | { type: 'set-net-lengths'; value: boolean }
  | { type: 'set-projection-base'; base: ProjectionBase | null }
  | { type: 'set-projection-lengths'; value: boolean }
  | { type: 'set-projection-heights'; value: boolean }
  | { type: 'set-scale'; scale: MeasureScale }
  | { type: 'load-library-task'; task: LibraryTask }
  | { type: 'load-scene'; scene: Scene; title?: string }
  | { type: 'apply-document'; document: DocumentState; history?: DraftHistory }
  /**
   * Результат сохранения, вернувшийся к той же задаче: `base` — ревизия, с которой
   * сохранение начиналось.
   */
  | { type: 'apply-saved'; document: DocumentState; base: number }
  | { type: 'set-statement-mode'; mode: StatementState['mode'] }
  | { type: 'set-plain-statement'; text: string }
  | { type: 'set-scene-statement'; nodes: StatementNode[] }
  | { type: 'replace-statement-reference'; id: string; reference: StatementReference }
  /** Вернуть в текст условия плейсхолдер поля задачи, которое условие перестало называть. */
  | { type: 'mention-task-field'; key: string }
  | { type: 'set-scene-title'; title: string }
  | { type: 'set-message'; message: string | null; undo?: boolean }
  | { type: 'drag-start'; id: string }
  | { type: 'drag-move'; id: string; at: [number, number, number] }
  | { type: 'drag-end' }
  | { type: 'drag-cancel' }
  | { type: 'undo' }
  | { type: 'redo' }
  /** Remember an object construction for the transient context-menu accelerator. */
  | { type: 'remember-construction'; kind: RepeatableConstructionKind }
  | { type: 'refit' };

const DEFAULT_TEMPLATE = 'cube';

/** Имя скрываемого объекта — то же, каким его зовут инспектор, каталог и меню. */
function describeHideable(scene: Scene, ref: HideableRef): string {
  switch (ref.kind) {
    case 'point':
      return `Точка ${pointName(scene, ref.id)}`;
    case 'segment': {
      const segment = scene.segments.find((item) => item.id === ref.id);
      return segment ? `Отрезок ${edgeName(scene, segment.a, segment.b)}` : 'Отрезок';
    }
    case 'circle': {
      const circle = scene.circles.find((item) => item.id === ref.id);
      return circle ? capitalize(describeCircle(scene, circle)) : 'Окружность';
    }
    case 'body': {
      const body = scene.bodies.find((item) => item.id === ref.id);
      return capitalize(body ? bodyWord(body.kind) : 'тело');
    }
  }
}

/** «Точка скрыта», но «отрезок скрыт»: род объекта решает окончание. */
const feminine = (ref: HideableRef): boolean => ref.kind === 'point' || ref.kind === 'circle';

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

function styleEdge(
  state: AppState,
  key: string,
  change: (style: EdgeStyleOverride) => EdgeStyleOverride,
): AppState {
  const current = state.scene.edgeStyles.find((style) => style.key === key) ?? { key };
  const next = change(current);
  return {
    ...state,
    scene: {
      ...state.scene,
      edgeStyles: [...state.scene.edgeStyles.filter((style) => style.key !== key), next],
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
    (slot) => !slot.target && !slotFilled(slot, slots[slot.key]),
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
    sceneMeasures: DEFAULT_PRESENTATION.sceneMeasures,
    netLengths: DEFAULT_PRESENTATION.netLengths,
    projectionBase: DEFAULT_PRESENTATION.projectionBase,
    projectionLengths: DEFAULT_PRESENTATION.projectionLengths,
    projectionHeights: DEFAULT_PRESENTATION.projectionHeights,
    scale: PLAIN_SCALE,
    refitToken: 0,
    message: null,
    figureEdited: false,
    dragging: false,
    history: EMPTY_HISTORY,
    lastEdit: null,
    lastConstruction: null,
  };
  return { ...initial, statement: createSceneStatement(initial) };
}

/**
 * Добавление точки в слот: слот работает как очередь заданной длины.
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
  if (slotFilled(spec, chosen)) {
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

/**
 * Грань в том порядке, в котором читается её имя, вместе с углами щелчка. Углы приходят
 * из того же попадания, что и место: доли считаются по ним, а не по вершинам сцены.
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
 * Точка, которую даёт щелчок по этому месту, — одно правило на все способы щёлкнуть.
 *
 * Отсюда её берут и инструменты, и пункт меню «Поставить точку здесь»: привязка,
 * именование и ответ «здесь уже есть точка» не должны зависеть от того, откуда пришёл
 * щелчок. `null` — место нельзя описать точно: вырожденная грань, ось конуса, пропавшая
 * вершина.
 */
function pointAtHit(
  state: AppState,
  hit: ScenePickHit,
  options: { origin?: 'segment'; crossings?: readonly SegmentCrossing[] } = {},
): { scene: Scene; id: string; created: boolean } | null {
  const scene = state.scene;
  const snap = { snap: state.faceSnap };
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
  return def ? pointForSpot(scene, bodySurfaceSpot(scene, def, hit.at), options.origin) : null;
}

/**
 * Resolve a surface click to either a new definition or an existing point.
 *
 * A legacy chart point may lie between angle rungs. Clicking it again must reuse that
 * point rather than place a nearly coincident angle point. If an existing point of the
 * same solid is closer to the actual hit than the snapped result is, the existing point
 * wins. This makes the threshold follow the snap displacement instead of inventing a
 * body-size-dependent tolerance.
 */
function bodySurfaceSpot(scene: Scene, def: BodySurfaceDef, at: Vec): FaceSpot {
  // Resolve the probe through the scene itself so proximity and exact coincidence use
  // the same geometry as every persisted point.
  const probeId = '#spot';
  const resolved = resolveScene({
    ...scene,
    points: [...scene.points, { id: probeId, name: '?', role: 'aux', def }],
  });
  const placed = resolved.byId.get(probeId)?.position;
  if (!placed) return { kind: 'new', def };
  const reach = distance(vApprox(placed), at);
  let nearest: { id: string; away: number } | null = null;
  for (const point of scene.points) {
    const position = resolved.byId.get(point.id)?.position;
    if (!position) continue;
    if (vEq(position, placed)) return { kind: 'existing', id: point.id };
    if (definitionBodyId(point.def) !== def.bodyId) continue;
    const away = distance(vApprox(position), at);
    if (away < reach && (!nearest || away < nearest.away)) nearest = { id: point.id, away };
  }
  return nearest ? { kind: 'existing', id: nearest.id } : { kind: 'new', def };
}

function distance(a: Vec, b: Vec): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/**
 * Пересечения, к которым притягивается щелчок по этой линии. Инструменты берут их из
 * пересчитанного на сцену списка; пункт меню — один щелчок за урок, и ему дешевле
 * посчитать их на месте, чем держать вторую копию правила.
 */
function crossingsOnLine(
  scene: Scene,
  ids: readonly [string, string],
): readonly SegmentCrossing[] | undefined {
  const segment = scene.segments.find((candidate) =>
    (candidate.a === ids[0] && candidate.b === ids[1])
    || (candidate.a === ids[1] && candidate.b === ids[0]));
  if (!segment) return undefined;
  const resolved = resolveScene(scene);
  return collectCrossings(scene, resolved, computeFigure(scene, resolved).faces).get(segment.id);
}

/** Ответ площадки на поставленную щелчком точку — один и тот же, откуда бы ни щёлкнули. */
function placedPointState(
  state: AppState,
  placed: { scene: Scene; id: string; created: boolean },
): AppState {
  const name = displayName(placed.scene.points.find((point) => point.id === placed.id)?.name ?? '');
  return {
    ...state,
    scene: placed.scene,
    message: placed.created ? null : note(`Здесь уже есть точка ${name}`),
  };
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
  // The loss is named: one segment by its own name, several by their number. Points that
  // lived only for them are counted apart — their disappearance is the easy one to miss.
  const gone = removed.length === 1
    ? `Отрезок ${edgeName(state.scene, removed[0].a, removed[0].b)} удалён`
    : `Удалено отрезков: ${removed.length}`;
  const withPoints = deletable.length > 0 ? `; созданных с ними точек: ${deletable.length}` : '';
  return {
    ...state,
    scene,
    slots: dropMissingFromSlots(state, scene),
    message: undoable(`${gone}${withPoints}`),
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
  // Replacing a template first removes targets that belonged to the old scene, then
  // applies the same sole-body rule as an explicit task-kind choice. This keeps the
  // rule single-sourced while still refusing to guess between a polyhedron and a body,
  // or between several bodies.
  const slots = withOnlyBody(
    keepWork ? dropMissingFromSlots(state, scene) : emptySlots(state.taskKind),
    state.taskKind,
    scene,
  );
  const next: AppState = {
    ...state,
    scene,
    templateError: null,
    slots,
    // Меняли фигуру, а не собирали условие: подставлять чертежу ожидание данных задачи
    // не за что. Слот включает явное действие — выбор типа задачи или щелчок по слоту.
    activeSlot: null,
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
    message: parts.length > 0 ? note(`Фигура заменена: удалено ${parts.join(' и ')}. Ctrl+Z вернёт`) : null,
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
        lastConstruction: null,
      };

    case 'remember-construction':
      return state.lastConstruction === action.kind
        ? state
        : { ...state, lastConstruction: action.kind };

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
      // The message quotes what was typed, so it stays ASCII like the field itself.
      if (taken) return { ...state, message: note(`Имя «${trimmed}» уже занято`) };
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
      // Вместе с точкой уходят те, что на неё опирались: середины, центры, точки на грани.
      // Молчать об этом нельзя — пропажу легко не заметить.
      const alsoGone = state.scene.points.length - scene.points.length - 1;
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
          `${removed.role === 'vertex' ? 'Вершина' : 'Точка'} ${displayName(removed.name)} удалена`
          + (alsoGone > 0
            ? `; вместе с ней ${alsoGone} ${plural(alsoGone, 'зависимая', 'зависимые', 'зависимых')}`
            : ''),
        ),
      };
    }

    case 'add-derived-point': {
      const twin = findPointAt(state.scene, action.def);
      if (twin) return { ...state, message: note(`Здесь уже есть точка ${displayName(twin.name)}`) };
      const name = action.name ?? suggestAuxName(state.scene);
      const added = addPoint(state.scene, { name, role: 'aux', def: action.def });
      return { ...state, scene: added.scene, message: null };
    }

    case 'add-axial-section': {
      const body = state.scene.bodies.find((candidate) => candidate.id === action.bodyId);
      const plan = body ? axialSectionPlan(body) : null;
      if (!body) return { ...state, message: note('Круглое тело удалено') };
      if (!plan) return { ...state, message: note('У шара нет единственной оси; задайте плоскость сечения тремя точками') };
      let scene = state.scene;
      const ids = new Map<string, string>();
      for (const vertex of plan.vertices) {
        if (vertex.pointId) {
          ids.set(vertex.key, vertex.pointId);
          continue;
        }
        if (!vertex.def) continue;
        const existing = findPointByDefinition(scene, vertex.def) ?? findPointAt(scene, vertex.def);
        if (existing) {
          ids.set(vertex.key, existing.id);
          continue;
        }
        const added = addPoint(scene, { name: suggestAuxName(scene), role: 'aux', def: vertex.def });
        scene = added.scene;
        ids.set(vertex.key, added.id);
      }
      for (const [fromKey, toKey] of plan.sides) {
        const from = ids.get(fromKey);
        const to = ids.get(toKey);
        if (from && to) scene = withSegment(scene, edgesOf(scene), from, to, 'drawn');
      }
      return { ...state, scene, message: null };
    }

    case 'remove-axial-section': {
      const body = state.scene.bodies.find((candidate) => candidate.id === action.bodyId);
      const plan = body ? axialSectionPlan(body) : null;
      if (!plan) return state;
      const ids = new Map<string, string>();
      for (const vertex of plan.vertices) {
        const point = vertex.pointId
          ? state.scene.points.find((candidate) => candidate.id === vertex.pointId)
          : vertex.def
            ? findPointByDefinition(state.scene, vertex.def) ?? findPointAt(state.scene, vertex.def)
            : null;
        if (point) ids.set(vertex.key, point.id);
      }
      const segmentIds = new Set(plan.sides.flatMap(([fromKey, toKey]) => {
        const from = ids.get(fromKey);
        const to = ids.get(toKey);
        return from && to ? [segmentId(from, to)] : [];
      }));
      return removeSegmentsWithOwnedPoints(state, segmentIds);
    }

    case 'prepare-transverse-section': {
      const body = state.scene.bodies.find((candidate) => candidate.id === action.bodyId);
      const definitions = body ? transverseSectionPoints(body) : null;
      if (!body) return { ...state, message: note('Круглое тело удалено') };
      if (!definitions) {
        return { ...state, message: note('У шара нет выделенной оси; задайте плоскость сечения тремя точками') };
      }
      let scene = state.scene;
      const plane: string[] = [];
      for (const def of definitions) {
        const existing = findPointByDefinition(scene, def) ?? findPointAt(scene, def);
        if (existing) {
          plane.push(existing.id);
          continue;
        }
        const added = addPoint(scene, { name: suggestAuxName(scene), role: 'aux', def });
        scene = added.scene;
        plane.push(added.id);
      }
      const next: AppState = {
        ...state,
        scene,
        taskKind: 'section',
        slots: { target: [body.id], plane },
        activeSlot: null,
        solved: false,
        revealed: 0,
        activeStepId: null,
        message: null,
      };
      return { ...next, statement: createSceneStatement(next, 'section') };
    }

    case 'add-face-circle': {
      // Окружность и её центр появляются вместе одним шагом: учителю нужны обе вещи —
      // точка как основание высоты и окружность как то, что видно на чертеже, — а
      // удаляются они по отдельности.
      const withDrawn = withCircle(state.scene, action.kind, action.refs);
      if (withDrawn === state.scene) return { ...state, message: note('Эта окружность уже построена') };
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

    case 'remove-circle': {
      const circle = state.scene.circles.find((candidate) => candidate.id === action.id);
      if (!circle) return state;
      return {
        ...state,
        scene: withoutCircle(state.scene, action.id),
        message: undoable(`${capitalize(describeCircle(state.scene, circle))} удалена`),
      };
    }

    case 'add-body': {
      const scene = withBody(state.scene, action.body);
      if (scene === state.scene) return { ...state, message: note('Такое тело уже построено') };
      return { ...state, scene, message: null };
    }

    case 'remove-body': {
      const removedBody = state.scene.bodies.find((candidate) => candidate.id === action.id);
      if (!removedBody) return state;
      const surfacePointCount = state.scene.points.filter(
        (point) => definitionBodyId(point.def) === action.id,
      ).length;
      const scene = withoutBody(state.scene, action.id);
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
        message: undoable(
          `${capitalize(bodyWord(removedBody.kind))} удалён`
          + (surfacePointCount === 0
            ? ''
            : `; вместе с ним ${surfacePointCount} ${plural(surfacePointCount, 'точка', 'точки', 'точек')} на его поверхности`),
        ),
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

    /**
     * Убрать построение с чертежей или вернуть его на них.
     *
     * Поле лежит на самом объекте и потому переживает сохранение, ссылку и файл, а
     * Ctrl+Z снимает его наравне с любой правкой сцены. Что при этом происходит с
     * зависимыми построениями и с объектом из условия, решает `visibility.ts`, и это
     * решение одно на все три чертежа.
     */
    case 'set-object-hidden': {
      const scene = withHidden(state.scene, action.object, action.hidden);
      if (scene === state.scene) return state;
      return {
        ...state,
        scene,
        message: undoableAs('Чертёж', action.hidden
          ? `${describeHideable(state.scene, action.object)} ${feminine(action.object) ? 'скрыта' : 'скрыт'}`
          : `${describeHideable(state.scene, action.object)} снова на чертеже`),
      };
    }

    case 'show-all-objects': {
      if (!hasHiddenObjects(state)) return state;
      return {
        ...state,
        scene: withEverythingShown(state.scene),
        message: undoableAs('Чертёж', 'Скрытые построения снова на чертеже'),
      };
    }

    case 'set-point-param': {
      const point = state.scene.points.find((p) => p.id === action.id);
      if (!point) return state;
      // u и v — у точки на грани, m и n — у точки, делящей ребро; чужой параметр не трогаем.
      const onFace = point.def.kind === 'on-face' && (action.key === 'u' || action.key === 'v');
      const onEdge = point.def.kind === 'ratio' && (action.key === 'm' || action.key === 'n');
      const onLine = point.def.kind === 'on-line' && action.key === 't';
      const onRim = point.def.kind === 'rim-angle' && action.key === 'angle';
      const onSphere = point.def.kind === 'sphere-angle'
        && (action.key === 'latitude' || action.key === 'longitude');
      const onSide = point.def.kind === 'side-angle' && (action.key === 'angle' || action.key === 't');
      if (!onFace && !onEdge && !onLine && !onRim && !onSphere && !onSide) return state;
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
      // A line fills a line field whole, with both of its ends; into a field of three or
      // more points it puts those two ends and waits for the rest.
      if (spec.count === 2) {
        const slots = { ...state.slots, [key]: [...action.ids] };
        return { ...state, slots, activeSlot: firstIncompleteSlot(state.taskKind, slots) };
      }
      return pushIntoSlot(state, key, action.ids, 'line');
    }

    case 'pick-face': {
      if (state.mode === 'select') {
        const key = state.activeSlot;
        if (!key) return state;
        const spec = getTaskSpec(state.taskKind).slots.find((s) => s.key === key);
        if (!spec) return state;
        // Гранью задаётся плоскость — и только она. Слот «вершины треугольника»
        // тоже ждёт три точки, но щёлкнувший по четырёхугольной грани имел в виду не это.
        if (!slotTakes(spec, 'plane')) {
          return { ...state, message: note(`Здесь нужно указывать точки: ${spec.label.toLowerCase()}`) };
        }
        // A plane needs no more than the face vertices, in the traversal the face is named
        // by: the place of the click is not part of it, and the menu entry arrives without one.
        const refs = faceRefsForDisplay(state.scene, action.ids);
        if (refs.length < 3) return state;
        const slots = { ...state.slots, [key]: refs.slice(0, 3) };
        return { ...state, slots, activeSlot: firstIncompleteSlot(state.taskKind, slots) };
      }

      // В режиме перетаскивания щелчок по грани ничего не ставит: там работает мышь с зажатой кнопкой.
      if (state.mode === 'move') return state;
      if (!action.hit) return state;

      const placed = pointAtHit(
        state,
        { kind: 'face', ids: action.ids, corners: action.hit.corners, at: action.hit.at },
        { origin: state.mode === 'draw' ? 'segment' : undefined },
      );
      if (!placed) return state;
      if (state.mode === 'draw') return continueSegment(state, placed.scene, placed.id, placed.created);
      return placedPointState(state, placed);
    }

    case 'pick-body-surface': {
      if (state.mode !== 'points' && state.mode !== 'draw') return state;
      const spot: FaceSpot = action.at
        ? bodySurfaceSpot(state.scene, action.def, action.at)
        : { kind: 'new', def: action.def };
      const placed = pointForSpot(
        state.scene,
        spot,
        state.mode === 'draw' ? 'segment' : undefined,
      );
      if (state.mode === 'draw') return continueSegment(state, placed.scene, placed.id, placed.created);
      return placedPointState(state, placed);
    }

    /**
     * Точка там, куда нажали, — пункт меню «Поставить точку здесь».
     *
     * Отдельное действие, а не щелчок инструмента: `pick-face` и `pick-body-surface`
     * принадлежат инструментам и в режиме «Выбрать» отдают щелчок условию задачи, а
     * здесь учитель никуда не переключался и переключаться не должен. Что именно
     * появится, решает то же `pointAtHit`, что и обычный щелчок, — и появляется одним
     * шагом отмены, потому что это одно действие.
     */
    case 'place-point-at': {
      const placed = pointAtHit(state, action.hit, {
        crossings: action.hit.kind === 'line'
          ? crossingsOnLine(state.scene, action.hit.pointIds)
          : undefined,
      });
      if (!placed) return { ...state, message: note('Точку в этом месте нельзя задать точно') };
      return placedPointState(state, placed);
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
        message: existing ? note(`Отрезок проведён к точке ${displayName(existing.name)}`) : null,
      };
    }

    case 'cancel-segment':
      return cancelPendingSegment(state);

    case 'add-segment':
      return { ...state, scene: withSegment(state.scene, edgesOf(state.scene), action.a, action.b, 'drawn') };

    case 'remove-segment':
      if (state.scene.segments.find((segment) => segment.id === action.id)?.kind === 'edge') {
        return { ...state, message: note('Ребро принадлежит многограннику и не может быть удалено') };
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

    case 'set-edge-color':
      return styleEdge(state, action.key, (style) => ({ ...style, color: action.color }));

    case 'toggle-edge-bold':
      return styleEdge(state, action.key, (style) => ({ ...style, bold: !style.bold }));

    case 'set-task-kind': {
      const next: AppState = {
        ...state,
        taskKind: action.kind,
        // Единственное тело сцены подставляется само: выбирать не из чего, а без выбора
        // «Решить» отказывалась словами «тело не выбрано» при одном-единственном теле.
        slots: withOnlyBody(emptySlots(action.kind), action.kind, state.scene),
        activeSlot: firstSlotKey(action.kind),
        solved: false,
        revealed: 0,
        activeStepId: null,
      };
      return { ...next, statement: createSceneStatement(next, action.kind) };
    }

    case 'set-task-from-selection': {
      const task = pairTask(action.selections, state.scene);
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
      return { ...next, statement: createSceneStatement(next, task.kind) };
    }

    case 'set-active-slot':
      /**
       * Ожидание данных задачи включает и режим выбора.
       *
       * Иначе включённый инструмент построения продолжал забирать щелчки себе: учитель
       * нажимал «Выбрать на чертеже», тыкал в две вершины — и получал не заполненное поле,
       * а два лишних отрезка, пока площадка показывала две противоречащие подсказки сразу.
       */
      return {
        ...state,
        activeSlot: action.key,
        mode: action.key === null ? state.mode : 'select',
      };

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

    case 'set-scene-measures':
      return { ...state, sceneMeasures: action.value };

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
        message: null,
        lastConstruction: null,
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
        activeSlot: null,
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
        message: action.title ? note(action.title) : null,
        lastConstruction: null,
      };
      return { ...next, statement: createSceneStatement(next) };
    }

    case 'apply-document':
      return {
        ...applyDocumentState(state, action.document),
        history: action.history ?? EMPTY_HISTORY,
      };

    /*
     * Сохранение записало ту версию, которую взяло. Если учитель за это время что-то
     * набрал, набранное остаётся на экране: сохранение идёт через диск и сеть, за это
     * время успевают дописать название, и молча заменять экран сохранённой версией
     * значит терять работу — вместе с историей отмены, которую замена обнуляет.
     * Экранная версия при этом впереди сохранённой, и строка состояния честно
     * называет её черновиком, пока её не сохранят снова.
     */
    case 'apply-saved':
      if (state.revision === action.base) {
        return {
          ...applyDocumentState(state, action.document),
          history: state.history,
          // Saving acknowledges this document; it is not a document switch.
          lastConstruction: state.lastConstruction,
        };
      }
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
      return { ...state, scene: { ...state.scene, title: action.title } };

    case 'set-message':
      return {
        ...state,
        message: action.message === null ? null : { text: action.message, undo: action.undo },
      };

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
      if (isBodySurfaceDef(point.def)) {
        const surfaceDef = point.def;
        const body = resolveBodies(state.scene, resolved).find((item) => item.id === surfaceDef.bodyId);
        def = body?.geometry
          ? bodyTargetToPointDef(surfaceDef, body.geometry, action.at, { snap: state.faceSnap })
          : null;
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

function snapshot(state: AppState): DraftSnapshot {
  return {
    scene: state.scene,
    taskKind: state.taskKind,
    slots: state.slots,
    statement: state.statement,
    scale: state.scale,
    figureEdited: state.figureEdited,
  };
}

function remember(history: DraftHistory, entry: DraftSnapshot): DraftHistory {
  const past = [...history.past, entry];
  if (past.length > DRAFT_HISTORY_LIMIT) past.shift();
  return { past, future: [] };
}

/** Поле «какое тело» с подставленным телом, когда оно в сцене одно. */
function withOnlyBody(slots: Record<string, string[]>, kind: TaskKind, scene: Scene): Record<string, string[]> {
  if (scene.bodies.length !== 1) return slots;
  const bodyOnly = !scene.points.some((point) => point.role === 'vertex');
  const filled = { ...slots };
  for (const slot of getTaskSpec(kind).slots) {
    if (slot.target === 'body' || (bodyOnly && slot.target === 'figure-or-body')) {
      filled[slot.key] = [scene.bodies[0].id];
    }
  }
  return filled;
}

/** Действия, после которых прошлое теряет смысл: это не правка, а другая задача. */
const RESET_HISTORY = new Set<Action['type']>([
  'apply-document', 'load-library-task', 'load-scene', 'reset-figure',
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
/**
 * Правки видимости: они меняют документ и отменяются, но задачу не переписывают.
 * Поэтому шаг истории и новая ревизия им положены, а сброс готового решения — нет.
 */
const VISIBILITY_ACTIONS = new Set<Action['type']>(['set-object-hidden', 'show-all-objects']);

const PRESENTATION_ACTIONS = new Set<Action['type']>([
  'set-flag',
  'set-flags',
  'set-center-view',
  'set-with-figure',
  'set-scene-measures',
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
  // `apply-saved` is an acknowledgement of an already numbered revision, not a new
  // document edit. Running it through the ordinary change path would immediately add
  // another revision and make a just-saved named scene look like a draft again.
  if (action.type === 'apply-saved') return next;
  if (RESET_HISTORY.has(action.type)) {
    // Прошлое теряет смысл там, где задачу заменили. Отклонённое `apply-saved` ничего
    // не заменило — набранное на экране осталось, и отменять его по-прежнему есть чем.
    if (action.type === 'apply-document' && action.history) return next;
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
  // и решение пересчитывается синхронно, не устаревая. Видимость — тоже: убрать
  // построение с чертежа перед разбором у доски не значит решить задачу иначе, а
  // потерять готовое решение ровно в этот момент было бы худшим ответом на «скрыть».
  const invalidatesSolution =
    (next.scene !== state.scene && !VISIBILITY_ACTIONS.has(action.type))
    || next.taskKind !== state.taskKind
    || next.slots !== state.slots;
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
  const history: DraftHistory =
    direction === 'undo'
      ? { past: rest, future: [...state.history.future, current] }
      : { past: [...state.history.past, current], future: rest };

  // Решение относится к фигуре, задаче и данным. Если шаг отмены их не трогает — а так
  // выглядит переключение единицы длины, — показывать решение дальше честно.
  // Visibility flags change the prepared drawing, not the mathematical question. They
  // are ordinary undoable document edits, so an undo/redo that only changes `hidden`
  // must preserve an already computed solution just like the original hide/show action.
  const questionScene = (scene: Scene): string => JSON.stringify(scene, (key, value) =>
    key === 'hidden' ? undefined : value);
  const sameQuestion =
    (entry.scene === state.scene || questionScene(entry.scene) === questionScene(state.scene))
    && entry.taskKind === state.taskKind
    && entry.slots === state.slots;

  return {
    ...state,
    revision: state.revision + 1,
    scene: entry.scene,
    taskKind: entry.taskKind,
    slots: entry.slots,
    /**
     * Отмена возвращает работу, а не включает режим.
     *
     * Здесь стоял «первый незаполненный слот», и любой Ctrl+Z посреди разбора включал
     * ожидание данных задачи: плашка требовала выбрать точку, а следующий щелчок по
     * чертежу уходил в условие вместо выделения. Слот остаётся тем, что выбрал
     * пользователь, — если он ещё принадлежит этой задаче.
     */
    activeSlot: getTaskSpec(entry.taskKind).slots.some((slot) => slot.key === state.activeSlot)
      ? state.activeSlot
      : null,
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

/** Serialize the bounded undo stack beside the local draft, never inside it. */
export function toDraftHistoryRecord(state: AppState): DraftHistoryRecord {
  return {
    version: 1,
    documentId: state.documentId,
    revision: state.revision,
    history: state.history,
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

  const validate = (entry: DraftSnapshot): DraftSnapshot | null => {
    if (!entry || typeof entry !== 'object' || typeof entry.figureEdited !== 'boolean') return null;
    const checked = validateDocumentState({
      ...document,
      scene: entry.scene,
      taskKind: entry.taskKind,
      slots: entry.slots,
      statement: entry.statement,
      scale: entry.scale,
      figureEdited: entry.figureEdited,
    });
    return checked ? {
      scene: checked.scene,
      taskKind: checked.taskKind,
      slots: checked.slots,
      statement: checked.statement,
      scale: checked.scale,
      figureEdited: checked.figureEdited,
    } : null;
  };

  const past = raw.history.past.slice(-DRAFT_HISTORY_LIMIT).map(validate);
  const future = raw.history.future.slice(-DRAFT_HISTORY_LIMIT).map(validate);
  if (past.some((entry) => entry === null) || future.some((entry) => entry === null)) return EMPTY_HISTORY;
  return { past: past as DraftSnapshot[], future: future as DraftSnapshot[] };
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
      sceneMeasures: state.sceneMeasures,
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
    /**
     * Открытый документ не включает выбор данных задачи.
     *
     * Перезагрузка страницы и «Новая задача» приходят сюда же, и площадка встречала
     * учителя режимом, которого он не просил: плашка над чертежом требовала выбрать
     * точку, а щелчок по фигуре попадал в условие вместо выделения объекта. Ожидание
     * данных — состояние начатого дела, и начинать его должен пользователь.
     */
    activeSlot: null,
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
    message: null,
    history: EMPTY_HISTORY,
    lastEdit: null,
    lastConstruction: null,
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
  | 'sceneMeasures'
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
    sceneMeasures: presentation.sceneMeasures,
    netLengths: presentation.netLengths,
    projectionLengths: presentation.projectionLengths,
    projectionHeights: presentation.projectionHeights,
  };
}
