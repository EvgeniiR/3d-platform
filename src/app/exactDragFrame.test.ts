import { describe, expect, it } from 'vitest';
import { finishExactDragActions } from './exactDragFrame';

describe('exact drag frame completion', () => {
  it('flushes a pointer move queued before pointerup and only then ends the transaction', () => {
    expect(finishExactDragActions({ id: 'point', at: [1, 2, 3] })).toEqual([
      { type: 'drag-move', id: 'point', at: [1, 2, 3] },
      { type: 'drag-end' },
    ]);
  });

  it('ends directly when no animation frame is pending', () => {
    expect(finishExactDragActions(null)).toEqual([{ type: 'drag-end' }]);
  });
});
