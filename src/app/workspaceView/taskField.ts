/** Which field of the task is waiting for a press on a drawing, and what it takes. */

import { getTaskSpec, slotFilled, slotIds, slotTakes, type SlotSpec, type SlotValue, type TaskKind } from '../../solve/types';
import type { InteractionMode } from '../store';
import type { WaitingField } from './statusStrip';

export interface TaskFieldState {
  taskKind: TaskKind;
  activeSlot: string | null;
  slots: Record<string, SlotValue>;
  mode: InteractionMode;
}

export interface TaskFieldWaiting {
  /** The active field's specification, whether or not it is waiting. */
  activeSlotSpec: SlotSpec | undefined;
  /** The field wants a round body. */
  bodyTargetPickActive: boolean;
  /** The field wants points and is not filled yet. */
  taskPickActive: boolean;
  /**
   * The waiting field is a plane field: a click on a section then names the plane it lies in
   * (`pick-section`), whether the field is empty or already holds a plane, exactly as a click
   * on a face does. On any other field a section still only selects.
   */
  planeFieldWaiting: boolean;
  /** The point field the strip and the capture bar speak of. */
  waitingField: WaitingField | null;
}

export function taskFieldWaiting(state: TaskFieldState): TaskFieldWaiting {
  const spec = getTaskSpec(state.taskKind);
  const activeSlotSpec = spec.slots.find((slot) => slot.key === state.activeSlot);
  const held = activeSlotSpec ? state.slots[activeSlotSpec.key] : undefined;
  const filled = Boolean(activeSlotSpec && slotFilled(activeSlotSpec, held));
  return {
    activeSlotSpec,
    bodyTargetPickActive: Boolean(activeSlotSpec?.target),
    taskPickActive: Boolean(activeSlotSpec && !activeSlotSpec.target && !filled),
    planeFieldWaiting: Boolean(activeSlotSpec && slotTakes(activeSlotSpec, 'plane') && state.mode === 'select'),
    waitingField: activeSlotSpec && !filled ? { label: activeSlotSpec.label, count: activeSlotSpec.count, chosenIds: slotIds(held) } : null,
  };
}
