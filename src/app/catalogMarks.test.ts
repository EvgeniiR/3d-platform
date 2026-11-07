import { describe, expect, it } from 'vitest';
import { resolveScene } from '../model/resolveScene';
import { catalogGroups } from './catalogGroups';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION } from './document';
import { parseDocument } from './persist';
import { createInitialState, reducer } from './store';

function markRows(scene: ReturnType<typeof createInitialState>['scene']) {
  const resolved = resolveScene(scene);
  const groups = catalogGroups({ scene, resolved, circles: [], polyhedra: [], sections: [], bodies: [], faces: [], edges: new Set() });
  return groups.find((group) => group.id === 'marks')?.rows ?? [];
}

describe('marks in the catalogue', () => {
  it('lists a true mark without an error and gives the reason of one an edit made false', () => {
    let state = createInitialState();
    state = reducer(state, {
      type: 'add-mark',
      mark: {
        kind: 'equal',
        lines: [
          ['A', 'B'],
          ['A', 'D'],
        ],
        ticks: 1,
      },
    });
    expect(markRows(state.scene).map((row) => row.error)).toEqual([null]);
    // A claim false of the figure, as an edit of the figure or a file can leave it.
    const parsed = parseDocument({
      format: DOCUMENT_FORMAT,
      version: DOCUMENT_VERSION,
      scene: { template: { id: 'cube', params: { a: '4' } }, marks: [{ kind: 'right-angle', at: 'A', a: 'B', b: 'C1' }] },
      taskKind: 'angle-lines',
      slots: { l1: ['A', 'C1'], l2: ['B', 'D'] },
      statement: '',
    });
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    const rows = markRows(parsed.document.scene);
    expect(rows).toHaveLength(1);
    expect(rows[0].error).toMatch(/^не нарисована: /);
  });
});
