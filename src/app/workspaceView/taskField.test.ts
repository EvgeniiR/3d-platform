import { describe, expect, it } from 'vitest';
import { taskFieldWaiting, type TaskFieldState } from './taskField';

const volume = (extra: Partial<TaskFieldState> = {}): TaskFieldState => ({
  taskKind: 'solid-volume',
  activeSlot: null,
  slots: {},
  mode: 'select',
  ...extra,
});

describe('the field of the task that waits for a press', () => {
  it('is none while no field is armed', () => {
    expect(taskFieldWaiting(volume())).toEqual({
      activeSlotSpec: undefined,
      bodyTargetPickActive: false,
      taskPickActive: false,
      planeFieldWaiting: false,
      waitingField: null,
    });
  });

  it('is a body field that takes a round body, not points', () => {
    const waiting = taskFieldWaiting(volume({ activeSlot: 'body' }));
    expect(waiting.bodyTargetPickActive).toBe(true);
    expect(waiting.taskPickActive).toBe(false);
    expect(waiting.activeSlotSpec?.key).toBe('body');
  });

  it('is a point field that lists what has been chosen so far', () => {
    const waiting = taskFieldWaiting({ taskKind: 'solid-volume', activeSlot: 'nothing', slots: {}, mode: 'select' });
    expect(waiting.waitingField).toBeNull();
    const section = taskFieldWaiting({ taskKind: 'section', activeSlot: 'plane', slots: { plane: ['A', 'B'] } as never, mode: 'select' });
    expect(section.taskPickActive).toBe(true);
    expect(section.waitingField).toMatchObject({ count: 3, chosenIds: ['A', 'B'] });
  });

  it('stops waiting once the field is full', () => {
    const section = taskFieldWaiting({
      taskKind: 'section',
      activeSlot: 'plane',
      slots: { plane: ['A', 'B', 'C'] } as never,
      mode: 'select',
    });
    expect(section.taskPickActive).toBe(false);
    expect(section.waitingField).toBeNull();
  });

  it('takes a click on a section as naming the plane only for a plane field in the selecting mode', () => {
    const state: TaskFieldState = { taskKind: 'section', activeSlot: 'plane', slots: {}, mode: 'select' };
    expect(taskFieldWaiting(state).planeFieldWaiting).toBe(true);
    expect(taskFieldWaiting({ ...state, mode: 'points' }).planeFieldWaiting).toBe(false);
    expect(taskFieldWaiting({ ...state, activeSlot: 'target' }).planeFieldWaiting).toBe(false);
  });
});
