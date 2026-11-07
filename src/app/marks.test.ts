import { describe, expect, it } from 'vitest';
import { sceneMarks } from '../model/markDefinition';
import { drawnMarks } from '../model/marks';
import { resolveScene } from '../model/resolveScene';
import { DOCUMENT_FORMAT, DOCUMENT_VERSION } from './document';
import { canonicalDocument, parseDocument } from './persist';
import { createInitialState, reducer, toDocumentState } from './store';
import type { AppState } from './store';

/** The cube of the initial state, with marks added the way a press adds them. */
function withMarks(): AppState {
  let state = createInitialState();
  const marks = [
    { kind: 'right-angle', at: 'A', a: 'B', b: 'D' },
    {
      kind: 'equal',
      lines: [
        ['A', 'B'],
        ['A', 'D'],
      ],
      ticks: 2,
    },
    {
      kind: 'parallel',
      lines: [
        ['A', 'B'],
        ['D', 'C'],
      ],
      arrows: 1,
    },
    { kind: 'angle', at: 'A', a: 'B', b: 'C', arcs: 1 },
  ] as const;
  for (const mark of marks) state = reducer(state, { type: 'add-mark', mark: structuredClone(mark) as never });
  return state;
}

describe('marks in the store', () => {
  it('stores a true claim, refuses a false one in words and changes the count of the same claim', () => {
    const state = withMarks();
    expect(sceneMarks(state.scene)).toHaveLength(4);
    const refused = reducer(state, { type: 'add-mark', mark: { kind: 'right-angle', at: 'A', a: 'B', b: 'C' } });
    expect(sceneMarks(refused.scene)).toHaveLength(4);
    expect(refused.message?.text).toMatch(/не прямой/);
    const recount = reducer(state, {
      type: 'add-mark',
      mark: {
        kind: 'equal',
        lines: [
          ['A', 'D'],
          ['A', 'B'],
        ],
        ticks: 3,
      },
    });
    expect(sceneMarks(recount.scene)).toHaveLength(4);
    expect(sceneMarks(recount.scene).find((mark) => mark.kind === 'equal')).toMatchObject({ ticks: 3 });
    const same = reducer(state, {
      type: 'add-mark',
      mark: {
        kind: 'equal',
        lines: [
          ['A', 'D'],
          ['A', 'B'],
        ],
        ticks: 2,
      },
    });
    expect(same.scene).toBe(state.scene);
  });

  it('changes arcs, ticks, arrows and colour, and removes a mark', () => {
    let state = withMarks();
    const [right, equal, parallel, angle] = sceneMarks(state.scene).map((mark) => mark.id);
    state = reducer(state, { type: 'set-mark-count', id: equal, count: 1 });
    state = reducer(state, { type: 'set-mark-count', id: parallel, count: 3 });
    state = reducer(state, { type: 'set-mark-count', id: angle, count: 2 });
    state = reducer(state, { type: 'set-mark-color', id: right, color: 'red' });
    expect(sceneMarks(state.scene)).toMatchObject([{ color: 'red' }, { ticks: 1 }, { arrows: 3 }, { arcs: 2 }]);
    state = reducer(state, { type: 'remove-mark', id: right });
    expect(sceneMarks(state.scene)).toHaveLength(3);
  });

  it('goes with its point, and the loss is named', () => {
    const state = reducer(withMarks(), { type: 'remove-point', id: 'D' });
    expect(sceneMarks(state.scene).map((mark) => mark.kind)).toEqual(['angle']);
    expect(state.message?.text).toMatch(/отметка/);
  });

  it('survives a resize of the figure, and every claim true of a cube stays true on a bigger one', () => {
    const state = withMarks();
    for (const edge of ['1', '7', '5/2']) {
      const resized = reducer(state, { type: 'set-template-param', key: 'a', value: edge });
      expect(sceneMarks(resized.scene)).toHaveLength(4);
      expect(drawnMarks(resized.scene, resolveScene(resized.scene))).toHaveLength(4);
    }
  });
});

describe('marks in the document', () => {
  it('round-trips through the file with its version', () => {
    const state = withMarks();
    const written = JSON.parse(JSON.stringify(canonicalDocument(toDocumentState(state))));
    expect(written.version).toBe(DOCUMENT_VERSION);
    const parsed = parseDocument(written);
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    expect(sceneMarks(parsed.document.scene)).toEqual(sceneMarks(state.scene));
  });

  const authored = (version: number, marks?: unknown) => ({
    format: DOCUMENT_FORMAT,
    version,
    scene: { template: { id: 'cube', params: { a: '4' } }, ...(marks === undefined ? {} : { marks }) },
    taskKind: 'angle-lines',
    slots: { l1: ['A', 'C1'], l2: ['B', 'D'] },
    statement: '',
  });

  it('opens a version 39 document with no marks', () => {
    const parsed = parseDocument(authored(39));
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    expect(sceneMarks(parsed.document.scene)).toEqual([]);
  });

  it('keeps a mark an edit made false (truth is decided from the coordinates, not by the file)', () => {
    const parsed = parseDocument(authored(DOCUMENT_VERSION, [{ kind: 'right-angle', at: 'A', a: 'B', b: 'C1' }]));
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
    expect(sceneMarks(parsed.document.scene)).toHaveLength(1);
  });

  it('reports a malformed mark by its path', () => {
    const errors = (marks: unknown) => {
      const parsed = parseDocument(authored(DOCUMENT_VERSION, marks));
      return parsed.ok ? [] : parsed.errors.map((issue) => issue.path);
    };
    expect(errors([{ kind: 'right-angle', at: 'A', a: 'B', b: 'nope' }])).toEqual(['scene.marks[0].b']);
    expect(errors([{ kind: 'equal', lines: [['A', 'B']], ticks: 1 }])).toEqual(['scene.marks[0].lines']);
    expect(
      errors([
        {
          kind: 'equal',
          lines: [
            ['A', 'B'],
            ['C', 'D'],
          ],
          ticks: 4,
        },
      ]),
    ).toEqual(['scene.marks[0].ticks']);
    expect(errors([{ kind: 'wavy' }])).toEqual(['scene.marks[0].kind']);
    expect(errors('x')).toEqual(['scene.marks']);
  });
});
