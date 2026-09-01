import type { Action } from './store';

export interface PendingExactDrag {
  id: string;
  at: [number, number, number];
}

type ExactDragMove = Extract<Action, { type: 'drag-move' }>;
type ExactDragEnd = Extract<Action, { type: 'drag-end' }>;

/**
 * Pointer-up must commit the last coalesced frame before closing its transaction.
 * Returning the action order as data makes the pointerup-before-RAF race testable without
 * mounting the complete Three.js workspace.
 */
export function finishExactDragActions(
  pending: PendingExactDrag | null,
): readonly (ExactDragMove | ExactDragEnd)[] {
  return pending
    ? [{ type: 'drag-move', id: pending.id, at: pending.at }, { type: 'drag-end' }]
    : [{ type: 'drag-end' }];
}
