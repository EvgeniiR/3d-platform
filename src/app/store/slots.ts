/** Task-field helpers: the empty fields of a task kind, arming a field, and pushing a picked object into one. */
import { tr } from '../../i18n/messages';
import { hasMeaningfulTaskWork } from '../taskChange';

import type { Scene, SceneSection } from '../../model/types';
import {
  getTaskSpec,
  isPlaneSlotValue,
  sameSlotValue,
  slotFilled,
  slotTakes,
  targetTakes,
  type SlotValue,
  type StatementRole,
  type TaskKind,
} from '../../solve/types';
import { undoableAs } from './messages';
import type { AppState } from './types';

export function emptySlots(kind: TaskKind): Record<string, SlotValue> {
  const slots: Record<string, SlotValue> = {};
  for (const slot of getTaskSpec(kind).slots) slots[slot.key] = [];
  return slots;
}

export function firstSlotKey(kind: TaskKind): string | null {
  return getTaskSpec(kind).slots.find((slot) => !slot.target)?.key ?? null;
}

export function firstIncompleteSlot(kind: TaskKind, slots: Record<string, SlotValue>): string | null {
  return getTaskSpec(kind).slots.find((slot) => !slot.target && !slotFilled(slot, slots[slot.key]))?.key ?? null;
}

/** A live task field owns the next scene click, so it always arms Select with it. */
export function armSlot(state: AppState, key: string | null): AppState {
  const mode = key === null ? state.mode : 'select';
  return state.activeSlot === key && state.mode === mode ? state : { ...state, activeSlot: key, mode };
}

/**
 * Adding a point to a slot: the slot works as a queue of a given length.
 *
 * What the object came as — a point or a line — is answered by `slotTakes`, the single
 * rule of acceptance: a field of solids takes no points, a field of one point takes no line.
 */
export function pushIntoSlot(state: AppState, key: string, ids: string[], role: StatementRole = 'point'): AppState {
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

/** A section's plane as a task field holds it: three points as a list, a construction whole. */
export function sectionSlotValue(section: SceneSection): SlotValue {
  return section.form === undefined ? [...section.plane] : { refs: [...section.plane], form: section.form };
}

/**
 * A task set over prepared work leaves the way back under the drawing, where a deletion leaves
 * it. The question before the press (`taskReplacementConfirmation`) promised it, and a board
 * has no Ctrl+Z. A task set over nothing replaces nothing and stays silent, as it asks nothing.
 */
export function replacingTask(before: AppState, after: AppState): AppState {
  if (!hasMeaningfulTaskWork(before)) return after;
  return {
    ...after,
    message: undoableAs(tr('Заменено'), tr('Задача заменена: {{0}}', [getTaskSpec(after.taskKind).title])),
  };
}

/** The «какое тело» field with the body filled in when the scene has exactly one. */
export function withOnlyBody(slots: Record<string, SlotValue>, kind: TaskKind, scene: Scene): Record<string, SlotValue> {
  if (scene.bodies.length !== 1) return slots;
  const bodyOnly = !scene.points.some((point) => point.role === 'vertex');
  const filled = { ...slots };
  for (const slot of getTaskSpec(kind).slots) {
    if (slot.defaultTarget !== null && targetTakes(slot.target, 'body') && (slot.target === 'body' || bodyOnly)) {
      filled[slot.key] = [scene.bodies[0].id];
    }
  }
  return filled;
}
