/** Состояние площадки и все действия над ним. */

import {
  addPoint,
  emptyScene,
  newId,
  sceneFromTemplate,
  suggestAuxName,
  suggestVertexName,
  updatePoint,
  withSegment,
  withoutPoint,
  withoutSegment,
} from '../model/scene';
import { TEMPLATES, defaultParams, getTemplate } from '../model/templates';
import type { PointDef, Scene } from '../model/types';
import { getTaskSpec, type TaskKind } from '../solve/types';
import type { ViewportFlags } from '../scene/viewport';
import { loadLibraryTask, type LibraryTask } from '../tasks/library';

export type InteractionMode = 'select' | 'draw';

export interface AppState {
  scene: Scene;
  templateId: string;
  templateParams: Record<string, string>;
  templateError: string | null;
  mode: InteractionMode;
  /** Первая точка при построении отрезка. */
  pendingSegmentStart: string | null;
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
  flags: ViewportFlags;
  /** Счётчик, по изменению которого камера заново подгоняется под фигуру. */
  refitToken: number;
  message: string | null;
}

export type Action =
  | { type: 'set-template'; id: string }
  | { type: 'set-template-param'; key: string; value: string }
  | { type: 'apply-template' }
  | { type: 'set-point-coord'; id: string; axis: 'x' | 'y' | 'z'; value: string }
  | { type: 'rename-point'; id: string; name: string }
  | { type: 'add-vertex' }
  | { type: 'remove-point'; id: string }
  | { type: 'add-derived-point'; def: PointDef; name?: string }
  | { type: 'set-mode'; mode: InteractionMode }
  | { type: 'pick-point'; id: string }
  | { type: 'pick-segment'; ids: [string, string] }
  | { type: 'pick-face'; ids: string[] }
  | { type: 'add-segment'; a: string; b: string }
  | { type: 'remove-segment'; id: string }
  | { type: 'set-segment-kind'; id: string; kind: 'edge' | 'drawn' }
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
  | { type: 'load-library-task'; task: LibraryTask }
  | { type: 'load-scene'; scene: Scene; title?: string }
  | { type: 'apply-saved'; saved: SavedState }
  | { type: 'set-scene-title'; title: string }
  | { type: 'set-message'; message: string | null }
  | { type: 'refit' };

const DEFAULT_TEMPLATE = 'cube';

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
    taskKind: kind,
    slots: emptySlots(kind),
    activeSlot: firstSlotKey(kind),
    statement: null,
    libraryTaskId: null,
    solved: false,
    revealed: 0,
    activeStep: null,
    hideAnswer: false,
    flags: { labels: true, axes: true, grid: true, faces: true },
    refitToken: 0,
    message: null,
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

function dropMissingFromSlots(state: AppState, scene: Scene): Record<string, string[]> {
  const existing = new Set(scene.points.map((p) => p.id));
  const slots: Record<string, string[]> = {};
  for (const [key, ids] of Object.entries(state.slots)) slots[key] = ids.filter((id) => existing.has(id));
  return slots;
}

export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'set-template': {
      const template = getTemplate(action.id);
      if (!template) return state;
      return { ...state, templateId: action.id, templateParams: defaultParams(template), templateError: null };
    }

    case 'set-template-param':
      return {
        ...state,
        templateParams: { ...state.templateParams, [action.key]: action.value },
        templateError: null,
      };

    case 'apply-template': {
      const built = sceneFromTemplate(state.templateId, state.templateParams);
      if (!built.ok) return { ...state, templateError: built.error };
      return {
        ...state,
        scene: built.scene,
        templateError: null,
        slots: emptySlots(state.taskKind),
        activeSlot: firstSlotKey(state.taskKind),
        solved: false,
        revealed: 0,
        activeStep: null,
        statement: null,
        libraryTaskId: null,
        pendingSegmentStart: null,
        refitToken: state.refitToken + 1,
        message: null,
      };
    }

    case 'set-point-coord': {
      const point = state.scene.points.find((p) => p.id === action.id);
      if (!point || point.def.kind !== 'coords') return state;
      const def: PointDef = { ...point.def, [action.axis]: action.value };
      return { ...state, scene: updatePoint(state.scene, action.id, { def }) };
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
      return { ...state, scene: { ...added.scene, faces: null } };
    }

    case 'remove-point': {
      const scene = withoutPoint(state.scene, action.id);
      return {
        ...state,
        scene,
        slots: dropMissingFromSlots(state, scene),
        pendingSegmentStart: state.pendingSegmentStart === action.id ? null : state.pendingSegmentStart,
      };
    }

    case 'add-derived-point': {
      const name = action.name ?? suggestAuxName(state.scene);
      const added = addPoint(state.scene, { name, role: 'aux', def: action.def });
      return { ...state, scene: added.scene, message: null };
    }

    case 'set-mode':
      return { ...state, mode: action.mode, pendingSegmentStart: null };

    case 'pick-point': {
      if (state.mode === 'draw') {
        if (state.pendingSegmentStart === null) {
          return { ...state, pendingSegmentStart: action.id };
        }
        if (state.pendingSegmentStart === action.id) {
          return { ...state, pendingSegmentStart: null };
        }
        return {
          ...state,
          scene: withSegment(state.scene, state.pendingSegmentStart, action.id, 'drawn'),
          pendingSegmentStart: null,
        };
      }
      if (!state.activeSlot) return state;
      return pushIntoSlot(state, state.activeSlot, [action.id]);
    }

    case 'pick-segment': {
      if (state.mode === 'draw') return state;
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
      if (state.mode === 'draw') return state;
      const key = state.activeSlot;
      if (!key) return state;
      const spec = getTaskSpec(state.taskKind).slots.find((s) => s.key === key);
      if (!spec || spec.count !== 3 || action.ids.length < 3) return state;
      const slots = { ...state.slots, [key]: action.ids.slice(0, 3) };
      const next = getTaskSpec(state.taskKind).slots.find((s) => (slots[s.key]?.length ?? 0) < s.count);
      return { ...state, slots, activeSlot: next?.key ?? key };
    }

    case 'add-segment':
      return { ...state, scene: withSegment(state.scene, action.a, action.b, 'drawn') };

    case 'remove-segment':
      return { ...state, scene: withoutSegment(state.scene, action.id) };

    case 'set-segment-kind':
      return {
        ...state,
        scene: {
          ...state.scene,
          segments: state.scene.segments.map((s) => (s.id === action.id ? { ...s, kind: action.kind } : s)),
        },
      };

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
        refitToken: state.refitToken + 1,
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
        refitToken: state.refitToken + 1,
        message: action.title ?? null,
      };
    }

    case 'apply-saved':
      return applySavedState(state, action.saved);

    case 'set-scene-title':
      return { ...state, scene: { ...state.scene, title: action.title } };

    case 'set-message':
      return { ...state, message: action.message };

    case 'refit':
      return { ...state, refitToken: state.refitToken + 1 };

    default:
      return state;
  }
}

/** Полное состояние задачи для сохранения и восстановления. */
export interface SavedState {
  version: 1;
  scene: Scene;
  taskKind: TaskKind;
  slots: Record<string, string[]>;
  statement: string | null;
}

export function toSavedState(state: AppState): SavedState {
  return {
    version: 1,
    scene: state.scene,
    taskKind: state.taskKind,
    slots: state.slots,
    statement: state.statement,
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
    libraryTaskId: null,
    solved: false,
    revealed: 0,
    activeStep: null,
    pendingSegmentStart: null,
    refitToken: state.refitToken + 1,
    message: null,
  };
}

/** Идентификатор для новых объектов, вынесен для тестов. */
export const nextId = newId;
